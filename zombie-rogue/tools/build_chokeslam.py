"""Bake paired Chokeslam clips from muscle-detective and append them to survivor.glb.

blender -b --factory-startup --python-exit-code 1 --python zombie-rogue/tools/build_chokeslam.py -- \
  D:/MuscleDetective/opencode_shape/data/AdultMale_MannyRig18_metres.blend \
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
from build_tagmoves import OUTPUT, REPO, append_clips, make_donor_rig
from survivor_german import (
    SCALE, SOURCE_BONES, TURN, ease, ground, idle_world, retarget, set_pose,
)

# chokeslam_v2c.glb は 30fps / 120f (4.0s)。Blender 24fps に換算すると:
#   f24=0..28  : 構え〜喉元へ手を伸ばす
#   f24=32     : 喉掴み完了
#   f24=49     : 最高到達点（片手リフト）
#   f24=56     : 叩きつけヒット（SLAM）
#   f24=76     : 受け手完全着地・投げ手起き上がり
#   f24=77..88 : 投げ手を Idle へ滑らか復帰（受け手は最終着地姿勢を保持）
PAIR_FRAMES = 76
FRAMES = 88
SOURCE_FILE = 'chokeslam_v2c'
IDENTITY = Vector(), Quaternion()


def mesh_shift(armature, mesh, pose, heads):
    scratch = pose.copy()
    ground(armature, mesh, scratch, heads, .008)
    return scratch['Pelvis'][0].z - pose['Pelvis'][0].z


def shift_pose(pose, dz):
    offset = Vector((0, 0, dz))
    return {joint: (p + offset if joint != 'Root' else p, q) for joint, (p, q) in pose.items()}


def chokeslam_samples(path, scene, frames):
    before = set(scene.objects)
    actions = set(bpy.data.actions)
    at = scene.frame_current, scene.frame_subframe
    try:
        bpy.ops.import_scene.gltf(filepath=str(path))
        imported = set(scene.objects) - before
        rigs = []
        for side in 'AB':
            rig, = (obj for obj in imported if obj.type == 'ARMATURE' and obj.name == f'Powerbomb_{side}')
            data = rig.animation_data
            strip, = (strip for track in data.nla_tracks for strip in track.strips
                      if strip.action.name == f'Chokeslam_{side}_V6')
            data.use_nla = False
            data.action = strip.action
            data.action_slot = strip.action_slot
            rigs.append(rig)
        rest = [{name: (rig.matrix_world @ rig.data.bones[name].matrix_local).to_quaternion()
                 for name in SOURCE_BONES} for rig in rigs]
        result = []
        for frame in frames:
            scene.frame_set(int(frame), subframe=frame % 1)
            pair = []
            for rig, bind in zip(rigs, rest):
                sample = {}
                for name in SOURCE_BONES:
                    mat = rig.matrix_world @ rig.pose.bones[name].matrix
                    delta = mat.to_quaternion() @ bind[name].inverted()
                    sample[name] = (TURN @ mat.translation * SCALE, TURN @ delta @ TURN.inverted())
                pair.append(sample)
            result.append(pair)
        return result
    finally:
        for obj in set(scene.objects) - before:
            bpy.data.objects.remove(obj, do_unlink=True)
        for action in set(bpy.data.actions) - actions:
            bpy.data.actions.remove(action)
        scene.frame_set(at[0], subframe=at[1])


def bake(armature, mesh, idle):
    scene = bpy.context.scene
    heads, solve = sb.HEADS, sb.solve_limb
    src_frames = list(range(PAIR_FRAMES + 1))
    pairs = chokeslam_samples(
        REPO / 'muscle-detective' / 'assets' / 'glbs' / f'{SOURCE_FILE}.glb',
        scene, src_frames,
    )
    origin = pairs[0][0]['pelvis'][0].copy()
    origin.z = 0
    sequences = [[], []]
    for f, (a, b) in zip(src_frames, pairs):
        pa, pb = (s['pelvis'][0] - origin for s in (a, b))
        v = retarget(b, pb, IDENTITY, heads, solve)
        # 喉掴み〜叩きつけ直前まで右手を相手の胸・喉基準で追従させる
        grip = ease((f - 28) / 7) * (1 - ease((f - 55) / 4))
        hands = None
        if grip > 0:
            vc = v['Chest'][0]
            hands = {
                'R': (vc + (a['hand_r'][0] - b['spine_03'][0]), grip),
                'L': (pa + (a['hand_l'][0] - a['pelvis'][0]), 0.0),
            }
        p = retarget(a, pa, IDENTITY, heads, solve, hands=hands)
        common = max(mesh_shift(armature, mesh, pose, heads) for pose in (p, v))
        sequences[0].append(shift_pose(p, common))
        sequences[1].append(shift_pose(v, common))

    victim_end = sequences[1][-1]
    thrower_end = sequences[0][-1]
    last = pairs[-1][0]
    for i in range(1, FRAMES - PAIR_FRAMES + 1):
        blend = ease(i / (FRAMES - PAIR_FRAMES))
        pelvis = thrower_end['Pelvis'][0].lerp(idle['Pelvis'][0], blend)
        root = idle['Root'][0] * blend, Quaternion().slerp(idle['Root'][1], blend)
        pose = retarget(last, pelvis, root, heads, solve, neutral=idle, blend=blend)
        if i == FRAMES - PAIR_FRAMES:
            pose = idle
        else:
            pose = shift_pose(pose, max(0, mesh_shift(armature, mesh, pose, heads)))
        sequences[0].append(pose)
        sequences[1].append(victim_end)

    names = ('StealthKill_Chokeslam', 'StealthVictim_Chokeslam')
    for name, frames in zip(names, sequences):
        action = bpy.data.actions.new(name)
        armature.animation_data.action = action
        for frame, pose in enumerate(frames):
            set_pose(armature, pose, heads, frame)
        sb.save_action(armature, name, action)
    px, py, _ = victim_end['Pelvis'][0]
    print(f'Chokeslam final glTF pelvis offset: lateral={px:.4f} rearward={-py:.4f}')
    # Print victim pelvis trajectory at key frames for female bandit sync
    for k in (0, 28, 36, 44, 49, 53, 56, 62, 76, 88):
        vx, vy, vz = sequences[1][k]['Pelvis'][0]
        print(f'  victim f={k:2d} (p={k/FRAMES:.3f}): glTF x={vx:+.3f} y={vz:+.3f} z={-vy:+.3f}')
    return names


def main(source, baseline, output):
    armature, mesh = make_donor_rig(source)
    sb.write_animation(armature, 'Idle', 2.4, lambda t: sb.stand(t, 'Idle'))
    idle = idle_world(armature, bpy.context.scene)
    names = list(bake(armature, mesh, idle))
    with TemporaryDirectory(dir=output.parent) as tmp:
        donor = Path(tmp) / 'chokeslam-donor.glb'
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
