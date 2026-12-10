"""Check static AMR startup bounds with closest-size resizing enabled."""
from copy import deepcopy

from case_editor.amr import _validate
from case_editor.amr_grid import map_axis
from mesh.io import read_mesh


# Table order decides ties between two equally close widths.
WIDTHS = tuple(odd * 2**power for power in range(3, 11) for odd in range(1, 12, 2))


def resize_ready(amr, case_dir, repair=False):
    _validate(amr)
    if amr["resize"] != 1:
        raise ValueError("Select AMR resize 1 for the closest-size check.")
    mesh = read_mesh(case_dir, require_z=False)
    draft = deepcopy(amr)
    for axis, base in enumerate((mesh.x, mesh.y, mesh.z)):
        name = "XYZ"[axis]
        minimum = {}
        while True:
            parents = {}
            retry = False
            for depth, layer in enumerate(draft["layers"]):
                for block in layer["blocks"]:
                    bid = block["id"]
                    parent = block["parent"]
                    start, end = block["start"][axis], block["end"][axis]
                    if base is None or len(base.values) < 2:
                        if start != end:
                            raise ValueError(f"Block {bid} {name}: missing active grid.")
                        continue
                    points = base.values if depth == 0 else parents[parent]
                    requested = map_axis(points, start, end)
                    count = requested.high - requested.low + 1
                    width = min(WIDTHS, key=lambda size: abs(size - count))
                    if bid in minimum:
                        width = min((w for w in WIDTHS if w >= max(minimum[bid], count)), default=0)
                        if not width:
                            raise ValueError(f"Block {bid} {name}: required width exceeds the resize table.")
                    cells = len(points) - 1
                    first = max(5, requested.low - int((width - count) / 2))
                    last = min(first + width - 1, cells - 5)
                    first = last - width + 1
                    if first < 5:
                        if repair and depth:
                            # A refined parent has two intervals per selected grandparent cell.
                            minimum[parent] = (width + 9 + 1) // 2
                            retry = True
                            break
                        raise ValueError(f"Block {bid} {name} in parent {parent}: resize {count} -> {width}, "
                                         f"indices {first}..{last}, allowed 5..{cells - 5}. "
                                         f"Parent needs {width + 9 - cells} more intervals.")
                    if bid in minimum:
                        block["start"][axis] = float(points[first - 1])
                        block["end"][axis] = float(points[last - 1])
                    parents[bid] = map_axis(points, points[first - 1], points[last - 1]).nodes
                if retry:
                    break
            if not retry:
                break
    return draft
