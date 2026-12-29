"""Offline BOB 1.3.3 bake for Ohana Shin-Tokorozawa 3LDK apartment furniture (v1.4.0).

Run from D:\\Konbini_Astra_430\\tokorozawa-drive:
  python -B -X utf8 scripts/bake_apartment_bob.py

Outputs:
  assets/models/apartment_furniture_bob.glb
  docs/review/apartment/furniture_preview.png
"""
from pathlib import Path
import json
import struct
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BOB = Path(r'D:\Apps\BOB-1.3.3\bob.exe')
OUT_GLB = ROOT / 'assets' / 'models' / 'apartment_furniture_bob.glb'
OUT_PNG = ROOT / 'docs' / 'review' / 'apartment' / 'furniture_preview.png'

# All parts centered on local (0, 0) with bottom at z = 0 (Three.js y = 0).
# BOB is Z-up; export maps (x, y, z) -> (x, z, -y). Front faces -Y -> +Z in Three.js.
PIPE = r"""
# 1. 3-seater modern Japanese apartment sofa (2.06m x 0.84m x 0.78m)
_sf_legs = join([cyl(0.025, 0.12, z0=0, segs=8) | move(sx*0.92, sy*0.32, 0) for sx in [-1, 1] for sy in [-1, 1]])
_sf_base = box(2.04, 0.82, 0.14, z0=0.12) | bevel(all, 0.02, segs=1)
_sf_cush = join([box(0.60, 0.62, 0.16, z0=0.25) | bevel(all, 0.035, segs=1) | move(cx, -0.05, 0) for cx in [-0.62, 0.0, 0.62]])
_sf_back = box(1.86, 0.20, 0.44, z0=0.35) | bevel(all, 0.04, segs=1) | move(0, 0.30, 0)
_sf_arms = join(
  box(0.14, 0.80, 0.38, z0=0.24) | bevel(all, 0.025, segs=1) | move(-0.96, 0, 0),
  box(0.14, 0.80, 0.38, z0=0.24) | bevel(all, 0.025, segs=1) | move( 0.96, 0, 0),
)
sofa = join(_sf_legs, _sf_base, _sf_cush, _sf_back, _sf_arms) | smooth(angle=35) | mat("Fabric", color="#7a8b99", roughness=0.92)

# 2. Living room low center table (1.04m x 0.54m x 0.38m)
_lt_top = box(1.04, 0.54, 0.035, z0=0.345) | bevel(vertical, 0.03, segs=2)
_lt_legs = join([cyl(0.022, 0.35, z0=0, segs=8) | move(sx*0.42, sy*0.20, 0) for sx in [-1, 1] for sy in [-1, 1]])
_lt_shelf = box(0.76, 0.34, 0.018, z0=0.14)
low_table = join(_lt_top, _lt_legs, _lt_shelf) | smooth(angle=35) | mat("Oak", color="#c99f72", roughness=0.58)

# 3. TV board & 55" flat screen TV (1.64m x 0.40m x 1.18m)
_tv_cab = box(1.64, 0.40, 0.36, z0=0.06) | bevel(all, 0.012, segs=1)
_tv_feet = join([box(0.06, 0.32, 0.06, z0=0) | move(sx*0.72, 0, 0) for sx in [-1, 1]])
tv_unit = join(_tv_cab, _tv_feet) | smooth(angle=30) | mat("Oak", color="#a37a52", roughness=0.60)
_tv_stand = box(0.46, 0.22, 0.02, z0=0.42) + box(0.10, 0.06, 0.14, z0=0.43)
_tv_panel = box(1.24, 0.042, 0.72, z0=0.52) | bevel(all, 0.008, segs=1)
tv_screen = join(_tv_stand, _tv_panel) | mat("DarkTrim", color="#14181f", roughness=0.22, metallic=0.25)

# 4. Dining table (1.44m x 0.82m x 0.73m)
_dt_top = box(1.44, 0.82, 0.036, z0=0.694) | bevel(vertical, 0.025, segs=2)
_dt_legs = join([cyl(0.026, 0.70, z0=0, segs=8) | move(sx*0.60, sy*0.31, 0) for sx in [-1, 1] for sy in [-1, 1]])
table_dining = join(_dt_top, _dt_legs) | smooth(angle=35) | mat("Oak", color="#c69d70", roughness=0.56)

# 5. Chair (0.45m x 0.46m x 0.82m)
_ch_legs = join([cyl(0.016, 0.43, z0=0, segs=8) | move(sx*0.18, sy*0.18, 0) for sx in [-1, 1] for sy in [-1, 1]])
_ch_seat = box(0.44, 0.44, 0.04, z0=0.42) | bevel(all, 0.012, segs=1)
_ch_post = join([cyl(0.015, 0.40, z0=0.43, segs=8) | rot(6, 0, 0) | move(sx*0.17, 0.19, 0) for sx in [-1, 1]])
_ch_back = box(0.42, 0.035, 0.22, z0=0.60) | bevel(all, 0.012, segs=1) | move(0, 0.20, 0)
chair = join(_ch_legs, _ch_seat, _ch_post, _ch_back) | smooth(angle=35) | mat("ChairOak", color="#b89066", roughness=0.60)

# 6. Master double bed (1.48m x 2.02m x 0.94m)
_bd_frame = box(1.48, 2.02, 0.22, z0=0.08) | bevel(all, 0.015, segs=1)
_bd_legs = join([cyl(0.025, 0.08, z0=0, segs=8) | move(sx*0.66, sy*0.92, 0) for sx in [-1, 1] for sy in [-1, 1]])
_bd_head = box(1.48, 0.09, 0.94, z0=0.0) | bevel(all, 0.018, segs=1) | move(0, 0.965, 0)
bed_double_frame = join(_bd_frame, _bd_legs, _bd_head) | smooth(angle=35) | mat("Oak", color="#8c6848", roughness=0.62)
_bd_mat = box(1.40, 1.90, 0.18, z0=0.29) | bevel(all, 0.03, segs=1) | move(0, -0.02, 0)
_bd_pil = join(
  box(0.56, 0.36, 0.12, z0=0.45) | bevel(all, 0.035, segs=1) | move(-0.34, 0.72, 0),
  box(0.56, 0.36, 0.12, z0=0.45) | bevel(all, 0.035, segs=1) | move( 0.34, 0.72, 0),
)
bed_double_linen = join(_bd_mat, _bd_pil) | smooth(angle=35) | mat("Linen", color="#eceae4", roughness=0.90)

# 7. Single bed (1.02m x 2.00m x 0.88m)
_bs_frame = box(1.02, 2.00, 0.21, z0=0.08) | bevel(all, 0.015, segs=1)
_bs_legs = join([cyl(0.024, 0.08, z0=0, segs=8) | move(sx*0.44, sy*0.92, 0) for sx in [-1, 1] for sy in [-1, 1]])
_bs_head = box(1.02, 0.08, 0.88, z0=0.0) | bevel(all, 0.016, segs=1) | move(0, 0.96, 0)
bed_single_frame = join(_bs_frame, _bs_legs, _bs_head) | smooth(angle=35) | mat("Oak", color="#b89066", roughness=0.60)
_bs_mat = box(0.95, 1.88, 0.17, z0=0.28) | bevel(all, 0.028, segs=1) | move(0, -0.02, 0)
_bs_pil = box(0.54, 0.34, 0.11, z0=0.44) | bevel(all, 0.032, segs=1) | move(0, 0.71, 0)
bed_single_linen = join(_bs_mat, _bs_pil) | smooth(angle=35) | mat("LinenBlue", color="#dce6ee", roughness=0.90)

# 8. Study desk (1.14m x 0.56m x 0.73m)
_dk_top = box(1.14, 0.56, 0.032, z0=0.698) | bevel(vertical, 0.016, segs=1)
_dk_side = join(
  box(0.036, 0.52, 0.70, z0=0) | move(-0.52, 0, 0),
  box(0.28, 0.52, 0.70, z0=0) | move(0.40, 0, 0),
)
desk = join(_dk_top, _dk_side) | smooth(angle=30) | mat("Oak", color="#c69d70", roughness=0.56)

# 9. Large French-door refrigerator (0.68m x 0.68m x 1.80m)
_fr_body = box(0.68, 0.66, 1.80, z0=0) | bevel(all, 0.016, segs=1)
_fr_hand = join(box(0.018, 0.04, 0.42, z0=1.08) | move(-0.04, -0.34, 0), box(0.018, 0.04, 0.42, z0=1.08) | move(0.04, -0.34, 0))
fridge = join(_fr_body, _fr_hand) | smooth(angle=30) | mat("BrushedSteel", color="#d2d8e0", metallic=0.62, roughness=0.32)

# 10. Kitchen range hood & faucet
_kh_hood = box(0.86, 0.58, 0.14, z0=0.0) | bevel(all, 0.012, segs=1)
_kh_duct = box(0.32, 0.28, 0.78, z0=0.14) | move(0, 0.14, 0)
kitchen_hood = join(_kh_hood, _kh_duct) | smooth(angle=28) | mat("BrushedSteel", color="#cbd2da", metallic=0.72, roughness=0.28)

# 11. Japanese unit bathtub (hollowed with cut, 1.32m x 0.76m x 0.56m)
_bt_outer = box(1.32, 0.76, 0.56, z0=0) | bevel(all, 0.03, segs=1)
_bt_inner = box(1.12, 0.58, 0.46, z0=0.14) | bevel(all, 0.03, segs=1)
bathtub = (_bt_outer | cut(_bt_inner)) | smooth(angle=38) | mat("Porcelain", color="#f2f5f8", roughness=0.18, clearcoat=0.8)

# 12. Japanese integrated shower toilet (0.40m x 0.68m x 0.76m)
_to_base = box(0.36, 0.58, 0.40, z0=0) | bevel(all, 0.04, segs=1)
_to_seat = cyl(0.19, 0.05, z0=0.39, segs=16) | move(0, -0.10, 0)
_to_tank = box(0.38, 0.22, 0.42, z0=0.34) | bevel(all, 0.03, segs=1) | move(0, 0.20, 0)
toilet = join(_to_base, _to_seat, _to_tank) | smooth(angle=38) | mat("Porcelain", color="#f4f6f8", roughness=0.16, clearcoat=0.8)

# 13. Front-loading drum washer (0.62m x 0.62m x 0.96m)
_wa_body = box(0.62, 0.62, 0.96, z0=0) | bevel(all, 0.02, segs=1)
_wa_ring = pipe(0.21, 0.16, 0.045, segs=18) | rot(90, 0, 0) | move(0, -0.32, 0.48)
washer = join(_wa_body, _wa_ring) | smooth(angle=35) | mat("WhiteAppliance", color="#eef1f5", roughness=0.28)

# 14. Wall AC indoor unit & balcony outdoor unit
ac_indoor = (box(0.82, 0.23, 0.29, z0=0) | bevel(all, 0.02, segs=1)) | smooth(angle=35) | mat("WhiteAppliance", color="#f1f4f8", roughness=0.32)
_ao_box = box(0.78, 0.30, 0.58, z0=0.06) | bevel(all, 0.015, segs=1)
_ao_fan = pipe(0.21, 0.18, 0.03, segs=18) | rot(90, 0, 0) | move(-0.12, -0.155, 0.35)
_ao_feet = join(box(0.10, 0.34, 0.06, z0=0) | move(-0.28, 0, 0), box(0.10, 0.34, 0.06, z0=0) | move(0.28, 0, 0))
ac_outdoor = join(_ao_box, _ao_fan, _ao_feet) | smooth(angle=32) | mat("ApplianceGrey", color="#d8dce2", roughness=0.52)

# 15. Potted indoor plant (pot + trunk + layered foliage)
_pp_pot = cone(0.13, 0.17, 0.34, z0=0, segs=12)
_pp_stem = tube([(0, 0, 0.30), (0.03, 0.02, 0.65), (-0.02, -0.01, 0.96)], [0.028, 0.022, 0.015], segs=7)
plant_pot = join(_pp_pot, _pp_stem) | smooth(angle=40) | mat("PotClay", color="#b8987b", roughness=0.88)
plant_leaves = join(
  icosphere(0.20, subdiv=1) | move(0.08, 0.06, 0.95),
  icosphere(0.18, subdiv=1) | move(-0.10, 0.05, 1.05),
  icosphere(0.17, subdiv=1) | move(0.02, -0.11, 1.02),
  icosphere(0.16, subdiv=1) | move(0.0, 0.02, 1.22),
) | flat() | mat("PlantGreen", color="#447342", roughness=0.86)
"""


def read_glb_bboxes(glb_path: Path):
    raw = glb_path.read_bytes()
    jlen, _ = struct.unpack_from('<I4s', raw, 12)
    doc = json.loads(raw[20:20 + jlen].decode('utf-8'))
    out = {}
    for m in doc.get('meshes', []):
        pr = m['primitives'][0]
        acc = doc['accessors'][pr['attributes']['POSITION']]
        out[m['name']] = {
            'verts': acc['count'],
            'min': [round(v, 3) for v in acc['min']],
            'max': [round(v, 3) for v in acc['max']],
        }
    return out, len(raw)


def main():
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    assert BOB.exists(), f'BOB not found: {BOB}'

    with tempfile.TemporaryDirectory() as td:
        src = Path(td) / 'apartment_furniture.pipe'
        src.write_text(PIPE, encoding='utf-8')
        res = subprocess.run([str(BOB), 'eval', str(src), '--scene', '--out', str(OUT_GLB)], capture_output=True, text=True)
        print('[BOB FURN GLB] rc:', res.returncode)
        if res.stderr:
            print(res.stderr[-2000:])
        assert res.returncode == 0, f'BOB furniture GLB export failed: {res.returncode}'

    bboxes, nbytes = read_glb_bboxes(OUT_GLB)
    print(f'[GLB] {OUT_GLB.name}: {nbytes:,} bytes ({nbytes/1024:.1f} KB)')
    for k, v in bboxes.items():
        print(f'  {k:18s} verts={v["verts"]:4d} min={v["min"]} max={v["max"]}')

    req = {
        'sofa', 'low_table', 'tv_unit', 'tv_screen', 'table_dining', 'chair',
        'bed_double_frame', 'bed_double_linen', 'bed_single_frame', 'bed_single_linen',
        'desk', 'fridge', 'kitchen_hood', 'bathtub', 'toilet', 'washer',
        'ac_indoor', 'ac_outdoor', 'plant_pot', 'plant_leaves',
    }
    missing = req - set(bboxes.keys())
    assert not missing, f'missing furniture meshes: {missing}'
    assert nbytes < 350_000, f'GLB too large: {nbytes}'

    # Arranged preview grid for visual check
    prev = PIPE + r"""
p_sofa = _p_sofa | move(-2.8, 0.8, 0)
p_lt = _p_lt | move(-2.8, -0.5, 0)
p_tv = _p_tv | move(-2.8, -1.9, 0)
p_dt = _p_dt | move(0.2, 0.5, 0)
p_ch = _p_ch | move(0.2, -0.6, 0)
p_bd = _p_bd | move(3.0, 0.8, 0)
p_fr = _p_fr | move(-0.8, 2.5, 0)
p_bt = _p_bt | move(0.8, 2.5, 0)
p_pl = _p_pl | move(-4.5, 0.6, 0)
light("area", at=(-4, -6, 6), look=(0, 0, 0.8), power=2400, size=4)
light("area", at=(6, 4, 5), look=(0, 0, 0.8), power=1400, size=3)
camera((0.5, -6.8, 3.6), (0.0, 0.6, 0.6), fov=46)
"""
    prev = (prev
        .replace('sofa = ', '_p_sofa = ')
        .replace('low_table = ', '_p_lt = ')
        .replace('tv_unit = ', '_p_tvu = ')
        .replace('tv_screen = ', '_p_tvs = ')
        .replace('table_dining = ', '_p_dt = ')
        .replace('chair = ', '_p_ch = ')
        .replace('bed_double_frame = ', '_p_bdf = ')
        .replace('bed_double_linen = ', '_p_bdl = ')
        .replace('bed_single_frame = ', '_p_bsf = ')
        .replace('bed_single_linen = ', '_p_bsl = ')
        .replace('desk = ', '_p_dk = ')
        .replace('fridge = ', '_p_fr = ')
        .replace('kitchen_hood = ', '_p_kh = ')
        .replace('bathtub = ', '_p_bt = ')
        .replace('toilet = ', '_p_to = ')
        .replace('washer = ', '_p_wa = ')
        .replace('ac_indoor = ', '_p_aci = ')
        .replace('ac_outdoor = ', '_p_aco = ')
        .replace('plant_pot = ', '_p_pp = ')
        .replace('plant_leaves = ', '_p_plv = ')
        .replace('p_tv = _p_tv |', 'p_tv = join(_p_tvu, _p_tvs) |')
        .replace('p_bd = _p_bd |', 'p_bd = join(_p_bdf, _p_bdl) |')
        .replace('p_pl = _p_pl |', 'p_pl = join(_p_pp, _p_plv) |')
    )
    with tempfile.TemporaryDirectory() as td:
        psrc = Path(td) / 'furn_prev.pipe'
        psrc.write_text(prev, encoding='utf-8')
        r2 = subprocess.run([str(BOB), 'eval', str(psrc), '-q', '--scene', '--render', str(OUT_PNG), '--size', '960x540', '--spp', '20'], capture_output=True, text=True)
        print('[BOB FURN PNG] rc:', r2.returncode)
        if r2.stderr:
            print(r2.stderr[-1200:])
        assert r2.returncode == 0 and OUT_PNG.exists(), 'BOB furniture preview failed'
    print('[DONE] Apartment furniture baked!')


if __name__ == '__main__':
    main()
