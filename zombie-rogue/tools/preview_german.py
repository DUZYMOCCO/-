"""Render the paired clips from the exported asset, not the build's in-memory poses.

Blender -b --factory-startup --python zombie-rogue/tools/preview_german.py
Optional script arguments: -- GLB OUTPUT_PNG
"""

from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from survivor_german import CLIPS, FRAMES, HIT_FRAME


WIDTH, HEIGHT = 420, 320
SHOTS = (('01  CLUTCH', 9), ('02  LIFT', 17), ('03  APEX', 20), ('04  IMPACT', HIT_FRAME), ('05  FINISH', FRAMES))


def actor(asset, clip, color):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(asset))
    objs = set(bpy.context.scene.objects) - before
    rig, = (o for o in objs if o.type == 'ARMATURE')
    near, = (o for o in objs if o.type == 'MESH' and o.name.split('.')[0] == 'SurvivorNear')
    for o in objs:
        if o.type == 'MESH' and o != near:
            bpy.data.objects.remove(o, do_unlink=True)
    data = rig.animation_data
    strip, = (s for t in data.nla_tracks for s in t.strips if t.name.split('.')[0] == clip)
    data.use_nla = False
    data.action = None
    # Importing a multi-clip GLB leaves the first action's pose on the rig.
    # Reset it so unanimated joints use the same rest basis as a fresh mixer.
    for bone in rig.pose.bones:
        bone.matrix_basis.identity()
    data.action = strip.action
    data.action_slot = strip.action_slot
    mat = near.data.materials[0].copy()
    near.data.materials[0] = mat
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    base = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color']
    source = base.links[0].from_socket
    tint = nodes.new('ShaderNodeMixRGB')
    tint.blend_type = 'MIX'
    tint.inputs[0].default_value = .37
    tint.inputs[2].default_value = (*color, 1)
    links.new(source, tint.inputs[1])
    links.new(tint.outputs[0], base)
    return rig, near


def aim(obj, at):
    obj.rotation_euler = (Vector(at) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def area(name, xyz, power, size):
    data = bpy.data.lights.new(name, 'AREA')
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = xyz
    aim(obj, (0, -.45, .8))
    data.energy, data.shape, data.size = power, 'DISK', size


def text(camera, xy, size, material):
    data = bpy.data.curves.new('Caption', 'FONT')
    data.size = size
    obj = bpy.data.objects.new('Caption', data)
    bpy.context.collection.objects.link(obj)
    obj.parent = camera
    obj.location = (*xy, -1)
    data.materials.append(material)
    return data


def render(asset, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps, scene.render.fps_base = 24, 1
    a = actor(asset, CLIPS[0], (.045, .31, .35))
    b = actor(asset, CLIPS[1], (.58, .19, .065))
    bpy.ops.mesh.primitive_plane_add(size=200)
    floor = bpy.context.object
    mat = bpy.data.materials.new('Matte stage')
    mat.diffuse_color = (.108, .132, .165, 1)
    floor.data.materials.append(mat)
    scene.world = bpy.data.worlds.new('Studio ambience')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.21, .26, .34, 1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .35
    area('Key', (4, -3, 6), 850, 5)
    area('Fill', (-4, 2, 4), 670, 4)
    area('Rim', (1, 5, 4), 500, 3)
    camera = bpy.data.objects.new('Shot camera', bpy.data.cameras.new('Orthographic'))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 4.20
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = WIDTH, HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.file_format = 'PNG'
    ink = bpy.data.materials.new('Caption ink')
    ink.use_nodes = True
    emission = ink.node_tree.nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = (.84, .92, 1, 1)
    ink.node_tree.links.new(emission.outputs[0], ink.node_tree.nodes['Material Output'].inputs['Surface'])
    title = text(camera, (-1.94, 1.40), .126, ink)
    legend = text(camera, (-1.94, -1.50), .094, ink)
    target = Vector((0, -.55, 1.34))
    # Pixel rows in Blender images are bottom-up. Keep a gap between panels.
    gap = 5
    sheet = np.full((2 * HEIGHT + gap, 5 * WIDTH + 4 * gap, 4), .018, dtype=np.float32)
    sheet[:, :, 3] = 1
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as tmp:
        for row, (view, offset) in enumerate((('SIDE', (6, 0, 0)), ('45 DEG', (5, -5, 1.7)))):
            camera.location = target + Vector(offset)
            aim(camera, target)
            for col, (name, frame) in enumerate(SHOTS):
                scene.frame_set(frame)
                title.body = name
                legend.body = f'{view}  /  F{frame:02d}  /  TEAL: THROWER   AMBER: VICTIM'
                path = str(Path(tmp) / f'{row}_{col}.png')
                scene.render.filepath = path
                bpy.ops.render.render(write_still=True)
                panel = bpy.data.images.load(path, check_existing=False)
                pixels = np.empty(WIDTH * HEIGHT * 4, dtype=np.float32)
                panel.pixels.foreach_get(pixels)
                x, y = col * (WIDTH + gap), (1 - row) * (HEIGHT + gap)
                sheet[y:y + HEIGHT, x:x + WIDTH] = pixels.reshape((HEIGHT, WIDTH, 4))
                bpy.data.images.remove(panel)
        image = bpy.data.images.new('German suplex: paired clips', sheet.shape[1], sheet.shape[0])
        image.pixels.foreach_set(sheet.ravel())
        image.filepath_raw = str(output)
        image.file_format = 'PNG'
        image.save()
    # Confirm exported models, not merely marker bones, touch the floor.
    for frame in (0, 9, 17, 20, 25, 28, 34, 38, 40):
        scene.frame_set(frame)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        print('GROUND', frame, [round(min((mesh.matrix_world @ v.co).z for v in
                                        mesh.evaluated_get(depsgraph).data.vertices), 4) for _, mesh in (a, b)])


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    asset, output = map(Path, args) if args else (ROOT / 'assets/models/survivor.glb',
                                                ROOT / 'docs/previews/sol30/german_suplex_sheet.png')
    render(asset.resolve(), output.resolve())
