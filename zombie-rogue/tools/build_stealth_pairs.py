"""Append 60fps paired stealth-kill clips (Choke / Skull / Throat) to survivor.glb.

Leaves all existing clips in the baseline GLB byte-identical and appends 6 new
paired clips (attacker + victim) authored on a shared origin (+Y forward, +Z up):
  - StealthKill_ChokePair  / StealthVictim_ChokePair  (2.20s, 132F @ 60fps)
  - StealthKill_SkullPair  / StealthVictim_SkullPair  (1.55s,  93F @ 60fps)
  - StealthKill_ThroatPair / StealthVictim_ThroatPair (1.45s,  87F @ 60fps)

Run:
    blender -b --factory-startup --python-exit-code 1 \
        --python zombie-rogue/tools/build_stealth_pairs.py -- \
        SOURCE.blend --baseline survivor.glb --output candidate.glb
"""
import math
import sys
from argparse import ArgumentParser
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_survivor as sb
from build_tagmoves import OUTPUT, append_clips, make_donor_rig

V = Vector
FPS = 60


def _smoothstep(u):
    u = sb.clamp(u)
    return u * u * (3.0 - 2.0 * u)


def _mixv(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


def _sample_keys(keys, t):
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0, _), (t1, v1, ease) in zip(keys, keys[1:]):
        if t <= t1:
            u = sb.clamp((t - t0) / max(1e-6, t1 - t0))
            if ease == 'accel':
                f = u ** 2.0
            elif ease == 'decel':
                f = 1.0 - (1.0 - u) ** 2.4
            elif ease == 'linear':
                f = u
            else:
                f = u * u * (3.0 - 2.0 * u)
            if isinstance(v0, (tuple, list)):
                return tuple(a + (b - a) * f for a, b in zip(v0, v1))
            return v0 + (v1 - v0) * f
    return keys[-1][1]


def _clamp_target(origin, target, max_r):
    vec = V(target) - origin
    if vec.length > max_r:
        return tuple(origin + vec.normalized() * max_r)
    return target


def _reaction_body(pelvis, root, hips, waist, chest, head):
    rq = sb.turn(*root)
    shift = V(pelvis) - rq @ sb.HEADS['Pelvis']
    return (tuple(shift), rq, sb.turn(*hips), sb.turn(*waist), sb.turn(*chest), sb.turn(*head))


# ===========================================================================
# MOVE 1: CHOKE SLEEPER (2.20s, hitAt=0.72, hideWeapon=True)
# ===========================================================================
# Pair spacing tune (metres / radians). The ZIP original authored the two heads
# on the same axis and let them collide (min head-to-head 0.032 m during the
# lock). These offsets keep a real rear-naked-choke silhouette: the attacker
# stands slightly to one side and behind, his chin beside the victim's ear.
SPACE = {'v_fwd': 0.0, 'a_back': 0.180, 'a_side': 0.100,
         'a_head_yaw': 0.450, 'a_head_pitch': 0.300, 'a_head_roll': 0.0,
         'a_roll': 0.0, 'v_head_pitch': 0.0, 'v_chest_pitch': 0.0,
         'v_head_yaw': 0.0, 'v_head_roll': 0.0}


def choke_pair(t):
    strug_env = _smoothstep((t - 0.22) / 0.08) * (1.0 - _smoothstep((t - 0.66) / 0.05))
    s1 = math.sin(t * 32.0) * strug_env
    s2 = math.cos(t * 24.0) * strug_env

    # --- VICTIM ---
    v_pel = _sample_keys((
        (0.00, (0.00, 0.58, 0.87), 'smooth'),
        (0.16, (0.00, 0.52, 0.83), 'smooth'),
        (0.26, (0.00, 0.42, 0.78), 'decel'),
        (0.68, (0.01, 0.41, 0.76), 'smooth'),
        (0.76, (0.04, 0.48, 0.56), 'accel'),
        (0.86, (0.14, 0.68, 0.28), 'accel'),
        (0.94, (0.22, 0.82, 0.16), 'decel'),
        (1.00, (0.23, 0.84, 0.16), 'smooth'),
    ), t)
    v_root = _sample_keys((
        (0.00, ( 0.00, 0.00,  0.00), 'smooth'),
        (0.16, ( 0.06, 0.00,  0.00), 'smooth'),
        (0.26, ( 0.16, 0.02, -0.04), 'smooth'),
        (0.68, ( 0.20, 0.03, -0.05), 'smooth'),
        (0.76, (-0.12, 0.10, -0.10), 'accel'),
        (0.86, (-0.64, 0.24, -0.22), 'accel'),
        (0.94, (-1.34, 0.34, -0.34), 'decel'),
        (1.00, (-1.40, 0.36, -0.36), 'smooth'),
    ), t)
    v_torso = _sample_keys((
        (0.00, (-0.02, 0.00,  0.01, 0.00, -0.02, 0.00,  0.00), 'smooth'),
        (0.16, ( 0.06, 0.00,  0.10, 0.00,  0.16, 0.00,  0.05), 'smooth'),
        (0.26, ( 0.12, 0.04,  0.16, 0.06,  0.22, 0.04,  0.08), 'smooth'),
        (0.68, ( 0.14, 0.03,  0.18, 0.05,  0.24, 0.05,  0.06), 'smooth'),
        (0.76, (-0.18, 0.00, -0.22, 0.00, -0.50, 0.28, -0.22), 'accel'),
        (0.86, (-0.14, 0.00, -0.14, 0.00, -0.26, 0.30, -0.25), 'smooth'),
        (0.94, (-0.02, 0.02, -0.02, 0.04,  0.08, 0.24, -0.30), 'decel'),
        (1.00, ( 0.00, 0.02,  0.00, 0.04,  0.10, 0.24, -0.32), 'smooth'),
    ), t)
    wx, wz, cx, cz, hx, hy, hz = v_torso
    v_body = _reaction_body(
        (v_pel[0] + 0.012 * s1, v_pel[1] + SPACE['v_fwd'], v_pel[2]),
        (v_root[0], v_root[1] + 0.04 * s1, v_root[2] + 0.05 * s2),
        (0.0, 0.0, 0.0),
        (wx, 0.0, wz + 0.05 * s1),
        (cx + SPACE['v_chest_pitch'], 0.0, cz + 0.07 * s2),
        (hx + 0.07 * s2 + SPACE['v_head_pitch'],
         hy + 0.09 * s1 + SPACE['v_head_roll'],
         hz + 0.15 * s1 + SPACE['v_head_yaw']),
    )
    vw_pre = sb.pose_transforms(v_body)
    v_throat = vw_pre['Head'][0] + vw_pre['Head'][1] @ V((0.0, 0.08, -0.05))
    v_backhead = vw_pre['Head'][0] + vw_pre['Head'][1] @ V((0.0, -0.08, 0.02))

    v_fr = _sample_keys((
        (0.00, (0.13, 0.52, 0.105), 'smooth'),
        (0.26, (0.15, 0.52, 0.105), 'smooth'),
        (0.68, (0.16, 0.53, 0.105), 'smooth'),
        (0.84, (0.17, 0.40, 0.110), 'smooth'),
        (0.94, (0.18, 0.18, 0.105), 'decel'),
        (1.00, (0.19, 0.16, 0.105), 'smooth'),
    ), t)
    v_fl = _sample_keys((
        (0.00, (-0.13, 0.62, 0.105), 'smooth'),
        (0.26, (-0.14, 0.58, 0.105), 'smooth'),
        (0.68, (-0.15, 0.56, 0.105), 'smooth'),
        (0.84, (-0.08, 0.38, 0.110), 'smooth'),
        (0.94, (-0.06, 0.14, 0.105), 'decel'),
        (1.00, (-0.06, 0.13, 0.105), 'smooth'),
    ), t)
    v_fr = (v_fr[0] + 0.02 * s1, v_fr[1] + 0.03 * max(0.0, s1), v_fr[2] + 0.025 * max(0.0, s1))
    v_fl = (v_fl[0] - 0.02 * s2, v_fl[1] + 0.03 * max(0.0, -s1), v_fl[2] + 0.025 * max(0.0, -s1))
    v_fr = _clamp_target(vw_pre['HipR'][0], v_fr, 0.77)
    v_fl = _clamp_target(vw_pre['HipL'][0], v_fl, 0.77)

    v_r_pole = _sample_keys((
        (0.00, ( 0.14, 1.0, 0.05), 'smooth'),
        (0.74, ( 0.18, 1.0, 0.08), 'smooth'),
        (0.86, ( 0.72, 0.3, 0.32), 'smooth'),
        (1.00, ( 0.85, 0.1, 0.28), 'smooth'),
    ), t)
    v_l_pole = _sample_keys((
        (0.00, (-0.14, 1.0, 0.05), 'smooth'),
        (0.74, (-0.18, 1.0, 0.08), 'smooth'),
        (0.86, (-0.72, 0.3, 0.32), 'smooth'),
        (1.00, (-0.85, 0.1, 0.28), 'smooth'),
    ), t)

    grab_k = _smoothstep((t - 0.16) / 0.10) * (1.0 - _smoothstep((t - 0.70) / 0.05))
    v_hr_base = _sample_keys((
        (0.00, ( 0.28, 0.72, 0.96), 'smooth'),
        (0.72, ( 0.26, 0.58, 1.00), 'smooth'),
        (0.84, ( 0.42, 0.80, 0.42), 'accel'),
        (0.94, ( 0.56, 1.06, 0.11), 'decel'),
        (1.00, ( 0.58, 1.08, 0.10), 'smooth'),
    ), t)
    v_hl_base = _sample_keys((
        (0.00, (-0.28, 0.72, 0.96), 'smooth'),
        (0.72, (-0.22, 0.56, 0.98), 'smooth'),
        (0.84, ( 0.00, 0.84, 0.38), 'accel'),
        (0.94, ( 0.06, 1.24, 0.11), 'decel'),
        (1.00, ( 0.08, 1.26, 0.10), 'smooth'),
    ), t)
    v_hr_grab = (v_throat.x + 0.06 + 0.02 * s1, v_throat.y + 0.08, v_throat.z - 0.02 + 0.02 * s2)
    v_hl_grab = (v_throat.x - 0.07 + 0.02 * s2, v_throat.y + 0.07, v_throat.z - 0.01 - 0.02 * s1)
    v_hr = _clamp_target(vw_pre['ArmR'][0], _mixv(v_hr_base, v_hr_grab, grab_k), 0.48)
    v_hl = _clamp_target(vw_pre['ArmL'][0], _mixv(v_hl_base, v_hl_grab, grab_k), 0.48)

    arm_pole_z = 0.25 if t > 0.76 else -0.35
    v_hands = {
        'R': (v_hr, sb.turn(0.6, 0.0, -0.3), (0.85, 0.15, arm_pole_z)),
        'L': (v_hl, sb.turn(0.6, 0.0,  0.3), (-0.85, 0.15, arm_pole_z)),
    }
    v_feet = {
        'R': (v_fr, sb.turn(0.0, 0.0, -0.10), v_r_pole),
        'L': (v_fl, sb.turn(0.0, 0.0,  0.10), v_l_pole),
    }

    # --- ATTACKER ---
    _, rest_h, _ = sb.idle_pose()
    a_pel = _sample_keys((
        (0.00, (-0.008, 0.006, 0.870), 'smooth'),
        (0.14, ( 0.000, 0.260, 0.815), 'decel'),
        (0.26, (-0.015, 0.195, 0.790), 'smooth'),
        (0.66, (-0.020, 0.185, 0.780), 'smooth'),
        (0.73, (-0.025, 0.175, 0.765), 'accel'),
        (0.84, (-0.075, 0.030, 0.845), 'smooth'),
        (1.00, (-0.008, 0.006, 0.870), 'smooth'),
    ), t)
    a_torso = _sample_keys((
        (0.00, (-0.03, -0.03, -0.01,  0.02,  0.01,  0.03, -0.01,  0.00, -0.02), 'smooth'),
        (0.14, (-0.06, -0.06, -0.12, -0.05, -0.14, -0.06,  0.12,  0.05,  0.10), 'smooth'),
        (0.26, ( 0.04, -0.04,  0.06, -0.04,  0.08, -0.05, -0.06, -0.18,  0.12), 'smooth'),
        (0.68, ( 0.06, -0.04,  0.08, -0.05,  0.10, -0.06, -0.08, -0.20,  0.14), 'smooth'),
        (0.73, ( 0.09, -0.06,  0.11, -0.06,  0.13, -0.08, -0.10, -0.22,  0.16), 'accel'),
        (0.86, (-0.03, -0.02, -0.03,  0.00, -0.02,  0.00,  0.02,  0.00,  0.00), 'smooth'),
        (1.00, (-0.03, -0.03, -0.01,  0.02,  0.01,  0.03, -0.01,  0.00, -0.02), 'smooth'),
    ), t)
    ahx, ahz, awx, awz, acx, acz, ahex, ahey, ahez = a_torso
    a_pel = (a_pel[0] + SPACE['a_side'], a_pel[1] - SPACE['a_back'], a_pel[2])
    a_body = _reaction_body(
        a_pel, (0.0, 0.0, 0.0),
        (ahx, SPACE['a_roll'] * 0.35, ahz), (awx, SPACE['a_roll'] * 0.65, awz),
        (acx, SPACE['a_roll'], acz),
        (ahex + SPACE['a_head_pitch'], ahey + SPACE['a_head_roll'],
         ahez + SPACE['a_head_yaw']),
    )
    aw_pre = sb.pose_transforms(a_body)

    lock_k = _smoothstep((t - 0.13) / 0.10) * (1.0 - _smoothstep((t - 0.74) / 0.09))
    cinch = _smoothstep((t - 0.64) / 0.08) * (1.0 - _smoothstep((t - 0.74) / 0.06))
    a_hr_lock = (v_throat.x - 0.11, v_throat.y + 0.02 - 0.02 * cinch, v_throat.z - 0.01)
    a_hl_lock = (v_backhead.x + 0.04, v_backhead.y + 0.02, v_backhead.z + 0.01 + 0.02 * cinch)

    a_hr = _clamp_target(aw_pre['ArmR'][0], _mixv(rest_h['R'][0], a_hr_lock, lock_k), 0.49)
    a_hl = _clamp_target(aw_pre['ArmL'][0], _mixv(rest_h['L'][0], a_hl_lock, lock_k), 0.49)
    a_hands = {
        'R': (a_hr, rest_h['R'][1].slerp(sb.turn(0.75, -0.40, 1.05), lock_k),
              _mixv(rest_h['R'][2], (0.85, 0.35, -0.25), lock_k)),
        'L': (a_hl, rest_h['L'][1].slerp(sb.turn(0.85,  0.35, -0.85), lock_k),
              _mixv(rest_h['L'][2], (-0.85, 0.25, -0.20), lock_k)),
    }
    a_fr = _sample_keys((
        (0.00, (0.128, -0.072, 0.105), 'smooth'),
        (0.14, (0.200,  0.070, 0.105), 'smooth'),
        (0.26, (0.210,  0.010, 0.105), 'smooth'),
        (0.74, (0.210,  0.000, 0.105), 'smooth'),
        (0.88, (0.140, -0.080, 0.105), 'smooth'),
        (1.00, (0.128, -0.072, 0.105), 'smooth'),
    ), t)
    a_fl = _sample_keys((
        (0.00, (-0.132, 0.030, 0.105), 'smooth'),
        (0.14, (-0.160, 0.280, 0.105), 'smooth'),
        (0.26, (-0.175, 0.250, 0.105), 'smooth'),
        (0.74, (-0.175, 0.240, 0.105), 'smooth'),
        (0.88, (-0.150, 0.060, 0.105), 'smooth'),
        (1.00, (-0.132, 0.030, 0.105), 'smooth'),
    ), t)
    a_fr = (a_fr[0] + SPACE['a_side'], a_fr[1] - SPACE['a_back'], a_fr[2])
    a_fl = (a_fl[0] + SPACE['a_side'], a_fl[1] - SPACE['a_back'], a_fl[2])
    a_feet = {
        'R': (a_fr, sb.turn(0.02, 0.0, -0.14), (0.16, 1.0, 0.05)),
        'L': (a_fl, sb.turn(0.00, 0.0,  0.12), (-0.16, 1.0, 0.05)),
    }
    zero_grip = sb.turn(0.0, 0.0, 0.0)
    return (a_body, a_hands, a_feet, zero_grip), (v_body, v_hands, v_feet, zero_grip)


# ===========================================================================
# MOVE 2: KNEE KICK -> OVERHEAD SKULL SMASH (1.55s, cueAt=0.24, hitAt=0.58)
# ===========================================================================
def skull_pair(t):
    # --- VICTIM ---
    v_pel = _sample_keys((
        (0.00, (0.00, 0.58, 0.87), 'smooth'),
        (0.23, (0.00, 0.58, 0.87), 'smooth'),
        (0.35, (0.01, 0.64, 0.50), 'accel'),
        (0.57, (0.01, 0.66, 0.48), 'smooth'),
        (0.66, (0.02, 0.76, 0.24), 'accel'),
        (0.78, (0.03, 0.84, 0.16), 'decel'),
        (1.00, (0.03, 0.84, 0.16), 'smooth'),
    ), t)
    v_root = _sample_keys((
        (0.00, ( 0.00, 0.00, 0.00), 'smooth'),
        (0.23, ( 0.00, 0.00, 0.00), 'smooth'),
        (0.35, (-0.28, 0.02, 0.00), 'accel'),
        (0.57, (-0.24, 0.04, 0.05), 'smooth'),
        (0.66, (-1.18, 0.08, 0.04), 'accel'),
        (0.78, (-1.42, 0.10, 0.04), 'decel'),
        (1.00, (-1.42, 0.10, 0.04), 'smooth'),
    ), t)
    v_torso = _sample_keys((
        (0.00, (-0.02, 0.00,  0.01, 0.00, -0.02, 0.00, 0.00), 'smooth'),
        (0.23, (-0.02, 0.00,  0.01, 0.00, -0.02, 0.00, 0.00), 'smooth'),
        (0.35, (-0.20, 0.00, -0.24, 0.00,  0.18, 0.00, 0.00), 'accel'),
        (0.57, (-0.16, 0.08, -0.18, 0.14,  0.34, 0.06, 0.22), 'smooth'),
        (0.66, (-0.14, 0.00, -0.16, 0.00, -0.28, 0.12, 0.10), 'accel'),
        (0.78, ( 0.02, 0.00,  0.04, 0.00,  0.12, 0.25, 0.22), 'decel'),
        (1.00, ( 0.02, 0.00,  0.04, 0.00,  0.12, 0.25, 0.22), 'smooth'),
    ), t)
    wx, wz, cx, cz, hx, hy, hz = v_torso
    v_body = _reaction_body(v_pel, v_root, (0.0, 0.0, 0.0), (wx, 0.0, wz), (cx, 0.0, cz), (hx, hy, hz))
    vw_pre = sb.pose_transforms(v_body)

    v_hr = _sample_keys((
        (0.00, ( 0.28, 0.72, 0.96), 'smooth'),
        (0.23, ( 0.28, 0.72, 0.96), 'smooth'),
        (0.36, ( 0.26, 0.92, 0.40), 'accel'),
        (0.57, ( 0.28, 0.94, 0.36), 'smooth'),
        (0.76, ( 0.44, 1.24, 0.11), 'decel'),
        (1.00, ( 0.44, 1.24, 0.10), 'smooth'),
    ), t)
    v_hl = _sample_keys((
        (0.00, (-0.28, 0.72, 0.96), 'smooth'),
        (0.23, (-0.28, 0.72, 0.96), 'smooth'),
        (0.36, (-0.24, 0.92, 0.40), 'accel'),
        (0.57, (-0.26, 0.94, 0.36), 'smooth'),
        (0.76, (-0.42, 1.28, 0.11), 'decel'),
        (1.00, (-0.42, 1.28, 0.10), 'smooth'),
    ), t)
    v_hr = _clamp_target(vw_pre['ArmR'][0], v_hr, 0.48)
    v_hl = _clamp_target(vw_pre['ArmL'][0], v_hl, 0.48)

    v_fr = _sample_keys((
        (0.00, (0.13, 0.52, 0.105), 'smooth'),
        (0.23, (0.13, 0.52, 0.105), 'smooth'),
        (0.35, (0.15, 0.38, 0.115), 'accel'),
        (0.58, (0.15, 0.38, 0.115), 'smooth'),
        (0.78, (0.16, 0.12, 0.105), 'decel'),
        (1.00, (0.16, 0.12, 0.105), 'smooth'),
    ), t)
    v_fl = _sample_keys((
        (0.00, (-0.13, 0.62, 0.105), 'smooth'),
        (0.23, (-0.13, 0.62, 0.105), 'smooth'),
        (0.35, (-0.15, 0.42, 0.115), 'accel'),
        (0.58, (-0.15, 0.42, 0.115), 'smooth'),
        (0.78, (-0.16, 0.14, 0.105), 'decel'),
        (1.00, (-0.16, 0.14, 0.105), 'smooth'),
    ), t)
    v_fr = _clamp_target(vw_pre['HipR'][0], v_fr, 0.77)
    v_fl = _clamp_target(vw_pre['HipL'][0], v_fl, 0.77)

    v_leg_pole_r = _sample_keys((
        (0.00, ( 0.14, 1.00, 0.05), 'smooth'),
        (0.35, ( 0.24, 1.00, 0.16), 'smooth'),
        (0.60, ( 0.36, 0.85, 0.20), 'smooth'),
        (0.78, ( 0.85, 0.10, 0.28), 'smooth'),
        (1.00, ( 0.85, 0.10, 0.28), 'smooth'),
    ), t)
    v_leg_pole_l = _sample_keys((
        (0.00, (-0.14, 1.00, 0.05), 'smooth'),
        (0.35, (-0.24, 1.00, 0.16), 'smooth'),
        (0.60, (-0.36, 0.85, 0.20), 'smooth'),
        (0.78, (-0.85, 0.10, 0.28), 'smooth'),
        (1.00, (-0.85, 0.10, 0.28), 'smooth'),
    ), t)
    v_hands = {
        'R': (v_hr, sb.turn(0.2, 0.0, -0.2), (0.85, -0.2, 0.45)),
        'L': (v_hl, sb.turn(0.2, 0.0,  0.2), (-0.85, -0.2, 0.45)),
    }
    foot_pitch = -0.6 if t > 0.30 else 0.0
    v_feet = {
        'R': (v_fr, sb.turn(foot_pitch, 0.0, -0.08), v_leg_pole_r),
        'L': (v_fl, sb.turn(foot_pitch, 0.0,  0.08), v_leg_pole_l),
    }

    # --- ATTACKER ---
    a_pel = _sample_keys((
        (0.00, (-0.008, 0.006, 0.870), 'smooth'),
        (0.14, (-0.030, 0.100, 0.840), 'smooth'),
        (0.24, (-0.025, 0.180, 0.835), 'accel'),
        (0.36, ( 0.020, 0.080, 0.850), 'smooth'),
        (0.49, ( 0.030, 0.040, 0.845), 'smooth'),
        (0.58, ( 0.010, 0.210, 0.720), 'accel'),
        (0.68, ( 0.005, 0.220, 0.700), 'decel'),
        (0.78, ( 0.005, 0.205, 0.715), 'smooth'),
        (1.00, (-0.008, 0.006, 0.870), 'smooth'),
    ), t)
    a_torso = _sample_keys((
        (0.00, (-0.03, -0.03, -0.01,  0.02,  0.01,  0.03, -0.01, -0.02), 'smooth'),
        (0.24, ( 0.05,  0.08,  0.07,  0.06,  0.09,  0.05, -0.07, -0.08), 'accel'),
        (0.49, ( 0.04, -0.14,  0.14, -0.10,  0.22, -0.14, -0.18,  0.18), 'smooth'),
        (0.58, (-0.06,  0.06, -0.22,  0.06, -0.32,  0.08,  0.22, -0.08), 'accel'),
        (0.68, (-0.08,  0.08, -0.26,  0.08, -0.36,  0.10,  0.24, -0.10), 'decel'),
        (0.78, (-0.06,  0.06, -0.22,  0.06, -0.30,  0.08,  0.20, -0.08), 'smooth'),
        (1.00, (-0.03, -0.03, -0.01,  0.02,  0.01,  0.03, -0.01, -0.02), 'smooth'),
    ), t)
    ahx, ahz, awx, awz, acx, acz, ahex, ahez = a_torso
    a_body = _reaction_body(a_pel, (0.0, 0.0, 0.0), (ahx, 0.0, ahz), (awx, 0.0, awz), (acx, 0.0, acz), (ahex, 0.0, ahez))
    aw_pre = sb.pose_transforms(a_body)

    a_hr_pose = _sample_keys((
        (0.00, (.292, .145, .962,  1.02, .22, -.32), 'smooth'),
        (0.24, (.340, .120, 1.08,  1.15, .15, -.38), 'smooth'),
        (0.49, (.140, .000, 1.78,  2.02, .00, -.12), 'smooth'),
        (0.58, (.080, .560, 1.08, -0.18, .00,  .05), 'accel'),
        (0.68, (.060, .510, 0.78, -1.12, .00,  .08), 'decel'),
        (0.78, (.060, .490, 0.76, -1.18, .00,  .08), 'smooth'),
        (1.00, (.292, .145, .962,  1.02, .22, -.32), 'smooth'),
    ), t)
    a_hl_pos = _sample_keys((
        (0.00, (-.278,  .125, .965), 'smooth'),
        (0.24, (-.340,  .220, 1.08), 'smooth'),
        (0.49, (-.300,  .180, 1.32), 'smooth'),
        (0.58, (-.340, -.020, 0.96), 'accel'),
        (0.78, (-.340, -.080, 0.92), 'smooth'),
        (1.00, (-.278,  .125, .965), 'smooth'),
    ), t)
    a_pr = _sample_keys((
        (0.00, (.62, -.72, -.42), 'smooth'),
        (0.49, (.44,  .70,  .15), 'smooth'),
        (0.58, (.54,  .18, -.45), 'smooth'),
        (1.00, (.62, -.72, -.42), 'smooth'),
    ), t)
    hx, hy, hz, hp, hr, hyz = a_hr_pose
    hr_pos = _clamp_target(aw_pre['ArmR'][0], (hx, hy, hz), 0.49)
    hl_pos = _clamp_target(aw_pre['ArmL'][0], a_hl_pos, 0.49)
    a_hands = {
        'R': (hr_pos, sb.turn(hp, hr, hyz), a_pr),
        'L': (hl_pos, sb.turn(0.25, -0.20, 0.15), (-0.65, -0.55, -0.40)),
    }
    drag_deg = _sample_keys((
        (0.00,   0.0, 'smooth'),
        (0.49, -15.0, 'smooth'),
        (0.55, -24.0, 'smooth'),
        (0.58,  -3.0, 'accel'),
        (0.62,  14.0, 'decel'),
        (0.76,  10.0, 'smooth'),
        (1.00,   0.0, 'smooth'),
    ), t)
    a_grip = sb.turn(-math.radians(drag_deg), 0.0, 0.0)

    a_fr = _sample_keys((
        (0.00, (0.128, -0.072, 0.105), 'smooth'),
        (0.14, (0.140, -0.040, 0.280), 'smooth'),
        (0.24, (0.125,  0.560, 0.460), 'accel'),
        (0.36, (0.180, -0.020, 0.105), 'decel'),
        (0.58, (0.180, -0.020, 0.115), 'smooth'),
        (0.78, (0.180, -0.020, 0.105), 'smooth'),
        (1.00, (0.128, -0.072, 0.105), 'smooth'),
    ), t)
    a_fl = _sample_keys((
        (0.00, (-0.132, 0.030, 0.105), 'smooth'),
        (0.16, (-0.140, 0.150, 0.105), 'smooth'),
        (0.48, (-0.150, 0.170, 0.105), 'smooth'),
        (0.58, (-0.150, 0.260, 0.105), 'accel'),
        (0.78, (-0.150, 0.260, 0.105), 'smooth'),
        (1.00, (-0.132, 0.030, 0.105), 'smooth'),
    ), t)
    a_fr = _clamp_target(aw_pre['HipR'][0], a_fr, 0.77)
    a_fl = _clamp_target(aw_pre['HipL'][0], a_fl, 0.77)
    a_feet = {
        'R': (a_fr, sb.turn(0.35 if 0.15 < t < 0.30 else 0.02, 0.0, -0.10), (0.16, 1.0, 0.08)),
        'L': (a_fl, sb.turn(0.00, 0.0, 0.10), (-0.14, 1.0, 0.05)),
    }
    return (a_body, a_hands, a_feet, a_grip), (v_body, v_hands, v_feet, sb.turn(0.0, 0.0, 0.0))


# ===========================================================================
# MOVE 3: SHOULDER GRAB -> THROAT SLASH (KATANA) (1.45s, hitAt=0.44)
# ===========================================================================
def throat_pair(t):
    # --- VICTIM ---
    v_pel = _sample_keys((
        (0.00, ( 0.00, 0.58, 0.87), 'smooth'),
        (0.24, (-0.02, 0.50, 0.84), 'smooth'),
        (0.42, (-0.02, 0.49, 0.83), 'smooth'),
        (0.52, ( 0.03, 0.58, 0.78), 'accel'),
        (0.66, (-0.06, 0.70, 0.52), 'accel'),
        (0.84, (-0.16, 0.88, 0.17), 'decel'),
        (1.00, (-0.18, 0.90, 0.16), 'smooth'),
    ), t)
    v_root = _sample_keys((
        (0.00, ( 0.00,  0.00,  0.00), 'smooth'),
        (0.24, ( 0.05,  0.04,  0.22), 'smooth'),
        (0.42, ( 0.08,  0.05,  0.26), 'smooth'),
        (0.52, ( 0.22, -0.06, -0.18), 'accel'),
        (0.68, (-0.36, -0.20, -0.12), 'accel'),
        (0.84, (-1.32, -0.34,  0.24), 'decel'),
        (1.00, (-1.40, -0.36,  0.28), 'smooth'),
    ), t)
    v_torso = _sample_keys((
        (0.00, (-0.02,  0.00,  0.01,  0.00, -0.02,  0.00,  0.00), 'smooth'),
        (0.24, ( 0.06,  0.14,  0.08,  0.18,  0.14,  0.08,  0.28), 'smooth'),
        (0.42, ( 0.08,  0.16,  0.10,  0.20,  0.18,  0.10,  0.30), 'smooth'),
        (0.52, ( 0.16, -0.16,  0.22, -0.24,  0.34, -0.16, -0.32), 'accel'),
        (0.68, (-0.22, -0.06, -0.26, -0.08, -0.28, -0.18, -0.15), 'smooth'),
        (0.86, (-0.02,  0.00, -0.02,  0.00,  0.10, -0.22,  0.24), 'decel'),
        (1.00, ( 0.00,  0.00,  0.00,  0.00,  0.12, -0.22,  0.26), 'smooth'),
    ), t)
    wx, wz, cx, cz, hx, hy, hz = v_torso
    v_body = _reaction_body(v_pel, v_root, (0.0, 0.0, 0.0), (wx, 0.0, wz), (cx, 0.0, cz), (hx, hy, hz))
    vw_pre = sb.pose_transforms(v_body)
    v_arm_l = vw_pre['ArmL'][0]
    v_throat = vw_pre['Head'][0] + vw_pre['Head'][1] @ V((0.0, 0.08, -0.05))

    clutch_k = _smoothstep((t - 0.44) / 0.08) * (1.0 - _smoothstep((t - 0.72) / 0.12))
    v_hr_base = _sample_keys((
        (0.00, ( 0.28, 0.72, 0.96), 'smooth'),
        (0.38, ( 0.26, 0.64, 1.02), 'smooth'),
        (0.76, ( 0.16, 1.08, 0.24), 'accel'),
        (0.88, ( 0.02, 1.28, 0.11), 'decel'),
        (1.00, ( 0.00, 1.30, 0.10), 'smooth'),
    ), t)
    v_hl_base = _sample_keys((
        (0.00, (-0.28, 0.72, 0.96), 'smooth'),
        (0.38, (-0.30, 0.62, 1.04), 'smooth'),
        (0.76, (-0.36, 0.98, 0.22), 'accel'),
        (0.88, (-0.50, 1.16, 0.11), 'decel'),
        (1.00, (-0.52, 1.18, 0.10), 'smooth'),
    ), t)
    v_hr = _clamp_target(vw_pre['ArmR'][0], _mixv(v_hr_base, (v_throat.x + 0.06, v_throat.y + 0.06, v_throat.z - 0.02), clutch_k), 0.48)
    v_hl = _clamp_target(vw_pre['ArmL'][0], _mixv(v_hl_base, (v_throat.x - 0.06, v_throat.y + 0.06, v_throat.z - 0.02), clutch_k), 0.48)

    v_fr = _sample_keys((
        (0.00, ( 0.13, 0.52, 0.105), 'smooth'),
        (0.46, ( 0.14, 0.52, 0.105), 'smooth'),
        (0.68, ( 0.12, 0.46, 0.115), 'smooth'),
        (0.86, ( 0.02, 0.20, 0.105), 'decel'),
        (1.00, ( 0.00, 0.18, 0.105), 'smooth'),
    ), t)
    v_fl = _sample_keys((
        (0.00, (-0.13, 0.62, 0.105), 'smooth'),
        (0.46, (-0.14, 0.58, 0.105), 'smooth'),
        (0.68, (-0.18, 0.52, 0.115), 'smooth'),
        (0.86, (-0.24, 0.24, 0.105), 'decel'),
        (1.00, (-0.26, 0.22, 0.105), 'smooth'),
    ), t)
    v_fr = _clamp_target(vw_pre['HipR'][0], v_fr, 0.77)
    v_fl = _clamp_target(vw_pre['HipL'][0], v_fl, 0.77)

    v_r_pole = _sample_keys((
        (0.00, ( 0.14, 1.0, 0.05), 'smooth'),
        (0.56, ( 0.18, 1.0, 0.12), 'smooth'),
        (0.72, ( 0.65, 0.5, 0.30), 'smooth'),
        (0.86, ( 0.85, 0.1, 0.28), 'smooth'),
        (1.00, ( 0.85, 0.1, 0.28), 'smooth'),
    ), t)
    v_l_pole = _sample_keys((
        (0.00, (-0.14, 1.0, 0.05), 'smooth'),
        (0.56, (-0.20, 1.0, 0.12), 'smooth'),
        (0.72, (-0.65, 0.5, 0.30), 'smooth'),
        (0.86, (-0.85, 0.1, 0.28), 'smooth'),
        (1.00, (-0.85, 0.1, 0.28), 'smooth'),
    ), t)
    arm_pole_z = _sample_keys(((0.00, -0.40, 'smooth'), (0.60, -0.40, 'smooth'), (0.76, 0.35, 'smooth'), (1.00, 0.35, 'smooth')), t)
    v_hands = {
        'R': (v_hr, sb.turn(0.5, 0.0, -0.3), (0.80, -0.1, arm_pole_z)),
        'L': (v_hl, sb.turn(0.5, 0.0,  0.3), (-0.80, -0.1, arm_pole_z)),
    }
    v_feet = {
        'R': (v_fr, sb.turn(0.0, 0.0, -0.10), v_r_pole),
        'L': (v_fl, sb.turn(0.0, 0.0,  0.10), v_l_pole),
    }

    # --- ATTACKER ---
    _, rest_h, _ = sb.idle_pose()
    a_pel = _sample_keys((
        (0.00, (-0.008, 0.006, 0.870), 'smooth'),
        (0.22, (-0.040, 0.170, 0.815), 'smooth'),
        (0.36, (-0.020, 0.180, 0.805), 'smooth'),
        (0.46, ( 0.020, 0.220, 0.780), 'accel'),
        (0.62, ( 0.100, 0.080, 0.820), 'decel'),
        (0.78, ( 0.105, 0.070, 0.825), 'smooth'),
        (1.00, (-0.008, 0.006, 0.870), 'smooth'),
    ), t)
    a_torso = _sample_keys((
        (0.00, (-0.03, -0.03, -0.01,  0.02,  0.01,  0.03, -0.01, -0.02), 'smooth'),
        (0.26, (-0.05, -0.26, -0.08, -0.20, -0.10, -0.32,  0.08,  0.42), 'smooth'),
        (0.36, (-0.05, -0.34, -0.08, -0.24, -0.10, -0.40,  0.08,  0.52), 'smooth'),
        (0.46, (-0.04,  0.30, -0.10,  0.24, -0.14,  0.44,  0.12, -0.56), 'accel'),
        (0.62, (-0.04,  0.34, -0.06,  0.18, -0.06,  0.32,  0.06, -0.42), 'decel'),
        (0.78, (-0.04,  0.30, -0.05,  0.16, -0.05,  0.28,  0.05, -0.36), 'smooth'),
        (1.00, (-0.03, -0.03, -0.01,  0.02,  0.01,  0.03, -0.01, -0.02), 'smooth'),
    ), t)
    ahx, ahz, awx, awz, acx, acz, ahex, ahez = a_torso
    a_body = _reaction_body(a_pel, (0.0, 0.0, 0.0), (ahx, 0.0, ahz), (awx, 0.0, awz), (acx, 0.0, acz), (ahex, 0.0, ahez))
    aw_pre = sb.pose_transforms(a_body)

    a_hr_pose = _sample_keys((
        (0.00, (.292,  .145, .962,  1.02,  .22, -.32), 'smooth'),
        (0.24, (.420,  .020, 1.38,  0.25,  .10, -1.45), 'smooth'),
        (0.36, (.450, -.020, 1.46,  0.16,  .08, -1.62), 'smooth'),
        (0.44, (.220,  .400, 1.44,  0.00,  .05,  1.10), 'accel'),
        (0.52, (-.240, .420, 1.22, -0.22, -.05,  1.92), 'decel'),
        (0.66, (.360,  .260, 1.00, -0.68,  .15, -0.85), 'smooth'),
        (0.78, (.380,  .240, 0.98, -0.74,  .15, -0.92), 'smooth'),
        (1.00, (.292,  .145, .962,  1.02,  .22, -.32), 'smooth'),
    ), t)
    hx, hy, hz, hp, hr, hyz = a_hr_pose

    grab_sh_k = _smoothstep((t - 0.12) / 0.10) * (1.0 - _smoothstep((t - 0.39) / 0.05))
    a_hl_base = _sample_keys((
        (0.00, (-.278,  .125, .965), 'smooth'),
        (0.46, (-.360, -.020, 1.08), 'accel'),
        (0.66, (-.280,  .040, 1.04), 'smooth'),
        (1.00, (-.278,  .125, .965), 'smooth'),
    ), t)
    sh_target = (v_arm_l.x - 0.02, v_arm_l.y - 0.05, v_arm_l.z + 0.04)
    a_hl = _clamp_target(aw_pre['ArmL'][0], _mixv(a_hl_base, sh_target, grab_sh_k), 0.49)
    a_hr = _clamp_target(aw_pre['ArmR'][0], (hx, hy, hz), 0.49)

    a_hands = {
        'R': (a_hr, sb.turn(hp, hr, hyz), (0.62, -0.45, -0.35)),
        'L': (a_hl, rest_h['L'][1].slerp(sb.turn(0.75, -0.25, 0.15), grab_sh_k), (-0.70, -0.30, -0.45)),
    }
    drag_deg = _sample_keys((
        (0.00,   0.0, 'smooth'),
        (0.36, -16.0, 'smooth'),
        (0.41, -24.0, 'smooth'),
        (0.44,  -2.0, 'accel'),
        (0.48,  14.0, 'decel'),
        (0.56,  10.0, 'smooth'),
        (1.00,   0.0, 'smooth'),
    ), t)
    a_grip = sb.turn(0.0, 0.0, math.radians(drag_deg))

    a_fr = _sample_keys((
        (0.00, (0.128, -0.072, 0.105), 'smooth'),
        (0.24, (0.160,  0.060, 0.105), 'smooth'),
        (0.46, (0.170,  0.100, 0.105), 'smooth'),
        (0.64, (0.260, -0.060, 0.105), 'smooth'),
        (0.78, (0.260, -0.060, 0.105), 'smooth'),
        (1.00, (0.128, -0.072, 0.105), 'smooth'),
    ), t)
    a_fl = _sample_keys((
        (0.00, (-0.132, 0.030, 0.105), 'smooth'),
        (0.24, (-0.180, 0.240, 0.105), 'smooth'),
        (0.46, (-0.170, 0.260, 0.105), 'smooth'),
        (0.64, (-0.080, 0.120, 0.105), 'smooth'),
        (0.78, (-0.080, 0.120, 0.105), 'smooth'),
        (1.00, (-0.132, 0.030, 0.105), 'smooth'),
    ), t)
    a_feet = {
        'R': (a_fr, sb.turn(0.02, 0.0, -0.14), (0.16, 1.0, 0.05)),
        'L': (a_fl, sb.turn(0.00, 0.0,  0.12), (-0.16, 1.0, 0.05)),
    }
    return (a_body, a_hands, a_feet, a_grip), (v_body, v_hands, v_feet, sb.turn(0.0, 0.0, 0.0))


STEALTH_PAIRS = (
    ('StealthKill_ChokePair',  'StealthVictim_ChokePair',  2.20, choke_pair),
    ('StealthKill_SkullPair',  'StealthVictim_SkullPair',  1.55, skull_pair),
    ('StealthKill_ThroatPair', 'StealthVictim_ThroatPair', 1.45, throat_pair),
)


def apply_pair_pose(armature, frame, body, hands, feet, grip):
    """Apply FK/IK pose including Root translation & MeleeGrip rotation."""
    world = sb.pose_transforms(body)
    for side, sign in (('R', 1), ('L', -1)):
        entry = hands[side]
        pole = entry[2] if len(entry) > 2 else (sign, -.83, -.66)
        sb.solve_limb(world, 'Arm' + side, 'Elbow' + side, 'Hand' + side, V(entry[0]), V(pole), entry[1])
        entry = feet[side]
        pole = entry[2] if len(entry) > 2 else (sign * .13, 1, 0)
        sb.solve_limb(world, 'Hip' + side, 'Knee' + side, 'Ankle' + side, V(entry[0]), V(pole), entry[1])

    palm_r = sb.HEADS['MeleeGrip'] - sb.HEADS['HandR']
    hand_r, q_r = world['HandR']
    world['MeleeGrip'] = (hand_r + q_r @ palm_r, q_r @ grip)

    for name, (parent, _) in sb.JOINTS.items():
        pb = armature.pose.bones[name]
        q = world[name][1]
        if name == 'GunGrip':
            continue
        if parent:
            q = world[parent][1].inverted() @ q
        basis = pb.bone.matrix_local.to_quaternion()
        q = basis.inverted() @ q @ basis
        q.make_compatible(pb.rotation_quaternion)
        pb.rotation_quaternion = q
        pb.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=name)
        if name == 'Root':
            pb.location = basis.inverted() @ V(body[0])
            pb.keyframe_insert(data_path='location', frame=frame, group=name)


def main(source, baseline, output):
    armature, _ = make_donor_rig(source)
    bpy.context.scene.render.fps = FPS
    names = []
    for kill_name, victim_name, seconds, fn in STEALTH_PAIRS:
        count = round(seconds * FPS)
        attacker_samples, victim_samples = [], []
        for frame in range(count + 1):
            a_pose, v_pose = fn(frame / count)
            attacker_samples.append(a_pose)
            victim_samples.append(v_pose)
        for clip_name, samples in ((kill_name, attacker_samples), (victim_name, victim_samples)):
            action = bpy.data.actions.new(clip_name)
            armature.animation_data.action = action
            for frame, (body, hands, feet, grip) in enumerate(samples):
                apply_pair_pose(armature, frame, body, hands, feet, grip)
            sb.save_action(armature, clip_name, action)
            names.append(clip_name)

    with TemporaryDirectory(dir=output.parent) as tmp:
        donor = Path(tmp) / 'stealth-pairs-donor.glb'
        sb.export_survivor(armature, donor, keep_constant_bones=True)
        append_clips(baseline, donor, output, names, animated_grip=True)
    print(f'{output}: appended {len(names)} paired stealth clips ({output.stat().st_size} bytes)')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--baseline', type=Path, default=OUTPUT)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    main(args.source.resolve(), args.baseline.resolve(), args.output.resolve())
