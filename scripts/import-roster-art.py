"""Build versioned WebP assets from local copies of the approved roster artwork."""
import argparse
import hashlib
import json
import re
import subprocess
import tempfile
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageSequence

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


def save_asset(name, variant, image, **options):
    data = BytesIO()
    image.save(data, "WEBP", quality=85, method=6, **options)
    body = data.getvalue()
    version = hashlib.sha256(body).hexdigest()[:12]
    relative = f"roster/{name}/{variant}.{version}.webp"
    output = PUBLIC / relative
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(body)
    return "/" + relative


def import_stills(source, roster, manifest):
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


def import_idles(source, roster, manifest):
    fighters = {slug(fighter["name"]): fighter for fighter in roster}
    seen = set()
    for file in sorted(source.iterdir()):
        if not file.is_file() or file.suffix.casefold() != ".gif":
            continue
        name = slug(file.stem).removesuffix("-idle")
        if name not in fighters or name in seen:
            raise ValueError(f"Unmatched or duplicate idle clip: {file.name}")
        seen.add(name)
        with Image.open(file) as image:
            frames, durations = [], []
            for frame in ImageSequence.Iterator(image):
                durations.append(frame.info.get("duration") or 100)
                frames.append(frame.convert("RGBA"))
        if len(frames) < 2:
            raise ValueError(f"Idle clip needs multiple frames: {file.name}")
        # Use one crop for every frame so the character stays on the same baseline.
        bounds = [box for frame in frames if (box := frame.getbbox())]
        if not bounds or not frames[0].getbbox():
            raise ValueError(f"Idle clip has no artwork in its first frame: {file.name}")
        left, top, right, bottom = zip(*bounds)
        crop = (min(left) - 4, min(top) - 4, max(right) + 4, max(bottom) + 4)
        frames = [frame.crop(crop) for frame in frames]
        clip = save_asset(name, "idle", frames[0], save_all=True,
                          append_images=frames[1:], duration=durations, loop=0)
        entry = manifest["characters"].setdefault(fighters[name]["id"], {})
        entry.setdefault("animations", {})["idle"] = {"kind": "webp", "src": clip}
        if not entry.get("portrait"):
            entry["portrait"] = save_asset(name, "portrait", portrait(frames[0]))
        if not entry.get("fullBody"):
            entry["fullBody"] = save_asset(name, "full", frames[0])
        print(fighters[name]["displayName"], file.name, len(frames), "frames", sum(durations), "ms")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", type=Path, help="Folder of approved PNG or SVG artwork")
    parser.add_argument("--idle-dir", type=Path, help="Folder of approved GIFs named for their fighters")
    args = parser.parse_args()
    if not (args.source or args.idle_dir):
        parser.error("provide source, --idle-dir, or both")
    for source in (args.source, args.idle_dir):
        if source and not source.is_dir():
            parser.error(f"not a folder: {source}")
    roster = json.loads(ROSTER_PATH.read_text())["characters"]
    manifest = json.loads(MANIFEST_PATH.read_text())
    if args.source:
        import_stills(args.source, roster, manifest)
    if args.idle_dir:
        import_idles(args.idle_dir, roster, manifest)
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
