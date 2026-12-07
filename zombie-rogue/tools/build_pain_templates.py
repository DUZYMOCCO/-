"""Bake all 6 Muscle Detective ground pain/rolling template clips into survivor.glb.

blender -b --factory-startup --python-exit-code 1 --python zombie-rogue/tools/build_pain_templates.py -- \
  D:/MuscleDetective/opencode_shape/data/AdultMale_MannyRig18_metres.blend \
  --baseline zombie-rogue/assets/models/survivor.glb \
  --output zombie-rogue/assets/models/survivor.glb
"""
import sys
from argparse import ArgumentParser
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
from mathutils import Quaternion, Vector

import build_survivor as sb
from build_tagmoves import OUTPUT, append_clips, make_donor_rig
from survivor_german import (
    SCALE, SOURCE_BONES, TURN, ground, retarget, set_pose,
)

IDENTITY = Vector(), Quaternion()
PARTS = Path(r'D:\MuscleDetective\runs\piledriver_sol\parts')

TEMPLATES = (
    ('Pain_HeadHoldProne', PARTS / 'head_hold_pain' / 'HeadHoldPain_Prone.glb', 48),
    ('Pain_HeadHoldSupine', PARTS / 'head_hold_pain' / 'HeadHoldPain_Supine.glb', 48),
    ('Pain_RapidSupine', PARTS / 'head_hold_pain_rapid' / 'HeadHoldPainRapid_Supine.glb', 34),
    ('Pain_RollAfterRapid', PARTS / 'head_hold_pain_rapid' / 'HeadHoldPainRollAfterRapid_Supine.glb', 72),
    ('Pain_RollProne', PARTS / 'head_hold_pain_roll' / 'HeadHoldPainRoll_Prone.glb', 72),
    ('Pain_RollSupine', PARTS / 'head_hold_pain_roll' / 'HeadHoldPainRoll_Supine.glb', 72),
)


def mesh_shift(armature, mesh, pose, heads):
    scratch = pose.copy()
    ground(armature, mesh, scratch, heads, .008)
    return scratch['Pelvis'][0].z - pose['Pelvis'][0].z


def shift_pose(pose, dz):
    offset = Vector((0, 0, dz))
    return {joint: (p + offset if joint != 'Root' else p, q) for joint, (p, q) in pose.items()}


def sample_single_glb(glb_path, scene, frames):
    before = set(scene.objects)
    actions = set(bpy.data.actions)
    at = scene.frame_current, scene.frame_subframe
    try:
        bpy.ops.import_scene.gltf(filepath=str(glb_path))
        added = set(scene.objects) - before
        rig, = (obj for obj in added if obj.type == 'ARMATURE')
        data = rig.animation_data
        if data and data.nla_tracks:
            strip = data.nla_tracks[0].strips[0]
            data.use_nla = False
            data.action = strip.action
            if hasattr(data, 'action_slot') and hasattr(strip, 'action_slot'):
                data.action_slot = strip.action_slot
        rest = {name: (rig.matrix_world @ rig.data.bones[name].matrix_local).to_quaternion()
                for name in SOURCE_BONES}
        result = []
        for frame in frames:
            scene.frame_set(int(frame), subframe=frame % 1)
            sample = {}
            for name in SOURCE_BONES:
                mat = rig.matrix_world @ rig.pose.bones[name].matrix
                delta = mat.to_quaternion() @ rest[name].inverted()
                sample[name] = (TURN @ mat.translation * SCALE, TURN @ delta @ TURN.inverted())
            result.append(sample)
        return result
    finally:
        for obj in set(scene.objects) - before:
            bpy.data.objects.remove(obj, do_unlink=True)
        for action in set(bpy.data.actions) - actions:
            bpy.data.actions.remove(action)
        scene.frame_set(at[0], subframe=at[1])


def bake_template(armature, mesh, name, glb_path, frame_count):
    scene = bpy.context.scene
    heads, solve = sb.HEADS, sb.solve_limb
    samples = sample_single_glb(glb_path, scene, list(range(frame_count + 1)))
    origin = samples[0]['pelvis'][0].copy()
    origin.z = 0
    action = bpy.data.actions.new(name)
    armature.animation_data.action = action
    for f, s in enumerate(samples):
        p = s['pelvis'][0] - origin
        pose = retarget(s, p, IDENTITY, heads, solve)
        pose = shift_pose(pose, mesh_shift(armature, mesh, pose, heads))
        set_pose(armature, pose, heads, f)
    sb.save_action(armature, name, action)
    print(f'{name}: {frame_count}f ({frame_count/24:.2f}s) baked from {glb_path.name}')
    return name


def main(source, baseline, output):
    armature, mesh = make_donor_rig(source)
    names = [bake_template(armature, mesh, name, path, fcnt) for name, path, fcnt in TEMPLATES]
    with TemporaryDirectory(dir=output.parent) as tmp:
        donor = Path(tmp) / 'pain-templates-donor.glb'
        sb.export_survivor(armature, donor, keep_constant_bones=True)
        append_clips(baseline, donor, output, names)
    print(f'{output}: appended {names} ({output.stat().st_size} bytes)')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--baseline', type=Path, default=OUTPUT)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    main(args.source.resolve(), args.baseline.resolve(), args.output.resolve())
