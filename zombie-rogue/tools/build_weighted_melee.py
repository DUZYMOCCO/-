"""Append the hand-keyed blunt & katana precision melee + hit-reaction clips to an existing survivor GLB.

blender -b --factory-startup --python-exit-code 1 --python tools/build_weighted_melee.py -- SOURCE.blend --output candidate.glb
"""
import math
import sys
import bpy
from argparse import ArgumentParser
from mathutils import Quaternion, Vector
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_survivor as sb
from build_tagmoves import OUTPUT, append_clips, make_donor_rig

V = Vector

WEAPONS = ('stick', 'bat', 'hammer')
# Model-local animation phases, not input windows. Contact stays at 50%.
# Different channels accelerate and settle at different points.
STYLE = {
    'stick': (.30, .61, .12),
    'bat': (.34, .66, .19),
    'hammer': (.35, .64, .16),
}


def weighted_swing(t, shape, side, weapon, strength):
    load, brake, stride = STYLE[weapon]
    base = sb.STYLES[weapon]
    settle = max(.79, base['settle'])
    hand_t = sb.curve1(((0, 0), (load, base['windup']), (.41, .37), (.50, .50),
                        (.56, settle - .035), (brake, settle), (.76, settle + .014), (1, 1)), t)
    _, hands, _ = sb.player_swing(hand_t, shape, side, weapon, strength)
    base_body, _, _ = sb.player_swing(t, shape, side, weapon, strength)
    rest, neutral_hands, neutral_feet = sb.idle_pose()
    hip = side * sb.curve1(((0, 0), (.24, -.36), (.34, -.29), (.46, .33), (.59, .44),
                            (.72, .43), (1, 0)), t) * strength
    shoulder = side * sb.curve1(((0, 0), (load, -.78), (.40, -.59), (.51, .48), (.60, .89),
                                 (.73, .83), (1, 0)), t) * base['torso']
    advance = sb.curve1(((0, 0), (.26, -.085), (.37, -.026), (.50, .127), (.61, .15),
                         (.74, .145), (1, 0)), t) * strength
    dip = sb.curve1(((0, 0), (.32, .038), (.50, .075), (.68, .063), (1, 0)), t)
    lean = sb.curve1(((0, 0), (.33, .14), (.51, -.18), (.68, -.14), (1, 0)), t)
    body = ((base_body[0][0], advance, rest[0][2] - dip), rest[1],
            sb.turn(-.02, 0, hip), sb.turn(lean * .4, 0, (shoulder - hip) * .38),
            sb.turn(lean, 0, (shoulder - hip) * .62), sb.turn(-lean * .55, 0, -shoulder * .70))
    feet = {}
    for key, (target, rotation, pole) in neutral_feet.items():
        x, depth, y = target
        if key == ('L' if side > 0 else 'R'):
            step = sb.curve1(((0, 0), (.13, 0), (.39, 1), (.76, 1), (1, 0)), t)
            lift = sb.curve1(((0, 0), (.13, 0), (.26, .047), (.39, 0), (.76, 0), (.88, .037), (1, 0)), t)
            feet[key] = ((x, depth + stride * step, y + lift), rotation, pole)
        else:
            push = sb.curve1(((0, 0), (.32, 0), (.51, 1), (.72, .86), (1, 0)), t)
            feet[key] = ((x, depth - .025 * push, y + .024 * push),
                         rotation @ sb.turn(-.15 * push, 0, .16 * side * push), pole)
    if t <= 0 or t >= 1:
        return rest, neutral_hands, neutral_feet
    edge = sb.curve1(((0, 0), (.12, 1), (.85, 1), (1, 0)), t)
    body = (body[0], *(a.slerp(b, edge) for a, b in zip(rest[1:], body[1:])))
    return body, hands, feet


# ---------------------------------------------------------------------------
# Precision 60fps 3-stage melee generator (Horizontal / Diagonal 45 / Vertical)
# Direct Blender right-handed axes (+X right, +Y forward, +Z up):
#   sb.turn(pitch, roll, yaw_z)
#   pitch > 0: tip UP,   pitch < 0: tip DOWN
#   yaw_z < 0: tip RIGHT, yaw_z > 0: tip LEFT
# ---------------------------------------------------------------------------
IDLE_BAT_R    = (.295, .240, 1.010,  .92,  .05, -.34)
IDLE_KATANA_R = (.040, .330, 1.120,  .58,  .00,  .05)

PRECISION_CFG = {
    'bat': (
        # Stage 0: Wide Horizontal Swing (hit=6, 60fps, 0..24)
        dict(
            hit=6, wind_f=3, follow_f=10, hold_f=15, end=24,
            idle=IDLE_BAT_R,
            wind=(  .46, -.34, 1.38,  .18,  .15, -1.68),
            hit_p=( .16,  .56, 1.26,  .04,  .05,  .12),
            fol=(  -.29,  .33, 1.14, -.20, -.05, 1.88),
            hold=( -.31,  .28, 1.11, -.26, -.08, 2.05),
            # Torso: (adv_y, dip_z, hip_z, sh_z, lean_x)
            t_wind=( -.08, .05, -.42, -.92,  .14),
            t_hit=(   .14, .10,  .34,  .42, -.16),
            t_fol=(   .17, .11,  .48,  .92, -.18),
            t_hold=(  .16, .11,  .46,  .96, -.16),
            pole_r=((.62, -.48, -.32), (.58, -.42, -.38)),
            pole_l=((-.70, -.20, -.50), (-.70, -.20, -.50)),
            hand_l_wind=(-.32,  .12, 1.12,  .25, 0.0, -.30),
            hand_l_hit=( -.34, -.04, 1.08,  .10, 0.0,  .20),
            hand_l_fol=( -.32, -.14, 1.04, -.10, 0.0,  .40),
            stride=.21,
            foot_twist=1.0,
            drag_axis=(0.0, 0.0, 1.0),
        ),
        # Stage 1: Diagonal 45-deg Downward Slash (High Right -> Low Left, hit=7)
        dict(
            hit=7, wind_f=4, follow_f=11, hold_f=16, end=24,
            idle=IDLE_BAT_R,
            wind=(  .36, -.20, 1.65,  .78, -.28, -1.35),
            hit_p=( .12,  .54, 1.24, -.08, -.42,  .10),
            fol=(  -.20,  .35,  .96, -.62, -.32, 1.65),
            hold=( -.22,  .31,  .93, -.70, -.30, 1.78),
            t_wind=( -.07, .05, -.34, -.76,  .18),
            t_hit=(   .15, .10,  .26,  .32, -.20),
            t_fol=(   .17, .13,  .40,  .80, -.26),
            t_hold=(  .16, .13,  .38,  .84, -.24),
            pole_r=((.55, .20, -.18), (.62, -.36, -.44)),
            pole_l=((-.65, .12, -.42), (-.65, -.20, -.48)),
            hand_l_wind=(-.30,  .16, 1.08,  .20, 0.0, -.20),
            hand_l_hit=( -.34, -.02, 1.06,  .05, 0.0,  .20),
            hand_l_fol=( -.34, -.16, 1.02, -.10, 0.0,  .35),
            stride=.22,
            foot_twist=0.85,
            drag_axis=(-0.64, 0.0, 0.77),
        ),
        # Stage 2: Vertical Overhead Smash (High Overhead -> Low Ground Front, hit=8)
        dict(
            hit=8, wind_f=5, follow_f=12, hold_f=17, end=24,
            idle=IDLE_BAT_R,
            wind=(  .12, -.08, 1.79, 1.92,  .00, -.08),
            hit_p=( .10,  .56, 1.26,  .04,  .00,  .02),
            fol=(   .08,  .45,  .84,-1.12,  .00,  .05),
            hold=(  .07,  .42,  .80,-1.24,  .00,  .06),
            t_wind=( -.06, .04, -.06, -.10,  .26),
            t_hit=(   .17, .13,  .06,  .08, -.28),
            t_fol=(   .19, .16,  .08,  .10, -.36),
            t_hold=(  .18, .16,  .07,  .09, -.34),
            pole_r=((.44, .70, .12), (.54, .18, -.45)),
            pole_l=((-.44, .70, .12), (-.54, .18, -.45)),
            hand_l_wind=(-.34,  .12, 1.22,  .45, 0.0, -.15),
            hand_l_hit=( -.36, -.08, 1.00, -.15, 0.0,  .25),
            hand_l_fol=( -.36, -.18,  .94, -.25, 0.0,  .35),
            stride=.24,
            foot_twist=0.15,
            drag_axis=(-1.0, 0.0, 0.0),
        ),
    ),
    'katana': (
        # Stage 0: Two-Handed Horizontal Slash (hit=6)
        dict(
            hit=6, wind_f=3, follow_f=10, hold_f=15, end=24,
            idle=IDLE_KATANA_R,
            wind=(  .33, -.15, 1.38,  .20,  .12, -1.55),
            hit_p=( .06,  .51, 1.26,  .04,  .05,  .12),
            fol=(  -.25,  .33, 1.15, -.18, -.05, 1.82),
            hold=( -.27,  .29, 1.12, -.24, -.08, 1.96),
            t_wind=( -.07, .05, -.40, -.86,  .12),
            t_hit=(   .14, .10,  .32,  .38, -.16),
            t_fol=(   .16, .11,  .46,  .88, -.18),
            t_hold=(  .15, .11,  .44,  .92, -.16),
            pole_r=((.62, -.42, -.32), (.58, -.40, -.38)),
            pole_l=((-.68, -.12, -.48), (-.72, -.22, -.52)),
            stride=.21,
            foot_twist=1.0,
            drag_axis=(0.0, 0.0, 1.0),
        ),
        # Stage 1: Two-Handed Diagonal Kesagiri 45-deg (hit=7)
        dict(
            hit=7, wind_f=4, follow_f=11, hold_f=16, end=24,
            idle=IDLE_KATANA_R,
            wind=(  .23, -.10, 1.63,  .78, -.28, -1.25),
            hit_p=( .04,  .50, 1.24, -.08, -.42,  .10),
            fol=(  -.19,  .34,  .96, -.62, -.32, 1.58),
            hold=( -.21,  .31,  .93, -.70, -.30, 1.70),
            t_wind=( -.06, .05, -.32, -.72,  .18),
            t_hit=(   .15, .10,  .25,  .30, -.20),
            t_fol=(   .17, .13,  .38,  .78, -.26),
            t_hold=(  .16, .13,  .36,  .82, -.24),
            pole_r=((.52, .24, -.16), (.60, -.32, -.44)),
            pole_l=((-.58, .26, -.32), (-.68, -.15, -.48)),
            stride=.22,
            foot_twist=0.85,
            drag_axis=(-0.64, 0.0, 0.77),
        ),
        # Stage 2: Two-Handed Overhead Kabutowari (Vertical Smash, hit=8)
        dict(
            hit=8, wind_f=5, follow_f=12, hold_f=17, end=24,
            idle=IDLE_KATANA_R,
            wind=(  .04, -.06, 1.77, 1.92,  .00, -.04),
            hit_p=( .03,  .53, 1.26,  .04,  .00,  .02),
            fol=(   .03,  .42,  .84,-1.12,  .00,  .04),
            hold=(  .02,  .40,  .81,-1.22,  .00,  .05),
            t_wind=( -.05, .04, -.05, -.08,  .26),
            t_hit=(   .17, .13,  .05,  .07, -.28),
            t_fol=(   .19, .16,  .07,  .09, -.36),
            t_hold=(  .18, .16,  .06,  .08, -.34),
            pole_r=((.44, .70, .12), (.54, .18, -.45)),
            pole_l=((-.44, .70, .12), (-.54, .18, -.45)),
            stride=.24,
            foot_twist=0.15,
            drag_axis=(-1.0, 0.0, 0.0),
        ),
    ),
}

# ---------------------------------------------------------------------------
# Precision 60fps enemy hit-reaction clips (non-knockdown, readable from rear)
#   HurtHoriz (0.42s): Horizontal sweep snap recoil + twist right
#   HurtDiag  (0.48s): Diagonal 45-deg crush into right-side knee buckle
#   HurtCrush (0.62s): Overhead vertical smash -> deep knee buckle & big recoil (NO knockdown)
# ---------------------------------------------------------------------------
PRECISION_HURTS = (
    ('HurtHoriz', 0.42),
    ('HurtDiag', 0.48),
    ('HurtCrush', 0.62),
)


def _smoothstep(u):
    u = sb.clamp(u)
    return u * u * (3.0 - 2.0 * u)


def _hurt_env(t, start, peak, hold, end):
    a = sb.clamp((t - start) / max(1e-5, peak - start))
    b = sb.clamp((t - hold) / max(1e-5, end - hold))
    attack = 1.0 - (1.0 - a) ** 2.4
    release = _smoothstep(b)
    return attack * (1.0 - release)


def _mixv(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


def precision_hurt_pose(t, kind):
    """Build directional 60fps enemy recoil poses matching the 3 precision melee swings."""
    rest, neutral_hands, neutral_feet = sb.idle_pose()
    shift, root_q, hips, waist, chest, head = rest
    r_pos, r_q, r_pole = neutral_hands['R']
    l_pos, l_q, l_pole = neutral_hands['L']
    fr_pos, fr_q, fr_pole = neutral_feet['R']
    fl_pos, fl_q, fl_pole = neutral_feet['L']

    if kind == 'HurtHoriz':
        # 1st hit (horizontal right->left): strikes enemy's left (-X), snaps chest & head back/right
        snap = _hurt_env(t, 0.0, 0.14, 0.34, 0.96)
        head_snap = _hurt_env(t, 0.02, 0.18, 0.40, 0.98)
        step = _hurt_env(t, 0.04, 0.24, 0.56, 1.0)
        lift = _hurt_env(t, 0.04, 0.14, 0.16, 0.28) + _hurt_env(t, 0.56, 0.78, 0.80, 1.0)
        body = (
            (shift[0] + 0.08 * snap, shift[1] - 0.16 * snap, shift[2] - 0.09 * snap),
            root_q,
            hips @ sb.turn(0.06 * snap, 0.08 * snap, -0.22 * snap),
            waist @ sb.turn(0.18 * snap, 0.10 * snap, -0.24 * snap),
            chest @ sb.turn(0.24 * snap, 0.14 * snap, -0.32 * snap),
            head @ sb.turn(0.32 * head_snap, 0.16 * head_snap, -0.38 * head_snap),
        )
        hands = {
            'R': (_mixv(r_pos, (0.52, -0.18, 1.24), snap),
                  r_q.slerp(sb.turn(0.45, 0.22, -0.42), snap),
                  _mixv(r_pole, (0.82, -0.52, -0.40), snap)),
            'L': (_mixv(l_pos, (-0.14, 0.26, 1.32), snap),
                  l_q.slerp(sb.turn(0.35, -0.15, -0.58), snap),
                  _mixv(l_pole, (-0.72, -0.40, -0.45), snap)),
        }
        feet = {
            'R': ((fr_pos[0] + 0.08 * step, fr_pos[1] - 0.22 * step, fr_pos[2] + 0.05 * lift),
                  fr_q @ sb.turn(0.16 * lift, 0.0, -0.16 * step), fr_pole),
            'L': ((fl_pos[0] - 0.02 * step, fl_pos[1] + 0.02 * step, fl_pos[2]),
                  fl_q, fl_pole),
        }

    elif kind == 'HurtDiag':
        # 2nd hit (diagonal 45deg): crushes enemy's upper-left shoulder down-right + knee buckle
        snap = _hurt_env(t, 0.0, 0.15, 0.38, 0.96)
        buckle = _hurt_env(t, 0.03, 0.22, 0.48, 0.98)
        step = _hurt_env(t, 0.04, 0.25, 0.60, 1.0)
        lift = _hurt_env(t, 0.04, 0.15, 0.17, 0.30) + _hurt_env(t, 0.60, 0.80, 0.82, 1.0)
        body = (
            (shift[0] + 0.11 * buckle, shift[1] - 0.18 * buckle, shift[2] - 0.21 * buckle),
            root_q,
            hips @ sb.turn(-0.08 * buckle, 0.14 * buckle, -0.20 * snap),
            waist @ sb.turn(-0.14 * buckle + 0.10 * snap, 0.18 * buckle, -0.24 * snap),
            chest @ sb.turn(-0.16 * buckle + 0.14 * snap, 0.22 * buckle, -0.28 * snap),
            head @ sb.turn(0.28 * snap - 0.10 * buckle, 0.24 * snap, -0.34 * snap),
        )
        hands = {
            'R': (_mixv(r_pos, (0.50, -0.12, 0.92), buckle),
                  r_q.slerp(sb.turn(0.20, 0.25, -0.50), buckle),
                  _mixv(r_pole, (0.85, -0.45, -0.45), buckle)),
            'L': (_mixv(l_pos, (-0.16, 0.22, 1.18), snap),
                  l_q.slerp(sb.turn(0.28, 0.12, -0.52), snap),
                  _mixv(l_pole, (-0.75, -0.42, -0.55), snap)),
        }
        feet = {
            'R': ((fr_pos[0] + 0.10 * step, fr_pos[1] - 0.24 * step, fr_pos[2] + 0.05 * lift),
                  fr_q @ sb.turn(0.16 * lift, 0.0, -0.18 * step), fr_pole),
            'L': ((fl_pos[0] - 0.04 * step, fl_pos[1] + 0.04 * step, fl_pos[2]),
                  fl_q, fl_pole),
        }

    else:
        # 3rd hit (vertical overhead smash -> HurtCrush): deep knee buckle + big backward recoil, NO knockdown
        snap = _hurt_env(t, 0.0, 0.14, 0.40, 0.96)
        buckle = _hurt_env(t, 0.0, 0.18, 0.50, 0.98)
        head_snap = _hurt_env(t, 0.02, 0.20, 0.46, 0.98)
        step = _hurt_env(t, 0.03, 0.22, 0.64, 1.0)
        lift = _hurt_env(t, 0.03, 0.13, 0.15, 0.26) + _hurt_env(t, 0.64, 0.82, 0.84, 1.0)
        body = (
            (shift[0] + 0.02 * buckle, shift[1] - 0.22 * buckle, shift[2] - 0.30 * buckle),
            root_q,
            hips @ sb.turn(0.10 * buckle, 0.03 * snap, -0.06 * snap),
            waist @ sb.turn(0.24 * snap, -0.02 * snap, -0.05 * snap),
            chest @ sb.turn(0.32 * snap, -0.03 * snap, 0.04 * snap),
            head @ sb.turn(0.42 * head_snap, -0.05 * head_snap, -0.08 * head_snap),
        )
        hands = {
            'R': (_mixv(r_pos, (0.54, -0.16, 1.28), snap),
                  r_q.slerp(sb.turn(0.55, 0.18, -0.35), snap),
                  _mixv(r_pole, (0.88, -0.45, -0.35), snap)),
            'L': (_mixv(l_pos, (-0.54, -0.14, 1.26), snap),
                  l_q.slerp(sb.turn(0.55, -0.18, 0.35), snap),
                  _mixv(l_pole, (-0.88, -0.45, -0.35), snap)),
        }
        feet = {
            'R': ((fr_pos[0] + 0.09 * step, fr_pos[1] - 0.24 * step, fr_pos[2] + 0.05 * lift),
                  fr_q @ sb.turn(0.18 * lift, 0.0, -0.14 * step), fr_pole),
            'L': ((fl_pos[0] - 0.07 * step, fl_pos[1] + 0.08 * step, fl_pos[2]),
                  fl_q @ sb.turn(0.0, 0.0, 0.10 * step), fl_pole),
        }

    return body, hands, feet, sb.turn(0.0, 0.0, 0.0)


def _sample_track(keys, t):
    """Piecewise curve with asymmetric strike acceleration & heavy deceleration."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0, _), (t1, v1, ease) in zip(keys, keys[1:]):
        if t <= t1:
            u = sb.clamp((t - t0) / (t1 - t0))
            if ease == 'accel':
                f = u ** 1.85
            elif ease == 'decel':
                f = 1.0 - (1.0 - u) ** 2.6
            elif ease == 'drift':
                f = 1.0 - (1.0 - u) ** 1.8
            else:
                f = u * u * (3.0 - 2.0 * u)
            if isinstance(v0, (tuple, list)):
                return tuple(a + f * (b - a) for a, b in zip(v0, v1))
            return v0 + f * (v1 - v0)
    return keys[-1][1]


def precision_pose(frame, stage, weapon):
    c = PRECISION_CFG[weapon][stage]
    hit, wf, ff, hf, end = c['hit'], c['wind_f'], c['follow_f'], c['hold_f'], c['end']
    rest, neutral_hands, neutral_feet = sb.idle_pose()

    hand_keys = (
        (0, c['idle'], 'smooth'),
        (wf, c['wind'], 'smooth'),
        (hit, c['hit_p'], 'accel'),
        (ff, c['fol'], 'decel'),
        (hf, c['hold'], 'drift'),
        (end, c['idle'], 'smooth'),
    )
    torso_keys = (
        (0, (0.0, 0.0, 0.0, 0.0, 0.0), 'smooth'),
        (wf, c['t_wind'], 'smooth'),
        (hit, c['t_hit'], 'accel'),
        (ff, c['t_fol'], 'decel'),
        (hf, c['t_hold'], 'drift'),
        (end, (0.0, 0.0, 0.0, 0.0, 0.0), 'smooth'),
    )
    drag_keys = (
        (0, 0.0, 'smooth'),
        (wf, -14.0, 'smooth'),
        (hit - 1, -22.0, 'smooth'),
        (hit, -4.0, 'accel'),
        (hit + 2, 13.0, 'decel'),
        (ff, 15.0, 'decel'),
        (hf, 11.0, 'drift'),
        (end, 0.0, 'smooth'),
    )

    hx, hy, hz, pitch, roll, yaw_z = _sample_track(hand_keys, frame)
    adv_y, dip_z, hip_z, sh_z, lean_x = _sample_track(torso_keys, frame)
    drag_rad = math.radians(_sample_track(drag_keys, frame))
    dx, dy, dz = c['drag_axis']
    grip = sb.turn(dx * drag_rad, dy * drag_rad, dz * drag_rad)

    body = (
        (rest[0][0], rest[0][1] + adv_y, rest[0][2] - dip_z),
        rest[1],
        sb.turn(-0.02, 0.0, hip_z),
        sb.turn(lean_x * 0.40, 0.0, (sh_z - hip_z) * 0.38),
        sb.turn(lean_x * 0.60, 0.0, (sh_z - hip_z) * 0.62),
        sb.turn(-lean_x * 0.55, 0.0, -sh_z * 0.70),
    )
    edge = sb.curve1(((0, 0), (2, 1), (end - 3, 1), (end, 0)), frame)
    body = (body[0], *(a.slerp(b, edge) for a, b in zip(rest[1:], body[1:])))

    pole_u = sb.clamp((frame - wf) / max(1, hit - wf))
    pole_r = tuple(a + pole_u * (b - a) for a, b in zip(c['pole_r'][0], c['pole_r'][1]))
    pole_l = tuple(a + pole_u * (b - a) for a, b in zip(c['pole_l'][0], c['pole_l'][1]))

    hands = dict(neutral_hands)
    hands['R'] = ((hx, hy, hz), sb.turn(pitch, roll, yaw_z), pole_r)

    if weapon == 'bat':
        l_idle = (
            neutral_hands['L'][0][0], neutral_hands['L'][0][1], neutral_hands['L'][0][2],
            0.12, 0.0, 0.0,
        )
        hl_keys = (
            (0, l_idle, 'smooth'),
            (wf, c['hand_l_wind'], 'smooth'),
            (hit, c['hand_l_hit'], 'accel'),
            (ff, c['hand_l_fol'], 'decel'),
            (hf, c['hand_l_fol'], 'drift'),
            (end, l_idle, 'smooth'),
        )
        lx, ly, lz, lp, lr, lyaw = _sample_track(hl_keys, frame)
        hands['L'] = ((lx, ly, lz), sb.turn(lp, lr, lyaw), pole_l)
    else:
        hands['L'] = (neutral_hands['L'][0], neutral_hands['L'][1], pole_l)

    feet = {}
    stride = c['stride']
    ftwist = c['foot_twist']
    for key, (target, rotation, pole) in neutral_feet.items():
        fx, fy, fz = target
        if key == 'L':
            step = sb.curve1(((0, 0), (1, 0), (hit - 1, 1), (hf + 1, 1), (end, 0)), frame)
            lift = sb.curve1(((0, 0), (1, 0), (max(2, wf - 1), .048), (hit - 1, 0),
                              (hf + 1, 0), (hf + 4, .038), (end, 0)), frame)
            feet[key] = ((fx, fy + stride * step, fz + lift), rotation, pole)
        else:
            push = sb.curve1(((0, 0), (wf, 0), (hit, 1), (hf, .86), (end, 0)), frame)
            feet[key] = (
                (fx, fy - .025 * push, fz + .022 * push),
                rotation @ sb.turn(-.14 * push, 0.0, .16 * ftwist * push),
                pole,
            )

    return body, hands, feet, grip


def apply_precision_pose(armature, frame, body, hands, feet, grip, two_handed=False):
    """Apply FK/IK pose with palm-aligned two-handed katana hilt lock (0mm drift)."""
    world = sb.pose_transforms(body)
    for side, sign in (('R', 1), ('L', -1)):
        entry = hands[side]
        pole = entry[2] if len(entry) > 2 else (sign, -.83, -.66)
        sb.solve_limb(world, 'Arm' + side, 'Elbow' + side, 'Hand' + side, V(entry[0]), V(pole), entry[1])
        entry = feet[side]
        pole = entry[2] if len(entry) > 2 else (sign * .13, 1, 0)
        sb.solve_limb(world, 'Hip' + side, 'Knee' + side, 'Ankle' + side, V(entry[0]), V(pole), entry[1])

    palm_r = sb.HEADS['MeleeGrip'] - sb.HEADS['HandR']
    palm_l = V((-palm_r.x, palm_r.y, palm_r.z))

    hand_r, q_r = world['HandR']
    socket = hand_r + q_r @ palm_r
    weapon_q = q_r @ grip
    world['MeleeGrip'] = socket, weapon_q

    if two_handed:
        pole_r = V(hands['R'][2])
        pole_l = V(hands['L'][2])
        hand_l_q = weapon_q @ sb.turn(0.0, -0.18, 0.12)
        hilt_pt = socket + weapon_q @ V((0.0, -0.145, 0.0))
        target_l = hilt_pt - hand_l_q @ palm_l

        shoulder_l = world['ArmL'][0]
        reach_l = (sb.HEADS['ElbowL'] - sb.HEADS['ArmL']).length + (sb.HEADS['HandL'] - sb.HEADS['ElbowL']).length - .012
        for _ in range(8):
            ray = target_l - shoulder_l
            if ray.length <= reach_l:
                break
            hand_r = hand_r + ray.normalized() * (reach_l - ray.length)
            sb.solve_limb(world, 'ArmR', 'ElbowR', 'HandR', hand_r, pole_r, q_r)
            hand_r = world['HandR'][0]
            socket = hand_r + q_r @ palm_r
            hilt_pt = socket + weapon_q @ V((0.0, -0.145, 0.0))
            target_l = hilt_pt - hand_l_q @ palm_l

        world['MeleeGrip'] = socket, weapon_q
        sb.solve_limb(world, 'ArmL', 'ElbowL', 'HandL', target_l, pole_l, hand_l_q)
        actual_palm_l = world['HandL'][0] + world['HandL'][1] @ palm_l
        if (actual_palm_l - hilt_pt).length > .003:
            raise ValueError(f'offhand palm drift {(actual_palm_l - hilt_pt).length:.4f}m at frame {frame}')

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
        location = body[0] if name == 'Root' else None
        if location is not None:
            pb.location = basis.inverted() @ V(location)
            pb.keyframe_insert(data_path='location', frame=frame, group=name)


def main(source, baseline, output):
    armature, _ = make_donor_rig(source)
    names = []
    bpy.context.scene.render.fps = 60
    for weapon in ('bat', 'katana'):
        for step in range(3):
            name = f'Melee_Precision_{weapon}_{step}'
            action = bpy.data.actions.new(name)
            armature.animation_data.action = action
            for frame in range(25):
                body, hands, feet, grip = precision_pose(frame, step, weapon)
                apply_precision_pose(armature, frame, body, hands, feet, grip, two_handed=(weapon == 'katana'))
            sb.save_action(armature, name, action)
            names.append(name)
    for name, seconds in PRECISION_HURTS:
        count = round(seconds * 60)
        action = bpy.data.actions.new(name)
        armature.animation_data.action = action
        for frame in range(count + 1):
            body, hands, feet, grip = precision_hurt_pose(frame / count, name)
            apply_precision_pose(armature, frame, body, hands, feet, grip, two_handed=False)
        sb.save_action(armature, name, action)
        names.append(name)
    with TemporaryDirectory(dir=output.parent) as tmp:
        donor = Path(tmp) / 'melee-donor.glb'
        sb.export_survivor(armature, donor, keep_constant_bones=True)
        append_clips(baseline, donor, output, names, animated_grip=True)
    print(f'{output}: appended {len(names)} clips ({output.stat().st_size} bytes)')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--baseline', type=Path, default=OUTPUT)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    main(args.source.resolve(), args.baseline.resolve(), args.output.resolve())
