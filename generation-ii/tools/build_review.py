"""Build a portable, self-contained Gate A gallery from verified local sources."""
import argparse
import base64
import hashlib
from io import BytesIO
import json
from pathlib import Path
from urllib.parse import quote

from PIL import Image

PROJECT = Path(__file__).resolve().parents[1]
STATUSES = {"pending", "revision-required", "approved", "rejected"}


def dropbox_digest(path):
    h = hashlib.sha256()
    with path.open("rb") as reader:
        while block := reader.read(4 * 1024 * 1024):
            h.update(hashlib.sha256(block).digest())
    return h.hexdigest()


def asset(root, name):
    path = (root / name).resolve()
    if not path.is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError(f"Missing or invalid asset path: {name}")
    return path


def thumbnail(path, max_size):
    with Image.open(path) as image:
        preview = image.convert("RGBA" if "A" in image.getbands() else "RGB")
    preview.thumbnail(max_size, Image.Resampling.LANCZOS)
    buffer = BytesIO()
    preview.save(buffer, "WEBP", quality=85, method=4)
    return "data:image/webp;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def image_findings(path):
    with Image.open(path) as image:
        width, height = image.size
        if image.mode != "RGBA":
            raise ValueError(f"{path.name} must be a native RGBA PNG")
        alpha = image.getchannel("A")
        box = alpha.point(lambda a: 255 if a >= 128 else 0).getbbox()
        if not box:
            raise ValueError(f"{path.name} contains no visible drawing")
        left, top, right, bottom = box
        transparent = alpha.histogram()[0] / (width * height)
        margins = [left / width, top / height, (width - right) / width, (height - bottom) / height]
        return {
            "canvasSize": [width, height],
            "alphaBounds": [left, top, right, bottom],
            "marginsPct": [round(value * 100, 2) for value in margins],
            "transparentPct": round(transparent * 100, 2),
            "groundLinePct": round(100 * bottom / height, 2),
            "checks": {
                "2:3 portrait": width * 3 == height * 2,
                "Clear bounds, 3% or more each side": all(margin >= .03 for margin in margins),
                "Transparent surround": transparent >= .20 and all(alpha.getpixel(p) == 0 for p in (
                    (0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1))),
                "Ground line in the 90–97% review band": .90 <= bottom / height <= .97,
            },
        }


def read_model(sources):
    data = json.loads((PROJECT / "manifests/roster.json").read_text(encoding="utf-8"))
    fighters = data["fighters"]
    if len(fighters) != data["expectedCount"] or len({f["id"] for f in fighters}) != len(fighters):
        raise ValueError("Roster IDs must be unique and match the expected count")
    count = 0
    for fighter in fighters:
        for role, source in fighter["references"].items():
            if not source:
                continue
            path = asset(sources, Path(source["folder"]) / source["file"])
            if dropbox_digest(path) != source["dropboxHash"]:
                raise ValueError(f"Source does not match its manifest digest: {source['sourcePath']}")
            encoded_path = "/".join(quote(segment, safe="") for segment in source["sourcePath"].lstrip("/").split("/"))
            source.update(preview=thumbnail(path, (1050, 1350)), original="https://www.dropbox.com/preview/" + encoded_path)
            count += 1
        revisions = fighter["revisions"] + [revision for skin in fighter.get("skinRevisions",{}).values()
                                            for revision in skin["revisions"]]
        if len({r["id"] for r in revisions}) != len(revisions):
            raise ValueError(f"Duplicate revision for {fighter['name']}")
        for revision in revisions:
            path = asset(PROJECT, Path("characters") / fighter["id"] / "masters" / revision["file"])
            actual = hashlib.sha256(path.read_bytes()).hexdigest()
            if revision["sha256"] != actual or revision["status"] not in STATUSES:
                raise ValueError(f"Invalid or modified immutable master: {path.name}")
            revision.update(preview=thumbnail(path, (1050, 1536)), **image_findings(path))
    print(f"Validated {len(fighters)} fighters, {count} byte-identical source references and the frozen master hashes.")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", type=Path, required=True, help="Downloaded root with the original three source folders")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    data = read_model(args.sources)
    # Escape the only markup delimiter that could terminate the data script.
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    ui = PROJECT / "review"
    page = (ui / "index.html").read_text(encoding="utf-8")
    page = page.replace("/* REVIEW_STYLES */", (ui / "style.css").read_text(encoding="utf-8")).replace(
        "/* REVIEW_CODE */", (ui / "gallery.js").read_text(encoding="utf-8"))
    page = page.replace("<!-- REVIEW_DATA -->", encoded)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(page, encoding="utf-8")


if __name__ == "__main__":
    main()
