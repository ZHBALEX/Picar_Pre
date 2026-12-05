from pathlib import Path

from case_editor.amr import parse_amr_text
from case_editor.amr_grid import map_axis


def test_vertical_diamond_replays_make_grid():
    # Reference: VerticalDiamond job 23983206, MAKE_GRID with resize disabled.
    folder = Path(__file__).parent / "fixtures" / "vertical_diamond"
    parent = [
        [float(line.split()[1]) for line in (folder / f"{axis}grid.dat").read_text().splitlines()]
        for axis in "xyz"
    ]
    layers = parse_amr_text((folder / "amr_in.dat").read_text())["layers"]
    expected = (
        ((31, 287, 515), (31, 129, 199), (58, 92, 71)),
        ((19, 390, 745), (7, 190, 369), (14, 56, 87)),
    )
    for layer, logged in zip(layers, expected):
        block, = layer["blocks"]
        result = [map_axis(p, lo, hi) for p, lo, hi in zip(parent, block["start"], block["end"])]
        assert tuple((r.low, r.high, r.node_count) for r in result) == logged
        parent = [r.nodes for r in result]


def test_stretched_parent_cells_are_bisected_individually():
    grid = map_axis([0., 1., 3., 4.], 1., 3.5)
    assert (grid.low, grid.high) == (2, 3)
    assert grid.nodes == (1., 2., 3., 3.5, 4.)
    assert grid.intervals == 4


def test_invalid_block_extent():
    for start, end in [(-1, 2), (0.1, 2.1), (1.0, 1.0), (0.1, float("nan"))]:
        try:
            map_axis([0., 1., 2.], start, end)
        except ValueError:
            continue
        raise AssertionError(f"Invalid extent accepted: {start}, {end}")
