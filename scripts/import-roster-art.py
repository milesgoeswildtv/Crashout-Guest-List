"""Build Discord WebP derivatives from a local copy of the roster artwork."""
import argparse
import hashlib
import json
import re
import subprocess
import tempfile
from io import BytesIO
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
MANIFEST_PATH = ROOT / "assets" / "manifest.json"
ROSTER_PATH = ROOT / "assets" / "characters.json"


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def open_art(path, temporary):
    if path.suffix.casefold() == ".svg":
        path_out = temporary / (path.stem + ".png")
        subprocess.run(
            ["inkscape", str(path), "--export-type=png", "--export-width=800", f"--export-filename={path_out}"],
            check=True, stdout=subprocess.DEVNULL
        )
        path = path_out
    with Image.open(path) as source:
        art = source.convert("RGBA")
    if not art.getbbox():
        raise ValueError(f"Source is empty: {path.name}")
    return art


def portrait(art):
    # Keep the full original body available. The thumbnail frames the upper body.
    left, top, right, bottom = art.getbbox()
    upper = art.crop((left, top, right, top + round((bottom - top) * .39)))
    upper = upper.crop(upper.getbbox())
    upper.thumbnail((176, 176), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (192, 192))
    canvas.alpha_composite(upper, ((canvas.width - upper.width) // 2, (canvas.height - upper.height) // 2))
    return canvas


def save_asset(name, variant, image):
    data = BytesIO()
    image.save(data, "WEBP", quality=85, method=6)
    body = data.getvalue()
    version = hashlib.sha256(body).hexdigest()[:12]
    relative = f"roster/{name}/{variant}.{version}.webp"
    output = PUBLIC / relative
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(body)
    return "/" + relative


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Local folder of approved PNG or SVG artwork")
    source = parser.parse_args().source.resolve()
    if not source.is_dir():
        parser.error("source must be a folder")
    roster = json.loads(ROSTER_PATH.read_text())["characters"]
    manifest = json.loads(MANIFEST_PATH.read_text())
    source_files = {}
    for file in sorted(source.iterdir()):
        ext = file.suffix.casefold()
        if not file.is_file() or ext not in (".svg", ".png"):
            continue
        key = slug(file.stem)
        if key not in source_files or ext == ".svg":
            source_files[key] = file
    with tempfile.TemporaryDirectory() as directory:
        for fighter in roster:
            name = slug(fighter["name"])
            if name not in source_files:
                continue
            art = open_art(source_files[name], Path(directory))
            full = art.copy()
            full.thumbnail((640, 840), Image.Resampling.LANCZOS)
            manifest["characters"][fighter["id"]] = {
                **manifest["characters"].get(fighter["id"], {}),
                "portrait": save_asset(name, "portrait", portrait(art)),
                "fullBody": save_asset(name, "full", full),
            }
            print(fighter["displayName"], source_files[name].name)
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
