"""Bake paired Powerbomb clips (Slam + Release) from muscle-detective and append to survivor.glb.

blender -b --factory-startup --python-exit-code 1 --python zombie-rogue/tools/build_powerbomb.py -- \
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

# powerbomb_v2b.glb / powerbomb_ragdoll.glb は 30fps (7.27s)。
# Blender 24fps シーンで f=0..76 (0..3.17s) をサンプリングすると:
#   f24=0..20  : 構え〜組み付き・引き起こし
#   f24=20..44 : 両手リフト〜肩上最高到達点 (z=+1.38m)
#   f24=44..52 : 振り下ろし〜叩きつけヒット (SLAM, f=52)
#   f24=52..76 : 叩きつけ (v2b: 目の前着地) / 投げっぱなし (ragdoll: 前方バウンド滑走)
#   f24=77..88 : 投げ手を Idle へ滑らか復帰（受け手は最終着地姿勢を保持）
PAIR_FRAMES = 76
FRAMES = 88
IDENTITY = Vector(), Quaternion()

VARIANTS = (
    {
        'source': 'powerbomb_v2b',
        'kill': 'StealthKill_PowerbombSlam',
        'victim': 'StealthVictim_PowerbombSlam',
        'release_frame': 55,   # 叩きつけ：地面インパクト後までしっかり押し込む
        'slam_drop': 0.14,     # 叩きつけ時に投げ手の腰を深く落として重みを強調
    },
    {
        'source': 'powerbomb_ragdoll',
        'kill': 'StealthKill_PowerbombRelease',
        'victim': 'StealthVictim_PowerbombRelease',
        'release_frame': 47,   # 投げっぱなし：頂点から前方へ振り放つ
        'slam_drop': 0.0,
    },
)


def mesh_shift(armature, mesh, pose, heads):
    scratch = pose.copy()
    ground(armature, mesh, scratch, heads, .008)
    return scratch['Pelvis'][0].z - pose['Pelvis'][0].z


def shift_pose(pose, dz):
    offset = Vector((0, 0, dz))
    return {joint: (p + offset if joint != 'Root' else p, q) for joint, (p, q) in pose.items()}


def powerbomb_samples(path, scene, frames):
    before = set(scene.objects)
    actions = set(bpy.data.actions)
    at = scene.frame_current, scene.frame_subframe
    try:
        bpy.ops.import_scene.gltf(filepath=str(path))
        imported = set(scene.objects) - before
        rigs = []
        action_names = ('Powerbomb_A_V7', 'RapidPain_ChestLift_ArmsV7')
        for side, act_name in zip('AB', action_names):
            rig, = (obj for obj in imported if obj.type == 'ARMATURE' and obj.name == f'Powerbomb_{side}')
            data = rig.animation_data
            strip, = (strip for track in data.nla_tracks for strip in track.strips
                      if strip.action.name == act_name)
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


def bake_variant(armature, mesh, idle, cfg):
    scene = bpy.context.scene
    heads, solve = sb.HEADS, sb.solve_limb
    src_frames = list(range(PAIR_FRAMES + 1))
    pairs = powerbomb_samples(
        REPO / 'muscle-detective' / 'assets' / 'glbs' / f"{cfg['source']}.glb",
        scene, src_frames,
    )
    origin = pairs[0][0]['pelvis'][0].copy()
    origin.z = 0
    sequences = [[], []]
    rel_f = cfg['release_frame']
    slam_drop = cfg['slam_drop']

    for f, (a, b) in zip(src_frames, pairs):
        pa, pb = (s['pelvis'][0] - origin for s in (a, b))
        if slam_drop > 0 and 45 <= f <= 66:
            # 叩きつけの重み：f=45..53 で沈み込み、f=53..66 で戻る
            drop_w = ease((f - 45) / 8) * (1 - ease((f - 54) / 12))
            pa = pa + Vector((0, 0, -slam_drop * drop_w))
        v = retarget(b, pb, IDENTITY, heads, solve)
        # 両手で相手の腰・胴をホールドして持ち上げ→リリース／叩きつけ
        grip = ease((f - 10) / 8) * (1 - ease((f - rel_f) / 4))
        hands = None
        if grip > 0:
            vp = v['Pelvis'][0]
            hands = {
                'R': (vp + (a['hand_r'][0] - b['pelvis'][0]), grip),
                'L': (vp + (a['hand_l'][0] - b['pelvis'][0]), grip),
            }
        p = retarget(a, pa, IDENTITY, heads, solve, hands=hands)
        sh_p = mesh_shift(armature, mesh, p, heads)
        sh_v = mesh_shift(armature, mesh, v, heads)
        common = max(sh_p, sh_v)
        # リリース後は投げ手・受け手を独立接地させ、投げ手（主人公）が宙に浮くのを完全に防ぐ
        sep = ease((f - rel_f) / 5) if f > rel_f else 0.0
        sequences[0].append(shift_pose(p, common + (sh_p - common) * sep))
        sequences[1].append(shift_pose(v, common + (sh_v - common) * sep))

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
            pose = shift_pose(pose, mesh_shift(armature, mesh, pose, heads))
        sequences[0].append(pose)
        sequences[1].append(victim_end)

    names = (cfg['kill'], cfg['victim'])
    for name, frames in zip(names, sequences):
        action = bpy.data.actions.new(name)
        armature.animation_data.action = action
        for frame, pose in enumerate(frames):
            set_pose(armature, pose, heads, frame)
        sb.save_action(armature, name, action)
    px, py, _ = victim_end['Pelvis'][0]
    print(f"{cfg['kill']} final glTF pelvis offset: lateral={px:.4f} rearward={-py:.4f}")
    for k in (0, 16, 30, 44, 49, 52, 56, 64, 76, 88):
        vx, vy, vz = sequences[1][k]['Pelvis'][0]
        print(f"  victim f={k:2d} (p={k/FRAMES:.3f}): glTF x={vx:+.3f} y={vz:+.3f} z={-vy:+.3f}")
    return names


def main(source, baseline, output):
    armature, mesh = make_donor_rig(source)
    sb.write_animation(armature, 'Idle', 2.4, lambda t: sb.stand(t, 'Idle'))
    idle = idle_world(armature, bpy.context.scene)
    names = []
    for cfg in VARIANTS:
        names.extend(bake_variant(armature, mesh, idle, cfg))
    with TemporaryDirectory(dir=output.parent) as tmp:
        donor = Path(tmp) / 'powerbomb-donor.glb'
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
