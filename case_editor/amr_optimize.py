"""Bounded AMR face search on the current grid, using the resize=0 projection."""
from __future__ import annotations

from copy import deepcopy
from itertools import product
from math import isfinite, prod

from mesh.optimization import count_quality
from case_editor.amr import _validate
from case_editor.amr_grid import cell_selectors, map_axis, near_cell_edge


AXES = "xyz"


def _whole(value, name, upper=None):
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(f"{name} must be a nonnegative integer.")
    if upper is not None and value > upper:
        raise ValueError(f"{name} exceeds the search limit of {upper} parent cells.")
    return value


def _bottom(intervals):
    """Model the logged eight-cell bottom limit; actual solver levels can differ."""
    available = count_quality(intervals).factor_twos
    steps = min(available, max(0, (intervals // 8).bit_length() - 1))
    return intervals >> steps, steps


def _project(rows, axis, base, selected, override=None):
    result = {}
    for block, parent in rows:
        block_id = block["id"]
        points = base if parent is None else result[parent].nodes
        bounds = (block["start"][axis], block["end"][axis])
        if block_id == selected and override is not None:
            bounds = override
        try:
            result[block_id] = map_axis(points, *bounds)
        except ValueError as exc:
            raise ValueError(f"Block {block_id}, {AXES[axis].upper()} axis: {exc}") from exc
    return result


def _violation(rows, grids, axis, dense, clearance, base, selected, bounds, check_ids=None):
    roundoff = 1e-12 * max(1, abs(dense[0]), abs(dense[1]))
    requested = {}
    for block, parent in rows:
        block_id = block["id"]
        mapped = grids[block_id]
        # Keep coordinate drift tolerable without masking whole cells at large origins.
        edge_spacing = min(mapped.nodes[1] - mapped.nodes[0], mapped.nodes[-1] - mapped.nodes[-2])
        tol = min(roundoff, 1e-4 * edge_spacing)
        low, high = bounds if block_id == selected else (block["start"][axis], block["end"][axis])
        requested[block_id] = low, high
        if check_ids is not None and block_id not in check_ids:
            continue
        if parent is not None:
            outer_low, outer_high = requested[parent]
            if low < outer_low - tol or high > outer_high + tol:
                return f"Block {block_id}'s requested faces cross parent {parent}'s requested bounds."
        if mapped.nodes[0] < dense[0] - tol or mapped.nodes[-1] > dense[1] + tol:
            return f"Block {block_id}'s generated faces extend outside the dense region."
        parent_nodes = base if parent is None else grids[parent].nodes
        margins = (mapped.low - 1, len(parent_nodes) - 1 - mapped.high)
        if min(margins) < clearance:
            return f"Block {block_id} has less than {clearance} parent cells of clearance."
    return None


def _axis_summary(rows, grids, block, parent, base, bounds):
    current = grids[block["id"]]
    parent_nodes = base if parent is None else grids[parent].nodes
    children = [grids[b["id"]] for b, p in rows if p == block["id"]]
    child_margin = None
    if children:
        child_margin = [min(child.low - 1 for child in children),
                        min(current.intervals - child.high for child in children)]
    return dict(start=bounds[0], end=bounds[1], low=current.low, high=current.high,
                nodes=current.node_count, halvings=count_quality(current.intervals).factor_twos,
                steps=_bottom(current.intervals)[1],
                actual=[current.nodes[0], current.nodes[-1]],
                edge_ties=[face for face, cell, value in zip(
                    ("start", "end"), (current.low, current.high), bounds)
                    if near_cell_edge(parent_nodes, cell, value)],
                parent_margin=[current.low - 1, len(parent_nodes) - 1 - current.high],
                child_margin=child_margin)


def _search(rows, block, parent, axis, base, dense, option, clearance, original, weights, check_ids):
    mode = option.get("mode", "center")
    if mode not in ("center", "fixed_start", "fixed_end", "locked"):
        raise ValueError(f"Unknown {AXES[axis].upper()} face mode: {mode}")
    limit = _whole(option.get("max_move", 2), "Maximum face movement", 32)
    offsets = range(-limit, limit + 1)
    starts = (0,) if mode in ("fixed_start", "locked") else offsets
    ends = (0,) if mode in ("fixed_end", "locked") else offsets
    selected = block["id"]
    target = original[selected]
    parent_grid = base if parent is None else original[parent].nodes
    old = (block["start"][axis], block["end"][axis])
    fixed_start = old[0] if limit == 0 or mode in ("locked", "fixed_start") else None
    fixed_end = old[1] if limit == 0 or mode in ("locked", "fixed_end") else None
    before = _axis_summary(rows, original, block, parent, base, old)
    baseline_issue = _violation(rows, original, axis, dense, clearance, base, selected, old)
    if check_ids is not None and baseline_issue:
        # A future block may have its own repairable violation. Every already
        # valid block, along with every processed block, stays protected.
        valid = {b["id"] for b, _ in rows if not _violation(
            rows, original, axis, dense, clearance, base, selected, old, {b["id"]})}
        check_ids = check_ids | valid
        baseline_issue = _violation(rows, original, axis, dense, clearance, base, selected, old, check_ids)
    else:
        check_ids = None
    old_quality = {i: _bottom(g.intervals) for i, g in original.items()}
    old_work = sum(weights[i] * bottom for i, (bottom, _) in old_quality.items())
    best = None
    for dl, dr in product(starts, ends):
        low, high = target.low + dl, target.high + dr
        bounds = cell_selectors(parent_grid, low, high, fixed_start, fixed_end)
        if bounds is None:
            continue
        try:
            maps = _project(rows, axis, base, selected, bounds)
        except ValueError:
            continue
        candidate = maps[selected]
        if (candidate.low, candidate.high) != (low, high):
            continue
        if _violation(rows, maps, axis, dense, clearance, base, selected, bounds, check_ids):
            continue
        quality = {i: _bottom(g.intervals) for i, g in maps.items()}
        work = sum(weights[i] * bottom for i, (bottom, _) in quality.items())
        if not baseline_issue and (dl or dr):
            gains = [levels - old_quality[i][1] for i, (_, levels) in quality.items()]
            if min(gains) < 0 or max(gains) == 0 or work >= old_work:
                continue
        center_shift = (candidate.nodes[0] - target.nodes[0]) + (candidate.nodes[-1] - target.nodes[-1])
        score = (work, max(abs(dl), abs(dr)), abs(center_shift),
                 abs(dl) + abs(dr), candidate.intervals)
        if best is None or score < best[0]:
            best = (score, maps, bounds, dl, dr)
    if best is None:
        issue = baseline_issue or "Unable to encode valid cell selectors."
        raise ValueError(f"{AXES[axis].upper()}: {issue} No feasible setting within the face limits.")
    _, maps, bounds, dl, dr = best
    after = _axis_summary(rows, maps, block, parent, base, bounds)
    if baseline_issue:
        reason = "Restores dense-region and parent clearance constraints."
    elif dl or dr:
        reason = "Reduces estimated bottom-grid work within the face limits."
    elif mode == "locked" or limit == 0:
        reason = "Both input coordinates are fixed."
    else:
        reason = "Retains the cell span and encodes the movable faces inside its outer cells."
    if after["edge_ties"]:
        reason += " Fixed input near a parent grid line: " + ", ".join(after["edge_ties"]) + "."
    return maps, dict(before=before, after=after, start_cells=dl, end_cells=dr, reason=reason)


def optimize_amr(amr, block_id, axes, grid, dense_box, min_clearance=1, *, check_ids=None):
    """Return a new unsaved AMR draft and measurements for every block."""
    _validate(amr)
    if not isinstance(axes, dict) or any(key not in ("x", "y", "z") or not isinstance(value, dict)
                                         for key, value in axes.items()):
        raise ValueError("AMR axis settings must be objects keyed by x, y or z.")
    clearance = _whole(min_clearance, "Minimum clearance")
    draft = deepcopy(amr)
    rows = [(b, b["parent"] if depth else None)
            for depth, layer in enumerate(draft["layers"]) for b in layer["blocks"]]
    match = next(((b, p) for b, p in rows if b["id"] == block_id), None)
    if match is None:
        raise ValueError("Choose an existing AMR block.")
    block, parent = match
    if not dense_box:
        raise ValueError("A dense region is required to optimize AMR.")
    original, current, points, dense = {}, {}, {}, {}
    for axis, name in enumerate(AXES):
        values = grid.get(name)
        points[name] = tuple(float(v) for v in values) if values is not None else ()
        if len(points[name]) < 2:
            if name != "z" or any(b["start"][axis] != b["end"][axis] for b, _ in rows):
                raise ValueError(f"Missing {name.upper()} grid coordinates for the AMR extents.")
            continue
        if not all(isfinite(v) for v in points[name]) or any(
                lo >= hi for lo, hi in zip(points[name], points[name][1:])):
            raise ValueError(f"{name.upper()} coordinates must be finite and strictly increasing.")
        bounds = (dense_box.get(name + "0"), dense_box.get(name + "1"))
        if any(v is None or not isfinite(v) for v in bounds) or bounds[0] >= bounds[1]:
            raise ValueError(f"A valid {name.upper()} dense region is required.")
        dense[name] = bounds
        original[name] = _project(rows, axis, points[name], block_id)
        current[name] = original[name]
    reports = {}
    for axis, name in enumerate(AXES):
        if name not in original:
            reports[name] = dict(inactive=True, reason="No active grid on this axis.")
            continue
        weights = {b["id"]: prod(_bottom(maps[b["id"]].intervals)[0]
                                  for other, maps in current.items() if other != name)
                   for b, _ in rows}
        current[name], report = _search(rows, block, parent, axis, points[name], dense[name],
                                        axes.get(name, {}), clearance, original[name], weights, check_ids)
        reports[name] = report
        block["start"][axis], block["end"][axis] = report["after"]["start"], report["after"]["end"]
    blocks = []
    for b, _ in rows:
        item = dict(id=b["id"])
        for label, all_axes in (("before", original), ("after", current)):
            dims = [all_axes[a][b["id"]].node_count if a in all_axes else 1 for a in AXES]
            item[label + "_nodes"] = dims
            item[label + "_halvings"] = [count_quality(n - 1).factor_twos if n > 1 else 0 for n in dims]
            item[label + "_bottom"] = [_bottom(n - 1)[0] if n > 1 else 1 for n in dims]
        blocks.append(item)
    draft["resize"] = 0
    return dict(amr=draft, changed=draft != amr, axes=reports, blocks=blocks, baseline_resize=0)
