"""Append 60fps 3-tier assassin/shinobi sneak clips (Idle + Move) to survivor.glb.

Leaves all existing clips in the baseline GLB byte-identical and appends 6 new
looping 60fps clips driven by the player's stealth level (B-style realistic
low-center assassin / shinobi progression):
  - SneakIdle_0 / SneakMove_0 (Lv  1- 9: Cautious low crouch, 1.79 m/s foot speed)
  - SneakIdle_1 / SneakMove_1 (Lv 10-24: Practiced assassin stalk, 2.64 m/s foot speed)
  - SneakIdle_2 / SneakMove_2 (Lv 25+  : Shinobi predator glide, 3.61 m/s foot speed, <3mm head bob)

Run:
    blender -b --factory-startup --python-exit-code 1 \
        --python zombie-rogue/tools/build_sneak_evolution.py -- \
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
TAU = math.tau
FPS = 60


def _clamp_target(origin, target, max_r):
    vec = V(target) - origin
    if vec.length > max_r:
        return tuple(origin + vec.normalized() * max_r)
    return target


def _foot_keys_sneak(stride, lift_h, stance_end, toe_strike=-0.10):
    """Constant-velocity silent stance (0.04..stance_end) with low heel-tuck recovery."""
    a = 0.04
    b = stance_end

    def st(f):
        return (1.0 - 2.0 * f) * stride

    return [
        (0.000, (1.00 * stride, .118, toe_strike)),
        (a, (0.94 * stride, .105, .00)),
        (a + (b - a) * 0.25, (st(0.25), .105, .00)),
        (a + (b - a) * 0.50, (st(0.50), .105, .00)),
        (a + (b - a) * 0.75, (st(0.75), .105, -.02)),
        (b, (-1.00 * stride, .118, -.26)),
        (b + (1.0 - b) * 0.22, (-0.82 * stride, .105 + lift_h, -.34)),
        (b + (1.0 - b) * 0.52, (0.00 * stride, .105 + lift_h * 0.92, -.08)),
        (b + (1.0 - b) * 0.80, (0.78 * stride, .105 + lift_h * 0.48, .04)),
        (0.955, (1.03 * stride, .122, toe_strike)),
    ]


def sneak_idle(t, tier):
    b1 = math.sin(TAU * t)
    b2 = math.cos(TAU * t - 0.5)
    scan = math.sin(TAU * t + 0.4)

    if tier == 0:
        # Tier 0 (Lv 1-9): Cautious crouch ready idle
        body = (
            (0.008 * b2, -0.050, -0.255 + 0.008 * b1), sb.turn(),
            sb.turn(-0.10, 0.010 * b2, -0.05),
            sb.turn(-0.18 + 0.012 * b1, 0.0, 0.03),
            sb.turn(-0.22 + 0.018 * b1, 0.0, 0.05),
            sb.turn(0.42 - 0.016 * b1, 0.02 * b2, -0.04 + 0.08 * scan),
        )
        hands = {
            'R': ((0.295, 0.195 + 0.008 * b1, 0.760 + 0.010 * b1),
                  sb.turn(0.65 + 0.02 * b1, 0.14, -0.24), (0.68, -0.58, -0.32)),
            'L': ((-0.265, 0.245 - 0.006 * b1, 0.775 + 0.008 * b1),
                  sb.turn(0.52 + 0.02 * b1, -0.14, 0.18), (-0.68, -0.55, -0.32)),
        }
        feet = {
            'R': ((0.165, -0.110, 0.105), sb.turn(0.0, 0.0, -0.18), (0.22, 1.0, 0.08)),
            'L': ((-0.155, 0.125, 0.105), sb.turn(0.0, 0.0, 0.14), (-0.18, 1.0, 0.08)),
        }
        grip = sb.turn(0.0, 0.0, -0.10)
    elif tier == 1:
        # Tier 1 (Lv 10-24): Practiced assassin crouch — lower center, weapon tucked low-back-right
        body = (
            (0.005 * b2, -0.075, -0.315 + 0.005 * b1), sb.turn(),
            sb.turn(-0.14, 0.006 * b2, -0.14),
            sb.turn(-0.24 + 0.009 * b1, 0.0, -0.04),
            sb.turn(-0.30 + 0.012 * b1, 0.0, 0.10),
            sb.turn(0.58 - 0.012 * b1, 0.015 * b2, 0.06 + 0.09 * scan),
        )
        hands = {
            'R': ((0.305, -0.015 + 0.006 * b1, 0.695 + 0.006 * b1),
                  sb.turn(0.24 + 0.02 * b1, 0.12, -0.62), (0.72, -0.68, -0.18)),
            'L': ((-0.215, 0.295 + 0.008 * b1, 0.640 + 0.006 * b1),
                  sb.turn(0.36, -0.18, 0.26), (-0.70, -0.45, -0.25)),
        }
        feet = {
            'R': ((0.175, -0.165, 0.108), sb.turn(-0.14, 0.0, -0.22), (0.24, 1.0, 0.08)),
            'L': ((-0.165, 0.170, 0.105), sb.turn(0.00, 0.0, 0.16), (-0.20, 1.0, 0.08)),
        }
        grip = sb.turn(-0.08, 0.0, -1.15)
    else:
        # Tier 2 (Lv 25+): Shinobi coiled predator — ultra-low, left hand poised low, weapon tucked rearward
        body = (
            (0.003 * b2, -0.095, -0.365 + 0.004 * b1), sb.turn(),
            sb.turn(-0.18, 0.004 * b2, -0.20),
            sb.turn(-0.30 + 0.006 * b1, 0.0, -0.06),
            sb.turn(-0.36 + 0.009 * b1, 0.0, 0.16),
            sb.turn(0.72 - 0.009 * b1, 0.010 * b2, 0.08 + 0.08 * scan),
        )
        w_pre = sb.pose_transforms(body)
        hr = _clamp_target(w_pre['ArmR'][0], (0.285, -0.110 + 0.005 * b1, 0.655 + 0.005 * b1), 0.47)
        hl = _clamp_target(w_pre['ArmL'][0], (-0.195, 0.345 + 0.006 * b1, 0.515 + 0.005 * b1), 0.47)
        hands = {
            'R': (hr, sb.turn(0.18 + 0.02 * b1, 0.10, -0.72), (0.65, -0.78, 0.08)),
            'L': (hl, sb.turn(0.18, -0.20, 0.32), (-0.72, -0.30, 0.10)),
        }
        feet = {
            'R': ((0.185, -0.215, 0.115), sb.turn(-0.26, 0.0, -0.26), (0.26, 1.0, 0.08)),
            'L': ((-0.170, 0.205, 0.105), sb.turn(0.00, 0.0, 0.16), (-0.22, 1.0, 0.08)),
        }
        grip = sb.turn(0.10, 0.0, -1.55)
    return body, hands, feet, grip


def sneak_move(t, tier):
    s = math.sin(TAU * (t - 0.25))
    c2 = math.cos(2.0 * TAU * (t - 0.06))
    sw = math.cos(TAU * (t - 0.30))

    if tier == 0:
        # Tier 0: Deliberate cautious crouch walk (1.79 m/s ground foot speed)
        stride = 0.285
        table = _foot_keys_sneak(stride, lift_h=0.075, stance_end=0.50, toe_strike=-0.06)
        base_z, bounce, sway, lean, width, toe = -0.250, 0.011, 0.025, 0.42, 0.148, 0.14
        p_yaw, p_roll = 0.058 * math.cos(TAU * t), 0.034 * math.cos(TAU * (t - 0.80))
        body = (
            (sway * sw, -0.045, base_z - bounce * c2), sb.turn(),
            sb.turn(-0.08, p_roll, p_yaw),
            sb.turn(-lean * 0.42, -p_roll * 0.5, -p_yaw * 0.45),
            sb.turn(-lean * 0.52, -p_roll * 0.3, -p_yaw * 0.90),
            sb.turn(lean * 0.88, -p_roll * 0.15, p_yaw * 0.65),
        )
        hands = {
            'R': ((0.295 - 0.012 * s, 0.190 + 0.070 * s, 0.765 + 0.015 * max(0.0, s)),
                  sb.turn(0.65 - 0.10 * s, 0.14, -0.22 + 0.08 * s), (0.65, -0.58, -0.30)),
            'L': ((-0.270 + 0.012 * s, 0.225 - 0.085 * s, 0.775 + 0.015 * max(0.0, -s)),
                  sb.turn(0.50 - 0.14 * s, -0.14, 0.18 + 0.08 * s), (-0.65, -0.55, -0.30)),
        }
        grip = sb.turn(0.0, 0.0, -0.10)
    elif tier == 1:
        # Tier 1: Practiced assassin stalk (2.64 m/s ground foot speed, <8mm head bob)
        stride = 0.345
        table = _foot_keys_sneak(stride, lift_h=0.095, stance_end=0.46, toe_strike=-0.10)
        base_z, bounce, sway, lean, width, toe = -0.305, 0.004, 0.014, 0.62, 0.130, 0.10
        p_yaw, p_roll = 0.072 * math.cos(TAU * t), 0.018 * math.cos(TAU * (t - 0.80))
        body = (
            (sway * sw, -0.070, base_z - bounce * c2), sb.turn(),
            sb.turn(-0.12, p_roll, p_yaw - 0.08),
            sb.turn(-lean * 0.42, -p_roll * 0.5, -p_yaw * 0.45),
            sb.turn(-lean * 0.55, -p_roll * 0.3, -p_yaw * 0.85 + 0.08),
            sb.turn(lean * 0.90, -p_roll * 0.10, p_yaw * 0.55),
        )
        w_pre = sb.pose_transforms(body)
        hr = _clamp_target(w_pre['ArmR'][0], (0.305 - 0.010 * s, -0.030 + 0.055 * s, 0.690 + 0.010 * s), 0.47)
        hl = _clamp_target(w_pre['ArmL'][0], (-0.235 + 0.015 * s, 0.265 - 0.110 * s, 0.655 + 0.020 * max(0.0, -s)), 0.47)
        hands = {
            'R': (hr, sb.turn(0.22 - 0.06 * s, 0.12, -0.60 + 0.05 * s), (0.70, -0.70, -0.15)),
            'L': (hl, sb.turn(0.34 - 0.16 * s, -0.16, 0.22 + 0.10 * s), (-0.68, -0.42, -0.22)),
        }
        grip = sb.turn(-0.08, 0.0, -1.15)
    else:
        # Tier 2: Shinobi predator glide (3.61 m/s ground foot speed, <2.5mm head bob)
        stride = 0.400
        table = _foot_keys_sneak(stride, lift_h=0.120, stance_end=0.43, toe_strike=-0.14)
        base_z, bounce, sway, lean, width, toe = -0.350, 0.001, 0.007, 0.80, 0.112, 0.06
        p_yaw, p_roll = 0.084 * math.cos(TAU * t), 0.009 * math.cos(TAU * (t - 0.80))
        body = (
            (sway * sw, -0.085, base_z - bounce * c2), sb.turn(),
            sb.turn(-0.15, p_roll, p_yaw - 0.10),
            sb.turn(-lean * 0.44, -p_roll * 0.5, -p_yaw * 0.40),
            sb.turn(-lean * 0.56, -p_roll * 0.3, -p_yaw * 0.80 + 0.10),
            sb.turn(lean * 0.94, -p_roll * 0.08, p_yaw * 0.45),
        )
        w_pre = sb.pose_transforms(body)
        hr = _clamp_target(w_pre['ArmR'][0], (0.290 - 0.010 * s, -0.125 + 0.045 * s, 0.655 + 0.008 * s), 0.47)
        hl = _clamp_target(w_pre['ArmL'][0], (-0.205 + 0.018 * s, 0.295 - 0.140 * s, 0.570 + 0.025 * max(0.0, -s)), 0.47)
        hands = {
            'R': (hr, sb.turn(0.18 - 0.05 * s, 0.10, -0.70 + 0.04 * s), (0.60, -0.82, 0.12)),
            'L': (hl, sb.turn(0.22 - 0.18 * s, -0.18, 0.28 + 0.12 * s), (-0.70, -0.32, -0.05)),
        }
        grip = sb.turn(0.10, 0.0, -1.55)

    feet = {}
    for side, sign, phase in (('R', 1, t), ('L', -1, t + 0.5)):
        y, z, pitch = sb.cycle(table, phase)
        pole = (sign * (0.20 if tier == 0 else 0.16 if tier == 1 else 0.12), 1.0, 0.08)
        feet[side] = ((sign * width, y, max(z, 0.100)), sb.turn(pitch, 0.0, -sign * toe), pole)
    return body, hands, feet, grip


SNEAK_CLIPS = (
    ('SneakIdle_0', 1.80, lambda t: sneak_idle(t, 0)),
    ('SneakMove_0', 0.68, lambda t: sneak_move(t, 0)),
    ('SneakIdle_1', 1.60, lambda t: sneak_idle(t, 1)),
    ('SneakMove_1', 0.62, lambda t: sneak_move(t, 1)),
    ('SneakIdle_2', 1.40, lambda t: sneak_idle(t, 2)),
    ('SneakMove_2', 0.56, lambda t: sneak_move(t, 2)),
)


def apply_sneak_pose(armature, frame, body, hands, feet, grip):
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
    for clip_name, seconds, fn in SNEAK_CLIPS:
        count = round(seconds * FPS)
        action = bpy.data.actions.new(clip_name)
        armature.animation_data.action = action
        for frame in range(count + 1):
            body, hands, feet, grip = fn(frame / count)
            apply_sneak_pose(armature, frame, body, hands, feet, grip)
        sb.save_action(armature, clip_name, action)
        names.append(clip_name)

    with TemporaryDirectory(dir=output.parent) as tmp:
        donor = Path(tmp) / 'sneak-evolution-donor.glb'
        sb.export_survivor(armature, donor, keep_constant_bones=True)
        append_clips(baseline, donor, output, names, animated_grip=True)
    print(f'{output}: appended {len(names)} sneak evolution clips ({output.stat().st_size} bytes)')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--baseline', type=Path, default=OUTPUT)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    main(args.source.resolve(), args.baseline.resolve(), args.output.resolve())
