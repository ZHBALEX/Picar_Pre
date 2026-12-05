from copy import deepcopy
from bisect import bisect_left, bisect_right
from pathlib import Path
from unittest import TestCase

from case_editor.amr import format_amr_payload, parse_amr_text
from case_editor.amr_grid import cell_selectors, map_axis
from case_editor.amr_optimize import optimize_amr


class AmrOptimizationTest(TestCase):
    def setUp(self):
        folder = Path(__file__).parent / "fixtures" / "vertical_diamond"
        self.grid = {a: [float(line.split()[1]) for line in (folder / f"{a}grid.dat").read_text().splitlines()]
                     for a in "xyz"}
        self.source = (folder / "amr_in.dat").read_text()
        self.amr = parse_amr_text(self.source)
        self.dense = dict(x0=9.8, x1=14.408, y0=5.4, y1=6.648, z0=5.5, z1=6.46)

    def run_preview(self, settings=None):
        return optimize_amr(self.amr, 1, settings or {}, self.grid, self.dense)

    def test_moves_replay_on_save_and_preserve_child(self):
        self.amr["resize"] = 1
        original = deepcopy(self.amr)
        report = self.run_preview()
        self.assertEqual(self.amr, original)
        self.assertEqual(report["amr"]["resize"], 0)
        self.assertEqual(report["blocks"][0]["before_nodes"], [515, 199, 71])
        self.assertEqual(report["blocks"][0]["after_nodes"], [513, 193, 65])
        self.assertEqual(report["blocks"][1]["after_nodes"], [745, 369, 87])
        self.assertEqual(report["axes"]["x"]["after"]["steps"], 6)
        self.assertEqual(report["axes"]["x"]["after"]["halvings"], 9)
        child = report["amr"]["layers"][1]
        self.assertEqual(child, self.amr["layers"][1])
        for name, axis in report["axes"].items():
            left, right = axis["after"]["actual"]
            self.assertGreaterEqual(left + 1e-12, self.dense[name + "0"])
            self.assertLessEqual(right - 1e-12, self.dense[name + "1"])
            for key in ("start_cells", "end_cells"):
                self.assertLessEqual(abs(axis[key]), 2)
            self.assertGreaterEqual(min(axis["after"]["child_margin"]), 1)
        self.amr = parse_amr_text(format_amr_payload(report["amr"], self.source))
        replay = self.run_preview({a: dict(mode="locked") for a in "xyz"})
        self.assertEqual([b["after_nodes"] for b in report["blocks"]],
                         [b["before_nodes"] for b in replay["blocks"]])

    def test_independent_faces_and_zero_limit(self):
        result = self.run_preview(dict(x=dict(mode="fixed_start"), y=dict(max_move=0),
                                       z=dict(mode="fixed_end")))
        self.assertEqual(result["axes"]["x"]["start_cells"], 0)
        self.assertEqual(result["axes"]["y"]["before"], result["axes"]["y"]["after"])
        self.assertEqual(result["axes"]["z"]["end_cells"], 0)

    def test_saved_selectors_choose_identical_cells_under_both_tie_rules(self):
        result = self.run_preview()
        saved = parse_amr_text(format_amr_payload(result["amr"], self.source))
        block = saved["layers"][0]["blocks"][0]
        for i, name in enumerate("xyz"):
            parent = self.grid[name]
            predicted = result["axes"][name]["after"]
            self.assertEqual(predicted["edge_ties"], [])
            for value, cell in zip((block["start"][i], block["end"][i]),
                                   (predicted["low"], predicted["high"])):
                for search in (bisect_left, bisect_right):
                    self.assertEqual(search(parent, value), cell)
                    self.assertEqual(search(parent, round(value, 10)), cell)
            self.assertEqual(predicted["actual"], [parent[predicted["low"] - 1], parent[predicted["high"]]])

    def test_alignment_only_and_fixed_selector_warning(self):
        # Exactly 16 already-selected cells. The physical faces remain at 16 and 32.
        grid = {a: tuple(range(65)) for a in "xyz"}
        dense = {key: bound for a in "xyz" for key, bound in ((a + "0", 0), (a + "1", 64))}
        row = dict(id=1, parent=0, moving=0, start=[16., 16., 16.], end=[31., 31., 31.])
        amr = dict(resize=0, layers=[dict(layer=1, blocks=[row])])
        options = {"x": {"mode": "fixed_start"}, "y": {"mode": "locked"}}
        result = optimize_amr(amr, 1, options, grid, dense)
        self.assertEqual(result["axes"]["x"]["after"]["edge_ties"], ["start"])
        self.assertEqual(result["axes"]["y"]["after"]["edge_ties"], ["start", "end"])
        aligned = result["axes"]["z"]
        self.assertEqual((aligned["start_cells"], aligned["end_cells"]), (0, 0))
        self.assertEqual(aligned["after"]["actual"], [16., 32.])
        self.assertEqual((aligned["after"]["start"], aligned["after"]["end"]), (16.5, 31.5))
        self.assertFalse(optimize_amr(result["amr"], 1, options, grid, dense)["changed"])

    def test_stretched_single_cell_selectors_remain_ordered(self):
        grid = [0.0, 0.5, 3.75, 5.0]
        for fixed_start, fixed_end in ((None, None), (3.5, None), (None, 0.75)):
            pair = cell_selectors(grid, 2, 2, fixed_start, fixed_end)
            self.assertTrue(grid[1] < pair[0] < pair[1] < grid[2])
            self.assertEqual(map_axis(grid, *pair).intervals, 2)

    def test_dense_constraint_uses_generated_face(self):
        # The Y input ends at 6.640; MAKE_GRID encloses its whole parent cell to 6.648.
        self.dense["y1"] = 6.644
        with self.assertRaisesRegex(ValueError, "dense region"):
            self.run_preview(dict(y=dict(mode="locked")))
        repaired = self.run_preview()
        self.assertLessEqual(repaired["axes"]["y"]["after"]["actual"][1], 6.644)

    def test_unedited_branches_checked_before_global_resize_switch(self):
        sibling = deepcopy(self.amr["layers"][0]["blocks"][0])
        sibling.update(id=3, start=[9.0, 5.5, 5.8])
        self.amr["layers"][0]["blocks"].append(sibling)
        with self.assertRaisesRegex(ValueError, "Block 3.*dense region"):
            self.run_preview()

    def test_minimum_child_clearance_and_invalid_grid(self):
        with self.assertRaisesRegex(ValueError, "clearance"):
            optimize_amr(self.amr, 1, {}, self.grid, self.dense, min_clearance=50)
        self.grid["x"][3] = self.grid["x"][2]
        with self.assertRaisesRegex(ValueError, "strictly increasing"):
            self.run_preview()

    def test_large_origin_cannot_hide_a_one_cell_dense_overrun(self):
        # Here one full cell is smaller than 1e-12 times the coordinate magnitude.
        origin = 1e12
        self.grid["y"] = [origin + i / 32 for i in range(161)]
        self.dense.update(y0=origin + 12 / 32, y1=origin + 142 / 32)
        parent = self.amr["layers"][0]["blocks"][0]
        child = self.amr["layers"][1]["blocks"][0]
        parent["start"][1], parent["end"][1] = origin + 11.5 / 32, origin + 137.5 / 32
        child["start"][1], child["end"][1] = origin + 29.5 / 32, origin + 107.5 / 32
        with self.assertRaisesRegex(ValueError, "dense region"):
            self.run_preview(dict(y=dict(mode="locked")))
