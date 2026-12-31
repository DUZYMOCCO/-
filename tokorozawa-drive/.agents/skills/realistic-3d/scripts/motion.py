#!/usr/bin/env python3
"""Check sampled 3D trajectories in world metres. Read JSON, emit a diagnostic JSON report."""
import argparse
import json
import math
import statistics
import sys
from collections import Counter
from pathlib import Path


def number(value, field):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError(f"{field} must be a finite number")
    return value


def mapping(value, field):
    if not isinstance(value, dict) or any(not str(k).strip() for k in value):
        raise ValueError(f"{field} must be an object keyed by non-empty names")
    return value


def vector(value, field, n):
    if not isinstance(value, list) or len(value) != n:
        raise ValueError(f"{field} needs {n} components")
    return tuple(number(v, field) for v in value)


def delta(a, b, dt):
    return tuple((x - y) / dt for x, y in zip(a, b))


def percentile(data, fraction):
    return sorted(data)[math.ceil(len(data) * fraction) - 1]


def audit(data, args):
    if mapping(data, "input").get("version") != 1 or data.get("units") != "m":
        raise ValueError('expected version 1 and units "m"')
    frames = data.get("frames")
    if not isinstance(frames, list) or not frames:
        raise ValueError("frames must be a nonempty list")
    counts, samples, worst, warnings, costs = Counter(), Counter(), {}, {}, []
    prev = None
    old_v = {}
    old_dt = None
    missing = []
    segments = 0
    limits = {"contact_mm": args.contact_mm, "speed_m_s": args.speed,
              "accel_m_s2": args.accel, "turn_deg_s": args.turn}

    def measure(kind, name, value):
        samples[kind] += 1
        if not math.isfinite(value):
            raise ValueError(f"nonfinite result at frame {f}")
        item = dict(frame=f, t=round(t, 7), track=name, value=round(value, 6))
        if kind not in worst or worst[kind]["value"] < item["value"]:
            worst[kind] = item
        if value > limits[kind] + 1e-8:
            counts[kind] += 1
            hits = warnings.setdefault(kind, [])
            hits.append(item)
            hits.sort(key=lambda x: x["value"], reverse=True)
            del hits[args.top:]

    for index, raw in enumerate(frames):
        row = mapping(raw, f"frames[{index}]")
        f, t = row.get("frame"), number(row.get("t"), "t")
        if type(f) is not int or (prev and (f <= prev["frame"] or t <= prev["t"])):
            raise ValueError(f"frame and t must strictly increase at index {index}")
        cut = row.get("cut", False)
        if type(cut) is not bool:
            raise ValueError(f"invalid cut at frame {f}")
        points = {k: vector(v, k, 3) for k, v in mapping(row.get("points"), "points").items()}
        rotations = {}
        for k, rot in mapping(row.get("rotations", {}), "rotations").items():
            q = vector(rot, k, 4)
            length = math.hypot(*q)
            if length < 1e-8 or not math.isfinite(length):
                raise ValueError(f"invalid quaternion {k} at {f}")
            rotations[k] = tuple(x / length for x in q)
        if not points and not rotations:
            raise ValueError(f"no tracks at frame {f}")
        for name, pair in mapping(row.get("locks", {}), "locks").items():
            if (not isinstance(pair, list) or len(pair) != 2 or pair[0] == pair[1]
                    or any(not isinstance(k, str) or k not in points for k in pair)):
                raise ValueError(f"lock {name} at frame {f} needs two distinct point names present in points")
            measure("contact_mm", name, 1000 * math.dist(points[pair[0]], points[pair[1]]))
        if "dt_ms" in row:
            cost = number(row["dt_ms"], "dt_ms")
            if cost <= 0:
                raise ValueError("dt_ms must be positive")
            costs.append((cost, f, cut))
        velocity = {}
        if not prev or cut:
            old_dt = None
            segments += 1
        else:
            dt = t - prev["t"]
            if f != prev["frame"] + 1:
                missing.append([prev["frame"] + 1, f - 1])
            for key, current in (("points", points), ("rotations", rotations)):
                if current.keys() != prev[key].keys():
                    raise ValueError(f"{key} track set changed at frame {f}. Supply continuous tracks or mark a cut.")
            for k, p in points.items():
                v = delta(p, prev["points"][k], dt)
                velocity[k] = v
                measure("speed_m_s", k, math.hypot(*v))
                if k in old_v:
                    measure("accel_m_s2", k, math.dist(v, old_v[k]) * 2 / (dt + old_dt))
            for k, q in rotations.items():
                # q and -q encode the same orientation.
                dot = abs(sum(x * y for x, y in zip(q, prev["rotations"][k])))
                measure("turn_deg_s", k, math.degrees(2 * math.acos(min(1, dot))) / dt)
            old_dt = dt
        prev = dict(frame=f, t=t, points=points, rotations=rotations)
        old_v = velocity

    perf = None
    if costs:
        budget = 1000 / args.fps
        times = [c for c, _, _ in costs]
        over = []
        runs = []
        for c, f, cut in costs:
            if c <= budget + 1e-6:
                continue
            over.append((c, f))
            if cut or not runs or runs[-1]["end"] + 1 != f:
                runs.append(dict(start=f, end=f, count=1))
            else:
                runs[-1]["end"] = f
                runs[-1]["count"] += 1
        perf = dict(samples=len(times), target_fps=args.fps, budget_ms=round(budget, 4),
                    median_ms=round(statistics.median(times), 4),
                    p95_ms=round(percentile(times, .95), 4),
                    max_ms=max(times), over_budget=len(over), run_count=len(runs),
                    longest_runs=sorted(runs, key=lambda r: -r["count"])[:args.top],
                    slowest=[dict(frame=f, ms=c) for c, f in
                             sorted(over, key=lambda pair: -pair[0])[:args.top]])
    untested = [k for k in limits if not samples[k]]
    if not costs:
        untested.append("frame_time")
    return dict(frames=len(frames), segments=segments, missing_ranges=missing,
                samples=dict(samples), thresholds=limits, unchecked=untested,
                peaks=worst, suspect_counts=dict(counts), suspects=warnings, frame_time=perf)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("trace", type=Path)
    p.add_argument("--contact-mm", type=float, default=10, help="Distance between paired markers")
    p.add_argument("--speed", type=float, default=15, help="m/s")
    p.add_argument("--accel", type=float, default=120, help="m/s^2")
    p.add_argument("--turn", type=float, default=720, help="degrees/s")
    p.add_argument("--fps", type=float, default=60, help="Target FPS for recorded wall-clock dt_ms")
    p.add_argument("--top", type=int, default=8)
    args = p.parse_args()
    if any(x <= 0 or not math.isfinite(x) for x in
           (args.contact_mm, args.speed, args.accel, args.turn, args.fps, args.top)):
        p.error("thresholds and top must be positive and finite")
    try:
        result = audit(json.loads(args.trace.read_text(encoding="utf-8")), args)
        print(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False))
    except (OSError, ValueError, OverflowError) as exc:
        p.error(str(exc))


if __name__ == "__main__":
    main()
