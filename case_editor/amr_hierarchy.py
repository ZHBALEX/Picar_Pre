"""Optimize parent grids before their children and verify the emitted AMR input."""
from __future__ import annotations

from case_editor.amr import _validate, format_amr_payload, parse_amr_text
from case_editor.amr_optimize import AXES, _axis_summary, _bottom, _project, optimize_amr


def _rows(amr):
    return [(block, block["parent"] if depth else None)
            for depth, layer in enumerate(amr["layers"]) for block in layer["blocks"]]


def _replay(amr, grid):
    rows = _rows(amr)
    blocks = {block["id"]: {} for block, _ in rows}
    for axis, name in enumerate(AXES):
        base = grid.get(name)
        if base is None or len(base) < 2:
            continue
        mapped = _project(rows, axis, base, None)
        for block, parent in rows:
            bounds = block["start"][axis], block["end"][axis]
            blocks[block["id"]][name] = _axis_summary(
                rows, mapped, block, parent, base, bounds)
    return blocks


def optimize_hierarchy(amr, block_id, axes, grid, dense_box, min_clearance=1,
                       *, scope="hierarchy", source_text=None):
    """Each block gets one bounded search in its final immediate parent's cells."""
    _validate(amr)
    if scope not in ("hierarchy", "selected"):
        raise ValueError("Choose hierarchy or selected optimization scope.")
    ids = [block["id"] for block, _ in _rows(amr)]
    if block_id not in ids:
        raise ValueError("Choose an existing AMR block.")

    draft = amr
    movements = {}
    targets = ids if scope == "hierarchy" else [block_id]
    visited = set()
    for target in targets:
        visited.add(target)
        result = optimize_amr(draft, target, axes, grid, dense_box, min_clearance,
                              check_ids=visited if scope == "hierarchy" else None)
        movements[target] = result["axes"]
        draft = result["amr"]

    # Use the same formatting, source rows and decoder as Save AMR. Recalculate
    # parent indices at both depths using exactly the numbers that will be read.
    if draft.get("source_text") is not None:
        source_text = draft["source_text"]
    text = format_amr_payload(draft, source_text)
    encoded = text.encode("utf-8", errors="surrogateescape")
    written = parse_amr_text(encoded.decode("utf-8", errors="surrogateescape"))
    final = _replay(written, grid)
    if written["resize"] != 0 or final != _replay(draft, grid):
        raise ValueError("Serialized AMR coordinates changed the projected parent cells.")
    baseline = _replay(amr, grid)
    blocks, weak_axes, edge_ties = [], [], []
    for target in ids:
        row = {"id": target, "axes": {}, "weak_axes": []}
        for label, projection in (("before", baseline[target]), ("after", final[target])):
            for key in ("nodes", "halvings", "steps"):
                row[label + "_" + key] = [
                    projection[name][key] if name in projection else int(key == "nodes")
                    for name in AXES]
            row[label + "_bottom"] = [
                _bottom(projection[name]["nodes"] - 1)[0] if name in projection else 1
                for name in AXES]
        for name in AXES:
            if name not in final[target]:
                row["axes"][name] = {"inactive": True, "reason": "No active grid on this axis."}
                continue
            after = final[target][name]
            move = movements.get(target, {}).get(name, {})
            reason = move.get("reason", "Outside the selected optimization scope.")
            row["axes"][name] = dict(before=baseline[target][name], after=after,
                                     start_cells=move.get("start_cells", 0),
                                     end_cells=move.get("end_cells", 0), reason=reason)
            if after["steps"] <= 1:
                row["weak_axes"].append(name)
                if target in movements:
                    options = axes.get(name, {})
                    mode = options.get("mode", "center")
                    limit = options.get("max_move", 2)
                    reason = f"{mode}, {limit} parent cells per face. " + reason
                    if after["nodes"] - 1 < 32:
                        reason += " Two halvings with an eight-cell bottom require at least 32 intervals."
                weak_axes.append(dict(block_id=target, axis=name, steps=after["steps"], reason=reason))
            for face in after.get("edge_ties", []):
                edge_ties.append(dict(block_id=target, axis=name, face=face))
        blocks.append(row)
    selected = next(item for item in blocks if item["id"] == block_id)
    return dict(amr=draft, axes=selected["axes"], blocks=blocks, scope=scope,
                changed=draft != amr, baseline_resize=0, weak_axes=weak_axes,
                edge_ties=edge_ties, roundtrip_verified=True)
