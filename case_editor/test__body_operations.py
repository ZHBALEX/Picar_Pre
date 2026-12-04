from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

import numpy as np

from case_editor.amr import revision as amr_revision
from case_editor import body_operations
from case_editor.body_operations import surface_revision
from case_editor.canonical_body_editor import canonical_from_bodies, read_canonical_body, write_canonical_body
from case_editor.probe import parse_probe_text
from case_editor.run_picar_console import _handle_post_api, _parse_amr_text
from case_editor.test__console_imports import _fort_bytes
from geometry.unstructure_surface.modeling import make_ellipse_2d, make_rectangle_2d
from geometry.unstructure_surface.surface import read_surface, write_surface


class BodyOperationsTest(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.case = Path(tmp.name)
        self.surface = self.case / "unstruc_surface_in.dat"
        self.canonical = self.case / "canonical_body_in.dat"
        self.probes = self.case / "probe_in.dat"
        self.amr = self.case / "amr_in.dat"
        self.bodies = [make_rectangle_2d(), make_ellipse_2d(n=7)]
        write_surface(self.surface, self.bodies, write_final_sentinel=False)
        self.bodies = read_surface(self.surface)
        config = canonical_from_bodies(self.bodies)
        config.bodies[1].zone_max = 2
        write_canonical_body(self.canonical, config)
        self.probes.write_text("! marker probes\n3\n1 2 2 ! body\n2 5 6 ! node\n"
                               "! fluid probes\n1\n0.12345678901234 1 2\n")
        self.amr.write_text("1 AMR_RESIZE\n=== AMR Layer 1 ===\n1\n"
                            "1 0 -2 -2 -2 2 2 2 1 91 92 ! moving\n"
                            "=== AMR Layer 2 ===\n1\n2 1 -1 -1 -1 1 1 1 0 93 94")
        self.fort = self.case / "fort.41"
        self.fort.write_bytes(_fort_bytes(4, vector=(1, 2, 3)))

    def edit(self, op, ids, **kwargs):
        return _handle_post_api("/api/geometry/" + op, {"body_ids": ids, **kwargs}, self.case)

    def snapshot(self):
        return {p.name: p.read_bytes() for p in self.case.iterdir()}

    def remove(self, ids, **kwargs):
        return self.edit("remove", ids, revision=surface_revision(self.surface), **kwargs)

    def test_remove_mixed_fish_and_explicit_amr_after_duplication(self):
        config = canonical_from_bodies(self.bodies, nbody_solid=1, nbody_membrane=1)
        write_canonical_body(self.canonical, config)
        self.probes.write_bytes(self.probes.read_bytes().replace(b"2 5 6", b"2 2 6"))
        (self.case / "fort.42").write_bytes(_fort_bytes(7))
        before = self.snapshot()
        duplicate = self.edit("duplicate", [1, 2], include_probes=True, include_fort=True,
                              amr_block_ids=[1, 2], amr_revision=amr_revision(self.amr.read_bytes()),
                              offset=[1.1, 0, 0.3])
        self.assertEqual(duplicate["surface_revision"], surface_revision(self.surface))
        self.assertEqual(duplicate["amr_revision"], amr_revision(self.amr.read_bytes()))
        result = self.remove([2, 4], amr_block_ids=[2, 4], amr_revision=amr_revision(self.amr.read_bytes()))
        self.assertEqual(result["selected_ids"], [])
        self.assertEqual(result["original_ids"], {1: 1, 3: 2})
        self.assertEqual(result["removed_ids"], [2, 4])
        self.assertEqual(result["removed_amr_ids"], [2, 4])
        after = self.snapshot()
        self.assertEqual(after.pop("amr_in.dat").splitlines(), before.pop("amr_in.dat").splitlines())
        self.assertEqual(after, before)

    def test_remove_compacts_sparse_forts_and_remaps_probes(self):
        bodies = self.bodies + [make_ellipse_2d(n=9)]
        write_surface(self.surface, bodies)
        write_canonical_body(self.canonical, canonical_from_bodies(bodies, nbody_solid=1, nbody_membrane=2))
        self.fort.rename(self.case / "fort.51")
        motion = _fort_bytes(9)
        (self.case / "fort.53").write_bytes(motion)
        extra = self.case / "fort.54"
        extra.write_bytes(b"unassigned")
        amr = self.amr.read_bytes()
        self.remove([1], fort_start=51)
        self.assertFalse((self.case / "fort.51").exists())
        self.assertEqual((self.case / "fort.52").read_bytes(), motion)
        self.assertFalse((self.case / "fort.53").exists())
        self.assertEqual(extra.read_bytes(), b"unassigned")
        self.assertEqual([b.node_count for b in read_surface(self.surface)], [7, 9])
        remaining = read_canonical_body(self.canonical)
        self.assertEqual((remaining.nbody_solid, remaining.nbody_membrane), (0, 2))
        self.assertEqual([b.nodes for b in remaining.bodies], [7, 9])
        probes = parse_probe_text(self.probes.read_text())
        self.assertEqual(probes.marker_bodies, [1, 1])
        self.assertEqual(probes.marker_refs, [5, 6])
        self.assertEqual(self.amr.read_bytes(), amr)

    def test_remove_last_body_preserves_fluid_probes_and_amr(self):
        fluid = self.probes.read_bytes().split(b"! fluid probes")[1]
        self.remove([2])
        self.assertEqual(parse_probe_text(self.probes.read_text()).marker_refs, [2])
        result = self.remove([1])
        self.assertEqual(result["original_ids"], {})
        self.assertEqual(read_surface(self.surface), [])
        canonical = read_canonical_body(self.canonical)
        self.assertEqual((canonical.nbody, canonical.nbody_solid, canonical.nbody_membrane), (0, 0, 0))
        self.assertEqual(parse_probe_text(self.probes.read_text()).marker_count, 0)
        self.assertEqual(self.probes.read_bytes().split(b"! fluid probes")[1], fluid)
        self.assertFalse(self.fort.exists())
        self.assertEqual(result["removed_amr_ids"], [])

    def test_remove_appended_surfaces_before_setup_sync(self):
        canonical = self.canonical.read_bytes()
        _handle_post_api("/api/geometry/save-surface", {
            "mode": "append", "content": self.surface.read_text(),
        }, self.case)
        self.assertEqual(len(read_surface(self.surface)), 4)
        self.assertEqual(self.canonical.read_bytes(), canonical)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "Setup Sync"):
            self.remove([3])
        self.assertEqual(self.snapshot(), before)
        self.remove([3, 4])
        self.assertEqual([b.node_count for b in read_surface(self.surface)], [4, 7])
        self.assertEqual(self.canonical.read_bytes(), canonical)
        for name in ("probe_in.dat", "fort.41", "amr_in.dat"):
            self.assertEqual((self.case / name).read_bytes(), before[name])

    def test_remove_appended_bodies_verifies_canonical_prefix(self):
        _handle_post_api("/api/geometry/save-surface", {
            "mode": "append", "content": self.surface.read_text(),
        }, self.case)
        config = canonical_from_bodies(list(reversed(self.bodies)))
        write_canonical_body(self.canonical, config)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "Setup Sync"):
            self.remove([3, 4])
        self.assertEqual(self.snapshot(), before)
        write_canonical_body(self.canonical, canonical_from_bodies(self.bodies))
        self.remove([1, 3, 4])
        self.assertEqual([b.node_count for b in read_surface(self.surface)], [7])
        self.assertEqual([b.nodes for b in read_canonical_body(self.canonical).bodies], [7])
        self.assertEqual(parse_probe_text(self.probes.read_text()).marker_bodies, [1, 1])

    def test_remove_rejects_stale_selections_and_invalid_fort_before_writing(self):
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "Reload"):
            self.edit("remove", [1])
        with self.assertRaisesRegex(ValueError, "Reload"):
            self.edit("remove", [1], revision="old")
        for kwargs in ({}, {"amr_revision": "old"}):
            with self.assertRaisesRegex(ValueError, "Reload"):
                self.remove([1], amr_block_ids=[1], **kwargs)
        with self.assertRaisesRegex(ValueError, "Reload"):
            self.edit("duplicate", [1], amr_block_ids=[1], amr_revision="old")
        with self.assertRaises(ValueError):
            self.remove([1], amr_block_ids=[99], amr_revision=amr_revision(self.amr.read_bytes()))
        self.assertEqual(self.snapshot(), before)
        self.fort.write_bytes(_fort_bytes(7))
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "fort.41 node count"):
            self.remove([1])
        self.assertEqual(self.snapshot(), before)

    def test_remove_rolls_back_all_files_on_install_error(self):
        before = self.snapshot()
        replace = Path.replace
        def fail_amr(path, dest):
            if dest == self.amr and path.parent.name.startswith(".body-edit-"):
                raise OSError("install failed")
            return replace(path, dest)
        with patch.object(Path, "replace", fail_amr), self.assertRaisesRegex(OSError, "install failed"):
            self.remove([1], amr_block_ids=[1], amr_revision=amr_revision(self.amr.read_bytes()))
        self.assertEqual(self.snapshot(), before)

    def test_remove_detects_amr_saved_externally_while_forts_are_staging(self):
        before = self.snapshot()
        stage_forts = body_operations._stage_forts
        external_edit = before["amr_in.dat"] + b"\r\n! another edit\r\n"
        def update_amr(*args):
            self.amr.write_bytes(external_edit)
            return stage_forts(*args)
        with patch.object(body_operations, "_stage_forts", update_amr), self.assertRaisesRegex(ValueError, "AMR changed"):
            self.remove([1], amr_block_ids=[1], amr_revision=amr_revision(before["amr_in.dat"]))
        before["amr_in.dat"] = external_edit
        self.assertEqual(self.snapshot(), before)

    def test_swap_twice_with_sparse_forts(self):
        before = self.snapshot()
        revision = surface_revision(self.surface)
        result = self.edit("swap", [1, 2], include_fort=True, revision=revision)
        self.assertEqual(result["selected_ids"], [2, 1])
        self.assertFalse(self.fort.exists())
        self.assertEqual((self.case / "fort.42").read_bytes(), before["fort.41"])
        np.testing.assert_array_equal(read_surface(self.surface)[0].nodes, self.bodies[1].nodes)
        self.assertEqual(read_canonical_body(self.canonical).bodies[0].zone_max, 2)
        self.assertEqual(parse_probe_text(self.probes.read_text()).marker_bodies, [2, 1, 1])
        with self.assertRaisesRegex(ValueError, "Reload"):
            self.edit("swap", [1, 2], revision=revision)
        self.edit("swap", [1, 2], include_fort=True)
        self.assertEqual(self.snapshot(), before)

    def test_geometry_only_swap_and_duplicate(self):
        before = self.snapshot()
        self.edit("swap", [2, 1])
        self.edit("duplicate", [2])
        self.assertEqual(self.fort.read_bytes(), before["fort.41"])
        self.assertFalse((self.case / "fort.43").exists())
        self.assertEqual(self.amr.read_bytes(), before["amr_in.dat"])
        same = read_surface(self.surface)
        np.testing.assert_array_equal(same[2].nodes, same[1].nodes)
        self.assertEqual(read_canonical_body(self.canonical).nbody_solid, 3)

    def test_insert_body_shifts_intermediate_slots_and_sparse_forts(self):
        third = make_ellipse_2d(n=9)
        bodies = self.bodies + [third]
        write_surface(self.surface, bodies, write_final_sentinel=False)
        write_canonical_body(self.canonical, canonical_from_bodies(bodies))
        last_fort = self.case / "fort.43"
        last_fort.write_bytes(_fort_bytes(9))
        before = self.snapshot()
        move = self.edit("move", [1], destination=3, include_fort=True)
        self.assertEqual(move["original_ids"], {2: 1, 3: 2, 1: 3})
        self.assertEqual(move["selected_ids"], [3])
        self.assertEqual([b.node_count for b in read_surface(self.surface)], [7, 9, 4])
        self.assertEqual([b.nodes for b in read_canonical_body(self.canonical).bodies], [7, 9, 4])
        self.assertEqual(parse_probe_text(self.probes.read_text()).marker_bodies, [3, 1, 1])
        self.assertFalse(self.fort.exists())
        self.assertEqual((self.case / "fort.42").read_bytes(), before["fort.43"])
        self.assertEqual(last_fort.read_bytes(), before["fort.41"])
        self.edit("move", [3], destination=1, include_fort=True)
        self.assertEqual(self.snapshot(), before)
        self.edit("move", [1], destination=3, include_fort=False)
        self.assertEqual(self.fort.read_bytes(), before["fort.41"])
        self.assertEqual(last_fort.read_bytes(), before["fort.43"])

    def test_insert_across_boundary_requires_confirmation(self):
        config = canonical_from_bodies(self.bodies, nbody_solid=1, nbody_membrane=1)
        write_canonical_body(self.canonical, config)
        before = self.snapshot()
        result = self.edit("move", [1], destination=2)
        self.assertIn("membrane slot 2", result["confirm_type_change"])
        self.assertIn("solid slot 1", result["confirm_type_change"])
        self.assertEqual(self.snapshot(), before)
        for slot in (0, 3, "2"):
            with self.assertRaisesRegex(ValueError, "destination slot"):
                self.edit("move", [1], destination=slot)
        self.assertEqual(self.snapshot(), before)
        self.edit("move", [1], destination=2, allow_type_change=True)
        self.assertEqual([b.node_count for b in read_surface(self.surface)], [7, 4])

    def test_single_surface_only_with_nonsequential_node_ids(self):
        for path in (self.canonical, self.probes, self.amr, self.fort):
            path.unlink()
        self.surface.write_bytes(b" \r\n 3 1\r\n 4 1.1234567890123457 2\r\n 3\r\n"
                                 b" 8 2 3 4\r\n 12 3 4 5\r\n 6 4 8 12")
        self.edit("duplicate", [1])
        first, second = read_surface(self.surface)
        np.testing.assert_array_equal(first.nodes, second.nodes)
        np.testing.assert_array_equal(second.elems, [[6, 4, 8, 12]])
        self.assertEqual(self.surface.read_bytes().count(b"1.1234567890123457"), 2)
        self.assertEqual(list(self.case.iterdir()), [self.surface])

    def test_mixed_type_swap_after_confirmation_and_custom_fort_start(self):
        config = canonical_from_bodies(self.bodies, nbody_solid=1, nbody_membrane=1)
        write_canonical_body(self.canonical, config)
        motion = self.fort.read_bytes()
        self.fort.rename(self.case / "fort.51")
        result = self.edit("swap", [2, 1], include_fort=True, fort_start=51, allow_type_change=True)
        self.assertEqual(result["original_ids"], {2: 1, 1: 2})
        self.assertEqual((self.case / "fort.52").read_bytes(), motion)
        self.assertFalse((self.case / "fort.51").exists())
        self.assertEqual(read_canonical_body(self.canonical).nbody_solid, 1)

    def test_duplicate_mixed_group_with_dependencies(self):
        config = canonical_from_bodies(self.bodies, nbody_solid=1, nbody_membrane=1)
        write_canonical_body(self.canonical, config)
        (self.case / "fort.42").write_bytes(_fort_bytes(7, vector=(4, 5, 6)))
        before = self.snapshot()
        self.assertIn("confirm_type_change", self.edit("swap", [1, 2]))
        self.assertEqual(self.snapshot(), before)
        result = self.edit("duplicate", [1, 2], include_fort=True, include_probes=True,
                           amr_block_ids=[1, 2], offset=[5, 0, -0.25])
        self.assertEqual(result["copies"], {1: 2, 2: 4})
        self.assertEqual(result["original_ids"], {1: 1, 2: 3})
        bodies = read_surface(self.surface)
        for i in (0, 2):
            np.testing.assert_array_equal(bodies[i+1].points, bodies[i].points + [5, 0, -0.25])
            np.testing.assert_array_equal(bodies[i+1].elems, bodies[i].elems)
        self.assertEqual((self.case / "fort.43").read_bytes(), before["fort.42"])
        self.assertEqual((self.case / "fort.44").read_bytes(), before["fort.42"])
        self.assertEqual((self.case / "fort.42").read_bytes(), before["fort.41"])
        self.fort.write_bytes(b"independent")
        self.assertEqual((self.case / "fort.42").read_bytes(), before["fort.41"])
        self.assertEqual(read_canonical_body(self.canonical).nbody_membrane, 2)
        spec = parse_probe_text(self.probes.read_text())
        self.assertEqual(spec.marker_bodies, [1, 3, 3, 2, 4, 4])
        self.assertEqual(spec.marker_refs, [2, 5, 6, 2, 5, 6])
        self.assertIn("0.12345678901234 1 2", self.probes.read_text())
        layers = _parse_amr_text(self.amr.read_text())["layers"]
        self.assertEqual([b["id"] for layer in layers for b in layer["blocks"]], [1, 2, 3, 4])
        self.assertEqual(result["amr_copies"], {1: 2, 2: 4})
        self.assertEqual(layers[1]["blocks"][1]["parent"], 1)
        self.assertEqual(layers[1]["blocks"][1]["start"], [4, -1, -1.25])
        self.assertEqual(self.amr.read_text().count("91 92 ! moving"), 2)
        self.assertEqual(self.amr.read_text().count("93 94"), 2)

    def test_invalid_requests_leave_files_intact(self):
        for ids, kwargs in [([0], {}), ([1, 1], {}), ([1], {"amr_block_ids": [3]}),
                            ([1], {"amr_block_ids": [2], "offset": [float("nan"), 0, 0]})]:
            with self.subTest(ids=ids, kwargs=kwargs):
                before = self.snapshot()
                with self.assertRaises(ValueError):
                    self.edit("duplicate", ids, **kwargs)
                self.assertEqual(self.snapshot(), before)
        (self.case / "fort.43").write_bytes(b"occupied")
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "fort.43"):
            self.edit("duplicate", [1])
        self.assertEqual(self.snapshot(), before)
        self.fort.write_bytes(_fort_bytes(1))
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "node count"):
            self.edit("swap", [1, 2], include_fort=True)
        self.assertEqual(self.snapshot(), before)

    def test_schooling_amr_copies_inherit_parent_and_use_decimal_offsets(self):
        header = b"1 AMR_RESIZE\r\n=== AMR Layer 1 ===\r\n"
        source = b"1\t1\t9.97 5.8 5.87\t\t11.05 6.2 6.12\t\t0\r\n"
        self.amr.write_bytes(header + b"1\r\n" + source)
        for delta in ([2.2, 0, 0], [1.1, 0.3, 0], [1.1, -0.3, 0]):
            self.edit("duplicate", [1], amr_block_ids=[1], offset=delta)
        self.assertEqual(self.amr.read_bytes(), header + b"4\r\n" + source
                         + b"2\t1\t12.17 5.8 5.87\t\t13.25 6.2 6.12\t\t0\r\n"
                         + b"3\t1\t11.07 6.1 5.87\t\t12.15 6.5 6.12\t\t0\r\n"
                         + b"4\t1\t11.07 5.5 5.87\t\t12.15 5.9 6.12\t\t0\r\n")

    def test_duplicate_amr_uses_same_legacy_layout_as_tree(self):
        original = (b"\xef\xbb\xbf1 AMR RESIZE\r\n=== amr layer 1 ===\r\n# count follows\r\n"
                    b"1 # count\r\n1 1 9.97 5.8 5.87 11.05 6.2 6.12 0 3 4 # school\r\n"
                    b"=== amr layer 1 ===\r\n1\r\n2 1 10 6 6 11 6.1 6.1 0 5 6")
        self.amr.write_bytes(original)
        self.edit("duplicate", [1], amr_block_ids=[1, 2], offset=[2.2, 0, 0])
        saved = self.amr.read_bytes()
        self.assertIn(b"2 # count\r\n", saved)
        self.assertIn(b"2 1 12.17 5.8 5.87 13.25 6.2 6.12 0 3 4 # school\r\n", saved)
        self.assertIn(b"4 1 12.2 6 6 13.2 6.1 6.1 0 5 6", saved)
        self.assertEqual(saved.count(b"=== amr layer 1 ==="), 2)
        self.assertTrue(saved.startswith(b"\xef\xbb\xbf1 AMR RESIZE"))

    def test_install_failure_restores_case(self):
        before = self.snapshot()
        replace = Path.replace
        def fail_once(path, dest):
            if dest == self.probes and path.parent.name.startswith(".body-edit-"):
                raise OSError("install failed")
            return replace(path, dest)
        with patch.object(Path, "replace", fail_once), self.assertRaisesRegex(OSError, "install failed"):
            self.edit("swap", [1, 2], include_fort=True)
        self.assertEqual(self.snapshot(), before)
