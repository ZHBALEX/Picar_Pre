from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from case_editor.amr import parse_amr_text, remove_amr_blocks
from case_editor.run_picar_console import _amr_payload, _handle_post_api


EXAMPLE = (
    b"1 AMR RESIZE\r\nBlock ID | Parent Block\r\n"
    b"=== AMR Layer 1 ===\r\n! layer one\r\n2 ! size\r\n"
    b"1\t1\t1.250000000000001D+00 0 0 10 10 10 0 91 92 ! root\r\n"
    b"4\t1\t0 0 0 3 3 3 0 61 62\r\n"
    b"=== AMR Layer 2 ===\r\n1\r\n"
    b"3\t1\t1.5 1.0 1.0 2.0 2.0 2.0 1 81 82 ! child"
)


class AmrTreeTest(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.case = Path(directory.name)
        self.path = self.case / "amr_in.dat"
        self.path.write_bytes(EXAMPLE)

    def save(self, amr):
        return _handle_post_api("/api/amr/save", {"amr": amr}, self.case)["amr"]

    def test_save_unchanged_preserves_every_byte(self):
        self.save(_amr_payload(self.case))
        self.assertEqual(self.path.read_bytes(), EXAMPLE)

    def test_legacy_repeated_headings_keep_physical_layer_order(self):
        legacy = b"\xef\xbb\xbf" + EXAMPLE.replace(b"=== AMR Layer 2", b"=== AMR Layer 1")
        self.path.write_bytes(legacy)
        draft = _amr_payload(self.case)
        self.assertEqual([layer["layer"] for layer in draft["layers"]], [1, 2])
        self.save(draft)
        self.assertEqual(self.path.read_bytes(), legacy)

    def test_tree_edit_preserves_precision_extensions_and_comments(self):
        draft = _amr_payload(self.case)
        roots, children = [layer["blocks"] for layer in draft["layers"]]
        roots[0]["id"] = 6
        children[0]["parent"] = 4
        new = dict(children[0], id=8, source_id=None, template_id=3)
        children.append(new)
        saved = self.save(draft)
        self.assertEqual([b["id"] for b in saved["layers"][1]["blocks"]], [3, 8])
        output = self.path.read_bytes()
        self.assertIn(b"6\t1\t1.250000000000001D+00", output)
        self.assertIn(b"3\t4\t1.5 1.0 1.0 2.0 2.0 2.0 1 81 82 ! child", output)
        self.assertIn(b"8\t4\t1.5 1.0 1.0 2.0 2.0 2.0 1 81 82", output)
        self.assertEqual(output.count(b"! child"), 1)
        self.assertNotIn(b"\n", output.replace(b"\r\n", b""))
        roots = saved["layers"][0]["blocks"]
        roots[0]["parent"] = 4
        saved["layers"][1]["blocks"].append(roots.pop(0))
        moved = self.save(saved)
        self.assertIn(b"6\t4\t1.250000000000001D+00", self.path.read_bytes())
        moved["layers"] = []
        self.assertEqual(self.save(moved)["block_count"], 0)

    def test_invalid_relations_are_rejected_before_writing(self):
        source = _amr_payload(self.case)
        for key, value in (("id", 4), ("parent", 99), ("parent", 3)):
            with self.subTest(key=key, value=value):
                draft = deepcopy(source)
                draft["layers"][1]["blocks"][0][key] = value
                with self.assertRaises(ValueError):
                    self.save(draft)
                self.assertEqual(self.path.read_bytes(), EXAMPLE)

    def test_branch_cleanup_cascades_and_keeps_other_rows_and_base_parent(self):
        # The retained root's base-grid number equals a deleted block's ID.
        source = (
            "\ufeff1 AMR_RESIZE\r\n=== AMR Layer 1 ===\r\n2 ! roots\r\n"
            "1 0 0 0 0 9 9 9 0\r\n"
            "4\t1\t1.000D+00 0 0 8 8 8 0 91 ! keep\r\n"
            "=== AMR Layer 2 ===\r\n2\r\n"
            "8 1 1 1 1 3 3 3 0\r\n"
            "6 4 2 2 2 7 7 7 0 # keep child\r\n"
            "=== AMR Layer 3 ===\r\n2\r\n"
            "9 8 2 2 2 3 3 3 0\r\n"
            "3 6 3 3 3 5 5 5 1"
        )
        output, removed = remove_amr_blocks(source, {9, 1})
        self.assertEqual(removed, [1, 8, 9])
        self.assertEqual(output, (
            "\ufeff1 AMR_RESIZE\r\n=== AMR Layer 1 ===\r\n1 ! roots\r\n"
            "1\t1\t1.000D+00 0 0 8 8 8 0 91 ! keep\r\n"
            "=== AMR Layer 2 ===\r\n1\r\n"
            "2 1 2 2 2 7 7 7 0 # keep child\r\n"
            "=== AMR Layer 3 ===\r\n1\r\n"
            "3 2 3 3 3 5 5 5 1"
        ))

    def test_branch_cleanup_handles_empty_missing_and_all_root_selections(self):
        source = EXAMPLE.decode()
        self.assertEqual(remove_amr_blocks(source, set()), (source, []))
        with self.assertRaisesRegex(ValueError, "Missing AMR block IDs"):
            remove_amr_blocks(source, {1, 99})
        output, removed = remove_amr_blocks(source, {1, 4})
        self.assertEqual(removed, [1, 4, 3])
        self.assertEqual(parse_amr_text(output), {"resize": 1, "layers": []})
        self.assertIn("! layer one\r\n", output)

    def test_repeated_root_reorder_writes_new_slots_and_keeps_original_records(self):
        header = b"1 AMR_RESIZE\r\n=== AMR Layer 1 ===\r\n5\r\n"
        second_layer = b"=== AMR Layer 2 ===\r\n2\r\n"
        def root_record(slot, original):
            return f"{slot}\t1\t{original}.000D+0 0 0 20 20 20 0 7 {original} ! fish {original}\r\n".encode()

        children = b"6 5 5 1 1 6 2 2 0 8 61 ! child of fifth\r\n7 1 2 1 1 3 2 2 0 8 71 ! child of first"
        self.path.write_bytes(header + b"".join(root_record(i, i) for i in range(1, 6)) + second_layer + children)
        draft = _amr_payload(self.case)
        roots, nested = [layer["blocks"] for layer in draft["layers"]]
        by_source = {b["source_id"]: b for b in roots}
        # Two insertions in a single unsaved draft. Slot IDs change each time;
        # source_id continues to refer to the original row on disk.
        for order in ([1, 5, 2, 3, 4], [5, 1, 2, 3, 4]):
            roots[:] = [by_source[src] for src in order]
            for slot, block in enumerate(roots, 1):
                block["id"] = slot
            nested[0]["parent"] = by_source[5]["id"]
            nested[1]["parent"] = by_source[1]["id"]

        self.save(draft)
        output = self.path.read_bytes()
        expected_roots = b"".join(root_record(slot, src) for slot, src in enumerate([5, 1, 2, 3, 4], 1))
        expected_children = children.replace(b"6 5 ", b"6 1 ", 1).replace(b"7 1 ", b"7 2 ", 1)
        self.assertEqual(output, header + expected_roots + second_layer + expected_children)
        fresh = _amr_payload(self.case)
        self.assertEqual([b["source_id"] for b in fresh["layers"][0]["blocks"]], [1, 2, 3, 4, 5])
        self.assertEqual([b["parent"] for b in fresh["layers"][1]["blocks"]], [1, 2])
        self.save(fresh)
        self.assertEqual(self.path.read_bytes(), output)

    def test_drop_preview_and_save_to_new_case(self):
        self.path.unlink()
        draft = _handle_post_api("/api/amr/parse", {"text": EXAMPLE.decode()}, self.case)
        self.assertFalse(self.path.exists())
        self.save(draft)
        self.assertEqual(self.path.read_bytes(), EXAMPLE)
        with self.assertRaisesRegex(ValueError, "changed on disk"):
            self.save(draft)
