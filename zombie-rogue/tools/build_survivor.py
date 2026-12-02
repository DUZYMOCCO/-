"""Build the Border Town survivor and its shared, reduced skinned rig in Blender 4.5.

Run with Blender's --background --factory-startup --python build_survivor.py -- SOURCE_BLEND [--output FILE].
SOURCE_BLEND is the project's AdultMale_MannyRig18_metres.blend. It is opened read-only.
"""

from argparse import ArgumentParser
import math
from pathlib import Path
import random
import sys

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


def axis(vector, angle):
    return Quaternion(V(vector), angle)


def turn(x=0, y=0, z=0):
    return axis((0, 0, 1), z) @ axis((0, 1, 0), y) @ axis((1, 0, 0), x)


def solve_limb(world, upper, lower, end, target, pole, end_q):
    p = world[upper][0]
    a = HEADS[lower] - HEADS[upper]
    b = HEADS[end] - HEADS[lower]
    vec = target - p
    d = clamp(vec.length, abs(a.length - b.length) + .003, a.length + b.length - .001)
    direction = vec.normalized()
    mid = (d ** 2 + a.length ** 2 - b.length ** 2) / (2 * d)
    h = math.sqrt(max(0, a.length ** 2 - mid ** 2))
    bend = (pole - direction * pole.dot(direction)).normalized()
    elbow = p + direction * mid + bend * h
    distal = p + direction * d
    world[upper] = p, a.rotation_difference(elbow - p)
    world[lower] = elbow, b.rotation_difference(distal - elbow)
    world[end] = distal, end_q


def apply_pose(armature, frame, body, hands, feet):
    shift, rootq, hips, waist, chest, head = body
    rotations = {'Root': rootq, 'Pelvis': hips, 'Spine': waist, 'Chest': chest, 'Head': head}
    world = {}
    for name, (parent, _) in JOINTS.items():
        if parent:
            pp, pq = world[parent]
            world[name] = (pp + pq @ (HEADS[name] - HEADS[parent]), pq @ rotations.get(name, Quaternion()))
        else:
            world[name] = V(shift), rootq
    for side, sign in (('R', 1), ('L', -1)):
        target, orientation = hands[side]
        solve_limb(world, 'Arm' + side, 'Elbow' + side, 'Hand' + side, V(target), V((sign, -.83, -.66)), orientation)
        target, orientation = feet[side]
        solve_limb(world, 'Hip' + side, 'Knee' + side, 'Ankle' + side, V(target), V((sign * .13, 1, 0)), orientation)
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
        if name == 'Root':
            pb.location = basis.inverted() @ V(shift)
            pb.keyframe_insert(data_path='location', frame=frame, group=name)


def stand(t, mode):
    rhythm = math.sin(TAU * t)
    alternate = math.cos(TAU * t)
    speed = .29 if mode == 'Run' else .17 if mode in ('Walk', 'ZombieWalk') else .135 if mode == 'GunAimMove' else 0
    low = mode == 'Crouch'
    prone = mode == 'Prone'
    aiming = mode in ('GunAim', 'GunAimMove')
    zombie = mode in ('ZombieWalk', 'ZombieAttack')
    # Preserve the non-bind stance transforms in the optimized GLB while giving
    # each stance a natural walking bounce (highest at mid-stance, lowest at foot strike).
    lower = -.272 + .012 * alternate if low else -.062 + (1 - abs(rhythm)) * speed * .19 if speed else -.038 + .006 * alternate
    root = (0, 0, lower)
    rootq = turn()
    pelvis = turn(.11 + .025 * rhythm if low else -speed * .32, rhythm * speed * .18, -rhythm * speed * .36)
    spine = turn(-.13 + .018 * alternate if low else -speed * .34, 0, rhythm * speed * .28)
    chest = turn(-.39 + .027 * rhythm if low else .16 if zombie else -speed * .30, 0, rhythm * speed * .46)
    head = turn(.14 if low else -.10 if zombie else .02 * alternate, .03 * rhythm, -rhythm * speed * .34)
    hands = {}
    feet = {}
    for s, sign in (('R', 1), ('L', -1)):
        swing = rhythm * sign
        arm_swing = -swing  # Natural contralateral arm swing (opposite to leg)
        lift = max(0, alternate * sign)
        feet[s] = ((.124 * sign, .04 + swing * speed * 1.95 - (sign * .068 if aiming else 0),
                    .105 + lift * speed * .62), turn(-swing * speed * .62 + lift * speed * .35, 0, sign * -.045))
        if prone:
            # Root is at the bind feet. Slide it back as it tips so the pelvis
            # stays by the gameplay position and the trailing boots stay down.
            root = (0, -.86 + .025 * rhythm, .103 + .008 * alternate)
            rootq = turn(-1.49 + .015 * alternate)
            pelvis = turn(.06, .024 * rhythm, .018 * alternate)
            spine = turn(.033 + .014 * alternate, 0, -.028 * rhythm)
            chest = turn(-.025 + .028 * rhythm, 0, .025 * alternate)
            head = turn(.80 + .045 * alternate, 0, .07 * rhythm)
            hands[s] = ((sign * (.25 + .032 * swing), .78 + .14 * swing, .17 + .035 * max(0, swing)),
                        turn(0.11, sign * .16, -.19 * sign))
            feet[s] = ((.15 * sign, -.65 + .13 * swing, .105 + .034 * max(0, swing)), turn(-1.20, sign * .10, 0))
        elif aiming:
            hands[s] = (((.121, .378, 1.354) if sign == 1 else (.083, .592, 1.366 + .008 * alternate)), turn(.015, .02, -.008))
            chest = turn(-.15 + .018 * alternate, .04, .21 + .028 * rhythm)
            head = turn(.03 + .012 * alternate, 0, -.15 - .02 * rhythm)
        elif zombie:
            reach = .26 if mode == 'ZombieAttack' else 0
            hands[s] = ((sign * (.27 + swing * .039), .24 + swing * .133 + reach, 1.035 + .08 * sign + reach * .35),
                        turn(.20 + rhythm * .13, sign * .52, sign * .14))
            if mode == 'ZombieAttack':
                follow = math.sin(math.pi * t)
                chest = turn(-.38 * follow, .10, -.32 * follow)
                hands[s] = ((sign * (.29 - follow * .12), .30 + .49 * follow, 1.12 + .27 * follow), turn(.15, .25 * sign, 0))
        elif low:
            hands[s] = ((sign * .29, .285 + swing * .055, .855 + .015 * alternate), turn(.62 if sign == 1 else .14, 0, sign * -.13))
            feet[s] = ((sign * .15, sign * .106 + .10 * swing, .11), turn(.02, 0, sign * -.09))
        elif sign == 1:
            hands[s] = ((.295 - .025 * rhythm, .24 + .52 * speed * arm_swing, 1.01 + .022 * alternate + speed * .12),
                        turn(0.92 - speed * .38 + arm_swing * speed * .55, .24, -.34 + .26 * arm_swing))
        else:
            hands[s] = ((-.27 + .02 * rhythm, .10 + 1.35 * speed * arm_swing,
                         .94 + speed * .09 + max(0, arm_swing) * speed * .18 + .025 * alternate),
                        turn(.24 + arm_swing * speed * .65, -.24, .09))
    return (root, rootq, pelvis, spine, chest, head), hands, feet


# Wrist positions and blade directions at anticipation, contact and follow-through.
# Left arm counterbalances, the root shifts over the lead foot and chest/hips turn
# at staggered rates. Each recipe is an in-place visual clip, driven by combat time.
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


def curve(keys, t, snappy=False):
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


def attack(t, shape, side, strength):
    idle = (.295, .24, 1.01, .92, .34)
    pulled, impact, released = TRAJECTORIES[shape]
    if side < 0:
        pulled = (max(-.22, -pulled[0] * .48), pulled[1] + .10, pulled[2], pulled[3], -pulled[4])
        released = (.44, released[1] - .04, released[2], released[3], -released[4])
    strike_t = .46 if shape == 'thrust' else .48
    x, y, z, blade_pitch, yaw = curve(((0, idle), (.26, pulled), (strike_t, impact), (.74, released), (1, idle)), t, snappy=True)
    root_y, hip, spine, chest, lean = curve(((0, (0, 0, 0, 0, 0)),
        (.26, (-.055, -.42, -.24, -.36, .08)), (strike_t, (.14, .52, .26, .34, -.24)),
        (.75, (.12, .46, .22, .26, -.16)), (1, (0, 0, 0, 0, 0))), t, snappy=True)
    root_y *= strength
    hip *= side * strength
    spine *= side * strength
    chest *= side * strength
    motion = math.sin(math.pi * t) ** 1.55
    body = ((-.031 * side * motion, root_y, -.043 - .058 * motion), turn(), turn(0, 0, hip),
            turn(lean * .42, .08 * side * motion, spine), turn(lean, -.05 * side * motion, chest),
            turn(-lean * .41, -.02, -(hip + spine + chest) * .77))
    # Keep the closed hand and weapon on one transform. No animated weapon offset.
    hands = {'R': ((x, y * strength, z), turn(blade_pitch, .26 - .41 * motion, -yaw)),
             'L': ((-.275 - .05 * motion, .137 - .14 * motion + root_y, .956 + .15 * motion), turn(.2, -.34, .1))}
    feet = {
        'R': ((.13, .039 - .086 * motion, .111 + .015 * motion), turn(.08 * motion, 0, -.25 * motion)),
        'L': ((-.15, .075 + .127 * motion, .111 + max(0, math.sin(TAU * t)) * motion * .045), turn(-.08 * motion, 0, .14 * motion)),
    }
    return body, hands, feet


# ── 痛がり・ダウン・起き上がり ────────────────────────────
def mixv(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def mix_pose(a, b, t):
    """2つの全身ポーズ（body, hands, feet）を補間する。"""
    (s1, q1, h1, w1, c1, d1), hd1, ft1 = a
    (s2, q2, h2, w2, c2, d2), hd2, ft2 = b
    body = (mixv(s1, s2, t), q1.slerp(q2, t), h1.slerp(h2, t), w1.slerp(w2, t),
            c1.slerp(c2, t), d1.slerp(d2, t))
    hands = {k: (mixv(hd1[k][0], hd2[k][0], t), hd1[k][1].slerp(hd2[k][1], t)) for k in hd1}
    feet = {k: (mixv(ft1[k][0], ft2[k][0], t), ft1[k][1].slerp(ft2[k][1], t)) for k in ft1}
    return body, hands, feet


def idle_pose():
    return stand(0.0, 'Idle')


def pulse(t, peak=.18, hold=1.5):
    """0→1 に素早く立ち上がり、残り時間で減衰する。"""
    if t <= 0:
        return 0.0
    if t < peak:
        return t / peak
    return (1 - (t - peak) / (1 - peak)) ** hold


def hurt(t, heavy):
    """のけぞり。heavy で体幹の反りとよろめきを大きくする。"""
    k = 1.9 if heavy else 1.0
    e = pulse(t, .16, 1.6)
    body = ((-.012 * k * e, -.055 * k * e, -.045 - .05 * k * e),
            turn(-.13 * k * e),
            turn(.05 * k * e, 0, .05 * k * e),
            turn(.10 * k * e, .04 * k * e, -.06 * k * e),
            turn(-.30 * k * e, .09 * k * e, .16 * k * e),
            turn(.34 * k * e, .12 * k * e, -.20 * k * e))
    hands = {
        'R': ((.255 - .04 * e, .20 + .085 * k * e, 1.02 + .20 * k * e),
              turn(.75 * k * e, .22, -.30 * k * e)),
        'L': ((-.315 - .06 * k * e, .10 - .05 * k * e, 1.00 + .10 * k * e),
              turn(.18 * k * e, -.30, .18 * k * e)),
    }
    feet = {
        'R': ((.132, .045 - .075 * k * e, .111), turn(.10 * k * e, 0, -.18 * k * e)),
        'L': ((-.155, .175 * k * e + .05, .111 + .03 * k * e), turn(.22 * k * e, 0, .16 * k * e)),
    }
    return body, hands, feet


def supine(t=0.0, writhe=0.0):
    """仰向けで倒れた基本姿勢（-1.49 はうつ伏せなので符号を反転）。writhe で手足ともがき。"""
    r = math.sin(TAU * t) * writhe
    c = math.cos(TAU * t) * writhe
    body = ((0, .18, .105 + .012 * c),
            turn(1.49 - .03 * r),
            turn(-.06 - .05 * r, .02 * c, .03 * r),
            turn(.05 + .06 * r, 0, -.04 * r),
            turn(-.02 - .09 * r, .03 * c, .06 * r),
            turn(-.62 - .10 * r, .04 * c, .10 * r))
    hands = {
        'R': ((.235 + .03 * c, .84 - .10 * r, .34 + .12 * r), turn(-.10, -.55, .55)),
        'L': ((-.225 - .03 * c, .86 + .10 * r, .30 + .10 * r), turn(-.16, .52, -.50)),
    }
    feet = {
        'R': ((.17, -.72 + .10 * r, .105), turn(1.20, -.10, 0)),
        'L': ((-.155, -.64 - .10 * r, .105 + .03 * c), turn(1.12, .12, 0)),
    }
    return body, hands, feet


def knockdown(t):
    """立位から後ろへ崩れ落ちて仰向けになる。"""
    stand_p = idle_pose()
    hit_p = hurt(1.0, True)
    e = t * t * (3 - 2 * t)
    fallen = mix_pose(hit_p, supine(0.0, 0.0), min(1.0, e * 1.25))
    body, hands, feet = fallen
    # 崩れる途中だけ腰が浮く（バタンと落ちる弧）
    arc = math.sin(math.pi * min(1.0, t * 1.1)) * .10
    shift, q, h, w, c, d = body
    body = ((shift[0], shift[1], shift[2] + arc), q, h, w, c, d)
    return body, hands, feet


def pain_hold(t):
    """倒れたまま頭を抱えて痛がりもがく（ループ）。"""
    e = math.sin(math.pi * t)  # 0 -> 1 -> 0
    body, hands, feet = supine(t, .35)
    shift, q, h, w, c, d = body
    twist = .10 * e
    c = c @ turn(0, .10 * e, 0)
    d = d @ turn(.16 * e, .08 * e, 0)
    hands = {
        'R': ((.215 + .05 * e, .80 - .05 * e, .40 + .08 * e), turn(-.10, -.62, .70)),
        'L': ((-.205 - .05 * e, .82 + .04 * e, .36 + .07 * e), turn(-.16, .60, -.66)),
    }
    feet = {
        'R': ((.175, -.70 + .12 * e, .105 + .10 * e), turn(1.10 + .35 * e, -.10, 0)),
        'L': ((-.16, -.62 - .10 * e, .105 + .04 * e), turn(1.05 + .20 * e, .12, 0)),
    }
    body = ((shift[0] - .02 * e, shift[1] + .03 * e, shift[2] + .01 * e), q, h, w @ turn(0, 0, twist), c, d)
    return body, hands, feet


def getup(t):
    """仰向けから手をついて立ち上がる。終端は Idle の初期姿勢に一致。"""
    sup = supine(0.0, 0.0)
    crouch = ((0, .10, -.30), turn(.42),
              turn(-.35, 0, 0), turn(-.45, 0, 0), turn(-.30, 0, 0), turn(.28, 0, 0))
    crouch_hands = {
        'R': ((.24, .20, .62), turn(.35, .10, -.10)),
        'L': ((-.24, .18, .60), turn(.35, -.10, .10)),
    }
    crouch_feet = {
        'R': ((.15, .04, .111), turn(.35, 0, 0)),
        'L': ((-.16, .10, .111), turn(.30, 0, 0)),
    }
    crouch_p = (crouch, crouch_hands, crouch_feet)
    idle = idle_pose()
    if t < .62:
        # 上体を起こして膝を抱える
        return mix_pose(sup, crouch_p, (t / .62) ** 1.2)
    if t < .95:
        return mix_pose(crouch_p, idle, (t - .62) / .33)
    return idle


def write_animation(armature, name, seconds, make_pose):
    count = round(seconds * FPS)
    action = bpy.data.actions.new(name)
    armature.animation_data.action = action
    for i in range(count + 1):
        apply_pose(armature, i + 1, *make_pose(i / count))
    for channel in action.layers[0].strips[0].channelbag(action.slots[0]).fcurves:
        for point in channel.keyframe_points:
            point.interpolation = 'LINEAR'
    saved = armature.animation_data.nla_tracks.new()
    saved.name = name
    armature.animation_data.action = None
    saved.strips.new(name, 1, action)
    saved.mute = True


def build(source, output):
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
    for name, seconds in (('Idle', 2.4), ('Walk', .92), ('Run', .62), ('Crouch', 1.2), ('Prone', 1.6),
                          ('GunAim', 1.6), ('GunAimMove', 1.0), ('ZombieWalk', 1.45), ('ZombieAttack', .78),
                          ('HumanAttack', .62)):
        if name == 'HumanAttack':
            write_animation(armature, name, seconds, lambda t: attack(t, 'cross', 1, 1))
        else:
            write_animation(armature, name, seconds, lambda t: stand(t, name))
    for name, seconds, make in (('HurtLight', .35, lambda t: hurt(t, False)),
                                ('HurtHeavy', .55, lambda t: hurt(t, True)),
                                ('Knockdown', .75, knockdown),
                                ('PainHold', 1.2, pain_hold),
                                ('Getup', .75, getup)):
        write_animation(armature, name, seconds, make)
    for weapon, moves in SWINGS.items():
        for step, (shape, side, strength) in enumerate(moves):
            write_animation(armature, f'Melee_{weapon}_{step}', .75, lambda t: attack(t, shape, side, strength))
    for bone in armature.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    scene.frame_set(1)
    bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_animations=True,
                              export_animation_mode='NLA_TRACKS', export_optimize_animation_size=True,
                              export_optimize_animation_keep_anim_armature=False,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_all_influences=False, export_yup=True, export_def_bones=False)
    print('Survivor GLB:', output, output.stat().st_size, 'bytes; near Blender vertices', len(survivor.data.vertices),
          'far', len(low.data.vertices))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='AdultMale_MannyRig18_metres.blend')
    parser.add_argument('--output', type=Path, default=OUTPUT, help='Destination .glb (defaults to the game asset)')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    build(args.source.resolve(), args.output.resolve())
