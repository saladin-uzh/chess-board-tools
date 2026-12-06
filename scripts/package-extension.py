#!/usr/bin/env python3
"""Build a deterministic store ZIP from the working tree or a verified Git tag."""

import argparse
import hashlib
from html.parser import HTMLParser
import io
import json
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parent.parent
FILES = (
    "manifest.json",
    "icons/icon-16.png",
    "icons/icon-32.png",
    "icons/icon-48.png",
    "icons/icon-128.png",
    "src/background/preferences-worker.js",
    "src/content/content.js",
    "src/features/arrows/arrow-board.js",
    "src/features/arrows/arrow-content.js",
    "src/features/arrows/arrow-popup.js",
    "src/features/arrows/arrow.css",
    "src/features/board-assist/assist-board.js",
    "src/features/board-assist/assist-bridge.js",
    "src/features/board-assist/assist-content.js",
    "src/features/board-assist/assist-popup.js",
    "src/features/board-assist/assist-timer.js",
    "src/features/board-assist/assist.css",
    "src/features/piece-vision/fog-board.js",
    "src/features/piece-vision/fog-bridge.js",
    "src/features/piece-vision/fog-content.js",
    "src/features/piece-vision/fog-popup.js",
    "src/features/piece-vision/fog-visibility.js",
    "src/features/piece-vision/fog.css",
    "src/features/player-privacy/player-content.js",
    "src/features/player-privacy/player-popup.js",
    "src/features/player-privacy/player.css",
    "src/settings/floating-settings-geometry.js",
    "src/settings/floating-settings.js",
    "src/settings/popup.js",
    "src/settings/settings-layout.js",
    "src/settings/settings-view.js",
    "src/settings/toolbar/popup-entry.js",
    "src/settings/toolbar/popup.css",
    "src/settings/toolbar/popup.html",
    "src/shared/settings.js",
)


MARKING_FILES = ("src/features/arrows/marking-board.js", "src/features/arrows/marking-content.js")


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


class References(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if value and (key == "src" or (tag == "link" and key == "href")):
                self.paths.append(value)


def validate(files):
    manifest = json.loads(files["manifest.json"])
    if manifest["manifest_version"] != 3 or manifest["name"] != "Chess Board Tools":
        raise ValueError("Expected a Manifest V3 Chess Board Tools package")
    if not re.fullmatch(r"\d+\.\d+\.\d+", manifest["version"]):
        raise ValueError("Expected a three-component release version")
    popup = manifest["action"]["default_popup"]
    refs = list(manifest["icons"].values()) + [popup]
    if "background" in manifest:
        refs.append(manifest["background"]["service_worker"])
    for script in manifest["content_scripts"]:
        refs.extend(script.get("js", []))
        refs.extend(script.get("css", []))
    for resources in manifest.get("web_accessible_resources", []):
        refs.extend(resources["resources"])
    parser = References()
    if popup not in files:
        raise ValueError(f"Missing or non-local runtime reference: {popup}")
    parser.feed(files[popup].decode())
    refs.extend(resolve_reference(popup, ref) for ref in parser.paths)
    for name, data in files.items():
        if name.endswith(".css"):
            for ref in re.findall(r"url\(\s*['\"]?([^)'\"\s]+)", data.decode()):
                refs.append(resolve_reference(name, ref))
    for ref in refs:
        if ref not in files:
            raise ValueError(f"Missing or non-local runtime reference: {ref}")
    return manifest


def resolve_reference(source, ref):
    return posixpath.normpath(posixpath.join(posixpath.dirname(source), ref))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", help="Signed tag; its target commit must also be signed")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "build")
    args = parser.parse_args()
    files_to_package = FILES
    if args.ref:
        if args.ref.startswith("-"):
            parser.error("Invalid Git reference")
        subprocess.run(["git", "-C", str(ROOT), "verify-tag", args.ref], check=True)
        commit = git("rev-parse", f"{args.ref}^{{commit}}").decode().strip()
        subprocess.run(["git", "-C", str(ROOT), "verify-commit", commit], check=True)
        tagged_manifest = json.loads(git("show", f"{commit}:manifest.json"))
        if any(MARKING_FILES[0] in script.get("js", []) for script in tagged_manifest["content_scripts"]):
            files_to_package += MARKING_FILES
        if tagged_manifest["action"]["default_popup"] == "popup.html":
            files_to_package = tuple(
                PurePosixPath(name).name if name.startswith("src/") else name for name in FILES
            )
        files = {name: git("show", f"{commit}:{name}") for name in files_to_package}
    else:
        commit = git("rev-parse", "HEAD").decode().strip()
        files_to_package += MARKING_FILES
        files = {name: (ROOT / name).read_bytes() for name in files_to_package}
    manifest = validate(files)
    if args.ref and args.ref != f"v{manifest['version']}":
        raise ValueError("Tag does not match manifest version")
    suffix = "" if args.ref else "-candidate"
    name = f"chess-board-tools-v{manifest['version']}{suffix}.zip"
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for path, data in sorted(files.items()):
            entry = zipfile.ZipInfo(path, date_time=(1980, 1, 1, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data)
    payload = buffer.getvalue()
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        if archive.testzip() is not None or set(archive.namelist()) != set(files_to_package):
            raise ValueError("ZIP integrity or membership check failed")
        for path, data in files.items():
            if archive.read(path) != data:
                raise ValueError(f"ZIP content mismatch: {path}")
    checksum = hashlib.sha256(payload).hexdigest()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    output = args.output_dir / name
    output.write_bytes(payload)
    output.with_suffix(".zip.sha256").write_text(f"{checksum}  {name}\n")
    output.with_suffix(".zip.provenance.json").write_text(json.dumps({
        "version": manifest["version"], "sourceCommit": commit,
        "signedTag": args.ref, "candidate": args.ref is None,
        "sha256": checksum,
        "files": {path: hashlib.sha256(data).hexdigest() for path, data in sorted(files.items())},
    }, indent=2) + "\n")
    print(f"{output}\nSHA-256: {checksum}\nRuntime files: {len(files)}")


if __name__ == "__main__":
    main()
