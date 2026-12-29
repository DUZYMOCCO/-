"""Bake nearby pilot placeholder residential houses strictly inside stage=1 plan blocks.

Pure Python stdlib (no shapely required).
Outputs: assets/map/placeholder-houses-near.json
"""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLAN_DIR = ROOT / "assets" / "map" / "plan"
OUT_PATH = ROOT / "assets" / "map" / "placeholder-houses-near.json"

CORE_HALF = 510.0       # Never intrude into the 1km detailed core (±500m + 10m margin)
PILOT_BLOCK_R = 1050.0  # Include stage=1 blocks whose centroid is within ±1050m
PILOT_HOUSE_R = 1080.0  # Hard bound for emitted house centers
MIN_BLOCK_AREA = 180.0
LARGE_BLOCK_AREA = 50000.0
ROAD_STRIP_DEPTH = 75.0
STEP_U = 20.0
STEP_V = 22.0
MAX_HOUSES = 1100


def hash_u32(a: int, b: int, c: int) -> int:
    x = (a * 374761393 + b * 668265263 + c * 2147483647) & 0xFFFFFFFF
    x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
    return (x ^ (x >> 16)) & 0xFFFFFFFF


def ring_area(ring):
    s = 0.0
    n = len(ring)
    for i in range(n):
        x0, z0 = ring[i]
        x1, z1 = ring[(i + 1) % n]
        s += x0 * z1 - x1 * z0
    return abs(s) * 0.5


def point_in_ring(x: float, z: float, ring) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, zi = ring[i]
        xj, zj = ring[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def point_in_poly(x: float, z: float, rings) -> bool:
    if not point_in_ring(x, z, rings[0]):
        return False
    for hole in rings[1:]:
        if point_in_ring(x, z, hole):
            return False
    return True


def dist_sq_point_segment(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
    dx = bx - ax
    dz = bz - az
    l2 = dx * dx + dz * dz
    if l2 < 1e-9:
        return (px - ax) * (px - ax) + (pz - az) * (pz - az)
    t = ((px - ax) * dx + (pz - az) * dz) / l2
    if t < 0.0:
        t = 0.0
    elif t > 1.0:
        t = 1.0
    qx = ax + t * dx
    qz = az + t * dz
    return (px - qx) * (px - qx) + (pz - qz) * (pz - qz)


def min_dist_to_rings(x: float, z: float, rings) -> float:
    best = float("inf")
    for ring in rings:
        n = len(ring)
        for i in range(n):
            ax, az = ring[i]
            bx, bz = ring[(i + 1) % n]
            d2 = dist_sq_point_segment(x, z, ax, az, bx, bz)
            if d2 < best:
                best = d2
    return math.sqrt(best)


def longest_edge_yaw(ring) -> float:
    best_l2 = -1.0
    best_yaw = 0.0
    n = len(ring)
    for i in range(n):
        ax, az = ring[i]
        bx, bz = ring[(i + 1) % n]
        dx = bx - ax
        dz = bz - az
        l2 = dx * dx + dz * dz
        if l2 > best_l2:
            best_l2 = l2
            best_yaw = math.atan2(dz, dx)
    # Normalize into [-pi/2, pi/2)
    while best_yaw >= math.pi * 0.5:
        best_yaw -= math.pi
    while best_yaw < -math.pi * 0.5:
        best_yaw += math.pi
    return best_yaw


def main():
    city = json.loads((PLAN_DIR / "city.json").read_text(encoding="utf-8"))
    scale = float(city.get("scale", 4))
    local = json.loads((PLAN_DIR / "local.json").read_text(encoding="utf-8"))

    blocks = []
    block_idx_map = {}
    candidates = []

    for row in local:
        ti, serial, stage = int(row[0]), int(row[1]), int(row[2])
        if stage != 1:
            continue
        raw_rings = row[3:]
        if not raw_rings or len(raw_rings[0]) < 6:
            continue
        rings = []
        for rr in raw_rings:
            pts = [(rr[i] / scale, rr[i + 1] / scale) for i in range(0, len(rr), 2)]
            if len(pts) >= 3:
                rings.append(pts)
        if not rings:
            continue

        outer = rings[0]
        cx = sum(p[0] for p in outer) / len(outer)
        cz = sum(p[1] for p in outer) / len(outer)
        if max(abs(cx), abs(cz)) > PILOT_BLOCK_R:
            continue

        area = ring_area(outer)
        if area < MIN_BLOCK_AREA:
            continue
        is_large = area > LARGE_BLOCK_AREA

        base_yaw = longest_edge_yaw(outer)
        cu = math.cos(base_yaw)
        su = math.sin(base_yaw)
        # Rotate polygon bbox into (u, v) frame aligned to the longest edge
        us = [p[0] * cu + p[1] * su for p in outer]
        vs = [-p[0] * su + p[1] * cu for p in outer]
        u_min, u_max = min(us), max(us)
        v_min, v_max = min(vs), max(vs)

        block_key = f"{ti}-{serial:03d}"
        local_idx = 0

        u = u_min + STEP_U * 0.5
        iu = 0
        while u <= u_max - 4.0:
            v = v_min + STEP_V * 0.5
            iv = 0
            while v <= v_max - 4.0:
                h = hash_u32(ti * 1000 + serial, iu, iv)
                ju = (((h & 0xFF) / 255.0) - 0.5) * 3.0
                jv = ((((h >> 8) & 0xFF) / 255.0) - 0.5) * 3.0
                uu = u + ju
                vv = v + jv
                x = uu * cu - vv * su
                z = uu * su + vv * cu

                # Core exclusion and pilot radius check
                if (abs(x) >= CORE_HALF or abs(z) >= CORE_HALF) and max(abs(x), abs(z)) <= PILOT_HOUSE_R:
                    if point_in_poly(x, z, rings):
                        is_apt = ((h >> 16) % 100) < 12
                        if is_apt:
                            w = 9.8 + ((h >> 18) % 31) * 0.1      # 9.8 .. 12.8 m
                            d = 7.2 + ((h >> 22) % 19) * 0.1      # 7.2 .. 9.0 m
                            ht = 8.2 + ((h >> 26) % 15) * 0.1     # 8.2 .. 9.6 m
                        else:
                            w = 7.2 + ((h >> 18) % 31) * 0.1      # 7.2 .. 10.2 m
                            d = 6.2 + ((h >> 22) % 25) * 0.1      # 6.2 .. 8.6 m
                            ht = 5.4 + ((h >> 26) % 17) * 0.1     # 5.4 .. 7.0 m
                        margin = math.hypot(w, d) * 0.52 + 1.8
                        edge_dist = min_dist_to_rings(x, z, rings)
                        if edge_dist >= margin and (not is_large or edge_dist <= ROAD_STRIP_DEPTH):
                            yaw = base_yaw + (0.0 if ((h >> 29) & 1) == 0 else math.pi * 0.5)
                            style = (h >> 24) & 3
                            if block_key not in block_idx_map:
                                block_idx_map[block_key] = len(blocks)
                                blocks.append(block_key)
                            bidx = block_idx_map[block_key]
                            candidates.append([
                                bidx,
                                local_idx,
                                round(x * 10),
                                round(z * 10),
                                round(w * 10),
                                round(d * 10),
                                round(ht * 10),
                                round(yaw * 100),
                                style,
                            ])
                            local_idx += 1
                v += STEP_V
                iv += 1
            u += STEP_U
            iu += 1

    raw_count = len(candidates)
    if raw_count > MAX_HOUSES:
        # Deterministic even downsampling across the ordered block list
        picked = []
        for i in range(MAX_HOUSES):
            idx = int(i * raw_count / MAX_HOUSES)
            picked.append(candidates[idx])
        houses = picked
    else:
        houses = candidates

    # Compact blocks array to only referenced block keys & reindex
    used_blocks = []
    remap = {}
    for h in houses:
        old_b = h[0]
        if old_b not in remap:
            remap[old_b] = len(used_blocks)
            used_blocks.append(blocks[old_b])
        h[0] = remap[old_b]

    # Verify zero core intrusion
    core_hits = sum(1 for h in houses if abs(h[2] * 0.1) < CORE_HALF and abs(h[3] * 0.1) < CORE_HALF)
    assert core_hits == 0, f"Found {core_hits} houses inside 1km core!"

    payload = {
        "schema": 1,
        "zone": "near_1km_ring",
        "radius": int(PILOT_HOUSE_R),
        "count": len(houses),
        "blocks": used_blocks,
        "houses": houses,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, separators=(",", ":"))
    OUT_PATH.write_text(text, encoding="utf-8")

    # Directional breakdown
    dirs = {"+X": 0, "-X": 0, "+Z": 0, "-Z": 0}
    for h in houses:
        x, z = h[2] * 0.1, h[3] * 0.1
        if abs(x) >= abs(z):
            dirs["+X" if x >= 0 else "-X"] += 1
        else:
            dirs["+Z" if z >= 0 else "-Z"] += 1

    print(
        f"Baked {len(houses)} houses (from {raw_count} candidates) across {len(used_blocks)} blocks -> "
        f"{OUT_PATH.name} ({len(text)/1024:.1f} KB) | dirs={dirs}"
    )


if __name__ == "__main__":
    main()
