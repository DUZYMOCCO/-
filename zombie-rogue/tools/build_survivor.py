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
        if name == 'Root':
            pb.location = basis.inverted() @ V(shift)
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
    'Run': dict(stride=.285, keys=foot_keys_run, base=-.086, bounce=.040, sway=.020,
                lean=.42, yaw=.085, roll=.028, width=.118, strike=.13, toe=.08),
    'Crouch': dict(stride=.105, keys=foot_keys_crouch, base=-.258, bounce=.010, sway=.032,
                   lean=.30, yaw=.055, roll=.045, width=.148, strike=.06, toe=.18),
}


def human_gait(t, mode):
    g = GAITS[mode]
    table = g['keys'](g['stride'])
    feet = {}
    for side, sign, phase in (('R', 1, t), ('L', -1, t + .5)):
        target, orientation = foot_at(table, phase, sign * g['width'], -sign * g['toe'])
        feet[side] = (target, orientation, (sign * .12, 1, .08))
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
            'R': ((.244 - .014 * s, .162 + .150 * s, 1.050 + .070 * max(0, s)),
                  turn(1.30 - .18 * s, .20, -.28 + .30 * s),
                  (.32 + .18 * s, -.85 + .42 * s, -.45)),
            'L': ((-.238 + .014 * s, .150 - .165 * s, 1.055 + .080 * max(0, -s)),
                  turn(.62 - .30 * s, -.20, .12 + .60 * s),
                  (-.32 - .18 * s, -.85 - .42 * s, -.45)),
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


# ── 被弾・ダウン・痛がり・起き上がり ──────────────────────────
def mixv(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def mix_pose(a, b, t):
    """2つの全身ポーズ（body, hands, feet）を補間する。"""
    (s1, q1, h1, w1, c1, d1), hd1, ft1 = a
    (s2, q2, h2, w2, c2, d2), hd2, ft2 = b
    body = (mixv(s1, s2, t), q1.slerp(q2, t), h1.slerp(h2, t), w1.slerp(w2, t),
            c1.slerp(c2, t), d1.slerp(d2, t))
    hands = {k: (mixv(hd1[k][0], hd2[k][0], t), hd1[k][1].slerp(hd2[k][1], t),
                 mixv(hd1[k][2], hd2[k][2], t)) for k in hd1}
    feet = {k: (mixv(ft1[k][0], ft2[k][0], t), ft1[k][1].slerp(ft2[k][1], t),
                mixv(ft1[k][2], ft2[k][2], t)) for k in ft1}
    return body, hands, feet


def pulse(t, peak=.18, hold=1.5, delay=0.0):
    """Impact pulse: fast rise, slow decay, optionally delayed."""
    t -= delay
    if t <= 0:
        return 0.0
    if t < peak:
        return (t / peak) ** .85
    return (1 - (t - peak) / (1 - peak)) ** hold


def hurt(t, heavy):
    """Head snaps first, chest follows, hips absorb; a stumble step for heavy hits."""
    k = 1.85 if heavy else 1.0
    head_e = pulse(t, .13, 1.5)
    chest_e = pulse(t, .17, 1.6, .035)
    hip_e = pulse(t, .21, 1.7, .075)
    recoil = .30 * k * head_e
    body = ((-.012 * k * hip_e, -.060 * k * hip_e, -.045 - .045 * k * hip_e),
            turn(.06 * k * hip_e),
            turn(-.05 * k * hip_e, .02 * k * chest_e, .05 * k * hip_e),
            turn(.10 * k * chest_e, .04 * k * chest_e, -.06 * k * hip_e),
            turn(.24 * k * chest_e, .07 * k * chest_e, .13 * k * chest_e),
            turn(.44 * k * head_e, .11 * k * head_e, -.17 * k * head_e))
    hands = {
        'R': ((.255 - .05 * k * chest_e, .18 + .10 * k * chest_e, .99 + .19 * k * head_e),
              turn(.72 * k * head_e, .22, -.30 * k * chest_e), (.8, -.3 - .5 * k, -.4)),
        'L': ((-.315 - .07 * k * chest_e, .09 - .06 * k * chest_e, 1.00 + .10 * k * head_e),
              turn(.18 * k * head_e, -.30, .18 * k * chest_e), (-.8, -.3 - .5 * k, -.4)),
    }
    away = (1.35 if heavy else 1.0)
    feet = {
        'R': ((.132, .045 - .085 * away * hip_e, .111 + .03 * away * hip_e),
              turn(.12 * hip_e, 0, -.18 * hip_e), (.14, 1, .05)),
        'L': ((-.155, .055 + .17 * away * hip_e, .111 + .04 * away * hip_e),
              turn(.24 * hip_e, 0, .16 * hip_e), (-.14, 1, .05)),
    }
    return body, hands, feet


def supine(t=0.0, writhe=0.0):
    """仰向けで倒れた基本姿勢。writhe で手足をもがかせる。"""
    r = math.sin(TAU * t) * writhe
    c = math.cos(TAU * t) * writhe
    body = ((0, .18, .105 + .012 * c),
            turn(1.49 - .03 * r),
            turn(-.06 - .05 * r, .02 * c, .03 * r),
            turn(.05 + .06 * r, 0, -.04 * r),
            turn(-.02 - .09 * r, .03 * c, .06 * r),
            turn(-.62 - .10 * r, .04 * c, .10 * r))
    hands = {
        'R': ((.235 + .03 * c, .84 - .10 * r, .34 + .12 * r), turn(-.10, -.55, .55), (1, -.3, .6)),
        'L': ((-.225 - .03 * c, .86 + .10 * r, .30 + .10 * r), turn(-.16, .52, -.50), (-1, -.3, .6)),
    }
    feet = {
        'R': ((.17, -.72 + .10 * r, .112), turn(1.45, -.10, 0), (.2, 0, 1)),
        'L': ((-.155, -.64 - .10 * r, .112 + .03 * c), turn(1.38, .12, 0), (-.2, 0, 1)),
    }
    return body, hands, feet


def knockdown(t):
    """① のけぞる → ② 膝が抜けて尻から崩れる → ③ 背中で受けバウンドして仰向け。"""
    stand_p = idle_pose(0.0)
    hit_p = hurt(.13, True)
    buckle = (((0, .02, -.44), turn(-.16),
               turn(.14, 0, .06), turn(-.02, 0, -.04), turn(.26, 0, -.10), turn(-.14, .10, .16)),
              {'R': ((.30, .30, 1.00), turn(1.35, .30, -.24), (.70, -.20, -.50)),
               'L': ((-.31, .28, .98), turn(1.20, -.30, .20), (-.70, -.20, -.50))},
              {'R': ((.150, .05, .118), turn(.10, 0, -.20), (.12, 1, .06)),
               'L': ((-.162, .12, .118), turn(.10, 0, .20), (-.12, 1, .06))})
    seat = (((0, .10, -.58), turn(.62),
             turn(.12, 0, .05), turn(.10, 0, -.05), turn(-.10, 0, .05), turn(-.34, .10, .10)),
            {'R': ((.34, -.30, .26), turn(-.30, -.40, .30), (1.0, -.6, .2)),
             'L': ((-.34, -.28, .24), turn(-.30, .40, -.30), (-1.0, -.6, .2))},
            {'R': ((.185, .17, .146), turn(.62, 0, -.08), (.15, 0, 1)),
             'L': ((-.195, .23, .142), turn(.58, 0, .08), (-.15, 0, 1))})
    settle = supine(0.0, 0.0)
    bs, bq, bh, bw, bc, bd = settle[0]
    impact = (((bs[0], bs[1], bs[2] + .030), bq,
               bh @ turn(-.10, 0, 0), bw @ turn(-.07, 0, 0), bc @ turn(.09, 0, 0), bd),
              {'R': ((.33, -.56, .40), turn(-.20, -.45, .50), (1, -.2, .6)),
               'L': ((-.33, -.54, .36), turn(-.22, .45, -.50), (-1, -.2, .6))},
              {'R': ((.18, -.60, .17), turn(1.05, -.10, 0), (.2, 0, 1)),
               'L': ((-.17, -.55, .16), turn(1.00, .12, 0), (-.2, 0, 1))})
    stages = ((0, stand_p), (.14, hit_p), (.34, buckle), (.50, seat), (.62, impact),
              (.78, settle), (1, settle))
    for (a, pa), (b, pb) in zip(stages, stages[1:]):
        if t <= b:
            return mix_pose(pa, pb, smoothstep((t - a) / max(1e-5, b - a)))
    return settle


def pain_hold(t):
    """仰向けで苦しみもがく（ループ）。"""
    e = .5 - .5 * math.cos(TAU * t)
    body, hands, feet = supine(t, .35)
    shift, q, h, w, c, d = body
    body = ((shift[0] - .02 * e, shift[1] + .03 * e, shift[2] + .01 * e), q,
            h @ turn(.04 * e, 0, .10 * e), w, c @ turn(0, .10 * e, 0), d @ turn(.16 * e, .08 * e, 0))
    hands = {
        'R': ((.215 + .05 * e, .80 - .05 * e, .40 + .08 * e), turn(-.10, -.62, .70), (1, -.3, .6)),
        'L': ((-.205 - .05 * e, .82 + .04 * e, .36 + .07 * e), turn(-.16, .60, -.66), (-1, -.3, .6)),
    }
    feet = {
        'R': ((.175, -.70 + .12 * e, .112 + .10 * e), turn(1.42 + .25 * e, -.10, 0), (.2, 0, 1)),
        'L': ((-.16, -.62 - .10 * e, .112 + .04 * e), turn(1.36 + .18 * e, .12, 0), (-.2, 0, 1)),
    }
    return body, hands, feet


def getup(t):
    """① 両肘で上体を起こす → ② 片膝を立てて重心を乗せる → ③ 押し上げて Idle へ。"""
    sup = supine(0.0, 0.0)
    prop = (((0, .16, .103), turn(1.40),
             turn(-.55, 0, 0), turn(-.30, 0, .05), turn(-.20, 0, .05), turn(-.30, .05, -.05)),
            {'R': ((.34, -.38, .21), turn(-.55, -.30, .40), (1, -.4, .4)),
             'L': ((-.34, -.36, .19), turn(-.55, .30, -.40), (-1, -.4, .4))},
            {'R': ((.17, -.55, .140), turn(1.30, 0, -.08), (.2, 0, 1)),
             'L': ((-.17, -.50, .136), turn(1.26, 0, .08), (-.2, 0, 1))})
    kneel = (((0, -.06, -.34), turn(.30),
              turn(-.30, 0, 0), turn(-.20, 0, 0), turn(.10, 0, 0), turn(.16, 0, 0)),
             {'R': ((.26, .26, .55), turn(.60, .10, -.10), (.7, -.4, -.3)),
              'L': ((-.26, .28, .58), turn(.60, -.10, .10), (-.7, -.4, -.3))},
             {'R': ((.15, -.30, .160), turn(-.35, 0, -.10), (.15, 1, .1)),
              'L': ((-.16, .06, .111), turn(.10, 0, .10), (-.15, 1, .1))})
    rise = (((0, -.02, -.16), turn(.10),
             turn(-.20, 0, 0), turn(-.12, 0, 0), turn(-.05, 0, 0), turn(.10, 0, 0)),
            {'R': ((.28, .20, .74), turn(.80, .10, -.20), (.8, -.4, -.3)),
             'L': ((-.28, .18, .72), turn(.70, -.10, .20), (-.8, -.4, -.3))},
            {'R': ((.14, -.10, .111), turn(.06, 0, -.10), (.15, 1, .1)),
             'L': ((-.15, .02, .111), turn(.04, 0, .10), (-.15, 1, .1))})
    stages = ((0, sup), (.26, prop), (.54, kneel), (.80, rise), (1, idle_pose(0.0)))
    for (a, pa), (b, pb) in zip(stages, stages[1:]):
        if t <= b:
            return mix_pose(pa, pb, smoothstep((t - a) / max(1e-5, b - a)))
    return idle_pose(0.0)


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


def write_animation(armature, name, seconds, make_pose):
    count = round(seconds * FPS)
    action = bpy.data.actions.new(name)
    armature.animation_data.action = action
    # Key from frame 0 so the exported clip runs exactly 0..seconds. Starting at
    # frame 1 (the old behaviour) shifted every clip by one frame and left the
    # loop origin on a clamped hold instead of the real first pose.
    for i in range(count + 1):
        apply_pose(armature, i, *make_pose(i / count))
    for channel in action.layers[0].strips[0].channelbag(action.slots[0]).fcurves:
        for point in channel.keyframe_points:
            point.interpolation = 'LINEAR'
    saved = armature.animation_data.nla_tracks.new()
    saved.name = name
    armature.animation_data.action = None
    saved.strips.new(name, 0, action)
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
                          ('GunAim', 1.6), ('GunAimMove', 1.0), ('ZombieWalk', 1.45)):
        write_animation(armature, name, seconds, lambda t, n=name: stand(t, n))
    write_animation(armature, 'HumanAttack', .62, lambda t: attack(t, 'cross', 1, 'human'))
    write_animation(armature, 'ZombieAttack', .78, zombie_attack)
    for name, seconds, make in (('HurtLight', .35, lambda t: hurt(t, False)),
                                ('HurtHeavy', .55, lambda t: hurt(t, True)),
                                ('Knockdown', .75, knockdown),
                                ('PainHold', 1.2, pain_hold),
                                ('Getup', .75, getup)):
        write_animation(armature, name, seconds, make)
    for weapon, moves in SWINGS.items():
        for step, (shape, side, strength) in enumerate(moves):
            write_animation(armature, f'Melee_{weapon}_{step}', .75,
                            lambda t, s=shape, d=side, m=strength, w=weapon:
                            attack(t, s, d, w, m))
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
