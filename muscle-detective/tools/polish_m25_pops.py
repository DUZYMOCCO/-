# -*- coding: utf-8 -*-
"""Manny-25 (wrestler_m25.glb) の腕・脚ポップ自動スムージングツール。

純 Python 標準ライブラリのみ (Blender 不要)。元の GLB は絶対に上書きせず、
新規ファイル ``assets/models/wrestler_m25_polished.glb`` を出力する。

処理:
  1. 全クォータニオン回転トラックの符号連続性を保証する
     (``dot(q[t-1], q[t]) < 0`` なら ``q[t] = -q[t]`` に統一)。
     ただし受け手バウンド保護のため ``pelvis`` / ``root`` は例外とし、
     符号反転を含め一切改変しない (バイナリそのまま保持)。
  2. スムージング対象は四肢・腕・脚ボーン
     (``clavicle_*``, ``upperarm_*``, ``lowerarm_*``, ``hand_*``,
     ``thigh_*``, ``calf_*``, ``foot_*``) の ``rotation`` トラックのみ。
     隣接フレーム角差が 75° を超えるポップ区間を検出し、
     - 1フレームだけ飛ぶ孤立スパイクは前後キーの SLERP で置換し、
     - それ以外はポップ前後 ±3 フレームのウィンドウを
       両端キーの SLERP で繋ぎ直す。
  3. ``pelvis`` / ``root`` の全トラック (並進・回転・scale) は
     1ビットも改変せず、JSONチャンクとBINチャンクの他バイト列も
     そのまま保持して書き出す (出力ファイルサイズは入力と同一)。

実行:
  python D:\\スマホゲーム工房\\muscle-detective\\tools\\polish_m25_pops.py
  上書き: --in <path> --out <path>
"""

import argparse
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

# 受け手バウンド完全保護: これらのノードのトラックは一切触らない。
PROTECTED_NODES = {"pelvis", "root"}
# スムージング対象の接頭辞 (四肢の末端・腕・脚)。
TARGET_PREFIXES = (
    "clavicle_",
    "upperarm_",
    "lowerarm_",
    "hand_",
    "thigh_",
    "calf_",
    "foot_",
)
POP_THRESHOLD_DEG = 75.0   # これを超える隣接角差をポップとみなす。
WINDOW_FRAMES = 3          # ポップ前後に SLERP で繋ぎ直すフレーム数 (±3)。
MAX_PASSES = 12            # 収束までの反復上限 (通常は1〜2パで完了)。

# --- PowerbombRelease_B 着地後「股間浮き」修正 (仰向け大の字収束) ---
# 実測 (FKワールド pelvis.y): 着地インパクト f63=0.098m -> 跳ね返り頂点
# f69=0.322m (バウンド振幅 0.224m) -> f80=0.111m -> f81=0.110000m で静止高さ
# (最終フレーム 0.110m) に一致し以後恒常。よってバウンド収束を f_settle=81
# (0-based, t=2.733s) とする。f_settle 以前は1ビットも触らず、+18フレーム
# (約0.6秒) で PiledriverSupine_B 最終フレームの大の字へ寄せる。
PB_SPREAD_CLIP = "PowerbombRelease_B"
SUPINE_REF_CLIP = "PiledriverSupine_B"
PB_SETTLE_FRAME = 81      # 0-based。バウンド波形はこのフレームまで完全保持。
PB_BLEND_FRAMES = 18      # f_settle .. f_settle+18 で収束 (約0.6秒)。

FLOAT32 = 5126
TYPE_COMPONENTS = {"VEC3": 3, "VEC4": 4}


def is_target_node(name):
    return any(name.startswith(p) for p in TARGET_PREFIXES)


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
        # BINチャンクのデータ開始位置を探す (チャンク順序に依存しない)。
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
        """(base_offset, stride, count, ncomp) を返す。"""
        acc = self.gltf["accessors"][accessor_idx]
        if acc["componentType"] != FLOAT32:
            raise ValueError(
                f"float32以外のアクセサは未対応です (accessor {accessor_idx}: "
                f"componentType={acc['componentType']})"
            )
        ncomp = TYPE_COMPONENTS[acc["type"]]
        view = self.gltf["bufferViews"][acc["bufferView"]]
        stride = view.get("byteStride", 4 * ncomp)
        base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        return base, stride, acc["count"], ncomp

    def read_accessor(self, accessor_idx):
        base, stride, count, ncomp = self.accessor_layout(accessor_idx)
        if stride == 4 * ncomp:
            flat = struct.unpack_from(f"<{count * ncomp}f", self.bin, base)
            return [tuple(flat[i * ncomp:(i + 1) * ncomp]) for i in range(count)]
        return [
            struct.unpack_from(f"<{ncomp}f", self.bin, base + i * stride)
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


def quat_mul(a, b):
    """四元数積 a*b (b を先に適用してから a)。(x,y,z,w) 形式。"""
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def quat_conj_unit(q):
    """単位四元数の逆 (= 共役)。"""
    x, y, z, w = normalize_quat(q)
    return (-x, -y, -z, w)


def quat_rotate_vec(q, v):
    """四元数 q でベクトル v を回転する。"""
    return _rotate_vec_impl(normalize_quat(q), v)


def _rotate_vec_impl(q, v):
    x, y, z, w = q
    # t = 2 * (qxyz x v); v' = v + w*t + (qxyz x t)
    tx = 2.0 * (y * v[2] - z * v[1])
    ty = 2.0 * (z * v[0] - x * v[2])
    tz = 2.0 * (x * v[1] - y * v[0])
    return (
        v[0] + w * tx + (y * tz - z * ty),
        v[1] + w * ty + (z * tx - x * tz),
        v[2] + w * tz + (x * ty - y * tx),
    )


def yaw_quat_about_y(yaw_deg):
    r = math.radians(yaw_deg) / 2.0
    return (0.0, math.sin(r), 0.0, math.cos(r))


def quat_pelvis_yaw_deg(q_world):
    """ワールド四元数の「脊柱方向 (局所+Y) の水平面ヨー」 (度, atan2(x,z))。"""
    axis = quat_rotate_vec(q_world, (0.0, 1.0, 0.0))
    return math.degrees(math.atan2(axis[0], axis[2]))


def normalize_yaw_delta_deg(delta):
    return (delta + 180.0) % 360.0 - 180.0


def time_fraction(times, idx, lo, hi):
    """lo..hi 区間における idx の補間パラメータ (時刻比、取れなければindex比)。"""
    if hi <= lo:
        return 0.0
    if times is not None and len(times) > hi and times[hi] > times[lo]:
        seg = times[lo:hi + 1]
        if all(seg[i + 1] >= seg[i] for i in range(len(seg) - 1)):
            return (times[idx] - times[lo]) / (times[hi] - times[lo])
    return (idx - lo) / (hi - lo)


# ---------------------------------------------------------------- スムージング
def smooth_track(values, times):
    """ポップ (>75°) を SLERP ウィンドウで除去する。変更した値リストと統計を返す。"""
    q = [tuple(v) for v in values]
    n = len(q)
    changed = set()
    passes = 0
    for _ in range(MAX_PASSES):
        passes += 1
        # --- 1フレームだけ飛ぶ孤立スパイク (休息姿勢への一時差し替え等) ---
        spikes = []
        for k in range(1, n - 1):
            into = quat_angle_deg(q[k - 1], q[k])
            out = quat_angle_deg(q[k], q[k + 1])
            bypass = quat_angle_deg(q[k - 1], q[k + 1])
            if into > POP_THRESHOLD_DEG and out > POP_THRESHOLD_DEG and bypass <= POP_THRESHOLD_DEG:
                spikes.append(k)
        if spikes:
            snapshot = list(q)
            for k in spikes:
                f = time_fraction(times, k, k - 1, k + 1)
                q[k] = slerp(snapshot[k - 1], snapshot[k + 1], f)
                changed.add(k)
            continue
        # --- 持続するポップ: 前後 ±WINDOW のウィンドウをSLERPで繋ぎ直す ---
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
            # 端に張り付く場合は反対側を広げ、最低でも4ステップ確保する。
            while hi - lo < 4 and (lo > 0 or hi < n - 1):
                if hi < n - 1:
                    hi += 1
                elif lo > 0:
                    lo -= 1
                else:
                    break
            windows.append([lo, hi])
        # 重なるウィンドウは1つにまとめる (アンカーが書き換えられないように)。
        merged = []
        for lo, hi in windows:
            if merged and lo <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], hi)
            else:
                merged.append([lo, hi])
        for lo, hi in merged:
            if hi - lo < 1:
                continue
            qa, qb = q[lo], q[hi]
            for k in range(lo + 1, hi):
                f = time_fraction(times, k, lo, hi)
                q[k] = slerp(qa, qb, f)
                changed.add(k)
    remaining = [
        (i, round(quat_angle_deg(q[i - 1], q[i]), 2))
        for i in range(1, n)
        if quat_angle_deg(q[i - 1], q[i]) > POP_THRESHOLD_DEG
    ]
    return q, changed, passes, remaining


def step_stats(values):
    """隣接ステップ角の (75°超数, 90°超数, 最大角°) を返す。"""
    over75 = over90 = 0
    max_ang = 0.0
    for i in range(1, len(values)):
        ang = quat_angle_deg(values[i - 1], values[i])
        max_ang = max(max_ang, ang)
        if ang > 75.0:
            over75 += 1
        if ang > 90.0:
            over90 += 1
    return over75, over90, max_ang


# ---------------------------------------------------------------- 本体
def polish(input_path, output_path):
    input_path = Path(input_path)
    output_path = Path(output_path)
    if input_path.resolve() == output_path.resolve():
        raise ValueError("入力と出力が同一パスです (元のGLBは上書きしません)")
    glb = GlbFile(input_path)
    gltf = glb.gltf
    node_names = [nd.get("name", f"node_{i}") for i, nd in enumerate(gltf.get("nodes", []))]

    # 回転出力アクセサごとの使用箇所 (クリップ, ノード, 補間, 入力アクセサ) を集める。
    usages = {}
    for anim in gltf.get("animations", []):
        samplers = anim.get("samplers", [])
        for ch in anim.get("channels", []):
            if ch["target"]["path"] != "rotation":
                continue
            sampler = samplers[ch["sampler"]]
            rec = usages.setdefault(sampler["output"], [])
            rec.append(
                (
                    anim.get("name", "?"),
                    node_names[ch["target"]["node"]],
                    sampler.get("interpolation", "LINEAR"),
                    sampler["input"],
                )
            )

    patched_bin = bytearray(glb.bin)
    sign_flips = 0
    protected_sign_flips_skipped = 0
    protected_tracks = 0
    target_stats = {
        "tracks": 0,
        "tracks_with_pops": 0,
        "before_over75": 0,
        "before_over90": 0,
        "after_over75": 0,
        "after_over90": 0,
        "before_max_deg": 0.0,
        "after_max_deg": 0.0,
        "frames_changed": 0,
        "remaining": [],
    }
    modified_accessors = []

    for acc_idx in sorted(usages):
        uses = usages[acc_idx]
        use_nodes = {u[1] for u in uses}
        protected = bool(use_nodes & PROTECTED_NODES)
        original = glb.read_accessor(acc_idx)

        if protected:
            # バウンド保護: 符号反転すら行わずバイナリのまま保持する。
            protected_tracks += len(uses)
            for i in range(1, len(original)):
                if quat_dot(original[i - 1], original[i]) < 0:
                    protected_sign_flips_skipped += 1
            continue

        # 1) 符号連続性の保証 (dot < 0 なら -q に統一)。
        values = [tuple(v) for v in original]
        for i in range(1, len(values)):
            if quat_dot(values[i - 1], values[i]) < 0:
                values[i] = tuple(-c for c in values[i])
                sign_flips += 1

        # 2) 対象ボーン (共有アクセサの場合は全使用箇所が対象の場合のみ) を平滑化。
        is_target = all(is_target_node(u[1]) for u in uses)
        if is_target:
            times = None
            try:
                times = [t[0] for t in glb.read_accessor(uses[0][3])]
            except Exception:
                times = None
            b75, b90, bmax = step_stats(values)
            smoothed, changed, _passes, remaining = smooth_track(values, times)
            a75, a90, amax = step_stats(smoothed)
            target_stats["tracks"] += 1
            if b75:
                target_stats["tracks_with_pops"] += 1
            target_stats["before_over75"] += b75
            target_stats["before_over90"] += b90
            target_stats["after_over75"] += a75
            target_stats["after_over90"] += a90
            target_stats["before_max_deg"] = max(target_stats["before_max_deg"], bmax)
            target_stats["after_max_deg"] = max(target_stats["after_max_deg"], amax)
            target_stats["frames_changed"] += len(
                [k for k in range(len(values)) if smoothed[k] != values[k]]
            )
            clip0, node0 = uses[0][0], uses[0][1]
            for frame_idx, ang in remaining:
                target_stats["remaining"].append(
                    {"clip": clip0, "node": node0, "frameIndex0based": frame_idx, "angleDeg": ang}
                )
            values = smoothed

        # 変更があったアクセサだけ、そのバイト範囲を書き戻す。
        if values != original:
            base, stride, count, ncomp = glb.accessor_layout(acc_idx)
            elem = 4 * ncomp
            for i, v in enumerate(values):
                struct.pack_into(f"<{ncomp}f", patched_bin, base + i * stride, *v)
            modified_accessors.append(acc_idx)

    # --- PowerbombRelease_B 着地後「股間浮き」修正: 仰向け大の字収束 ---
    # f_settle 以前 (バウンド波形) は触らない。f_settle..+18 で、PB の水平位置と
    # ヨーを維持したまま PiledriverSupine_B 最終フレームの大の字へ SLERP/線形補間し、
    # 以後はその姿勢を保持する。他クリップ・他ボーンのトラックは一切触らない。
    pb_spread: dict = {"applied": False}
    anim_by_name = {}
    for a in gltf.get("animations", []):
        anim_by_name[a.get("name", "")] = a
    if PB_SPREAD_CLIP in anim_by_name and SUPINE_REF_CLIP in anim_by_name:
        pb_anim = anim_by_name[PB_SPREAD_CLIP]
        sup_anim = anim_by_name[SUPINE_REF_CLIP]

        def channel_sampler(anim, node_name, path):
            for ch in anim.get("channels", []):
                if node_names[ch["target"]["node"]] == node_name and ch["target"]["path"] == path:
                    return anim["samplers"][ch["sampler"]]
            raise KeyError(f"{anim.get('name')} に {node_name}/{path} がありません")

        def read_patched(acc_idx):
            base, stride, count, ncomp = glb.accessor_layout(acc_idx)
            if stride == 4 * ncomp:
                flat = struct.unpack_from(f"<{count * ncomp}f", bytes(patched_bin), base)
                return [tuple(flat[i * ncomp:(i + 1) * ncomp]) for i in range(count)]
            return [
                struct.unpack_from(f"<{ncomp}f", bytes(patched_bin), base + i * stride)
                for i in range(count)
            ]

        def write_patched(acc_idx, values):
            base, stride, count, ncomp = glb.accessor_layout(acc_idx)
            assert len(values) == count
            for i, v in enumerate(values):
                struct.pack_into(f"<{ncomp}f", patched_bin, base + i * stride, *v)
            if acc_idx not in modified_accessors:
                modified_accessors.append(acc_idx)

        def read_times(acc_idx):
            """SCALAR時刻アクセサを直接読む (メインループの挙動は変えない)。"""
            acc = gltf["accessors"][acc_idx]
            assert acc["type"] == "SCALAR" and acc["componentType"] == FLOAT32
            view = gltf["bufferViews"][acc["bufferView"]]
            stride = view.get("byteStride", 4)
            base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
            return [
                struct.unpack_from("<f", bytes(patched_bin), base + i * stride)[0]
                for i in range(acc["count"])
            ]

        def stepped_sample(sampler, t):
            times = read_times(sampler["input"])
            values = read_patched(sampler["output"])
            idx = 0
            for i, tt in enumerate(times):
                if tt <= t:
                    idx = i
            return values[idx]

        # 共有アクセサでないこと (他クリップを巻き込まない) を保証する。
        all_output_uses = {}
        for a in gltf.get("animations", []):
            for ch in a.get("channels", []):
                out_acc = a["samplers"][ch["sampler"]]["output"]
                all_output_uses.setdefault(out_acc, []).append(a.get("name", "?"))
        for ch in pb_anim.get("channels", []):
            out_acc = pb_anim["samplers"][ch["sampler"]]["output"]
            assert all_output_uses.get(out_acc) == [PB_SPREAD_CLIP], (
                f"PB spread 対象アクセサ {out_acc} が共有されています: {all_output_uses.get(out_acc)}"
            )

        settle = PB_SETTLE_FRAME
        blend_end = settle + PB_BLEND_FRAMES
        pb_pelvis_rot_acc = channel_sampler(pb_anim, "pelvis", "rotation")["output"]
        pb_pelvis_trans_acc = channel_sampler(pb_anim, "pelvis", "translation")["output"]
        pb_times = read_times(channel_sampler(pb_anim, "pelvis", "rotation")["input"])
        assert len(pb_times) > blend_end, "PB クリップが短すぎます"
        sup_pelvis_rot_acc = channel_sampler(sup_anim, "pelvis", "rotation")["output"]
        sup_pelvis_trans_acc = channel_sampler(sup_anim, "pelvis", "translation")["output"]
        sup_times = read_times(channel_sampler(sup_anim, "pelvis", "rotation")["input"])

        root_pb_rot = normalize_quat(stepped_sample(channel_sampler(pb_anim, "root", "rotation"), pb_times[settle]))
        root_pb_trans = stepped_sample(channel_sampler(pb_anim, "root", "translation"), pb_times[settle])
        root_sup_rot = normalize_quat(stepped_sample(channel_sampler(sup_anim, "root", "rotation"), sup_times[-1]))
        root_sup_trans = stepped_sample(channel_sampler(sup_anim, "root", "translation"), sup_times[-1])

        pb_pelvis_rot = read_patched(pb_pelvis_rot_acc)
        sup_pelvis_rot_final = normalize_quat(read_patched(sup_pelvis_rot_acc)[-1])
        pb_pelvis_trans = read_patched(pb_pelvis_trans_acc)
        sup_pelvis_trans_final = read_patched(sup_pelvis_trans_acc)[-1]

        # ヨー維持: 仰向け参照ポーズ全体をワールドY軸で回し、PB の脊柱水平ヨーに合わせる。
        # 子ボーンの局所回転はそのまま参照値を使い、pelvis 局所だけヨー分を補正する
        # (ワールド姿勢 = ヨー回転した仰向け大の字、頭の向きは PB のまま)。
        pb_pelvis_world = quat_mul(root_pb_rot, normalize_quat(pb_pelvis_rot[settle]))
        sup_pelvis_world = quat_mul(root_sup_rot, sup_pelvis_rot_final)
        yaw_delta = normalize_yaw_delta_deg(
            quat_pelvis_yaw_deg(pb_pelvis_world) - quat_pelvis_yaw_deg(sup_pelvis_world)
        )
        target_pelvis_world = quat_mul(yaw_quat_about_y(yaw_delta), sup_pelvis_world)
        target_pelvis_local = normalize_quat(quat_mul(quat_conj_unit(root_pb_rot), target_pelvis_world))

        # pelvis 水平位置は PB の着地位置を維持 (ブレンド終了時点の PB pelvis XZ)、
        # 高さだけ仰向け参照の最終 pelvis ワールド Y へ落とす。
        sup_pelvis_world_pos = tuple(
            root_sup_trans[i] + quat_rotate_vec(root_sup_rot, sup_pelvis_trans_final)[i]
            for i in range(3)
        )
        pb_blendend_pos = tuple(
            root_pb_trans[i] + quat_rotate_vec(root_pb_rot, pb_pelvis_trans[blend_end])[i]
            for i in range(3)
        )
        target_pelvis_world_pos = (pb_blendend_pos[0], sup_pelvis_world_pos[1], pb_blendend_pos[2])
        target_pelvis_local_trans = quat_rotate_vec(
            quat_conj_unit(root_pb_rot),
            tuple(target_pelvis_world_pos[i] - root_pb_trans[i] for i in range(3)),
        )

        # 回転: pelvis はヨー補正済み目標、それ以外は仰向け最終局所回転を目標にする。
        pb_rot_nodes = []
        for ch in pb_anim.get("channels", []):
            if ch["target"]["path"] == "rotation":
                pb_rot_nodes.append(node_names[ch["target"]["node"]])
        for node_name in pb_rot_nodes:
            if node_name == "root":
                continue
            pb_sampler = channel_sampler(pb_anim, node_name, "rotation")
            values = read_patched(pb_sampler["output"])
            if len(values) != len(pb_times):
                continue  # 2キー定常トラック (ball 等) は参照と同じため不変。
            if node_name == "pelvis":
                target = target_pelvis_local
            else:
                sup_sampler = channel_sampler(sup_anim, node_name, "rotation")
                assert sup_sampler is not None, f"仰向け参照に {node_name} 回転がありません"
                target = normalize_quat(read_patched(sup_sampler["output"])[-1])
            start = normalize_quat(values[settle])
            if quat_dot(start, target) < 0.0:
                target = tuple(-c for c in target)
            new_values = list(values)
            for f in range(settle + 1, len(values)):
                t = min(1.0, (f - settle) / PB_BLEND_FRAMES)
                new_values[f] = target if t >= 1.0 else slerp(start, target, t)
            if new_values != values:
                write_patched(pb_sampler["output"], new_values)

        # pelvis 並進: 水平位置 (XZ) は PB 着地位置を維持し、高さのみ参照へ線形補間。
        start_trans = pb_pelvis_trans[settle]
        new_trans = list(pb_pelvis_trans)
        for f in range(settle + 1, len(new_trans)):
            t = min(1.0, (f - settle) / PB_BLEND_FRAMES)
            if t >= 1.0:
                new_trans[f] = tuple(target_pelvis_local_trans)
            else:
                new_trans[f] = tuple(
                    start_trans[i] + (target_pelvis_local_trans[i] - start_trans[i]) * t
                    for i in range(3)
                )
        if new_trans != pb_pelvis_trans:
            write_patched(pb_pelvis_trans_acc, new_trans)

        pb_spread = {
            "applied": True,
            "settleFrame0based": settle,
            "settleTimeSec": round(float(pb_times[settle]), 6),
            "blendEndFrame0based": blend_end,
            "blendEndTimeSec": round(float(pb_times[blend_end]), 6),
            "frames": len(pb_times),
            "yawDeltaDeg": round(float(yaw_delta), 4),
            "pelvisRotAngleSettleToTargetDeg": round(
                float(quat_angle_deg(pb_pelvis_rot[settle], target_pelvis_local)), 4
            ),
            "targetPelvisWorldPos": [round(float(x), 6) for x in target_pelvis_world_pos],
            "supineRefPelvisWorldY": round(float(sup_pelvis_world_pos[1]), 6),
            "pelvisRotAccessor": pb_pelvis_rot_acc,
            "pelvisTransAccessor": pb_pelvis_trans_acc,
        }

    # 出力は元のファイルバイト列のコピーにBINパッチだけ適用する。
    # (ヘッダ・JSONチャンク・未変更BINバイトは完全同一になる)
    out_data = bytearray(glb.data)
    assert glb.bin_offset is not None
    out_data[glb.bin_offset:glb.bin_offset + glb.bin_length] = patched_bin
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(bytes(out_data))

    # ---- 検証: 保護トラックのバイト同一性とサイズ一致 ----
    # 例外: PowerbombRelease_B の pelvis 回転/並進だけ、f_settle より後の収束分のみ変更可。
    # root と他全クリップの pelvis は従来どおり完全不変を検証する。
    verify = GlbFile(output_path)
    assert verify.json_chunk == glb.json_chunk, "JSONチャンクが変わっています"
    protected_ok = True
    pb_pelvis_accs = set()
    if pb_spread.get("applied"):
        pb_pelvis_accs = {pb_spread["pelvisRotAccessor"], pb_spread["pelvisTransAccessor"]}
    for acc_idx, uses in usages.items():
        if acc_idx in pb_pelvis_accs:
            continue
        if {u[1] for u in uses} & PROTECTED_NODES:
            lo, hi = glb.accessor_byte_range(acc_idx)
            if bytes(patched_bin[lo:hi]) != glb.bin[lo:hi]:
                protected_ok = False
    # root/pelvis の並進・scale トラックも (そもそも触っていないが) 同一であること。
    for anim in gltf.get("animations", []):
        samplers = anim.get("samplers", [])
        for ch in anim.get("channels", []):
            if node_names[ch["target"]["node"]] in PROTECTED_NODES:
                acc_idx = samplers[ch["sampler"]]["output"]
                if acc_idx in pb_pelvis_accs:
                    continue
                lo, hi = glb.accessor_byte_range(acc_idx)
                if bytes(patched_bin[lo:hi]) != glb.bin[lo:hi]:
                    protected_ok = False
    # PB pelvis は f_settle 以前 (バウンド波形) がバイト同一であること。
    if pb_spread.get("applied"):
        settle = pb_spread["settleFrame0based"]
        for acc_idx in pb_pelvis_accs:
            base, stride, count, ncomp = glb.accessor_layout(acc_idx)
            prefix_end = base + settle * stride + 4 * ncomp
            if bytes(patched_bin[base:prefix_end]) != glb.bin[base:prefix_end]:
                protected_ok = False
    assert protected_ok, "保護トラック (pelvis/root) のバイトが変わっています"
    assert len(out_data) == len(glb.data), "出力サイズが入力と一致しません"

    sha_in = hashlib.sha256(glb.data).hexdigest()
    sha_out = hashlib.sha256(bytes(out_data)).hexdigest()
    print("=" * 78)
    print("Manny-25 pop polish (pure Python)")
    print(f"  IN  : {input_path} ({len(glb.data)} bytes) sha256={sha_in}")
    print(f"  OUT : {output_path} ({len(out_data)} bytes) sha256={sha_out}")
    print(f"  sign flips applied (non-protected rotation tracks): {sign_flips}")
    print(f"  protected tracks skipped: {protected_tracks} channels "
          f"(would-be sign flips left untouched: {protected_sign_flips_skipped})")
    print(f"  modified accessors: {len(modified_accessors)}")
    print("[Target limb rotation tracks]")
    print(f"  tracks={target_stats['tracks']}  tracks_with_pops>75deg={target_stats['tracks_with_pops']}")
    print(f"  steps >75deg: {target_stats['before_over75']} -> {target_stats['after_over75']}")
    print(f"  steps >90deg: {target_stats['before_over90']} -> {target_stats['after_over90']}")
    print(f"  max step angle: {target_stats['before_max_deg']:.2f}deg -> {target_stats['after_max_deg']:.2f}deg")
    print(f"  frames rewritten by smoothing: {target_stats['frames_changed']}")
    if target_stats["remaining"]:
        print(f"  REMAINING >75deg steps: {len(target_stats['remaining'])}")
        for r in target_stats["remaining"]:
            print(f"    {r['clip']} {r['node']} frameIdx0={r['frameIndex0based']} angle={r['angleDeg']}deg")
    else:
        print("  remaining >75deg steps: 0")
    print("  protected (pelvis/root) byte-identical: OK (PB pelvis は f_settle 以前のみ同一)")
    if pb_spread.get("applied"):
        print(
            f"  PB spread: settle=f{pb_spread['settleFrame0based']} t={pb_spread['settleTimeSec']}s "
            f"blendEnd=f{pb_spread['blendEndFrame0based']} t={pb_spread['blendEndTimeSec']}s "
            f"yawDelta={pb_spread['yawDeltaDeg']}deg "
            f"pelvisWorldY->{pb_spread['targetPelvisWorldPos'][1]}m "
            f"pelvisXZ={pb_spread['targetPelvisWorldPos'][0]:.3f},{pb_spread['targetPelvisWorldPos'][2]:.3f}"
        )
    print("  JSON chunk identical / file size identical: OK")
    print("=" * 78)
    return {
        "input": str(input_path),
        "output": str(output_path),
        "sha256_in": sha_in,
        "sha256_out": sha_out,
        "sign_flips": sign_flips,
        "protected_sign_flips_skipped": protected_sign_flips_skipped,
        "protected_tracks": protected_tracks,
        "modified_accessors": len(modified_accessors),
        "target": target_stats,
        "pb_spread": pb_spread,
    }


def main(argv=None):
    here = Path(__file__).resolve()
    default_in = here.parent.parent / "assets" / "models" / "wrestler_m25.glb"
    default_out = here.parent.parent / "assets" / "models" / "wrestler_m25_polished.glb"
    parser = argparse.ArgumentParser(description="Manny-25 腕ポップ自動スムージング (純Python / Blender不使用)")
    parser.add_argument("--in", dest="input_path", default=str(default_in), help="入力 GLB (既定: assets/models/wrestler_m25.glb)")
    parser.add_argument("--out", dest="output_path", default=str(default_out), help="出力 GLB (既定: assets/models/wrestler_m25_polished.glb)")
    args = parser.parse_args(argv)
    polish(args.input_path, args.output_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
