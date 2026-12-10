"""Read, validate and edit PICAR's layered amr_in.dat records in place."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from hashlib import sha256
import math
from pathlib import Path
import re
from tempfile import NamedTemporaryFile


_HEADER = re.compile(r"^\ufeff?\s*=*\s*AMR\s+Layer\s+(\d+)\b", re.I)
_RESIZE = re.compile(r"\bAMR[_ ]RESIZE\b", re.I)
_DEFAULT_PREAMBLE = (
    "1               AMR_RESIZE (0 do not resize, 1 use the closest multigrid-able size, "
    "2 use a larger multigrid-able size)\n\n"
    "Block ID | Parent Block\t| Point_start \tPoint_end|AMR_moving\n"
)


def _fields(line):
    return list(re.finditer(r"[^\s\ufeff]+", re.split(r"[!#]", line, maxsplit=1)[0]))


def _int(value):
    if isinstance(value, bool) or not re.fullmatch(r"[+-]?\d+", str(value)):
        raise ValueError(f"Expected an AMR integer, got {value!r}")
    return int(value)


def _float(value):
    value = float(str(value).lower().replace("d", "e"))
    if not math.isfinite(value):
        raise ValueError("AMR coordinates must be finite")
    return value


def _block(line):
    tokens = [t.group() for t in _fields(line)]
    if len(tokens) < 9:
        raise ValueError("AMR block row requires at least nine fields")
    return {"id": _int(tokens[0]), "source_id": _int(tokens[0]), "parent": _int(tokens[1]),
            "start": [_float(v) for v in tokens[2:5]], "end": [_float(v) for v in tokens[5:8]],
            "moving": _int(tokens[8])}


@dataclass
class _Layer:
    number: int
    header: int
    end: int
    count: int
    rows: list[int]


class _Document:
    def __init__(self, text):
        self.lines = text.splitlines(keepends=True)
        self.newline = "\r\n" if "\r\n" in text else "\n"
        self.layers = []
        self.rows = {}
        self.resize = None
        headers = []
        for i, line in enumerate(self.lines):
            match = _HEADER.match(line)
            if match:
                # Some older solver cases repeat the heading "Layer 1"; records
                # still occur in depth order. Keep their original headings on save.
                headers.append(i)
            elif not headers and _RESIZE.search(line) and _fields(line):
                self.resize = i
        for number, header in enumerate(headers, 1):
            end = headers[number] if number < len(headers) else len(self.lines)
            data = [i for i in range(header + 1, end) if _fields(self.lines[i])]
            if not data:
                raise ValueError(f"Layer {number} is missing its block count")
            count, *rows = data
            if _int(_fields(self.lines[count])[0].group()) != len(rows):
                raise ValueError(f"AMR layer {number} block count disagrees with its rows")
            self.layers.append(_Layer(number, header, end, count, rows))
            for row in rows:
                b = _block(self.lines[row])
                if b["id"] in self.rows:
                    raise ValueError(f"Duplicate AMR block ID {b['id']}")
                self.rows[b["id"]] = row
        if text.strip() and not headers and self.resize is None:
            raise ValueError("Unrecognized amr_in.dat layout")

    def payload(self):
        resize = _int(_fields(self.lines[self.resize])[0].group()) if self.resize is not None else 0
        return {"resize": resize, "layers": [
            {"layer": layer.number, "blocks": [_block(self.lines[i]) for i in layer.rows]}
            for layer in self.layers
        ]}


def parse_amr_text(text):
    return _Document(text).payload()


def _values(block):
    start, end = block.get("start"), block.get("end")
    if not all(isinstance(v, list) and len(v) == 3 for v in (start, end)):
        raise ValueError("AMR start and end must each have three coordinates")
    return [_int(block["id"]), _int(block["parent"]), *map(_float, start + end), _int(block["moving"])]


def _validate(payload):
    layers = payload.get("layers")
    if not isinstance(layers, list):
        raise ValueError("AMR layers must be a list")
    seen, parents = set(), set()
    for n, layer in enumerate(layers, 1):
        if _int(layer.get("layer", n)) != n or not isinstance(layer.get("blocks"), list):
            raise ValueError("AMR layers must be in order starting at 1")
        current = set()
        for block in layer["blocks"]:
            block_id, parent, *_ = _values(block)
            if block_id <= 0 or block_id in seen:
                raise ValueError(f"Invalid or duplicate AMR block ID {block_id}")
            if parent < 0 or (n > 1 and parent not in parents):
                raise ValueError(f"Invalid parent {parent} for block {block_id} in layer {n}")
            current.add(block_id)
            seen.add(block_id)
        parents = current


def _edit(line, values):
    """Replace only changed numeric tokens. Preserve other fields and comments."""
    changes = {i: value for i, (t, value) in enumerate(zip(_fields(line), values))
               if _float(t.group()) != value}
    return _replace_tokens(line, changes)


def _replace_tokens(line, changes):
    tokens = _fields(line)
    for i in sorted(changes, reverse=True):
        token = tokens[i]
        line = line[:token.start()] + str(changes[i]) + line[token.end():]
    return line


def remove_amr_blocks(text: str, selected: set[int]) -> tuple[str, list[int]]:
    """Remove selected branches and return their original IDs in file order."""
    if not selected:
        return text, []
    doc = _Document(text)
    if missing := selected - doc.rows.keys():
        raise ValueError(f"Missing AMR block IDs {sorted(missing)}")
    payload = doc.payload()
    _validate(payload)
    removed = set(selected)
    new_ids = {}
    for layer in payload["layers"]:
        nested = layer["layer"] > 1
        kept = []
        for block in layer["blocks"]:
            original, parent = block["id"], block["parent"]
            if original in removed or (nested and parent in removed):
                removed.add(original)
                continue
            new_ids[original] = len(new_ids) + 1
            block["id"] = new_ids[original]
            if nested:
                block["parent"] = new_ids[parent]
            kept.append(block)
        layer["blocks"] = kept
    payload["layers"] = [layer for layer in payload["layers"] if layer["blocks"]]
    return format_amr_payload(payload, text), [original for original in doc.rows if original in removed]


def duplicate_amr_blocks(text, selected, offset):
    doc = _Document(text)
    if missing := set(selected) - doc.rows.keys():
        raise ValueError(f"Missing AMR block IDs {sorted(missing)}")
    # Number the final file by layer and row. Each layer's copies follow its
    # originals, so inserting copies also shifts real IDs on deeper layers.
    originals, new_ids = {}, {}
    next_id = 1
    for layer in doc.layers:
        ids = [_block(doc.lines[row])["id"] for row in layer.rows]
        for block_id in ids:
            originals[block_id] = next_id
            next_id += 1
        for block_id in ids:
            if block_id in selected:
                new_ids[block_id] = next_id
                next_id += 1
    delta = [Decimal(str(value)) for value in offset]
    additions = {}
    for layer in doc.layers:
        for row in layer.rows:
            block = _block(doc.lines[row])
            b, parent = block["id"], block["parent"]
            changes = {}
            if originals[b] != b:
                changes[0] = originals[b]
            if layer.number > 1:
                if parent not in originals:
                    raise ValueError(f"Block {b} has unknown parent {parent}")
                if originals[parent] != parent:
                    changes[1] = originals[parent]
            line = doc.lines[row]
            doc.lines[row] = _replace_tokens(line, changes)
            if b in new_ids:
                changes[0] = new_ids[b]
                for i, token in enumerate(_fields(line)[2:8]):
                    if delta[i % 3]:
                        coord = Decimal(token.group().lower().replace("d", "e"))
                        shifted = (coord + delta[i % 3]).normalize()
                        changes[i + 2] = format(shifted, "f" if -6 <= shifted.adjusted() <= 16 else "g")
                additions[row] = _replace_tokens(line, changes)
    for layer in reversed(doc.layers):
        copies = [additions[i].rstrip("\r\n") + doc.newline for i in layer.rows if i in additions]
        if copies:
            doc.lines[layer.count] = _edit(doc.lines[layer.count], [len(layer.rows) + len(copies)])
            last = layer.rows[-1]
            if not doc.lines[last].endswith(("\r", "\n")):
                doc.lines[last] += doc.newline
            doc.lines[last+1:last+1] = copies
    return "".join(doc.lines), new_ids


def format_amr_payload(payload, source_text=None):
    _validate(payload)
    doc = _Document(source_text if source_text is not None else _DEFAULT_PREAMBLE)
    resize = _int(payload.get("resize", 1))
    preamble_end = doc.layers[0].header if doc.layers else len(doc.lines)
    output = doc.lines[:preamble_end]
    if doc.resize is not None:
        output[doc.resize] = _edit(output[doc.resize], [resize])
    elif resize or (not output and payload["layers"]):
        output.insert(0, f"{resize}               AMR_RESIZE{doc.newline}")

    used_sources = set()
    layers = payload["layers"]
    old_layers = {layer.number: layer for layer in doc.layers}
    for n, layer in enumerate(layers, 1):
        old = old_layers.get(n)
        rendered = []
        for block in layer["blocks"]:
            values = _values(block)
            source = block.get("source_id", values[0] if values[0] in doc.rows else None)
            template = source if source is not None else block.get("template_id")
            if template is not None and template not in doc.rows:
                raise ValueError(f"Original AMR block {template} is missing. Reload the case.")
            if source is not None:
                if source in used_sources:
                    raise ValueError(f"AMR block {source} was reused twice as an existing block")
                used_sources.add(source)
            if template is not None:
                row = doc.rows[template]
            else:
                row = old.rows[0] if old and old.rows else next(iter(doc.rows.values()), None)
            if row is None:
                line = "{}\t{}\t{} {} {}\t\t{} {} {}\t\t{}".format(*values) + doc.newline
            else:
                line = doc.lines[row]
                if source is None:
                    # Inherit any extension fields. A source row's annotation belongs to it alone.
                    line = re.split(r"[!#]", line, maxsplit=1)[0].rstrip() + doc.newline
                line = _edit(line, values)
            rendered.append(line)
        if old is None:
            output.extend([f"======================== AMR Layer {n} ==========================================={doc.newline}",
                           f"{len(rendered)}{doc.newline}", *rendered])
            continue
        output.extend(doc.lines[old.header:old.count])
        output.append(_edit(doc.lines[old.count], [len(rendered)]))
        cursor = old.count + 1
        for index, row in enumerate(old.rows):
            output.extend(doc.lines[cursor:row])
            if index < len(rendered):
                output.append(rendered[index])
            cursor = row + 1
        output.extend(rendered[len(old.rows):])
        output.extend(doc.lines[cursor:old.end])
    # Keep standalone annotations from removed layers.
    for old in doc.layers:
        if old.number > len(layers):
            output.extend(line for line in doc.lines[old.header+1:old.end]
                          if line.lstrip().startswith(("!", "#")))
    return "".join(line if i == len(output)-1 or line.endswith(("\n", "\r")) else line + doc.newline
                   for i, line in enumerate(output))


def revision(data):
    return sha256(data).hexdigest() if data is not None else None


def save_amr(path: Path, payload):
    raw = path.read_bytes() if path.exists() else None
    if "revision" in payload and payload["revision"] != revision(raw):
        raise ValueError("amr_in.dat changed on disk. Reload the case before saving.")
    text = payload.get("source_text")
    if text is None and raw is not None:
        text = raw.decode("utf-8", errors="surrogateescape")
    data = format_amr_payload(payload, text).encode("utf-8", errors="surrogateescape")
    written = parse_amr_text(data.decode("utf-8", errors="surrogateescape"))
    if written["resize"] == 1 and written["layers"] and all(
        (path.parent / name).is_file() for name in ("xgrid.dat", "ygrid.dat")
    ):
        from case_editor.amr_resize import resize_ready
        resize_ready(written, path.parent)
    if data == raw:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, prefix=".amr-", delete=False) as f:
        temp = Path(f.name)
    try:
        temp.write_bytes(data)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
