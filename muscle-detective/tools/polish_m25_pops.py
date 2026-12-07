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

    # 出力は元のファイルバイト列のコピーにBINパッチだけ適用する。
    # (ヘッダ・JSONチャンク・未変更BINバイトは完全同一になる)
    out_data = bytearray(glb.data)
    assert glb.bin_offset is not None
    out_data[glb.bin_offset:glb.bin_offset + glb.bin_length] = patched_bin
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(bytes(out_data))

    # ---- 検証: 保護トラックのバイト同一性とサイズ一致 ----
    verify = GlbFile(output_path)
    assert verify.json_chunk == glb.json_chunk, "JSONチャンクが変わっています"
    protected_ok = True
    for acc_idx, uses in usages.items():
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
                lo, hi = glb.accessor_byte_range(acc_idx)
                if bytes(patched_bin[lo:hi]) != glb.bin[lo:hi]:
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
    print("  protected (pelvis/root) byte-identical: OK")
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
