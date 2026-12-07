"""
筋肉探偵 Phase 2: Manny 65骨 → WebGL用 25骨中量リグ（指間引き）＆ 30fps バウンド完全保持 GLB パッカー。

特徴:
- オーサリング正本（65骨 Manny GLB）の非指 25骨（鎖骨・spine_01..03・neck_01・Head・手首・足先）を
  100% 無劣化で温存し、指40骨のウェイトだけを hand_l / hand_r へ合算して削除する。
- Blender リターゲットや 24fps 間引き・強制 ground() を一切行わないため、
  元モーション 30fps の受け手バウンド（頭部遅れ跳ね返り・全身バンプ・ラグドール波形）が
  誤差 0.0000m で完全に保持される。
- 同時に全受け手クリップのバウンド振幅・元 GLB との差分を自動監査して JSON レポートを出力する。
"""

import json
import math
import pathlib
import struct
from typing import Dict, List, Tuple

FINGER_KEYWORDS = ("thumb", "index", "middle", "ring", "pinky")

BASE_BODY_GLB = pathlib.Path(r"d:\スマホゲーム工房\muscle-detective\assets\glbs\powerbomb_v2b.glb")
OUT_GLB = pathlib.Path(r"d:\スマホゲーム工房\muscle-detective\assets\models\wrestler_m25.glb")
OUT_MANIFEST = pathlib.Path(r"d:\スマホゲーム工房\muscle-detective\assets\models\wrestler_m25_manifest.json")

# 統合する全モーション資産（すべて共通 65骨 Manny リグ・30fps）
PAIRED_SINGLE_FILE_MOVES = [
    # (id, category, path, playerFreeRatio)
    ("PowerbombSlam", "throw", r"d:\スマホゲーム工房\muscle-detective\assets\glbs\powerbomb_v2b.glb", 0.44),
    ("PowerbombRelease", "throw", r"d:\スマホゲーム工房\muscle-detective\assets\glbs\powerbomb_ragdoll.glb", 0.38),
    ("GermanSuplex", "throw", r"d:\スマホゲーム工房\muscle-detective\assets\glbs\german_v4.glb", 0.56),
    ("Chokeslam", "throw", r"d:\スマホゲーム工房\muscle-detective\assets\glbs\chokeslam_v2c.glb", 0.62),
    ("ChokeslamRagdoll", "throw", r"d:\スマホゲーム工房\muscle-detective\assets\glbs\chokeslam_ragdoll.glb", 0.62),
    ("BackdropBridge", "throw", r"d:\スマホゲーム工房\muscle-detective\assets\glbs\backdrop_bridge.glb", 0.68),
    ("SchmidtBackbreaker", "throw", r"d:\スマホゲーム工房\muscle-detective\assets\glbs\schmidt_v8.glb", 0.68),
    ("ArmBreaker", "submission", r"d:\スマホゲーム工房\muscle-detective\assets\glbs\armbreaker_v2.glb", 0.78),
    # ダウン技7種（最新合格版）
    ("DownStomp", "down_strike", r"d:\grokbot_share\down_moves_v1\down_stomp_v2\down_stomp_v2.glb", 0.80),
    ("DownKneeDrop", "down_strike", r"d:\grokbot_share\down_moves_v1\down_knee_drop_v3\down_knee_drop_v3.glb", 0.80),
    ("DownElbowDrop", "down_strike", r"d:\grokbot_share\down_moves_v1\down_elbow_drop_v5\down_elbow_drop_v5.glb", 0.80),
    ("DownCamelClutch", "down_submission", r"d:\grokbot_share\down_moves_v1\camel_clutch_v4\camel_clutch_v4.glb", 0.82),
    ("DownBostonCrab", "down_submission", r"d:\grokbot_share\down_moves_v1\boston_crab_v6\boston_crab_v6.glb", 0.82),
    ("DownAchillesLock", "down_submission", r"d:\grokbot_share\down_moves_v1\achilles_lock_v4\achilles_lock_v4.glb", 0.82),
    ("DownSleeperHold", "down_submission", r"d:\grokbot_share\down_moves_v1\sleeper_hold_v4\sleeper_hold_v4.glb", 0.82),
]

PAIRED_SPLIT_FILE_MOVES = [
    # (id, category, path_A, path_B, playerFreeRatio)
    (
        "PiledriverProne", "throw",
        r"d:\MuscleDetective\runs\piledriver_sol\final\prone\PileDriver_A.glb",
        r"d:\MuscleDetective\runs\piledriver_sol\final\prone\PileDriver_B.glb",
        0.58,
    ),
    (
        "PiledriverPronePain", "throw",
        r"d:\MuscleDetective\runs\piledriver_sol\final\prone_pain\PileDriver_A.glb",
        r"d:\MuscleDetective\runs\piledriver_sol\final\prone_pain\PileDriver_B.glb",
        0.46,
    ),
    (
        "PiledriverSupine", "throw",
        r"d:\MuscleDetective\runs\piledriver_sol\final\supine_spread\PileDriver_A.glb",
        r"d:\MuscleDetective\runs\piledriver_sol\final\supine_spread\PileDriver_B.glb",
        0.58,
    ),
    (
        "PiledriverSupinePain", "throw",
        r"d:\MuscleDetective\runs\piledriver_sol\final\supine_pain\PileDriver_A.glb",
        r"d:\MuscleDetective\runs\piledriver_sol\final\supine_pain\PileDriver_B.glb",
        0.46,
    ),
]

SOLO_PAIN_CLIPS = [
    ("Walk", r"d:\MuscleDetective\runs\manny_walk_v1\out\hm_BEST_walk_v1_iter08.glb"),
    ("Pain_HeadHoldProne", r"d:\MuscleDetective\runs\piledriver_sol\parts\head_hold_pain\HeadHoldPain_Prone.glb"),
    ("Pain_HeadHoldSupine", r"d:\MuscleDetective\runs\piledriver_sol\parts\head_hold_pain\HeadHoldPain_Supine.glb"),
    ("Pain_HeadHoldRapidSupine", r"d:\MuscleDetective\runs\piledriver_sol\parts\head_hold_pain_rapid\HeadHoldPainRapid_Supine.glb"),
    ("Pain_HeadHoldRollProne", r"d:\MuscleDetective\runs\piledriver_sol\parts\head_hold_pain_roll\HeadHoldPainRoll_Prone.glb"),
    ("Pain_HeadHoldRollSupine", r"d:\MuscleDetective\runs\piledriver_sol\parts\head_hold_pain_roll\HeadHoldPainRoll_Supine.glb"),
    ("Pain_HeadHoldRollAfterRapid", r"d:\MuscleDetective\runs\piledriver_sol\parts\head_hold_pain_rapid\HeadHoldPainRollAfterRapid_Supine.glb"),
    # CC0 ロコモーション8種（Blender リターゲット済み・65骨 Manny・30fps）
    # 各 GLB は複数のアクションを含むため、クリップ名一致のアクションを名前で選ぶ（append_anim_from_glb）
    ("Loco_Idle", r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0\Loco_Idle.glb"),
    ("Loco_Walk", r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0\Loco_Walk.glb"),
    ("Loco_Sprint", r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0\Loco_Sprint.glb"),
    ("Loco_JumpStart", r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0\Loco_JumpStart.glb"),
    ("Loco_JumpLoop", r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0\Loco_JumpLoop.glb"),
    ("Loco_JumpLand", r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0\Loco_JumpLand.glb"),
    ("Loco_PunchJab", r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0\Loco_PunchJab.glb"),
    ("Loco_PunchCross", r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0\Loco_PunchCross.glb"),
]

COMP_FORMAT = {
    5120: ("b", 1),
    5121: ("B", 1),
    5122: ("h", 2),
    5123: ("H", 2),
    5125: ("I", 4),
    5126: ("f", 4),
}
TYPE_COUNT = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT4": 16,
}


def is_finger_bone(name: str) -> bool:
    low = name.lower()
    return any(k in low for k in FINGER_KEYWORDS)


def read_glb(path: pathlib.Path) -> Tuple[dict, bytes]:
    raw = path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67 and version == 2, f"Invalid GLB: {path}"
    jlen, jtype = struct.unpack_from("<II", raw, 12)
    assert jtype == 0x4E4F534A
    gltf = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen
    blen, btype = struct.unpack_from("<II", raw, bin_off)
    assert btype == 0x004E4942
    blob = raw[bin_off + 8 : bin_off + 8 + blen]
    return gltf, blob


def read_accessor_bytes(gltf: dict, blob: bytes, acc_idx: int) -> Tuple[bytes, dict]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    fmt, comp_sz = COMP_FORMAT[acc["componentType"]]
    num_comps = TYPE_COUNT[acc["type"]]
    elem_sz = comp_sz * num_comps
    stride = bv.get("byteStride", elem_sz)
    start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    count = acc["count"]
    if stride == elem_sz:
        return blob[start : start + count * elem_sz], acc
    out = bytearray(count * elem_sz)
    for i in range(count):
        s = start + i * stride
        out[i * elem_sz : (i + 1) * elem_sz] = blob[s : s + elem_sz]
    return bytes(out), acc


class BinBuilder:
    def __init__(self):
        self.buf = bytearray()
        self.buffer_views = []
        self.accessors = []

    def add_bytes(self, data: bytes, target: int = None) -> int:
        while len(self.buf) % 4 != 0:
            self.buf.append(0)
        offset = len(self.buf)
        self.buf.extend(data)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        idx = len(self.buffer_views)
        self.buffer_views.append(bv)
        return idx

    def add_accessor(
        self,
        data: bytes,
        component_type: int,
        acc_type: str,
        count: int,
        target: int = None,
        min_v=None,
        max_v=None,
    ) -> int:
        bv_idx = self.add_bytes(data, target=target)
        acc = {
            "bufferView": bv_idx,
            "componentType": component_type,
            "count": count,
            "type": acc_type,
        }
        if min_v is not None:
            acc["min"] = min_v
        if max_v is not None:
            acc["max"] = max_v
        idx = len(self.accessors)
        self.accessors.append(acc)
        return idx


def compute_min_max_float(data: bytes, n_comp: int, count: int):
    vals = struct.unpack(f"<{count * n_comp}f", data)
    mins = [math.inf] * n_comp
    maxs = [-math.inf] * n_comp
    for i in range(count):
        base = i * n_comp
        for c in range(n_comp):
            v = vals[base + c]
            if v < mins[c]:
                mins[c] = v
            if v > maxs[c]:
                maxs[c] = v
    return mins, maxs


def remap_skin_weights(
    joints_bytes: bytes,
    j_comp_type: int,
    weights_bytes: bytes,
    count: int,
    old_to_new_joint: Dict[int, int],
) -> Tuple[bytes, bytes]:
    j_fmt = "B" if j_comp_type == 5121 else "H"
    j_all = struct.unpack(f"<{count * 4}{j_fmt}", joints_bytes)
    w_all = struct.unpack(f"<{count * 4}f", weights_bytes)
    out_j = bytearray(count * 4)
    out_w = bytearray(count * 4 * 4)

    for i in range(count):
        acc: Dict[int, float] = {}
        base = i * 4
        for k in range(4):
            w = w_all[base + k]
            if w <= 0.0:
                continue
            oj = j_all[base + k]
            nj = old_to_new_joint[oj]
            acc[nj] = acc.get(nj, 0.0) + w
        # 上位4つを選んで正規化
        items = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
        total = sum(v for _, v in items)
        if total <= 0.0:
            items = [(0, 1.0)]
            total = 1.0
        js = [0, 0, 0, 0]
        ws = [0.0, 0.0, 0.0, 0.0]
        for k, (nj, w) in enumerate(items):
            js[k] = nj
            ws[k] = w / total
        struct.pack_into("<4B", out_j, i * 4, *js)
        struct.pack_into("<4f", out_w, i * 16, *ws)
    return bytes(out_j), bytes(out_w)


def extract_pelvis_y_stats(gltf: dict, blob: bytes, anim: dict, pelvis_node_idx: int) -> dict:
    for ch in anim["channels"]:
        tgt = ch.get("target", {})
        if tgt.get("node") == pelvis_node_idx and tgt.get("path") == "translation":
            samp = anim["samplers"][ch["sampler"]]
            t_bytes, t_acc = read_accessor_bytes(gltf, blob, samp["input"])
            v_bytes, v_acc = read_accessor_bytes(gltf, blob, samp["output"])
            times = struct.unpack(f"<{t_acc['count']}f", t_bytes)
            vals = struct.unpack(f"<{v_acc['count'] * 3}f", v_bytes)
            ys = [vals[i * 3 + 1] for i in range(v_acc["count"])]
            # 後半（着地後）のバウンド振幅（局所最小→局所最大）を計測
            half = len(ys) // 3
            tail = ys[half:] if half < len(ys) else ys
            min_idx = min(range(len(tail)), key=lambda i: tail[i])
            after_min = tail[min_idx:]
            bounce_amp = (max(after_min) - tail[min_idx]) if after_min else 0.0
            return {
                "frames": t_acc["count"],
                "duration": round(float(times[-1]) if times else 0.0, 4),
                "minY": round(float(min(ys)), 5),
                "maxY": round(float(max(ys)), 5),
                "postImpactBounceM": round(float(bounce_amp), 4),
            }
    return {"frames": 0, "duration": 0.0, "minY": 0.0, "maxY": 0.0, "postImpactBounceM": 0.0}


def build():
    base_gltf, base_blob = read_glb(BASE_BODY_GLB)
    bb = BinBuilder()

    skin0 = base_gltf["skins"][0]
    old_joints = skin0["joints"]
    old_joint_names = [base_gltf["nodes"][ni]["name"] for ni in old_joints]

    # 非指 25骨を順序そのまま抽出
    kept_old_indices = [idx for idx, name in enumerate(old_joint_names) if not is_finger_bone(name)]
    kept_names = [old_joint_names[idx] for idx in kept_old_indices]
    assert len(kept_names) == 25, f"Expected 25 body joints, got {len(kept_names)}"

    name_to_new_joint_idx = {name: i for i, name in enumerate(kept_names)}
    hand_l_idx = name_to_new_joint_idx["hand_l"]
    hand_r_idx = name_to_new_joint_idx["hand_r"]

    # 旧65骨インデックス → 新25骨インデックス（指は hand_l / hand_r へ集約）
    old_to_new_joint: Dict[int, int] = {}
    for old_j_idx, name in enumerate(old_joint_names):
        if name in name_to_new_joint_idx:
            old_to_new_joint[old_j_idx] = name_to_new_joint_idx[name]
        else:
            old_to_new_joint[old_j_idx] = hand_l_idx if name.endswith("_l") else hand_r_idx

    # 新しい nodes 配列を構築:
    # node 0: WrestlerM25 (armature root)
    # nodes 1..25: 25 bones (index 1 + new_joint_idx)
    # nodes 26..: mesh nodes
    out_nodes = [{"name": "WrestlerM25", "children": []}]
    old_node_to_new_node: Dict[int, int] = {}
    for new_j_idx, old_j_idx in enumerate(kept_old_indices):
        old_node_idx = old_joints[old_j_idx]
        old_node_to_new_node[old_node_idx] = 1 + new_j_idx

    for new_j_idx, old_j_idx in enumerate(kept_old_indices):
        old_node_idx = old_joints[old_j_idx]
        src = base_gltf["nodes"][old_node_idx]
        n = {"name": src["name"]}
        for k in ("translation", "rotation", "scale"):
            if k in src:
                n[k] = src[k]
        children = [old_node_to_new_node[c] for c in src.get("children", []) if c in old_node_to_new_node]
        if children:
            n["children"] = children
        out_nodes.append(n)

    # 25骨のルートボーンを node 0 の子に接続
    root_old_node = old_joints[kept_old_indices[0]]
    out_nodes[0]["children"].append(old_node_to_new_node[root_old_node])

    # inverseBindMatrices を 25骨分抽出
    ibm_bytes, ibm_acc = read_accessor_bytes(base_gltf, base_blob, skin0["inverseBindMatrices"])
    out_ibm = bytearray()
    for old_j_idx in kept_old_indices:
        out_ibm.extend(ibm_bytes[old_j_idx * 64 : (old_j_idx + 1) * 64])
    ibm_acc_idx = bb.add_accessor(bytes(out_ibm), 5126, "MAT4", len(kept_old_indices))

    # skin0 に紐づくメッシュノードを抽出・リマップ
    out_meshes = []
    out_materials = []
    mat_map: Dict[int, int] = {}
    for ni, src_node in enumerate(base_gltf["nodes"]):
        if src_node.get("skin") != 0 or "mesh" not in src_node:
            continue
        src_mesh = base_gltf["meshes"][src_node["mesh"]]
        new_prims = []
        for prim in src_mesh["primitives"]:
            attrs = {}
            pos_bytes, pos_acc = read_accessor_bytes(base_gltf, base_blob, prim["attributes"]["POSITION"])
            pmin, pmax = compute_min_max_float(pos_bytes, 3, pos_acc["count"])
            attrs["POSITION"] = bb.add_accessor(pos_bytes, 5126, "VEC3", pos_acc["count"], target=34962, min_v=pmin, max_v=pmax)

            if "NORMAL" in prim["attributes"]:
                n_bytes, n_acc = read_accessor_bytes(base_gltf, base_blob, prim["attributes"]["NORMAL"])
                attrs["NORMAL"] = bb.add_accessor(n_bytes, 5126, "VEC3", n_acc["count"], target=34962)

            j_bytes, j_acc = read_accessor_bytes(base_gltf, base_blob, prim["attributes"]["JOINTS_0"])
            w_bytes, w_acc = read_accessor_bytes(base_gltf, base_blob, prim["attributes"]["WEIGHTS_0"])
            new_j, new_w = remap_skin_weights(j_bytes, j_acc["componentType"], w_bytes, j_acc["count"], old_to_new_joint)
            attrs["JOINTS_0"] = bb.add_accessor(new_j, 5121, "VEC4", j_acc["count"], target=34962)
            attrs["WEIGHTS_0"] = bb.add_accessor(new_w, 5126, "VEC4", w_acc["count"], target=34962)

            idx_bytes, idx_acc = read_accessor_bytes(base_gltf, base_blob, prim["indices"])
            idx_accessor = bb.add_accessor(idx_bytes, idx_acc["componentType"], "SCALAR", idx_acc["count"], target=34963)

            old_mat = prim.get("material", 0)
            if old_mat not in mat_map:
                src_mat = base_gltf.get("materials", [{}])[old_mat]
                pbr = src_mat.get("pbrMetallicRoughness", {})
                mat_map[old_mat] = len(out_materials)
                out_materials.append({
                    "name": src_mat.get("name", f"Mat_{old_mat}"),
                    "pbrMetallicRoughness": {
                        "baseColorFactor": pbr.get("baseColorFactor", [0.82, 0.72, 0.64, 1.0]),
                        "metallicFactor": pbr.get("metallicFactor", 0.05),
                        "roughnessFactor": pbr.get("roughnessFactor", 0.78),
                    },
                })
            new_prims.append({
                "attributes": attrs,
                "indices": idx_accessor,
                "material": mat_map[old_mat],
            })
        mesh_idx = len(out_meshes)
        out_meshes.append({"name": src_mesh.get("name", f"Mesh_{mesh_idx}"), "primitives": new_prims})
        mesh_node_idx = len(out_nodes)
        out_nodes.append({"name": src_node.get("name", f"MeshNode_{mesh_idx}"), "mesh": mesh_idx, "skin": 0})
        out_nodes[0]["children"].append(mesh_node_idx)

    # アニメーション抽出関数（30fps 無劣化コピー）
    out_animations = []
    manifest_moves = []

    def append_anim_from_glb(src_path: pathlib.Path, anim_index: int, clip_name: str) -> dict:
        s_gltf, s_blob = read_glb(src_path)
        # 複数アクション入り GLB（CC0 ロコモーション等）では clip_name と同名のアクションを優先。
        # 見つからない場合のみ anim_index を使う（従来のペア技・痛がりクリップは従来通り）。
        resolved_index = anim_index
        for ai, a in enumerate(s_gltf.get("animations", [])):
            if a.get("name") == clip_name:
                resolved_index = ai
                break
        else:
            if clip_name.startswith("Loco_"):
                raise AssertionError(f"Clip {clip_name} not found in {src_path.name}")
        s_anim = s_gltf["animations"][resolved_index]
        # このアニメーションが参照している pelvis ノードを特定
        pelvis_src_node = None
        for ch in s_anim["channels"]:
            ni = ch["target"]["node"]
            if s_gltf["nodes"][ni].get("name") == "pelvis":
                pelvis_src_node = ni
                break
        src_stats = extract_pelvis_y_stats(s_gltf, s_blob, s_anim, pelvis_src_node) if pelvis_src_node is not None else {}

        # 同じ input アクセサ（時刻配列）を共有キャッシュして容量節約
        time_cache: Dict[int, int] = {}
        new_samplers = []
        new_channels = []

        for ch in s_anim["channels"]:
            src_node_idx = ch["target"]["node"]
            bname = s_gltf["nodes"][src_node_idx].get("name", "")
            if bname not in name_to_new_joint_idx:
                continue  # 指40骨のみスキップ、体幹25骨は完全保持
            target_node = 1 + name_to_new_joint_idx[bname]
            path = ch["target"]["path"]
            src_samp = s_anim["samplers"][ch["sampler"]]

            in_idx = src_samp["input"]
            if in_idx not in time_cache:
                t_bytes, t_acc = read_accessor_bytes(s_gltf, s_blob, in_idx)
                tmin, tmax = compute_min_max_float(t_bytes, 1, t_acc["count"])
                time_cache[in_idx] = bb.add_accessor(t_bytes, 5126, "SCALAR", t_acc["count"], min_v=tmin, max_v=tmax)
            out_bytes, out_acc = read_accessor_bytes(s_gltf, s_blob, src_samp["output"])
            out_acc_idx = bb.add_accessor(out_bytes, out_acc["componentType"], out_acc["type"], out_acc["count"])

            samp_idx = len(new_samplers)
            new_samplers.append({
                "input": time_cache[in_idx],
                "interpolation": src_samp.get("interpolation", "LINEAR"),
                "output": out_acc_idx,
            })
            new_channels.append({
                "sampler": samp_idx,
                "target": {"node": target_node, "path": path},
            })

        out_animations.append({
            "name": clip_name,
            "channels": new_channels,
            "samplers": new_samplers,
        })
        return src_stats

    # 1. ペア技（単一ファイル A/B）
    for move_id, category, path_str, free_ratio in PAIRED_SINGLE_FILE_MOVES:
        p = pathlib.Path(path_str)
        stats_a = append_anim_from_glb(p, 0, f"{move_id}_A")
        stats_b = append_anim_from_glb(p, 1, f"{move_id}_B")
        dur = max(stats_a.get("duration", 0.0), stats_b.get("duration", 0.0))
        manifest_moves.append({
            "id": move_id,
            "category": category,
            "attackerClip": f"{move_id}_A",
            "victimClip": f"{move_id}_B",
            "duration": dur,
            "playerFreeAt": round(dur * free_ratio, 3),
            "frames": stats_b.get("frames", 0),
            "victimBounceM": stats_b.get("postImpactBounceM", 0.0),
            "source": p.name,
        })

    # 2. パイルドライバー4種（A/B 別ファイル）
    for move_id, category, path_a, path_b, free_ratio in PAIRED_SPLIT_FILE_MOVES:
        pa, pb = pathlib.Path(path_a), pathlib.Path(path_b)
        stats_a = append_anim_from_glb(pa, 0, f"{move_id}_A")
        stats_b = append_anim_from_glb(pb, 0, f"{move_id}_B")
        dur = max(stats_a.get("duration", 0.0), stats_b.get("duration", 0.0))
        manifest_moves.append({
            "id": move_id,
            "category": category,
            "attackerClip": f"{move_id}_A",
            "victimClip": f"{move_id}_B",
            "duration": dur,
            "playerFreeAt": round(dur * free_ratio, 3),
            "frames": stats_b.get("frames", 0),
            "victimBounceM": stats_b.get("postImpactBounceM", 0.0),
            "source": pa.parent.name,
        })

    # 3. 痛がり・転がりテンプレ6種（単体クリップ）
    pain_entries = []
    for clip_name, path_str in SOLO_PAIN_CLIPS:
        p = pathlib.Path(path_str)
        stats = append_anim_from_glb(p, 0, clip_name)
        pain_entries.append({
            "id": clip_name,
            "clip": clip_name,
            "duration": stats.get("duration", 0.0),
            "frames": stats.get("frames", 0),
            "source": p.name,
        })

    # GLB 書き出し
    while len(bb.buf) % 4 != 0:
        bb.buf.append(0)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "muscle-detective build_wrestler_m25.py"},
        "scene": 0,
        "scenes": [{"name": "WrestlerM25Scene", "nodes": [0]}],
        "nodes": out_nodes,
        "skins": [{
            "name": "WrestlerM25Skin",
            "inverseBindMatrices": ibm_acc_idx,
            "joints": [1 + i for i in range(len(kept_names))],
        }],
        "meshes": out_meshes,
        "materials": out_materials,
        "animations": out_animations,
        "accessors": bb.accessors,
        "bufferViews": bb.buffer_views,
        "buffers": [{"byteLength": len(bb.buf)}],
    }

    json_bytes = json.dumps(out_gltf, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bb.buf)
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    with OUT_GLB.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bb.buf), 0x004E4942))
        f.write(bb.buf)

    # 書き出し直後に自己監査: 出力 GLB を再読込して全受け手クリップのバウンド波形が 0 誤差であることを検証
    ver_gltf, ver_blob = read_glb(OUT_GLB)
    ver_joints = [ver_gltf["nodes"][j]["name"] for j in ver_gltf["skins"][0]["joints"]]
    assert ver_joints == kept_names
    assert not any(is_finger_bone(j) for j in ver_joints), "Finger bone leaked!"
    pelvis_out_node = 1 + name_to_new_joint_idx["pelvis"]

    ver_anim_by_name = {a["name"]: a for a in ver_gltf["animations"]}
    max_bounce_diff = 0.0
    for m in manifest_moves:
        va = ver_anim_by_name[m["victimClip"]]
        vstats = extract_pelvis_y_stats(ver_gltf, ver_blob, va, pelvis_out_node)
        diff = abs(vstats["postImpactBounceM"] - m["victimBounceM"])
        max_bounce_diff = max(max_bounce_diff, diff)
        assert vstats["frames"] == m["frames"], f"Frame mismatch in {m['victimClip']}"
        assert diff < 1e-5, f"Bounce drift in {m['victimClip']}: {diff}"

    manifest = {
        "rig": "Manny25 (65->25, fingers merged into hand_l/hand_r)",
        "joints": kept_names,
        "fps": 30,
        "glbSizeBytes": OUT_GLB.stat().st_size,
        "totalClips": len(out_animations),
        "pairedMoveCount": len(manifest_moves),
        "painClipCount": len(pain_entries),
        "maxBounceDriftMeters": max_bounce_diff,
        "moves": manifest_moves,
        "painClips": pain_entries,
    }
    OUT_MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        f"OK: {OUT_GLB} ({OUT_GLB.stat().st_size / 1024 / 1024:.2f} MB) | "
        f"joints={len(ver_joints)} | clips={len(out_animations)} "
        f"(paired={len(manifest_moves)}, pain={len(pain_entries)}) | "
        f"maxBounceDrift={max_bounce_diff:.6f}m"
    )


if __name__ == "__main__":
    build()
