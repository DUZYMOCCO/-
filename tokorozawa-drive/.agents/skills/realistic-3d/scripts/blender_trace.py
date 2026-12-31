"""Run inside Blender after loading a scene. Read markers, sample evaluated transforms and restore time."""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def capture(config):
    scene = bpy.context.scene
    start, end = config.get("start", scene.frame_start), config.get("end", scene.frame_end)
    if type(start) is not int or type(end) is not int or end < start:
        raise ValueError("invalid inclusive frame range")
    fps = scene.render.fps / scene.render.fps_base
    scale = config.get("metres_per_unit", scene.unit_settings.scale_length)
    if not math.isfinite(scale) or scale <= 0:
        raise ValueError("metres_per_unit must be positive")
    markers = config["markers"]
    if not markers:
        raise ValueError("define at least one marker")
    sources = {}
    for key, spec in markers.items():
        obj = bpy.context.view_layer.objects.get(spec["object"])
        if obj is None:
            raise ValueError(f'{key}: missing object in view layer: {spec["object"]}')
        offset = Vector(spec.get("offset", [0, 0, 0]))
        if len(offset) != 3:
            raise ValueError("marker offset must have three components")
        sources[key] = (obj, spec.get("bone"), offset, spec.get("rotation", False))
    locks = config.get("locks", [])
    for item in locks:
        a, b = item["pair"]
        if (not item["name"] or a == b or a not in markers or b not in markers
                or not start <= item["start"] <= item["end"] <= end):
            raise ValueError(f"invalid lock {item}")
    cuts = set(config.get("cuts", []))
    old, subframe = scene.frame_current, scene.frame_subframe
    frames = []
    try:
        for f in range(start, end + 1):
            scene.frame_set(f)
            graph = bpy.context.evaluated_depsgraph_get()
            points, rotations, active = {}, {}, {}
            for key, (src, bone, offset, rotate) in sources.items():
                obj = src.evaluated_get(graph)
                world = obj.matrix_world
                if bone:
                    world = world @ obj.pose.bones[bone].matrix
                points[key] = list((world @ offset) * scale)
                if rotate:
                    q = world.to_quaternion().normalized()
                    rotations[key] = [q.x, q.y, q.z, q.w]
            for lock in locks:
                if lock["start"] <= f <= lock["end"]:
                    if lock["name"] in active:
                        raise ValueError(f"overlapping lock name at {f}")
                    active[lock["name"]] = lock["pair"]
            frames.append(dict(frame=f, t=(f-start)/fps, points=points, rotations=rotations,
                               locks=active, cut=f in cuts))
    finally:
        scene.frame_set(old, subframe=subframe)
    return dict(version=1, units="m", frames=frames)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("markers", type=Path, help="marker definitions (JSON)")
    cli.add_argument("out", type=Path, help="new trace file (JSON)")
    args = cli.parse_args(sys.argv[sys.argv.index("--")+1:])
    cfg = json.loads(args.markers.read_text(encoding="utf-8"))
    raw = json.dumps(capture(cfg), ensure_ascii=False, allow_nan=False)
    with args.out.open("x", encoding="utf-8") as handle:
        handle.write(raw + "\n")
    print("Trace:", args.out)
