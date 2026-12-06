#!/usr/bin/env python3
"""Build a verified, portable project ZIP from Teil 0, online ZIP parts and iCloud originals."""
import argparse
from contextlib import ExitStack
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
import re
import sys
import tempfile
from zipfile import BadZipFile, ZIP_STORED, ZipFile


def relative_path(value):
    path = PurePosixPath(value)
    if path.is_absolute() or any(piece in value.split("/") for piece in ("", ".", "..")) or "\\" in value:
        raise ValueError(f"Ungültiger Archivpfad {value!r}")
    return path


def manifest(zip_file):
    with zip_file.open("manifest.json") as source:
        payload = source.read(40 * 1024 * 1024 + 1)
    if len(payload) > 40 * 1024 * 1024:
        raise ValueError("Das Manifest überschreitet das Limit.")
    data = json.loads(payload)
    if data["version"] != 2:
        raise ValueError("Für dieses Werkzeug wird Manifest-Version 2 benötigt.")
    return data


def write_checked(source, target, entry, expected):
    digest = sha256()
    remaining = entry["bytes"]
    if not isinstance(remaining, int) or remaining <= 0 or not re.fullmatch(r"[a-f0-9]{64}", expected or ""):
        raise ValueError(f"Dateigröße oder SHA-256 fehlt für {entry['name']}")
    with source, target.open(entry["name"], "w", force_zip64=True) as destination:
        while chunk := source.read(1024 * 1024):
            remaining -= len(chunk)
            if remaining < 0:
                raise ValueError(f"Dateigröße stimmt nicht für {entry['name']}")
            digest.update(chunk)
            destination.write(chunk)
    if remaining != 0 or digest.hexdigest() != expected:
        raise ValueError(f"Integritätsprüfung fehlgeschlagen für {entry['name']}")


def assemble(metadata, parts, root, output):
    if output.exists():
        raise FileExistsError(f"Die Zieldatei existiert bereits: {output}")
    root = root.resolve(strict=True)
    with ExitStack() as stack:
        index = stack.enter_context(ZipFile(metadata))
        plan = manifest(index)
        if plan["part"] != 0:
            raise ValueError("Verwende Teil 0 als erstes ZIP.")
        online = {}
        for path in parts:
            source = stack.enter_context(ZipFile(path))
            listing = manifest(source)
            if listing["project"] != plan["project"] or not isinstance(listing["part"], int) or listing["part"] < 1:
                raise ValueError(f"Dies ist kein passender Medienteil: {path}")
            files = [entry for entry in listing["files"] if entry["included"]]
            for entry in files:
                name = str(relative_path(entry["name"]))
                if name in online:
                    raise ValueError(f"Mehrere Medienteile liefern {name}")
                online[name] = (source, entry)
        with tempfile.TemporaryDirectory(dir=output.parent, prefix=".hausbau-") as directory:
            staged = Path(directory) / "geprueft.zip"
            with ZipFile(staged, "w", compression=ZIP_STORED, allowZip64=True) as target:
                for name in ("bautagebuch.html", "projektdaten.json", "bautagebuch-und-bauverwaltung.xlsx"):
                    with index.open(name) as original, target.open(name, "w", force_zip64=True) as destination:
                        while chunk := original.read(1024 * 1024):
                            destination.write(chunk)
                seen = set()
                for entry in plan["files"]:
                    name = str(relative_path(entry["name"]))
                    if name in seen:
                        raise ValueError(f"Doppelter Dateiname im Manifest: {name}")
                    seen.add(name)
                    if name in online:
                        incoming, item = online[name]
                        if (item["id"], item["bytes"], item["part"]) != (entry["id"], entry["bytes"], entry["part"]):
                            raise ValueError(f"Der Medienteil passt nicht zum Manifest: {name}")
                        if entry["sha256"] and entry["sha256"] != item["sha256"]:
                            raise ValueError(f"Die Prüfsummen widersprechen sich: {name}")
                        expected = item["sha256"]
                        source = incoming.open(name)
                    elif entry["original"] and entry.get("archivePath"):
                        relative = relative_path(entry["archivePath"])
                        if relative.parts[0] != "Unser Hausbau":
                            raise ValueError(f"Unerwarteter Archivpfad für {name}")
                        local = root.joinpath(*relative.parts).resolve(strict=True)
                        if not local.is_relative_to(root) or not local.is_file():
                            raise ValueError(f"Datei liegt außerhalb des Archivordners: {local}")
                        expected = entry["sha256"]
                        source = local.open("rb")
                    else:
                        raise ValueError(f"Datei fehlt: {name} (Medienteil {entry['part']})")
                    write_checked(source, target, entry, expected)
                    entry["included"] = True
                    entry["sha256"] = expected
                plan["part"] = "full"
                plan["online_only"] = False
                target.writestr("manifest.json", json.dumps(plan, ensure_ascii=False, indent=2))
            # Publish only after every file was verified. Hard-link fails on an existing destination.
            output.hardlink_to(staged)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--metadaten", required=True, type=Path)
    parser.add_argument("--teile", nargs="*", default=[], type=Path)
    parser.add_argument("--icloud-ordner", required=True, type=Path)
    parser.add_argument("--ausgabe", required=True, type=Path)
    args = parser.parse_args()
    try:
        assemble(args.metadaten, args.teile, args.icloud_ordner, args.ausgabe)
    except (OSError, ValueError, KeyError, TypeError, BadZipFile) as error:
        print(f"Archiv wurde nicht erstellt. {error}", file=sys.stderr)
        return 1
    print(f"Projektarchiv vollständig geprüft: {args.ausgabe}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
