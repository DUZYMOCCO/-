"""Bake paired German clips and append them to an existing survivor GLB.

blender -b --factory-startup --python-exit-code 1 --python tools/build_german_variants.py -- \
  D:/MuscleDetective/opencode_shape/data/AdultMale_MannyRig18_metres.blend --output candidate.glb
"""
import sys
from argparse import ArgumentParser
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
from mathutils import Quaternion, Vector

import build_survivor as sb
from build_tagmoves import OUTPUT, REPO, append_clips, make_donor_rig
from survivor_german import ease, ground, idle_world, retarget, set_pose, source_samples

PAIR_FRAMES = 86
FRAMES = 98
MOVES = (
    ('GermanRelease', 'german_v4', 'V4H', 86),
    ('GermanHold', 'backdrop_bridge', 'V6b', 80),
)
IDENTITY = Vector(), Quaternion()


def mesh_shift(armature, mesh, pose, heads):
    scratch = pose.copy()   # ground replaces values, not the shared vectors
    ground(armature, mesh, scratch, heads, .008)
    return scratch['Pelvis'][0].z - pose['Pelvis'][0].z


def shift_pose(pose, dz):
    offset = Vector((0, 0, dz))
    return {joint: (p + offset if joint != 'Root' else p, q) for joint, (p, q) in pose.items()}


def bake(move, armature, mesh, idle):
    label, file, suffix, source_end = move
    scene = bpy.context.scene
    heads, solve = sb.HEADS, sb.solve_limb
    src_frames = [min(i, source_end) for i in range(PAIR_FRAMES + 1)]
    pairs = source_samples(REPO / 'muscle-detective' / 'assets' / 'glbs' / f'{file}.glb',
                           scene, src_frames, suffix)
    # One horizontal origin for both source armatures. Do not reshape the
    # pelvis trajectories or independently recenter/floor the two performers.
    origin = pairs[0][0]['pelvis'][0].copy()
    origin.z = 0
    sequences = [[], []]
    for time, (a, b) in zip(src_frames, pairs):
        pa, pb = (s['pelvis'][0] - origin for s in (a, b))
        v = retarget(b, pb, IDENTITY, heads, solve)
        if label == 'GermanRelease':
            grip = ease((time - 4) / 10) * (1 - ease((time - 51) / 7))
        else:
            grip = ease((time - 26) / 9)
        # Copy wrist vectors relative to the moving victim, not invented
        # grip offsets. Only the arm joints compensate for different limbs.
        hands = {s: (pb + a[f'hand_{s.lower()}'][0] - b['pelvis'][0], grip) for s in 'LR'}
        p = retarget(a, pa, IDENTITY, heads, solve, hands=hands if grip else None)
        common = max(mesh_shift(armature, mesh, pose, heads) for pose in (p, v))
        sequences[0].append(shift_pose(p, common))
        sequences[1].append(shift_pose(v, common))

    # Once the authored throw / hold has ended, release and return control
    # to the player. The victim's last paired pose never moves during recovery.
    victim_end = sequences[1][-1]
    thrower_end = sequences[0][-1]
    last = pairs[-1][0]
    for i in range(1, FRAMES - PAIR_FRAMES + 1):
        blend = ease(i / (FRAMES - PAIR_FRAMES))
        pelvis = thrower_end['Pelvis'][0].lerp(idle['Pelvis'][0], blend)
        root = idle['Root'][0] * blend, Quaternion().slerp(idle['Root'][1], blend)
        # Keep the exact last solved wrists at the start of the release.
        hands = {s: (thrower_end[f'Hand{s}'][0], 1 - blend) for s in 'LR'}
        pose = retarget(last, pelvis, root, heads, solve, hands=hands, neutral=idle, blend=blend)
        if i == FRAMES - PAIR_FRAMES:
            pose = idle
        else:
            pose = shift_pose(pose, max(0, mesh_shift(armature, mesh, pose, heads)))
        sequences[0].append(pose)
        sequences[1].append(victim_end)

    names = (f'StealthKill_{label}', f'StealthVictim_{label}')
    for name, frames in zip(names, sequences):
        action = bpy.data.actions.new(name)
        armature.animation_data.action = action
        for frame, pose in enumerate(frames):
            set_pose(armature, pose, heads, frame)
        sb.save_action(armature, name, action)
    px, py, _ = victim_end['Pelvis'][0]
    print(f'{label} final glTF pelvis offset: lateral={px:.4f} rearward={-py:.4f}')
    return names


def main(source, baseline, output):
    armature, mesh = make_donor_rig(source)
    sb.write_animation(armature, 'Idle', 2.4, lambda t: sb.stand(t, 'Idle'))
    idle = idle_world(armature, bpy.context.scene)
    names = [name for move in MOVES for name in bake(move, armature, mesh, idle)]
    with TemporaryDirectory(dir=output.parent) as tmp:
        donor = Path(tmp) / 'german-donor.glb'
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
