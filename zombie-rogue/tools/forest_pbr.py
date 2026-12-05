"""Native 2048 bark/foliage PBR atlases and glTF-ready materials.

    blender -b --python-exit-code 1 --python forest_pbr.py

This module owns texture authoring and material creation for the forest
library; mesh construction stays in build_forest_trees.py and keeps the UV
contract below unchanged.

ATLAS LAYOUT (2048 x 2048, exactly the old 4-strip / 4-quadrant contract,
only the resolution is native now, nothing is upsampled):

  bark atlas   four 512 x 2048 strips, U across, V along, tile order
               0 cedar | 1 broadleaf | 2 birch | 3 mossy fallen log
               Every strip tiles in both axes (wood_uv() never clamps V).

  leaf atlas   four 1024 x 1024 quadrants, spray rooted bottom-centre and
               reaching a tip at top-centre:
               (0,0) cedar  (1,0) broadleaf  (0,1) birch  (1,1) fern
               RGB is dilated past every silhouette, alpha is a cutout.

Images written per build (five, all 2048 x 2048):
  bark albedo (sRGB, opaque) | bark tangent normal (non-colour)
  bark ORM  (R ambient occlusion, G roughness, B metallic = 0)
  leaf albedo+alpha (sRGB, straight alpha, RGB bled)
  leaf tangent normal (non-colour, OpenGL +Y, blade dome and veins)

Only Blender-bundled numpy + stdlib are used, so this runs inside Blender 4.5
with no external image libraries and reproduces the same pixels every run.
"""

from pathlib import Path
import math
import struct
import zlib

import numpy as np

_ATLAS = 2048                 # final texture edge, native
_BARK_W = _ATLAS // 4         # 512 px per bark strip
_LEAF_Q = _ATLAS // 2         # 1024 px per leaf quadrant
_LEAF_SS = 2                  # leaf art is painted at 2048/tile then boxed down
_BARK_SEED = 0x8A17
_LEAF_SEED = 0x2F6C

BARK = 'Forest • Bark'
LEAF = 'Forest • Foliage'


# ---------------------------------------------------------------------------
# PNG out (no PIL): 8-bit RGB or RGBA, filter 0, one IDAT.
# ---------------------------------------------------------------------------
def _write_png(path, img):
    a = np.clip(np.asarray(img, np.float32) * 255.0 + 0.5, 0, 255).astype(np.uint8)
    a = np.ascontiguousarray(a)
    if a.ndim != 3 or a.shape[2] not in (3, 4):
        raise ValueError('expected (h, w, 3|4)')
    h, w, ch = a.shape
    color_type = 2 if ch == 3 else 6
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        rows += a[y].tobytes()

    def chunk(tag, data):
        return (struct.pack('>I', len(data)) + tag + data
                + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF))

    blob = (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, color_type, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(bytes(rows), 9))
            + chunk(b'IEND', b''))
    Path(path).write_bytes(blob)


def _down(a, k):
    """Box-filter downsample by integer k."""
    h, w = a.shape[:2]
    if a.ndim == 2:
        return a.reshape(h // k, k, w // k, k).mean((1, 3))
    return a.reshape(h // k, k, w // k, k, a.shape[2]).mean((1, 3))


# ---------------------------------------------------------------------------
# Scalar helpers. Anything that has to tile keeps its coordinates wrapped.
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
    """Periodic fractal value noise; cx/cy are feature cells across/across."""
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
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    nx = -gx * strength
    ny = -gy * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    lx, ly, lz = light
    ln = math.sqrt(lx * lx + ly * ly + lz * lz)
    return np.clip((nx * lx + ny * ly + lz) * inv / ln, 0.0, 1.0)


def _lit(hgt, strength=90.0, key=0.70, fill=0.34, amb=0.30):
    a = _relief(hgt, strength)
    b = _relief(hgt, strength * 0.55, light=(0.55, 0.30, 0.78))
    return amb + key * a + fill * b


def _dab(img, cx, cy, rx, ry, ang, col, strength=1.0):
    """Soft elliptical dab with wrapping, for lenticels / lichen / knots."""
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


def _normal_map(hgt, strength=10.0, wrap=True):
    """Tangent-space normal map (OpenGL +Y) from a height field, 0..1 encoded."""
    if wrap:
        gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
        gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    else:
        gx = np.gradient(hgt.astype(np.float32), axis=1)
        gy = np.gradient(hgt.astype(np.float32), axis=0)
    nx = -gx * strength
    ny = gy * strength
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + 1.0)
    out = np.empty(hgt.shape + (3,), np.float32)
    out[..., 0] = nx * inv * 0.5 + 0.5
    out[..., 1] = ny * inv * 0.5 + 0.5
    out[..., 2] = inv * 0.5 + 0.5
    return out


def _groove(field, wid):
    """Fissure profile: depth 1 at the centre line, a raised lip just outside."""
    d = np.abs(field - 0.5) / np.maximum(wid, 1e-4)
    depth = np.clip(1.0 - d, 0.0, 1.0) ** 1.35
    lip = np.exp(-((d - 1.30) / 0.34) ** 2) * 0.32
    return depth, lip


# ---------------------------------------------------------------------------
# Compose canvases (premultiplied, so overlapping art and AA never fringe).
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


class _HeightCanvas:
    """Parallel coverage-composited height field used to bake leaf normals."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.hgt = np.zeros((h, w), np.float32)

    def blend(self, x0, y0, cov, val):
        ph, pw = cov.shape
        X0, Y0 = max(0, x0), max(0, y0)
        X1, Y1 = min(self.w, x0 + pw), min(self.h, y0 + ph)
        if X1 <= X0 or Y1 <= Y0:
            return
        sy, sx = slice(Y0 - y0, Y1 - y0), slice(X0 - x0, X1 - x0)
        c = cov[sy, sx]
        q = val[sy, sx] if isinstance(val, np.ndarray) else val
        d = self.hgt[Y0:Y1, X0:X1]
        d *= (1.0 - c)
        d += np.asarray(q, np.float32) * c


# ---------------------------------------------------------------------------
# Bark: one painter per strip, each returning albedo + height + roughness + AO.
# Detail is resolved at 2048 (strip pixels 512 x 2048), never resized up.
# ---------------------------------------------------------------------------
def _bark_finish(alb, hgt, depth, grain, rgh):
    ao = 0.40 + 0.60 * _sstep(hgt, 0.0, 0.70)
    alb = alb * (0.70 + 0.30 * ao)[..., None]
    alb = alb * (0.86 + 0.22 * _lit(hgt, 34.0, amb=0.55, key=0.32, fill=0.13))[..., None]
    alb = np.clip(alb, 0.0, 1.0)
    rgh = np.clip(rgh + 0.10 * (grain - 0.5), 0.42, 1.0)
    return dict(alb=alb, h=hgt, rgh=rgh, ao=ao)


def _bark_cedar(rng, w, h):
    """Deeply furrowed cedar: long fissures, stringy fibre, flaking ridges."""
    warp = _fbm(rng, (h, w), 2.2, 1.2, oct=3, gain=0.55)
    base = _fbm(rng, (h, w), 4.2, 0.85, oct=4, gain=0.58)
    warp2 = _fbm(rng, (h, w), 1.5, 2.4, oct=2)
    base = _p01(_warp(base, (warp - 0.5) * w * 0.16, (warp2 - 0.5) * h * 0.026))
    wid = 0.048 + 0.076 * _fbm(rng, (h, w), 1.9, 0.9, oct=3)
    depth, lip = _groove(base, wid)

    # a second, offset set of fissures splits the ridges into short plates
    fine = _p01(_fbm(rng, (h, w), 8.0, 1.2, oct=3, gain=0.55))
    d2, l2 = _groove(fine, 0.036)
    d2 *= _sstep(_fbm(rng, (h, w), 2.2, 2.6, oct=2), 0.42, 0.66)
    depth = np.maximum(depth, d2 * 0.62)
    lip = np.maximum(lip, l2 * 0.55)

    # short cross-checks, broken up so they never read as a texture seam
    chk = 1.0 - _sstep(np.abs(_fbm(rng, (h, w), 3.0, 26.0, oct=2) - 0.5), 0.0, 0.016)
    chk *= _sstep(_fbm(rng, (h, w), 2.4, 2.4, oct=2), 0.50, 0.74)

    strand_f = _fbm(rng, (h, w), 150.0, 14.0, oct=3, gain=0.60)
    strand = 1.0 - np.abs(2.0 * strand_f - 1.0)
    micro = _fbm(rng, (h, w), 320.0, 90.0, oct=2)
    plate = _p01(_fbm(rng, (h, w), 2.2, 3.4, oct=4, gain=0.58))

    hgt = (0.52 + 0.30 * plate + 0.13 * (strand - 0.5) + 0.05 * (micro - 0.5)
           + 0.22 * lip - 0.92 * depth * (0.82 + 0.34 * strand)
           - 0.06 * chk * (1.0 - depth))
    hgt = np.clip(hgt, 0.0, 1.0)

    dark = (0.038, 0.028, 0.022)
    deep = (0.086, 0.064, 0.048)
    mid = (0.186, 0.136, 0.096)
    light = (0.302, 0.228, 0.160)
    hi = (0.412, 0.330, 0.244)
    ash = (0.318, 0.306, 0.288)

    alb = _mix(deep, mid, plate)
    alb = _mix(alb, light, _sstep(hgt, 0.40, 0.90))
    alb = _mix(alb, hi, np.clip((strand - 0.56) * 2.4, 0, 1) * 0.34)
    alb = _mix(alb, dark, np.clip(depth * 1.05, 0.0, 1.0))
    alb = _mix(alb, ash, _sstep(_fbm(rng, (h, w), 1.7, 2.2, oct=3), 0.62, 0.94) * 0.20)
    alb = _mix(alb, np.asarray(light) * 1.08, lip * 0.30)
    # bleached fibre inside the fissures instead of flat black
    alb = _mix(alb, np.asarray(mid) * 0.90,
               np.clip((strand - 0.50) * 2.2, 0, 1) * depth * 0.50)
    alb = alb * (0.90 + 0.18 * _p01(micro, 1, 99))[..., None]

    rgh = 0.70 + 0.20 * depth + 0.10 * (micro - 0.5) - 0.05 * plate + 0.04 * chk
    return _bark_finish(alb, hgt, depth, micro, rgh)


def _bark_broadleaf(rng, w, h):
    """Broadleaf: grey-brown blocky plates, vertical furrows, lichen crust."""
    warp = _fbm(rng, (h, w), 2.6, 1.0, oct=3, gain=0.55)
    v1 = _fbm(rng, (h, w), 3.6, 0.90, oct=4, gain=0.58)
    warp2 = _fbm(rng, (h, w), 1.2, 2.8, oct=3)
    v1 = _p01(_warp(v1, (warp2 - 0.5) * w * 0.16, (warp - 0.5) * h * 0.038))
    widv = 0.070 + 0.080 * _fbm(rng, (h, w), 2.0, 1.4, oct=3)
    depth_v, lip_v = _groove(v1, widv)

    # horizontal checks crack the plates into blocks, but only in patches so
    # they never close into a single contour line
    d2, lip2 = _groove(_fbm(rng, (h, w), 1.8, 7.0, oct=2), 0.034)
    d2 *= _sstep(_fbm(rng, (h, w), 2.0, 2.0, oct=2), 0.40, 0.64)
    lip2 *= d2 > 0.0

    plate = _p01(_fbm(rng, (h, w), 3.0, 5.0, oct=4, gain=0.58))
    fibre_f = _fbm(rng, (h, w), 160.0, 55.0, oct=3, gain=0.60)
    fibre = 1.0 - np.abs(2.0 * fibre_f - 1.0)
    grit = _fbm(rng, (h, w), 300.0, 240.0, oct=2)

    depth = np.maximum(depth_v, d2 * 0.78)
    lip = np.maximum(lip_v, lip2 * 0.55)
    hgt = (0.48 + 0.32 * plate + 0.14 * (fibre - 0.5) + 0.06 * (grit - 0.5)
           + 0.18 * lip - 0.82 * depth * (0.80 + 0.32 * fibre))
    hgt = np.clip(hgt, 0.0, 1.0)

    dark = (0.076, 0.072, 0.064)
    deep = (0.144, 0.136, 0.120)
    mid = (0.272, 0.254, 0.218)
    light = (0.408, 0.382, 0.326)
    hi = (0.512, 0.482, 0.418)

    alb = _mix(deep, mid, plate)
    alb = _mix(alb, light, _sstep(hgt, 0.38, 0.90))
    alb = _mix(alb, hi, np.clip((grit - 0.58) * 2.4, 0, 1) * 0.26)
    alb = _mix(alb, dark, np.clip(depth * 0.95, 0.0, 1.0))
    # bleached fibre strands on the plate shoulders, never a closed contour
    alb = _mix(alb, np.asarray(light) * 1.06,
               np.clip((fibre - 0.58) * 2.2, 0, 1) * (1.0 - depth) * 0.34)
    alb = _mix(alb, deep, np.clip((0.30 - fibre) * 2.0, 0, 1) * (1.0 - depth) * 0.28)
    alb = _mix(alb, np.asarray(light) * 1.05, lip * 0.28)
    alb = alb * (0.90 + 0.18 * _p01(_fbm(rng, (h, w), 1.5, 2.0, oct=3), 1, 99))[..., None]

    rgh = 0.72 + 0.18 * depth + 0.07 * (grit - 0.5) + 0.04 * (1.0 - fibre)
    out = _bark_finish(alb, hgt, depth, grit, rgh)
    out['alb'] = out['alb'].copy()

    # lichen: clustered pale-sage rosettes on the plates, fine crumbly edges
    for _ in range(30):
        cx, cy = int(rng.integers(0, w)), int(rng.integers(0, h))
        tone = (0.560, 0.600, 0.482) if rng.random() < 0.6 else (0.470, 0.500, 0.392)
        for _ in range(int(rng.integers(6, 14))):
            x = cx + int(rng.normal(0, 9.0))
            y = cy + int(rng.normal(0, 11.0))
            r = rng.uniform(2.0, 6.0)
            _dab(out['alb'], x, y, r, r * rng.uniform(0.7, 1.2),
                 rng.uniform(0, 3.14), tone, rng.uniform(0.14, 0.30))
    return out


def _bark_birch(rng, w, h):
    """Papery birch: pale plates, torn peel, clustered lenticels, black knots."""
    n_b = _fbm(rng, (h, w), 2.6, 2.6, oct=4, gain=0.55)
    n_f = _fbm(rng, (h, w), 90.0, 120.0, oct=3)
    pale = (0.856, 0.836, 0.792)
    warm = (0.792, 0.756, 0.702)
    cool = (0.812, 0.812, 0.788)

    alb = _mix(pale, cool, _sstep(n_b, 0.34, 0.84))
    alb = _mix(alb, warm, _sstep(n_b, 0.58, 0.96) * 0.50)
    alb = alb * (0.930 + 0.055 * n_f)[..., None]
    alb = alb * (0.975 + 0.045 * _fbm(rng, (h, w), 120.0, 2.0, oct=3))[..., None]

    # papery peel: pale flakes with a shadowed lower lip, torn at the ends
    for _ in range(70):
        x = int(rng.integers(0, w))
        y = int(rng.integers(0, h))
        rl = rng.uniform(0.05, 0.22) * w
        rt = rng.uniform(0.005, 0.014) * w
        a = rng.uniform(-0.05, 0.05)
        _dab(alb, x, y, rl, rt, a, (0.916, 0.906, 0.878), 0.44)
        _dab(alb, x, y + int(rt + 1.0), rl * 0.92, rt * 0.55, a,
             (0.540, 0.524, 0.494), 0.42)
        # torn white highlight along the lifted top edge, broken
        if rng.random() < 0.7:
            _dab(alb, x, y - int(rt * 0.8), rl * rng.uniform(0.3, 0.6),
                 rt * 0.35, a, (0.960, 0.954, 0.930), 0.36)

    stain = _sstep(_fbm(rng, (h, w), 1.3, 1.5, oct=3), 0.54, 0.90)
    alb = _mix(alb, (0.596, 0.622, 0.560), stain * 0.30)
    alb = _mix(alb, (0.788, 0.714, 0.650),
               _sstep(_fbm(rng, (h, w), 2.0, 1.0, oct=2), 0.68, 0.92) * 0.28)

    # lenticels: horizontal dashes grouped along the trunk
    for _ in range(34):
        cx, cy = int(rng.integers(0, w)), int(rng.integers(0, h))
        for _ in range(int(rng.integers(5, 18))):
            x = cx + int(rng.normal(0, 15.0))
            y = cy + int(rng.normal(0, 16.0))
            rl = rng.uniform(0.010, 0.042) * w
            rt = rng.uniform(0.0030, 0.0068) * w
            tone = rng.uniform(0.10, 0.22)
            _dab(alb, x, y, rl, rt, rng.uniform(-0.08, 0.08),
                 (tone, tone * 0.94, tone * 0.86), rng.uniform(0.50, 0.88))
            if rng.random() < 0.5:
                _dab(alb, x, y + int(rt + 1.0), rl * 0.78, rt * 0.5, 0.0,
                     (0.930, 0.920, 0.894), 0.38)

    # black knots: ragged dark scars with a torn pale rim, not clean ellipses
    for _ in range(6):
        x, y = int(rng.integers(0, w)), int(rng.integers(0, h))
        rr = rng.uniform(0.024, 0.050) * w
        ang = rng.uniform(-0.10, 0.10)
        _dab(alb, x, y, rr * 1.40, rr * 1.00, ang, (0.858, 0.842, 0.808), 0.40)
        for _ in range(9):
            ox = int(rng.normal(0, rr * 0.42))
            oy = int(rng.normal(0, rr * 0.30))
            _dab(alb, x + ox, y + oy, rr * rng.uniform(0.35, 0.72),
                 rr * rng.uniform(0.24, 0.48), ang + rng.uniform(-0.3, 0.3),
                 (0.088, 0.076, 0.068), rng.uniform(0.55, 0.9))
        _dab(alb, x, y, rr * 0.42, rr * 0.26, ang, (0.042, 0.036, 0.032), 0.75)

    hgt = 0.62 + 0.16 * (n_b - 0.5) + 0.07 * (n_f - 0.5)
    hgt = np.clip(hgt, 0.0, 1.0)
    # peel and knots carry real relief; the plates stay calm
    rgh = 0.60 + 0.10 * (n_f - 0.5) + 0.10 * _sstep(_fbm(rng, (h, w), 3.0, 3.0, oct=2), 0.5, 0.8)
    out = _bark_finish(alb, hgt, np.zeros_like(hgt), n_f, rgh)
    return out


def _bark_log(rng, w, h):
    """Mossy fallen log: deep rot furrows, moss cushions on the raised tops."""
    warp = _fbm(rng, (h, w), 3.0, 1.1, oct=3, gain=0.55)
    v1 = _fbm(rng, (h, w), 4.0, 0.95, oct=4, gain=0.55)
    warp2 = _fbm(rng, (h, w), 1.2, 3.0, oct=3)
    v1 = _p01(_warp(v1, (warp2 - 0.5) * w * 0.17, (warp - 0.5) * h * 0.055))
    wid = 0.070 + 0.085 * _fbm(rng, (h, w), 2.2, 1.6, oct=3)
    depth_v, lip_v = _groove(v1, wid)
    d2, lip2 = _groove(_fbm(rng, (h, w), 2.0, 6.0, oct=2), 0.034)
    d2 *= _sstep(_fbm(rng, (h, w), 2.2, 2.2, oct=2), 0.40, 0.66)
    lip2 *= d2 > 0.0

    rot_f = _fbm(rng, (h, w), 140.0, 70.0, oct=3, gain=0.58)
    fibre = 1.0 - np.abs(2.0 * rot_f - 1.0)
    plate = _p01(_fbm(rng, (h, w), 2.8, 4.6, oct=4, gain=0.56))
    rot = _fbm(rng, (h, w), 200.0, 150.0, oct=2)

    depth = np.maximum(depth_v, d2 * 0.70) * (0.76 + 0.46 * (fibre - 0.5))
    depth = np.clip(depth, 0.0, 1.0)
    lip = np.maximum(lip_v, lip2 * 0.6)
    hgt = (0.44 + 0.36 * plate + 0.13 * (fibre - 0.5) + 0.18 * lip
           - 0.82 * depth)
    hgt = np.clip(hgt, 0.0, 1.0)

    dark = (0.078, 0.062, 0.046)
    deep = (0.136, 0.106, 0.078)
    mid = (0.252, 0.204, 0.148)
    light = (0.372, 0.318, 0.238)
    hi = (0.468, 0.404, 0.310)

    alb = _mix(deep, mid, plate)
    alb = _mix(alb, light, _sstep(hgt, 0.34, 0.86))
    alb = _mix(alb, hi, np.clip((fibre - 0.55) * 2.2, 0, 1) * 0.26)
    alb = _mix(alb, dark, np.clip(depth * 0.82, 0.0, 1.0))
    alb = _mix(alb, np.asarray(light) * 1.04, lip * 0.24)
    alb = alb * (0.89 + 0.20 * _p01(rot, 1, 99))[..., None]

    rgh = 0.78 + 0.14 * depth + 0.06 * (rot - 0.5)

    # moss: clumpy cushions, brightest on the raised tops, thinning in cracks
    m1 = _fbm(rng, (h, w), 2.2, 2.2, oct=4, gain=0.55)
    m2 = _fbm(rng, (h, w), 26.0, 30.0, oct=3, gain=0.5)
    m3 = _fbm(rng, (h, w), 110.0, 130.0, oct=2, gain=0.5)
    field = m1 * 0.62 + hgt * 0.30 + (m2 - 0.5) * 0.26
    lo, hiq = np.percentile(field, (24.0, 50.0))
    mask = _sstep(field, lo, hiq)
    mask = mask * (0.30 + 0.70 * _sstep(m3, 0.12, 0.88))
    mask = mask * (1.0 - 0.60 * np.clip(depth, 0.0, 1.0))

    moss_d = (0.056, 0.098, 0.036)
    moss_m = (0.144, 0.232, 0.074)
    moss_l = (0.286, 0.400, 0.136)
    moss_h = (0.408, 0.524, 0.196)
    moss = _mix(moss_d, moss_m, np.clip(hgt * 1.7 - 0.24, 0, 1))
    moss = _mix(moss, moss_l, np.clip((m2 - 0.50) * 2.3, 0, 1) * 0.74)
    moss = _mix(moss, moss_h, np.clip((m3 - 0.58) * 2.8, 0, 1) * 0.60)
    bump = _relief(np.clip(0.18 * hgt + 0.82 * m3, 0, 1), 40.0)
    moss = moss * (0.54 + 0.92 * bump)[..., None]
    out = _mix(alb, moss, np.clip(mask, 0.0, 1.0) * 0.96)

    # moss shoots push the height field up; wood crumbles down under them
    cushion = np.clip(mask, 0, 1) * (0.10 + 0.13 * m3)
    hgt = np.clip(hgt * (1.0 - 0.45 * mask) + cushion + 0.05 * mask * (m2 - 0.5), 0.0, 1.0)
    rgh = rgh * (1.0 - mask) + (rgh * 0.25 + 0.74) * mask

    # rot pockets and exposed pale wood where the bark has fallen away
    for _ in range(18):
        x, y = int(rng.integers(0, w)), int(rng.integers(0, h))
        if mask[y, x] > 0.35:
            continue
        rr = rng.uniform(0.010, 0.026) * w
        _dab(out, x, y, rr * rng.uniform(0.8, 1.6), rr * rng.uniform(0.5, 1.0),
             rng.uniform(-0.4, 0.4), (0.395, 0.352, 0.278), rng.uniform(0.18, 0.34))

    # lichen crusts on the exposed wood only
    for _ in range(40):
        x, y = int(rng.integers(0, w)), int(rng.integers(0, h))
        if mask[y, x] > 0.30:
            continue
        r = rng.uniform(0.010, 0.028) * w
        col = (0.610, 0.632, 0.524) if rng.random() < 0.5 else (0.560, 0.396, 0.212)
        _dab(out, x, y, r * rng.uniform(0.6, 1.0), r, rng.uniform(0, 3.14),
             col, rng.uniform(0.18, 0.42))

    out = np.clip(out, 0.0, 1.0)
    ao = 0.38 + 0.62 * _sstep(hgt, 0.0, 0.72)
    out = out * (0.72 + 0.28 * ao)[..., None]
    out = out * (0.86 + 0.22 * _lit(hgt, 34.0, amb=0.55, key=0.32, fill=0.13))[..., None]
    return dict(alb=np.clip(out, 0.0, 1.0), h=hgt, rgh=np.clip(rgh, 0.42, 1.0), ao=ao)


def _bark_atlas():
    w, h = _BARK_W, _ATLAS
    alb = np.zeros((h, w * 4, 3), np.float32)
    nrm = np.zeros((h, w * 4, 3), np.float32)
    rgh = np.ones((h, w * 4), np.float32)
    ao = np.ones((h, w * 4), np.float32)
    for i, fn in enumerate((_bark_cedar, _bark_broadleaf, _bark_birch, _bark_log)):
        rng = np.random.default_rng(_BARK_SEED + 7919 * i)
        strip = fn(rng, w, h)
        sl = slice(i * w, (i + 1) * w)
        alb[:, sl] = strip['alb']
        # each strip wraps into itself, never into its neighbour
        nrm[:, sl] = _normal_map(strip['h'], strength=11.0, wrap=True)
        rgh[:, sl] = strip['rgh']
        ao[:, sl] = strip['ao']
    return alb, nrm, rgh, ao


# ---------------------------------------------------------------------------
# Leaf painting. A blade is a width profile along a directed axis, cut by teeth
# or lobes, veined in the same local frame. One routine covers needles, ovate
# broadleaves, deltoid birch leaves and fern pinnae; a parallel height canvas
# records dome + veins for the normal map.
# ---------------------------------------------------------------------------
def _profile(t, a=0.44, b=0.66):
    s = np.clip(t, 0.0, 1.0)
    m = (a / (a + b)) ** a * (b / (a + b)) ** b
    return np.power(s, a) * np.power(1.0 - s, b) / m


def _grain_at(g, X, Y):
    h, w = g.shape
    return g[np.clip(Y, 0, h - 1).astype(np.int32), np.clip(X, 0, w - 1).astype(np.int32)]


def _paint_leaf(cv, hcv, grain, rng, base, ang, length, width, pal,
                pshape=(0.44, 0.66), teeth=0.0, tteeth=11.0,
                teeth2=0.0, tteeth2=29.0, lobes=0.0, bands=9.0,
                veins=7, gloss=0.45, curl=0.0, rim=0.22, shadow=0.0,
                droop=0.0, fold=0.22, vein_px=2.4):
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

    s = np.clip(lt / np.maximum(hw, 1e-4), -1.0, 1.0)
    ls = -(vx * 0.55 + vy * 0.80)
    col = _mix(pal['base'], pal['tip'], np.power(tc, 0.85))
    shade = 0.88 + fold * s * ls - 0.14 * np.power(s, 2.0)
    col = col * shade[..., None]
    col = col * (0.90 + 0.19 * _grain_at(grain, X, Y))[..., None]
    col = col * (1.0 - rim * np.clip((np.abs(s) - 0.84) / 0.16, 0.0, 1.0))[..., None]
    glo = gloss * np.exp(-((s - 0.42 * ls) / 0.34) ** 2) * np.clip(1.15 - 0.85 * tc, 0.0, 1.0)
    col = col + pal['hi'][None, None, :] * glo[..., None] * 0.24

    # midrib + lateral veins; width is in final texels so detail survives 2048
    vein = np.clip(1.0 - np.abs(lt) / (vein_px * 0.62 + 0.5), 0.0, 1.0)
    vein *= np.clip((tc - 0.02) / 0.08, 0.0, 1.0)
    if veins:
        for i in range(veins):
            sp = 0.10 + 0.80 * (i + 0.5) / veins
            a0 = sp * length
            a1 = min(length, a0 + 0.34 * length)
            hws = 0.5 * width * float(_profile(sp, *pshape)) * 0.94
            for sgn in (-1.0, 1.0):
                ex = sgn * hws
                ey = a1 - a0
                px = lt
                py = al - a0
                tt = np.clip((px * ex + py * ey) / (ex * ex + ey * ey + 1e-6), 0.0, 1.0)
                dd = np.hypot(px - ex * tt, py - ey * tt)
                vein = np.maximum(vein, np.clip(1.0 - dd / vein_px, 0.0, 1.0))
    col = _mix(col, pal['vein'], np.clip(vein * 0.52, 0.0, 1.0))

    # blade height: cupped dome + raised vascular ridges, thinning to the tip
    hcol = (0.50 + 0.30 * (1.0 - s * s) + 0.06 * (1.0 - tc)
            + 0.10 * vein * np.clip(1.1 - tc, 0.3, 1.0)
            + 0.02 * (_grain_at(grain, X, Y) - 0.5))
    if shadow > 0.0:
        cv.shadow(x0, y0, cov, shadow)
    cv.blend(x0, y0, cov, col)
    hcv.blend(x0, y0, cov, hcol)


def _paint_stem(cv, hcv, pts, widths, col, hi=None):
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
        q = _mix(q, np.asarray(hi, np.float32), core * 0.52)
    cv.blend(x0, y0, cov, q)
    # cylindrical stem relief so the normal map picks up the woody axis
    hcv.blend(x0, y0, cov, 0.60 + 0.16 * np.clip(1.0 - bestd / np.maximum(bw, 1e-3), 0, 1))


def _quadratic(p0, p1, p2, n=10):
    out = []
    for i in range(n + 1):
        s = i / n
        out.append(((1 - s) ** 2 * p0[0] + 2 * (1 - s) * s * p1[0] + s * s * p2[0],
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
    i = min(len(pts) - 2, max(0, int(s * (len(pts) - 1))))
    f = s * (len(pts) - 1) - i
    p = (pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
         pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f)
    ex = pts[i + 1][0] - pts[i][0]
    ey = pts[i + 1][1] - pts[i][1]
    nrm = math.hypot(ex, ey) + 1e-9
    return p, (ex / nrm, ey / nrm)


_CEDAR = dict(base=(0.052, 0.100, 0.062), tip=(0.168, 0.272, 0.126),
              vein=(0.286, 0.414, 0.202), hi=(0.470, 0.590, 0.300))
_BROAD = dict(base=(0.086, 0.164, 0.068), tip=(0.288, 0.420, 0.150),
              vein=(0.520, 0.590, 0.270), hi=(0.640, 0.740, 0.380))
_BIRCH = dict(base=(0.146, 0.228, 0.072), tip=(0.436, 0.552, 0.204),
              vein=(0.660, 0.700, 0.340), hi=(0.790, 0.845, 0.470))
_FERN = dict(base=(0.064, 0.166, 0.076), tip=(0.228, 0.388, 0.172),
             vein=(0.420, 0.560, 0.260), hi=(0.560, 0.700, 0.340))
_STEM = (0.164, 0.142, 0.080)
_STEM_HI = (0.328, 0.298, 0.164)


def _needle(cv, hcv, grain, rng, base, ang, length, pal, curl=0.10, vein_px=1.8):
    _paint_leaf(cv, hcv, grain, rng, base, ang, length, length * 0.17, pal,
                pshape=(0.52, 0.58), veins=0, gloss=0.55, curl=curl,
                rim=0.26, fold=0.30, vein_px=vein_px)


def _art_cedar(n, seed):
    """Cedar: ramified woody branchlet carrying needle ranks, not a fern frond."""
    rng = np.random.default_rng(seed)
    cv = _Canvas(n, n)
    hcv = _HeightCanvas(n, n)
    grain = _fbm(rng, (n, n), 9.0, 9.0, oct=4)

    root = (n * 0.5, n * 0.970)
    tip = (n * 0.5 + rng.uniform(-0.008, 0.008) * n, n * 0.040)
    spine = _spine(root, tip, bow=n * 0.008, n=18)
    _paint_stem(cv, hcv, spine,
                [n * 0.0088 * (1 - 0.78 * i / 18) for i in range(19)],
                _STEM, _STEM_HI)

    def needle_run(p0, ang, reach, scale, ranks=13):
        """Two ranks of needles along one woody shoot, with a few sub-branchlets."""
        ux, uy = math.sin(ang), -math.cos(ang)
        end = (p0[0] + ux * reach, p0[1] + uy * reach)
        mid = (p0[0] + ux * reach * 0.55 + math.cos(ang) * reach * 0.08,
               p0[1] + uy * reach * 0.55 - math.sin(ang) * reach * 0.08)
        shoot = _quadratic(p0, mid, end, 9)
        _paint_stem(cv, hcv, shoot,
                    [n * 0.0044 * (1 - 0.68 * j / 9) for j in range(10)],
                    _STEM, _STEM_HI)
        for j in range(ranks):
            u = 0.05 + 0.93 * j / (ranks - 1)
            q, tan = _along(shoot, u)
            tl = math.atan2(tan[0], -tan[1])
            sgn = 1.0 if j % 2 else -1.0
            spread = math.radians(rng.uniform(46.0, 68.0)) * sgn
            nl = n * scale * (0.052 + 0.020 * (1.0 - u)) * rng.uniform(0.88, 1.12)
            _needle(cv, hcv, grain, rng, q, tl + spread, nl, _CEDAR,
                    curl=rng.uniform(0.12, 0.24) * sgn)
            if rng.random() < 0.7:
                _needle(cv, hcv, grain, rng, q, tl - spread * 0.55,
                        nl * 0.78, _CEDAR, curl=-rng.uniform(0.08, 0.18) * sgn)
        # short side spurs, so the branchlet is ramified and not a flat comb
        for u, sgn in ((0.34, -1.0), (0.62, 1.0)):
            q, tan = _along(shoot, u)
            tl = math.atan2(tan[0], -tan[1])
            for k in range(4):
                _needle(cv, hcv, grain, rng, q,
                        tl + sgn * math.radians(rng.uniform(70.0, 96.0)),
                        n * scale * rng.uniform(0.035, 0.055), _CEDAR,
                        curl=rng.uniform(-0.2, 0.2))

    levels = 9
    for k in range(levels):
        s = 0.055 + 0.875 * k / (levels - 1)
        p, _ = _along(spine, s)
        side = -1.0 if k % 2 == 0 else 1.0
        shape = math.sin(math.pi * (0.16 + 0.80 * s)) ** 0.65
        reach = n * (0.115 + 0.195 * shape) * rng.uniform(0.94, 1.06)
        ang = side * math.radians(60.0 + 16.0 * (0.5 - s) + rng.uniform(-4, 4))
        needle_run(p, ang, reach, 1.0, ranks=12)
        if k >= 2 and k <= 6:
            # second-order shoot off the same node: ramified cluster
            needle_run(p, ang * 0.62 + side * math.radians(10.0),
                       reach * 0.62, 0.85, ranks=7)

    # needles hugging the main axis fill the spine
    for j in range(22):
        s = 0.06 + 0.90 * j / 21
        q, tan = _along(spine, s)
        tl = math.atan2(tan[0], -tan[1])
        sgn = 1.0 if j % 2 else -1.0
        _needle(cv, hcv, grain, rng, q,
                tl + sgn * math.radians(rng.uniform(58.0, 84.0)),
                n * 0.042 * rng.uniform(0.8, 1.1), _CEDAR,
                curl=rng.uniform(0.08, 0.2) * sgn)

    # terminal tuft fans sideways/back so nothing is clipped at the tile tip
    for k in range(10):
        a = math.radians(-102 + 204 * k / 9 + rng.uniform(-6, 6))
        _needle(cv, hcv, grain, rng, (tip[0], tip[1] + n * 0.012), a,
                n * rng.uniform(0.040, 0.058), _CEDAR, curl=rng.uniform(-0.2, 0.2))
    return cv.result(), hcv.hgt


def _art_broad(n, seed):
    """Broadleaf: ramified twig of small serrated ovate leaves (not a frond)."""
    rng = np.random.default_rng(seed)
    cv = _Canvas(n, n)
    hcv = _HeightCanvas(n, n)
    grain = _fbm(rng, (n, n), 10.0, 10.0, oct=4)

    root = (n * 0.5, n * 0.972)
    tip = (n * 0.5 + n * 0.010, n * 0.045)
    spine = _spine(root, tip, bow=n * 0.016, n=16)
    _paint_stem(cv, hcv, spine,
                [n * 0.0110 * (1 - 0.72 * i / 16) for i in range(17)],
                _STEM, _STEM_HI)

    def leaf(p, ang, L, back=False):
        L *= 1.34
        pet = L * 0.11
        px = p[0] + math.sin(ang) * pet
        py = p[1] - math.cos(ang) * pet
        if back:
            _paint_leaf(cv, hcv, grain, rng, (px, py), ang, L * 0.94, L * 0.52,
                        dict(base=(0.066, 0.120, 0.054), tip=(0.160, 0.238, 0.094),
                             vein=(0.300, 0.360, 0.170), hi=(0.360, 0.440, 0.220)),
                        pshape=(0.46, 0.92), teeth=0.09, tteeth=13, teeth2=0.04,
                        tteeth2=31, veins=5, gloss=0.26, curl=0.03,
                        droop=0.12, rim=0.18, shadow=0.0, vein_px=n / 512.0 * 1.4)
            return
        _paint_stem(cv, hcv, [(p[0], p[1]), (px, py)], [L * 0.020, L * 0.013],
                    _STEM, _STEM_HI)
        _paint_leaf(cv, hcv, grain, rng, (px, py), ang, L, L * 0.54, _BROAD,
                    pshape=(0.44, 0.96), teeth=0.11, tteeth=15,
                    teeth2=0.05, tteeth2=34, veins=7, gloss=0.46,
                    curl=rng.uniform(-0.09, 0.09),
                    droop=0.07 * rng.uniform(0.4, 1.0), rim=0.20,
                    shadow=0.20, vein_px=n / 512.0 * 1.7)

    # two pale-backed leaves behind the cluster for depth
    for s, sd, LL in ((0.28, -1.0, 0.115), (0.46, 1.0, 0.105)):
        p, _ = _along(spine, s)
        leaf(p, sd * math.radians(78.0), n * LL, back=True)

    # ramified woody frame: two side branches, each with its own leaf run
    branches = ((.11,-1,.37,.16),(.18,1,.35,.24),(.31,-1,.33,.23),
                (.39,1,.37,.19),(.53,-1,.34,.18),(.60,1,.30,.20),
                (.71,-1,.22,.14),(.77,1,.19,.11))
    for s0, sd, reach, rise in branches:
        p0, _ = _along(spine, s0)
        tw = _quadratic(p0,
                        (p0[0] + sd * n * reach * 0.55, p0[1] - n * rise * 0.55),
                        (p0[0] + sd * n * reach, p0[1] - n * rise), 7)
        _paint_stem(cv, hcv, tw,
                    [n * 0.0068 * (1 - 0.62 * j / 7) for j in range(8)],
                    _STEM, _STEM_HI)
        for j in range(4):
            u = 0.30 + 0.50 * j / 3
            q, tan = _along(tw, u)
            tl = math.atan2(tan[0], -tan[1])
            side = 1.0 if j % 2 == 0 else -1.0
            leaf(q, tl + side * math.radians(rng.uniform(46.0, 70.0)),
                 n * rng.uniform(0.088, 0.118))
        # terminal leaf on each branch, same scale family
        q = tw[-1]
        leaf(q, sd * math.radians(12.0), n * 0.105)

    # alternate leaves on the main axis, small ovate, shrinking to the tip
    count = 8
    for i in range(count):
        s = 0.10 + 0.80 * i / (count - 1)
        p, _ = _along(spine, s)
        side = -1.0 if i % 2 == 0 else 1.0
        L = n * (0.104 - 0.030 * s) * rng.uniform(0.90, 1.10)
        leaf(p, side * math.radians(rng.uniform(52.0, 74.0)), L)

    p = spine[-1]
    leaf((p[0], p[1] - n * 0.004), rng.uniform(-0.10, 0.10), n * 0.098)
    return cv.result(), hcv.hgt


def _art_birch(n, seed):
    """Birch: zig-zag twig with two side twigs carrying little deltoid leaves."""
    rng = np.random.default_rng(seed)
    cv = _Canvas(n, n)
    hcv = _HeightCanvas(n, n)
    grain = _fbm(rng, (n, n), 11.0, 11.0, oct=4)
    bark = (0.216, 0.172, 0.104)
    bark_hi = (0.392, 0.332, 0.184)

    nodes = 14
    pts = [(n * 0.5, n * 0.972)]
    y = n * 0.972
    for i in range(nodes):
        x = (n * 0.5 + n * (0.019 if i % 2 else -0.019) * (1.0 - 0.40 * i / nodes)
             + n * 0.012 * (i / nodes))
        y -= (n * 0.972 - n * 0.050) / nodes
        pts.append((x, y))
    _paint_stem(cv, hcv, pts,
                [n * 0.0062 * (1 - 0.58 * i / nodes) for i in range(nodes + 1)],
                bark, bark_hi)

    def leaf(p, ang, L, s):
        pet = L * 0.17
        px = p[0] + math.sin(ang) * pet
        py = p[1] - math.cos(ang) * pet
        _paint_stem(cv, hcv, [(p[0], p[1]), (px, py)], [L * 0.015, L * 0.009],
                    bark, bark_hi)
        _paint_leaf(cv, hcv, grain, rng, (px, py), ang, L, L * 0.82, _BIRCH,
                    pshape=(0.26, 1.02), teeth=0.14, tteeth=20,
                    teeth2=0.05, tteeth2=44, veins=6, gloss=0.55,
                    curl=rng.uniform(-0.09, 0.09),
                    droop=0.08 * rng.uniform(0.5, 1.0), rim=0.16,
                    shadow=0.18, vein_px=n / 512.0 * 1.5)

    for i in range(nodes - 2):
        s = (i + 0.6) / nodes
        p, _ = _along(pts, s)
        side = -1.0 if i % 2 == 0 else 1.0
        shape = math.sin(math.pi * (0.20 + 0.72 * s)) ** 0.45
        L = n * 0.150 * (0.62 + 0.48 * shape) * rng.uniform(0.90, 1.08)
        leaf(p, side * math.radians(66.0 + 10.0 * (1.0 - s) + rng.uniform(-6, 6)), L, s)

    # two side twigs broaden the spray without turning it into a ladder
    for s0, sd in ((0.32, -1.0), (0.55, 1.0)):
        p0, _ = _along(pts, s0)
        tw = _quadratic(p0, (p0[0] + sd * n * 0.090, p0[1] - n * 0.090),
                        (p0[0] + sd * n * 0.172, p0[1] - n * 0.160), 6)
        _paint_stem(cv, hcv, tw,
                    [n * 0.0038 * (1 - 0.55 * j / 6) for j in range(7)],
                    bark, bark_hi)
        for j in range(3):
            q, _ = _along(tw, 0.28 + 0.33 * j)
            leaf(q, (sd if j % 2 == 0 else -0.45 * sd) * math.radians(70.0),
                 n * (0.122 - 0.016 * j), s0)

    p = pts[-1]
    _paint_leaf(cv, hcv, grain, rng, (p[0], p[1] - n * 0.004), rng.uniform(-0.08, 0.08),
                n * 0.092, n * 0.070, _BIRCH, pshape=(0.30, 0.95), teeth=0.12,
                tteeth=14, veins=5, gloss=0.55, rim=0.16, shadow=0.16,
                vein_px=n / 512.0 * 1.4)
    return cv.result(), hcv.hgt


def _art_fern(n, seed):
    """Feathered fern: pinnate rachis, lobed pinnae, slight rank asymmetry."""
    rng = np.random.default_rng(seed)
    cv = _Canvas(n, n)
    hcv = _HeightCanvas(n, n)
    grain = _fbm(rng, (n, n), 9.0, 9.0, oct=4)

    root = (n * 0.5, n * 0.970)
    tip = (n * 0.5 + n * 0.008, n * 0.035)
    rach = _spine(root, tip, bow=n * 0.012, n=32)
    _paint_stem(cv, hcv, rach,
                [n * 0.0068 * (1 - 0.55 * i / 32) for i in range(33)],
                (0.144, 0.176, 0.076), (0.326, 0.386, 0.162))

    pairs = 20
    for k in range(pairs):
        s = 0.035 + 0.930 * k / (pairs - 1)
        p, _ = _along(rach, s)
        ramp = min(1.0, s / 0.17)
        taper = 1.0 - 0.86 * max(0.0, (s - 0.17) / 0.83) ** 1.10
        L = n * 0.330 * (0.58 + 0.42 * ramp) * taper * rng.uniform(0.92, 1.08)
        L = max(L, n * 0.018)
        for side in (-1.0, 1.0):
            LL = L * (1.0 if side < 0 else rng.uniform(0.92, 1.03))
            ang = side * math.radians(68.0 - 24.0 * s + rng.uniform(-5, 5))
            q = (p[0] + side * n * 0.003, p[1] + n * 0.0035 * (0.5 - (k % 2)))
            lobes = 0.36 + rng.uniform(-0.04, 0.06)
            _paint_leaf(cv, hcv, grain, rng, q, ang, LL, LL * 0.30, _FERN,
                        pshape=(0.40, 0.70), lobes=lobes,
                        bands=max(5, int(5 + 7 * (1 - s))), veins=0,
                        gloss=0.40, curl=side * rng.uniform(0.12, 0.20),
                        rim=0.15, shadow=0.16, vein_px=n / 512.0 * 1.6)
            ex = q[0] + math.sin(ang) * LL * 0.62
            ey = q[1] - math.cos(ang) * LL * 0.62
            _paint_stem(cv, hcv, [q, (ex, ey)], [LL * 0.012, LL * 0.004],
                        (0.144, 0.176, 0.076), (0.430, 0.520, 0.240))

    p = rach[-1]
    _paint_leaf(cv, hcv, grain, rng, (p[0], p[1] - n * 0.004), rng.uniform(-0.06, 0.06),
                n * 0.062, n * 0.026, _FERN, pshape=(0.42, 0.72), lobes=0.28,
                bands=5, veins=0, gloss=0.40, rim=0.15, shadow=0.14,
                vein_px=n / 512.0 * 1.4)
    return cv.result(), hcv.hgt


# ---------------------------------------------------------------------------
# Colour dilation. Push real colour out of every silhouette so bilinear and mip
# sampling never blends against black.
# ---------------------------------------------------------------------------
def _bleed(rgb, a, near=8, coarse=64):
    h, w = a.shape
    known = a > 0.004
    col = np.where(known[..., None], rgb, 0.0)
    wt = known.astype(np.float32)
    if not known.any():
        return np.full(rgb.shape, 0.20, np.float32)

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


def _leaf_atlas():
    q = _LEAF_Q
    paint = q * _LEAF_SS
    rgba = np.zeros((_ATLAS, _ATLAS, 4), np.float32)
    nrm = np.zeros((_ATLAS, _ATLAS, 3), np.float32)
    makers = (_art_cedar, _art_broad, _art_birch, _art_fern)
    for tile, fn in enumerate(makers):
        art, height = fn(paint, _LEAF_SEED + 3571 * tile)
        art = _down(art, _LEAF_SS)
        height = _down(height, _LEAF_SS)
        px = (tile % 2) * q
        py = (_ATLAS - q) - (tile // 2) * q      # v=0 is the bottom half
        sub = rgba[py:py + q, px:px + q]
        sub[:, :, :3] = _bleed(art[:, :, :3], art[:, :, 3])
        sub[:, :, 3] = art[:, :, 3]

        nn = _normal_map(height, strength=9.0, wrap=False)
        cov = art[:, :, 3] > 0.02
        nn = np.where(cov[..., None], nn, np.array([0.5, 0.5, 1.0], np.float32))
        # two dilation passes keep mip filtering from dragging flat blue in
        for _ in range(2):
            acc = np.zeros_like(nn)
            cnt = np.zeros(cov.shape, np.float32)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy or dx:
                        acc += np.roll(np.roll(nn, dy, 0), dx, 1)
                        cnt += np.roll(np.roll(cov.astype(np.float32), dy, 0), dx, 1)
            grow = (~cov) & (cnt > 0.0)
            nn[grow] = acc[grow] / cnt[grow][..., None]
            cov = cov | grow
        nrm[py:py + q, px:px + q] = np.clip(nn, 0.0, 1.0)
    return rgba, nrm


# ---------------------------------------------------------------------------
# Texture IO
# ---------------------------------------------------------------------------
NAMES = dict(
    bark_albedo='forest_bark_albedo.png',
    bark_normal='forest_bark_normal.png',
    bark_orm='forest_bark_orm.png',
    leaf_albedo='forest_leaf_albedo.png',
    leaf_normal='forest_leaf_normal.png',
)


def make_textures(folder):
    """Synthesise the five 2048 maps into folder; returns their paths."""
    out = Path(folder)
    out.mkdir(parents=True, exist_ok=True)
    alb, nrm, rgh, ao = _bark_atlas()
    orm = np.stack([ao, rgh, np.zeros_like(rgh)], axis=2)

    leaf_rgba, leaf_nrm = _leaf_atlas()

    paths = {k: out / v for k, v in NAMES.items()}
    _write_png(paths['bark_albedo'], alb)
    _write_png(paths['bark_normal'], nrm)
    _write_png(paths['bark_orm'], orm)
    _write_png(paths['leaf_albedo'], leaf_rgba)
    _write_png(paths['leaf_normal'], leaf_nrm)
    return paths


# ---------------------------------------------------------------------------
# Materials (glTF-safe: image textures only, no baked vertex colour as diffuse)
# ---------------------------------------------------------------------------
def _image(path, noncolor=False, straight_alpha=False):
    import bpy
    img = bpy.data.images.load(str(path), check_existing=False)
    img.name = Path(path).stem
    if noncolor:
        img.colorspace_settings.name = 'Non-Color'
    if straight_alpha:
        img.alpha_mode = 'STRAIGHT'
    img.pack()
    return img


def _mat_new(name):
    import bpy
    old = bpy.data.materials.get(name)
    if old is not None:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat


def _tex_node(nt, img, loc, noncolor=False):
    node = nt.nodes.new('ShaderNodeTexImage')
    node.image = img
    node.location = loc
    node.interpolation = 'Linear'
    if noncolor:
        node.image.colorspace_settings.name = 'Non-Color'
    return node


def _gltf_settings_group():
    import bpy
    name = 'glTF Material Output'
    grp = bpy.data.node_groups.get(name)
    if grp is None:
        grp = bpy.data.node_groups.new(name, 'ShaderNodeTree')
        grp.interface.new_socket('Occlusion', socket_type='NodeSocketFloat')
        grp.interface.new_socket('Thickness', socket_type='NodeSocketFloat')
        gi = grp.nodes.new('NodeGroupInput')
        gi.location = (-240, 0)
        go = grp.nodes.new('NodeGroupOutput')
        go.location = (240, 0)
    return grp


def bark_material(albedo_path, normal_path, orm_path):
    """Opaque bark: albedo, tangent normal, ORM (G roughness, B metallic 0)."""
    mat = _mat_new(BARK)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    out.location = (620, 0)
    bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bs.location = (300, 0)
    bs.inputs['Metallic'].default_value = 0.0
    nt.links.new(bs.outputs['BSDF'], out.inputs['Surface'])

    ta = _tex_node(nt, _image(albedo_path), (-620, 320))
    nt.links.new(ta.outputs['Color'], bs.inputs['Base Color'])

    to = _tex_node(nt, _image(orm_path, noncolor=True), (-620, -40), noncolor=True)
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    sep.location = (-300, -40)
    sep.mode = 'RGB'
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bs.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bs.inputs['Metallic'])

    tn = _tex_node(nt, _image(normal_path, noncolor=True), (-620, -420), noncolor=True)
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.location = (-300, -400)
    nm.space = 'TANGENT'
    nm.inputs['Strength'].default_value = 1.0
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])

    grp = nt.nodes.new('ShaderNodeGroup')
    grp.node_tree = _gltf_settings_group()
    grp.location = (-40, -190)
    nt.links.new(sep.outputs['Red'], grp.inputs['Occlusion'])

    mat.use_backface_culling = True
    return mat


def leaf_material(albedo_path, normal_path):
    """Double-sided alpha-mask foliage: bled albedo + alpha, tangent normal."""
    mat = _mat_new(LEAF)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    out.location = (620, 0)
    bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bs.location = (300, 0)
    bs.inputs['Metallic'].default_value = 0.0
    bs.inputs['Roughness'].default_value = 0.80
    bs.inputs['IOR'].default_value = 1.42
    nt.links.new(bs.outputs['BSDF'], out.inputs['Surface'])

    ta = _tex_node(nt, _image(albedo_path, straight_alpha=True), (-620, 300))
    nt.links.new(ta.outputs['Color'], bs.inputs['Base Color'])

    clip = nt.nodes.new('ShaderNodeMath')
    clip.location = (-300, 60)
    clip.operation = 'GREATER_THAN'
    clip.inputs[1].default_value = 0.5
    nt.links.new(ta.outputs['Alpha'], clip.inputs[0])
    nt.links.new(clip.outputs[0], bs.inputs['Alpha'])

    tn = _tex_node(nt, _image(normal_path, noncolor=True), (-620, -360), noncolor=True)
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nm.location = (-300, -340)
    nm.space = 'TANGENT'
    nm.inputs['Strength'].default_value = 1.0
    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])

    mat.use_backface_culling = False           # doubleSided in glTF
    for attr, value in (('surface_render_method', 'DITHERED'),
                        ('blend_method', 'CLIP'),
                        ('shadow_method', 'CLIP')):
        try:
            if hasattr(mat, attr):
                setattr(mat, attr, value)
        except Exception:
            pass
    try:
        mat.alpha_threshold = 0.5
    except Exception:
        pass
    return mat


def build_materials(folder):
    """Write the five atlases into folder and return (bark, leaf) materials."""
    paths = make_textures(Path(folder))
    bark = bark_material(paths['bark_albedo'], paths['bark_normal'], paths['bark_orm'])
    leaf = leaf_material(paths['leaf_albedo'], paths['leaf_normal'])
    return bark, leaf


if __name__ == '__main__':
    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as tmp:
        b, l = build_materials(Path(tmp))
        for p, n in zip(sorted(NAMES.values()), range(5)):
            f = Path(tmp) / p
            print(f'{p}: {f.stat().st_size//1024} KiB')
        print('materials:', b.name, l.name)
