"""Paired Manny → reduced-survivor retarget for tag-team moves (lock / slam / arm break).

Reuses the retargeting helpers from survivor_german.py. Source GLBs live in
muscle-detective/assets/glbs and contain two rigs (Powerbomb_A = attacker,
Powerbomb_B = victim); each clip animates only one of them, so the pair's
spatial relation has to be kept from the source instead of being rebuilt.
"""

import math

import bpy
from mathutils import Quaternion, Vector

from survivor_german import (LIMBS, SCALE, SOURCE_BONES, TORSO, TURN, ease, fit_limb, ground,
                             idle_world, retarget, set_pose)

FRAMES = 40          # output frames (24 fps → 40/24 s)
OUTPUT_FPS = 24


def source_samples(path, scene, actions, frames=FRAMES, beats=None):
    """Sample both rigs at `frames + 1` evenly spaced source times."""
    before = set(scene.objects)
    stored = set(bpy.data.actions)
    at = scene.frame_current, scene.frame_subframe
    try:
        bpy.ops.import_scene.gltf(filepath=str(path))
        imported = set(scene.objects) - before
        rigs = []
        for side, action_name in zip('AB', actions):
            rig, = (obj for obj in imported if obj.type == 'ARMATURE' and obj.name == f'Powerbomb_{side}')
            data = rig.animation_data
            strip, = (strip for track in data.nla_tracks for strip in track.strips
                      if strip.action.name == action_name)
            data.use_nla = False
            data.action = strip.action
            data.action_slot = strip.action_slot
            rigs.append(rig)
        rest = [{name: (rig.matrix_world @ rig.data.bones[name].matrix_local).to_quaternion()
                 for name in SOURCE_BONES} for rig in rigs]
        span = rigs[0].animation_data.action.frame_range
        end = beats[-1][1] if beats else span[1]
        result = []
        for i in range(frames + 1):
            frame = i / frames * end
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
        for action in set(bpy.data.actions) - stored:
            bpy.data.actions.remove(action)
        scene.frame_set(at[0], subframe=at[1])


def build_pair(path, actions, armature, mesh, heads, solve_limb, save_action,
               names, frames=FRAMES, ground_victim_below=.16, lock_frames=(0, 0)):
    """Bake one paired clip set.

    names        — (attacker_clip, victim_clip) action names to create
    lock_frames  — (start, end) frames where both hands pin the victim's head
    """
    scene = bpy.context.scene
    pairs = source_samples(path, scene, actions, frames)
    idle = idle_world(armature, scene)
    origin = pairs[0][0]['pelvis'][0].copy()
    origin.z = 0
    data = armature.animation_data
    poses = [[], []]
    lock_from, lock_to = lock_frames
    start_height = pairs[0][1]['pelvis'][0].z
    for i, (a, b) in enumerate(pairs):
        p = a['pelvis'][0] - origin
        v = b['pelvis'][0] - origin
        a = a.copy()
        b = b.copy()
        # Blend into the shared Idle at both ends so the move can be chained.
        start = 1 - ease(i / 5)
        settle = ease((i - (frames - 6)) / 6)
        blend = max(start, settle)
        p = p.lerp(idle['Pelvis'][0], blend)
        root = idle['Root'][0] * blend, Quaternion().slerp(idle['Root'][1], blend)
        # Victim is only grounded while it is not lifted off the floor.
        lifted = b['pelvis'][0].z > start_height + .10
        ankles = {}
        for side in 'RL':
            fp, fq = a[f'foot_{side.lower()}']
            ankle = fp - origin
            if not lifted:
                dest, dest_q = idle[f'Ankle{side}']
                ankle = ankle.lerp(dest, blend)
                fq = fq.slerp(dest_q, blend)
            ankles[side] = ankle, fq
        # Pin the attacker's hands to the victim's head between lock frames.
        hands = {}
        if lock_to > lock_from:
            caught = ease((i - lock_from) / 3) * (1 - ease((i - lock_to) / 4))
        else:
            caught = 0
        if caught:
            head = b['Head'][0]
            for side, sign in (('R', 1), ('L', -1)):
                hands[side] = head + Vector((sign * .085, .02, -.04)), caught
        attacker = retarget(a, p, root, heads, solve_limb,
                            hands if caught else None, ankles, idle, blend)
        victim = retarget(b, v, (Vector(), Quaternion()), heads, solve_limb)
        if i in (0, frames):
            attacker = {name: (pos.copy(), q.copy()) for name, (pos, q) in idle.items()}
        else:
            ground(armature, mesh, attacker, heads, .009)
            if caught:
                head = None
                for side in 'RL':
                    fit_limb(attacker, a, side, LIMBS[0], heads, solve_limb, hands if caught else None, ankles, idle, blend)
                ground(armature, mesh, attacker, heads, None)
        if not lifted:
            ground(armature, mesh, victim, heads, .009)
        poses[0].append(attacker)
        poses[1].append(victim)
    for name, sequence in zip(names, poses):
        action = bpy.data.actions.new(name)
        data.action = action
        for frame, world in enumerate(sequence):
            set_pose(armature, world, heads, frame)
        save_action(armature, name, action)


TAGMOVES = (
    # Headlock slam: attacker traps the head, victim stays on their feet and
    # struggles, then gets slammed. Reads as the "pinned, in pain" version.
    {'names': ('StealthKill_Headlock', 'StealthVictim_Headlock'),
     'source': 'chokeslam_v2c.glb', 'actions': ('Chokeslam_A_V6', 'Chokeslam_B_V6'),
     'lock': (4, 22), 'back_offset': .55},
    # Arm break: attacker wrenches the limb, victim collapses.
    {'names': ('StealthKill_Armbreak', 'StealthVictim_Armbreak'),
     'source': 'armbreaker_v2.glb', 'actions': ('ArmBreaker_A', 'ArmBreaker_B'),
     'lock': (6, 20), 'back_offset': 1.6},
)

SOURCE_DIR = 'muscle-detective/assets/glbs'


def add_tagmoves(root, armature, mesh, heads, solve_limb, save_action):
    for move in TAGMOVES:
        path = root / SOURCE_DIR / move['source']
        if not path.is_file():
            raise SystemExit(f'Tag move source not found: {path}')
        build_pair(path, move['actions'], armature, mesh, heads, solve_limb, save_action,
                   move['names'], lock_frames=move['lock'])
