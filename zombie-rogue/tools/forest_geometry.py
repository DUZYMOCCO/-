"""forest_geometry.py - HQ organic forest set for zombie-rogue (Blender 4.5).

A ground-up redesign of the forest meshes.  Nothing here reuses or subdivides
the previous tube/card geometry: every surface is generated from its own
parametric description, and the branch skeletons that leaves hang from are
derived from the same generator that builds the wood, so cards sit on real
twigs instead of floating.

  TreeCedar_Trunk       16-sided fluted bole, 5 knot collars, 9 dead lower
                        branch stubs, 6 round tapering meandering roots that
                        dive below the -0.35 m ground plane
  TreeCedar_Leaves      layered whorls of draped cards, cambered across and
                        drooping along, plus hanging under-layer sprays
  TreeBroadleaf_Trunk   leaning trunk, 3-stage hierarchy: 3 major limbs ->
                        9 medium limbs -> 27 fine twigs, all twisting
  TreeBroadleaf_Leaves  non-radial little leaf cluster cards with a measured
                        20-30% canopy sky gap
  TreeBirch_Trunk       slender leader, 8 ascending branches, papery curl
                        peels (closed thin shells) and dark knot scars
  TreeBirch_Leaves      light, small leaf clusters on fine drooping twigs
  TreeDead_Trunk        split jagged trunk: two sheared shards, torn bark,
                        broken limbs, short roots
  UnderstoryFern        curved fronds plus curled fiddleheads
  FallenLog             cracked 4 m log, moss cushions, snapped limbs, torn root

build_meshes(bark, leaf) creates the nine objects at identity and returns them
in SPEC order.  Each object is a single mesh with a single material.

UV contract (identical to the atlas builder in build_forest_trees.py):
  bark   four full-height strips along X: 0 cedar, 1 broadleaf, 2 birch, 3 log.
         u stays inside its strip, v runs along the wood and is unclamped, so
         every strip is seamless in both axes.
  leaf   four quadrants: 0 cedar (0,0), 1 broadleaf (.5,0), 2 birch (0,.5),
         3 fern (.5,.5).  Each card samples the centred column of its quadrant:
         the card root is the quadrant's bottom centre, its tip the top centre.
  AuxUV  metric coordinates for detail work (metres along/across on bark,
         along/across in metres on cards).

COLOR_0 ('ForestMasks', FLOAT_COLOR, POINT) = (ambient occlusion, moss, wind).
Leaf cards carry custom spherical outward+up normals.

Conventions: Blender Z up, ground plane at z = -0.35, all sizes in metres.
"""

from __future__ import annotations

import math
import random

import bpy
import bmesh
from mathutils import Matrix, Vector

V = Vector
UP = V((0.0, 0.0, 1.0))
TAU = math.tau
GROUND = -0.35

# ---------------------------------------------------------------------------
# budgets.  Triangle counts follow from these numbers; the probe asserts them.
# ---------------------------------------------------------------------------
CEDAR_CARDS = 145          # 4 x 3 quads -> 24 tris  = 3480
BROAD_CARDS = 145          # 4 x 3 quads -> 24 tris  = 3480
BIRCH_CARDS = 152          # 3 x 3 quads -> 18 tris  = 2736
FERN_FRONDS = 30           # 8 spans -> 16 tris
FERN_CURLS = 8             # 10 spans -> 20 tris

CEDAR_STUBS = 9
CEDAR_ROOTS = 6
CEDAR_COLLARS = (2.10, 4.40, 6.70, 9.10, 11.60)

BROAD_GAP_AZ = 2.42        # centre of the deliberate canopy sky gap (radians)
BROAD_GAP_TARGET = (0.20, 0.30)

CEDAR_H = 15.62
BROAD_H = 10.85
BIRCH_H = 10.40


# ---------------------------------------------------------------------------
# maths helpers
# ---------------------------------------------------------------------------
def _clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else hi if x > hi else x


def _adiff(a, b):
    """Signed angular difference wrapped to [-pi, pi]."""
    return (a - b + math.pi) % TAU - math.pi


def _gauss(d, s):
    return math.exp(-(d / s) ** 2)


def _horiz(a):
    return V((math.cos(a), math.sin(a), 0.0))


def _frames(pts):
    """Parallel-transported frames: (across e, across f, tangent t), e x f = t."""
    n = len(pts)
    tangents = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-9:
            t = V((0.0, 0.0, 1.0))
        tangents.append(t.normalized())
    ref = V((1.0, 0.0, 0.0)) if abs(tangents[0].x) < 0.9 else V((0.0, 1.0, 0.0))
    e = (ref - tangents[0] * ref.dot(tangents[0])).normalized()
    out = []
    for t in tangents:
        e = e - t * e.dot(t)
        if e.length < 1e-7:
            e = t.orthogonal()
        e.normalize()
        out.append((e.copy(), t.cross(e).normalized(), t.copy()))
    return out


def _catmull(p0, p1, p2, p3, n):
    # Interpolate all four authored stations, including the attachment and tip.
    stations = [p0, p1, p2, p3]
    padded = [2*p0-p1, *stations, 2*p3-p2]
    out = []
    for i in range(n):
        u = 3*i/(n-1); j = min(2, int(u)); t = u-j
        a,b,c,d = padded[j:j+4]
        out.append(.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t))
    return out


def _along(pts, t):
    segs = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]
    target = _clamp(t) * sum(segs)
    acc = 0.0
    for i, s in enumerate(segs):
        if acc + s >= target or i == len(segs) - 1:
            f = (target - acc) / max(s, 1e-9)
            return (pts[i].lerp(pts[i + 1], _clamp(f)),
                    (pts[i + 1] - pts[i]).normalized())
        acc += s
    return pts[-1].copy(), (pts[-1] - pts[-2]).normalized()


# ---------------------------------------------------------------------------
# mesh accumulator
# ---------------------------------------------------------------------------
class MeshBuilder:
    """Positions, faces, per-corner UVs and per-vertex masks -> one Blender
    mesh with AtlasUV + AuxUV + ForestMasks."""

    def __init__(self, name, material, leaf=False):
        self.name = name
        self.material = material
        self.leaf = leaf
        self.co = []
        self.col = []
        self.nrm = []
        self.faces = []
        self.fuv = []
        self.faux = []

    def vert(self, p, mask=(0.6, 0.0, 0.0), n=None):
        self.co.append((float(p[0]), float(p[1]), float(p[2])))
        self.col.append((_clamp(mask[0]), _clamp(mask[1]), _clamp(mask[2]), 1.0))
        self.nrm.append(None if n is None else
                        (float(n[0]), float(n[1]), float(n[2])))
        return len(self.co) - 1

    def face(self, ids, uvs, auxs=None):
        self.faces.append(tuple(ids))
        self.fuv.append(tuple(uvs))
        self.faux.append(tuple(auxs) if auxs is not None
                         else tuple((0.0, 0.0) for _ in ids))

    def finish(self, recalc=True):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.co, [], self.faces)
        me.update()
        if recalc:
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            bm.to_mesh(me)
            bm.free()
            me.update()

        lut = {}
        for ids, uvs, auxs in zip(self.faces, self.fuv, self.faux):
            lut[frozenset(ids)] = (ids, uvs, auxs)
        uvflat = []
        auxflat = []
        for poly in me.polygons:
            pv = tuple(me.loops[li].vertex_index for li in poly.loop_indices)
            entry = lut.get(frozenset(pv))
            if entry is None:
                raise RuntimeError('%s: lost face mapping' % self.name)
            ids, uvs, auxs = entry
            for u in _align_corners(ids, uvs, pv):
                uvflat.extend((u[0], u[1]))
            for a in _align_corners(ids, auxs, pv):
                auxflat.extend((a[0], a[1]))

        me.uv_layers.new(name='AtlasUV').data.foreach_set('uv', uvflat)
        me.uv_layers.new(name='AuxUV').data.foreach_set('uv', auxflat)

        ca = me.color_attributes.new(name='ForestMasks', type='FLOAT_COLOR',
                                     domain='POINT')
        ca.data.foreach_set('color', [v for c in self.col for v in c])
        me.color_attributes.active_color = ca

        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        if self.nrm and all(n is not None for n in self.nrm):
            me.normals_split_custom_set_from_vertices(self.nrm)
        me.update()

        obj = bpy.data.objects.new(self.name, me)
        obj.matrix_world = Matrix.Identity(4)
        bpy.context.scene.collection.objects.link(obj)
        me.materials.append(self.material)
        return obj


def _align_corners(ids, vals, pv):
    """Match per-corner data to a polygon whose vertex order recalc may have
    rotated or reversed."""
    n = len(ids)
    if pv == ids:
        return vals
    for rev in (False, True):
        seq = tuple(reversed(ids)) if rev else ids
        seqv = tuple(reversed(vals)) if rev else vals
        for k in range(1, n):
            if tuple(seq[(k + i) % n] for i in range(n)) == pv:
                return tuple(seqv[(k + i) % n] for i in range(n))
    return vals


# ---------------------------------------------------------------------------
# primitives
# ---------------------------------------------------------------------------
def _strip_uv(tile, u, v, margin=0.03):
    return ((tile + margin + (1.0 - 2.0 * margin) * u) / 4.0, v)


def _disc_uv(tile, a, r=0.42):
    return _strip_uv(tile, 0.5 + r * math.cos(a), 0.5 + r * math.sin(a), 0.02)


def add_tube(mb, pts, radii, sides, tile, *, rng, phase=0.0, flute=0.0,
             lobes=8, drift=0.0, irregular=0.0, flatten=1.0, twist=0.0,
             v_scale=2.4, v0=0.0, cap_start=True, cap_end=True,
             jagged_end=0.0, jag_start=0.0, mask=None):
    """Round volumetric tube along a polyline.  Fluting and buttress swell are
    radial, so the cross-section stays a closed round loop - never a fin."""
    pts = [V(p) for p in pts]
    frames = _frames(pts)
    irr = [1.0 + (rng.uniform(-irregular, irregular) if irregular else 0.0)
           for _ in range(sides)]
    rings = []
    dist = 0.0
    last = len(pts) - 1
    for j, p in enumerate(pts):
        if j:
            dist += (pts[j] - pts[j - 1]).length
        e, f, t = frames[j]
        r = radii[j]
        ring = []
        for k in range(sides):
            a = TAU * k / sides + phase + twist * dist
            rr = r * (1.0 + flute * math.cos(lobes * a + drift * dist)) * irr[k]
            q = p + e * (math.cos(a) * rr) + f * (math.sin(a) * rr * flatten)
            if j == last and jagged_end:
                q = q + t * rng.uniform(-jagged_end, jagged_end * 0.35)
            if j == 0 and jag_start:
                q = q - t * rng.uniform(0.0, jag_start)
            ring.append(mb.vert(q, mask(q, a) if mask else (0.55, 0.0, 0.0)))
        rings.append((ring, dist))

    for j in range(len(rings) - 1):
        (ra, da), (rb, db) = rings[j], rings[j + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            u1, u2 = k / sides, (k + 1) / sides
            mb.face((ra[k], ra[k2], rb[k2], rb[k]),
                    (_strip_uv(tile, u1, v0 + da * v_scale),
                     _strip_uv(tile, u2, v0 + da * v_scale),
                     _strip_uv(tile, u2, v0 + db * v_scale),
                     _strip_uv(tile, u1, v0 + db * v_scale)),
                    ((da, u1), (da, u2), (db, u2), (db, u1)))

    if cap_start and radii[0] > 1e-4:
        ring0 = rings[0][0]
        c0 = pts[0] - frames[0][2] * max(radii[0] * 0.12, 0.004)
        ci = mb.vert(c0, mask(c0, 0.0) if mask else (0.45, 0.0, 0.0))
        for k in range(sides):
            k2 = (k + 1) % sides
            a1, a2 = TAU * k / sides, TAU * k2 / sides
            mb.face((ci, ring0[k2], ring0[k]),
                    (_disc_uv(tile, 0.0), _disc_uv(tile, a2), _disc_uv(tile, a1)))

    if cap_end and radii[-1] > 1e-4:
        ring1 = rings[-1][0]
        if jagged_end:
            cen = V((0.0, 0.0, 0.0))
            for i in ring1:
                cen += V(mb.co[i])
            cen = cen / sides - frames[-1][2] * 0.05
        else:
            cen = pts[-1] + frames[-1][2] * max(radii[-1] * 0.10, 0.003)
        ci = mb.vert(cen, mask(cen, 0.0) if mask else (0.45, 0.0, 0.0))
        for k in range(sides):
            k2 = (k + 1) % sides
            a1, a2 = TAU * k / sides, TAU * k2 / sides
            mb.face((ci, ring1[k], ring1[k2]),
                    (_disc_uv(tile, 0.0), _disc_uv(tile, a1), _disc_uv(tile, a2)))


def _sph_normal(p, center, bias=0.9):
    """Spherical outward+up normal: radially out from the crown centre, then
    bent toward +Z so cards read as lit volume rather than flat billboards."""
    d = V(p) - center
    n = d + UP * (bias * d.length + 0.30)
    if n.length < 1e-6:
        return UP.copy()
    n.normalize()
    if n.z < 0.22:
        n.z = 0.22
        n.normalize()
    return n


def add_card(mb, base, along, length, width, tile, center, nu, nv, *,
             side=None, camber=0.35, droop=0.10, twist=0.0, roll=0.0,
             rng=None, uv=(0.06, 0.02, 0.88, 0.96), wind0=0.05, ao_min=0.38,
             tip_jag=0.0, normal_bias=0.9):
    """A foliage card curved on two axes: camber across the width and droop
    along the length.  Winding matches the supplied outward+up normal."""
    rng = rng or random
    along = V(along).normalized()
    if side is None:
        side = UP.cross(along)
    side = V(side) - along * V(side).dot(along)
    if side.length < 1e-5:
        side = along.orthogonal()
    side.normalize()
    if roll:
        side.rotate(Matrix.Rotation(roll, 3, along))
    n0 = along.cross(side).normalized()
    if n0.z < 0.0:
        n0 = -n0

    u0, v0, u1, v1 = uv
    tu = (tile % 2) * 0.5
    tv = (tile // 2) * 0.5
    grid = []
    for i in range(nu + 1):
        u = i / nu
        mid = base + along * (length * u) - n0 * (droop * length * u * u)
        w = width * (0.80 + 0.20 * math.sin(math.pi * min(1.0, 0.05 + u * 0.9)))
        w *= 1.0 - 0.25 * u * u
        sd = side.copy()
        if twist:
            sd.rotate(Matrix.Rotation(twist * u, 3, along))
        row = []
        for j in range(nv + 1):
            tvv = (j / nv) * 2.0 - 1.0
            q = mid + sd * (tvv * w) - n0 * (camber * w * tvv * tvv)
            if tip_jag and i == nu:
                q = (q + along * rng.uniform(-tip_jag, tip_jag)
                     + sd * rng.uniform(-tip_jag, tip_jag) * 0.6)
            ao = (ao_min + 0.50 * _clamp((q - center).length / 2.4 - 0.12)) \
                * (0.80 + 0.20 * u)
            row.append(mb.vert(q, (ao, 0.0, wind0 + (1.0 - wind0) * u ** 1.4),
                               _sph_normal(q, center, normal_bias)))
        grid.append(row)

    for i in range(nu):
        for j in range(nv):
            ta = u0 + (u1 - u0) * (i / nu)
            tb = u0 + (u1 - u0) * ((i + 1) / nu)
            sa = v0 + (v1 - v0) * (j / nv)
            sb = v0 + (v1 - v0) * ((j + 1) / nv)
            mb.face((grid[i][j], grid[i + 1][j],
                     grid[i + 1][j + 1], grid[i][j + 1]),
                    ((tu + 0.5 * sa, tv + 0.5 * ta),
                     (tu + 0.5 * sa, tv + 0.5 * tb),
                     (tu + 0.5 * sb, tv + 0.5 * tb),
                     (tu + 0.5 * sb, tv + 0.5 * ta)),
                    ((i * length / nu, j * width / nv),
                     ((i + 1) * length / nu, j * width / nv),
                     ((i + 1) * length / nu, (j + 1) * width / nv),
                     (i * length / nu, (j + 1) * width / nv)))


def add_ribbon(mb, pts, halfw, tile, center, *, side=None, cup=0.25,
               uv_x=(0.06, 0.94), uv_y=(0.02, 0.96), wind0=0.0, ao_min=0.38):
    """Curved leaf strip: fern fronds and fiddleheads."""
    pts = [V(p) for p in pts]
    n = len(pts)
    frames = _frames(pts)
    rows = []
    dist = 0.0
    for i, p in enumerate(pts):
        if i:
            dist += (pts[i] - pts[i - 1]).length
        e, f, t = frames[i]
        if side is None:
            s = UP.cross(t)
            if s.length < 0.2:
                s = V((1.0, 0.0, 0.0)).cross(t)
        else:
            s = V(side) - t * V(side).dot(t)
        s.normalize()
        nrm = s.cross(t).normalized()
        hw = halfw[i]
        row = []
        for sgn in (-1.0, 1.0):
            q = p + s * (sgn * hw) - nrm * (cup * hw)
            ao = ao_min + 0.45 * _clamp((q - center).length / 2.0 - 0.12)
            row.append(mb.vert(q, (ao, 0.0, wind0 + (1.0 - wind0)
                                   * (i / max(1, n - 1)) ** 1.3),
                               _sph_normal(q, center)))
        rows.append((row, dist))

    tu = (tile % 2) * 0.5
    tv = (tile // 2) * 0.5
    for i in range(n - 1):
        (ra, da), (rb, db) = rows[i], rows[i + 1]
        mb.face((ra[0], ra[1], rb[1], rb[0]),
                ((tu + 0.5 * uv_x[0], tv + 0.5 * uv_y[0]),
                 (tu + 0.5 * uv_x[1], tv + 0.5 * uv_y[0]),
                 (tu + 0.5 * uv_x[1], tv + 0.5 * uv_y[1]),
                 (tu + 0.5 * uv_x[0], tv + 0.5 * uv_y[1])),
                ((da, -1.0), (da, 1.0), (db, 1.0), (db, -1.0)))


def add_peel(mb, pts, halfw, thick, tile, v_scale=2.4):
    """Papery bark peel: a closed 4-sided loft, thin in section, curling off the
    bole.  Lives in a recalc'd mesh, so winding is fixed automatically."""
    pts = [V(p) for p in pts]
    frames = _frames(pts)
    rings = []
    dist = 0.0
    for i, p in enumerate(pts):
        if i:
            dist += (pts[i] - pts[i - 1]).length
        e, f, t = frames[i]
        s = V(e) - t * V(e).dot(t)
        s.normalize()
        n = s.cross(t).normalized()
        hw = halfw[i]
        rings.append(([mb.vert(p - s * hw, (0.62, 0.0, 0.05)),
                       mb.vert(p + s * hw, (0.62, 0.0, 0.05)),
                       mb.vert(p + s * hw + n * thick, (0.44, 0.0, 0.05)),
                       mb.vert(p - s * hw + n * thick, (0.44, 0.0, 0.05))],
                      dist))
    for i in range(len(rings) - 1):
        (ra, da), (rb, db) = rings[i], rings[i + 1]
        for k in range(4):
            k2 = (k + 1) % 4
            mb.face((ra[k], ra[k2], rb[k2], rb[k]),
                    (_strip_uv(tile, 0.08 + 0.08 * k, da * v_scale),
                     _strip_uv(tile, 0.08 + 0.08 * (k + 1), da * v_scale),
                     _strip_uv(tile, 0.08 + 0.08 * (k + 1), db * v_scale),
                     _strip_uv(tile, 0.08 + 0.08 * k, db * v_scale)))
    for row in (rings[0][0], rings[-1][0]):
        mb.face(tuple(row), (_strip_uv(tile, 0.1, 0.0), _strip_uv(tile, 0.2, 0.0),
                             _strip_uv(tile, 0.2, 0.1), _strip_uv(tile, 0.1, 0.1)))


def add_dome(mb, center, rx, ry, rz, sides, bands, tile, *, moss=1.0, ao=0.86):
    """Low moss cushion: a closed half ellipsoid seated on a surface."""
    center = V(center)
    rings = []
    for b in range(bands + 1):
        t = b / bands
        c = math.cos(t * math.pi * 0.5)
        s = math.sin(t * math.pi * 0.5)
        ring = []
        for k in range(sides):
            a = TAU * k / sides
            ring.append(mb.vert(center + V((math.cos(a) * rx * c,
                                            math.sin(a) * ry * c, rz * s)),
                                (ao - 0.10 * t, moss, 0.05)))
        rings.append(ring)
    for b in range(bands):
        for k in range(sides):
            k2 = (k + 1) % sides
            u1, u2 = k / sides, (k + 1) / sides
            mb.face((rings[b][k], rings[b][k2], rings[b + 1][k2], rings[b + 1][k]),
                    (_strip_uv(tile, u1, 0.3 * b), _strip_uv(tile, u2, 0.3 * b),
                     _strip_uv(tile, u2, 0.3 * (b + 1)),
                     _strip_uv(tile, u1, 0.3 * (b + 1))))
    ci = mb.vert(center + V((0.0, 0.0, rz)), (ao - 0.10, moss, 0.05))
    for k in range(sides):
        k2 = (k + 1) % sides
        mb.face((ci, rings[-1][k], rings[-1][k2]),
                (_strip_uv(tile, 0.5, 0.3 * bands),
                 _strip_uv(tile, k / sides, 0.3 * bands),
                 _strip_uv(tile, (k + 1) / sides, 0.3 * bands)))


def _fit_cards(cards, target, rng, o):
    """Trim or extend to an exact card count while keeping the distribution."""
    if len(cards) > target:
        pick = sorted(int(round(i * (len(cards) - 1) / (target - 1)))
                      for i in range(target))
        return [cards[i] for i in pick]
    while len(cards) < target:
        cards.append(o(cards[rng.randrange(len(cards))]))
    return cards


# ---------------------------------------------------------------------------
# cedar
# ---------------------------------------------------------------------------
def _cedar_axis(z):
    return V((0.16 * math.sin(z * 0.33) + 0.05 * math.sin(z * 0.91 + 1.2),
              0.10 * math.sin(z * 0.41 + 0.7), z))


def _cedar_radius(z):
    t = _clamp((z - GROUND) / (CEDAR_H - GROUND))
    return (0.72 * (1.0 - t) ** 0.80 + 0.045) \
        * (1.0 + 0.55 * math.exp(-((z - GROUND) / 0.55) ** 2))


def _cedar_trunk(mat):
    R = random.Random(0xCE6A)
    mb = MeshBuilder('TreeCedar_Trunk', mat)
    sides = 16

    stations = [[GROUND + (CEDAR_H - GROUND) * ((i / 36.0) ** 0.95),
                 1.0, 0.0, 0.0] for i in range(37)]
    for h in CEDAR_COLLARS:
        ka = R.uniform(0.0, TAU)
        for dz, rs, amp in ((-0.26, 1.04, 0.05), (-0.11, 1.13, 0.24),
                            (0.03, 1.15, 0.28), (0.16, 1.03, 0.07)):
            stations.append([h + dz, rs, ka, amp])
    stations.sort(key=lambda s: s[0])
    clean = []
    for s in stations:
        if clean and abs(s[0] - clean[-1][0]) < 0.015:
            if s[3] > clean[-1][3]:
                clean[-1] = s
            continue
        clean.append(s)
    stations = clean

    centers = [_cedar_axis(s[0]) for s in stations]
    frames = _frames(centers)
    irr = [1.0 + R.uniform(-0.014, 0.014) for _ in range(sides)]
    rings = []
    for j, (z, rs, ka, amp) in enumerate(stations):
        c, (e, f, t) = centers[j], frames[j]
        r = _cedar_radius(z) * (1 + .20*(rs-1))
        shade = 0.74 if any(h - 0.30 < z < h - 0.03 for h in CEDAR_COLLARS) else 1.0
        ring = []
        for k in range(sides):
            a = TAU * k / sides + 0.10 * math.sin(z * 0.12)
            fl = 0.045 * math.cos(8.0 * a + 0.30 * math.sin(z * 0.21))
            bl = (0.26 * math.exp(-((z - GROUND) / 0.85) ** 2)
                  * math.cos(5.0 * a + 0.55))
            kb = amp * _gauss(_adiff(a, ka), 0.40)
            rr = r * (fl + bl + kb + irr[k])
            q = c + e * (math.cos(a) * rr) + f * (math.sin(a) * rr * 0.94)
            ring.append(mb.vert(q, ((0.30 + 0.40 * _clamp(z / 5.5)
                                     + 0.07 * math.cos(a * 3.0 + z * 0.4)) * shade,
                                    0.55 * math.exp(-((z + 0.10) / 0.9) ** 2)
                                    + 0.10 * math.exp(-((z - 1.2) / 0.9) ** 2),
                                    0.06 + 0.90 * (max(z, 0.0) / 16.0) ** 1.7)))
        rings.append(ring)

    for j in range(len(rings) - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            u1, u2 = k / sides, (k + 1) / sides
            v1, v2 = stations[j][0] * 0.9, stations[j + 1][0] * 0.9
            mb.face((rings[j][k], rings[j][k2], rings[j + 1][k2], rings[j + 1][k]),
                    (_strip_uv(0, u1, v1), _strip_uv(0, u2, v1),
                     _strip_uv(0, u2, v2), _strip_uv(0, u1, v2)),
                    ((stations[j][0], u1), (stations[j][0], u2),
                     (stations[j + 1][0], u2), (stations[j + 1][0], u1)))

    ci = mb.vert(centers[0], (0.30, 0.6, 0.0))
    for k in range(sides):
        k2 = (k + 1) % sides
        a1, a2 = TAU * k / sides, TAU * k2 / sides
        mb.face((ci, rings[0][k2], rings[0][k]),
                (_disc_uv(0, 0.0), _disc_uv(0, a2), _disc_uv(0, a1)))
    ci = mb.vert(centers[-1] + V((0.0, 0.0, 0.10)), (0.62, 0.0, 0.95))
    for k in range(sides):
        k2 = (k + 1) % sides
        a1, a2 = TAU * k / sides, TAU * k2 / sides
        mb.face((ci, rings[-1][k], rings[-1][k2]),
                (_disc_uv(0, 0.0), _disc_uv(0, a1), _disc_uv(0, a2)))

    # dead lower branch stubs: short, crooked, broken off
    for i in range(CEDAR_STUBS):
        z = 0.95 + i * 0.62 + R.uniform(-0.16, 0.16)
        a = R.uniform(0.0, TAU)
        d = _horiz(a)
        side = UP.cross(d)
        start = _cedar_axis(z) + d * (_cedar_radius(z) * 0.55)
        L = R.uniform(0.55, 1.45) * (1.0 - 0.30 * i / CEDAR_STUBS)
        path = [start, start + d * L * 0.42 - UP * L * 0.10,
                start + d * L * 0.82 - UP * L * 0.34
                + side * R.uniform(-0.10, 0.10),
                start + d * L * 1.04 - UP * L * 0.56]
        add_tube(mb, path, [0.105, 0.075, 0.042, 0.014], 6, 0, rng=R,
                 v_scale=2.2, jagged_end=0.02,
                 mask=lambda q, a: (0.34 + 0.25 * _clamp(q.z / 4.0),
                                    0.25 * _clamp(1.0 - q.z * 0.4), 0.05))

    # six round, tapering, meandering roots diving below the ground plane
    for i in range(CEDAR_ROOTS):
        a = TAU * i / CEDAR_ROOTS + R.uniform(-0.18, 0.18)
        d = _horiz(a)
        side = UP.cross(d)
        pts, radii = [], []
        for s in range(7):
            f = s / 6.0
            wob = math.sin(f * 3.2 + i * 1.7) * 0.17 * f
            pts.append(d * (0.23 + 2.40 * f ** 1.12) - side * wob
                       + UP * (0.95*(1-f)**1.65 + .12*math.sin(f*math.pi*2+i*.35) - .37*f**4))
            radii.append(max(0.018, 0.43 * (1.0 - f) ** 1.22 + 0.028))
        add_tube(mb, pts, radii, 9, 0, rng=R, v_scale=1.8,
                 jagged_end=0.01, jag_start=0.04,
                 mask=lambda q, a: (0.28 + 0.20 * _clamp(q.z + 0.6),
                                    0.55 * _clamp(-q.z / 0.5), 0.02))

    obj = mb.finish(recalc=True)
    obj['bole_sides'] = sides
    obj['collars'] = len(CEDAR_COLLARS)
    obj['stubs'] = CEDAR_STUBS
    obj['roots'] = CEDAR_ROOTS
    obj['height_spec'] = (15.0, 17.0)
    return obj


def _cedar_leaves(mat):
    R = random.Random(0x1EAF)
    mb = MeshBuilder('TreeCedar_Leaves', mat, leaf=True)
    center = V((0.0, 0.0, 9.2))
    cards = []

    levels = (3.9, 4.8, 5.7, 6.6, 7.5, 8.4, 9.3, 10.2, 11.0, 11.8,
              12.6, 13.4, 14.1, 14.7, 15.2, 15.55)
    for i, z in enumerate(levels):
        t = (z - 3.6) / (16.0 - 3.6)
        sil = (2.45 * math.sin(math.pi * (0.08 + 0.90 * t)) ** 0.8
               * (1.0 - 0.18 * t) + 0.18)
        n = max(3, int(round(12.0 * (1.0 - 0.60 * t))))
        for k in range(n):
            a = TAU * k / n + i * 2.38 + R.uniform(-0.18, 0.18)
            d = _horiz(a)
            pitch = R.uniform(0.42, 0.86) * (0.70 if i >= 13 else 1.0)
            along = d * math.cos(pitch) - UP * math.sin(pitch)
            along = (along + UP.cross(d) * R.uniform(-0.30, 0.30)).normalized()
            base = (_cedar_axis(z) + d * (0.18 + 0.34 * R.random())
                    + UP * R.uniform(-0.12, 0.12))
            L = (1.0-t)**.64 * 3.7 * R.uniform(.81,1.13) + .38
            cards.append([base, along, L, L * R.uniform(0.52, 0.72),
                          R.uniform(0.40, 0.55), R.uniform(0.12, 0.22),
                          R.uniform(-0.16, 0.16)])
        if i and i % 2 == 1:
            for k in range(2):
                a = TAU * (k + 0.5) / 2.0 + i * 1.7
                d = _horiz(a)
                base = _cedar_axis(z - 0.25) + d * (0.35 + 0.30 * R.random())
                L = _clamp(sil * 0.52, 0.70, 1.60)
                cards.append([base, (d * 0.35 - UP).normalized(), L, L * 0.60,
                              0.55, 0.05, R.uniform(-0.30, 0.30)])

    for k in range(6):
        a = TAU * k / 6.0 + 0.4
        d = _horiz(a)
        base = _cedar_axis(15.15) + d * (0.10 + 0.15 * R.random())
        L = R.uniform(0.45, 0.95)
        cards.append([base, (d * 0.55 + UP).normalized(), L, L * 0.55,
                      0.35, 0.05, R.uniform(-0.20, 0.20)])

    def _extra(src):
        along = (src[1] + V((R.uniform(-.2, .2), R.uniform(-.2, .2),
                             R.uniform(-.2, .2)))).normalized()
        return [src[0] + _horiz(R.uniform(0, TAU)) * R.uniform(0.05, 0.30)
                + UP * R.uniform(-0.25, 0.25), along,
                src[2] * R.uniform(0.80, 1.10), src[3] * R.uniform(0.80, 1.10),
                src[4], src[5], R.uniform(-0.40, 0.40)]

    cards = _fit_cards(cards, CEDAR_CARDS, R, _extra)
    for base, along, L, W, camber, wind0, roll in cards:
        add_card(mb, base, along, L, W, 0, center, 4, 3, camber=camber,
                 droop=R.uniform(0.10, 0.24), roll=roll, rng=R, wind0=wind0,
                 ao_min=0.36, tip_jag=0.02)

    obj = mb.finish(recalc=False)
    obj['cards'] = len(cards)
    obj['height_spec'] = (15.0, 17.0)
    return obj


# ---------------------------------------------------------------------------
# broadleaf
# ---------------------------------------------------------------------------
def _broad_axis(z):
    t = _clamp(z / BROAD_H)
    return V((0.62 * t ** 1.35 + 0.05 * math.sin(z * 0.5),
              -0.38 * t ** 1.55 + 0.06 * math.sin(z * 0.7 + 2.0), z))


def _broad_radius(z):
    t = _clamp((z - GROUND) / (BROAD_H - GROUND))
    return (0.44 * (1.0 - t) ** 0.72 + 0.085) \
        * (1.0 + 0.42 * math.exp(-((z - GROUND) / 0.55) ** 2))


BROAD_FORK_Z = 3.35


def _broad_skeleton():
    """Pure description of the 3-stage branch tree.  Shared by trunk and leaves
    so every leaf card hangs on a real twig."""
    R = random.Random(0xB20A)
    fork = _broad_axis(BROAD_FORK_Z)
    majors = []
    for i in range(3):
        a = 0.40 + TAU * i / 3.0 + R.uniform(-0.16, 0.16)
        out = _horiz(a)
        side = UP.cross(out)
        tw = R.uniform(-0.70, 0.70)
        majors.append((_catmull(fork - UP * 0.45,
                                fork + out * 1.15 + UP * 1.50 + side * (0.30 * tw),
                                fork + out * (2.60 + 0.25 * tw) + UP * 4.15
                                + side * (0.55 * tw),
                                fork + out * (3.35 + 0.30 * tw) + UP * 6.35
                                + side * (0.65 * tw), 10), a))
    mediums = []
    for pts, a0 in majors:
        for tt, rot, ln in ((0.40, 0.90, 2.25), (0.68, -0.95, 1.95),
                            (0.94, 0.55, 1.65)):
            p, tan = _along(pts, tt)
            d = (tan * 0.35 + _horiz(a0 + rot) + UP * 0.55).normalized()
            side = UP.cross(_horiz(a0 + rot))
            mediums.append((
                _catmull(p,
                         p + d * (0.55 * ln) + side * R.uniform(-0.18, 0.18),
                         p + d * ln + UP * 0.35 + side * R.uniform(-0.28, 0.28),
                         p + d * (1.20 * ln) + UP * 0.75
                         + side * R.uniform(-0.35, 0.35), 7), a0 + rot))
    twigs = []
    for mp, am in mediums:
        for tt in (0.48, 0.78, 1.0):
            p, tan = _along(mp, tt)
            ang = am + R.uniform(-1.15, 1.15)
            d = (tan + _horiz(ang) * 0.75 + UP * 0.35).normalized()
            side = UP.cross(_horiz(ang))
            ln = R.uniform(0.85, 1.35)
            twigs.append((_catmull(p, p + d * (0.50 * ln),
                                   p + d * ln + UP * 0.22
                                   + side * R.uniform(-0.10, 0.10),
                                   p + d * (ln + 0.28) + UP * 0.10, 4),
                          ang, R.uniform(-0.8, 0.8)))
    return fork, majors, mediums, twigs


def _broadleaf_trunk(mat):
    R = random.Random(0xB20A)
    mb = MeshBuilder('TreeBroadleaf_Trunk', mat)
    sides = 12
    fork, majors, mediums, twigs = _broad_skeleton()

    zs = [GROUND + (BROAD_FORK_Z - GROUND) * (i / 29.0) ** 0.92 for i in range(30)]
    centers = [_broad_axis(z) for z in zs]
    frames = _frames(centers)
    irr = [1.0 + R.uniform(-0.02, 0.02) for _ in range(sides)]
    rings = []
    for j, z in enumerate(zs):
        c, (e, f, t) = centers[j], frames[j]
        r = _broad_radius(z)
        ring = []
        for k in range(sides):
            a = (TAU * k / sides + 0.55 * _clamp(z / BROAD_H)
                 + 0.35 * math.sin(z * 0.2))
            rr = r * (1.0 + 0.055 * math.cos(6.0 * a + 0.4 * z)
                      + 0.22 * math.exp(-((z - GROUND) / 0.7) ** 2)
                      * math.cos(4.0 * a + 1.1) + irr[k])
            q = c + e * (math.cos(a) * rr) + f * (math.sin(a) * rr * 0.97)
            ring.append(mb.vert(q, (0.30 + 0.42 * _clamp(z / 3.2)
                                    + 0.06 * math.cos(a * 3.0),
                                    0.45 * math.exp(-((z + 0.05) / 0.8) ** 2),
                                    0.06 + 0.55 * (max(z, 0.0) / BROAD_H) ** 1.6)))
        rings.append(ring)

    for j in range(len(rings) - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            u1, u2 = k / sides, (k + 1) / sides
            v1, v2 = zs[j] * 0.8, zs[j + 1] * 0.8
            mb.face((rings[j][k], rings[j][k2], rings[j + 1][k2], rings[j + 1][k]),
                    (_strip_uv(1, u1, v1), _strip_uv(1, u2, v1),
                     _strip_uv(1, u2, v2), _strip_uv(1, u1, v2)),
                    ((zs[j], u1), (zs[j], u2), (zs[j + 1], u2), (zs[j + 1], u1)))
    ci = mb.vert(centers[0], (0.28, 0.5, 0.0))
    for k in range(sides):
        k2 = (k + 1) % sides
        a1, a2 = TAU * k / sides, TAU * k2 / sides
        mb.face((ci, rings[0][k2], rings[0][k]),
                (_disc_uv(1, 0.0), _disc_uv(1, a2), _disc_uv(1, a1)))

    for pts, a0 in majors:
        r0 = _broad_radius(3.2) * 0.72
        radii = [r0 * (1.0 - 0.86 * (j / 9.0) ** 1.15) + 0.035 for j in range(10)]
        add_tube(mb, pts, radii, 10, 1, rng=R, flute=0.03, lobes=5,
                 v_scale=2.2, irregular=0.012, jagged_end=0.01,
                 mask=lambda q, a: (0.40 + 0.22 * _clamp(q.z / 8.0), 0.0,
                                    0.30 + 0.50 * _clamp(q.z / 10.0)))

    for mp, am in mediums:
        add_tube(mb, mp, [0.085 * (1.0 - 0.82 * (j / 6.0)) + 0.012
                          for j in range(7)], 8, 1, rng=R, v_scale=2.4,
                 irregular=0.01, jagged_end=0.008,
                 mask=lambda q, a: (0.42, 0.0,
                                    0.45 + 0.40 * _clamp(q.z / 10.0)))

    for tp, ang, _roll in twigs:
        radii = [max(0.006, 0.040 * (1.0 - 0.85 * (j / 3.0))) for j in range(4)]
        add_tube(mb, tp, radii, 4, 1, rng=R, v_scale=2.6,
                 mask=lambda q, a: (0.45, 0.0,
                                    0.55 + 0.35 * _clamp(q.z / 10.0)))

    for i in range(5):
        z = R.uniform(0.6, 2.4)
        d = _horiz(R.uniform(0.0, TAU))
        c = _broad_axis(z)
        L = R.uniform(0.35, 0.65)
        add_tube(mb, [c + d * 0.30, c + d * (0.30 + L * 0.5) + UP * 0.12,
                      c + d * (0.30 + L) + UP * 0.28],
                 [0.070, 0.035, 0.010], 6, 1, rng=R, v_scale=2.4,
                 jagged_end=0.01)

    obj = mb.finish(recalc=True)
    obj['major_limbs'] = len(majors)
    obj['medium_limbs'] = len(mediums)
    obj['twigs'] = len(twigs)
    obj['height_spec'] = (10.0, 12.0)
    return obj


def _sky_gap(cards, bins=36):
    """Largest contiguous run of under-populated azimuth bins, as a fraction of
    the full circle.  This is the visible sky gap through the canopy."""
    mass = [0.0] * bins
    for base, _along, _side, L, W, _roll in cards:
        a = math.atan2(base.y, base.x) % TAU
        mass[int(a / TAU * bins) % bins] += L * W
    mean = sum(mass) / bins
    low = [1 if m < 0.30 * mean else 0 for m in mass]
    if all(low):
        return 1.0
    best = cur = 0
    for v in low + low:
        cur = cur + 1 if v else 0
        best = max(best, cur)
    return min(best, bins) / bins


def _broadleaf_leaves(mat):
    mb = MeshBuilder('TreeBroadleaf_Leaves', mat, leaf=True)
    ax = _broad_axis(6.6)
    center = V((ax.x, ax.y, 7.4))
    _fork, _majors, mediums, twigs = _broad_skeleton()

    anchors = []
    for tp, ang, _roll in twigs:
        for tt in (0.45, 1.0):
            p, tan = _along(tp, tt)
            anchors.append((p, tan, math.atan2(p.y, p.x) % TAU))
    for mp, _am in mediums:
        p, tan = _along(mp, 1.0)
        anchors.append((p, tan, math.atan2(p.y, p.x) % TAU))

    def build(hw_gap):
        R = random.Random(0xB1E5)
        cards = []
        healthy = [a for a in anchors
                   if abs(_adiff(a[2], BROAD_GAP_AZ)) > hw_gap]
        for base, tang, _az in healthy:
            for _ in range(3):
                p = base + V((R.uniform(-0.22, 0.22), R.uniform(-0.22, 0.22),
                              R.uniform(-0.18, 0.18)))
                along = (tang + V((R.uniform(-.45, .45), R.uniform(-.45, .45),
                                   R.uniform(-.5, .35)))).normalized()
                s = V((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1)))
                side = s - along * s.dot(along)
                if side.length < 1e-4:
                    side = along.orthogonal()
                side.normalize()
                cards.append([p, along, side, R.uniform(0.50, 0.80),
                              R.uniform(0.48, 0.72), R.uniform(-0.7, 0.7)])
        guard = 0
        while len(cards) < BROAD_CARDS and guard < 4000:
            guard += 1
            base, tang, _az = healthy[R.randrange(len(healthy))]
            p = base + V((R.uniform(-0.40, 0.40), R.uniform(-0.40, 0.40),
                          R.uniform(-0.30, 0.30)))
            along = (tang + V((R.uniform(-.7, .7), R.uniform(-.7, .7),
                               R.uniform(-.7, .5)))).normalized()
            s = V((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1)))
            side = s - along * s.dot(along)
            if side.length < 1e-4:
                side = along.orthogonal()
            side.normalize()
            cards.append([p, along, side, R.uniform(0.36, 0.58),
                          R.uniform(0.34, 0.52), R.uniform(-0.8, 0.8)])
        return cards[:BROAD_CARDS]

    # Widen or narrow the carved gap until the measured sky gap lands in 20-30%.
    best, best_gap = None, -1.0
    for hw_gap in (0.30, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90, 1.00, 1.10):
        cards = build(hw_gap)
        gap = _sky_gap(cards)
        if BROAD_GAP_TARGET[0] <= gap <= BROAD_GAP_TARGET[1]:
            best, best_gap = cards, gap
            break
        if best is None or abs(gap - 0.25) < abs(best_gap - 0.25):
            best, best_gap = cards, gap

    R = random.Random(0xB1E5 + 7)
    for base, along, side, L, W, roll in best:
        add_card(mb, base, along, L*2.10, W*1.85, 1, center, 4, 3, side=side, roll=roll,
                 camber=R.uniform(0.25, 0.50), droop=R.uniform(-0.02, 0.16),
                 rng=R, wind0=0.06, ao_min=0.36, tip_jag=0.02)

    obj = mb.finish(recalc=False)
    obj['cards'] = len(best)
    obj['sky_gap'] = round(_sky_gap(best), 4)
    obj['height_spec'] = (10.0, 12.0)
    return obj


# ---------------------------------------------------------------------------
# birch
# ---------------------------------------------------------------------------
def _birch_axis(z):
    t = _clamp(z / BIRCH_H)
    return V((0.22 * math.sin(z * 0.62) * t + 0.10 * t * t,
              0.16 * math.cos(z * 0.47) * t, z))


def _birch_radius(z):
    t = _clamp((z - GROUND) / BIRCH_H)
    return 0.26 * (1.0 - t) ** 0.85 + 0.035 * t + 0.012


def _birch_skeleton():
    R = random.Random(0xB18C)
    branches = []
    for i in range(8):
        z = 3.55 + i * 0.84 + R.uniform(-0.12, 0.12)
        a = R.uniform(0.0, TAU)
        d = _horiz(a)
        c = _birch_axis(z)
        side = UP.cross(d)
        L = R.uniform(1.25, 2.00) * (1.0 - 0.18 * i / 8.0)
        bp = _catmull(c + d * 0.10,
                      c + d * (0.42 * L) + UP * (0.34 * L)
                      + side * R.uniform(-0.10, 0.10),
                      c + d * (0.78 * L) + UP * (0.62 * L)
                      + side * R.uniform(-0.18, 0.18),
                      c + d * L + UP * (0.78 * L)
                      + side * R.uniform(-0.22, 0.22), 6)
        twigs = []
        for tt in (0.60, 1.0):
            p, tan = _along(bp, tt)
            ang = a + R.uniform(-1.3, 1.3)
            dd = (tan * 0.5 + _horiz(ang) * 0.8 + UP * 0.25).normalized()
            ln = R.uniform(0.55, 0.95)
            twigs.append((_catmull(p, p + dd * (0.55 * ln),
                                   p + dd * ln - UP * 0.12,
                                   p + dd * (ln * 1.15) - UP * 0.22, 4), ang))
        branches.append((bp, twigs))
    return branches


def _birch_trunk(mat):
    R = random.Random(0xB18C)
    mb = MeshBuilder('TreeBirch_Trunk', mat)
    sides = 10
    branches = _birch_skeleton()

    zs = [GROUND + (BIRCH_H - GROUND) * (i / 28.0) ** 0.92 for i in range(29)]
    centers = [_birch_axis(z) for z in zs]
    frames = _frames(centers)
    irr = [1.0 + R.uniform(-0.02, 0.02) for _ in range(sides)]
    rings = []
    for j, z in enumerate(zs):
        c, (e, f, t) = centers[j], frames[j]
        r = _birch_radius(z)
        ring = []
        for k in range(sides):
            a = TAU * k / sides + 0.3 * math.sin(z * 0.5)
            rr = r * (1.0 + 0.05 * math.cos(5.0 * a + 0.25 * z) + irr[k])
            q = c + e * (math.cos(a) * rr) + f * (math.sin(a) * rr)
            ring.append(mb.vert(q, (0.42 + 0.30 * _clamp(z / 3.0)
                                    + 0.05 * math.cos(a * 3.0),
                                    0.30 * math.exp(-((z + 0.05) / 0.7) ** 2),
                                    0.05 + 0.90 * (max(z, 0.0) / BIRCH_H) ** 1.8)))
        rings.append(ring)
    for j in range(len(rings) - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            u1, u2 = k / sides, (k + 1) / sides
            v1, v2 = zs[j] * 1.05, zs[j + 1] * 1.05
            mb.face((rings[j][k], rings[j][k2], rings[j + 1][k2], rings[j + 1][k]),
                    (_strip_uv(2, u1, v1), _strip_uv(2, u2, v1),
                     _strip_uv(2, u2, v2), _strip_uv(2, u1, v2)),
                    ((zs[j], u1), (zs[j], u2), (zs[j + 1], u2), (zs[j + 1], u1)))
    ci = mb.vert(centers[0], (0.40, 0.3, 0.0))
    for k in range(sides):
        k2 = (k + 1) % sides
        a1, a2 = TAU * k / sides, TAU * k2 / sides
        mb.face((ci, rings[0][k2], rings[0][k]),
                (_disc_uv(2, 0.0), _disc_uv(2, a2), _disc_uv(2, a1)))
    ci = mb.vert(centers[-1] + UP * 0.05, (0.62, 0.0, 1.0))
    for k in range(sides):
        k2 = (k + 1) % sides
        a1, a2 = TAU * k / sides, TAU * k2 / sides
        mb.face((ci, rings[-1][k], rings[-1][k2]),
                (_disc_uv(2, 0.0), _disc_uv(2, a1), _disc_uv(2, a2)))

    for bp, twigs in branches:
        add_tube(mb, bp, [0.052 * (1.0 - 0.80 * (j / 5.0)) + 0.008
                          for j in range(6)], 6, 2, rng=R, v_scale=2.6,
                 jagged_end=0.006,
                 mask=lambda q, a: (0.48, 0.0,
                                    0.35 + 0.40 * _clamp(q.z / 10.0)))
        for tp, ang in twigs:
            add_tube(mb, tp, [0.022, 0.014, 0.008, 0.004], 4, 2, rng=R,
                     v_scale=2.8, mask=lambda q, a: (0.50, 0.0, 0.70))

    # papery curl peels: thin closed shells lifting off the bole
    for _ in range(8):
        z = R.uniform(0.50, 4.40)
        a = R.uniform(0.0, TAU)
        r = _birch_radius(z)
        hgt = R.uniform(0.26, 0.52)
        wid = R.uniform(0.16, 0.30)
        pts, hw = [], []
        for j in range(5):
            f = j / 4.0
            ang = a + (f - 0.5) * wid / max(r, 0.05) * 0.9
            gap = 0.010 + 0.070 * f ** 1.6
            pts.append(_birch_axis(z + f * hgt) + _horiz(ang) * (r + gap))
            hw.append(wid * 0.5 * (0.70 + 0.30 * math.sin(math.pi * f)))
        add_peel(mb, pts, hw, 0.008, 2)

    # dark knot scars, slightly proud of the bark
    for _ in range(5):
        z = R.uniform(0.90, 5.60)
        d = _horiz(R.uniform(0.0, TAU))
        c = _birch_axis(z) + d * (_birch_radius(z) - 0.004)
        e = UP.cross(d)
        f = d.cross(e)
        rings2 = []
        for b, rad in ((0.0, 0.085), (0.6, 0.055), (1.0, 0.018)):
            ring = []
            for k in range(8):
                aa = TAU * k / 8
                ring.append(mb.vert(c + e * (math.cos(aa) * rad)
                                    + f * (math.sin(aa) * rad * 1.35)
                                    + d * (0.012 * (1.0 - b)),
                                    (0.16 + 0.30 * b, 0.0, 0.20)))
            rings2.append(ring)
        for b in range(2):
            for k in range(8):
                k2 = (k + 1) % 8
                u1, u2 = k / 8, (k + 1) / 8
                mb.face((rings2[b][k], rings2[b][k2], rings2[b + 1][k2],
                         rings2[b + 1][k]),
                        (_strip_uv(2, u1, 0.2 * b), _strip_uv(2, u2, 0.2 * b),
                         _strip_uv(2, u2, 0.2 * (b + 1)),
                         _strip_uv(2, u1, 0.2 * (b + 1))))
        ci = mb.vert(c + d * 0.016, (0.10, 0.0, 0.20))
        for k in range(8):
            k2 = (k + 1) % 8
            mb.face((ci, rings2[-1][k], rings2[-1][k2]),
                    (_strip_uv(2, 0.5, 0.4), _strip_uv(2, k / 8, 0.4),
                     _strip_uv(2, (k + 1) / 8, 0.4)))

    obj = mb.finish(recalc=True)
    obj['peels'] = 8
    obj['knots'] = 5
    obj['height_spec'] = (10.0, 12.0)
    return obj


def _birch_leaves(mat):
    R = random.Random(0xB1EA)
    mb = MeshBuilder('TreeBirch_Leaves', mat, leaf=True)
    ax = _birch_axis(7.0)
    center = V((ax.x, ax.y, 7.6))
    branches = _birch_skeleton()

    cards = []
    for bp, twigs in branches:
        for tp, ang in twigs:
            for tt in (0.50, 1.0):
                p, tan = _along(tp, tt)
                cards.append([p, tan, None, R.uniform(0.30, 0.50),
                              R.uniform(0.26, 0.42)])

    def _extra(src):
        along = (src[1] + V((R.uniform(-.5, .5), R.uniform(-.5, .5),
                             R.uniform(-.45, .3)))).normalized()
        s = V((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1)))
        side = s - along * s.dot(along)
        if side.length < 1e-4:
            side = along.orthogonal()
        side.normalize()
        return [src[0] + V((R.uniform(-0.22, 0.22), R.uniform(-0.22, 0.22),
                            R.uniform(-0.18, 0.18))), along, side,
                src[3] * R.uniform(0.80, 1.10), src[4] * R.uniform(0.80, 1.10)]

    cards = _fit_cards(cards, BIRCH_CARDS, R, _extra)
    for base, along, side, L, W in cards:
        add_card(mb, base, along, L, W, 2, center, 3, 3, side=side,
                 roll=R.uniform(-0.6, 0.6), camber=R.uniform(0.30, 0.55),
                 droop=R.uniform(0.0, 0.14), rng=R, wind0=0.05, ao_min=0.38,
                 tip_jag=0.015)

    obj = mb.finish(recalc=False)
    obj['cards'] = len(cards)
    obj['height_spec'] = (10.0, 12.0)
    return obj


# ---------------------------------------------------------------------------
# deadwood
# ---------------------------------------------------------------------------
DEAD_SPLIT_Z = 3.75
DEAD_SHARD_H = 4.55


def _dead_axis(z):
    return V((0.10 * math.sin(z * 0.55), 0.09 * math.sin(z * 0.42 + 1.3), z))


def _dead_trunk(mat):
    R = random.Random(0xDEAD)
    mb = MeshBuilder('TreeDead_Trunk', mat)
    sides = 9
    nz = 24

    axis = [_dead_axis(GROUND + (DEAD_SPLIT_Z - GROUND)
                       * (i / (nz - 1.0)) ** 0.9) for i in range(nz)]
    frames = _frames(axis)
    rings = []
    for j in range(nz):
        c, (e, f, t) = axis[j], frames[j]
        t01 = j / (nz - 1.0)
        rr0 = (0.40 * (1.0 - t01) ** 0.7 + 0.17
               + 0.16 * math.exp(-(j / 3.0) ** 2))
        ring = []
        for k in range(sides):
            a = TAU * k / sides + 0.2 * math.sin(j * 0.8)
            rr = rr0 * (1.0 + 0.09 * math.cos(4.0 * a + 0.3 * j)
                        + R.uniform(-0.02, 0.02))
            q = c + e * (math.cos(a) * rr) + f * (math.sin(a) * rr * 0.92)
            ring.append(mb.vert(q, (0.26 + 0.36 * _clamp((q.z + 0.35) / 3.0)
                                    + 0.05 * math.cos(a * 4.0),
                                    0.30 * _clamp(1.0 - q.z * 0.5),
                                    0.05 + 0.35 * _clamp(q.z / 8.0))))
        rings.append(ring)
    for j in range(nz - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            u1, u2 = k / sides, (k + 1) / sides
            v1, v2 = axis[j].z * 0.95, axis[j + 1].z * 0.95
            mb.face((rings[j][k], rings[j][k2], rings[j + 1][k2], rings[j + 1][k]),
                    (_strip_uv(0, u1, v1), _strip_uv(0, u2, v1),
                     _strip_uv(0, u2, v2), _strip_uv(0, u1, v2)))
    ci = mb.vert(axis[0], (0.24, 0.5, 0.0))
    for k in range(sides):
        k2 = (k + 1) % sides
        a1, a2 = TAU * k / sides, TAU * k2 / sides
        mb.face((ci, rings[0][k2], rings[0][k]),
                (_disc_uv(0, 0.0), _disc_uv(0, a2), _disc_uv(0, a1)))

    # the split: two sheared shards climbing away from the break
    top = axis[-1]
    shards = []
    for sh in range(2):
        d = _horiz(0.5 + sh * 2.6)
        side = UP.cross(d)
        p = top + d * (0.12 if sh == 0 else 0.16) - UP * 0.22
        pts = [p]
        for j in range(1, 9):
            f = j / 8.0
            pts.append(p + d * (0.55 * f + 0.16 * math.sin(f * 4.0 + sh))
                       + UP * (DEAD_SHARD_H * f - 0.35 * f * f)
                       + side * (0.22 * math.sin(f * 5.0 + sh * 2.0)))
        add_tube(mb, pts, [0.30 * (1.0 - 0.92 * (j / 8.0)) + 0.02
                           for j in range(9)], 8, 0, rng=R, jagged_end=0.09,
                 cap_start=False, cap_end=True, v_scale=2.2,
                 mask=lambda q, a: (0.30 + 0.25 * _clamp(q.z / 6.0), 0.0,
                                    0.15 + 0.40 * _clamp(q.z / 8.0)))
        shards.append(pts)

    for i in range(11):
        b = shards[i % 2][2 + (i % 6)]
        d = _horiz(R.uniform(0.0, TAU))
        side = UP.cross(d)
        L = R.uniform(1.0, 1.9)
        drop = R.uniform(0.25, 0.75)
        add_tube(mb, [b, b + d * (L * 0.45) - UP * (drop * 0.4),
                      b + d * (L * 0.8) + side * R.uniform(-0.2, 0.2)
                      - UP * (drop * 0.8),
                      b + d * L + side * R.uniform(-0.25, 0.25)
                      - UP * (drop * 1.2)],
                 [0.11, 0.075, 0.040, 0.014], 6, 0, rng=R, jagged_end=0.03,
                 v_scale=2.3,
                 mask=lambda q, a: (0.30, 0.0, 0.20 + 0.30 * _clamp(q.z / 8.0)))
        if i % 2 == 0:
            q1 = b + d * (L * 0.5) + side * 0.05
            tdir = (d * 0.4 - UP * 0.9 + side * R.uniform(-0.5, 0.5)).normalized()
            add_tube(mb, [q1, q1 + tdir * 0.55, q1 + tdir * 1.0 - UP * 0.1,
                          q1 + tdir * 1.25 - UP * 0.2],
                     [0.045, 0.028, 0.012, 0.004], 4, 0, rng=R,
                     jagged_end=0.02, v_scale=2.5)

    # torn bark strips peeling off near the break
    for _ in range(5):
        z = R.uniform(2.2, 3.6)
        a = R.uniform(0.0, TAU)
        c = _dead_axis(z)
        pts = [c + _horiz(a + f * 0.35) * (0.34 + 0.03 * f) + UP * (f * 0.42)
               for f in (0.0, 0.33, 0.66, 1.0)]
        add_peel(mb, pts, [0.07, 0.06, 0.04, 0.02], 0.010, 0, v_scale=2.2)

    for i in range(3):
        d = _horiz(TAU * i / 3.0 + 0.6)
        add_tube(mb, [V((0.0, 0.0, 0.25)), d * 0.45 + UP * 0.05,
                      d * 0.95 - UP * 0.28, d * 1.35 - UP * 0.58],
                 [0.20, 0.14, 0.08, 0.03], 7, 0, rng=R, jagged_end=0.01,
                 v_scale=2.0,
                 mask=lambda q, a: (0.24, 0.60 * _clamp(-q.z), 0.0))

    obj = mb.finish(recalc=True)
    obj['shards'] = 2
    obj['limbs'] = 11
    obj['height_spec'] = (7.0, 9.0)
    return obj


# ---------------------------------------------------------------------------
# understory fern
# ---------------------------------------------------------------------------
def _fern(mat):
    R = random.Random(0xFE27)
    mb = MeshBuilder('UnderstoryFern', mat, leaf=True)
    center = V((0.0, 0.0, 0.25))
    for i in range(FERN_FRONDS):
        a = TAU * i / FERN_FRONDS * 1.618 + R.uniform(-0.10, 0.10)
        d = _horiz(a)
        side = UP.cross(d)
        h = R.uniform(0.88, 1.06)
        reach = R.uniform(0.72, 1.00)
        pts = _catmull(V((0.0, 0.0, 0.02)),
                       d * (reach * 0.28) + UP * (h * 0.62)
                       + side * R.uniform(-0.06, 0.06),
                       d * (reach * 0.78) + UP * (h * 0.98)
                       + side * R.uniform(-0.08, 0.08),
                       d * (reach * 1.02) + UP * (h * 0.45)
                       + side * R.uniform(-0.10, 0.10), 9)
        hw = [0.02 + 0.145 * math.sin(math.pi * (0.08 + 0.86 * (j / 8.0))) ** 0.7
              * (1.0 - 0.45 * (j / 8.0) ** 3) for j in range(9)]
        add_ribbon(mb, pts, hw, 3, center, cup=0.35)

    for i in range(FERN_CURLS):
        d = _horiz(TAU * i / FERN_CURLS + 0.3)
        side = UP.cross(d)
        pts, hw = [], []
        for j in range(11):
            f = j / 10.0
            ang = f * 2.1 * math.pi
            rad = 0.16 * math.exp(-2.2 * f)
            pts.append(d * (0.10 + rad * math.sin(ang))
                       + UP * (0.28 + rad * (1.0 - math.cos(ang)) + 0.34 * f))
            hw.append(0.045 * (1.0 - 0.75 * f) + 0.004)
        add_ribbon(mb, pts, hw, 3, center, side=side, cup=0.2)

    obj = mb.finish(recalc=False)
    obj['fronds'] = FERN_FRONDS
    obj['height_spec'] = (0.9, 1.2)
    return obj


# ---------------------------------------------------------------------------
# fallen log
# ---------------------------------------------------------------------------
def _fallen_log(mat):
    R = random.Random(0x1065)
    mb = MeshBuilder('FallenLog', mat)
    sides = 12
    n = 21
    pts, radii = [], []
    for i in range(n):
        f = i / (n - 1.0)
        pts.append(V((-2.0 + 4.0 * f, 0.16 * math.sin(f * 2.4) - 0.04,
                      0.40 + 0.05 * math.sin(f * 3.1) - 0.02 * f)))
        radii.append(0.36 + 0.05 * math.sin(f * 4.0 + 0.8) - 0.02 * f)
    frames = _frames(pts)
    irr = [1.0 + R.uniform(-0.03, 0.03) for _ in range(sides)]
    rings = []
    for j, p in enumerate(pts):
        e, f, t = frames[j]
        ring = []
        for k in range(sides):
            a = TAU * k / sides
            rr = radii[j] * (1.0 + 0.045 * math.cos(6.0 * a + 0.5 * j)
                             + 0.02 * math.cos(13.0 * a) + irr[k])
            q = p + e * (math.cos(a) * rr) + f * (math.sin(a) * rr * 0.90)
            crack = 0.78 if abs(math.sin(3.0 * a)) < 0.12 else 1.0
            ring.append(mb.vert(q, ((0.26 + 0.34 * _clamp(
                (a - math.pi / 2.0) ** 2 * 0.2) + 0.08 * math.cos(a * 2.0)) * crack,
                0.55 * _clamp((q.z - 0.28) / 0.25) * (0.6 + 0.4 * math.cos(a)),
                0.05)))
        rings.append(ring)
    for j in range(n - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            u1, u2 = k / sides, (k + 1) / sides
            d1, d2 = 0.35 * j, 0.35 * (j + 1)
            mb.face((rings[j][k], rings[j][k2], rings[j + 1][k2], rings[j + 1][k]),
                    (_strip_uv(3, u1, d1), _strip_uv(3, u2, d1),
                     _strip_uv(3, u2, d2), _strip_uv(3, u1, d2)),
                    ((d1, u1), (d1, u2), (d2, u2), (d2, u1)))

    for end, sgn in ((0, -1.0), (n - 1, 1.0)):
        ring = rings[end]
        t = frames[end][2] * sgn
        for k in range(sides):
            q = V(mb.co[ring[k]]) + t * R.uniform(-0.10, 0.02)
            mb.co[ring[k]] = (q.x, q.y, q.z)
        ci = mb.vert(pts[end] + t * 0.03, (0.18, 0.2, 0.05))
        for k in range(sides):
            k2 = (k + 1) % sides
            a1, a2 = TAU * k / sides, TAU * k2 / sides
            mb.face((ci, ring[k], ring[k2]) if end else (ci, ring[k2], ring[k]),
                    (_disc_uv(3, 0.0), _disc_uv(3, a1), _disc_uv(3, a2)))

    for f, ang, sc in ((0.18, 0.5, 1.0), (0.46, -0.7, 0.8), (0.76, 0.9, 1.15)):
        j = int(f * (n - 1))
        base = pts[j] + UP * (radii[j] * 0.82) + _horiz(ang) * 0.06
        add_dome(mb, base, 0.24 * sc, 0.19 * sc, 0.13 * sc, 8, 2, 3,
                 moss=1.0, ao=0.92)

    for j in (3, 9, 16):
        p = pts[j]
        d = (UP * 0.6 + V((R.uniform(-1, 1), R.uniform(-1, 1), 0.0))
             * 0.5).normalized()
        L = R.uniform(0.35, 0.62)
        add_tube(mb, [p, p + d * (L * 0.55), p + d * L - UP * 0.05,
                      p + d * (L * 1.15) - UP * 0.12],
                 [0.085, 0.060, 0.035, 0.012], 6, 3, rng=R, jagged_end=0.02,
                 v_scale=2.5, mask=lambda q, a: (0.30, 0.50, 0.05))

    for i in range(2):
        d = _horiz(-0.4 + i * 1.1)
        base = pts[0] - UP * 0.02
        add_tube(mb, [base, base + d * 0.35 - UP * 0.10,
                      base + d * 0.70 - UP * 0.26, base + d * 1.02 - UP * 0.42],
                 [0.14, 0.10, 0.06, 0.022], 6, 3, rng=R, jagged_end=0.02,
                 v_scale=2.2, mask=lambda q, a: (0.24, 0.40, 0.0))

    obj = mb.finish(recalc=True)
    obj['log_length'] = 4.0
    obj['moss'] = 3
    return obj


# ---------------------------------------------------------------------------
# entry point
# ---------------------------------------------------------------------------
SPEC = {
    'TreeCedar_Trunk': (2000, 3200),
    'TreeCedar_Leaves': (2200, 3500),
    'TreeBroadleaf_Trunk': (2200, 3500),
    'TreeBroadleaf_Leaves': (2200, 3500),
    'TreeBirch_Trunk': (1400, 2200),
    'TreeBirch_Leaves': (1800, 2800),
    'TreeDead_Trunk': (1400, 2200),
    'UnderstoryFern': (400, 700),
    'FallenLog': (600, 900),
}


def build_meshes(bark, leaf):
    """Create all nine forest objects at identity; return them in SPEC order."""
    objs = [
        _cedar_trunk(bark), _cedar_leaves(leaf),
        _broadleaf_trunk(bark), _broadleaf_leaves(leaf),
        _birch_trunk(bark), _birch_leaves(leaf),
        _dead_trunk(bark), _fern(leaf), _fallen_log(bark),
    ]
    for obj in objs:
        vs = obj.data.vertices
        if obj.name.endswith('_Trunk'):
            depth = -min(v.co.z for v in vs)
            for v in vs:
                if v.co.z < 0: v.co.z *= .35 / depth
        if obj.name.startswith('TreeBroadleaf'):
            for v in vs:
                if v.co.z > 0: v.co.z *= .835
        if obj.name == 'FallenLog':
            sx = 4 / (max(v.co.x for v in vs)-min(v.co.x for v in vs))
            for v in vs: v.co.x *= sx
        obj.matrix_world = Matrix.Identity(4)
        obj['tri_range'] = SPEC[obj.name]
    return objs


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_meshes(bpy.data.materials.new('bark'), bpy.data.materials.new('leaf'))
