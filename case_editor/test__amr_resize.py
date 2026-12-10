from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory
from unittest import TestCase

from case_editor.amr import parse_amr_text, save_amr
from case_editor.amr_resize import resize_ready


class ResizeStartupTest(TestCase):
    def test_vertical_diamond_capacity_and_serialized_repair(self):
        fixture = Path(__file__).parent / "fixtures" / "vertical_diamond"
        source = (fixture / "amr_in.dat").read_text()
        draft = parse_amr_text(source)
        draft["resize"] = 1
        root, child = [layer["blocks"][0] for layer in draft["layers"]]
        root.update(start=[9.866, 5.478, 5.818], end=[12.926, 6.522, 6.190])
        child.update(start=[9.983, 5.499, 5.869], end=[12.185, 6.501, 6.151])
        with TemporaryDirectory() as folder:
            case = Path(folder)
            for axis in "xyz":
                copyfile(fixture / f"{axis}grid.dat", case / f"{axis}grid.dat")
            path = case / "amr_in.dat"
            path.write_text(source)
            original = path.read_bytes()
            with self.assertRaisesRegex(ValueError, "indices -4..171"):
                save_amr(path, draft)
            self.assertEqual(path.read_bytes(), original)
            fitted = resize_ready(draft, case, repair=True)
            self.assertEqual(fitted["layers"][1], draft["layers"][1])
            save_amr(path, fitted)
            written = parse_amr_text(path.read_text())
            self.assertEqual(written["resize"], 1)
            self.assertEqual(resize_ready(written, case, repair=True), written)
