# -*- coding: utf-8 -*-
"""
zombie-rogue 高品質原生林アセット (forest_trees.glb) 生成スクリプト（Blender 4.5 バッチ用）
ターゲット: iPhone 17 基準 / WebP 圧縮 4〜6MB 目標

設計方針（AAA樹木・SpeedTree・Poly Haven CC0 実物スキャンのハイブリッド定石）:
  1) 樹皮 PBR: Poly Haven CC0 実写樹皮 (pine_bark / bark_willow / bark_brown_02) + 白樺スタイル合成
  2) 枝葉アトラス: Poly Haven CC0 実写枝葉 (fir_tree_01 / island_tree_02 / tree_small_02) から
     単葉・小枝を抽出して高密度 Branch Card へ合成（緑の濃さ・葉脈・実在感を確保）
  3) 一体型バットレス根張り: 独立チューブ（タコ足）を廃止し、主幹メッシュの根元自体が
     5〜6本のうねるバットレスリブへ広がり Z=-0.35m へ滑らかに潜り込む一体造形
  4) 林床実物スキャン: Poly Haven CC0 (fern_02 / shrub_03 / dead_tree_trunk) を自動取得し
     400〜800 tris へデシメート＋適切なサイズ調整（シダ高さ ~1.0m）でそのまま投入
  5) 遠景インポスター LOD: 完成した4樹種を Blender 内で正面・側面から平行投影ベイクし
     各4 tris クロスカード (Tree*_LOD) として同一 GLB に同梱
  6) シェーダー連携ベイク: 葉は球面転写法線、COLOR_0 (R=AO, G=根元苔, B=風揺れ) を全メッシュに付与
  7) WebP 圧縮 (export_image_format='WEBP') で GLB 全体を 4〜6MB 程度へ軽量化

実行例:
  "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" --background --python zombie-rogue/tools/build_forest_trees.py
"""

import json
import math
import os
import random
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
OUT_GLB = REPO_ROOT / "assets" / "models" / "forest_trees.glb"
BARK_CACHE_DIR = SCRIPT_DIR / ".cache" / "polyhaven_bark"
ASSET_CACHE_DIR = SCRIPT_DIR / ".cache" / "polyhaven_assets"
IMPOSTOR_TMP_DIR = SCRIPT_DIR / ".cache" / "impostor_tmp"

USER_AGENT = "zombie-rogue-forest-builder/2.0 (+https://polyhaven.com)"
ATLAS_SIZE = 2048
TILE_SIZE = 1024
NORMAL_ATLAS_SIZE = 1024
NORMAL_TILE_SIZE = 512


# =============================================================================
# 1. Poly Haven CC0 取得ユーティリティ（既存キャッシュ活用＋自動ダウンロード）
# =============================================================================
def _http_get_json(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _http_download(url, dest: Path, timeout=45):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1024:
        return dest
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read()
    tmp.write_bytes(data)
    tmp.replace(dest)
    return dest


def _get_polyhaven_meta(asset_id, cache_dir: Path):
    meta_cache = cache_dir / f"{asset_id}_files.json"
    if meta_cache.exists():
        return json.loads(meta_cache.read_text(encoding="utf-8"))
    meta = _http_get_json(f"https://api.polyhaven.com/files/{asset_id}")
    cache_dir.mkdir(parents=True, exist_ok=True)
    meta_cache.write_text(json.dumps(meta), encoding="utf-8")
    return meta


def _pick_file_url(files_json, keys, res_order=("1k", "2k")):
    for k in keys:
        if k not in files_json:
            continue
        node = files_json[k]
        for res in res_order:
            if res not in node:
                continue
            rnode = node[res]
            for ext in ("png", "jpg", "jpeg"):
                if ext in rnode and isinstance(rnode[ext], dict) and "url" in rnode[ext]:
                    return rnode[ext]["url"], ext
    return None, None


def fetch_polyhaven_bark_set(asset_candidates, tag):
    """Poly Haven から 1 樹種分の CC0 実写樹皮 PBR を取得・キャッシュする。"""
    for asset_id in asset_candidates:
        try:
            files_json = _get_polyhaven_meta(asset_id, BARK_CACHE_DIR)
            alb_url, alb_ext = _pick_file_url(files_json, ("Diffuse", "col", "Albedo"))
            nor_url, nor_ext = _pick_file_url(files_json, ("nor_gl", "Normal", "nor_dx"))
            rgh_url, rgh_ext = _pick_file_url(files_json, ("Rough", "rough", "arm"))
            if not alb_url:
                continue
            alb_path = _http_download(alb_url, BARK_CACHE_DIR / f"{asset_id}_albedo.{alb_ext}")
            nor_path = _http_download(nor_url, BARK_CACHE_DIR / f"{asset_id}_normal.{nor_ext}") if nor_url else None
            rgh_path = _http_download(rgh_url, BARK_CACHE_DIR / f"{asset_id}_rough.{rgh_ext}") if rgh_url else None
            is_dx = ("nor_dx" in (nor_url or ""))
            print(f"[PolyHaven Bark] {tag}: '{asset_id}' (normal={'yes' if nor_path else 'no'}, rough={'yes' if rgh_path else 'no'})")
            return {
                "asset_id": asset_id,
                "albedo": alb_path,
                "normal": nor_path,
                "rough": rgh_path,
                "is_dx": is_dx,
            }
        except Exception as exc:
            print(f"[PolyHaven Bark] {tag} candidate '{asset_id}' failed: {exc}")
    return None


def fetch_polyhaven_foliage_textures(asset_id, patterns):
    """blend 1k の include から枝葉テクスチャ (diff / alpha / nor_gl) のみ単体取得する。"""
    out = {}
    base = ASSET_CACHE_DIR / asset_id
    # まずキャッシュ既存チェック
    if base.exists():
        for key, pat in patterns.items():
            matches = list(base.glob(f"*{pat}*"))
            if matches:
                out[key] = matches[0]
    if len(out) == len(patterns):
        return out
    try:
        meta = _get_polyhaven_meta(asset_id, ASSET_CACHE_DIR)
        inc = meta.get("blend", {}).get("1k", {}).get("blend", {}).get("include", {})
        for rel_name, info in inc.items():
            fname = Path(rel_name).name
            for key, pat in patterns.items():
                if pat in fname and key not in out:
                    dest = base / fname
                    _http_download(info["url"], dest)
                    out[key] = dest
        print(f"[PolyHaven Foliage] {asset_id}: {list(out.keys())}")
    except Exception as exc:
        print(f"[PolyHaven Foliage] {asset_id} failed: {exc}")
    return out


def fetch_polyhaven_blend_asset(asset_id):
    """林床スキャン (fern_02 / shrub_03 / dead_tree_trunk) の blend 1k 一式を取得・キャッシュする。"""
    base = ASSET_CACHE_DIR / asset_id
    blend_path = base / f"{asset_id}.blend"
    if blend_path.exists() and (base / "textures").exists():
        return blend_path
    try:
        meta = _get_polyhaven_meta(asset_id, ASSET_CACHE_DIR)
        bnode = meta["blend"]["1k"]["blend"]
        _http_download(bnode["url"], blend_path)
        for rel_name, info in bnode.get("include", {}).items():
            dest = base / rel_name
            _http_download(info["url"], dest)
        print(f"[PolyHaven Scan] {asset_id}: ready at {blend_path}")
        return blend_path
    except Exception as exc:
        print(f"[PolyHaven Scan] {asset_id} failed: {exc}")
        return None


def load_image_as_numpy(path: Path, size: int = None, is_srgb: bool = True, flip_y: bool = True):
    """Blender ネイティブ画像ローダーで JPG/PNG/EXR を読み込み (H, W, 4) float32 配列で返す。
    flip_y=True で numpy row=0 が画像上端になる（一般的な画像座標系）。"""
    img = bpy.data.images.load(str(path), check_existing=False)
    try:
        img.colorspace_settings.name = "sRGB" if is_srgb else "Non-Color"
        if size is not None:
            if isinstance(size, tuple):
                w, h = size
            else:
                w = h = size
            if img.size[0] != w or img.size[1] != h:
                img.scale(w, h)
        else:
            w, h = img.size[0], img.size[1]
        arr = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        arr = arr.reshape((h, w, 4))
        if flip_y:
            arr = arr[::-1, :, :].copy()
        return arr
    finally:
        bpy.data.images.remove(img)


def resize_numpy_rgba(arr, new_h, new_w):
    """高速バイリニア補間で (H, W, C) float32 配列をリサイズ。"""
    h, w, c = arr.shape
    if h == new_h and w == new_w:
        return arr.copy()
    ys = np.linspace(0, h - 1, new_h, dtype=np.float32)
    xs = np.linspace(0, w - 1, new_w, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, h - 1)
    x1 = np.minimum(x0 + 1, w - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    a = arr[y0[:, None], x0[None, :]]
    b = arr[y0[:, None], x1[None, :]]
    cc = arr[y1[:, None], x0[None, :]]
    d = arr[y1[:, None], x1[None, :]]
    return a * (1 - wx) * (1 - wy) + b * wx * (1 - wy) + cc * (1 - wx) * wy + d * wx * wy


# =============================================================================
# 2. 画像処理・樹皮アトラス・実写 Branch Card 枝葉アトラス生成
# =============================================================================
def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def value_noise_2d(h, w, fy, fx, seed=0):
    rng = np.random.default_rng(seed)
    grid = rng.random((fy, fx), dtype=np.float32)
    ys = np.linspace(0, fy, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, fx, w, endpoint=False, dtype=np.float32)
    iy = np.floor(ys).astype(np.int32)
    ix = np.floor(xs).astype(np.int32)
    dy = ys - iy
    dx = xs - ix
    uy = dy * dy * (3.0 - 2.0 * dy)
    ux = dx * dx * (3.0 - 2.0 * dx)
    iy1 = (iy + 1) % fy
    ix1 = (ix + 1) % fx
    a = grid[iy[:, None], ix[None, :]]
    b = grid[iy[:, None], ix1[None, :]]
    c = grid[iy1[:, None], ix[None, :]]
    d = grid[iy1[:, None], ix1[None, :]]
    return a + (b - a) * ux[None, :] + (c - a) * uy[:, None] + (a - b - c + d) * (uy[:, None] * ux[None, :])


def height_to_normal(height_map, strength=2.5):
    dx = np.roll(height_map, -1, axis=1) - np.roll(height_map, 1, axis=1)
    dy = np.roll(height_map, -1, axis=0) - np.roll(height_map, 1, axis=0)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height_map)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.empty((height_map.shape[0], height_map.shape[1], 3), dtype=np.float32)
    out[..., 0] = nx * inv * 0.5 + 0.5
    out[..., 1] = ny * inv * 0.5 + 0.5
    out[..., 2] = nz * inv * 0.5 + 0.5
    return out


def alpha_bleed(rgba, iterations=18):
    """透過領域のRGBを不透明エッジから外へ滲ませ、ミップマップ時の黒縁・白縁を完全防止する。"""
    rgb = rgba[..., :3].copy()
    mask = rgba[..., 3] > 0.12
    for _ in range(iterations):
        if mask.all():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(mask.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            sr = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            acc += sr * sm[..., None]
            cnt += sm
        fill = (~mask) & (cnt > 0)
        if not fill.any():
            break
        rgb[fill] = acc[fill] / cnt[fill, None]
        mask[fill] = True
    out = rgba.copy()
    out[..., :3] = rgb
    return out


def stylize_birch_from_real(alb_rgba, nor_rgba, rgh_rgba, size=1024):
    """実写樹皮ベースに白樺特有の白い皮肌と横長の暗い皮目を自然に乗算合成する。"""
    lum = alb_rgba[..., 0] * 0.299 + alb_rgba[..., 1] * 0.587 + alb_rgba[..., 2] * 0.114
    lum_n = np.clip((lum - lum.min()) / (lum.max() - lum.min() + 1e-5), 0.0, 1.0)
    lenticel = smoothstep(0.75, 0.92, value_noise_2d(size, size, 88, 10, 777))
    peel = smoothstep(0.78, 0.94, value_noise_2d(size, size, 18, 14, 778))
    white = np.array([0.84, 0.82, 0.78], dtype=np.float32)
    dark = np.array([0.15, 0.13, 0.11], dtype=np.float32)
    tan = np.array([0.52, 0.42, 0.31], dtype=np.float32)
    out = white[None, None, :] * (0.78 + 0.26 * lum_n[..., None])
    out = out * (1.0 - 0.82 * lenticel[..., None]) + dark[None, None, :] * (0.82 * lenticel[..., None])
    out = out * (1.0 - 0.42 * peel[..., None]) + tan[None, None, :] * (0.42 * peel[..., None])
    alb_out = alb_rgba.copy()
    alb_out[..., :3] = np.clip(out, 0.0, 1.0)
    return alb_out, nor_rgba, rgh_rgba


def make_procedural_bark_tile(kind, size=1024, seed=100):
    """オフライン時のフォールバック樹皮 PBR。"""
    n_lo = value_noise_2d(size, size, 12, 28, seed + 1)
    n_mid = value_noise_2d(size, size, 28, 64, seed + 2)
    n_hi = value_noise_2d(size, size, 64, 140, seed + 3)
    furrow = 1.0 - np.abs(n_lo * 2.0 - 1.0)
    crack = smoothstep(0.72, 0.96, furrow * 0.65 + (1.0 - np.abs(n_mid * 2.0 - 1.0)) * 0.35)
    h = np.clip(0.58 * (1.0 - crack) + 0.28 * n_hi + 0.14 * n_mid, 0.0, 1.0)
    if kind == "birch":
        alb = np.full((size, size, 4), [0.80, 0.78, 0.74, 1.0], dtype=np.float32)
        nor = np.concatenate([height_to_normal(h, 1.8), np.ones((size, size, 1), dtype=np.float32)], axis=-1)
        rgh = np.full((size, size, 4), [0.78, 0.78, 0.78, 1.0], dtype=np.float32)
        return stylize_birch_from_real(alb, nor, rgh, size)
    c_hi = np.array([0.28, 0.20, 0.14] if kind == "cedar" else [0.32, 0.29, 0.24], dtype=np.float32)
    c_lo = np.array([0.11, 0.08, 0.06], dtype=np.float32)
    alb = c_lo[None, None, :] + (c_hi - c_lo)[None, None, :] * h[..., None]
    nor = height_to_normal(h, 3.2)
    rough = np.clip(0.84 + 0.12 * crack, 0.55, 0.98)
    return (
        np.concatenate([alb, np.ones((size, size, 1), dtype=np.float32)], axis=-1),
        np.concatenate([nor, np.ones((size, size, 1), dtype=np.float32)], axis=-1),
        np.concatenate([rough[..., None], rough[..., None], rough[..., None], np.ones((size, size, 1), dtype=np.float32)], axis=-1),
    )


def build_bark_atlas():
    """2048px Albedo + 1024px Normal/Roughness の BarkAtlas を生成（軽量化＋高精細両立）。"""
    specs = [
        (0, 0, "cedar",     ["pine_bark", "bark_brown_02", "bark_brown_01"], False),
        (1, 0, "broadleaf", ["bark_willow", "tree_bark_02", "bark_brown_01"], False),
        (0, 1, "birch",     ["bark_willow", "tree_bark_02", "bark_brown_01"], True),
        (1, 1, "dead",      ["bark_brown_02", "tree_bark_02", "bark_brown_01"], False),
    ]
    alb_atlas = np.zeros((ATLAS_SIZE, ATLAS_SIZE, 4), dtype=np.float32)
    nor_atlas = np.zeros((NORMAL_ATLAS_SIZE, NORMAL_ATLAS_SIZE, 4), dtype=np.float32)
    rgh_atlas = np.zeros((NORMAL_ATLAS_SIZE, NORMAL_ATLAS_SIZE, 4), dtype=np.float32)
    source_report = {}

    for col, row, kind, candidates, birch_fx in specs:
        ph = fetch_polyhaven_bark_set(candidates, kind)
        if ph is not None:
            try:
                alb = load_image_as_numpy(ph["albedo"], TILE_SIZE, is_srgb=True, flip_y=True)
                nor = load_image_as_numpy(ph["normal"], NORMAL_TILE_SIZE, is_srgb=False, flip_y=True) if ph["normal"] else None
                rgh = load_image_as_numpy(ph["rough"], NORMAL_TILE_SIZE, is_srgb=False, flip_y=True) if ph["rough"] else None
                if nor is None:
                    alb_s = resize_numpy_rgba(alb, NORMAL_TILE_SIZE, NORMAL_TILE_SIZE)
                    lum = alb_s[..., 0] * 0.299 + alb_s[..., 1] * 0.587 + alb_s[..., 2] * 0.114
                    nor = np.concatenate([height_to_normal(lum, 2.4), np.ones((NORMAL_TILE_SIZE, NORMAL_TILE_SIZE, 1), dtype=np.float32)], axis=-1)
                elif ph["is_dx"]:
                    nor[..., 1] = 1.0 - nor[..., 1]
                if rgh is None:
                    rgh = np.full((NORMAL_TILE_SIZE, NORMAL_TILE_SIZE, 4), 0.85, dtype=np.float32)
                    rgh[..., 3] = 1.0
                if birch_fx and "birch" not in ph["asset_id"].lower():
                    alb, _, _ = stylize_birch_from_real(alb, alb, alb, TILE_SIZE)
                elif kind == "cedar":
                    # 原生林の湿った針葉樹樹皮：やや深く落ち着いた赤褐色へ微補正
                    alb[..., :3] = np.clip(alb[..., :3] * np.array([0.88, 0.85, 0.80]), 0.0, 1.0)
                elif kind == "dead":
                    gray = (alb[..., 0] * 0.299 + alb[..., 1] * 0.587 + alb[..., 2] * 0.114)[..., None]
                    alb[..., :3] = np.clip(alb[..., :3] * 0.62 + gray * 0.38 * np.array([1.02, 0.98, 0.92]), 0.0, 1.0)
                source_report[kind] = f"PolyHaven CC0 ({ph['asset_id']})"
            except Exception as exc:
                print(f"[BarkAtlas] load failed for {kind}: {exc}")
                alb, nor_f, rgh_f = make_procedural_bark_tile(kind, TILE_SIZE, seed=100 + row * 10 + col)
                nor = resize_numpy_rgba(nor_f, NORMAL_TILE_SIZE, NORMAL_TILE_SIZE)
                rgh = resize_numpy_rgba(rgh_f, NORMAL_TILE_SIZE, NORMAL_TILE_SIZE)
                source_report[kind] = "Procedural Fallback"
        else:
            alb, nor_f, rgh_f = make_procedural_bark_tile(kind, TILE_SIZE, seed=100 + row * 10 + col)
            nor = resize_numpy_rgba(nor_f, NORMAL_TILE_SIZE, NORMAL_TILE_SIZE)
            rgh = resize_numpy_rgba(rgh_f, NORMAL_TILE_SIZE, NORMAL_TILE_SIZE)
            source_report[kind] = "Procedural Fallback"

        alb_atlas[row * TILE_SIZE:(row + 1) * TILE_SIZE, col * TILE_SIZE:(col + 1) * TILE_SIZE] = alb
        nor_atlas[row * NORMAL_TILE_SIZE:(row + 1) * NORMAL_TILE_SIZE, col * NORMAL_TILE_SIZE:(col + 1) * NORMAL_TILE_SIZE] = nor
        rgh_atlas[row * NORMAL_TILE_SIZE:(row + 1) * NORMAL_TILE_SIZE, col * NORMAL_TILE_SIZE:(col + 1) * NORMAL_TILE_SIZE] = rgh

    return alb_atlas, nor_atlas, rgh_atlas, source_report


# ---- 実写パーツ抽出＆SpeedTree式 Branch Card コンポジットエンジン ----
def _composite_stamp(dst_rgba, dst_nor, src_rgba, src_nor, cx, cy, scale_x, scale_y, angle_rad, tint=(1.0, 1.0, 1.0), flip_x=False):
    """実写枝葉パッチ (src_rgba, src_nor) を回転・スケール・色補正して dst へアルファ合成する。"""
    H, W, _ = dst_rgba.shape
    sh, sw, _ = src_rgba.shape
    out_w = max(4, int(round(sw * scale_x)))
    out_h = max(4, int(round(sh * scale_y)))
    half_diag = int(math.ceil(0.5 * math.hypot(out_w, out_h))) + 2

    min_x = max(0, int(cx) - half_diag)
    max_x = min(W, int(cx) + half_diag + 1)
    min_y = max(0, int(cy) - half_diag)
    max_y = min(H, int(cy) + half_diag + 1)
    if min_x >= max_x or min_y >= max_y:
        return

    yy, xx = np.mgrid[min_y:max_y, min_x:max_x]
    dx = (xx - cx).astype(np.float32)
    dy = (yy - cy).astype(np.float32)
    ca = math.cos(-angle_rad)
    sa = math.sin(-angle_rad)
    rx = dx * ca - dy * sa
    ry = dx * sa + dy * ca

    # src 座標系（中心原点）
    u = rx / (scale_x + 1e-6) + (sw - 1) * 0.5
    v = ry / (scale_y + 1e-6) + (sh - 1) * 0.5
    if flip_x:
        u = (sw - 1) - u

    valid = (u >= 0.0) & (u <= sw - 1.001) & (v >= 0.0) & (v <= sh - 1.001)
    if not np.any(valid):
        return

    u_c = np.clip(u, 0.0, sw - 1.001)
    v_c = np.clip(v, 0.0, sh - 1.001)
    x0 = np.floor(u_c).astype(np.int32)
    y0 = np.floor(v_c).astype(np.int32)
    x1 = np.minimum(x0 + 1, sw - 1)
    y1 = np.minimum(y0 + 1, sh - 1)
    wx = (u_c - x0)[..., None]
    wy = (v_c - y0)[..., None]

    # バイリニアサンプル
    s_rgba = (
        src_rgba[y0, x0] * (1 - wx) * (1 - wy)
        + src_rgba[y0, x1] * wx * (1 - wy)
        + src_rgba[y1, x0] * (1 - wx) * wy
        + src_rgba[y1, x1] * wx * wy
    )
    a = np.where(valid, s_rgba[..., 3], 0.0)
    if not np.any(a > 0.02):
        return

    rgb = np.clip(s_rgba[..., :3] * np.array(tint, dtype=np.float32)[None, None, :], 0.0, 1.0)
    sub = dst_rgba[min_y:max_y, min_x:max_x]
    dst_a = sub[..., 3]
    out_a = a + dst_a * (1.0 - a)
    inv_a = 1.0 / (out_a + 1e-6)
    sub[..., :3] = (rgb * a[..., None] + sub[..., :3] * (dst_a * (1.0 - a))[..., None]) * inv_a[..., None]
    sub[..., 3] = out_a

    if src_nor is not None and dst_nor is not None:
        s_nor = (
            src_nor[y0, x0] * (1 - wx) * (1 - wy)
            + src_nor[y0, x1] * wx * (1 - wy)
            + src_nor[y1, x0] * (1 - wx) * wy
            + src_nor[y1, x1] * wx * wy
        )
        # タンジェント空間法線の XY を回転補正
        nx = s_nor[..., 0] * 2.0 - 1.0
        ny = s_nor[..., 1] * 2.0 - 1.0
        nz = s_nor[..., 2] * 2.0 - 1.0
        if flip_x:
            nx = -nx
        c_r, s_r = math.cos(angle_rad), math.sin(angle_rad)
        rnx = nx * c_r - ny * s_r
        rny = nx * s_r + ny * c_r
        n_rgb = np.stack([rnx * 0.5 + 0.5, rny * 0.5 + 0.5, nz * 0.5 + 0.5], axis=-1)
        sub_n = dst_nor[min_y:max_y, min_x:max_x]
        m = (a > 0.25)[..., None]
        sub_n[..., :3] = np.where(m, n_rgb, sub_n[..., :3])


def _draw_twig_line(rgba, nor, x0, y0, x1, y1, r0, r1, col):
    """Branch Card 用の細い木質小枝を描く。"""
    H, W, _ = rgba.shape
    pad = int(math.ceil(max(r0, r1))) + 2
    min_x = max(0, int(min(x0, x1)) - pad)
    max_x = min(W, int(max(x0, x1)) + pad + 1)
    min_y = max(0, int(min(y0, y1)) - pad)
    max_y = min(H, int(max(y0, y1)) + pad + 1)
    if min_x >= max_x or min_y >= max_y:
        return
    yy, xx = np.mgrid[min_y:max_y, min_x:max_x]
    dx, dy = x1 - x0, y1 - y0
    l2 = dx * dx + dy * dy + 1e-6
    t = np.clip(((xx - x0) * dx + (yy - y0) * dy) / l2, 0.0, 1.0)
    dist = np.hypot(xx - (x0 + t * dx), yy - (y0 + t * dy))
    rad = r0 + (r1 - r0) * t
    a = 1.0 - smoothstep(rad - 1.0, rad + 0.8, dist)
    if not np.any(a > 0.02):
        return
    cyl = np.sqrt(np.clip(1.0 - (dist / (rad + 1e-4)) ** 2, 0.0, 1.0))
    shade = 0.65 + 0.35 * cyl
    sub = rgba[min_y:max_y, min_x:max_x]
    dst_a = sub[..., 3]
    out_a = a + dst_a * (1.0 - a)
    inv_a = 1.0 / (out_a + 1e-6)
    for c in range(3):
        sub[..., c] = (col[c] * shade * a + sub[..., c] * dst_a * (1.0 - a)) * inv_a
    sub[..., 3] = out_a


def _extract_crop(rgba, nor, y0f, y1f, x0f, x1f, alpha_thresh=0.15):
    """正規化座標 (0..1) からタイトなバウンディングボックスで実写パーツを切り抜く。"""
    H, W, _ = rgba.shape
    y0, y1 = int(y0f * H), int(y1f * H)
    x0, x1 = int(x0f * W), int(x1f * W)
    sub_r = rgba[y0:y1, x0:x1].copy()
    sub_n = nor[y0:y1, x0:x1].copy() if nor is not None else None
    ys, xs = np.where(sub_r[..., 3] > alpha_thresh)
    if len(ys) < 16:
        return None, None
    py0, py1 = max(0, ys.min() - 2), min(sub_r.shape[0], ys.max() + 3)
    px0, px1 = max(0, xs.min() - 2), min(sub_r.shape[1], xs.max() + 3)
    return sub_r[py0:py1, px0:px1], (sub_n[py0:py1, px0:px1] if sub_n is not None else None)


def _extract_connected_leaves(rgba, nor, x_max_frac=1.0, min_pixels=400):
    """アルファマスクの連結成分から個別の実写単葉を自動抽出する（BFS）。"""
    H, W, _ = rgba.shape
    w_lim = int(W * x_max_frac)
    mask = (rgba[:, :w_lim, 3] > 0.35)
    # 4倍ダウンサンプルで高速ラベリング
    ds = 4
    sm = mask[::ds, ::ds]
    sh, sw = sm.shape
    vis = np.zeros_like(sm, dtype=bool)
    crops = []
    for y in range(sh):
        for x in range(sw):
            if not sm[y, x] or vis[y, x]:
                continue
            stack = [(y, x)]
            vis[y, x] = True
            miny = maxy = y
            minx = maxx = x
            cnt = 0
            while stack:
                cy, cx = stack.pop()
                cnt += 1
                if cy < miny: miny = cy
                if cy > maxy: maxy = cy
                if cx < minx: minx = cx
                if cx > maxx: maxx = cx
                for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < sh and 0 <= nx < sw and sm[ny, nx] and not vis[ny, nx]:
                        vis[ny, nx] = True
                        stack.append((ny, nx))
            if cnt * ds * ds >= min_pixels:
                py0 = max(0, miny * ds - 4)
                py1 = min(H, (maxy + 1) * ds + 4)
                px0 = max(0, minx * ds - 4)
                px1 = min(w_lim, (maxx + 1) * ds + 4)
                crops.append((rgba[py0:py1, px0:px1].copy(), nor[py0:py1, px0:px1].copy() if nor is not None else None))
    return crops


def _grade_forest_green(rgba, sat_boost=1.22, brighten=1.12, green_shift=(0.84, 1.18, 0.74), force_green=False):
    """原生林コンセプトアート向けに、濃く鮮やかで深みのあるフォレストグリーンへ補正する。"""
    out = rgba.copy()
    rgb = out[..., :3]
    if force_green:
        # 赤・紫寄りの低木スキャンを原生林の自然な濃緑へ変換（明暗・葉脈テクスチャは維持）
        lum = rgb[..., 0] * 0.35 + rgb[..., 1] * 0.50 + rgb[..., 2] * 0.15
        rgb = np.stack([lum * 0.58, lum * 1.12, lum * 0.44], axis=-1)
    lum = (rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114)[..., None]
    rgb = lum + (rgb - lum) * sat_boost
    rgb = rgb * np.array(green_shift, dtype=np.float32)[None, None, :] * brighten
    out[..., :3] = np.clip(rgb, 0.0, 1.0)
    return out


def _build_cedar_real_tile(S=1024):
    """fir_tree_01 実写針葉小枝から高密度・立体的なモミ/スギ Branch Card (opaque ~55%) を合成。"""
    tex = fetch_polyhaven_foliage_textures("fir_tree_01", {
        "diff": "twig_diff_1k",
        "alpha": "twig_alpha_1k",
        "nor": "twig_nor_gl_1k",
    })
    if "diff" not in tex or "alpha" not in tex:
        return None, None

    diff = load_image_as_numpy(tex["diff"], 1024, is_srgb=True, flip_y=True)
    alp = load_image_as_numpy(tex["alpha"], 1024, is_srgb=False, flip_y=True)
    nor = load_image_as_numpy(tex["nor"], 1024, is_srgb=False, flip_y=True) if "nor" in tex else None
    src = diff.copy()
    src[..., 3] = np.clip(alp[..., 0], 0.0, 1.0)
    src = _grade_forest_green(src, sat_boost=1.30, brighten=1.22, green_shift=(0.82, 1.16, 0.74))

    regions = [
        (0.39, 0.80, 0.27, 0.66),
        (0.43, 0.86, 0.62, 0.94),
        (0.01, 0.41, 0.63, 0.96),
        (0.03, 0.37, 0.18, 0.44),
    ]
    sprays = []
    for r in regions:
        cr, cn = _extract_crop(src, nor, *r)
        if cr is not None:
            sprays.append((cr, cn))
    if not sprays:
        return None, None

    dst = np.zeros((S, S, 4), dtype=np.float32)
    dst_n = np.full((S, S, 4), [0.5, 0.5, 1.0, 1.0], dtype=np.float32)
    rng = np.random.default_rng(101)

    wood = (0.22, 0.16, 0.11)
    _draw_twig_line(dst, dst_n, S * 0.50, S * 0.96, S * 0.50, S * 0.10, 9.0, 2.5, wood)

    # 2層構成（奥の濃い影層 → 手前の明るい日向層）でしっかりボリュームを出す
    for layer in range(2):
        shade_l = 0.78 if layer == 0 else 1.08
        for i in range(13):
            t = i / 12.0
            by = S * (0.88 - t * 0.72)
            span = S * (0.31 * (1.0 - 0.50 * t) + 0.05)
            for side in (-1, 1):
                sp_r, sp_n = sprays[(i + layer + (0 if side < 0 else 1)) % len(sprays)]
                ang = side * (0.82 - 0.42 * t + rng.uniform(-0.18, 0.18))
                sc = (0.95 + 0.30 * (1.0 - t)) * rng.uniform(0.92, 1.16)
                cx = S * 0.50 + side * span * rng.uniform(0.55, 1.02)
                cy = by + rng.uniform(-18, 18)
                v = shade_l * rng.uniform(0.86, 1.14) * (0.88 + 0.20 * t)
                _composite_stamp(dst, dst_n, sp_r, sp_n, cx, cy, sc, sc, ang,
                                 tint=(v * 0.95, v * 1.04, v * 0.92), flip_x=(side < 0))

    # 中央軸に沿って上向きに5層重ね
    for i, (ty, sc) in enumerate([(0.80, 1.05), (0.64, 1.02), (0.48, 0.96), (0.32, 0.88), (0.18, 0.78)]):
        sp_r, sp_n = sprays[i % len(sprays)]
        v = 0.96 + 0.18 * (1.0 - ty)
        _composite_stamp(dst, dst_n, sp_r, sp_n, S * 0.50 + rng.uniform(-14, 14), S * ty,
                         sc, sc, rng.uniform(-0.16, 0.16), tint=(v * 0.96, v * 1.05, v * 0.94))

    return alpha_bleed(dst, 18), dst_n


def _build_broadleaf_real_tile(S=1024):
    """island_tree_02 実写単葉8枚から濃緑の広葉樹 Branch Card (opaque ~55%) を合成。"""
    tex = fetch_polyhaven_foliage_textures("island_tree_02", {
        "diff": "leaves_diff_1k",
        "alpha": "leaves_alpha_1k",
        "nor": "leaves_nor_gl_1k",
    })
    if "diff" not in tex or "alpha" not in tex:
        return None, None

    diff = load_image_as_numpy(tex["diff"], 1024, is_srgb=True, flip_y=True)
    alp = load_image_as_numpy(tex["alpha"], 1024, is_srgb=False, flip_y=True)
    nor = load_image_as_numpy(tex["nor"], 1024, is_srgb=False, flip_y=True) if "nor" in tex else None
    src = diff.copy()
    src[..., 3] = np.clip(alp[..., 0], 0.0, 1.0)
    src = _grade_forest_green(src, sat_boost=1.28, brighten=1.26, green_shift=(0.84, 1.18, 0.72))

    leaves = _extract_connected_leaves(src, nor, x_max_frac=1.0, min_pixels=1200)
    if not leaves:
        return None, None

    dst = np.zeros((S, S, 4), dtype=np.float32)
    dst_n = np.full((S, S, 4), [0.5, 0.5, 1.0, 1.0], dtype=np.float32)
    rng = np.random.default_rng(202)

    wood = (0.22, 0.17, 0.12)
    _draw_twig_line(dst, dst_n, S * 0.50, S * 0.95, S * 0.50, S * 0.14, 8.0, 2.2, wood)
    twigs = [(S * 0.50, S * 0.86, S * 0.50, S * 0.14, -math.pi * 0.5)]
    for i in range(10):
        t = 0.06 + i * 0.082
        bx = S * 0.50 + rng.uniform(-10, 10)
        by = S * (0.88 - t * 0.70)
        side = -1 if i % 2 == 0 else 1
        ang = -math.pi * 0.5 + side * rng.uniform(0.45, 1.08)
        tlen = S * rng.uniform(0.26, 0.38) * (1.05 - 0.35 * t)
        ex = bx + math.cos(ang) * tlen
        ey = by + math.sin(ang) * tlen
        _draw_twig_line(dst, dst_n, bx, by, ex, ey, 4.0, 1.3, wood)
        twigs.append((bx, by, ex, ey, ang))

    # 実写単葉を 2 層（奥の影葉 → 手前の日向葉）で計 ~175 枚配置
    for layer in range(2):
        l_tint_base = 0.78 if layer == 0 else 1.10
        for bx, by, ex, ey, tang in twigs:
            for _ in range(8):
                u = rng.uniform(0.08, 1.06)
                lx = bx + (ex - bx) * u + rng.uniform(-42, 42)
                ly = by + (ey - by) * u + rng.uniform(-42, 42)
                lf_r, lf_n = leaves[int(rng.integers(0, len(leaves)))]
                rot = (tang + math.pi * 0.5) + rng.uniform(-1.25, 1.25)
                sc = rng.uniform(0.46, 0.68) * (0.90 + 0.18 * u)
                v = l_tint_base * rng.uniform(0.86, 1.16)
                warm = rng.uniform(-0.04, 0.07)
                _composite_stamp(dst, dst_n, lf_r, lf_n, lx, ly, sc, sc, rot,
                                 tint=(v * (1.0 + warm), v * 1.05, v * (0.92 - warm * 0.5)),
                                 flip_x=bool(rng.integers(0, 2)))

    return alpha_bleed(dst, 18), dst_n


def _build_birch_real_tile(S=1024):
    """tree_small_02 実写小枝＋小葉から軽やかで充実した白樺 Branch Card (opaque ~55%) を合成。"""
    tex = fetch_polyhaven_foliage_textures("tree_small_02", {
        "diff": "leaves_diff_1k",
        "alpha": "leaves_alpha_1k",
        "nor": "leaves_nor_gl_1k",
    })
    if "diff" not in tex or "alpha" not in tex:
        return None, None

    diff = load_image_as_numpy(tex["diff"], 1024, is_srgb=True, flip_y=True)
    alp = load_image_as_numpy(tex["alpha"], 1024, is_srgb=False, flip_y=True)
    nor = load_image_as_numpy(tex["nor"], 1024, is_srgb=False, flip_y=True) if "nor" in tex else None
    src = diff.copy()
    src[..., 3] = np.clip(alp[..., 0], 0.0, 1.0)
    src = _grade_forest_green(src, sat_boost=1.34, brighten=1.22, green_shift=(0.98, 1.18, 0.72))

    sprig_r, sprig_n = _extract_crop(src, nor, 0.03, 0.69, 0.53, 0.86)
    leaves = _extract_connected_leaves(src, nor, x_max_frac=0.48, min_pixels=800)
    if sprig_r is None and not leaves:
        return None, None

    dst = np.zeros((S, S, 4), dtype=np.float32)
    dst_n = np.full((S, S, 4), [0.5, 0.5, 1.0, 1.0], dtype=np.float32)
    rng = np.random.default_rng(303)

    wood = (0.28, 0.23, 0.18)
    _draw_twig_line(dst, dst_n, S * 0.50, S * 0.95, S * 0.50, S * 0.12, 6.0, 1.6, wood)

    if sprig_r is not None:
        placements = [
            (0.50, 0.44, 1.02, 0.0, False, 1.06),
            (0.30, 0.58, 0.92, -0.62, True, 0.94),
            (0.70, 0.56, 0.92, 0.60, False, 0.96),
            (0.32, 0.34, 0.84, -0.38, False, 1.08),
            (0.68, 0.34, 0.84, 0.40, True, 1.08),
            (0.48, 0.66, 0.88, 0.18, True, 0.88),
            (0.52, 0.24, 0.76, -0.15, False, 1.12),
        ]
        for px, py, sc, ang, fx, v in placements:
            _composite_stamp(dst, dst_n, sprig_r, sprig_n, S * px, S * py, sc, sc, ang,
                             tint=(v, v * 1.04, v * 0.92), flip_x=fx)

    if leaves:
        for _ in range(78):
            r = rng.uniform(0.04, 0.42) * S
            th = rng.uniform(0, 2.0 * math.pi)
            lx = S * 0.50 + math.cos(th) * r * 1.05
            ly = S * 0.48 + math.sin(th) * r * 1.02
            lf_r, lf_n = leaves[int(rng.integers(0, len(leaves)))]
            sc = rng.uniform(0.44, 0.68)
            v = rng.uniform(0.86, 1.18)
            _composite_stamp(dst, dst_n, lf_r, lf_n, lx, ly, sc, sc, rng.uniform(-math.pi, math.pi),
                             tint=(v, v * 1.05, v * 0.90), flip_x=bool(rng.integers(0, 2)))

    return alpha_bleed(dst, 18), dst_n


def _make_fallback_foliage_tile(kind, S=1024):
    """ネットワーク不可時のみの簡易フォールバック。"""
    rgba = np.zeros((S, S, 4), dtype=np.float32)
    nor = np.full((S, S, 4), [0.5, 0.5, 1.0, 1.0], dtype=np.float32)
    col = (0.10, 0.24, 0.08) if kind == "cedar" else ((0.18, 0.34, 0.11) if kind == "broadleaf" else (0.28, 0.44, 0.14))
    _draw_twig_line(rgba, nor, S * 0.5, S * 0.95, S * 0.5, S * 0.1, 8, 2, (0.18, 0.13, 0.09))
    yy, xx = np.mgrid[0:S, 0:S]
    d = np.hypot((xx - S * 0.5) / (S * 0.38), (yy - S * 0.48) / (S * 0.42))
    n = value_noise_2d(S, S, 18, 18, 55)
    m = (d + (n - 0.5) * 0.45) < 0.92
    rgba[m, 0] = col[0] * (0.7 + 0.5 * n[m])
    rgba[m, 1] = col[1] * (0.7 + 0.5 * n[m])
    rgba[m, 2] = col[2] * (0.7 + 0.5 * n[m])
    rgba[m, 3] = 1.0
    return alpha_bleed(rgba, 12), nor


def build_foliage_atlas():
    """2048px Albedo+Alpha + 1024px Normal の FoliageAtlas（実写 Branch Card 合成）。
    レイアウト (2x2):
      (0,0) Cedar (fir_tree_01)     | (1,0) Broadleaf (island_tree_02)
      (0,1) Birch (tree_small_02)   | (1,1) Cedar Alt (回転・色変化バリエーション)
    """
    alb_atlas = np.zeros((ATLAS_SIZE, ATLAS_SIZE, 4), dtype=np.float32)
    nor_atlas = np.full((NORMAL_ATLAS_SIZE, NORMAL_ATLAS_SIZE, 4), [0.5, 0.5, 1.0, 1.0], dtype=np.float32)
    fol_sources = {}

    builders = [
        (0, 0, "cedar",     _build_cedar_real_tile,     "PolyHaven CC0 (fir_tree_01)"),
        (1, 0, "broadleaf", _build_broadleaf_real_tile, "PolyHaven CC0 (island_tree_02)"),
        (0, 1, "birch",     _build_birch_real_tile,     "PolyHaven CC0 (tree_small_02)"),
    ]
    cedar_cache = None
    for col, row, name, fn, label in builders:
        rgba, nor = fn(TILE_SIZE)
        if rgba is None:
            rgba, nor = _make_fallback_foliage_tile(name, TILE_SIZE)
            label = "Procedural Fallback"
        if name == "cedar":
            cedar_cache = (rgba, nor)
        cov = float((rgba[..., 3] > 0.42).mean())
        print(f"[FoliageAtlas] {name:10s}: {label} (opaque={cov * 100:4.1f}%)")
        fol_sources[name] = label
        alb_atlas[row * TILE_SIZE:(row + 1) * TILE_SIZE, col * TILE_SIZE:(col + 1) * TILE_SIZE] = rgba
        nor_s = resize_numpy_rgba(nor, NORMAL_TILE_SIZE, NORMAL_TILE_SIZE)
        nor_atlas[row * NORMAL_TILE_SIZE:(row + 1) * NORMAL_TILE_SIZE, col * NORMAL_TILE_SIZE:(col + 1) * NORMAL_TILE_SIZE] = nor_s

    # (1,1) は針葉樹の濃い陰影バリエーション（左右反転＋微暗め）
    if cedar_cache is not None:
        c_r, c_n = cedar_cache
        alt_r = c_r[:, ::-1, :].copy()
        alt_r[..., :3] = np.clip(alt_r[..., :3] * 0.88, 0.0, 1.0)
        alt_n = resize_numpy_rgba(c_n[:, ::-1, :], NORMAL_TILE_SIZE, NORMAL_TILE_SIZE)
        alt_n[..., 0] = 1.0 - alt_n[..., 0]
        alb_atlas[TILE_SIZE:ATLAS_SIZE, TILE_SIZE:ATLAS_SIZE] = alt_r
        nor_atlas[NORMAL_TILE_SIZE:NORMAL_ATLAS_SIZE, NORMAL_TILE_SIZE:NORMAL_ATLAS_SIZE] = alt_n

    return alb_atlas, nor_atlas, fol_sources


def numpy_to_blender_image(name, arr_rgba, is_srgb=True):
    h, w, _ = arr_rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = "sRGB" if is_srgb else "Non-Color"
    flipped = np.ascontiguousarray(arr_rgba[::-1, :, :]).ravel()
    img.pixels.foreach_set(flipped)
    img.pack()
    return img


def make_materials(bark_alb, bark_nor, bark_rgh, fol_alb, fol_nor):
    # 1. BarkAtlas
    mat_bark = bpy.data.materials.new("BarkAtlas")
    mat_bark.use_nodes = True
    nt = mat_bark.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.22
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_ba = nt.nodes.new("ShaderNodeTexImage")
    tex_ba.image = bark_alb
    nt.links.new(tex_ba.outputs["Color"], bsdf.inputs["Base Color"])

    tex_br = nt.nodes.new("ShaderNodeTexImage")
    tex_br.image = bark_rgh
    nt.links.new(tex_br.outputs["Color"], bsdf.inputs["Roughness"])

    tex_bn = nt.nodes.new("ShaderNodeTexImage")
    tex_bn.image = bark_nor
    nmap_b = nt.nodes.new("ShaderNodeNormalMap")
    nmap_b.inputs["Strength"].default_value = 1.0
    nt.links.new(tex_bn.outputs["Color"], nmap_b.inputs["Color"])
    nt.links.new(nmap_b.outputs["Normal"], bsdf.inputs["Normal"])

    # 2. FoliageAtlas
    mat_fol = bpy.data.materials.new("FoliageAtlas")
    mat_fol.use_nodes = True
    if hasattr(mat_fol, "blend_method"):
        mat_fol.blend_method = "CLIP"
    if hasattr(mat_fol, "alpha_threshold"):
        mat_fol.alpha_threshold = 0.40
    mat_fol.use_backface_culling = False
    nt2 = mat_fol.node_tree
    nt2.nodes.clear()
    out2 = nt2.nodes.new("ShaderNodeOutputMaterial")
    bsdf2 = nt2.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf2.inputs["Roughness"].default_value = 0.84
    if "Specular IOR Level" in bsdf2.inputs:
        bsdf2.inputs["Specular IOR Level"].default_value = 0.10
    nt2.links.new(bsdf2.outputs["BSDF"], out2.inputs["Surface"])

    tex_fa = nt2.nodes.new("ShaderNodeTexImage")
    tex_fa.image = fol_alb
    nt2.links.new(tex_fa.outputs["Color"], bsdf2.inputs["Base Color"])
    nt2.links.new(tex_fa.outputs["Alpha"], bsdf2.inputs["Alpha"])

    tex_fn = nt2.nodes.new("ShaderNodeTexImage")
    tex_fn.image = fol_nor
    nmap_f = nt2.nodes.new("ShaderNodeNormalMap")
    nmap_f.inputs["Strength"].default_value = 0.70
    nt2.links.new(tex_fn.outputs["Color"], nmap_f.inputs["Color"])
    nt2.links.new(nmap_f.outputs["Normal"], bsdf2.inputs["Normal"])

    return mat_bark, mat_fol


# =============================================================================
# 3. 3D 樹木ビルダー（一体型バットレス根張り・交差湾曲葉カード・球面転写法線）
# =============================================================================
def tile_uv(u, v, tile_col, tile_row, margin=0.012):
    u0 = tile_col * 0.5 + margin
    u1 = (tile_col + 1) * 0.5 - margin
    v0 = (1 - tile_row) * 0.5 + margin
    v1 = (2 - tile_row) * 0.5 - margin
    return u0 + (u1 - u0) * max(0.0, min(1.0, u)), v0 + (v1 - v0) * max(0.0, min(1.0, v))


def _ortho_frame(tangent: Vector):
    t = tangent.normalized()
    ref = Vector((1.0, 0.0, 0.0)) if abs(t.z) > 0.92 else Vector((0.0, 0.0, 1.0))
    n = t.cross(ref).normalized()
    b = t.cross(n).normalized()
    return n, b


def add_branch_tube(
    bm, uv_layer, col_layer,
    points, radii, sides,
    tile_col, tile_row,
    u_repeat=1.0, v_repeat=1.0,
    flute_amp=0.0, flute_freq=5,
    buttress_count=0, buttress_amp=0.0, buttress_height=1.8, buttress_seed=0.0,
    ao_range=(0.45, 0.95), moss_fn=None, sway_fn=None,
    cap_end=False,
):
    """滑らかにテーパー・うねりするチューブ。
    buttress_count > 0 のとき、主幹下端 (Z=-0.35m..buttress_height) 自体が
    うねるバットレス根張りへ一体拡張する（独立タコ足チューブを完全廃止）。"""
    rings = []
    n_pts = len(points)
    cum_len = [0.0]
    for i in range(1, n_pts):
        cum_len.append(cum_len[-1] + (points[i] - points[i - 1]).length)
    total_len = max(cum_len[-1], 1e-4)

    # 各バットレスリブのわずかな角度オフセットと強弱を事前計算
    rib_angles = []
    if buttress_count > 0:
        r_rng = random.Random(int(buttress_seed * 1000) + 17)
        for bi in range(buttress_count):
            a = (2.0 * math.pi * bi) / buttress_count + r_rng.uniform(-0.22, 0.22)
            w = r_rng.uniform(0.75, 1.25)
            twist = r_rng.uniform(-0.35, 0.35)
            rib_angles.append((a, w, twist))

    for i, (pt, rad) in enumerate(zip(points, radii)):
        if i == 0:
            tan = points[1] - points[0]
        elif i == n_pts - 1:
            tan = points[-1] - points[-2]
        else:
            tan = points[i + 1] - points[i - 1]
        n_vec, b_vec = _ortho_frame(tan)
        frac = cum_len[i] / total_len
        ring = []
        # バットレス減衰係数（Z=-0.35m で最大、buttress_height で 0）
        b_env = 0.0
        if buttress_count > 0 and pt.z < buttress_height:
            z_norm = max(0.0, (pt.z + 0.35) / (buttress_height + 0.35))
            b_env = (1.0 - z_norm) ** 1.85

        for s in range(sides):
            ang = (2.0 * math.pi * s) / sides
            flute = 1.0 + flute_amp * (1.0 - frac) * math.cos(ang * flute_freq + frac * 1.4)
            # 一体型バットレス突起（地面付近で滑らかに波打って広がる）
            buttress = 0.0
            if b_env > 1e-4:
                for ra, rw, rtw in rib_angles:
                    da = math.atan2(math.sin(ang - (ra + rtw * b_env)), math.cos(ang - (ra + rtw * b_env)))
                    # ガウス風の滑らかな尾根（谷はわずかにくぼんで立体感強調）
                    lobe = math.exp(-(da * da) / (2.0 * (0.34 ** 2)))
                    buttress += lobe * rw
                buttress = buttress_amp * b_env * (buttress - 0.12)
            r = max(0.008, rad * flute * (1.0 + buttress))
            pos = pt + (n_vec * math.cos(ang) + b_vec * math.sin(ang)) * r
            v = bm.verts.new(pos)
            ring.append((v, s / sides, frac, pos))
        rings.append(ring)

    for i in range(n_pts - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for s in range(sides):
            sn = (s + 1) % sides
            v00, u00, f00, p00 = r0[s]
            v01, u01, f01, p01 = r0[sn]
            v11, u11, f11, p11 = r1[sn]
            v10, u10, f10, p10 = r1[s]
            ua = (u00 * u_repeat) % 1.0
            ub = ((1.0 if sn == 0 else u01) * u_repeat)
            if ub > 1.0:
                ub = ub - math.floor(ub)
                if ub < 1e-4:
                    ub = 1.0
            va = (f00 * v_repeat) % 1.0
            vb = (f10 * v_repeat) % 1.0
            if vb <= va:
                vb = 1.0
            try:
                face = bm.faces.new((v00, v01, v11, v10))
            except ValueError:
                continue
            face.smooth = True
            uvs = [
                tile_uv(ua, va, tile_col, tile_row),
                tile_uv(ub, va, tile_col, tile_row),
                tile_uv(ub, vb, tile_col, tile_row),
                tile_uv(ua, vb, tile_col, tile_row),
            ]
            for loop, (uu, vv), pp, ff in zip(face.loops, uvs, [p00, p01, p11, p10], [f00, f01, f11, f10]):
                loop[uv_layer].uv = (uu, vv)
                ao = ao_range[0] + (ao_range[1] - ao_range[0]) * ff
                moss = moss_fn(pp) if moss_fn else max(0.0, 1.0 - max(0.0, pp.z) / 1.5)
                sway = sway_fn(pp) if sway_fn else min(1.0, max(0.0, pp.z) / 14.0)
                loop[col_layer] = (ao, moss, sway, 1.0)

    if cap_end and len(rings[-1]) >= 3:
        center = bm.verts.new(points[-1])
        r_end = rings[-1]
        for s in range(sides):
            sn = (s + 1) % sides
            try:
                face = bm.faces.new((r_end[s][0], r_end[sn][0], center))
                face.smooth = False
                for loop in face.loops:
                    rel = loop.vert.co - points[-1]
                    pu = 0.5 + max(-0.45, min(0.45, rel.x * 1.1))
                    pv = 0.5 + max(-0.45, min(0.45, rel.y * 1.1))
                    loop[uv_layer].uv = tile_uv(pu, pv, tile_col, tile_row)
                    loop[col_layer] = (0.65, 0.15, 0.0, 1.0)
            except ValueError:
                pass


def add_curved_leaf_card(
    bm, uv_layer, col_layer,
    origin: Vector, forward: Vector, up_hint: Vector,
    length: float, width: float,
    tile_col: int, tile_row: int,
    arch_drop: float = 0.18, cup: float = 0.12,
    segs_l: int = 2, segs_w: int = 2,
    ao_val: float = 0.85, sway_val: float = 0.8,
):
    """湾曲・カップ形状を持つ立体葉カード（V=0 付け根, V=1 先端）。"""
    fwd = forward.normalized()
    right = fwd.cross(up_hint)
    if right.length < 1e-4:
        right = fwd.cross(Vector((1.0, 0.0, 0.0)))
    right.normalize()
    up = right.cross(fwd).normalized()

    grid = []
    for il in range(segs_l + 1):
        fl = il / segs_l
        row = []
        for iw in range(segs_w + 1):
            fw = iw / segs_w
            w_off = (fw - 0.5) * width
            drop = -arch_drop * length * (fl * fl)
            cup_z = -cup * width * ((fw - 0.5) * 2.0) ** 2 * (0.3 + 0.7 * fl)
            pos = origin + fwd * (fl * length) + right * w_off + up * (drop + cup_z)
            v = bm.verts.new(pos)
            row.append((v, fw, fl))
        grid.append(row)

    for il in range(segs_l):
        for iw in range(segs_w):
            v00, u00, f00 = grid[il][iw]
            v01, u01, f01 = grid[il][iw + 1]
            v11, u11, f11 = grid[il + 1][iw + 1]
            v10, u10, f10 = grid[il + 1][iw]
            try:
                face = bm.faces.new((v00, v01, v11, v10))
            except ValueError:
                continue
            face.smooth = True
            for loop, (uu, vv) in zip(face.loops, [(u00, f00), (u01, f01), (u11, f11), (u10, f10)]):
                loop[uv_layer].uv = tile_uv(uu, vv, tile_col, tile_row, margin=0.015)
                ao = max(0.28, min(1.0, ao_val * (0.80 + 0.25 * vv)))
                sw = max(0.0, min(1.0, sway_val * (0.45 + 0.55 * vv)))
                loop[col_layer] = (ao, 0.0, sw, 1.0)


def apply_spherical_normals(mesh, center):
    """球面転写法線（クラスタ中心から外向き 65% + 上向き 72%）で葉カードの板ポリ感を消す。"""
    if len(mesh.loops) == 0:
        return
    cx, cy, cz = center
    verts = mesh.vertices
    loop_normals = []
    for lp in mesh.loops:
        co = verts[lp.vertex_index].co
        n = Vector(((co.x - cx) * 0.65, (co.y - cy) * 0.65, (co.z - cz) * 0.55 + 0.72))
        if n.length < 1e-5:
            n = Vector((0.0, 0.0, 1.0))
        else:
            n.normalize()
        loop_normals.append(n)
    if hasattr(mesh, "use_auto_smooth"):
        mesh.use_auto_smooth = True
    mesh.normals_split_custom_set(loop_normals)


def finish_mesh_object(name, bm, material, spherical_normal_center=None):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    if spherical_normal_center is not None:
        apply_spherical_normals(mesh, spherical_normal_center)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    tri_count = sum(len(p.vertices) - 2 for p in mesh.polygons)
    return obj, tri_count


# =============================================================================
# 4. 近景3D樹木 4種（0〜60m）
# =============================================================================
def build_cedar(mat_bark, mat_fol):
    """原生林の針葉樹（樹高15.8m）。地上0〜3.8mまで太い幹をスッと抜き、一体型バットレス根張り＋実写針葉。"""
    rng = random.Random(1001)
    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    col_t = bm_t.loops.layers.color.new("COLOR_0")

    bm_l = bmesh.new()
    uv_l = bm_l.loops.layers.uv.new("UVMap")
    col_l = bm_l.loops.layers.color.new("COLOR_0")

    H = 15.8
    # 根元付近のリングを密にして一体型バットレスを滑らかに造形
    zs = [-0.35, -0.15, 0.05, 0.30, 0.65, 1.10, 1.75, 2.70, 4.0, 5.8, 7.8, 10.0, 12.2, 14.2, H]
    trunk_pts, trunk_rads = [], []
    for z in zs:
        t = (z + 0.35) / (H + 0.35)
        ox = 0.14 * math.sin(t * 2.4)
        oy = 0.10 * math.cos(t * 2.0)
        flare = 0.26 * math.exp(-max(0.0, z + 0.20) * 1.15)
        r = 0.44 * ((1.0 - t) ** 0.78) + 0.04 + flare
        trunk_pts.append(Vector((ox, oy, z)))
        trunk_rads.append(r)

    add_branch_tube(
        bm_t, uv_t, col_t, trunk_pts, trunk_rads, sides=18,
        tile_col=0, tile_row=0, u_repeat=2.0, v_repeat=6.5,
        flute_amp=0.06, flute_freq=6,
        buttress_count=6, buttress_amp=0.88, buttress_height=2.2, buttress_seed=1.1,
        ao_range=(0.32, 0.96),
        moss_fn=lambda p: max(0.0, min(1.0, 1.0 - max(0.0, p.z) / 2.4)),
        sway_fn=lambda p: min(0.45, max(0.0, p.z) / H * 0.45),
    )

    def trunk_at(z):
        t = max(0.0, min(1.0, (z + 0.35) / (H + 0.35)))
        return Vector((0.14 * math.sin(t * 2.4), 0.10 * math.cos(t * 2.0), z))

    # 地上 2.4〜3.6m に短い枯れ下枝（原生林のリアリティ）
    for k in range(4):
        z = 2.4 + k * 0.34
        ang = k * 2.399 + rng.uniform(-0.3, 0.3)
        base = trunk_at(z)
        blen = rng.uniform(0.70, 1.25)
        pts = [
            base,
            base + Vector((math.cos(ang) * blen * 0.55, math.sin(ang) * blen * 0.55, -0.10)),
            base + Vector((math.cos(ang) * blen, math.sin(ang) * blen, -0.26)),
        ]
        add_branch_tube(bm_t, uv_t, col_t, pts, [0.065, 0.038, 0.015], sides=5, tile_col=0, tile_row=0)

    # 地上 3.9m〜15.3m に 8 段の垂れ枝＋実写針葉カード（密な重なり＋木漏れ日の抜け）
    tiers = [
        (4.1, 3.85, 6), (5.5, 3.65, 6), (7.0, 3.35, 6), (8.6, 2.95, 6),
        (10.2, 2.50, 5), (11.8, 2.05, 5), (13.3, 1.55, 4), (14.6, 1.00, 4),
    ]
    for ti, (z_base, max_reach, n_boughs) in enumerate(tiers):
        frac_h = (z_base - 3.8) / (H - 3.8)
        for bi in range(n_boughs):
            ang = (2.0 * math.pi * bi) / n_boughs + ti * 0.73 + rng.uniform(-0.22, 0.22)
            z = z_base + rng.uniform(-0.28, 0.28)
            reach = max_reach * rng.uniform(0.84, 1.14)
            base = trunk_at(z)
            p1 = base + Vector((math.cos(ang) * reach * 0.45, math.sin(ang) * reach * 0.45, -0.24 * (1.0 - frac_h * 0.5)))
            p2 = base + Vector((math.cos(ang) * reach * 0.85, math.sin(ang) * reach * 0.85, -0.48 * (1.0 - frac_h * 0.6)))
            p3 = base + Vector((math.cos(ang) * reach, math.sin(ang) * reach, -0.38 * (1.0 - frac_h * 0.65)))
            r0 = 0.095 * (1.0 - frac_h * 0.55)
            add_branch_tube(
                bm_t, uv_t, col_t, [base, p1, p2, p3],
                [r0, r0 * 0.68, r0 * 0.36, 0.015], sides=5,
                tile_col=0, tile_row=0, ao_range=(0.45, 0.85),
                sway_fn=lambda p: min(0.85, max(0.0, p.z) / H * 0.85),
            )
            n_cards = 5 if reach > 2.2 else 4
            for ci in range(n_cards):
                u = 0.16 + (ci / max(1, n_cards - 1)) * 0.78
                c_org = base.lerp(p2, u) + Vector((0, 0, rng.uniform(-0.08, 0.14)))
                c_ang = ang + rng.uniform(-0.46, 0.46)
                fwd = Vector((math.cos(c_ang), math.sin(c_ang), -0.20 + 0.15 * frac_h))
                card_l = rng.uniform(1.85, 2.65) * (1.0 - 0.25 * frac_h)
                card_w = card_l * rng.uniform(0.82, 1.02)
                ao_v = 0.46 + 0.50 * min(1.0, u * 0.7 + frac_h * 0.4)
                tc, tr = (0, 0) if (bi + ci) % 3 != 0 else (1, 1)
                add_curved_leaf_card(
                    bm_l, uv_l, col_l, c_org, fwd, Vector((0, 0, 1)),
                    length=card_l, width=card_w, tile_col=tc, tile_row=tr,
                    arch_drop=0.22, cup=0.14, segs_l=2, segs_w=2,
                    ao_val=ao_v, sway_val=0.55 + 0.45 * u,
                )
                # 横から見たときの厚み確保（斜め交差カード）
                if ci >= n_cards - 2:
                    side_up = Vector((-math.sin(c_ang) * 0.55, math.cos(c_ang) * 0.55, 0.82)).normalized()
                    add_curved_leaf_card(
                        bm_l, uv_l, col_l, c_org + Vector((0, 0, 0.08)), fwd, side_up,
                        length=card_l * 0.85, width=card_w * 0.78, tile_col=tc, tile_row=tr,
                        arch_drop=0.16, cup=0.10, segs_l=2, segs_w=1,
                        ao_val=ao_v * 0.94, sway_val=0.60 + 0.40 * u,
                    )

    # 樹頂クラウン
    top_pt = trunk_at(H - 0.65)
    for k in range(5):
        a = k * 2.0 * math.pi / 5.0
        fwd = Vector((math.cos(a) * 0.55, math.sin(a) * 0.55, 0.85))
        add_curved_leaf_card(
            bm_l, uv_l, col_l, top_pt, fwd, Vector((0, 0, 1)),
            length=1.55, width=1.20, tile_col=0, tile_row=0,
            arch_drop=0.12, cup=0.12, segs_l=2, segs_w=2, ao_val=0.98, sway_val=1.0,
        )

    o_t, tris_t = finish_mesh_object("TreeCedar_Trunk", bm_t, mat_bark)
    o_l, tris_l = finish_mesh_object("TreeCedar_Leaves", bm_l, mat_fol, spherical_normal_center=(0.0, 0.0, 9.4))
    return (o_t, tris_t), (o_l, tris_l)


def build_broadleaf(mat_bark, mat_fol):
    """原生林の広葉樹（樹高11.4m）。一体型バットレス根張り＋3段分岐＋実写広葉クラスタ。"""
    rng = random.Random(2002)
    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    col_t = bm_t.loops.layers.color.new("COLOR_0")

    bm_l = bmesh.new()
    uv_l = bm_l.loops.layers.uv.new("UVMap")
    col_l = bm_l.loops.layers.color.new("COLOR_0")

    trunk_pts = [
        Vector((0.00, 0.00, -0.35)),
        Vector((0.01, 0.00, -0.10)),
        Vector((0.02, 0.01,  0.22)),
        Vector((0.05, 0.02,  0.60)),
        Vector((0.10, 0.04,  1.10)),
        Vector((0.18, 0.07,  1.75)),
        Vector((0.25, 0.06,  2.45)),
        Vector((0.28, 0.04,  3.10)),
    ]
    trunk_rads = [0.58, 0.52, 0.44, 0.38, 0.34, 0.30, 0.27, 0.23]
    add_branch_tube(
        bm_t, uv_t, col_t, trunk_pts, trunk_rads, sides=16,
        tile_col=1, tile_row=0, u_repeat=2.0, v_repeat=2.4,
        flute_amp=0.06, flute_freq=5,
        buttress_count=5, buttress_amp=0.90, buttress_height=1.8, buttress_seed=2.2,
        ao_range=(0.32, 0.85),
        moss_fn=lambda p: max(0.0, min(1.0, 1.0 - max(0.0, p.z) / 1.8)),
        sway_fn=lambda p: min(0.20, max(0.0, p.z) / 11.0),
    )

    fork_base = trunk_pts[-1]
    leaf_anchors = []

    n_primary = 5
    for i in range(n_primary):
        ang = (2.0 * math.pi * i) / n_primary + rng.uniform(-0.24, 0.24)
        elev = rng.uniform(0.55, 0.85) if i < 4 else rng.uniform(1.02, 1.20)
        plen = rng.uniform(3.2, 4.4)
        start = trunk_pts[-2].lerp(fork_base, 0.55 + 0.45 * (i % 2))
        d1 = Vector((math.cos(ang) * math.cos(elev), math.sin(ang) * math.cos(elev), math.sin(elev))).normalized()
        pts1 = [start]
        cur = start.copy()
        for s in range(1, 5):
            u = s / 4.0
            bend = Vector((math.cos(ang + 0.35) * 0.28, math.sin(ang + 0.35) * 0.28, 0.18 * (1.0 - u)))
            cur = cur + (d1 + bend * 0.35).normalized() * (plen / 4.0)
            pts1.append(cur.copy())
        add_branch_tube(
            bm_t, uv_t, col_t, pts1, [0.19, 0.15, 0.115, 0.085, 0.058], sides=8,
            tile_col=1, tile_row=0, u_repeat=1.0, v_repeat=2.2,
            ao_range=(0.55, 0.90),
            sway_fn=lambda p: min(0.65, max(0.0, p.z - 2.0) / 10.0),
        )

        for j in range(3):
            u_fork = 0.42 + j * 0.26
            idx_f = min(3, int(u_fork * 4))
            sub_start = pts1[idx_f].lerp(pts1[idx_f + 1], (u_fork * 4) - idx_f)
            ang2 = ang + (j - 1) * rng.uniform(0.52, 0.78) + rng.uniform(-0.18, 0.18)
            elev2 = rng.uniform(0.28, 0.72)
            len2 = rng.uniform(2.0, 3.0)
            d2 = Vector((math.cos(ang2) * math.cos(elev2), math.sin(ang2) * math.cos(elev2), math.sin(elev2))).normalized()
            pts2 = [sub_start]
            c2 = sub_start.copy()
            for s in range(1, 4):
                c2 = c2 + (d2 + Vector((0, 0, -0.08 * s))).normalized() * (len2 / 3.0)
                pts2.append(c2.copy())
            add_branch_tube(
                bm_t, uv_t, col_t, pts2, [0.082, 0.056, 0.036, 0.020], sides=6,
                tile_col=1, tile_row=0, u_repeat=1.0, v_repeat=1.5,
                ao_range=(0.68, 0.95),
                sway_fn=lambda p: min(0.85, max(0.0, p.z - 2.0) / 9.5),
            )
            leaf_anchors.append((pts2[-1], d2, 1.0))
            leaf_anchors.append((pts2[-2], d2, 0.88))

            for k in range(2):
                s3 = pts2[1 + k]
                ang3 = ang2 + (-1 if k == 0 else 1) * rng.uniform(0.48, 0.85)
                elev3 = rng.uniform(0.15, 0.62)
                len3 = rng.uniform(1.1, 1.8)
                d3 = Vector((math.cos(ang3) * math.cos(elev3), math.sin(ang3) * math.cos(elev3), math.sin(elev3))).normalized()
                e3 = s3 + d3 * len3
                add_branch_tube(
                    bm_t, uv_t, col_t, [s3, s3.lerp(e3, 0.5) + Vector((0, 0, 0.08)), e3],
                    [0.034, 0.022, 0.012], sides=5,
                    tile_col=1, tile_row=0, ao_range=(0.75, 0.98),
                )
                leaf_anchors.append((e3, d3, 1.0))

    crown_center = Vector((0.25, 0.05, 7.6))
    for anchor, dir_vec, scale_w in leaf_anchors:
        n_c = 4 if scale_w > 0.9 else 3
        for c_i in range(n_c):
            a_off = rng.uniform(0, 2.0 * math.pi)
            r_off = rng.uniform(0.12, 0.65)
            pos = anchor + Vector((math.cos(a_off) * r_off, math.sin(a_off) * r_off, rng.uniform(-0.28, 0.38)))
            out_dir = (pos - crown_center).normalized()
            fwd = (dir_vec * 0.50 + out_dir * 0.50 + Vector((rng.uniform(-0.38, 0.38), rng.uniform(-0.38, 0.38), rng.uniform(-0.18, 0.30)))).normalized()
            up_h = Vector((rng.uniform(-0.60, 0.60), rng.uniform(-0.60, 0.60), 1.0)).normalized()
            cl = rng.uniform(1.80, 2.55) * scale_w
            cw = cl * rng.uniform(0.88, 1.08)
            dist_norm = min(1.0, (pos - crown_center).length / 4.2)
            ao_v = 0.42 + 0.56 * dist_norm
            add_curved_leaf_card(
                bm_l, uv_l, col_l, pos - fwd * (cl * 0.25), fwd, up_h,
                length=cl, width=cw, tile_col=1, tile_row=0,
                arch_drop=0.14, cup=0.16, segs_l=2, segs_w=2,
                ao_val=ao_v, sway_val=0.65 + 0.35 * dist_norm,
            )

    o_t, tris_t = finish_mesh_object("TreeBroadleaf_Trunk", bm_t, mat_bark)
    o_l, tris_l = finish_mesh_object("TreeBroadleaf_Leaves", bm_l, mat_fol, spherical_normal_center=(0.25, 0.05, 7.6))
    return (o_t, tris_t), (o_l, tris_l)


def build_birch(mat_bark, mat_fol):
    """湖畔の白樺（樹高10.8m）。細身で優雅にしなる白い幹＋一体型根元＋実写小葉クラスタ。"""
    rng = random.Random(3003)
    bm_t = bmesh.new()
    uv_t = bm_t.loops.layers.uv.new("UVMap")
    col_t = bm_t.loops.layers.color.new("COLOR_0")

    bm_l = bmesh.new()
    uv_l = bm_l.loops.layers.uv.new("UVMap")
    col_l = bm_l.loops.layers.color.new("COLOR_0")

    H = 10.8
    zs = [-0.35, -0.10, 0.20, 0.60, 1.20, 2.2, 3.6, 5.2, 6.8, 8.4, 9.8, H]
    trunk_pts, trunk_rads = [], []
    for z in zs:
        t = (z + 0.35) / (H + 0.35)
        ox = 0.38 * math.sin(t * 2.1)
        oy = 0.24 * math.sin(t * 1.6 + 0.8)
        r = 0.24 * ((1.0 - t) ** 0.76) + 0.028 + 0.10 * math.exp(-max(0.0, z + 0.20) * 1.6)
        trunk_pts.append(Vector((ox, oy, z)))
        trunk_rads.append(r)

    add_branch_tube(
        bm_t, uv_t, col_t, trunk_pts, trunk_rads, sides=14,
        tile_col=0, tile_row=1, u_repeat=1.5, v_repeat=5.0,
        buttress_count=4, buttress_amp=0.58, buttress_height=1.2, buttress_seed=3.3,
        ao_range=(0.45, 0.98),
        moss_fn=lambda p: max(0.0, min(0.6, 0.6 - max(0.0, p.z) / 0.9)),
        sway_fn=lambda p: min(0.55, max(0.0, p.z) / H * 0.55),
    )

    def birch_at(z):
        t = max(0.0, min(1.0, (z + 0.35) / (H + 0.35)))
        return Vector((0.38 * math.sin(t * 2.1), 0.24 * math.sin(t * 1.6 + 0.8), z))

    crown_c = Vector((0.18, 0.12, 7.2))
    for i in range(16):
        frac = i / 15.0
        z = 3.4 + frac * 6.6
        ang = i * 2.39996 + rng.uniform(-0.22, 0.22)
        reach = (2.6 * (1.0 - 0.58 * frac) + 0.6) * rng.uniform(0.85, 1.15)
        start = birch_at(z)
        p1 = start + Vector((math.cos(ang) * reach * 0.5, math.sin(ang) * reach * 0.5, 0.45 * (1.0 - 0.3 * frac)))
        p2 = start + Vector((math.cos(ang) * reach, math.sin(ang) * reach, 0.35 - 0.25 * (1.0 - frac)))
        r0 = 0.062 * (1.0 - 0.55 * frac)
        add_branch_tube(
            bm_t, uv_t, col_t, [start, p1, p2], [r0, r0 * 0.55, 0.014], sides=5,
            tile_col=0, tile_row=1, ao_range=(0.65, 0.98),
        )
        for ci in range(8):
            u = 0.25 + (ci / 7.0) * 0.85
            pos = start.lerp(p2, min(1.05, u)) + Vector((rng.uniform(-0.42, 0.42), rng.uniform(-0.42, 0.42), rng.uniform(-0.26, 0.34)))
            c_ang = ang + rng.uniform(-0.85, 0.85)
            fwd = Vector((math.cos(c_ang), math.sin(c_ang), rng.uniform(-0.22, 0.30))).normalized()
            up_h = Vector((rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), 1.0)).normalized()
            cl = rng.uniform(1.50, 2.15) * (1.0 - 0.22 * frac)
            cw = cl * rng.uniform(0.86, 1.06)
            dist_n = min(1.0, (pos - crown_c).length / 3.4)
            add_curved_leaf_card(
                bm_l, uv_l, col_l, pos - fwd * (cl * 0.2), fwd, up_h,
                length=cl, width=cw, tile_col=0, tile_row=1,
                arch_drop=0.18, cup=0.14, segs_l=2, segs_w=2,
                ao_val=0.52 + 0.46 * dist_n, sway_val=0.70 + 0.30 * dist_n,
            )

    o_t, tris_t = finish_mesh_object("TreeBirch_Trunk", bm_t, mat_bark)
    o_l, tris_l = finish_mesh_object("TreeBirch_Leaves", bm_l, mat_fol, spherical_normal_center=(0.18, 0.12, 7.2))
    return (o_t, tris_t), (o_l, tris_l)


def build_dead_tree(mat_bark):
    """荒野・原生林の枯れ木（樹高7.8m）。一体型バットレス根張り＋ねじれた枯れ枝。"""
    rng = random.Random(4004)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    col = bm.loops.layers.color.new("COLOR_0")

    pts = [
        Vector((0.00,  0.00, -0.35)),
        Vector((0.01, -0.01, -0.08)),
        Vector((0.03, -0.02,  0.30)),
        Vector((0.06, -0.04,  0.85)),
        Vector((0.18, -0.10,  2.10)),
        Vector((0.12,  0.06,  3.70)),
        Vector((-0.08, 0.18,  5.40)),
        Vector((-0.24, 0.26,  6.85)),
        Vector((-0.34, 0.30,  7.80)),
    ]
    rads = [0.54, 0.47, 0.40, 0.35, 0.29, 0.23, 0.16, 0.10, 0.042]
    add_branch_tube(
        bm, uv, col, pts, rads, sides=14,
        tile_col=1, tile_row=1, u_repeat=1.8, v_repeat=3.6,
        flute_amp=0.08, flute_freq=5,
        buttress_count=5, buttress_amp=0.82, buttress_height=1.6, buttress_seed=4.4,
        ao_range=(0.35, 0.90),
        moss_fn=lambda p: max(0.0, min(0.5, 0.5 - max(0.0, p.z) / 1.5)),
        sway_fn=lambda p: min(0.25, max(0.0, p.z) / 7.8 * 0.25),
        cap_end=True,
    )

    for i in range(6):
        idx = 3 + (i % 4)
        s0 = pts[idx].lerp(pts[min(len(pts) - 1, idx + 1)], rng.uniform(0.1, 0.9))
        ang = i * 1.15 + rng.uniform(-0.3, 0.3)
        elev = rng.uniform(0.18, 0.72)
        blen = rng.uniform(1.7, 3.0) * (1.0 - i * 0.08)
        d = Vector((math.cos(ang) * math.cos(elev), math.sin(ang) * math.cos(elev), math.sin(elev))).normalized()
        p1 = s0 + d * (blen * 0.45) + Vector((0, 0, rng.uniform(-0.15, 0.25)))
        p2 = p1 + (d + Vector((rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), rng.uniform(-0.25, 0.35)))).normalized() * (blen * 0.55)
        r0 = 0.105 * (1.0 - i * 0.09)
        add_branch_tube(bm, uv, col, [s0, p1, p2], [r0, r0 * 0.55, 0.018], sides=6, tile_col=1, tile_row=1, cap_end=True)
        for k in range(2):
            ang2 = ang + (-1 if k == 0 else 1) * rng.uniform(0.5, 0.95)
            d2 = Vector((math.cos(ang2), math.sin(ang2), rng.uniform(0.1, 0.65))).normalized()
            e2 = p1 + d2 * rng.uniform(0.8, 1.45)
            add_branch_tube(bm, uv, col, [p1, p1.lerp(e2, 0.55) + Vector((0, 0, 0.12)), e2], [r0 * 0.46, r0 * 0.25, 0.010], sides=5, tile_col=1, tile_row=1)

    return finish_mesh_object("TreeDead_Trunk", bm, mat_bark)


# =============================================================================
# 5. 林床・足元アセット（Poly Haven 実物スキャン自動デシメート 400〜800 tris）
# =============================================================================
def _build_scan_material(name, diff_path: Path, alpha_path: Path, nor_path: Path,
                         tex_size=1024, nor_size=512, grade_green=False, force_green=False, is_alpha=False):
    """スキャン素材用の軽量クリーン PBR マテリアルを構築（WebP 圧縮前提）。"""
    diff = load_image_as_numpy(diff_path, tex_size, is_srgb=True, flip_y=True)
    if alpha_path is not None and alpha_path.exists():
        alp = load_image_as_numpy(alpha_path, tex_size, is_srgb=False, flip_y=True)
        diff[..., 3] = np.clip(alp[..., 0], 0.0, 1.0)
    if grade_green or force_green:
        diff = _grade_forest_green(diff, sat_boost=1.28, brighten=1.24, green_shift=(0.86, 1.18, 0.74), force_green=force_green)
    elif not is_alpha:
        # 倒木：暗く沈みすぎない風化灰褐色へ微補正
        diff[..., :3] = np.clip(diff[..., :3] * np.array([1.15, 1.14, 1.08]), 0.0, 1.0)
    if is_alpha:
        diff = alpha_bleed(diff, 14)

    img_d = numpy_to_blender_image(f"{name}_Albedo", diff, is_srgb=True)
    img_n = None
    if nor_path is not None and nor_path.exists():
        nor = load_image_as_numpy(nor_path, nor_size, is_srgb=False, flip_y=True)
        nor[..., 3] = 1.0
        img_n = numpy_to_blender_image(f"{name}_Normal", nor, is_srgb=False)

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    if is_alpha:
        if hasattr(mat, "blend_method"):
            mat.blend_method = "CLIP"
        if hasattr(mat, "alpha_threshold"):
            mat.alpha_threshold = 0.38
        mat.use_backface_culling = False
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.84 if is_alpha else 0.90
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.10 if is_alpha else 0.16
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = img_d
    nt.links.new(td.outputs["Color"], bsdf.inputs["Base Color"])
    if is_alpha:
        nt.links.new(td.outputs["Alpha"], bsdf.inputs["Alpha"])
    if img_n is not None:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = img_n
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.85
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _decimate_object(obj, target_tris):
    """既存モディファイアーを整理した上で、UV境界を保護しながら Collapse デシメートする。"""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        obj.modifiers.remove(m)
    cur_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur_tris <= target_tris:
        return cur_tris
    ratio = max(0.002, min(0.99, target_tris / float(cur_tris)))
    mod = obj.modifiers.new("AutoDecimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def _bake_vertex_color(obj, ao_fn, moss_fn, sway_fn):
    """既存メッシュへ COLOR_0 (R=AO, G=苔, B=風揺れ) をベイクする。"""
    mesh = obj.data
    if "COLOR_0" in mesh.color_attributes:
        ca = mesh.color_attributes["COLOR_0"]
    else:
        ca = mesh.color_attributes.new(name="COLOR_0", type="BYTE_COLOR", domain="CORNER")
    mesh.color_attributes.active_color = ca
    verts = mesh.vertices
    for lp in mesh.loops:
        p = verts[lp.vertex_index].co
        ca.data[lp.index].color = (
            max(0.0, min(1.0, ao_fn(p))),
            max(0.0, min(1.0, moss_fn(p))),
            max(0.0, min(1.0, sway_fn(p))),
            1.0,
        )


def _normalize_object_origin(obj, z_offset=-0.03):
    """オブジェクトのトランスフォームを焼き付け、XY中心=0・最下端=z_offset に揃える。"""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    verts = obj.data.vertices
    if not verts:
        return
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)
    for v in verts:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= (min_z - z_offset)
    obj.data.update()


def import_understory_fern():
    """Poly Haven fern_02 実物スキャン (fern_02_b: 豪華な多葉株) を高さ 1.02m・~780 tris で投入。"""
    bp = fetch_polyhaven_blend_asset("fern_02")
    if bp is None:
        raise RuntimeError("fern_02.blend fetch failed")
    with bpy.data.libraries.load(str(bp), link=False) as (df, dt):
        dt.objects = [n for n in df.objects if n == "fern_02_b"]
    obj = dt.objects[0]
    bpy.context.collection.objects.link(obj)
    obj.name = "UnderstoryFern"
    obj.data.name = "UnderstoryFern"
    _normalize_object_origin(obj, z_offset=-0.02)

    # 元サイズ (0.99, 0.89, 0.43) → 高さ 1.02m・幅 ~1.65m で堂々と立ち上がる原生林シダ
    zs = [v.co.z for v in obj.data.vertices]
    cur_h = max(0.1, max(zs) - min(zs))
    sz = 1.02 / cur_h
    sxy = 1.72
    obj.scale = (sxy, sxy, sz)
    _normalize_object_origin(obj, z_offset=-0.04)

    tris = _decimate_object(obj, 780)

    tex_dir = ASSET_CACHE_DIR / "fern_02" / "textures"
    mat = _build_scan_material(
        "FernScanMat",
        tex_dir / "fern_02_diff_1k.jpg",
        tex_dir / "fern_02_alpha_1k.png",
        tex_dir / "fern_02_nor_gl_1k.exr",
        tex_size=1024, nor_size=512, grade_green=True, force_green=True, is_alpha=True,
    )
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    _bake_vertex_color(
        obj,
        ao_fn=lambda p: 0.35 + 0.65 * min(1.0, max(0.0, p.z) / 0.95),
        moss_fn=lambda p: 0.15 * max(0.0, 1.0 - max(0.0, p.z) / 0.45),
        sway_fn=lambda p: min(1.0, math.hypot(p.x, p.y) / 0.85 * 0.65 + max(0.0, p.z) / 1.0 * 0.45),
    )
    apply_spherical_normals(obj.data, (0.0, 0.0, 0.25))
    return obj, tris


def import_understory_shrub(mat_fol):
    """原生林の濃い緑の低木（高さ 1.15m・~680 tris）。
    shrub_03 実物スキャンの自然樹形（デシメート崩れ防止のため素の細枝）＋実写広葉 Branch Card で
    コンセプトアートに調和する豊かな濃緑の林床茂みを構成。"""
    rng = random.Random(5505)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    col = bm.loops.layers.color.new("COLOR_0")

    # 株元から放射状に広がる 22 枚の湾曲実写葉カード（広葉＋白樺の実写枝葉を混成）
    rings = [
        (8, 0.55, 0.95, 0.35, 0.72),   # 下段外周：地面を隠すボリューム
        (8, 0.50, 0.88, 0.72, 1.05),   # 中段：ふっくらした茂み
        (6, 0.42, 0.72, 1.05, 1.25),   # 上段：自然な頂部
    ]
    for ri, (cnt, lmin, lmax, elev_min, elev_max) in enumerate(rings):
        for i in range(cnt):
            ang = (2.0 * math.pi * i) / cnt + ri * 0.45 + rng.uniform(-0.22, 0.22)
            elev = rng.uniform(elev_min, elev_max)
            cl = rng.uniform(lmin, lmax)
            cw = cl * rng.uniform(0.88, 1.12)
            org = Vector((math.cos(ang) * rng.uniform(0.05, 0.26), math.sin(ang) * rng.uniform(0.05, 0.26), -0.04 + ri * 0.16))
            fwd = Vector((math.cos(ang) * math.cos(elev), math.sin(ang) * math.cos(elev), math.sin(elev))).normalized()
            up_h = Vector((rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35), 1.0)).normalized()
            tc, tr = (1, 0) if (i + ri) % 3 != 0 else (0, 1)
            add_curved_leaf_card(
                bm, uv, col, org, fwd, up_h,
                length=cl, width=cw, tile_col=tc, tile_row=tr,
                arch_drop=0.22, cup=0.16, segs_l=2, segs_w=2,
                ao_val=0.45 + 0.20 * ri, sway_val=0.45 + 0.25 * ri,
            )

    return finish_mesh_object("UnderstoryShrub", bm, mat_fol, spherical_normal_center=(0.0, 0.0, 0.45))


def import_fallen_log():
    """Poly Haven dead_tree_trunk 実物スキャン (101k tris) を長さ 3.8m・~750 tris へ軽量化投入。"""
    bp = fetch_polyhaven_blend_asset("dead_tree_trunk")
    if bp is None:
        raise RuntimeError("dead_tree_trunk.blend fetch failed")
    with bpy.data.libraries.load(str(bp), link=False) as (df, dt):
        dt.objects = [n for n in df.objects if n == "dead_tree_trunk"]
    obj = dt.objects[0]
    bpy.context.collection.objects.link(obj)
    obj.name = "FallenLog"
    obj.data.name = "FallenLog"
    _normalize_object_origin(obj, z_offset=-0.02)

    # 元サイズ (3.05, 0.28, 0.29) → 長さ 3.85m・直径 ~0.46m の堂々とした苔倒木へ
    xs = [v.co.x for v in obj.data.vertices]
    cur_l = max(0.5, max(xs) - min(xs))
    sx = 3.85 / cur_l
    syz = 1.55
    obj.scale = (sx, syz, syz)
    _normalize_object_origin(obj, z_offset=-0.07)

    tris = _decimate_object(obj, 750)

    tex_dir = ASSET_CACHE_DIR / "dead_tree_trunk" / "textures"
    mat = _build_scan_material(
        "FallenLogScanMat",
        tex_dir / "dead_tree_trunk_diff_1k.jpg",
        None,
        tex_dir / "dead_tree_trunk_nor_gl_1k.exr",
        tex_size=1024, nor_size=512, grade_green=False, is_alpha=False,
    )
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    _bake_vertex_color(
        obj,
        ao_fn=lambda p: 0.42 + 0.50 * min(1.0, max(0.0, p.z + 0.05) / 0.45),
        moss_fn=lambda p: max(0.0, min(1.0, (p.z - 0.14) * 2.5)),
        sway_fn=lambda p: 0.0,
    )
    return obj, tris


# =============================================================================
# 6. 遠景インポスター（60〜600m）の同時ベイク＆クロスカード生成
# =============================================================================
def bake_impostor_lods(tree_groups):
    """4樹種を正面(-Y)・側面(+X)から平行投影レンダリングし、
    ImpostorAtlas (2048x1024) + 各4 tris クロスカード (Tree*_LOD) を生成する。"""
    scene = bpy.context.scene
    scene.render.engine = (
        "BLENDER_EEVEE_NEXT"
        if "BLENDER_EEVEE_NEXT" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items.keys()
        else "BLENDER_EEVEE"
    )
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.0

    # インポスター撮影用ニュートラル環境光（日本語UIでも確実にヒットするよう node.type で検索）
    world = bpy.data.worlds.new("ImpostorBakeWorld")
    scene.world = world
    world.use_nodes = True
    bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs[0].default_value = (0.86, 0.90, 0.92, 1.0)
        bg.inputs[1].default_value = 1.55

    sun_data = bpy.data.lights.new("ImpostorSun", type="SUN")
    sun_data.energy = 3.0
    sun_data.color = (1.0, 0.98, 0.94)
    sun = bpy.data.objects.new("ImpostorSun", sun_data)
    sun.rotation_euler = (math.radians(46), math.radians(12), math.radians(-145))
    bpy.context.collection.objects.link(sun)

    cam_data = bpy.data.cameras.new("ImpostorCam")
    cam_data.type = "ORTHO"
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0
    cam = bpy.data.objects.new("ImpostorCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    if IMPOSTOR_TMP_DIR.exists():
        shutil.rmtree(IMPOSTOR_TMP_DIR)
    IMPOSTOR_TMP_DIR.mkdir(parents=True, exist_ok=True)

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in all_meshes:
        o.hide_render = True

    # 2048 x 1024 アトラス: 上段(row=0)=正面4種, 下段(row=1)=側面4種
    atlas = np.zeros((1024, 2048, 4), dtype=np.float32)
    card_specs = []

    for col_idx, (lod_name, objs) in enumerate(tree_groups):
        for o in objs:
            o.hide_render = False

        # バウンディングボックス計算
        min_x = min_y = min_z = 1e9
        max_x = max_y = max_z = -1e9
        for o in objs:
            for c in o.bound_box:
                v = o.matrix_world @ Vector(c)
                min_x, max_x = min(min_x, v.x), max(max_x, v.x)
                min_y, max_y = min(min_y, v.y), max(max_y, v.y)
                min_z, max_z = min(min_z, v.z), max(max_z, v.z)
        z_bot = min(-0.35, min_z)
        z_top = max_z + 0.25
        h_span = z_top - z_bot
        w_span = max(max_x - min_x, max_y - min_y) * 1.06
        ortho_scale = max(h_span, w_span) * 1.04
        z_mid = 0.5 * (z_bot + z_top)
        cx = 0.5 * (min_x + max_x)
        cy = 0.5 * (min_y + max_y)
        cam_data.ortho_scale = ortho_scale

        for row_idx, (eye, tgt) in enumerate([
            (Vector((cx, cy - 30.0, z_mid)), Vector((cx, cy, z_mid))),  # 正面
            (Vector((cx + 30.0, cy, z_mid)), Vector((cx, cy, z_mid))),  # 側面
        ]):
            cam.location = eye
            cam.rotation_euler = (tgt - eye).to_track_quat("-Z", "Y").to_euler()
            out_png = IMPOSTOR_TMP_DIR / f"{lod_name}_{row_idx}.png"
            scene.render.filepath = str(out_png)
            bpy.ops.render.render(write_still=True)
            img_arr = load_image_as_numpy(out_png, 512, is_srgb=True, flip_y=True)
            img_arr = alpha_bleed(img_arr, 14)
            atlas[row_idx * 512:(row_idx + 1) * 512, col_idx * 512:(col_idx + 1) * 512] = img_arr

        for o in objs:
            o.hide_render = True
        card_specs.append((lod_name, col_idx, cx, cy, z_mid, ortho_scale))

    # 全メッシュを表示に戻し、撮影用カメラ・ライトを削除
    for o in all_meshes:
        o.hide_render = False
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)
    bpy.data.cameras.remove(cam_data)
    bpy.data.lights.remove(sun_data)
    scene.world = None
    bpy.data.worlds.remove(world)

    # ImpostorAtlas マテリアル作成
    img_imp = numpy_to_blender_image("ImpostorAtlas_Albedo", atlas, is_srgb=True)
    mat_imp = bpy.data.materials.new("ImpostorAtlas")
    mat_imp.use_nodes = True
    if hasattr(mat_imp, "blend_method"):
        mat_imp.blend_method = "CLIP"
    if hasattr(mat_imp, "alpha_threshold"):
        mat_imp.alpha_threshold = 0.35
    mat_imp.use_backface_culling = False
    nt = mat_imp.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.90
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.10
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    ti = nt.nodes.new("ShaderNodeTexImage")
    ti.image = img_imp
    nt.links.new(ti.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(ti.outputs["Alpha"], bsdf.inputs["Alpha"])

    # 各樹種 4 tris のクロスカード生成
    lod_stats = []
    margin = 0.004
    for lod_name, col_idx, cx, cy, z_mid, span in card_specs:
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        col = bm.loops.layers.color.new("COLOR_0")
        half = span * 0.5
        u0 = col_idx * 0.25 + margin
        u1 = (col_idx + 1) * 0.25 - margin

        # Quad 0 (正面: XZ 平面, row=0 -> Blender V in [0.5, 1.0])
        v0_f, v1_f = 0.5 + margin, 1.0 - margin
        q0 = [
            (Vector((cx - half, cy, z_mid - half)), (u0, v0_f)),
            (Vector((cx + half, cy, z_mid - half)), (u1, v0_f)),
            (Vector((cx + half, cy, z_mid + half)), (u1, v1_f)),
            (Vector((cx - half, cy, z_mid + half)), (u0, v1_f)),
        ]
        # Quad 1 (側面: YZ 平面, row=1 -> Blender V in [0.0, 0.5])
        v0_s, v1_s = 0.0 + margin, 0.5 - margin
        q1 = [
            (Vector((cx, cy - half, z_mid - half)), (u0, v0_s)),
            (Vector((cx, cy + half, z_mid - half)), (u1, v0_s)),
            (Vector((cx, cy + half, z_mid + half)), (u1, v1_s)),
            (Vector((cx, cy - half, z_mid + half)), (u0, v1_s)),
        ]
        for quad in (q0, q1):
            verts = [bm.verts.new(p) for p, _ in quad]
            face = bm.faces.new(verts)
            face.smooth = True
            for lp, (p, (uu, vv)) in zip(face.loops, quad):
                lp[uv].uv = (uu, vv)
                h_norm = max(0.0, min(1.0, (p.z - (z_mid - half)) / max(0.1, span)))
                lp[col] = (0.75 + 0.25 * h_norm, 0.0, h_norm * 0.6, 1.0)

        o_lod, tris = finish_mesh_object(lod_name, bm, mat_imp, spherical_normal_center=(cx, cy, z_mid * 0.7))
        lod_stats.append((lod_name, tris))

    return lod_stats


# =============================================================================
# 7. メイン実行
# =============================================================================
def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    print("=== 1. Building BarkAtlas (Poly Haven CC0) ===")
    b_alb, b_nor, b_rgh, bark_sources = build_bark_atlas()
    img_ba = numpy_to_blender_image("BarkAtlas_Albedo", b_alb, is_srgb=True)
    img_bn = numpy_to_blender_image("BarkAtlas_Normal", b_nor, is_srgb=False)
    img_br = numpy_to_blender_image("BarkAtlas_Roughness", b_rgh, is_srgb=False)

    print("=== 2. Building FoliageAtlas (Poly Haven CC0 Real Branch Cards) ===")
    f_alb, f_nor, fol_sources = build_foliage_atlas()
    img_fa = numpy_to_blender_image("FoliageAtlas_Albedo", f_alb, is_srgb=True)
    img_fn = numpy_to_blender_image("FoliageAtlas_Normal", f_nor, is_srgb=False)

    mat_bark, mat_fol = make_materials(img_ba, img_bn, img_br, img_fa, img_fn)

    print("=== 3. Building 4 Hero Tree Species (Buttress Roots + Real Foliage) ===")
    stats = []
    (o_ct, t_ct), (o_cl, t_cl) = build_cedar(mat_bark, mat_fol)
    stats.extend([("TreeCedar_Trunk", t_ct), ("TreeCedar_Leaves", t_cl)])
    (o_bt, t_bt), (o_bl, t_bl) = build_broadleaf(mat_bark, mat_fol)
    stats.extend([("TreeBroadleaf_Trunk", t_bt), ("TreeBroadleaf_Leaves", t_bl)])
    (o_it, t_it), (o_il, t_il) = build_birch(mat_bark, mat_fol)
    stats.extend([("TreeBirch_Trunk", t_it), ("TreeBirch_Leaves", t_il)])
    o_dt, t_dt = build_dead_tree(mat_bark)
    stats.append(("TreeDead_Trunk", t_dt))

    print("=== 4. Importing & Decimating Poly Haven Understory Scans (400-800 tris) ===")
    o_fn, t_fn = import_understory_fern()
    stats.append(("UnderstoryFern", t_fn))
    o_sh, t_sh = import_understory_shrub(mat_fol)
    stats.append(("UnderstoryShrub", t_sh))
    o_lg, t_lg = import_fallen_log()
    stats.append(("FallenLog", t_lg))

    print("=== 5. Baking Distant Cross-Card Impostor LODs ===")
    lod_stats = bake_impostor_lods([
        ("TreeCedar_LOD", [o_ct, o_cl]),
        ("TreeBroadleaf_LOD", [o_bt, o_bl]),
        ("TreeBirch_LOD", [o_it, o_il]),
        ("TreeDead_LOD", [o_dt]),
    ])
    stats.extend(lod_stats)

    print("=== 6. Exporting WebP-Compressed GLB ===")
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_tangents=False,
        export_texcoords=True,
        export_vertex_color="ACTIVE",
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=84,
        export_image_webp_fallback=False,
    )

    total_tris = sum(t for _, t in stats)
    glb_size = OUT_GLB.stat().st_size if OUT_GLB.exists() else 0
    print("\n=== Export Summary ===")
    print(f"GLB Path : {OUT_GLB}")
    print(f"GLB Size : {glb_size:,} bytes ({glb_size / (1024 * 1024):.2f} MB)")
    print(f"Materials: {len(bpy.data.materials)}")
    print("Bark Sources:")
    for k, v in bark_sources.items():
        print(f"  - {k:10s}: {v}")
    print("Foliage Sources:")
    for k, v in fol_sources.items():
        print(f"  - {k:10s}: {v}")
    print("Mesh Triangle Counts:")
    for name, tris in stats:
        print(f"  - {name:22s}: {tris:5d} tris")
    print(f"Total    : {total_tris:,} tris across {len(stats)} meshes")


if __name__ == "__main__":
    main()
