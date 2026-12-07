# -*- coding: utf-8 -*-
"""Manny-25 全53クリップ正式全身 Swing-Twist ROM 監査 (純 Python / Blender 不要)。

正本:
  - D:\\grokbot_share\\down_moves_v1\\common_rig.py
      decompose_swing_twist_y() の計算式、FULL_BODY_ROM_LIMITS、IMPACT_ROM_SCALE=1.15
  - D:\\MuscleDetective\\設定\\ダウン技仕様.md (膝130°/肘150°等の補助基準)

正式判定 (Swing-Twist):
  対象8ボーン (upperarm_l/r, thigh_l, thigh_r, foot_l/r, neck_01, Head) について、
  全クリップの全フレームで rest pose からの相対回転
      q_rel = q_rest^(-1) (x) q_anim
  を common_rig.decompose_swing_twist_y() と同一式で Swing/Twist 分解し、
  通常ROM (1.0x) 超過と、瞬間衝撃例外 (1.15x) でも超過する重大違反を数える。

補助計測 (正式判定とは分離して記録):
  - 膝/肘ヒンジ屈曲角 (FKワールド関節位置からフレーム不変に計算) vs 仕様 130°/150°
  - 背骨 spine_01..03 / 手首 hand_l/r の q_rel Euler XYZ 分解 (R = Rx*Ry*Rz) vs 仕様参考値

実行:
  python D:\\スマホゲーム工房\\muscle-detective\\tools\\audit_m25_rom.py
  既定出力先: D:\\MuscleDetective\\runs\\tinsel_rom_audit\\rom_audit.json
  上書き: --glb <path> --out <path>

既存の GLB・JS・common_rig.py は一切変更しない (読み取り専用監査)。
フレーム番号は正準タイムラインのサンプル番号 (1-based)。30fpsクリップでは
Blenderフレーム番号と一致する (t0=0 または 1/30、サンプル0 = f01)。
"""

import argparse
import bisect
import hashlib
import json
import math
import struct
import sys
from datetime import datetime, timezone
from pathlib import Path

# ---------------------------------------------------------------- 正本の定義
# common_rig.FULL_BODY_ROM_LIMITS: bone -> (max_swing_deg, min_twist_deg, max_twist_deg)
FULL_BODY_ROM_LIMITS = {
    "upperarm_l": (132.0, -65.0, 65.0),
    "upperarm_r": (132.0, -65.0, 65.0),
    "thigh_l": (122.0, -40.0, 40.0),
    "thigh_r": (122.0, -40.0, 40.0),
    "foot_l": (55.0, -25.0, 25.0),
    "foot_r": (55.0, -25.0, 25.0),
    "neck_01": (42.0, -45.0, 45.0),
    "Head": (38.0, -45.0, 45.0),
}
IMPACT_ROM_SCALE = 1.15
EPS_DEG = 0.01  # 死区 (度): GLB float32 四元数量子化誤差 (実測 ~1e-4°) を除外する。これ以下の超過は違反に数えない

FOCUS_LOCO = [
    "Loco_Idle", "Loco_Walk", "Loco_Sprint", "Loco_JumpStart",
    "Loco_JumpLoop", "Loco_JumpLand", "Loco_PunchJab", "Loco_PunchCross",
]
FOCUS_CLIP = "PowerbombRelease_B"
FOCUS_RANGE = (82, 217)  # 1-based frames, inclusive

# 補助基準 (仕様書 / common_rig.hinge・wrist_to)
KNEE_LIMIT_DEG = 130.0     # 仕様書 (hinge() の実装上限は 129.5)
ELBOW_LIMIT_DEG = 150.0    # 仕様書 (hinge() の実装上限は 149.0)
SPINE_REF = {"pitch_x": (-30.0, 35.0), "twist_y": (-10.0, 10.0), "roll_z": (-10.0, 10.0)}
WRIST_REF = {"x": (-24.0, 21.0), "y": (-27.0, 27.0), "z": (-59.0, 59.0)}

COMPONENT_FORMAT = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
TYPE_COMPONENTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


# ---------------------------------------------------------------- GLB 読み取り
class Glb:
    def __init__(self, path):
        data = Path(path).read_bytes()
        if len(data) < 20 or data[0:4] != b"glTF":
            raise ValueError(f"GLB ではありません: {path}")
        _magic, version, _length = struct.unpack_from("<III", data, 0)
        if version != 2:
            raise ValueError(f"GLB version 2 のみ対応します (version={version})")
        json_len, json_type = struct.unpack_from("<II", data, 12)
        if json_type != 0x4E4F534A:
            raise ValueError("先頭チャンクが JSON ではありません")
        self.gltf = json.loads(data[20:20 + json_len].decode("utf-8"))
        off = 20 + json_len
        self.bin = b""
        while off + 8 <= len(data):
            chunk_len, chunk_type = struct.unpack_from("<II", data, off)
            if chunk_type == 0x004E4942:
                self.bin = data[off + 8:off + 8 + chunk_len]
                break
            off += 8 + chunk_len
        for buf in self.gltf.get("buffers", []):
            if "uri" in buf:
                raise ValueError("外部 URI バッファを持つ GLB はこの監査ツールでは扱えません")
        self._acc_cache = {}

    def read_accessor(self, accessor_idx):
        if accessor_idx in self._acc_cache:
            return self._acc_cache[accessor_idx]
        acc = self.gltf["accessors"][accessor_idx]
        fmt = COMPONENT_FORMAT[acc["componentType"]]
        ncomp = TYPE_COMPONENTS[acc["type"]]
        elem_size = struct.calcsize(fmt) * ncomp
        view = self.gltf["bufferViews"][acc["bufferView"]]
        stride = view.get("byteStride", elem_size)
        base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        count = acc["count"]
        if stride == elem_size:
            flat = struct.unpack_from(f"<{count * ncomp}{fmt}", self.bin, base)
            values = [flat[i * ncomp:(i + 1) * ncomp] for i in range(count)]
        else:
            values = [
                struct.unpack_from(f"<{ncomp}{fmt}", self.bin, base + i * stride)
                for i in range(count)
            ]
        if acc.get("normalized") and fmt in "bBhH":
            max_neg = {"b": 127.0, "h": 32767.0}[fmt] if fmt in "bh" else None
            values = [
                tuple(
                    max(v / max_neg, -1.0) if max_neg else v / (2 ** (8 * struct.calcsize(fmt)) - 1)
                    for v in row
                )
                for row in values
            ]
        self._acc_cache[accessor_idx] = values
        return values


# ---------------------------------------------------------------- 四元数 (x,y,z,w / Hamilton積)
def normalize_quat(q):
    n = math.sqrt(sum(c * c for c in q)) or 1.0
    return tuple(c / n for c in q)


def quat_mul(a, b):
    """a (x) b : b を適用してから a を適用する合成 (glTF / Blender mathutils と同慣習)。"""
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def quat_conjugate(q):
    x, y, z, w = normalize_quat(q)
    return (-x, -y, -z, w)


def slerp(q1, q2, t):
    a = normalize_quat(q1)
    b = normalize_quat(q2)
    dot = sum(x * y for x, y in zip(a, b))
    if dot < 0.0:
        b = tuple(-c for c in b)
        dot = -dot
    if dot > 0.9995:
        return normalize_quat(tuple(a[i] + (b[i] - a[i]) * t for i in range(4)))
    theta = math.acos(min(1.0, dot))
    sin_theta = math.sin(theta)
    wa = math.sin((1.0 - t) * theta) / sin_theta
    wb = math.sin(t * theta) / sin_theta
    return tuple(wa * a[i] + wb * b[i] for i in range(4))


def decompose_swing_twist_y(q):
    """common_rig.decompose_swing_twist_y() の完全再現 (軸: ローカルボーン軸 +Y)。

    戻り値: (swing_deg, twist_deg_signed)
    """
    qw = normalize_quat(q)
    twist = (0.0, qw[1], 0.0, qw[3])
    mag = math.sqrt(sum(c * c for c in twist))
    if mag < 1e-6:
        twist = (0.0, 0.0, 0.0, 1.0)
    else:
        twist = tuple(c / mag for c in twist)
    twist_angle = 2.0 * math.atan2(twist[1], twist[3])
    if twist_angle > math.pi:
        twist_angle -= 2.0 * math.pi
    elif twist_angle < -math.pi:
        twist_angle += 2.0 * math.pi
    swing = quat_mul(qw, quat_conjugate(twist))
    swing_angle = 2.0 * math.acos(max(-1.0, min(1.0, abs(swing[3]))))
    return math.degrees(swing_angle), math.degrees(twist_angle)


def quat_to_rot3(q):
    x, y, z, w = normalize_quat(q)
    return (
        (1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)),
        (2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)),
        (2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)),
    )


def quat_to_euler_xyz_deg(q):
    """R = Rx(x) * Ry(y) * Rz(z) (列ベクトル約束) への分解。補助計測専用。"""
    r = quat_to_rot3(q)
    sb = max(-1.0, min(1.0, r[0][2]))
    y = math.asin(sb)
    if abs(sb) < 0.999999:
        x = math.atan2(-r[1][2], r[2][2])
        z = math.atan2(-r[0][1], r[0][0])
    else:
        x = math.atan2(r[2][1], r[1][1])
        z = 0.0
    return math.degrees(x), math.degrees(y), math.degrees(z)


def quat_from_rot3(m):
    """3x3回転行列 (行優先) -> 四元数 (x,y,z,w)。matrixノードのフォールバック用。"""
    t = m[0][0] + m[1][1] + m[2][2]
    if t > 0:
        s = math.sqrt(t + 1.0) * 2
        return normalize_quat((
            (m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s,
            (m[1][0] - m[0][1]) / s, 0.25 * s,
        ))
    if m[0][0] > m[1][1] and m[0][0] > m[2][2]:
        s = math.sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2
        return normalize_quat((
            0.25 * s, (m[0][1] + m[1][0]) / s,
            (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s,
        ))
    if m[1][1] > m[2][2]:
        s = math.sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2
        return normalize_quat((
            (m[0][1] + m[1][0]) / s, 0.25 * s,
            (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s,
        ))
    s = math.sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2
    return normalize_quat((
        (m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s,
        0.25 * s, (m[1][0] - m[0][1]) / s,
    ))


def mat3_mul(a, b):
    return tuple(
        tuple(sum(a[r][k] * b[k][c] for k in range(3)) for c in range(3))
        for r in range(3)
    )


def local_matrix(translation, rotation, scale):
    r = quat_to_rot3(rotation)
    m = tuple(tuple(r[i][j] * scale[j] for j in range(3)) for i in range(3))
    return m, tuple(translation)


def rest_rotation(node):
    if "rotation" in node:
        return normalize_quat(tuple(node["rotation"]))
    if "matrix" in node:
        mf = node["matrix"]  # column-major
        m = tuple(tuple(float(mf[c * 4 + r]) for c in range(3)) for r in range(3))
        return quat_from_rot3(m)
    return (0.0, 0.0, 0.0, 1.0)


# ---------------------------------------------------------------- トラックサンプル
class Track:
    def __init__(self, glb, sampler, is_rotation):
        self.interpolation = sampler.get("interpolation", "LINEAR")
        self.times = [t[0] for t in glb.read_accessor(sampler["input"])]
        values = glb.read_accessor(sampler["output"])
        if self.interpolation == "CUBICSPLINE":
            # 各キーに [in-tangent, value, out-tangent] が並ぶ。値だけを線形補間する近似。
            values = [values[i + 1] for i in range(0, len(values) - 1, 3)]
        self.values = values
        self.is_rotation = is_rotation
        self.key_count = len(self.times)

    def sample(self, t):
        times, values = self.times, self.values
        if not times:
            return None
        if t <= times[0]:
            return values[0]
        if t >= times[-1]:
            return values[-1]
        i = bisect.bisect_right(times, t) - 1
        if self.interpolation == "STEP" or times[i + 1] == times[i]:
            return values[i]
        f = (t - times[i]) / (times[i + 1] - times[i])
        a, b = values[i], values[i + 1]
        if self.is_rotation and len(a) == 4:
            return slerp(a, b, f)
        return tuple(a[k] + (b[k] - a[k]) * f for k in range(len(a)))

    def sample_series(self, times):
        return [self.sample(t) for t in times]


# ---------------------------------------------------------------- 違反集計
def make_record(bone, kind, idx, times, measured, limit, excess, swing_deg, twist_deg):
    return {
        "bone": bone,
        "kind": kind,
        "frame": idx + 1,
        "frameIndex0based": idx,
        "timeSec": round(float(times[idx]), 6),
        "measuredDeg": round(float(measured), 4),
        "limitDeg": round(float(limit), 4),
        "excessDeg": round(float(excess), 4),
        "swingDegAtFrame": round(float(swing_deg), 4),
        "twistDegAtFrame": round(float(twist_deg), 4),
    }


def merge_segments(idxs):
    """ソート済み0-based index列を連続区間にまとめる (フレームは1-basedで返す)。"""
    if not idxs:
        return []
    segs = []
    start = prev = idxs[0]
    for i in idxs[1:]:
        if i == prev + 1:
            prev = i
        else:
            segs.append({"startFrame": start + 1, "endFrame": prev + 1,
                         "frameCount": prev - start + 1})
            start = prev = i
    segs.append({"startFrame": start + 1, "endFrame": prev + 1,
                 "frameCount": prev - start + 1})
    return segs


def summarize_bone(bone, swings, twists, times, idx_offset=0):
    """1ボーン分の swing/twist 列から 1.0x / 1.15x 違反統計を作る。

    idx_offset: 列の先頭サンプルの全体0-based index (部分区間集計用)。
    """
    max_swing_limit, min_twist_limit, max_twist_limit = FULL_BODY_ROM_LIMITS[bone]
    n = len(swings)

    def argmax_abs(vals, keyfn):
        best_i, best_v = None, None
        for j, v in enumerate(vals):
            kv = keyfn(v)
            if best_v is None or kv > best_v:
                best_i, best_v = j, kv
        return best_i, best_v

    i_sw, _ = argmax_abs(swings, lambda v: v) if n else (None, None)
    i_tw_pos, _ = argmax_abs(twists, lambda v: v) if n else (None, None)
    i_tw_neg, _ = argmax_abs(twists, lambda v: -v) if n else (None, None)
    i_tw_abs, _ = argmax_abs(twists, lambda v: abs(v)) if n else (None, None)

    def frame_info(i):
        if i is None:
            return {"frame": None, "frameIndex0based": None, "timeSec": None}
        g = idx_offset + i
        return {"frame": g + 1, "frameIndex0based": g,
                "timeSec": round(float(times[g]), 6)}

    out = {
        "bone": bone,
        "limits": {"maxSwingDeg": max_swing_limit,
                   "minTwistDeg": min_twist_limit, "maxTwistDeg": max_twist_limit},
        "maxSwingDeg": round(float(swings[i_sw]), 4) if i_sw is not None else None,
        "maxSwing": frame_info(i_sw),
        "maxTwistDeg": round(float(twists[i_tw_pos]), 4) if i_tw_pos is not None else None,
        "maxTwist": frame_info(i_tw_pos),
        "minTwistDeg": round(float(twists[i_tw_neg]), 4) if i_tw_neg is not None else None,
        "minTwist": frame_info(i_tw_neg),
        "maxAbsTwistDeg": round(float(abs(twists[i_tw_abs])), 4) if i_tw_abs is not None else None,
        "maxAbsTwist": frame_info(i_tw_abs),
    }

    for tier, scale, key in ((1.0, 1.0, "normal"), (1.15, IMPACT_ROM_SCALE, "impact")):
        sw_lim = max_swing_limit * scale
        tw_min = min_twist_limit * scale
        tw_max = max_twist_limit * scale
        sw_idx, tw_idx = [], []
        worst = None  # (excess, record)
        plus1 = 0
        for j in range(n):
            g = idx_offset + j
            sw_exc = swings[j] - sw_lim
            if sw_exc > EPS_DEG:
                sw_idx.append(g)
                rec = make_record(bone, "swing", g, times, swings[j], sw_lim, sw_exc,
                                  swings[j], twists[j])
                if worst is None or sw_exc > worst[0]:
                    worst = (sw_exc, rec)
            if scale == 1.0:
                if swings[j] > sw_lim + 1.0:
                    plus1 += 1
            tw = twists[j]
            tw_lim = tw_max if tw > tw_max else (tw_min if tw < tw_min else None)
            if tw_lim is not None:
                exc = (tw - tw_max) if tw > tw_max else (tw_min - tw)
                if exc > EPS_DEG:
                    tw_idx.append(g)
                    rec = make_record(bone, "twist", g, times, tw, tw_lim, exc,
                                      swings[j], twists[j])
                    if worst is None or exc > worst[0]:
                        worst = (exc, rec)
            if scale == 1.0 and (tw > tw_max + 1.0 or tw < tw_min - 1.0):
                plus1 += 1
        out[f"{key}ViolationInstances"] = len(sw_idx) + len(tw_idx)
        out[f"{key}SwingViolationFrames"] = len(sw_idx)
        out[f"{key}TwistViolationFrames"] = len(tw_idx)
        out[f"{key}DistinctViolationBoneFrames"] = len(set(sw_idx) | set(tw_idx))
        out[f"{key}SegmentsSwing"] = merge_segments(sw_idx)
        out[f"{key}SegmentsTwist"] = merge_segments(tw_idx)
        out[f"worst{key.capitalize()}ExcessDeg"] = round(float(worst[0]), 4) if worst else None
        out[f"worst{key.capitalize()}Record"] = worst[1] if worst else None
        if key == "normal":
            out["normalExceedLimitPlus1DegInstances"] = plus1

    out["allowanceOnlyInstances"] = (
        out["normalViolationInstances"] - out["impactViolationInstances"]
    )
    return out


def clip_totals(bone_summaries):
    normal = sum(b["normalViolationInstances"] for b in bone_summaries)
    impact = sum(b["impactViolationInstances"] for b in bone_summaries)
    plus1 = sum(b["normalExceedLimitPlus1DegInstances"] for b in bone_summaries)

    def worst(key):
        cands = [b for b in bone_summaries if b[f"worst{key}Record"] is not None]
        if not cands:
            return None, None
        b = max(cands, key=lambda x: x[f"worst{key}ExcessDeg"])
        return b[f"worst{key}ExcessDeg"], b[f"worst{key}Record"]

    exc_n, rec_n = worst("Normal")
    exc_i, rec_i = worst("Impact")
    return {
        "normalViolationInstances": normal,
        "normalDistinctBoneFrames": sum(b["normalDistinctViolationBoneFrames"] for b in bone_summaries),
        "impactViolationInstances": impact,
        "impactDistinctBoneFrames": sum(b["impactDistinctViolationBoneFrames"] for b in bone_summaries),
        "allowanceOnlyInstances": normal - impact,
        "normalExceedLimitPlus1DegInstances": plus1,
        "maxExcessNormalDeg": exc_n,
        "maxExcessNormalRecord": rec_n,
        "maxExcessImpactDeg": exc_i,
        "maxExcessImpactRecord": rec_i,
        "verdictNormal": "PASS" if normal == 0 else "VIOLATION",
        "verdictImpact": "PASS" if impact == 0 else "MAJOR_VIOLATION",
    }


# ---------------------------------------------------------------- FK (補助ヒンジ計測用)
def build_fk_order(gltf, nodes):
    parent = {}
    for i, node in enumerate(nodes):
        for child in node.get("children", []):
            parent[child] = i
    order = []

    def visit(idx, seen):
        if idx in seen:
            return
        seen.add(idx)
        order.append(idx)
        for child in nodes[idx].get("children", []):
            visit(child, seen)

    seen = set()
    for scene in gltf.get("scenes", []):
        for root_idx in scene.get("nodes", []):
            visit(root_idx, seen)
    for i in range(len(nodes)):
        visit(i, seen)
    return parent, order


def fk_positions(nodes, parent, order, trans_series, rot_series, scale_series, frame_count):
    """各フレームのワールド並進位置 (node_idx -> [vec3,...]) を返す。"""
    world_t = {i: [] for i in range(len(nodes))}
    for fi in range(frame_count):
        world = {}
        for node_idx in order:
            node = nodes[node_idx]
            has_anim = node_idx in rot_series or node_idx in trans_series or node_idx in scale_series
            if "matrix" in node and not has_anim:
                mf = node["matrix"]
                local_m = tuple(tuple(float(mf[c * 4 + r]) for c in range(3)) for r in range(3))
                local_t = tuple(float(mf[12 + r]) for r in range(3))
            else:
                t = trans_series[node_idx][fi] if node_idx in trans_series else node.get("translation", [0.0, 0.0, 0.0])
                r = rot_series[node_idx][fi] if node_idx in rot_series else node.get("rotation", [0.0, 0.0, 0.0, 1.0])
                s = scale_series[node_idx][fi] if node_idx in scale_series else node.get("scale", [1.0, 1.0, 1.0])
                local_m, local_t = local_matrix(t, r, s)
            if node_idx in parent and parent[node_idx] in world:
                pm, pt = world[parent[node_idx]]
                wt = tuple(sum(pm[i][k] * local_t[k] for k in range(3)) + pt[i] for i in range(3))
                world[node_idx] = (mat3_mul(pm, local_m), wt)
            else:
                world[node_idx] = (local_m, tuple(local_t))
            world_t[node_idx].append(world[node_idx][1])
    return world_t


def vec_sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def angle_between_deg(a, b):
    na = math.sqrt(sum(c * c for c in a))
    nb = math.sqrt(sum(c * c for c in b))
    if na < 1e-12 or nb < 1e-12:
        return 0.0
    cosv = max(-1.0, min(1.0, sum(x * y for x, y in zip(a, b)) / (na * nb)))
    return math.degrees(math.acos(cosv))


def hinge_series(world_t, idx_a, idx_b, idx_c):
    """屈曲角 = a->b 方向と b->c 方向のなす角 (直線で 0°、直角で 90°)。"""
    out = []
    pa, pb, pc = world_t[idx_a], world_t[idx_b], world_t[idx_c]
    for i in range(len(pb)):
        v1 = vec_sub(pb[i], pa[i])
        v2 = vec_sub(pc[i], pb[i])
        out.append(angle_between_deg(v1, v2))
    return out


# ---------------------------------------------------------------- 本体
def audit(glb_path):
    glb = Glb(glb_path)
    gltf = glb.gltf
    nodes = gltf.get("nodes", [])
    node_names = [n.get("name", f"node_{i}") for i, n in enumerate(nodes)]
    name_to_idx = {}
    for i, nm in enumerate(node_names):
        name_to_idx.setdefault(nm, i)
    parent, order = build_fk_order(gltf, nodes)
    rest_by_name = {}
    for i, nm in enumerate(node_names):
        rest_by_name.setdefault(nm, rest_rotation(nodes[i]))
    rest_inv_by_name = {nm: quat_conjugate(q) for nm, q in rest_by_name.items()}

    clips = []
    focus_store = {}

    for anim in gltf.get("animations", []):
        anim_name = anim.get("name", f"clip_{len(clips)}")
        samplers = anim.get("samplers", [])
        channels = anim.get("channels", [])

        def sampler_len(s):
            return gltf["accessors"][s["input"]]["count"]

        max_len = max((sampler_len(s) for s in samplers), default=0)
        canonical = None
        for ch in channels:
            if node_names[ch["target"]["node"]] == "pelvis" and ch["target"]["path"] == "rotation":
                s = samplers[ch["sampler"]]
                if sampler_len(s) == max_len:
                    canonical = s
                    break
        if canonical is None:
            for s in samplers:
                if sampler_len(s) == max_len and s.get("interpolation", "LINEAR") == "LINEAR":
                    canonical = s
                    break
        if canonical is None and samplers:
            canonical = max(samplers, key=sampler_len)
        times = [t[0] for t in glb.read_accessor(canonical["input"])] if canonical else []
        frame_count = len(times)

        rot_series, trans_series, scale_series = {}, {}, {}
        track_info = {}
        for ch in channels:
            node_idx = ch["target"]["node"]
            path = ch["target"]["path"]
            if path not in ("rotation", "translation", "scale"):
                continue
            track = Track(glb, samplers[ch["sampler"]], is_rotation=(path == "rotation"))
            series = track.sample_series(times)
            nm = node_names[node_idx]
            if path == "rotation":
                rot_series[node_idx] = [normalize_quat(q) if q else q for q in series]
                track_info[nm] = {"interpolation": track.interpolation,
                                  "keyCount": track.key_count}
            elif path == "translation":
                trans_series[node_idx] = series
            else:
                scale_series[node_idx] = series

        # --- Swing-Twist: rest相対回転を分解 ---
        bone_summaries = []
        swings_by_bone, twists_by_bone = {}, {}
        for bone in FULL_BODY_ROM_LIMITS:
            idx = name_to_idx.get(bone)
            if idx is not None and idx in rot_series:
                rinv = rest_inv_by_name[bone]
                swings, twists = [], []
                for q in rot_series[idx]:
                    sw, tw = decompose_swing_twist_y(quat_mul(rinv, q))
                    swings.append(sw)
                    twists.append(tw)
            else:
                swings = [0.0] * frame_count
                twists = [0.0] * frame_count
            swings_by_bone[bone] = swings
            twists_by_bone[bone] = twists
            bone_summaries.append(summarize_bone(bone, swings, twists, times))

        dts = [times[i] - times[i - 1] for i in range(1, len(times)) if times[i] > times[i - 1]]
        median_dt = sorted(dts)[len(dts) // 2] if dts else None

        entry = {
            "name": anim_name,
            "index": len(clips),
            "frameCount": frame_count,
            "startTimeSec": round(float(times[0]), 6) if times else None,
            "endTimeSec": round(float(times[-1]), 6) if times else None,
            "durationSec": round(float(times[-1] - times[0]), 6) if len(times) >= 2 else 0.0,
            "medianDtSec": round(float(median_dt), 6) if median_dt else None,
            "fpsApprox": round(1.0 / median_dt, 4) if median_dt else None,
            "auditedTracks": {
                bone: track_info.get(bone) for bone in FULL_BODY_ROM_LIMITS
            },
            "bones": {b["bone"]: b for b in bone_summaries},
            "totals": clip_totals(bone_summaries),
        }

        # --- 注目クリップ PowerbombRelease_B の f82..217 部分区間 ---
        if anim_name == FOCUS_CLIP:
            lo = FOCUS_RANGE[0] - 1   # 0-based index
            hi = FOCUS_RANGE[1]       # slice end (exclusive): index 216まで
            lo_c = max(0, lo)
            hi_c = min(frame_count, hi)
            sub_summaries = [
                summarize_bone(bone, swings_by_bone[bone][lo_c:hi_c],
                               twists_by_bone[bone][lo_c:hi_c], times, idx_offset=lo_c)
                for bone in FULL_BODY_ROM_LIMITS
            ]
            focus_store[anim_name] = {
                "fullTotals": entry["totals"],
                "fullBones": entry["bones"],
                "subset": {
                    "rangeFrames1based": list(FOCUS_RANGE),
                    "frameIndex0basedSlice": [lo_c, hi_c - 1] if hi_c > lo_c else [lo_c, lo_c - 1],
                    "sampleCount": max(0, hi_c - lo_c),
                    "startTimeSec": round(float(times[lo_c]), 6) if frame_count and hi_c > lo_c else None,
                    "endTimeSec": round(float(times[hi_c - 1]), 6) if hi_c > lo_c else None,
                    "bones": {b["bone"]: b for b in sub_summaries},
                    "totals": clip_totals(sub_summaries),
                },
            }

        # --- 補助: 膝/肘ヒンジ (FKフレーム不変) ---
        supp = {}
        if frame_count and all(name_to_idx.get(nm) is not None for nm in
                                ("thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r",
                                 "upperarm_l", "lowerarm_l", "hand_l",
                                 "upperarm_r", "lowerarm_r", "hand_r")):
            world_t = fk_positions(nodes, parent, order, trans_series, rot_series,
                                   scale_series, frame_count)

            def hinge_stat(label, a, b, c, limit):
                vals = hinge_series(world_t, name_to_idx[a], name_to_idx[b], name_to_idx[c])
                mi = max(range(len(vals)), key=lambda i: vals[i]) if vals else None
                return {
                    "boneChain": [a, b, c],
                    "maxFlexionDeg": round(float(vals[mi]), 4) if mi is not None else None,
                    "maxFrame": (mi + 1) if mi is not None else None,
                    "maxTimeSec": round(float(times[mi]), 6) if mi is not None else None,
                    "specLimitDeg": limit,
                    "framesOverSpecLimit": sum(1 for v in vals if v > limit + EPS_DEG),
                }

            supp["hinge"] = {
                "knee_l": hinge_stat("knee_l", "thigh_l", "calf_l", "foot_l", KNEE_LIMIT_DEG),
                "knee_r": hinge_stat("knee_r", "thigh_r", "calf_r", "foot_r", KNEE_LIMIT_DEG),
                "elbow_l": hinge_stat("elbow_l", "upperarm_l", "lowerarm_l", "hand_l", ELBOW_LIMIT_DEG),
                "elbow_r": hinge_stat("elbow_r", "upperarm_r", "lowerarm_r", "hand_r", ELBOW_LIMIT_DEG),
            }

        # --- 補助: 背骨/手首 Euler (q_rel, R=Rx*Ry*Rz) ---
        def euler_stat(bone, ref, ref_keys):
            idx = name_to_idx.get(bone)
            if idx is None or idx not in rot_series:
                return None
            rinv = rest_inv_by_name[bone]
            mins = [float("inf")] * 3
            maxs = [float("-inf")] * 3
            over = 0
            for fi, q in enumerate(rot_series[idx]):
                e = quat_to_euler_xyz_deg(quat_mul(rinv, q))
                bad = False
                for k in range(3):
                    mins[k] = min(mins[k], e[k])
                    maxs[k] = max(maxs[k], e[k])
                    lo_r, hi_r = ref[ref_keys[k]]
                    if e[k] < lo_r - EPS_DEG or e[k] > hi_r + EPS_DEG:
                        bad = True
                if bad:
                    over += 1
            return {
                "axisMinDeg": {ref_keys[k]: round(float(mins[k]), 4) for k in range(3)},
                "axisMaxDeg": {ref_keys[k]: round(float(maxs[k]), 4) for k in range(3)},
                "referenceLimits": {ref_keys[k]: list(ref[ref_keys[k]]) for k in range(3)},
                "framesOverReferenceAnyAxis": over,
            }

        spine_stats = {}
        for sb in ("spine_01", "spine_02", "spine_03"):
            st = euler_stat(sb, SPINE_REF, ("pitch_x", "twist_y", "roll_z"))
            if st:
                spine_stats[sb] = st
        wrist_stats = {}
        for wb in ("hand_l", "hand_r"):
            st = euler_stat(wb, WRIST_REF, ("x", "y", "z"))
            if st:
                wrist_stats[wb] = st
        if spine_stats or wrist_stats:
            supp["spineEulerReference"] = spine_stats
            supp["wristEulerReference"] = wrist_stats
            supp["spineEulerNote"] = (
                "仕様の背骨ROM (-30..+35°前後屈, ±10°ひねり/側屈) をボーン毎の参考値として適用したもの。"
                "総合背骨角の正式判定ではない (common_rig では spine_01..03 へ重み分散 + ROM_torso_twist 制約)。"
            )
            supp["wristEulerNote"] = (
                "common_rig.wrist_to の Euler XYZ 制限 ((-24,21),(-27,27),(-59,59)) に対する参考値。"
                "分解約束は R = Rx*Ry*Rz (列ベクトル)。"
            )
        entry["supplementary"] = supp
        clips.append(entry)

    # --- 全体集計 ---
    def clip_is(name):
        return [c for c in clips if c["name"] == name]

    by_bone_global = {}
    for bone, (sw_lim, tw_min, tw_max) in FULL_BODY_ROM_LIMITS.items():
        entries = []
        for c in clips:
            b = c["bones"][bone]
            entries.append((c["name"], b))
        worst_sw = max(entries, key=lambda kv: kv[1]["maxSwingDeg"] if kv[1]["maxSwingDeg"] is not None else -1e18)
        worst_tw = max(entries, key=lambda kv: kv[1]["maxAbsTwistDeg"] if kv[1]["maxAbsTwistDeg"] is not None else -1e18)
        by_bone_global[bone] = {
            "limits": {"maxSwingDeg": sw_lim, "minTwistDeg": tw_min, "maxTwistDeg": tw_max},
            "globalMaxSwingDeg": worst_sw[1]["maxSwingDeg"],
            "globalMaxSwingClip": worst_sw[0],
            "globalMaxSwingFrame": worst_sw[1]["maxSwing"]["frame"],
            "globalMaxAbsTwistDeg": worst_tw[1]["maxAbsTwistDeg"],
            "globalMaxAbsTwistClip": worst_tw[0],
            "globalMaxAbsTwistFrame": worst_tw[1]["maxAbsTwist"]["frame"],
            "totalNormalInstances": sum(b["normalViolationInstances"] for _, b in entries),
            "totalImpactInstances": sum(b["impactViolationInstances"] for _, b in entries),
            "clipsWithNormalViolation": [n for n, b in entries if b["normalViolationInstances"] > 0],
            "clipsWithImpactViolation": [n for n, b in entries if b["impactViolationInstances"] > 0],
        }

    impact_list = []
    normal_only_list = []
    for c in clips:
        t = c["totals"]
        if t["impactViolationInstances"] > 0:
            r = t["maxExcessImpactRecord"]
            impact_list.append({
                "clip": c["name"], "bone": r["bone"], "kind": r["kind"],
                "frame": r["frame"], "timeSec": r["timeSec"],
                "measuredDeg": r["measuredDeg"], "limit115Deg": r["limitDeg"],
                "excess115Deg": r["excessDeg"],
                "impactViolationInstances": t["impactViolationInstances"],
                "normalViolationInstances": t["normalViolationInstances"],
            })
        elif t["normalViolationInstances"] > 0:
            r = t["maxExcessNormalRecord"]
            normal_only_list.append({
                "clip": c["name"], "bone": r["bone"], "kind": r["kind"],
                "frame": r["frame"], "timeSec": r["timeSec"],
                "measuredDeg": r["measuredDeg"], "limitDeg": r["limitDeg"],
                "excessDeg": r["excessDeg"],
                "normalViolationInstances": t["normalViolationInstances"],
            })
    impact_list.sort(key=lambda x: -x["excess115Deg"])
    normal_only_list.sort(key=lambda x: -x["excessDeg"])

    bone_priority = []
    for bone, g in by_bone_global.items():
        if g["totalImpactInstances"] > 0 or g["totalNormalInstances"] > 0:
            bone_priority.append({
                "bone": bone,
                "totalImpactInstances": g["totalImpactInstances"],
                "totalNormalInstances": g["totalNormalInstances"],
                "globalMaxSwingDeg": g["globalMaxSwingDeg"],
                "globalMaxSwingClip": g["globalMaxSwingClip"],
                "globalMaxSwingFrame": g["globalMaxSwingFrame"],
                "globalMaxAbsTwistDeg": g["globalMaxAbsTwistDeg"],
                "globalMaxAbsTwistClip": g["globalMaxAbsTwistClip"],
                "globalMaxAbsTwistFrame": g["globalMaxAbsTwistFrame"],
                "clipsWithImpactViolation": g["clipsWithImpactViolation"],
                "clipsWithNormalViolation": g["clipsWithNormalViolation"],
            })
    bone_priority.sort(key=lambda x: (-x["totalImpactInstances"], -x["totalNormalInstances"]))

    loco_focus = []
    for nm in FOCUS_LOCO:
        found = clip_is(nm)
        if found:
            c = found[0]
            loco_focus.append({
                "clip": nm, "frameCount": c["frameCount"],
                "totals": c["totals"],
                "bones": {
                    bone: {
                        "maxSwingDeg": c["bones"][bone]["maxSwingDeg"],
                        "maxSwingFrame": c["bones"][bone]["maxSwing"]["frame"],
                        "maxAbsTwistDeg": c["bones"][bone]["maxAbsTwistDeg"],
                        "maxAbsTwistFrame": c["bones"][bone]["maxAbsTwist"]["frame"],
                        "normalViolationInstances": c["bones"][bone]["normalViolationInstances"],
                        "impactViolationInstances": c["bones"][bone]["impactViolationInstances"],
                        "worstNormalRecord": c["bones"][bone]["worstNormalRecord"],
                        "worstImpactRecord": c["bones"][bone]["worstImpactRecord"],
                        "normalSegmentsSwing": c["bones"][bone]["normalSegmentsSwing"],
                        "normalSegmentsTwist": c["bones"][bone]["normalSegmentsTwist"],
                        "impactSegmentsSwing": c["bones"][bone]["impactSegmentsSwing"],
                        "impactSegmentsTwist": c["bones"][bone]["impactSegmentsTwist"],
                    } for bone in FULL_BODY_ROM_LIMITS
                },
            })
        else:
            loco_focus.append({"clip": nm, "missing": True})

    pb = focus_store.get(FOCUS_CLIP)
    if pb is None:
        pb = {"missing": True}

    sha = hashlib.sha256(Path(glb_path).read_bytes()).hexdigest()

    report = {
        "tool": "tools/audit_m25_rom.py",
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "glbPath": str(Path(glb_path).resolve()),
        "glbSizeBytes": Path(glb_path).stat().st_size,
        "glbSha256": sha,
        "sources": {
            "formalDefinition": r"D:\grokbot_share\down_moves_v1\common_rig.py (decompose_swing_twist_y / FULL_BODY_ROM_LIMITS / IMPACT_ROM_SCALE)",
            "spec": r"D:\MuscleDetective\設定\ダウン技仕様.md",
        },
        "definitions": {
            "relativeRotation": "q_rel = q_rest^(-1) (x) q_anim ((x) は Hamilton 積)。q_rest は GLB ノードの rest rotation、q_anim は正準時刻へ glTF 補間規則でサンプルしたアニメーション回転。",
            "swingTwistDecomposition": "common_rig.decompose_swing_twist_y の完全再現。twist_quat = normalize((0, q.y, 0, q.w)) (軸 +Y)、twist_angle = 2*atan2(twist.y, twist.w) を [-180,180] へ正規化、swing = q (x) twist^(-1)、swing_angle = 2*acos(|swing.w|)。",
            "normalViolation": "1.0x の上限を EPS_DEG=0.01 度を超えて逸脱した (ボーン, フレーム, 種別 swing/twist) の組の件数。種別ごとに数えるため、同じ (ボーン,フレーム) が swing+twist 両方逸脱すれば2件。死区0.01°は float32 量子化誤差 (上限ちょうどにクランプされた値が 65.0001° 等と読める実測) を除外するためで、上限緩和ではない。",
            "impactViolation": "瞬間衝撃例外 1.15x の上限でもなお逸脱する件数 (重大 ROM 違反)。allowanceOnly = normal - impact は 1.15x 例外の範囲内に収まる件数。",
            "excessDeg": "swing は measured - limit、twist は上限超過分または下限超過分 (正値)。",
            "plus1Deg": "common_rig.verify_scene が使う +1.0° 緩衝条件 (swing > limit*scale + 1.0) を超過する件数を参考値として併記 (normalExceedLimitPlus1DegInstances)。正式判定は緩衝なしの厳密値。",
            "frames": "正準タイムラインは最長サンプラーの時刻列 (pelvis 回転を優先)。frame = サンプルindex+1 (1-based)、30fps では Blender フレーム番号と一致。startTimeSec/endTimeSec をクリップ毎に記録。",
            "missingTrack": "監査ボーンに回転トラックが無いクリップでは q_rel = identity (swing=twist=0) として扱い、auditedTracks に null を記録。本 GLB では全クリップ全監査ボーンにトラックあり。",
            "supplementaryHinge": "FK ワールド関節位置から膝 (thigh->calf->foot) / 肘 (upperarm->lowerarm->hand) の屈曲角 = 隣接骨方向ベクトル間の角 (直線0°) をフレーム不変に計算。正式な Swing-Twist 判定には含めない参考値。仕様上限 膝130°/肘150° (common_rig.hinge の実装上限は 129.5/149.0)。",
            "supplementaryEuler": "背骨/手首の q_rel を R = Rx*Ry*Rz (列ベクトル約束) で Euler XYZ 分解した参考値。正式判定には含めない。",
        },
        "limits": {
            bone: {"maxSwingDeg": v[0], "minTwistDeg": v[1], "maxTwistDeg": v[2]}
            for bone, v in FULL_BODY_ROM_LIMITS.items()
        },
        "impactRomScale": IMPACT_ROM_SCALE,
        "summary": {
            "clipCount": len(clips),
            "totalFramesAudited": sum(c["frameCount"] for c in clips),
            "auditedBoneFrameSlots": sum(c["frameCount"] for c in clips) * len(FULL_BODY_ROM_LIMITS),
            "clipsWithNormalViolation": [c["name"] for c in clips if c["totals"]["normalViolationInstances"] > 0],
            "clipsWithImpactViolation": [c["name"] for c in clips if c["totals"]["impactViolationInstances"] > 0],
            "clipsPassNormalCount": sum(1 for c in clips if c["totals"]["normalViolationInstances"] == 0),
            "clipsPassImpactCount": sum(1 for c in clips if c["totals"]["impactViolationInstances"] == 0),
            "totalNormalViolationInstances": sum(c["totals"]["normalViolationInstances"] for c in clips),
            "totalImpactViolationInstances": sum(c["totals"]["impactViolationInstances"] for c in clips),
            "totalAllowanceOnlyInstances": sum(c["totals"]["allowanceOnlyInstances"] for c in clips),
            "totalNormalExceedLimitPlus1DegInstances": sum(c["totals"]["normalExceedLimitPlus1DegInstances"] for c in clips),
        },
        "byBoneGlobal": by_bone_global,
        "clips": clips,
        "focus": {
            "locoClips": loco_focus,
            "powerbombReleaseB": pb,
        },
        "priority": {
            "impactViolationsByClip": impact_list,
            "normalOnlyByClip": normal_only_list,
            "byBone": bone_priority,
        },
    }
    return report


def print_summary(report, out_path):
    s = report["summary"]
    print("=" * 78)
    print(f"M25 ROM audit: {s['clipCount']} clips, {s['totalFramesAudited']} frames x {len(FULL_BODY_ROM_LIMITS)} bones")
    print(f"  GLB : {report['glbPath']}")
    print(f"  OUT : {out_path}")
    print("-" * 78)
    print(f"normal violations (1.0x): {s['totalNormalViolationInstances']} instances "
          f"in {len(s['clipsWithNormalViolation'])} clips | pass {s['clipsPassNormalCount']} clips")
    print(f"impact violations (1.15x, major): {s['totalImpactViolationInstances']} instances "
          f"in {len(s['clipsWithImpactViolation'])} clips | pass {s['clipsPassImpactCount']} clips")
    print(f"allowance-only (within 1.15x): {s['totalAllowanceOnlyInstances']} instances")
    print(f"exceed limit+1deg (common_rig verify criterion): {s['totalNormalExceedLimitPlus1DegInstances']} instances")
    if report["priority"]["impactViolationsByClip"]:
        print("[MAJOR (1.15x) violations by clip]")
        for r in report["priority"]["impactViolationsByClip"]:
            print(f"  {r['clip']:<28s} {r['bone']:<12s} {r['kind']:<5s} f{r['frame']} "
                  f"measured={r['measuredDeg']} limit115={r['limit115Deg']} excess={r['excess115Deg']} "
                  f"(impact {r['impactViolationInstances']}/normal {r['normalViolationInstances']})")
    if report["priority"]["normalOnlyByClip"]:
        print("[1.0x only (within impact allowance) by clip]")
        for r in report["priority"]["normalOnlyByClip"]:
            print(f"  {r['clip']:<28s} {r['bone']:<12s} {r['kind']:<5s} f{r['frame']} "
                  f"measured={r['measuredDeg']} limit={r['limitDeg']} excess={r['excessDeg']} "
                  f"(normal {r['normalViolationInstances']})")
    pb = report["focus"]["powerbombReleaseB"]
    if not pb.get("missing"):
        t = pb["subset"]["totals"]
        print(f"[PowerbombRelease_B f82..217] normal={t['normalViolationInstances']} "
              f"impact={t['impactViolationInstances']} verdict={t['verdictNormal']}/{t['verdictImpact']}")
    print("-" * 78)
    print(f"Written: {out_path}  ({s['clipCount']} clips)")


def main(argv=None):
    here = Path(__file__).resolve()
    default_glb = here.parent.parent / "assets" / "models" / "wrestler_m25_polished.glb"
    default_out = Path(r"D:\MuscleDetective\runs\tinsel_rom_audit\rom_audit.json")
    parser = argparse.ArgumentParser(description="Manny-25 全53クリップ正式 Swing-Twist ROM 監査 (純Python / Blender不使用)")
    parser.add_argument("--glb", default=str(default_glb), help="対象 GLB (既定: assets/models/wrestler_m25_polished.glb)")
    parser.add_argument("--out", default=str(default_out), help="出力 JSON (既定: D:\\\\MuscleDetective\\\\runs\\\\tinsel_rom_audit\\\\rom_audit.json)")
    args = parser.parse_args(argv)

    report = audit(args.glb)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print_summary(report, out_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
