#!/usr/bin/env python3
"""Measure display-referred tone and motion-aligned temporal changes in a local still or short SDR clip."""
import argparse
import json
import math
import shutil
import subprocess
from collections import Counter
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

RESAMPLE = Image.Resampling if hasattr(Image, "Resampling") else Image


def crop_bounds(w, h, roi):
    x, y, rw, rh = roi
    box = round(x*w), round(y*h), round((x+rw)*w), round((y+rh)*h)
    if box[2]-box[0] < 16 or box[3]-box[1] < 16:
        raise ValueError("choose a region at least 16 x 16 pixels")
    return box


def frames(path, start, count, roi, edge, info):
    if not path.is_file():
        raise ValueError(f"expected a local file: {path}")
    try:
        im = Image.open(path)
    except UnidentifiedImageError:
        im = None
    if im is not None:
        with im:
            if getattr(im, "is_animated", False):
                raise ValueError("convert animated images to a constant frame rate video first")
            if start:
                raise ValueError("start must be zero for stills")
            im = ImageOps.exif_transpose(im)
            if im.mode not in ("RGB", "RGBA", "L", "P", "LA"):
                raise ValueError("provide a display-referred 8-bit RGB image")
            if im.mode in ("RGBA", "LA") or "transparency" in im.info:
                if im.convert("RGBA").getchannel("A").getextrema()[0] < 255:
                    raise ValueError("composite transparent inputs on the intended background first")
            info.update(kind="still", source_wh=list(im.size), frame_origin=0)
            part = im.crop(crop_bounds(*im.size, roi)).convert("RGB")
            part.thumbnail((edge, edge), RESAMPLE.LANCZOS)
            yield np.asarray(part, dtype=np.float32)
            return
    if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
        raise ValueError("video needs ffmpeg and ffprobe on PATH")
    # Restrict input formats to local, self-contained media, without network playlists.
    if path.suffix.lower() not in {".mov", ".mp4", ".m4v", ".mkv", ".webm", ".avi"}:
        raise ValueError("unsupported video container")
    src = ["-protocol_whitelist", "file", "-i", str(path.resolve())]
    probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                            "-show_entries", "stream=width,height,avg_frame_rate,color_transfer:stream_side_data=rotation",
                            "-of", "json", *src], check=True, capture_output=True, text=True)
    streams = json.loads(probe.stdout).get("streams", [])
    if not streams:
        raise ValueError("no video stream")
    s = streams[0]
    if s.get("color_transfer") in ("smpte2084", "arib-std-b67", "linear"):
        raise ValueError("apply the same display transform to both inputs and supply SDR copies")
    w, h = s["width"], s["height"]
    if any(abs(item.get("rotation", 0)) % 180 == 90 for item in s.get("side_data_list", [])):
        w, h = h, w
    x, y, right, bot = crop_bounds(w, h, roi)
    cw, ch = right-x, bot-y
    scale = min(1.0, edge/max(cw, ch))
    sw, sh = round(cw*scale), round(ch*scale)
    if min(sw, sh) < 16:
        raise ValueError("analysis region too thin, increase --edge")
    info.update(kind="video", source_wh=[w, h], frame_origin=start, fps=s.get("avg_frame_rate"))
    vf = (f"trim=start_frame={start}:end_frame={start+count},"
          f"crop={cw}:{ch}:{x}:{y}:exact=1,scale={sw}:{sh}:flags=area")
    command = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", *src, "-map", "0:v:0",
               "-vf", vf, "-an", "-sn", "-fps_mode", "passthrough", "-frames:v", str(count),
               "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]
    size = sw*sh*3
    with subprocess.Popen(command, stdout=subprocess.PIPE) as proc:
        try:
            while True:
                buf = proc.stdout.read(size)
                if not buf:
                    break
                if len(buf) != size:
                    raise ValueError("truncated raw frame")
                yield np.frombuffer(buf, dtype=np.uint8).reshape(sh, sw, 3).astype(np.float32)
            if proc.wait() != 0:
                raise ValueError("ffmpeg could not decode the input")
        finally:
            if proc.poll() is None:
                proc.terminate()


def resize(a, shape):
    return np.asarray(Image.fromarray(a).resize((shape[1], shape[0]), RESAMPLE.BILINEAR))


def mean(a, r=2):
    # Sliding box sum; float64 accumulation avoids cancellation on high contrast frames.
    w = 2*r+1
    s = np.pad(a, ((r+1, r), (r+1, r)), mode="edge").cumsum(axis=0, dtype=np.float64)
    s = (s[w:] - s[:-w]).cumsum(axis=1)
    return ((s[:, w:] - s[:, :-w]) / (w*w)).astype(np.float32)


@lru_cache(maxsize=12)
def grid(shape):
    y, x = np.indices(shape, dtype=np.float32)
    return x, y


def sampler(x, y):
    h, w = x.shape
    x = np.clip(x, 0, w-1.001)
    y = np.clip(y, 0, h-1.001)
    i, j = x.astype(np.int32), y.astype(np.int32)
    u, v = x - i.astype(np.float32), y - j.astype(np.float32)

    def apply(a):
        upper = a[j, i]*(1-u) + a[j, i+1]*u
        lower = a[j+1, i]*(1-u) + a[j+1, i+1]*u
        return upper*(1-v) + lower*v
    return apply


def flow(a, b):
    """Small-displacement pyramidal Lucas-Kanade, with local mean removed for exposure changes."""
    if min(a.shape) >= 48:
        small = tuple(n//2 for n in a.shape)
        u, v = flow(resize(a, small), resize(b, small))
        u = resize(u, a.shape) * (a.shape[1] / small[1])
        v = resize(v, a.shape) * (a.shape[0] / small[0])
    else:
        u, v = np.zeros_like(a), np.zeros_like(a)
    x, y = grid(a.shape)
    a, b = a - mean(a, 4), b - mean(b, 4)
    gy, gx = np.gradient(a)
    xx, yy, xy = mean(gx*gx, 3)+2, mean(gy*gy, 3)+2, mean(gx*gy, 3)
    det = xx*yy - xy*xy
    for _ in range(3):
        error = a - sampler(x+u, y+v)(b)
        xt, yt = mean(gx * error, 3), mean(gy * error, 3)
        du = np.clip((yy*xt - xy*yt)/det, -1.5, 1.5)
        dv = np.clip((xx*yt - xy*xt)/det, -1.5, 1.5)
        u, v = mean(u+du, 1), mean(v+dv, 1)
    return u, v


def compare(a, b, frame, min_coverage):
    if np.array_equal(a, b):
        return dict(frame=frame, coverage=1., shift=0., texture=0., texture_p95=0.,
                    flow_px=0., raw_mae=0., aligned_mae=0., identical_luma=True)
    u, v = flow(a, b)
    bu, bv = flow(b, a)
    x, y = grid(a.shape)
    h, w = a.shape
    tx, ty = x+u, y+v
    warp = sampler(tx, ty)
    inside = (tx >= 2) & (tx < w-2) & (ty >= 2) & (ty < h-2)
    reliable = inside & (np.hypot(u+warp(bu), v+warp(bv)) < 1.0)
    coverage = reliable.mean()
    entry = dict(frame=frame, coverage=round(float(coverage), 4))
    if coverage < min_coverage:
        return dict(**entry, skipped="low_flow_coverage")
    aligned = warp(b)
    residual = (aligned-a)[reliable]
    shift = np.median(residual)
    if np.median(np.abs(residual-shift)) > 26:
        return dict(**entry, skipped="cut_or_alignment_failure")
    # Compare high frequencies after reprojection. Track global changes separately.
    fine = np.abs((aligned - mean(aligned, 1)) - (a - mean(a, 1)))[reliable]
    return dict(**entry, shift=float(shift), texture=float(np.mean(fine)),
                texture_p95=float(np.percentile(fine, 95)),
                flow_px=float(np.median(np.hypot(u, v)[reliable])),
                raw_mae=float(np.mean(np.abs((b-a)[reliable]))),
                aligned_mae=float(np.mean(np.abs(residual))))


def tone(rgb, y):
    p1, p20, p50, p99 = np.percentile(y, [1, 20, 50, 99])
    shadow = rgb[y <= p20].mean(axis=0, dtype=np.float64)
    return [p1, p50, p99, np.mean(y <= 2)*100, np.mean(y >= 253)*100,
            shadow[0]-shadow[1], shadow[2]-shadow[1]]


def analyse(path, start, roi, args):
    details = {}
    tones, pairs = [], []
    prev = None
    for n, rgb in enumerate(frames(path, start, args.frames, roi, args.edge, details)):
        y = rgb @ np.array([.2126, .7152, .0722], dtype=np.float32)
        tones.append(tone(rgb, y))
        if prev is not None:
            pairs.append(compare(prev, y, start+n, args.min_coverage))
        prev = y
    if prev is None:
        raise ValueError("no frame decoded at requested start")
    keys = ("p01", "p50", "p99", "near_black_pct", "near_white_pct", "shadow_r_g", "shadow_b_g")
    details.update(sample_wh=list(prev.shape[::-1]), frames=len(tones), roi=roi,
                   tone={k: round(float(v), 3) for k, v in zip(keys, np.median(tones, axis=0))})
    good = [p for p in pairs if "skipped" not in p]
    bad = [p for p in pairs if "skipped" in p]
    stats = dict(pairs=len(pairs), evaluated=len(good), skipped_counts=dict(Counter(p["skipped"] for p in bad)),
                 skipped=bad[:args.top], method="bidirectional_pyramidal_LK")
    if good:
        stats["identical_luma_pairs"] = sum(bool(p.get("identical_luma")) for p in good)
        for key in ("coverage", "texture", "texture_p95", "raw_mae", "aligned_mae", "flow_px", "shift"):
            values = [abs(p[key]) for p in good]
            stats[key] = {q: round(float(np.percentile(values, level)), 4)
                          for q, level in (("median", 50), ("p95", 95), ("max", 100))}
        for key in ("texture", "shift"):
            stats["top_"+key] = [dict(frame=p["frame"], value=round(p[key], 4), coverage=p["coverage"])
                                 for p in sorted(good, key=lambda x: -abs(x[key]))[:args.top]]
        # Rank isolated changes separately from persistent shimmering. These are review cues only.
        if len(good) >= 6:
            stats["spikes"] = {}
            for key, floor in (("texture", 1.5), ("shift", 4.0)):
                signal = np.abs([p[key] for p in good])
                median = np.median(signal)
                mad = np.median(np.abs(signal - median))
                limit = float(median + max(floor, 6 * 1.4826 * mad))
                hits = [p for p in good if abs(p[key]) > limit]
                stats["spikes"][key] = dict(threshold=round(limit, 4), count=len(hits),
                    frames=[p["frame"] for p in sorted(hits, key=lambda p: -abs(p[key]))[:args.top]])
    else:
        stats["unchecked"] = "need_two_frames" if not pairs else "no_reliable_pairs"
    details["temporal"] = stats
    return details


def report(args):
    candidate = analyse(args.input, args.start, args.roi, args)
    out = dict(candidate=candidate)
    if args.reference:
        ref = analyse(args.reference, args.ref_start, args.ref_roi or args.roi, args)
        out["reference"] = ref
        out["tone_delta"] = {k: round(v-ref["tone"][k], 3) for k, v in candidate["tone"].items()}
        reasons = []
        if not all(obj["temporal"]["evaluated"] for obj in (candidate, ref)):
            reasons.append("temporal_unavailable")
        elif any(obj["temporal"]["skipped_counts"] for obj in (candidate, ref)):
            reasons.append("incomplete_alignment")
        for key in ("sample_wh", "fps", "frames"):
            if candidate.get(key) != ref.get(key):
                reasons.append("different_" + key)
        if reasons:
            out["temporal_comparison_skipped"] = reasons
        else:
            out["temporal_p95_delta"] = {k: round(candidate["temporal"][k]["p95"]-ref["temporal"][k]["p95"], 4)
                                        for k in ("texture", "shift")}
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("input", type=Path)
    p.add_argument("--reference", type=Path)
    p.add_argument("--start", type=int, default=0, help="zero-based frame in candidate")
    p.add_argument("--ref-start", type=int, default=0)
    p.add_argument("--frames", type=int, default=48, help="consecutive frames per video")
    p.add_argument("--edge", type=int, default=320, help="max analysis dimension in pixels")
    p.add_argument("--roi", type=float, nargs=4, default=[0, 0, 1, 1], metavar=("X","Y","W","H"))
    p.add_argument("--ref-roi", type=float, nargs=4, metavar=("X","Y","W","H"))
    p.add_argument("--top", type=int, default=5)
    p.add_argument("--min-coverage", type=float, default=.5)
    args = p.parse_args()
    if (args.ref_roi or args.ref_start) and not args.reference:
        p.error("--ref-roi and --ref-start need --reference")
    for x, y, w, h in (args.roi, args.ref_roi or args.roi):
        if not (x >= 0 and y >= 0 and w > 0 and h > 0 and x+w <= 1.000001 and y+h <= 1.000001):
            p.error("use a normalized ROI contained in the frame")
    if min(args.start, args.ref_start) < 0 or min(args.frames, args.top) <= 0 or args.edge < 32:
        p.error("start must be non-negative, frames/top positive, edge >= 32")
    if not 0 < args.min_coverage <= 1:
        p.error("coverage must be in (0,1]")
    try:
        print(json.dumps(report(args), indent=2, ensure_ascii=False, allow_nan=False))
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        p.error(str(exc))


if __name__ == "__main__":
    main()
