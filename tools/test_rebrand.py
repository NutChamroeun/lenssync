"""Mechanical rename tests on a disposable project. Run with Python 3.10+."""
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main

from rebrand import migrate


class RebrandTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.source = Path(tmp.name) / "ExampleCam"
        self.output = self.source.with_name("LensSync")
        self.source.mkdir()

    def migrate(self, write=True):
        with redirect_stdout(StringIO()):
            migrate(self.source, self.source.name, self.output if write else None)

    def test_source_copy(self):
        before = self.source / "src/main/java/com/examplecam/ExampleCamApp.java"
        before.parent.mkdir(parents=True)
        data = b'package com.examplecam;\r\nclass ExampleCamApp { int exampleCamID; }\r\n'
        before.write_bytes(data)
        (self.source / ".env.example").write_text("EXAMPLECAM_PORT=1234")
        script = self.source / "setup.sh"
        script.write_text("echo ExampleCam-Setup.exe")
        script.chmod(0o755)
        (self.source / "devices.rc").write_bytes(
            "ExampleCam Desktop\nExampleCam Virtual Camera\nExample Cam Virtual Microphone".encode("utf-16"))
        (self.source / "names").write_text(
            "examplecam-frontend ExampleCam-backend examplecam-service github.com/owner/ExampleCam")
        (self.source / "image.bin").write_bytes(b"\xff\x00\x01")
        self.migrate(False)
        self.assertFalse(self.output.exists())
        self.migrate()
        self.assertEqual(before.read_bytes(), data)
        after = self.output / "src/main/java/com/lenssync/LensSyncApp.java"
        self.assertEqual(after.read_bytes(), b'package com.lenssync;\r\nclass LensSyncApp { int lensSyncID; }\r\n')
        self.assertEqual((self.output / ".env.example").read_text(), "LENSSYNC_PORT=1234")
        self.assertEqual((self.output / "setup.sh").read_text(), "echo LensSync-Setup.exe")
        self.assertEqual((self.output / "setup.sh").stat().st_mode, script.stat().st_mode)
        self.assertEqual((self.output / "devices.rc").read_text("utf-16"),
                         "LensSync Desktop\nLensSync Virtual Camera\nLensSync Virtual Microphone")
        self.assertEqual((self.output / "names").read_text(),
                         "lenssync-frontend lenssync-backend lenssync-service github.com/owner/lenssync")
        self.assertEqual((self.output / "image.bin").read_bytes(), b"\xff\x00\x01")

    def test_reject_existing_target(self):
        self.output.mkdir()
        with self.assertRaises(ValueError):
            self.migrate()

    def test_collision_leaves_no_partial_copy(self):
        for name in ("examplecam", "lenssync"):
            (self.source / name).touch()
        with self.assertRaisesRegex(ValueError, "collision"):
            self.migrate()
        self.assertFalse(self.output.exists())

    def test_binary_requires_rebuild(self):
        (self.source / "application.exe").write_bytes(b"MZ\x00ExampleCam")
        with self.assertRaisesRegex(ValueError, "binary"):
            self.migrate()
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    main()
