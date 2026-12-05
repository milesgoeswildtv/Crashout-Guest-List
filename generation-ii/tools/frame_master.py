"""Place native transparent artwork on the shared Gate A master canvas.

This is a canvas assembly operation. It translates pixels and adds transparent
space. Corrections to the illustration belong in an artwork revision.
"""
import argparse
from pathlib import Path

from PIL import Image

MASTER_SIZE = (1152, 1728)
GROUND_LINE = 1624
ALPHA_CUTOFF = 128


def assemble(source, foot_y=None, center_x=None):
    if source.mode != "RGBA" or source.format != "PNG":
        raise ValueError("Expected the native transparent RGBA PNG")
    alpha = source.getchannel("A")
    visible = alpha.point(lambda value: 255 if value >= ALPHA_CUTOFF else 0).getbbox()
    occupied = alpha.getbbox()
    if not visible or not occupied:
        raise ValueError("The artwork is entirely transparent")
    left, top, right, bottom = visible
    if min(left, top, source.width - right, source.height - bottom) < 2:
        raise ValueError("The native illustration needs visual review for clipping before framing")
    width, height = MASTER_SIZE
    x = width // 2 - (center_x if center_x is not None else (left + right) // 2)
    y = GROUND_LINE - (foot_y if foot_y is not None else bottom)
    if occupied[0] + x < 0 or occupied[1] + y < 0 or occupied[2] + x > width or occupied[3] + y > height:
        raise ValueError("Placing the image would crop non-transparent pixels")
    frame = Image.new("RGBA", MASTER_SIZE)
    frame.paste(source, (x, y))
    return frame, (x, y)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("native", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--foot-y", type=int, help="Bottom of the boots on the native canvas, excluding props")
    parser.add_argument("--center-x", type=int, help="Centerline of the stance on the native canvas")
    args = parser.parse_args()
    with Image.open(args.native) as source:
        frame, offset = assemble(source, args.foot_y, args.center_x)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("xb") as destination:
        frame.save(destination, format="PNG")
    print(f"Placed original pixels at ({offset[0]}, {offset[1]}) on {MASTER_SIZE[0]} × {MASTER_SIZE[1]}.")


if __name__ == "__main__":
    main()
