# -*- coding: utf-8 -*-
"""Manny-25 (wrestler_m25.glb) 全53クリップの関節品質・ループ滑らかさ・バウンド自動監査。

純 Python 標準ライブラリのみで GLB を直接解析する (Blender 不使用 / numpy 不要)。
既存の GLB や JS には一切触らない (読み取り専用)。

計測項目:
  1. loopGapDeg
     Loco_Idle / Loco_Walk / Loco_Sprint / Loco_JumpLoop / Walk について、
     1フレーム目 (先頭サンプル) と最終フレーム (最終サンプル) の全ボーン回転の
     最大角差 (度)。 q1,q2 の角差 = 2*acos(|dot(q1,q2)|)。
  2. maxAngVelDegPerSec
     全クリップについて、各ボーン回転トラックの隣接サンプル間角速度 (度/秒) の最大値と
     発生ボーン名・フレーム番号 (後側フレームの 1-based 番号と 0-based index の両方)。
  3. victimPelvisRangeM / victimHeadRangeM (受け手クリップ *_B のみ)
     FK (順運動学) で pelvis と Head のワールド高さ Y 推移を求め、
     「後半の着地後バウンド振幅」を計測する。主定義 (後半版):
       tail = Y[n//2:] (後半), minIdx = tail 内の最小位置,
       victim*RangeM = max(tail[minIdx:]) - tail[minIdx]
     つまり後半の最底点からその後に到達する最高点までの上昇幅 (落下後の跳ね返り)。
     比較用に、旧 build_wrestler_m25.py の定義 (n//3 以降・局所Y) を FK Y で再計算した
     victim*BounceFromThirdM と、後半レンジ (max-min) も併記する。
  4. 改善優先リスト (priority)
     ループギャップ降順 / 角速度スパイク降順 / 受け手バウンド昇順。

実行:
  python D:\\スマホゲーム工房\\muscle-detective\\tools\\audit_m25_motion.py
  既定出力先: D:\\MuscleDetective\\runs\\tinsel_motion_audit\\audit_report.json
  上書き: --glb <path> --out <path>

サンプリング方針:
  各クリップの正準タイムラインは「最長の入力アクセサの時刻列」。
  全チャンネルを glTF 補間規則 (LINEAR は quaternion slerp / 並進・scale は lerp、
  STEP は保持) でその時刻にサンプルしてから計測する。
  Blender 書き出しの STEP / 2キー定常トラックもこの規則で再生時の値になる。
"""

import argparse
import bisect
import json
import math
import struct
import sys
from datetime import datetime, timezone
from pathlib import Path

LOOP_CLIPS = ["Loco_Idle", "Loco_Walk", "Loco_Sprint", "Loco_JumpLoop", "Walk"]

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
        if json_type != 0x4E4F534A:  # JSON
            raise ValueError("先頭チャンクが JSON ではありません")
        self.gltf = json.loads(data[20:20 + json_len].decode("utf-8"))
        off = 20 + json_len
        self.bin = b""
        while off + 8 <= len(data):
            chunk_len, chunk_type = struct.unpack_from("<II", data, off)
            if chunk_type == 0x004E4942:  # BIN
                self.bin = data[off + 8:off + 8 + chunk_len]
                break
            off += 8 + chunk_len
        # 本 GLB は単一バッファ (埋め込み BIN) のみ。外部 URI バッファは対象外として明示的に失敗させる。
        for buf in self.gltf.get("buffers", []):
            if "uri" in buf:
                raise ValueError("外部 URI バッファを持つ GLB はこの監査ツールでは扱えません")

    def read_accessor(self, accessor_idx):
        """アクセサをタプルのリストで返す (tightly packed は一括 unpack で高速化)。"""
        acc = self.gltf["accessors"][accessor_idx]
        comp_type = acc["componentType"]
        fmt = COMPONENT_FORMAT[comp_type]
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
        return values


# ---------------------------------------------------------------- 四元数
def normalize_quat(q):
    n = math.sqrt(sum(c * c for c in q)) or 1.0
    return tuple(c / n for c in q)


def quat_angle_deg(q1, q2):
    dot = abs(sum(a * b for a, b in zip(normalize_quat(q1), normalize_quat(q2))))
    dot = min(1.0, max(-1.0, dot))
    return math.degrees(2.0 * math.acos(dot))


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


def quat_to_rot3(q):
    x, y, z, w = normalize_quat(q)
    return (
        (1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)),
        (2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)),
        (2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)),
    )


def mat3_mul(a, b):
    return tuple(
        tuple(sum(a[r][k] * b[k][c] for k in range(3)) for c in range(3))
        for r in range(3)
    )


def local_matrix(translation, rotation, scale):
    """glTF ローカル行列 M = T * R * S を (3x3線形部, 並進) で返す。"""
    r = quat_to_rot3(rotation)
    m = tuple(tuple(r[i][j] * scale[j] for j in range(3)) for i in range(3))
    return m, tuple(translation)


def compose(parent_m, parent_t, local_m, local_t):
    world_t = tuple(
        sum(parent_m[i][k] * local_t[k] for k in range(3)) + parent_t[i] for i in range(3)
    )
    return mat3_mul(parent_m, local_m), world_t


# ---------------------------------------------------------------- トラックサンプル
class Track:
    def __init__(self, glb, sampler, is_rotation):
        self.times = [t[0] for t in glb.read_accessor(sampler["input"])]
        self.values = glb.read_accessor(sampler["output"])
        self.interpolation = sampler.get("interpolation", "LINEAR")
        self.is_rotation = is_rotation

    def sample(self, t):
        times = self.times
        values = self.values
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


# ---------------------------------------------------------------- バウンド統計
def bounce_stats(ys, times, start_idx):
    """tail = ys[start_idx:] の最底点からその後の最高点までの上昇幅と関連値を返す。"""
    n = len(ys)
    start_idx = max(0, min(start_idx, n - 1)) if n else 0
    tail = ys[start_idx:]
    if not tail:
        return None
    min_rel = min(range(len(tail)), key=lambda i: tail[i])
    min_abs = start_idx + min_rel
    after_min = tail[min_rel:]
    peak_rel = max(range(len(after_min)), key=lambda i: after_min[i])
    return {
        "tailStartFrameIndex0based": start_idx,
        "tailStartTimeSec": round(float(times[start_idx]), 6) if times else None,
        "minY": round(float(tail[min_rel]), 6),
        "minFrameIndex0based": min_abs,
        "minFrame": min_abs + 1,
        "minTimeSec": round(float(times[min_abs]), 6) if times else None,
        "peakAfterMinY": round(float(after_min[peak_rel]), 6),
        "peakFrameIndex0based": min_abs + peak_rel,
        "peakTimeSec": round(float(times[min_abs + peak_rel]), 6) if times else None,
        "bounceM": round(float(max(after_min) - tail[min_rel]), 6),
        "tailRangeM": round(float(max(tail) - min(tail)), 6),
    }


def series_summary(ys):
    if not ys:
        return {"min": None, "max": None, "range": None, "first": None, "last": None}
    return {
        "min": round(float(min(ys)), 6),
        "max": round(float(max(ys)), 6),
        "range": round(float(max(ys) - min(ys)), 6),
        "first": round(float(ys[0]), 6),
        "last": round(float(ys[-1]), 6),
    }


# ---------------------------------------------------------------- 本体
def audit(glb_path):
    glb = Glb(glb_path)
    gltf = glb.gltf
    nodes = gltf.get("nodes", [])
    node_names = [n.get("name", f"node_{i}") for i, n in enumerate(nodes)]

    parent = {}
    for i, node in enumerate(nodes):
        for child in node.get("children", []):
            parent[child] = i

    # シーンルートから深さ優先で親-before-子順を作る (存在しない孤立ノードも後段に付ける)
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

    pelvis_idx = node_names.index("pelvis") if "pelvis" in node_names else None
    head_idx = node_names.index("Head") if "Head" in node_names else None

    clips = []
    for anim in gltf.get("animations", []):
        samplers = anim.get("samplers", [])
        channels = anim.get("channels", [])

        # 正準タイムライン: 最長サンプラーの時刻列 (同長なら pelvis 回転を優先)
        def sampler_len(s):
            return gltf["accessors"][s["input"]]["count"]

        max_len = max((sampler_len(s) for s in samplers), default=0)
        canonical_sampler = None
        for ch in channels:
            if node_names[ch["target"]["node"]] == "pelvis" and ch["target"]["path"] == "rotation":
                s = samplers[ch["sampler"]]
                if sampler_len(s) == max_len:
                    canonical_sampler = s
                    break
        if canonical_sampler is None:
            for s in samplers:
                if sampler_len(s) == max_len and s.get("interpolation", "LINEAR") == "LINEAR":
                    canonical_sampler = s
                    break
        if canonical_sampler is None and samplers:
            canonical_sampler = max(samplers, key=sampler_len)
        times = [t[0] for t in glb.read_accessor(canonical_sampler["input"])] if canonical_sampler else []
        frame_count = len(times)

        # トラックを正準時刻でサンプルした行列群を作る
        rot_series = {}     # node_idx -> [quat, ...]
        trans_series = {}   # node_idx -> [vec3, ...]
        scale_series = {}   # node_idx -> [vec3, ...]
        for ch in channels:
            node_idx = ch["target"]["node"]
            path = ch["target"]["path"]
            if path not in ("rotation", "translation", "scale"):
                continue
            track = Track(glb, samplers[ch["sampler"]], is_rotation=(path == "rotation"))
            series = track.sample_series(times)
            if path == "rotation":
                rot_series[node_idx] = [normalize_quat(q) if q else q for q in series]
            elif path == "translation":
                trans_series[node_idx] = series
            else:
                scale_series[node_idx] = series

        # --- 角速度スパイクとループギャップ ---
        velocities = []
        best = None  # (vel, bone, frame_idx0based_of_later, angle_deg, time_sec)
        loop_per_bone = {}
        step_over_90 = 0
        step_over_30 = 0
        for node_idx, series in rot_series.items():
            bone = node_names[node_idx]
            if frame_count >= 2:
                loop_per_bone[bone] = quat_angle_deg(series[0], series[-1])
            for i in range(1, len(series)):
                dt = times[i] - times[i - 1]
                if dt <= 0:
                    continue
                ang = quat_angle_deg(series[i - 1], series[i])
                if ang > 90.0:
                    step_over_90 += 1
                if ang > 30.0:
                    step_over_30 += 1
                vel = ang / dt
                velocities.append(vel)
                if best is None or vel > best[0]:
                    best = (vel, bone, i, ang, times[i])
        velocities_sorted = sorted(velocities)

        def percentile(p):
            if not velocities_sorted:
                return None
            k = min(len(velocities_sorted) - 1, int(round(p * (len(velocities_sorted) - 1))))
            return round(float(velocities_sorted[k]), 4)

        is_loop_clip = anim["name"] in LOOP_CLIPS
        if is_loop_clip and loop_per_bone:
            loop_bone = max(loop_per_bone, key=lambda b: loop_per_bone[b])
            loop_gap_deg = round(float(loop_per_bone[loop_bone]), 4)
            top_loop = sorted(loop_per_bone.items(), key=lambda kv: -kv[1])[:5]
        else:
            loop_bone = None
            loop_gap_deg = None
            top_loop = []
        pelvis_trans_gap = None
        if is_loop_clip and pelvis_idx in trans_series and frame_count >= 2:
            a = trans_series[pelvis_idx][0]
            b = trans_series[pelvis_idx][-1]
            pelvis_trans_gap = round(float(math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))), 6)

        # --- FK: pelvis / Head ワールドY ---
        pelvis_ys = []
        head_ys = []
        if pelvis_idx is not None and head_idx is not None and frame_count:
            for fi in range(frame_count):
                world = {}
                for node_idx in order:
                    node = nodes[node_idx]
                    t = trans_series.get(node_idx, [None] * frame_count)[fi] if node_idx in trans_series else node.get("translation", [0.0, 0.0, 0.0])
                    r = rot_series.get(node_idx, [None] * frame_count)[fi] if node_idx in rot_series else node.get("rotation", [0.0, 0.0, 0.0, 1.0])
                    s = scale_series.get(node_idx, [None] * frame_count)[fi] if node_idx in scale_series else node.get("scale", [1.0, 1.0, 1.0])
                    if "matrix" in node and node_idx not in rot_series and node_idx not in trans_series and node_idx not in scale_series:
                        mflat = node["matrix"]  # column-major
                        local_m = tuple(tuple(float(mflat[c * 4 + r]) for c in range(3)) for r in range(3))
                        local_t = tuple(float(mflat[12 + r]) for r in range(3))
                    else:
                        local_m, local_t = local_matrix(t, r, s)
                    if node_idx in parent and parent[node_idx] in world:
                        pm, pt = world[parent[node_idx]]
                        world[node_idx] = compose(pm, pt, local_m, local_t)
                    else:
                        world[node_idx] = (local_m, tuple(local_t))
                pelvis_ys.append(world[pelvis_idx][1][1])
                head_ys.append(world[head_idx][1][1])

        dts = [times[i] - times[i - 1] for i in range(1, len(times)) if times[i] > times[i - 1]]
        median_dt = sorted(dts)[len(dts) // 2] if dts else None

        entry = {
            "name": anim["name"],
            "index": len(clips),
            "frameCount": frame_count,
            "startTimeSec": round(float(times[0]), 6) if times else None,
            "endTimeSec": round(float(times[-1]), 6) if times else None,
            "durationSec": round(float(times[-1] - times[0]), 6) if len(times) >= 2 else 0.0,
            "medianDtSec": round(float(median_dt), 6) if median_dt else None,
            "fpsApprox": round(1.0 / median_dt, 4) if median_dt else None,
            "boneCount": len(rot_series),
            "loopGapDeg": loop_gap_deg,
            "loopGapBone": loop_bone,
            "loopGapTopBones": [
                {"bone": b, "angleDeg": round(float(v), 4)} for b, v in top_loop
            ] if is_loop_clip else None,
            "loopPelvisTranslationGapM": pelvis_trans_gap,
            "maxAngVelDegPerSec": round(float(best[0]), 4) if best else None,
            "maxAngVelBone": best[1] if best else None,
            "maxAngVelFrame": (best[2] + 1) if best else None,
            "maxAngVelFrameIndex0based": best[2] if best else None,
            "maxAngVelTimeSec": round(float(best[4]), 6) if best else None,
            "maxAngVelStepAngleDeg": round(float(best[3]), 4) if best else None,
            "angVelMedianDegPerSec": percentile(0.50),
            "angVelP95DegPerSec": percentile(0.95),
            "angVelStepOver90Count": step_over_90,
            "angVelStepOver30Count": step_over_30,
            "pelvisWorldY": series_summary(pelvis_ys),
            "headWorldY": series_summary(head_ys),
            "victimPelvisRangeM": None,
            "victimHeadRangeM": None,
        }

        if anim["name"].endswith("_B") and pelvis_ys:
            pelvis_half = bounce_stats(pelvis_ys, times, len(pelvis_ys) // 2)
            head_half = bounce_stats(head_ys, times, len(head_ys) // 2)
            pelvis_third = bounce_stats(pelvis_ys, times, len(pelvis_ys) // 3)
            head_third = bounce_stats(head_ys, times, len(head_ys) // 3)
            pelvis_global = bounce_stats(pelvis_ys, times, 0)
            head_global = bounce_stats(head_ys, times, 0)
            assert pelvis_half and head_half and pelvis_third and head_third and pelvis_global and head_global
            entry["victimPelvisRangeM"] = pelvis_half["bounceM"]
            entry["victimHeadRangeM"] = head_half["bounceM"]
            entry["victimPelvisBounceM"] = pelvis_half["bounceM"]
            entry["victimHeadBounceM"] = head_half["bounceM"]
            entry["victimPelvisSecondHalfRangeM"] = pelvis_half["tailRangeM"]
            entry["victimHeadSecondHalfRangeM"] = head_half["tailRangeM"]
            entry["victimPelvisBounceFromThirdM"] = pelvis_third["bounceM"]
            entry["victimHeadBounceFromThirdM"] = head_third["bounceM"]
            entry["victimPelvisGlobalBounceM"] = pelvis_global["bounceM"]
            entry["victimHeadGlobalBounceM"] = head_global["bounceM"]
            entry["victimPelvisPostLanding"] = pelvis_half
            entry["victimHeadPostLanding"] = head_half
            entry["victimPelvisPostThird"] = pelvis_third
            entry["victimHeadPostThird"] = head_third
            entry["pelvisWorldYSeries"] = [round(float(y), 6) for y in pelvis_ys]
            entry["headWorldYSeries"] = [round(float(y), 6) for y in head_ys]

        clips.append(entry)

    victim_names = [c["name"] for c in clips if c["name"].endswith("_B")]
    priority = {
        "loopGapDescending": [
            {"clip": c["name"], "loopGapDeg": c["loopGapDeg"], "bone": c["loopGapBone"]}
            for c in sorted(
                (c for c in clips if c["loopGapDeg"] is not None),
                key=lambda c: -c["loopGapDeg"],
            )
        ],
        "angVelDescending": [
            {
                "clip": c["name"],
                "maxAngVelDegPerSec": c["maxAngVelDegPerSec"],
                "bone": c["maxAngVelBone"],
                "frame": c["maxAngVelFrame"],
                "timeSec": c["maxAngVelTimeSec"],
            }
            for c in sorted(clips, key=lambda c: -(c["maxAngVelDegPerSec"] or 0.0))
        ],
        "victimBounceAscending": [
            {
                "clip": c["name"],
                "victimPelvisRangeM": c["victimPelvisRangeM"],
                "victimHeadRangeM": c["victimHeadRangeM"],
            }
            for c in sorted(
                (c for c in clips if c["name"].endswith("_B")),
                key=lambda c: (c["victimPelvisRangeM"] if c["victimPelvisRangeM"] is not None else 0.0),
            )
        ],
    }

    report = {
        "tool": "tools/audit_m25_motion.py",
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "glbPath": str(Path(glb_path).resolve()),
        "glbSizeBytes": Path(glb_path).stat().st_size,
        "clipCount": len(clips),
        "victimClipCount": len(victim_names),
        "victimClips": victim_names,
        "loopClips": LOOP_CLIPS,
        "nodes": node_names,
        "definitions": {
            "sampling": "各クリップの正準タイムラインは最長サンプラーの時刻列。全チャンネルをglTF補間規則(LINEARは四元数slerp/並進・scaleはlerp、STEPは保持)でサンプルして計測。",
            "loopGapDeg": "対象5クリップについて先頭サンプルと最終サンプルの全ボーン回転角差2*acos(|dot|)の最大値(度)。対象外クリップはnull。",
            "maxAngVelDegPerSec": "各ボーンの隣接サンプル間角差をdt(秒)で割った最大値(度/秒)。frameは後側フレームの1-based番号、frameIndex0basedは0-based index。",
            "fk": "ノード階層を親から順に T*R*S ローカル行列で合成したワールド変換。pelvis/Headのワールド並進Yを高さとする。",
            "victimPelvisRangeM/victimHeadRangeM": "受け手クリップ(*_B)のみ。後半tail=Y[n//2:]の最底点からそれ以降の最高点までの上昇幅(m)=着地後バウンド振幅の主定義。別名victimPelvisBounceM/victimHeadBounceMも同値で併記。",
            "victimPelvisSecondHalfRangeM": "後半tail内のmax-min(m)。victimPelvisRangeMとは別定義のため分離して併記。",
            "victim*PostThird": "旧build_wrestler_m25.pyのtail開始位置(n//3)をFKワールドYで再計算した比較用値。旧manifestのvictimBounceMは局所Y版である点に注意。",
            "victim*GlobalBounceM": "全期間の最底点からその後の最高点までの上昇幅(m)。着地が後半にズレるクリップで後半定義が0になる場合の補助指標。",
            "angVelStepOver90Count/Over30Count": "隣接フレーム間の回転角が90度(30fpsで2700deg/s)/30度(900deg/s)を超えたステップ数。1フレームで90度超は人体の関節運動として不自然なポップの目安。",
        },
        "clips": clips,
        "priority": priority,
    }
    return report


def print_summary(report, out_path):
    clips = report["clips"]
    print("=" * 78)
    print(f"M25 motion audit: {report['clipCount']} clips  /  victim (*_B) {report['victimClipCount']} clips")
    print(f"  GLB : {report['glbPath']}")
    print(f"  OUT : {out_path}")
    print("-" * 78)
    print("[Loop gap] 先頭-最終フレーム最大回転角差 (deg)")
    for row in report["priority"]["loopGapDescending"]:
        print(f"  {row['clip']:<16s} {row['loopGapDeg']:9.4f} deg   bone={row['bone']}")
    print("[AngVel spike TOP10] 最大関節角速度 (deg/s)")
    for row in report["priority"]["angVelDescending"][:10]:
        print(f"  {row['clip']:<28s} {row['maxAngVelDegPerSec']:10.2f} deg/s  bone={row['bone']} frame={row['frame']} t={row['timeSec']}s")
    print("[Victim bounce ASC] 後半 最底点->その後最高点 の上昇幅 (m)  小さい順")
    for row in report["priority"]["victimBounceAscending"]:
        print(f"  {row['clip']:<28s} pelvis={row['victimPelvisRangeM']:.4f} m  head={row['victimHeadRangeM']:.4f} m")
    print("-" * 78)
    print(f"Written: {out_path}  ({report['clipCount']} clips)")


def main(argv=None):
    here = Path(__file__).resolve()
    default_glb = here.parent.parent / "assets" / "models" / "wrestler_m25.glb"
    default_out = Path(r"D:\MuscleDetective\runs\tinsel_motion_audit\audit_report.json")
    parser = argparse.ArgumentParser(description="Manny-25 全53クリップ自動監査 (純Python / Blender不使用)")
    parser.add_argument("--glb", default=str(default_glb), help="対象 GLB (既定: assets/models/wrestler_m25.glb)")
    parser.add_argument("--out", default=str(default_out), help="出力 JSON (既定: D:\\MuscleDetective\\runs\\tinsel_motion_audit\\audit_report.json)")
    args = parser.parse_args(argv)

    report = audit(args.glb)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print_summary(report, out_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
