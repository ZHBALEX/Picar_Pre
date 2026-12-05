"""Replay static PICAR AMR cell selection for AMR_RESIZE=0."""
from __future__ import annotations

from bisect import bisect_right
from dataclasses import dataclass
from math import isfinite, ulp
from typing import Sequence


@dataclass(frozen=True)
class AxisGrid:
    """One refined axis; low and high are inclusive 1-based parent cell IDs."""

    low: int
    high: int
    nodes: tuple[float, ...]

    @property
    def intervals(self) -> int:
        return len(self.nodes) - 1

    @property
    def node_count(self) -> int:
        return len(self.nodes)


def near_cell_edge(points, cell, value):
    """Flag selectors for which a small rounding change can change the cell."""
    left, right = points[cell - 1], points[cell]
    tolerance = max(1e-8 * (right - left), 8 * max(ulp(left), ulp(right)))
    return min(value - left, right - value) <= tolerance


def cell_selectors(points, low, high, fixed_start=None, fixed_end=None):
    """Encode inclusive 1-based parent cells as interior solver coordinates.

    The mesh covers points[low-1] through points[high]. The written selector
    for the end belongs *inside* the last cell, avoiding ties on its right face.
    """
    if low < 1 or high < low or high >= len(points):
        return None
    lo0, lo1 = points[low - 1], points[low]
    hi0, hi1 = points[high - 1], points[high]
    if low == high:
        # A single parent cell still needs two distinct, ordered input coordinates.
        split = lo0 + (lo1 - lo0) / 2
        lo1 = split if fixed_end is None else fixed_end
        hi0 = split if fixed_start is None else fixed_start
    start = fixed_start if fixed_start is not None else lo0 + (lo1 - lo0) / 2
    end = fixed_end if fixed_end is not None else hi0 + (hi1 - hi0) / 2
    if start >= end:
        return None
    if fixed_start is None and near_cell_edge(points, low, start):
        return None
    if fixed_end is None and near_cell_edge(points, high, end):
        return None
    return start, end


def map_axis(parent_nodes: Sequence[float], start: float, end: float) -> AxisGrid:
    """Refine the parent cells containing both requested ends and all between.

    Pass monotone nodal coordinates from the grid files or a mapped parent
    block. Keep their serialized precision: snapping to a nearby decimal
    boundary changes the owning cell for the VerticalDiamond case.
    """
    if len(parent_nodes) < 2:
        raise ValueError("AMR refinement requires at least two parent nodes")
    if not (isfinite(start) and isfinite(end) and start < end):
        raise ValueError("AMR start and end must be finite and increasing")
    if start < parent_nodes[0] or end > parent_nodes[-1]:
        raise ValueError("AMR block extends outside the parent grid")

    low = bisect_right(parent_nodes, start)
    high = min(bisect_right(parent_nodes, end), len(parent_nodes) - 1)
    nodes = []
    for cell in range(low - 1, high):
        left, right = float(parent_nodes[cell]), float(parent_nodes[cell + 1])
        nodes.extend((left, (left + right) * 0.5))
    nodes.append(float(parent_nodes[high]))
    return AxisGrid(low, high, tuple(nodes))
