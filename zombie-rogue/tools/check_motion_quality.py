"""Offline motion-quality checker for survivor.glb (no Blender required).

Reads the GLB directly, evaluates every animation clip with forward
kinematics (FK) and numerically inspects:

  * joint range of motion   - knee/elbow hyperextension, extreme
                              shoulder/hip/torso deviation from rest
  * self penetration        - simplified capsule test between non-adjacent
                              bones (forearm x torso, thigh x thigh, ...)
  * loop continuity         - first/last pose gap and seam velocity kink
                              for looping clips (Walk, Run, ZombieWalk, ...)
  * grounding / foot skate  - sole height and stance-phase horizontal
                              foot speed for locomotion clips
  * smoothness              - key density (fps) and joint jerk at 60 Hz

Grapple/stealth clips deliberately bring hands and bodies into contact, so
their penetration and torso-deviation numbers describe intentional contact
rather than defects; the hard thresholds are meaningful for locomotion and
strike clips. Requires only the Python standard library and numpy.

Usage:
    python zombie-rogue/tools/check_motion_quality.py [--glb PATH]
        [--clip NAME ...] [--json PATH] [--samples N]

Exit code 0 when no clip has an error-level issue, 1 otherwise
(use --no-fail to always exit 0, e.g. for before/after comparisons).
"""
import argparse
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
DEFAULT_GLB = HERE.parent / 'assets' / 'models' / 'survivor.glb'

LOOP_CLIPS = {
    'Idle', 'Walk', 'Run', 'Crouch', 'Prone', 'GunAim', 'GunAimMove',
    'ZombieWalk', 'PainHold', 'RifleAim', 'RifleAimMove',
    'BanditRifleAim', 'BanditRifleAimMove',
    'SneakIdle_0', 'SneakMove_0', 'SneakIdle_1', 'SneakMove_1',
    'SneakIdle_2', 'SneakMove_2',
}
LOCOMOTION_CLIPS = {
    'Walk', 'Run', 'Crouch', 'ZombieWalk', 'GunAimMove', 'RifleAimMove',
    'BanditRifleAimMove', 'SneakMove_0', 'SneakMove_1', 'SneakMove_2',
}
JOINTS_LOOP = ['Pelvis', 'Chest', 'Head', 'HandL', 'HandR', 'AnkleL', 'AnkleR', 'ElbowL', 'ElbowR']

# Capsule radii (metres) for the simplified self-penetration test.
RADII = {
    'Pelvis': 0.150, 'Spine': 0.155, 'Chest': 0.160, 'Head': 0.110,
    'ArmR': 0.060, 'ElbowR': 0.050, 'HandR': 0.040,
    'ArmL': 0.060, 'ElbowL': 0.050, 'HandL': 0.040,
    'HipR': 0.085, 'KneeR': 0.060, 'AnkleR': 0.045,
    'HipL': 0.085, 'KneeL': 0.060, 'AnkleL': 0.045,
}
# Bone segments as (start joint, end joint) capsule axes.
SEGMENTS = [
    ('Pelvis', 'Spine'), ('Spine', 'Chest'),
    ('ArmR', 'ElbowR'), ('ElbowR', 'HandR'),
    ('ArmL', 'ElbowL'), ('ElbowL', 'HandL'),
    ('HipR', 'KneeR'), ('KneeR', 'AnkleR'),
    ('HipL', 'KneeL'), ('KneeL', 'AnkleL'),
]
# Non-adjacent segment pairs to test (indices into SEGMENTS are resolved by
# name below). Adjacent segments (shared joint) are skipped automatically.
PENETRATION_PAIRS = [
    (('ElbowR', 'HandR'), ('Pelvis', 'Spine')),
    (('ElbowR', 'HandR'), ('Spine', 'Chest')),
    (('ElbowL', 'HandL'), ('Pelvis', 'Spine')),
    (('ElbowL', 'HandL'), ('Spine', 'Chest')),
    (('ElbowR', 'HandR'), ('ElbowL', 'HandL')),
    (('ArmR', 'ElbowR'), ('ArmL', 'ElbowL')),
    (('HipR', 'KneeR'), ('HipL', 'KneeL')),
    (('KneeR', 'AnkleR'), ('KneeL', 'AnkleL')),
    (('HipR', 'KneeR'), ('KneeL', 'AnkleL')),
    (('HipL', 'KneeL'), ('KneeR', 'AnkleR')),
    (('ElbowR', 'HandR'), ('HipR', 'KneeR')),
    (('ElbowR', 'HandR'), ('HipL', 'KneeL')),
    (('ElbowL', 'HandL'), ('HipR', 'KneeR')),
    (('ElbowL', 'HandL'), ('HipL', 'KneeL')),
    (('ElbowR', 'HandR'), ('KneeR', 'AnkleR')),
    (('ElbowL', 'HandL'), ('KneeL', 'AnkleL')),
]

# Error / warning thresholds.
TH = {
    'hyperext_error_deg': 5.0,
    'hyperext_warn_deg': 2.0,
    'penetration_error_m': 0.060,
    'penetration_warn_m': 0.030,
    'loop_gap_error_m': 0.020,
    'loop_gap_warn_m': 0.005,
    'sole_sink_error_m': -0.030,
    'sole_sink_warn_m': -0.015,
    'skate_error_mps': 0.80,
    'skate_warn_mps': 0.40,
    'extreme_deviation_deg': 165.0,
    'torso_deviation_deg': 80.0,
}

_COMPONENTS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
_DTYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16,
           5125: np.uint32, 5126: np.float32}


# --------------------------------------------------------------------------
# GLB loading
# --------------------------------------------------------------------------
class Glb:
    def __init__(self, path):
        data = Path(path).read_bytes()
        if data[:4] != b'glTF':
            raise SystemExit(f'{path}: not a GLB file')
        json_len = struct.unpack_from('<I', data, 12)[0]
        self.doc = json.loads(data[20:20 + json_len].decode('utf-8'))
        bin_off = 20 + json_len
        bin_len = struct.unpack_from('<I', data, bin_off)[0]
        self.bin = data[bin_off + 8:bin_off + 8 + bin_len]
        self.nodes = self.doc.get('nodes', [])
        self.by_name = {n.get('name'): i for i, n in enumerate(self.nodes)}
        self.parent = {}
        for i, node in enumerate(self.nodes):
            for child in node.get('children', []):
                self.parent[child] = i
        self.clips = {c['name']: c for c in self.doc.get('animations', [])}
        self._accessor_cache = {}

    def accessor(self, index):
        if index in self._accessor_cache:
            return self._accessor_cache[index]
        acc = self.doc['accessors'][index]
        view = self.doc['bufferViews'][acc['bufferView']]
        comp = _COMPONENTS[acc['type']]
        dtype = _DTYPES[acc['componentType']]
        start = view.get('byteOffset', 0) + acc.get('byteOffset', 0)
        count = acc['count']
        stride = view.get('byteStride', comp * np.dtype(dtype).itemsize)
        raw = np.frombuffer(self.bin, dtype=np.uint8, count=stride * count, offset=start)
        if stride == comp * np.dtype(dtype).itemsize:
            arr = raw.view(dtype).reshape(count, comp).astype(np.float64) \
                if dtype == np.float32 else raw.view(dtype).reshape(count, comp).copy()
        else:
            arr = np.empty((count, comp), dtype=np.float64 if dtype == np.float32 else dtype)
            row = raw.reshape(count, stride)
            arr = row[:, :comp * np.dtype(dtype).itemsize].copy().view(dtype).reshape(count, comp)
            if dtype == np.float32:
                arr = arr.astype(np.float64)
        self._accessor_cache[index] = arr
        return arr

    def clip_duration(self, clip):
        return max(float(self.accessor(s['input']).max()) for s in clip['samplers'])

    def key_fps(self, clip):
        """Median authored key rate across samplers (keys per second)."""
        rates = []
        for s in clip['samplers']:
            times = self.accessor(s['input']).ravel()
            if len(times) > 1:
                dt = np.diff(times)
                dt = dt[dt > 0]
                if len(dt):
                    rates.append(1.0 / float(np.median(dt)))
        return float(np.median(rates)) if rates else 0.0


# --------------------------------------------------------------------------
# Quaternion / matrix helpers (glTF order xyzw)
# --------------------------------------------------------------------------
def quat_normalize(q):
    q = np.asarray(q, dtype=np.float64)
    n = np.linalg.norm(q)
    return q / n if n > 1e-12 else np.array([0.0, 0.0, 0.0, 1.0])


def quat_slerp(a, b, u):
    a = quat_normalize(a)
    b = quat_normalize(b)
    dot = float(np.dot(a, b))
    if dot < 0.0:
        b = -b
        dot = -dot
    if dot > 0.9995:
        return quat_normalize(a + (b - a) * u)
    theta = math.acos(max(-1.0, min(1.0, dot)))
    sin_theta = math.sin(theta)
    wa = math.sin((1.0 - u) * theta) / sin_theta
    wb = math.sin(u * theta) / sin_theta
    return wa * a + wb * b


def quat_angle_deg(a, b):
    dot = abs(float(np.dot(quat_normalize(a), quat_normalize(b))))
    return math.degrees(2.0 * math.acos(max(-1.0, min(1.0, dot))))


def quat_matrix(q):
    x, y, z, w = quat_normalize(q)
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def compose(t, q, s):
    m = np.eye(4)
    m[:3, :3] = quat_matrix(q) * np.asarray(s, dtype=np.float64)
    m[:3, 3] = t
    return m


def sample_sampler(glb, sampler, values, t):
    """values: (keys, comps) array for one sampler output."""
    times = glb.accessor(sampler['input']).ravel()
    interp = sampler.get('interpolation', 'LINEAR')
    if t <= times[0]:
        if interp == 'CUBICSPLINE':
            return values[1].copy()
        return values[0].copy()
    if t >= times[-1]:
        if interp == 'CUBICSPLINE':
            return values[-2].copy()
        return values[-1].copy()
    i = int(np.searchsorted(times, t, side='right')) - 1
    i = max(0, min(i, len(times) - 2))
    t0, t1 = float(times[i]), float(times[i + 1])
    u = 0.0 if t1 <= t0 else (t - t0) / (t1 - t0)
    if interp == 'STEP':
        return values[i].copy()
    if interp == 'CUBICSPLINE':
        # keys layout: [in-tangent, value, out-tangent] per key
        p0, m0 = values[3 * i + 1], values[3 * i + 2] * (t1 - t0)
        p1, m1 = values[3 * (i + 1) + 1], values[3 * (i + 1)] * (t1 - t0)
        u2, u3 = u * u, u * u * u
        return ((2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0
                + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1)
    return values[i] * (1.0 - u) + values[i + 1] * u


def sample_quat(glb, sampler, values, t):
    times = glb.accessor(sampler['input']).ravel()
    interp = sampler.get('interpolation', 'LINEAR')
    if t <= times[0]:
        return quat_normalize(values[1] if interp == 'CUBICSPLINE' else values[0])
    if t >= times[-1]:
        return quat_normalize(values[-2] if interp == 'CUBICSPLINE' else values[-1])
    i = int(np.searchsorted(times, t, side='right')) - 1
    i = max(0, min(i, len(times) - 2))
    t0, t1 = float(times[i]), float(times[i + 1])
    u = 0.0 if t1 <= t0 else (t - t0) / (t1 - t0)
    if interp == 'STEP':
        return quat_normalize(values[i])
    if interp == 'CUBICSPLINE':
        v = sample_sampler(glb, sampler, values, t)
        return quat_normalize(v)
    return quat_slerp(values[i], values[i + 1], u)


# --------------------------------------------------------------------------
# Forward kinematics
# --------------------------------------------------------------------------
class Rig:
    def __init__(self, glb):
        self.glb = glb
        self.rest_local = []
        for node in glb.nodes:
            if 'matrix' in node:
                m = np.array(node['matrix'], dtype=np.float64).reshape(4, 4).T
                self.rest_local.append((m[:3, 3].copy(), None, None, m))
            else:
                self.rest_local.append((
                    np.array(node.get('translation', [0, 0, 0]), dtype=np.float64),
                    np.array(node.get('rotation', [0, 0, 0, 1]), dtype=np.float64),
                    np.array(node.get('scale', [1, 1, 1]), dtype=np.float64),
                    None,
                ))
        # world-space topological order (parents first)
        self.order = []
        visited = set()

        def visit(i):
            if i in visited:
                return
            visited.add(i)
            p = glb.parent.get(i)
            if p is not None:
                visit(p)
            self.order.append(i)

        for i in range(len(glb.nodes)):
            visit(i)
        self._rest_world = self.world_matrices(None, 0.0)

    def world_matrices(self, clip, t):
        glb = self.glb
        animated = {}
        if clip is not None:
            for ch in clip['channels']:
                animated.setdefault(ch['target']['node'], []).append(ch)
        world = [None] * len(glb.nodes)
        for i in self.order:
            trans, rot, scale, mat = self.rest_local[i]
            if mat is not None and i not in animated:
                local = mat
            else:
                tt = np.zeros(3) if trans is None else trans
                qq = np.array([0, 0, 0, 1], dtype=np.float64) if rot is None else rot
                ss = np.ones(3) if scale is None else scale
                if mat is not None:
                    tt, qq, ss = mat[:3, 3].copy(), np.array([0, 0, 0, 1], dtype=np.float64), np.ones(3)
                for ch in animated.get(i, []):
                    sampler = clip['samplers'][ch['sampler']]
                    vals = glb.accessor(sampler['output'])
                    path = ch['target']['path']
                    if path == 'translation':
                        tt = sample_sampler(glb, sampler, vals, t)
                    elif path == 'rotation':
                        qq = sample_quat(glb, sampler, vals, t)
                    elif path == 'scale':
                        ss = sample_sampler(glb, sampler, vals, t)
                local = compose(tt, qq, ss)
            p = glb.parent.get(i)
            world[i] = local if p is None else world[p] @ local
        return world

    def rest_world(self):
        return self._rest_world

    def joint_pos(self, world, name):
        idx = self.glb.by_name.get(name)
        return None if idx is None else world[idx][:3, 3].copy()


def segment_distance(p1, p2, p3, p4):
    """Closest distance between segments p1p2 and p3p4 (Ericson)."""
    d1, d2, r = p2 - p1, p4 - p3, p1 - p3
    a = float(np.dot(d1, d1))
    e = float(np.dot(d2, d2))
    f = float(np.dot(d2, r))
    eps = 1e-12
    if a <= eps and e <= eps:
        return float(np.linalg.norm(r))
    if a <= eps:
        s = 0.0
        tt = max(0.0, min(1.0, f / e)) if e > eps else 0.0
    else:
        c = float(np.dot(d1, r))
        if e <= eps:
            tt = 0.0
            s = max(0.0, min(1.0, -c / a))
        else:
            b = float(np.dot(d1, d2))
            denom = a * e - b * b
            s = max(0.0, min(1.0, (b * f - c * e) / denom)) if denom > eps else 0.0
            tt = (b * s + f) / e
            if tt < 0.0:
                tt = 0.0
                s = max(0.0, min(1.0, -c / a))
            elif tt > 1.0:
                tt = 1.0
                s = max(0.0, min(1.0, (b - c) / a))
    c1 = p1 + d1 * s
    c2 = p3 + d2 * tt
    return float(np.linalg.norm(c1 - c2))


def angle_between(a, b):
    na, nb = np.linalg.norm(a), np.linalg.norm(b)
    if na < 1e-12 or nb < 1e-12:
        return 0.0
    cos = max(-1.0, min(1.0, float(np.dot(a, b)) / (na * nb)))
    return math.degrees(math.acos(cos))


# --------------------------------------------------------------------------
# Per-clip analysis
# --------------------------------------------------------------------------
def analyze_clip(glb, rig, name, samples_target=60):
    clip = glb.clips[name]
    duration = glb.clip_duration(clip)
    # NaN / degenerate quaternion scan over authored data.
    nan_count = 0
    bad_quat = 0
    for ch in clip['channels']:
        vals = glb.accessor(clip['samplers'][ch['sampler']]['output'])
        nan_count += int(np.isnan(vals).sum())
        if ch['target']['path'] == 'rotation':
            norms = np.linalg.norm(vals, axis=1)
            bad_quat += int((norms < 0.5).sum())
    n = max(9, min(361, int(round(duration * samples_target)) + 1))
    times = np.linspace(0.0, duration, n)
    joint_names = [n_ for n_ in RADII if n_ in glb.by_name]
    tracks = {j: [] for j in joint_names}
    worlds = []
    for t in times:
        w = rig.world_matrices(clip, float(t))
        worlds.append(w)
        for j in joint_names:
            tracks[j].append(rig.joint_pos(w, j))
    for j in tracks:
        tracks[j] = np.array(tracks[j])

    rest = rig.rest_world()
    rest_pos = {j: rig.joint_pos(rest, j) for j in joint_names}

    # --- range of motion / hyperextension ---
    def interior(a_name, mid_name, b_name):
        a = tracks[a_name] - tracks[mid_name]
        b = tracks[b_name] - tracks[mid_name]
        cos = np.einsum('ij,ij->i', a, b) / \
            np.maximum(1e-12, np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1))
        return np.degrees(np.arccos(np.clip(cos, -1.0, 1.0)))

    rom = {}
    hyperext = {}
    def signed_flexion(a_name, mid_name, b_name, parent_name, flex_when_positive):
        """Signed bend from the A-C line via the parent frame's forward
        side (positive = anatomical flexion), plus the geometric
        deviation from straight. Hyperextension is only counted near
        straight (deviation <= 35 degrees): deep-bend windup poses with
        rotated shoulders legitimately put the joint point on the other
        side of the A-C line and are not reverse bends."""
        a = tracks[a_name]
        m = tracks[mid_name]
        b = tracks[b_name]
        va, vb = a - m, b - m
        cos = np.einsum('ij,ij->i', va, vb) / \
            np.maximum(1e-12, np.linalg.norm(va, axis=1) * np.linalg.norm(vb, axis=1))
        deviation = 180.0 - np.degrees(np.arccos(np.clip(cos, -1.0, 1.0)))
        axis = b - a
        denom = np.maximum(np.einsum('ij,ij->i', axis, axis), 1e-12)
        t = np.clip(np.einsum('ij,ij->i', m - a, axis) / denom, 0.0, 1.0)
        proj = a + axis * t[:, None]
        offset = m - proj
        parent_idx = glb.by_name[parent_name]
        forward = -np.array([w[parent_idx][:3, 2] for w in worlds])
        side = np.einsum('ij,ij->i', offset, forward)
        if not flex_when_positive:
            side = -side
        seg = np.minimum(np.linalg.norm(va, axis=1), np.linalg.norm(vb, axis=1))
        seg = np.maximum(seg, 1e-9)
        signed = np.degrees(np.arcsin(np.clip(side / seg, -1.0, 1.0)))
        return signed, deviation

    for side in ('R', 'L'):
        knee_signed, knee_dev = signed_flexion(f'Hip{side}', f'Knee{side}', f'Ankle{side}', 'Pelvis', True)
        near = knee_signed[knee_dev <= 35.0]
        hyperext[f'Knee{side}'] = float(max(0.0, -near.min())) if len(near) else 0.0
        rom[f'Knee{side}_flexion_max_deg'] = float(knee_dev.max()) if len(knee_dev) else 0.0
        elbow_signed, elbow_dev = signed_flexion(f'Arm{side}', f'Elbow{side}', f'Hand{side}', 'Chest', False)
        near = elbow_signed[elbow_dev <= 35.0]
        hyperext[f'Elbow{side}'] = float(max(0.0, -near.min())) if len(near) else 0.0
        rom[f'Elbow{side}_flexion_max_deg'] = float(elbow_dev.max()) if len(elbow_dev) else 0.0

    # Extreme deviation of limb swing direction from rest (in parent space
    # approximated with world directions; reported as a range, flagged only
    # for near-full reversal).
    deviation = {}
    for limb, (a_name, b_name) in {
        'ArmR_swing': ('ArmR', 'ElbowR'), 'ArmL_swing': ('ArmL', 'ElbowL'),
        'HipR_swing': ('HipR', 'KneeR'), 'HipL_swing': ('HipL', 'KneeL'),
    }.items():
        rest_dir = rest_pos[b_name] - rest_pos[a_name]
        dirs = tracks[b_name] - tracks[a_name]
        angs = [angle_between(d, rest_dir) for d in dirs]
        deviation[limb] = float(max(angs)) if angs else 0.0
    torso_dev = 0.0
    for j in ('Spine', 'Chest'):
        if j in glb.by_name:
            idx = glb.by_name[j]
            rest_q = None
            for w in (worlds[0],):
                pass
            # deviation of world up-vector from rest up-vector
            rest_up = rest[idx][:3, 1]
            angs = [angle_between(w[idx][:3, 1], rest_up) for w in worlds]
            torso_dev = max(torso_dev, float(max(angs)) if angs else 0.0)

    # --- self penetration (capsule approximation) ---
    seg_index = {s: i for i, s in enumerate(SEGMENTS)}
    pair_defs = []
    for a, b in PENETRATION_PAIRS:
        if a in seg_index and b in seg_index:
            pair_defs.append((a, b))
    pen_max = 0.0
    pen_worst = None
    pen_frames_over_warn = 0
    for si, t in enumerate(times):
        pos = {j: tracks[j][si] for j in joint_names}
        for a, b in pair_defs:
            d = segment_distance(pos[a[0]], pos[a[1]], pos[b[0]], pos[b[1]])
            depth = ((RADII[a[0]] + RADII[a[1]]) / 2.0 + (RADII[b[0]] + RADII[b[1]]) / 2.0) - d
            if depth > pen_max:
                pen_max = float(depth)
                pen_worst = {'pair': f'{a[0]}-{a[1]} x {b[0]}-{b[1]}', 't': float(t)}
            if depth > TH['penetration_warn_m']:
                pen_frames_over_warn += 1

    # --- loop continuity ---
    loop_info = None
    if name in LOOP_CLIPS:
        gaps = {}
        for j in JOINTS_LOOP:
            if j in tracks:
                gaps[j] = float(np.linalg.norm(tracks[j][0] - tracks[j][-1]))
        # seam velocity kink: first step vs last step distance mismatch
        seam = 0.0
        inner = 0.0
        for j in JOINTS_LOOP:
            if j not in tracks:
                continue
            steps = np.linalg.norm(np.diff(tracks[j], axis=0), axis=1)
            if len(steps) >= 2:
                seam = max(seam, abs(float(steps[0] - steps[-1])))
                if len(steps) > 2:
                    inner = max(inner, float(np.max(np.abs(np.diff(steps)))))
        loop_info = {
            'max_position_gap_m': float(max(gaps.values())) if gaps else 0.0,
            'gaps_m': gaps,
            'seam_kink_m': float(seam),
            'inner_kink_max_m': float(inner),
        }

    # --- grounding / foot skate ---
    ground_info = None
    if name in LOCOMOTION_CLIPS:
        sole_min = {}
        skate = {}
        float_frac = 0.0
        dt_arr = np.diff(times)
        for side in ('L', 'R'):
            ankle = f'Ankle{side}'
            idx = glb.by_name.get(ankle)
            sign = 1.0 if side == 'R' else -1.0
            toe_rest = np.array([sign * 0.140, 0.010, -0.145])
            heel_rest = np.array([sign * 0.135, 0.010, 0.115])
            rest_ankle_pos = rig.joint_pos(rest, ankle)
            rest_rot = rest[idx][:3, :3]
            soles = []
            for w in worlds:
                rot = w[idx][:3, :3]
                delta = rot @ np.linalg.inv(rest_rot)
                origin = w[idx][:3, 3]
                toe = origin + delta @ (toe_rest - rest_ankle_pos)
                heel = origin + delta @ (heel_rest - rest_ankle_pos)
                soles.append(min(float(toe[1]), float(heel[1])))
            soles = np.array(soles)
            sole_min[side] = float(soles.min())
            ankle_t = tracks[ankle]
            vel = np.linalg.norm(np.diff(ankle_t, axis=0), axis=1) / np.maximum(dt_arr, 1e-9)
            horiz_vec = np.diff(ankle_t, axis=0)[:, [0, 2]] / np.maximum(dt_arr, 1e-9)[:, None]
            horiz = np.linalg.norm(horiz_vec, axis=1)
            # Stance is judged by ankle height (near its planted rest
            # height) plus near-zero vertical velocity, not toe height:
            # a toe-down or descending swing foot can be low while
            # travelling fast.
            ankle_y = tracks[ankle][:, 1]
            planted_y = float(rest_pos[ankle][1]) + 0.035
            stance = np.zeros(len(ankle_y) - 1, dtype=bool)
            if len(ankle_y) > 1:
                vy = np.abs(np.diff(ankle_y)) / np.maximum(np.diff(times), 1e-9)
                vz = np.diff(tracks[ankle][:, 2]) / np.maximum(np.diff(times), 1e-9)
                # In-place locomotion: a planted foot travels backward
                # (+Z world here) relative to the body; a shuffling swing
                # foot can stay low but moves forward, so require +Z travel.
                stance = (ankle_y[:-1] < planted_y) & (ankle_y[1:] < planted_y) & (vy < 0.35) & (vz > 0.05)
            # In-place locomotion clips move the stance foot backward at a
            # roughly constant speed; true skate is the deviation from that
            # constant velocity within each individual stance run.
            slip_std = 0.0
            slip_mean = 0.0
            runs = []
            run_start = None
            for k in range(len(stance) + 1):
                active = k < len(stance) and stance[k]
                if active and run_start is None:
                    run_start = k
                elif not active and run_start is not None:
                    if k - run_start >= 2:
                        runs.append((run_start, k))
                    run_start = None
            run_stds = []
            for (a, b) in runs:
                # Trim the touchdown/liftoff intervals: the foot legitimately
                # accelerates there, mid-stance constancy is the skate signal.
                if b - a >= 5:
                    a2, b2 = a + 1, b - 1
                elif b - a >= 3:
                    a2, b2 = a, b
                else:
                    continue
                sv = horiz_vec[a2:b2]
                v_med = np.median(sv, axis=0)
                run_stds.append(float(np.sqrt(np.mean(np.sum((sv - v_med) ** 2, axis=1)))))
            if run_stds:
                slip_std = float(max(run_stds))
                slip_mean = float(np.mean(run_stds))
            skate[side] = {
                'mean_stance_speed_mps': float(horiz[stance].mean()) if stance.any() else 0.0,
                'max_stance_speed_mps': float(horiz[stance].max()) if stance.any() else 0.0,
                'stance_slip_std_mps': slip_std,
                'stance_slip_mean_mps': slip_mean,
                'stance_runs': len(runs),
                'mean_speed_mps': float(vel.mean()) if len(vel) else 0.0,
            }
        ground_info = {'sole_min_m': sole_min, 'skate': skate}

    # --- smoothness (jerk) at the sampling rate ---
    dt = float(times[1] - times[0]) if len(times) > 1 else 1.0
    jerk = {}
    for j in ('Pelvis', 'Chest', 'Head', 'HandR', 'HandL', 'AnkleR', 'AnkleL'):
        if j in tracks and len(times) > 3:
            jerk[j] = float(np.mean(np.linalg.norm(np.diff(tracks[j], n=3, axis=0), axis=1))) / (dt ** 3)
    jerk_mean = float(np.mean(list(jerk.values()))) if jerk else 0.0

    errors, warnings = [], []
    if nan_count:
        errors.append(f'{nan_count} NaN values in authored animation data')
    if bad_quat:
        errors.append(f'{bad_quat} degenerate quaternions')
    for j, v in hyperext.items():
        if v > TH['hyperext_error_deg']:
            errors.append(f'{j} hyperextension {v:.1f} deg')
        elif v > TH['hyperext_warn_deg']:
            warnings.append(f'{j} hyperextension {v:.1f} deg')
    for limb, v in deviation.items():
        if v > TH['extreme_deviation_deg']:
            warnings.append(f'{limb} deviation {v:.0f} deg from rest')
    if torso_dev > TH['torso_deviation_deg']:
        warnings.append(f'torso deviation {torso_dev:.0f} deg from rest up')
    if pen_max > TH['penetration_error_m']:
        errors.append(f'penetration depth {pen_max:.3f} m ({pen_worst})')
    elif pen_max > TH['penetration_warn_m']:
        warnings.append(f'penetration depth {pen_max:.3f} m ({pen_worst})')
    if loop_info is not None:
        gap = loop_info['max_position_gap_m']
        if gap > TH['loop_gap_error_m']:
            errors.append(f'loop seam position gap {gap:.4f} m')
        elif gap > TH['loop_gap_warn_m']:
            warnings.append(f'loop seam position gap {gap:.4f} m')
        if loop_info['inner_kink_max_m'] > 0 and loop_info['seam_kink_m'] > loop_info['inner_kink_max_m'] * 2 + 1e-3:
            warnings.append(f"loop seam kink {loop_info['seam_kink_m']:.4f} m vs inner {loop_info['inner_kink_max_m']:.4f} m")
    if ground_info is not None:
        for side, v in ground_info['sole_min_m'].items():
            if v < TH['sole_sink_error_m']:
                errors.append(f'{side} sole sinks to {v:.3f} m')
            elif v < TH['sole_sink_warn_m']:
                warnings.append(f'{side} sole sinks to {v:.3f} m')
        for side, s in ground_info['skate'].items():
            m = s['stance_slip_std_mps']
            if m > TH['skate_error_mps']:
                errors.append(f'{side} stance slip std {m:.2f} m/s')
            elif m > TH['skate_warn_mps']:
                warnings.append(f'{side} stance slip std {m:.2f} m/s')

    status = 'FAIL' if errors else ('WARN' if warnings else 'OK')
    return {
        'duration_s': float(duration),
        'key_fps': glb.key_fps(clip),
        'channels': len(clip['channels']),
        'nan_count': int(nan_count),
        'degenerate_quaternions': int(bad_quat),
        'hyperextension_deg': hyperext,
        'rom_deg': rom,
        'max_limb_deviation_deg': deviation,
        'max_torso_deviation_deg': float(torso_dev),
        'penetration_max_depth_m': float(pen_max),
        'penetration_worst': pen_worst,
        'penetration_frames_over_warn': int(pen_frames_over_warn),
        'loop': loop_info,
        'grounding': ground_info,
        'jerk_mean': jerk_mean,
        'jerk_by_joint': jerk,
        'errors': errors,
        'warnings': warnings,
        'status': status,
    }


def format_report(results, glb_path):
    lines = []
    lines.append(f'motion quality report: {glb_path}')
    lines.append(f"clips checked: {len(results)}")
    lines.append('')
    hdr = f"{'clip':<28} {'stat':<5} {'fps':>6} {'dur':>6} {'hypExt':>7} {'pen':>6} {'loopGap':>8} {'skate':>6} {'jerk':>10}"
    lines.append(hdr)
    lines.append('-' * len(hdr))
    for name in sorted(results):
        r = results[name]
        hyp = max(r['hyperextension_deg'].values()) if r['hyperextension_deg'] else 0.0
        loop_gap = r['loop']['max_position_gap_m'] if r['loop'] else -1.0
        skate = 0.0
        if r['grounding']:
            skate = max(s['stance_slip_std_mps'] for s in r['grounding']['skate'].values())
        lines.append(
            f"{name:<28} {r['status']:<5} {r['key_fps']:6.1f} {r['duration_s']:6.2f} "
            f"{hyp:7.1f} {r['penetration_max_depth_m']:6.3f} "
            f"{(loop_gap * 1000 if loop_gap >= 0 else -1):8.1f} {skate:6.2f} {r['jerk_mean']:10.0f}"
        )
    lines.append('')
    lines.append('loopGap in mm, skate = worst stance slip std (m/s, deviation from constant stance velocity), jerk in m/s^3.')
    bad = {n: r for n, r in results.items() if r['warnings'] or r['errors']}
    if bad:
        lines.append('')
        lines.append('issues:')
        for name in sorted(bad):
            for msg in bad[name]['errors']:
                lines.append(f'  ERROR {name}: {msg}')
            for msg in bad[name]['warnings']:
                lines.append(f'  WARN  {name}: {msg}')
    counts = {'OK': 0, 'WARN': 0, 'FAIL': 0}
    for r in results.values():
        counts[r['status']] += 1
    lines.append('')
    lines.append(f"summary: OK {counts['OK']}  WARN {counts['WARN']}  FAIL {counts['FAIL']}")
    return '\n'.join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--glb', type=Path, default=DEFAULT_GLB, help='GLB to inspect')
    parser.add_argument('--clip', action='append', default=[],
                        help='only check this clip (repeatable); default: all clips')
    parser.add_argument('--json', type=Path, default=None, help='write JSON summary here')
    parser.add_argument('--samples', type=int, default=60,
                        help='FK samples per second (default 60, capped at 361/clip)')
    parser.add_argument('--no-fail', action='store_true', help='always exit 0')
    args = parser.parse_args(argv)

    glb = Glb(args.glb)
    rig = Rig(glb)
    names = args.clip or sorted(glb.clips)
    missing = [n for n in names if n not in glb.clips]
    if missing:
        print(f'error: clips not found: {missing}', file=sys.stderr)
        return 2
    results = {}
    for name in names:
        results[name] = analyze_clip(glb, rig, name, samples_target=args.samples)
    print(format_report(results, str(args.glb)))
    if args.json:
        payload = {
            'glb': str(args.glb),
            'clip_count': len(glb.clips),
            'checked': len(results),
            'clips': results,
            'summary': {
                'OK': sum(1 for r in results.values() if r['status'] == 'OK'),
                'WARN': sum(1 for r in results.values() if r['status'] == 'WARN'),
                'FAIL': sum(1 for r in results.values() if r['status'] == 'FAIL'),
            },
        }
        args.json.write_text(json.dumps(payload, indent=2), encoding='utf-8')
        print(f'json written: {args.json}')
    if args.no_fail:
        return 0
    return 1 if any(r['status'] == 'FAIL' for r in results.values()) else 0


if __name__ == '__main__':
    raise SystemExit(main())
