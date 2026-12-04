"""Coordinated geometry edits on the solver files of one case."""
from __future__ import annotations

import os
import re
import shutil
from itertools import islice
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

from case_editor.amr import duplicate_amr_blocks, remove_amr_blocks, revision as amr_revision
from case_editor.canonical_body_editor import _body_record_line_indices
from case_editor.probe import _find_section, parse_probe_text
from geometry.unstructure_surface.surface import SENTINEL, read_surface
from motion.fort import fort_motion_info


def _read(path):
    # Map bytes one-to-one so legacy comments, line endings and spacing survive.
    return path.read_bytes().decode("latin1")


def _fields(line):
    return list(re.finditer(r"\S+", line.split("!", 1)[0]))


def _replace_fields(line, changes):
    fields = _fields(line)
    parts = []
    start = 0
    for index, value in sorted(changes.items()):
        token = fields[index]
        before = line[start:token.start()]
        if value is None:
            parts.append(before.rstrip(" \t"))
        else:
            parts.extend((before, str(value)))
        start = token.end()
    return "".join(parts) + line[start:]


def _surface_records(text, bodies):
    """Slice original numeric records, including wrapped nodes and optional box data."""
    tokens = re.finditer(r"\S+", text)
    records = []
    separators = []

    def next_header():
        token = next(tokens, None)
        while token is not None and float(token.group()) < -5:
            next(tokens)
            next(tokens)
            token = next(tokens, None)
        return token

    first = next_header()
    prefix = text[:first.start()] if first else text
    for body in bodies:
        if first is None:
            raise ValueError("Missing surface header")
        count = 1 + 4 * (body.node_count + body.elem_count) + (3 if body.bbox is not None else 0)
        last = next(islice(tokens, count - 1, count))
        records.append(text[first.start():last.end()])
        first = next_header()
        separators.append(text[last.end():first.start() if first else len(text)])
    return prefix, records, separators


def _translated_record(record, body, offset):
    if not any(offset):
        return record
    tokens = re.finditer(r"\S+", record)
    next(tokens)
    next(tokens)
    parts = []
    start = 0
    for _ in range(body.node_count):
        next(tokens)  # node id
        for delta in offset:
            token = next(tokens)
            if delta:
                parts.extend((record[start:token.start()], format(float(token.group()) + delta, ".17g")))
                start = token.end()
    return "".join(parts) + record[start:]


def _remap_probes(text, originals, copies, removed=()):
    spec = parse_probe_text(text)
    lines = text.splitlines(keepends=True)
    begin = _find_section(lines, "marker")
    end = _find_section(lines, "fluid")
    if begin is None and end is not None and not spec.errors:
        return text
    if begin is None or spec.errors:
        raise ValueError("Cannot map probe_in.dat: " + (", ".join(spec.errors) or "missing marker section"))
    fields = [(i, j) for i in range(begin + 1, len(lines) if end is None else end)
              for j in range(len(_fields(lines[i])))]
    changes = {}

    def replace(index, value):
        row, column = fields[index]
        changes.setdefault(row, {})[column] = value

    count = spec.marker_count
    extra_ids, extra_refs = [], []
    removed_count = 0
    for i, (body, ref) in enumerate(zip(spec.marker_bodies, spec.marker_refs), 1):
        if body in removed:
            replace(i, None)
            replace(count + i, None)
            removed_count += 1
            continue
        if body not in originals:
            raise ValueError(f"Probe references missing body {body}")
        if originals[body] != body:
            replace(i, originals[body])
        if body in copies:
            extra_ids.append(str(copies[body]))
            extra_refs.append(str(ref))
    if removed_count or extra_ids:
        replace(0, count - removed_count + len(extra_ids))
    if extra_ids:
        replace(count, " ".join([str(originals[spec.marker_bodies[-1]]), *extra_ids]))
        replace(2 * count, " ".join([str(spec.marker_refs[-1]), *extra_refs]))
    for row, values in changes.items():
        lines[row] = _replace_fields(lines[row], values)
    return "".join(lines)


def _stage_surface(surface, output, bodies, order, offset):
    if not order:
        output.write_bytes(b"")
        return
    prefix, records, separators = _surface_records(_read(surface), bodies)
    newline = "\r\n" if "\r\n" in separators[0] else "\n"
    between = (separators[-2] if len(bodies) > 1
               else newline + SENTINEL + newline + prefix.split("\n")[-1])
    with output.open("w", encoding="latin1", newline="") as out:
        out.write(prefix)
        for dest, (src, copy) in enumerate(order, 1):
            record = records[src - 1]
            out.write(_translated_record(record, bodies[src - 1], offset) if copy else record)
            if dest == len(order):
                out.write(separators[-1])
            elif dest < len(bodies):
                out.write(separators[dest - 1])
            else:
                out.write(between)


def _stage_canonical(output, lines, records, bodies, order, new_solid_count):
    if len(order) != len(bodies):
        lines[0] = _replace_fields(lines[0], {
            0: len(order), 1: new_solid_count, 2: len(order) - new_solid_count,
        })
    chunks = []
    for src, _ in order:
        begin, _, end = records[src - 1]
        block = lines[begin:end + 1]
        body = bodies[src - 1]
        if list(map(int, block[-1].split()[:2])) != [body.node_count, body.elem_count]:
            block[-1] = _replace_fields(block[-1], {0: body.node_count, 1: body.elem_count})
        if not block[-1].endswith("\n"):
            block[-1] += "\r\n" if lines[0].endswith("\r\n") else "\n"
        chunks.extend(block)
    lines[records[0][0]:records[-1][-1] + 1] = chunks
    output.write_bytes("".join(lines).encode("latin1"))


def _stage_forts(case, stage, bodies, order, fort_start, reorder, include_fort):
    names, warnings = [], []
    for dest, (src, copy) in enumerate(order, 1):
        target = case / f"fort.{fort_start + dest - 1}"
        if dest > len(bodies) and target.exists():
            raise ValueError(f"New body slot already contains {target.name}")
        if src == dest and not copy:
            continue
        if reorder and not include_fort:
            if target.exists():
                warnings.append(f"{target.name} stayed in slot {dest}; check its motion assignment.")
            continue
        names.append(target.name)  # An empty source also moves its empty slot.
        if copy and not include_fort:
            continue
        source = case / f"fort.{fort_start + src - 1}"
        if not source.exists():
            if include_fort:
                warnings.append(f"Body {src} has no {source.name}.")
            continue
        if fort_motion_info(source).node_count != bodies[src - 1].node_count:
            raise ValueError(f"{source.name} node count differs from body {src}")
        if not copy:
            try:
                os.link(source, stage / target.name)
                continue
            except OSError:
                pass  # Filesystems without hard links use a byte-for-byte copy.
        shutil.copyfile(source, stage / target.name)
    # Removing a body compacts the assigned slots, including missing motions.
    for slot in range(len(order), len(bodies)):
        names.append(f"fort.{fort_start + slot}")
    return names, warnings


def _commit(case, stage, names):
    """Install staged outputs together. Restore renamed originals on a failed install."""
    backups = stage / "originals"
    backups.mkdir()
    saved, installed = [], []
    try:
        for name in names:
            if (case / name).exists():
                (case / name).replace(backups / name)
                saved.append(name)
        for name in names:
            if (stage / name).exists():
                (stage / name).replace(case / name)
                installed.append(name)
    except BaseException:
        try:
            for name in reversed(installed):
                (case / name).replace(stage / name)
            for name in reversed(saved):
                (backups / name).replace(case / name)
        except OSError as exc:
            recovery = case / (stage.name + "-originals")
            backups.rename(recovery)
            raise RuntimeError(f"Restore interrupted. Remaining original files are in {recovery}") from exc
        raise


def surface_revision(path):
    info = path.stat()
    return f"{info.st_mtime_ns}-{info.st_size}-{info.st_ino}"


def edit_bodies(case: Path, operation: str, payload: dict) -> dict:
    surface = case / "unstruc_surface_in.dat"
    starting_revision = surface_revision(surface)
    if operation == "remove" and not payload.get("revision"):
        raise ValueError("Reload the case and select the bodies to remove.")
    if payload.get("revision") is not None and payload["revision"] != starting_revision:
        raise ValueError("Surface changed. Reload the case and select bodies again.")
    bodies = read_surface(surface)
    ids = payload.get("body_ids")
    if not isinstance(ids, list) or not ids or any(type(i) is not int or not 1 <= i <= len(bodies) for i in ids):
        raise ValueError("Select valid surface body IDs")
    if len(set(ids)) != len(ids) or operation not in ("swap", "move", "duplicate", "remove"):
        raise ValueError("Invalid body operation or repeated selection")
    reorder = operation in ("swap", "move")
    if operation == "swap" and len(ids) != 2:
        raise ValueError("Select exactly two bodies to swap")
    if operation == "move":
        destination = payload.get("destination")
        if len(ids) != 1 or type(destination) is not int or not 1 <= destination <= len(bodies):
            raise ValueError("Move one body to a valid destination slot")
    offset = np.asarray(payload.get("offset", [0, 0, 0]), dtype=float)
    if offset.shape != (3,) or not np.isfinite(offset).all():
        raise ValueError("Copy offset must contain three finite coordinates")
    fort_start = payload.get("fort_start", 41)
    if type(fort_start) is not int or fort_start < 1:
        raise ValueError("Fort start must be a positive integer")
    include_fort = operation == "remove" or payload.get("include_fort", False)
    canonical = case / "canonical_body_in.dat"
    count = len(bodies)
    solid = count
    removed = set(ids) if operation == "remove" else set()
    update_canonical = canonical.exists()
    if update_canonical:
        lines = _read(canonical).splitlines(keepends=True)
        records = _body_record_line_indices(lines)
        total, solid, membrane = map(int, lines[0].split()[:3])
        if len(records) != total or min(solid, membrane) < 0 or solid + membrane != total:
            raise ValueError("Canonical body records disagree with the surface. Check Setup Sync first.")
        if total != count:
            # Geometry imports can append bodies before Setup Sync creates their records.
            unconfigured = set(range(total + 1, count + 1))
            if not unconfigured or not unconfigured.issubset(removed):
                raise ValueError("Canonical body records disagree with the surface. Check Setup Sync first.")
            update_canonical = removed != unconfigured
        if removed:
            for body, (_, _, row) in zip(bodies, records):
                node_count, elem_count = map(int, lines[row].split()[:2])
                if (node_count, elem_count) != (body.node_count, body.elem_count):
                    raise ValueError("Canonical node/element counts disagree with the surface. Check Setup Sync first.")
        last = records[-1][-1] if records else 2
        tail = next((line.strip() for line in lines[last+1:] if line.strip()), "")
        if tail and (tail[0].isdigit() or tail[0] in "+-._"):
            raise ValueError("Extended canonical body records require manual mapping")
    selected = sorted(ids)
    # (source ID, is copy) in final solver order, solids before membranes.
    order = [(i, False) for i in range(1, count + 1)]
    if operation == "swap":
        a, b = ids
        order[a - 1], order[b - 1] = order[b - 1], order[a - 1]
    elif operation == "move":
        body = order.pop(ids[0] - 1)
        order.insert(destination - 1, body)
    elif operation == "remove":
        order = [row for row in order if row[0] not in removed]
    else:
        order[solid:solid] = [(i, True) for i in selected if i <= solid]
        order.extend((i, True) for i in selected if i > solid)
    mapping = {src: dest for dest, (src, copy) in enumerate(order, 1) if not copy}
    copies = {src: dest for dest, (src, copy) in enumerate(order, 1) if copy}
    if reorder and payload.get("allow_type_change") is not True:
        changes = [f"Body {src} → {('solid' if dest <= solid else 'membrane')} slot {dest}"
                   for src, dest in mapping.items() if (src <= solid) != (dest <= solid)]
        if changes:
            return {"ok": True, "confirm_type_change": "Change body classifications?\n" + "\n".join(changes)}
    with TemporaryDirectory(prefix=".body-edit-", dir=case) as temp:
        stage = Path(temp)
        names = [surface.name]
        _stage_surface(surface, stage / surface.name, bodies, order, offset)
        if update_canonical:
            new_solid_count = solid + sum(i <= solid for i in copies) - sum(i <= solid for i in removed)
            _stage_canonical(stage / canonical.name, lines, records, bodies, order, new_solid_count)
            names.append(canonical.name)
        probe = case / "probe_in.dat"
        if probe.exists() and (removed or any(k != v for k, v in mapping.items()) or payload.get("include_probes")):
            old = _read(probe)
            new = _remap_probes(old, mapping, copies if payload.get("include_probes") else {}, removed)
            if new != old:
                (stage / probe.name).write_bytes(new.encode("latin1"))
                names.append(probe.name)
        amr_ids = payload.get("amr_block_ids", [])
        amr_mapping = {}
        removed_amr = []
        edited_amr_revision = None
        if not isinstance(amr_ids, list) or any(type(i) is not int for i in amr_ids):
            raise ValueError("Select valid AMR block IDs")
        if amr_ids:
            if reorder:
                raise ValueError("AMR block selection is only supported for duplication or removal")
            amr = case / "amr_in.dat"
            raw = amr.read_bytes()
            if (removed or "amr_revision" in payload) and payload.get("amr_revision") != amr_revision(raw):
                raise ValueError("AMR selection is out of date. Reload the case and select AMR blocks again.")
            text = raw.decode("utf-8", errors="surrogateescape")
            if removed:
                new, removed_amr = remove_amr_blocks(text, set(amr_ids))
            else:
                new, amr_mapping = duplicate_amr_blocks(text, set(amr_ids), offset)
            data = new.encode("utf-8", errors="surrogateescape")
            (stage / amr.name).write_bytes(data)
            edited_amr_revision = amr_revision(data)
            names.append(amr.name)
        for src in removed:
            old_fort = case / f"fort.{fort_start + src - 1}"
            if old_fort.exists() and fort_motion_info(old_fort).node_count != bodies[src - 1].node_count:
                raise ValueError(f"{old_fort.name} node count differs from body {src}")
        fort_names, warnings = _stage_forts(case, stage, bodies, order, fort_start, reorder, include_fort)
        # Staging large motions may take long enough for an external editor to save.
        if surface_revision(surface) != starting_revision:
            raise ValueError("Surface changed. Reload the case and select bodies again.")
        if amr_ids and amr.read_bytes() != raw:
            raise ValueError("AMR changed. Reload the case and select AMR blocks again.")
        _commit(case, stage, names + fort_names)
    return {"ok": True, "selected_ids": [mapping[i] for i in ids] if reorder else list(copies.values()),
            "original_ids": mapping, "copies": copies, "amr_copies": amr_mapping, "warnings": warnings,
            "removed_ids": sorted(removed), "removed_amr_ids": removed_amr,
            "surface_revision": surface_revision(surface), "amr_revision": edited_amr_revision}
