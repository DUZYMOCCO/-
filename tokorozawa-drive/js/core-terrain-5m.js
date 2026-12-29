/**
 * 所沢ドライブシミュレータ 3D — 第4段階 美原町1km詳細コア 5m実地形適応ヘルパー（純粋関数）
 * DOM・Three.js 非依存。建物基礎・斜面擁壁・転落防止柵・長塀分割・駐車場スロープを計算する。
 */

export const TERRAIN_5M_CORE_KEYS = ['-1_-1', '-1_0', '0_-1', '0_0'];
export const STORE_PAD_FLAT_R = 24.0;
export const STORE_PAD_BLEND_R = 36.0;
export const FOUNDATION_MIN_REVEAL = 0.14;
export const FOUNDATION_EMBED = 0.90;
export const RETAINING_WALL_THRESHOLD = 0.45;
export const RETAINING_RAIL_THRESHOLD = 1.10;

function smoothstep01(t) {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/**
 * ミニストップ店舗床・駐車場・横断歩道・フェス第1ゲート付近（r <= 24m）を y = 0 に保ち、
 * 24〜36m で実寸5m DEM5A へ滑らか（C1連続）に接続する。
 */
export function applyStorePadBlend(x, z, y5) {
  if (!Number.isFinite(y5)) return 0;
  const r = Math.hypot(x, z);
  if (r <= STORE_PAD_FLAT_R) return 0;
  if (r >= STORE_PAD_BLEND_R) return y5;
  return y5 * smoothstep01((r - STORE_PAD_FLAT_R) / (STORE_PAD_BLEND_R - STORE_PAD_FLAT_R));
}

/**
 * 建物ポリゴン外周・各辺中点・重心で5m地形をサンプルし、
 * 1F窓の埋没と建物下端の浮きをゼロにする基礎・擁壁・安全柵の高さを返す。
 */
export function computeFootprintElevation(pts, groundFn) {
  let minY = Infinity;
  let maxY = -Infinity;
  let sumY = 0;
  let count = 0;
  let sx = 0;
  let sz = 0;
  const n = pts.length;
  const sample = (x, z) => {
    const y = groundFn(x, z);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    sumY += y;
    count++;
  };
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    sx += p0[0];
    sz += p0[1];
    sample(p0[0], p0[1]);
    sample((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5);
  }
  if (n > 0) sample(sx / n, sz / n);
  if (count === 0) {
    minY = maxY = 0;
  }
  const avgY = count > 0 ? sumY / count : 0;
  const spread = maxY - minY;
  // Flat ground gets a crisp 14cm plinth; steep slopes lift padY so uphill 1F windows stay clear.
  const padY = Math.max(avgY, maxY - 0.35) + FOUNDATION_MIN_REVEAL;
  const foundationBot = minY - FOUNDATION_EMBED;
  const maxExpose = padY - minY;
  return {
    minY,
    maxY,
    avgY,
    spread,
    padY,
    foundationBot,
    maxExpose,
    hasRetainingWall: maxExpose >= RETAINING_WALL_THRESHOLD,
    hasRetainingRail: maxExpose >= RETAINING_RAIL_THRESHOLD,
  };
}

/**
 * 長い塀・擁壁・スロープ縁石を maxSegLen 以下に分割し、各点の [x, z, y] を返す。
 */
export function sampleEdgeHeights(x0, z0, x1, z1, groundFn, maxSegLen = 4.5) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const segs = Math.max(1, Math.ceil(len / Math.max(0.5, maxSegLen)));
  const out = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    out.push([x, z, groundFn(x, z)]);
  }
  return out;
}

/**
 * 駐車場パッドと車道境界の接続帯で、路面(+0.022m)から駐車場面(+0.048m)へ滑らか接続するスロープ高さ。
 */
export function computeApronSlopeY(x, z, apronRect, roadEdgeZ, groundFn) {
  const gy = groundFn(x, z);
  const edgeZ = roadEdgeZ >= apronRect.maxZ ? apronRect.maxZ : apronRect.minZ;
  const span = roadEdgeZ - edgeZ;
  if (Math.abs(span) < 1e-4) return gy + 0.048;
  const t = (z - edgeZ) / span;
  const s = smoothstep01(t);
  return gy + (0.048 * (1 - s) + 0.022 * s);
}
