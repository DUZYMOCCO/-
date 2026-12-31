"""Build an offline ORBIT comparison from two Tokorozawa trial exports."""
import argparse
import json
import math
from pathlib import Path
import subprocess
import sys

def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def closest_pairs(a, b):
    levels = sorted(b, key=lambda row: row["distance_m"])
    if not levels:
        return []
    return [(row, min(levels, key=lambda v: abs(v["distance_m"]-row["distance_m"]))) for row in a]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("baseline",type=Path)
    p.add_argument("candidate",type=Path)
    p.add_argument("--out",required=True,type=Path)
    p.add_argument("--before",type=Path)
    p.add_argument("--after",type=Path)
    p.add_argument("--clip",type=Path)
    p.add_argument("--start",type=int,default=0)
    p.add_argument("--frames",type=int,default=48)
    p.add_argument("--contact-mm",type=float,default=85)
    args=p.parse_args()
    old,new=[load(x)["trial"] for x in (args.baseline,args.candidate)]
    for field in ("route","time_of_day","viewport"):
        if old[field]!=new[field]:
            p.error(f"not comparable: {field} differs")
    if any(run["reason"]!="完走" for run in (old,new)):
        p.error("both runs must finish")
    old_frames=[x for x in old["frames"] if x["stage"]=="drive"][::10]
    new_frames=[x for x in new["frames"] if x["stage"]=="drive"][::5]
    pairs=closest_pairs(old_frames,new_frames)
    offsets=[math.hypot(row["x"]-ref["x"],row["z"]-ref["z"]) for row,ref in pairs]
    if not offsets:
        p.error("no driving samples")
    orbit=Path(__file__).resolve().parents[1]/".agents/orbit-studio/orbit.py"
    cmd=[sys.executable,"-B",str(orbit),"check",str(args.candidate),
         "--contact-mm",str(args.contact_mm),"--out",str(args.out)]
    if args.before and args.after:
        cmd+=["--before",str(args.before),"--after",str(args.after)]
    elif args.before or args.after:
        p.error("supply both --before and --after")
    if args.clip:
        cmd+=["--clip",str(args.clip),"--start",str(args.start),"--frames",str(args.frames)]
    # Disable bytecode in the upstream CLI's child Python processes too.
    import os
    subprocess.run(cmd,check=True,env={**os.environ,"PYTHONDONTWRITEBYTECODE":"1"})
    summary={"route":new["route"],"viewport":new["viewport"],"time_of_day":new["time_of_day"],
        "route_pairs":len(offsets),"max_matched_route_separation_m":max(offsets),
        "notice":"Match by distance, not time. Route proximity does not certify image alignment.",
        "baseline":{"build":old["build"],"entry":old["entry"],"drive":old["drive"]},
        "candidate":{"build":new["build"],"entry":new["entry"],"drive":new["drive"]}}
    for run,key in ((old,"baseline"),(new,"candidate")):
        gaps=[v for row in run["contact_mm_signed"] for v in row["gaps"].values()]
        summary[key]["signed_contact_mm"]=dict(count=len(gaps),minimum=min(gaps,default=None),
            maximum=max(gaps,default=None),threshold=args.contact_mm,
            submerged=sum(v < -args.contact_mm for v in gaps),
            floating=sum(v > args.contact_mm for v in gaps))
    (args.out/"drive-comparison.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(summary,ensure_ascii=True))

if __name__=="__main__":
    main()