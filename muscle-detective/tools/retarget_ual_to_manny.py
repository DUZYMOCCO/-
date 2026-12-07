"""
Blender 4.5 CLI スクリプト:
CC0 Universal Animation Library (Rigify) の基本ロコモーション8種を、
Rest-Pose 対応付きローカル基底回転転送で筋肉探偵 Manny 65骨リグへ変換し、
個別 GLB として書き出す。

修正の要点 (旧ワールド差分転送からの置換):
- 旧方式はソースのワールド回転差分 (Δ = R_src(frame) @ R_src(rest)^-1) を
  そのままターゲットへ適用していたため、両リグの Rest 姿勢差
  (例: spine_03 で約11°) による回転軸のズレがそのまま関節屈曲軸のズレとなり、
  脚が横方向に折れたり胴体が過剰に前傾したりしていた。
- 新方式は各ボーンの matrix_basis (Rest 姿勢に対するローカル回転) を転送する。
  両アーマチュアの matrix_world を含む Rest ワールド回転から対応行列
  Q = (R_align @ R_src_rest)^-1 @ R_dst_rest を作り、Bd = Q^-1 @ Bs @ Q と共役して
  ターゲット側のローカル回転とする。これにより屈曲軸が解剖学的に正しく対応する。
- ターゲット側 root ボーンは Rest (単位姿勢) に固定し、pelvis の位置は
  従来どおりソース骨盤の上下動をスケールして与える。
- 胴体 (pelvis〜Head) はローカル X 軸 (左右軸 = 前傾軸) 周りのねじれ成分を
  クリップごとに最適化する (Loco_Idle/Walk/Sprint のみ)。頭部最低高さが
  1.485m 以上になる最大の α (ねじれ残存率) を選び、スプリントの過剰な前傾を抑える。
- 骨盤 Z はクリップ単位で補正し、足首 (foot) の最低点がターゲット Rest の
  足首高さに接地するよう揃える。

実行例:
  "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" -b --factory-startup --python-exit-code 1 \
    --python d:\スマホゲーム工房\muscle-detective\tools\retarget_ual_to_manny.py
"""
import json
import math
import pathlib
import struct
import bpy
from mathutils import Matrix, Quaternion, Vector

UAL_GLTF = pathlib.Path(r"C:\Users\Yoshiyuki\.gemini\antigravity\brain\9b40deb5-9ca7-4062-83f7-2d3d881fa430\scratch\ual_cc0\glTF\AnimationLibrary_Godot_Standard.gltf")
MANNY_GLB = pathlib.Path(r"d:\スマホゲーム工房\muscle-detective\assets\glbs\powerbomb_v2b.glb")
OUT_DIR = pathlib.Path(r"d:\スマホゲーム工房\muscle-detective\assets\locomotion_cc0")

# 1対1 対応する 22体幹・四肢ボーン（親→子の順序厳守）
BONE_MAP = [
    ("DEF-hips", "pelvis"),
    ("DEF-spine.001", "spine_01"),
    ("DEF-spine.002", "spine_02"),
    ("DEF-spine.003", "spine_03"),
    ("DEF-neck", "neck_01"),
    ("DEF-head", "Head"),
    ("DEF-shoulder.L", "clavicle_l"),
    ("DEF-upper_arm.L", "upperarm_l"),
    ("DEF-forearm.L", "lowerarm_l"),
    ("DEF-hand.L", "hand_l"),
    ("DEF-shoulder.R", "clavicle_r"),
    ("DEF-upper_arm.R", "upperarm_r"),
    ("DEF-forearm.R", "lowerarm_r"),
    ("DEF-hand.R", "hand_r"),
    ("DEF-thigh.L", "thigh_l"),
    ("DEF-shin.L", "calf_l"),
    ("DEF-foot.L", "foot_l"),
    ("DEF-toe.L", "ball_l"),
    ("DEF-thigh.R", "thigh_r"),
    ("DEF-shin.R", "calf_r"),
    ("DEF-foot.R", "foot_r"),
    ("DEF-toe.R", "ball_r"),
]

TARGET_CLIPS = [
    ("Idle_Loop", "Loco_Idle"),
    ("Walk_Loop", "Loco_Walk"),
    ("Sprint_Loop", "Loco_Sprint"),
    ("Jump_Start", "Loco_JumpStart"),
    ("Jump_Loop", "Loco_JumpLoop"),
    ("Jump_Land", "Loco_JumpLand"),
    ("Punch_Jab", "Loco_PunchJab"),
    ("Punch_Cross", "Loco_PunchCross"),
]

# 胴体チェーン: ローカル X 軸ねじれ (前傾) の残存率 α を最適化する対象
TORSO_BONES = {"pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head"}
# 数値ゲート (全フレーム Head.y >= 1.45m) を満たすべきロコモーション3種のみ最適化する
UPRIGHT_CLIPS = {"Loco_Idle", "Loco_Walk", "Loco_Sprint"}
HEAD_MIN_TARGET_Z = 1.485  # Blender Z = glTF Y (高さ)。ゲート 1.45m に余裕を持たせる


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_rest_world_mat(arm_obj, bone_name):
    b = arm_obj.data.bones[bone_name]
    return (arm_obj.matrix_world @ b.matrix_local).to_3x3()


def orthonormalize(mat3):
    cols = [Vector(mat3.col[i].xyz).normalized() for i in range(3)]
    cols[1] = (cols[1] - cols[0] * cols[1].dot(cols[0])).normalized()
    cols[2] = cols[0].cross(cols[1])
    return Matrix((cols[0], cols[1], cols[2])).transposed()


def scale_twist_x(q, alpha):
    """ローカル X 軸周りのねじれ角を alpha 倍に縮小した四元数を返す (前傾の適正化)。"""
    if alpha >= 0.999:
        return q.copy()
    s = q.x
    ang = 2.0 * math.atan2(s, q.w)
    tw = Quaternion((math.cos(ang / 2.0), math.sin(ang / 2.0), 0.0, 0.0))
    swing = tw.inverted() @ q
    na = ang * alpha
    tw_new = Quaternion((math.cos(na / 2.0), math.sin(na / 2.0), 0.0, 0.0))
    return (tw_new @ swing).normalized()


def rename_animation_in_glb(path, clip_name):
    """書き出した GLB の単一アニメーション名をクリップ名に揃える。

    Blender 4.5 の glTF エクスポート (ACTIVE_ACTIONS / 単一アクション) は
    アニメーション名を汎用の "Animation" にするため、JSON チャンクだけを
    書き換えて名前を付ける (BIN チャンクはバイト同一のまま保持)。
    """
    data = pathlib.Path(path).read_bytes()
    magic, version, _total = struct.unpack_from("<III", data, 0)
    json_len, json_type = struct.unpack_from("<II", data, 12)
    gltf = json.loads(data[20:20 + json_len].decode("utf-8"))
    anims = gltf.get("animations", [])
    if len(anims) != 1:
        print(f"WARN rename skipped ({path.name}: {len(anims)} animations)")
        return
    anims[0]["name"] = clip_name
    bin_off = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", data, bin_off)
    bin_data = data[bin_off + 8:bin_off + 8 + bin_len]
    json_bytes = json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    out = struct.pack("<III", magic, version, 12 + 8 + len(json_bytes) + 8 + len(bin_data))
    out += struct.pack("<II", len(json_bytes), json_type) + json_bytes
    out += struct.pack("<II", bin_len, bin_type) + bin_data
    pathlib.Path(path).write_bytes(out)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    clear_scene()

    scene = bpy.context.scene
    scene.render.fps = 30

    # 1. ターゲット Manny リグ（Powerbomb_A のみ残す）をインポート
    bpy.ops.import_scene.gltf(filepath=str(MANNY_GLB))
    dst_arm = bpy.data.objects["Powerbomb_A"]
    # Powerbomb_B 側を削除
    for obj in list(bpy.data.objects):
        if obj.name == "Powerbomb_B" or (obj.parent and obj.parent.name == "Powerbomb_B"):
            bpy.data.objects.remove(obj, do_unlink=True)
    if dst_arm.animation_data:
        dst_arm.animation_data_clear()

    # 2. ソース UAL CC0 glTF をインポート
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(UAL_GLTF))
    imported = set(bpy.data.objects) - before
    src_arm = next(o for o in imported if o.type == "ARMATURE")

    # ワールド行列を更新
    bpy.context.view_layer.update()

    # 3. Rest-Pose 対応行列 Q を計算する。
    #    両アーマチュアの matrix_world を含む Rest ワールド回転で比較し、
    #    ソース側の向きをターゲット側の向きへ揃える yaw (R_align) を掛ける。
    src_foot_dir = (src_arm.matrix_world @ src_arm.data.bones["DEF-toe.L"].head_local) - (src_arm.matrix_world @ src_arm.data.bones["DEF-foot.L"].head_local)
    dst_foot_dir = (dst_arm.matrix_world @ dst_arm.data.bones["ball_l"].head_local) - (dst_arm.matrix_world @ dst_arm.data.bones["foot_l"].head_local)
    yaw_align = math.atan2(dst_foot_dir.y, dst_foot_dir.x) - math.atan2(src_foot_dir.y, src_foot_dir.x)
    R_align = Matrix.Rotation(yaw_align, 3, "Z")

    src_hip_rest_world = src_arm.matrix_world @ src_arm.data.bones["DEF-hips"].head_local
    dst_hip_rest_world = dst_arm.matrix_world @ dst_arm.data.bones["pelvis"].head_local
    hip_scale = dst_hip_rest_world.z / max(0.2, src_hip_rest_world.z)

    # ターゲット Rest の足首高さ (接地の基準。Blender Z = glTF Y)
    foot_ground_z = (dst_arm.matrix_world @ dst_arm.data.bones["foot_l"].head_local).z
    dst_arm_inv = dst_arm.matrix_world.inverted()

    offsets = {}
    offsets_inv = {}
    for s_name, d_name in BONE_MAP:
        R_s0 = get_rest_world_mat(src_arm, s_name)
        R_d0 = get_rest_world_mat(dst_arm, d_name)
        offsets[d_name] = (R_align @ R_s0).inverted() @ R_d0
        offsets_inv[d_name] = offsets[d_name].inverted()

    # root ボーンを含む全ターゲットボーンを Rest (単位姿勢) に固定する

    for pb in dst_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)

    # 対象8アクション以外を削除（glTFエクスポート時の大量警告＆遅延を防ぐ）
    wanted = {src_name for src_name, _ in TARGET_CLIPS}
    for a in list(bpy.data.actions):
        if a.name not in wanted:
            bpy.data.actions.remove(a, do_unlink=True)
    src_actions = {a.name: a for a in bpy.data.actions}
    print("Retargeting clips:", len(src_actions), "yaw_align_deg:", round(math.degrees(yaw_align), 1), "hip_scale:", round(hip_scale, 3))

    def apply_pose(frame, alpha, z_shift, prev_q, keyframe):
        """src_arm の現在フレーム姿勢を dst_arm へローカル基底転送で適用する。"""
        scene.frame_set(frame)
        bpy.context.view_layer.update()

        s_hip_pb = src_arm.pose.bones["DEF-hips"]
        s_hip_cur_w = src_arm.matrix_world @ s_hip_pb.head
        dz = (s_hip_cur_w.z - src_hip_rest_world.z) * hip_scale
        target_hip_w = Vector((dst_hip_rest_world.x, dst_hip_rest_world.y, dst_hip_rest_world.z + dz + z_shift))

        d_pelvis = dst_arm.pose.bones["pelvis"]
        d_pelvis.location = d_pelvis.bone.matrix_local.inverted() @ (dst_arm_inv @ target_hip_w)
        if keyframe:
            d_pelvis.keyframe_insert(data_path="location", frame=frame)

        for s_name, d_name in BONE_MAP:
            s_pb = src_arm.pose.bones[s_name]
            d_pb = dst_arm.pose.bones[d_name]
            Bs = orthonormalize(s_pb.matrix_basis.to_3x3())
            Bd = offsets_inv[d_name] @ Bs @ offsets[d_name]
            q = Bd.to_quaternion()
            if d_name in TORSO_BONES:
                q = scale_twist_x(q, alpha)
            if d_name in prev_q and prev_q[d_name].dot(q) < 0:
                q = -q
            prev_q[d_name] = q.copy()
            d_pb.rotation_quaternion = q
            if keyframe:
                d_pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)

    def measure_heads():
        bpy.context.view_layer.update()
        return {
            n: Vector(dst_arm.matrix_world @ dst_arm.pose.bones[n].head)
            for n in ("Head", "pelvis", "foot_l", "foot_r")
        }

    def clip_stats(alpha, f_start, f_end):
        """キーなしで全フレーム適用し、頭/pelvis/足首の Z 範囲を測る。"""
        prev_q = {}
        head_min = float("inf")
        foot_min = float("inf")
        pelvis_min = float("inf")
        pelvis_max = float("-inf")
        for frame in range(f_start, f_end + 1):
            apply_pose(frame, alpha, 0.0, prev_q, False)
            m = measure_heads()
            head_min = min(head_min, m["Head"].z)
            foot_min = min(foot_min, min(m["foot_l"].z, m["foot_r"].z))
            pelvis_min = min(pelvis_min, m["pelvis"].z)
            pelvis_max = max(pelvis_max, m["pelvis"].z)
        return head_min, foot_min, pelvis_min, pelvis_max

    for src_name, dst_clip_name in TARGET_CLIPS:
        if src_name not in src_actions:
            print(f"SKIP missing action: {src_name}")
            continue
        act = src_actions[src_name]
        if not src_arm.animation_data:
            src_arm.animation_data_create()
        src_arm.animation_data.use_nla = False
        src_arm.animation_data.action = act

        f_start = int(round(act.frame_range[0]))
        f_end = int(round(act.frame_range[1]))
        scene.frame_start = f_start
        scene.frame_end = f_end

        # 胴体の前傾ねじれ残存率 α を決める (ゲート対象3クリップのみ探索、それ以外は 1.0)
        alpha = 1.0
        head_min, foot_min, pelvis_min, pelvis_max = clip_stats(alpha, f_start, f_end)
        if dst_clip_name in UPRIGHT_CLIPS:
            cand = 1.0
            while cand >= 0.0:
                if cand < 1.0:
                    head_min, foot_min, pelvis_min, pelvis_max = clip_stats(cand, f_start, f_end)
                eff_head_min = head_min + (foot_ground_z - foot_min)
                if eff_head_min >= HEAD_MIN_TARGET_Z:
                    alpha = cand
                    break
                cand = round(cand - 0.05, 10)
            else:
                alpha = 0.0
        # 接地補正: 足首の最低点がターゲット Rest の足首高さに揃うよう骨盤 Z をずらす
        z_shift = foot_ground_z - foot_min
        print(f"{dst_clip_name}: alpha={alpha:.2f} z_shift={z_shift:+.4f} m "
              f"headZmin={head_min:.3f} pelvisZ[{pelvis_min:.3f}..{pelvis_max:.3f}] footMinZ={foot_min:.3f}")

        # ターゲット用アクション作成
        dst_arm.animation_data_clear()
        dst_arm.animation_data_create()
        new_act = bpy.data.actions.new(name=dst_clip_name)
        dst_arm.animation_data.action = new_act

        prev_q = {}
        for frame in range(f_start, f_end + 1):
            apply_pose(frame, alpha, z_shift, prev_q, True)

        # 個別 GLB としてエクスポート（アクティブアクションのみ）
        bpy.ops.object.select_all(action="DESELECT")
        dst_arm.select_set(True)
        for obj in bpy.data.objects:
            if obj.parent == dst_arm:
                obj.select_set(True)

        out_path = OUT_DIR / f"{dst_clip_name}.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(out_path),
            export_format="GLB",
            use_selection=True,
            export_animations=True,
            export_animation_mode="ACTIVE_ACTIONS",
            export_nla_strips=False,
            export_frame_range=True,
            export_force_sampling=True,
            export_sampling_interpolation_fallback="LINEAR",
        )
        bpy.data.actions.remove(new_act, do_unlink=True)
        rename_animation_in_glb(out_path, dst_clip_name)
        print(f"Exported: {out_path.name} ({f_end - f_start + 1} frames)")


if __name__ == "__main__":
    main()
