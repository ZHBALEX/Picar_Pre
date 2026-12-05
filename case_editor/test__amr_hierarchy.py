from bisect import bisect_left
from copy import deepcopy
from pathlib import Path
from unittest import TestCase

from case_editor.amr import format_amr_payload, parse_amr_text
from case_editor.amr_hierarchy import optimize_hierarchy


class HierarchyOptimizationTest(TestCase):
    # User's saved geometry after optimizing Block 2 alone.
    source = (
        "0 AMR_RESIZE\n=== AMR Layer 1 ===\n1\n"
        "1 0 9.87 5.45 5.8 12.944 6.55 6.2 0 ! parent\n"
        "=== AMR Layer 2 ===\n1\n"
        "2 1 9.982000000000001 5.5 5.87 12.188 6.5 6.15 0 ! child\n")

    def setUp(self):
        folder = Path(__file__).parent / "fixtures" / "vertical_diamond"
        self.grid = {a: [float(row.split()[1]) for row in
                         (folder / f"{a}grid.dat").read_text().splitlines()] for a in "xyz"}
        self.amr = parse_amr_text(self.source)
        self.dense = dict(x0=9.8, x1=14.408, y0=5.4, y1=6.648, z0=5.5, z1=6.46)

    def preview(self, block, axes=None, scope="hierarchy"):
        return optimize_hierarchy(self.amr, block, axes or {}, self.grid, self.dense,
                                  scope=scope, source_text=self.source)

    def test_hierarchy_from_child_replays_saved_file_with_either_face_convention(self):
        original = deepcopy(self.amr)
        result = self.preview(2)
        self.assertEqual(self.amr, original)
        self.assertTrue(result["roundtrip_verified"])
        self.assertFalse(result["weak_axes"])
        self.assertFalse(result["edge_ties"])
        self.assertEqual(result["amr"], self.preview(1)["amr"])
        self.assertEqual(result["blocks"][0]["before_nodes"], [515, 185, 71])
        self.assertEqual(result["blocks"][0]["after_nodes"], [513, 177, 65])
        self.assertEqual(result["blocks"][1]["after_nodes"], [737, 337, 97])

        text = format_amr_payload(result["amr"], self.source)
        self.assertIn("! parent", text)
        parents = dict(self.grid)
        for layer, row in zip(parse_amr_text(text)["layers"], result["blocks"]):
            block, = layer["blocks"]
            for i, name in enumerate("xyz"):
                # Check the opposite exact-node convention independently of map_axis.
                parent = parents[name]
                first = bisect_left(parent, block["start"][i]) - 1
                last = bisect_left(parent, block["end"][i]) - 1
                axis = row["axes"][name]
                self.assertEqual((first + 1, last + 1), (axis["after"]["low"], axis["after"]["high"]))
                self.assertLessEqual(abs(axis["start_cells"]), 2)
                self.assertLessEqual(abs(axis["end_cells"]), 2)
                self.assertTrue(min(axis["after"]["parent_margin"]) >= 1)
                self.assertGreaterEqual(parent[first] + 1e-12, self.dense[name + "0"])
                self.assertLessEqual(parent[last + 1] - 1e-12, self.dense[name + "1"])
                refined = [v for k in range(first, last + 1)
                           for v in (parent[k], (parent[k] + parent[k + 1]) / 2)]
                parents[name] = refined + [parent[last + 1]]

    def test_selected_scope_reports_weak_parent_and_preserves_it(self):
        projected = self.preview(2, scope="selected")
        self.assertEqual(projected["amr"]["layers"][0], self.amr["layers"][0])
        weak = {(w["block_id"], w["axis"]) for w in projected["weak_axes"]}
        self.assertEqual(weak, {(1, "x"), (1, "z")})

    def test_locked_axis_retains_both_input_faces_for_every_block(self):
        projected = self.preview(2, {"x": {"mode": "locked", "max_move": 2}})
        for old_layer, new_layer in zip(self.amr["layers"], projected["amr"]["layers"]):
            before, after = old_layer["blocks"][0], new_layer["blocks"][0]
            for key in ("start", "end"):
                self.assertEqual(after[key][0], before[key][0])
        self.assertIn((1, "x"), [(w["block_id"], w["axis"]) for w in projected["weak_axes"]])

    def test_two_repairable_dense_violations_in_different_roots(self):
        source = ("0 AMR_RESIZE\n=== AMR Layer 1 ===\n2\n"
                  "1 0 3.5 8.5 0 23.5 26.5 0 0\n"
                  "2 0 37.5 8.5 0 61.5 26.5 0 0\n")
        grid = {"x": list(range(65)), "y": list(range(65)), "z": []}
        dense = dict(x0=4, x1=61, y0=0, y1=64)
        result = optimize_hierarchy(parse_amr_text(source), 1, {}, grid, dense, source_text=source)
        for row in result["blocks"]:
            lo, hi = row["axes"]["x"]["after"]["actual"]
            self.assertGreaterEqual(lo, 4)
            self.assertLessEqual(hi, 61)
