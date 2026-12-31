#!/usr/bin/env python3
"""ORBIT Studio. Local workflow installer, trace audit and portable review pages."""
import argparse
import base64
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
SKILLS = ("orbit-game-workshop", "realistic-3d")
SCRIPTS = ROOT.parent / "skills/realistic-3d/scripts"
CASE = ROOT / "examples/nival"


def inventory(path):
    # Ignore only generated Python caches and Finder metadata.
    result = {}
    for item in path.rglob("*"):
        if item.is_symlink():
            raise ValueError(f"Refusing symlink in skill: {item}")
        if item.is_file() and "__pycache__" not in item.parts and item.name != ".DS_Store":
            result[item.relative_to(path)] = item.read_bytes()
    return result


def install(dest, dry):
    dest = dest.expanduser().resolve()
    pending = {}
    for name in SKILLS:
        source = inventory(ROOT.parent / "skills" / name)
        if Path("SKILL.md") not in source:
            raise ValueError(f"Missing {name}/SKILL.md")
        target = dest / name
        if target.is_symlink():
            raise ValueError(f"Refusing symlink: {target}")
        if target.exists():
            if inventory(target) != source:
                raise ValueError(f"Local changes at {target}. Choose a fresh --dest. Nothing overwritten.")
            print("Unchanged", target)
        else:
            pending[name] = source
            print("Plan", target)
    if dry or not pending:
        return
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest) as temp:
        for name, files in pending.items():
            for rel, content in files.items():
                p = Path(temp) / name / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(content)
        for name in pending:
            target = dest / name
            if os.path.lexists(target):
                raise FileExistsError(target)
            (Path(temp) / name).rename(target)
            print("Installed", target)


def doctor():
    print("Python", sys.version.split()[0])
    for name in SKILLS:
        print(name, "OK" if (ROOT.parent / "skills" / name / "SKILL.md").is_file() else "missing")
    for name in ("numpy", "PIL"):
        print(name, "available" if importlib.util.find_spec(name) else "optional / missing")
    for app in ("ffmpeg", "ffprobe", "node", "blender"):
        print(app, "available" if shutil.which(app) else "optional / missing")


def run(tool, argv, capture=False):
    if tool == "picture" and not all(importlib.util.find_spec(n) for n in ("PIL", "numpy")):
        raise ValueError("Picture analysis requires python3 -m pip install -r requirements.txt")
    cmd = [sys.executable, str(SCRIPTS / (tool + ".py")), *map(str, argv)]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE if capture else None)
    if not capture:
        return proc.returncode
    if proc.returncode:
        raise ValueError(f"{tool} analysis failed")
    return json.loads(proc.stdout)


def image_uri(p):
    data = p.read_bytes()
    if data.startswith(b"\xff\xd8\xff"):
        kind = "jpeg"
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        kind = "png"
    else:
        raise ValueError("Comparison images must be JPEG or PNG.")
    return f"data:image/{kind};base64," + base64.b64encode(data).decode("ascii")


def save(out, payload, image_a=None, image_b=None):
    # Refuse clobbering existing reports. No input paths or external scripts in the page.
    template = (ROOT / "tools/report.html").read_text(encoding="utf-8")
    raw = json.dumps(payload, ensure_ascii=False, allow_nan=False, indent=2)
    encoded = raw.replace("<", "\\u003c")
    page = template.replace("BEFORE_IMAGE", image_a or "").replace("AFTER_IMAGE", image_b or "")
    page = page.replace("REPORT_JSON", encoded)
    out.mkdir(parents=True, exist_ok=False)
    (out / "report.json").write_text(raw + "\n", encoding="utf-8")
    (out / "index.html").write_text(page, encoding="utf-8")
    print(out / "index.html")


def review(args):
    demo = args.command == "demo"
    if demo:
        args.trace = CASE / "proof/trace.json"
        args.before = CASE / "frames/I0.jpg"
        args.after = CASE / "frames/VI0.jpg"
        args.contact_mm, args.speed, args.accel, args.turn, args.fps = 5, 51, 360, 720, 30
    if bool(args.before) != bool(args.after):
        raise ValueError("Provide both --before and --after.")
    image_a = image_b = None
    data = {"format": 1, "case": "NIVAL I / VI" if demo else "PROJECT REVIEW"}
    options = [args.trace]
    for key in ("contact_mm", "speed", "accel", "turn", "fps"):
        options.extend(["--" + key.replace("_", "-"), getattr(args, key)])
    m = data["motion"] = run("motion", options, True)
    flags = list(m["suspect_counts"])
    if m["missing_ranges"]:
        flags.append("missing_ranges")
    if m["frame_time"] and m["frame_time"]["over_budget"]:
        flags.append("over_budget")
    if not m["samples"].get("contact_mm"):
        flags.append("no_contact_samples")
    if args.before:
        image_a, image_b = image_uri(args.before), image_uri(args.after)
        if not demo or args.full:
            data["picture"] = run("picture", [args.after, "--reference", args.before], True)
    if args.clip:
        clip = run("picture", [args.clip, "--start", args.start, "--frames", args.frames], True)["candidate"]
        data["clip"] = clip
        temporal = clip["temporal"]
        if temporal["evaluated"] < 6 or temporal["skipped_counts"] or clip["frames"] < args.frames:
            flags.append("limited_alignment")
        for k, stat in (temporal.get("spikes") or {}).items():
            if stat["count"]:
                flags.append(k + "_spikes")
    if demo:
        proof = CASE / "proof"
        first, final = [json.loads((proof / (k + ".json")).read_text()) for k in ("i", "vi")]
        if len(final) != 1071 or len(first) < len(final):
            raise ValueError("Incomplete NIVAL recordings")
        pairs = list(zip(first, final))
        if any(abs(a[0]-b[0]) > 1e-7 for a, b in pairs):
            raise ValueError("NIVAL replay timestamps diverged")
        data["time_aligned_frames"] = len(pairs)
        data["max_track_delta_m"] = round(max(abs(a[6]-b[6]) for a, b in pairs), 6)
        data["max_speed_delta_m_s"] = round(max(abs(a[1]-b[1]) for a, b in pairs), 6)
    data["review_flags"] = flags
    save(args.out, data, image_a, image_b)
    print("Review:", ", ".join(flags) or "no threshold flags", "| Unchecked:", ", ".join(m["unchecked"]) or "none")
    return int(bool(args.strict and flags))


def main(argv):
    if argv and argv[0] in ("picture", "motion"):
        return run(argv[0], argv[1:])
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="command", required=True)
    for name, text in (("picture", "Analyse SDR images and clips"), ("motion", "Audit trace to JSON"),
                       ("doctor", "Show local tool availability")):
        sub.add_parser(name, help=text)
    ins = sub.add_parser("install", help="Copy both skills to a new or unchanged directory")
    ins.add_argument("--dest", type=Path, required=True)
    ins.add_argument("--dry-run", action="store_true")
    for name in ["demo", "check"]:
        a = sub.add_parser(name, help="Build a standalone HTML and JSON report")
        a.add_argument("--out", type=Path, default=Path("orbit-report"))
        a.add_argument("--strict", action="store_true", help="Exit 1 for review flags after writing the report")
        a.add_argument("--clip", type=Path, help="Local SDR clip for temporal analysis")
        a.add_argument("--start", type=int, default=0)
        a.add_argument("--frames", type=int, default=48)
        if name == "demo":
            a.add_argument("--full", action="store_true", help="Also compare the supplied stills using Pillow and NumPy")
        else:
            a.add_argument("trace", type=Path)
            a.add_argument("--before", type=Path)
            a.add_argument("--after", type=Path)
            for key, value in [("contact-mm", 10), ("speed", 15), ("accel", 120), ("turn", 720), ("fps", 60)]:
                a.add_argument("--" + key, type=float, default=value)
    args = p.parse_args(argv)
    if args.command == "install":
        return install(args.dest, args.dry_run)
    if args.command == "doctor":
        return doctor()
    return review(args)


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (ValueError, OSError, OverflowError) as exc:
        print(f"orbit: {exc}", file=sys.stderr)
        sys.exit(2)
