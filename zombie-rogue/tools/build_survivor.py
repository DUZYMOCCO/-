"""Build the Border Town survivor and its shared, reduced skinned rig in Blender 4.5.

Run with Blender's --background --factory-startup --python build_survivor.py -- SOURCE_BLEND [--output FILE].
SOURCE_BLEND is the project's AdultMale_MannyRig18_metres.blend. It is opened read-only.
Use --preserve-clips-from ROUND36_GLB to keep its rig and clips byte-for-byte,
renaming only the old rifle pair before appending the new pair.
"""

from argparse import ArgumentParser
from copy import deepcopy
import json
import math
from pathlib import Path
import random
import struct
import sys
from tempfile import TemporaryDirectory

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector


HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parent / 'assets' / 'models' / 'survivor.glb'
FPS = 24
TAU = math.tau
V = Vector
JACKET, SEAM, PACK, PANTS, BOOT, SKIN, HAIR, WEBBING, BUCKLE, RED, EYE, IRIS = (
    2, 3, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15)

JOINTS = {
    'Root': (None, (0, 0, 0)),
    'Pelvis': ('Root', (0, 0, .91)),
    'Spine': ('Pelvis', (0, .008, 1.05)),
    'Chest': ('Spine', (0, .01, 1.27)),
    'Head': ('Chest', (0, .01, 1.59)),
}
for side, sign in (('R', 1), ('L', -1)):
    JOINTS.update({
        f'Arm{side}': ('Chest', (sign * .205, -.002, 1.422)),
        f'Elbow{side}': (f'Arm{side}', (sign * .342, -.013, 1.185)),
        f'Hand{side}': (f'Elbow{side}', (sign * .404, .129, .985)),
        f'Hip{side}': ('Pelvis', (sign * .104, .012, .91)),
        f'Knee{side}': (f'Hip{side}', (sign * .127, .014, .492)),
        f'Ankle{side}': (f'Knee{side}', (sign * .138, -.018, .111)),
    })
JOINTS['MeleeGrip'] = ('HandR', (.409, .172, .933))
JOINTS['GunGrip'] = ('HandR', (.409, .172, .974))
HEADS = {name: V(pos) for name, (_, pos) in JOINTS.items()}


def remap_source(co):
    # The source faces -Y. In Blender our character faces +Y, yielding -Z in glTF.
    return V((-co.x, -co.y, co.z - .024))


def clamp(value, low=0, high=1):
    return min(high, max(low, value))


class Surface:
    def __init__(self):
        self.points = []
        self.weights = []
        self.colors = []
        self.faces = []
        self.face_uvs = []

    def vert(self, point, blend, tone=1.0):
        self.points.append(tuple(point))
        self.weights.append({blend: 1} if isinstance(blend, str) else blend)
        self.colors.append(tone)
        return len(self.points) - 1

    def face(self, verts, uvs, tile):
        self.faces.append(tuple(verts))
        if tile is None:
            self.face_uvs.append(tuple((.010 + u * .480, .010 + v * .480) for u, v in uvs))
        else:
            x, y = tile % 4, tile // 4
            self.face_uvs.append(tuple((x * .25 + .012 + u * .226, y * .25 + .012 + v * .226)
                                       for u, v in uvs))

    def rings(self, rows, tile, sections=12, axis=None, phase=0, folds=0):
        """Row is (center, width radius, depth radius, vertex weights)."""
        centers = [V(row[0]) for row in rows]
        direction = V(axis) if axis else (centers[-1] - centers[0]).normalized()
        across = V((1, 0, 0))
        if abs(direction.dot(across)) > .90:
            across = V((0, 1, 0))
        width = (across - direction * direction.dot(across)).normalized()
        depth = direction.cross(width).normalized()
        indices = []
        for i, (_, radius_w, radius_d, blend) in enumerate(rows):
            ring = []
            for j in range(sections):
                t = TAU * j / sections
                wrinkle = math.sin(5 * t + i * 1.9 + phase) * folds
                point = centers[i] + width * ((radius_w + wrinkle * .65) * math.cos(t))
                point += depth * ((radius_d + wrinkle) * math.sin(t))
                shade = 0.91 + .065 * math.sin(t) + .025 * math.sin(i * 2 + j * 11)
                ring.append(self.vert(point, blend, shade))
            indices.append(ring)
        last = len(rows) - 1
        for i in range(last):
            for j in range(sections):
                k = (j + 1) % sections
                verts = (indices[i][j], indices[i][k], indices[i + 1][k], indices[i + 1][j])
                self.face(verts, ((j / sections, i / last), ((j + 1) / sections, i / last),
                                  ((j + 1) / sections, (i + 1) / last), (j / sections, (i + 1) / last)), tile)
        uv = tuple((.5 + .49 * math.cos(TAU * j / sections), .5 + .49 * math.sin(TAU * j / sections))
                   for j in range(sections))
        self.face(indices[0][::-1], uv[::-1], tile)
        self.face(indices[-1], uv, tile)

    def ellipsoid(self, center, scale, blend, tile, sections=10, steps=5, axis=(0, 0, 1)):
        a = V(axis).normalized()
        c = V(center)
        rows = []
        for i in range(steps + 1):
            t = .015 + (math.pi - .03) * i / steps
            rows.append((c - a * (math.cos(t) * scale[2]), math.sin(t) * scale[0],
                         math.sin(t) * scale[1], blend))
        self.rings(rows, tile, sections, axis)

    def cord(self, path, radius, tile, blend, sections=5):
        for a, b in zip(path, path[1:]):
            self.rings([(a, radius, radius, blend), (b, radius, radius, blend)], tile, sections)

    def quad(self, points, blend, tile):
        self.face([self.vert(p, blend) for p in points], ((0, 0), (1, 0), (1, 1), (0, 1)), tile)

    def make(self, name, armature, material):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        mesh.update()
        uv = mesh.uv_layers.new(name='Atlas')
        colors = mesh.color_attributes.new(name='Weather', type='FLOAT_COLOR', domain='POINT')
        for idx, tone in enumerate(self.colors):
            colors.data[idx].color = (tone, tone, tone, 1)
        for polygon, coords in zip(mesh.polygons, self.face_uvs):
            polygon.use_smooth = True
            for idx, coords2 in zip(polygon.loop_indices, coords):
                uv.data[idx].uv = coords2
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = armature
        obj.data.materials.append(material)
        group_map = {name: obj.vertex_groups.new(name=name) for name in JOINTS}
        for index, weights in enumerate(self.weights):
            for name, value in weights.items():
                if value > .001:
                    group_map[name].add([index], value, 'REPLACE')
        modifier = obj.modifiers.new('Shared skin', 'ARMATURE')
        modifier.object = armature
        return obj


def texture_and_face():
    body = bpy.data.objects['AdultMale_Body']
    old = bpy.data.images['AdultMale_basecolor_v26.png']
    old.colorspace_settings.name = 'sRGB'
    old.scale(246, 246)
    head_texels = tuple(old.pixels)
    s = Surface()
    s_materials = ['AdultMale_Body', 'AdultMale_EyeWhite_L', 'AdultMale_EyeWhite_R',
                   'AdultMale_Iris_L', 'AdultMale_Iris_R', 'AdultMale_EyelidRim_L', 'AdultMale_EyelidRim_R']
    for name in s_materials:
        source = bpy.data.objects[name]
        temp = source.copy()
        temp.data = source.data.copy()
        if temp.data.shape_keys:
            temp.shape_key_clear()
        temp.modifiers.clear()
        temp.parent = None
        bpy.context.collection.objects.link(temp)
        tile = None
        if name == body.name:
            bm = bmesh.new()
            bm.from_mesh(temp.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < 1.553], context='VERTS')
            bm.to_mesh(temp.data)
            bm.free()
            activate(temp)
            dec = temp.modifiers.new('Retain face silhouette', 'DECIMATE')
            dec.ratio = .24
            bpy.ops.object.modifier_apply(modifier=dec.name)
        elif 'EyeWhite' in name:
            tile = EYE
        elif 'Iris' in name:
            tile = IRIS
        else:
            tile = SKIN
            activate(temp)
            dec = temp.modifiers.new('Reduce eyelid', 'DECIMATE')
            dec.ratio = .26
            bpy.ops.object.modifier_apply(modifier=dec.name)
        base = len(s.points)
        for vert in temp.data.vertices:
            s.vert(remap_source(vert.co), 'Head')
        layer = temp.data.uv_layers.active
        for face in temp.data.polygons:
            if name == body.name and face.material_index != 0:
                continue
            uvs = (tuple(layer.data[j].uv) for j in face.loop_indices) if layer else ((.5, .5),) * len(face.vertices)
            s.face([base + j for j in face.vertices], uvs, tile)
        bpy.data.objects.remove(temp, do_unlink=True)
    atlas = bpy.data.images.new('Worn clothing and skin atlas', width=512, height=512, alpha=False)
    atlas.colorspace_settings.name = 'sRGB'
    rng = random.Random(714295)
    palettes = {
        JACKET: (102, 117, 108), SEAM: (64, 84, 78), PACK: (139, 116, 77),
        PANTS: (65, 73, 69), BOOT: (57, 48, 42), SKIN: (177, 124, 91),
        HAIR: (54, 43, 38), WEBBING: (50, 56, 50), BUCKLE: (126, 122, 105),
        RED: (147, 78, 56), EYE: (194, 179, 158), IRIS: (66, 63, 48),
    }
    data = []
    for y in range(512):
        for x in range(512):
            tx, ty = x % 128, y % 128
            key = x // 128 + 4 * (y // 128)
            if key not in palettes:
                i = (max(0, min(245, y - 5)) * 246 + max(0, min(245, x - 5))) * 4
                data.extend((*head_texels[i:i + 3], 1.0))
                continue
            color = palettes[key]
            grain = rng.gauss(0, 1.25) + 4 * math.sin(tx * .17 + ty * .11) * math.sin(ty * .09)
            if key in (JACKET, SEAM, PACK, PANTS, RED, WEBBING):
                grain += (3 if tx % 4 == 0 else -1) + (2 if ty % 3 == 0 else -.5)
                grain += (3 * math.sin(ty * .78) + 7 * math.sin(ty * .12)) * math.cos(tx * .066)
                if key == SEAM and ty % 21 in (2, 3):
                    grain += 11 if tx % 8 < 4 else 1
            elif key in (HAIR, BOOT):
                grain += 4 * math.sin(tx * .64 + 3 * math.sin(ty * .07))
            elif key == BUCKLE:
                grain += 5 * math.sin(tx * .2 + ty * 2) + (11 if rng.random() < .02 else 0)
            if key == IRIS:
                grain -= 25 * (abs(tx - 64) < 26 and abs(ty - 64) < 26)
            data.extend((*[clamp((channel + grain) / 255) for channel in color], 1.0))
    atlas.pixels.foreach_set(data)
    atlas.pack()
    material = bpy.data.materials.new('Survivor woven canvas, leather and skin')
    material.diffuse_color = (.48, .55, .49, 1)
    material.use_nodes = True
    tree = material.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = atlas
    tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = .82
    material.use_backface_culling = True
    return material, s


def activate(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def torso_and_gear(s):
    s.rings([
        ((0, -.005, .846), .156, .094, 'Pelvis'), ((0, -.008, .944), .175, .109, 'Pelvis'),
        ((0, -.006, .989), .159, .112, {'Pelvis': .65, 'Spine': .35}),
        ((0, -.004, 1.059), .168, .109, 'Spine'),
        ((0, .001, 1.13), .174, .111, {'Spine': .60, 'Chest': .40}),
        ((0, -.005, 1.215), .185, .118, {'Spine': .2, 'Chest': .8}),
        ((0, -.015, 1.314), .198, .114, 'Chest'), ((0, -.012, 1.401), .213, .102, 'Chest'),
        ((0, -.005, 1.463), .175, .080, 'Chest'), ((0, .007, 1.498), .096, .073, 'Chest'),
    ], JACKET, 18, folds=.005)
    s.rings([((0, .008, 1.459), .093, .067, 'Chest'), ((0, .010, 1.515), .072, .057, 'Chest'),
             ((0, .006, 1.565), .064, .060, {'Chest': .6, 'Head': .4}),
             ((0, .006, 1.598), .064, .054, 'Head')], SKIN, 12)
    s.rings([((0, .003, 1.461), .096, .076, 'Chest'), ((0, .006, 1.495), .086, .069, 'Chest'),
             ((0, .009, 1.535), .086, .067, 'Chest')], SEAM, 12, folds=.003)
    s.cord([(-.006, .068, 1.53), (.002, .097, 1.442), (.003, .107, 1.322),
            (-.004, .119, 1.212), (.001, .111, 1.139)], .007, WEBBING, 'Chest')
    s.cord([(.001, .112, 1.138), (.002, .101, 1.058), (.007, .108, .97)], .006, WEBBING, 'Spine')
    s.rings([((0, -.009, .93), .168, .106, 'Pelvis'), ((0, -.009, .969), .173, .109, 'Pelvis')], WEBBING, 14)
    s.ellipsoid((.009, .107, .949), (.033, .012, .020), 'Pelvis', BUCKLE, 8, 3)
    for sign in (-1, 1):
        x = sign * .105
        s.ellipsoid((x, .105, 1.244), (.065, .019, .059), 'Chest', JACKET, 8, 4)
        s.cord([(x - .051, .111, 1.272), (x, .128, 1.274), (x + .051, .110, 1.272)], .0045, SEAM, 'Chest')
        s.ellipsoid((x, .130, 1.267), (.006, .003, .006), 'Chest', BUCKLE, 6, 3)
    # Rounded lumbar pack with a flap and straps following the clavicles.
    s.rings([((0, -.123, 1.063), .104, .049, 'Chest'), ((0, -.172, 1.119), .147, .061, 'Chest'),
             ((0, -.186, 1.286), .148, .071, 'Chest'), ((0, -.163, 1.411), .132, .052, 'Chest'),
             ((0, -.138, 1.466), .087, .039, 'Chest')], PACK, 12, folds=.004)
    s.rings([((0, -.206, 1.309), .145, .052, 'Chest'), ((0, -.192, 1.398), .142, .049, 'Chest'),
             ((0, -.143, 1.469), .10, .042, 'Chest')], PACK, 12)
    for sign in (-1, 1):
        x = sign * .125
        s.cord([(x, -.201, 1.333), (x, -.118, 1.453), (x, -.035, 1.475),
                (x, .064, 1.439), (x, .111, 1.339), (x, .121, 1.227)], .016, WEBBING, 'Chest')
        s.ellipsoid((x, .125, 1.325), (.019, .009, .024), 'Chest', BUCKLE, 6, 3)
    s.ellipsoid((.113, -.226, 1.165), (.037, .037, .077), 'Chest', RED, 8, 4)
    s.cord([(-.072, -.249, 1.33), (.011, -.263, 1.33), (.077, -.249, 1.33)], .006, WEBBING, 'Chest')


def limbs(s):
    for side, sign in (('R', 1), ('L', -1)):
        arm, elbow, hand, hip, knee, ankle = [name + side for name in ('Arm', 'Elbow', 'Hand', 'Hip', 'Knee', 'Ankle')]
        sh, el, wh, hi, kn, an = [HEADS[n] for n in (arm, elbow, hand, hip, knee, ankle)]
        s.rings([
            (sh.lerp(HEADS['Chest'], .27), .082, .079, {'Chest': .48, arm: .52}),
            (sh, .099, .093, {'Chest': .24, arm: .76}),
            (sh.lerp(el, .32), .088, .081, arm), (sh.lerp(el, .69), .065, .069, arm),
            (sh.lerp(el, .94), .062, .057, {arm: .58, elbow: .42}),
            (el.lerp(wh, .10), .061, .061, {arm: .35, elbow: .65}),
            (el.lerp(wh, .32), .061, .063, elbow), (el.lerp(wh, .72), .050, .052, elbow),
            (el.lerp(wh, .91), .043, .045, elbow), (wh, .039, .043, {elbow: .65, hand: .35}),
        ], JACKET, 12, phase=sign, folds=.005)
        s.rings([(el.lerp(wh, .88), .046, .049, elbow), (el.lerp(wh, .98), .044, .044, elbow)], SEAM, 12)
        if sign < 0:
            s.ellipsoid(tuple(sh.lerp(el, .41) + V((-.066, .015, .009))), (.013, .045, .045), arm, RED, 8, 4)
        fist = wh + V((sign * .009, .038, -.055))
        s.ellipsoid(wh.lerp(fist, .61), (.041, .037, .065), hand, SKIN, 11, 5, (0, .42, -.90))
        # Four bent fingers wrap around the -Z socket barrel. Their centers are
        # spaced along the grip axis, with the thumb returning across the index.
        for idx in range(4):
            f = fist + V((0, .037 - idx * .023, .019 if idx == 0 else .008))
            points = [f + V((sign * x, 0, z)) for x, z in ((.030, .007), (.032, -.018),
                                                             (.019, -.033), (-.003, -.037), (-.018, -.020), (-.020, -.007))]
            s.rings([(p, .010 - idx * .0009, .010 - idx * .0007, hand) for p in points], SKIN, 6, (0, 0, -1))
        s.cord([fist + V((sign * -.030, -.021, .019)), fist + V((sign * -.035, .016, .028)),
                fist + V((sign * -.022, .033, .010))], .012, SKIN, hand, 7)
        s.rings([
            (hi + V((0, 0, .044)), .102, .109, {'Pelvis': .47, hip: .53}),
            (hi.lerp(kn, .14), .100, .103, hip), (hi.lerp(kn, .40), .088, .087, hip),
            (hi.lerp(kn, .69), .072, .070, hip),
            (hi.lerp(kn, .94), .068, .072, {hip: .68, knee: .32}),
            (kn.lerp(an, .10), .064, .067, {hip: .32, knee: .68}), (kn.lerp(an, .30), .069, .064, knee),
            (kn.lerp(an, .53), .065, .061, knee), (kn.lerp(an, .72), .059, .059, knee),
            (kn.lerp(an, .87), .054, .055, {knee: .77, ankle: .23}),
        ], PANTS, 12, phase=-sign, folds=.005)
        cargo = hi.lerp(kn, .42) + V((sign * .071, .020, 0))
        s.ellipsoid(cargo, (.027, .064, .095), hip, PANTS, 8, 4)
        s.cord([cargo + V((.007 * sign, -.044, .052)), cargo + V((.026 * sign, 0, .055)),
                cargo + V((.012 * sign, .048, .052))], .005, SEAM, hip)
        s.rings([
            (an + V((0, .039, -.103)), .068, .132, ankle), (an + V((0, .041, -.081)), .071, .135, ankle),
            (an + V((0, .044, -.060)), .069, .132, ankle), (an + V((0, .034, -.037)), .067, .115, ankle),
            (an + V((0, .011, .008)), .065, .082, ankle), (an + V((0, -.005, .071)), .062, .061, ankle),
            (an + V((0, -.003, .114)), .058, .057, {ankle: .72, knee: .28}),
        ], BOOT, 12, axis=(0, 0, 1), folds=.001)
        for i in range(3):
            s.cord([an + V((-.023, .101 - .012 * i, -.012 + .023 * i)),
                    an + V((.024, .103 - .012 * i, -.012 + .023 * i))], .0035, PACK, ankle, 4)


def hair(s):
    points = []
    sections = 18
    rows = 9
    for r in range(rows):
        ring = []
        f = (r + .03) / (rows - .97)
        for i in range(sections):
            theta = i / sections * TAU
            front = max(0, math.sin(theta))
            back = max(0, -math.sin(theta))
            wave = math.sin(theta * 3.0 + .62) * .07 + math.cos(theta * 7 - .2) * .02
            phi = f * (1.67 - front * .64 + back * .35 + wave)
            x = math.sin(phi) * math.cos(theta) * .087
            y = math.sin(phi) * math.sin(theta) * .104 + .006
            z = math.cos(phi) * .114 + 1.691
            swept = math.sin(theta * 7 + f * 6) * .0025 * math.sin(phi)
            ring.append(s.vert((x + swept + (1 - f) * .012, y, z + swept), 'Head', .84 + front * .12 + f * .045))
        points.append(ring)
    for r in range(rows - 1):
        for i in range(sections):
            j = (i + 1) % sections
            s.face((points[r][i], points[r + 1][i], points[r + 1][j], points[r][j]),
                   ((i / sections, r / rows), (i / sections, (r + 1) / rows),
                    ((i + 1) / sections, (r + 1) / rows), ((i + 1) / sections, r / rows)), HAIR)
    s.face(points[0], tuple((.5, .5) for _ in points[0]), HAIR)


def make_rig():
    data = bpy.data.armatures.new('Survivor lightweight hierarchy')
    armature = bpy.data.objects.new('Survivor', data)
    bpy.context.collection.objects.link(armature)
    activate(armature)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (parent, head) in JOINTS.items():
        bone = data.edit_bones.new(name)
        bone.head = head
        bone.tail = V(head) + V((0, 0, .085))
        if parent:
            bone.parent = data.edit_bones[parent]
        bone.roll = 0
        if name in ('MeleeGrip', 'GunGrip'):
            bone.use_deform = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for bone in armature.pose.bones:
        bone.rotation_mode = 'QUATERNION'
    return armature


def add_armor(armature, material):
    s = Surface()
    # Helmet crown, rolled brim and a short forehead guard.
    s.rings([((0, -.010, 1.744), .130, .158, 'Head'), ((0, -.010, 1.769), .137, .152, 'Head'),
             ((-.002, -.014, 1.814), .113, .129, 'Head'), ((.002, -.015, 1.848), .061, .086, 'Head'),
             ((.005, -.016, 1.864), .012, .019, 'Head')], HAIR, 17)
    guard = [(-.110, .066, 1.75), (-.072, .139, 1.743), (.002, .154, 1.738),
             (.072, .139, 1.743), (.110, .066, 1.75)]
    s.cord(guard, .009, HAIR, 'Head')
    # Rounded padding panels and chest bands retain the pose of the skinned torso.
    s.ellipsoid((0, .132, 1.259), (.171, .042, .146), 'Chest', SEAM, 12, 6)
    s.cord([(-.14, .155, 1.237), (-.065, .170, 1.230), (.075, .170, 1.229), (.14, .153, 1.235)], .012, SEAM, 'Chest')
    for sign in (-1, 1):
        s.ellipsoid((sign * .121, .101, 1.106), (.057, .043, .123), 'Spine', SEAM, 8, 5)
        s.ellipsoid((sign * .128, .066, .484), (.065, .043, .083), f'Knee{"R" if sign > 0 else "L"}', BOOT, 8, 5)
        s.ellipsoid((sign * .134, .057, .278), (.051, .036, .132), f'Knee{"R" if sign > 0 else "L"}', BOOT, 8, 5)

    # The cape opens away from the existing backpack and keeps an uneven wool hem.
    points = []
    backing = []
    for row in range(9):
        t = row / 8
        line = []
        back = []
        for col in range(11):
            u = col / 5 - 1
            x = u * (.112 + t * .099)
            y = -.132 - math.sin(t * 2.8) * .146 - math.cos(u * 13) * .012
            z = 1.46 - t * .76 + math.cos(u * 13.5) * t ** 4 * .029
            shade = .80 + .20 * (1 - abs(u))
            line.append(s.vert((x, y, z), 'Chest', shade))
            back.append(s.vert((x, y + .002, z), 'Chest', shade))
        points.append(line)
        backing.append(back)
    for r in range(8):
        for c in range(10):
            uv = ((c / 10, r / 8), (c / 10, (r + 1) / 8), ((c + 1) / 10, (r + 1) / 8), ((c + 1) / 10, r / 8))
            p = (points[r][c], points[r + 1][c], points[r + 1][c + 1], points[r][c + 1])
            back = (backing[r][c], backing[r + 1][c], backing[r + 1][c + 1], backing[r][c + 1])
            s.face(p, uv, PACK)
            s.face(back[::-1], uv[::-1], PACK)
    return s.make('SurvivorArmor', armature, material)


# ── 関節チェーン ──────────────────────────────────────────────
def axis(vector, angle):
    return Quaternion(V(vector), angle)


def turn(x=0.0, y=0.0, z=0.0):
    return axis((0, 0, 1), z) @ axis((0, 1, 0), y) @ axis((1, 0, 0), x)


def smoothstep(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def curve1(keys, t, snappy=False):
    """Scalar keyframe curve. keys is an ascending list of (time, value)."""
    if t <= keys[0][0]:
        return keys[0][1]
    for idx, ((at, left), (end, right)) in enumerate(zip(keys, keys[1:])):
        if t <= end:
            f = clamp((t - at) / (end - at))
            if snappy and idx == 1:
                f = f * f * f
            elif snappy and idx == 2:
                f = 1 - (1 - f) ** 3
            else:
                f = f * f * (3 - 2 * f)
            return left + (right - left) * f
    return keys[-1][1]


def curve(keys, t, snappy=False):
    """Tuple keyframe curve shared by the torso, hands and feet."""
    if t <= keys[0][0]:
        return keys[0][1]
    for idx, ((at, left), (end, right)) in enumerate(zip(keys, keys[1:])):
        if t <= end:
            f = clamp((t - at) / (end - at))
            if snappy and idx == 1:
                f = f * f * f                 # Strike acceleration
            elif snappy and idx == 2:
                f = 1 - (1 - f) ** 3          # Follow-through deceleration
            else:
                f = f * f * (3 - 2 * f)
            return tuple(a + f * (b - a) for a, b in zip(left, right))
    return keys[-1][1]


def cycle(keys, p):
    """Periodic Catmull-Rom sampler; p=0 and p=1 return the same value with
    matching tangents, so looping clips never kink at the seam."""
    n = len(keys)
    p = p % 1.0

    def at(k):
        idx = k % n
        return keys[idx][0] + (k - idx) // n, keys[idx][1]

    i = n - 1
    for j in range(n):
        if p < keys[j][0]:
            i = j - 1
            break
    t0, v0 = at(i)
    t1, v1 = at(i + 1)
    tm1, vm1 = at(i - 1)
    t2, v2 = at(i + 2)
    span = t1 - t0
    u = (p - t0) / span
    out = []
    for a, b, am, bm in zip(v0, v1, vm1, v2):
        m0 = (b - am) * span / (t1 - tm1)
        m1 = (bm - a) * span / (t2 - t0)
        h00 = (2 * u - 3) * u * u + 1
        h10 = ((u - 2) * u + 1) * u
        h01 = (3 - 2 * u) * u * u
        h11 = (u - 1) * u * u
        out.append(h00 * a + h10 * m0 + h01 * b + h11 * m1)
    return tuple(out)


def solve_limb(world, upper, lower, end, target, pole, end_q):
    p = world[upper][0]
    a = HEADS[lower] - HEADS[upper]
    b = HEADS[end] - HEADS[lower]
    vec = target - p
    d = clamp(vec.length, abs(a.length - b.length) + .003, a.length + b.length - .001)
    direction = vec.normalized()
    mid = (d ** 2 + a.length ** 2 - b.length ** 2) / (2 * d)
    h = math.sqrt(max(0, a.length ** 2 - mid ** 2))
    bend = pole - direction * pole.dot(direction)
    if bend.length < 1e-4:
        bend = direction.cross(V((0, 0, 1)))
        if bend.length < 1e-4:
            bend = direction.cross(V((1, 0, 0)))
    bend.normalize()
    elbow = p + direction * mid + bend * h
    distal = p + direction * d
    world[upper] = p, a.rotation_difference(elbow - p)
    world[lower] = elbow, b.rotation_difference(distal - elbow)
    world[end] = distal, end_q


def pose_transforms(body, offsets=None):
    shift, rootq, hips, waist, chest, head = body
    rotations = {'Root': rootq, 'Pelvis': hips, 'Spine': waist, 'Chest': chest, 'Head': head}
    world = {}
    for name, (parent, _) in JOINTS.items():
        if parent:
            pp, pq = world[parent]
            offset = HEADS[name] - HEADS[parent]
            if offsets and name in offsets:
                offset += offsets[name]
            world[name] = (pp + pq @ offset, pq @ rotations.get(name, Quaternion()))
        else:
            world[name] = V(shift), rootq
    return world


def apply_pose(armature, frame, body, hands, feet, offsets=None):
    world = pose_transforms(body, offsets)
    for side, sign in (('R', 1), ('L', -1)):
        entry = hands[side]
        pole = entry[2] if len(entry) > 2 else (sign, -.83, -.66)
        solve_limb(world, 'Arm' + side, 'Elbow' + side, 'Hand' + side, V(entry[0]), V(pole), entry[1])
        entry = feet[side]
        pole = entry[2] if len(entry) > 2 else (sign * .13, 1, 0)
        solve_limb(world, 'Hip' + side, 'Knee' + side, 'Ankle' + side, V(entry[0]), V(pole), entry[1])
    for name, (parent, _) in JOINTS.items():
        pb = armature.pose.bones[name]
        q = world[name][1]
        if name in ('MeleeGrip', 'GunGrip'):
            continue
        if parent:
            q = world[parent][1].inverted() @ q
        basis = pb.bone.matrix_local.to_quaternion()
        q = basis.inverted() @ q @ basis
        # Keep quaternions on the same hemisphere across the short samples.
        q.make_compatible(pb.rotation_quaternion)
        pb.rotation_quaternion = q
        pb.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=name)
        location = body[0] if name == 'Root' else (offsets or {}).get(name)
        if location is not None:
            pb.location = basis.inverted() @ V(location)
            pb.keyframe_insert(data_path='location', frame=frame, group=name)


# ── 足の軌道（接地期は等速で後方へ、遊脚期は膝を畳んで前方へ） ──
def foot_keys_walk(S):
    return [
        (0.000, (1.00 * S, .136, .24)),   # heel strike, toes up
        (0.055, (0.82 * S, .110, .03)),   # foot rolls flat
        (0.120, (0.60 * S, .105, .00)),
        (0.240, (0.20 * S, .105, .00)),
        (0.360, (-0.20 * S, .105, .00)),
        (0.480, (-0.60 * S, .106, -.06)),
        (0.545, (-0.80 * S, .132, -.30)),  # heel lifts
        (0.600, (-1.00 * S, .184, -.56)),  # toe-off
        (0.665, (-1.02 * S, .220, -.44)),  # heel tucks up
        (0.735, (-0.55 * S, .205, -.16)),
        (0.820, (0.16 * S, .185, .06)),    # swing passes, toes clear
        (0.900, (0.80 * S, .155, .18)),
        (0.955, (1.05 * S, .140, .24)),
    ]


def foot_keys_run(S):
    return [
        (0.000, (0.95 * S, .145, .16)),
        (0.050, (0.72 * S, .112, .02)),
        (0.130, (0.32 * S, .105, .00)),
        (0.250, (-0.28 * S, .112, -.12)),
        (0.350, (-0.72 * S, .180, -.38)),
        (0.420, (-1.00 * S, .265, -.62)),  # explosive toe-off
        (0.500, (-1.06 * S, .400, -.80)),  # heel snapped up behind
        (0.590, (-0.62 * S, .445, -.52)),
        (0.690, (0.10 * S, .395, -.05)),
        (0.790, (0.80 * S, .310, .14)),
        (0.890, (1.13 * S, .215, .20)),
        (0.955, (1.04 * S, .160, .18)),
    ]


def foot_keys_crouch(S):
    return [
        (0.000, (1.00 * S, .140, .18)),
        (0.060, (0.80 * S, .110, .02)),
        (0.140, (0.58 * S, .105, .00)),
        (0.300, (0.10 * S, .105, .00)),
        (0.450, (-0.42 * S, .105, .00)),
        (0.560, (-0.76 * S, .118, -.16)),
        (0.660, (-1.00 * S, .150, -.34)),
        (0.740, (-0.70 * S, .168, -.18)),
        (0.840, (0.10 * S, .166, .04)),
        (0.930, (0.85 * S, .150, .14)),
        (0.975, (1.02 * S, .142, .17)),
    ]


def foot_keys_aim(S):
    return [
        (0.000, (1.00 * S, .134, .18)),
        (0.060, (0.80 * S, .110, .02)),
        (0.140, (0.58 * S, .105, .00)),
        (0.260, (0.18 * S, .105, .00)),
        (0.380, (-0.22 * S, .105, .00)),
        (0.500, (-0.62 * S, .108, -.06)),
        (0.590, (-1.00 * S, .170, -.42)),
        (0.680, (-0.72 * S, .196, -.28)),
        (0.780, (0.00 * S, .186, .02)),
        (0.880, (0.72 * S, .164, .14)),
        (0.960, (1.02 * S, .140, .18)),
    ]


def foot_keys_zombie(S, dragging):
    if dragging:  # the bad leg is dragged rather than lifted
        return [
            (0.000, (1.00 * S, .128, .10)),
            (0.080, (0.62 * S, .106, .00)),
            (0.300, (-0.05 * S, .104, -.02)),
            (0.500, (-0.62 * S, .104, -.06)),
            (0.680, (-0.98 * S, .108, -.14)),
            (0.800, (-0.55 * S, .112, -.10)),
            (0.900, (0.30 * S, .118, .02)),
            (0.960, (0.85 * S, .125, .08)),
        ]
    return [
        (0.000, (1.00 * S, .150, .12)),
        (0.070, (0.76 * S, .112, .00)),
        (0.200, (0.36 * S, .105, .00)),
        (0.360, (-0.16 * S, .105, -.05)),
        (0.520, (-0.66 * S, .120, -.18)),
        (0.660, (-1.00 * S, .165, -.30)),
        (0.740, (-0.72 * S, .190, -.16)),
        (0.840, (0.00 * S, .185, .02)),
        (0.930, (0.78 * S, .160, .10)),
        (0.975, (1.02 * S, .150, .12)),
    ]


def foot_at(table, phase, x, yaw):
    y, z, pitch = cycle(table, phase)
    return (x, y, max(z, .100)), turn(pitch, 0, yaw)


# ── 歩行・走行・しゃがみ ──────────────────────────────────────
GAITS = {
    'Walk': dict(stride=.150, keys=foot_keys_walk, base=-.048, bounce=.013, sway=.028,
                 lean=.13, yaw=.075, roll=.035, width=.126, strike=.06, toe=.10),
    'Run': dict(stride=.373, keys=foot_keys_run, base=-.058, bounce=.027, sway=.016,
                lean=.40, yaw=.073, roll=.023, width=.079, strike=.13, toe=.024),
    'Crouch': dict(stride=.105, keys=foot_keys_crouch, base=-.258, bounce=.010, sway=.032,
                   lean=.30, yaw=.055, roll=.045, width=.148, strike=.06, toe=.18),
}


def human_gait(t, mode):
    g = GAITS[mode]
    table = g['keys'](g['stride'])
    feet = {}
    for side, sign, phase in (('R', 1, t), ('L', -1, t + .5)):
        target, orientation = foot_at(table, phase, sign * g['width'], -sign * g['toe'])
        # Keep the running knee in the foot's forward plane, including during recovery.
        pole = (sign * .018, 1, .04) if mode == 'Run' else (sign * .12, 1, .08)
        feet[side] = (target, orientation, pole)
    sway, lean = g['sway'], g['lean']
    root = (sway * math.cos(TAU * (t - .30)), -.006 if mode != 'Crouch' else -.050,
            g['base'] - g['bounce'] * math.cos(2 * TAU * (t - g['strike'])))
    roll = g['roll'] * math.cos(TAU * (t - .80))
    yaw = g['yaw'] * math.cos(TAU * t)
    body = (root, turn(),
            turn(-.05 - .02 * lean, roll, yaw),
            turn(-lean * .35, -roll * .55, -yaw * .45),
            turn(-lean * .45, -roll * .35, -yaw * .95),
            turn(lean * .75, -roll * .15, yaw * .62))
    s = math.sin(TAU * (t - .25))          # +1 = right arm forward
    if mode == 'Run':
        hands = {
            'R': ((.224 - .019 * s, .070 + .255 * s, 1.015 + .110 * max(0, s)),
                  turn(1.02 - .29 * s, .15, -.20 + .25 * s),
                  (.20 + .10 * s, -.83 + .38 * s, -.48)),
            'L': ((-.218 + .019 * s, .061 - .281 * s, 1.010 + .121 * max(0, -s)),
                  turn(.67 - .36 * s, -.16, .14 + .44 * s),
                  (-.20 - .10 * s, -.83 - .38 * s, -.48)),
        }
    elif mode == 'Crouch':
        hands = {
            'R': ((.292 - .012 * s, .290 + .050 * s, .822 + .010 * s),
                  turn(.66, .10, -.18 + .06 * s), (.62, -.55, -.30)),
            'L': ((-.300 + .010 * s, .255 - .045 * s, .808 - .008 * s),
                  turn(.50 + .06 * s, -.10, .14), (-.62, -.55, -.30)),
        }
    else:
        hands = {
            'R': ((.286 - .014 * s, .140 + .150 * s, .958 + .028 * max(0, s)),
                  turn(.98 - .20 * s, .22, -.30 + .22 * s),
                  (.58 + .26 * s, -.60 + .92 * s, -.42)),
            'L': ((-.274 + .012 * s, .128 - .232 * s, .958 + .036 * max(0, -s)),
                  turn(.24 - .30 * s, -.24, .10 + .12 * s),
                  (-.58 - .26 * s, -.60 - .92 * s, -.42)),
        }
    return body, hands, feet


def idle_pose(t=0.0):
    breath = math.sin(TAU * t)
    drift = math.sin(TAU * t + .9)
    sway = math.cos(TAU * t - .6)
    body = ((-.008 + .004 * sway, .006, -.040 + .004 * breath), turn(),
            turn(-.030, -.010 + .007 * sway, -.030 + .010 * drift),
            turn(-.012 + .006 * breath, .006 * sway, .022 - .008 * drift),
            turn(.012 + .014 * breath, .004 * sway, .030 - .010 * drift),
            turn(-.014 - .006 * breath, .010 * sway, -.020 + .014 * drift))
    hands = {
        'R': ((.292 - .006 * sway, .145 + .010 * sway, .962 + .006 * breath),
              turn(1.02 + .02 * breath, .22, -.32), (.62, -.72, -.42)),
        'L': ((-.278 + .006 * sway, .125 - .008 * sway, .965 + .005 * breath),
              turn(.10 + .02 * breath, -.20, .08), (-.62, -.72, -.42)),
    }
    feet = {
        'R': ((.128, -.072 + .004 * sway, .105), turn(.02, 0, -.10), (.14, 1, .05)),
        'L': ((-.132, .030, .105), turn(.00, 0, .10), (-.14, 1, .05)),
    }
    return body, hands, feet


def aim_pose(t, moving):
    breath = math.sin(TAU * t)
    drift = math.sin(TAU * t + .7)
    if moving:
        table = foot_keys_aim(.138)
        feet = {}
        for side, sign, phase in (('R', 1, t + .40), ('L', -1, t + .90)):
            target, orientation = foot_at(table, phase, sign * .128, -sign * .12)
            feet[side] = (target, orientation, (sign * .13, 1, .08))
        root_z = -.062 - .008 * math.cos(2 * TAU * (t - .06))
        root_x = .020 * math.cos(TAU * (t - .30))
        root_y = .006
        pelvis_yaw = .045 * math.cos(TAU * t)
    else:
        feet = {
            'R': ((.138, -.055, .105), turn(.02, 0, -.16), (.14, 1, .05)),
            'L': ((-.132, .075, .105), turn(.00, 0, .14), (-.14, 1, .05)),
        }
        root_z, root_x, root_y = -.058, .010 + .004 * drift, .012
        pelvis_yaw = 0.0
    body = ((root_x, root_y, root_z + .003 * breath), turn(),
            turn(-.024, .008 * breath, .05 + pelvis_yaw),
            turn(-.055, .004 * breath, .085),
            turn(-.105 + .010 * breath, .006 * breath, .170),
            turn(.035, .004 * breath, -.245))
    hands = {
        'R': ((.118 + .005 * breath, .238 + .010 * breath, 1.308 + .005 * breath),
              turn(1.50 + .020 * breath, .055, .04), (.92, -.10, -.36)),
        'L': ((-.018 + .006 * breath, .548 + .012 * breath, 1.302 + .005 * breath),
              turn(1.40, .20, -.28), (-.50, .60, -.50)),
    }
    return body, hands, feet


def bandit_rifle_pose(t, moving):
    """A low, forward prop silhouette that leaves the head and torso readable."""
    body, _, feet = aim_pose(t, moving)
    shift, root, hips, _, _, _ = body
    breath = math.sin(TAU * t)
    sway = shift[0] * .45
    bob = (shift[2] + .06) * .7
    body = (shift, root, hips, turn(-.03, 0, -.035),
            turn(-.045 + .012 * breath, 0, .025), turn(.035, 0, -.025))
    hands = {
        'R': ((.090 + sway, .403, 1.125 + bob), turn(1.48, .085, -.08), (.82, -.25, -.60)),
        'L': ((.010 + sway, .378, 1.155 + bob), turn(2.10, .35, -.10), (-.72, -.06, -.66)),
    }
    return body, hands, feet


def military_rifle_pose(t, moving):
    """Bake both wrists against the same level PipeRifle transform."""
    breath = math.sin(TAU * t)
    twist = math.cos(TAU * t) if moving else .3 * breath
    if moving:
        _, _, feet = aim_pose(t, True)
        shift = (.012 * math.cos(TAU * (t - .30)), .008,
                 -.047 - .006 * math.cos(2 * TAU * (t - .06)))
    else:
        shift = (-.010 + .003 * breath, .018, -.046 + .003 * breath)
        feet = {
            'R': ((.213, -.162, .105), turn(0, 0, -.31), (.30, 1, .05)),
            'L': ((-.214, .192, .105), turn(0, 0, .08), (-.08, 1, .05)),
        }
    hips = turn(-.025, 0, -.16 - .018 * twist)
    spine = turn(-.039, 0, -.13)
    chest = turn(-.042 + .006 * breath, 0, -.208 + .012 * twist)
    chest_basis = hips @ spine @ chest
    head = chest_basis.inverted() @ turn(-.115) @ turn(0, .209 + .006 * breath)
    body = (shift, turn(), hips, spine, chest, head)
    shoulder = pose_transforms(body)['ArmR'][0]
    pocket = shoulder + chest_basis @ V((-.078, .085, -.060))
    # Blender +Y forward/+Z up. Match the prop-local butt, mount and
    # left wrist anchors in pipe_gun_visuals.mjs (glTF -Z forward/+Y up).
    prop = pocket - V((0, -.341, -.039))
    right = turn(1.45, .045, -.09)
    socket_offset = right @ (HEADS['GunGrip'] - HEADS['HandR'])
    hands = {
        'R': (prop - socket_offset - V((0, -.005, -.005)), right, (.52, -.10, -1)),
        'L': (prop + V((-.018, .230, -.037)), turn(1.75, -.12, -.12), (-.56, .10, -1)),
    }
    # This low-poly rig has no clavicle joint; the jacket's blended shoulder
    # weights allow ArmL to come forward without lengthening either arm segment.
    return body, hands, feet, {'ArmL': V((.012, .082, -.013)), 'Head': V((.030, .029, -.043))}


def prone_pose(t):
    rhythm = math.sin(TAU * t)
    alt = math.cos(TAU * t)
    body = ((0, -.86 + .022 * rhythm, .103 + .008 * alt),
            turn(-1.49 + .012 * alt),
            turn(.06, .020 * rhythm, .016 * alt),
            turn(.033 + .012 * alt, 0, -.022 * rhythm),
            turn(-.025 + .028 * rhythm, 0, .020 * alt),
            turn(.80 + .040 * alt, .020 * rhythm, .050 * rhythm))
    hands, feet = {}, {}
    for side, sign in (('R', 1), ('L', -1)):
        c = math.sin(TAU * (t + (.5 if sign < 0 else 0)))
        lift = max(0, c)
        hands[side] = ((sign * (.250 + .032 * c), .78 + .14 * c, .170 + .055 * lift),
                       turn(.11, sign * .16, -.19 * sign), (sign * .70, -.10, -.55))
        feet[side] = ((sign * (.150 + .012 * c), -.655 + .130 * c, .108 + .030 * lift),
                      turn(0, 0, math.pi), (sign * .20, 0, -1))
    return body, hands, feet


def zombie_walk(t):
    S = .105
    feet = {}
    for side, sign, dragging, phase in (('R', 1, True, t), ('L', -1, False, t + .5)):
        target, orientation = foot_at(foot_keys_zombie(S, dragging), phase, sign * .134, -sign * .12)
        feet[side] = (target, orientation, (sign * .14, 1, .05))
    limp = math.cos(TAU * (t - .25))
    drag = math.cos(2 * TAU * (t - .10))
    body = ((-.022 + .024 * limp, -.010, -.082 - .014 * drag), turn(),
            turn(-.10, .055 * limp, -.05),
            turn(-.16, -.030 * limp, .05 + .030 * math.sin(TAU * t)),
            turn(-.30, .010 * limp, .07),
            turn(.20, .115, -.06 + .050 * math.sin(TAU * (t + .2))))
    sway = math.sin(TAU * (t - .1))
    hands = {
        'R': ((.252, .300 + .045 * sway, .735 + .020 * sway),
              turn(1.15, .30, -.20), (.60, -.30, -.55)),
        'L': ((-.258, .288 - .045 * sway, .745 - .020 * sway),
              turn(1.10, -.30, .15), (-.60, -.30, -.55)),
    }
    return body, hands, feet


def zombie_attack(t):
    body, hands, feet = zombie_walk(0.0)
    raise_ = curve1(((0, 0), (.22, 1), (.40, .92), (.50, .10), (.62, 0), (1, 0)), t)
    slam = curve1(((0, 0), (.36, 0), (.50, 1), (.64, .60), (.82, .12), (1, 0)), t)
    lunge = curve1(((0, 0), (.34, -0.04), (.50, .17), (.68, .06), (1, 0)), t)
    shift, rq, pel, spi, che, hea = body
    body = ((shift[0], shift[1] + lunge, shift[2] - .03 * raise_ - .05 * slam),
            rq,
            pel @ turn(-.06 * raise_, 0, -.04 * raise_),
            spi @ turn(-.16 * raise_ + .20 * slam, 0, -.06 * raise_),
            che @ turn(-.40 * raise_ + .55 * slam, 0, -.10 * raise_ + .12 * slam),
            hea @ turn(.10 * raise_ - .12 * slam, .08 * raise_, .06 * slam))
    for side, sign in (('R', 1), ('L', -1)):
        base = hands[side][0]
        raised = (sign * .305, .060, 1.790)
        slammed = (sign * .225, .640, .930)
        target = mixv(mixv(base, raised, raise_), slammed, slam)
        orientation = turn(1.05 + .55 * raise_ - .75 * slam, sign * .30, -sign * .20)
        pole = (sign * (.60 - .20 * raise_), -.30 - .30 * raise_, -.55 + .30 * raise_)
        hands[side] = (target, orientation, pole)
    for side, sign in (('R', 1), ('L', -1)):
        target, orientation, pole = feet[side]
        step = lunge if side == 'L' else -.04 * slam
        feet[side] = ((target[0], target[1] + step * 1.1, target[2] + .02 * abs(lunge)),
                      orientation, pole)
    return body, hands, feet


# ── 近接攻撃（運動連鎖と武器ごとの重さ） ──────────────────────
SWINGS = {
    'stick': [('cross', 1, .93), ('rise', -1, 1), ('drop', 1, .98)],
    'bat': [('cross', 1, 1.08), ('cross', -1, 1.04), ('drop', 1, 1.07)],
    'hammer': [('drop', 1, .90), ('rise', -1, .84), ('drop', -1, 1.10)],
    'katana': [('drop', 1, .87), ('rise', -1, 1.08), ('thrust', 1, 1.13), ('cross', -1, 1.18)],
}
TRAJECTORIES = {
    'cross': ((.54, -.10, 1.36, 1.65, 1.25), (.22, .50, 1.28, .08, -.35),
              (-.38, .24, 1.18, .48, -1.55)),
    'rise': ((.28, .06, .78, -1.15, .85), (.30, .46, 1.34, .65, .05),
             (.02, .22, 1.68, 1.72, -1.05)),
    'drop': ((.28, -.08, 1.74, 2.35, .14), (.22, .48, 1.12, -.78, -.38),
             (.04, .42, .74, -1.25, -.52)),
    'thrust': ((.34, -.04, 1.16, .22, .22), (.14, .68, 1.36, -.02, -.02),
               (.12, .64, 1.30, -.06, -.06)),
}
# windup / contact / settle timing and how much weight each weapon throws.
STYLES = {
    'stick': dict(windup=.20, contact=.44, settle=.72, reach=.92, torso=1.00, hip=.55, drop=.05),
    'bat': dict(windup=.28, contact=.52, settle=.82, reach=1.12, torso=1.35, hip=.80, drop=.07),
    'hammer': dict(windup=.32, contact=.56, settle=.84, reach=1.02, torso=1.20, hip=.70, drop=.09),
    'katana': dict(windup=.23, contact=.46, settle=.72, reach=1.08, torso=1.15, hip=.65, drop=.08),
    'human': dict(windup=.22, contact=.48, settle=.76, reach=1.00, torso=1.05, hip=.60, drop=.06),
}
IDLE_HAND = (.295, .24, 1.01, .92, .34)


def attack(t, shape, side, style, strength=1.0):
    prof = STYLES[style]
    w, c, f = prof['windup'], prof['contact'], prof['settle']
    reach = prof['reach'] * strength
    idle = IDLE_HAND
    pulled, impact, released = TRAJECTORIES[shape]
    if side < 0:
        pulled = (max(-.22, -pulled[0] * .48), pulled[1] + .10, pulled[2], pulled[3], -pulled[4])
        impact = (-impact[0], impact[1], impact[2], impact[3], -impact[4])
        released = (.44, released[1] - .04, released[2], released[3], -released[4])

    def scaled(v):
        return tuple(i + (j - i) * reach for i, j in zip(idle, v))

    pulled, impact, released = scaled(pulled), scaled(impact), scaled(released)
    x, y, z, pitch, yaw = curve(((0, idle), (w, pulled), (c, impact), (f, released), (1, idle)),
                                t, snappy=True)
    # The wrist snaps a fraction after the arm, then relaxes through the follow-through.
    snap = curve1(((0, 0), (w, -.55), (c, .20), (min(1, c + .10), 1.0), (f, .35), (1, 0)),
                  t, snappy=True)
    pitch += .42 * snap * reach
    motion = math.sin(math.pi * clamp(t)) ** 1.2

    # Kinetic chain: hips lead, chest follows, arm and wrist trail.
    hip = curve1(((0, 0), (w * .84, -.40), (c, .58), (f, .46), (1, 0)), t + .045) * side * prof['hip'] * strength
    torso = curve1(((0, 0), (w * .80, -.66), (c + .01, .74), (f + .02, .54), (1, 0)),
                   t + .020) * side * prof['torso'] * strength
    lean = curve1(((0, 0), (w * .85, .17), (c, -.30), (f, -.22), (1, 0)), t + .020) * reach
    root_y = curve1(((0, 0), (w * .80, -.05), (c, .16), (f, .10), (1, 0)), t + .045) * reach
    root_z = -.043 - prof['drop'] * motion
    hips = turn(-.02, -.05 * side * motion, hip * .55)
    waist = turn(lean * .35, .06 * side * motion, hip * .45)
    chest = turn(lean, -.04 * side * motion, torso - hip)
    head = turn(-lean * .55, 0, -torso * .60)
    body = ((-.028 * side * motion, root_y, root_z), turn(), hips, waist, chest, head)

    lead = 'L' if side > 0 else 'R'
    step = curve1(((0, 0), (w * .8, -.25), (c, 1), (f, .92), (1, 0)), t) * strength
    feet = {}
    for s, sign in (('R', 1), ('L', -1)):
        if s == lead:
            fy, fz, fp = .14 * step, .111 + .012 * step, .10 + .05 * step
        else:
            fy = -.10 * step
            fz = .111 + .055 * max(0, step)
            fp = -.30 * max(0, step)
        feet[s] = ((sign * .145, fy, fz), turn(fp, 0, -sign * .10), (sign * .12, 1, .05))
    # Left hand counterbalances opposite the blade.
    hands = {
        'R': ((x, y, z), turn(pitch, .26 - .41 * motion, -yaw), None),
        'L': ((-.275 - .06 * motion, .150 - .16 * motion + root_y, .956 + .13 * motion
               + .10 * max(0, -snap)), turn(.20 + .25 * snap, -.34, .10 - .10 * motion), None),
    }
    for key in ('R', 'L'):
        target, orientation, _ = hands[key]
        hands[key] = (target,
                      orientation,
                      (1 if key == 'R' else -1, -.55 + .25 * motion, -.55))
    feet = {k: (v[0], v[1], v[2]) for k, v in feet.items()}
    return body, hands, feet


PLAYER_SWEEP = {
    # Right wrist positions and weapon direction at load, contact and follow-through.
    'cross': ((.56, -.215, 1.42, 1.14, 1.53), (.22, .585, 1.30, .08, -.12),
              (-.38, .38, 1.14, .18, -1.64)),
    'rise': ((.37, -.16, .77, -.92, .82), (.23, .58, 1.28, .54, -.05),
             (-.17, .41, 1.65, 1.59, -1.19)),
    'drop': ((.33, -.18, 1.73, 2.45, .30), (.21, .54, 1.16, -.58, -.08),
             (.06, .43, .77, -1.24, -.44)),
    'thrust': ((.39, -.13, 1.18, .18, .26), (.14, .71, 1.36, -.05, -.03),
               (.09, .66, 1.31, -.04, -.08)),
}


def swing_arc(t, load, contact, follow):
    """The wrist has continuous velocity across contact, then brakes into the finish."""
    if t <= load[0] or t >= follow[0]:
        return curve(((0, IDLE_HAND), load, follow, (1, IDLE_HAND)), t)
    left, right = (load, contact) if t < contact[0] else (contact, follow)
    span = right[0] - left[0]
    u = (t - left[0]) / span
    blend = u * u * (3 - 2 * u)
    slope = u * u * (u - 1) if t < contact[0] else u * (1 - u) ** 2
    return tuple(a + (b - a) * blend + (f - w) * slope * span / (follow[0] - load[0])
                 for a, b, w, f in zip(left[1], right[1], load[1], follow[1]))


def player_swing(t, shape, side, weapon, strength):
    profile = STYLES[weapon]
    load = profile['windup']
    contact = .50  # actor_scene maps the engine's damage instant to this key.
    follow = max(.79, profile['settle'])
    carried = math.sin(math.pi * t) ** 1.3
    reach = profile['reach'] * strength
    pulled, impact, released = PLAYER_SWEEP[shape]
    if side < 0:
        pulled = (-pulled[0] * .61, max(.075, pulled[1] + .25), pulled[2], pulled[3], -pulled[4])
        impact = (-impact[0] * .48, impact[1], impact[2], impact[3], -impact[4])
        released = (.51, released[1], released[2], released[3], -released[4])

    def scale(point):
        return tuple(neutral + (v - neutral) * reach for neutral, v in zip(IDLE_HAND, point))

    x, y, z, pitch, yaw = swing_arc(t, (load, scale(pulled)), (contact, scale(impact)), (follow, scale(released)))
    coil = curve1(((0, 0), (load * .8, -1), (contact, .53), (follow, .91), (1, 0)), t)
    chest_coil = curve1(((0, 0), (load, -1), (contact, .75), (follow, 1), (1, 0)), t)
    hips = side * coil * (.37 if weapon in ('hammer', 'bat') else .29)
    shoulders = side * chest_coil * (.95 if weapon == 'bat' else .78)
    travel = curve1(((0, 0), (load, -.061), (contact, .16), (follow, .12), (1, 0)), t) * reach
    lean = curve1(((0, 0), (load, .12), (contact, -.27), (follow, -.16), (1, 0)), t)
    body = ((-.045 * side * carried, travel, -.043 - profile['drop'] * carried), turn(),
            turn(-.035, -.045 * side * carried, hips),
            turn(lean * .35, .045 * side * carried, (shoulders - hips) * .27),
            turn(lean, -.05 * side * carried, (shoulders - hips) * .73),
            turn(-lean * .62, 0, -shoulders * .61))

    feet = {}
    for key, sign in (('R', 1), ('L', -1)):
        lead = key == ('L' if side > 0 else 'R')
        push = max(0, coil) if not lead else 0
        feet[key] = ((sign * (.123 + .024 * carried), (.10 if lead else -.06) * carried,
                     .106 + .047 * push), turn(-.29 * push, 0, -.063 * sign + .09 * hips),
                    (sign * .062, 1, .05))

    hands = {
        'R': ((x, y, z), turn(pitch, .15 - .28 * carried, -yaw),
              (.50 - .27 * side * coil, -.61 + .42 * coil, -.66)),
        'L': ((-.275 - .078 * carried, .145 - .17 * carried + travel + .11 * max(0, -coil),
               .956 + .19 * carried), turn(.23 - .18 * coil, -.22, .08), (-.58, -.61, -.55)),
    }
    edge = clamp(min(t, 1 - t) / .11)
    if edge < 1:
        ease = edge * edge * (3 - 2 * edge)
        rest, rest_hands, rest_feet = idle_pose()
        body = (mixv(rest[0], body[0], ease), *(a.slerp(b, ease) for a, b in zip(rest[1:], body[1:])))
        for limb, neutral in ((hands, rest_hands), (feet, rest_feet)):
            for key, (target, rotation, pole) in limb.items():
                pos0, rot0, pole0 = neutral[key]
                limb[key] = (mixv(pos0, target, ease), rot0.slerp(rotation, ease), mixv(pole0, pole, ease))
    return body, hands, feet


# ── 被弾・ダウン・痛がり・起き上がり ──────────────────────────
def mixv(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def reaction_body(pelvis, root, hips, waist, chest, head):
    # Rotate around the pelvis, not the rig origin at the feet. Contact and
    # centre of mass can then be authored independently of the torso pitch.
    root = turn(*root)
    return (tuple(V(pelvis) - root @ HEADS['Pelvis']), root,
            turn(*hips), turn(*waist), turn(*chest), turn(*head))


def reaction_key(pelvis, root, waist, chest, head, right, left, back, front, *,
                 hips=(0, 0, 0), arm_poles=((.8, -.5, -.5), (-.8, -.5, -.5)),
                 leg_poles=((.16, 1, .04), (-.16, 1, .04))):
    def limbs(a, b, poles):
        return {s: (position, turn(*angles), pole) for s, (position, angles), pole in
                zip(('R', 'L'), (a, b), poles)}
    return (reaction_body(pelvis, root, hips, waist, chest, head),
            limbs(right, left, arm_poles), limbs(back, front, leg_poles))


def reaction_track(keys, t):
    # Monotone Hermite for positions: pass through intermediate contacts
    # without pausing each joint, but never overshoot a reversal or a hold.
    for i, ((a, left), (b, right)) in enumerate(zip(keys, keys[1:])):
        if t > b:
            continue
        u = clamp((t - a) / (b - a))
        ease = smoothstep(u)
        prev = keys[i - 1] if i else None
        following = keys[i + 2] if i + 2 < len(keys) else None

        def positions(get):
            def slope(p, q):
                return 2 * p * q / (p + q) if p * q > 0 else 0
            x, y = get(left), get(right)
            before = get(prev[1]) if prev else x
            after = get(following[1]) if following else y
            vals = []
            for vx, vy, vprev, vnext in zip(x, y, before, after):
                d = (vy - vx) / (b - a)
                m0 = slope((vx - vprev) / (a - prev[0]), d) if prev else 0
                m1 = slope(d, (vnext - vy) / (following[0] - b)) if following else 0
                vals.append(vx + (vy - vx) * ease + (b - a) * u * (1 - u) * ((1 - u) * m0 - u * m1))
            return tuple(vals)

        def body_pelvis(key):
            shift, root = key[0][:2]
            return tuple(V(shift) + root @ HEADS['Pelvis'])

        qs = tuple(x.slerp(y, u) for x, y in zip(left[0][1:], right[0][1:]))
        body = (tuple(V(positions(body_pelvis)) - qs[0] @ HEADS['Pelvis']), *qs)
        groups = []
        for group in (1, 2):
            groups.append({s: (positions(lambda key: key[group][s][0]),
                               left[group][s][1].slerp(right[group][s][1], u),
                               mixv(left[group][s][2], right[group][s][2], u)) for s in ('R', 'L')})
        return body, *groups
    return keys[-1][1]


def hurt(t, heavy):
    """Light: shoulder recoil, delayed chin tuck. Heavy: fold over the hit and catch the weight."""
    idle = idle_pose(0)
    body, hands, feet = idle
    env = lambda start, peak, hold, end: smoothstep((t - start) / (peak - start)) * (1 - smoothstep((t - hold) / (end - hold)))
    impact = env(0, .13, .17, .44 if heavy else .40)
    fold = env(.04, .34, .43, .93) if heavy else 0
    neck = env(.07, .27, .32, .76)
    guard = env(.05, .31, .42, .87)
    weight = env(.10, .39, .55, .98) if heavy else env(.08, .38, .48, .93)
    step = env(.10, .40, .67, 1) if heavy else env(.08, .35, .49, .96)
    swing = env(.10, .28, .28, .41) + env(.67, .82, .82, 1) if heavy else env(.08, .23, .23, .35) + env(.49, .71, .71, .96)
    shift, root, hips, waist, chest, head = body
    body = ((shift[0] + .045 * weight, shift[1] - (.18 if heavy else .080) * weight,
             shift[2] - (.105 if heavy else .043) * weight), root,
            hips @ turn(-.11 * fold, .02 * weight, -.07 * impact),
            waist @ turn(.065 * impact - .22 * fold, -.065 * impact, -.09 * impact),
            chest @ turn(.075 * impact - .25 * fold, -.070 * impact, -.12 * impact + .06 * fold),
            head @ turn(.075 * impact - .20 * neck - .07 * fold, -.095 * neck, -.085 * neck))
    r, l = hands['R'], hands['L']
    hands = {
        'R': (mixv(r[0], (.345, .035 - .20 * weight, 1.03) if heavy else (.145, .27 - .08 * weight, 1.38), guard),
              r[1].slerp(turn(.36, .20, -.29), guard), mixv(r[2], (.78, -.58, -.55), guard)),
        'L': (mixv(l[0], (-.082, .28 - .16 * weight, 1.14 - .10 * weight) if heavy else (-.29, .10, 1.02), guard),
              l[1].slerp(turn(.18, .10, -.55), guard), mixv(l[2], (-.74, -.50, -.65), guard)),
    }
    ankle, shoe, pole = feet['R']
    feet['R'] = ((ankle[0] + .050 * step, ankle[1] - (.28 if heavy else .13) * step,
                  ankle[2] + .055 * swing), shoe @ turn(.18 * swing, 0, -.13 * step), pole)
    return body, hands, feet


def down_pose(breath=0., tension=0.):
    """One floor hand, one on the injury; only a shallow breath and a heel drag."""
    return reaction_key(
        (.025, -.235, .178 + .002 * breath), (1.34, .046 + .004 * breath, -.055),
        (.029 - .024 * breath, -.018, .030),
        (.090 - .024 * breath, -.037 - .024 * breath, .035), (-.23 - .048 * tension, -.075, .075),
        ((.385, -.555, .070), (1.04, -.25, -1.22)),
        ((-.074, -.483, .324 + .012 * breath), (.30, .47, -1.51)),
        ((.180, .525, .110), (.035, .015, -.20)),
        ((-.179, .363 - .031 * tension, .105), (-.015, -.03, .17)),
        hips=(-.022 - .008 * breath, .006, .012),
        arm_poles=((1, -.13, -.58), (-1, -.45, .23)), leg_poles=((.24, .25, 1), (-.18, .24, 1)))


def knockdown(t):
    """Knees give way first; the pelvis lands before the bracing hand and back."""
    buckle = reaction_key(
        (.029, -.162, .487), (.16, .05, -.04), (-.15,), (.12, -.05, .025), (-.19, -.09, .035),
        ((.28, .083, .90), (.60, .10, -.35)), ((-.19, .244, .94), (.32, .30, -.65)),
        ((.167, -.202, .109), (0, 0, -.21)), ((-.145, .107, .105), (0, 0, .16)))
    seat = reaction_key(
        (.037, -.278, .187), (.67, .095, -.055), (-.14,), (.012, -.055, .04), (-.24, -.08, .054),
        ((.383, -.581, .095), (.88, -.36, -1.20)), ((-.16, .015, .684), (.34, .38, -1.02)),
        ((.180, .332, .113), (.04, .015, -.20)), ((-.179, .320, .105), (0, -.03, .17)),
        arm_poles=((1, -.19, -.77), (-1, -.5, -.30)), leg_poles=((.24, .61, 1), (-.18, .55, 1)))
    brace = reaction_key(
        (.030, -.256, .179), (1.05, .15, -.072), (-.043,), (.027, -.037, .038), (-.29, -.09, .069),
        ((.385, -.555, .070), (1.04, -.25, -1.22)), ((-.12, -.240, .51), (.33, .43, -1.31)),
        ((.180, .475, .110), (.032, .015, -.20)), ((-.179, .363, .105), (-.015, -.03, .17)),
        arm_poles=((1, -.14, -.74), (-1, -.49, .08)), leg_poles=((.24, .3, 1), (-.18, .24, 1)))
    down = down_pose()
    return reaction_track(((0, idle_pose()), (.14, hurt(.16, True)), (.34, buckle), (.50, seat),
                           (.62, brace), (.75, down), (1, down)), t)


def pain_hold(t):
    breath = smoothstep((t - .03) / .29) * (1 - smoothstep((t - .34) / .60))
    tension = smoothstep((t - .15) / .33) * (1 - smoothstep((t - .49) / .42))
    return down_pose(breath, tension)


def getup(t):
    """Roll over the right forearm, plant the right palm, and push through the left foot."""
    roll = reaction_key(
        (.101, -.237, .195), (1.11, .59, -.25), (-.10,), (.02, .13, .01), (-.23, -.06, .09),
        ((.404, -.515, .069), (1.04, -.23, -1.20)), ((-.099, -.357, .413), (.41, .37, -1.34)),
        ((.233, .366, .115), (.07, .40, -.28)), ((-.162, .311, .105), (.00, -.06, .18)),
        arm_poles=((.65, -.23, -.69), (-1, -.30, -.28)), leg_poles=((.3, .48, 1), (-.23, .64, 1)))
    prop = reaction_key(
        (.086, -.262, .279), (.64, .52, -.24), (-.24,), (-.14, .13, .035), (.11, -.09, .056),
        ((.404, -.515, .069), (1.04, -.23, -1.20)), ((-.18, -.092, .465), (.37, .29, -1.10)),
        ((.277, .066, .123), (.05, .44, -.42)), ((-.172, .287, .105), (0, -.04, .18)),
        arm_poles=((.68, -.22, -.7), (-.8, -.39, -.33)), leg_poles=((.95, .38, .55), (-.21, .79, .53)))
    kneel = reaction_key(
        (.034, -.198, .497), (-.33, .10, -.13), (-.25,), (-.17, -.04, .08), (.15, -.03, .058),
        ((.337, -.373, .148), (.87, -.26, -1.04)), ((-.189, .269, .555), (.24, .15, -.69)),
        ((.190, -.496, .182), (-.70, .10, -.25)), ((-.171, .246, .105), (0, -.03, .13)),
        arm_poles=((.72, -.34, -.52), (-.69, -.40, -.29)), leg_poles=((.57, .38, -.77), (-.24, 1, .03)))
    push = reaction_key(
        (-.053, -.027, .771), (-.21, -.028, -.075), (-.14,), (-.085, -.06, .065), (.125, -.03, .035),
        ((.322, -.058, .944), (.68, -.01, -.46)), ((-.205, .235, .791), (.14, -.14, -.22)),
        ((.164, -.268, .142), (-.27, .01, -.19)), ((-.171, .246, .105), (0, -.03, .13)))
    replant = reaction_key(
        (-.033, .027, .833), (-.10, -.018, -.03), (-.072,), (-.024, -.034, .042), (.058, -.035, .024),
        ((.301, .104, .951), (.85, .16, -.34)), ((-.254, .188, .913), (.14, -.19, .003)),
        ((.129, -.068, .105), (0, 0, -.10)), ((-.164, .219, .125), (.12, -.03, .13)))
    return reaction_track(((0, down_pose()), (.17, roll), (.34, prop), (.54, kneel),
                           (.80, push), (.89, replant), (1, idle_pose())), t)



def stand(t, mode):
    if mode == 'Idle':
        return idle_pose(t)
    if mode == 'Prone':
        return prone_pose(t)
    if mode == 'GunAim':
        return aim_pose(t, False)
    if mode == 'GunAimMove':
        return aim_pose(t, True)
    if mode == 'ZombieWalk':
        return zombie_walk(t)
    return human_gait(t, mode)


# Stealth silhouettes in Blender space (+Y is screen-forward in the game).
# Each row: phase, root offset, torso pitch/yaw, right/left hand targets,
# right wrist Euler, and right/left ankle targets. None keeps the Idle ankle.
STEALTH_KILLS = {
    'StealthKill_Backstab': (.90, (
        (.23, (-.055, .075, -.15), (.20, -.44), (.29, -.09, .94), (-.24, .48, 1.19), (.96, .32, -.52), None, (-.16, .31, .105)),
        (.45, (-.035, .18, -.15), (.32, .20), (.12, .68, 1.27), (-.22, .56, 1.26), (1.24, .03, -.08), None, (-.16, .31, .105)),
        (.52, (-.04, .18, -.16), (.29, .16), (.14, .64, 1.25), (-.22, .56, 1.24), (1.20, .06, -.12), None, (-.16, .31, .105)),
        (.72, (-.055, .10, -.14), (.17, -.28), (.32, .04, .98), (-.26, .58, 1.12), (.86, .29, -.48), None, (-.16, .31, .105)),
    )),
    'StealthKill_Throat': (.92, (
        (.25, (-.045, .105, -.13), (.19, -.45), (.38, .17, 1.50), (-.19, .53, 1.33), (.25, -.62, -.52), None, (-.18, .32, .105)),
        (.37, (-.05, .16, -.13), (.23, .01), (.27, .59, 1.41), (-.21, .54, 1.29), (.59, -.36, .34), None, (-.18, .32, .105)),
        (.46, (-.075, .18, -.15), (.26, .56), (-.18, .55, 1.39), (-.29, .38, 1.21), (.48, .26, 1.32), None, (-.18, .32, .105)),
        (.69, (-.08, .11, -.20), (.33, .66), (-.12, .26, 1.06), (-.38, .34, 1.00), (.98, .40, 1.13), None, (-.18, .32, .105)),
    )),
    'StealthKill_Choke': (1.05, (
        (.23, (.01, .12, -.11), (.27, -.10), (.11, .59, 1.39), (-.08, .58, 1.46), (.56, -.37, .33), (.17, -.19, .105), (-.14, .27, .105)),
        (.38, (.035, .06, -.17), (.10, -.19), (-.04, .40, 1.33), (.005, .35, 1.26), (.58, -.25, .61), (.17, -.19, .105), (-.14, .27, .105)),
        (.55, (.075, -.11, -.26), (-.26, -.28), (-.08, .24, 1.22), (-.015, .18, 1.15), (.74, -.29, .72), (.17, -.19, .105), (-.14, .27, .105)),
        (.64, (.075, -.11, -.26), (-.23, -.25), (-.075, .25, 1.21), (-.02, .19, 1.14), (.72, -.27, .70), (.17, -.19, .105), (-.14, .27, .105)),
        (.81, (.045, -.015, -.19), (.21, -.09), (.25, .43, .99), (-.25, .44, 1.02), (.73, .21, -.23), (.17, -.19, .105), (-.14, .27, .105)),
    )),
    'StealthKill_Sweep': (.95, (
        (.16, (-.13, .06, -.24), (.33, -.38), (.41, .04, 1.00), (-.49, .30, .94), (.90, .37, -.64), (.30, .24, .173), (-.23, .055, .105)),
        (.29, (-.16, .105, -.29), (.42, .33), (.37, .18, 1.15), (-.52, .25, .93), (.72, .42, -.48), (-.12, .55, .145), (-.23, .055, .105)),
        (.42, (-.095, .14, -.23), (.08, -.26), (.33, .10, 1.58), (-.43, .40, 1.05), (-.38, .48, -.40), (.20, .34, .105), (-.23, .055, .105)),
        (.54, (-.03, .235, -.31), (.58, .18), (.17, .68, .73), (-.35, .31, .91), (1.82, .20, .12), (.20, .34, .105), (-.23, .055, .105)),
        (.73, (-.03, .22, -.31), (.52, .31), (.14, .58, .63), (-.42, .19, .86), (1.88, .17, .22), (.20, .34, .105), (-.23, .055, .105)),
    )),
    'StealthKill_Skull': (.95, (
        (.18, (.05, -.07, -.09), (-.13, -.34), (.42, -.13, 1.46), (.06, .07, 1.50), (-.36, .34, -.56), (.18, -.22, .105), None),
        (.33, (.07, -.105, -.13), (-.28, -.55), (.34, -.14, 1.78), (.16, -.07, 1.72), (-.76, .51, -.57), (.18, -.22, .105), None),
        (.48, (-.065, .225, -.20), (.43, .30), (.04, .69, 1.24), (-.13, .59, 1.31), (1.56, .28, .27), (.18, -.22, .105), (-.20, .38, .105)),
        (.64, (-.09, .22, -.29), (.55, .49), (-.03, .56, .90), (-.18, .47, .98), (1.91, .26, .42), (.18, -.22, .105), (-.20, .38, .105)),
        (.78, (-.06, .13, -.24), (.31, .23), (.16, .38, .88), (-.24, .32, .94), (1.33, .22, .13), (.18, -.22, .105), (-.20, .38, .105)),
    )),
    'StealthKill_Iai': (.88, (
        (.21, (-.085, .018, -.21), (.23, .42), (-.18, .22, .91), (-.29, .15, .89), (.96, -.64, -1.02), (.20, -.16, .105), None),
        (.28, (-.09, .026, -.22), (.24, .45), (-.185, .23, .90), (-.29, .16, .88), (.94, -.65, -1.03), (.20, -.16, .105), None),
        (.35, (-.02, .12, -.24), (.31, .05), (.09, .56, 1.17), (-.27, .13, .87), (.77, -.21, -.38), (.27, .18, .179), None),
        (.42, (.095, .235, -.24), (.33, -.49), (.58, .57, 1.39), (-.34, .085, .88), (.43, .52, -.78), (.30, .40, .105), None),
        (.54, (.13, .23, -.26), (.35, -.63), (.70, .36, 1.27), (-.38, .06, .86), (.52, .62, -1.00), (.30, .40, .105), None),
        (.73, (.13, .225, -.26), (.34, -.61), (.68, .35, 1.24), (-.36, .07, .87), (.54, .58, -.98), (.30, .40, .105), None),
        (.88, (.04, .10, -.16), (.20, .05), (-.01, .28, .99), (-.27, .18, .94), (.90, -.32, -.64), (.22, .26, .162), None),
    )),
}


def stealth_pose(rows, t):
    idle_body, idle_hands, idle_feet = idle_pose()
    if t <= 0 or t >= 1:
        return idle_body, idle_hands, idle_feet
    edge = (idle_body[0], (0, 0), idle_hands['R'][0], idle_hands['L'][0],
            (1.02, .22, -.32), idle_feet['R'][0], idle_feet['L'][0])
    keys = [(0, *edge), *rows, (1, *edge)]

    def sample(column):
        return curve([(key[0], key[column]) for key in keys], t)

    shift = sample(1)
    pitch, yaw = sample(2)
    fade = smoothstep(t / .16) * smoothstep((1 - t) / .16)
    bend = (turn(), turn(-pitch * .27, 0, yaw * .41),
            turn(-pitch * .42, -yaw * .09, yaw * .30),
            turn(-pitch * .31, yaw * .10, yaw * .29),
            turn(pitch * .47, 0, -yaw * .47))
    body = (shift, *(base.slerp(q, fade) for base, q in zip(idle_body[1:], bend)))
    hands = {
        'R': (sample(3), idle_hands['R'][1].slerp(turn(*sample(5)), fade),
              V(idle_hands['R'][2]).lerp(V((.80, -.68, -.54)), fade)),
        'L': (sample(4), idle_hands['L'][1].slerp(turn(.44 + pitch * .68, -.42, -.19 - yaw * .44), fade),
              V(idle_hands['L'][2]).lerp(V((-.81, -.65, -.46)), fade)),
    }
    feet = {}
    # When both feet relocate in a beat, stagger plain steps left then right.
    for side, sign, column, other in (('R', 1, 6, 7), ('L', -1, 7, 6)):
        for a, b in zip(keys, keys[1:]):
            if t <= b[0]:
                start, end = a[0], b[0]
                before, after = a[column] or idle_feet[side][0], b[column] or idle_feet[side][0]
                if a[other] != b[other] and before[2] == after[2] == .105:
                    middle = (start + end) / 2
                    start, end = (middle, end) if side == 'R' else (start, middle)
                u = clamp((t - start) / (end - start))
                x, y, z = mixv(before, after, smoothstep(u))
                if before[:2] != after[:2] and before[2] == after[2] == .105:
                    z += .057 * math.sin(math.pi * u) ** 2
                rotation = idle_feet[side][1].slerp(turn(0, 0, -sign * .14), fade)
                feet[side] = ((x, y, z), rotation, idle_feet[side][2])
                break
    return body, hands, feet


def write_animation(armature, name, seconds, make_pose):
    count = round(seconds * FPS)
    action = bpy.data.actions.new(name)
    armature.animation_data.action = action
    # Key from frame 0 so the exported clip runs exactly 0..seconds. Starting at
    # frame 1 (the old behaviour) shifted every clip by one frame and left the
    # loop origin on a clamped hold instead of the real first pose.
    for i in range(count + 1):
        apply_pose(armature, i, *make_pose(i / count))
    save_action(armature, name, action)


def save_action(armature, name, action):
    for channel in action.layers[0].strips[0].channelbag(action.slots[0]).fcurves:
        for point in channel.keyframe_points:
            point.interpolation = 'LINEAR'
    saved = armature.animation_data.nla_tracks.new()
    saved.name = name
    armature.animation_data.action = None
    saved.strips.new(name, 0, action)
    saved.mute = True


REACTIONS = (('HurtLight', .35, lambda t: hurt(t, False)), ('HurtHeavy', .55, lambda t: hurt(t, True)),
             ('Knockdown', .75, knockdown), ('PainHold', 1.2, pain_hold), ('Getup', .75, getup))


def read_glb(path):
    data = path.read_bytes()
    json_end = 20 + struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:json_end]), bytearray(data[json_end + 8:])


def write_glb(path, gltf, binary):
    gltf['buffers'][0]['byteLength'] = len(binary)
    metadata = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
    metadata += b' ' * (-len(metadata) % 4)
    path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(metadata) + len(binary), len(metadata), b'JSON')
                     + metadata + struct.pack('<I4s', len(binary), b'BIN\0') + binary)


def retime_animations(output):
    # Blender bakes to whole frames at 24 fps. Copy time accessors for exact
    # one-shot durations so clips sharing the original baked grid stay unchanged.
    gltf, binary = read_glb(output)
    targets = {name: seconds for name, seconds, _ in REACTIONS}
    targets.update((name, seconds) for name, (seconds, _) in STEALTH_KILLS.items())
    for clip in gltf['animations']:
        if clip['name'] not in targets:
            continue
        seconds = targets[clip['name']]
        remap = {}
        for sampler in clip['samplers']:
            index = sampler['input']
            if index not in remap:
                accessor = gltf['accessors'][index]
                end = accessor['max'][0]
                remap[index] = index
                if abs(end - seconds) > 1e-6:
                    view = gltf['bufferViews'][accessor['bufferView']]
                    offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
                    fmt = f"<{accessor['count']}f"
                    time = struct.unpack_from(fmt, binary, offset)
                    payload = struct.pack(fmt, *(v * seconds / end for v in time))
                    new_index = len(gltf['accessors'])
                    new_view = len(gltf['bufferViews'])
                    gltf['accessors'].append(deepcopy(accessor))
                    gltf['accessors'][new_index].update(bufferView=new_view, byteOffset=0, max=[seconds])
                    gltf['bufferViews'].append(dict(buffer=0, byteOffset=len(binary), byteLength=len(payload)))
                    binary.extend(payload)
                    remap[index] = new_index
            sampler['input'] = remap[index]
    write_glb(output, gltf, binary)


RIFLE_ANIMATIONS = (('RifleAim', 1.6, False), ('RifleAimMove', 1.0, True))


def append_rifle_clips(baseline, baked, output):
    # Fresh Blender exports can round keys differently on older clips. Keep the
    # published GLB and retitle the old pair without touching their samplers.
    gltf, binary = read_glb(baseline)
    donor, donor_binary = read_glb(baked)
    if gltf['nodes'] != donor['nodes'] or len(gltf['buffers']) != 1 or len(donor['buffers']) != 1:
        raise ValueError('New animations require the same survivor node layout and a single binary buffer')
    names = {name for name, _, _ in RIFLE_ANIMATIONS}
    old_rifle = [clip for clip in gltf['animations'] if clip['name'] in names]
    if {clip['name'] for clip in old_rifle} != names or any(
            clip['name'] in {'Bandit' + name for name in names} for clip in gltf['animations']):
        raise ValueError('Expected the Round 36 GLB with the original rifle pair')
    for clip in old_rifle:
        clip['name'] = 'Bandit' + clip['name']
    clips = [clip for clip in donor['animations'] if clip['name'] in names]
    if len(clips) != len(names) or {clip['name'] for clip in clips} != names:
        raise ValueError('Fresh GLB is missing a rifle clip')
    accessors, views = {}, {}

    def copy_accessor(index):
        if index not in accessors:
            accessor = donor['accessors'][index].copy()
            source_view = accessor['bufferView']
            if source_view not in views:
                view = donor['bufferViews'][source_view].copy()
                start = view.get('byteOffset', 0)
                binary.extend(b'\0' * (-len(binary) % 4))
                view['byteOffset'] = len(binary)
                binary.extend(donor_binary[start:start + view['byteLength']])
                views[source_view] = len(gltf['bufferViews'])
                gltf['bufferViews'].append(view)
            accessor['bufferView'] = views[source_view]
            accessors[index] = len(gltf['accessors'])
            gltf['accessors'].append(accessor)
        return accessors[index]

    for clip in clips:
        # The donor retains constant non-rest rotations, but also exports
        # defaults for unanimated scale, translation and sockets. Only copy the
        # channels deliberately keyed by apply_pose.
        channels, samplers = [], []
        for channel in clip['channels']:
            target = channel['target']
            joint = donor['nodes'][target['node']]['name']
            if not (target['path'] == 'translation' and joint in ('Root', 'ArmL', 'Head')
                    or target['path'] == 'rotation' and joint in JOINTS
                    and joint not in ('MeleeGrip', 'GunGrip')):
                continue
            sampler = clip['samplers'][channel['sampler']].copy()
            channel['sampler'] = len(samplers)
            sampler['input'] = copy_accessor(sampler['input'])
            sampler['output'] = copy_accessor(sampler['output'])
            samplers.append(sampler)
            channels.append(channel)
        clip.update(channels=channels, samplers=samplers)
        gltf['animations'].append(clip)
    binary.extend(b'\0' * (-len(binary) % 4))
    write_glb(output, gltf, binary)


def bake_original_clips(armature, survivor):
    german = HERE.parent.parent / 'muscle-detective' / 'assets' / 'glbs' / 'german_v4.glb'
    if not german.is_file():
        raise SystemExit(f'Survivor build: required German animation source not found: {german}')
    sys.path.insert(0, str(HERE))
    from survivor_german import add_german

    for name, seconds in (('Idle', 2.4), ('Walk', .92), ('Run', .62), ('Crouch', 1.2), ('Prone', 1.6),
                          ('GunAim', 1.6), ('GunAimMove', 1.0), ('ZombieWalk', 1.45)):
        write_animation(armature, name, seconds, lambda t, n=name: stand(t, n))
    write_animation(armature, 'HumanAttack', .62, lambda t: attack(t, 'cross', 1, 'human'))
    write_animation(armature, 'ZombieAttack', .78, zombie_attack)
    for name, seconds, make in REACTIONS:
        write_animation(armature, name, seconds, make)
    for weapon, moves in SWINGS.items():
        for step, (shape, side, strength) in enumerate(moves):
            write_animation(armature, f'Melee_{weapon}_{step}', .75,
                            lambda t, s=shape, d=side, m=strength, w=weapon:
                            player_swing(t, s, d, w, m))
    for name, (seconds, rows) in STEALTH_KILLS.items():
        write_animation(armature, name, seconds, lambda t, keys=rows: stealth_pose(keys, t))
    add_german(german, armature, survivor, HEADS, solve_limb, save_action)
    for name, seconds, moving in RIFLE_ANIMATIONS:
        write_animation(armature, name, seconds, lambda t, m=moving: bandit_rifle_pose(t, m))


def export_survivor(armature, output, *, keep_constant_bones=False):
    for bone in armature.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.scene.frame_set(1)
    bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_animations=True,
                              export_animation_mode='NLA_TRACKS', export_optimize_animation_size=True,
                              export_optimize_animation_keep_anim_armature=keep_constant_bones,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_all_influences=False, export_yup=True, export_def_bones=False)


def build(source, output, preserved=None):
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False)
    material, surface = texture_and_face()
    for obj in list(bpy.context.scene.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)
    armature = make_rig()
    torso_and_gear(surface)
    limbs(surface)
    hair(surface)
    survivor = surface.make('SurvivorNear', armature, material)
    low = survivor.copy()
    low.data = survivor.data.copy()
    low.name = 'SurvivorFar'
    bpy.context.collection.objects.link(low)
    activate(low)
    dec = low.modifiers.new('Reduce distant silhouette', 'DECIMATE')
    dec.ratio = .31
    bpy.ops.object.modifier_move_up(modifier=dec.name)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    low.data.validate(verbose=False, clean_customdata=False)
    add_armor(armature, material)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start, scene.frame_end = 1, 57
    armature.animation_data_create()
    with TemporaryDirectory(dir=output.parent) as tmp:
        if preserved is None:
            bake_original_clips(armature, survivor)
            preserved = Path(tmp) / 'original.glb'
            export_survivor(armature, preserved)
            retime_animations(preserved)
            for track in list(armature.animation_data.nla_tracks):
                armature.animation_data.nla_tracks.remove(track)
            for name, _, _ in RIFLE_ANIMATIONS:
                bpy.data.actions.remove(bpy.data.actions[name])
        for name, seconds, moving in RIFLE_ANIMATIONS:
            write_animation(armature, name, seconds, lambda t, m=moving: military_rifle_pose(t, m))
        # The sampled exporter otherwise drops non-rest rotations when they
        # happen to be constant, e.g. the braced spine or the support elbow.
        baked = Path(tmp) / 'rifle.glb'
        export_survivor(armature, baked, keep_constant_bones=True)
        append_rifle_clips(preserved, baked, output)
    print('Survivor GLB:', output, output.stat().st_size, 'bytes; near Blender vertices', len(survivor.data.vertices),
          'far', len(low.data.vertices))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='AdultMale_MannyRig18_metres.blend')
    parser.add_argument('--output', type=Path, default=OUTPUT, help='Destination .glb (defaults to the game asset)')
    parser.add_argument('--preserve-clips-from', type=Path,
                        help='Rename the old rifle pair from the Round 36 GLB and append the new pair')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    preserved = args.preserve_clips_from.resolve() if args.preserve_clips_from else None
    build(args.source.resolve(), args.output.resolve(), preserved)
