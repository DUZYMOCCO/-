# -*- coding: utf-8 -*-
"""
forest_trees.glb 単体確認動画レンダラー（Blender 4.5 バッチ用）
960x540 / 15fps / 26秒 (390フレーム) のターンテーブル＋接写＋遠景インポスター確認動画を出力する。
あわせて主要アングル5枚の静止画スナップショットを .preview_frames/key_*.png にも保存する。
"""

import math
import shutil
import subprocess
import sys
from pathlib import Path

import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
IN_GLB = REPO_ROOT / "assets" / "models" / "forest_trees.glb"
OUT_DIR = SCRIPT_DIR / ".preview_frames"
OUT_MP4 = REPO_ROOT / "assets" / "models" / "forest_trees_preview.mp4"


def find_ffmpeg():
    p = shutil.which("ffmpeg")
    if p:
        return p
    for cand in [
        r"C:\ffmpeg\bin\ffmpeg.exe",
        r"C:\Program Files\ffmpeg\bin\ffmpeg.exe",
        str(Path.home() / "scoop" / "shims" / "ffmpeg.exe"),
        str(Path.home() / "AppData" / "Local" / "Microsoft" / "WinGet" / "Links" / "ffmpeg.exe"),
    ]:
        if Path(cand).exists():
            return cand
    return None


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = (
        "BLENDER_EEVEE_NEXT"
        if "BLENDER_EEVEE_NEXT" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.keys()
        else "BLENDER_EEVEE"
    )
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.resolution_percentage = 100
    scene.render.fps = 15
    scene.frame_start = 1
    scene.frame_end = 390
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16
    scene.view_settings.view_transform = (
        "AgX" if "AgX" in scene.view_settings.bl_rna.properties["view_transform"].enum_items.keys() else "Filmic"
    )
    scene.view_settings.exposure = 0.25

    world = bpy.data.worlds.new("ForestPreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs[0].default_value = (0.42, 0.56, 0.72, 1.0)
        bg.inputs[1].default_value = 1.15

    # 暖かな朝の斜光（カメラ側斜め前から照らし、樹皮・葉の濃緑・バットレス陰影をくっきり見せる）
    sun_data = bpy.data.lights.new("Sun", type="SUN")
    sun_data.energy = 3.8
    sun_data.color = (1.0, 0.95, 0.86)
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = (math.radians(46), math.radians(12), math.radians(-145))
    bpy.context.collection.objects.link(sun)

    bpy.ops.mesh.primitive_plane_add(size=180.0, location=(0, 0, 0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    bsdf = next((n for n in gmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.045, 0.062, 0.032, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.96
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.05
    ground.data.materials.append(gmat)

    bpy.ops.import_scene.gltf(filepath=str(IN_GLB))
    placements = {
        # 手前列: 近景3D樹木4種 + 林床スキャン3種
        "TreeCedar_Trunk": (-14.0, 0.0, 0.0),
        "TreeCedar_Leaves": (-14.0, 0.0, 0.0),
        "TreeBroadleaf_Trunk": (-5.5, 0.0, 0.0),
        "TreeBroadleaf_Leaves": (-5.5, 0.0, 0.0),
        "TreeBirch_Trunk": (2.5, 0.0, 0.0),
        "TreeBirch_Leaves": (2.5, 0.0, 0.0),
        "TreeDead_Trunk": (9.0, 0.0, 0.0),
        "UnderstoryFern": (13.2, 0.0, 0.0),
        "UnderstoryShrub": (16.2, 0.0, 0.0),
        "FallenLog": (20.5, 0.0, 0.0),
        # 奥列 (Y=+22m): 遠景インポスター LOD 4種
        "TreeCedar_LOD": (-14.0, 22.0, 0.0),
        "TreeBroadleaf_LOD": (-5.5, 22.0, 0.0),
        "TreeBirch_LOD": (2.5, 22.0, 0.0),
        "TreeDead_LOD": (9.0, 22.0, 0.0),
    }
    for name, loc in placements.items():
        obj = bpy.data.objects.get(name)
        if obj:
            obj.location = loc

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 35.0
    cam_data.clip_end = 300.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return scene, cam


def set_cam_look(cam, eye, target):
    cam.location = Vector(eye)
    direction = Vector(target) - Vector(eye)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def main():
    if not IN_GLB.exists():
        raise FileNotFoundError(f"Missing GLB: {IN_GLB}")
    scene, cam = setup_scene()
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    scene.render.image_settings.file_format = "PNG"

    # 主要検品静止画 (5枚) を先に出力
    key_shots = [
        ("key_01_overview.png", (2.5, -31.0, 7.2), (2.5, 0.0, 5.2)),
        ("key_02_cedar_buttress.png", (-14.0 + 3.2, -3.4, 1.35), (-14.0, 0.0, 0.75)),
        ("key_03_broadleaf_birch.png", (-1.5, -13.5, 5.5), (-1.5, 0.0, 5.8)),
        ("key_04_understory.png", (16.5, -5.8, 1.65), (16.5, 0.0, 0.55)),
        ("key_05_impostor_lods.png", (-2.0, 48.0, 7.5), (-2.0, 22.0, 6.2)),
    ]
    for fname, eye, tgt in key_shots:
        set_cam_look(cam, eye, tgt)
        scene.render.filepath = str(OUT_DIR / fname)
        bpy.ops.render.render(write_still=True)
    print(f"Rendered {len(key_shots)} key inspection stills in {OUT_DIR}")

    if "--stills-only" in sys.argv:
        return

    # 390 フレーム（26秒）のカメラパス:
    #   1..110  : 全種ターンテーブル（引き）
    # 111..185  : 針葉樹 全景（地上3.8m抜け）→ 一体型バットレス根張り接写
    # 186..255  : 広葉樹＆白樺（実写枝葉の濃さと抜け感）
    # 256..325  : 林床スキャン3種（シダ1.0m・低木1.15m・倒木3.85m）接写
    # 326..390  : 遠景インポスター LOD 4種のターン確認
    for f in range(1, 391):
        scene.frame_set(f)
        if f <= 110:
            u = (f - 1) / 109.0
            ang = -math.pi * 0.65 + u * math.pi * 1.15
            eye = (2.5 + math.cos(ang) * 31.0, math.sin(ang) * 31.0, 7.2)
            tgt = (2.5, 0.0, 5.2)
        elif f <= 185:
            u = (f - 111) / 74.0
            if u < 0.5:
                k = u * 2.0
                eye = (-14.0 + math.sin(k * 1.1) * 12.0, -14.5 + k * 4.5, 5.0 - k * 2.5)
                tgt = (-14.0, 0.0, 6.2 - k * 4.4)
            else:
                k = (u - 0.5) * 2.0
                a = -1.2 + k * 1.8
                eye = (-14.0 + math.cos(a) * 4.2, math.sin(a) * 4.2, 1.35)
                tgt = (-14.0, 0.0, 0.65)
        elif f <= 255:
            u = (f - 186) / 69.0
            a = -1.7 + u * 2.0
            rad = 12.5 - 3.5 * math.sin(u * math.pi)
            eye = (-2.0 + math.cos(a) * rad, math.sin(a) * rad, 5.0 + 1.5 * math.sin(u * math.pi))
            tgt = (-2.0, 0.0, 5.8)
        elif f <= 325:
            u = (f - 256) / 69.0
            a = -1.8 + u * 1.9
            eye = (16.5 + math.cos(a) * 6.2, math.sin(a) * 6.2, 1.75)
            tgt = (16.5, 0.0, 0.55)
        else:
            u = (f - 326) / 64.0
            a = 0.65 + u * 1.85
            eye = (-2.0 + math.cos(a) * 26.0, 22.0 + math.sin(a) * 26.0, 7.5)
            tgt = (-2.0, 22.0, 6.0)
        set_cam_look(cam, eye, tgt)
        scene.render.filepath = str(OUT_DIR / f"frame_{f:04d}.png")
        bpy.ops.render.render(write_still=True)

    ffmpeg = find_ffmpeg()
    if ffmpeg:
        cmd = [
            ffmpeg, "-y", "-framerate", "15",
            "-i", str(OUT_DIR / "frame_%04d.png"),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23",
            str(OUT_MP4),
        ]
        subprocess.run(cmd, check=True)
        print(f"Rendered preview MP4: {OUT_MP4} ({OUT_MP4.stat().st_size:,} bytes)")
    else:
        # 外部 ffmpeg が無い場合は Blender 4.5 内蔵の FFMPEG (VSE) で H.264 MP4 へエンコード
        vse_scene = bpy.data.scenes.new("VSE_Encode")
        vse_scene.render.resolution_x = 960
        vse_scene.render.resolution_y = 540
        vse_scene.render.resolution_percentage = 100
        vse_scene.render.fps = 15
        vse_scene.frame_start = 1
        vse_scene.frame_end = 390
        vse_scene.render.image_settings.file_format = "FFMPEG"
        vse_scene.render.ffmpeg.format = "MPEG4"
        vse_scene.render.ffmpeg.codec = "H264"
        vse_scene.render.ffmpeg.constant_rate_factor = "MEDIUM"
        vse_scene.render.filepath = str(OUT_MP4)
        vse_scene.sequence_editor_create()
        files = [{"name": f"frame_{f:04d}.png"} for f in range(1, 391)]
        strip = vse_scene.sequence_editor.sequences.new_image(
            name="PreviewFrames",
            filepath=str(OUT_DIR / "frame_0001.png"),
            channel=1,
            frame_start=1,
        )
        for fi in files[1:]:
            strip.elements.append(fi["name"])
        bpy.context.window.scene = vse_scene
        bpy.ops.render.render(animation=True)
        print(f"Rendered preview MP4 via Blender FFMPEG: {OUT_MP4} ({OUT_MP4.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
