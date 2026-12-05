"""Package the current Gate A artwork and create a visual roster reference sheet."""
import argparse
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile

from PIL import Image, ImageDraw, ImageFont

from build_review import PROJECT, asset, image_findings


def current_masters(roster, skin_id):
    for fighter in roster["fighters"]:
        skin = fighter if skin_id=="default" else fighter.get("skinRevisions",{}).get(skin_id,{})
        if not skin.get("revisions"):
            raise ValueError(f"{fighter['name']} needs a master")
        revision = skin["revisions"][-1]
        relative = Path("characters") / fighter["id"] / "masters" / revision["file"]
        path = asset(PROJECT, relative)
        if hashlib.sha256(path.read_bytes()).hexdigest() != revision["sha256"]:
            raise ValueError(f"{path.name} differs from its revision record")
        findings = image_findings(path)
        if not all(findings["checks"].values()):
            raise ValueError(f"{path.name} does not pass the frame checks")
        yield fighter, revision, relative, path


def draw_sheet(masters, output, title):
    columns, cell_width, cell_height = 4, 320, 505
    rows = (len(masters) + columns - 1) // columns
    gutter, title_height = 12, 82
    width = columns * cell_width + (columns + 1) * gutter
    height = rows * cell_height + (rows + 1) * gutter + title_height
    sheet = Image.new("RGB", (width, height), "#171318")
    draw = ImageDraw.Draw(sheet)
    large = ImageFont.load_default(size=31)
    name_font = ImageFont.load_default(size=22)
    label_font = ImageFont.load_default(size=13)
    try:
        brand_font = ImageFont.truetype("DejaVuSans.ttf", 13)
        brand_name = "CRASHØUT GUEST ŁIST"
    except OSError:
        brand_font, brand_name = label_font, "CRASHOUT GUEST LIST"
    draw.text((gutter + 9, 12), brand_name, fill="#f4d4c0", font=brand_font)
    draw.text((gutter + 9, 35), title, fill="#f5eff1", font=large)
    for index, (fighter, revision, _, path) in enumerate(masters):
        x = gutter + (index % columns) * (cell_width + gutter)
        y = title_height + gutter + (index // columns) * (cell_height + gutter)
        draw.rounded_rectangle((x, y, x + cell_width, y + cell_height), radius=8,
                               fill="#292329", outline="#4e3d48", width=1)
        with Image.open(path) as source:
            figure = source.convert("RGBA")
        view_height = cell_height - 58
        figure.thumbnail((cell_width - 8, view_height), Image.Resampling.LANCZOS)
        sheet.paste(figure, (x + (cell_width - figure.width) // 2, y + 2), figure)
        draw.text((x + 14, y + cell_height - 57), fighter["name"], fill="#f9edf1", font=name_font)
        label = fighter["archetype"] + "  ·  " + revision["id"]
        if revision.get("approvalBlock"):
            label += "  ·  Equipment pending"
        draw.text((x + 14, y + cell_height - 26), label, fill="#d3a9b3", font=label_font)
    sheet.save(output, quality=93)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--skin", choices=["default","killer"], default="default")
    args = parser.parse_args()
    out = args.output
    out.mkdir(parents=True, exist_ok=True)
    manifest = PROJECT / "manifests/roster.json"
    roster = json.loads(manifest.read_text(encoding="utf-8"))
    masters = list(current_masters(roster,args.skin))
    sheet_name = "Generation-II-Killer-Roster.jpg" if args.skin=="killer" else "Generation-II-Roster-Sheet.jpg"
    archive_name = "Generation-II-Killer-Skins.zip" if args.skin=="killer" else "Generation-II-Masters.zip"
    title = "Generation II  /  Killer skins" if args.skin=="killer" else "Generation II  /  Gate A"
    draw_sheet(masters, out / sheet_name,title)
    with ZipFile(out / archive_name, "w", compression=ZIP_STORED) as archive:
        for _, _, relative, path in masters:
            archive.write(path, relative.as_posix())
        archive.write(manifest, "manifests/roster.json")
        archive.write(out / sheet_name, sheet_name)
        archive.writestr("README.txt",
                         "Generation II Gate A candidates. Open the separate review gallery to review revisions.\n"
                         "This archive contains each current PNG. Earlier revisions and source references are recorded in the manifest.\n")
    print(f"Packaged {len(masters)} native PNG masters with the roster manifest and comparison sheet.")


if __name__ == "__main__":
    main()
