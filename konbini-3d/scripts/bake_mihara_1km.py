#!/usr/bin/env python3
"""
Offline baker for konbini-3d v3.0.0: Tokorozawa Mihara-cho 1km x 1km real town map.
Source: Official Japanese Government Open Data — Geospatial Information Authority of Japan (GSI)
  - optimal_bvmap-v1 (z=16 PBF vector tiles)
  - dem5a (z=15 5m-mesh elevation TXT tiles)
License: GSI Content Terms of Use (PDL 2.0 / CC BY 4.0 compatible)

Pure Python 3 stdlib (zero external dependencies).
"""

import gzip
import io
import json
import math
import os
import struct
import sys
import urllib.error
import urllib.request

from PIL import Image, ImageEnhance

# Model store: ミニストップ 所沢美原町店 (埼玉県所沢市美原町1-2912-1)
LAT0 = 35.808318
LON0 = 139.461231

# Shift origin from store pin to storefront lot center and rotate rigidly (+1 det in Three.js XZ)
# so the front avenue faces +Z and North-Northeast toward 所沢市立美原小学校 runs along +X.
SHIFT_E = 3.5
SHIFT_N = 2.8
THETA = math.radians(6.0)
SIN_T = math.sin(THETA)
COS_T = math.cos(THETA)
M_PER_LAT = 111320.0
M_PER_LON = 111320.0 * math.cos(math.radians(LAT0))

HALF_SIZE = 500.0
ROAD_CLIP = 510.0

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, '..', 'assets', 'map', 'mihara_1km.json'))
ORTHO_OUT_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, '..', 'assets', 'map', 'mihara_ortho.webp'))
ORTHO_SIZE = 2048
ORTHO_ZOOM = 17

OUTER_HALF = 2000.0
OUTER_ROAD_CLIP = 2040.0
OUTER_OUT_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, '..', 'assets', 'map', 'mihara_4km_roads.json'))
OUTER_ORTHO_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, '..', 'assets', 'map', 'mihara_ortho_4km.webp'))
OUTER_ORTHO_ZOOM = 15


def latlon_to_tile(lat, lon, z):
    n = 2 ** z
    x = int((lon + 180.0) / 360.0 * n)
    lat_r = math.radians(lat)
    y = int((1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n)
    return x, y


def tile_to_latlon(xt, yt, z):
    n = 2 ** z
    lon = xt / n * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * yt / n))))
    return lat, lon


def en_to_local(east, north):
    de = east - SHIFT_E
    dn = north - SHIFT_N
    x = de * SIN_T + dn * COS_T
    z = de * COS_T - dn * SIN_T
    return x, z


def local_to_en(x, z):
    # Inverse of rigid rotation matrix [[sin, cos], [cos, -sin]] (symmetric orthogonal!)
    de = x * SIN_T + z * COS_T
    dn = x * COS_T - z * SIN_T
    return de + SHIFT_E, dn + SHIFT_N


def tile_xy_to_local(tx, ty, px, py, ext):
    lat, lon = tile_to_latlon(tx + px / ext, ty + py / ext, 16)
    east = (lon - LON0) * M_PER_LON
    north = (lat - LAT0) * M_PER_LAT
    return en_to_local(east, north)


# ---- Pure-Python MVT protobuf decoder ----
def read_varint(buf, i):
    shift = 0
    val = 0
    while True:
        b = buf[i]
        i += 1
        val |= (b & 0x7F) << shift
        if not (b & 0x80):
            return val, i
        shift += 7


def decode_zigzag(n):
    return (n >> 1) ^ -(n & 1)


def parse_pb(buf, start=0, end=None):
    if end is None:
        end = len(buf)
    i = start
    fields = []
    while i < end:
        tag, i = read_varint(buf, i)
        fn = tag >> 3
        wt = tag & 7
        if wt == 0:
            v, i = read_varint(buf, i)
            fields.append((fn, wt, v))
        elif wt == 1:
            fields.append((fn, wt, buf[i:i + 8]))
            i += 8
        elif wt == 2:
            ln, i = read_varint(buf, i)
            fields.append((fn, wt, buf[i:i + ln]))
            i += ln
        elif wt == 5:
            fields.append((fn, wt, buf[i:i + 4]))
            i += 4
        else:
            raise ValueError(f"Unsupported protobuf wire type {wt}")
    return fields


def parse_value(raw):
    for fn, wt, v in parse_pb(raw):
        if fn == 1:
            return v.decode('utf-8', 'replace')
        if fn == 2:
            return struct.unpack('<f', v)[0]
        if fn == 3:
            return struct.unpack('<d', v)[0]
        if fn == 4:
            return v if v < (1 << 63) else v - (1 << 64)
        if fn == 5:
            return v
        if fn == 6:
            return decode_zigzag(v)
        if fn == 7:
            return bool(v)
    return None


def parse_packed_varints(raw):
    out = []
    i = 0
    n = len(raw)
    while i < n:
        v, i = read_varint(raw, i)
        out.append(v)
    return out


def decode_geom(ints):
    x = 0
    y = 0
    i = 0
    n = len(ints)
    parts = []
    cur = None
    while i < n:
        cmd_int = ints[i]
        i += 1
        cmd = cmd_int & 7
        cnt = cmd_int >> 3
        if cmd == 1:  # MoveTo
            for _ in range(cnt):
                x += decode_zigzag(ints[i])
                y += decode_zigzag(ints[i + 1])
                i += 2
                cur = [(x, y)]
                parts.append(cur)
        elif cmd == 2:  # LineTo
            for _ in range(cnt):
                x += decode_zigzag(ints[i])
                y += decode_zigzag(ints[i + 1])
                i += 2
                if cur is not None:
                    cur.append((x, y))
        elif cmd == 7:  # ClosePath
            if cur is not None and len(cur) > 0:
                cur.append(cur[0])
    return parts


def decode_mvt(raw):
    if raw[:2] == b'\x1f\x8b':
        raw = gzip.decompress(raw)
    layers = {}
    for fn, wt, v in parse_pb(raw):
        if fn != 3:
            continue
        name = ""
        extent = 4096
        keys = []
        vals = []
        feats_raw = []
        for lfn, lwt, lv in parse_pb(v):
            if lfn == 1:
                name = lv.decode('utf-8')
            elif lfn == 2:
                feats_raw.append(lv)
            elif lfn == 3:
                keys.append(lv.decode('utf-8'))
            elif lfn == 4:
                vals.append(parse_value(lv))
            elif lfn == 5:
                extent = lv
        feats = []
        for fr in feats_raw:
            tags = []
            gtype = 0
            geom = []
            for ffn, fwt, fv in parse_pb(fr):
                if ffn == 2:
                    tags = parse_packed_varints(fv)
                elif ffn == 3:
                    gtype = fv
                elif ffn == 4:
                    geom = parse_packed_varints(fv)
            props = {}
            for k in range(0, len(tags), 2):
                props[keys[tags[k]]] = vals[tags[k + 1]]
            feats.append((gtype, decode_geom(geom), props))
        layers[name] = (extent, feats)
    return layers


def fetch_bytes(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'konbini-3d-baker/1.0'})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read()


def signed_area(pts):
    s = 0.0
    n = len(pts)
    for i in range(n):
        x0, z0 = pts[i]
        x1, z1 = pts[(i + 1) % n]
        s += x0 * z1 - x1 * z0
    return 0.5 * s


def simplify_ring(pts, min_dist=0.5):
    if not pts:
        return []
    # Drop closing duplicate vertex
    ring = list(pts)
    if len(ring) >= 2 and math.hypot(ring[0][0] - ring[-1][0], ring[0][1] - ring[-1][1]) < 0.05:
        ring.pop()
    if len(ring) < 3:
        return []
    out = [ring[0]]
    for p in ring[1:]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= min_dist:
            out.append(p)
    if len(out) >= 2 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) < min_dist:
        out.pop()
    return out if len(out) >= 3 else []


def simplify_line(pts, min_dist=1.5):
    if len(pts) < 2:
        return []
    out = [pts[0]]
    for p in pts[1:-1]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) >= min_dist:
            out.append(p)
    out.append(pts[-1])
    if len(out) < 2:
        return []
    return out


def stable_hash(cx, cz, area):
    v = int(round(cx * 3.1)) * 73856093 ^ int(round(cz * 3.7)) * 19349663 ^ int(round(area * 1.3)) * 83492791
    return v & 0x7FFFFFFF


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def load_dem_tiles(x_range, y_range):
    tiles = {}
    for tx in x_range:
        for ty in y_range:
            url = f"https://cyberjapandata.gsi.go.jp/xyz/dem5a/15/{tx}/{ty}.txt"
            try:
                raw = fetch_bytes(url).decode('utf-8')
            except urllib.error.HTTPError as e:
                print(f"  DEM 15/{tx}/{ty}: HTTP {e.code} (skipped)")
                continue
            except Exception as e:
                print(f"  DEM 15/{tx}/{ty}: {e} (skipped)")
                continue
            rows = []
            for line in raw.splitlines():
                if not line.strip():
                    continue
                row = []
                for v in line.split(','):
                    if v == 'e' or not v.strip():
                        row.append(None)
                    else:
                        row.append(float(v))
                rows.append(row)
            if len(rows) == 256:
                tiles[(tx, ty)] = rows
                print(f"  DEM 15/{tx}/{ty}: loaded 256x256")
    return tiles


def sample_dem_en(dem_tiles, east, north, fallback=70.0):
    lat = LAT0 + north / M_PER_LAT
    lon = LON0 + east / M_PER_LON
    n = 2 ** 15
    fx = (lon + 180.0) / 360.0 * n
    fy = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n
    tx = int(fx)
    ty = int(fy)
    rows = dem_tiles.get((tx, ty))
    if rows is None:
        return None
    px = max(0, min(255, int((fx - tx) * 256)))
    py = max(0, min(255, int((fy - ty) * 256)))
    val = rows[py][px]
    if val is not None:
        return val
    # Tiny neighborhood search for missing ('e') pixels
    for rad in (1, 2, 4):
        vals = []
        for dy in range(-rad, rad + 1):
            ry = py + dy
            if 0 <= ry < 256:
                for dx in range(-rad, rad + 1):
                    rx = px + dx
                    if 0 <= rx < 256 and rows[ry][rx] is not None:
                        vals.append(rows[ry][rx])
        if vals:
            return sum(vals) / len(vals)
    return fallback


def main():
    cx, cy = latlon_to_tile(LAT0, LON0, 16)
    print(f"Origin tile z=16: ({cx}, {cy}), store=(LAT={LAT0}, LON={LON0})")

    # 1. Fetch 9 z=16 optimal_bvmap-v1 tiles
    raw_buildings = []
    raw_roads = []
    raw_rails = []
    raw_annos = []

    for tx in range(cx - 1, cx + 2):
        for ty in range(cy - 1, cy + 2):
            url = f"https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/16/{tx}/{ty}.pbf"
            print(f"Fetching {url} ...")
            raw = fetch_bytes(url)
            layers = decode_mvt(raw)

            if 'BldA' in layers:
                ext, feats = layers['BldA']
                for gt, parts, props in feats:
                    if gt != 3 or not parts or not parts[0]:
                        continue
                    pts = [tile_xy_to_local(tx, ty, px, py, ext) for px, py in parts[0]]
                    raw_buildings.append((pts, props.get('vt_code', 3101)))

            if 'RdCL' in layers:
                ext, feats = layers['RdCL']
                for gt, parts, props in feats:
                    rnk = props.get('vt_rnkwidth', '')
                    for part in parts:
                        if len(part) < 2:
                            continue
                        pts = [tile_xy_to_local(tx, ty, px, py, ext) for px, py in part]
                        raw_roads.append((pts, rnk))

            if 'RailCL' in layers:
                ext, feats = layers['RailCL']
                for gt, parts, props in feats:
                    for part in parts:
                        if len(part) < 2:
                            continue
                        pts = [tile_xy_to_local(tx, ty, px, py, ext) for px, py in part]
                        raw_rails.append(pts)

            if 'Anno' in layers:
                ext, feats = layers['Anno']
                for gt, parts, props in feats:
                    txt = props.get('vt_text')
                    if not txt or not parts or not parts[0]:
                        continue
                    x, z = tile_xy_to_local(tx, ty, parts[0][0][0], parts[0][0][1], ext)
                    raw_annos.append((str(txt), x, z, props.get('vt_code', 0)))

    print(f"Raw features: BldA={len(raw_buildings)}, RdCL={len(raw_roads)}, RailCL={len(raw_rails)}, Anno={len(raw_annos)}")

    # 2. Process buildings with store exclusion, simplification, dedup, classification
    buildings = []
    seen_bld = set()
    bucket_counts = {0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0}
    excluded_store = 0
    excluded_hospital = 0

    for pts, code in raw_buildings:
        ring = simplify_ring(pts, min_dist=0.5)
        if len(ring) < 3:
            continue
        area = abs(signed_area(ring))
        if area < 6.0:
            continue
        cx_b = sum(p[0] for p in ring) / len(ring)
        cz_b = sum(p[1] for p in ring) / len(ring)

        # Clip to 1km x 1km box
        if abs(cx_b) > HALF_SIZE or abs(cz_b) > HALF_SIZE:
            continue

        # Store & parking lot exclusion zone (Ministop 所沢美原町店 occupies real lot cleanly)
        if -11.0 <= cx_b <= 11.0 and -11.0 <= cz_b <= 14.0:
            excluded_store += 1
            continue

        # Exclude demolished pre-2023 buildings inside the new 所沢美原総合病院 parcel
        if 260.0 <= cx_b <= 320.0 and -66.0 <= cz_b <= -2.0:
            excluded_hospital += 1
            continue

        # Deduplicate across tile seams
        dedup_key = (round(cx_b), round(cz_b), int(area // 8))
        if dedup_key in seen_bld:
            continue
        # Also catch 1m grid boundary shift
        dup = False
        for ox in (-1, 0, 1):
            for oz in (-1, 0, 1):
                if (round(cx_b) + ox, round(cz_b) + oz, int(area // 8)) in seen_bld:
                    dup = True
                    break
            if dup:
                break
        if dup:
            continue
        seen_bld.add(dedup_key)

        h = stable_hash(cx_b, cz_b, area)

        # Classify into 7 architectural buckets:
        # 0: school (美原小学校 校舎・玄関棟 / 美原中学校)
        # 1: house_light
        # 2: house_warm
        # 3: apartment / mid-rise concrete
        # 4: commercial_near (along main avenue z in [24, 52], |x| < 180)
        # 5: school_gym (美原小学校 体育館 — arched barrel-vault roof)
        # 6: hero_condo (オハナ 新所沢 — 10-story condominium directly north of hospital)
        is_hero_condo = (320.0 <= cx_b <= 354.0 and -115.0 <= cz_b <= 12.0 and area >= 1200.0)
        is_mihara_gym = (12.0 <= cx_b <= 56.0 and 28.0 <= cz_b <= 58.0 and area >= 400.0)
        is_mihara_elem = (52.0 <= cx_b <= 165.0 and 35.0 <= cz_b <= 145.0 and area >= 55.0)
        is_mihara_jhs = (90.0 <= cx_b <= 220.0 and 155.0 <= cz_b <= 250.0 and area >= 220.0)

        if is_hero_condo:
            bucket = 6
            height = 31.5
        elif is_mihara_gym:
            bucket = 5
            height = 10.0
        elif is_mihara_elem or is_mihara_jhs:
            bucket = 0
            if 170.0 <= cx_b <= 205.0:
                height = 9.5
            else:
                height = 11.5 + (h % 21) * 0.1  # 11.5 - 13.5m
        elif code in (3102, 3112):
            if 24.0 <= cz_b <= 52.0 and abs(cx_b) < 180.0:
                bucket = 4
                height = 9.0 + min(5.5, (area / 350.0) * 3.0) + (h % 16) * 0.1
            else:
                bucket = 3
                height = 10.5 + min(8.5, (area / 450.0) * 4.5) + (h % 21) * 0.1
        elif 24.0 <= cz_b <= 52.0 and abs(cx_b) < 180.0 and code == 3101 and area >= 45.0:
            bucket = 4
            height = 7.5 + min(5.0, (area / 200.0) * 2.5) + (h % 21) * 0.1
        elif code == 3111:
            bucket = 2
            height = 3.2 + (h % 9) * 0.1  # 3.2 - 4.0m sheds
        else:
            if (h & 1) == 0:
                bucket = 1
                height = 5.8 + (h % 19) * 0.1  # 5.8 - 7.6m
            else:
                bucket = 2
                height = 5.4 + (h % 29) * 0.1  # 5.4 - 8.2m

        bucket_counts[bucket] += 1
        rec = [bucket, int(round(height * 10))]
        for px, pz in ring:
            rec.append(int(round(px * 10)))
            rec.append(int(round(pz * 10)))
        buildings.append(rec)

    # 3. Process roads
    width_map = {
        '19.5m以上': (150, 2),
        '13m-19.5m未満': (115, 2),
        '5.5m-13m未満': (78, 1),
        '3m-5.5m未満': (46, 0),
        '3m未満': (28, 0),
    }
    roads = []
    seen_rd = set()
    for pts, rnk in raw_roads:
        # Keep segments touching the clipped square
        if not any(abs(p[0]) <= ROAD_CLIP and abs(p[1]) <= ROAD_CLIP for p in pts):
            continue
        simp = simplify_line(pts, min_dist=1.5)
        if len(simp) < 2:
            continue
        # Clamp individual vertices softly to ±ROAD_CLIP
        clamped = [(max(-ROAD_CLIP, min(ROAD_CLIP, p[0])), max(-ROAD_CLIP, min(ROAD_CLIP, p[1]))) for p in simp]
        # Skip tiny segments strictly inside store interior
        if all(abs(p[0]) < 7.5 and -6.5 <= p[1] <= 6.0 for p in clamped):
            continue
        # Deduplicate identical road polylines across tile seams
        sig = (rnk, round(clamped[0][0]), round(clamped[0][1]), round(clamped[-1][0]), round(clamped[-1][1]))
        rev = (rnk, round(clamped[-1][0]), round(clamped[-1][1]), round(clamped[0][0]), round(clamped[0][1]))
        if sig in seen_rd or rev in seen_rd:
            continue
        seen_rd.add(sig)

        w10, cls = width_map.get(rnk, (32, 0))
        rec = [w10, cls]
        for px, pz in clamped:
            rec.append(int(round(px * 10)))
            rec.append(int(round(pz * 10)))
        roads.append(rec)

    # 4. Process railways (西武新宿線)
    rails = []
    for pts in raw_rails:
        if not any(abs(p[0]) <= ROAD_CLIP and abs(p[1]) <= ROAD_CLIP for p in pts):
            continue
        simp = simplify_line(pts, min_dist=2.0)
        if len(simp) < 2:
            continue
        rec = []
        for px, pz in simp:
            x = max(-ROAD_CLIP, min(ROAD_CLIP, px))
            z = max(-ROAD_CLIP, min(ROAD_CLIP, pz))
            rec.append(int(round(x * 10)))
            rec.append(int(round(z * 10)))
        rails.append(rec)

    # 5. Process named landmarks
    landmarks = []
    seen_lm = set()
    for txt, x, z, code in raw_annos:
        if abs(x) > HALF_SIZE or abs(z) > HALF_SIZE:
            continue
        key = (txt, round(x / 15), round(z / 15))
        if key in seen_lm:
            continue
        seen_lm.add(key)
        landmarks.append({
            'name': txt,
            'x': round(x, 1),
            'z': round(z, 1),
            'code': code,
        })

    # 6. Sample DEM5A 41x41 elevation grid
    d_lat = 700.0 / M_PER_LAT
    d_lon = 700.0 / M_PER_LON
    dx_min, dy_max = latlon_to_tile(LAT0 - d_lat, LON0 - d_lon, 15)
    dx_max, dy_min = latlon_to_tile(LAT0 + d_lat, LON0 + d_lon, 15)
    print(f"Loading DEM5A z=15 tiles: x={dx_min}..{dx_max}, y={dy_min}..{dy_max}")
    dem_tiles = load_dem_tiles(range(dx_min, dx_max + 1), range(dy_min, dy_max + 1))

    all_valid = [v for rows in dem_tiles.values() for row in rows for v in row if v is not None]
    avg_h = sum(all_valid) / len(all_valid) if all_valid else 70.0
    e0, n0 = local_to_en(0.0, 0.0)
    h0 = sample_dem_en(dem_tiles, e0, n0, fallback=avg_h)
    if h0 is None:
        h0 = avg_h
    print(f"DEM origin elevation h0={h0:.2f}m (avg={avg_h:.2f}m)")

    grid_n = 41
    step = (HALF_SIZE * 2.0) / (grid_n - 1)  # 25.0m
    dem_cm = []
    for gz in range(grid_n):
        z = -HALF_SIZE + gz * step
        for gx in range(grid_n):
            x = -HALF_SIZE + gx * step
            e, n = local_to_en(x, z)
            h_val = sample_dem_en(dem_tiles, e, n, fallback=h0)
            if h_val is None:
                h_val = h0
            dy = (h_val - h0) * smoothstep(26.0, 70.0, math.hypot(x, z))
            dem_cm.append(int(round(dy * 100)))

    # 7. Diagnostics: verify front avenue & key landmarks
    print("\n--- Alignment Verification ---")
    front_segs = []
    for rd in roads:
        w10, cls = rd[0], rd[1]
        if cls >= 1:
            pts = [(rd[i] * 0.1, rd[i + 1] * 0.1) for i in range(2, len(rd), 2)]
            if any(abs(p[0]) < 25 and 5 <= p[1] <= 35 for p in pts):
                front_segs.append((w10 * 0.1, pts[0], pts[-1]))
    for w, p0, p1 in front_segs[:6]:
        print(f"  Front arterial w={w:.1f}m: ({p0[0]:.1f},{p0[1]:.1f}) -> ({p1[0]:.1f},{p1[1]:.1f})")

    for lm in landmarks:
        if any(k in lm['name'] for k in ('美原小学校', '美原中学校', '新所沢駅', '所沢北', '美原郵便局', 'リハビリ')):
            print(f"  Landmark: {lm['name']} @ (x={lm['x']:.1f}, z={lm['z']:.1f}) code={lm['code']}")

    # 7b. Bake twilight-graded GSI seamlessphoto orthophoto (skip if already baked & >100KB unless --force-ortho)
    force_ortho = '--force-ortho' in sys.argv
    if os.path.exists(ORTHO_OUT_PATH) and os.path.getsize(ORTHO_OUT_PATH) > 100 * 1024 and not force_ortho:
        print(f"\nReusing existing orthophoto: {ORTHO_OUT_PATH} ({os.path.getsize(ORTHO_OUT_PATH):,} bytes)")
    else:
        print("\nBaking GSI seamlessphoto orthophoto ...")
        def local_to_tile_f(lx, lz, z):
            east, north = local_to_en(lx, lz)
            lat = LAT0 + north / M_PER_LAT
            lon = LON0 + east / M_PER_LON
            n = 2 ** z
            fx = (lon + 180.0) / 360.0 * n
            fy = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n
            return fx, fy

        corners = [(-520.0, -520.0), (520.0, -520.0), (520.0, 520.0), (-520.0, 520.0)]
        c_tiles = [local_to_tile_f(x, z, ORTHO_ZOOM) for x, z in corners]
        ox_min = int(math.floor(min(t[0] for t in c_tiles)))
        ox_max = int(math.floor(max(t[0] for t in c_tiles)))
        oy_min = int(math.floor(min(t[1] for t in c_tiles)))
        oy_max = int(math.floor(max(t[1] for t in c_tiles)))
        mw = (ox_max - ox_min + 1) * 256
        mh = (oy_max - oy_min + 1) * 256
        print(f"  Ortho z={ORTHO_ZOOM} tiles: x={ox_min}..{ox_max}, y={oy_min}..{oy_max} ({mw}x{mh} mosaic)")
        mosaic = Image.new('RGB', (mw, mh), (40, 48, 56))
        fetched = 0
        for tx in range(ox_min, ox_max + 1):
            for ty in range(oy_min, oy_max + 1):
                url = f"https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{ORTHO_ZOOM}/{tx}/{ty}.jpg"
                try:
                    raw = fetch_bytes(url)
                    tile_im = Image.open(io.BytesIO(raw)).convert('RGB')
                    mosaic.paste(tile_im, ((tx - ox_min) * 256, (ty - oy_min) * 256))
                    fetched += 1
                except Exception as e:
                    print(f"  Ortho {ORTHO_ZOOM}/{tx}/{ty} err: {e}")
        print(f"  Fetched {fetched} orthophoto tiles")

        def local_to_mosaic_px(lx, lz):
            fx, fy = local_to_tile_f(lx, lz, ORTHO_ZOOM)
            return (fx - ox_min) * 256.0, (fy - oy_min) * 256.0

        sx0, sy0 = local_to_mosaic_px(-HALF_SIZE, -HALF_SIZE)
        sx1, sy1 = local_to_mosaic_px(HALF_SIZE, -HALF_SIZE)
        sx2, sy2 = local_to_mosaic_px(-HALF_SIZE, HALF_SIZE)
        span = float(ORTHO_SIZE - 1)
        aff = (
            (sx1 - sx0) / span, (sx2 - sx0) / span, sx0,
            (sy1 - sy0) / span, (sy2 - sy0) / span, sy0,
        )
        warped = mosaic.transform(
            (ORTHO_SIZE, ORTHO_SIZE),
            Image.Transform.AFFINE,
            aff,
            resample=Image.Resampling.BILINEAR,
        )

        m_px = int(round(((-2.8 + HALF_SIZE) / (2.0 * HALF_SIZE)) * span))
        m_py = int(round(((-3.6 + HALF_SIZE) / (2.0 * HALF_SIZE)) * span))
        print(f"  Ministop pin (-2.8, -3.6) -> ortho pixel ({m_px}, {m_py})")

        r, g, b = warped.split()
        r = r.point(lambda v: min(255, int(v * 0.94)))
        g = g.point(lambda v: min(255, int(v * 0.95)))
        b = b.point(lambda v: min(255, int(v * 0.90)))
        graded = Image.merge('RGB', (r, g, b))
        graded = ImageEnhance.Contrast(graded).enhance(1.06)
        graded = ImageEnhance.Color(graded).enhance(0.96)
        os.makedirs(os.path.dirname(ORTHO_OUT_PATH), exist_ok=True)
        graded.save(ORTHO_OUT_PATH, 'WEBP', quality=78, method=4)
        ortho_bytes = os.path.getsize(ORTHO_OUT_PATH)
        print(f"  Saved {ORTHO_OUT_PATH}: {ortho_bytes:,} bytes ({ortho_bytes / 1024:.1f} KB)")
        if ortho_bytes > 520 * 1024:
            print("  Re-saving at quality=70 to stay compact ...")
            graded.save(ORTHO_OUT_PATH, 'WEBP', quality=70, method=4)
            ortho_bytes = os.path.getsize(ORTHO_OUT_PATH)
            print(f"  Re-saved: {ortho_bytes:,} bytes ({ortho_bytes / 1024:.1f} KB)")

    # 8. Write compact JSON
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    payload = {
        'meta': {
            'originLat': LAT0,
            'originLon': LON0,
            'shiftE': SHIFT_E,
            'shiftN': SHIFT_N,
            'thetaDeg': round(math.degrees(THETA), 2),
            'halfSize': int(HALF_SIZE),
            'ortho': {
                'halfSize': int(HALF_SIZE),
                'size': ORTHO_SIZE,
            },
            'hospitalLot': {
                'name': '所沢美原総合病院',
                'cx': 290.0,
                'cz': -32.0,
                'minX': 266.0,
                'maxX': 314.0,
                'minZ': -56.0,
                'maxZ': -8.0,
                'h': 28.0,
            },
            'overpass': {
                'name': '弥生町歩道橋',
                'A': [-137.0, -28.9],
                'B': [-144.7, -9.6],
                'C': [-163.4, 7.4],
                'D': [-176.7, -17.9],
            },
            'source': '国土地理院 最適化ベクトルタイル(optimal_bvmap-v1) / 基盤地図情報5mメッシュ標高(dem5a) / シームレス空中写真(seamlessphoto)',
        },
        'b': buildings,
        'r': roads,
        'rail': rails,
        'landmarks': landmarks,
        'dem': {
            'n': grid_n,
            'step': step,
            'originM': round(h0, 2),
            'cm': dem_cm,
        },
    }
    text = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        f.write(text)

    size_bytes = os.path.getsize(OUT_PATH)
    print(f"\nBaked: {OUT_PATH}")
    print(f"  Size: {size_bytes:,} bytes ({size_bytes / 1024:.1f} KB)")
    print(f"  Buildings: {len(buildings)} (excluded store={excluded_store}, hospital_old={excluded_hospital}, buckets={bucket_counts})")
    print(f"  Roads: {len(roads)}, Railways: {len(rails)}, Landmarks: {len(landmarks)}")
    if len(buildings) < 500:
        print("ERROR: fewer than 500 buildings baked!", file=sys.stderr)
        sys.exit(2)


def local_to_tile_f(lx, lz, z):
    east, north = local_to_en(lx, lz)
    lat = LAT0 + north / M_PER_LAT
    lon = LON0 + east / M_PER_LON
    n = 2 ** z
    fx = (lon + 180.0) / 360.0 * n
    fy = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n
    return fx, fy


def tile_xy_to_local_z(tx, ty, px, py, ext, z):
    lat, lon = tile_to_latlon(tx + px / ext, ty + py / ext, z)
    east = (lon - LON0) * M_PER_LON
    north = (lat - LAT0) * M_PER_LAT
    return en_to_local(east, north)


def bake_4km_expansion(origin_h0=71.58):
    print("\n=== Baking 4km x 4km outer Tokorozawa road network ===")
    dlat = 2100.0 / M_PER_LAT
    dlon = 2100.0 / M_PER_LON
    x0, y1 = latlon_to_tile(LAT0 - dlat, LON0 - dlon, 14)
    x1, y0 = latlon_to_tile(LAT0 + dlat, LON0 + dlon, 14)
    print(f"Fetching optimal_bvmap-v1 z=14: x={x0}..{x1}, y={y0}..{y1} ({(x1-x0+1)*(y1-y0+1)} tiles)")

    width_map = {
        '19.5m以上': (15, 2),
        '13m-19.5m未満': (12, 2),
        '5.5m-13m未満': (8, 1),
        '3m-5.5m未満': (5, 0),
    }
    outer_roads = []
    seen_rd = set()
    outer_rails = []
    seen_rl = set()
    outer_landmarks = []
    seen_lm = set()

    for tx in range(x0, x1 + 1):
        for ty in range(y0, y1 + 1):
            url = f"https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/14/{tx}/{ty}.pbf"
            raw = fetch_bytes(url)
            layers = decode_mvt(raw)

            if 'RdCL' in layers:
                ext, feats = layers['RdCL']
                for gt, parts, props in feats:
                    rnk = props.get('vt_rnkwidth', '')
                    if rnk not in width_map:
                        continue  # Skip narrow <3m alleys outside 1km core
                    w_m, cls = width_map[rnk]
                    for part in parts:
                        if len(part) < 2:
                            continue
                        pts = [tile_xy_to_local_z(tx, ty, px, py, ext, 14) for px, py in part]
                        if not any(abs(p[0]) <= OUTER_ROAD_CLIP and abs(p[1]) <= OUTER_ROAD_CLIP for p in pts):
                            continue
                        # Keep only polylines extending outside the inner ±485m core
                        if all(abs(p[0]) < 485.0 and abs(p[1]) < 485.0 for p in pts):
                            continue
                        simp = simplify_line(pts, min_dist=4.5)
                        if len(simp) < 2:
                            continue
                        clamped = [
                            (int(round(max(-OUTER_ROAD_CLIP, min(OUTER_ROAD_CLIP, p[0])))),
                             int(round(max(-OUTER_ROAD_CLIP, min(OUTER_ROAD_CLIP, p[1])))))
                            for p in simp
                        ]
                        if clamped[0] == clamped[-1] and len(clamped) == 2:
                            continue
                        sig = (cls, clamped[0][0], clamped[0][1], clamped[-1][0], clamped[-1][1])
                        rev = (cls, clamped[-1][0], clamped[-1][1], clamped[0][0], clamped[0][1])
                        if sig in seen_rd or rev in seen_rd:
                            continue
                        seen_rd.add(sig)
                        rec = [w_m, cls]
                        for px, pz in clamped:
                            rec.append(px)
                            rec.append(pz)
                        outer_roads.append(rec)

            if 'RailCL' in layers:
                ext, feats = layers['RailCL']
                for gt, parts, props in feats:
                    for part in parts:
                        if len(part) < 2:
                            continue
                        pts = [tile_xy_to_local_z(tx, ty, px, py, ext, 14) for px, py in part]
                        if not any(abs(p[0]) <= OUTER_ROAD_CLIP and abs(p[1]) <= OUTER_ROAD_CLIP for p in pts):
                            continue
                        simp = simplify_line(pts, min_dist=8.0)
                        if len(simp) < 2:
                            continue
                        clamped = [
                            (int(round(max(-OUTER_ROAD_CLIP, min(OUTER_ROAD_CLIP, p[0])))),
                             int(round(max(-OUTER_ROAD_CLIP, min(OUTER_ROAD_CLIP, p[1])))))
                            for p in simp
                        ]
                        sig = (clamped[0][0] // 8, clamped[0][1] // 8, clamped[-1][0] // 8, clamped[-1][1] // 8)
                        rev = (clamped[-1][0] // 8, clamped[-1][1] // 8, clamped[0][0] // 8, clamped[0][1] // 8)
                        if sig in seen_rl or rev in seen_rl:
                            continue
                        seen_rl.add(sig)
                        rec = []
                        for px, pz in clamped:
                            rec.append(px)
                            rec.append(pz)
                        outer_rails.append(rec)

            if 'Anno' in layers:
                ext, feats = layers['Anno']
                for gt, parts, props in feats:
                    txt = str(props.get('vt_text') or '')
                    if not txt or not parts or not parts[0]:
                        continue
                    if not any(k in txt for k in ('駅', '公園', '市役所', '高校', '病院', '航空', '体育館', '小学校', '中学校')):
                        continue
                    lx, lz = tile_xy_to_local_z(tx, ty, parts[0][0][0], parts[0][0][1], ext, 14)
                    if abs(lx) > OUTER_HALF or abs(lz) > OUTER_HALF:
                        continue
                    k = (txt, round(lx / 40), round(lz / 40))
                    if k in seen_lm:
                        continue
                    seen_lm.add(k)
                    outer_landmarks.append({'name': txt, 'x': int(round(lx)), 'z': int(round(lz))})

    # Load DEM z=14 TXT tiles covering ±2,150m
    print(f"Fetching DEM z=14 tiles ...")
    dem14 = {}
    dx0, dy1 = latlon_to_tile(LAT0 - 2200.0 / M_PER_LAT, LON0 - 2200.0 / M_PER_LON, 14)
    dx1, dy0 = latlon_to_tile(LAT0 + 2200.0 / M_PER_LAT, LON0 + 2200.0 / M_PER_LON, 14)
    for tx in range(dx0, dx1 + 1):
        for ty in range(dy0, dy1 + 1):
            url = f"https://cyberjapandata.gsi.go.jp/xyz/dem/14/{tx}/{ty}.txt"
            try:
                raw = fetch_bytes(url).decode('utf-8')
                rows = [[None if (v == 'e' or not v.strip()) else float(v) for v in ln.split(',')] for ln in raw.splitlines() if ln.strip()]
                if len(rows) == 256:
                    dem14[(tx, ty)] = rows
                    print(f"  DEM14 {tx}/{ty}: loaded")
            except Exception as e:
                print(f"  DEM14 {tx}/{ty} skipped: {e}")

    def sample_dem14_local(lx, lz):
        fx, fy = local_to_tile_f(lx, lz, 14)
        tx, ty = int(fx), int(fy)
        rows = dem14.get((tx, ty))
        if rows is None:
            return origin_h0
        px = max(0, min(255, int((fx - tx) * 256)))
        py = max(0, min(255, int((fy - ty) * 256)))
        val = rows[py][px]
        return val if val is not None else origin_h0

    gn = 41
    gstep = (OUTER_HALF * 2.0) / (gn - 1)  # 100.0m
    outer_dem_cm = []
    for gz in range(gn):
        z = -OUTER_HALF + gz * gstep
        for gx in range(gn):
            x = -OUTER_HALF + gx * gstep
            hv = sample_dem14_local(x, z)
            dy = (hv - origin_h0) * smoothstep(26.0, 90.0, math.hypot(x, z))
            outer_dem_cm.append(int(round(dy * 100)))

    payload = {
        'meta': {
            'halfSize': int(OUTER_HALF),
            'originM': round(origin_h0, 2),
            'source': '国土地理院 最適化ベクトルタイル(optimal_bvmap-v1 z=14) / 基盤地図情報10m標高(dem z=14) / シームレス空中写真(seamlessphoto z=15)',
        },
        'r': outer_roads,
        'rail': outer_rails,
        'landmarks': outer_landmarks,
        'dem': {
            'n': gn,
            'step': gstep,
            'cm': outer_dem_cm,
        },
    }
    os.makedirs(os.path.dirname(OUTER_OUT_PATH), exist_ok=True)
    with open(OUTER_OUT_PATH, 'w', encoding='utf-8') as f:
        f.write(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))
    sz = os.path.getsize(OUTER_OUT_PATH)
    print(f"Baked 4km roads: {OUTER_OUT_PATH} ({sz:,} bytes / {sz / 1024:.1f} KB)")
    print(f"  Outer roads: {len(outer_roads)}, rails: {len(outer_rails)}, landmarks: {len(outer_landmarks)}")
    for lm in outer_landmarks:
        print(f"    Landmark: {lm['name']} @ ({lm['x']}, {lm['z']})")

    # Bake 4km twilight-graded orthophoto (z=15 seamlessphoto -> 2048x2048 WebP)
    force_ortho = '--force-ortho' in sys.argv
    if os.path.exists(OUTER_ORTHO_PATH) and os.path.getsize(OUTER_ORTHO_PATH) > 100 * 1024 and not force_ortho:
        print(f"Reusing existing 4km orthophoto: {OUTER_ORTHO_PATH} ({os.path.getsize(OUTER_ORTHO_PATH):,} bytes)")
        return

    corners = [(-2100.0, -2100.0), (2100.0, -2100.0), (2100.0, 2100.0), (-2100.0, 2100.0)]
    c_tiles = [local_to_tile_f(x, z, OUTER_ORTHO_ZOOM) for x, z in corners]
    ox_min = int(math.floor(min(t[0] for t in c_tiles)))
    ox_max = int(math.floor(max(t[0] for t in c_tiles)))
    oy_min = int(math.floor(min(t[1] for t in c_tiles)))
    oy_max = int(math.floor(max(t[1] for t in c_tiles)))
    mw = (ox_max - ox_min + 1) * 256
    mh = (oy_max - oy_min + 1) * 256
    print(f"Baking 4km ortho z={OUTER_ORTHO_ZOOM}: x={ox_min}..{ox_max}, y={oy_min}..{oy_max} ({mw}x{mh} mosaic)")
    mosaic = Image.new('RGB', (mw, mh), (40, 48, 56))
    ok = 0
    for tx in range(ox_min, ox_max + 1):
        for ty in range(oy_min, oy_max + 1):
            url = f"https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{OUTER_ORTHO_ZOOM}/{tx}/{ty}.jpg"
            try:
                tile_im = Image.open(io.BytesIO(fetch_bytes(url))).convert('RGB')
                mosaic.paste(tile_im, ((tx - ox_min) * 256, (ty - oy_min) * 256))
                ok += 1
            except Exception as e:
                print(f"  4km ortho {tx}/{ty} err: {e}")
    print(f"  Fetched {ok} tiles")

    def l2m(lx, lz):
        fx, fy = local_to_tile_f(lx, lz, OUTER_ORTHO_ZOOM)
        return (fx - ox_min) * 256.0, (fy - oy_min) * 256.0

    sx0, sy0 = l2m(-OUTER_HALF, -OUTER_HALF)
    sx1, sy1 = l2m(OUTER_HALF, -OUTER_HALF)
    sx2, sy2 = l2m(-OUTER_HALF, OUTER_HALF)
    span = float(ORTHO_SIZE - 1)
    aff = ((sx1 - sx0) / span, (sx2 - sx0) / span, sx0, (sy1 - sy0) / span, (sy2 - sy0) / span, sy0)
    warped = mosaic.transform((ORTHO_SIZE, ORTHO_SIZE), Image.Transform.AFFINE, aff, resample=Image.Resampling.BILINEAR)
    r, g, b = warped.split()
    r = r.point(lambda v: min(232, max(16, int(14 + v * 0.78))))
    g = g.point(lambda v: min(230, max(18, int(15 + v * 0.77))))
    b = b.point(lambda v: min(214, max(14, int(10 + v * 0.68))))
    graded = ImageEnhance.Color(ImageEnhance.Contrast(Image.merge('RGB', (r, g, b))).enhance(1.12)).enhance(1.06)
    graded.save(OUTER_ORTHO_PATH, 'WEBP', quality=76, method=4)
    osz = os.path.getsize(OUTER_ORTHO_PATH)
    if osz > 520 * 1024:
        graded.save(OUTER_ORTHO_PATH, 'WEBP', quality=66, method=4)
        osz = os.path.getsize(OUTER_ORTHO_PATH)
    print(f"Saved 4km orthophoto: {OUTER_OUT_PATH} ({osz:,} bytes / {osz / 1024:.1f} KB)")


def bake_only_orthos():
    def local_to_tile_f_inner(lx, lz, z):
        east, north = local_to_en(lx, lz)
        lat = LAT0 + north / M_PER_LAT
        lon = LON0 + east / M_PER_LON
        n = 2 ** z
        fx = (lon + 180.0) / 360.0 * n
        fy = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n
        return fx, fy

    for label, half_sz, z, out_fp, q_hi, q_lo in [
        ('1km', HALF_SIZE, ORTHO_ZOOM, ORTHO_OUT_PATH, 78, 70),
        ('4km', OUTER_HALF, OUTER_ORTHO_ZOOM, OUTER_OUT_PATH.replace('mihara_4km_roads.json', 'mihara_ortho_4km.webp'), 74, 64),
    ]:
        pad = half_sz + 60.0
        corners = [(-pad, -pad), (pad, -pad), (pad, pad), (-pad, pad)]
        c_tiles = [local_to_tile_f_inner(x, zc, z) for x, zc in corners]
        ox_min = int(math.floor(min(t[0] for t in c_tiles)))
        ox_max = int(math.floor(max(t[0] for t in c_tiles)))
        oy_min = int(math.floor(min(t[1] for t in c_tiles)))
        oy_max = int(math.floor(max(t[1] for t in c_tiles)))
        mw = (ox_max - ox_min + 1) * 256
        mh = (oy_max - oy_min + 1) * 256
        print(f"Baking natural-daylight {label} ortho z={z}: x={ox_min}..{ox_max}, y={oy_min}..{oy_max} ({mw}x{mh})")
        mosaic = Image.new('RGB', (mw, mh), (120, 124, 118))
        ok = 0
        for tx in range(ox_min, ox_max + 1):
            for ty in range(oy_min, oy_max + 1):
                url = f"https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{tx}/{ty}.jpg"
                try:
                    tile_im = Image.open(io.BytesIO(fetch_bytes(url))).convert('RGB')
                    mosaic.paste(tile_im, ((tx - ox_min) * 256, (ty - oy_min) * 256))
                    ok += 1
                except Exception as e:
                    print(f"  {label} ortho {tx}/{ty} err: {e}")
        print(f"  Fetched {ok} tiles")

        def l2m(lx, lz):
            fx, fy = local_to_tile_f_inner(lx, lz, z)
            return (fx - ox_min) * 256.0, (fy - oy_min) * 256.0

        sx0, sy0 = l2m(-half_sz, -half_sz)
        sx1, sy1 = l2m(half_sz, -half_sz)
        sx2, sy2 = l2m(-half_sz, half_sz)
        span = float(ORTHO_SIZE - 1)
        aff = ((sx1 - sx0) / span, (sx2 - sx0) / span, sx0, (sy1 - sy0) / span, (sy2 - sy0) / span, sy0)
        warped = mosaic.transform((ORTHO_SIZE, ORTHO_SIZE), Image.Transform.AFFINE, aff, resample=Image.Resampling.BILINEAR)
        r, g, b = warped.split()
        r = r.point(lambda v: min(232, max(16, int(14 + v * 0.78))))
        g = g.point(lambda v: min(230, max(18, int(15 + v * 0.77))))
        b = b.point(lambda v: min(214, max(14, int(10 + v * 0.68))))
        graded = ImageEnhance.Color(ImageEnhance.Contrast(Image.merge('RGB', (r, g, b))).enhance(1.12)).enhance(1.06)
        os.makedirs(os.path.dirname(out_fp), exist_ok=True)
        graded.save(out_fp, 'WEBP', quality=q_hi, method=4)
        sz = os.path.getsize(out_fp)
        if sz > 520 * 1024:
            graded.save(out_fp, 'WEBP', quality=q_lo, method=4)
            sz = os.path.getsize(out_fp)
        print(f"  Saved {out_fp}: {sz:,} bytes ({sz / 1024:.1f} KB)")


if __name__ == '__main__':
    if '--only-ortho' in sys.argv:
        bake_only_orthos()
    elif '--only-4km' in sys.argv:
        bake_4km_expansion(71.58)
    else:
        main()
        if '--skip-4km' not in sys.argv:
            bake_4km_expansion(71.58)
