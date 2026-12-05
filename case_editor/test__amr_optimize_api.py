from pathlib import Path
from shutil import copytree
from tempfile import TemporaryDirectory
from unittest import TestCase

import numpy as np

from case_editor.amr import parse_amr_text
from case_editor.run_picar_console import _amr_payload, _handle_post_api
from mesh.io import read_mesh


class AmrOptimizeApiTest(TestCase):
    def test_saved_two_layer_candidate_has_unambiguous_parent_cells(self):
        fixture = Path(__file__).parent / "fixtures" / "vertical_diamond"
        with TemporaryDirectory() as directory:
            case = copytree(fixture, Path(directory) / "case")
            path = case / "amr_in.dat"
            path.write_text(
                "0 AMR_RESIZE\n=== AMR Layer 1 ===\n1\n"
                "1 0 9.87 5.45 5.8 12.944 6.55 6.2 0\n"
                "=== AMR Layer 2 ===\n1\n"
                "2 1 9.982000000000001 5.50 5.87 12.188 6.5 6.15 0\n")
            options = {"amr": _amr_payload(case), "block_id": 2, "scope": "hierarchy",
                       "axes": {axis: {"mode": "center", "max_move": 2} for axis in "xyz"}}
            preview = _handle_post_api("/api/amr/optimize", options, case)
            self.assertTrue(preview["roundtrip_verified"])
            self.assertEqual([b["before_nodes"] for b in preview["blocks"]],
                             [[515, 185, 71], [737, 337, 97]])
            for block in preview["blocks"]:
                self.assertGreaterEqual(min(block["after_steps"]), 2)
            _handle_post_api("/api/amr/save", {"amr": preview["amr"]}, case)
            saved = parse_amr_text(path.read_text())
            mesh = read_mesh(case)
            # Independent of the optimizer: identify each saved face by searching
            # actual node coordinates with both tie conventions and precisions.
            for dtype in (np.float64, np.float32):
                for side in ("left", "right"):
                    for i, base in enumerate((mesh.x, mesh.y, mesh.z)):
                        nodes = base.values.astype(dtype)
                        for layer, report in zip(saved["layers"], preview["blocks"]):
                            block = layer["blocks"][0]
                            ends = np.array([block["start"][i], block["end"][i]], dtype=dtype)
                            lo, hi = nodes.searchsorted(ends, side=side)
                            expected = report["axes"]["xyz"[i]]["after"]
                            self.assertEqual((lo, hi), (expected["low"], expected["high"]))
                            coarse = nodes[lo - 1:hi + 1]
                            nodes = np.empty(2 * len(coarse) - 1, dtype=dtype)
                            nodes[::2] = coarse
                            nodes[1::2] = (coarse[1:] + coarse[:-1]) * 0.5
                            self.assertEqual(len(nodes), report["after_nodes"][i])

    def test_vertical_diamond_preview_save_and_replay(self):
        fixture = Path(__file__).parent / "fixtures" / "vertical_diamond"
        with TemporaryDirectory() as directory:
            case = copytree(fixture, Path(directory) / "case")
            path = case / "amr_in.dat"
            original = path.read_bytes()
            axes = {name: {"mode": "center", "max_move": 2} for name in "xyz"}

            def preview():
                return _handle_post_api("/api/amr/optimize", {
                    "amr": _amr_payload(case), "block_id": 1, "axes": axes,
                    "min_clearance": 1,
                }, case)

            result = preview()
            self.assertEqual(path.read_bytes(), original)
            self.assertTrue(result["changed"])
            self.assertEqual([row["before_nodes"] for row in result["blocks"]],
                             [[515, 199, 71], [745, 369, 87]])
            for name, axis in result["axes"].items():
                with self.subTest(axis=name):
                    self.assertLessEqual(abs(axis["start_cells"]), 2)
                    self.assertLessEqual(abs(axis["end_cells"]), 2)
                    self.assertLessEqual(result["dense_box"][name + "0"], axis["after"]["start"])
                    self.assertLessEqual(axis["after"]["end"], result["dense_box"][name + "1"])
            _handle_post_api("/api/amr/save", {"amr": result["amr"]}, case)
            self.assertEqual(_amr_payload(case)["resize"], 0)
            replay = preview()
            self.assertEqual([row["before_nodes"] for row in replay["blocks"]],
                             [row["after_nodes"] for row in result["blocks"]])
