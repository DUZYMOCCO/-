"""Build the abandoned roadside set (4 wrecked cars + 3 road props) as one GLB.

Run with Blender 4.5:
  blender --background --factory-startup --python tools/build_road_props.py

Outputs assets/models/road_props.glb (7 flat-shaded, single-primitive nodes sharing one
512x512 painted atlas) and a 3/4 preview sheet under docs/previews/sol14/.
"""

from argparse import ArgumentParser
import math
from pathlib import Path
import random
import sys

import bpy
from mathutils import Euler, Vector

HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parent / 'assets' / 'models' / 'road_props.glb'
PREVIEW = HERE.parent / 'docs' / 'previews' / 'sol14' / 'road_props_sheet.png'
ATLAS = 512
TAU = math.tau

# atlas regions: key -> (column, row, width, height) in 128px tiles (origin bottom-left)
REGIONS = {
    'green': (0, 0, 1, 1), 'cream': (1, 0, 1, 1), 'terra': (2, 0, 1, 1), 'white': (3, 0, 1, 1),
    'black': (0, 1, 1, 1), 'rust': (1, 1, 1, 1), 'glass': (2, 1, 1, 1), 'tire': (3, 1, 1, 1),
    'wood': (0, 2, 1, 1), 'tarp': (1, 2, 1, 1), 'vending': (2, 2, 1, 1), 'sign': (3, 2, 1, 2),
    'concrete': (0, 3, 1, 1), 'moss': (1, 3, 1, 1), 'metal': (2, 3, 1, 1),
}

INSET = 0.014


def uvr(tile, u0=0.0, v0=0.0, u1=1.0, v1=1.0):
    """Map a tile-local rect to atlas UV. 0..1 spans the whole region."""
    col, row, width, height = REGIONS[tile]
    return ((col + width * u0) / 4.0, (row + height * v0) / 4.0,
            (col + width * u1) / 4.0, (row + height * v1) / 4.0)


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
            self.px[i] = color[0]
            self.px[i + 1] = color[1]
            self.px[i + 2] = color[2]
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

    def ring(self, cx, cy, r, width, color, alpha=1.0, gap=None):
        for y in range(int(cy - r) - 2, int(cy + r) + 3):
            for x in range(int(cx - r) - 2, int(cx + r) + 3):
                d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
                if abs(d - r) <= width * 0.5:
                    angle = math.atan2(y + 0.5 - cy, x + 0.5 - cx)
                    if gap and gap[0] <= angle <= gap[1]:
                        continue
                    self.put(x, y, color, alpha)

    def line(self, x0, y0, x1, y1, color, width=1.0, alpha=1.0):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) * 2) + 1
        for i in range(steps + 1):
            t = i / steps
            self.disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width * 0.5, color, alpha)

    def polyline(self, points, color, width=1.0, alpha=1.0):
        for a, b in zip(points, points[1:]):
            self.line(a[0], a[1], b[0], b[1], color, width, alpha)

    def triangle(self, p0, p1, p2, color, alpha=1.0):
        x0 = max(0, int(min(p0[0], p1[0], p2[0])))
        x1 = min(self.n, int(max(p0[0], p1[0], p2[0])) + 1)
        y0 = max(0, int(min(p0[1], p1[1], p2[1])))
        y1 = min(self.n, int(max(p0[1], p1[1], p2[1])) + 1)

        def sign(ax, ay, bx, by, cx, cy):
            return (ax - cx) * (by - cy) - (bx - cx) * (ay - cy)

        area = sign(p0[0], p0[1], p1[0], p1[1], p2[0], p2[1])
        if abs(area) < 1e-6:
            return
        for y in range(y0, y1):
            for x in range(x0, x1):
                px, py = x + 0.5, y + 0.5
                a = sign(px, py, p0[0], p0[1], p1[0], p1[1])
                b = sign(px, py, p1[0], p1[1], p2[0], p2[1])
                c = sign(px, py, p2[0], p2[1], p0[0], p0[1])
                if (a <= 0 and b <= 0 and c <= 0) or (a >= 0 and b >= 0 and c >= 0):
                    self.put(x, y, color, alpha)


def weathered(c, x0, y0, w, h, base, seed, rust=0.55, dirt=0.55, peel=0.0, scratches=6, rust_color=(104, 57, 35)):
    """Painted metal: low-frequency mottling, grime rising from the bottom, rust bloom."""
    rng = random.Random(seed)
    for y in range(h):
        for x in range(w):
            px, py = x + x0, y + y0
            v = fbm(px * 0.075, py * 0.075, seed, 2)
            g = (v - 0.5) * 18.0
            g += math.sin(px * 0.19 + py * 0.07) * 1.4
            g += math.sin(py * 0.5 + v * 4.0) * 1.6
            t = y / max(1, h - 1)
            low = clamp((0.30 - t) / 0.30)
            col = [clamp((base[i] + g - low * 34.0 * dirt) / 255) * 255 for i in range(3)]
            if peel:
                patch = fbm(px * 0.13 + 9.1, py * 0.10, seed + 5, 2)
                if patch > 1.0 - peel:
                    primer = (118, 112, 100)
                    col = mix(col, primer, 0.75)
                elif patch > 0.94 - peel:
                    col = mix(col, (86, 48, 31), 0.55)
            c.put(px, py, tuple(int(clamp(v2 / 1.0, 0, 255)) for v2 in col))

    # rust blooms, biased to the lower half and the outer edges
    for _ in range(int(26 * rust) + 4):
        cx = x0 + rng.uniform(0, w)
        cy = y0 + h * (rng.random() ** 1.5) * 0.75
        r = rng.uniform(2.0, 7.0)
        for _ in range(rng.randint(2, 5)):
            c.disc(cx + rng.uniform(-r, r), cy + rng.uniform(-r * .6, r * .6),
                   rng.uniform(1.2, r), rust_color, rng.uniform(0.18, 0.5))
        if rng.random() < 0.65:  # streak running down
            length = rng.uniform(6, 34)
            c.line(cx, cy, cx + rng.uniform(-2, 2), cy - length, rust_color, rng.uniform(0.7, 2.0), 0.30)
    if scratches:
        for _ in range(scratches):
            ya = y0 + rng.uniform(6, h - 4)
            xa = x0 + rng.uniform(0, w * .7)
            c.line(xa, ya, xa + rng.uniform(6, w * .5), ya + rng.uniform(-3, 3),
                   (220, 216, 200) if rng.random() < .5 else (60, 62, 60), rng.uniform(0.6, 1.2), 0.22)


def paint_green(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (137, 148, 127), 11, rust=0.7, dirt=0.6, scratches=8)
    # sun-bleached roof/hood patches
    for _ in range(5):
        cx, cy = x0 + random.Random(1).uniform(10, w - 10), y0 + random.Random(2).uniform(60, h - 10)
        c.disc(cx, cy, random.Random(cx).uniform(6, 16), (160, 168, 147), 0.25)


def paint_cream(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (206, 197, 175), 21, rust=0.85, dirt=0.8, scratches=7)
    for _ in range(8):
        cx = x0 + random.Random(_ + 33).uniform(0, w)
        cy = y0 + random.Random(_ + 77).uniform(0, h * .5)
        c.line(cx, cy, cx + random.Random(_ + 5).uniform(-3, 3), cy - random.Random(_ + 9).uniform(5, 22),
               (108, 84, 56), 1.0, 0.22)


def paint_terra(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (171, 103, 86), 31, rust=0.8, dirt=0.7, peel=0.10, scratches=6)


def paint_white(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (224, 221, 210), 41, rust=0.35, dirt=0.55, scratches=5)
    for _ in range(5):
        cx = x0 + random.Random(_ + 3).uniform(0, w)
        cy = y0 + random.Random(_ + 8).uniform(0, h)
        c.disc(cx, cy, random.Random(_ + 12).uniform(8, 22), (183, 177, 162), 0.18)


def paint_black(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (54, 56, 58), 51, rust=0.45, dirt=0.5, scratches=7,
              rust_color=(96, 58, 40))


def paint_rust(c, x0, y0, w, h):
    rng = random.Random(61)
    for y in range(h):
        for x in range(w):
            px, py = x + x0, y + y0
            v = fbm(px * 0.14, py * 0.14, 61, 2)
            w2 = fbm(px * 0.5, py * 0.5, 63, 1)
            col = mix((72, 43, 30), (150, 91, 52), v * 0.9 + w2 * 0.25)
            c.put(px, py, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(40):
        cx = x0 + rng.uniform(0, w)
        cy = y0 + rng.uniform(0, h)
        c.disc(cx, cy, rng.uniform(1.5, 5), (48, 30, 22), rng.uniform(0.2, 0.5))


def paint_glass(c, x0, y0, w, h):
    # quadrants: plain (upper-left), cracked (upper-right), dusty (lower-left), dark interior (lower-right)
    for qx in range(2):
        for qy in range(2):
            for y in range(h // 2):
                for x in range(w // 2):
                    px = qx * w // 2 + x
                    py = qy * h // 2 + y
                    v = fbm((x0 + px) * 0.11, (y0 + py) * 0.11, 71, 2)
                    t = y / (h / 2)
                    if qx == 0 and qy == 0:
                        col = mix((64, 78, 82), (118, 136, 138), 0.22 + 0.55 * t + v * 0.22)
                    elif qx == 1 and qy == 1:
                        col = mix((60, 72, 76), (104, 118, 120), v * 0.5 + 0.2)
                        rim = min(x, y, w // 2 - 1 - x, h // 2 - 1 - y)
                        if rim < 3:
                            col = mix(col, (156, 163, 158), 0.5)
                    elif qx == 0 and qy == 1:
                        col = mix((70, 82, 84), (128, 138, 134), 0.25 + v * 0.3)
                    else:
                        col = mix((24, 25, 24), (46, 46, 42), v * 0.7)
                    c.put(x0 + px, y0 + py, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    rng = random.Random(73)
    cx, cy = x0 + w * .72, y0 + h * .70
    for _ in range(7):
        a = rng.uniform(0, TAU)
        length = rng.uniform(12, 52)
        bend = rng.uniform(-6, 6)
        mid = (cx + math.cos(a) * length * .55, cy + math.sin(a) * length * .55)
        c.polyline([(cx, cy), mid,
                    (cx + math.cos(a) * length + bend, cy + math.sin(a) * length)],
                   (170, 182, 180), 0.6, 0.30)
    for _ in range(3):
        a = rng.uniform(0, TAU)
        r = rng.uniform(7, 13)
        bx, by = cx + math.cos(a) * r, cy + math.sin(a) * r
        c.polyline([(bx - 3, by + 2), (bx, by - 1), (bx + 3, by + 3), (bx, by - 3), (bx - 2, by - 2)],
                   (162, 174, 172), 0.55, 0.20)
    # dusty wipe marks in the lower-left quadrant
    for _ in range(3):
        wx, wy = x0 + rng.uniform(6, w * .42), y0 + rng.uniform(4, h * .42)
        c.line(wx, wy, wx + rng.uniform(10, 30), wy + rng.uniform(-4, 4), (148, 156, 150), 2.0, 0.12)


def paint_tire(c, x0, y0, w, h):
    rng = random.Random(81)
    cx, cy = x0 + w / 2, y0 + h / 2
    for y in range(h):
        for x in range(w):
            d = math.hypot(x + .5 - cx, y + .5 - cy) / (w * 0.5)
            v = fbm((x0 + x) * 0.3, (y0 + y) * 0.3, 81, 1)
            col = mix((37, 37, 34), (62, 61, 55), clamp((d - 0.55) * 1.1) * 0.5 + v * 0.25)
            if 0.60 < d < 0.68:
                col = mix(col, (28, 28, 26), 0.5)
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    # tread blocks over the whole tile (wraps the rolling surface)
    for i in range(-8, w + 8, 11):
        c.line(x0 + i, y0, x0 + i + 9, y0 + h, (18, 18, 16), 3.0, 0.55)
        c.line(x0 + i + 5, y0, x0 + i + 14, y0 + h, (86, 83, 74), 1.0, 0.22)
    c.ring(cx, cy, w * 0.44, 1.6, (30, 30, 27), 0.5)
    for _ in range(10):
        c.disc(x0 + rng.uniform(0, w), y0 + rng.uniform(0, h), rng.uniform(1.5, 4), (110, 86, 58), 0.18)


def paint_wood(c, x0, y0, w, h):
    rng = random.Random(91)
    planks = 4
    step = w / planks
    for p in range(planks):
        base = mix((126, 81, 45), (158, 108, 62), rng.random() * 0.8)
        for y in range(h):
            for x in range(int(p * step) + 1, int((p + 1) * step) - 1):
                v = fbm((x0 + x) * 0.4, (y0 + y) * 0.06, 91 + p, 2)
                col = mix(base, (74, 46, 28), clamp(0.15 + v * 0.5))
                c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
        c.rect(x0 + p * step, y0, x0 + p * step + 1.4, y0 + h, (46, 30, 20), 0.9)
    for _ in range(26):
        x = x0 + rng.uniform(2, w - 2)
        y = y0 + rng.uniform(0, h)
        c.line(x, y, x + rng.uniform(-1.5, 1.5), y + rng.uniform(4, 18), (70, 44, 26), 0.8, 0.3)
    for _ in range(4):
        c.ring(x0 + rng.uniform(10, w - 10), y0 + rng.uniform(8, h - 8), rng.uniform(1.6, 3.2), 0.9, (64, 40, 24), 0.5)


def paint_tarp(c, x0, y0, w, h):
    rng = random.Random(101)
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.16, (y0 + y) * 0.16, 101, 2)
            fold = math.sin((x + y * 0.5) * 0.10 + v * 2.4) * 5
            col = mix((106, 122, 112), (154, 166, 152), 0.35 + v * 0.6)
            col = tuple(clamp(c2 + fold, 0, 255) for c2 in col)
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for i in range(0, w, 4):
        c.line(x0 + i, y0, x0 + i, y0 + h, (92, 106, 98), 0.6, 0.18)
    for i in range(0, h, 4):
        c.line(x0, y0 + i, x0 + w, y0 + i, (146, 156, 142), 0.6, 0.12)
    for _ in range(7):
        c.line(x0 + rng.uniform(0, w), y0, x0 + rng.uniform(0, w), y0 + h, (74, 88, 80), 1.2, 0.22)


def paint_vending(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (134, 157, 151), 111, rust=0.7, dirt=0.7, scratches=5)
    # display window
    c.rect(x0 + 12, y0 + 56, x0 + 82, y0 + 112, (58, 63, 60), 1.0)
    c.rect(x0 + 15, y0 + 58, x0 + 79, y0 + 109, (222, 215, 196), 1.0)
    for shelf in range(3):
        sy = y0 + 62 + shelf * 16
        c.rect(x0 + 15, sy, x0 + 79, sy + 2, (168, 163, 146), 1.0)
        for col in range(5):
            bx = x0 + 19 + col * 12
            tint = (180, 96, 78) if (col + shelf) % 3 == 0 else (
                (92, 118, 142) if (col + shelf) % 3 == 1 else (196, 178, 96))
            c.rect(bx, sy + 2, bx + 8, sy + 12, tint, 0.95)
            c.rect(bx, sy + 2, bx + 8, sy + 4, (238, 234, 220), 0.5)
    c.rect(x0 + 12, y0 + 56, x0 + 82, y0 + 58, (44, 48, 46), 1.0)
    # coin / button column
    c.rect(x0 + 88, y0 + 48, x0 + 118, y0 + 108, (110, 132, 127), 1.0)
    c.rect(x0 + 92, y0 + 88, x0 + 114, y0 + 104, (216, 212, 196), 0.85)
    c.rect(x0 + 92, y0 + 76, x0 + 100, y0 + 80, (46, 48, 46), 1.0)
    c.rect(x0 + 92, y0 + 66, x0 + 100, y0 + 70, (46, 48, 46), 1.0)
    c.disc(x0 + 108, y0 + 68, 3.2, (178, 74, 62), 1.0)
    # dispensing slot + lower hatch
    c.rect(x0 + 16, y0 + 16, x0 + 84, y0 + 38, (48, 50, 47), 1.0)
    c.rect(x0 + 20, y0 + 20, x0 + 80, y0 + 34, (28, 29, 28), 1.0)
    c.rect(x0 + 88, y0 + 14, x0 + 120, y0 + 40, (118, 137, 131), 1.0)
    c.rect(x0 + 92, y0 + 18, x0 + 116, y0 + 36, (86, 101, 97), 0.6)
    # rust + moss creeping from the base and top corners
    for _ in range(20):
        cx = x0 + random.Random(_ + 7).uniform(0, w)
        cy = y0 + random.Random(_ + 13).uniform(0, 26)
        c.disc(cx, cy, random.Random(_ + 21).uniform(2, 7), (110, 62, 38), random.Random(_ + 3).uniform(0.2, 0.5))
    for _ in range(14):
        cx = x0 + random.Random(_ + 31).uniform(0, w)
        cy = y0 + random.Random(_ + 37).uniform(0, 12)
        c.disc(cx, cy, random.Random(_ + 41).uniform(2, 6), (88, 112, 62), random.Random(_ + 43).uniform(0.25, 0.6))
    for _ in range(9):
        cx = x0 + random.Random(_ + 51).uniform(0, w)
        cy = y0 + h - random.Random(_ + 53).uniform(4, 16)
        c.disc(cx, cy, random.Random(_ + 57).uniform(2, 5), (96, 116, 68), random.Random(_ + 59).uniform(0.2, 0.45))
    # flat patch reserved for the cabinet panels that must not show the display art
    c.rect(x0 + 99, y0 + 112, x0 + 127, y0 + 127, (134, 157, 151), 1.0)


def glyph_strokes(kind, size, thickness, color):
    """Hand-plotted kana/kanji strokes in a 0..1 box (y up) -> list of polylines + loops."""
    if kind == 'tome':  # 止
        return ([[(.25, .40), (.25, .66)], [(.25, .66), (.56, .66)],
                 [(.56, .14), (.56, .86)], [(.12, .14), (.86, .14)]], [])
    if kind == 'ma':  # ま
        return ([[(.22, .79), (.78, .79)], [(.14, .57), (.86, .57)],
                 [(.50, .91), (.50, .33)]], [((.50, .22), .155, .145)])
    return ([[(.26, .89), (.26, .24)], [(.26, .24), (.14, .18)],
             [(.46, .90), (.46, .63), (.54, .47), (.66, .35), (.72, .22)]],
            [((.58, .31), .10, .095)])


def draw_glyph(c, kind, cx, cy, size, color, thickness=2.0):
    strokes, loops = glyph_strokes(kind, size, thickness, color)
    for points in strokes:
        pts = [(cx + (x - .5) * size, cy + (y - .5) * size) for x, y in points]
        c.polyline(pts, color, thickness, 1.0)
    for (lx, ly), rx, ry in loops:
        px = cx + (lx - .5) * size
        py = cy + (ly - .5) * size
        c.ring(px, py, size * rx, thickness, color, 1.0)


def paint_sign(c, x0, y0, w, h):
    # lower half is plain weathered red (used for police roof light), upper square holds the plate
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.13, (y0 + y) * 0.13, 121, 2)
            col = mix((128, 44, 38), (168, 62, 50), v * 0.9 + 0.15)
            c.put(x0 + x, y0 + y,
                  tuple(int(clamp(v2 - (18 if y % 17 < 2 else 0), 0, 255)) for v2 in col))
    for _ in range(16):
        cx = x0 + random.Random(_ + 71).uniform(0, w)
        cy = y0 + random.Random(_ + 73).uniform(0, h)
        c.disc(cx, cy, random.Random(_ + 79).uniform(2, 6), (86, 52, 34), 0.35)

    sx, sy, ss = x0 + 3, y0 + 128, 122  # plate square 122px inside the upper tile
    top = sy + ss - 3
    left = sx + 1
    right = sx + ss - 1
    bottom = sy + 4
    c.triangle((left, top), (right, top), ((left + right) / 2, bottom), (226, 220, 204), 1.0)
    inset = 9
    c.triangle((left + inset, top - inset), (right - inset, top - inset),
               ((left + right) / 2, bottom + inset * 1.55), (176, 52, 42), 1.0)
    ink = (34, 30, 28)
    for i, kind in enumerate(('re', 'ma', 'tome')):
        draw_glyph(c, kind, (left + right) / 2, sy + 32 + i * 30, 27, ink, 2.0)
    # rust nibbling at the plate edge
    for _ in range(10):
        px = sx + random.Random(_ + 91).uniform(0, ss)
        py = sy + random.Random(_ + 93).uniform(0, ss)
        c.disc(px, py, random.Random(_ + 97).uniform(1.2, 3.2), (96, 52, 34), 0.4)


def paint_concrete(c, x0, y0, w, h):
    rng = random.Random(131)
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.09, (y0 + y) * 0.09, 131, 2)
            g = (v - 0.5) * 26 + math.sin((y + y0) * 0.4) * 1.4
            col = mix((146, 139, 124), (178, 171, 155), 0.4 + v * 0.5)
            col = tuple(clamp(c2 + g, 0, 255) for c2 in col)
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(9):
        x = x0 + rng.uniform(4, w - 4)
        c.line(x, y0 + h, x + rng.uniform(-3, 3), y0 + rng.uniform(0, h * .6), (86, 78, 64), rng.uniform(1, 3), 0.20)
    for _ in range(7):
        x = x0 + rng.uniform(0, w)
        y = y0 + rng.uniform(0, h)
        c.line(x, y, x + rng.uniform(-14, 14), y + rng.uniform(-18, 18), (92, 84, 70), 1.0, 0.28)
    for _ in range(10):
        c.disc(x0 + rng.uniform(0, w), y0 + rng.uniform(0, h), rng.uniform(2, 6), (112, 70, 44), 0.28)
    for _ in range(4):
        c.rect(x0, y0 + 18 + _ * 26, x0 + w, y0 + 19 + _ * 26, (120, 112, 98), 0.35)


def paint_moss(c, x0, y0, w, h):
    rng = random.Random(141)
    for y in range(h):
        for x in range(w):
            v = fbm((x0 + x) * 0.17, (y0 + y) * 0.17, 141, 2)
            col = mix((55, 76, 40), (104, 132, 70), clamp(v * 1.2))
            c.put(x0 + x, y0 + y, tuple(int(clamp(v2, 0, 255)) for v2 in col))
    for _ in range(120):
        cx = x0 + rng.uniform(0, w)
        cy = y0 + rng.uniform(0, h)
        r = rng.uniform(2.2, 7.5)
        c.disc(cx, cy, r, (52, 74, 36) if rng.random() < .5 else (126, 154, 82), rng.uniform(0.2, 0.55))
    for _ in range(16):
        x = x0 + rng.uniform(0, w)
        y = y0 + rng.uniform(0, h)
        c.line(x, y, x + rng.uniform(-5, 5), y + rng.uniform(-9, 9), (72, 58, 34), 1.0, 0.35)


def paint_metal(c, x0, y0, w, h):
    weathered(c, x0, y0, w, h, (156, 150, 132), 151, rust=1.15, dirt=0.6, scratches=9,
              rust_color=(112, 62, 34))
    rng = random.Random(153)
    for _ in range(18):
        gx = x0 + rng.uniform(2, w - 2)
        gy = y0 + rng.uniform(10, h)
        c.line(gx, gy, gx + rng.uniform(-2, 2), gy - rng.uniform(12, 46), (104, 58, 32),
               rng.uniform(0.8, 2.2), 0.24)
    for i in range(4):
        y = y0 + 14 + i * 28
        c.rect(x0, y, x0 + w, y + 1.5, (206, 202, 184), 0.22)
    for _ in range(6):
        c.disc(x0 + random.Random(_ + 161).uniform(6, w - 6),
               y0 + random.Random(_ + 163).uniform(6, h - 6), 2.0, (86, 82, 72), 0.5)


TILE_PAINTERS = {
    'green': paint_green, 'cream': paint_cream, 'terra': paint_terra, 'white': paint_white,
    'black': paint_black, 'rust': paint_rust, 'glass': paint_glass, 'tire': paint_tire,
    'wood': paint_wood, 'tarp': paint_tarp, 'vending': paint_vending, 'sign': paint_sign,
    'concrete': paint_concrete, 'moss': paint_moss, 'metal': paint_metal,
}


def make_atlas():
    c = Canvas(ATLAS)
    for name, painter in TILE_PAINTERS.items():
        col, row, width, height = REGIONS[name]
        painter(c, col * 128, row * 128, width * 128, height * 128)
    # overall film grain keeps the painted look consistent across the sheet
    for y in range(ATLAS):
        for x in range(ATLAS):
            g = (fbm((x // 2) * 0.45, (y // 2) * 0.45, 909, 1) - 0.5) * 6.0
            i = (y * ATLAS + x) * 4
            for k in range(3):
                c.px[i + k] = int(clamp(c.px[i + k] + g, 0, 255)) & 0xFE
    image = bpy.data.images.new('Roadside paint atlas', ATLAS, ATLAS, alpha=False)
    image.colorspace_settings.name = 'sRGB'
    image.pixels.foreach_set([v / 255.0 for v in c.px])
    image.pack()
    return image


def make_material(image):
    material = bpy.data.materials.new('Roadside weathered paint, rust and cloth')
    material.use_nodes = True
    material.use_backface_culling = True
    material.diffuse_color = (.55, .54, .48, 1)
    tree = material.node_tree
    bsdf = tree.nodes['Principled BSDF']
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Linear'
    tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = .87
    bsdf.inputs['Metallic'].default_value = .0
    return material


# ── geometry ───────────────────────────────────────────────────────────────
def centroid(points):
    n = len(points)
    return (sum(p[0] for p in points) / n, sum(p[1] for p in points) / n, sum(p[2] for p in points) / n)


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

    def quad(self, p0, p1, p2, p3, tile, rect=None, inside=None, uvs=None):
        r = rect or uvr(tile, INSET, INSET, 1 - INSET, 1 - INSET)
        if uvs is None:
            uvs = [(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])]
        self.add([p0, p1, p2, p3], uvs, inside)

    def tube(self, rings, tile, side=None, caps=True, cap_inside_start=None, cap_inside_end=None,
             cap_radius=0.47):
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
        self.add(rings[-1], [(r[0] + u * (r[2] - r[0]), r[1] + v * (r[3] - r[1])) for u, v in circle],
                 inside1)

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
        # index layout: z-, then y-, then x- ; 0..3 bottom, 4..7 top
        quads = {
            'z-': (0, 1, 3, 2), 'z+': (4, 6, 7, 5),
            'y-': (0, 4, 5, 1), 'y+': (2, 3, 7, 6),
            'x-': (0, 2, 6, 4), 'x+': (1, 5, 7, 3),
        }
        r = rect or uvr(tile, INSET, INSET, 1 - INSET, 1 - INSET)
        uvs = [(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])]
        for key, ids in quads.items():
            self.add([corners[i] for i in ids], uvs, (cx, cy, cz))

    def volume(self, stations, tile, axis='y', chamfer=0.0, side=None):
        """station = (position, half width, bottom, top) on the given axis; chamfer bevels the section."""
        ring = []
        for pos, half, low, high in stations:
            ring.append(octagon(pos, half, low, high, chamfer, axis))
        self.tube(ring, tile, side)

    def bush(self, center, radius, height, tile, seed=0, sides=7):
        rng = random.Random(seed)
        cx, cy, cz = center
        rings = []
        levels = [(0.0, 0.55), (0.45, 1.0), (0.78, 0.86), (1.0, 0.30)]
        for t, scale in levels:
            ring = []
            for j in range(sides):
                a = TAU * j / sides + rng.uniform(-0.12, 0.12)
                rr = radius * scale * rng.uniform(0.82, 1.18)
                ring.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr,
                             cz + height * t + (rng.uniform(-0.01, 0.01) if t < 1 else 0)))
            rings.append(ring)
        self.tube(rings, tile, uvr(tile, INSET, INSET, 1 - INSET, 1 - INSET))


def octagon(pos, half, low, high, chamfer=0.0, axis='y'):
    c = min(chamfer, half * 0.8, (high - low) * 0.4)
    section = [(-half + c, low), (half - c, low), (half, low + c), (half, high - c),
               (half - c, high), (-half + c, high), (-half, high - c), (-half, low + c)]
    return [(x, pos, z) for x, z in section]


def wheel(m, x, y, radius, width, sides=12):
    z = radius
    rings = []
    for px in (x - width / 2, x + width / 2):
        rings.append([(px, y + radius * math.cos(TAU * j / sides),
                       z + radius * math.sin(TAU * j / sides)) for j in range(sides)])
    m.tube(rings, 'tire')
    sign = 1.0 if x >= 0 else -1.0
    face = x + sign * width / 2
    hub = []
    for px in (face - sign * 0.012, face + sign * 0.030):
        hub.append([(px, y + radius * 0.60 * math.cos(TAU * (j + 0.5) / 10),
                     z + radius * 0.60 * math.sin(TAU * (j + 0.5) / 10)) for j in range(10)])
    m.tube(hub, 'metal')


def wheel_well(m, x, y, z, radius=0.40, segments=6):
    """Dark arch cut-out so the tyre reads as sitting inside the body."""
    pts = [(x, y + radius * math.cos(math.pi * i / segments),
            z + radius * math.sin(math.pi * i / segments)) for i in range(segments + 1)]
    r = uvr('black', .1, .1, .9, .9)
    for i in range(segments):
        m.add([(x, y, z), pts[i], pts[i + 1]],
              [(r[0], r[1]), (r[0], r[1]), (r[2], r[3])], (0, y, z))


def arch(m, x, y, z, tile, inner=0.375, outer=0.465, width=0.055):
    segments = 6
    a0, a1 = math.radians(6), math.radians(174)
    rings = []
    for px in (x - width / 2, x + width / 2):
        ring = []
        for i in range(segments + 1):
            t = a0 + (a1 - a0) * i / segments
            ring.append((px, y + inner * math.cos(t), z + inner * math.sin(t)))
        for i in range(segments, -1, -1):
            t = a0 + (a1 - a0) * i / segments
            ring.append((px, y + outer * math.cos(t), z + outer * math.sin(t)))
        rings.append(ring)
    m.tube(rings, tile)


def glass_slope(m, y0, z0, y1, z1, half0, half1, tile, rect, inside, off=0.007):
    dy, dz = y1 - y0, z1 - z0
    ln = math.hypot(dy, dz) or 1.0
    ny, nz = -dz / ln * off, dy / ln * off
    m.quad((-half0, y0 + ny, z0 + nz), (half0, y0 + ny, z0 + nz),
           (half1, y1 + ny, z1 + nz), (-half1, y1 + ny, z1 + nz), tile, rect, inside)


# ── CarSedan ───────────────────────────────────────────────────────────────
def sedan(m):
    body = [(-2.10, 0.70, 0.46, 0.80), (-1.98, 0.80, 0.38, 0.90), (-1.72, 0.86, 0.34, 0.96),
            (-1.20, 0.875, 0.33, 1.00), (-0.20, 0.875, 0.33, 1.02), (0.80, 0.875, 0.33, 1.01),
            (1.60, 0.87, 0.34, 0.99), (1.98, 0.80, 0.38, 0.94), (2.10, 0.72, 0.46, 0.86)]
    m.volume(body, 'green', chamfer=0.09)
    greenhouse = [(-0.88, 0.72, 0.98, 1.03), (-0.34, 0.72, 0.98, 1.38),
                  (0.74, 0.72, 0.98, 1.40), (1.34, 0.72, 0.98, 1.10)]
    m.volume(greenhouse, 'green', chamfer=0.055)

    glass_slope(m, -0.88, 1.035, -0.34, 1.385, 0.655, 0.655, 'glass',
                uvr('glass', .54, .54, .96, .96), (0, 0.2, 1.1))
    glass_slope(m, 0.74, 1.405, 1.34, 1.105, 0.645, 0.645, 'glass',
                uvr('glass', .04, .54, .46, .96), (0, 0.2, 1.1))
    for side in (-1, 1):
        x = side * 0.726
        m.quad((x, -0.60, 1.075), (x, -0.60, 1.315), (x, 0.16, 1.335), (x, 0.16, 1.075),
               'glass', uvr('glass', .06, .54, .46, .96), (0, 0.2, 1.1))
        m.quad((x, 0.24, 1.075), (x, 0.24, 1.335), (x, 1.04, 1.335), (x, 1.04, 1.075),
               'glass', uvr('glass', .06, .54, .46, .96), (0, 0.2, 1.1))
        m.box((x, 0.20, 1.20), (0.03, 0.10, 0.28), 'green')
        m.box((side * 0.80, 0.10, 1.005), (0.18, 2.1, 0.03), 'metal')  # beltline trim
        m.box((side * 0.885, -0.72, 1.14), (0.09, 0.05, 0.06), 'green')
        m.box((side * 0.95, -0.74, 1.13), (0.02, 0.13, 0.10), 'glass')  # mirror glass
        m.box((side * 0.87, 0.30, 0.955), (0.02, 0.10, 0.03), 'metal')  # door handle
        m.box((side * 0.87, -0.45, 0.955), (0.02, 0.10, 0.03), 'metal')
        m.box((side * 0.77, 0.0, 0.355), (0.20, 2.4, 0.06), 'black')  # rocker

    # wheels + rusted arches
    for x in (-0.75, 0.75):
        for y in (-1.36, 1.34):
            wheel(m, x, y, 0.34, 0.26, 12)
            wheel_well(m, math.copysign(0.874, x), y, 0.34, 0.395)
            arch(m, math.copysign(0.883, x), y, 0.34, 'rust')
    m.box((0, 0.0, 0.32), (1.5, 2.9, 0.10), 'black')

    # pushed-up hood, crooked bumper, lamps, grille
    m.box((0, -1.42, 1.015), (1.42, 1.05, 0.035), 'green', rot=Vector((0.035, 0, 0.01)))
    m.box((0, -2.14, 0.545), (1.62, 0.10, 0.11), 'rust', rot=Vector((0, 0.02, -0.03)))
    m.box((0, -2.15, 0.475), (1.58, 0.09, 0.05), 'black', rot=Vector((0, 0.02, -0.03)))
    m.box((0, -2.11, 0.69), (1.10, 0.03, 0.13), 'black')
    for side in (-1, 1):
        m.box((side * 0.47, -2.12, 0.71), (0.36, 0.05, 0.11), 'cream')
        m.box((side * 0.645, -2.10, 0.71), (0.07, 0.04, 0.13), 'black')
        m.box((side * 0.44, 2.11, 0.74), (0.34, 0.03, 0.10), 'sign',
              rect=uvr('sign', .03, .03, .30, .22))
        m.box((side * 0.30, -0.70, 1.115), (0.02, 0.42, 0.02), 'black',
              rot=Vector((-0.55, 0, 0.22)))
    m.box((0, -2.155, 0.47), (0.34, 0.03, 0.11), 'white', rot=Vector((0, -0.04, 0.05)))
    m.box((0, 2.10, 0.52), (1.50, 0.09, 0.14), 'green')
    m.box((0.55, 2.06, 0.36), (0.09, 0.30, 0.07), 'metal')
    m.box((0, 0.0, 0.30), (0.10, 3.6, 0.08), 'rust')

    # ivy climbing the front-left fender
    m.bush((-0.874, -1.54, 0.80), 0.11, 0.34, 'moss', seed=5, sides=6)
    m.bush((-0.878, -1.36, 1.02), 0.07, 0.22, 'moss', seed=6, sides=5)
    m.bush((-0.882, -1.72, 0.52), 0.06, 0.16, 'moss', seed=7, sides=5)
    for step in range(4):
        y = -1.62 + step * 0.14
        m.quad((-0.888, y, 0.94), (-0.888, y + 0.02, 1.16 - step * 0.05),
               (-0.888, y + 0.10, 1.14 - step * 0.05), (-0.888, y + 0.10, 0.92), 'moss',
               uvr('moss', .1 + step * .18, .1, .3 + step * .18, .6), (-0.7, y, 1.0))


# ── CarKeiTruck ────────────────────────────────────────────────────────────
def kei_truck(m):
    m.box((0, 0.0, 0.36), (1.28, 3.34, 0.16), 'black')
    cab = [(-1.70, 0.70, 0.44, 1.50), (-1.62, 0.745, 0.42, 1.62),
           (-0.55, 0.75, 0.42, 1.64), (-0.44, 0.72, 0.44, 1.58)]
    m.volume(cab, 'cream', chamfer=0.075)
    glass_slope(m, -1.688, 1.02, -1.628, 1.50, 0.615, 0.635, 'glass',
                uvr('glass', .05, .55, .45, .95), (0, -1.2, 1.0))
    m.box((0, -1.635, 0.66), (0.72, 0.03, 0.24), 'black')       # grille
    for side in (-1, 1):
        m.quad((side * 0.752, -1.60, 1.03), (side * 0.752, -1.60, 1.47),
               (side * 0.752, -0.60, 1.47), (side * 0.752, -0.60, 1.03),
               'glass', uvr('glass', .05, .55, .45, .95), (0, -1.1, 1.2))
        m.box((side * 0.752, -1.12, 0.90), (0.02, 0.02, 0.10), 'metal')   # handle
        m.box((side * 0.80, -1.46, 1.20), (0.10, 0.05, 0.13), 'cream')    # mirror
        m.box((side * 0.76, -1.44, 1.24), (0.05, 0.05, 0.05), 'black')    # mirror arm
        m.box((side * 0.40, -1.712, 0.60), (0.30, 0.04, 0.16), 'cream')   # headlight
        m.box((side * 0.30, 0.42, 1.00), (0.05, 0.04, 0.55), 'cream')     # bed gate post
    m.box((0, -1.735, 0.50), (1.40, 0.07, 0.14), 'black')
    m.box((0, -1.62, 1.02), (1.42, 0.12, 0.06), 'cream')        # cowl lip
    # roof rack
    for side in (-1, 1):
        m.box((side * 0.55, -1.05, 1.685), (0.06, 1.30, 0.05), 'metal')
    for y in (-1.52, -1.10, -0.66):
        m.box((0, y, 1.685), (1.15, 0.05, 0.05), 'metal')

    # flatbed
    m.box((0, 0.66, 0.655), (1.44, 2.12, 0.09), 'wood')
    for side in (-1, 1):
        m.box((side * 0.705, 0.66, 0.86), (0.06, 2.10, 0.34), 'cream')
        m.box((side * 0.705, 0.66, 1.005), (0.08, 2.14, 0.04), 'rust')
        for y in (-0.30, 0.10, 0.50, 0.90, 1.30):
            m.box((side * 0.735, y, 0.86), (0.02, 0.04, 0.30), 'metal')
    m.box((0, 1.685, 0.90), (1.44, 0.05, 0.46), 'cream')
    m.box((0, -0.385, 1.02), (1.44, 0.05, 0.60), 'cream')
    m.box((0, 1.685, 1.135), (1.46, 0.07, 0.05), 'rust')

    # cargo: wooden crates and a grey-green tarp
    m.box((-0.30, 0.16, 0.88), (0.58, 0.52, 0.36), 'wood', rot=Vector((0, 0, 0.06)))
    m.box((0.32, 0.30, 0.84), (0.50, 0.44, 0.28), 'wood', rot=Vector((0, 0, -0.09)))
    m.box((-0.10, 0.78, 0.90), (0.62, 0.46, 0.40), 'wood', rot=Vector((0, 0, 0.03)))
    tarp = []
    for pos in (0.62, 0.95, 1.28, 1.58):
        sag = 0.0 if pos < 1.2 else -0.03
        section = [(-0.66, 1.02), (-0.56, 1.13), (-0.32, 1.19), (0.0, 1.215 + sag),
                   (0.32, 1.19), (0.56, 1.13), (0.66, 1.02), (0.42, 1.00), (0.0, 1.00), (-0.42, 1.00)]
        tarp.append([(x, pos, z) for x, z in section])
    m.tube(tarp, 'tarp', uvr('tarp', INSET, INSET, 1 - INSET, 1 - INSET))
    m.quad((-0.67, 1.58, 1.02), (-0.67, 1.58, 0.78), (-0.67, 1.16, 0.74), (-0.67, 1.16, 1.02),
           'tarp', uvr('tarp', .1, .1, .9, .9), (-0.4, 1.4, 0.9))

    for x in (-0.68, 0.68):
        for y in (-1.12, 1.15):
            wheel(m, x, y, 0.28, 0.22, 12)
            wheel_well(m, math.copysign(0.746, x), y, 0.28, 0.325, 5)
    m.bush((-0.72, -1.44, 0.0), 0.11, 0.30, 'moss', seed=11, sides=6)
    m.bush((-0.79, -0.98, 0.0), 0.07, 0.20, 'moss', seed=12, sides=5)


# ── CarVan ─────────────────────────────────────────────────────────────────
def van(m):
    body = [(-2.15, 0.74, 0.42, 1.12), (-1.98, 0.845, 0.36, 1.52), (-1.60, 0.87, 0.34, 1.80),
            (-0.10, 0.875, 0.34, 1.875), (1.55, 0.875, 0.34, 1.88), (2.08, 0.86, 0.36, 1.86),
            (2.15, 0.80, 0.44, 1.78)]
    rings = [octagon(y, half, low, high, 0.10) for y, half, low, high in body]
    for i in range(len(rings) - 1):
        inside = centroid(rings[i] + rings[i + 1])
        for j in range(8):
            if i == 3 and j == 6:      # left flank of the cabin segment: cut the door hole
                continue
            k = (j + 1) % 8
            m.quad(rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j], 'terra', None, inside)
    for ring, inside in ((rings[0], centroid(rings[1])), (rings[-1], centroid(rings[-2]))):
        r = uvr('terra', 0, 0, 1, 1)
        circle = [(0.5 + .47 * math.cos(TAU * j / 8), 0.5 + .47 * math.sin(TAU * j / 8))
                  for j in range(8)]
        m.add(ring, [(r[0] + u * (r[2] - r[0]), r[1] + v * (r[3] - r[1])) for u, v in circle], inside)

    glass_slope(m, -2.135, 1.13, -1.995, 1.50, 0.60, 0.66, 'glass',
                uvr('glass', .05, .55, .45, .95), (0, -1.6, 1.2))
    # door hole framed by the remaining body skin
    y0, y1, z0, z1 = 0.26, 1.04, 0.76, 1.58
    m.quad((-0.875, -0.10, 0.44), (-0.875, 1.55, 0.44), (-0.875, 1.55, z0), (-0.875, -0.10, z0),
           'terra', uvr('terra', .1, .1, .9, .9), (0, 0.7, 0.8))
    m.quad((-0.875, -0.10, z1), (-0.875, 1.55, z1), (-0.875, 1.55, 1.775), (-0.875, -0.10, 1.775),
           'terra', uvr('terra', .1, .1, .9, .9), (0, 0.7, 1.5))
    m.quad((-0.875, -0.10, z0), (-0.875, y0, z0), (-0.875, y0, z1), (-0.875, -0.10, z1),
           'terra', uvr('terra', .1, .1, .9, .9), (0, 0.7, 1.1))
    m.quad((-0.875, y1, z0), (-0.875, 1.55, z0), (-0.875, 1.55, z1), (-0.875, y1, z1),
           'terra', uvr('terra', .1, .1, .9, .9), (0, 0.7, 1.1))
    # real cavity behind the hole: back wall, floor, ceiling and side cheeks
    m.quad((-0.625, y0, z0), (-0.625, y1, z0), (-0.625, y1, z1), (-0.625, y0, z1),
           'black', uvr('glass', .56, .06, .94, .44), (0.4, 0.7, 1.1))
    m.quad((-0.875, y0, z0), (-0.625, y0, z0), (-0.625, y1, z0), (-0.875, y1, z0),
           'black', uvr('black', .1, .1, .9, .9), (0, 0.7, 0.4))
    m.quad((-0.875, y0, z1), (-0.875, y1, z1), (-0.625, y1, z1), (-0.625, y0, z1),
           'black', uvr('black', .1, .1, .9, .9), (0, 0.7, 1.9))
    m.quad((-0.875, y0, z0), (-0.875, y0, z1), (-0.625, y0, z1), (-0.625, y0, z0),
           'black', uvr('black', .1, .1, .9, .9), (0, y0 + 0.35, 1.1))
    m.quad((-0.875, y1, z0), (-0.875, y1, z1), (-0.625, y1, z1), (-0.625, y1, z0),
           'black', uvr('black', .1, .1, .9, .9), (0, y1 - 0.35, 1.1))
    m.box((-0.72, 0.66, 0.90), (0.26, 0.62, 0.24), 'rust')          # bench visible through the door
    m.box((-0.90, 0.66, 0.72), (0.05, 0.70, 0.05), 'metal')         # threshold strip
    m.box((-0.92, 1.42, 1.64), (0.06, 0.90, 0.05), 'metal')         # upper slide track
    m.box((-0.90, 1.42, 0.70), (0.03, 0.86, 0.03), 'metal')         # lower rail
    # slid-back door panel, held off the body so the gap reads as shadow
    m.box((-0.898, 1.42, 1.17), (0.05, 0.86, 0.94), 'black')
    m.box((-0.952, 1.41, 1.17), (0.06, 0.78, 0.90), 'terra', rot=Vector((0, 0, -0.05)))
    m.box((-0.986, 1.40, 1.37), (0.02, 0.54, 0.34), 'glass')
    m.box((-0.954, 1.40, 0.745), (0.06, 0.74, 0.03), 'rust')
    m.box((-0.988, 1.09, 1.14), (0.025, 0.05, 0.20), 'metal')
    m.box((-0.958, 1.80, 1.17), (0.055, 0.025, 0.92), 'rust')
    m.box((-0.90, 1.86, 1.60), (0.035, 0.30, 0.045), 'metal')

    for side in (-1, 1):
        x = side * 0.881
        m.quad((x, -1.72, 1.06), (x, -1.72, 1.54), (x, -0.86, 1.54), (x, -0.86, 1.06),
               'glass', uvr('glass', .05, .55, .45, .95), (0, -1.2, 1.3))
        m.quad((x, 1.66, 1.06), (x, 1.66, 1.48), (x, 2.04, 1.48), (x, 2.04, 1.06),
               'glass', uvr('glass', .55, .05, .95, .45), (0, 1.8, 1.3))
        m.box((side * 0.83, -1.86, 1.30), (0.13, 0.05, 0.16), 'black')
        m.box((side * 0.88, 0.02, 1.32), (0.02, 0.10, 0.03), 'metal')
        m.box((side * 0.84, -2.10, 0.66), (0.30, 0.05, 0.16), 'cream')
        m.box((side * 0.70, -2.16, 0.55), (0.22, 0.03, 0.12), 'sign',
              rect=uvr('sign', .03, .03, .30, .22))
    m.quad((0.881, -0.80, 1.06), (0.881, -0.80, 1.52), (0.881, 0.50, 1.52), (0.881, 0.50, 1.06),
           'glass', uvr('glass', .05, .55, .45, .95), (0, -0.2, 1.3))
    m.box((0, -2.17, 0.52), (1.66, 0.09, 0.15), 'black')
    m.box((0, -2.14, 0.66), (1.20, 0.03, 0.13), 'black')
    m.box((0, 2.17, 0.56), (1.60, 0.08, 0.14), 'black')

    for x in (-0.80, 0.80):
        for y in (-1.42, 1.40):
            wheel(m, x, y, 0.31, 0.24, 12)
            wheel_well(m, math.copysign(0.874, x), y, 0.31, 0.36)
    m.box((0, 0.0, 0.30), (1.5, 3.0, 0.10), 'black')
    m.box((0, 0.0, 1.892), (1.10, 2.2, 0.02), 'terra')  # roof skin
    m.bush((-0.30, 0.62, 1.885), 0.10, 0.10, 'moss', seed=21, sides=5)
    m.bush((0.16, 0.98, 1.885), 0.09, 0.09, 'moss', seed=22, sides=5)
    m.bush((0.42, -0.24, 1.885), 0.07, 0.07, 'moss', seed=23, sides=5)
    m.box((0, 0.0, 1.845), (1.60, 0.10, 0.04), 'rust')  # rain gutter


# ── CarPolice ──────────────────────────────────────────────────────────────
def police(m):
    body = [(-2.15, 0.74, 0.44, 0.90), (-1.98, 0.83, 0.36, 0.92), (-1.70, 0.885, 0.33, 0.92),
            (-1.10, 0.89, 0.32, 0.92), (0.00, 0.89, 0.32, 0.92), (1.10, 0.89, 0.32, 0.92),
            (1.70, 0.88, 0.34, 0.92), (2.00, 0.83, 0.38, 0.92), (2.15, 0.74, 0.46, 0.90)]
    m.volume(body, 'black', chamfer=0.085)
    upper = [(-2.15, 0.73, 0.90, 1.00), (-1.98, 0.82, 0.90, 1.02), (-1.00, 0.865, 0.90, 1.02),
             (1.42, 0.865, 0.90, 1.02), (2.02, 0.82, 0.90, 1.00), (2.15, 0.73, 0.90, 0.98)]
    m.volume(upper, 'white', chamfer=0.06)
    greenhouse = [(-0.86, 0.715, 0.98, 1.05), (-0.32, 0.715, 0.98, 1.44),
                  (0.86, 0.715, 0.98, 1.46), (1.44, 0.715, 0.98, 1.10)]
    m.volume(greenhouse, 'white', chamfer=0.055)
    glass_slope(m, -0.86, 1.055, -0.32, 1.445, 0.65, 0.65, 'glass',
                uvr('glass', .54, .54, .96, .96), (0, 0.2, 1.1))
    glass_slope(m, 0.86, 1.465, 1.44, 1.105, 0.64, 0.64, 'glass',
                uvr('glass', .05, .55, .45, .95), (0, 0.2, 1.1))
    for side in (-1, 1):
        x = side * 0.721
        rect = uvr('glass', .54, .54, .96, .96) if side < 0 else uvr('glass', .05, .55, .45, .95)
        m.quad((x, -0.62, 1.075), (x, -0.62, 1.325), (x, 0.14, 1.345), (x, 0.14, 1.075),
               'glass', rect, (0, 0.2, 1.1))
        m.quad((x, 0.22, 1.075), (x, 0.22, 1.345), (x, 1.06, 1.345), (x, 1.06, 1.075),
               'glass', uvr('glass', .55, .05, .95, .45), (0, 0.2, 1.1))
        m.box((x, 0.18, 1.20), (0.03, 0.10, 0.28), 'white')
        m.box((side * 0.80, 0.10, 1.005), (0.16, 2.0, 0.03), 'white')
        m.box((side * 0.86, -0.70, 1.10), (0.10, 0.05, 0.06), 'black')
        m.box((side * 0.92, -0.73, 1.10), (0.02, 0.13, 0.09), 'black')
        m.box((side * 0.77, 0.0, 0.345), (0.18, 2.4, 0.06), 'black')
    # roof light bar
    m.box((0, 0.05, 1.475), (0.86, 0.20, 0.05), 'black')
    m.box((0, 0.05, 1.535), (0.72, 0.15, 0.07), 'sign',
          rect=uvr('sign', .04, .04, .30, .24))
    m.box((0, 0.05, 1.505), (0.76, 0.19, 0.02), 'black')
    # front push bar, crooked bumper and plate
    m.box((0, -2.23, 0.60), (1.58, 0.09, 0.22), 'black', rot=Vector((0, 0.05, -0.05)))
    m.box((0, -2.26, 0.92), (1.10, 0.06, 0.09), 'metal')
    m.box((0, -2.26, 0.72), (1.10, 0.06, 0.07), 'metal')
    for side in (-1, 1):
        m.box((side * 0.46, -2.25, 0.82), (0.06, 0.06, 0.50), 'metal')
        m.box((side * 0.52, -2.24, 0.58), (0.06, 0.06, 0.14), 'metal')
        m.box((side * 0.62, -2.20, 0.52), (0.10, 0.05, 0.08), 'black')
        m.box((side * 0.48, -2.10, 0.84), (0.30, 0.04, 0.10), 'cream')
        m.box((side * 0.50, 2.14, 0.72), (0.30, 0.03, 0.09), 'sign',
              rect=uvr('sign', .03, .03, .30, .22))
    m.box((0, -2.10, 0.80), (0.60, 0.04, 0.14), 'black')
    m.box((0, -2.185, 0.575), (0.34, 0.03, 0.11), 'white', rot=Vector((0, -0.10, 0.09)))
    m.box((0, 2.13, 0.60), (1.55, 0.09, 0.14), 'black')
    for x in (-0.78, 0.78):
        for y in (-1.40, 1.38):
            wheel(m, x, y, 0.33, 0.26, 12)
            wheel_well(m, math.copysign(0.889, x), y, 0.33, 0.385)
    m.box((0, 0.0, 0.30), (1.5, 3.0, 0.10), 'black')


# ── PropVending ────────────────────────────────────────────────────────────
def vending(m):
    stations = [(0.0, 0.575, 0.39), (0.05, 0.585, 0.395), (1.80, 0.585, 0.395), (1.85, 0.560, 0.375)]
    rings = []
    for z, half_x, half_y in stations:
        c = min(0.045, half_x * .3, half_y * .3)
        section = [(-half_x + c, -half_y), (half_x - c, -half_y), (half_x, -half_y + c),
                   (half_x, half_y - c), (half_x - c, half_y), (-half_x + c, half_y),
                   (-half_x, half_y - c), (-half_x, -half_y + c)]
        rings.append([(x, y, z) for x, y in section])
    m.tube(rings, 'vending', uvr('vending', .79, .88, .97, .97))
    z0 = 0.55
    # display window: dark recess, painted shelf face, two ledges
    m.box((0, -0.372, z0 + 0.66), (0.90, 0.05, 0.70), 'black')
    m.quad((-0.43, -0.404, z0 + 0.31), (0.40, -0.404, z0 + 0.31),
           (0.40, -0.404, z0 + 0.99), (-0.43, -0.404, z0 + 0.99),
           'vending', uvr('vending', .03, .45, .62, .95), (0, 0, 1.2))
    for i in range(2):
        m.box((0, -0.415, z0 + 0.44 + i * 0.24), (0.82, 0.04, 0.02), 'metal')
    # coin column, dispensing slot and base plinth
    m.box((0.44, -0.392, z0 + 0.44), (0.20, 0.03, 0.60), 'vending',
          rect=uvr('vending', .79, .88, .97, .97))
    m.box((0.44, -0.410, z0 + 0.52), (0.10, 0.02, 0.12), 'black')
    m.box((0.44, -0.410, z0 + 0.38), (0.08, 0.02, 0.03), 'metal')
    m.box((0.44, -0.410, z0 + 0.30), (0.05, 0.02, 0.03), 'metal')
    m.box((0, -0.372, 0.22), (0.86, 0.06, 0.22), 'black')
    m.box((0, -0.404, 0.22), (0.80, 0.05, 0.17), 'black')
    m.box((0, -0.372, 0.09), (0.92, 0.05, 0.10), 'rust')
    m.box((0, 0, 1.855), (1.10, 0.72, 0.02), 'vending',
          rect=uvr('vending', .79, .88, .97, .97))
    m.bush((0.22, 0.10, 1.86), 0.10, 0.06, 'moss', seed=31, sides=5)
    m.bush((-0.42, -0.12, 1.86), 0.07, 0.05, 'moss', seed=32, sides=5)


# ── PropGuardrail ──────────────────────────────────────────────────────────
def guardrail(m):
    profile = [(0.000, 0.85), (-0.07, 0.775), (-0.07, 0.705), (0.015, 0.64),
               (-0.07, 0.575), (-0.07, 0.505), (0.000, 0.43)]
    back = [(y + 0.03, z) for y, z in profile][::-1]
    section = profile + back
    rings = []
    for x in (-1.80, -1.30, -0.75, -0.20, 0.35, 0.95, 1.45, 1.80):
        sag = -0.075 * (x / 1.8) ** 2
        twist = math.radians(4 * max(0.0, (x - 0.9) / 0.9))
        ring = []
        for y, z in section:
            dz = z
            dy = y - (dz - 0.64) * math.tan(twist) * 1.2
            ring.append((x, dy, dz + sag))
        rings.append(ring)
    m.tube(rings, 'metal', uvr('metal', INSET, INSET, 1 - INSET, 1 - INSET))
    for i, x in enumerate((-0.95, 0.95)):
        m.box((x, 0.15, 0.31), (0.14, 0.13, 0.62), 'rust', rect=uvr('rust', .1, .1, .9, .9))
        m.box((x, 0.15, 0.02), (0.20, 0.24, 0.045), 'metal')
        m.box((x, 0.055, 0.655), (0.20, 0.06, 0.20), 'metal')     # mounting bracket
        m.box((x, -0.055, 0.70), (0.10, 0.02, 0.05), 'metal')     # bolt
        m.box((x, -0.055, 0.585), (0.10, 0.02, 0.05), 'metal')
        m.bush((x - 0.20, 0.02, 0.0), 0.11, 0.34, 'moss', seed=41 + i, sides=6)
    m.bush((0.42, 0.0, 0.0), 0.09, 0.26, 'moss', seed=43, sides=5)
    m.bush((-0.35, 0.02, 0.0), 0.07, 0.2, 'moss', seed=44, sides=5)


# ── PropPoleSign ───────────────────────────────────────────────────────────
def pole_sign(m):
    stations = [(0.0, -0.40, 0.145), (1.10, -0.375, 0.132), (2.40, -0.335, 0.112),
                (3.76, -0.285, 0.092)]
    rings = []
    for z, cx, r in stations:
        rings.append([(cx + r * math.cos(TAU * j / 8 + math.pi / 8),
                       r * math.sin(TAU * j / 8 + math.pi / 8), z) for j in range(8)])
    m.tube(rings, 'concrete')
    m.box((-0.30, 0.0, 3.42), (0.80, 0.09, 0.10), 'concrete', rot=Vector((0, 0, 0.02)))
    for x in (-0.62, -0.03):
        m.box((x, 0.0, 3.50), (0.07, 0.07, 0.10), 'metal')
        m.box((x, 0.0, 3.545), (0.05, 0.05, 0.03), 'rust')
    # slack wires drooping from the crossarm
    for start, path in ((-0.62, [(-0.62, 0.02, 3.47), (-0.63, 0.16, 3.12), (-0.70, 0.09, 2.72),
                                 (-0.60, 0.18, 2.38), (-0.67, 0.12, 2.08)]),
                        (-0.03, [(-0.03, 0.02, 3.47), (0.02, 0.15, 3.08), (-0.04, 0.21, 2.76),
                                 (0.03, 0.13, 2.42)])):
        wire = [[(p[0] + 0.012 * math.cos(TAU * j / 4), p[1] + 0.012 * math.sin(TAU * j / 4), p[2])
                 for j in range(4)] for p in path]
        m.tube(wire, 'black', uvr('black', .1, .1, .9, .9))
    # stop sign on a lean post
    m.box((0.55, -0.17, 0.78), (0.05, 0.05, 1.56), 'rust', rot=Vector((0.03, 0, 0.02)))
    m.box((0.50, -0.20, 1.44), (0.14, 0.05, 0.05), 'rust')
    tilt = 0.035
    front, back = -0.245, -0.215
    top_l, top_r = (0.22, 1.72), (0.82, 1.72)
    bottom = (0.52, 1.18)
    tri_front = [(top_l[0], front, top_l[1]), (top_r[0], front, top_r[1]), (bottom[0], front, bottom[1])]
    tri_back = [(top_l[0], back, top_l[1] + tilt), (top_r[0], back, top_r[1] + tilt),
                (bottom[0], back, bottom[1] + tilt)]
    r = uvr('sign', .04, .53, .96, .97)
    m.add(tri_front, [(r[0], r[3]), (r[2], r[3]), ((r[0] + r[2]) / 2, r[1])], (0.52, 0.4, 1.45))
    m.add(tri_back, [(r[0], r[3]), ((r[0] + r[2]) / 2, r[1]), (r[2], r[3])], (0.52, -0.62, 1.45))
    for a, b in ((0, 1), (1, 2), (2, 0)):
        p0 = tri_front[a], tri_front[b], tri_back[b], tri_back[a]
        m.quad(p0[0], p0[1], p0[2], p0[3], 'metal', None, (0.52, -0.2, 1.45))
    m.bush((-0.44, 0.10, 0.0), 0.11, 0.34, 'moss', seed=51, sides=6)


BUILDERS = [('CarSedan', sedan), ('CarKeiTruck', kei_truck), ('CarVan', van),
            ('CarPolice', police), ('PropVending', vending), ('PropGuardrail', guardrail),
            ('PropPoleSign', pole_sign)]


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
        print(f'{name:14s} tris={tris:5d} verts={len(mesh.verts):5d} '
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
        'CarSedan': (-6.1, 2.2), 'CarKeiTruck': (-2.05, 2.2), 'CarVan': (2.0, 2.2),
        'CarPolice': (6.1, 2.2), 'PropVending': (-5.15, -2.5), 'PropGuardrail': (-1.6, -2.5),
        'PropPoleSign': (3.75, -2.5),
    }
    for obj in objects:
        x, y = place[obj.name]
        obj.location = (x, y, 0.0)


def preview(objects, path):
    arrange(objects)
    scene = bpy.context.scene
    ground = bpy.data.meshes.new('Ground')
    ground.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)])
    ground.update()
    floor = bpy.data.objects.new('Ground', ground)
    bpy.context.collection.objects.link(floor)
    mat = bpy.data.materials.new('Sand')
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (.54, .44, .31, 1)
    bsdf.inputs['Roughness'].default_value = .95
    floor.data.materials.append(mat)

    cam_data = bpy.data.cameras.new('Camera')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 18.4
    cam = bpy.data.objects.new('Camera', cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (-9.0, -15.0, 10.2)
    target = Vector((0.0, 0.0, 1.05))
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam

    sun_data = bpy.data.lights.new('Sun', 'SUN')
    sun_data.energy = 5.6
    sun_data.angle = math.radians(2.5)
    sun = bpy.data.objects.new('Sun', sun_data)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = (Vector((-7.5, 2.2, 7.0))).to_track_quat('-Z', 'Y').to_euler()

    fill_data = bpy.data.lights.new('Fill', 'AREA')
    fill_data.energy = 230
    fill_data.size = 7.0
    fill = bpy.data.objects.new('Fill', fill_data)
    bpy.context.collection.objects.link(fill)
    fill.location = (7.0, -9.0, 4.5)
    fill.rotation_euler = (Vector((0, 0, 1.0)) - fill.location).to_track_quat('-Z', 'Y').to_euler()

    world = bpy.data.worlds.new('Sky') if not scene.world else scene.world
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (.62, .58, .50, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = .32

    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1700
    scene.render.resolution_y = 1000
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
