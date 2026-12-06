"""Polish enemy motion clips (ZombieWalk / ZombieAttack / HumanAttack) in survivor.glb.

Direct GLB surgery in pure Python (stdlib + numpy, no Blender): the three
target clips keep their exact durations and channel sets, are resampled to
60 fps with smooth (Catmull-Rom / squad-style) interpolation, lightly
smoothed, and corrected with deterministic FK-space fixes:

  * ZombieWalk  - periodic smoothing with an exactly closed loop, a small
                  gait-phase-locked arm/elbow sway, and stance-velocity
                  regularisation (each stance run's ankle path is fitted to
                  a constant-velocity line, blended at the run edges).
  * ZombieAttack / HumanAttack - first/last poses pinned to the originals
                  (Idle handoff preserved), lead-foot stance pinning during
                  the strike, and a forearm push-out pass that removes the
                  forearm/torso capsule penetration found by
                  tools/check_motion_quality.py (worst in HumanAttack's
                  cross-body swing).

Safety rules (same contract as build_stealth_pairs.py / build_sneak_evolution.py,
applied here to replacement instead of appending):

  * Every non-target clip keeps byte-identical animation data. This script
    verifies that with the same animation-hash algorithm as
    tests/survivor_gltf.test.mjs before writing, and aborts if it changes.
    Player-only clips (Melee_Precision_*, StealthKill_*, StealthVictim_*,
    SneakIdle_*/SneakMove_*, RifleAim*) are therefore untouched.
  * Accessors shared with other clips are never modified in place; polished
    tracks get fresh accessors and orphans are dropped only when their
    global reference count reaches zero.
  * Clip count (76), node layout and target durations are unchanged.

Run:
    python zombie-rogue/tools/build_enemy_motion_polish.py [--glb PATH] [--output PATH]

Defaults rewrite zombie-rogue/assets/models/survivor.glb in place.
Note: because the three target clips' data intentionally changes, the
byte-identity hash and size budget in tests/survivor_gltf.test.mjs must be
refreshed at integration time (tool prints the new values to report).
"""
import argparse
import hashlib
import json
import math
import struct
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

HERE = Path(__file__).resolve().parent
DEFAULT_GLB = HERE.parent / 'assets' / 'models' / 'survivor.glb'
TARGET_CLIPS = ('ZombieWalk', 'ZombieAttack', 'HumanAttack')
LOOP_CLIP = 'ZombieWalk'
FPS = 60

# Capsule radii mirror tools/check_motion_quality.py (metres).
RADII = {
    'Pelvis': 0.150, 'Spine': 0.155, 'Chest': 0.160,
    'ElbowR': 0.050, 'HandR': 0.040, 'ElbowL': 0.050, 'HandL': 0.040,
}
TORSO_SEGMENTS = (('Pelvis', 'Spine'), ('Spine', 'Chest'))


# --------------------------------------------------------------------------
# GLB io (mirrors build_survivor.read_glb / write_glb)
# --------------------------------------------------------------------------
def read_glb(path):
    data = Path(path).read_bytes()
    if data[:4] != b'glTF':
        raise SystemExit(f'{path}: not a GLB file')
    json_end = 20 + struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:json_end].decode('utf-8')), bytearray(data[json_end + 8:])


def write_glb(path, gltf, binary):
    gltf['buffers'][0]['byteLength'] = len(binary)
    metadata = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    metadata += b' ' * (-len(metadata) % 4)
    Path(path).write_bytes(
        struct.pack('<4sIII4s', b'glTF', 2, 28 + len(metadata) + len(binary), len(metadata), b'JSON')
        + metadata + struct.pack('<I4s', len(binary), b'BIN\x00') + binary)


def accessor_array(doc, binary, index):
    acc = doc['accessors'][index]
    view = doc['bufferViews'][acc['bufferView']]
    comp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc['type']]
    assert acc['componentType'] == 5126, f'accessor {index} is not float32'
    start = view.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = view.get('byteStride', comp * 4)
    raw = np.frombuffer(bytes(binary), dtype=np.uint8, count=stride * acc['count'], offset=start)
    if stride == comp * 4:
        return raw.view(np.float32).reshape(acc['count'], comp).astype(np.float64).copy()
    rows = raw.reshape(acc['count'], stride)[:, :comp * 4]
    return rows.copy().view(np.float32).reshape(acc['count'], comp).astype(np.float64)


def animation_hash(doc, binary, names):
    """Port of animationHash() in tests/survivor_gltf.test.mjs (full clip names)."""
    clips = {c['name']: c for c in doc.get('animations', [])}
    by_node = [n.get('name') for n in doc['nodes']]
    h = hashlib.sha256()
    for name in sorted(names):
        clip = clips[name]
        h.update(json.dumps([name, len(clip['channels'])], separators=(',', ':')).encode())
        def key(channel):
            return f"{by_node[channel['target']['node']]}/{channel['target']['path']}"
        for channel in sorted(clip['channels'], key=lambda c: (key(c),)):
            sampler = clip['samplers'][channel['sampler']]
            h.update(json.dumps([key(channel), sampler.get('interpolation', 'LINEAR')],
                                separators=(',', ':')).encode())
            for index in (sampler['input'], sampler['output']):
                acc = doc['accessors'][index]
                view = doc['bufferViews'][acc['bufferView']]
                comp = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[acc['type']]
                stride = view.get('byteStride', comp * 4)
                start = view.get('byteOffset', 0) + acc.get('byteOffset', 0)
                meta = {k: v for k, v in acc.items() if k not in ('bufferView', 'byteOffset')}
                h.update(json.dumps(meta, sort_keys=True, separators=(',', ':')).encode())
                for i in range(acc['count']):
                    s = start + i * stride
                    h.update(bytes(binary[s:s + comp * 4]))
    return h.hexdigest()


# --------------------------------------------------------------------------
# Quaternion helpers (glTF xyzw)
# --------------------------------------------------------------------------
def qnorm(q):
    q = np.asarray(q, dtype=np.float64)
    n = np.linalg.norm(q)
    return q / n if n > 1e-12 else np.array([0.0, 0.0, 0.0, 1.0])


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    ])


def qinv(q):
    q = qnorm(q)
    return np.array([-q[0], -q[1], -q[2], q[3]])


def qslerp(a, b, u):
    a, b = qnorm(a), qnorm(b)
    dot = float(np.dot(a, b))
    if dot < 0:
        b, dot = -b, -dot
    if dot > 0.9995:
        return qnorm(a + (b - a) * u)
    theta = math.acos(max(-1.0, min(1.0, dot)))
    s = math.sin(theta)
    return (math.sin((1 - u) * theta) * a + math.sin(u * theta) * b) / s


def q_from_axis_angle(axis, angle):
    axis = np.asarray(axis, dtype=np.float64)
    n = np.linalg.norm(axis)
    if n < 1e-12 or abs(angle) < 1e-15:
        return np.array([0.0, 0.0, 0.0, 1.0])
    axis = axis / n
    s = math.sin(angle / 2)
    return np.array([axis[0] * s, axis[1] * s, axis[2] * s, math.cos(angle / 2)])


def q_swing(a_dir, b_dir):
    """Shortest-arc quaternion rotating unit dir a onto b."""
    a = np.asarray(a_dir, dtype=np.float64)
    b = np.asarray(b_dir, dtype=np.float64)
    a = a / max(np.linalg.norm(a), 1e-12)
    b = b / max(np.linalg.norm(b), 1e-12)
    dot = float(np.clip(np.dot(a, b), -1.0, 1.0))
    if dot > 0.999999:
        return np.array([0.0, 0.0, 0.0, 1.0])
    if dot < -0.999999:
        axis = np.cross(a, [1.0, 0.0, 0.0])
        if np.linalg.norm(axis) < 1e-6:
            axis = np.cross(a, [0.0, 1.0, 0.0])
        return q_from_axis_angle(axis, math.pi)
    axis = np.cross(a, b)
    q = np.array([axis[0], axis[1], axis[2], 1.0 + dot])
    return qnorm(q)


def q_to_matrix(q):
    x, y, z, w = qnorm(q)
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def q_from_matrix(m):
    t = float(np.trace(m))
    if t > 0:
        s = math.sqrt(t + 1.0) * 2
        return qnorm([(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s,
                      (m[1, 0] - m[0, 1]) / s, 0.25 * s])
    i = int(np.argmax(np.diag(m)))
    if i == 0:
        s = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        return qnorm([0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s])
    if i == 1:
        s = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        return qnorm([(m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s])
    s = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
    return qnorm([(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s, (m[1, 0] - m[0, 1]) / s])


def segment_closest(p1, p2, p3, p4):
    d1, d2, r = p2 - p1, p4 - p3, p1 - p3
    a, e = float(np.dot(d1, d1)), float(np.dot(d2, d2))
    f = float(np.dot(d2, r))
    eps = 1e-12
    if a <= eps and e <= eps:
        return p1.copy(), p3.copy(), float(np.linalg.norm(r))
    if a <= eps:
        s, tt = 0.0, (max(0.0, min(1.0, f / e)) if e > eps else 0.0)
    else:
        c = float(np.dot(d1, r))
        if e <= eps:
            tt, s = 0.0, max(0.0, min(1.0, -c / a))
        else:
            b = float(np.dot(d1, d2))
            denom = a * e - b * b
            s = max(0.0, min(1.0, (b * f - c * e) / denom)) if denom > eps else 0.0
            tt = (b * s + f) / e
            if tt < 0:
                tt, s = 0.0, max(0.0, min(1.0, -c / a))
            elif tt > 1:
                tt, s = 1.0, max(0.0, min(1.0, (b - c) / a))
    c1, c2 = p1 + d1 * s, p3 + d2 * tt
    return c1, c2, float(np.linalg.norm(c1 - c2))


# --------------------------------------------------------------------------
# Rig / track evaluation
# --------------------------------------------------------------------------
class Rig:
    def __init__(self, doc):
        self.doc = doc
        self.nodes = doc['nodes']
        self.by_name = {n.get('name'): i for i, n in enumerate(self.nodes)}
        if any('matrix' in n for n in self.nodes):
            raise SystemExit('rig uses matrix nodes; polish expects TRS nodes')
        self.parent = {}
        for i, node in enumerate(self.nodes):
            for child in node.get('children', []):
                self.parent[child] = i
        self.order = []
        seen = set()

        def visit(i):
            if i in seen:
                return
            seen.add(i)
            p = self.parent.get(i)
            if p is not None:
                visit(p)
            self.order.append(i)

        for i in range(len(self.nodes)):
            visit(i)
        self.rest_t = [np.array(n.get('translation', [0, 0, 0]), dtype=np.float64) for n in self.nodes]
        self.rest_q = [qnorm(n.get('rotation', [0, 0, 0, 1])) for n in self.nodes]
        self.rest_s = [np.array(n.get('scale', [1, 1, 1]), dtype=np.float64) for n in self.nodes]

    def fk_frame(self, locals_):
        """locals_: node index -> (translation, quat) or None for rest."""
        world = [None] * len(self.nodes)
        world_q = [None] * len(self.nodes)
        for i in self.order:
            entry = locals_.get(i)
            t = self.rest_t[i] if entry is None else entry[0]
            q = self.rest_q[i] if entry is None else entry[1]
            rot = q_to_matrix(q) * self.rest_s[i]
            local = np.eye(4)
            local[:3, :3] = rot
            local[:3, 3] = t
            p = self.parent.get(i)
            world[i] = local if p is None else world[p] @ local
            cols = world[i][:3, :3]
            onorm = np.column_stack([cols[:, k] / max(np.linalg.norm(cols[:, k]), 1e-12) for k in range(3)])
            world_q[i] = q_from_matrix(onorm)
        return world, world_q

    def pos(self, world, name):
        return world[self.by_name[name]][:3, 3].copy()

    def quat(self, world_q, name):
        return world_q[self.by_name[name]].copy()


def align_quat_signs(values):
    out = np.array(values, dtype=np.float64, copy=True)
    for i in range(1, len(out)):
        if float(np.dot(out[i - 1], out[i])) < 0:
            out[i] = -out[i]
    return out


# --------------------------------------------------------------------------
# Resampling to 60 fps
# --------------------------------------------------------------------------
def qlog(q):
    q = qnorm(q)
    if q[3] < 0:
        q = -q
    v = q[:3]
    s = float(np.linalg.norm(v))
    if s < 1e-8:
        return np.zeros(4)
    theta = math.atan2(s, q[3])
    return np.array([v[0] / s * theta, v[1] / s * theta, v[2] / s * theta, 0.0])


def qexp(v):
    theta = float(np.linalg.norm(v[:3]))
    if theta < 1e-8:
        return qnorm([v[0] * 0.5, v[1] * 0.5, v[2] * 0.5, 1.0])
    axis = v[:3] / theta
    return np.array([axis[0] * math.sin(theta), axis[1] * math.sin(theta),
                     axis[2] * math.sin(theta), math.cos(theta)])


def squad_inners(values, periodic):
    """SQUAD inner control quats for each key (values sign-aligned)."""
    count = len(values)
    inners = []
    for i in range(count):
        if not periodic and (i == 0 or i == count - 1):
            inners.append(values[i].copy())
            continue
        q_prev = values[(i - 1) % count] if periodic else values[i - 1]
        q_next = values[(i + 1) % count] if periodic else values[i + 1]
        qi = values[i]
        a = qlog(qmul(qinv(qi), q_next))
        b = qlog(qmul(qinv(q_next), qi))
        inners.append(qmul(qi, qexp(-(a + b) / 4.0)))
    return inners


def _extended_keys(times, values, periodic):
    """Ghost-key extension so every segment has both neighbours.

    Returns (ext_t, ext_v, first_segment_index) where segment j of the
    extended arrays corresponds to original segment j - first_segment_index.
    """
    times = np.asarray(times, dtype=np.float64)
    values = np.asarray(values, dtype=np.float64)
    dur = float(times[-1])
    if periodic:
        keys_t, keys_v = times[:-1], values[:-1]
        ext_t = np.concatenate([[keys_t[-1] - dur], keys_t, [dur, dur + keys_t[1]]])
        ext_v = np.vstack([keys_v[-1:], keys_v, keys_v[:1], keys_v[1:2]])
        return ext_t, ext_v, 1, keys_t, keys_v
    keys_t, keys_v = times, values
    dt_first = float(keys_t[1] - keys_t[0]) if len(keys_t) > 1 else 1.0
    dt_last = float(keys_t[-1] - keys_t[-2]) if len(keys_t) > 1 else 1.0
    ext_t = np.concatenate([[keys_t[0] - dt_first], keys_t, [keys_t[-1] + dt_last]])
    ext_v = np.vstack([keys_v[:1], keys_v, keys_v[-1:]])
    return ext_t, ext_v, 1, keys_t, keys_v


def resample_track(times, values, new_times, periodic, is_quat):
    times = np.asarray(times, dtype=np.float64)
    values = np.asarray(values, dtype=np.float64)
    if is_quat:
        values = align_quat_signs(values)
    dur = float(times[-1])
    ext_t, ext_v, _first, keys_t, keys_v = _extended_keys(times, values, periodic)
    count = len(keys_t)
    if is_quat:
        inners = squad_inners(keys_v, periodic)
        if periodic:
            ext_s = [inners[-1]] + inners + [inners[0], inners[1]]
        else:
            ext_s = [inners[0]] + inners + [inners[-1]]
    out = np.empty((len(new_times), values.shape[1]))
    for j, t in enumerate(new_times):
        if t <= 0:
            out[j] = keys_v[0]
            continue
        if t >= dur:
            out[j] = keys_v[0] if periodic else keys_v[-1]
            continue
        i = int(np.searchsorted(ext_t, t, side='right')) - 1
        i = max(1, min(i, len(ext_t) - 3))
        t0, t1 = float(ext_t[i]), float(ext_t[i + 1])
        u = 0.0 if t1 <= t0 else (t - t0) / (t1 - t0)
        if is_quat:
            a = qslerp(ext_v[i], ext_v[i + 1], u)
            b = qslerp(ext_s[i], ext_s[i + 1], u)
            out[j] = qslerp(a, b, 2 * u * (1 - u))
        else:
            p0, p1 = ext_v[i], ext_v[i + 1]
            pm, pn = ext_v[i - 1], ext_v[i + 2]
            tm, tn = float(ext_t[i - 1]), float(ext_t[i + 2])
            m0 = (p1 - pm) * (t1 - t0) / max(t1 - tm, 1e-9)
            m1 = (pn - p0) * (t1 - t0) / max(tn - t0, 1e-9)
            u2, u3 = u * u, u * u * u
            out[j] = ((2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0
                      + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1)
    if is_quat:
        out = align_quat_signs(out)
        out = np.array([qnorm(q) for q in out])
    return out


def smooth_track(values, periodic, is_quat, weight=0.18):
    values = np.array(values, dtype=np.float64, copy=True)
    n = len(values)
    src = values.copy()
    for i in range(n):
        if periodic:
            prev, nxt = src[(i - 1) % n], src[(i + 1) % n]
        else:
            if i == 0 or i == n - 1:
                continue
            prev, nxt = src[i - 1], src[i + 1]
        if is_quat:
            mid = qslerp(prev, nxt, 0.5)
            values[i] = qslerp(src[i], mid, weight)
        else:
            values[i] = src[i] * (1 - weight) + (prev + nxt) * 0.5 * weight
    if is_quat:
        values = align_quat_signs(values)
    return values


def smoothstep(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


# --------------------------------------------------------------------------
# Per-clip polish. Tracks are held as {joint_name: {'t': arr|None, 'r': arr|None}}.
# --------------------------------------------------------------------------
def fk_all(rig, tracks_by_node, count):
    frames = []
    for i in range(count):
        locals_ = {}
        for node_idx, entry in tracks_by_node.items():
            t = entry['t'][i] if entry['t'] is not None else rig.rest_t[node_idx]
            q = entry['r'][i] if entry['r'] is not None else rig.rest_q[node_idx]
            locals_[node_idx] = (np.array(t, dtype=np.float64), np.array(q, dtype=np.float64))
        frames.append(rig.fk_frame(locals_))
    return frames


def sole_heights(rig, world, rest_ankle_pos, rest_rot, side):
    idx = rig.by_name[f'Ankle{side}']
    sign = 1.0 if side == 'R' else -1.0
    toes = [np.array([sign * 0.140, 0.010, -0.145]), np.array([sign * 0.135, 0.010, 0.115])]
    delta = world[idx][:3, :3] @ np.linalg.inv(rest_rot)
    origin = world[idx][:3, 3]
    return min(float((origin + delta @ (p - rest_ankle_pos))[1]) for p in toes)


def stance_runs(ankle_pos, times, planted_y, locomotion):
    """Runs of sample indices [a, b] (inclusive) judged planted, as in the checker."""
    ankle_y = ankle_pos[:, 1]
    n = len(ankle_y)
    if n < 2:
        return []
    dt = np.maximum(np.diff(times), 1e-9)
    vy = np.abs(np.diff(ankle_y)) / dt
    stance = (ankle_y[:-1] < planted_y) & (ankle_y[1:] < planted_y) & (vy < 0.35)
    if locomotion:
        vz = np.diff(ankle_pos[:, 2]) / dt
        stance &= vz > 0.05
    runs = []
    start = None
    for k in range(len(stance) + 1):
        active = k < len(stance) and bool(stance[k])
        if active and start is None:
            start = k
        elif not active and start is not None:
            runs.append((start, k))  # samples start..k inclusive planted
            start = None
    return [(a, b) for a, b in runs if b - a + 1 >= 3]


def run_weights(count, runs, ramp=3, full_inside=False):
    w = np.zeros(count)
    for a, b in runs:
        for i in range(count):
            if a <= i <= b:
                if full_inside:
                    w[i] = 1.0
                else:
                    edge = min(i - a, b - i)
                    w[i] = max(w[i], smoothstep(edge / max(ramp, 1)) if edge < ramp else 1.0)
            else:
                d = (a - i) if i < a else (i - b)
                if d <= ramp:
                    w[i] = max(w[i], smoothstep(1 - d / (ramp + 1)))
    return w


def solve_leg(rig, frames_i, side, target_ankle):
    """Returns corrected (hip, knee, ankle) local quats for one frame."""
    world, world_q = frames_i
    hip_name, knee_name, ankle_name = f'Hip{side}', f'Knee{side}', f'Ankle{side}'
    pelvis_name = 'Pelvis'
    H = rig.pos(world, hip_name)
    K = rig.pos(world, knee_name)
    A = rig.pos(world, ankle_name)
    L1 = float(np.linalg.norm(K - H))
    L2 = float(np.linalg.norm(A - K))
    axis = np.asarray(target_ankle, dtype=np.float64) - H
    d = float(np.linalg.norm(axis))
    if d < 1e-9 or L1 < 1e-9 or L2 < 1e-9:
        return None
    u = axis / d
    max_d = (L1 + L2) * 0.999
    if d > max_d:
        d = max_d
        axis = u * d
    a1 = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
    h = math.sqrt(max(L1 * L1 - a1 * a1, 0.0))
    pole_vec = (K - H) - u * float(np.dot(K - H, u))
    if np.linalg.norm(pole_vec) < 1e-6:
        pelvis_world = world[rig.by_name[pelvis_name]]
        fwd = pelvis_world[:3, 2]
        pole_vec = fwd - u * float(np.dot(fwd, u))
    if np.linalg.norm(pole_vec) < 1e-9:
        pole_vec = np.array([0.0, 0.0, -1.0]) - u * float(np.dot(u, [0.0, 0.0, -1.0]))
    pole = pole_vec / max(np.linalg.norm(pole_vec), 1e-12)
    knee_target = H + u * a1 + pole * h
    ankle_target = H + axis
    r1 = q_swing(K - H, knee_target - H)
    q_hip_w = qmul(r1, rig.quat(world_q, hip_name))
    k_after = H + (q_to_matrix(r1) @ (K - H))
    r2 = q_swing(A - k_after, ankle_target - k_after)
    q_knee_w = qmul(r2, qmul(r1, rig.quat(world_q, knee_name)))
    q_ankle_w = rig.quat(world_q, ankle_name)
    q_pelvis_w = rig.quat(world_q, pelvis_name)
    return (
        qmul(qinv(q_pelvis_w), q_hip_w),
        qmul(qinv(q_hip_w), q_knee_w),
        qmul(qinv(q_knee_w), q_ankle_w),
        q_hip_w, q_knee_w,
    )


def polish_clip(doc, binary, rig, name):
    clips = {c['name']: c for c in doc['animations']}
    clip = clips[name]
    periodic = name == LOOP_CLIP
    durations = []
    channel_data = []  # (node_idx, path, times, values)
    for ch in clip['channels']:
        sampler = clip['samplers'][ch['sampler']]
        assert sampler.get('interpolation', 'LINEAR') == 'LINEAR', f'{name}: expected LINEAR samplers'
        times = accessor_array(doc, binary, sampler['input']).ravel()
        values = accessor_array(doc, binary, sampler['output'])
        durations.append(float(times[-1]))
        channel_data.append((ch['target']['node'], ch['target']['path'], times, values))
    duration = durations[0]
    assert all(abs(d - duration) < 1e-9 for d in durations), f'{name}: sampler durations differ'
    assert float(channel_data[0][2][0]) == 0.0, f'{name}: first key is not at t=0'

    intervals = int(round(duration * FPS))
    new_times = np.linspace(0.0, duration, intervals + 1)
    count = len(new_times)

    # Per-node tracks at 60 fps.
    tracks = {}
    originals = {}
    for node_idx, path, times, values in channel_data:
        is_quat = path == 'rotation'
        resampled = resample_track(times, values, new_times, periodic, is_quat)
        resampled = smooth_track(resampled, periodic, is_quat)
        entry = tracks.setdefault(node_idx, {'t': None, 'r': None})
        entry['t' if path == 'translation' else 'r'] = resampled
        originals.setdefault(node_idx, {})[path] = (times, np.array(values, copy=True))

    rest_world, _ = rig.fk_frame({})
    rest_ankle = {s: rig.pos(rest_world, f'Ankle{s}') for s in ('L', 'R')}

    # --- ZombieWalk: gait-locked arm/elbow sway (world X pitch, integer
    # cycles per loop so the seam stays closed). ---
    if periodic:
        T = duration
        for frame_i, t in enumerate(new_times):
            phase = 4 * math.pi * t / T
            corrections = {
                'ArmR': 0.050 * math.sin(phase + 0.7),
                'ArmL': 0.050 * math.sin(phase + 0.7 + math.pi),
                'ElbowR': 0.028 * math.sin(phase + 0.7 - 0.6),
                'ElbowL': 0.028 * math.sin(phase + 0.7 + math.pi - 0.6),
            }
            parent_of = {'ArmR': 'Chest', 'ArmL': 'Chest', 'ElbowR': 'ArmR', 'ElbowL': 'ArmL'}
            for joint, angle in corrections.items():
                locals_now = {}
                for node_idx, entry in tracks.items():
                    locals_now[node_idx] = (
                        entry['t'][frame_i] if entry['t'] is not None else rig.rest_t[node_idx],
                        entry['r'][frame_i] if entry['r'] is not None else rig.rest_q[node_idx],
                    )
                world, world_q = rig.fk_frame(locals_now)
                r_world = q_from_axis_angle([1.0, 0.0, 0.0], angle)
                q_new_world = qmul(r_world, rig.quat(world_q, joint))
                q_parent_w = rig.quat(world_q, parent_of[joint])
                tracks[rig.by_name[joint]]['r'][frame_i] = qmul(qinv(q_parent_w), q_new_world)

    # --- Leg stance regularisation (ZombieWalk) / pinning (attacks). ---
    frames = fk_all(rig, tracks, count)
    ankle_pos = {s: np.array([rig.pos(w, f'Ankle{s}') for w, _ in frames]) for s in ('L', 'R')}
    if periodic:
        # Work on two concatenated unique cycles so stance runs crossing
        # the seam are fitted as one run; the second cycle's correction
        # (which is identical by periodicity) is applied.
        period = count - 1  # unique samples per loop; sample `period` == frame 0
        for side in ('L', 'R'):
            pos_cycle = ankle_pos[side][:period]
            pos2 = np.vstack([pos_cycle, pos_cycle])
            times2 = np.concatenate([new_times[:period], new_times[:period] + duration])
            planted_y = float(rest_ankle[side][1]) + 0.035
            runs = stance_runs(pos2, times2, planted_y, locomotion=True)
            target2 = pos2.copy()
            for a, b in runs:
                idx = np.arange(a, b + 1)
                for comp in (0, 2):
                    coef = np.polyfit(idx.astype(np.float64), pos2[idx, comp], 1)
                    target2[idx, comp] = np.polyval(coef, idx)
            weights2 = run_weights(len(pos2), runs, full_inside=True)
            targets = np.vstack([target2[period:], target2[period:period + 1]])
            weights = np.concatenate([weights2[period:], weights2[period:period + 1]])
            # Last frame duplicates frame 0 pose; keep weights consistent.
            weights[-1] = weights[0]
            targets[-1] = targets[0]
            hip_entry = tracks[rig.by_name[f'Hip{side}']]
            knee_entry = tracks[rig.by_name[f'Knee{side}']]
            ankle_entry = tracks[rig.by_name[f'Ankle{side}']]
            for i in range(count):
                if weights[i] <= 0:
                    continue
                dest = ankle_pos[side][i] + (targets[i] - ankle_pos[side][i]) * weights[i]
                solved = solve_leg(rig, frames[i], side, dest)
                if solved is None:
                    continue
                hip_entry['r'][i] = qslerp(hip_entry['r'][i], solved[0], weights[i])
                knee_entry['r'][i] = qslerp(knee_entry['r'][i], solved[1], weights[i])
                ankle_entry['r'][i] = qslerp(ankle_entry['r'][i], solved[2], weights[i])
    else:
        times = new_times
        for side in ('L', 'R'):
            planted_y = float(rest_ankle[side][1]) + 0.035
            runs = stance_runs(ankle_pos[side], times, planted_y, locomotion=False)
            if not runs:
                continue
            targets = ankle_pos[side].copy()
            for a, b in runs:
                med = np.median(ankle_pos[side][a:b + 1], axis=0)
                targets[a:b + 1, 0] = med[0]
                targets[a:b + 1, 2] = med[2]
            weights = run_weights(count, runs)
            hip_entry = tracks[rig.by_name[f'Hip{side}']]
            knee_entry = tracks[rig.by_name[f'Knee{side}']]
            ankle_entry = tracks[rig.by_name[f'Ankle{side}']]
            for i in range(count):
                if weights[i] <= 0:
                    continue
                dest = ankle_pos[side][i] + (targets[i] - ankle_pos[side][i]) * weights[i]
                solved = solve_leg(rig, frames[i], side, dest)
                if solved is None:
                    continue
                hip_entry['r'][i] = qslerp(hip_entry['r'][i], solved[0], weights[i])
                knee_entry['r'][i] = qslerp(knee_entry['r'][i], solved[1], weights[i])
                ankle_entry['r'][i] = qslerp(ankle_entry['r'][i], solved[2], weights[i])

    # --- Arm push-out (removes arm x torso penetration). ---
    # Stage A rotates the shoulder so the elbow joint itself clears the
    # torso capsule (rotating the elbow cannot move the elbow). Stage B
    # rotates the elbow so the forearm segment clears what remains.
    def _smooth_corrections(frame_corr):
        m = len(frame_corr)
        weights = (-2, -1, 0, 1, 2)
        wts = (1.0, 2.0, 3.0, 2.0, 1.0)
        smoothed = []
        for i in range(m):
            acc = np.zeros(4)
            ref = frame_corr[i]
            for off, wt in zip(weights, wts):
                k = (i + off) % m if periodic else max(0, min(m - 1, i + off))
                q = frame_corr[k]
                if float(np.dot(ref, q)) < 0:
                    q = -q
                acc += q * wt
            smoothed.append(qnorm(acc))
        if not periodic:
            for i in range(m):
                edge = min(i, m - 1 - i)
                if edge < 4:
                    smoothed[i] = qslerp(np.array([0.0, 0.0, 0.0, 1.0]), smoothed[i], smoothstep(edge / 4))
        return smoothed

    def _is_identity(q):
        return abs(q[3] - 1.0) < 1e-9 and float(np.linalg.norm(q[:3])) < 1e-9

    for _round in range(2):
        # ---- Stage A: shoulder swing clears the elbow point ----
        frames = fk_all(rig, tracks, count)
        shoulder_corr = {}
        for side in ('L', 'R'):
            frame_corr = []
            for i in range(count):
                world, _wq = frames[i]
                shoulder = rig.pos(world, f'Arm{side}')
                elbow = rig.pos(world, f'Elbow{side}')
                best = None
                for seg_a, seg_b in TORSO_SEGMENTS:
                    t_sum = (RADII[seg_a] + RADII[seg_b]) / 2.0 + RADII[f'Elbow{side}']
                    pa, pb = rig.pos(world, seg_a), rig.pos(world, seg_b)
                    c1, c2, dist = segment_closest(elbow, elbow, pa, pb)
                    depth = t_sum - dist
                    if best is None or depth > best[0]:
                        best = (depth, c2, dist)
                depth, c2, dist = best
                need = depth - 0.02
                if need <= 0 or dist < 1e-9:
                    frame_corr.append(np.array([0.0, 0.0, 0.0, 1.0]))
                    continue
                radial = (elbow - c2) / dist
                desired_elbow = elbow + radial * need * 1.1
                frame_corr.append(q_swing(elbow - shoulder, desired_elbow - shoulder))
            shoulder_corr[side] = _smooth_corrections(frame_corr)
        for side in ('L', 'R'):
            arm_entry = tracks[rig.by_name[f'Arm{side}']]
            elbow_entry = tracks[rig.by_name[f'Elbow{side}']]
            for i in range(count):
                corr = shoulder_corr[side][i]
                if _is_identity(corr):
                    continue
                world, world_q = frames[i]
                q_arm_new_w = qmul(corr, rig.quat(world_q, f'Arm{side}'))
                q_chest_w = rig.quat(world_q, 'Chest')
                q_elbow_w = rig.quat(world_q, f'Elbow{side}')
                arm_entry['r'][i] = qmul(qinv(q_chest_w), q_arm_new_w)
                elbow_entry['r'][i] = qmul(qinv(q_arm_new_w), q_elbow_w)

        # ---- Stage B: elbow swing clears the forearm segment ----
        frames = fk_all(rig, tracks, count)
        elbow_corr = {}
        for side in ('L', 'R'):
            forearm_r = (RADII[f'Elbow{side}'] + RADII[f'Hand{side}']) / 2.0
            frame_corr = []
            for i in range(count):
                world, _wq = frames[i]
                elbow = rig.pos(world, f'Elbow{side}')
                hand = rig.pos(world, f'Hand{side}')
                fdir = hand - elbow
                flen = max(float(np.linalg.norm(fdir)), 1e-9)
                fdir = fdir / flen
                best = None
                for seg_a, seg_b in TORSO_SEGMENTS:
                    t_sum = (RADII[seg_a] + RADII[seg_b]) / 2.0 + forearm_r
                    c1, c2, dist = segment_closest(
                        elbow, hand, rig.pos(world, seg_a), rig.pos(world, seg_b))
                    depth = t_sum - dist
                    if best is None or depth > best[0]:
                        best = (depth, c1, c2, t_sum)
                depth, c1, c2, t_sum = best
                need = depth - 0.02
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
                desired = fdir + radial * (need * 1.15 / lc)
                frame_corr.append(q_swing(fdir, desired))
            elbow_corr[side] = _smooth_corrections(frame_corr)
        for side in ('L', 'R'):
            elbow_entry = tracks[rig.by_name[f'Elbow{side}']]
            hand_entry = tracks[rig.by_name[f'Hand{side}']]
            for i in range(count):
                corr = elbow_corr[side][i]
                if _is_identity(corr):
                    continue
                world, world_q = frames[i]
                q_elbow_new_w = qmul(corr, rig.quat(world_q, f'Elbow{side}'))
                q_arm_w = rig.quat(world_q, f'Arm{side}')
                q_hand_w = rig.quat(world_q, f'Hand{side}')
                elbow_entry['r'][i] = qmul(qinv(q_arm_w), q_elbow_new_w)
                hand_entry['r'][i] = qmul(qinv(q_elbow_new_w), q_hand_w)

    # --- Elbow hyperextension clamp (near-straight lockout overshoot). ---
    # Same filtered definition as tools/check_motion_quality.py: only
    # poses within 35 degrees of straight can be hyperextended; deep-bend
    # windups with rotated shoulders are legitimate flexion. Overshoot
    # beyond 2 degrees is rotated back about the bend axis.
    frames = fk_all(rig, tracks, count)
    for side in ('L', 'R'):
        corr_angles = []
        axes = []
        for i in range(count):
            world, _wq = frames[i]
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
            side_val = -float(np.dot(offset, chest_fwd))  # flexion positive
            signed_deg = math.degrees(math.asin(max(-1.0, min(1.0, side_val / min(la, lb)))))
            axis = np.cross(va / la, vb / lb)
            axis_len = float(np.linalg.norm(axis))
            if deviation_deg <= 35.0 and signed_deg < -2.0 and axis_len > 1e-6:
                corr_angles.append(min(math.radians(-signed_deg - 2.0), 0.5))
                axes.append(axis / axis_len)
            else:
                corr_angles.append(0.0)
                axes.append(axis / axis_len if axis_len > 1e-6 else np.array([1.0, 0.0, 0.0]))
        # Smooth the correction magnitudes (window 5) so lockout frames do
        # not pop against their neighbours.
        smoothed = []
        for i in range(count):
            vals = []
            for off in (-2, -1, 0, 1, 2):
                k = (i + off) % count if periodic else max(0, min(count - 1, i + off))
                vals.append(corr_angles[k])
            smoothed.append(float(np.mean(vals)))
        if not periodic:
            for i in range(count):
                edge = min(i, count - 1 - i)
                if edge < 4:
                    smoothed[i] *= smoothstep(edge / 4)
        elbow_entry = tracks[rig.by_name[f'Elbow{side}']]
        hand_entry = tracks[rig.by_name[f'Hand{side}']]
        for i in range(count):
            if smoothed[i] <= 0:
                continue
            world, world_q = frames[i]
            # Rotating the forearm about cross(upper, fore) by -angle
            # moves it back toward the upper-arm line (reduces overshoot).
            corr_q = q_from_axis_angle(axes[i], -smoothed[i])
            q_elbow_new_w = qmul(corr_q, rig.quat(world_q, f'Elbow{side}'))
            q_arm_w = rig.quat(world_q, f'Arm{side}')
            q_hand_w = rig.quat(world_q, f'Hand{side}')
            elbow_entry['r'][i] = qmul(qinv(q_arm_w), q_elbow_new_w)
            hand_entry['r'][i] = qmul(qinv(q_elbow_new_w), q_hand_w)

    # --- Pin endpoints / loop closure exactly. ---
    for node_idx, entry in tracks.items():
        if entry['r'] is not None:
            entry['r'] = align_quat_signs(entry['r'])
    if periodic:
        for node_idx, entry in tracks.items():
            if entry['t'] is not None:
                entry['t'][-1] = entry['t'][0]
            if entry['r'] is not None:
                entry['r'][-1] = entry['r'][0]
    else:
        for node_idx, path_map in originals.items():
            entry = tracks[node_idx]
            if 'rotation' in path_map:
                _t, orig_vals = path_map['rotation']
                entry['r'][0] = qnorm(orig_vals[0])
                entry['r'][-1] = qnorm(orig_vals[-1])
            if 'translation' in path_map:
                _t, orig_vals = path_map['translation']
                entry['t'][0] = orig_vals[0]
                entry['t'][-1] = orig_vals[-1]
        for node_idx, entry in tracks.items():
            if entry['r'] is not None:
                entry['r'] = align_quat_signs(entry['r'])

    return new_times, tracks, duration


# --------------------------------------------------------------------------
# GLB surgery
# --------------------------------------------------------------------------
def accessor_usage(doc):
    usage = {}
    def add(i):
        usage[i] = usage.get(i, 0) + 1
    for clip in doc.get('animations', []):
        for sampler in clip['samplers']:
            add(sampler['input'])
            add(sampler['output'])
    for mesh in doc.get('meshes', []):
        for prim in mesh.get('primitives', []):
            for idx in prim.get('attributes', {}).values():
                add(idx)
            if 'indices' in prim:
                add(prim['indices'])
    for skin in doc.get('skins', []):
        if 'inverseBindMatrices' in skin:
            add(skin['inverseBindMatrices'])
    return usage


def rebuild(doc, binary, polished):
    """polished: {clip_name: (times, {node_idx: entry}, channels_template)}"""
    doc = json.loads(json.dumps(doc))  # deep copy
    usage = accessor_usage(doc)
    target_accessors = set()
    for clip in doc['animations']:
        if clip['name'] in TARGET_CLIPS:
            for sampler in clip['samplers']:
                target_accessors.add(sampler['input'])
                target_accessors.add(sampler['output'])

    # Build new binary payloads for polished tracks.
    new_payloads = []  # (bytes, accessor_template_fields) in append order
    new_clip_samplers = {}
    for name in TARGET_CLIPS:
        times, tracks, channels_template = polished[name]
        input_bytes = np.asarray(times, dtype=np.float64).astype('<f4').tobytes()
        input_acc = {'componentType': 5126, 'count': len(times),
                     'max': [float(times[-1])], 'min': [0], 'type': 'SCALAR'}
        input_slot = len(new_payloads)
        new_payloads.append((input_bytes, input_acc))
        samplers = []
        for node_idx, path in channels_template:
            entry = tracks[node_idx]
            values = entry['t'] if path == 'translation' else entry['r']
            values32 = np.asarray(values, dtype=np.float64).astype('<f4')
            acc_type = 'VEC3' if path == 'translation' else 'VEC4'
            acc = {'componentType': 5126, 'count': len(values32), 'type': acc_type}
            slot = len(new_payloads)
            new_payloads.append((values32.tobytes(), acc))
            samplers.append({'input_slot': input_slot, 'output_slot': slot,
                             'interpolation': 'LINEAR'})
        new_clip_samplers[name] = samplers

    # Repoint target clips temporarily so usage reflects the new state;
    # actual accessor indices are assigned after compaction below.
    # First: which old accessors survive? Those still used by non-target
    # clips / meshes / skins after target repointing.
    usage_after = {}
    def add_after(i):
        usage_after[i] = usage_after.get(i, 0) + 1
    for clip in doc['animations']:
        if clip['name'] in TARGET_CLIPS:
            continue
        for sampler in clip['samplers']:
            add_after(sampler['input'])
            add_after(sampler['output'])
    for mesh in doc.get('meshes', []):
        for prim in mesh.get('primitives', []):
            for idx in prim.get('attributes', {}).values():
                add_after(idx)
            if 'indices' in prim:
                add_after(prim['indices'])
    for skin in doc.get('skins', []):
        if 'inverseBindMatrices' in skin:
            add_after(skin['inverseBindMatrices'])

    kept_accessors = [i for i in range(len(doc['accessors'])) if usage_after.get(i, 0) > 0]
    acc_map = {old: new for new, old in enumerate(kept_accessors)}
    kept_bvs = []
    bv_used = set()
    for old in kept_accessors:
        bv_used.add(doc['accessors'][old]['bufferView'])
    for image in doc.get('images', []):
        if 'bufferView' in image:
            bv_used.add(image['bufferView'])
    kept_bvs = [i for i in range(len(doc['bufferViews'])) if i in bv_used]
    bv_map = {old: new for new, old in enumerate(kept_bvs)}

    new_binary = bytearray()
    new_views = []
    for old in kept_bvs:
        view = doc['bufferViews'][old]
        start = view.get('byteOffset', 0)
        payload = bytes(binary[start:start + view['byteLength']])
        while len(new_binary) % 4:
            new_binary.append(0)
        new_view = dict(view)
        new_view['byteOffset'] = len(new_binary)
        new_views.append(new_view)
        new_binary.extend(payload)
    # New bufferViews for polished payloads.
    payload_bv = []
    for payload, _acc in new_payloads:
        while len(new_binary) % 4:
            new_binary.append(0)
        payload_bv.append(len(new_views))
        new_views.append({'buffer': 0, 'byteLength': len(payload), 'byteOffset': len(new_binary)})
        new_binary.extend(payload)
    while len(new_binary) % 4:
        new_binary.append(0)

    base_acc = len(kept_accessors)
    slot_to_accessor = {}
    new_accessors = []
    for slot, (_payload, acc_template) in enumerate(new_payloads):
        acc = dict(acc_template)
        acc['bufferView'] = payload_bv[slot]
        slot_to_accessor[slot] = base_acc + len(new_accessors)
        new_accessors.append(acc)

    old_accessors = doc['accessors']
    rebuilt_accessors = []
    for old in kept_accessors:
        acc = dict(old_accessors[old])
        acc['bufferView'] = bv_map[acc['bufferView']]
        rebuilt_accessors.append(acc)
    rebuilt_accessors.extend(new_accessors)

    # Remap kept references.
    for image in doc.get('images', []):
        if 'bufferView' in image:
            image['bufferView'] = bv_map[image['bufferView']]
    for mesh in doc.get('meshes', []):
        for prim in mesh.get('primitives', []):
            prim['attributes'] = {k: acc_map[v] for k, v in prim.get('attributes', {}).items()}
            if 'indices' in prim:
                prim['indices'] = acc_map[prim['indices']]
    for skin in doc.get('skins', []):
        if 'inverseBindMatrices' in skin:
            skin['inverseBindMatrices'] = acc_map[skin['inverseBindMatrices']]
    for clip in doc['animations']:
        if clip['name'] in TARGET_CLIPS:
            clip['samplers'] = [
                {'input': slot_to_accessor[s['input_slot']],
                 'interpolation': s['interpolation'],
                 'output': slot_to_accessor[s['output_slot']]}
                for s in new_clip_samplers[clip['name']]
            ]
        else:
            for sampler in clip['samplers']:
                sampler['input'] = acc_map[sampler['input']]
                sampler['output'] = acc_map[sampler['output']]
    doc['accessors'] = rebuilt_accessors
    doc['bufferViews'] = new_views
    return doc, new_binary


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--glb', type=Path, default=DEFAULT_GLB, help='input GLB')
    parser.add_argument('--output', type=Path, default=None,
                        help='output GLB (default: overwrite --glb)')
    args = parser.parse_args(argv)
    source = args.glb.resolve()
    output = (args.output or args.glb).resolve()

    doc, binary = read_glb(source)
    rig = Rig(doc)
    clip_names = [c['name'] for c in doc['animations']]
    for name in TARGET_CLIPS:
        if name not in clip_names:
            raise SystemExit(f'target clip missing: {name}')
    protected = [n for n in clip_names if n not in TARGET_CLIPS]
    hash_before = animation_hash(doc, binary, protected)
    size_before = source.stat().st_size
    nodes_before = json.loads(json.dumps(doc['nodes']))

    polished = {}
    for name in TARGET_CLIPS:
        clip = next(c for c in doc['animations'] if c['name'] == name)
        template = [(ch['target']['node'], ch['target']['path']) for ch in clip['channels']]
        if len(template) != 17:
            raise SystemExit(f'{name}: expected 17 channels, got {len(template)}')
        times, tracks, duration = polish_clip(doc, binary, rig, name)
        polished[name] = (times, tracks, template)
        print(f'{name}: {duration:.6f}s -> {len(times)} keys @60fps')

    new_doc, new_binary = rebuild(doc, binary, polished)
    if new_doc['nodes'] != nodes_before:
        raise SystemExit('node layout changed; aborting')
    if [c['name'] for c in new_doc['animations']] != clip_names:
        raise SystemExit('clip list changed; aborting')
    hash_after = animation_hash(new_doc, new_binary, protected)
    if hash_after != hash_before:
        raise SystemExit(f'protected clip data changed!\nbefore {hash_before}\nafter  {hash_after}')
    if output == source:
        with TemporaryDirectory(dir=output.parent) as tmp:
            staged = Path(tmp) / 'survivor-polished.glb'
            write_glb(staged, new_doc, new_binary)
            staged.replace(output)
    else:
        write_glb(output, new_doc, new_binary)
    size_after = output.stat().st_size
    print(f'protected animation hash unchanged: {hash_after}')
    print(f'{output}: {size_before} -> {size_after} bytes ({size_after - size_before:+d})')
    print(f'clips: {len(new_doc["animations"])} (unchanged)')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
