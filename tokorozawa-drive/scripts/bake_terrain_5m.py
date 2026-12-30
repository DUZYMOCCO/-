#!/usr/bin/env python3
"""
Bake 16 priority 1km x 1km 5m-mesh terrain cells for tokorozawa-drive.
Official GSI PNG elevation tiles ONLY (legacy TXT DEM stopped updating Oct 2024):
  1. dem5a_png (z=15, 5m airborne laser)
  2. dem5b_png (z=15, 5m photogrammetry)
  3. dem5c_png (z=15, 5m photogrammetry)
  4. dem_png   (z=14, 10m fallback)

Outputs:
  assets/map/terrain-5m/t{gx}_{gz}.bin   (201x201 Int16 LE, cm relative to ORIGIN_H0=71.58, 80,802 B)
  assets/map/terrain-5m/index.json       (cell metadata + stats)
  docs/review/terrain/elevation_slope.png
  docs/review/terrain/terrain_report.json

Run from D:\\Konbini_Astra_430\\tokorozawa-drive:
  python -B -X utf8 scripts/bake_terrain_5m.py
"""

from concurrent.futures import ThreadPoolExecutor, as_completed
import io
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bake_mihara_1km as g

ORIGIN_H0 = 71.58
CELL_SIZE = 1000
STEP = 5
N = CELL_SIZE // STEP + 1  # 201 vertices per edge (shared border vertices)
INVALID_SENTINEL = -32768

DEST_DIR = Path('assets/map/terrain-5m')
REPORT_DIR = Path('docs/review/terrain')
CACHE_DIR = Path('scripts/.cache_gsi_dem')

PRIORITY_CELLS = [
    # Pilot steep-hill zone: 西武球場前・山口・狭山湖 (6)
    (-5, -4), (-5, -3), (-5, -2),
    (-4, -4), (-4, -3), (-4, -2),
    # Core & Near: 美原町・並木・新所沢・航空公園 (6)
    (-2, -1), (-2, 0),
    (-1, -1), (-1, 0),
    (0, -1), (0, 0),
    # 所沢駅・西所沢駅 (2)
    (-3, -1), (-3, 1),
    # 東所沢駅周辺 (2)
    (-2, 4), (-1, 4),
]

TARGET_RADIUS_M = 5000.0


def build_5km_cells():
    """Return sorted union of PRIORITY_CELLS and all city/4km 1km cells intersecting r <= 5000m."""
    cr_idx = Path('assets/map/city-roads/index.json')
    city_cells = set()
    if cr_idx.exists():
        raw = json.loads(cr_idx.read_text('utf8'))
        for gx, gz in raw.get('cells', []):
            city_cells.add((int(gx), int(gz)))
    selected = set(PRIORITY_CELLS)
    for gx in range(-6, 6):
        for gz in range(-6, 6):
            dx = max(0, gx * CELL_SIZE, -(gx + 1) * CELL_SIZE)
            dz = max(0, gz * CELL_SIZE, -(gz + 1) * CELL_SIZE)
            if math.hypot(dx, dz) <= TARGET_RADIUS_M:
                in_4km = (-2 <= gx <= 1 and -2 <= gz <= 1)
                if in_4km or (gx, gz) in city_cells:
                    selected.add((gx, gz))
    return sorted(selected)

SOURCES = [
    ('dem5a_png', 15),
    ('dem5b_png', 15),
    ('dem5c_png', 15),
    ('dem_png', 14),
]

USER_AGENT = 'tokorozawa-drive-terrain-baker/1.0 (personal non-commercial)'


def decode_gsi_dem_png(raw_bytes):
    """Official GSI PNG DEM decode -> float32 metres with NaN for no-data (8388608)."""
    img = Image.open(io.BytesIO(raw_bytes)).convert('RGB')
    arr = np.asarray(img, dtype=np.int32)
    val = (arr[:, :, 0] << 16) + (arr[:, :, 1] << 8) + arr[:, :, 2]
    invalid = val == 8388608
    signed = np.where(val < 8388608, val, val - 16777216)
    elev = signed.astype(np.float32) * 0.01
    elev[invalid] = np.nan
    return elev


def fetch_tile(layer, z, tx, ty):
    """Fetch a single GSI PNG tile with local disk cache and retry."""
    cache_path = CACHE_DIR / layer / str(z) / f'{tx}_{ty}.png'
    miss_path = CACHE_DIR / layer / str(z) / f'{tx}_{ty}.miss'
    if cache_path.exists():
        return cache_path.read_bytes()
    if miss_path.exists():
        return None

    url = f'https://cyberjapandata.gsi.go.jp/xyz/{layer}/{z}/{tx}/{ty}.png'
    req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = resp.read()
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_bytes(data)
            return data
        except urllib.error.HTTPError as e:
            if e.code == 404:
                miss_path.parent.mkdir(parents=True, exist_ok=True)
                miss_path.write_bytes(b'')
                return None
            if attempt == 2:
                return None
            time.sleep(0.5 * (attempt + 1))
        except Exception:
            if attempt == 2:
                return None
            time.sleep(0.6 * (attempt + 1))
    return None


def local_grid_to_tile_f(wx, wz, z):
    """Vectorized conversion from local (x, z) metres to fractional Web Mercator tile coords."""
    de = wx * g.SIN_T + wz * g.COS_T
    dn = wx * g.COS_T - wz * g.SIN_T
    east = de + g.SHIFT_E
    north = dn + g.SHIFT_N
    lat = g.LAT0 + north / g.M_PER_LAT
    lon = g.LON0 + east / g.M_PER_LON
    n = 2 ** z
    tx = (lon + 180.0) / 360.0 * n
    lat_r = np.radians(lat)
    ty = (1.0 - np.arcsinh(np.tan(lat_r)) / math.pi) / 2.0 * n
    return tx, ty


def tile_coords_for_cell(gx, gz, z, pad=8.0):
    x0 = gx * CELL_SIZE - pad
    z0 = gz * CELL_SIZE - pad
    x1 = (gx + 1) * CELL_SIZE + pad
    z1 = (gz + 1) * CELL_SIZE + pad
    corners = np.array([
        [x0, z0], [x1, z0], [x0, z1], [x1, z1],
    ], dtype=np.float64)
    tx, ty = local_grid_to_tile_f(corners[:, 0], corners[:, 1], z)
    return (
        range(int(math.floor(tx.min())), int(math.floor(tx.max())) + 1),
        range(int(math.floor(ty.min())), int(math.floor(ty.max())) + 1),
    )


def sample_layer_grid(tile_arrays, tx_f, ty_f):
    """Bilinear sample across cached 256x256 tile arrays; returns (elev_m, valid_mask)."""
    h, w = tx_f.shape
    out = np.full((h, w), np.nan, dtype=np.float32)

    tx_i = np.floor(tx_f).astype(np.int32)
    ty_i = np.floor(ty_f).astype(np.int32)
    px = (tx_f - tx_i) * 256.0 - 0.5
    py = (ty_f - ty_i) * 256.0 - 0.5

    # Gather 4 bilinear samples with tile-boundary wrapping
    def sample_pixel(ix, iy, tile_x, tile_y):
        # Adjust if ix/iy falls outside 0..255
        dx = np.where(ix < 0, -1, np.where(ix >= 256, 1, 0))
        dy = np.where(iy < 0, -1, np.where(iy >= 256, 1, 0))
        ax = ix - dx * 256
        ay = iy - dy * 256
        ntx = tile_x + dx
        nty = tile_y + dy
        res = np.full(ix.shape, np.nan, dtype=np.float32)
        unique_tiles = set(zip(ntx.ravel().tolist(), nty.ravel().tolist()))
        for utx, uty in unique_tiles:
            arr = tile_arrays.get((utx, uty))
            if arr is None:
                continue
            mask = (ntx == utx) & (nty == uty)
            res[mask] = arr[ay[mask], ax[mask]]
        return res

    ix0 = np.floor(px).astype(np.int32)
    iy0 = np.floor(py).astype(np.int32)
    fx = (px - ix0).astype(np.float32)
    fy = (py - iy0).astype(np.float32)

    v00 = sample_pixel(ix0, iy0, tx_i, ty_i)
    v10 = sample_pixel(ix0 + 1, iy0, tx_i, ty_i)
    v01 = sample_pixel(ix0, iy0 + 1, tx_i, ty_i)
    v11 = sample_pixel(ix0 + 1, iy0 + 1, tx_i, ty_i)

    # Weighted bilinear over valid corners (so shoreline/no-data edges don't drop pixels)
    vals = np.stack([v00, v10, v01, v11], axis=0)
    wts = np.stack([
        (1.0 - fx) * (1.0 - fy),
        fx * (1.0 - fy),
        (1.0 - fx) * fy,
        fx * fy,
    ], axis=0)
    valid = np.isfinite(vals)
    wts = np.where(valid, wts, 0.0)
    wsum = wts.sum(axis=0)
    vals_z = np.where(valid, vals, 0.0)
    good = wsum > 1e-4
    out[good] = (vals_z * wts).sum(axis=0)[good] / wsum[good]
    return out


def fill_missing_nearest(arr):
    """Fill remaining NaN holes using iterative neighbor dilation (no scipy required)."""
    if np.isfinite(arr).all():
        return arr
    out = arr.copy()
    for _ in range(48):
        nan_mask = ~np.isfinite(out)
        if not nan_mask.any():
            break
        acc = np.zeros_like(out)
        cnt = np.zeros_like(out)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)):
            src = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            # Zero out wrap-around edges
            if dy == 1: src[0, :] = np.nan
            elif dy == -1: src[-1, :] = np.nan
            if dx == 1: src[:, 0] = np.nan
            elif dx == -1: src[:, -1] = np.nan
            ok = np.isfinite(src)
            acc += np.where(ok, src, 0.0)
            cnt += ok.astype(np.float32)
        fill = nan_mask & (cnt > 0)
        if not fill.any():
            break
        out[fill] = acc[fill] / cnt[fill]
    if not np.isfinite(out).all():
        med = float(np.nanmedian(out)) if np.isfinite(out).any() else ORIGIN_H0
        out[~np.isfinite(out)] = med
    return out


def sample_old_dem(dem, wx, wz):
    """Sample legacy city-roads 200m DEM for before/after comparison."""
    x0, z0, nx, nz, step, cm = dem['x0'], dem['z0'], dem['nx'], dem['nz'], dem['step'], dem['cm']
    fx = max(0.0, min(nx - 1.0001, (wx - x0) / step))
    fz = max(0.0, min(nz - 1.0001, (wz - z0) / step))
    ix, iz = int(fx), int(fz)
    tx, tz = fx - ix, fz - iz
    h00 = cm[iz * nx + ix]
    h10 = cm[iz * nx + ix + 1]
    h01 = cm[(iz + 1) * nx + ix]
    h11 = cm[(iz + 1) * nx + ix + 1]
    hx0 = h00 + (h10 - h00) * tx
    hx1 = h01 + (h11 - h01) * tx
    return (hx0 + (hx1 - hx0) * tz) * 0.01


def elev_colormap(t):
    """Clean topographic color ramp (0..1) -> RGB uint8."""
    stops = [
        (0.00, (38, 92, 68)),
        (0.22, (74, 146, 86)),
        (0.45, (186, 198, 98)),
        (0.68, (214, 142, 74)),
        (0.86, (168, 86, 62)),
        (1.00, (236, 224, 212)),
    ]
    t = np.clip(t, 0.0, 1.0)
    rgb = np.zeros((*t.shape, 3), dtype=np.float32)
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        mask = (t >= a) & (t <= b)
        u = np.where(mask, (t - a) / max(1e-6, b - a), 0.0)[..., None]
        rgb += np.where(mask[..., None], np.array(ca) * (1 - u) + np.array(cb) * u, 0.0)
    return np.clip(rgb, 0, 255).astype(np.uint8)


def slope_colormap(pct):
    """Slope % -> intuitive green/yellow/orange/crimson map."""
    t = np.clip(pct / 12.0, 0.0, 1.0)
    stops = [
        (0.00, (28, 48, 62)),
        (0.20, (54, 152, 126)),
        (0.45, (234, 198, 68)),
        (0.75, (236, 108, 48)),
        (1.00, (196, 36, 68)),
    ]
    rgb = np.zeros((*t.shape, 3), dtype=np.float32)
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        mask = (t >= a) & (t <= b)
        u = np.where(mask, (t - a) / max(1e-6, b - a), 0.0)[..., None]
        rgb += np.where(mask[..., None], np.array(ca) * (1 - u) + np.array(cb) * u, 0.0)
    return np.clip(rgb, 0, 255).astype(np.uint8)


def make_mosaic_panel(cell_grids, cells_subset, mode, vmin, vmax):
    gxs = [c[0] for c in cells_subset]
    gzs = [c[1] for c in cells_subset]
    min_x, max_x = min(gxs), max(gxs)
    min_z, max_z = min(gzs), max(gzs)
    w_cells = max_x - min_x + 1
    h_cells = max_z - min_z + 1
    # Cell image size (200x200 interior per cell -> crisp mosaic)
    canvas = np.full((h_cells * 200, w_cells * 200, 3), (18, 24, 34), dtype=np.uint8)
    for gx, gz in cells_subset:
        grid = cell_grids[(gx, gz)]
        rel = grid[:200, :200]
        if mode == 'elev':
            t = (rel - vmin) / max(1e-6, vmax - vmin)
            tile = elev_colormap(t)
            # Subtle hillshade
            gy, gx_d = np.gradient(rel, STEP)
            nx = -gx_d
            nz = -gy
            ny = np.ones_like(nx)
            nl = np.sqrt(nx * nx + ny * ny + nz * nz)
            shade = np.clip((nx * (-0.55) + ny * 0.72 + nz * (-0.42)) / nl, 0.45, 1.12)
            tile = np.clip(tile.astype(np.float32) * shade[..., None], 0, 255).astype(np.uint8)
        else:
            gy, gx_d = np.gradient(rel, STEP)
            pct = np.sqrt(gx_d * gx_d + gy * gy) * 100.0
            tile = slope_colormap(pct)
        # Note: North-ish is -Z (top of panel)
        r0 = (gz - min_z) * 200
        c0 = (gx - min_x) * 200
        canvas[r0:r0 + 200, c0:c0 + 200] = tile
    return Image.fromarray(canvas)


def main():
    t0 = time.time()
    DEST_DIR.mkdir(parents=True, exist_ok=True)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    target_cells = build_5km_cells()
    print(f'Target 5km-radius 5m DEM cells: {len(target_cells)} (radius <= {TARGET_RADIUS_M:.0f}m)', flush=True)

    # 1. Fetch dem5a_png first across all target cells, then sample progressively so
    #    fallback layers (dem5b / dem5c / dem_png) are ONLY fetched for missing holes!
    decoded = {layer: {} for layer, _ in SOURCES}
    cell_elev = {}
    cell_src_count = {c: {} for c in target_cells}
    source_hits = {layer: 0 for layer, _ in SOURCES}

    for layer, z in SOURCES:
        if layer == 'dem5a_png':
            cells_needing = list(target_cells)
        else:
            cells_needing = [c for c in target_cells if not np.isfinite(cell_elev[c]).all()]
        if not cells_needing:
            print(f'Layer {layer} (z={z}): skipped (0 missing cells)', flush=True)
            continue
        tile_set = set()
        for gx, gz in cells_needing:
            rx, ry = tile_coords_for_cell(gx, gz, z)
            for tx in rx:
                for ty in ry:
                    tile_set.add((tx, ty))
        jobs = sorted(tile_set)
        print(f'Layer {layer} (z={z}): {len(cells_needing)} cells -> fetching {len(jobs)} unique tiles...', flush=True)
        with ThreadPoolExecutor(max_workers=6) as ex:
            futs = {ex.submit(fetch_tile, layer, z, tx, ty): (tx, ty) for tx, ty in jobs}
            hits = 0
            for fut in as_completed(futs):
                tx, ty = futs[fut]
                raw = fut.result()
                if raw:
                    try:
                        decoded[layer][(tx, ty)] = decode_gsi_dem_png(raw)
                        hits += 1
                    except Exception:
                        pass
            print(f'  -> {hits}/{len(jobs)} tiles valid', flush=True)

        if not decoded[layer]:
            continue
        for gx, gz in cells_needing:
            if (gx, gz) not in cell_elev:
                cell_elev[(gx, gz)] = np.full((N, N), np.nan, dtype=np.float32)
            elev = cell_elev[(gx, gz)]
            missing = ~np.isfinite(elev)
            if not missing.any():
                continue
            xs = gx * CELL_SIZE + np.arange(N, dtype=np.float64) * STEP
            zs = gz * CELL_SIZE + np.arange(N, dtype=np.float64) * STEP
            wx, wz = np.meshgrid(xs, zs)
            tx_f, ty_f = local_grid_to_tile_f(wx, wz, z)
            sampled = sample_layer_grid(decoded[layer], tx_f, ty_f)
            fill = missing & np.isfinite(sampled)
            cnt = int(fill.sum())
            if cnt > 0:
                elev[fill] = sampled[fill]
                cell_src_count[(gx, gz)][layer] = cnt
                source_hits[layer] += cnt

    # 3. Write all binary cells (shared 201x201 vertices -> 0.00 cm seam!)
    cell_grids_m = {}
    cell_meta = []

    for gx, gz in target_cells:
        elev = cell_elev.get((gx, gz), np.full((N, N), np.nan, dtype=np.float32))
        src_count = cell_src_count[(gx, gz)]
        valid_before_fill = float(np.isfinite(elev).mean())
        elev = fill_missing_nearest(elev)
        rel_m = elev - ORIGIN_H0
        cm_i16 = np.clip(np.round(rel_m * 100.0), -32767, 32767).astype('<i2')

        out_path = DEST_DIR / f't{gx}_{gz}.bin'
        out_path.write_bytes(cm_i16.tobytes())
        assert out_path.stat().st_size == N * N * 2

        gy_s, gx_s = np.gradient(rel_m, STEP)
        slope_pct = np.sqrt(gx_s * gx_s + gy_s * gy_s) * 100.0
        cell_grids_m[(gx, gz)] = elev  # absolute ASL metres for report/images

        primary = max(src_count.items(), key=lambda kv: kv[1])[0] if src_count else 'none'
        cell_meta.append({
            'gx': gx,
            'gz': gz,
            'key': f'{gx}_{gz}',
            'bytes': out_path.stat().st_size,
            'minM': round(float(elev.min()), 2),
            'maxM': round(float(elev.max()), 2),
            'reliefM': round(float(elev.max() - elev.min()), 2),
            'maxSlopePct': round(float(slope_pct.max()), 2),
            'p95SlopePct': round(float(np.percentile(slope_pct, 95)), 2),
            'validPct': round(valid_before_fill * 100.0, 1),
            'primarySource': primary,
            'sourcePixels': src_count,
        })
        if (gx, gz) in PRIORITY_CELLS or valid_before_fill < 0.99 or primary != 'dem5a_png':
            print(
                f'  cell ({gx:2d},{gz:2d}): {elev.min():.1f}..{elev.max():.1f}m '
                f'(relief {elev.max()-elev.min():.1f}m, maxSlope {slope_pct.max():.1f}%, '
                f'src={primary}, valid={valid_before_fill*100:.1f}%)',
                flush=True,
            )

    # 4. Verify shared boundary seam == 0.00 cm across every adjacent cell pair
    max_seam_cm = 0
    seam_pairs = 0
    grid_i16 = {}
    for gx, gz in target_cells:
        grid_i16[(gx, gz)] = np.fromfile(DEST_DIR / f't{gx}_{gz}.bin', dtype='<i2').reshape(N, N)
    for gx, gz in target_cells:
        if (gx + 1, gz) in grid_i16:
            diff = np.abs(grid_i16[(gx, gz)][:, -1].astype(np.int32) - grid_i16[(gx + 1, gz)][:, 0].astype(np.int32))
            max_seam_cm = max(max_seam_cm, int(diff.max()))
            seam_pairs += 1
        if (gx, gz + 1) in grid_i16:
            diff = np.abs(grid_i16[(gx, gz)][-1, :].astype(np.int32) - grid_i16[(gx, gz + 1)][0, :].astype(np.int32))
            max_seam_cm = max(max_seam_cm, int(diff.max()))
            seam_pairs += 1

    # 5. Write index.json
    index_data = {
        'version': 2,
        'radiusM': int(TARGET_RADIUS_M),
        'datumH0': ORIGIN_H0,
        'step': STEP,
        'cellSize': CELL_SIZE,
        'n': N,
        'format': 'int16_le_cm',
        'sources': [s[0] for s in SOURCES],
        'attribution': '国土地理院 数値標高モデル（PNG標高タイル: DEM5A/5B/5C/DEM10B）',
        'cells': [
            {
                'gx': m['gx'],
                'gz': m['gz'],
                'key': m['key'],
                'minRelM': round(m['minM'] - ORIGIN_H0, 2),
                'maxRelM': round(m['maxM'] - ORIGIN_H0, 2),
                'reliefM': m['reliefM'],
                'maxSlopePct': m['maxSlopePct'],
                'primarySource': m['primarySource'],
            }
            for m in cell_meta
        ],
    }
    (DEST_DIR / 'index.json').write_text(json.dumps(index_data, ensure_ascii=False, indent=2), 'utf8')

    # 6. Compare against old 200m city-roads DEM on key stations / corridors
    old_dem = None
    cr_idx = Path('assets/map/city-roads/index.json')
    if cr_idx.exists():
        old_dem = json.loads(cr_idx.read_text('utf8')).get('dem')

    def sample_new(wx, wz):
        gx = int(math.floor(wx / CELL_SIZE))
        gz = int(math.floor(wz / CELL_SIZE))
        if (gx, gz) not in cell_grids_m:
            return None
        grid = cell_grids_m[(gx, gz)]
        fx = max(0.0, min(N - 1.0001, (wx - gx * CELL_SIZE) / STEP))
        fz = max(0.0, min(N - 1.0001, (wz - gz * CELL_SIZE) / STEP))
        ix, iz = int(fx), int(fz)
        tx, tz = fx - ix, fz - iz
        h00 = float(grid[iz, ix])
        h10 = float(grid[iz, ix + 1])
        h01 = float(grid[iz + 1, ix])
        h11 = float(grid[iz + 1, ix + 1])
        return (h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz

    def latlon_to_local(lat, lon):
        return g.en_to_local((lon - g.LON0) * g.M_PER_LON, (lat - g.LAT0) * g.M_PER_LAT)

    corridors = [
        ('西武球場前駅 坂道', (35.7689, 139.4202), (35.7695, 139.4173)),
        ('美原町 店前〜学校前', (35.8083, 139.4612), (35.8068, 139.4658)),
        ('東所沢駅 付近', (35.7945, 139.5142), (35.7959, 139.5144)),
    ]
    comparisons = []
    for name, (lat0, lon0), (lat1, lon1) in corridors:
        ax, az = latlon_to_local(lat0, lon0)
        bx, bz = latlon_to_local(lat1, lon1)
        dist = math.hypot(bx - ax, bz - az)
        new0, new1 = sample_new(ax, az), sample_new(bx, bz)
        old0 = (sample_old_dem(old_dem, ax, az) + ORIGIN_H0) if old_dem else None
        old1 = (sample_old_dem(old_dem, bx, bz) + ORIGIN_H0) if old_dem else None
        comparisons.append({
            'name': name,
            'aLocal': [round(ax, 1), round(az, 1)],
            'bLocal': [round(bx, 1), round(bz, 1)],
            'distM': round(dist, 1),
            'newDeltaM': round(new1 - new0, 2) if (new0 is not None and new1 is not None) else None,
            'oldDeltaM': round(old1 - old0, 2) if (old0 is not None and old1 is not None) else None,
        })

    # Find steepest 60m driveable-area spot inside Seibu-Kyujo pilot cell (-4, -3) or (-5, -3)
    kyujo_pt = latlon_to_local(35.7689, 139.4202)
    kyujo_cell = (int(math.floor(kyujo_pt[0] / CELL_SIZE)), int(math.floor(kyujo_pt[1] / CELL_SIZE)))

    # 7. Render full 5km-radius elevation + slope mosaic report PNG
    all_vals = np.concatenate([v.ravel() for v in cell_grids_m.values()])
    vmin, vmax = float(np.percentile(all_vals, 1)), float(np.percentile(all_vals, 99))

    p_full_elev = make_mosaic_panel(cell_grids_m, target_cells, 'elev', vmin, vmax)
    p_full_slope = make_mosaic_panel(cell_grids_m, target_cells, 'slope', 0, 12)

    sheet = Image.new('RGB', (1360, 760), (14, 19, 28))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype('C:/Windows/Fonts/meiryo.ttc', 20)
        font_sm = ImageFont.truetype('C:/Windows/Fonts/meiryo.ttc', 14)
    except Exception:
        font = font_sm = ImageFont.load_default()

    # Keep aspect ratio neatly inside 470x590 boxes
    def fit_img(img, max_w, max_h):
        scale = min(max_w / img.width, max_h / img.height)
        return img.resize((max(1, int(img.width * scale)), max(1, int(img.height * scale))))

    img_e = fit_img(p_full_elev, 480, 620)
    img_s = fit_img(p_full_slope, 480, 620)
    placements = [
        (img_e, 32, 96, f'半径5km圏 {len(target_cells)}セル（標高 + 陰影）'),
        (img_s, 534, 96, f'半径5km圏 {len(target_cells)}セル（傾斜 %）'),
    ]
    draw.text((32, 24), f'所沢ドライブ 5m実地形ベイク報告（第7段階・5km圏）— {len(target_cells)}セル ({vmin:.1f}m〜{vmax:.1f}m, 境界段差 {max_seam_cm}cm)', fill=(235, 244, 255), font=font)
    for img, px, py, title in placements:
        sheet.paste(img, (px, py))
        draw.rectangle((px - 1, py - 1, px + img.width, py + img.height), outline=(92, 118, 150), width=1)
        draw.text((px, py - 24), title, fill=(186, 214, 240), font=font_sm)

    # Summary text on right
    rx = 1044
    draw.text((rx, 96), '主要区間 高低差比較', fill=(235, 244, 255), font=font_sm)
    yy = 128
    for c in comparisons:
        draw.text((rx, yy), f"■ {c['name']} ({c['distM']}m)", fill=(154, 212, 255), font=font_sm)
        nd_s = f"{c['newDeltaM']:+.2f}m" if c['newDeltaM'] is not None else 'N/A'
        od_s = f"{c['oldDeltaM']:+.2f}m" if c['oldDeltaM'] is not None else 'N/A'
        draw.text((rx + 12, yy + 22), f"新5m: {nd_s} / 旧200m: {od_s}", fill=(230, 238, 248), font=font_sm)
        yy += 58
    draw.text((rx, yy + 16), f'境界シーム誤差: {max_seam_cm} cm ({seam_pairs}組)', fill=(110, 232, 178), font=font_sm)
    draw.text((rx, yy + 44), f'セル総数: {len(target_cells)} (1km×1km)', fill=(245, 214, 130), font=font_sm)
    draw.text((rx, yy + 72), f'合計容量: {len(target_cells) * 80802 / (1024*1024):.2f} MB', fill=(200, 214, 230), font=font_sm)
    draw.text((rx, yy + 100), f'西武球場前駅セル: {kyujo_cell}', fill=(200, 214, 230), font=font_sm)

    # Slope legend
    draw.text((rx, 460), '傾斜凡例 (%)', fill=(235, 244, 255), font=font_sm)
    for i in range(180):
        col = tuple(int(c) for c in slope_colormap(np.array([i / 180.0 * 12.0]))[0])
        draw.line((rx + i, 490, rx + i, 514), fill=col)
    draw.text((rx, 522), '0%   3%   6%   9%  12%+', fill=(190, 206, 224), font=font_sm)

    draw.text((rx, 580), 'データ出典:', fill=(235, 244, 255), font=font_sm)
    draw.text((rx, 604), '国土地理院 PNG標高タイル', fill=(190, 206, 224), font=font_sm)
    draw.text((rx, 628), 'DEM5A / DEM5B / DEM5C / DEM10B', fill=(190, 206, 224), font=font_sm)

    sheet.save(REPORT_DIR / 'elevation_slope.png')

    report = {
        'elapsedSec': round(time.time() - t0, 1),
        'cellCount': len(cell_meta),
        'maxSeamCm': max_seam_cm,
        'seamPairs': seam_pairs,
        'sourcePixelsTotal': source_hits,
        'kyujoStationLocal': [round(kyujo_pt[0], 1), round(kyujo_pt[1], 1)],
        'kyujoStationCell': list(kyujo_cell),
        'comparisons': comparisons,
        'cells': cell_meta,
    }
    (REPORT_DIR / 'terrain_report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), 'utf8')
    print(f'Done in {report["elapsedSec"]}s! Max seam={max_seam_cm}cm ({seam_pairs} pairs), report={REPORT_DIR}/elevation_slope.png', flush=True)


if __name__ == '__main__':
    main()
