# -*- coding: utf-8 -*-
"""Manny-25 (wrestler_m25_polished.glb) 全身 Swing-Twist ROM クランプ試作ツール。

純 Python 標準ライブラリのみ (Blender 不要)。入力 GLB は絶対に上書きせず、
隔離出力先 ``D:\\MuscleDetective\\runs\\tinsel_rom_compare\\wrestler_m25_rom_trial.glb``
へ新規ファイルとして出力する。

処理:
  1. ``pelvis`` / ``root`` の全トラック (並進・回転・scale) は 1 ビットも
     改変しない (バイト単位で保持し、受け手バウンド波形を完全保護)。
  2. 対象ボーン (``upperarm_*``, ``lowerarm_*``, ``hand_*``, ``thigh_*``,
     ``calf_*``, ``foot_*``, ``spine_*``, ``neck_01``, ``Head``) の回転
     トラックについて、rest 相対回転 ``q_rel = q_rest^(-1) (x) q_anim`` を
     ``common_rig.clamp_swing_twist_y`` と同一式 (軸 +Y への Swing-Twist
     分解、Swing の軸角スケーリング、Twist の範囲クランプ) でクランプし、
     ``q_new = q_rest (x) q_rel_clamped`` を書き戻す。
     - 正式8ボーン (``upperarm_l/r``, ``thigh_l/r``, ``foot_l/r``,
       ``neck_01``, ``Head``) は ``audit_m25_rom.py`` /
       ``common_rig.FULL_BODY_ROM_LIMITS`` の上限を 1.0x で厳密適用する
       (衝撃例外 1.15x の範囲内にも収まる保守側のクランプ)。
     - 残りの対象ボーン (``lowerarm_*`` / ``calf_*`` ヒンジ、``hand_*``
       手首、``spine_*`` 背骨) は監査ツール補助基準 (膝130°/肘150°仕様、
       手首 Euler 参考値、背骨 Euler 参考値) を Swing-Twist 枠に写した
       試作上限でクランプする (下表)。正式判定 (監査JSON) の対象外。
  3. 全クォータニオン回転トラック (保護ボーンを除く) の符号連続性を
     保証する (``dot(q[t-1], q[t]) < 0`` なら ``q[t] = -q[t]``)。
  4. クランプで Twist の +-180° 折り返し等による急飛びが生じないよう、
     対象トラックの隣接キー角が 90°/f を超える箇所を Swing-Twist 空間
     (Swing 軸を SLERP、Swing 角と Twist 角を線形補間) で繋ぎ直し、
     補間キーが ROM 上限内に収まることを保証したままクランプと平滑を
     収束まで往復する。
  5. 出力は入力ファイルのバイト列コピーへ BIN パッチだけを適用する
     (JSON チャンク・ファイルサイズ・未変更バイトは完全同一)。
  6. ``PowerbombSlam_B`` の後頭部押さえ腕リペア (v2): 落下〜着地までの
     クランプ結果は維持し、保持区間 (0-based キー ``PB_HEADHOLD_START``
     以降) では腕チェーン (``clavicle_*`` / ``upperarm_*`` /
     ``lowerarm_*`` / ``hand_*``) を、正式監査 PASS 済みの
     ``Pain_HeadHoldSupine`` の後頭部押さえ姿勢へ滑らかに SLERP 移行し
     (``PB_HEADHOLD_BLEND`` フレーム、smoothstep)、終端まで保持する。
     脚・体幹・``pelvis`` / ``root`` バウンドには一切触らない。移行後に
     ``upperarm_*`` だけ正式上限で再クランプし、SLERP 経路の上限超過を
     潰す (``lowerarm_*`` / ``hand_*`` は Pain 本来の向きを保つため
     試作上限を再適用しない。いずれも正式8ボーン判定の対象外)。

試作上限 (Swing最大°, Twist最小°, Twist最大°):
  正式: upperarm (132, -65, 65) / thigh (122, -40, 40) /
        foot (55, -25, 25) / neck_01 (42, -45, 45) / Head (38, -45, 45)
  試作: lowerarm (150, -90, 90) / calf (130, -30, 30) /
        hand (90, -59, 59) / spine_* (35, -10, 10)

実行:
  python D:\\スマホゲーム工房\\muscle-detective\\tools\\clamp_m25_rom.py
  上書き: --in <path> --out <path>
"""

import argparse
import bisect
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

# 受け手バウンド完全保護: これらのノードのトラックは一切触らない。
PROTECTED_NODES = {"pelvis", "root"}

# --- common_rig.FULL_BODY_ROM_LIMITS の完全再現 (audit_m25_rom.py と同一) ---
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

# 正式8ボーン以外でタスクが対象に挙げるボーンの試作上限。
# lowerarm/calf は監査補助基準のヒンジ上限 (肘150°/膝130° = 仕様値)、
# hand は wrist_to の Euler 参考値のうち最大の Z ±59° を Twist 上限とし
# Swing コーン 90° を併せた保守的な枠、spine_* は背骨 Euler 参考値
# (前後屈 -30..+35° / ひねり ±10°) のうち Swing 35° / Twist ±10° への写像。
SECONDARY_ROM_LIMITS = {
    "lowerarm_l": (150.0, -90.0, 90.0),
    "lowerarm_r": (150.0, -90.0, 90.0),
    "calf_l": (130.0, -30.0, 30.0),
    "calf_r": (130.0, -30.0, 30.0),
    "hand_l": (90.0, -59.0, 59.0),
    "hand_r": (90.0, -59.0, 59.0),
    "spine_01": (35.0, -10.0, 10.0),
    "spine_02": (35.0, -10.0, 10.0),
    "spine_03": (35.0, -10.0, 10.0),
}
ROM_LIMITS = dict(FULL_BODY_ROM_LIMITS)
ROM_LIMITS.update(SECONDARY_ROM_LIMITS)

# 平滑対象 (四肢)。90°/f 超ポップの除去を目的とする。
LIMB_PREFIXES = ("upperarm_", "lowerarm_", "hand_", "thigh_", "calf_", "foot_")
POP_THRESHOLD_DEG = 90.0
WINDOW_FRAMES = 3
MAX_PASSES = 12
MAX_ROUNDS = 6

# --- PowerbombSlam_B 後頭部押さえ腕リペア (v2) ---
# 実測 (FK、0-based キー index): 着地インパクトは idx63 (pelvis Y 最低
# 0.098m)、元の両手の後頭部への到達は idx80..84 (hand<->Head 0.65m->
# 0.16m)。idx80 から Pain 姿勢へ 14 フレームで移行する。
# Pain_HeadHoldSupine は idx12 以降 hand<->Head = 0.1405m で安定する
# (全62サンプル計測) ため、Pain 側の対応開始は idx12 とする。
PB_HEADHOLD_CLIP = "PowerbombSlam_B"
PAIN_CLIP = "Pain_HeadHoldSupine"
PB_HEADHOLD_ARM_CHAIN = (
    "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r",
    "lowerarm_l", "lowerarm_r", "hand_l", "hand_r",
)
PB_HEADHOLD_START = 80       # 0-based キー index (1-based frame 81)
PB_HEADHOLD_BLEND = 14       # SLERP 移行フレーム数
PAIN_HOLD_START = 12         # Pain 側 0-based サンプル index (1-based frame 13)

FLOAT32 = 5126
TYPE_COMPONENTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def is_target_node(name):
    return name in ROM_LIMITS


def is_limb_node(name):
    return any(name.startswith(p) for p in LIMB_PREFIXES)


# ---------------------------------------------------------------- GLB 読み取り
class GlbFile:
    def __init__(self, path):
        self.path = Path(path)
        self.data = self.path.read_bytes()
        if len(self.data) < 20 or self.data[0:4] != b"glTF":
            raise ValueError(f"GLB ではありません: {path}")
        _magic, version, _length = struct.unpack_from("<III", self.data, 0)
        if version != 2:
            raise ValueError(f"GLB version 2 のみ対応します (version={version})")
        json_len, json_type = struct.unpack_from("<II", self.data, 12)
        if json_type != 0x4E4F534A:
            raise ValueError("先頭チャンクが JSON ではありません")
        self.json_chunk = self.data[20:20 + json_len]
        self.gltf = json.loads(self.json_chunk.decode("utf-8"))
        off = 20 + json_len
        self.bin_offset = None
        self.bin_length = 0
        while off + 8 <= len(self.data):
            chunk_len, chunk_type = struct.unpack_from("<II", self.data, off)
            if chunk_type == 0x004E4942:  # BIN
                self.bin_offset = off + 8
                self.bin_length = chunk_len
                break
            off += 8 + chunk_len
        if self.bin_offset is None:
            raise ValueError("BINチャンクが見つかりません")
        self.bin = self.data[self.bin_offset:self.bin_offset + self.bin_length]
        for buf in self.gltf.get("buffers", []):
            if "uri" in buf:
                raise ValueError("外部URIバッファを持つGLBは扱えません")

    def accessor_layout(self, accessor_idx):
        """(base_offset, stride, count, ncomp) を返す。float32 のみ対応。"""
        acc = self.gltf["accessors"][accessor_idx]
        if acc["componentType"] != FLOAT32:
            raise ValueError(
                f"float32以外のアクセサは未対応です (accessor {accessor_idx}: "
                f"componentType={acc['componentType']})"
            )
        if "sparse" in acc:
            raise ValueError(f"sparse アクセサは未対応です (accessor {accessor_idx})")
        ncomp = TYPE_COMPONENTS[acc["type"]]
        view = self.gltf["bufferViews"][acc["bufferView"]]
        stride = view.get("byteStride", 4 * ncomp)
        base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        return base, stride, acc["count"], ncomp

    def read_accessor(self, accessor_idx, bin_data=None):
        base, stride, count, ncomp = self.accessor_layout(accessor_idx)
        src = self.bin if bin_data is None else bin_data
        if stride == 4 * ncomp:
            flat = struct.unpack_from(f"<{count * ncomp}f", src, base)
            return [tuple(flat[i * ncomp:(i + 1) * ncomp]) for i in range(count)]
        return [
            struct.unpack_from(f"<{ncomp}f", src, base + i * stride)
            for i in range(count)
        ]

    def accessor_byte_range(self, accessor_idx):
        base, stride, count, ncomp = self.accessor_layout(accessor_idx)
        if count == 0:
            return (base, base)
        return (base, base + (count - 1) * stride + 4 * ncomp)


# ---------------------------------------------------------------- 四元数
def normalize_quat(q):
    n = math.sqrt(sum(c * c for c in q)) or 1.0
    return tuple(c / n for c in q)


def quat_dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def quat_angle_deg(a, b):
    dot = abs(quat_dot(normalize_quat(a), normalize_quat(b)))
    return math.degrees(2.0 * math.acos(min(1.0, max(-1.0, dot))))


def quat_mul(a, b):
    """四元数積 a*b (b を先に適用してから a)。(x,y,z,w) Hamilton 積。"""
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


def rest_rotation(node):
    if "rotation" in node:
        return normalize_quat(tuple(node["rotation"]))
    if "matrix" in node:
        mf = node["matrix"]  # column-major
        m = tuple(tuple(float(mf[c * 4 + r]) for c in range(3)) for r in range(3))
        return quat_from_rot3(m)
    return (0.0, 0.0, 0.0, 1.0)


def slerp(q1, q2, t):
    a = normalize_quat(q1)
    b = normalize_quat(q2)
    dot = quat_dot(a, b)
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
    """common_rig.decompose_swing_twist_y() の完全再現。戻り値 (swing_deg, twist_deg)。"""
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


def clamp_swing_twist_y(q, max_swing_deg, min_twist_deg, max_twist_deg):
    """common_rig.clamp_swing_twist_y() の完全再現 (制限内の場合は入力をそのまま返す)。

    戻り値: (clamped_q, clamped_swing_bool, clamped_twist_bool)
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
    swing_deg = math.degrees(
        2.0 * math.acos(max(-1.0, min(1.0, abs(swing[3]))))
    )
    twist_deg = math.degrees(twist_angle)

    clamped_swing = False
    if swing_deg > max_swing_deg and swing_deg > 1e-4:
        axis = (swing[0], swing[1], swing[2])
        axis_len = math.sqrt(sum(c * c for c in axis))
        if axis_len > 1e-6:
            axis = tuple(c / axis_len for c in axis)
            sign = 1.0 if swing[3] >= 0.0 else -1.0
            half = math.radians(max_swing_deg) / 2.0
            s = math.sin(half)
            swing = (axis[0] * sign * s, axis[1] * sign * s,
                     axis[2] * sign * s, math.cos(half))
            clamped_swing = True
    new_twist_deg = max(min_twist_deg, min(max_twist_deg, twist_deg))
    clamped_twist = abs(new_twist_deg - twist_deg) > 1e-9
    if not clamped_swing and not clamped_twist:
        return tuple(q), False, False
    half = math.radians(new_twist_deg) / 2.0
    twist_q = (0.0, math.sin(half), 0.0, math.cos(half))
    return normalize_quat(quat_mul(swing, twist_q)), clamped_swing, clamped_twist


# ---------------------------------------------------------------- 平滑 (ポップ除去)
def time_fraction(times, idx, lo, hi):
    if hi <= lo:
        return 0.0
    if times is not None and len(times) > hi and times[hi] > times[lo]:
        seg = times[lo:hi + 1]
        if all(seg[i + 1] >= seg[i] for i in range(len(seg) - 1)):
            return (times[idx] - times[lo]) / (times[hi] - times[lo])
    return (idx - lo) / (hi - lo)


def swing_twist_parts(q_rel):
    """q_rel を (swing軸, swing角deg, twist角deg) へ分解する (w>=0 の正準形)。

    swing quat は符号を w>=0 へ揃えて軸角表現に直すため、戻り値から
    quat_from_swing_twist で再合成した回転は入力と一致する (符号を除く)。
    """
    qw = normalize_quat(q_rel)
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
    if swing[3] < 0.0:
        swing = tuple(-c for c in swing)
    swing_deg = math.degrees(2.0 * math.acos(max(-1.0, min(1.0, swing[3]))))
    axis_len = math.sqrt(swing[0] ** 2 + swing[1] ** 2 + swing[2] ** 2)
    if axis_len > 1e-9:
        axis = (swing[0] / axis_len, swing[1] / axis_len, swing[2] / axis_len)
    else:
        axis = (1.0, 0.0, 0.0)
    return axis, swing_deg, math.degrees(twist_angle)


def quat_from_swing_twist(axis, swing_deg, twist_deg):
    half_s = math.radians(swing_deg) / 2.0
    s = math.sin(half_s)
    swing_q = (axis[0] * s, axis[1] * s, axis[2] * s, math.cos(half_s))
    half_t = math.radians(twist_deg) / 2.0
    twist_q = (0.0, math.sin(half_t), 0.0, math.cos(half_t))
    return normalize_quat(quat_mul(swing_q, twist_q))


def st_blend(parts_a, parts_b, f):
    """Swing-Twist 空間補間。両 endpoints が ROM 内なら補間結果も ROM 内に収まる。

    Swing は (軸, 符号付き角) で表し、軸ベクトルは符号を揃えて補間し、
    符号付き角と Twist 角は端点間で線形補間する。そのため補間キーの
    Swing 角は端点の最大以下、Twist 角は端点の区間内に収まり、軸の
    符号反転 (±180° の継ぎ目) による飛びも生じない (通常の SLERP では
    上限を超過しうる)。
    """
    axis_a, swing_a, twist_a = parts_a
    axis_b, swing_b, twist_b = parts_b
    if axis_a[0] * axis_b[0] + axis_a[1] * axis_b[1] + axis_a[2] * axis_b[2] < 0.0:
        axis_b = (-axis_b[0], -axis_b[1], -axis_b[2])
        swing_b_signed = -swing_b
    else:
        swing_b_signed = swing_b
    # 軸の球面補間 (dot>=0 が保証されるため特異点なし)。
    dot = max(-1.0, min(1.0, axis_a[0] * axis_b[0] + axis_a[1] * axis_b[1]
                        + axis_a[2] * axis_b[2]))
    if dot > 0.9995:
        axis = tuple(axis_a[i] + (axis_b[i] - axis_a[i]) * f for i in range(3))
        n = math.sqrt(sum(c * c for c in axis)) or 1.0
        axis = tuple(c / n for c in axis)
    else:
        theta = math.acos(dot)
        sin_theta = math.sin(theta)
        wa = math.sin((1.0 - f) * theta) / sin_theta
        wb = math.sin(f * theta) / sin_theta
        axis = tuple(wa * axis_a[i] + wb * axis_b[i] for i in range(3))
    swing_signed = swing_a + (swing_b_signed - swing_a) * f
    twist_deg = twist_a + (twist_b - twist_a) * f
    return quat_from_swing_twist(axis, swing_signed, twist_deg)


def smooth_track_st(q_rels, times):
    """q_rel 列の 90°/f 超ステップを Swing-Twist 空間補間で除去する。

    戻り値: (新しい q_rel 列, 変更した index の set)。符号は q 空間での
    連続性処理が後段で行われる前提で、回転としての同一性を保つ。
    """
    q = [tuple(v) for v in q_rels]
    n = len(q)
    changed = set()
    for _ in range(MAX_PASSES):
        spikes = []
        for k in range(1, n - 1):
            into = quat_angle_deg(q[k - 1], q[k])
            out = quat_angle_deg(q[k], q[k + 1])
            bypass = quat_angle_deg(q[k - 1], q[k + 1])
            if (into > POP_THRESHOLD_DEG and out > POP_THRESHOLD_DEG
                    and bypass <= POP_THRESHOLD_DEG):
                spikes.append(k)
        if spikes:
            snapshot = list(q)
            parts = [swing_twist_parts(v) for v in snapshot]
            for k in spikes:
                f = time_fraction(times, k, k - 1, k + 1)
                q[k] = st_blend(parts[k - 1], parts[k + 1], f)
                changed.add(k)
            continue
        pops = [
            i for i in range(1, n)
            if quat_angle_deg(q[i - 1], q[i]) > POP_THRESHOLD_DEG
        ]
        if not pops:
            break
        windows = []
        for i in pops:
            lo = max(0, (i - 1) - WINDOW_FRAMES)
            hi = min(n - 1, i + WINDOW_FRAMES)
            while hi - lo < 4 and (lo > 0 or hi < n - 1):
                if hi < n - 1:
                    hi += 1
                elif lo > 0:
                    lo -= 1
                else:
                    break
            windows.append([lo, hi])
        merged = []
        for lo, hi in windows:
            if merged and lo <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], hi)
            else:
                merged.append([lo, hi])
        made = False
        for lo, hi in merged:
            if hi - lo < 1:
                continue
            parts_lo = swing_twist_parts(q[lo])
            parts_hi = swing_twist_parts(q[hi])
            for k in range(lo + 1, hi):
                f = time_fraction(times, k, lo, hi)
                new_q = st_blend(parts_lo, parts_hi, f)
                if quat_angle_deg(new_q, q[k]) > 1e-9:
                    q[k] = new_q
                    changed.add(k)
                    made = True
        if not made:
            break
    return q, changed


def step_pops(values, threshold):
    count = 0
    max_ang = 0.0
    for i in range(1, len(values)):
        ang = quat_angle_deg(values[i - 1], values[i])
        max_ang = max(max_ang, ang)
        if ang > threshold:
            count += 1
    return count, max_ang


# ---------------------------------------------------------------- 後頭部押さえリペア
def sample_clip_rotations(glb, clip_name):
    """指定クリップの回転トラックを正準サンプル時刻でサンプルして返す。

    戻り値: (times, {bone名: [quat,...]})。監査ツールと同じ正準時刻の
    選び方 (最大長 LINEAR サンプラの入力時刻) と補間 (LINEAR=SLERP、
    STEP=前キー、CUBICSPLINE=値のみ線形近似) に合わせる。
    """
    gltf = glb.gltf
    nodes = gltf.get("nodes", [])
    node_names = [nd.get("name", f"node_{i}") for i, nd in enumerate(nodes)]
    anim = None
    for a in gltf.get("animations", []):
        if a.get("name") == clip_name:
            anim = a
            break
    if anim is None:
        raise ValueError(f"クリップが見つかりません: {clip_name}")
    samplers = anim.get("samplers", [])

    def sampler_len(s):
        return gltf["accessors"][s["input"]]["count"]

    max_len = max((sampler_len(s) for s in samplers), default=0)
    canonical = None
    for ch in anim.get("channels", []):
        if node_names[ch["target"]["node"]] == "pelvis" \
                and ch["target"]["path"] == "rotation":
            s = samplers[ch["sampler"]]
            if sampler_len(s) == max_len:
                canonical = s
                break
    if canonical is None:
        for s in samplers:
            if sampler_len(s) == max_len \
                    and s.get("interpolation", "LINEAR") == "LINEAR":
                canonical = s
                break
    if canonical is None and samplers:
        canonical = max(samplers, key=sampler_len)
    times = [t[0] for t in glb.read_accessor(canonical["input"])]

    rotations = {}
    for ch in anim.get("channels", []):
        if ch["target"]["path"] != "rotation":
            continue
        sampler = samplers[ch["sampler"]]
        interp = sampler.get("interpolation", "LINEAR")
        track_times = [t[0] for t in glb.read_accessor(sampler["input"])]
        values = glb.read_accessor(sampler["output"])
        if interp == "CUBICSPLINE":
            values = [values[i + 1] for i in range(0, len(values) - 1, 3)]
        series = []
        for t in times:
            if not track_times or t <= track_times[0]:
                series.append(tuple(values[0]) if values else (0.0, 0.0, 0.0, 1.0))
                continue
            if t >= track_times[-1]:
                series.append(tuple(values[-1]))
                continue
            i = bisect.bisect_right(track_times, t) - 1
            if interp == "STEP" or track_times[i + 1] == track_times[i]:
                series.append(tuple(values[i]))
            else:
                f = (t - track_times[i]) / (track_times[i + 1] - track_times[i])
                series.append(slerp(values[i], values[i + 1], f))
        rotations[node_names[ch["target"]["node"]]] = [
            normalize_quat(q) for q in series
        ]
    return times, rotations


def repair_pb_headhold(glb, state, meta, rest_by_name, rest_inv_by_name):
    """PowerbombSlam_B の保持区間の腕チェーンを Pain 姿勢へ置き換える。

    ``state`` (accessor -> quat 列) を直接書き換える。開始前の区間と
    ``pelvis`` / ``root`` は触らない。戻り値はログ用の情報 dict。
    """
    targets = {}  # bone -> accessor idx
    for acc_idx, m in meta.items():
        if m["clip"] == PB_HEADHOLD_CLIP and m["node"] in PB_HEADHOLD_ARM_CHAIN:
            if m["node"] in targets:
                raise ValueError(
                    f"{PB_HEADHOLD_CLIP} {m['node']} の回転アクセサが複数あります")
            targets[m["node"]] = acc_idx
    missing = [b for b in PB_HEADHOLD_ARM_CHAIN if b not in targets]
    if missing:
        raise ValueError(
            f"{PB_HEADHOLD_CLIP} の腕チェーン {missing} が見つかりません")
    _pain_times, pain_rot = sample_clip_rotations(glb, PAIN_CLIP)
    pain_missing = [b for b in PB_HEADHOLD_ARM_CHAIN if b not in pain_rot]
    if pain_missing:
        raise ValueError(f"{PAIN_CLIP} の腕チェーン {pain_missing} が見つかりません")

    start = PB_HEADHOLD_START
    blend = PB_HEADHOLD_BLEND
    max_step_before = 0.0
    replaced_keys = {}
    for bone in PB_HEADHOLD_ARM_CHAIN:
        acc_idx = targets[bone]
        vals = state[acc_idx]
        if len(vals) <= start:
            raise ValueError(
                f"{PB_HEADHOLD_CLIP} {bone} のキーが {len(vals)} 件しかありません")
        pain_series = pain_rot[bone]
        for i in range(max(1, start), len(vals)):
            max_step_before = max(
                max_step_before, quat_angle_deg(vals[i - 1], vals[i]))
        replaced = 0
        for f in range(start, len(vals)):
            pidx = min(PAIN_HOLD_START + (f - start), len(pain_series) - 1)
            target = pain_series[pidx]
            if quat_dot(normalize_quat(vals[f - 1]), normalize_quat(target)) < 0:
                target = tuple(-c for c in target)
            if f < start + blend:
                t = (f - start + 1) / (blend + 1)
                t = t * t * (3.0 - 2.0 * t)  # smoothstep
                vals[f] = slerp(vals[f], target, t)
            else:
                vals[f] = tuple(target)
            replaced += 1
        replaced_keys[bone] = replaced

    # SLERP 経路の正式 ROM 超過を潰すため upperarm_* だけ正式上限で再クランプ。
    reclamped = 0
    for bone in ("upperarm_l", "upperarm_r"):
        sw_lim, tw_min, tw_max = FULL_BODY_ROM_LIMITS[bone]
        rest_q = rest_by_name[bone]
        rinv = rest_inv_by_name[bone]
        vals = state[targets[bone]]
        for f in range(start, len(vals)):
            q_rel = quat_mul(rinv, normalize_quat(vals[f]))
            q_rel_c, cs, ct = clamp_swing_twist_y(q_rel, sw_lim, tw_min, tw_max)
            if cs or ct:
                vals[f] = quat_mul(rest_q, q_rel_c)
                reclamped += 1

    # 置換区間の符号連続性を保証する (回転自体は不変)。
    max_step_after = 0.0
    for bone in PB_HEADHOLD_ARM_CHAIN:
        vals = state[targets[bone]]
        for i in range(start, len(vals)):
            if quat_dot(normalize_quat(vals[i - 1]), normalize_quat(vals[i])) < 0:
                vals[i] = tuple(-c for c in vals[i])
        for i in range(max(1, start), len(vals)):
            max_step_after = max(
                max_step_after, quat_angle_deg(vals[i - 1], vals[i]))

    return {
        "clip": PB_HEADHOLD_CLIP,
        "sourceClip": PAIN_CLIP,
        "armChain": list(PB_HEADHOLD_ARM_CHAIN),
        "holdStartIndex0based": start,
        "holdStartFrame1based": start + 1,
        "blendFrames": blend,
        "painStartIndex0based": PAIN_HOLD_START,
        "painStartFrame1based": PAIN_HOLD_START + 1,
        "painSamples": len(_pain_times),
        "replacedKeysByBone": replaced_keys,
        "upperarmReclampedKeys": reclamped,
        "maxArmStepDegBeforeInHoldSegment": round(float(max_step_before), 3),
        "maxArmStepDegAfterInHoldSegment": round(float(max_step_after), 3),
    }


# ---------------------------------------------------------------- 本体
def clamp_rom(input_path, output_path):
    input_path = Path(input_path)
    output_path = Path(output_path)
    if input_path.resolve() == output_path.resolve():
        raise ValueError("入力と出力が同一パスです (元のGLBは上書きしません)")
    glb = GlbFile(input_path)
    gltf = glb.gltf
    nodes = gltf.get("nodes", [])
    node_names = [nd.get("name", f"node_{i}") for i, nd in enumerate(nodes)]
    rest_by_name = {}
    for i, nm in enumerate(node_names):
        rest_by_name.setdefault(nm, rest_rotation(nodes[i]))
    rest_inv_by_name = {nm: quat_conjugate(q) for nm, q in rest_by_name.items()}

    # 回転出力アクセサごとの使用箇所 (クリップ, ノード, 補間, 入力アクセサ)。
    usages = {}
    for anim in gltf.get("animations", []):
        samplers = anim.get("samplers", [])
        for ch in anim.get("channels", []):
            if ch["target"]["path"] != "rotation":
                continue
            sampler = samplers[ch["sampler"]]
            rec = usages.setdefault(sampler["output"], [])
            rec.append((
                anim.get("name", "?"),
                node_names[ch["target"]["node"]],
                sampler.get("interpolation", "LINEAR"),
                sampler["input"],
            ))

    # 作業状態: accessor -> 現在の値リスト (入力コピー)。
    state = {}
    meta = {}  # accessor -> dict(clip, node, interp, times, target, protected)
    protected_tracks = 0
    skipped_shared = []
    skipped_interp = []
    for acc_idx in sorted(usages):
        uses = usages[acc_idx]
        use_nodes = {u[1] for u in uses}
        clip0, node0, interp0, input0 = uses[0]
        protected = bool(use_nodes & PROTECTED_NODES)
        if protected:
            protected_tracks += len(uses)
            continue
        if len(use_nodes) != 1:
            skipped_shared.append(acc_idx)
            continue
        if interp0 == "CUBICSPLINE":
            skipped_interp.append(acc_idx)
            continue
        _base, _stride, _count, ncomp = glb.accessor_layout(acc_idx)
        if ncomp != 4:
            skipped_interp.append(acc_idx)
            continue
        times = None
        try:
            times = [t[0] for t in glb.read_accessor(input0)]
        except Exception:
            times = None
        state[acc_idx] = [tuple(v) for v in glb.read_accessor(acc_idx)]
        meta[acc_idx] = {
            "clip": clip0, "node": node0, "interp": interp0,
            "times": times, "target": is_target_node(node0),
            "limb": is_limb_node(node0),
        }

    # ---- ビフォー統計 (キー単位) ----
    def bone_key_stats(values_by_acc):
        """ボーン別の Swing/Twist 最大と正式8ボーンのキー単位違反数を集める。"""
        per_bone = {}
        formal = {"normal": 0, "impact": 0}
        for acc_idx, m in meta.items():
            if not m["target"]:
                continue
            bone = m["node"]
            rinv = rest_inv_by_name[bone]
            st = per_bone.setdefault(bone, {
                "tracks": 0, "keys": 0, "maxSwing": 0.0, "maxAbsTwist": 0.0,
                "normalViol": 0, "impactViol": 0,
            })
            st["tracks"] += 1
            sw_lim, tw_min, tw_max = ROM_LIMITS[bone]
            for q in values_by_acc[acc_idx]:
                sw, tw = decompose_swing_twist_y(quat_mul(rinv, normalize_quat(q)))
                st["keys"] += 1
                st["maxSwing"] = max(st["maxSwing"], sw)
                st["maxAbsTwist"] = max(st["maxAbsTwist"], abs(tw))
                if bone in FULL_BODY_ROM_LIMITS:
                    if sw > sw_lim + 0.01:
                        st["normalViol"] += 1
                        formal["normal"] += 1
                    if tw > tw_max + 0.01 or tw < tw_min - 0.01:
                        st["normalViol"] += 1
                        formal["normal"] += 1
                    if sw > sw_lim * IMPACT_ROM_SCALE + 0.01:
                        st["impactViol"] += 1
                        formal["impact"] += 1
                    if (tw > tw_max * IMPACT_ROM_SCALE + 0.01
                            or tw < tw_min * IMPACT_ROM_SCALE - 0.01):
                        st["impactViol"] += 1
                        formal["impact"] += 1
        return per_bone, formal

    def limb_pop_stats(values_by_acc):
        over90 = over75 = 0
        max_ang = 0.0
        for acc_idx, m in meta.items():
            if not m["limb"]:
                continue
            vals = values_by_acc[acc_idx]
            c90, mx = step_pops(vals, 90.0)
            c75, _ = step_pops(vals, 75.0)
            over90 += c90
            over75 += c75
            max_ang = max(max_ang, mx)
        return over75, over90, max_ang

    before_bones, before_formal = bone_key_stats(state)
    b75, b90, bmax = limb_pop_stats(state)

    # ---- クランプ + 符号連続性 + 平滑 の往復 ----
    clamped_frames = set()
    smoothed_frames = set()  # (accessor, index)
    sign_flips = 0
    rounds_used = 0
    for _round in range(1, MAX_ROUNDS + 1):
        rounds_used = _round
        # 1) Swing-Twist クランプ (対象ボーンのみ)
        for acc_idx, m in meta.items():
            if not m["target"]:
                continue
            bone = m["node"]
            sw_lim, tw_min, tw_max = ROM_LIMITS[bone]
            rest_q = rest_by_name[bone]
            rinv = rest_inv_by_name[bone]
            vals = state[acc_idx]
            for i, q in enumerate(vals):
                q_rel = quat_mul(rinv, normalize_quat(q))
                q_rel_c, cs, ct = clamp_swing_twist_y(q_rel, sw_lim, tw_min, tw_max)
                if cs or ct:
                    vals[i] = quat_mul(rest_q, q_rel_c)
                    clamped_frames.add((acc_idx, m["clip"], bone, i))
        # 2) 符号連続性 (全非保護回転トラック)
        for acc_idx in state:
            vals = state[acc_idx]
            for i in range(1, len(vals)):
                if quat_dot(normalize_quat(vals[i - 1]), normalize_quat(vals[i])) < 0:
                    vals[i] = tuple(-c for c in vals[i])
                    sign_flips += 1
        # 3) 90°/f 超ポップの平滑 (対象ボーンのみ、Swing-Twist 空間で実施)
        smooth_changed = 0
        for acc_idx, m in meta.items():
            if not m["target"]:
                continue
            bone = m["node"]
            rest_q = rest_by_name[bone]
            rinv = rest_inv_by_name[bone]
            q_rels = [quat_mul(rinv, normalize_quat(q)) for q in state[acc_idx]]
            smoothed_rels, changed = smooth_track_st(q_rels, m["times"])
            if changed:
                smooth_changed += len(changed)
                new_vals = list(state[acc_idx])
                for k in changed:
                    smoothed_frames.add((acc_idx, m["clip"], bone, k))
                    new_vals[k] = quat_mul(rest_q, smoothed_rels[k])
                state[acc_idx] = new_vals
        if smooth_changed == 0:
            break

    # ---- PowerbombSlam_B 後頭部押さえ腕リペア (v2) ----
    repair_info = repair_pb_headhold(
        glb, state, meta, rest_by_name, rest_inv_by_name)

    after_bones, after_formal = bone_key_stats(state)
    a75, a90, amax = limb_pop_stats(state)

    # 残存ポップ (キー単位, 対象ボーン) を列挙。
    remaining = []
    for acc_idx, m in meta.items():
        if not m["target"]:
            continue
        vals = state[acc_idx]
        for i in range(1, len(vals)):
            ang = quat_angle_deg(vals[i - 1], vals[i])
            if ang > POP_THRESHOLD_DEG:
                remaining.append({
                    "clip": m["clip"], "node": m["node"],
                    "frameIndex0based": i, "angleDeg": round(float(ang), 2),
                    "interp": m["interp"], "keys": len(vals),
                })

    # ---- BIN へ書き戻す (変更のあったアクセサだけ) ----
    patched_bin = bytearray(glb.bin)
    modified_accessors = []
    for acc_idx in sorted(state):
        original = glb.read_accessor(acc_idx)
        values = state[acc_idx]
        if values == original:
            continue
        base, stride, count, ncomp = glb.accessor_layout(acc_idx)
        assert len(values) == count
        for i, v in enumerate(values):
            struct.pack_into(f"<{ncomp}f", patched_bin, base + i * stride, *v)
        modified_accessors.append(acc_idx)

    out_data = bytearray(glb.data)
    assert glb.bin_offset is not None
    out_data[glb.bin_offset:glb.bin_offset + glb.bin_length] = patched_bin
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(bytes(out_data))

    # ---- 検証: 保護トラックのバイト同一性とサイズ一致 ----
    verify = GlbFile(output_path)
    assert verify.json_chunk == glb.json_chunk, "JSONチャンクが変わっています"
    protected_ok = True
    for anim in gltf.get("animations", []):
        samplers = anim.get("samplers", [])
        for ch in anim.get("channels", []):
            if node_names[ch["target"]["node"]] in PROTECTED_NODES:
                acc_idx = samplers[ch["sampler"]]["output"]
                lo, hi = glb.accessor_byte_range(acc_idx)
                if bytes(patched_bin[lo:hi]) != glb.bin[lo:hi]:
                    protected_ok = False
    assert protected_ok, "保護トラック (pelvis/root) のバイトが変わっています"
    assert len(out_data) == len(glb.data), "出力サイズが入力と一致しません"

    sha_in = hashlib.sha256(glb.data).hexdigest()
    sha_out = hashlib.sha256(bytes(out_data)).hexdigest()

    clamped_by_bone = {}
    for _acc, _clip, bone, _i in clamped_frames:
        clamped_by_bone[bone] = clamped_by_bone.get(bone, 0) + 1
    smoothed_by_bone = {}
    for _acc, _clip, bone, _i in smoothed_frames:
        smoothed_by_bone[bone] = smoothed_by_bone.get(bone, 0) + 1

    print("=" * 78)
    print("Manny-25 Swing-Twist ROM clamp trial (pure Python)")
    print(f"  IN  : {input_path} ({len(glb.data)} bytes) sha256={sha_in}")
    print(f"  OUT : {output_path} ({len(out_data)} bytes) sha256={sha_out}")
    print(f"  rounds (clamp<->smooth): {rounds_used}")
    print(f"  protected tracks skipped (pelvis/root, byte-identical): "
          f"{protected_tracks} channels")
    print(f"  sign flips applied (non-protected rotation tracks): {sign_flips}")
    print(f"  modified accessors: {len(modified_accessors)}")
    print(f"  skipped shared-across-nodes accessors: {len(skipped_shared)}; "
          f"skipped non-float4/CUBICSPLINE: {len(skipped_interp)}")
    print("[Formal 8 bones, key-level violations (audit EPS 0.01deg applied)]")
    print(f"  normal (1.0x): {before_formal['normal']} -> {after_formal['normal']}")
    print(f"  impact (1.15x): {before_formal['impact']} -> {after_formal['impact']}")
    print("[Per-bone key statistics (target bones)]")
    print(f"  {'bone':<12s} {'tracks':>6s} {'keys':>6s} {'clamped':>8s} "
          f"{'smoothed':>9s} {'maxSwing before->after':>26s} "
          f"{'max|Twist| before->after':>27s}")
    for bone in sorted(ROM_LIMITS):
        bb = before_bones.get(bone)
        ab = after_bones.get(bone)
        if bb is None:
            continue
        print(f"  {bone:<12s} {bb['tracks']:>6d} {bb['keys']:>6d} "
              f"{clamped_by_bone.get(bone, 0):>8d} "
              f"{smoothed_by_bone.get(bone, 0):>9d} "
              f"{bb['maxSwing']:>10.2f} -> {ab['maxSwing']:<8.2f}    "
              f"{bb['maxAbsTwist']:>10.2f} -> {ab['maxAbsTwist']:<8.2f}")
    print("[Limb adjacent-key steps (all limb rotation tracks, key level)]")
    print(f"  >75deg/f: {b75} -> {a75}")
    print(f"  >90deg/f: {b90} -> {a90}")
    print(f"  max step: {bmax:.2f}deg -> {amax:.2f}deg")
    if remaining:
        print(f"  REMAINING >90deg key steps (target bones): {len(remaining)}")
        for r in remaining:
            print(f"    {r['clip']} {r['node']} keyIdx0={r['frameIndex0based']} "
                  f"angle={r['angleDeg']}deg interp={r['interp']} keys={r['keys']}")
    else:
        print("  remaining >90deg key steps (target bones): 0")
    print("  protected (pelvis/root) byte-identical: OK")
    print("  JSON chunk identical / file size identical: OK")
    print("[PowerbombSlam_B head-hold arm repair (v2)]")
    print(f"  clip={repair_info['clip']} source={repair_info['sourceClip']} "
          f"armChain={','.join(repair_info['armChain'])}")
    print(f"  hold start: keyIdx0={repair_info['holdStartIndex0based']} "
          f"(frame1based={repair_info['holdStartFrame1based']}), "
          f"blend={repair_info['blendFrames']}f, "
          f"pain start: idx0={repair_info['painStartIndex0based']} "
          f"(frame1based={repair_info['painStartFrame1based']}, "
          f"painSamples={repair_info['painSamples']})")
    print(f"  replaced keys by bone: {repair_info['replacedKeysByBone']}")
    print(f"  upperarm re-clamped keys (formal limits): "
          f"{repair_info['upperarmReclampedKeys']}")
    print(f"  max arm step in hold segment: "
          f"{repair_info['maxArmStepDegBeforeInHoldSegment']}deg -> "
          f"{repair_info['maxArmStepDegAfterInHoldSegment']}deg")
    print("=" * 78)
    return {
        "input": str(input_path),
        "output": str(output_path),
        "sha256_in": sha_in,
        "sha256_out": sha_out,
        "rounds": rounds_used,
        "protected_tracks": protected_tracks,
        "sign_flips": sign_flips,
        "modified_accessors": len(modified_accessors),
        "skipped_shared": skipped_shared,
        "skipped_interp": skipped_interp,
        "formal_key_level": {"before": before_formal, "after": after_formal},
        "limb_pops_key_level": {
            "before_over75": b75, "before_over90": b90, "before_max_deg": bmax,
            "after_over75": a75, "after_over90": a90, "after_max_deg": amax,
        },
        "remaining_over90": remaining,
        "clamped_frames_by_bone": clamped_by_bone,
        "smoothed_frames_by_bone": smoothed_by_bone,
        "pb_headhold_repair": repair_info,
    }


def main(argv=None):
    here = Path(__file__).resolve()
    default_in = here.parent.parent / "assets" / "models" / "wrestler_m25_polished.glb"
    default_out = Path(r"D:\MuscleDetective\runs\tinsel_rom_compare\wrestler_m25_rom_trial.glb")
    parser = argparse.ArgumentParser(
        description="Manny-25 全身 Swing-Twist ROM クランプ試作 (純Python / Blender不使用)")
    parser.add_argument("--in", dest="input_path", default=str(default_in),
                        help="入力 GLB (既定: assets/models/wrestler_m25_polished.glb)")
    parser.add_argument("--out", dest="output_path", default=str(default_out),
                        help=r"出力 GLB (既定: D:\MuscleDetective\runs\tinsel_rom_compare\wrestler_m25_rom_trial.glb)")
    args = parser.parse_args(argv)
    clamp_rom(args.input_path, args.output_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
