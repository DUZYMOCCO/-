"""Bake Poly Haven-grade procedural PBR texture suite for Tokorozawa railways & commuter trains.

Generates seamless/crisp WebP textures using numpy + PIL + scipy.ndimage:
  - Albedo (sRGB)
  - Tangent-space Normal (OpenGL +Y up, derived from authored heightfields via Sobel)
  - Packed ORM (R=Ambient Occlusion, G=Roughness, B=Metalness — Poly Haven `arm` layout)
  - Emissive (warm glowing cabin interiors, LED headsigns, side displays)

Outputs 17 WebP files in assets/textures/rail/
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "textures" / "rail"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def fbm_periodic(h: int, w: int, octaves=4, seed=42, aniso_x=1.0, aniso_y=1.0):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    for o in range(octaves):
        freq_y = max(2, int(2 ** (o + 1) * aniso_y))
        freq_x = max(2, int(2 ** (o + 1) * aniso_x))
        grid = rng.random((min(h, freq_y), min(w, freq_x)), dtype=np.float32)
        up_y = h / grid.shape[0]
        up_x = w / grid.shape[1]
        layer = ndimage.zoom(grid, (up_y, up_x), order=1, mode="grid-wrap")[:h, :w]
        acc += layer * amp
        norm += amp
        amp *= 0.5
    return acc / max(norm, 1e-6)


def height_to_normal(height: np.ndarray, strength: float = 3.0, wrap: bool = True) -> np.ndarray:
    mode = "wrap" if wrap else "nearest"
    dx = ndimage.sobel(height.astype(np.float32), axis=1, mode=mode) * (strength / 8.0)
    dy = ndimage.sobel(height.astype(np.float32), axis=0, mode=mode) * (strength / 8.0)
    # OpenGL +Y normal (top of image is +V / +Y)
    nx = -dx
    ny = dy
    nz = np.ones_like(height, dtype=np.float32)
    inv_len = 1.0 / np.maximum(np.sqrt(nx * nx + ny * ny + nz * nz), 1e-6)
    rgb = np.stack([(nx * inv_len) * 0.5 + 0.5, (ny * inv_len) * 0.5 + 0.5, (nz * inv_len) * 0.5 + 0.5], axis=-1)
    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def save_webp(arr: np.ndarray, name: str, quality: int = 86):
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    img.save(OUT_DIR / name, format="WEBP", quality=quality, method=4)


def load_font(size: int, bold: bool = True):
    candidates = [
        r"C:\Windows\Fonts\YuGothB.ttc" if bold else r"C:\Windows\Fonts\YuGothM.ttc",
        r"C:\Windows\Fonts\meiryob.ttc" if bold else r"C:\Windows\Fonts\meiryo.ttc",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                pass
    return ImageFont.load_default()


# ---------------------------------------------------------------------------
# 1. Trackbed Ballast + Prestressed Concrete PC Sleepers (512x512 seamless)
# ---------------------------------------------------------------------------
def bake_track_ballast():
    H, W = 512, 512
    rng = np.random.default_rng(20261229)

    # Multi-scale crushed granite ballast stones (periodic Voronoi-like facets)
    n_pts = 920
    px = rng.uniform(0, W, n_pts)
    py = rng.uniform(0, H, n_pts)
    stone_tone = rng.uniform(0.58, 1.12, n_pts)
    stone_warm = rng.uniform(-0.05, 0.06, n_pts)

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d1 = np.full((H, W), 1e9, dtype=np.float32)
    d2 = np.full((H, W), 1e9, dtype=np.float32)
    cell_id = np.zeros((H, W), dtype=np.int32)

    # Fast grid-based nearest neighbor over periodic 3x3 wrap
    for i in range(n_pts):
        dx = np.abs(xx - px[i])
        dx = np.minimum(dx, W - dx)
        dy = np.abs(yy - py[i])
        dy = np.minimum(dy, H - dy)
        dist = np.sqrt(dx * dx + dy * dy)
        mask1 = dist < d1
        d2 = np.where(mask1, d1, np.minimum(d2, dist))
        d1 = np.where(mask1, dist, d1)
        cell_id = np.where(mask1, i, cell_id)

    edge = np.clip((d2 - d1) / 3.8, 0.0, 1.0)
    micro = fbm_periodic(H, W, octaves=5, seed=71)
    speck = rng.normal(0.0, 0.045, (H, W)).astype(np.float32)
    stone_h = edge * (0.42 + 0.58 * (1.0 - np.clip(d1 / 12.0, 0.0, 1.0))) + micro * 0.28 + speck * 0.35

    # Natural Japanese granite ballast palette
    tone = stone_tone[cell_id]
    warm = stone_warm[cell_id]
    bal_r = (0.43 * tone + warm + (micro - 0.5) * 0.16 + speck) * (0.58 + 0.42 * edge)
    bal_g = (0.42 * tone + warm * 0.5 + (micro - 0.5) * 0.15 + speck) * (0.58 + 0.42 * edge)
    bal_b = (0.40 * tone - warm * 0.4 + (micro - 0.5) * 0.14 + speck) * (0.58 + 0.42 * edge)

    # Rust/iron brake dust along the two tracks (centered at u=0.25 and u=0.75)
    u = xx / W
    rail_us = [0.175, 0.325, 0.675, 0.825]
    rust = np.zeros((H, W), dtype=np.float32)
    for ru in rail_us:
        rust += np.exp(-((u - ru) / 0.032) ** 2)
    rust = np.clip(rust, 0.0, 1.0) * (0.45 + 0.55 * micro)
    bal_r = bal_r * (1.0 - rust * 0.22) + 0.44 * (rust * 0.22)
    bal_g = bal_g * (1.0 - rust * 0.28) + 0.24 * (rust * 0.28)
    bal_b = bal_b * (1.0 - rust * 0.34) + 0.16 * (rust * 0.34)

    albedo = np.stack([bal_r, bal_g, bal_b], axis=-1)
    height = stone_h * 0.72
    ao = np.clip(0.32 + 0.68 * edge, 0.0, 1.0)
    rough = np.full((H, W), 0.94, dtype=np.float32) - micro * 0.06
    metal = np.zeros((H, W), dtype=np.float32)

    # 6 Prestressed Concrete PC sleepers (枕木) per tile for both parallel tracks
    v_idx = yy / H
    n_sleepers = 6
    sl_phase = (v_idx * n_sleepers) % 1.0
    in_sleeper_v = (sl_phase > 0.34) & (sl_phase < 0.66)
    sl_bevel = np.clip(1.0 - np.abs(sl_phase - 0.5) / 0.16, 0.0, 1.0)
    in_track1 = (u > 0.08) & (u < 0.42)
    in_track2 = (u > 0.58) & (u < 0.92)
    in_sleeper = in_sleeper_v & (in_track1 | in_track2)

    conc_noise = fbm_periodic(H, W, octaves=4, seed=91)
    # Slightly darker recessed center waist typical of Japanese PC sleepers + gritty surface
    waist_l = np.exp(-((u - 0.25) / 0.055) ** 2)
    waist_r = np.exp(-((u - 0.75) / 0.055) ** 2)
    waist = np.clip(waist_l + waist_r, 0.0, 1.0)
    sl_c = 0.64 + (conc_noise - 0.5) * 0.24 + speck * 0.65 - waist * 0.09 - rust * 0.16
    sl_rgb = np.stack([sl_c * 1.02, sl_c * 0.99, sl_c * 0.94], axis=-1)

    albedo = np.where(in_sleeper[..., None], sl_rgb, albedo)
    height = np.where(in_sleeper, 0.76 + 0.20 * np.sqrt(sl_bevel) + conc_noise * 0.09 + speck * 0.2, height)
    ao = np.where(in_sleeper, 0.76 + 0.24 * sl_bevel, ao)
    rough = np.where(in_sleeper, 0.80 + conc_noise * 0.10, rough)

    # Metallic Pandrol tie plates & bolt clips at the 4 rail seats on each sleeper
    clip_mask = np.zeros((H, W), dtype=bool)
    bolt_mask = np.zeros((H, W), dtype=bool)
    for ru in rail_us:
        clip_mask |= in_sleeper_v & (np.abs(u - ru) < 0.017) & (sl_phase > 0.37) & (sl_phase < 0.63)
        bolt_mask |= in_sleeper_v & (np.abs(np.abs(u - ru) - 0.011) < 0.0035) & (np.abs(sl_phase - 0.5) < 0.045)
    clip_rgb = np.stack([
        np.full((H, W), 0.30, dtype=np.float32),
        np.full((H, W), 0.24, dtype=np.float32),
        np.full((H, W), 0.20, dtype=np.float32),
    ], axis=-1)
    albedo = np.where(clip_mask[..., None], clip_rgb, albedo)
    albedo = np.where(bolt_mask[..., None], np.array([0.58, 0.52, 0.46], dtype=np.float32), albedo)
    height = np.where(clip_mask, 0.96, height)
    height = np.where(bolt_mask, 1.0, height)
    rough = np.where(clip_mask, 0.44, rough)
    metal = np.where(clip_mask, 0.82, metal)

    # Darken center drainage ditch between track 1 and track 2
    center_gap = np.exp(-((u - 0.5) / 0.05) ** 2)
    ao *= (1.0 - center_gap * 0.28)
    albedo *= (1.0 - center_gap[..., None] * 0.14)

    save_webp(albedo * 255.0, "track_ballast_albedo.webp", quality=86)
    save_webp(height_to_normal(height, strength=5.2, wrap=True), "track_ballast_normal.webp", quality=86)
    orm = np.stack([ao, rough, metal], axis=-1)
    save_webp(orm * 255.0, "track_ballast_orm.webp", quality=85)


# ---------------------------------------------------------------------------
# 2. Train Side Liveries (1024x512): Classic Yellow + Modern Smile Stainless
# ---------------------------------------------------------------------------
def build_train_side(mode: str):
    W, H = 1024, 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / W
    v = yy / H  # 0 = roof edge (top), 1 = lower skirt (bottom)

    # Subtle panel micro-grain & directional brushed streaks
    fine = fbm_periodic(H, W, octaves=4, seed=101 if mode == "yellow" else 202)
    brush = fbm_periodic(H, W, octaves=3, seed=303, aniso_x=0.18, aniso_y=3.5)
    rain = fbm_periodic(H, W, octaves=3, seed=404, aniso_x=2.8, aniso_y=0.18)

    if mode == "yellow":
        # Classic Seibu 2000-series Canary Yellow enamel
        albedo = np.zeros((H, W, 3), dtype=np.float32)
        albedo[..., 0] = 0.94 - rain * 0.045 - v * 0.06
        albedo[..., 1] = 0.74 - rain * 0.042 - v * 0.06
        albedo[..., 2] = 0.06 + fine * 0.03
        rough = 0.23 + fine * 0.05 + v * 0.04
        metal = np.full((H, W), 0.16, dtype=np.float32)
        height = np.full((H, W), 0.58, dtype=np.float32)
        ao = np.full((H, W), 1.0, dtype=np.float32)
    else:
        # Modern Seibu 30000/40000-series Smile Train brushed bare stainless
        base = 0.80 + (brush - 0.5) * 0.09 - v * 0.05
        # Subtle panel tone breaks between structural segments
        panel_var = ((np.floor(u * 12) * 37) % 5) * 0.008 - 0.016
        base += panel_var
        albedo = np.stack([base * 0.97, base * 0.99, base * 1.03], axis=-1)
        rough = 0.26 + brush * 0.10
        metal = np.full((H, W), 0.86, dtype=np.float32)
        height = 0.58 + (brush - 0.5) * 0.035
        ao = np.full((H, W), 1.0, dtype=np.float32)

        # Iconic Seibu Blue -> Emerald Green gradient waist & cantrail stripes
        t_grad = np.clip(np.sin(u * np.pi * 2.0) * 0.5 + 0.5, 0.0, 1.0)
        stripe_col = np.stack([
            0.00 * (1 - t_grad) + 0.00 * t_grad,
            0.46 * (1 - t_grad) + 0.67 * t_grad,
            0.76 * (1 - t_grad) + 0.34 * t_grad,
        ], axis=-1)
        waist_band = (v > 0.59) & (v < 0.72)
        top_band = (v > 0.04) & (v < 0.105)
        accent_line = (v > 0.735) & (v < 0.76)
        mask_band = waist_band | top_band | accent_line
        albedo = np.where(mask_band[..., None], stripe_col, albedo)
        rough = np.where(mask_band, 0.22 + fine * 0.04, rough)
        metal = np.where(mask_band, 0.22, metal)

    # Top rain gutter lip & dark lower skirt recess
    gutter = (v > 0.0) & (v < 0.032)
    albedo = np.where(gutter[..., None], np.array([0.52, 0.54, 0.58], dtype=np.float32), albedo)
    height = np.where(gutter, 0.76, height)
    ao *= np.where((v >= 0.032) & (v < 0.055), 0.78, 1.0)

    skirt = v > 0.90
    albedo = np.where(skirt[..., None], albedo * 0.68, albedo)
    ao = np.where(skirt, ao * 0.76, ao)
    height = np.where(skirt, 0.48, height)

    # Subtle stainless horizontal belt-rail rib
    rib = (v > 0.56) & (v < 0.58)
    if mode == "yellow":
        albedo = np.where(rib[..., None], np.array([0.78, 0.80, 0.82], dtype=np.float32), albedo)
        metal = np.where(rib, 0.82, metal)
        rough = np.where(rib, 0.28, rough)
        height = np.where(rib, 0.68, height)

    emissive = np.zeros((H, W, 3), dtype=np.float32)

    # Vertical panel seam lines
    for su in [0.02, 0.25, 0.50, 0.75, 0.98]:
        sm = np.abs(u - su) < 0.0018
        ao = np.where(sm, ao * 0.68, ao)
        height = np.where(sm, 0.44, height)

    # Paint via PIL mask/overlay for crisp rounded windows, brushed stainless doors, warning stripes & LED board
    img_alb = Image.fromarray(np.clip(albedo * 255.0, 0, 255).astype(np.uint8), "RGB")
    img_em = Image.fromarray(np.zeros((H, W, 3), dtype=np.uint8), "RGB")
    img_h = Image.fromarray(np.clip(height * 255.0, 0, 255).astype(np.uint8), "L")
    img_ao = Image.fromarray(np.clip(ao * 255.0, 0, 255).astype(np.uint8), "L")
    img_r = Image.fromarray(np.clip(rough * 255.0, 0, 255).astype(np.uint8), "L")
    img_m = Image.fromarray(np.clip(metal * 255.0, 0, 255).astype(np.uint8), "L")

    d_alb = ImageDraw.Draw(img_alb)
    d_em = ImageDraw.Draw(img_em)
    d_h = ImageDraw.Draw(img_h)
    d_ao = ImageDraw.Draw(img_ao)
    d_r = ImageDraw.Draw(img_r)
    d_m = ImageDraw.Draw(img_m)

    # Helper to draw rounded window with aluminum frame, tinted glass, interior night glow & mullion
    def draw_window(x0, y0, x1, y1, radius=12, split=True):
        # Outer aluminum bezel
        d_alb.rounded_rectangle([x0 - 5, y0 - 5, x1 + 5, y1 + 5], radius=radius + 3, fill=(198, 206, 216))
        d_h.rounded_rectangle([x0 - 5, y0 - 5, x1 + 5, y1 + 5], radius=radius + 3, fill=178)
        d_r.rounded_rectangle([x0 - 5, y0 - 5, x1 + 5, y1 + 5], radius=radius + 3, fill=76)
        d_m.rounded_rectangle([x0 - 5, y0 - 5, x1 + 5, y1 + 5], radius=radius + 3, fill=215)
        d_ao.rounded_rectangle([x0 - 6, y0 - 6, x1 + 6, y1 + 6], radius=radius + 4, outline=130, width=3)

        # Dark rubber gasket + recessed deep tinted glass
        d_alb.rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=(19, 30, 44))
        d_h.rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=78)
        d_r.rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=18)
        d_m.rounded_rectangle([x0, y0, x1, y1], radius=radius, fill=140)

        # Subtle daytime sky sheen inside glass
        mid_y = int(y0 + (y1 - y0) * 0.42)
        d_alb.rounded_rectangle([x0 + 4, y0 + 4, x1 - 4, mid_y], radius=max(4, radius - 4), fill=(36, 54, 78))

        # Night cabin emissive (warm commuter fluorescent interior)
        d_em.rounded_rectangle([x0 + 3, y0 + 3, x1 - 3, y1 - 3], radius=max(4, radius - 3), fill=(255, 224, 158))
        # Subtle seat silhouette along bottom edge of cabin window
        d_em.rectangle([x0 + 6, y1 - 24, x1 - 6, y1 - 4], fill=(120, 88, 52))
        # Subtle overhead ceiling strip highlight
        d_em.rectangle([x0 + 10, y0 + 6, x1 - 10, y0 + 18], fill=(255, 246, 218))

        if split:
            mx = (x0 + x1) // 2
            d_alb.rectangle([mx - 3, y0, mx + 3, y1], fill=(182, 190, 200))
            d_h.rectangle([mx - 3, y0, mx + 3, y1], fill=165)
            d_m.rectangle([mx - 3, y0, mx + 3, y1], fill=210)
            d_em.rectangle([mx - 4, y0, mx + 4, y1], fill=(0, 0, 0))

    # 4 pairs of sliding stainless doors per car side
    door_centers = [148, 384, 640, 876]
    door_hw = 46
    for cx in door_centers:
        dx0, dx1 = cx - door_hw, cx + door_hw
        dy0, dy1 = 68, 456

        # Door recess AO frame
        d_ao.rectangle([dx0 - 4, dy0 - 4, dx1 + 4, dy1 + 2], outline=110, width=5)
        if mode == "yellow":
            # Classic Seibu 2000-series unpainted brushed stainless doors!
            d_alb.rectangle([dx0, dy0, dx1, dy1], fill=(208, 214, 222))
            d_r.rectangle([dx0, dy0, dx1, dy1], fill=82)
            d_m.rectangle([dx0, dy0, dx1, dy1], fill=222)
        else:
            # Modern flush stainless doors with subtle blue/green tint band continuity
            d_alb.rectangle([dx0, dy0, dx1, dy1], fill=(198, 206, 216))
            d_r.rectangle([dx0, dy0, dx1, dy1], fill=76)
            d_m.rectangle([dx0, dy0, dx1, dy1], fill=228)
            d_alb.rectangle([dx0, 304, dx1, 366], fill=(0, 146, 134))
            d_r.rectangle([dx0, 304, dx1, 366], fill=62)
            d_m.rectangle([dx0, 304, dx1, 366], fill=60)

        d_h.rectangle([dx0, dy0, dx1, dy1], fill=136)
        # Center black rubber gasket seam
        d_alb.rectangle([cx - 3, dy0, cx + 3, dy1], fill=(26, 28, 32))
        d_h.rectangle([cx - 3, dy0, cx + 3, dy1], fill=72)
        d_ao.rectangle([cx - 4, dy0, cx + 4, dy1], fill=95)
        d_r.rectangle([cx - 3, dy0, cx + 3, dy1], fill=225)
        d_m.rectangle([cx - 3, dy0, cx + 3, dy1], fill=0)

        # Door windows (left & right leaves)
        draw_window(dx0 + 10, 114, cx - 9, 274, radius=8, split=False)
        draw_window(cx + 9, 114, dx1 - 10, 274, radius=8, split=False)
        # Red/yellow door warning sticker strips
        for sx in [cx - 32, cx + 16]:
            d_alb.rectangle([sx, 252, sx + 16, 260], fill=(220, 44, 44))
            d_alb.rectangle([sx, 260, sx + 16, 265], fill=(250, 204, 21))

    # 3 wide double passenger windows between doors + 2 smaller end windows
    win_spans = [
        (22, 82, False),
        (216, 316, True),
        (456, 568, True),
        (708, 808, True),
        (942, 1002, False),
    ]
    for wx0, wx1, sp in win_spans:
        draw_window(wx0, 108, wx1, 276, radius=13, split=sp)

    # Illuminated Side LED Destination Display above center bay
    lx0, ly0, lx1, ly1 = 468, 56, 556, 86
    d_alb.rectangle([lx0, ly0, lx1, ly1], fill=(14, 18, 24))
    d_h.rectangle([lx0, ly0, lx1, ly1], fill=100)
    d_r.rectangle([lx0, ly0, lx1, ly1], fill=40)
    d_m.rectangle([lx0, ly0, lx1, ly1], fill=40)
    font_led = load_font(15, bold=True)
    led_text = "急行 新宿" if mode == "yellow" else "各停 所沢"
    led_col = (255, 168, 42) if mode == "yellow" else (120, 245, 185)
    d_alb.text((lx0 + 8, ly0 + 5), led_text, fill=led_col, font=font_led)
    d_em.rectangle([lx0 + 2, ly0 + 2, lx1 - 2, ly1 - 2], fill=(20, 16, 12))
    d_em.text((lx0 + 8, ly0 + 5), led_text, fill=led_col, font=font_led)

    # Car number plaque near left lower side
    font_num = load_font(14, bold=True)
    num_col = (18, 24, 34) if mode == "yellow" else (0, 114, 188)
    d_alb.text((28, 386), "2001" if mode == "yellow" else "38101", fill=num_col, font=font_num)

    # Compose final PBR maps with subtle panel grit & brushed stainless texture baked into albedo too
    alb_arr = np.asarray(img_alb, dtype=np.float32)
    h_arr = np.asarray(img_h, dtype=np.float32) / 255.0
    door_band = np.zeros((H, W), dtype=np.float32)
    for cx in door_centers:
        door_band[:, cx - door_hw:cx + door_hw] = 1.0
    alb_arr += ((brush - 0.5) * 18.0 * door_band)[..., None]
    alb_arr += ((rain - 0.5) * 10.0 * (1.0 - door_band))[..., None]
    alb_arr = np.clip(alb_arr, 0, 255)
    h_arr += (brush - 0.5) * 0.055 * door_band

    ao_arr = np.asarray(img_ao, dtype=np.float32)
    r_arr = np.asarray(img_r, dtype=np.float32)
    m_arr = np.asarray(img_m, dtype=np.float32)
    orm_arr = np.stack([ao_arr, r_arr, m_arr], axis=-1)

    save_webp(alb_arr, f"train_{mode}_albedo.webp", quality=88)
    save_webp(height_to_normal(h_arr, strength=4.2, wrap=False), f"train_{mode}_normal.webp", quality=88)
    save_webp(orm_arr, f"train_{mode}_orm.webp", quality=86)
    if mode == "yellow":
        save_webp(np.asarray(img_em, dtype=np.float32), "train_side_emissive.webp", quality=86)


# ---------------------------------------------------------------------------
# 3. Train Front Cab Face (512x512)
# ---------------------------------------------------------------------------
def bake_train_front():
    H, W = 512, 512
    fine = fbm_periodic(H, W, octaves=3, seed=505)
    img_alb = Image.new("RGB", (W, H), (226, 200, 44))
    img_em = Image.new("RGB", (W, H), (0, 0, 0))
    img_h = Image.new("L", (W, H), 145)
    img_ao = Image.new("L", (W, H), 248)
    img_r = Image.new("L", (W, H), 68)
    img_m = Image.new("L", (W, H), 65)

    d_alb = ImageDraw.Draw(img_alb)
    d_em = ImageDraw.Draw(img_em)
    d_h = ImageDraw.Draw(img_h)
    d_ao = ImageDraw.Draw(img_ao)
    d_r = ImageDraw.Draw(img_r)
    d_m = ImageDraw.Draw(img_m)

    # Neutral dark-metallic cab front face (works cleanly with BOTH yellow & smile train!)
    d_alb.rectangle([0, 0, W, H], fill=(42, 48, 58))
    d_r.rectangle([0, 0, W, H], fill=82)
    d_m.rectangle([0, 0, W, H], fill=140)
    # Brushed silver upper brow & lower bumper apron
    d_alb.rectangle([0, 0, W, 62], fill=(210, 216, 224))
    d_m.rectangle([0, 0, W, 62], fill=210)
    d_alb.rectangle([0, 326, W, 412], fill=(204, 212, 222))
    d_m.rectangle([0, 326, W, 412], fill=215)
    d_h.rectangle([0, 326, W, 344], fill=208)

    # Front panoramic cab windshield
    d_alb.rounded_rectangle([34, 72, 478, 256], radius=24, fill=(14, 22, 34), outline=(188, 198, 210), width=7)
    d_h.rounded_rectangle([34, 72, 478, 256], radius=24, fill=88, outline=190, width=7)
    d_r.rounded_rectangle([34, 72, 478, 256], radius=24, fill=18)
    d_m.rounded_rectangle([34, 72, 478, 256], radius=24, fill=165)
    # Sky sheen on upper windshield
    d_alb.rounded_rectangle([46, 84, 466, 152], radius=16, fill=(32, 52, 78))
    # Subtle warm interior cab glow behind windshield
    d_em.rounded_rectangle([54, 128, 458, 240], radius=14, fill=(108, 92, 62))

    # Central emergency gangway door bevel
    d_alb.rectangle([196, 82, 316, 398], outline=(28, 34, 42), width=6)
    d_h.rectangle([196, 82, 316, 398], outline=70, width=6)
    d_ao.rectangle([194, 80, 318, 400], outline=120, width=6)
    # Center gangway window
    d_alb.rounded_rectangle([212, 102, 300, 228], radius=8, fill=(14, 22, 34))
    d_em.rounded_rectangle([218, 108, 294, 222], radius=6, fill=(168, 140, 92))
    # Windshield wipers
    d_alb.line([(92, 252), (168, 158)], fill=(16, 18, 22), width=5)
    d_alb.line([(420, 252), (344, 158)], fill=(16, 18, 22), width=5)

    # Bright LED front destination headsign ("急行 所沢")
    d_alb.rectangle([144, 22, 368, 60], fill=(10, 14, 20))
    d_em.rectangle([146, 24, 366, 58], fill=(18, 14, 10))
    font_head = load_font(26, bold=True)
    d_alb.text((168, 26), "急行  所沢", fill=(255, 178, 52), font=font_head)
    d_em.text((168, 26), "急行  所沢", fill=(255, 186, 62), font=font_head)

    # Headlight & red taillight twin bezels
    for sx in [74, 342]:
        d_alb.rounded_rectangle([sx, 274, sx + 96, 316], radius=12, fill=(28, 32, 38), outline=(185, 194, 204), width=4)
        d_h.rounded_rectangle([sx, 274, sx + 96, 316], radius=12, fill=92, outline=192, width=4)
        d_alb.ellipse([sx + 10, 281, sx + 40, 311], fill=(255, 246, 205))
        d_em.ellipse([sx + 10, 281, sx + 40, 311], fill=(255, 244, 196))
        d_alb.ellipse([sx + 56, 283, sx + 84, 309], fill=(215, 32, 32))
        d_em.ellipse([sx + 56, 283, sx + 84, 309], fill=(235, 38, 38))

    # Lower anti-climber skirt & coupler bay
    d_alb.rectangle([0, 412, W, H], fill=(38, 44, 52))
    d_r.rectangle([0, 412, W, H], fill=145)
    d_m.rectangle([0, 412, W, H], fill=120)
    for ry in range(350, 396, 11):
        d_h.rectangle([16, ry, W - 16, ry + 5], fill=222)
    d_alb.rectangle([206, 424, 306, 488], fill=(20, 24, 30))
    d_h.rectangle([206, 424, 306, 488], fill=52)
    d_ao.rectangle([202, 420, 310, 492], fill=95)

    alb_arr = np.clip(np.asarray(img_alb, dtype=np.float32) + (fine[..., None] - 0.5) * 10.0, 0, 255)
    h_arr = np.asarray(img_h, dtype=np.float32) / 255.0
    orm_arr = np.stack([
        np.asarray(img_ao, dtype=np.float32),
        np.asarray(img_r, dtype=np.float32),
        np.asarray(img_m, dtype=np.float32),
    ], axis=-1)

    save_webp(alb_arr, "train_front_albedo.webp", quality=88)
    save_webp(height_to_normal(h_arr, strength=4.0, wrap=False), "train_front_normal.webp", quality=88)
    save_webp(orm_arr, "train_front_orm.webp", quality=86)
    save_webp(np.asarray(img_em, dtype=np.float32), "train_front_emissive.webp", quality=86)


# ---------------------------------------------------------------------------
# 4. Train Roof Anti-Slip Coating, Walkways & HVAC Louvers (512x512)
# ---------------------------------------------------------------------------
def bake_train_roof():
    H, W = 512, 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / W
    v = yy / H

    grit = fbm_periodic(H, W, octaves=4, seed=606)
    soot = np.exp(-((u - 0.5) / 0.22) ** 2) * (0.4 + 0.6 * grit)

    base = 0.54 + grit * 0.12 - soot * 0.11
    albedo = np.stack([base * 0.99, base * 1.0, base * 1.03], axis=-1)
    height = 0.5 + grit * 0.16
    ao = np.full((H, W), 0.96, dtype=np.float32)
    rough = 0.78 + grit * 0.12
    metal = np.full((H, W), 0.22, dtype=np.float32)

    # Corrugated anti-slip maintenance walkways along both edges
    walk = (u > 0.08) & (u < 0.20) | (u > 0.80) & (u < 0.92)
    corr = np.sin(v * np.pi * 64.0) * 0.5 + 0.5
    albedo = np.where(walk[..., None], albedo * 0.82, albedo)
    height = np.where(walk, 0.58 + corr * 0.14, height)
    rough = np.where(walk, 0.90, rough)

    # Panel transverse joints
    for jv in [0.16, 0.33, 0.50, 0.67, 0.84]:
        jm = np.abs(v - jv) < 0.005
        ao = np.where(jm, ao * 0.68, ao)
        height = np.where(jm, 0.36, height)

    save_webp(albedo * 255.0, "train_roof_albedo.webp", quality=85)
    save_webp(height_to_normal(height, strength=3.6, wrap=True), "train_roof_normal.webp", quality=85)
    save_webp(np.stack([ao, rough, metal], axis=-1) * 255.0, "train_roof_orm.webp", quality=85)


def main():
    bake_track_ballast()
    build_train_side("yellow")
    build_train_side("smile")
    bake_train_front()
    bake_train_roof()
    files = sorted(OUT_DIR.glob("*.webp"))
    tot = sum(f.stat().st_size for f in files)
    print(f"Baked {len(files)} procedural PBR WebP maps -> {OUT_DIR} ({tot/1024:.1f} KB total):")
    for f in files:
        print(f"  {f.name:30s} {f.stat().st_size/1024:5.1f} KB")


if __name__ == "__main__":
    main()
