"""Build the two static Tier 2 game props in Blender 4.5, without external assets.

Use -- --sheet to also render the turnaround. All dimensions are game-space
art proportions. The dark end faces and hardware are solid decorative shapes;
there are no internal or moving parts.
"""
import json
import math
from pathlib import Path
import random
import struct
import sys

import bpy
from mathutils import Vector

GAME = Path(__file__).resolve().parents[1]
TAU = math.tau


def blender(p):
    # Build in the GunGrip basis (X right, Y up, -Z forward); Blender exports +Y up.
    x, y, z = p
    return Vector((x, -z, y))


PALETTE = {
    'rust': (0x493932, 0x976043), 'iron': (0x323435, 0x706759),
    'steel': (0x595753, 0x9d9080), 'weld': (0x484141, 0x908175),
    'wood': (0x503523, 0xaf845a), 'endgrain': (0x463021, 0x8b6745),
    'tape': (0x525754, 0x9a9e98), 'edge': (0x797b72, 0xa8a89b),
    'soot': (0x181616, 0x322724), 'split': (0x392b22, 0x61432d),
}


def linear(v):
    v /= 255
    return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4


def rgb(hex_color):
    return tuple(linear(hex_color >> shift & 255) for shift in (16, 8, 0))


COLORS = {key: tuple(map(rgb, pair)) for key, pair in PALETTE.items()}


def mix_color(kind, t):
    a, b = COLORS[kind]
    t = max(0, min(1, t))
    return (*(x + (y - x) * t for x, y in zip(a, b)), 1)


def paint_noise(p, scale, salt):
    xyz = [n * scale for n in p]
    ix, iy, iz = (math.floor(n) for n in xyz)
    weights = [n - math.floor(n) for n in xyz]
    weights = [t*t*(3-2*t) for t in weights]
    strengths = [(1-t, t) for t in weights]
    value = 0.0
    for i in (0,1):
        for j in (0,1):
            for k in (0,1):
                h = ((ix+i)*73856093 ^ (iy+j)*19349663 ^ (iz+k)*83492791 ^ salt) & 0xffffffff
                h = ((h ^ (h >> 16)) * 0x45d9f3b) & 0xffffffff
                h = ((h ^ (h >> 16)) * 0x45d9f3b) & 0xffffffff
                sample = (h ^ (h >> 16)) / 0xffffffff
                value += (2*sample-1)*strengths[0][i]*strengths[1][j]*strengths[2][k]
    return value


class Surface:
    def __init__(self, seed):
        self.random = random.Random(seed)
        self.vertices, self.faces, self.colors, self.smooth = [], [], [], []

    def vertex(self, p, kind, t=None):
        p = Vector(p)
        if t is None:
            coarse = paint_noise(p, 71, 7183)
            fine = paint_noise(p, 460, 2411)
            t = .43 + .60 * coarse + .42 * fine + self.random.uniform(-.14, .14)
        self.vertices.append(blender(p))
        self.colors.append(mix_color(kind, t))
        return len(self.vertices) - 1

    def face(self, ids, smooth=False):
        self.faces.append(ids)
        self.smooth.append(smooth)

    def bridge(self, a, b, smooth=False, steps=1):
        for i in range(len(a)):
            j = (i + steps) % len(a)
            self.face((a[i], a[j], b[j], b[i]), smooth)

    def tube(self, path, radii, kind, sides=8, shape=None):
        path = [Vector(p) for p in path]
        fixed_axis = (path[-1] - path[0]).normalized()
        fixed_u = fixed_axis.cross(Vector((0, 1, 0)))
        if fixed_u.length < .1:
            fixed_u = fixed_axis.cross(Vector((1, 0, 0)))
        fixed_u.normalize()
        previous = None
        for i, (p, radius) in enumerate(zip(path, radii)):
            tangent = (path[min(i + 1, len(path) - 1)] - path[max(0, i - 1)]).normalized()
            v = tangent.cross(fixed_u).normalized()
            u = v.cross(tangent).normalized()
            ring = []
            for j in range(sides):
                angle = TAU * j / sides
                scale = radius * (shape(i, j) if shape else 1)
                ring.append(self.vertex(p + scale * (math.cos(angle) * u + math.sin(angle) * v), kind))
            if previous is None:
                self.face(tuple(reversed(ring)))
            else:
                self.bridge(previous, ring, True)
            previous = ring
        assert previous is not None
        self.face(tuple(previous))

    def bar(self, a, b, radius, kind, sides=7):
        self.tube([a, b], [radius, radius], kind, sides)

    def block(self, center, size, kind, bevel=.14):
        x, y, z = center
        w, h, d = (v / 2 for v in size)
        r = min(w, h, d) * bevel
        rim = [(-w + r, -h), (w - r, -h), (w, -h + r), (w, h - r),
               (w - r, h), (-w + r, h), (-w, h - r), (-w, -h + r)]
        rings = [[self.vertex((x + u * scale, y + v * scale, z + t), kind)
                  for u, v in rim] for t, scale in [(-d, .90), (-d+r, 1), (d-r, 1), (d, .90)]]
        self.face(tuple(reversed(rings[0])))
        for a, b in zip(rings, rings[1:]):
            self.bridge(a, b)
        self.face(tuple(rings[-1]))

    def pebble(self, p, size, kind):
        x, y, z = p
        w, h, d = size
        ids = [self.vertex(q, kind) for q in [(x+w,y,z), (x-w,y,z), (x,y+h,z),
                                              (x,y-h,z), (x,y,z+d), (x,y,z-d)]]
        for a, b, c in [(0,2,4),(2,1,4),(1,3,4),(3,0,4),(2,0,5),(1,2,5),(3,1,5),(0,3,5)]:
            self.face((ids[a], ids[b], ids[c]), True)

    def make(self, name, material):
        mesh = bpy.data.meshes.new(f'{name} • painted shell')
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        for face, smooth in zip(mesh.polygons, self.smooth):
            face.use_smooth = smooth
        layer = mesh.color_attributes.new(name='Salvage', type='BYTE_COLOR', domain='POINT')
        layer.data.foreach_set('color', [v for rgba in self.colors for v in rgba])
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj


# Rectangular timber silhouette with corner chips and in-plane grain samples.
RIM = [(-.78,-1), (-.35,-1), (.20,-1), (.74,-1), (1,-.76), (1,-.42),
       (1,-.07), (1,.32), (1,.70), (.72,1), (.19,1), (-.29,1), (-.77,1),
       (-1,.72), (-1,.31), (-1,-.12), (-1,-.47), (-1,-.74)]


def loft(s, top, bottom, sections, kind, roll=0.0, chips=False):
    top, bottom = Vector(top), Vector(bottom)
    axis = (bottom - top).normalized()
    u = Vector((1, 0, 0))
    v = axis.cross(u).normalized()
    prev = None
    for i, (t, w, h) in enumerate(sections):
        p = top.lerp(bottom, t)
        ring = []
        for j, (a, b) in enumerate(RIM):
            jitter = s.random.uniform(-.0013, .0013) if chips else 0
            wave = .5 + .23 * math.sin(j * 6.37 + j*j*.39 + t * 2.2 + roll)
            wave += .19 * math.sin(j * 1.75 + (t * 13 if kind == 'tape' else t * 4) + roll)
            wave += s.random.uniform(-.14, .14)
            rag = axis * (s.random.uniform(-.006, .006) if chips and i in (0, len(sections)-1) else 0)
            ring.append(s.vertex(p + u*(a*w+jitter) + v*(b*h+jitter) + rag, kind, wave))
        if prev is None:
            s.face(tuple(reversed(ring)))
        else:
            s.bridge(prev, ring)
        prev = ring
    assert prev is not None
    s.face(tuple(prev))


def grip(s, wide):
    top, tail = (0, .048, -.019), (0, -.128, .052)
    w, h = wide
    loft(s, top, tail, [(0,w*.79,h*.82), (.15,w*.94,h), (.37,w,h), (.58,w*1.04,h*1.01),
                        (.81,w*1.06,h*1.07), (.97,w*.97,h*.90), (1,w*.84,h*.85)], 'wood', chips=True)
    loft(s, top, tail, [(.51,w*1.10,h*1.08), (.54,w*1.16,h*1.10), (.62,w*1.12,h*1.11),
                        (.67,w*1.18,h*1.12), (.75,w*1.14,h*1.13), (.79,w*1.08,h*1.12)], 'tape', 8)
    s.bar((0,.040,.004), (0,-.123,.077), .008, 'iron')
    for side in (-1, 1):
        rivet(s, side*w, .005, -.011, side)
        rivet(s, side*w*.97, -.104, .046, side)
        for j in range(4):
            z = .024 + .009*j
            s.bar((side*(w+.001), -.083 + j*.002, z),
                  (side*(w+.0007), -.113+s.random.uniform(-.007,.005), z+.010), .0008, 'split', 4)


def rivet(s, x, y, z, side, r=.0037):
    s.tube([(x,y,z),(x+side*r*.75,y,z),(x+side*r,y,z)],
           [r, r, r*.60], 'steel', 7)
    s.bar((x+side*r*1.03,y-r*.44,z-r*.27), (x+side*r*1.03,y+r*.44,z+r*.27), r*.12, 'soot', 4)


def barrel(s, y, front, back, width):
    # Solid faux muzzle: a dark painted disk and a bright raised outer lip.
    steps = max(8, round(abs(front - back) / .027))
    path = [(0, y, back + (front - back) * i / steps * .994) for i in range(steps+1)]
    s.tube(path, [width * (.96 + .04 * math.sin(i * 1.7)) for i in range(steps+1)], 'rust', 16)
    s.tube([(0,y,front+.006),(0,y,front+.0017),(0,y,front)],
           [width*.98,width*1.02,width*.94], 'iron', 16)
    s.tube([(0,y,front+.0007),(0,y,front-.0006)], [width*.73,width*.75], 'soot', 16)
    nail = [(0,y+width*.87,front+.016),(.001,y+width+.012,front+.017),
            (.001,y+width+.019,front+.020),(.003,y+width+.019,front+.024)]
    s.tube(nail, [.0026,.0024,.0025,.0026], 'iron', 6)
    s.bar((.000,y+width+.019,front+.024), (.006,y+width+.019,front+.024), .0031, 'steel')


def bead(s, y, z, rx, ry, start=0, n=16):
    for j in range(n):
        a = start + TAU * j / n
        r = s.random.uniform(.0023,.0042)
        s.pebble((rx*math.cos(a), y + ry*math.sin(a), z+s.random.uniform(-.002,.002)),
                 (r,r*.88,r*1.35), 'weld')


def guard(s, z):
    s.tube([(0,.012,z+.050),(0,-.011,z+.031),(0,-.045,z+.021),(.001,-.059,z+.005),
            (.001,-.059,z-.040),(0,-.050,z-.053),(0,-.021,z-.052),(0,.007,z-.051)],
           [.0033]*8, 'iron', 6)
    s.tube([(0,.015,z-.005),(0,-.011,z+.005),(0,-.030,z+.003),(0,-.044,z-.009)],
           [.0048,.0044,.0034,.0022], 'steel', 6)


def rear_tab(s, y, z):
    s.block((0,y,z), (.035,.006,.023), 'steel')
    for x in (-.015,.015):
        s.block((x,y+.009,z+.003), (.009,.016,.012), 'iron')


def revolver(s):
    y, front = .078, -.304
    barrel(s,y,front,-.116,.022)
    s.block((0,.017,-.052),(.050,.024,.139),'iron')
    s.block((0,.099,-.065),(.049,.010,.115),'iron')
    s.block((0,.057,-.118),(.049,.075,.022),'iron')
    s.block((0,.050,.001),(.046,.079,.023),'iron')
    s.bar((0,.033,-.170),(0,.033,-.112),.006,'iron')
    # Six flutes and six shallow face markings on a single solid decorative drum.
    s.tube([(0,.057,z) for z in (-.111,-.103,-.092,-.038,-.026,-.021)],
           [.027,.032,.033,.033,.031,.028], 'steel', 24,
           lambda i,j: 1 if i in (0,5) else (.83 if j % 4 in (0,1) else 1))
    for j in range(6):
        a = j * TAU/6
        x, cy = math.cos(a)*.021, .057 + math.sin(a)*.020
        s.bar((x,cy,-.111),(x,cy,-.1122),.0044,'soot')
    bead(s,y,-.125,.025,.023)
    s.tube([(0,.054,.006),(0,.075,.023),(0,.093,.034),(0,.097,.046)],
           [.010,.009,.008,.005], 'iron', 7)
    for side in (-1,1):
        pts = [(side*.023+.0045*math.sin(i*TAU/7),.059-i*.00072+.0045*math.cos(i*TAU/7),
                .008+i*.00082) for i in range(36)]
        s.tube(pts,[.00165]*len(pts),'steel',5)
        for py,pz in [(.028,-.119),(.016,-.093),(.044,.014)]:
            rivet(s,side*.026,py,pz,side)
        for i in range(5):
            s.pebble((side*.024,.020+i*.0035,.008+i*.0025),(.003,.003,.004),'weld')
    rear_tab(s,.108,-.028)
    guard(s,-.058)
    grip(s,(.020,.031))
    return (0,y,front-.0006)


def rifle(s):
    y, front = .081, -.755
    barrel(s,y,front,-.097,.024)
    s.block((0,.050,-.100),(.061,.073,.195),'iron')
    s.block((0,.035,-.073),(.066,.042,.164),'steel')
    for z in (-.410,-.205,-.062):
        s.bar((0,y,z-.009),(0,y,z+.009),.0265,'iron',12)
        bead(s,y,z+.009,.026,.024,n=13)
    for side in (-1,1):
        s.block((side*.032,.047,-.111),(.009,.044,.092),'iron')
        for py,pz in [(.034,-.180),(.025,-.133),(.064,-.141),(.036,-.023),(.067,-.018)]:
            rivet(s,side*.035,py,pz,side)
    guard(s,-.058)
    s.block((0,-.034,-.145),(.048,.111,.070),'iron')
    s.block((0,-.092,-.144),(.054,.009,.079),'steel')
    for side in (-1,1):
        for z in (-.166,-.145,-.125):
            s.bar((side*.024,-.083,z),(side*.024,.011,z+.006),.002,'rust',5)
    s.tube([(.023,.069,-.036),(.045,.080,-.021),(.057,.115,-.012),(.060,.132,-.002)],
           [.009,.008,.006,.006], 'steel')
    s.pebble((.060,.134,-.001),(.011,.012,.011),'steel')
    rear_tab(s,.103,-.044)
    loft(s,(0,.025,-.212),(0,.023,-.441),[(0,.025,.019),(.09,.028,.024),(.33,.029,.025),
         (.64,.028,.024),(.88,.026,.023),(1,.023,.021)],'wood',7,True)
    for z in (-.245,-.399):
        for offset in (-.0033,.0020):
            pts = [(.0295*math.cos(j*TAU/12), .026 + .027*math.sin(j*TAU/12),
                    z+offset+j*.00038) for j in range(16)]
            s.tube(pts,[.0023]*len(pts),'iron',5)
        s.pebble((.025,.047,z+.005),(.006,.006,.005),'weld')
    grip(s,(.021,.027))
    stock_start = len(s.vertices)
    start, end = (0,.013,.018), (0,-.051,.348)
    # Separate salvaged boards leave a dark seam along the stock's side.
    for row in (-1, 1):
        a = (0,start[1]+row*.018,start[2])
        b = (0,end[1]+row*.033,end[2]-.008*(row < 0))
        loft(s,a,b,[(0,.018,.014),(.16,.023,.019),(.43,.028,.024),(.70,.031,.030),
                   (.91,.032,.033),(1,.028,.029)],'wood',row*5,True)
        for side in (-1,1):
            s.tube([(side*.025,end[1]+row*.018,.152),(side*.031,end[1]+row*.022,.228),
                    (side*.031,end[1]+row*.026,.333)], [.0012,.0017,.0005], 'split', 4)
    for t in (.39,.79):
        w, h = .030+t*.007, .043+t*.036
        loft(s,start,end,[(t-.045,w*.96,h*.97),(t-.030,w,h),(t,w*.98,h*1.03),
                         (t+.026,w,h*1.05),(t+.042,w*.97,h*1.02)],'tape',t*14)
    loft(s,start,end,[(.910,.033,.065),(.928,.035,.068),(.96,.034,.068),(.98,.032,.064)],'iron',5)
    for side in (-1,1):
        s.block((side*.030,-.054,.276),(.009,.029,.054),'steel')
        for z in (.258,.291):
            rivet(s,side*.035,-.052,z,side)
    # Seat the butt in front of the survivor's shoulder instead of the backpack.
    for v in s.vertices[stock_start:]:
        sweep = max(0, -v.y - .018)
        v.y += sweep * .32
        v.z += sweep * .09
    return (0,y,front-.0006)


def material():
    mat = bpy.data.materials.new('Salvage • painted metal / timber / tape')
    mat.use_nodes = True
    mat.use_backface_culling = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = .77
    bsdf.inputs['Metallic'].default_value = .15
    vc = nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Salvage'
    mat.node_tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def render_sheet(models):
    scene = bpy.context.scene
    for model in models:
        model.hide_render = True
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 20
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1536, 944
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    scene.world.color = (.19,.19,.19)

    def flat(name, color):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        n = m.node_tree.nodes.new('ShaderNodeEmission')
        n.inputs[0].default_value = (*rgb(color), 1)
        m.node_tree.links.new(n.outputs[0], m.node_tree.nodes['Material Output'].inputs['Surface'])
        return m

    def plane(name, x, z, w, h, depth, mat):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x,depth,z), rotation=(math.pi/2,0,0))
        obj = bpy.context.object
        obj.name, obj.scale = name, (w,h,1)
        obj.data.materials.append(mat)

    def label(body, x, z, size, mat):
        font = bpy.data.curves.new(body, 'FONT')
        font.body, font.size, font.space_character = body, size, 1.14
        o = bpy.data.objects.new(body, font)
        bpy.context.collection.objects.link(o)
        o.location = (x,-.65,z)
        o.rotation_euler.x = math.pi/2
        font.materials.append(mat)

    bg, panel = flat('Slate',0x20262a), flat('Card',0x3d4548)
    text, dim, accent = flat('Type',0xe6ddd0), flat('Subtext',0xb3b8b5), flat('Copper',0xd3966a)
    plane('Background',0,0,6,4,.80,bg)
    label('BOUNDARY DISTRICT  /  SALVAGED ARMS',-1.66,.912,.084,text)
    label('VISUAL ASSETS     /     TIER 02',-1.657,.807,.037,accent)
    label('01   PIPE REVOLVER',-1.66,.663,.054,text)
    label('02   PIPE RIFLE',-1.66,-.161,.054,text)
    label('ZR   /   035',1.36,.84,.038,dim)
    views = [((-1,0,.03),'SIDE'),((-1,1,.37),'FRONT  /  45 DEG'),((1,-1,.40),'REAR  /  45 DEG')]
    gallery = Vector((0,-1,0)).to_track_quat('Z','Y')
    for row, model in enumerate(models):
        z = .272-row*.824
        center = sum((Vector(p) for p in model.bound_box), Vector()) / 8
        for col, (view, title) in enumerate(views):
            x = (col-1)*1.125
            plane(title,x,z,1.07,.630,.68,panel)
            plane('Copper dash',x-.475,z-.270,.043,.007,-.65,accent)
            label(title,x-.432,z-.281,.036,dim)
            pose = gallery @ Vector(view).to_track_quat('Z','Y').inverted()
            copy = bpy.data.objects.new(model.name+' '+title,model.data)
            bpy.context.collection.objects.link(copy)
            copy.rotation_mode, copy.rotation_quaternion = 'QUATERNION', pose
            scale = 1.98 if row == 0 else .85
            copy.scale = (scale,)*3
            copy.location = Vector((x,0,z+.047)) - pose @ (center*scale)
    bpy.ops.object.camera_add(location=(0,-6,0),rotation=gallery.to_euler())
    scene.camera = bpy.context.object
    scene.camera.data.type, scene.camera.data.ortho_scale = 'ORTHO', 3.52
    for p, power, size, color in [((-2,-3.5,4),500,4,(1,.83,.68)),
                                  ((2,-2,1),140,3,(.67,.80,1)),
                                  ((.5,.12,2.4),95,2,(1,.93,.83))]:
        bpy.ops.object.light_add(type='AREA',location=p)
        light = bpy.context.object
        light.data.energy, light.data.size, light.data.color = power,size,color
        light.rotation_euler = (-Vector(p)).to_track_quat('-Z','Y').to_euler()
    dest = GAME / 'docs/previews/sol35/pipe_guns_sheet.png'
    dest.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(dest)
    bpy.ops.render.render(write_still=True)


def pack_attributes(path):
    """Keep full position precision; glTF normalized bytes suffice for color and normals."""
    original = path.read_bytes()
    json_length = struct.unpack_from('<I', original, 12)[0]
    doc = json.loads(original[20:20+json_length])
    raw = original[28+json_length:]
    doc['extensionsUsed'] = doc['extensionsRequired'] = ['KHR_mesh_quantization']
    packed = bytearray()
    attributes = {}
    for mesh in doc['meshes']:
        for primitive in mesh['primitives']:
            attributes.update((accessor, name) for name, accessor in primitive['attributes'].items())
    for i, accessor in enumerate(doc['accessors']):
        view = doc['bufferViews'][accessor['bufferView']]
        start = view.get('byteOffset', 0)
        data = raw[start:start+view['byteLength']]
        kind = attributes.get(i)
        if kind in ('NORMAL', 'COLOR_0'):
            assert accessor['type'] == 'VEC3' and accessor['componentType'] == 5126
            normal = kind == 'NORMAL'
            data = b''.join(struct.pack('<bbbB', *(round(max(-1, min(1, v))*127) for v in vec), 0) if normal
                            else struct.pack('<BBBB', *(round(max(0, min(1, v))*255) for v in vec), 255)
                            for vec in struct.iter_unpack('<fff', data))
            view['byteStride'] = 4
            accessor.update(componentType=5120 if normal else 5121, normalized=True)
            if not normal:
                accessor['type'] = 'VEC4'
        packed.extend(b'\x00' * (-len(packed) % 4))
        view.update(byteOffset=len(packed), byteLength=len(data))
        packed.extend(data)
    packed.extend(b'\x00' * (-len(packed) % 4))
    doc['buffers'][0]['byteLength'] = len(packed)
    metadata = json.dumps(doc, separators=(',', ':')).encode()
    metadata += b' ' * (-len(metadata) % 4)
    path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28+len(metadata)+len(packed), len(metadata), b'JSON')
                     + metadata + struct.pack('<I4s', len(packed), b'BIN\x00') + packed)


def main():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    mat = material()
    models = []
    for name, marker, seed, build in [('PipeRevolver','Muzzle_Revolver',35,revolver),
                                       ('PipeRifle','Muzzle_Rifle',350,rifle)]:
        s = Surface(seed)
        tip = build(s)
        obj = s.make(name, mat)
        models.append(obj)
        obj.select_set(True)
        muzzle = bpy.data.objects.new(marker, None)
        bpy.context.collection.objects.link(muzzle)
        muzzle.parent = obj
        muzzle.location = blender(tip)
        muzzle.select_set(True)
    out = GAME / 'assets/models/pipe_guns.glb'
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True,
                              export_yup=True, export_texcoords=False, export_animations=False)
    pack_attributes(out)
    size = out.stat().st_size
    if size > 300_000:
        raise RuntimeError(f'GLB exceeds the 300 KB budget: {size:,} bytes')
    print(f'{out.name}: {size:,} bytes')
    if '--' in sys.argv and '--sheet' in sys.argv[sys.argv.index('--')+1:]:
        render_sheet(models)


if __name__ == '__main__':
    main()
