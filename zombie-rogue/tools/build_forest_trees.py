"""Blender 4.5: blender -b --python-exit-code 1 --python build_forest_trees.py"""
# Embedded atlas synthesis. Everything here is stdlib + numpy so it runs inside
# Blender 4.5 (bundled numpy) with no PIL/scipy, and it reproduces the same
# pixels on every run. make_atlases() writes two 1024² RGBA PNGs:
#
#   bark_atlas.png   four full-height strips along X, in wood_uv() tile order:
#                    cedar (0) | broadleaf (1) | birch (2) | mossy log (3).
#                    U runs around the trunk, V runs along it and is NOT clamped
#                    by the mesh, so every strip is seamless in both axes.
#   leaf_atlas.png   four quadrants, each spray rooted at bottom centre and
#                    reaching a tip at top centre: (0,0) cedar, (1,0) broadleaf,
#                    (0,1) birch, (1,1) fern. Alpha is a cutout; RGB is dilated
#                    out past every silhouette so bilinear/mip sampling has no
#                    black to blend into the foliage edge.

from pathlib import Path
import math
import struct
import zlib

import numpy as np

_ATLAS = 1024           # final texture edge
_SS = 2                 # supersampling factor for the painted tiles
_BARK_SEED = 0x8A17
_LEAF_SEED = 0x2F6C


# ---------------------------------------------------------------------------
# PNG out (no PIL): RGBA8, filter 0, one IDAT.
# ---------------------------------------------------------------------------
def _write_png(path, rgba):
    '''Write an (h, w, 4) float array in 0..1 as a straight-alpha RGBA8 PNG.'''
    img = np.clip(np.asarray(rgba) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    img = np.ascontiguousarray(img)
    if img.ndim != 3 or img.shape[2] != 4:
        raise ValueError('expected (h, w, 4) RGBA')
    h, w = img.shape[:2]
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        rows += img[y].tobytes()

    def chunk(tag, data):
        return (struct.pack('>I', len(data)) + tag + data
                + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF))

    blob = (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(bytes(rows), 9))
            + chunk(b'IEND', b''))
    Path(path).write_bytes(blob)


def _down(a, k):
    '''Box-filter downsample by k (k must divide both edges).'''
    h, w = a.shape[:2]
    if a.ndim == 2:
        return a.reshape(h // k, k, w // k, k).mean((1, 3))
    return a.reshape(h // k, k, w // k, k, a.shape[2]).mean((1, 3))


# ---------------------------------------------------------------------------
# Vector maths helpers. Anything that has to tile keeps its coordinates wrapped.
# ---------------------------------------------------------------------------
def _mix(c0, c1, t):
    a = np.asarray(c0, np.float32)
    b = np.asarray(c1, np.float32)
    t = np.asarray(t, np.float32)
    if t.ndim == 2:
        t = t[..., None]
    return a + (b - a) * t


def _sstep(x, e0, e1):
    t = np.clip((x - e0) / (e1 - e0 + 1e-9), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _p01(a, lo=2.0, hi=98.0):
    p0, p1 = np.percentile(a, (lo, hi))
    return np.clip((a - p0) / (p1 - p0 + 1e-9), 0.0, 1.0)


def _bilinear_wrap(f, x, y):
    '''Sample f at float coords with wrapping, smooth (value-noise) interp.'''
    h, w = f.shape
    x0 = np.floor(x)
    y0 = np.floor(y)
    fx = (x - x0).astype(np.float32)
    fy = (y - y0).astype(np.float32)
    x0 = x0.astype(np.int64) % w
    y0 = y0.astype(np.int64) % h
    x1 = (x0 + 1) % w
    y1 = (y0 + 1) % h
    sx = fx * fx * (3.0 - 2.0 * fx)
    sy = fy * fy * (3.0 - 2.0 * fy)
    top = f[y0, x0] * (1.0 - sx) + f[y0, x1] * sx
    bot = f[y1, x0] * (1.0 - sx) + f[y1, x1] * sx
    return top * (1.0 - sy) + bot * sy


def _grid_sample(g, w, h):
    gy, gx = g.shape
    ys = (np.arange(h, dtype=np.float32) + 0.5) * (gy / h) - 0.5
    xs = (np.arange(w, dtype=np.float32) + 0.5) * (gx / w) - 0.5
    Y, X = np.meshgrid(ys, xs, indexing='ij')
    return _bilinear_wrap(g.astype(np.float32), X, Y)


def _fbm(rng, shape, cx, cy, oct=4, gain=0.5, lac=2.0):
    '''Periodic fractal value noise; cx/cy are feature cells across/across.'''
    h, w = shape
    acc = np.zeros((h, w), np.float32)
    tot = 0.0
    amp = 1.0
    gx, gy = float(cx), float(cy)
    for _ in range(oct):
        g = rng.random((max(2, int(round(gy))), max(2, int(round(gx))))).astype(np.float32)
        acc += amp * _grid_sample(g, w, h)
        tot += amp
        amp *= gain
        gx = min(gx * lac, w * 0.9)
        gy = min(gy * lac, h * 0.9)
    return acc / tot


def _warp(f, dx, dy):
    h, w = f.shape
    Y, X = np.meshgrid(np.arange(h, dtype=np.float32), np.arange(w, dtype=np.float32),
                       indexing='ij')
    return _bilinear_wrap(f, X + dx, Y + dy)


def _relief(hgt, strength, light=(-0.42, -0.60, 0.68)):
    '''Lambert shade a height field; gradients wrap so the relief tiles.'''
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    nx = -gx * strength
    ny = -gy * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    lx, ly, lz = light
    ln = math.sqrt(lx * lx + ly * ly + lz * lz)
    return np.clip((nx * lx + ny * ly + lz) * inv / ln, 0.0, 1.0)


def _lit(hgt, strength=90.0, key=0.70, fill=0.34, amb=0.30):
    '''Two-light relief: a hard key plus a soft fill, so the surface reads as
    depth rather than a bas-relief outline.'''
    a = _relief(hgt, strength)
    b = _relief(hgt, strength * 0.55, light=(0.55, 0.30, 0.78))
    return amb + key * a + fill * b


def _dab(img, cx, cy, rx, ry, ang, col, strength=1.0):
    '''Soft elliptical dab with wrapping, for lenticels / lichen / speckles.'''
    h, w = img.shape[:2]
    R = int(max(rx, ry)) + 3
    yy = np.arange(-R, R + 1, dtype=np.float32)[:, None]
    xx = np.arange(-R, R + 1, dtype=np.float32)[None, :]
    ca, sa = math.cos(ang), math.sin(ang)
    u = (xx * ca + yy * sa) / max(rx, 1e-3)
    v = (-xx * sa + yy * ca) / max(ry, 1e-3)
    cov = np.clip((1.0 - np.sqrt(u * u + v * v)) * max(rx, ry) + 0.5, 0.0, 1.0)
    cov *= strength
    iy = (np.arange(-R, R + 1) + cy) % h
    ix = (np.arange(-R, R + 1) + cx) % w
    sub = img[np.ix_(iy, ix)]
    img[np.ix_(iy, ix)] = sub * (1.0 - cov)[..., None] + np.asarray(col, np.float32) * cov[..., None]


# ---------------------------------------------------------------------------
# Composite canvas: premultiplied, so overlapping card art and AA never fringe.
# ---------------------------------------------------------------------------
class _Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.rgb = np.zeros((h, w, 3), np.float32)
        self.a = np.zeros((h, w), np.float32)

    def blend(self, x0, y0, cov, col):
        ph, pw = cov.shape
        X0, Y0 = max(0, x0), max(0, y0)
        X1, Y1 = min(self.w, x0 + pw), min(self.h, y0 + ph)
        if X1 <= X0 or Y1 <= Y0:
            return
        sy, sx = slice(Y0 - y0, Y1 - y0), slice(X0 - x0, X1 - x0)
        c = cov[sy, sx]
        q = np.asarray(col, np.float32)
        if q.ndim == 3:
            q = q[sy, sx]
        d = self.rgb[Y0:Y1, X0:X1]
        d *= (1.0 - c)[..., None]
        d += q * c[..., None]
        da = self.a[Y0:Y1, X0:X1]
        da *= (1.0 - c)
        da += c

    def shadow(self, x0, y0, cov, strength=0.30, dx=2, dy=3):
        '''Darken what is already on the canvas under a shifted silhouette.'''
        ph, pw = cov.shape
        sh = np.roll(np.roll(cov, dy, 0), dx, 1) * strength
        X0, Y0 = max(0, x0), max(0, y0)
        X1, Y1 = min(self.w, x0 + pw), min(self.h, y0 + ph)
        if X1 <= X0 or Y1 <= Y0:
            return
        sub = self.rgb[Y0:Y1, X0:X1]
        sub *= (1.0 - sh[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0])[..., None]

    def result(self):
        a = np.clip(self.a, 0.0, 1.0)
        safe = np.maximum(a, 1e-4)[..., None]
        rgb = np.where(a[..., None] > 1e-4, self.rgb / safe, 0.0)
        return np.concatenate([np.clip(rgb, 0.0, 1.0), a[..., None]], axis=2)


# ---------------------------------------------------------------------------
# Leaf painting. A blade is a width profile along a directed axis, cut by teeth
# or lobes, lit from one side, veined in the same local frame - so one routine
# covers cedar needles, ovate broadleaves, deltoid birch leaves and fern pinnae.
# ---------------------------------------------------------------------------
def _profile(t, a=0.44, b=0.66):
    '''Normalised blade width: 0 at base, 0 at tip, widest at a/(a+b).'''
    s = np.clip(t, 0.0, 1.0)
    m = (a / (a + b)) ** a * (b / (a + b)) ** b
    return np.power(s, a) * np.power(1.0 - s, b) / m


def _grain_at(g, X, Y):
    h, w = g.shape
    return g[np.clip(Y, 0, h - 1).astype(np.int32), np.clip(X, 0, w - 1).astype(np.int32)]


def _paint_leaf(cv, grain, rng, base, ang, length, width, pal,
                pshape=(0.44, 0.66), teeth=0.0, tteeth=11.0,
                teeth2=0.0, tteeth2=29.0, lobes=0.0, bands=9.0,
                veins=7, gloss=0.45, curl=0.0, rim=0.22, shadow=0.0,
                droop=0.0, fold=0.22):
    pal = {k: np.asarray(v, np.float32) for k, v in pal.items()}
    ux, uy = math.sin(ang), -math.cos(ang)
    vx, vy = math.cos(ang), math.sin(ang)
    bx, by = base
    cx, cy = bx + ux * length * 0.5, by + uy * length * 0.5
    rad = 0.5 * math.hypot(length, width) + abs(curl) * length + abs(droop) * length + 5.0
    x0 = max(0, int(cx - rad))
    x1 = min(cv.w, int(cx + rad) + 1)
    y0 = max(0, int(cy - rad))
    y1 = min(cv.h, int(cy + rad) + 1)
    if x1 <= x0 or y1 <= y0:
        return
    Y, X = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    dx, dy = X - bx, Y - by
    al = dx * ux + dy * uy
    lt = dx * vx + dy * vy
    t = al / max(length, 1e-3)
    tc = np.clip(t, 0.0, 1.0)
    lt = lt + curl * length * tc * tc + droop * length * tc ** 3

    hw = 0.5 * width * _profile(tc, *pshape)
    if teeth:
        tri = 1.0 - 2.0 * np.abs((tc * tteeth) % 1.0 - 0.5)
        hw = hw * (1.0 - teeth * (1.0 - np.power(tri, 0.45)))
    if teeth2:
        tri = 1.0 - 2.0 * np.abs((tc * tteeth2) % 1.0 - 0.5)
        hw = hw * (1.0 - teeth2 * (1.0 - np.power(tri, 0.5)))
    if lobes:
        tri = 1.0 - 2.0 * np.abs((tc * bands) % 1.0 - 0.5)
        hw = hw * (1.0 - lobes * (1.0 - np.power(tri, 0.55)))

    cov = np.clip(hw - np.abs(lt) + 0.5, 0.0, 1.0)
    cov *= np.clip(al + 0.5, 0.0, 1.0)
    cov *= np.clip(length - al + 0.5, 0.0, 1.0)
    if not np.any(cov > 0.0):
        return

    # signed lateral coordinate: +1 one side, -1 the other. The blade is
    # slightly cupped, so one half catches the key light and the other falls away.
    s = np.clip(lt / np.maximum(hw, 1e-4), -1.0, 1.0)
    ls = -(vx * 0.55 + vy * 0.80)
    col = _mix(pal['base'], pal['tip'], np.power(tc, 0.85))
    shade = 0.86 + fold * s * ls - 0.16 * np.power(s, 2.0)
    col = col * shade[..., None]
    col = col * (0.90 + 0.19 * _grain_at(grain, X, Y))[..., None]
    col = col * (1.0 - rim * np.clip((np.abs(s) - 0.84) / 0.16, 0.0, 1.0))[..., None]
    glo = gloss * np.exp(-((s - 0.42 * ls) / 0.34) ** 2) * np.clip(1.15 - 0.85 * tc, 0.0, 1.0)
    col = col + pal['hi'][None, None, :] * glo[..., None] * 0.26

    if veins:
        vein = np.clip(1.0 - np.abs(lt) / (1.4 + 0.9 * (1.0 - tc)), 0.0, 1.0)
        vein *= np.clip((tc - 0.03) / 0.10, 0.0, 1.0)
        for i in range(veins):
            sp = 0.10 + 0.82 * (i + 0.5) / veins
            a0 = sp * length
            a1 = min(length, a0 + 0.32 * length)
            hws = 0.5 * width * float(_profile(sp, *pshape)) * 0.90
            for sgn in (-1.0, 1.0):
                ex = sgn * hws
                ey = a1 - a0
                px = lt
                py = al - a0
                tt = np.clip((px * ex + py * ey) / (ex * ex + ey * ey + 1e-6), 0.0, 1.0)
                dd = np.hypot(px - ex * tt, py - ey * tt)
                vein = np.maximum(vein, np.clip(1.0 - dd / 1.0, 0.0, 1.0))
        col = _mix(col, pal['vein'], np.clip(vein * 0.50, 0.0, 1.0))

    if shadow > 0.0:
        cv.shadow(x0, y0, cov, shadow)
    cv.blend(x0, y0, cov, col)


def _paint_stem(cv, pts, widths, col, hi=None):
    '''Tapered polyline stem with a lit core.'''
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    pad = max(widths) + 5.0
    x0 = max(0, int(min(xs) - pad))
    x1 = min(cv.w, int(max(xs) + pad) + 1)
    y0 = max(0, int(min(ys) - pad))
    y1 = min(cv.h, int(max(ys) + pad) + 1)
    if x1 <= x0 or y1 <= y0:
        return
    Y, X = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    best = np.full(X.shape, 1e9, np.float32)
    bestd = np.full(X.shape, 1e9, np.float32)
    bw = np.zeros(X.shape, np.float32)
    for i in range(len(pts) - 1):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        ex, ey = bx - ax, by - ay
        l2 = ex * ex + ey * ey + 1e-6
        tt = np.clip(((X - ax) * ex + (Y - ay) * ey) / l2, 0.0, 1.0)
        dd = np.hypot(X - (ax + ex * tt), Y - (ay + ey * tt))
        ww = widths[i] * (1.0 - tt) + widths[i + 1] * tt
        sd = dd - ww
        m = sd < best
        best = np.where(m, sd, best)
        bestd = np.where(m, dd, bestd)
        bw = np.where(m, ww, bw)
    cov = np.clip(0.5 - best, 0.0, 1.0)
    if not np.any(cov > 0.0):
        return
    q = np.broadcast_to(np.asarray(col, np.float32), X.shape + (3,)).copy()
    if hi is not None:
        core = np.clip(1.0 - bestd / np.maximum(bw * 0.55, 1e-3), 0.0, 1.0) ** 2
        q = _mix(q, np.asarray(hi, np.float32), core * 0.50)
    cv.blend(x0, y0, cov, q)


def _quadratic(p0, p1, p2, n=10):
    out = []
    for i in range(n + 1):
        s = i / n
        out.append((
            (1 - s) ** 2 * p0[0] + 2 * (1 - s) * s * p1[0] + s * s * p2[0],
            (1 - s) ** 2 * p0[1] + 2 * (1 - s) * s * p1[1] + s * s * p2[1]))
    return out


def _spine(root, tip, bow=0.012, n=9):
    pts = []
    for i in range(n + 1):
        s = i / n
        pts.append((root[0] + (tip[0] - root[0]) * s + math.sin(s * math.pi) * bow,
                    root[1] + (tip[1] - root[1]) * s))
    return pts


def _along(pts, s):
    '''Point and unit tangent at parameter s in 0..1 along a polyline.'''
    i = min(len(pts) - 2, max(0, int(s * (len(pts) - 1))))
    f = s * (len(pts) - 1) - i
    p = (pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
         pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f)
    ex = pts[i + 1][0] - pts[i][0]
    ey = pts[i + 1][1] - pts[i][1]
    n = math.hypot(ex, ey) + 1e-9
    return p, (ex / n, ey / n)


# ---------------------------------------------------------------------------
# Bark. Height field -> two-light relief -> palette, with an independent slow
# albedo drift so colour and relief do not lock together (which reads as an
# embossed outline). Everything is periodic in both axes.
# ---------------------------------------------------------------------------
def _groove(field, wid):
    '''Fissure profile from a 0..1 field: depth is 1 at the centre line and
    falls to 0 at the shoulder, with a raised lip just outside it. The lip is
    what makes a crack read as carved rather than inked on.'''
    d = np.abs(field - 0.5) / np.maximum(wid, 1e-4)
    depth = np.clip(1.0 - d, 0.0, 1.0) ** 1.35
    lip = np.exp(-((d - 1.30) / 0.34) ** 2) * 0.32
    return depth, lip


def _bark_cedar(rng, w, h):
    n1 = _fbm(rng, (h, w), 6.0, 1.4, oct=3, gain=0.55)
    w1 = _fbm(rng, (h, w), 1.8, 2.6, oct=3)
    w2 = _fbm(rng, (h, w), 2.4, 1.6, oct=2)
    n1 = _p01(_warp(n1, (w1 - 0.5) * w * 0.11, (w2 - 0.5) * h * 0.05))
    wid = 0.070 + 0.060 * _fbm(rng, (h, w), 2.6, 1.6, oct=2)
    depth, lip = _groove(n1, wid)

    fib = _fbm(rng, (h, w), 46.0, 16.0, oct=3, gain=0.5)
    grain = _fbm(rng, (h, w), 90.0, 40.0, oct=2)
    plate = _p01(_fbm(rng, (h, w), 3.0, 5.5, oct=3, gain=0.5))
    chk = 1.0 - _sstep(np.abs(_fbm(rng, (h, w), 3.0, 20.0, oct=2) - 0.5), 0.0, 0.050)

    depth = depth * (0.70 + 0.60 * (fib - 0.5))
    hgt = np.clip(0.40 + 0.40 * plate + 0.14 * (fib - 0.5) + 0.06 * (grain - 0.5)
                  - 0.52 * depth + 0.16 * lip - 0.07 * chk * (1.0 - depth), 0.0, 1.0)

    dark = (0.132, 0.094, 0.072)
    deep = (0.208, 0.146, 0.108)
    mid = (0.322, 0.234, 0.174)
    light = (0.452, 0.352, 0.264)
    hi = (0.556, 0.442, 0.334)

    alb = _mix(deep, mid, plate)
    alb = _mix(alb, light, _sstep(hgt, 0.30, 0.82))
    alb = _mix(alb, hi, np.clip((fib - 0.52) * 2.0, 0, 1) * 0.26)
    alb = _mix(alb, dark, np.clip(depth * 0.80, 0.0, 1.0))
    # loose fibre and flaked bark inside the groove, so it is not a flat band
    alb = _mix(alb, np.asarray(mid, np.float32) * 0.94,
               np.clip((grain - 0.45) * 2.0, 0, 1) * depth * 0.50)
    alb = _mix(alb, np.asarray(light, np.float32) * 1.06, lip * 0.22)
    alb = alb * (0.90 + 0.22 * _p01(_fbm(rng, (h, w), 2.0, 2.4, oct=3), 1, 99))[..., None]

    ao = 0.62 + 0.38 * _sstep(hgt, 0.02, 0.55)
    out = alb * _lit(hgt, 58.0, amb=0.52, key=0.52, fill=0.22)[..., None] * ao[..., None]
    return np.clip(out, 0.0, 1.0)


def _bark_broadleaf(rng, w, h):
    v1 = _fbm(rng, (h, w), 3.6, 1.1, oct=3, gain=0.55)
    v2 = _fbm(rng, (h, w), 1.2, 3.0, oct=3)
    v1 = _p01(_warp(v1, (v2 - 0.5) * w * 0.14, (v2 - 0.5) * h * 0.05))
    widv = 0.070 + 0.060 * _fbm(rng, (h, w), 2.4, 1.8, oct=2)
    depth_v, lip_v = _groove(v1, widv)

    # horizontal checks cut the plates into blocks
    d2, lip2 = _groove(_fbm(rng, (h, w), 2.0, 6.5, oct=2), 0.045)

    plate = _p01(_fbm(rng, (h, w), 3.6, 7.0, oct=3, gain=0.55))
    fibre = _fbm(rng, (h, w), 34.0, 50.0, oct=2)
    grit = _fbm(rng, (h, w), 80.0, 100.0, oct=2)

    depth = np.maximum(depth_v, d2 * 0.72)
    lip = np.maximum(lip_v, lip2 * 0.6)
    depth = depth * (0.72 + 0.55 * (fibre - 0.5))
    hgt = np.clip(0.40 + 0.40 * plate + 0.13 * (fibre - 0.5) + 0.07 * (grit - 0.5)
                  - 0.54 * depth + 0.16 * lip, 0.0, 1.0)

    dark = (0.112, 0.106, 0.096)
    deep = (0.188, 0.176, 0.156)
    mid = (0.318, 0.294, 0.254)
    light = (0.452, 0.422, 0.366)
    hi = (0.560, 0.528, 0.464)

    alb = _mix(deep, mid, plate)
    alb = _mix(alb, light, _sstep(hgt, 0.32, 0.84))
    alb = _mix(alb, hi, np.clip((grit - 0.58) * 2.2, 0, 1) * 0.22)
    alb = _mix(alb, dark, np.clip(depth * 0.80, 0.0, 1.0))
    hair = 1.0 - _sstep(np.abs(_fbm(rng, (h, w), 9.0, 11.0, oct=2) - 0.5), 0.0, 0.020)
    alb = _mix(alb, deep, hair * (1.0 - depth) * 0.40)
    alb = _mix(alb, np.asarray(light, np.float32) * 1.05, lip * 0.24)
    alb = alb * (0.90 + 0.22 * _p01(_fbm(rng, (h, w), 1.6, 2.2, oct=3), 1, 99))[..., None]

    ao = 0.60 + 0.40 * _sstep(hgt, 0.0, 0.52)
    out = np.clip(alb * _lit(hgt, 60.0, amb=0.50, key=0.54, fill=0.22)[..., None]
                  * ao[..., None], 0.0, 1.0)

    # lichen: clustered pale-sage rosettes, mostly on the plates
    for _ in range(22):
        cx, cy = int(rng.integers(0, w)), int(rng.integers(0, h))
        base_col = (0.545, 0.585, 0.470) if rng.random() < 0.6 else (0.460, 0.492, 0.386)
        for _ in range(int(rng.integers(4, 10))):
            x = cx + int(rng.normal(0, 8.0))
            y = cy + int(rng.normal(0, 10.0))
            r = rng.uniform(2.5, 7.0)
            _dab(out, x, y, r, r * rng.uniform(0.7, 1.2), rng.uniform(0, 3.14),
                 base_col, rng.uniform(0.16, 0.34))
    return np.clip(out, 0.0, 1.0)


def _bark_birch(rng, w, h):
    n_b = _fbm(rng, (h, w), 2.6, 3.0, oct=3, gain=0.55)
    n_f = _fbm(rng, (h, w), 50.0, 70.0, oct=2)
    pale = (0.848, 0.828, 0.786)
    warm = (0.788, 0.752, 0.700)
    cool = (0.806, 0.806, 0.782)

    alb = _mix(pale, cool, _sstep(n_b, 0.34, 0.84))
    alb = _mix(alb, warm, _sstep(n_b, 0.58, 0.96) * 0.50)
    base = alb * (0.930 + 0.050 * n_f)[..., None]
    base *= (0.975 + 0.045 * _fbm(rng, (h, w), 60.0, 1.4, oct=3))[..., None]

    # papery peel: pale flakes with a shadowed lower lip. Broken up, never a
    # full-width line - a continuous line reads as a texture seam.
    for _ in range(52):
        x = int(rng.integers(0, w))
        y = int(rng.integers(0, h))
        rl = rng.uniform(0.04, 0.20) * w
        rt = rng.uniform(0.005, 0.013) * w
        a = rng.uniform(-0.05, 0.05)
        _dab(base, x, y, rl, rt, a, (0.912, 0.902, 0.876), 0.46)
        _dab(base, x, y + int(rt + 1.0), rl * 0.92, rt * 0.60, a,
             (0.548, 0.532, 0.502), 0.40)

    # grey-green stain and a faint pinkish wash where old bark shows through
    stain = _sstep(_fbm(rng, (h, w), 1.4, 1.6, oct=3), 0.54, 0.90)
    base = _mix(base, (0.606, 0.630, 0.572), stain * 0.28)
    base = _mix(base, (0.782, 0.708, 0.646),
                _sstep(_fbm(rng, (h, w), 2.0, 1.0, oct=2), 0.68, 0.92) * 0.30)

    # lenticels: clustered dashes, grouped like real ones instead of a sprinkle
    for _ in range(26):
        cx, cy = int(rng.integers(0, w)), int(rng.integers(0, h))
        for _ in range(int(rng.integers(4, 16))):
            x = cx + int(rng.normal(0, 13.0))
            y = cy + int(rng.normal(0, 14.0))
            rl = rng.uniform(0.010, 0.040) * w
            rt = rng.uniform(0.0035, 0.0075) * w
            tone = rng.uniform(0.12, 0.24)
            _dab(base, x, y, rl, rt, rng.uniform(-0.10, 0.10),
                 (tone, tone * 0.94, tone * 0.84), rng.uniform(0.45, 0.85))
            if rng.random() < 0.5:
                _dab(base, x, y + int(rt + 1.0), rl * 0.78, rt * 0.55, 0.0,
                     (0.920, 0.910, 0.884), 0.38)

    # two soft branch scars, dark grey-brown rather than black
    for _ in range(2):
        x, y = int(rng.integers(0, w)), int(rng.integers(0, h))
        rr = rng.uniform(0.030, 0.055) * w
        ang = rng.uniform(0, 3.14)
        _dab(base, x, y, rr * 1.25, rr * 0.85, ang, (0.840, 0.826, 0.790), 0.40)
        _dab(base, x, y, rr, rr * rng.uniform(0.55, 0.85), ang, (0.232, 0.212, 0.190), 0.58)
        _dab(base, x, y, rr * 0.45, rr * 0.30, ang, (0.150, 0.138, 0.124), 0.50)

    hgt = 0.60 + 0.20 * (n_b - 0.5) + 0.09 * (n_f - 0.5)
    base *= (0.88 + 0.22 * _lit(hgt, 34.0, amb=0.50))[..., None]
    return np.clip(base, 0.0, 1.0)


def _bark_mossy(rng, w, h):
    v1 = _fbm(rng, (h, w), 3.4, 1.2, oct=3, gain=0.55)
    v2 = _fbm(rng, (h, w), 1.2, 3.0, oct=3)
    v1 = _p01(_warp(v1, (v2 - 0.5) * w * 0.15, (v2 - 0.5) * h * 0.06))
    wid = 0.075 + 0.060 * _fbm(rng, (h, w), 2.6, 2.0, oct=2)
    depth_v, lip_v = _groove(v1, wid)
    d2, lip2 = _groove(_fbm(rng, (h, w), 2.0, 5.5, oct=2), 0.042)

    fibre = _fbm(rng, (h, w), 30.0, 44.0, oct=2)
    plate = _p01(_fbm(rng, (h, w), 3.0, 5.5, oct=3, gain=0.55))
    rot = _fbm(rng, (h, w), 70.0, 90.0, oct=2)

    depth = np.maximum(depth_v, d2 * 0.65) * (0.72 + 0.55 * (fibre - 0.5))
    lip = np.maximum(lip_v, lip2 * 0.6)
    hgt = np.clip(0.38 + 0.40 * plate + 0.13 * (fibre - 0.5)
                  - 0.52 * depth + 0.16 * lip, 0.0, 1.0)

    dark = (0.104, 0.082, 0.058)
    deep = (0.180, 0.140, 0.104)
    mid = (0.318, 0.262, 0.190)
    light = (0.452, 0.396, 0.298)
    hi = (0.548, 0.492, 0.382)

    alb = _mix(deep, mid, plate)
    alb = _mix(alb, light, _sstep(hgt, 0.32, 0.84))
    alb = _mix(alb, hi, np.clip((fibre - 0.54) * 2.0, 0, 1) * 0.22)
    alb = _mix(alb, dark, np.clip(depth * 0.78, 0.0, 1.0))
    alb = _mix(alb, np.asarray(light, np.float32) * 1.04, lip * 0.22)
    alb = alb * (0.90 + 0.22 * _p01(rot, 1, 99))[..., None]
    ao = 0.60 + 0.40 * _sstep(hgt, 0.0, 0.52)
    out = np.clip(alb * _lit(hgt, 60.0, amb=0.50, key=0.54, fill=0.22)[..., None]
                  * ao[..., None], 0.0, 1.0)

    # Moss: cushions with real relief, bright on top, near-black in the gaps,
    # thinning out where the cracks are deepest.
    m1 = _fbm(rng, (h, w), 2.2, 2.4, oct=3, gain=0.55)
    m2 = _fbm(rng, (h, w), 22.0, 26.0, oct=3, gain=0.5)
    m3 = _fbm(rng, (h, w), 80.0, 95.0, oct=2, gain=0.5)
    field = m1 * 0.62 + (hgt - 0.45) * 0.18 + (m2 - 0.5) * 0.28
    lo, hi = np.percentile(field, (26.0, 52.0))
    mask = _sstep(field, lo, hi)
    mask = mask * (0.35 + 0.65 * _sstep(m3, 0.14, 0.90))
    mask = mask * (1.0 - 0.55 * np.clip(depth, 0.0, 1.0))

    moss_d = (0.062, 0.104, 0.040)
    moss_m = (0.148, 0.236, 0.078)
    moss_l = (0.290, 0.404, 0.140)
    moss_h = (0.404, 0.520, 0.196)
    moss = _mix(moss_d, moss_m, np.clip(hgt * 1.6 - 0.20, 0, 1))
    moss = _mix(moss, moss_l, np.clip((m2 - 0.50) * 2.2, 0, 1) * 0.72)
    moss = _mix(moss, moss_h, np.clip((m3 - 0.60) * 2.6, 0, 1) * 0.55)
    bump = _relief(np.clip(0.20 * hgt + 0.80 * m3, 0, 1), 34.0)
    moss = moss * (0.56 + 0.90 * bump)[..., None]
    out = _mix(out, moss, np.clip(mask, 0.0, 1.0) * 0.95)

    # lichen crusts and rust flecks, only on exposed wood
    for _ in range(46):
        x, y = int(rng.integers(0, w)), int(rng.integers(0, h))
        if mask[y, x] > 0.35:
            continue
        r = rng.uniform(0.012, 0.030) * w
        col = (0.600, 0.625, 0.515) if rng.random() < 0.5 else (0.545, 0.386, 0.205)
        _dab(out, x, y, r * rng.uniform(0.6, 1.0), r, rng.uniform(0, 3.14),
             col, rng.uniform(0.20, 0.46))
    return np.clip(out, 0.0, 1.0)


def _bark_atlas():
    w = _ATLAS // 4 * _SS
    h = _ATLAS * _SS
    atlas = np.zeros((_ATLAS, _ATLAS, 3), np.float32)
    makers = (_bark_cedar, _bark_broadleaf, _bark_birch, _bark_mossy)
    for i, fn in enumerate(makers):
        rng = np.random.default_rng(_BARK_SEED + 7919 * i)
        strip = _down(fn(rng, w, h), _SS)
        x = i * (_ATLAS // 4)
        atlas[:, x:x + _ATLAS // 4] = strip
    return np.concatenate([atlas, np.ones((_ATLAS, _ATLAS, 1), np.float32)], axis=2)


# ---------------------------------------------------------------------------
# Foliage sprays, one per quadrant: bottom-centre root, top-centre tip, real
# gaps between elements so the cutout card reads as a feathered branch.
# ---------------------------------------------------------------------------
_CEDAR = dict(base=(0.058, 0.108, 0.066), tip=(0.176, 0.282, 0.132),
              vein=(0.290, 0.420, 0.205), hi=(0.470, 0.590, 0.300))
_BROAD = dict(base=(0.092, 0.172, 0.072), tip=(0.296, 0.428, 0.156),
              vein=(0.520, 0.590, 0.270), hi=(0.640, 0.740, 0.380))
_BIRCH = dict(base=(0.150, 0.232, 0.075), tip=(0.442, 0.556, 0.208),
              vein=(0.660, 0.700, 0.340), hi=(0.790, 0.845, 0.470))
_FERN = dict(base=(0.070, 0.172, 0.080), tip=(0.232, 0.392, 0.176),
             vein=(0.420, 0.560, 0.260), hi=(0.560, 0.700, 0.340))
_STEM = (0.168, 0.146, 0.082)
_STEM_HI = (0.330, 0.300, 0.165)


def _needle(cv, grain, rng, base, ang, length, pal, curl=0.10):
    _paint_leaf(cv, grain, rng, base, ang, length, length * 0.19, pal,
                pshape=(0.52, 0.58), veins=0, gloss=0.55, curl=curl,
                rim=0.26, fold=0.30)


def _art_cedar(n, seed):
    rng = np.random.default_rng(seed)
    cv = _Canvas(n, n)
    grain = _fbm(rng, (n, n), 6.0, 6.0, oct=4)

    root = (n * 0.5, n * 0.974)
    tip = (n * 0.5 + rng.uniform(-0.006, 0.006) * n, n * 0.040)
    spine = _spine(root, tip, bow=n * 0.009, n=14)
    _paint_stem(cv, spine, [n * 0.0100 * (1 - 0.74 * i / 14) for i in range(15)],
                _STEM, _STEM_HI)

    # Interleaved ranks of side shoots: the spray stays full from root to tip
    # while the needles still leave sky between them.
    levels = 20
    for k in range(levels):
        s = 0.045 + 0.920 * k / (levels - 1)
        p, _ = _along(spine, s)
        side = -1.0 if k % 2 == 0 else 1.0
        shape = math.sin(math.pi * (0.17 + 0.79 * s)) ** 0.72
        reach = n * (0.175 + 0.265 * shape) * rng.uniform(0.93, 1.07)
        tilt = math.radians(64.0 + 14.0 * (s - 0.45) + rng.uniform(-5, 5))
        dx = side * math.sin(tilt) * reach
        dy = -math.cos(tilt) * reach * 0.95
        end = (p[0] + dx, p[1] + dy)
        mid = (p[0] + dx * 0.42, p[1] + dy * 0.42 - reach * 0.12)
        shoot = _quadratic(p, mid, end, 8)
        _paint_stem(cv, shoot, [n * 0.0052 * (1 - 0.66 * j / 8) for j in range(9)],
                    _STEM, _STEM_HI)

        nn = 17
        for j in range(nn):
            u = 0.04 + 0.96 * j / (nn - 1)
            q, tan = _along(shoot, u)
            tl = math.atan2(tan[0], -tan[1])
            sgn = 1.0 if j % 2 else -1.0
            spread = math.radians(rng.uniform(50.0, 72.0)) * sgn
            nl = n * (0.050 + 0.040 * shape) * (1.0 - 0.40 * u) * rng.uniform(0.85, 1.12)
            _needle(cv, grain, rng, q, tl + spread, nl, _CEDAR,
                    curl=rng.uniform(0.10, 0.22) * sgn)
            if rng.random() < 0.6:
                _needle(cv, grain, rng, q, tl - spread * 0.50, nl * 0.80, _CEDAR,
                        curl=-rng.uniform(0.06, 0.16) * sgn)

    # terminal tuft: fans sideways and back down, so no needle is clipped by
    # the tile edge the card's tip sits on
    for k in range(9):
        a = math.radians(-104 + 208 * k / 8 + rng.uniform(-6, 6))
        _needle(cv, grain, rng, (tip[0], tip[1] + n * 0.012), a,
                n * rng.uniform(0.044, 0.062), _CEDAR, curl=rng.uniform(-0.2, 0.2))
    return cv.result()


def _art_broadleaf(n, seed):
    rng = np.random.default_rng(seed)
    cv = _Canvas(n, n)
    grain = _fbm(rng, (n, n), 6.5, 6.5, oct=4)

    root = (n * 0.5, n * 0.976)
    tip = (n * 0.5 + n * 0.008, n * 0.048)
    spine = _spine(root, tip, bow=n * 0.014, n=14)
    _paint_stem(cv, spine, [n * 0.0125 * (1 - 0.70 * i / 14) for i in range(15)],
                _STEM, _STEM_HI)

    def leaf_at(p, side, L, ang_deg, shadow=0.22, back=False):
        ang = side * math.radians(ang_deg + rng.uniform(-4, 4))
        pet = L * 0.085
        px = p[0] + side * math.sin(abs(ang)) * pet
        py = p[1] - math.cos(abs(ang)) * pet
        if back:
            _paint_leaf(cv, grain, rng, (px, py), ang, L, L * 0.52,
                        dict(base=(0.070, 0.126, 0.058), tip=(0.166, 0.244, 0.098),
                             vein=(0.300, 0.360, 0.170), hi=(0.360, 0.440, 0.220)),
                        pshape=(0.46, 0.92), teeth=0.10, tteeth=14, teeth2=0.04,
                        tteeth2=33, veins=6, gloss=0.28, curl=side * 0.05,
                        droop=0.16, rim=0.18, shadow=0.0)
            return
        _paint_stem(cv, [(p[0], p[1]), (px, py)], [L * 0.022, L * 0.015],
                    _STEM, _STEM_HI)
        _paint_leaf(cv, grain, rng, (px, py), ang, L, L * 0.56, _BROAD,
                    pshape=(0.46, 0.92), teeth=0.105, tteeth=14,
                    teeth2=0.045, tteeth2=33, veins=9, gloss=0.48,
                    curl=side * rng.uniform(0.03, 0.10),
                    droop=0.09 * rng.uniform(0.4, 1.0), rim=0.20, shadow=shadow)

    # two pale-backed leaves first, for depth behind the fan
    for side, s, LL in ((-1.0, 0.30, 0.30), (1.0, 0.24, 0.27)):
        p, _ = _along(spine, s)
        leaf_at(p, side, n * LL, 80.0, back=True)

    # main fan: alternate leaves, biggest low-middle, shrinking to the tip
    count = 11
    for i in range(count):
        s = 0.12 + 0.84 * i / (count - 1)
        p, _ = _along(spine, s)
        side = -1.0 if i % 2 == 0 else 1.0
        shape = math.sin(math.pi * (0.18 + 0.74 * s)) ** 0.42
        L = n * 0.318 * (0.62 + 0.48 * shape) * rng.uniform(0.93, 1.05)
        leaf_at(p, side, L, 64.0 + 12.0 * (1.0 - s))

    # two short side twigs, so the card fills its width rather than a ladder
    for s0, sd in ((0.38, -1.0), (0.58, 1.0)):
        p0, _ = _along(spine, s0)
        tw = _quadratic(p0, (p0[0] + sd * n * 0.075, p0[1] - n * 0.085),
                        (p0[0] + sd * n * 0.135, p0[1] - n * 0.150), 5)
        _paint_stem(cv, tw, [n * 0.0060 * (1 - 0.55 * j / 5) for j in range(6)],
                    _STEM, _STEM_HI)
        for j in range(3):
            q, _ = _along(tw, 0.42 + 0.26 * j)
            leaf_at(q, sd if j % 2 == 0 else -0.5 * sd, n * (0.200 - 0.026 * j), 72.0)

    p = spine[-1]
    L = n * 0.150
    _paint_leaf(cv, grain, rng, (p[0], p[1] - L * 0.08), rng.uniform(-0.10, 0.10),
                L * 1.05, L * 0.52, _BROAD, pshape=(0.46, 0.92), teeth=0.10,
                tteeth=13, veins=6, gloss=0.48, rim=0.20, shadow=0.20)
    return cv.result()


def _art_birch(n, seed):
    rng = np.random.default_rng(seed)
    cv = _Canvas(n, n)
    grain = _fbm(rng, (n, n), 7.0, 7.0, oct=4)
    bark = (0.222, 0.176, 0.106)
    bark_hi = (0.396, 0.336, 0.186)

    # zig-zag twig, kinking at every node all the way from root to tip
    nodes = 12
    pts = [(n * 0.5, n * 0.974)]
    y = n * 0.974
    for i in range(nodes):
        x = n * 0.5 + n * (0.020 if i % 2 else -0.020) * (1.0 - 0.45 * i / nodes) \
            + n * 0.014 * (i / nodes)
        y -= (n * 0.974 - n * 0.052) / nodes
        pts.append((x, y))
    _paint_stem(cv, pts, [n * 0.0070 * (1 - 0.60 * i / nodes) for i in range(nodes + 1)],
                bark, bark_hi)

    def leaf_at(p, side, L, s, jitter=6.0):
        ang = side * math.radians(68.0 + 10.0 * (1.0 - s) + rng.uniform(-jitter, jitter))
        pet = L * 0.16
        px = p[0] + side * math.sin(abs(ang)) * pet
        py = p[1] - math.cos(abs(ang)) * pet
        _paint_stem(cv, [(p[0], p[1]), (px, py)], [L * 0.016, L * 0.010], bark, bark_hi)
        # deltoid blade: fast rise off a wedge base, drawn-out acuminate tip
        _paint_leaf(cv, grain, rng, (px, py), ang, L, L * 0.84, _BIRCH,
                    pshape=(0.26, 1.05), teeth=0.13, tteeth=19,
                    teeth2=0.05, tteeth2=43, veins=6, gloss=0.55,
                    curl=side * rng.uniform(0.03, 0.10),
                    droop=0.09 * rng.uniform(0.5, 1.0), rim=0.16, shadow=0.18)

    for i in range(nodes):
        s = (i + 0.55) / nodes
        p, _ = _along(pts, s)
        side = -1.0 if i % 2 == 0 else 1.0
        shape = math.sin(math.pi * (0.20 + 0.72 * s)) ** 0.45
        L = n * 0.250 * (0.60 + 0.50 * shape) * rng.uniform(0.88, 1.08)
        leaf_at(p, side, L, s)

    # two side twigs so the spray occupies the card width, not one thin ladder
    for s0, sd in ((0.33, -1.0), (0.56, 1.0)):
        p0, _ = _along(pts, s0)
        tw = _quadratic(p0, (p0[0] + sd * n * 0.095, p0[1] - n * 0.095),
                        (p0[0] + sd * n * 0.180, p0[1] - n * 0.170), 5)
        _paint_stem(cv, tw, [n * 0.0040 * (1 - 0.55 * j / 5) for j in range(6)],
                    bark, bark_hi)
        for j in range(3):
            q, _ = _along(tw, 0.30 + 0.32 * j)
            leaf_at(q, sd if j % 2 == 0 else -0.45 * sd, n * (0.200 - 0.022 * j), s0)

    p = pts[-1]
    _paint_leaf(cv, grain, rng, (p[0], p[1] - n * 0.008), rng.uniform(-0.08, 0.08),
                n * 0.105, n * 0.078, _BIRCH, pshape=(0.30, 0.95), teeth=0.12,
                tteeth=13, veins=5, gloss=0.55, rim=0.16, shadow=0.16)
    return cv.result()


def _art_fern(n, seed):
    rng = np.random.default_rng(seed)
    cv = _Canvas(n, n)
    grain = _fbm(rng, (n, n), 6.0, 6.0, oct=4)

    root = (n * 0.5, n * 0.972)
    tip = (n * 0.5 + n * 0.008, n * 0.032)
    rach = _spine(root, tip, bow=n * 0.012, n=28)
    _paint_stem(cv, rach, [n * 0.0072 * (1 - 0.55 * i / 28) for i in range(29)],
                (0.148, 0.180, 0.078), (0.330, 0.390, 0.165))

    pairs = 16
    for k in range(pairs):
        s = 0.035 + 0.930 * k / (pairs - 1)
        p, _ = _along(rach, s)
        ramp = min(1.0, s / 0.17)
        taper = 1.0 - 0.86 * max(0.0, (s - 0.17) / 0.83) ** 1.10
        L = n * 0.420 * (0.58 + 0.42 * ramp) * taper * rng.uniform(0.92, 1.08)
        L = max(L, n * 0.018)
        for side in (-1.0, 1.0):
            # asymmetry: the two ranks differ slightly in length, pitch and curl
            LL = L * (1.0 if side < 0 else rng.uniform(0.92, 1.03))
            ang = side * math.radians(66.0 - 22.0 * s + rng.uniform(-5, 5))
            q = (p[0] + side * n * 0.003, p[1] + n * 0.0035 * (0.5 - (k % 2)))
            lobes = 0.36 + rng.uniform(-0.04, 0.06)
            _paint_leaf(cv, grain, rng, q, ang, LL, LL * 0.30, _FERN,
                        pshape=(0.40, 0.70), lobes=lobes,
                        bands=max(5, int(5 + 7 * (1 - s))), veins=0,
                        gloss=0.40, curl=side * rng.uniform(0.12, 0.20),
                        rim=0.15, shadow=0.16)
            # short costa, kept inside the blade so it never pokes out
            ex = q[0] + math.sin(ang) * LL * 0.62
            ey = q[1] - math.cos(ang) * LL * 0.62
            _paint_stem(cv, [q, (ex, ey)], [LL * 0.013, LL * 0.004],
                        (0.148, 0.180, 0.078), (0.430, 0.520, 0.240))

    p = rach[-1]
    _paint_leaf(cv, grain, rng, (p[0], p[1] - n * 0.004), rng.uniform(-0.06, 0.06),
                n * 0.070, n * 0.028, _FERN, pshape=(0.42, 0.72), lobes=0.28,
                bands=5, veins=0, gloss=0.40, rim=0.15, shadow=0.14)
    return cv.result()


def _leaf_atlas():
    q = _ATLAS // 2
    sq = q * _SS
    makers = (_art_cedar, _art_broadleaf, _art_birch, _art_fern)
    atlas = np.zeros((_ATLAS, _ATLAS, 4), np.float32)
    for tile, fn in enumerate(makers):
        art = _down(fn(sq, _LEAF_SEED + 3571 * tile), _SS)
        px = (tile % 2) * q
        py = (_ATLAS - q) - (tile // 2) * q      # v0 = 0 is the bottom half
        sub = atlas[py:py + q, px:px + q]
        sub[:, :, :3] = _bleed(art[:, :, :3], art[:, :, 3])
        sub[:, :, 3] = art[:, :, 3]
    return atlas


# ---------------------------------------------------------------------------
# Colour dilation. Push real colour out of every silhouette so bilinear and mip
# sampling never blends against black. `reach` covers the mip levels that can
# still resolve a cutout edge; past that texels stay fully transparent.
# ---------------------------------------------------------------------------
def _bleed(rgb, a, near=6, coarse=48):
    h, w = a.shape
    known = a > 0.004
    col = np.where(known[..., None], rgb, 0.0)
    wt = known.astype(np.float32)
    if not known.any():
        return np.full(rgb.shape, 0.20, np.float32)

    # 1) exact fill just outside the silhouette: a few 8-neighbour passes only,
    #    so the propagation stays local and cannot streak across the quadrant.
    for _ in range(near):
        if known.all():
            break
        acc = np.zeros_like(col)
        wacc = np.zeros_like(wt)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy or dx:
                    acc += np.roll(np.roll(col, dy, 0), dx, 1)
                    wacc += np.roll(np.roll(wt, dy, 0), dx, 1)
        fill = (~known) & (wacc > 1e-4)
        if not fill.any():
            break
        col[fill] = acc[fill] / wacc[fill][..., None]
        wt[fill] = 1.0
        known |= fill

    # 2) far field: a smooth box-averaged wash of the same foliage colour.
    #    Nothing that resolves a cutout edge ever samples it, but it keeps deep
    #    mip levels from dragging black into the leaf fringe.
    gap = ~known
    if gap.any():
        k = max(2, min(h, w) // coarse)
        while k > 1 and (h % k or w % k):
            k -= 1
        small = col.reshape(h // k, k, w // k, k, 3).sum((1, 3))
        sw = wt.reshape(h // k, k, w // k, k).sum((1, 3))
        ok = sw > 1e-4
        if ok.any():
            mean = small[ok].sum(0) / sw[ok].sum()
            small = np.where(ok[..., None], small / np.maximum(sw, 1e-4)[..., None], mean)
        else:
            small = np.full((h // k, w // k, 3), 0.2, np.float32)
        up = np.repeat(np.repeat(small, k, 0), k, 1)
        for _ in range(2):
            up = (np.roll(up, 1, 0) + 2.0 * up + np.roll(up, -1, 0)) * 0.25
            up = (np.roll(up, 1, 1) + 2.0 * up + np.roll(up, -1, 1)) * 0.25
        col[gap] = up[gap]
    return col


def make_atlases(folder):
    '''Write bark/leaf atlases into folder; return (bark_path, leaf_path).'''
    out = Path(folder)
    out.mkdir(parents=True, exist_ok=True)
    bark_png = out / 'bark_atlas.png'
    leaf_png = out / 'leaf_atlas.png'
    _write_png(bark_png, _bark_atlas())
    _write_png(leaf_png, _leaf_atlas())
    return bark_png, leaf_png



# Mesh construction. Coordinates below are Blender metres, +Z up. Each mesh is
# authored in its own planting frame so runtime instancers need no inverse offset.
import bpy
import math
import random
from pathlib import Path
from tempfile import TemporaryDirectory
from mathutils import Vector
from math import sin, cos, pi

V = Vector
UP = V((0, 0, 1))
rng = random.Random(29861)

def direction(a):
    return V((cos(a), sin(a), 0))

def point(x, y, z):
    return V((x, y, z))

def clip(x):
    return max(0., min(1., x))

class Surface:
    def __init__(self, name, mat, tile):
        self.name, self.mat, self.tile = name, mat, tile
        self.pos, self.faces, self.uv, self.rgb, self.norm = [], [], [], [], []

    def vert(self, p, mask, normal=None):
        self.pos.append(p.copy()); self.rgb.append((*map(clip, mask), 1.)); self.norm.append(normal)
        return len(self.pos)-1

    def face(self, verts, uvs):
        self.faces.append(verts); self.uv.extend(uvs)

    def wood_uv(self, u, v):
        return ((self.tile+.015+.97*u)/4, v)

    def tube(self, path, radii, sides, wind=0., ragged=False):
        path = list(map(V,path)); rings=[]; dist=0.; seam=rng.random()*2*pi
        lengths=[(b-a).length for a,b in zip(path,path[1:])]; vs=[]
        grain_phase=rng.random(); irregular=[rng.uniform(.89,1.1) for _ in range(sides)]
        for j,(p,r) in enumerate(zip(path,radii)):
            axis=(path[min(j+1,len(path)-1)]-path[max(j-1,0)]).normalized()
            if j==0:
                ref=V((1,0,0)) if abs(axis.x)<.8 else V((0,1,0))
                e=(ref-axis*ref.dot(axis)).normalized()
            else: e=(e-axis*e.dot(axis)).normalized()
            f=axis.cross(e); ring=[]
            if j: dist+=lengths[j-1]
            vs.append(grain_phase+dist/3.2)
            for k in range(sides):
                a=2*pi*k/sides+seam; q=p+r*irregular[k]*(cos(a)*e+sin(a)*f)
                if ragged and j==len(path)-1: q+=axis*(r*rng.uniform(-.7,1.5))
                q.z=max(-.35,q.z)
                ring.append(self.vert(q,(.49+.39*clip(q.z/2.4)+.045*cos(a),clip(1-q.z/1.35)*(.81+.17*cos(a)),wind*(j/(len(path)-1)) if q.z>.1 else 0)))
            rings.append(ring)
        for j in range(len(rings)-1):
            for k in range(sides):
                h=(k+1)%sides; u=k/sides; w=(k+1)/sides
                self.face((rings[j][k],rings[j][h],rings[j+1][h],rings[j+1][k]),[self.wood_uv(a,b) for a,b in ((u,vs[j]),(w,vs[j]),(w,vs[j+1]),(u,vs[j+1]))])
        for ring in (rings[0][::-1],rings[-1]):
            self.face(tuple(ring),[self.wood_uv(.5+.42*cos(k*2*pi/sides),.5+.1*sin(k*2*pi/sides)) for k in range(sides)])

    def spray(self, base, mid, tip, width, side, center, basewind=.4, roll=0.):
        # Bowed three-section card. UV overscan margin is painted inside each tile.
        side=side.normalized(); rows=[]; uv=[]
        for j,(p,w) in enumerate(zip((base,mid,tip),(.79,1.,.74))):
            row=[]
            for s in (-1,1):
                q=p+side*(s*width*w)+UP*(s*roll*w)
                n=(q-center).normalized()+UP*.86
                n.z=max(.20,n.z); n.normalize()
                ao=.58+.36*clip((q-center).length/(width*2.5))+.05*j/2
                row.append(self.vert(q,(ao,0,basewind+(1-basewind)*j/2),n))
            rows.append(row)
        u0=(self.tile%2)*.5; v0=(self.tile//2)*.5
        for j in range(2):
            self.face((rows[j][0],rows[j][1],rows[j+1][1],rows[j+1][0]),[(u0+.5*u,v0+.25*v) for u,v in ((0,j),(1,j),(1,j+1),(0,j+1))])

    def finish(self):
        me=bpy.data.meshes.new(self.name); me.from_pydata(self.pos,[],self.faces); me.update()
        obj=bpy.data.objects.new(self.name,me); bpy.context.collection.objects.link(obj); me.materials.append(self.mat)
        uv=me.uv_layers.new(name='AtlasUV'); uv.data.foreach_set('uv',[n for pair in self.uv for n in pair]); col=me.color_attributes.new(name='ForestMasks',type='FLOAT_COLOR',domain='POINT'); col.data.foreach_set('color',[v for c in self.rgb for v in c]); me.color_attributes.active_color=col
        for poly in me.polygons: poly.use_smooth=True
        if self.norm[0] is not None: me.normals_split_custom_set_from_vertices(self.norm)
        return obj

def roots(s,r):
    # Buttresses are fins with a convex shoulder, not five straight cylinders.
    for i in range(5):
        d=direction(i*2*pi/5+rng.uniform(-.22,.22)); side=UP.cross(d); reach=r*rng.uniform(2.5,3.7); bend=r*rng.uniform(-.55,.55)
        rows=[]
        for j,(length,w,top) in enumerate(((.19,.82,2.48),(.82,.61,1.25),(1.65,.42,.52),(reach/r,.10,-.04))):
            p=d*(length*r)+side*bend*(j/3)**1.5
            rows.append([s.vert(p+side*(lat*w*r)+UP*z,(.47+.19*j/3+.11*(lat==0),clip(.98-max(z,0)*.32),0)) for lat,z in ((-1,-.35),(-.72,top*r*.48),(0,top*r),(.72,top*r*.48),(1,-.35))]);
        for j in range(3):
            for k in range(4):
                s.face((rows[j][k],rows[j+1][k],rows[j+1][k+1],rows[j][k+1]),[s.wood_uv(x/4,y/3+.1) for x,y in ((k,j),(k,j+1),(k+1,j+1),(k+1,j))])

def cedar(bark,leaf):
    t=Surface('TreeCedar_Trunk',bark,0); l=Surface('TreeCedar_Leaves',leaf,0); roots(t,.72)
    def spine(z): return point(.014*z+.12*sin(z*.48),.095*sin(z*.56),z)
    t.tube([spine(z) for z in (-.35,.3,1.6,4.8,8.3,11.7,14.9)],[.85,.76,.55,.43,.32,.19,.028],9,wind=.8)
    for level,(z,r,n) in enumerate(((3.9,3.55,4),(5.95,3.65,5),(7.88,3.25,5),(9.65,2.7,4),(11.3,2.12,4),(12.65,1.52,4),(13.79,.96,3),(14.49,.48,3))):
        for k in range(n):
            a=k*2*pi/n+level*2.38+rng.uniform(-.22,.22); d=direction(a); s=UP.cross(d); radius=r*rng.uniform(.85,1.14); start=spine(z+rng.uniform(-.38,.38)); mid=start+d*radius*.49+UP*.28; end=start+d*radius+UP*(.20-radius*.23)+s*rng.uniform(-.28,.28)
            if level<3: t.tube((start,mid,end),(.13*(1-level*.13),.077,.014),4,wind=1.)
            center=mid-UP*.35
            for sign in (-1,1):
                b=start.lerp(mid,.64); m=mid.lerp(end,.32)+s*sign*.17*radius; e=end+s*sign*radius*.30-UP*.20*radius
                l.spray(b,m,e,radius*.33,s,center,.25,sign*.12*radius)
            l.spray(mid,end.lerp(mid,.34)+UP*.17,end+d*.22*radius-UP*.20*radius,radius*.28,s,center,.50,rng.uniform(-.24,.24))
    # Narrow upright terminal leader
    l.spray(spine(14.12),spine(14.92),spine(15.48),.32,direction(.54),spine(14.45),.65)
    t.finish(); l.finish()

def crown(l,center,r,n,birch):
    # Shoots radiate from overlapping but nonconcentric scaffold tips. A mix of
    # tip pitch and azimuth breaks the silhouette in front and side views.
    for j in range(n):
        a=j*2.39996+rng.uniform(-.48,.48); d=direction(a); side=UP.cross(d); outward=r*rng.uniform(.73,1.31); h=r*rng.uniform(.42,1.15)
        b=center+d*rng.uniform(-.23,.22)*r+UP*rng.uniform(-.27,.20)*r; m=b+d*outward*.60+UP*h*.87; e=b+d*outward+UP*(h*(.18 if birch and j%3 else 1.16)); w=r*rng.uniform(.49,.79)
        l.spray(b,m,e,w,side,center-UP*.18,.4,rng.uniform(-.6,.6)*w)

def hardwood(bark,leaf,birch):
    name='TreeBirch' if birch else 'TreeBroadleaf'; tile=2 if birch else 1
    t=Surface(name+'_Trunk',bark,tile); l=Surface(name+'_Leaves',leaf,tile); sc=.62 if birch else 1.; roots(t,.49*sc)
    fork=point(.30,-.13,3.65 if birch else 3.18)
    t.tube((point(0,0,-.35),point(.03,.02,.38),point(.19,-.13,1.72),fork),[sc*x for x in (.57,.48,.40,.33)],8)
    arms=4 if birch else 3
    for i in range(arms):
        a=.39+2*pi*i/arms; d=direction(a); s=UP.cross(d); lead=(i==0); start=fork-UP*(.72 if i==2 else .06); extent=(.56 if lead else 1.85)*( .72 if birch else 1.); elbow=start+d*extent*.58+UP*(1.43 if lead else .88); knuckle=elbow+d*extent*.66+s*.22+UP*(1.68 if lead else 1.1); tip=knuckle+d*(.52 if lead else .87)+UP*(1.49 if lead else 1.13)
        t.tube((start,elbow,knuckle,tip),[sc*x for x in (.32 if lead else .24,.245,.17,.082)],6,wind=.45)
        for j in range(3):
            theta=a+(j-1)*1.16+rng.uniform(-.27,.27); twig=direction(theta); p=knuckle.lerp(tip,(.1,.58,.95)[j]); run=(.48 if lead else .84)*rng.uniform(.78,1.14); lift=(1.36 if lead else 1.02)+.1*j; m=p+twig*run*.63+UP*lift*.42; e=m+twig*run*.46+UP*lift*.58
            t.tube((p,m,e),[sc*x for x in (.126,.073,.019)],4,wind=.92)
            crown(l,e-UP*.12,(.94 if birch else 1.41)*rng.uniform(.83,1.16),8 if birch else 11,birch)
    if not birch:
        # Compress only the canopy; preserve the buttress and fork proportions.
        for surface in (t,l):
            for p in surface.pos:
                if p.z>3.2: p.z=3.2+(p.z-3.2)*.93
            for n in surface.norm:
                if n is not None: n.z/=.93; n.normalize()
    t.finish(); l.finish()

def deadwood(bark):
    t=Surface('TreeDead_Trunk',bark,0); roots(t,.48); spine=[point(0,0,-.35),point(-.12,0,.4),point(.09,.13,2.05),point(.45,.14,3.45),point(.40,-.08,4.91),point(.91,-.34,6.06),point(1.01,-.28,6.77)]
    t.tube(spine,(.59,.50,.41,.34,.26,.19,.13),8,ragged=True)
    for i in range(6):
        d=direction(.43+i*2.39); s=UP.cross(d); b=spine[2+i%4]; m=b+d*(1.02-i*.065)+UP*.34; p=m+d*.64+s*.30+UP*(.69 if i%2 else .28); e=p+d*.19+UP*(.73 if i%2 else .46)
        t.tube((b,m,p,e),(.18,.14,.092,.034),5,wind=.9,ragged=True); t.tube((p,p+s*.48+d*.24+UP*.33,p+s*.68+UP*.79),(.068,.046,.016),3,wind=1.)
    t.finish()

def groundcover(bark,leaf):
    l=Surface('UnderstoryFern',leaf,3)
    for i in range(19):
        d=direction(i*2.4); s=UP.cross(d); r=rng.uniform(.66,1.10) if i<12 else rng.uniform(.23,.60); h=rng.uniform(.54,.78) if i<12 else rng.uniform(.85,1.04); b=d*.03; m=d*r*.41+UP*h*.91; e=d*r+UP*(h*.60 if i<12 else h)
        l.spray(b,m,e,rng.uniform(.095,.174),s,point(0,0,.17),0,rng.uniform(-.05,.05))
    l.finish(); t=Surface('FallenLog',bark,3); t.tube([point(-1.78,-.1,.42),point(-1.34,-.03,.44),point(-.46,.08,.4),point(.68,.04,.35),point(1.76,-.19,.30)],(.42,.45,.39,.34,.29),11,ragged=True)
    for x,y in ((-.92,.5),(.61,-.42)):
        t.tube((point(x,0,.48),point(x+.17,y*.55,.63),point(x+.28,y,.86)),(.15,.105,.07),5,ragged=True)
    t.finish()

def material(name,path,cutout=False):
    mat=bpy.data.materials.new(name); mat.use_nodes=True; tree=mat.node_tree; bs=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED'); tex=tree.nodes.new('ShaderNodeTexImage'); tex.image=bpy.data.images.load(str(path)); tex.image.alpha_mode='STRAIGHT'; tex.image.pack(); tree.links.new(tex.outputs['Color'],bs.inputs['Base Color']); bs.inputs['Roughness'].default_value=.94
    if cutout:
        compare=tree.nodes.new('ShaderNodeMath'); compare.operation='GREATER_THAN'; compare.inputs[1].default_value=.32; tree.links.new(tex.outputs['Alpha'],compare.inputs[0]); tree.links.new(compare.outputs[0],bs.inputs['Alpha']); mat.use_backface_culling=False
    return mat

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True); output=Path(__file__).resolve().parents[1]/'assets/models/forest_trees.glb'; output.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory() as tmp:
        barkfile,leaffile=make_atlases(Path(tmp)); bark=material('Forest • Bark',barkfile); leaf=material('Forest • Foliage',leaffile,True)
        cedar(bark,leaf); hardwood(bark,leaf,False); hardwood(bark,leaf,True); deadwood(bark); groundcover(bark,leaf)
        bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',export_yup=True,export_attributes=False,export_vertex_color='ACTIVE',export_all_vertex_colors=True,export_image_format='AUTO',export_animations=False)
    print('Forest library:',output)

if __name__=='__main__': build()