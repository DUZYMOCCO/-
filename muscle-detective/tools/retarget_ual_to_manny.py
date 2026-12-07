"""
Blender 4.5 CLI スクリプト:
CC0 Universal Animation Library (Rigify) の基本ロコモーション8種を、
Rest-Pose ワールド回転差分リターゲットで筋肉探偵 Manny 65骨リグへ変換し、
個別 GLB として書き出す。

実行例:
  "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" -b --factory-startup --python-exit-code 1 \
    --python d:\スマホゲーム工房\muscle-detective\tools\retarget_ual_to_manny.py
"""
import math
import pathlib
import bpy
from mathutils import Matrix, Vector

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


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_rest_world_mat(arm_obj, bone_name):
    b = arm_obj.data.bones[bone_name]
    return (arm_obj.matrix_world @ b.matrix_local).to_3x3()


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

    # 3. ソース・ターゲット間の Rest-Pose 向き差と各ボーン Rest オフセットを計算
    src_foot_dir = (src_arm.matrix_world @ src_arm.data.bones["DEF-toe.L"].head_local) - (src_arm.matrix_world @ src_arm.data.bones["DEF-foot.L"].head_local)
    dst_foot_dir = (dst_arm.matrix_world @ dst_arm.data.bones["ball_l"].head_local) - (dst_arm.matrix_world @ dst_arm.data.bones["foot_l"].head_local)
    yaw_align = math.atan2(dst_foot_dir.y, dst_foot_dir.x) - math.atan2(src_foot_dir.y, src_foot_dir.x)
    R_align = Matrix.Rotation(yaw_align, 3, "Z")

    src_hip_z = (src_arm.matrix_world @ src_arm.data.bones["DEF-hips"].head_local).z
    dst_hip_z = (dst_arm.matrix_world @ dst_arm.data.bones["pelvis"].head_local).z
    hip_scale = dst_hip_z / max(0.2, src_hip_z)

    offsets = {}
    for s_name, d_name in BONE_MAP:
        R_s0 = get_rest_world_mat(src_arm, s_name)
        R_d0 = get_rest_world_mat(dst_arm, d_name)
        offsets[d_name] = (R_align @ R_s0).inverted() @ R_d0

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

        # ターゲット用アクション作成
        dst_arm.animation_data_clear()
        dst_arm.animation_data_create()
        new_act = bpy.data.actions.new(name=dst_clip_name)
        dst_arm.animation_data.action = new_act

        # 1フレーム目のソース骨盤水平位置を基準にしてインプレース化
        scene.frame_set(f_start)
        bpy.context.view_layer.update()
        src_hip_rest_world = src_arm.matrix_world @ src_arm.data.bones["DEF-hips"].head_local
        dst_hip_rest_world = dst_arm.matrix_world @ dst_arm.data.bones["pelvis"].head_local
        dst_arm_inv = dst_arm.matrix_world.inverted()
        dst_arm_r3 = dst_arm.matrix_world.to_3x3()

        for frame in range(f_start, f_end + 1):
            scene.frame_set(frame)
            bpy.context.view_layer.update()

            s_hip_pb = src_arm.pose.bones["DEF-hips"]
            s_hip_cur_w = src_arm.matrix_world @ s_hip_pb.head
            dz = (s_hip_cur_w.z - src_hip_rest_world.z) * hip_scale
            target_hip_w = Vector((dst_hip_rest_world.x, dst_hip_rest_world.y, dst_hip_rest_world.z + dz))

            d_pelvis = dst_arm.pose.bones["pelvis"]
            d_pelvis.location = d_pelvis.bone.matrix_local.inverted() @ (dst_arm_inv @ target_hip_w)
            d_pelvis.keyframe_insert(data_path="location", frame=frame)

            # 親の計算済みワールド回転を辞書にキャッシュして view_layer.update() 連打をゼロ化（爆速）
            computed_world_r = {}
            for s_name, d_name in BONE_MAP:
                s_pb = src_arm.pose.bones[s_name]
                d_pb = dst_arm.pose.bones[d_name]
                R_src_w = (src_arm.matrix_world @ s_pb.matrix).to_3x3()
                R_dst_w_target = R_align @ R_src_w @ offsets[d_name]

                if d_pb.parent and d_pb.parent.name in computed_world_r:
                    R_parent_w = computed_world_r[d_pb.parent.name]
                    R_rest_rel = (d_pb.parent.bone.matrix_local.inverted() @ d_pb.bone.matrix_local).to_3x3()
                elif d_pb.parent:
                    R_parent_w = (dst_arm.matrix_world @ d_pb.parent.bone.matrix_local).to_3x3()
                    R_rest_rel = (d_pb.parent.bone.matrix_local.inverted() @ d_pb.bone.matrix_local).to_3x3()
                else:
                    R_parent_w = dst_arm_r3
                    R_rest_rel = d_pb.bone.matrix_local.to_3x3()

                R_local = (R_parent_w @ R_rest_rel).inverted() @ R_dst_w_target
                q = R_local.to_quaternion()
                if frame > f_start and d_pb.rotation_quaternion.dot(q) < 0:
                    q = -q
                d_pb.rotation_quaternion = q
                d_pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
                computed_world_r[d_name] = R_dst_w_target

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
        print(f"Exported: {out_path.name} ({f_end - f_start + 1} frames)")


if __name__ == "__main__":
    main()
