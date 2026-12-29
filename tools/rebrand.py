"""Preview a LensSync rename, or create a separate, reviewable source copy."""
import argparse
import codecs
import json
import os
from pathlib import Path
import re
import shutil
import tempfile

BRAND = json.loads((Path(__file__).resolve().parents[1] / "branding/lenssync.json").read_text("utf-8"))
SKIP = {".git", "node_modules", ".venv", "__pycache__", ".gradle", ".next"}


def make_rules(old):
    if not re.fullmatch("[a-zA-Z][a-zA-Z0-9]{2,}", old):
        raise ValueError("Pass the original product name as one word in its official capitalization.")
    # Also match tokens split at a camel-case boundary in filenames or visible text.
    parts = re.split("(?<=[a-z])(?=[A-Z])", old)
    token = r"[ _-]?".join(parts)
    pattern = re.compile(
        rf"(?P<installer>{token}[-_ ]setup\.exe)\b"
        rf"|(?P<frontendPackage>{token}-frontend)\b|(?P<backendArtifact>{token}-backend)\b"
        rf"|(?P<desktop>{token} +desktop)\b|(?P<camera>{token} +virtual +camera)\b"
        rf"|(?P<microphone>{token} +virtual +microphone)\b"
        rf"|(?P<javaPackage>\bcom[./\\]{token})\b"
        rf"|(?P<github>github\.com[/:][^/\s]+/){token}\b"
        rf"|(?P<repository>{token})(?=\.git\b)"
        rf"|(?P<envPrefix>{token}_)(?=(?-i:[A-Z][A-Z0-9_]*\b))"
        rf"|(?P<plain>{token})", re.IGNORECASE | re.ASCII)
    if pattern.search(json.dumps(BRAND)):
        raise ValueError("The source token overlaps the target names.")

    def replacement(match):
        kind = match.lastgroup
        if kind == "github":
            return match["github"] + BRAND["repository"]
        if kind == "javaPackage":
            return BRAND["javaPackage"].replace(".", match.group()[3])
        if kind == "installer":
            return BRAND["windowsInstaller"]
        if kind != "plain":
            return BRAND[kind]
        word = match.group()
        if word.isupper():
            return BRAND["envPrefix"].rstrip("_")
        if word.islower():
            return BRAND["repository"]
        if word[0].islower():
            return BRAND["name"][0].lower() + BRAND["name"][1:]
        return BRAND["name"]

    return pattern, replacement


def read_text(data):
    for marker, codec in [(codecs.BOM_UTF32_LE, "utf-32-le"), (codecs.BOM_UTF32_BE, "utf-32-be"),
                          (codecs.BOM_UTF16_LE, "utf-16-le"), (codecs.BOM_UTF16_BE, "utf-16-be")]:
        if data.startswith(marker):
            return data.decode(codec), codec
    if b"\0" not in data:
        try:
            return data.decode("utf-8"), "utf-8"
        except UnicodeDecodeError:
            pass
    return None, None


def migrate(source, old, destination=None):
    source = Path(source).resolve(strict=True)
    if not source.is_dir():
        raise ValueError("The source must be a directory.")
    if destination is not None:
        destination = Path(destination).absolute()
        if os.path.lexists(destination) or source in destination.resolve().parents:
            raise ValueError("Choose a new output directory outside the source tree.")
    pattern, replacement = make_rules(old)
    seen = set()
    changed = binary = 0
    # The staging tree is private and only published after every file passes.
    with tempfile.TemporaryDirectory(dir=destination.parent if destination else None) as tmp:
        stage = Path(tmp) / BRAND["directory"]
        if destination:
            stage.mkdir()

        def visit(folder):
            nonlocal changed, binary
            for path in sorted(folder.iterdir()):
                if path.name in SKIP:
                    continue
                if path.is_symlink():
                    raise ValueError(f"Review symbolic link before copying: {path}")
                rel = path.relative_to(source)
                new = Path(pattern.sub(replacement, str(rel)))
                key = str(new).casefold()
                if key in seen:
                    raise ValueError(f"Name collision at {new}")
                seen.add(key)
                if path.is_dir():
                    if destination:
                        (stage / new).mkdir()
                    visit(path)
                    continue
                if not path.is_file():
                    raise ValueError(f"Review non-regular file: {rel}")
                data = path.read_bytes()
                text, codec = read_text(data)
                edits = 0
                if text is None:
                    binary += 1
                    if pattern.search(data.replace(b"\0", b"").decode("latin1")):
                        raise ValueError(f"Regenerate this binary from source: {rel}")
                else:
                    updated, edits = pattern.subn(replacement, text)
                    if edits:
                        data = updated.encode(codec)
                if edits or new != rel:
                    print(f"{rel} -> {new} ({edits} text replacements)")
                    changed += 1
                if destination:
                    (stage / new).write_bytes(data)
                    shutil.copymode(path, stage / new)

        visit(source)
        if destination:
            if os.path.lexists(destination):
                raise FileExistsError(destination)
            stage.rename(destination)
    print(f"{changed} files affected. {binary} binary or unrecognized files require visual review.")
    print(f"Created {destination}" if destination else "Preview only. No source files changed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Clean project source tree")
    parser.add_argument("old", help="Current name, preserving its capitalization")
    parser.add_argument("--output", type=Path, help="New, unused folder for the renamed copy")
    args = parser.parse_args()
    try:
        migrate(args.source, args.old, args.output)
    except (OSError, ValueError) as error:
        parser.error(str(error))
