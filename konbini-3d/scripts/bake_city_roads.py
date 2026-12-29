"""Bake Tokorozawa citywide roads, railways, landmarks and 200m DEM outside the 4km square.
Pure Python stdlib (no Shapely needed). Run from D:\\Konbini_Astra_430\\konbini-3d:
  python -B -X utf8 scripts/bake_city_roads.py
Outputs:
  assets/map/city-roads/index.json       (DEM, major cls>=1 roads, rail, landmarks, cell list)
  assets/map/city-roads/c{gx}_{gz}.json  (per-1km cell roads for on-demand streaming)
"""
import json
import math
import time
import urllib.error
from pathlib import Path

import bake_mihara_1km as g

ORIGIN_H0 = 71.58
CLIP_HALF = 1980.0  # 20m overlap inside ±2000m for seamless seam with 4km arteries
INNER_HALF = 1960.0
BOUNDS = {'minX': -5800, 'maxX': 4100, 'minZ': -7100, 'maxZ': 7700}
CELL_SIZE = 1000
WIDTH_MAP = {
    '19.5m以上': (15, 2),
    '13m-19.5m未満': (12, 1),
    '5.5m-13m未満': (8, 1),
    '3m-5.5m未満': (5, 0),
}
DEST = Path('assets/map/city-roads')

STATION_KEEP = (
    '所沢駅', '東所沢駅', '西所沢駅', '狭山ヶ丘駅', '狭山ケ丘駅',
    '武蔵藤沢駅', '下山口駅', '西武球場前駅', '所沢IC', '所沢ＩＣ',
    '航空記念公園', '西武園', '所沢市役所', '北秋津', '山口貯水池', '狭山湖',
)


def fetch_retry(url, tries=3):
    for n in range(tries):
        try:
            return g.fetch_bytes(url)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if n == tries - 1:
                raise
            time.sleep(0.6 * (n + 1))
        except Exception:
            if n == tries - 1:
                raise
            time.sleep(0.8 * (n + 1))
    return None


def load_city_bboxes(pad=300.0):
    raw = json.loads(Path('assets/map/plan/city.json').read_text('utf8'))
    bboxes = []
    minx = minz = float('inf')
    maxx = maxz = float('-inf')
    for area in raw['areas']:
        ax0 = az0 = float('inf')
        ax1 = az1 = float('-inf')
        for rings in area[5]:
            ext = rings[0]
            for i in range(0, len(ext), 2):
                x, z = ext[i], ext[i + 1]
                if x < ax0: ax0 = x
                if x > ax1: ax1 = x
                if z < az0: az0 = z
                if z > az1: az1 = z
        if ax0 <= ax1:
            bboxes.append((ax0 - pad, az0 - pad, ax1 + pad, az1 + pad))
            minx = min(minx, ax0 - pad)
            maxx = max(maxx, ax1 + pad)
            minz = min(minz, az0 - pad)
            maxz = max(maxz, az1 + pad)
    return bboxes, (minx, minz, maxx, maxz)


def bbox_intersects(a, b):
    return a[0] <= b[2] and a[2] >= b[0] and a[1] <= b[3] and a[3] >= b[1]


def in_city_bboxes(x, z, bboxes):
    for bx0, bz0, bx1, bz1 in bboxes:
        if bx0 <= x <= bx1 and bz0 <= z <= bz1:
            return True
    return False


def segment_outside_square(p0, p1, half):
    """Return list of sub-segments of (p0, p1) lying outside [-half, half]^2 using Liang-Barsky."""
    x0, z0 = p0
    x1, z1 = p1
    dx = x1 - x0
    dz = z1 - z0
    t0, t1 = 0.0, 1.0
    for p, q in [(-dx, x0 + half), (dx, half - x0), (-dz, z0 + half), (dz, half - z0)]:
        if abs(p) < 1e-12:
            if q < 0:
                return [(p0, p1)]
        else:
            t = q / p
            if p < 0:
                if t > t1:
                    return [(p0, p1)]
                if t > t0:
                    t0 = t
            else:
                if t < t0:
                    return [(p0, p1)]
                if t < t1:
                    t1 = t
    out = []
    if t0 > 1e-4:
        out.append((p0, (x0 + dx * t0, z0 + dz * t0)))
    if t1 < 1.0 - 1e-4:
        out.append(((x0 + dx * t1, z0 + dz * t1), p1))
    return out


def split_polyline_outside_city(pts, bboxes):
    """Clip polyline to outside [-CLIP_HALF, CLIP_HALF]^2 and near Tokorozawa town bboxes."""
    runs = []
    cur = []
    for a, b in zip(pts, pts[1:]):
        for s0, s1 in segment_outside_square(a, b, CLIP_HALF):
            mx = (s0[0] + s1[0]) * 0.5
            mz = (s0[1] + s1[1]) * 0.5
            keep = (
                BOUNDS['minX'] <= mx <= BOUNDS['maxX']
                and BOUNDS['minZ'] <= mz <= BOUNDS['maxZ']
                and in_city_bboxes(mx, mz, bboxes)
            )
            if not keep:
                if len(cur) >= 2:
                    runs.append(cur)
                cur = []
                continue
            if not cur:
                cur = [s0, s1]
            elif math.hypot(cur[-1][0] - s0[0], cur[-1][1] - s0[1]) < 0.2:
                cur.append(s1)
            else:
                if len(cur) >= 2:
                    runs.append(cur)
                cur = [s0, s1]
    if len(cur) >= 2:
        runs.append(cur)
    return runs


def bake_dem_z14(x0, z0, step, nx, nz):
    corners = [
        (x0 - 250, z0 - 250),
        (x0 + nx * step + 250, z0 - 250),
        (x0 + nx * step + 250, z0 + nz * step + 250),
        (x0 - 250, z0 + nz * step + 250),
    ]
    tfs = [g.local_to_tile_f(lx, lz, 14) for lx, lz in corners]
    tx0 = int(math.floor(min(t[0] for t in tfs)))
    tx1 = int(math.floor(max(t[0] for t in tfs)))
    ty0 = int(math.floor(min(t[1] for t in tfs)))
    ty1 = int(math.floor(max(t[1] for t in tfs)))
    print(f'DEM z=14 tiles: x={tx0}..{tx1}, y={ty0}..{ty1}', flush=True)

    tiles = {}
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            url = f'https://cyberjapandata.gsi.go.jp/xyz/dem/14/{tx}/{ty}.txt'
            raw = fetch_retry(url)
            if not raw:
                continue
            rows = []
            for line in raw.decode('utf-8').splitlines():
                if not line.strip():
                    continue
                rows.append([None if v == 'e' or not v.strip() else float(v) for v in line.split(',')])
            if len(rows) == 256:
                tiles[(tx, ty)] = rows
            time.sleep(0.08)
    print(f'  Loaded {len(tiles)} DEM tiles', flush=True)

    def sample_raw(lx, lz):
        fx, fy = g.local_to_tile_f(lx, lz, 14)
        tx = int(math.floor(fx))
        ty = int(math.floor(fy))
        grid = tiles.get((tx, ty))
        if not grid:
            return None
        px = (fx - tx) * 255.0
        py = (fy - ty) * 255.0
        ix = max(0, min(254, int(math.floor(px))))
        iy = max(0, min(254, int(math.floor(py))))
        dx = px - ix
        dy = py - iy
        vals = [grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix], grid[iy + 1][ix + 1]]
        if any(v is None for v in vals):
            valid = [v for v in vals if v is not None]
            return sum(valid) / len(valid) if valid else None
        h0 = vals[0] + (vals[1] - vals[0]) * dx
        h1 = vals[2] + (vals[3] - vals[2]) * dx
        return h0 + (h1 - h0) * dy

    cm = []
    last_good = ORIGIN_H0
    for iz in range(nz):
        z = z0 + iz * step
        for ix in range(nx):
            x = x0 + ix * step
            h = sample_raw(x, z)
            if h is None:
                h = last_good
            else:
                last_good = h
            cm.append(int(round((h - ORIGIN_H0) * 100)))
    return {'x0': x0, 'z0': z0, 'nx': nx, 'nz': nz, 'step': step, 'cm': cm}


def main():
    bboxes, overall = load_city_bboxes(pad=300.0)
    print(f'Loaded {len(bboxes)} town bboxes, overall={tuple(round(v) for v in overall)}', flush=True)

    pad_corners = [
        (overall[0], overall[1]),
        (overall[2], overall[1]),
        (overall[2], overall[3]),
        (overall[0], overall[3]),
    ]
    tfs = [g.local_to_tile_f(x, z, 14) for x, z in pad_corners]
    tx0 = int(math.floor(min(t[0] for t in tfs)))
    tx1 = int(math.floor(max(t[0] for t in tfs)))
    ty0 = int(math.floor(min(t[1] for t in tfs)))
    ty1 = int(math.floor(max(t[1] for t in tfs)))

    todo = []
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            pts = [g.tile_xy_to_local_z(tx, ty, i, j, 1, 14) for i, j in ((0, 0), (0, 1), (1, 1), (1, 0))]
            tb = (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))
            if any(bbox_intersects(tb, bb) for bb in bboxes):
                todo.append((tx, ty))
    print(f'Vector tiles z=14 intersecting Tokorozawa+300m: {len(todo)}', flush=True)

    major_roads = []
    rails = []
    landmarks = []
    seen_lm = set()
    cells = {}
    seen_seg = set()

    def add_cell_seg(w, cls, ax, az, bx, bz):
        length = math.hypot(bx - ax, bz - az)
        if length < 0.8:
            return
        n = max(1, math.ceil(length / 120.0))
        for k in range(n):
            t0 = k / n
            t1 = (k + 1) / n
            sx0 = round(ax + (bx - ax) * t0, 1)
            sz0 = round(az + (bz - az) * t0, 1)
            sx1 = round(ax + (bx - ax) * t1, 1)
            sz1 = round(az + (bz - az) * t1, 1)
            if sx0 == sx1 and sz0 == sz1:
                continue
            mx = (sx0 + sx1) * 0.5
            mz = (sz0 + sz1) * 0.5
            if abs(mx) < INNER_HALF and abs(mz) < INNER_HALF:
                continue
            if not (BOUNDS['minX'] <= mx <= BOUNDS['maxX'] and BOUNDS['minZ'] <= mz <= BOUNDS['maxZ']):
                continue
            key = (w, sx0, sz0, sx1, sz1) if (sx0, sz0) <= (sx1, sz1) else (w, sx1, sz1, sx0, sz0)
            if key in seen_seg:
                continue
            seen_seg.add(key)
            gx = math.floor(mx / CELL_SIZE)
            gz = math.floor(mz / CELL_SIZE)
            cells.setdefault((gx, gz), []).append([w, cls, sx0, sz0, sx1, sz1])

    for idx, (tx, ty) in enumerate(todo):
        url = f'https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/14/{tx}/{ty}.pbf'
        raw = fetch_retry(url)
        if not raw:
            continue
        layers = g.decode_mvt(raw)
        time.sleep(0.12)

        if 'RdCL' in layers:
            ext, rows = layers['RdCL']
            for _gt, parts, props in rows:
                wspec = WIDTH_MAP.get(props.get('vt_rnkwidth'))
                if not wspec:
                    continue
                width, cls = wspec
                for part in parts:
                    if len(part) < 2:
                        continue
                    pts = [g.tile_xy_to_local_z(tx, ty, px, py, ext, 14) for px, py in part]
                    runs = split_polyline_outside_city(pts, bboxes)
                    for run in runs:
                        simp = g.simplify_line(run, min_dist=8.0 if cls >= 1 else 4.0)
                        if len(simp) < 2:
                            continue
                        if cls >= 1:
                            flat = [width, cls]
                            for x, z in simp:
                                flat.append(round(x, 1))
                                flat.append(round(z, 1))
                            major_roads.append(flat)
                        for a, b in zip(run, run[1:]):
                            add_cell_seg(width, cls, a[0], a[1], b[0], b[1])

        if 'RailCL' in layers:
            ext, rows = layers['RailCL']
            for _gt, parts, _props in rows:
                for part in parts:
                    if len(part) < 2:
                        continue
                    pts = [g.tile_xy_to_local_z(tx, ty, px, py, ext, 14) for px, py in part]
                    for run in split_polyline_outside_city(pts, bboxes):
                        simp = g.simplify_line(run, min_dist=12.0)
                        if len(simp) < 2:
                            continue
                        flat = []
                        for x, z in simp:
                            flat.append(round(x, 1))
                            flat.append(round(z, 1))
                        rails.append(flat)

        if 'Anno' in layers:
            ext, rows = layers['Anno']
            for _gt, parts, props in rows:
                name = str(props.get('vt_text') or '').strip()
                if not name or not any(k in name for k in STATION_KEEP):
                    continue
                for part in parts:
                    if not part:
                        continue
                    lx, lz = g.tile_xy_to_local_z(tx, ty, part[0][0], part[0][1], ext, 14)
                    if not (BOUNDS['minX'] <= lx <= BOUNDS['maxX'] and BOUNDS['minZ'] <= lz <= BOUNDS['maxZ']):
                        continue
                    k = (name, round(lx / 80), round(lz / 80))
                    if k in seen_lm:
                        continue
                    seen_lm.add(k)
                    landmarks.append({'name': name, 'x': round(lx, 1), 'z': round(lz, 1)})

        if (idx + 1) % 8 == 0 or idx + 1 == len(todo):
            print(f'  Processed {idx + 1}/{len(todo)} vector tiles (major={len(major_roads)}, cells={len(cells)})', flush=True)

    dem = bake_dem_z14(x0=-6000, z0=-7200, step=200, nx=52, nz=76)

    dedup_lm = []
    seen_names = set()
    for lm in landmarks:
        if lm['name'] in seen_names:
            continue
        seen_names.add(lm['name'])
        dedup_lm.append(lm)

    DEST.mkdir(parents=True, exist_ok=True)
    for old in DEST.glob('c*.json'):
        old.unlink()

    sorted_cells = sorted(cells.keys())
    max_cell_bytes = 0
    total_cell_bytes = 0
    for gx, gz in sorted_cells:
        raw_cell = json.dumps(cells[(gx, gz)], ensure_ascii=False, separators=(',', ':'))
        fp = DEST / f'c{gx}_{gz}.json'
        fp.write_text(raw_cell, 'utf8')
        sz = fp.stat().st_size
        total_cell_bytes += sz
        max_cell_bytes = max(max_cell_bytes, sz)

    index_payload = {
        'bounds': BOUNDS,
        'cellSize': CELL_SIZE,
        'dem': dem,
        'major': major_roads,
        'rail': rails,
        'landmarks': dedup_lm,
        'cells': [[gx, gz] for gx, gz in sorted_cells],
    }
    raw_idx = json.dumps(index_payload, ensure_ascii=False, separators=(',', ':'))
    idx_path = DEST / 'index.json'
    idx_path.write_text(raw_idx, 'utf8')
    idx_bytes = idx_path.stat().st_size
    print(f'Saved {idx_path}: {idx_bytes:,} bytes ({idx_bytes / 1024:.1f} KB)', flush=True)
    print(f'  major={len(major_roads)}, rail={len(rails)}, landmarks={len(dedup_lm)}, cells={len(sorted_cells)}, max_cell={max_cell_bytes / 1024:.1f} KB, total_cells={total_cell_bytes / 1024:.1f} KB', flush=True)
    for lm in dedup_lm:
        print(f"    LM: {lm['name']} @ ({lm['x']}, {lm['z']})", flush=True)


if __name__ == '__main__':
    main()
