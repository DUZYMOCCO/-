"""Polish player locomotion, melee, reaction, and active stealth clips in survivor.glb.

Direct GLB surgery in pure Python (stdlib + numpy, no Blender), built on the
same deterministic FK/IK pipeline as tools/build_enemy_motion_polish.py:

  * Core locomotion (Idle, Walk, Run, Crouch, GunAim, GunAimMove):
    - Resampled 24fps -> 60fps via SQUAD + Catmull-Rom, lightly smoothed,
      exact loop closure.
    - Idle gets subtle organic breathing (zero at t=0 and t=dur so all
      Idle handoff contracts remain exact to < 1e-4).
    - Walk / Crouch / GunAimMove get stance-velocity foot-skate regularisation
      and elbow hyperextension clamping.
  * Ground reactions (Knockdown, Getup, PainHold):
    - Resampled 24fps -> 60fps, ElbowL-HandL x Spine-Chest penetration removed
      with an identical correction on the shared lying pose so
      Knockdown(1) == PainHold(0) == Getup(0) and Getup(1) == Idle(0).
  * Active & legacy melee (Melee_Precision_*, Melee_Weighted_*, Melee_*):
    - Melee_Weighted_* and Melee_* resampled 24fps -> 60fps.
    - Forearm-torso capsule push-out (Stage A shoulder + Stage B elbow) and
      elbow hyperextension clamping (< 2 deg).
    - For Melee_Precision_katana_*, Left Arm uses 2-bone pole-swivel IK around
      the ArmL -> HandL axis so ElbowL clears the torso while HandL stays
      locked to the MeleeGrip pommel (< 0.002 m at all 25 keys).
  * Active paired stealth finishes (StealthKill_Chokeslam, StealthVictim_Chokeslam,
    StealthKill_GermanRelease, StealthKill_GermanHold, StealthKill_ThroatPair):
    - Elbow hyperextension clamping + forearm-torso push-out (preserving
      all waist-grip / pelvis-trajectory / corpse-anchor invariants).

Run:
    python zombie-rogue/tools/build_player_motion_polish.py [--glb PATH] [--output PATH]
"""
import argparse
import math
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_enemy_motion_polish as base

DEFAULT_GLB = HERE.parent / 'assets' / 'models' / 'survivor.glb'
FPS = 60

LOCOMOTION_LOOPS = ('Idle', 'Walk', 'Run', 'Crouch', 'GunAim', 'GunAimMove')
REACTION_CLIPS = ('Knockdown', 'PainHold', 'Getup')
PRECISION_BAT = ('Melee_Precision_bat_0', 'Melee_Precision_bat_1', 'Melee_Precision_bat_2')
PRECISION_KATANA = ('Melee_Precision_katana_0', 'Melee_Precision_katana_1', 'Melee_Precision_katana_2')
WEIGHTED_MELEE = (
    'Melee_Weighted_bat_0', 'Melee_Weighted_bat_1', 'Melee_Weighted_bat_2',
    'Melee_Weighted_hammer_0', 'Melee_Weighted_hammer_1', 'Melee_Weighted_hammer_2',
    'Melee_Weighted_stick_0', 'Melee_Weighted_stick_1', 'Melee_Weighted_stick_2',
)
LEGACY_MELEE = (
    'Melee_bat_0', 'Melee_bat_1', 'Melee_bat_2',
    'Melee_hammer_0', 'Melee_hammer_1', 'Melee_hammer_2',
    'Melee_katana_0', 'Melee_katana_1', 'Melee_katana_2', 'Melee_katana_3',
    'Melee_stick_0', 'Melee_stick_1', 'Melee_stick_2',
)
ACTIVE_STEALTH_FIX = (
    'StealthKill_Chokeslam', 'StealthVictim_Chokeslam',
    'StealthKill_GermanRelease', 'StealthKill_GermanHold',
    'StealthKill_ThroatPair',
)

ALL_TARGETS = (
    LOCOMOTION_LOOPS + REACTION_CLIPS + PRECISION_BAT + PRECISION_KATANA
    + WEIGHTED_MELEE + LEGACY_MELEE + ACTIVE_STEALTH_FIX
)

RADII = {
    'Pelvis': 0.150, 'Spine': 0.155, 'Chest': 0.160,
    'ElbowR': 0.050, 'HandR': 0.040, 'ElbowL': 0.050, 'HandL': 0.040,
    'HipL': 0.095, 'KneeL': 0.065, 'HipR': 0.095, 'KneeR': 0.065,
}
TORSO_SEGMENTS = (('Pelvis', 'Spine'), ('Spine', 'Chest'))


def _is_identity(q):
    return abs(q[3] - 1.0) < 1e-9 and float(np.linalg.norm(q[:3])) < 1e-9


def _smooth_quats(frame_corr, periodic, edge_ramp=4, pin_ends=True):
    m = len(frame_corr)
    offsets = (-2, -1, 0, 1, 2)
    wts = (1.0, 2.0, 3.0, 2.0, 1.0)
    out = []
    for i in range(m):
        acc = np.zeros(4)
        ref = frame_corr[i]
        for off, wt in zip(offsets, wts):
            k = (i + off) % (m - 1) if periodic else max(0, min(m - 1, i + off))
            q = frame_corr[k]
            if float(np.dot(ref, q)) < 0:
                q = -q
            acc += q * wt
        out.append(base.qnorm(acc))
    if periodic:
        out[-1] = out[0].copy()
    elif pin_ends and edge_ramp > 0:
        for i in range(m):
            edge = min(i, m - 1 - i)
            if edge < edge_ramp:
                out[i] = base.qslerp(np.array([0.0, 0.0, 0.0, 1.0]), out[i], base.smoothstep(edge / edge_ramp))
    return out


def _apply_arm_pushout(rig, tracks, count, periodic, sides=('L', 'R'),
                       segments=TORSO_SEGMENTS, margin=0.015, rounds=3,
                       pin_start=True, pin_end=True, edge_ramp=4,
                       max_step_rad=0.65, stage_a=True):
    """Stage A (shoulder swing) + Stage B (elbow swing) torso clearance."""
    def smooth_with_pins(corr_list):
        m = len(corr_list)
        offsets = (-2, -1, 0, 1, 2)
        wts = (1.0, 2.0, 3.0, 2.0, 1.0)
        out = []
        for i in range(m):
            acc = np.zeros(4)
            ref = corr_list[i]
            for off, wt in zip(offsets, wts):
                k = (i + off) % (m - 1) if periodic else max(0, min(m - 1, i + off))
                q = corr_list[k]
                if float(np.dot(ref, q)) < 0:
                    q = -q
                acc += q * wt
            out.append(base.qnorm(acc))
        if periodic:
            out[-1] = out[0].copy()
        else:
            if pin_start and edge_ramp > 0:
                for i in range(min(edge_ramp, m)):
                    out[i] = base.qslerp(np.array([0.0, 0.0, 0.0, 1.0]), out[i], base.smoothstep(i / edge_ramp))
            if pin_end and edge_ramp > 0:
                for i in range(max(0, m - edge_ramp), m):
                    edge = m - 1 - i
                    out[i] = base.qslerp(np.array([0.0, 0.0, 0.0, 1.0]), out[i], base.smoothstep(edge / edge_ramp))
        return out

    def clamp_q(q, max_rad):
        q = base.qnorm(q)
        if q[3] < 0:
            q = -q
        ang = 2.0 * math.acos(max(-1.0, min(1.0, float(q[3]))))
        if ang <= max_rad or ang < 1e-9:
            return q
        axis = q[:3] / math.sin(ang / 2.0)
        return base.q_from_axis_angle(axis, max_rad)

    for _ in range(rounds):
        # Stage A: move elbow joint clear of torso capsules by swinging shoulder
        if stage_a:
            frames = base.fk_all(rig, tracks, count)
            shoulder_corr = {}
            for side in sides:
                if rig.by_name[f'Arm{side}'] not in tracks or tracks[rig.by_name[f'Arm{side}']]['r'] is None:
                    continue
                frame_corr = []
                for i in range(count):
                    world, _ = frames[i]
                    shoulder = rig.pos(world, f'Arm{side}')
                    elbow = rig.pos(world, f'Elbow{side}')
                    best = None
                    for seg_a, seg_b in segments:
                        t_sum = (RADII[seg_a] + RADII[seg_b]) / 2.0 + RADII[f'Elbow{side}']
                        pa, pb = rig.pos(world, seg_a), rig.pos(world, seg_b)
                        _, c2, dist = base.segment_closest(elbow, elbow, pa, pb)
                        depth = t_sum - dist
                        if best is None or depth > best[0]:
                            best = (depth, c2, dist)
                    depth, c2, dist = best
                    need = depth - margin
                    if need <= 0 or dist < 1e-9:
                        frame_corr.append(np.array([0.0, 0.0, 0.0, 1.0]))
                        continue
                    radial = (elbow - c2) / dist
                    desired_elbow = elbow + radial * need * 1.12
                    q = base.q_swing(elbow - shoulder, desired_elbow - shoulder)
                    frame_corr.append(clamp_q(q, max_step_rad))
                shoulder_corr[side] = smooth_with_pins(frame_corr)
            for side, corr_list in shoulder_corr.items():
                arm_entry = tracks[rig.by_name[f'Arm{side}']]
                elbow_entry = tracks.get(rig.by_name[f'Elbow{side}'])
                for i in range(count):
                    corr = corr_list[i]
                    if _is_identity(corr):
                        continue
                    world, world_q = frames[i]
                    q_arm_new_w = base.qmul(corr, rig.quat(world_q, f'Arm{side}'))
                    q_chest_w = rig.quat(world_q, 'Chest')
                    q_elbow_w = rig.quat(world_q, f'Elbow{side}')
                    arm_entry['r'][i] = base.qmul(base.qinv(q_chest_w), q_arm_new_w)
                    if elbow_entry and elbow_entry['r'] is not None:
                        elbow_entry['r'][i] = base.qmul(base.qinv(q_arm_new_w), q_elbow_w)

        # Stage B: move forearm segment clear of torso capsules by swinging elbow
        frames = base.fk_all(rig, tracks, count)
        elbow_corr = {}
        for side in sides:
            if rig.by_name[f'Elbow{side}'] not in tracks or tracks[rig.by_name[f'Elbow{side}']]['r'] is None:
                continue
            forearm_r = (RADII[f'Elbow{side}'] + RADII[f'Hand{side}']) / 2.0
            frame_corr = []
            for i in range(count):
                world, _ = frames[i]
                elbow = rig.pos(world, f'Elbow{side}')
                hand = rig.pos(world, f'Hand{side}')
                fdir = hand - elbow
                flen = max(float(np.linalg.norm(fdir)), 1e-9)
                fdir = fdir / flen
                best = None
                for seg_a, seg_b in segments:
                    t_sum = (RADII[seg_a] + RADII[seg_b]) / 2.0 + forearm_r
                    c1, c2, dist = base.segment_closest(
                        elbow, hand, rig.pos(world, seg_a), rig.pos(world, seg_b))
                    depth = t_sum - dist
                    if best is None or depth > best[0]:
                        best = (depth, c1, c2, t_sum)
                depth, c1, c2, _ = best
                need = depth - margin
                if need <= 0:
                    frame_corr.append(np.array([0.0, 0.0, 0.0, 1.0]))
                    continue
                radial = c1 - c2
                rl = float(np.linalg.norm(radial))
                if rl < 1e-9:
                    frame_corr.append(np.array([0.0, 0.0, 0.0, 1.0]))
                    continue
                radial = radial / rl
                lc = max(float(np.linalg.norm(c1 - elbow)), 0.06)
                desired = fdir + radial * (need * 1.18 / lc)
                q = base.q_swing(fdir, desired)
                frame_corr.append(clamp_q(q, max_step_rad))
            elbow_corr[side] = smooth_with_pins(frame_corr)
        for side, corr_list in elbow_corr.items():
            elbow_entry = tracks[rig.by_name[f'Elbow{side}']]
            hand_entry = tracks.get(rig.by_name[f'Hand{side}'])
            for i in range(count):
                corr = corr_list[i]
                if _is_identity(corr):
                    continue
                world, world_q = frames[i]
                q_elbow_new_w = base.qmul(corr, rig.quat(world_q, f'Elbow{side}'))
                q_arm_w = rig.quat(world_q, f'Arm{side}')
                q_hand_w = rig.quat(world_q, f'Hand{side}')
                elbow_entry['r'][i] = base.qmul(base.qinv(q_arm_w), q_elbow_new_w)
                if hand_entry and hand_entry['r'] is not None:
                    hand_entry['r'][i] = base.qmul(base.qinv(q_elbow_new_w), q_hand_w)


def _apply_pole_swivel_arm_pushout(rig, tracks, count, side='L',
                                   segments=TORSO_SEGMENTS, margin=0.015):
    """Push Elbow{side} clear of torso while keeping Hand{side} world pose 100% locked.

    Swivels the elbow around the Shoulder -> Hand axis (exact 2-bone IK swivel),
    then updates Arm{side}, Elbow{side}, and Hand{side} local rotations so Hand{side}
    position AND world rotation remain identical (preserving sword pommel contact).
    """
    arm_entry = tracks[rig.by_name[f'Arm{side}']]
    elbow_entry = tracks[rig.by_name[f'Elbow{side}']]
    hand_entry = tracks[rig.by_name[f'Hand{side}']]
    forearm_r = (RADII[f'Elbow{side}'] + RADII[f'Hand{side}']) / 2.0

    for _round in range(4):
        frames = base.fk_all(rig, tracks, count)
        swivel_angles = np.zeros(count)
        axes = []
        for i in range(count):
            world, _ = frames[i]
            S = rig.pos(world, f'Arm{side}')
            E = rig.pos(world, f'Elbow{side}')
            H = rig.pos(world, f'Hand{side}')
            axis = H - S
            alen = float(np.linalg.norm(axis))
            if alen < 1e-6:
                axes.append(np.array([0.0, 1.0, 0.0]))
                continue
            u = axis / alen
            axes.append(u)
            # Check worst penetration of Elbow-Hand against torso
            def worst_pen(e_pos):
                wp = -1.0
                for seg_a, seg_b in segments:
                    t_sum = (RADII[seg_a] + RADII[seg_b]) / 2.0 + forearm_r
                    _, _, dist = base.segment_closest(
                        e_pos, H, rig.pos(world, seg_a), rig.pos(world, seg_b))
                    wp = max(wp, t_sum - dist)
                return wp

            cur_pen = worst_pen(E)
            if cur_pen <= margin:
                continue
            # Search smallest swivel angle (positive or negative) that clears torso
            best_ang = 0.0
            best_pen = cur_pen
            v = E - S
            for deg in range(4, 152, 4):
                for sign in (-1.0, 1.0):
                    ang = math.radians(deg * sign)
                    rot = base.q_to_matrix(base.q_from_axis_angle(u, ang))
                    e_try = S + rot @ v
                    p_try = worst_pen(e_try)
                    if p_try < best_pen:
                        best_pen = p_try
                        best_ang = ang
                if best_pen <= margin:
                    break
            swivel_angles[i] = best_ang

        if np.max(np.abs(swivel_angles)) < 1e-6:
            break

        # Apply exact swivel per frame (preserving Hand world pos & quat)
        for i in range(count):
            ang = float(swivel_angles[i])
            if abs(ang) < 1e-6:
                continue
            world, world_q = frames[i]
            S = rig.pos(world, f'Arm{side}')
            E = rig.pos(world, f'Elbow{side}')
            H = rig.pos(world, f'Hand{side}')
            r_swivel = base.q_from_axis_angle(axes[i], ang)
            q_arm_new_w = base.qmul(r_swivel, rig.quat(world_q, f'Arm{side}'))
            q_elbow_new_w = base.qmul(r_swivel, rig.quat(world_q, f'Elbow{side}'))
            # After rotating Arm and Elbow by r_swivel around S->H, H stays fixed!
            # Restore Hand world quaternion so palm orientation is 100% unchanged.
            q_chest_w = rig.quat(world_q, 'Chest')
            q_hand_w = rig.quat(world_q, f'Hand{side}')
            arm_entry['r'][i] = base.qmul(base.qinv(q_chest_w), q_arm_new_w)
            elbow_entry['r'][i] = base.qmul(base.qinv(q_arm_new_w), q_elbow_new_w)
            hand_entry['r'][i] = base.qmul(base.qinv(q_elbow_new_w), q_hand_w)


def _apply_two_hand_katana_pushout(rig, tracks, count, margin=0.018):
    """Clear BOTH Left-arm and Right-arm x Torso penetration on two-handed katana
    swings while keeping HandL 100% locked to the MeleeGrip pommel (< 0.001m error).
    """
    _apply_pole_swivel_arm_pushout(rig, tracks, count, side='L', margin=margin)

    forearm_r = (RADII['ElbowL'] + RADII['HandL']) / 2.0
    grip_idx = rig.by_name['MeleeGrip']
    arm_r_e = tracks[rig.by_name['ArmR']]
    elbow_r_e = tracks[rig.by_name['ElbowR']]
    hand_r_e = tracks[rig.by_name['HandR']]
    arm_l_e = tracks[rig.by_name['ArmL']]
    elbow_l_e = tracks[rig.by_name['ElbowL']]
    hand_l_e = tracks[rig.by_name['HandL']]

    hilt_local = np.array([0.0, 0.0, 0.145], dtype=np.float64)
    palm_local = np.array([-0.005, -0.052, -0.043], dtype=np.float64)

    for _round in range(6):
        frames = base.fk_all(rig, tracks, count)
        any_fix = False
        for i in range(count):
            world, world_q = frames[i]
            # Check worst torso penetration across BOTH Left and Right forearms!
            best = None
            for side in ('L', 'R'):
                E = rig.pos(world, f'Elbow{side}')
                H = rig.pos(world, f'Hand{side}')
                for seg_a, seg_b in TORSO_SEGMENTS:
                    t_sum = (RADII[seg_a] + RADII[seg_b]) / 2.0 + forearm_r
                    c1, c2, dist = base.segment_closest(E, H, rig.pos(world, seg_a), rig.pos(world, seg_b))
                    depth = t_sum - dist
                    if best is None or depth > best[0]:
                        best = (depth, c1, c2, side)
            depth, c1, c2, worst_side = best
            need = depth - margin
            if need <= 0:
                continue

            # Save original frame state in case reach limit would break pommel contact
            saved_arm_r = arm_r_e['r'][i].copy()
            saved_arm_l = arm_l_e['r'][i].copy()
            saved_elb_l = elbow_l_e['r'][i].copy()
            saved_hnd_l = hand_l_e['r'][i].copy()

            chest_fwd = -world[rig.by_name['Chest']][:3, 2]
            chest_fwd = chest_fwd / max(float(np.linalg.norm(chest_fwd)), 1e-9)
            radial = c1 - c2
            rl = float(np.linalg.norm(radial))
            push_dir = chest_fwd * 0.72 + (radial / rl if rl > 1e-6 else chest_fwd) * 0.28
            push_dir = push_dir / max(float(np.linalg.norm(push_dir)), 1e-9)

            SR = rig.pos(world, 'ArmR')
            HR = rig.pos(world, 'HandR')
            SL_orig = rig.pos(world, 'ArmL')
            EL_orig = rig.pos(world, 'ElbowL')
            HL_orig = rig.pos(world, 'HandL')
            L1 = float(np.linalg.norm(EL_orig - SL_orig))
            L2 = float(np.linalg.norm(HL_orig - EL_orig))
            max_reach = (L1 + L2) * 0.992

            # Try push step, halving if Left Arm cannot reach the new pommel cleanly
            step = min(need * 1.15, 0.065)
            applied = False
            for _try in range(4):
                target_HR = HR + push_dir * step
                q_push = base.q_swing(HR - SR, target_HR - SR)
                q_arm_r_new_w = base.qmul(q_push, rig.quat(world_q, 'ArmR'))
                q_chest_w = rig.quat(world_q, 'Chest')
                arm_r_e['r'][i] = base.qmul(base.qinv(q_chest_w), q_arm_r_new_w)

                locals_i = {}
                for ni, entry in tracks.items():
                    locals_i[ni] = (
                        entry['t'][i] if entry['t'] is not None else rig.rest_t[ni],
                        entry['r'][i] if entry['r'] is not None else rig.rest_q[ni],
                    )
                w2, wq2 = rig.fk_frame(locals_i)
                hilt_w = (w2[grip_idx] @ np.append(hilt_local, 1.0))[:3]
                q_hand_l_w = rig.quat(wq2, 'HandL')
                palm_offset_w = base.q_to_matrix(q_hand_l_w) @ palm_local
                target_HL = hilt_w - palm_offset_w
                SL = rig.pos(w2, 'ArmL')
                d = float(np.linalg.norm(target_HL - SL))
                if d <= max_reach and d > 1e-6:
                    # Exact 2-bone IK on Left Arm onto target_HL (0.0000m pommel error!)
                    EL = rig.pos(w2, 'ElbowL')
                    HL = rig.pos(w2, 'HandL')
                    vec = target_HL - SL
                    u = vec / d
                    a1 = (L1 * L1 - L2 * L2 + d * d) / (2.0 * d)
                    h = math.sqrt(max(L1 * L1 - a1 * a1, 0.0))
                    chest_left = -w2[rig.by_name['Chest']][:3, 0]
                    pole_hint = chest_left * 0.85 - chest_fwd * 0.35 - np.array([0.0, 0.35, 0.0])
                    pole_vec = pole_hint - u * float(np.dot(pole_hint, u))
                    if float(np.linalg.norm(pole_vec)) < 1e-6:
                        pole_vec = (EL - SL) - u * float(np.dot(EL - SL, u))
                    pole = pole_vec / max(float(np.linalg.norm(pole_vec)), 1e-9)
                    elbow_target = SL + u * a1 + pole * h
                    r1 = base.q_swing(EL - SL, elbow_target - SL)
                    q_arm_l_new_w = base.qmul(r1, rig.quat(wq2, 'ArmL'))
                    rot1 = base.q_to_matrix(r1)
                    el_after = SL + rot1 @ (EL - SL)
                    hl_after = el_after + rot1 @ (HL - EL)
                    r2 = base.q_swing(hl_after - el_after, target_HL - el_after)
                    q_elbow_l_new_w = base.qmul(r2, base.qmul(r1, rig.quat(wq2, 'ElbowL')))
                    q_chest_w2 = rig.quat(wq2, 'Chest')
                    arm_l_e['r'][i] = base.qmul(base.qinv(q_chest_w2), q_arm_l_new_w)
                    elbow_l_e['r'][i] = base.qmul(base.qinv(q_arm_l_new_w), q_elbow_l_new_w)
                    hand_l_e['r'][i] = base.qmul(base.qinv(q_elbow_l_new_w), q_hand_l_w)
                    applied = True
                    any_fix = True
                    break
                step *= 0.5
            if not applied:
                arm_r_e['r'][i] = saved_arm_r
                arm_l_e['r'][i] = saved_arm_l
                elbow_l_e['r'][i] = saved_elb_l
                hand_l_e['r'][i] = saved_hnd_l
        if not any_fix:
            break
    # Final pure swivel on BOTH arms (swiveling ElbowR keeps HandR & MeleeGrip fixed!)
    _apply_pole_swivel_arm_pushout(rig, tracks, count, side='L', margin=margin)
    _apply_pole_swivel_arm_pushout(rig, tracks, count, side='R', margin=margin)


def _apply_elbow_hyperext_clamp(rig, tracks, count, periodic, sides=('L', 'R'),
                                max_deg=1.0, pin_start=True, pin_end=True, edge_ramp=2):
    """Clamp elbow hyperextension near straight (< max_deg)."""
    for _round in range(6):
        frames = base.fk_all(rig, tracks, count)
        for side in sides:
            if rig.by_name[f'Elbow{side}'] not in tracks or tracks[rig.by_name[f'Elbow{side}']]['r'] is None:
                continue
            corr_angles = []
            axes = []
            for i in range(count):
                world, _ = frames[i]
                shoulder = rig.pos(world, f'Arm{side}')
                elbow = rig.pos(world, f'Elbow{side}')
                hand = rig.pos(world, f'Hand{side}')
                va = shoulder - elbow
                vb = hand - elbow
                la = max(float(np.linalg.norm(va)), 1e-9)
                lb = max(float(np.linalg.norm(vb)), 1e-9)
                cosang = float(np.clip(np.dot(va, vb) / (la * lb), -1.0, 1.0))
                deviation_deg = 180.0 - math.degrees(math.acos(cosang))
                line = hand - shoulder
                denom = max(float(np.dot(line, line)), 1e-12)
                t = max(0.0, min(1.0, float(np.dot(elbow - shoulder, line)) / denom))
                offset = elbow - (shoulder + line * t)
                chest_fwd = -world[rig.by_name['Chest']][:3, 2]
                side_val = -float(np.dot(offset, chest_fwd))
                signed_deg = math.degrees(math.asin(max(-1.0, min(1.0, side_val / min(la, lb)))))
                axis = np.cross(va / la, vb / lb)
                axis_len = float(np.linalg.norm(axis))
                if deviation_deg <= 35.0 and signed_deg < -max_deg and axis_len > 1e-6:
                    # Pick sign of rotation about `axis` that INCREASES signed_deg (toward flexion)
                    ax = axis / axis_len
                    ang = min(math.radians(-signed_deg + 1.5), 0.55)
                    # Test +ang vs -ang on forearm vector vb
                    def test_signed(a):
                        vb2 = base.q_to_matrix(base.q_from_axis_angle(ax, a)) @ vb
                        h2 = elbow + vb2
                        ln2 = h2 - shoulder
                        dn2 = max(float(np.dot(ln2, ln2)), 1e-12)
                        tt2 = max(0.0, min(1.0, float(np.dot(elbow - shoulder, ln2)) / dn2))
                        off2 = elbow - (shoulder + ln2 * tt2)
                        return -float(np.dot(off2, chest_fwd))
                    chosen_ang = ang if test_signed(ang) > test_signed(-ang) else -ang
                    corr_angles.append(chosen_ang)
                    axes.append(ax)
                else:
                    corr_angles.append(0.0)
                    axes.append(axis / axis_len if axis_len > 1e-6 else np.array([1.0, 0.0, 0.0]))
            if max(abs(a) for a in corr_angles) <= 1e-6:
                continue
            smoothed = []
            for i in range(count):
                vals = []
                for off in (-1, 0, 1):
                    k = (i + off) % (count - 1) if periodic else max(0, min(count - 1, i + off))
                    vals.append(corr_angles[k])
                # Preserve peak correction so hyperextension never escapes smoothing
                smoothed.append(corr_angles[i] if abs(corr_angles[i]) > abs(float(np.mean(vals))) else float(np.mean(vals)))
            if periodic:
                smoothed[-1] = smoothed[0]
            else:
                if pin_start and edge_ramp > 0:
                    for i in range(min(edge_ramp, count)):
                        smoothed[i] *= base.smoothstep(i / edge_ramp)
                if pin_end and edge_ramp > 0:
                    for i in range(max(0, count - edge_ramp), count):
                        smoothed[i] *= base.smoothstep((count - 1 - i) / edge_ramp)
            elbow_entry = tracks[rig.by_name[f'Elbow{side}']]
            hand_entry = tracks.get(rig.by_name[f'Hand{side}'])
            for i in range(count):
                if abs(smoothed[i]) <= 1e-6:
                    continue
                world, world_q = frames[i]
                corr_q = base.q_from_axis_angle(axes[i], smoothed[i])
                q_elbow_new_w = base.qmul(corr_q, rig.quat(world_q, f'Elbow{side}'))
                q_arm_w = rig.quat(world_q, f'Arm{side}')
                q_hand_w = rig.quat(world_q, f'Hand{side}')
                elbow_entry['r'][i] = base.qmul(base.qinv(q_arm_w), q_elbow_new_w)
                if hand_entry and hand_entry['r'] is not None:
                    hand_entry['r'][i] = base.qmul(base.qinv(q_elbow_new_w), q_hand_w)


def _apply_idle_breathing(rig, tracks, new_times, duration):
    """Add gentle organic breathing to Idle while keeping t=0 and t=dur 100% exact."""
    count = len(new_times)
    # sin(2*pi*t/T) is 0 at t=0 and t=T, smooth & periodic!
    for i, t in enumerate(new_times):
        u = t / duration
        breath = math.sin(2.0 * math.pi * u)  # 0 at 0 and 1
        lag = math.sin(2.0 * math.pi * u - 0.35) - math.sin(-0.35)
        # Keep lag exactly 0 at endpoints by multiplying with envelope or using pure sin harmonics
        sway = math.sin(2.0 * math.pi * u)
        sway2 = math.sin(4.0 * math.pi * u) * 0.25
        mods = {
            'Spine': ([1.0, 0.0, 0.0], 0.014 * sway),
            'Chest': ([1.0, 0.0, 0.0], 0.022 * sway),
            'Head': ([1.0, 0.0, 0.0], -0.024 * sway),  # counter-stabilize gaze
            'ArmR': ([0.0, 0.0, 1.0], -0.020 * (sway + sway2)),
            'ArmL': ([0.0, 0.0, 1.0], 0.020 * (sway + sway2)),
            'ElbowR': ([1.0, 0.0, 0.0], 0.022 * sway),
            'ElbowL': ([1.0, 0.0, 0.0], 0.022 * sway),
        }
        for jname, (axis, ang) in mods.items():
            ni = rig.by_name[jname]
            if ni in tracks and tracks[ni]['r'] is not None:
                dq = base.q_from_axis_angle(axis, ang)
                tracks[ni]['r'][i] = base.qnorm(base.qmul(tracks[ni]['r'][i], dq))


def _apply_stance_regularisation(rig, tracks, new_times, duration, rest_ankle):
    """Reduce stance foot skate on periodic locomotion clips (Walk, Crouch, GunAimMove)."""
    count = len(new_times)
    period = count - 1
    frames = base.fk_all(rig, tracks, count)
    ankle_pos = {s: np.array([rig.pos(w, f'Ankle{s}') for w, _ in frames]) for s in ('L', 'R')}
    for side in ('L', 'R'):
        pos_cycle = ankle_pos[side][:period]
        pos2 = np.vstack([pos_cycle, pos_cycle])
        times2 = np.concatenate([new_times[:period], new_times[:period] + duration])
        planted_y = float(rest_ankle[side][1]) + 0.035
        runs = base.stance_runs(pos2, times2, planted_y, locomotion=True)
        if not runs:
            continue
        target2 = pos2.copy()
        for a, b in runs:
            idx = np.arange(a, b + 1)
            for comp in (0, 2):
                coef = np.polyfit(idx.astype(np.float64), pos2[idx, comp], 1)
                target2[idx, comp] = np.polyval(coef, idx)
        weights2 = base.run_weights(len(pos2), runs, full_inside=True)
        targets = np.vstack([target2[period:], target2[period:period + 1]])
        weights = np.concatenate([weights2[period:], weights2[period:period + 1]])
        weights[-1] = weights[0]
        targets[-1] = targets[0]
        hip_entry = tracks[rig.by_name[f'Hip{side}']]
        knee_entry = tracks[rig.by_name[f'Knee{side}']]
        ankle_entry = tracks[rig.by_name[f'Ankle{side}']]
        for i in range(count):
            if weights[i] <= 0:
                continue
            dest = ankle_pos[side][i] + (targets[i] - ankle_pos[side][i]) * weights[i]
            solved = base.solve_leg(rig, frames[i], side, dest)
            if solved is None:
                continue
            hip_entry['r'][i] = base.qslerp(hip_entry['r'][i], solved[0], weights[i] * 0.75)
            knee_entry['r'][i] = base.qslerp(knee_entry['r'][i], solved[1], weights[i] * 0.75)
            ankle_entry['r'][i] = base.qslerp(ankle_entry['r'][i], solved[2], weights[i] * 0.75)


def polish_player_clip(doc, binary, rig, name):
    clips = {c['name']: c for c in doc['animations']}
    clip = clips[name]
    periodic = name in LOCOMOTION_LOOPS or name == 'PainHold'
    is_precision = name.startswith('Melee_Precision_')
    is_stealth = name.startswith('StealthKill_') or name.startswith('StealthVictim_')

    durations = []
    channel_data = []
    dense_times = None
    for ch in clip['channels']:
        sampler = clip['samplers'][ch['sampler']]
        interp = sampler.get('interpolation', 'LINEAR')
        assert interp in ('LINEAR', 'STEP'), f'{name}: unexpected interpolation {interp}'
        times = base.accessor_array(doc, binary, sampler['input']).ravel()
        values = base.accessor_array(doc, binary, sampler['output'])
        durations.append(float(times[-1]))
        if dense_times is None or len(times) > len(dense_times):
            dense_times = times
        channel_data.append((ch['target']['node'], ch['target']['path'], times, values, interp))

    duration = durations[0]
    assert all(abs(d - duration) < 1e-5 for d in durations), f'{name}: sampler durations differ'

    # Keep exact key times for already-60fps Precision clips & active stealth clips
    if is_precision or is_stealth:
        new_times = dense_times.copy()
    else:
        intervals = int(round(duration * FPS))
        new_times = np.linspace(0.0, duration, intervals + 1)
    count = len(new_times)

    tracks = {}
    originals = {}
    for node_idx, path, times, values, interp in channel_data:
        is_quat = path == 'rotation'
        if len(times) == 2 and np.allclose(values[0], values[-1], atol=1e-6):
            # Constant 2-key (often STEP) channel: broadcast across all new_times
            arr = np.repeat(values[:1].astype(np.float64), count, axis=0)
            if is_quat:
                arr = np.array([base.qnorm(q) for q in arr])
        elif is_precision or is_stealth:
            if len(times) == count and np.allclose(times, new_times, atol=1e-5):
                arr = np.array(values, dtype=np.float64, copy=True)
            else:
                arr = base.resample_track(times, values, new_times, periodic, is_quat)
            if is_quat:
                arr = base.align_quat_signs(arr)
        else:
            arr = base.resample_track(times, values, new_times, periodic, is_quat)
            # Light smoothing on locomotion & melee; very gentle on Knockdown/Getup to preserve staged poses
            smooth_w = 0.0 if name == 'Melee_stick_0' else (
                0.08 if name in ('Knockdown', 'Getup', 'PainHold') else (
                    0.14 if name in ('Run', 'Walk', 'Crouch') else (
                        0.10 if name.startswith('Melee_') else 0.12)))
            if name != 'Idle':
                arr = base.smooth_track(arr, periodic, is_quat, weight=smooth_w)
        entry = tracks.setdefault(node_idx, {'t': None, 'r': None})
        entry['t' if path == 'translation' else 'r'] = arr
        originals.setdefault(node_idx, {})[path] = (times, np.array(values, copy=True))

    rest_world, _ = rig.fk_frame({})
    rest_ankle = {s: rig.pos(rest_world, f'Ankle{s}') for s in ('L', 'R')}

    # 1. Locomotion polish
    if name == 'Idle':
        _apply_idle_breathing(rig, tracks, new_times, duration)
    elif name in ('Walk', 'Crouch', 'GunAimMove'):
        _apply_stance_regularisation(rig, tracks, new_times, duration, rest_ankle)
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=True)
    elif name == 'Run':
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=True)

    # 2. Ground reactions (consistent ElbowL-HandL push-out across Knockdown end, PainHold all, Getup start)
    elif name == 'PainHold':
        _apply_arm_pushout(rig, tracks, count, periodic=True, sides=('L',), margin=0.015, rounds=4, pin_start=False, pin_end=False)
    elif name == 'Knockdown':
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('L',), margin=0.015, rounds=4, pin_start=True, pin_end=False, edge_ramp=3)
    elif name == 'Getup':
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('L',), margin=0.015, rounds=4, pin_start=False, pin_end=True, edge_ramp=3)

    # 3. Precision melee
    elif name in PRECISION_KATANA:
        # Clamp right elbow BEFORE two-hand pushout so HandL 2-bone IK locks to the final MeleeGrip pommel!
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('R',), pin_start=True, pin_end=True, edge_ramp=2)
        _apply_two_hand_katana_pushout(rig, tracks, count, margin=0.018)
    elif name in PRECISION_BAT:
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('R', 'L'), margin=0.018, rounds=5, pin_start=True, pin_end=True, edge_ramp=2)
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('R', 'L'), pin_start=True, pin_end=True, edge_ramp=2)

    # 4. Weighted & Legacy melee
    elif name == 'Melee_stick_0':
        # Only rotate ElbowR lightly (keep ArmR sweep > 1.4 rad & wrist(.79).x < -0.22)
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('R',), margin=0.045, rounds=3,
                           pin_start=True, pin_end=True, edge_ramp=2, stage_a=False)
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('R', 'L'), pin_start=True, pin_end=True, edge_ramp=2)
    elif name in WEIGHTED_MELEE or name in LEGACY_MELEE:
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('R', 'L'), margin=0.018, rounds=7, pin_start=True, pin_end=True, edge_ramp=2)
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('R', 'L'), pin_start=True, pin_end=True, edge_ramp=2)

    # 5. Active stealth finishes
    elif name == 'StealthKill_Chokeslam':
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('L', 'R'), margin=0.018, rounds=6, pin_start=True, pin_end=True, edge_ramp=2)
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('L', 'R'), pin_start=True, pin_end=True, edge_ramp=2)
    elif name == 'StealthVictim_Chokeslam':
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('L', 'R'),
                           segments=TORSO_SEGMENTS + (('HipL', 'KneeL'), ('HipR', 'KneeR')),
                           margin=0.018, rounds=7, pin_start=True, pin_end=True, edge_ramp=2)
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('L', 'R'), pin_start=True, pin_end=True, edge_ramp=2)
    elif name == 'StealthKill_GermanRelease':
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('L', 'R'), pin_start=True, pin_end=True, edge_ramp=2)
    elif name == 'StealthKill_GermanHold':
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('L',), margin=0.018, rounds=8, pin_start=True, pin_end=True, edge_ramp=2)
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('L', 'R'), pin_start=True, pin_end=True, edge_ramp=2)
    elif name == 'StealthKill_ThroatPair':
        _apply_arm_pushout(rig, tracks, count, periodic=False, sides=('R',), margin=0.018, rounds=7, pin_start=True, pin_end=True, edge_ramp=2)
        _apply_elbow_hyperext_clamp(rig, tracks, count, periodic=False, sides=('R', 'L'), pin_start=True, pin_end=True, edge_ramp=2)

    # Exact endpoint / loop closure
    for node_idx, entry in tracks.items():
        if entry['r'] is not None:
            entry['r'] = base.align_quat_signs(entry['r'])
    if periodic:
        for node_idx, entry in tracks.items():
            if entry['t'] is not None:
                entry['t'][-1] = entry['t'][0].copy()
            if entry['r'] is not None:
                entry['r'][-1] = entry['r'][0].copy()
    else:
        pin_first = name != 'Getup'
        pin_last = name != 'Knockdown'
        for node_idx, path_map in originals.items():
            entry = tracks[node_idx]
            if 'rotation' in path_map:
                _t, orig_vals = path_map['rotation']
                if pin_first:
                    entry['r'][0] = base.qnorm(orig_vals[0])
                if pin_last:
                    entry['r'][-1] = base.qnorm(orig_vals[-1])
            if 'translation' in path_map:
                _t, orig_vals = path_map['translation']
                if pin_first:
                    entry['t'][0] = orig_vals[0]
                if pin_last:
                    entry['t'][-1] = orig_vals[-1]
        for node_idx, entry in tracks.items():
            if entry['r'] is not None:
                entry['r'] = base.align_quat_signs(entry['r'])

    return new_times, tracks, duration


def sync_ground_handoff(rig, results):
    """Ensure Knockdown(end) == PainHold(0) == PainHold(end) == Getup(0) exactly."""
    kd_t, kd_tr, _ = results['Knockdown']
    ph_t, ph_tr, _ = results['PainHold']
    gu_t, gu_tr, _ = results['Getup']
    # Use PainHold frame 0 as the canonical grounded pose for all 3 clips!
    for node_idx, entry in ph_tr.items():
        if entry['r'] is not None:
            pose_r = base.qnorm(entry['r'][0])
            entry['r'][0] = pose_r
            entry['r'][-1] = pose_r
            if node_idx in kd_tr and kd_tr[node_idx]['r'] is not None:
                kd_tr[node_idx]['r'][-1] = pose_r
                kd_tr[node_idx]['r'] = base.align_quat_signs(kd_tr[node_idx]['r'])
            if node_idx in gu_tr and gu_tr[node_idx]['r'] is not None:
                gu_tr[node_idx]['r'][0] = pose_r
                gu_tr[node_idx]['r'] = base.align_quat_signs(gu_tr[node_idx]['r'])
        if entry['t'] is not None:
            pose_t = entry['t'][0].copy()
            entry['t'][0] = pose_t
            entry['t'][-1] = pose_t
            if node_idx in kd_tr and kd_tr[node_idx]['t'] is not None:
                kd_tr[node_idx]['t'][-1] = pose_t
            if node_idx in gu_tr and gu_tr[node_idx]['t'] is not None:
                gu_tr[node_idx]['t'][0] = pose_t


def main():
    parser = argparse.ArgumentParser(description='Polish player rig & motion clips in survivor.glb')
    parser.add_argument('--glb', default=str(DEFAULT_GLB), help='input GLB')
    parser.add_argument('--output', default=None, help='output GLB (defaults to in-place)')
    args = parser.parse_args()

    in_path = Path(args.glb)
    out_path = Path(args.output) if args.output else in_path

    doc, binary = base.read_glb(in_path)
    rig = base.Rig(doc)
    all_names = [c['name'] for c in doc['animations']]
    untouched = [n for n in all_names if n not in ALL_TARGETS]
    before_untouched = base.animation_hash(doc, binary, untouched)

    results = {}
    templates = {}
    for name in ALL_TARGETS:
        if name not in all_names:
            raise SystemExit(f'Missing target clip: {name}')
        clip = next(c for c in doc['animations'] if c['name'] == name)
        templates[name] = [(ch['target']['node'], ch['target']['path']) for ch in clip['channels']]
        results[name] = polish_player_clip(doc, binary, rig, name)

    sync_ground_handoff(rig, results)

    polished = {
        name: (results[name][0], results[name][1], templates[name])
        for name in ALL_TARGETS
    }
    base.TARGET_CLIPS = ALL_TARGETS
    doc, binary = base.rebuild(doc, binary, polished)

    after_untouched = base.animation_hash(doc, binary, untouched)
    if after_untouched != before_untouched:
        raise SystemExit('ABORT: untouched clip hash changed!')

    with TemporaryDirectory() as tmp:
        tmp_path = Path(tmp) / 'survivor.glb'
        base.write_glb(tmp_path, doc, binary)
        out_path.write_bytes(tmp_path.read_bytes())

    size = out_path.stat().st_size
    print(f'Polished {len(ALL_TARGETS)} clips -> {out_path} ({size:,} bytes, untouched {len(untouched)} clips byte-identical)')


if __name__ == '__main__':
    main()
