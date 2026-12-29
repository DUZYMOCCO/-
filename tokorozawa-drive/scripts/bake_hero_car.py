"""Offline BOB 1.3.3 bake for the hero JDM GT sport coupe (tokorozawa-drive v1.3.0).

Run from D:\\Konbini_Astra_430\\tokorozawa-drive:
  python -B -X utf8 scripts/bake_hero_car.py

Outputs:
  assets/models/hero_car_bob.glb
  docs/review/car/hero_car_bob_preview.png
"""
from pathlib import Path
import json
import struct
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BOB = Path(r'D:\Apps\BOB-1.3.3\bob.exe')
OUT_GLB = ROOT / 'assets' / 'models' / 'hero_car_bob.glb'
OUT_PNG = ROOT / 'docs' / 'review' / 'car' / 'hero_car_bob_preview.png'

# Coordinate convention:
#   BOB is Z-up. On glTF export, (x, y, z) -> Three.js (x, z, -y).
#   We want Three.js +Z = front bonnet, -Z = rear trunk/tail, Y = 0 ground.
#   So in BOB .pipe space:
#     y = -2.13 is FRONT nose, y = +2.13 is REAR bumper.
#     x = -0.92..+0.92 (1.84m wide, matches sedan.w = 0.92).
#     z = 0.00..1.30 (ground at z = 0).

PIPE = r"""
# ---- JDM GT Sport Coupe (BOB 1.3.3, refined v2) ----
# y < 0: FRONT (+Z in Three.js), y > 0: REAR (-Z in Three.js), z >= 0: UP

def make_arch(xs, ya, r=0.388, zc=0.335) = cyl(r, 0.62, axis=x, segs=24) | move(xs * 0.78, ya, zc)

def bs(yp, hw, z0, zl, zb, zd, fl=0.0) = [(-hw*0.91, yp, z0), (hw*0.91, yp, z0), (hw+fl, yp, zl), (hw*0.95+fl*0.5, yp, zb), (hw*0.80, yp, zd), (-hw*0.80, yp, zd), (-hw*0.95-fl*0.5, yp, zb), (-hw-fl, yp, zl)]

_hull_pts = [
  bs(-2.12, 0.68, 0.16, 0.34, 0.54, 0.59, 0.00),
  bs(-1.93, 0.83, 0.15, 0.38, 0.63, 0.68, 0.02),
  bs(-1.58, 0.88, 0.15, 0.42, 0.72, 0.77, 0.04),
  bs(-1.28, 0.89, 0.15, 0.44, 0.76, 0.81, 0.05),
  bs(-0.88, 0.88, 0.15, 0.44, 0.78, 0.84, 0.02),
  bs(-0.35, 0.87, 0.15, 0.45, 0.82, 0.87, 0.00),
  bs( 0.45, 0.88, 0.15, 0.46, 0.85, 0.90, 0.02),
  bs( 1.00, 0.90, 0.15, 0.48, 0.88, 0.93, 0.05),
  bs( 1.28, 0.90, 0.15, 0.48, 0.89, 0.94, 0.06),
  bs( 1.72, 0.87, 0.16, 0.46, 0.87, 0.91, 0.03),
  bs( 2.02, 0.82, 0.18, 0.44, 0.82, 0.86, 0.00),
  bs( 2.12, 0.76, 0.20, 0.42, 0.77, 0.82, 0.00),
]
_lower_body = loft(_hull_pts, closed=false)

# Smooth sculpted fastback roof (curved down seamlessly into rear deck)
def cs(yp, wb, wt, zb, zt) = [(-wb, yp, zb), (wb, yp, zb), (wt, yp, zt), (-wt, yp, zt)]

_roof_cap_pts = [
  cs(-0.44, 0.61, 0.54, 1.21, 1.265),
  cs(-0.08, 0.63, 0.56, 1.255, 1.31),
  cs( 0.34, 0.62, 0.55, 1.245, 1.30),
  cs( 0.72, 0.59, 0.52, 1.185, 1.23),
]
_roof_cap = loft(_roof_cap_pts, closed=false)

# Sculpted A-pillars and sleek sloping C-pillars (no boxy step!)
def p_box(sx, y0, z0, x0, y1, z1, x1, w=0.065, h=0.042) = hull(box(w, 0.08, h) | move(sx*x0, y0, z0), box(w, 0.09, h) | move(sx*x1, y1, z1))
_pillars = join(
  tube([( 0.73, -0.88, 0.81), ( 0.65, -0.62, 1.05), ( 0.58, -0.40, 1.245)], [0.040, 0.036, 0.034], segs=8),
  tube([(-0.73, -0.88, 0.81), (-0.65, -0.62, 1.05), (-0.58, -0.40, 1.245)], [0.040, 0.036, 0.034], segs=8),
  tube([( 0.58,  0.58, 1.225), ( 0.66,  0.96, 1.07), ( 0.73,  1.40, 0.90)], [0.052, 0.058, 0.062], segs=8),
  tube([(-0.58,  0.58, 1.225), (-0.66,  0.96, 1.07), (-0.73,  1.40, 0.90)], [0.052, 0.058, 0.062], segs=8),
)

# Subtle sculpted ducktail lip flush with trunk edge
_ducktail = box(1.48, 0.16, 0.065) | bevel(all, 0.018, segs=2) | rot(10, 0, 0) | move(0, 2.04, 0.84)

# Aero side mirrors
_mir_l = (box(0.18, 0.11, 0.082) | bevel(all, 0.022, segs=2) | move(-0.92, -0.58, 0.90)) + (box(0.12, 0.055, 0.036) | move(-0.81, -0.58, 0.865))
_mir_r = (box(0.18, 0.11, 0.082) | bevel(all, 0.022, segs=2) | move( 0.92, -0.58, 0.90)) + (box(0.12, 0.055, 0.036) | move( 0.81, -0.58, 0.865))

# Cut wheel arches cleanly from the main body shell
_arches = join(
  make_arch( 1, -1.28, 0.39, 0.335),
  make_arch(-1, -1.28, 0.39, 0.335),
  make_arch( 1,  1.28, 0.395, 0.335),
  make_arch(-1,  1.28, 0.395, 0.335),
)

_body_raw = _lower_body | cut(_arches)
body = join(_body_raw, _roof_cap, _pillars, _ducktail, _mir_l, _mir_r) | smooth(angle=45) | mat("Body", color="#f4f7fb", metallic=0.52, roughness=0.20, clearcoat=1.0)

# ---- Glass canopy shell (wraparound flush dark tinted glazing) ----
_glass_pts = [
  cs(-0.90, 0.72, 0.69, 0.82, 0.845),
  cs(-0.42, 0.69, 0.56, 0.85, 1.24),
  cs( 0.00, 0.70, 0.57, 0.87, 1.28),
  cs( 0.44, 0.70, 0.55, 0.89, 1.26),
  cs( 0.82, 0.68, 0.52, 0.90, 1.16),
  cs( 1.22, 0.66, 0.54, 0.91, 1.00),
  cs( 1.48, 0.63, 0.56, 0.89, 0.92),
]
glass = loft(_glass_pts, closed=false) | smooth(angle=48) | mat("Glass", color="#0b1624", metallic=0.15, roughness=0.05, clearcoat=1.0)

# ---- Dark aero trim: front lip, side skirts, rear diffuser + fins, GT wing, INNER arch backing ----
_wing_blade = extrude2d([(-0.82, -0.105), (0.82, -0.105), (0.85, 0.105), (-0.85, 0.105)], z0=-0.015, z1=0.017) | rot(-5, 0, 0) | move(0, 1.98, 1.055)
_wing_endplate_l = box(0.020, 0.24, 0.105) | bevel(all, 0.004, segs=1) | move(-0.84, 1.98, 1.055)
_wing_endplate_r = box(0.020, 0.24, 0.105) | bevel(all, 0.004, segs=1) | move( 0.84, 1.98, 1.055)
_wing_stay_l = box(0.032, 0.13, 0.22) | rot(14, 0, 0) | move(-0.44, 1.93, 0.945)
_wing_stay_r = box(0.032, 0.13, 0.22) | rot(14, 0, 0) | move( 0.44, 1.93, 0.945)
_front_lip = box(1.62, 0.24, 0.052) | bevel(all, 0.014, segs=1) | move(0, -2.06, 0.145)
_front_grille = box(1.06, 0.10, 0.20) | bevel(all, 0.02, segs=1) | move(0, -2.09, 0.30)
_skirt_l = box(0.22, 1.80, 0.085) | bevel(all, 0.014, segs=1) | move(-0.81, 0.0, 0.165)
_skirt_r = box(0.22, 1.80, 0.085) | bevel(all, 0.014, segs=1) | move( 0.81, 0.0, 0.165)
_rear_diff = box(1.50, 0.16, 0.19) | bevel(all, 0.02, segs=1) | move(0, 2.08, 0.24)
_diff_fins = join([box(0.024, 0.13, 0.145) | rot(10, 0, 0) | move(fx, 2.12, 0.215) for fx in [-0.36, -0.12, 0.12, 0.36]])
_tl_bezel = box(1.54, 0.06, 0.145) | bevel(all, 0.012, segs=1) | move(0, 2.095, 0.715)
_plate_bezel_r = box(0.46, 0.05, 0.21) | move(0, 2.105, 0.54)
# Inner wheel-well dark wall strictly INSIDE x=±0.62 and above z=0.16 so wheels are 100% open!
_inner_wells = join(
  box(0.06, 0.72, 0.46) | move( 0.61, -1.28, 0.42),
  box(0.06, 0.72, 0.46) | move(-0.61, -1.28, 0.42),
  box(0.06, 0.72, 0.46) | move( 0.61,  1.28, 0.42),
  box(0.06, 0.72, 0.46) | move(-0.61,  1.28, 0.42),
)
trim = join(_front_lip, _front_grille, _skirt_l, _skirt_r, _rear_diff, _diff_fins, _tl_bezel, _plate_bezel_r, _inner_wells, _wing_blade, _wing_endplate_l, _wing_endplate_r, _wing_stay_l, _wing_stay_r) | smooth(angle=32) | mat("Trim", color="#1a1f27", metallic=0.35, roughness=0.44)

# ---- Rear full-width LED lightbar + twin recessed sport lamps ----
_tl_bar = box(1.42, 0.036, 0.036) | move(0, 2.122, 0.715)
_tl_l_out = box(0.28, 0.044, 0.095) | bevel(all, 0.012, segs=1) | move(-0.58, 2.118, 0.715)
_tl_r_out = box(0.28, 0.044, 0.095) | bevel(all, 0.012, segs=1) | move( 0.58, 2.118, 0.715)
_tl_l_wrap = box(0.06, 0.14, 0.082) | move(-0.75, 2.045, 0.715)
_tl_r_wrap = box(0.06, 0.14, 0.082) | move( 0.75, 2.045, 0.715)
tail_lights = join(_tl_bar, _tl_l_out, _tl_r_out, _tl_l_wrap, _tl_r_wrap) | mat("TailLights", color="#7f1d1d", emissive="#ff1e2d", emission=2.2, roughness=0.14)

# ---- Front sharp LED headlights ----
_hl_l = box(0.32, 0.14, 0.078) | rot(0, 8, 10) | bevel(all, 0.015, segs=1) | move(-0.60, -2.01, 0.56)
_hl_r = box(0.32, 0.14, 0.078) | rot(0, -8, -10) | bevel(all, 0.015, segs=1) | move( 0.60, -2.01, 0.56)
head_lights = join(_hl_l, _hl_r) | mat("HeadLights", color="#fffbeb", emissive="#fff6d6", emission=2.0, roughness=0.12)

# ---- Quad sport exhaust tips + rear emblem strip ----
def ex_tip(xp) = pipe(0.052, 0.041, 0.18, segs=16) | rot(90, 0, 0) | move(xp, 2.14, 0.215)

_emblem = box(0.24, 0.025, 0.022) | move(0, 2.126, 0.805)
alloy = join(ex_tip(-0.58), ex_tip(-0.46), ex_tip(0.46), ex_tip(0.58), _emblem) | smooth(angle=45) | mat("Alloy", color="#dce4ee", metallic=0.90, roughness=0.22)

# ---- Japanese license plates (rear & front) ----
_plate_r = box(0.34, 0.024, 0.17) | move(0, 2.128, 0.54)
_plate_f = box(0.34, 0.024, 0.17) | move(0, -2.125, 0.34)
plate = join(_plate_r, _plate_f) | mat("Plate", color="#f8fafc", metallic=0.1, roughness=0.45)

# ---- Wheel template centered at origin (axle along X, tire radius 0.332m, width 0.244m) ----
_tire_prof = [(0.225, -0.105), (0.285, -0.122), (0.320, -0.114), (0.332, -0.088), (0.332, 0.088), (0.320, 0.114), (0.285, 0.122), (0.225, 0.105), (0.225, -0.105)]
wheel_tire = revolve(_tire_prof, segs=24) | rot(0, 90, 0) | smooth(angle=42) | mat("Tire", color="#1e2126", metallic=0.05, roughness=0.88)

_barrel = pipe(0.232, 0.200, 0.21, segs=24) | rot(0, 90, 0)
_hub = cyl(0.068, 0.12, axis=x, segs=14) | move(0.03, 0, 0)
_rotor = cyl(0.165, 0.032, axis=x, segs=18) | move(-0.02, 0, 0)
_spokes_a = box(0.042, 0.034, 0.21) | move(0.065, 0.018, 0.11) | radial(5, axis=x)
_spokes_b = box(0.042, 0.034, 0.21) | move(0.065, -0.018, 0.11) | radial(5, axis=x)
wheel_rim = join(_barrel, _hub, _rotor, _spokes_a, _spokes_b) | smooth(angle=35) | mat("Alloy", color="#dce4ee", metallic=0.90, roughness=0.22)

wheel_caliper = box(0.075, 0.095, 0.145) | bevel(all, 0.012, segs=1) | move(0.01, 0.135, 0.05) | mat("Caliper", color="#dc2626", metallic=0.45, roughness=0.30)

# Preview camera & studio lights (rear 3/4 view to inspect chase-cam silhouette)
light("area", at=(-3.2, 4.8, 4.2), look=(0, 0, 0.55), power=900, size=2.4)
light("area", at=(4.0, 2.2, 2.6), look=(0, 0, 0.55), power=420, size=1.8)
light("area", at=(0.5, -5.0, 3.5), look=(0, 0, 0.5), power=500, size=2.2)
camera((2.6, 5.2, 1.85), (0, 0.2, 0.55), fov=36)
"""


def read_glb_bboxes(glb_path: Path):
    raw = glb_path.read_bytes()
    magic, version, total_len = struct.unpack_from('<4sII', raw, 0)
    assert magic == b'glTF' and version == 2, f'invalid GLB header: {magic} v{version}'
    jlen, jtype = struct.unpack_from('<I4s', raw, 12)
    assert jtype == b'JSON'
    doc = json.loads(raw[20:20 + jlen].decode('utf-8'))
    bboxes = {}
    for m in doc.get('meshes', []):
        name = m.get('name', '?')
        pr = m['primitives'][0]
        acc = doc['accessors'][pr['attributes']['POSITION']]
        bboxes[name] = {
            'min': [round(v, 3) for v in acc['min']],
            'max': [round(v, 3) for v in acc['max']],
            'verts': acc['count'],
        }
    return bboxes, len(raw)


def main():
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    assert BOB.exists(), f'BOB not found: {BOB}'

    with tempfile.TemporaryDirectory() as td:
        src = Path(td) / 'hero_car.pipe'
        src.write_text(PIPE, encoding='utf-8')
        # Export full multi-part GLB scene
        cmd_glb = [str(BOB), 'eval', str(src), '--scene', '--out', str(OUT_GLB)]
        res = subprocess.run(cmd_glb, capture_output=True, text=True)
        print('[BOB GLB] rc:', res.returncode)
        if res.stdout:
            print(res.stdout[-2500:])
        if res.stderr:
            print(res.stderr[-2000:])
        assert res.returncode == 0, f'BOB GLB export failed ({res.returncode})'

    bboxes, nbytes = read_glb_bboxes(OUT_GLB)
    print(f'[GLB] {OUT_GLB.name}: {nbytes:,} bytes ({nbytes/1024:.1f} KB)')
    for k, v in bboxes.items():
        print(f'  {k:15s} verts={v["verts"]:5d} min={v["min"]} max={v["max"]}')

    required = {'body', 'glass', 'trim', 'tail_lights', 'head_lights', 'alloy', 'plate', 'wheel_tire', 'wheel_rim', 'wheel_caliper'}
    missing = required - set(bboxes.keys())
    assert not missing, f'missing meshes in GLB: {missing}'

    # Orientation & size assertions (Three.js Y-up, +Z = front bonnet, -Z = rear tail)
    hl = bboxes['head_lights']
    tl = bboxes['tail_lights']
    bd = bboxes['body']
    assert hl['max'][2] > 1.5, f'head_lights must be at +Z front: {hl}'
    assert tl['min'][2] < -1.5, f'tail_lights must be at -Z rear: {tl}'
    width = bd['max'][0] - bd['min'][0]
    length = bd['max'][2] - bd['min'][2]
    height = bd['max'][1] - bd['min'][1]
    print(f'[CHECK] body W={width:.2f}m L={length:.2f}m H={height:.2f}m')
    assert 1.70 <= width <= 2.15, f'unexpected body width: {width}'
    assert 4.00 <= length <= 4.45, f'unexpected body length: {length}'
    assert 1.15 <= height <= 1.48, f'unexpected body height: {height}'

    # Render preview PNG with wheels placed at all 4 axles via a small wrapper pipe
    preview_pipe = PIPE + r"""
_w = join(wheel_tire, wheel_rim, wheel_caliper)
_w_fl = _w | rot(0, 0, 180) | move(-0.78, -1.28, 0.33)
_w_fr = _w | move( 0.78, -1.28, 0.33)
_w_rl = _w | rot(0, 0, 180) | move(-0.78,  1.28, 0.33)
_w_rr = _w | move( 0.78,  1.28, 0.33)
"""
    with tempfile.TemporaryDirectory() as td:
        psrc = Path(td) / 'hero_car_preview.pipe'
        psrc.write_text(preview_pipe, encoding='utf-8')
        # Exclude origin template parts from preview render by removing wheel_tire/rim/caliper at origin
        cleaned = preview_pipe.replace(
            'wheel_tire = ', '_wt = '
        ).replace(
            'wheel_rim = ', '_wr = '
        ).replace(
            'wheel_caliper = ', '_wc = '
        ).replace(
            '_w = join(wheel_tire, wheel_rim, wheel_caliper)',
            '_w = join(_wt, _wr, _wc)'
        )
        psrc.write_text(cleaned, encoding='utf-8')
        cmd_png = [str(BOB), 'eval', str(psrc), '-q', '--scene', '--render', str(OUT_PNG), '--size', '960x540', '--spp', '24']
        r2 = subprocess.run(cmd_png, capture_output=True, text=True)
        print('[BOB PNG] rc:', r2.returncode)
        if r2.stderr:
            print(r2.stderr[-1500:])
        assert r2.returncode == 0 and OUT_PNG.exists(), 'BOB preview render failed'
    print('[DONE] Hero car baked successfully!')


if __name__ == '__main__':
    main()
