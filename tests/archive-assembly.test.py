from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile


class ArchiveAssembly(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.archive_file = "Unser Hausbau/2026/Bautag/Originalfotos/original.jpg"
        self.original = b"fixture original"
        self.preview = b"fixture preview"
        self.entries = [
            self.entry("medien/1/original.jpg", self.original, True, self.archive_file),
            self.entry("medien/1/vorschau.webp", self.preview, False, None),
        ]
        self.metadata = self.root / "teil-0.zip"
        self.part = self.root / "teil-1.zip"
        self.output = self.root / "ausgabe.zip"
        with ZipFile(self.metadata, "w") as archive:
            for name in ("bautagebuch.html", "projektdaten.json", "bautagebuch-und-bauverwaltung.xlsx"):
                archive.writestr(name, "fixture")
            self.write_manifest(archive, 0, self.entries)
        with ZipFile(self.part, "w") as archive:
            archive.writestr(self.entries[1]["name"], self.preview)
            self.write_manifest(archive, 1, [self.entries[0], {**self.entries[1], "included": True}])

    def entry(self, name, data, original, path):
        return {"id": "test1", "name": name, "bytes": len(data), "part": 1, "original": original,
                "archivePath": path, "included": False, "sha256": sha256(data).hexdigest()}

    def write_manifest(self, archive, part, entries):
        archive.writestr("manifest.json", json.dumps({"version": 2, "project": "Prüfprojekt", "part": part, "files": entries}))

    def local(self, value):
        file = self.root / self.archive_file
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(value)

    def invoke(self, parts):
        script = Path(__file__).resolve().parents[1] / "macos" / "assemble-archive.py"
        return subprocess.run([sys.executable, str(script), "--metadaten", str(self.metadata), "--teile", *map(str, parts),
                               "--icloud-ordner", str(self.root), "--ausgabe", str(self.output)],
                              check=False, capture_output=True, text=True)

    def test_builds_full_zip_of_local_original_and_online_preview(self):
        self.local(self.original)
        result = self.invoke([self.part])
        self.assertEqual(result.returncode, 0, result.stderr)
        with ZipFile(self.output) as archive:
            self.assertEqual(archive.read(self.entries[0]["name"]), self.original)
            self.assertEqual(archive.read(self.entries[1]["name"]), self.preview)
            manifest = json.loads(archive.read("manifest.json"))
            self.assertEqual(manifest["part"], "full")
            self.assertTrue(all(entry["included"] for entry in manifest["files"]))
        after = self.invoke([self.part])
        self.assertEqual(after.returncode, 1)
        self.assertIn("existiert bereits", after.stderr)

    def test_refuses_missing_files_duplicates_and_corrupt_local_copies(self):
        self.assertEqual(self.invoke([self.part]).returncode, 1)
        self.assertFalse(self.output.exists())
        self.local(b"X" * len(self.original))
        result = self.invoke([self.part])
        self.assertEqual(result.returncode, 1)
        self.assertIn("Integritätsprüfung", result.stderr)
        self.assertFalse(self.output.exists())
        self.local(self.original)
        self.assertEqual(self.invoke([]).returncode, 1)
        self.assertEqual(self.invoke([self.part, self.part]).returncode, 1)
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
