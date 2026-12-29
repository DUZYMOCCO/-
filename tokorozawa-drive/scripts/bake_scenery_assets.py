"""Offline MatSynth scenery textures + BOB 1.3.3 roadside race props bake (v1.3.0).

Run from D:\\Konbini_Astra_430\\tokorozawa-drive:
  python -B -X utf8 scripts/bake_scenery_assets.py

Outputs:
  assets/textures/matsynth/ms_terrain_meadow_albedo.webp
  assets/textures/matsynth/ms_terrain_meadow_normal.webp
  assets/textures/matsynth/ms_asphalt_race_albedo.webp
  assets/textures/matsynth/ms_asphalt_race_normal.webp
  assets/textures/matsynth/ms_asphalt_race_rough.webp
  assets/models/roadside_race_bob.glb
  docs/review/car/roadside_props_preview.png
"""
from pathlib import Path
import json
import struct
import subprocess
import tempfile
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BOB = Path(r'D:\Apps\BOB-1.3.3\bob.exe')
MS_DIR = ROOT / 'assets' / 'textures' / 'matsynth'
OUT_GLB = ROOT / 'assets' / 'models' / 'roadside_race_bob.glb'
OUT_PNG = ROOT / 'docs' / 'review' / 'car' / 'roadside_props_preview.png'


def load_gray(name: str) -> np.ndarray:
    im = Image.open(MS_DIR / name).convert('L').resize((512, 512), Image.Resampling.BILINEAR)
    a = np.asarray(im, dtype=np.float32) / 255.0
    return a


def normalize_z(a: np.ndarray) -> np.ndarray:
    return (a - a.mean()) / max(float(a.std()), 1e-4)


def tile_shift(a: np.ndarray, dx: int, dy: int) -> np.ndarray:
    return np.roll(np.roll(a, dx, axis=1), dy, axis=0)


def height_to_normal(h: np.ndarray, strength: float = 2.0) -> Image.Image:
    # Periodic central differences -> OpenGL tangent-space normal map (+X right, +Y up, +Z out)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5 * strength
    nx = -dx
    ny = dy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([
        (nx * inv_len) * 0.5 + 0.5,
        (ny * inv_len) * 0.5 + 0.5,
        (nz * inv_len) * 0.5 + 0.5,
    ], axis=-1)
    return Image.fromarray(np.uint8(np.clip(rgb * 255.0, 0, 255)), mode='RGB')


def bake_matsynth_textures():
    conc_a = normalize_z(load_gray('ms_concrete_albedo.webp'))
    conc_r = normalize_z(load_gray('ms_concrete_rough.webp'))
    oak_a = normalize_z(load_gray('ms_oak_albedo.webp'))
    dry_a = normalize_z(load_gray('ms_drywall_albedo.webp'))
    mill_r = normalize_z(load_gray('ms_mill_steel_rough.webp'))

    # 1. Terrain Meadow (multi-scale turf / organic soil noise from MatSynth bases)
    # Kept neutral-bright so vertex colors multiply cleanly into Sayama woodland greens & earth cuts
    meadow_macro = 0.55 * tile_shift(conc_a, 91, 43) + 0.45 * tile_shift(dry_a, -67, 119)
    meadow_mid = 0.60 * oak_a.T + 0.40 * tile_shift(conc_r, 17, -83)
    meadow_fine = 0.50 * tile_shift(conc_a, 211, 157) + 0.50 * tile_shift(mill_r, -31, 73)
    meadow_h = np.clip(0.5 + 0.14 * meadow_macro + 0.09 * meadow_mid + 0.05 * meadow_fine, 0.0, 1.0)

    r = np.clip(0.84 + 0.075 * meadow_macro + 0.055 * meadow_mid + 0.03 * meadow_fine, 0.58, 1.0)
    g = np.clip(0.88 + 0.070 * meadow_macro + 0.060 * meadow_mid + 0.03 * meadow_fine, 0.62, 1.0)
    b = np.clip(0.76 + 0.060 * meadow_macro + 0.045 * meadow_mid + 0.025 * meadow_fine, 0.50, 0.96)
    meadow_alb = np.uint8(np.clip(np.stack([r, g, b], axis=-1) * 255.0, 0, 255))
    Image.fromarray(meadow_alb, mode='RGB').save(MS_DIR / 'ms_terrain_meadow_albedo.webp', quality=82, method=6)
    height_to_normal(meadow_h, strength=3.4).save(MS_DIR / 'ms_terrain_meadow_normal.webp', quality=86, method=6)

    # 2. Race Asphalt (clean matte dark charcoal tarmac with crisp fine aggregate & subtle tire tracks)
    x = np.linspace(0, 2 * np.pi, 512, endpoint=False, dtype=np.float32)[None, :]
    track_band = (
        np.exp(-((np.sin((x - 1.15) * 0.5)) / 0.28) ** 2)
        + np.exp(-((np.sin((x + 1.15) * 0.5)) / 0.28) ** 2)
    )
    track_band = np.clip(track_band, 0.0, 1.0)
    rng = np.random.default_rng(2026)
    speckle = rng.normal(0.0, 1.0, (512, 512)).astype(np.float32)
    grain_hi = 0.72 * speckle + 0.28 * conc_a
    grain_lo = 0.50 * tile_shift(conc_r, -81, 47) + 0.50 * tile_shift(dry_a, 13, 61)
    # Tight luminance range so roads never show blotchy white patches under noon sun
    asp_val = np.clip(0.32 + 0.028 * grain_hi + 0.014 * grain_lo - 0.022 * track_band, 0.20, 0.44)
    asp_rgb = np.stack([asp_val * 0.98, asp_val * 1.00, asp_val * 1.04], axis=-1)
    Image.fromarray(np.uint8(np.clip(asp_rgb * 255.0, 0, 255)), mode='RGB').save(
        MS_DIR / 'ms_asphalt_race_albedo.webp', quality=86, method=6
    )

    asp_h = np.clip(0.5 + 0.14 * grain_hi + 0.03 * grain_lo - 0.02 * track_band, 0.0, 1.0)
    height_to_normal(asp_h, strength=1.8).save(MS_DIR / 'ms_asphalt_race_normal.webp', quality=86, method=6)

    # High matte roughness with crisp aggregate micro-variation (no wet/shiny spots!)
    asp_rough = np.clip(0.89 + 0.04 * grain_hi + 0.03 * conc_r - 0.07 * track_band, 0.74, 0.99)
    Image.fromarray(np.uint8(asp_rough * 255.0), mode='L').save(
        MS_DIR / 'ms_asphalt_race_rough.webp', quality=86, method=6
    )
    print('[MatSynth] baked 5 WebP maps in', MS_DIR)


PROPS_PIPE = r"""
# ---- Roadside Racing Props (BOB 1.3.3) ----
# Exported as named meshes centered on their own local origin (for InstancedMesh).
# Deep roots (z < 0) ensure nothing floats on steep Sayama hills.

# 1. Japanese W-beam steel guardrail (4.0m long along Y -> Z in Three.js, facing +X, height 0.42..0.76m)
_beam_ribs = join(
  box(0.042, 4.08, 0.088) | move( 0.018, 0, 0.695),
  box(0.034, 4.08, 0.086) | move(-0.008, 0, 0.585),
  box(0.042, 4.08, 0.088) | move( 0.018, 0, 0.475),
  box(0.024, 4.08, 0.295) | move(-0.022, 0, 0.585),
)
_gr_posts = join(
  cyl(0.056, 0.96, z0=-0.22, segs=8) | move(-0.088, -1.0, 0),
  cyl(0.056, 0.96, z0=-0.22, segs=8) | move(-0.088,  1.0, 0),
  box(0.08, 0.07, 0.14) | move(-0.045, -1.0, 0.585),
  box(0.08, 0.07, 0.14) | move(-0.045,  1.0, 0.585),
)
guardrail = join(_beam_ribs, _gr_posts) | smooth(angle=35) | mat("Rail", color="#e8edf2", metallic=0.35, roughness=0.42)

# 2. Roadside delineator post + circular amber reflector
delineator_post = join(cyl(0.036, 1.25, z0=-0.22, segs=8), box(0.075, 0.06, 0.15) | move(0, 0, 0.96)) | smooth(angle=35) | mat("DelinPost", color="#f8fafc", metallic=0.1, roughness=0.45)
delineator_ref = (cyl(0.046, 0.038, axis=x, segs=12) | move(0.035, 0, 0.96)) | mat("DelinRef", color="#fb923c", emissive="#f97316", emission=1.2, roughness=0.2)

# 3. Sleek curved-arm highway LED streetlight (pole + arm + lamp head)
_pole_stem = cyl(0.082, 6.25, z0=-0.25, segs=8)
_pole_arm = tube([(0, 0, 5.85), (0.35, 0, 6.45), (1.05, 0, 6.72), (1.58, 0, 6.68)], [0.062, 0.052, 0.042, 0.036], segs=7)
_pole_base = cyl(0.14, 0.55, z0=-0.25, segs=8)
lamp_pole = join(_pole_stem, _pole_arm, _pole_base) | smooth(angle=35) | mat("LampPole", color="#64748b", metallic=0.55, roughness=0.46)
lamp_head = (box(0.46, 0.22, 0.085) | bevel(all, 0.015, segs=1) | move(1.66, 0, 6.66)) | mat("LampHead", color="#e2e8f0", emissive="#fff4d6", emission=1.4, roughness=0.25)

# 4. Sayama Hills Japanese cedar/cypress conifer tree (low-poly layered organic boughs, deep root)
pine_trunk = cone(0.24, 0.08, 6.4, z0=-0.45, segs=7) | smooth(angle=40) | mat("PineBark", color="#5b4332", roughness=0.92)
_t1 = cone(2.15, 0.65, 2.5, z0=2.3, segs=9) | deform(noise, amount=0.14, scale=1.2, seed=1)
_t2 = cone(1.85, 0.50, 2.6, z0=3.9, segs=9) | rot(0, 0, 22) | deform(noise, amount=0.12, scale=1.3, seed=2)
_t3 = cone(1.45, 0.32, 2.5, z0=5.5, segs=8) | rot(0, 0, 48) | deform(noise, amount=0.10, scale=1.4, seed=3)
_t4 = cone(0.95, 0.08, 2.3, z0=7.0, segs=8) | rot(0, 0, 14)
pine_crown = join(_t1, _t2, _t3, _t4) | flat() | mat("PineFoliage", color="#3f6239", roughness=0.94)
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


def bake_props_glb():
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        src = Path(td) / 'props.pipe'
        src.write_text(PROPS_PIPE, encoding='utf-8')
        res = subprocess.run([str(BOB), 'eval', str(src), '--scene', '--out', str(OUT_GLB)], capture_output=True, text=True)
        print('[BOB PROPS GLB] rc:', res.returncode)
        if res.stderr:
            print(res.stderr[-1500:])
        assert res.returncode == 0, 'BOB props GLB failed'

    bboxes, nbytes = read_glb_bboxes(OUT_GLB)
    print(f'[GLB] {OUT_GLB.name}: {nbytes:,} bytes ({nbytes/1024:.1f} KB)')
    for k, v in bboxes.items():
        print(f'  {k:16s} verts={v["verts"]:4d} min={v["min"]} max={v["max"]}')

    req = {'guardrail', 'delineator_post', 'delineator_ref', 'lamp_pole', 'lamp_head', 'pine_trunk', 'pine_crown'}
    assert not (req - set(bboxes.keys())), f'missing prop meshes: {req - set(bboxes.keys())}'

    # Render spread-out preview for visual check
    preview = PROPS_PIPE + r"""
p_gr = guardrail | move(-3.5, 0, 0)
p_dp = join(delineator_post, delineator_ref) | move(-0.6, 0, 0)
p_lp = join(lamp_pole, lamp_head) | move(1.4, 0, 0)
p_pn = join(pine_trunk, pine_crown) | move(5.6, 0, 0)
light("area", at=(-5, -9, 10), look=(1, 0, 2.8), power=2600, size=4)
light("area", at=(8, 6, 7), look=(1, 0, 2.8), power=1200, size=3)
camera((4.5, -13.5, 5.2), (1.0, 0, 3.0), fov=42)
"""
    preview = (preview
        .replace('guardrail = ', '_gr0 = ')
        .replace('delineator_post = ', '_dp0 = ')
        .replace('delineator_ref = ', '_dr0 = ')
        .replace('lamp_pole = ', '_lp0 = ')
        .replace('lamp_head = ', '_lh0 = ')
        .replace('pine_trunk = ', '_pt0 = ')
        .replace('pine_crown = ', '_pc0 = ')
        .replace('p_gr = guardrail |', 'p_gr = _gr0 |')
        .replace('p_dp = join(delineator_post, delineator_ref) |', 'p_dp = join(_dp0, _dr0) |')
        .replace('p_lp = join(lamp_pole, lamp_head) |', 'p_lp = join(_lp0, _lh0) |')
        .replace('p_pn = join(pine_trunk, pine_crown) |', 'p_pn = join(_pt0, _pc0) |')
    )
    with tempfile.TemporaryDirectory() as td:
        psrc = Path(td) / 'props_prev.pipe'
        psrc.write_text(preview, encoding='utf-8')
        r2 = subprocess.run([str(BOB), 'eval', str(psrc), '-q', '--scene', '--render', str(OUT_PNG), '--size', '960x540', '--spp', '20'], capture_output=True, text=True)
        print('[BOB PROPS PNG] rc:', r2.returncode)
        if r2.stderr:
            print(r2.stderr[-1200:])
        assert r2.returncode == 0 and OUT_PNG.exists(), 'BOB props preview failed'


if __name__ == '__main__':
    bake_matsynth_textures()
    bake_props_glb()
    print('[DONE] Scenery assets baked!')
