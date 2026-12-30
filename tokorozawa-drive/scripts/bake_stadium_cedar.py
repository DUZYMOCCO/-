"""Bake the art-directed cedar crown alpha card. Python + Pillow, no runtime generator."""
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw

rng = Random(826)
im = Image.new("RGBA", (384, 512))
d = ImageDraw.Draw(im)
d.polygon([(190, 435), (200, 435), (196, 113), (193, 98)], fill=(91, 66, 46, 255))
# Offset drooping boughs and dozens of small branchlet silhouettes, not concentric tiers.
for layer in range(33):
    t = layer / 32
    y = 425 - 402*t
    for side in [-1, 1]:
        span = (157 * (1-t)**.79 + 4) * rng.uniform(.53, 1.05)
        bend = rng.uniform(-19, 22) * (1-t)
        d.line([(193,y), (193+side*span*.58,y+bend*.3), (193+side*span,y+bend)], fill=(72,67,38,255), width=2)
        for i in range(48):
            u = rng.random()**.76
            x = 193+side*span*u
            yy = y+bend*u - (rng.random()-.48)*(29*(1-t)+7)*(1.15-u*.42)
            b = rng.uniform(3, 17)*(1-.72*t)*(1.14-u*.38)
            lit = rng.random()
            a = rng.uniform(.26,.72)+lit*.39+max(0,-side)*.07
            c = tuple(round(a*v) for v in (103+15*t, 149+15*t, 91-15*t))+(255,)
            d.polygon([(x-side*b*.65,yy+3), (x+side*b*.4,yy-b*.5), (x+side*b,yy-1),
                       (x+side*b*.5,yy+b*.18), (x,yy+5)], fill=c)
im = im.crop((21, 8, 363, 440)).resize((256, 384), Image.Resampling.LANCZOS)
im.save(Path(__file__).resolve().parents[1] / "assets" / "avenue" / "stadium-cedar.webp",
        quality=88, method=6, alpha_quality=98)
