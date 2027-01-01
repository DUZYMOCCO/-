"""Bake the player's slash atlas from editable body and blade layers."""
from argparse import ArgumentParser
from pathlib import Path
import json
from PIL import Image

SOURCE = Path(__file__).resolve().parent
GAME_ATLAS = SOURCE.parents[1] / "assets" / "sprites" / "hero-slash.webp"


def bake(blade_path):
    meta = json.loads((SOURCE / "sockets.json").read_text(encoding="utf-8"))
    expected = (meta["cellWidth"] * len(meta["poses"]), meta["cellHeight"])
    with Image.open(SOURCE / "body.webp") as layer:
        body = layer.convert("RGBA")
    with Image.open(blade_path) as layer:
        blade = layer.convert("RGBA")
    for layer in (body, blade):
        if layer.size != expected:
            raise ValueError(f"Wrong layer size: {layer.size}; expected {expected}")
    return Image.alpha_composite(blade, body)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--blade", type=Path, default=SOURCE / "blade-standard.webp")
    output = parser.add_mutually_exclusive_group(required=True)
    output.add_argument("--check", action="store_true", help="Compare pixels to the shipped default.")
    output.add_argument("--out", type=Path, help="Write a new lossless atlas.")
    args = parser.parse_args()
    atlas = bake(args.blade)
    if args.check:
        with Image.open(GAME_ATLAS) as shipped_image:
            shipped = shipped_image.convert("RGBA")
        # Fully transparent pixels can store different hidden RGB (ignored by Canvas).
        def visible_bytes(image):
            clear = Image.new("RGBA", image.size)
            clear.paste(image, (0, 0), image.getchannel("A").point(lambda v: 255 if v else 0))
            return clear.tobytes()
        if atlas.size != shipped.size or visible_bytes(atlas) != visible_bytes(shipped):
            raise SystemExit("Baked atlas differs from the shipped one")
        print(f"Exact match: {atlas.width}×{atlas.height} RGBA pixels")
    else:
        atlas.save(args.out, format="WEBP", lossless=True, method=5, exact=True)
