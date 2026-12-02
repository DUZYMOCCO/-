"""Build the abandoned interior furniture set (7 props) as one GLB.

Models the reference sheet `docs/interior_props_reference.jpg`:
office desk + CRT + chair, filing cabinet, glass drink cooler, gondola shelf,
apartment bed, TV stand + CRT, and a pallet with crates and two drums.

Run with Blender 4.5:
  blender --background --factory-startup --python tools/build_interior_props.py

Outputs assets/models/interior_props.glb (7 flat-shaded, single-primitive nodes
sharing one 512x512 painted atlas) and a 3/4 preview sheet under docs/previews/sol15/.
"""

from argparse import ArgumentParser
import math
from pathlib import Path
import random
import sys

import bpy
from mathutils import Euler, Vector

HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parent / 'assets' / 'models' / 'interior_props.glb'
PREVIEW = HERE.parent / 'docs' / 'previews' / 'sol15' / 'interior_props_sheet.png'
ATLAS = 512
TAU = math.tau

# atlas regions: key -> (column, row, width, height) in 128px tiles (origin bottom-left)
REGIONS = {
    'wood': (0, 0, 1, 1), 'wooddark': (1, 0, 1, 1), 'steel': (2, 0, 1, 1), 'cream': (3, 0, 1, 1),
    'rust': (0, 1, 1, 1), 'black': (1, 1, 1, 1), 'glass': (2, 1, 1, 1), 'fabric': (3, 1, 1, 1),
    'linen': (0, 2, 1, 1), 'paper': (1, 2, 1, 1), 'card': (2, 2, 1, 1), 'beige': (3, 2, 1, 1),
    'red': (0, 3, 1, 1), 'blue': (1, 3, 1, 1), 'goods': (2, 3, 1, 1), 'dark': (3, 3, 1, 1),
}

INSET = 0.014


def uvr(tile, u0=0.0, v0=0.0, u1=1.0, v1=1.0):
    """Map a tile-local rect to atlas UV. 0..1 spans the whole region."""
    col, row, width, height = REGIONS[tile]
    return ((col + width * u0) / 4.0, (row + height * v0) / 4.0,
            (col + width * u1) / 4.0, (row + height * v1) / 4.0)


def goods(index, pad=0.030):
    """One of the 16 painted product swatches on the goods tile."""
    col, row = index % 4, index // 4
    return uvr('goods', col * 0.25 + pad, row * 0.25 + pad,
               (col + 1) * 0.25 - pad, (row + 1) * 0.25 - pad)


# ── atlas painting ─────────────────────────────────────────────────────────
def clamp(value, low=0.0, high=1.0):
    return min(high, max(low, value))


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def hash01(x, y, seed):
    n = (x * 73856093) ^ (y * 19349663) ^ (seed * 83492791)
    n &= 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def value_noise(x, y, seed):
    xi, yi = math.floor(x), math.floor(y)
    fx, fy = x - xi, y - yi
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    a = hash01(xi, yi, seed)
    b = hash01(xi + 1, yi, seed)
    c = hash01(xi, yi + 1, seed)
    d = hash01(xi + 1, yi + 1, seed)
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy


def fbm(x, y, seed, octaves=2):
    total, amp, freq, norm = 0.0, 1.0, 1.0, 0.0
    for i in range(octaves):
        total += value_noise(x * freq, y * freq, seed + i * 17) * amp
        norm += amp
        amp *= 0.5
        freq *= 2.07
    return total / norm


class Canvas:
    """Small software rasterizer so the atlas needs no third-party modules."""

    def __init__(self, size):
        self.n = size
        self.px = bytearray(size * size * 4)
        self.px[3::4] = b'\xff' * (size * size)

    def put(self, x, y, color, alpha=1.0):
        xi, yi = int(x), int(y)
        if not (0 <= xi < self.n and 0 <= yi < self.n):
            return
        i = (yi * self.n + xi) * 4
        if alpha >= 0.999:
            self.px[i] = int(color[0])
            self.px[i + 1] = int(color[1])
            self.px[i + 2] = int(color[2])
        else:
            for k in range(3):
                self.px[i + k] = int(self.px[i + k] + (color[k] - self.px[i + k]) * alpha)

    def rect(self, x0, y0, x1, y1, color, alpha=1.0):
        for y in range(int(y0), int(y1)):
            for x in range(int(x0), int(x1)):
                self.put(x, y, color, alpha)

    def disc(self, cx, cy, r, color, alpha=1.0):
        for y in range(int(cy - r) - 1, int(cy + r) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
                if d <= r:
                    self.put(x, y, color, alpha * clamp((r - d) * 1.4))

    def ring(self, cx, cy, r, width, color, alpha=1.0):
        for y in range(int(cy - r) - 2, int(cy + r) + 3):
            for x in range(int(cx - r) - 2, int(cx + r) + 3):
                d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
                if abs(d - r) <= width * 0.5:
                    self.put(x, y, color, alpha)

    def line(self, x0, y0, x1, y1, color, width=1.0, alpha=1.0):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
        for i in range(steps + 1):
            t = i / steps
            self.disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width * 0.5, color, alpha)

    def polyline(self, points, color, width=1.0, alpha=1.0):
        for a, b in zip(points, points[1:]):
            self.line(a[0], a[1], b[0], b[1], color, width, alpha)


def weathered(c, x0, y0, w, h, base, seed, rust=0.55, dirt=0.55, peel=0.0, scratches=6,
              rust_color=(104, 57, 35), mottle=18.0):
    """Painted metal: low-frequency mottling, grime rising from the bottom, rust bloom."""
    rng = random.Random(seed)
    for y in range(h):
        for x in range(w):
            px, py = x + x0, y + y0
            v = fbm(px * 0.075, py * 0.075, seed, 2)
            g = (v - 0.5) * mottle
            g += math.sin(px * 0.19 + py * 0.07) * 1.2
            g += math.sin(py * 0.5 + v * 4.0) * 1.4
            t = y / max(1, h - 1)
            low = clamp((0.28 - t) / 0.28)
            col = [clamp((base[i] + g - low * 30.0 * dirt) / 255) * 255 for i in range(3)]
            if peel:
                patch = fbm(px * 0.13 + 9.1, py * 0.10, seed + 5, 2)
                if patch > 1.0 - peel:
                    col = mix(col, (118, 112, 100), 0.75)
                elif patch > 0.94 - peel:
                    col = mix(col, (86, 48, 31), 0.55)
            c.put(px, py, tuple(int(clamp(v2, 0, 255)) for v2 in col))

    for _ in range(int(22 * rust) + 3):
        cx = x0 + rng.uniform(0, w)
        cy = y0 + h * (rng.random() ** 1.5) * 0.70
        r = rng.uniform(2.0, 6.5)
        for _ in range(rng.randint(2, 5)):
            c.disc(cx + rng.uniform(-r, r), cy + rng.uniform(-r * .6, r * .6),
                   rng.uniform(1.2, r), rust_color, rng.uniform(0.18, 0.5))
        if rng.random() < 0.6:
            length = rng.uniform(6, 30)
            c.line(cx, cy, cx + rng.uniform(-2, 2), cy - length, rust_color,
                   rng.uniform(0.7, 1.8), 0.28)
    if scratches:
        for _ in range(scratches):
            ya = y0 + rng.uniform(6, h - 4)
            xa = x0 + rng.uniform(0, w * .7)
            c.line(xa, ya, xa + rng.uniform(6, w * .5), ya + rng.uniform(-3, 3),
                   (214, 210, 196) if rng.random() < .5 else (58, 60, 58), rng.uniform(0.6, 1.2), 0.20)


def paint_wood(c, x0, y0, w, h):
    rng = random.Random(201)
    planks = 4
    step = w / planks
    for p in range(planks):
        base = mix((128, 88, 52), (166, 120, 72), rng.random() * 0.85)
        for y in range(h):
            for x in range(int(p * step) + 1, int((p + 1) * step) - 1):
                v = fbm((x0 + x) * 0.36, (y0 + y) * 0.05, 201 + p, 2)
                col = mix(base, (78, 50, 30), clamp(0.10 + v * 0.42))
                c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
        c.rect(x0 + p * step, y0, x0 + p * step + 1.4, y0 + h, (52, 34, 22), 0.9)
    for _ in range(30):
        x = x0 + rng.uniform(2, w - 2)
        y = y0 + rng.uniform(0, h)
        c.line(x, y, x + rng.uniform(-1.5, 1.5), y + rng.uniform(4, 20), (74, 46, 27), 0.8, 0.28)
    for _ in range(5):
        c.ring(x0 + rng.uniform(10, w - 10), y0 + rng.uniform(8, h - 8),
               rng.uniform(1.6, 3.4), 0.9, (66, 42, 26), 0.45)
    for _ in range(6):  # nails / staples
        c.disc(x0 + rng.uniform(4, w - 4), y0 + rng.uniform(4, h - 4), 1.6, (48, 40, 32), 0.7)


def paint_wooddark(c, x0, y0, w, h):
    rng = random.Random(203)
    planks = 5
    step = w / planks
    for p in range(planks):
        base = mix((92, 66, 42), (124, 92, 62), rng.random() * 0.8)
        for y in range(h):
            for x in range(int(p * step) + 1, int((p + 1) * step) - 1):
                v = fbm((x0 + x) * 0.42, (y0 + y) * 0.06, 203 + p, 2)
                col = mix(base, (52, 36, 24), clamp(0.12 + v * 0.5))
                c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
        c.rect(x0 + p * step, y0, x0 + p * step + 1.6, y0 + h, (38, 26, 18), 0.9)
    for _ in range(26):
        x = x0 + rng.uniform(2, w - 2)
        y = y0 + rng.uniform(0, h)
        c.line(x, y, x + rng.uniform(-1.5, 1.5), y + rng.uniform(4, 22), (58, 40, 26), 0.9, 0.32)
    for _ in range(10):
        c.disc(x0 + rng.uniform(0, w), y0 + rng.uniform(0, h), rng.uniform(1.5, 4.5), (44, 34, 24), 0.3)


def paint_steel(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (124, 130, 134), 211, rust=0.62, dirt=0.62, scratches=9,
              rust_color=(108, 60, 34))
    rng = random.Random(213)
    for _ in range(9):
        gx = x0 + rng.uniform(2, w - 2)
        gy = y0 + rng.uniform(10, h)
        c.line(gx, gy, gx + rng.uniform(-2, 2), gy - rng.uniform(14, 44), (100, 56, 32),
               rng.uniform(0.8, 2.0), 0.22)


def paint_cream(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (215, 209, 192), 221, rust=0.55, dirt=0.55, peel=0.06,
              scratches=7, rust_color=(112, 62, 36))


def paint_beige(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (198, 188, 160), 231, rust=0.22, dirt=0.5, scratches=7,
              rust_color=(118, 86, 52), mottle=14.0)
    rng = random.Random(233)
    for _ in range(7):  # old smoked-plastic yellowing
        c.disc(x0 + rng.uniform(0, w), y0 + rng.uniform(0, h), rng.uniform(6, 18),
               (186, 176, 142), 0.18)


def paint_black(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (52, 54, 56), 241, rust=0.42, dirt=0.5, scratches=8,
              rust_color=(94, 58, 40), mottle=13.0)


def paint_rust(c, x0, y0, w, h):
    rng = random.Random(251)
    for y in range(h):
        for x in range(w):
            px, py = x + x0, y + y0
            v = fbm(px * 0.14, py * 0.14, 251, 2)
            w2 = fbm(px * 0.5, py * 0.5, 253, 1)
            col = mix((72, 43, 30), (150, 91, 52), v * 0.9 + w2 * 0.25)
            c.put(px, py, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(36):
        cx = x0 + rng.uniform(0, w)
        cy = y0 + rng.uniform(0, h)
        c.disc(cx, cy, rng.uniform(1.5, 5), (48, 30, 22), rng.uniform(0.2, 0.5))


def paint_glass(c, x0, y0, w, h):
    # quadrants: plain (upper-left), dusty (upper-right), sheen (lower-left), dark interior (lower-right)
    for qx in range(2):
        for qy in range(2):
            for y in range(h // 2):
                for x in range(w // 2):
                    px = qx * w // 2 + x
                    py = qy * h // 2 + y
                    v = fbm((x0 + px) * 0.11, (y0 + py) * 0.11, 261, 2)
                    t = y / (h / 2)
                    if qx == 0 and qy == 0:
                        col = mix((58, 70, 74), (112, 130, 132), 0.22 + 0.55 * t + v * 0.22)
                    elif qx == 1 and qy == 1:
                        col = mix((60, 72, 76), (104, 118, 120), v * 0.5 + 0.2)
                        rim = min(x, y, w // 2 - 1 - x, h // 2 - 1 - y)
                        if rim < 3:
                            col = mix(col, (156, 163, 158), 0.5)
                    elif qx == 0 and qy == 1:
                        col = mix((70, 82, 84), (128, 138, 134), 0.25 + v * 0.3)
                    else:
                        col = mix((22, 23, 22), (44, 44, 40), v * 0.7)
                    c.put(x0 + px, y0 + py, tuple(int(v2) for v2 in col))
    rng = random.Random(263)
    cx, cy = x0 + w * .70, y0 + h * .74
    for _ in range(8):
        a = rng.uniform(0, TAU)
        length = rng.uniform(12, 56)
        bend = rng.uniform(-6, 6)
        mid = (cx + math.cos(a) * length * .55, cy + math.sin(a) * length * .55)
        c.polyline([(cx, cy), mid, (cx + math.cos(a) * length + bend, cy + math.sin(a) * length)],
                   (176, 188, 186), 0.6, 0.32)
    for _ in range(3):
        a = rng.uniform(0, TAU)
        r = rng.uniform(7, 13)
        bx, by = cx + math.cos(a) * r, cy + math.sin(a) * r
        c.polyline([(bx - 3, by + 2), (bx, by - 1), (bx + 3, by + 3), (bx, by - 3), (bx - 2, by - 2)],
                   (164, 176, 174), 0.55, 0.20)
    # a second crack in the clean quadrant so the TV screen reads shattered
    cx2, cy2 = x0 + w * .27, y0 + h * .32
    for _ in range(5):
        a = rng.uniform(0, TAU)
        length = rng.uniform(8, 34)
        c.polyline([(cx2, cy2), (cx2 + math.cos(a) * length * .6, cy2 + math.sin(a) * length * .6),
                    (cx2 + math.cos(a) * length, cy2 + math.sin(a) * length)],
                   (168, 180, 178), 0.55, 0.26)
    for _ in range(3):
        wx, wy = x0 + rng.uniform(6, w * .42), y0 + rng.uniform(4, h * .42)
        c.line(wx, wy, wx + rng.uniform(10, 34), wy + rng.uniform(-4, 4), (150, 158, 152), 2.2, 0.11)


def paint_fabric(c, x0, y0, w, h):
    rng = random.Random(271)
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.10, (y0 + y) * 0.10, 271, 2)
            fold = math.sin(x * 0.085 + y * 0.17 + v * 3.4) * 7.0 + math.sin(y * 0.31 + v * 2.0) * 2.6
            col = mix((94, 110, 114), (148, 162, 160), 0.32 + v * 0.55)
            col = tuple(clamp(c2 + fold, 0, 255) for c2 in col)
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(16):  # creases
        x = x0 + rng.uniform(0, w)
        y = y0 + rng.uniform(0, h)
        c.line(x, y, x + rng.uniform(-22, 22), y + rng.uniform(-12, 12), (76, 92, 96),
               rng.uniform(0.8, 1.8), 0.22)
    for _ in range(22):  # dust bloom
        c.disc(x0 + rng.uniform(0, w), y0 + rng.uniform(0, h), rng.uniform(2, 8),
               (166, 174, 166), 0.11)
    for _ in range(5):  # weave lines
        y = y0 + rng.uniform(0, h)
        c.line(x0, y, x0 + w, y + rng.uniform(-2, 2), (120, 134, 134), 0.7, 0.10)


def paint_linen(c, x0, y0, w, h):
    rng = random.Random(281)
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.13, (y0 + y) * 0.13, 281, 2)
            col = mix((206, 202, 190), (234, 231, 220), 0.35 + v * 0.6)
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(10):  # grime blotches
        c.disc(x0 + rng.uniform(0, w), y0 + rng.uniform(0, h), rng.uniform(4, 14),
               (186, 180, 164), 0.20)
    for _ in range(9):  # fold shadows
        x = x0 + rng.uniform(0, w)
        y = y0 + rng.uniform(0, h)
        c.line(x, y, x + rng.uniform(-26, 26), y + rng.uniform(-8, 8), (168, 164, 150), 1.4, 0.20)
    for i in range(0, h, 16):  # quilting / weave
        c.line(x0, y0 + i, x0 + w, y0 + i, (196, 192, 180), 0.6, 0.08)


def paint_paper(c, x0, y0, w, h):
    rng = random.Random(291)
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.16, (y0 + y) * 0.16, 291, 2)
            col = mix((214, 211, 200), (240, 238, 228), 0.3 + v * 0.6)
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(14):  # typewriting lines
        y = y0 + rng.uniform(0, h)
        x = x0 + rng.uniform(4, w * .4)
        c.line(x, y, x + rng.uniform(16, w * .45), y, (86, 88, 84), 0.8, 0.30)
    for _ in range(4):  # stamp / stain
        c.disc(x0 + rng.uniform(8, w - 8), y0 + rng.uniform(8, h - 8), rng.uniform(3, 7),
               (142, 96, 68), 0.25)
    c.rect(x0, y0, x0 + w, y0 + 2, (196, 192, 180), 0.4)


def paint_card(c, x0, y0, w, h):
    rng = random.Random(301)
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.12, (y0 + y) * 0.12, 301, 2)
            base = mix((146, 112, 74), (176, 144, 102), 0.3 + v * 0.6)
            grain = math.sin((x0 + x) * 0.55 + v * 6.0) * 3.0
            col = tuple(clamp(c2 + grain, 0, 255) for c2 in base)
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(6):  # corrugation lines
        x = x0 + rng.uniform(0, w)
        c.line(x, y0, x + rng.uniform(-3, 3), y0 + h, (120, 90, 58), 1.0, 0.16)
    # packing tape across the middle
    c.rect(x0, y0 + h * 0.46, x0 + w, y0 + h * 0.56, (196, 178, 138), 0.55)
    c.rect(x0, y0 + h * 0.46, x0 + w, y0 + h * 0.475, (168, 148, 112), 0.5)
    for _ in range(12):
        c.disc(x0 + rng.uniform(0, w), y0 + rng.uniform(0, h), rng.uniform(2, 6),
               (112, 82, 52), 0.22)
    c.rect(x0, y0, x0 + w, y0 + 3, (110, 82, 52), 0.5)


def paint_red(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (152, 56, 44), 311, rust=1.25, dirt=0.75, peel=0.12,
              scratches=10, rust_color=(96, 56, 34))
    rng = random.Random(313)
    for _ in range(14):
        cx = x0 + rng.uniform(0, w)
        cy = y0 + rng.uniform(0, h)
        c.disc(cx, cy, rng.uniform(2, 6), (92, 52, 32), 0.30)


def paint_blue(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (66, 92, 120), 321, rust=1.2, dirt=0.7, peel=0.12,
              scratches=10, rust_color=(104, 58, 34))
    rng = random.Random(323)
    for _ in range(14):
        cx = x0 + rng.uniform(0, w)
        cy = y0 + rng.uniform(0, h)
        c.disc(cx, cy, rng.uniform(2, 6), (98, 56, 34), 0.28)


GOODS_COLORS = [
    (176, 64, 54), (72, 106, 158), (88, 132, 74), (200, 168, 72),
    (196, 116, 54), (118, 84, 150), (64, 132, 132), (226, 222, 208),
    (132, 96, 62), (198, 110, 132), (124, 132, 74), (106, 108, 106),
    (222, 206, 168), (146, 52, 44), (150, 150, 142), (196, 212, 218),
]


def paint_goods(c, x0, y0, w, h):
    """4x4 grid of pre-packed product swatches; block 15 is pale glass sheen."""
    rng = random.Random(331)
    bw, bh = w // 4, h // 4
    for i, base in enumerate(GOODS_COLORS):
        col, row = i % 4, i // 4
        bx, by = x0 + col * bw, y0 + row * bh
        if i == 15:  # sheen block for glass highlights / lit interior
            for y in range(bh):
                t = y / max(1, bh - 1)
                cc = mix((150, 176, 190), (226, 236, 240), 0.30 + t * 0.55)
                c.rect(bx, by + y, bx + bw, by + y + 1, tuple(int(v) for v in cc), 1.0)
            continue
        # smooth vertical shading keeps the swatches readable while staying cheap to encode
        for y in range(bh):
            t = y / max(1, bh - 1)
            shade = 0.86 + t * 0.22
            cc = tuple(int(clamp(base[k] * shade, 0, 255)) for k in range(3))
            c.rect(bx, by + y, bx + bw, by + y + 1, cc, 1.0)
        c.rect(bx, by + int(bh * 0.82), bx + bw, by + bh, (255, 255, 255), 0.10)
        # packaging: label band, cap seam, print mark
        c.rect(bx + 1, by + int(bh * 0.50), bx + bw - 1, by + int(bh * 0.70), (232, 228, 214), 0.55)
        c.rect(bx + 1, by + int(bh * 0.14), bx + bw - 1, by + int(bh * 0.20), (40, 40, 38), 0.35)
        c.rect(bx, by + bh - 2, bx + bw, by + bh, (26, 26, 24), 0.45)
        c.line(bx + bw * 0.5, by + int(bh * 0.24), bx + bw * 0.5, by + int(bh * 0.46),
               (46, 44, 40), 1.4, 0.35)
        for _ in range(3):
            c.disc(bx + rng.uniform(2, bw - 2), by + rng.uniform(2, bh - 2), rng.uniform(1, 3),
                   (30, 30, 28), 0.18)


def paint_dark(c, x0, y0, w, h):
    rng = random.Random(341)
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.10, (y0 + y) * 0.10, 341, 2)
            t = y / max(1, h - 1)
            col = mix((16, 17, 17), (54, 54, 50), 0.10 + t * 0.45 + v * 0.25)
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(14):
        c.disc(x0 + rng.uniform(0, w), y0 + rng.uniform(0, h), rng.uniform(2, 7),
               (70, 66, 60), 0.12)


TILE_PAINTERS = {
    'wood': paint_wood, 'wooddark': paint_wooddark, 'steel': paint_steel, 'cream': paint_cream,
    'rust': paint_rust, 'black': paint_black, 'glass': paint_glass, 'fabric': paint_fabric,
    'linen': paint_linen, 'paper': paint_paper, 'card': paint_card, 'beige': paint_beige,
    'red': paint_red, 'blue': paint_blue, 'goods': paint_goods, 'dark': paint_dark,
}


def make_atlas():
    c = Canvas(ATLAS)
    for name, painter in TILE_PAINTERS.items():
        col, row, width, height = REGIONS[name]
        painter(c, col * 128, row * 128, width * 128, height * 128)
    # mild ordered dither, then quantise so the atlas stays light in the GLB
    for y in range(ATLAS):
        for x in range(ATLAS):
            g = ((hash01(x, y, 909) - 0.5) * 4.0) if (x + y) % 3 else 0.0
            i = (y * ATLAS + x) * 4
            for k in range(3):
                c.px[i + k] = int(clamp(c.px[i + k] + g, 0, 255)) & 0xF8
    image = bpy.data.images.new('Interior paint atlas', ATLAS, ATLAS, alpha=False)
    image.colorspace_settings.name = 'sRGB'
    image.pixels.foreach_set([v / 255.0 for v in c.px])
    image.pack()
    return image


def make_material(image):
    material = bpy.data.materials.new('Interior weathered paint, cloth and paper')
    material.use_nodes = True
    material.use_backface_culling = True
    material.diffuse_color = (.55, .52, .46, 1)
    tree = material.node_tree
    bsdf = tree.nodes['Principled BSDF']
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Linear'
    tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = .88
    bsdf.inputs['Metallic'].default_value = .0
    return material


# ── geometry ───────────────────────────────────────────────────────────────
def centroid(points):
    n = len(points)
    return (sum(p[0] for p in points) / n, sum(p[1] for p in points) / n,
            sum(p[2] for p in points) / n)


def newell(points):
    nx = ny = nz = 0.0
    for i, p in enumerate(points):
        q = points[(i + 1) % len(points)]
        nx += (p[1] - q[1]) * (p[2] + q[2])
        ny += (p[2] - q[2]) * (p[0] + q[0])
        nz += (p[0] - q[0]) * (p[1] + q[1])
    return nx, ny, nz


class Mesh:
    def __init__(self):
        self.verts = []
        self.faces = []   # (indices, uvs)

    def add(self, points, uvs, inside=None):
        points = [tuple(float(v) for v in p) for p in points]
        if len(points) < 3:
            return
        if inside is not None:
            n = newell(points)
            c = centroid(points)
            if sum((c[i] - inside[i]) * n[i] for i in range(3)) < 0:
                points.reverse()
                uvs = list(uvs)[::-1]
        base = len(self.verts)
        self.verts.extend(points)
        self.faces.append(([base + i for i in range(len(points))], list(uvs)))

    def quad(self, p0, p1, p2, p3, tile, rect=None, inside=None):
        r = rect or uvr(tile, INSET, INSET, 1 - INSET, 1 - INSET)
        uvs = [(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])]
        self.add([p0, p1, p2, p3], uvs, inside)

    def tube(self, rings, tile, side=None, caps=True, cap_inside_start=None,
             cap_inside_end=None, cap_radius=0.47):
        n = len(rings[0])
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            inside = centroid(r0 + r1)
            for j in range(n):
                k = (j + 1) % n
                self.quad(r0[j], r0[k], r1[k], r1[j], tile, side, inside)
        if not caps:
            return
        angles = [TAU * j / n for j in range(n)]
        circle = [(0.5 + cap_radius * math.cos(a), 0.5 + cap_radius * math.sin(a)) for a in angles]
        r = uvr(tile, 0, 0, 1, 1)
        inside0 = cap_inside_start or centroid(rings[1])
        inside1 = cap_inside_end or centroid(rings[-2])
        self.add(rings[0][::-1], [(r[0] + u * (r[2] - r[0]), r[1] + v * (r[3] - r[1]))
                                  for u, v in circle[::-1]], inside0)
        self.add(rings[-1], [(r[0] + u * (r[2] - r[0]), r[1] + v * (r[3] - r[1]))
                             for u, v in circle], inside1)

    def box(self, center, size, tile, rot=None, rect=None):
        cx, cy, cz = center
        sx, sy, sz = (size[0] / 2, size[1] / 2, size[2] / 2)
        if rot is not None and not hasattr(rot, 'to_matrix'):
            rot = Euler(tuple(rot))
        corners = []
        for z in (-sz, sz):
            for y in (-sy, sy):
                for x in (-sx, sx):
                    p = Vector((x, y, z))
                    if rot:
                        p.rotate(rot)
                    corners.append((cx + p.x, cy + p.y, cz + p.z))
        quads = {
            'z-': (0, 1, 3, 2), 'z+': (4, 6, 7, 5),
            'y-': (0, 4, 5, 1), 'y+': (2, 3, 7, 6),
            'x-': (0, 2, 6, 4), 'x+': (1, 5, 7, 3),
        }
        r = rect or uvr(tile, INSET, INSET, 1 - INSET, 1 - INSET)
        uvs = [(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])]
        for ids in quads.values():
            self.add([corners[i] for i in ids], uvs, (cx, cy, cz))

    def cylinder(self, center, radius, height, tile, sides=10, rect=None, ratio=1.0, phase=0.0):
        cx, cy, cz = center
        rings = []
        for z, r in ((cz - height / 2, radius), (cz + height / 2, radius * ratio)):
            rings.append([(cx + r * math.cos(TAU * j / sides + phase),
                           cy + r * math.sin(TAU * j / sides + phase), z) for j in range(sides)])
        self.tube(rings, tile, rect)

    def merge(self, other, offset=(0, 0, 0), rot=None):
        base = len(self.verts)
        mat = Euler(tuple(rot)).to_matrix() if rot else None
        for v in other.verts:
            p = mat @ Vector(v) if mat else Vector(v)
            self.verts.append((p.x + offset[0], p.y + offset[1], p.z + offset[2]))
        for idx, uvs in other.faces:
            self.faces.append(([base + i for i in idx], uvs))


# ── FurnOfficeDesk ─────────────────────────────────────────────────────────
def office_chair(m, offset, yaw=0.30, tilt=0.05):
    chair = Mesh()
    chair.box((0.00, 0.00, 0.435), (0.44, 0.42, 0.055), 'black')          # seat pan
    chair.box((0.00, -0.005, 0.472), (0.42, 0.40, 0.022), 'black')        # cushion
    chair.box((0.00, 0.205, 0.715), (0.42, 0.055, 0.46), 'black')         # back pad
    chair.box((0.00, 0.185, 0.50), (0.09, 0.06, 0.16), 'black')           # back spine
    for side in (-1, 1):
        chair.box((side * 0.215, 0.12, 0.545), (0.035, 0.13, 0.03), 'black')
        chair.box((side * 0.215, 0.04, 0.575), (0.05, 0.28, 0.03), 'black')
    chair.cylinder((0.00, 0.00, 0.29), 0.028, 0.25, 'black', 6)
    chair.cylinder((0.00, 0.00, 0.10), 0.055, 0.05, 'black', 6)
    for i in range(5):
        a = TAU * i / 5 + 0.35
        dx, dy = -math.sin(a), math.cos(a)
        chair.box((dx * 0.15, dy * 0.15, 0.078), (0.05, 0.30, 0.028), 'black', rot=(0, 0, a))
        chair.box((dx * 0.295, dy * 0.295, 0.035), (0.05, 0.08, 0.055), 'black')
    m.merge(chair, offset, (tilt, 0, yaw))


def office_desk(m):
    # steel pedestal desk, wooden top; the chair and keyboard sit on the -y (user) side
    m.box((0.00, -0.14, 0.755), (1.55, 0.92, 0.05), 'wood')               # desk top
    m.box((0.00, -0.14, 0.695), (1.45, 0.86, 0.07), 'steel')               # apron
    m.box((-0.735, -0.14, 0.375), (0.05, 0.86, 0.63), 'steel')             # left panel
    m.box((0.575, -0.14, 0.345), (0.36, 0.84, 0.62), 'steel')              # right pedestal
    m.box((0.00, 0.295, 0.40), (1.40, 0.03, 0.58), 'steel')                # modesty panel
    m.box((0.00, -0.14, 0.035), (1.40, 0.62, 0.06), 'rust')                # kick strip
    for z in (0.505, 0.205):                                               # two drawer fronts
        m.box((0.575, -0.566, z), (0.32, 0.03, 0.26), 'steel')
        m.box((0.575, -0.586, z), (0.16, 0.014, 0.018), 'black')
    m.box((0.575, -0.568, 0.358), (0.34, 0.012, 0.016), 'black')           # drawer gaps
    m.box((0.575, -0.568, 0.658), (0.34, 0.012, 0.016), 'black')
    for side in (-1, 1):                                                   # leg rust line
        m.box((side * 0.735, -0.50, 0.10), (0.052, 0.08, 0.14), 'rust')

    # CRT monitor, screen toward the user
    m.box((0.30, 0.10, 0.795), (0.30, 0.28, 0.03), 'beige')                # foot
    m.box((0.30, 0.11, 0.835), (0.13, 0.15, 0.08), 'beige')                # neck
    m.box((0.30, 0.10, 1.00), (0.44, 0.32, 0.32), 'beige')                 # body
    m.box((0.30, 0.26, 0.975), (0.34, 0.10, 0.24), 'beige')                # rear hump
    m.box((0.30, -0.065, 1.00), (0.43, 0.04, 0.30), 'beige')               # bezel
    m.quad((0.135, -0.087, 0.885), (0.465, -0.087, 0.885),
           (0.465, -0.087, 1.115), (0.135, -0.087, 1.115),
           'glass', uvr('glass', .54, .04, .96, .46), (0.30, 0.10, 1.00))
    m.box((0.30, -0.087, 0.845), (0.16, 0.008, 0.03), 'steel')             # brand strip
    m.box((0.44, -0.078, 0.845), (0.025, 0.012, 0.02), 'black')            # power knob
    for i in range(3):                                                     # top vents
        m.box((0.30, 0.11 + i * 0.05, 1.163), (0.30, 0.02, 0.006), 'black')

    # keyboard, mouse, papers
    m.box((0.14, -0.20, 0.784), (0.42, 0.16, 0.03), 'beige', rot=(0, 0, -0.07))
    for i in range(3):
        m.box((0.14, -0.20 + (i - 1) * 0.042, 0.800), (0.36, 0.022, 0.006), 'black',
              rot=(0, 0, -0.07))
    m.box((0.50, -0.21, 0.785), (0.07, 0.10, 0.025), 'beige', rot=(0, 0, 0.20))
    for px, py, rz in ((-0.34, -0.16, 0.10), (-0.27, -0.09, -0.07), (-0.41, -0.08, 0.24)):
        m.box((px, py, 0.782), (0.23, 0.30, 0.004), 'paper', rot=(0, 0, rz))

    office_chair(m, (0.02, -0.46, 0.0), yaw=0.28, tilt=0.05)


# ── FurnCabinet ────────────────────────────────────────────────────────────
def cabinet(m):
    w, d = 1.18, 0.44
    body_h = 1.44
    m.box((0.0, 0.0, body_h / 2), (w, d, body_h), 'steel')
    m.box((0.0, 0.0, body_h + 0.012), (w + 0.03, d + 0.02, 0.026), 'steel')   # top cap
    m.box((0.0, -0.005, 0.035), (w - 0.06, d - 0.03, 0.07), 'rust')           # plinth
    face = -d / 2 - 0.014

    # top drawer: closed
    zt = 1.20
    m.box((0.0, face, zt), (w - 0.07, 0.028, 0.40), 'steel')
    m.box((0.0, face - 0.016, zt + 0.115), (0.17, 0.012, 0.065), 'black')     # label holder
    m.box((0.0, face - 0.018, zt - 0.062), (0.24, 0.012, 0.022), 'black')     # pull

    # middle drawer: pulled open with files inside
    zm = 0.78
    m.box((0.0, 0.09, zm), (w - 0.12, 0.05, 0.42), 'dark')                     # cavity back
    bx, by = 0.0, -d / 2 - 0.105
    m.box((bx, by, zm - 0.19), (w - 0.14, 0.30, 0.022), 'steel')               # drawer floor
    for side in (-1, 1):
        m.box((side * (w - 0.16) / 2, by, zm + 0.06), (0.022, 0.30, 0.30), 'steel')
    m.box((bx, by - 0.155, zm), (w - 0.07, 0.028, 0.42), 'steel')              # drawer front
    m.box((bx, by - 0.172, zm - 0.062), (0.24, 0.012, 0.022), 'black')
    m.box((bx, by - 0.172, zm + 0.115), (0.17, 0.012, 0.065), 'black')
    for i in range(9):                                                          # hanging files
        fz = zm + 0.02 + (i % 3) * 0.012
        m.box((-0.475 + i * 0.118, by - 0.01, fz), (0.022, 0.255, 0.34),
              'goods', rect=goods((i * 3) % 15), rot=(0.045 * (i - 4), 0, 0))

    # bottom drawer: ajar
    zb = 0.36
    m.box((0.0, -d / 2 - 0.055, zb), (w - 0.07, 0.028, 0.40), 'steel')
    m.box((0.0, -d / 2 - 0.072, zb - 0.062), (0.24, 0.012, 0.022), 'black')
    m.box((0.0, -d / 2 - 0.048, zb + 0.205), (w - 0.09, 0.02, 0.016), 'black')  # shadow gap

    # dented cardboard box on top
    m.box((0.0, 0.0, body_h + 0.175), (0.62, 0.40, 0.30), 'card', rot=(0, 0.02, 0.03))
    m.box((0.03, -0.01, body_h + 0.335), (0.48, 0.38, 0.03), 'card', rot=(0.03, 0.05, 0.07))
    m.box((-0.19, -0.01, body_h + 0.325), (0.22, 0.36, 0.02), 'card', rot=(0, -0.11, -0.05))
    m.box((0.0, -0.19, body_h + 0.20), (0.38, 0.014, 0.22), 'card', rot=(0, 0, 0.03))
    m.box((0.12, 0.07, body_h + 0.20), (0.28, 0.014, 0.20), 'card', rot=(0, 0, 0.04))


# ── FurnFridgeCase ─────────────────────────────────────────────────────────
def fridge_case(m):
    w, d = 2.16, 0.66
    front = -d / 2

    # open carcass: header, base, side walls and back, so the stock stays visible
    m.box((0.0, 0.02, 1.92), (w + 0.02, d, 0.12), 'cream')                    # header
    m.box((0.0, 0.02, 1.845), (w + 0.02, d, 0.03), 'black')                   # header trim
    m.box((0.0, 0.02, 0.11), (w, d - 0.02, 0.22), 'black')                    # base plinth
    m.box((0.0, front + 0.01, 0.228), (w - 0.02, 0.03, 0.028), 'rust')        # rusted base band
    m.box((0.0, 0.315, 1.04), (w - 0.20, 0.03, 1.64), 'cream')                # back wall
    m.box((0.0, 0.298, 1.04), (w - 0.22, 0.02, 1.62), 'dark')                 # dark liner
    for side in (-1, 1):                                                      # side walls
        m.box((side * (w / 2 - 0.05), 0.02, 1.04), (0.10, d - 0.04, 1.64), 'cream')
    m.box((0.0, 0.06, 0.235), (w - 0.20, 0.50, 0.03), 'steel')                # cavity floor
    m.box((0.0, 0.06, 1.80), (w - 0.20, 0.50, 0.03), 'steel')                 # cavity ceiling

    shelves = (0.50, 0.76, 1.02, 1.28, 1.54)
    for z in shelves:
        m.box((0.0, 0.06, z), (w - 0.20, 0.48, 0.02), 'steel')                # shelf
        m.box((0.0, front + 0.165, z + 0.012), (w - 0.22, 0.02, 0.032), 'black')

    # sparse drinks: cans and bottles in two rows per shelf
    rng = random.Random(11)
    for z in shelves:
        for row_y in (-0.05, 0.115):
            for i in range(6):
                if rng.random() < 0.22:
                    continue
                x = -0.80 + i * 0.325 + rng.uniform(-0.014, 0.014)
                if rng.random() < 0.74:
                    h = rng.uniform(0.15, 0.19)
                    m.cylinder((x, row_y, z + 0.010 + h / 2), 0.046, h, 'goods', 6,
                               rect=goods(rng.randrange(15), pad=0.05))
                else:
                    m.cylinder((x, row_y, z + 0.010 + 0.118), 0.043, 0.236, 'goods', 6,
                               rect=goods(rng.randrange(15), pad=0.05))

    # glass doors: heavy frame, pale reflection streaks, stock reads through
    dz0, dz1 = 0.26, 1.82
    zc, hz = (dz0 + dz1) / 2, dz1 - dz0
    for x0, x1 in ((-1.02, -0.03), (0.03, 1.02)):
        xc, xw = (x0 + x1) / 2, x1 - x0
        m.box((xc, front + 0.015, dz1 - 0.025), (xw, 0.05, 0.05), 'cream')     # top rail
        m.box((xc, front + 0.015, dz0 + 0.025), (xw, 0.05, 0.05), 'cream')     # bottom rail
        for gx in (x0 + 0.06, x1 - 0.06):                                      # edge reflections
            m.quad((gx - 0.022, front - 0.006, dz0 + 0.06), (gx + 0.022, front - 0.006, dz0 + 0.06),
                   (gx + 0.022, front - 0.006, dz1 - 0.06), (gx - 0.022, front - 0.006, dz1 - 0.06),
                   'goods', goods(15, pad=0.02), (xc, 0.10, zc))
        for gz, ang in ((1.62, -0.42), (0.98, -0.42)):                          # diagonal streaks
            m.box((xc, front - 0.004, gz), (0.56, 0.006, 0.032), 'goods',
                  rect=goods(15, pad=0.02), rot=(0, ang, 0))
    for side in (-1, 1):                                                        # outer stiles
        m.box((side * 1.045, front + 0.012, zc), (0.055, 0.055, hz), 'cream')
    m.box((0.0, front - 0.002, zc), (0.06, 0.07, hz), 'black')                  # centre mullion
    for side in (-1, 1):                                                        # handles
        m.box((side * 0.072, front - 0.028, 1.10), (0.032, 0.035, 0.42), 'black')
        m.box((side * 0.072, front - 0.052, 1.10), (0.020, 0.03, 0.30), 'steel')
    for i in range(5):                                                          # base grille
        m.box((-0.80 + i * 0.40, front + 0.004, 0.075), (0.34, 0.02, 0.014), 'black')
    m.box((0.0, front + 0.006, 0.135), (1.80, 0.02, 0.014), 'black')
    for sx in (-1, 1):                                                          # corner rust
        m.box((sx * (w / 2 - 0.035), front + 0.002, 0.34), (0.14, 0.014, 0.26), 'rust')


# ── FurnStoreShelf ─────────────────────────────────────────────────────────
def store_shelf(m):
    w, d = 1.94, 0.62
    m.box((0.0, 0.0, 0.055), (w, d, 0.11), 'steel')                             # plinth
    m.box((0.0, 0.0, 0.78), (w - 0.04, 0.05, 1.30), 'steel')                    # centre spine
    for sx in (-1, 1):                                                          # end frames
        x = sx * (w / 2 - 0.03)
        for sy in (-1, 1):
            m.box((x, sy * 0.265, 0.72), (0.045, 0.045, 1.28), 'steel')
        m.box((x, 0.0, 1.375), (0.05, d - 0.04, 0.05), 'steel')
        m.box((x, 0.0, 0.155), (0.05, d - 0.10, 0.03), 'steel')
    tiers = (0.30, 0.62, 0.94, 1.24)
    for z in tiers:
        for sy in (-1, 1):
            m.box((0.0, sy * 0.175, z), (w - 0.10, 0.27, 0.022), 'steel')
            m.box((0.0, sy * 0.315, z - 0.008), (w - 0.10, 0.02, 0.048), 'black')

    rng = random.Random(7)
    for z in tiers:
        for sy in (-1, 1):
            slots = 6
            for i in range(slots):
                if rng.random() < 0.17:
                    continue
                x = -w / 2 + 0.20 + i * ((w - 0.40) / (slots - 1))
                hh = rng.uniform(0.13, 0.25)
                ww = rng.uniform(0.11, 0.16)
                dd = rng.uniform(0.10, 0.15)
                yy = sy * 0.175 + rng.uniform(-0.03, 0.03)
                m.box((x, yy, z + 0.011 + hh / 2), (ww, dd, hh), 'goods',
                      rect=goods(rng.randrange(15)), rot=(0, 0, rng.uniform(-0.10, 0.10)))
                if rng.random() < 0.40:   # a short bottle in front of the box
                    m.box((x + rng.uniform(-0.03, 0.03), sy * 0.275, z + 0.011 + 0.075),
                          (0.07, 0.07, 0.15), 'goods',
                          rect=goods(rng.randrange(15)), rot=(0, 0, rng.uniform(-0.2, 0.2)))

    # scattered fallen stock on the floor in front
    m.box((-0.42, -0.46, 0.035), (0.20, 0.13, 0.07), 'goods', rect=goods(0), rot=(0, 0, 0.45))
    m.box((-0.10, -0.50, 0.028), (0.16, 0.11, 0.055), 'goods', rect=goods(2), rot=(0, 0, -0.30))
    m.cylinder((0.36, -0.47, 0.045), 0.042, 0.11, 'goods', 6, rect=goods(5, pad=0.05))
    m.cylinder((0.62, -0.43, 0.045), 0.040, 0.10, 'goods', 6, rect=goods(1, pad=0.05))


# ── FurnBed ────────────────────────────────────────────────────────────────
def bed(m):
    lx, ly = 2.00, 1.18
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.box((sx * (lx / 2 - 0.05), sy * (ly / 2 - 0.04), 0.17),
                  (0.085, 0.085, 0.34), 'wood')
    m.box((0.0, 0.0, 0.315), (lx - 0.09, ly - 0.09, 0.10), 'wood')             # rails
    m.box((0.0, 0.0, 0.375), (lx - 0.12, ly - 0.12, 0.03), 'wooddark')          # slats
    m.box((0.0, 0.0, 0.455), (lx - 0.10, ly - 0.10, 0.16), 'linen')             # mattress
    m.box((0.0, 0.0, 0.545), (lx - 0.16, ly - 0.16, 0.02), 'linen')             # sheet

    # headboard at -x, footboard at +x
    for sy in (-1, 1):
        m.box((-lx / 2 + 0.035, sy * (ly / 2 - 0.045), 0.39), (0.075, 0.075, 0.78), 'wood')
        m.box((lx / 2 - 0.035, sy * (ly / 2 - 0.045), 0.28), (0.075, 0.075, 0.56), 'wood')
    m.box((-lx / 2 + 0.035, 0.0, 0.725), (0.06, ly - 0.05, 0.08), 'wood')        # head rail
    m.box((-lx / 2 + 0.035, 0.0, 0.50), (0.055, ly - 0.05, 0.06), 'wood')
    for i in range(3):
        m.box((-lx / 2 + 0.038, (i - 1) * 0.30, 0.61), (0.032, 0.10, 0.30), 'wooddark')
    m.box((lx / 2 - 0.035, 0.0, 0.49), (0.055, ly - 0.05, 0.07), 'wood')        # foot rail
    for sy in (-1, 1):                                                           # side rails
        m.box((0.0, sy * (ly / 2 - 0.035), 0.365), (lx - 0.10, 0.05, 0.075), 'wood')

    # blanket swept over the mattress so it drapes instead of stacking
    prof = [(-0.575, 0.455), (-0.565, 0.565), (-0.47, 0.632), (-0.25, 0.658),
            (0.0, 0.664), (0.25, 0.658), (0.47, 0.632), (0.565, 0.565), (0.575, 0.455)]
    rings = []
    for x in (0.93, 0.66, 0.34, 0.02, -0.30):
        ring = []
        for i, (y, z) in enumerate(prof):
            wob = 0.009 * math.sin(x * 5.5 + i * 1.9)
            ring.append((x + 0.006 * math.sin(i * 2.1), y, z + wob))
        rings.append(ring)
    m.tube(rings, 'fabric')
    m.box((-0.34, 0.0, 0.585), (0.12, ly - 0.10, 0.115), 'fabric', rot=(0, 0.09, 0))  # folded edge
    for i in range(3):                                                           # creases
        m.box((0.16 + i * 0.26, 0.0, 0.673), (0.14, ly - 0.16, 0.012), 'fabric',
              rot=(0, 0, 0.10 * (1 - i)))
    m.box((0.935, -0.02, 0.50), (0.055, ly - 0.14, 0.19), 'fabric', rot=(0, -0.10, 0))  # hem

    # dusty pillows
    m.box((-0.76, 0.10, 0.60), (0.38, 0.62, 0.13), 'linen', rot=(0, 0.04, 0.06))
    m.box((-0.74, -0.30, 0.585), (0.32, 0.36, 0.105), 'linen', rot=(0, 0.02, -0.15))


# ── FurnTvSet ──────────────────────────────────────────────────────────────
def tv_set(m):
    w, d = 1.10, 0.50
    m.box((0.0, 0.0, 0.565), (w, d, 0.05), 'wood')                              # top
    m.box((0.0, 0.0, 0.21), (w - 0.10, d - 0.05, 0.032), 'wooddark')            # lower shelf
    for sx in (-1, 1):
        m.box((sx * (w / 2 - 0.03), 0.0, 0.30), (0.05, d - 0.03, 0.55), 'wooddark')
        for sy in (-1, 1):
            m.box((sx * (w / 2 - 0.055), sy * (d / 2 - 0.055), 0.05),
                  (0.06, 0.06, 0.10), 'wooddark')
    m.box((0.0, 0.215, 0.31), (w - 0.06, 0.03, 0.54), 'wooddark')               # back panel

    # CRT television
    tx = -0.10
    m.box((tx, 0.015, 0.80), (0.62, 0.38, 0.40), 'black')
    m.box((tx, 0.235, 0.78), (0.46, 0.12, 0.30), 'black')                       # rear taper
    m.box((tx, -0.185, 0.80), (0.60, 0.03, 0.38), 'black')                      # bezel
    m.quad((tx - 0.245, -0.203, 0.665), (tx + 0.245, -0.203, 0.665),
           (tx + 0.245, -0.203, 0.955), (tx - 0.245, -0.203, 0.955),
           'glass', uvr('glass', .54, .54, .96, .96), (tx, 0.02, 0.80))
    m.box((tx, -0.205, 0.625), (0.56, 0.012, 0.045), 'steel')                   # chin strip
    for i in range(2):                                                          # knobs
        m.cylinder((tx + 0.20 + i * 0.055, -0.212, 0.625), 0.017, 0.03, 'steel', 6,
                   rect=uvr('beige', .3, .3, .7, .7))
    m.box((tx - 0.17, -0.208, 0.625), (0.22, 0.008, 0.012), 'black')            # speaker slot
    m.box((tx, 0.015, 1.001), (0.58, 0.34, 0.008), 'dark')                      # top vent
    m.box((tx - 0.28, 0.02, 0.80), (0.02, 0.30, 0.34), 'black')                 # side seam

    # magazines stacked on the right of the stand
    for i in range(6):
        m.box((0.40, 0.0, 0.604 + i * 0.020), (0.22, 0.34, 0.017), 'goods',
              rect=goods((i * 5) % 15), rot=(0, 0, 0.05 + i * 0.025))
    m.box((0.40, 0.03, 0.735), (0.20, 0.30, 0.013), 'paper', rot=(0, 0, -0.04))


# ── FurnPalletDrums ────────────────────────────────────────────────────────
def crate(m, center, size, yaw=0.0):
    w, d, h = size
    m.box(center, size, 'wood', rot=(0, 0, yaw))
    for i in range(2):   # frame battens
        m.box((center[0], center[1] - d / 2 - 0.008, center[2] + (i - 0.5) * h * 0.62),
              (w - 0.02, 0.016, 0.05), 'wooddark', rot=(0, 0, yaw))
        m.box((center[0], center[1] + d / 2 + 0.008, center[2] + (i - 0.5) * h * 0.62),
              (w - 0.02, 0.016, 0.05), 'wooddark', rot=(0, 0, yaw))
    diag = math.hypot(w * 0.86, h * 0.82)
    for sy in (-1, 1):
        for ang in (0.72, -0.72):
            m.box((center[0], center[1] + sy * (d / 2 + 0.014), center[2]),
                  (0.055, 0.014, diag), 'wooddark', rot=(0, ang, yaw))
        for sx in (-1, 1):
            m.box((center[0] + sx * (w / 2 + 0.014), center[1], center[2]),
                  (0.014, 0.055, diag), 'wooddark', rot=(0, 0, yaw))


def drum(m, center, radius, height, tile):
    cx, cy, cz = center
    m.cylinder((cx, cy, cz), radius, height, tile, 10)
    for t in (0.28, 0.62):   # rolling ribs
        z = cz - height / 2 + height * t
        m.cylinder((cx, cy, z), radius * 1.045, height * 0.045, tile, 10)
    for t in (0.0, 1.0):     # rim
        z = cz - height / 2 + height * t + (0.012 if t == 0 else -0.012)
        m.cylinder((cx, cy, z), radius * 1.02, 0.024, tile, 10)
    m.cylinder((cx, cy, cz + height / 2 + 0.008), radius * 0.62, 0.018, 'steel', 8)  # bung


def pallet_drums(m):
    # pallet with the crate stack at -x, the drums standing on the floor beside it
    px = 1.18
    pcx = -0.38
    for sy in (-1, 0, 1):                                                   # stringers
        m.box((pcx, sy * 0.44, 0.075), (px, 0.09, 0.09), 'wooddark')
    for i in range(6):                                                      # deck boards
        m.box((pcx, -0.45 + i * 0.18, 0.135), (px, 0.14, 0.028), 'wood')
    for i in range(3):                                                      # bottom boards
        m.box((pcx, -0.45 + i * 0.45, 0.017), (px, 0.12, 0.034), 'wooddark')

    crate(m, (-0.58, -0.04, 0.372), (0.50, 0.50, 0.44), yaw=0.03)
    crate(m, (-0.20, 0.05, 0.352), (0.44, 0.44, 0.40), yaw=-0.05)
    crate(m, (-0.38, 0.0, 0.888), (0.62, 0.62, 0.58), yaw=0.02)
    m.box((-0.38, 0.0, 1.183), (0.54, 0.54, 0.015), 'wooddark', rot=(0, 0, 0.02))   # lid

    drum(m, (0.50, -0.30, 0.46), 0.275, 0.92, 'red')
    drum(m, (0.44, 0.26, 0.46), 0.275, 0.92, 'blue')


BUILDERS = [('FurnOfficeDesk', office_desk), ('FurnCabinet', cabinet), ('FurnFridgeCase', fridge_case),
            ('FurnStoreShelf', store_shelf), ('FurnBed', bed), ('FurnTvSet', tv_set),
            ('FurnPalletDrums', pallet_drums)]


# ── scene assembly ─────────────────────────────────────────────────────────
def to_object(name, mesh, material):
    lo = [min(v[i] for v in mesh.verts) for i in range(3)]
    hi = [max(v[i] for v in mesh.verts) for i in range(3)]
    ox, oy, oz = -(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]
    verts = [(x + ox, y + oy, z + oz) for x, y, z in mesh.verts]
    faces = [f[0] for f in mesh.faces]
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    uv = data.uv_layers.new(name='Atlas')
    for polygon, (_, uvs) in zip(data.polygons, mesh.faces):
        polygon.use_smooth = False
        for loop, co in zip(polygon.loop_indices, uvs):
            uv.data[loop].uv = co
    data.validate(verbose=False)
    data.materials.append(material)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = (0, 0, 0)
    obj.rotation_euler = (0, 0, 0)
    obj.scale = (1, 1, 1)
    return obj


def build(output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    image = make_atlas()
    material = make_material(image)
    objects = []
    for name, builder in BUILDERS:
        mesh = Mesh()
        builder(mesh)
        obj = to_object(name, mesh, material)
        tris = sum(len(f[0]) - 2 for f in mesh.faces)
        lo = [min(v[i] for v in mesh.verts) for i in range(3)]
        hi = [max(v[i] for v in mesh.verts) for i in range(3)]
        dims = [hi[i] - lo[i] for i in range(3)]
        print(f'{name:16s} tris={tris:5d} verts={len(mesh.verts):5d} '
              f'w={dims[0]:.2f} d={dims[1]:.2f} h={dims[2]:.2f} minz={lo[2]:.3f}')
        objects.append(obj)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True, export_normals=True,
                              export_texcoords=True, export_materials='EXPORT',
                              export_image_format='AUTO', export_animations=False,
                              export_cameras=False, export_lights=False, export_extras=False)
    print('GLB:', output, output.stat().st_size, 'bytes')
    return objects


# ── preview ────────────────────────────────────────────────────────────────
def arrange(objects):
    place = {
        'FurnOfficeDesk': (-3.75, -1.95), 'FurnCabinet': (-2.05, -2.05),
        'FurnFridgeCase': (0.65, -1.95), 'FurnStoreShelf': (3.35, -2.00),
        'FurnBed': (-3.05, 1.85), 'FurnTvSet': (-0.95, 1.95), 'FurnPalletDrums': (1.95, 1.80),
    }
    for obj in objects:
        x, y = place[obj.name]
        obj.location = (x, y, 0.0)


def preview(objects, path):
    arrange(objects)
    scene = bpy.context.scene

    ground = bpy.data.meshes.new('Ground')
    ground.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)])
    ground.update()
    floor = bpy.data.objects.new('Ground', ground)
    bpy.context.collection.objects.link(floor)
    mat = bpy.data.materials.new('Sand')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (.72, .68, .60, 1)
    bsdf.inputs['Roughness'].default_value = .96
    floor.data.materials.append(mat)

    cam_data = bpy.data.cameras.new('Camera')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 12.6
    cam = bpy.data.objects.new('Camera', cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (-8.5, -14.0, 11.0)
    target = Vector((0.0, 0.0, 0.85))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam

    sun_data = bpy.data.lights.new('Sun', 'SUN')
    sun_data.energy = 5.2
    sun_data.angle = math.radians(0.8)
    sun = bpy.data.objects.new('Sun', sun_data)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = (Vector((-7.0, 6.5, 8.5))).to_track_quat('-Z', 'Y').to_euler()

    fill_data = bpy.data.lights.new('Fill', 'AREA')
    fill_data.energy = 260
    fill_data.size = 9.0
    fill = bpy.data.objects.new('Fill', fill_data)
    bpy.context.collection.objects.link(fill)
    fill.location = (8.0, -8.0, 5.0)
    fill.rotation_euler = (Vector((0, 0, 1.0)) - fill.location).to_track_quat('-Z', 'Y').to_euler()

    world = bpy.data.worlds.new('Sky') if not scene.world else scene.world
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.74, .70, .62, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = .55

    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 72
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1700
    scene.render.resolution_y = 1040
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except TypeError:
        pass
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    print('Preview:', path)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=OUTPUT)
    parser.add_argument('--preview', type=Path, default=PREVIEW)
    parser.add_argument('--no-preview', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    built = build(args.output.resolve())
    if not args.no_preview:
        preview(built, args.preview.resolve())
