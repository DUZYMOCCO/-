"""Export clothed, lightweight anime girl GLBs for zombie-rogue.

Generates 3 GLBs into zombie-rogue/assets/models/:
  - girl_casual.glb : 155cm Yumeka (YMdp) in olive hoodie + navy skirt + boots (Idle)
  - girl_trader.glb : 135cm Yumeka (girl_anim) in warm merchant tunic + pants + boots (Idle, Wave)
  - girl_bandit.glb : 155cm Yumeka (YMdp) in dirty ragged jacket + muddy pants + red sash (Idle, Walk, Run, Attack)

Run with Blender 4.5:
  blender -b --factory-startup --python zombie-rogue/tools/export_anime_girls.py
"""
import math
import os
import random
from pathlib import Path
import bpy
import bmesh
from mathutils import Euler, Vector

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / 'assets' / 'models'
YM_SRC = Path(r'D:\FRACTAL_BLUE\scratch\yumeka_base_20260930\YMdp_metres.blend')
MD_SRC = Path(r'D:\MuscleDetective\opencode_kids_girl\data\anim\girl_anim.blend')


def make_fabric_image(name, base_rgb, stripe_rgb=None, dirty=False, size=256):
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    rng = random.Random(hash(name) & 0xffffffff)
    px = [0.0] * (size * size * 4)
    br, bg, bb = base_rgb
    for y in range(size):
        v = y / size
        for x in range(size):
            u = x / size
            weave = (math.sin(x * 0.9) * math.cos(y * 0.9)) * 0.025
            n = (rng.random() - 0.5) * (0.09 if dirty else 0.03)
            r, g, b = br + weave + n, bg + weave + n, bb + weave + n
            if stripe_rgb and (0.42 < v < 0.52):
                r, g, b = stripe_rgb[0] + n, stripe_rgb[1] + n, stripe_rgb[2] + n
            if dirty:
                # Grime patches, mud splatters, oil stains and worn dark edges
                patch = math.sin(u * 13.0 + math.cos(v * 9.0) * 1.4) * math.sin(v * 11.0 - u * 5.0)
                if patch > 0.35:
                    mud = min(1.0, (patch - 0.35) * 1.9)
                    r = r * (1 - mud * 0.55) + 0.14 * mud
                    g = g * (1 - mud * 0.58) + 0.11 * mud
                    b = b * (1 - mud * 0.62) + 0.08 * mud
                # Rust / dried blood specks
                speck = math.sin(u * 29.0 + v * 17.0) * math.cos(u * 19.0 - v * 23.0)
                if speck > 0.72:
                    r = r * 0.5 + 0.28
                    g = g * 0.4 + 0.07
                    b = b * 0.4 + 0.05
                # Hem mud gradient
                if v < 0.25:
                    hem = (0.25 - v) / 0.25
                    r = r * (1 - hem * 0.45) + 0.15 * hem
                    g = g * (1 - hem * 0.48) + 0.12 * hem
                    b = b * (1 - hem * 0.52) + 0.09 * hem
            idx = (y * size + x) * 4
            px[idx] = max(0.0, min(1.0, r))
            px[idx + 1] = max(0.0, min(1.0, g))
            px[idx + 2] = max(0.0, min(1.0, b))
            px[idx + 3] = 1.0
    img.pixels.foreach_set(px)
    img.pack()
    return img


def make_cloth_material(name, base_rgb, roughness=0.82, stripe_rgb=None, dirty=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = make_fabric_image(f'{name}_tex', base_rgb, stripe_rgb=stripe_rgb, dirty=dirty)
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def clone_body_garment(body_obj, name, mat, z_min_u, z_max_u, offset=0.011, max_abs_x_u=None, skirt_flare=0.0):
    dup = body_obj.copy()
    dup.data = body_obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)
    dup.data.materials.clear()
    dup.data.materials.append(mat)

    zs = [v.co.z for v in dup.data.vertices]
    z0, z1 = min(zs), max(zs)
    h = max(0.1, z1 - z0)

    bm = bmesh.new()
    bm.from_mesh(dup.data)
    bm.verts.ensure_lookup_table()
    bm.normal_update()

    keep = set()
    for v in bm.verts:
        u = (v.co.z - z0) / h
        if z_min_u <= u <= z_max_u:
            if max_abs_x_u is None or abs(v.co.x) <= max_abs_x_u * h:
                keep.add(v)

    del_verts = [v for v in bm.verts if v not in keep]
    bmesh.ops.delete(bm, geom=del_verts, context='VERTS')
    bm.normal_update()

    for v in bm.verts:
        u = (v.co.z - z0) / h
        v.co += v.normal * offset
        if skirt_flare > 0.0 and u < z_max_u:
            t = max(0.0, min(1.0, (z_max_u - u) / max(0.01, z_max_u - z_min_u)))
            radial = Vector((v.co.x, v.co.y, 0.0))
            if radial.length > 0.01:
                v.co.x += radial.x * skirt_flare * (t ** 1.15)
                v.co.y += radial.y * skirt_flare * (t ** 1.15)

    bm.to_mesh(dup.data)
    bm.free()
    dup.data.update()
    return dup


def cull_hidden_torso(body_obj, z_min_u=0.22, z_max_u=0.80, max_abs_x_u=0.14):
    zs = [v.co.z for v in body_obj.data.vertices]
    z0, z1 = min(zs), max(zs)
    h = max(0.1, z1 - z0)
    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    del_faces = []
    for f in bm.faces:
        c = f.calc_center_median()
        u = (c.z - z0) / h
        if z_min_u <= u <= z_max_u and abs(c.x) <= max_abs_x_u * h:
            del_faces.append(f)
    bmesh.ops.delete(bm, geom=del_faces, context='FACES_ONLY')
    # Delete orphaned verts
    orphan = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=orphan, context='VERTS')
    bm.to_mesh(body_obj.data)
    bm.free()
    body_obj.data.update()


def shrink_textures(max_dim=512, dirty_hair=False):
    for img in bpy.data.images:
        if img.size[0] == 0 or img.size[1] == 0:
            continue
        if max(img.size[0], img.size[1]) > max_dim:
            scale = max_dim / max(img.size[0], img.size[1])
            nw = max(64, int(round(img.size[0] * scale)))
            nh = max(64, int(round(img.size[1] * scale)))
            try:
                img.scale(nw, nh)
            except Exception:
                pass
        if dirty_hair and 'hair' in img.name.lower():
            try:
                n = len(img.pixels)
                arr = list(img.pixels)
                for i in range(0, n, 4):
                    arr[i] *= 0.62
                    arr[i + 1] *= 0.56
                    arr[i + 2] *= 0.52
                img.pixels.foreach_set(arr)
            except Exception:
                pass
        try:
            img.pack()
        except Exception:
            pass


def simplify_meshes(armature):
    for obj in list(bpy.data.objects):
        if obj.type != 'MESH':
            continue
        if obj.name == 'Yumeka_Cos_Panty':
            bpy.data.objects.remove(obj, do_unlink=True)
            continue
        # Remove shape keys so decimation works and GLB stays ~1MB for mobile PWA
        if obj.data.shape_keys:
            obj.shape_key_clear()
        n = len(obj.data.polygons)
        if n < 300:
            continue
        ratio = 0.55 if obj.name == 'Body' else 0.40 if 'Hair' in obj.name else 0.35
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        mod = obj.modifiers.new('DecimateMobile', 'DECIMATE')
        mod.ratio = ratio
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            obj.modifiers.remove(mod)
        obj.select_set(False)


def append_actions(src_blend, wanted_map):
    imported = {}
    with bpy.data.libraries.load(str(src_blend), link=False) as (data_from, data_to):
        avail = set(data_from.actions)
        to_load = [src for src in wanted_map.keys() if src in avail]
        data_to.actions = to_load
    for act in list(bpy.data.actions):
        if act.name in wanted_map:
            new_name = wanted_map[act.name]
            act.name = new_name
            imported[new_name] = act
    return imported


def create_bandit_attack_action(armature):
    act = bpy.data.actions.new('Attack')
    armature.animation_data_create()
    armature.animation_data.action = act
    bones = armature.pose.bones
    keys = [
        (1, 0.0, (0.0, 0.0, 0.0), (0.35, 0.0, -1.05), (0.0, 0.0, -0.35), (0.25, 0.0, 1.05)),
        (7, -0.35, (-0.15, 0.0, -0.45), (-0.75, 0.3, -0.35), (0.0, 0.0, -1.15), (0.4, 0.0, 0.95)),
        (14, 0.55, (0.25, 0.0, 0.55), (1.15, -0.25, -0.85), (0.0, 0.0, -0.25), (0.1, 0.0, 1.15)),
        (20, 0.35, (0.15, 0.0, 0.35), (0.85, -0.15, -0.95), (0.0, 0.0, -0.4), (0.2, 0.0, 1.1)),
        (26, 0.0, (0.0, 0.0, 0.0), (0.35, 0.0, -1.05), (0.0, 0.0, -0.35), (0.25, 0.0, 1.05)),
    ]
    for frame, spine_z, spine_e, ua_r, la_r, ua_l in keys:
        for pb in bones:
            pb.rotation_mode = 'XYZ'
        if 'Spine' in bones:
            bones['Spine'].rotation_euler = Euler(spine_e, 'XYZ')
            bones['Spine'].keyframe_insert('rotation_euler', frame=frame)
        if 'UpperArm_R' in bones:
            bones['UpperArm_R'].rotation_euler = Euler(ua_r, 'XYZ')
            bones['UpperArm_R'].keyframe_insert('rotation_euler', frame=frame)
        if 'LowerArm_R' in bones:
            bones['LowerArm_R'].rotation_euler = Euler(la_r, 'XYZ')
            bones['LowerArm_R'].keyframe_insert('rotation_euler', frame=frame)
        if 'UpperArm_L' in bones:
            bones['UpperArm_L'].rotation_euler = Euler(ua_l, 'XYZ')
            bones['UpperArm_L'].keyframe_insert('rotation_euler', frame=frame)
    armature.animation_data.action = None
    return act


def push_nla_tracks(armature, actions_dict):
    armature.animation_data_create()
    armature.animation_data.action = None
    for tr in list(armature.animation_data.nla_tracks):
        armature.animation_data.nla_tracks.remove(tr)
    for name, act in actions_dict.items():
        if not act:
            continue
        tr = armature.animation_data.nla_tracks.new()
        tr.name = name
        tr.strips.new(name, int(act.frame_range[0]), act)
        tr.mute = True


def export_variant(src_blend, out_name, top_cfg, bot_cfg, boot_cfg, action_map, dirty=False, add_attack=False):
    bpy.ops.wm.open_mainfile(filepath=str(src_blend), load_ui=False)
    armature = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    body = bpy.data.objects['Yumeka_Body']

    # Clear unrelated actions first
    keep_src = set(action_map.keys())
    for act in list(bpy.data.actions):
        if act.name not in keep_src:
            bpy.data.actions.remove(act)

    # Create clothed meshes skinned identically to Yumeka_Body
    top_mat = make_cloth_material(f'{out_name}_top', top_cfg['rgb'], roughness=0.88 if dirty else 0.78,
                                  stripe_rgb=top_cfg.get('stripe'), dirty=dirty)
    bot_mat = make_cloth_material(f'{out_name}_bot', bot_cfg['rgb'], roughness=0.90 if dirty else 0.80, dirty=dirty)
    boot_mat = make_cloth_material(f'{out_name}_boot', boot_cfg['rgb'], roughness=0.72 if dirty else 0.58, dirty=dirty)

    clone_body_garment(body, 'Garment_Top', top_mat, top_cfg['z0'], top_cfg['z1'],
                       offset=0.012, max_abs_x_u=top_cfg.get('max_x', 0.34))
    clone_body_garment(body, 'Garment_Bottom', bot_mat, bot_cfg['z0'], bot_cfg['z1'],
                       offset=0.011, max_abs_x_u=0.20, skirt_flare=bot_cfg.get('flare', 0.0))
    clone_body_garment(body, 'Garment_Boots', boot_mat, 0.0, 0.21, offset=0.010, max_abs_x_u=0.22)

    # Remove skin underneath clothes to prevent poke-through and save triangles
    cull_hidden_torso(body, z_min_u=bot_cfg['cull_z0'], z_max_u=top_cfg['z1'] - 0.03, max_abs_x_u=0.145)

    simplify_meshes(armature)
    shrink_textures(max_dim=512, dirty_hair=dirty)

    # Gather / append animations
    actions = {}
    if src_blend == MD_SRC:
        for src_name, dst_name in action_map.items():
            if src_name in bpy.data.actions:
                act = bpy.data.actions[src_name]
                act.name = dst_name
                actions[dst_name] = act
    else:
        actions.update(append_actions(MD_SRC, action_map))

    if add_attack:
        actions['Attack'] = create_bandit_attack_action(armature)

    push_nla_tracks(armature, actions)

    out_path = OUT_DIR / out_name
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format='GLB',
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_optimize_animation_size=True,
        export_morph=False,
        export_vertex_color='NONE',
        export_image_format='JPEG',
        export_image_quality=75,
        export_yup=True,
        export_def_bones=False,
    )
    print(f'[EXPORT] {out_path.name}: {out_path.stat().st_size} bytes, actions={list(actions.keys())}')


def main():
    # 1. Casual 155cm Yumeka (Ordinary house resident)
    export_variant(
        YM_SRC,
        'girl_casual.glb',
        top_cfg={'rgb': (0.28, 0.38, 0.30), 'z0': 0.46, 'z1': 0.94, 'max_x': 0.44, 'stripe': (0.78, 0.72, 0.56)},
        bot_cfg={'rgb': (0.16, 0.20, 0.29), 'z0': 0.31, 'z1': 0.53, 'flare': 0.42, 'cull_z0': 0.35},
        boot_cfg={'rgb': (0.24, 0.16, 0.11)},
        action_map={'GIRL_idle': 'Idle'},
        dirty=False,
    )

    # 2. Small 135cm MuscleDetective Yumeka (Trader house companion)
    export_variant(
        MD_SRC,
        'girl_trader.glb',
        top_cfg={'rgb': (0.64, 0.43, 0.18), 'z0': 0.44, 'z1': 0.94, 'max_x': 0.44, 'stripe': (0.22, 0.42, 0.38)},
        bot_cfg={'rgb': (0.22, 0.20, 0.18), 'z0': 0.17, 'z1': 0.53, 'flare': 0.0, 'cull_z0': 0.20},
        boot_cfg={'rgb': (0.28, 0.18, 0.10)},
        action_map={'GIRL_idle': 'Idle', 'GIRL_wave_v4': 'Wave'},
        dirty=False,
    )

    # 3. Dirty Bandit/Thief 155cm Yumeka (Hostile female bandit/thief/robber)
    export_variant(
        YM_SRC,
        'girl_bandit.glb',
        top_cfg={'rgb': (0.20, 0.19, 0.18), 'z0': 0.47, 'z1': 0.94, 'max_x': 0.44, 'stripe': (0.52, 0.14, 0.12)},
        bot_cfg={'rgb': (0.26, 0.24, 0.19), 'z0': 0.17, 'z1': 0.53, 'flare': 0.0, 'cull_z0': 0.20},
        boot_cfg={'rgb': (0.14, 0.11, 0.09)},
        action_map={'GIRL_idle': 'Idle', 'GIRL_walk': 'Walk', 'GIRL_run_A2': 'Run'},
        dirty=True,
        add_attack=True,
    )


if __name__ == '__main__':
    main()
