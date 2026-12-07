"""Bake all 4 paired Piledriver variants (prone, supine, prone_pain, supine_pain)
from D:/MuscleDetective/runs and append them to survivor.glb.

blender -b --factory-startup --python-exit-code 1 --python zombie-rogue/tools/build_piledriver.py -- \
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
    SCALE, SOURCE_BONES, TURN, ease, ground, idle_world, retarget, set_pose,
)

IDENTITY = Vector(), Quaternion()
RUNS = Path(r'D:\MuscleDetective\runs')

# 全4種のパイルドライバー（うつ伏せ・仰向け転がり・うつ伏せ悶絶・仰向け悶絶）。
# いずれも 30fps 元データを Blender 24fps シーンでサンプリングし、
# f24=56 付近が頭頂インパクト、f24=60 でリリースして投げ手は独立接地で Idle へ復帰。
VARIANTS = (
    {
        'dir': RUNS / 'paired_motion_smooth' / 'piledriver_prone_head_entry_v1',
        'kill': 'StealthKill_PiledriverProne',
        'victim': 'StealthVictim_PiledriverProne',
        'pair_frames': 88,
        'frames': 100,
        'release_frame': 60,
    },
    {
        'dir': RUNS / 'paired_motion_smooth' / 'piledriver_supine_head_entry_v2',
        'kill': 'StealthKill_PiledriverSupine',
        'victim': 'StealthVictim_PiledriverSupine',
        'pair_frames': 98,
        'frames': 110,
        'release_frame': 60,
    },
    {
        'dir': RUNS / 'piledriver_sol' / 'final' / 'prone_pain',
        'kill': 'StealthKill_PiledriverPronePain',
        'victim': 'StealthVictim_PiledriverPronePain',
        'pair_frames': 136,
        'frames': 148,
        'release_frame': 60,
    },
    {
        'dir': RUNS / 'piledriver_sol' / 'final' / 'supine_pain',
        'kill': 'StealthKill_PiledriverSupinePain',
        'victim': 'StealthVictim_PiledriverSupinePain',
        'pair_frames': 146,
        'frames': 158,
        'release_frame': 60,
    },
)


def mesh_shift(armature, mesh, pose, heads):
    scratch = pose.copy()
    ground(armature, mesh, scratch, heads, .008)
    return scratch['Pelvis'][0].z - pose['Pelvis'][0].z


def shift_pose(pose, dz):
    offset = Vector((0, 0, dz))
    return {joint: (p + offset if joint != 'Root' else p, q) for joint, (p, q) in pose.items()}


def piledriver_samples(folder, scene, frames):
    before = set(scene.objects)
    actions = set(bpy.data.actions)
    at = scene.frame_current, scene.frame_subframe
    try:
        rigs = []
        for fname in ('PileDriver_A.glb', 'PileDriver_B.glb'):
            pre = set(scene.objects)
            bpy.ops.import_scene.gltf(filepath=str(folder / fname))
            added = set(scene.objects) - pre
            rig, = (obj for obj in added if obj.type == 'ARMATURE')
            data = rig.animation_data
            if data and data.nla_tracks:
                strip = data.nla_tracks[0].strips[0]
                data.use_nla = False
                data.action = strip.action
                if hasattr(data, 'action_slot') and hasattr(strip, 'action_slot'):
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
    pair_frames = cfg['pair_frames']
    total_frames = cfg['frames']
    rel_f = cfg['release_frame']
    src_frames = list(range(pair_frames + 1))
    pairs = piledriver_samples(cfg['dir'], scene, src_frames)
    origin = pairs[0][0]['pelvis'][0].copy()
    origin.z = 0
    sequences = [[], []]

    for f, (a, b) in zip(src_frames, pairs):
        pa, pb = (s['pelvis'][0] - origin for s in (a, b))
        v = retarget(b, pb, IDENTITY, heads, solve)
        # 抱え上げ〜突き刺し完了まで両手を相手の腰基準で追従させる
        grip = ease((f - 14) / 8) * (1 - ease((f - rel_f) / 5))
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
        # リリース後は投げ手・受け手を独立接地させて浮きゼロを保証
        sep = ease((f - rel_f) / 5) if f > rel_f else 0.0
        sequences[0].append(shift_pose(p, common + (sh_p - common) * sep))
        sequences[1].append(shift_pose(v, common + (sh_v - common) * sep))

    victim_end = sequences[1][-1]
    thrower_end = sequences[0][-1]
    last = pairs[-1][0]
    for i in range(1, total_frames - pair_frames + 1):
        blend = ease(i / (total_frames - pair_frames))
        pelvis = thrower_end['Pelvis'][0].lerp(idle['Pelvis'][0], blend)
        root = idle['Root'][0] * blend, Quaternion().slerp(idle['Root'][1], blend)
        pose = retarget(last, pelvis, root, heads, solve, neutral=idle, blend=blend)
        if i == total_frames - pair_frames:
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
    print(f"{cfg['kill']} ({total_frames}f = {total_frames/24:.3f}s) final glTF pelvis: lateral={px:.4f} rearward={-py:.4f}")
    return names


def main(source, baseline, output):
    armature, mesh = make_donor_rig(source)
    sb.write_animation(armature, 'Idle', 2.4, lambda t: sb.stand(t, 'Idle'))
    idle = idle_world(armature, bpy.context.scene)
    names = []
    for cfg in VARIANTS:
        names.extend(bake_variant(armature, mesh, idle, cfg))
    with TemporaryDirectory(dir=output.parent) as tmp:
        donor = Path(tmp) / 'piledriver-donor.glb'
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
