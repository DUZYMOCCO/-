// 景観用の植生ジェネレータ（Three.js 非依存・決定論的）。
// シラカバ・杉・広葉樹・低木・垂れツタのカーテン・路肩の草花クラスタ・路面の割れ目を
// scenery.mjs の InstancedMesh へそのまま流し込めるプリミティブ配列として返す。
//
// part = { shape, x, y, z, w, h, d, color, rx, ry, rz, tag }
// 形状ごとの原点：box / tank / peak は中心、leaf は中心（半径＝w,h,d）、
// tuft は根元（高さ＝h）、frond は上端（下へ h だけ垂れる）。
// 回転は Euler XYZ（rx=0 なら「rz で傾けてから ry で向きを回す」）。

import { RUIN_SITES, buildAllRuins } from './ruin_buildings.mjs?v=4';

export const TAU = Math.PI * 2;

/** 歩行路に置く装飾草花の上限高さ（m）。ART_DIRECTION / OPUS_SCENERY_BRIEF の足元基準 */
export const GROUND_DECOR_MAX_Y = 0.3;
/** 歩行路の上に張る布・ケーブルの下限高さ（m） */
export const OVERHEAD_MIN_Y = 2.8;

export const FLORA = Object.freeze({
  birchBark: [0xe9e2cf, 0xdcd5c0, 0xf0ead8],
  birchMark: [0x2f2b28, 0x45403a, 0x3a3430],
  birchLeaf: [0x6f9a55, 0x8fa852, 0xa9b65a, 0xbdbf63, 0xd8c26b],
  bark: [0x6e5844, 0x5c4938, 0x7a5640],
  cedar: [0x2c4f43, 0x365c47, 0x44704d, 0x55834f, 0x6c9a56],
  broad: [0x3b6144, 0x4a7547, 0x5a8448, 0x6f9a55, 0x8aae5e],
  warmLeaf: [0xa69b56, 0xbba95e, 0xc69a55],
  vine: [0x3f683c, 0x4f7d46, 0x5f8f4e, 0x76a35a],
  vineTop: [0x35593a, 0x416b40],
  moss: [0x78a65a, 0x5a8448, 0x4b7547, 0x698f52],
  grass: [0x7fa85a, 0x6b9a50, 0x8fb062, 0x5e8a4a, 0xa3b766],
  flowers: Object.freeze({ daisy: 0xf7f5e8, dandelion: 0xf0d264, clover: 0xe89ca8, cream: 0xf2e8b8 }),
  crack: 0x3a403e,
});

/** mulberry32 */
export function makeRng(seed = 0x9e3779b9) {
  let state = (Math.floor(Number(seed)) >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (r, lo, hi) => lo + r() * (hi - lo);
const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r() * list.length))];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** sRGB の16進色どうしを線形補間（見た目の階調づくり用） */
export function mixHex(a, b, t) {
  const k = clamp(t, 0, 1);
  const ch = (s) => {
    const x = (a >> s) & 255, y = (b >> s) & 255;
    return Math.round(x + (y - x) * k) & 255;
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** パレット（暗→明）から 0..1 の明度で色を取る */
export function ramp(list, t) {
  const f = clamp(t, 0, 1) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(f));
  return mixHex(list[i], list[i + 1], f - i);
}

export function part(shape, x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0, tag = '') {
  return { shape, x, y, z, w, h, d, color, rx, ry, rz, tag };
}

/** 2点を結ぶ梁・枝・ロープ（形状の局所 +Y を p0→p1 に向ける） */
export function beam(shape, x0, y0, z0, x1, y1, z1, w, d, color, tag = '') {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz) || 1e-4;
  const tilt = Math.acos(clamp(dy / len, -1, 1));
  const yaw = Math.sin(tilt) > 1e-5 ? Math.atan2(dz, -dx) : 0;
  return part(shape, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, w, len, d, color, 0, yaw, tilt, tag);
}

/** 位置から決まる樹種（同じ場所なら常に同じ木） */
export function treeKind(x, z, weights = { birch: 0.42, broadleaf: 0.34 }) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  const h = s - Math.floor(s);
  if (h < weights.birch) return 'birch';
  if (h < weights.birch + weights.broadleaf) return 'broadleaf';
  return 'cedar';
}

// 樹木の傾き方向（高さ1mあたりの水平ずれ）
function leanOf(r, lo, hi) {
  const lean = between(r, lo, hi), yaw = r() * TAU;
  return { lx: Math.sin(lean) * Math.cos(yaw), lz: Math.sin(lean) * Math.sin(yaw) };
}

// ── シラカバ ───────────────────────────────────────────
// 白〜クリームの幹に黒い横縞、斜め上へ伸びる細枝、黄金〜若草色の重なり合う葉冠。
export function birch(r, x, z, o = {}) {
  const y0 = o.y ?? 0, H = Math.max(1.6, o.height ?? 7), out = [];
  const s = clamp(H / 6.2, 0.55, 1.6), { lx, lz } = leanOf(r, 0.02, 0.08);
  const bark = pick(FLORA.birchBark, r), r0 = clamp(H * 0.036, 0.11, 0.3) * (o.girth ?? 1);
  const mid = H * 0.5, top = H * between(r, 0.9, 0.98);
  const at = (t, k = 1) => [x + lx * t * k, y0 + t, z + lz * t * k];
  const [mx, my, mz] = at(mid);
  out.push(beam('tank', x, y0 - 0.05, z, mx, my, mz, r0 * 2, r0 * 2, bark, 'trunk'));
  const [tx, ty, tz] = at(top, 1.18);
  out.push(beam('tank', mx - lx * 0.08, my - 0.08, mz - lz * 0.08, tx, ty, tz, r0 * 1.4, r0 * 1.4, bark, 'trunk'));
  out.push(part('peak', x, y0 + 0.2 * s, z, r0 * 3.4, 0.55 * s, r0 * 3.4, mixHex(bark, 0x8d8775, 0.4), 0, r() * TAU, 0, 'trunk'));
  // 黒い横縞（幹の両側へわずかに突き出す細い帯）
  const marks = 4 + Math.floor(r() * 4);
  for (let i = 0; i < marks; i++) {
    const t = between(r, 0.1, 0.94) * top, k = t < mid ? 1 : 1.18, dia = t < mid ? r0 * 2 : r0 * 1.4;
    const [bx, by, bz] = at(t, k);
    out.push(part('box', bx, by, bz, dia + 0.03, between(r, 0.035, 0.075) * s, between(r, 0.1, 0.2) * s,
      pick(FLORA.birchMark, r), 0, r() * TAU, 0, 'bark'));
  }
  // 枝と葉冠
  const crownBase = H * between(r, 0.5, 0.6), limbs = 3 + Math.floor(r() * 2), yaw0 = r() * TAU;
  const clusters = [];
  for (let k = 0; k < limbs; k++) {
    const a = yaw0 + (k * TAU) / limbs + between(r, -0.4, 0.4);
    const t = between(r, crownBase, H * 0.88), [bx, by, bz] = at(t, t < mid ? 1 : 1.18);
    const tilt = between(r, 0.55, 0.95), len = between(r, 0.75, 1.35) * s;
    const ex = bx + Math.sin(tilt) * Math.cos(a) * len, ey = by + Math.cos(tilt) * len, ez = bz + Math.sin(tilt) * Math.sin(a) * len;
    out.push(beam('tank', bx, by, bz, ex, ey, ez, r0 * 0.62, r0 * 0.62, bark, 'branch'));
    clusters.push([ex, ey, ez]);
  }
  clusters.push([tx, ty + 0.15 * s, tz]);
  const lo = y0 + crownBase, span = Math.max(0.5, ty + s - lo);
  for (const [cx, cy, cz] of clusters) {
    const n = 3 + Math.floor(r() * 2);
    for (let j = 0; j < n; j++) {
      const w = between(r, 0.42, 0.72) * s;
      const px = cx + between(r, -0.42, 0.42) * s, py = cy + between(r, -0.2, 0.42) * s, pz = cz + between(r, -0.42, 0.42) * s;
      const tone = clamp((py - lo) / span + between(r, -0.18, 0.18), 0, 1);
      const color = r() < 0.16 ? pick(FLORA.warmLeaf, r) : ramp(FLORA.birchLeaf, tone);
      out.push(part('leaf', px, py, pz, w, w * between(r, 0.6, 0.78), w * between(r, 0.85, 1.05), color,
        r() * TAU, r() * TAU, r() * TAU, 'crown'));
    }
  }
  // 幹まわりの内側を埋める暗めの葉（すき間から空が抜けすぎない）
  for (let j = 0; j < 2; j++) {
    const [cx, cy, cz] = at(crownBase + (H - crownBase) * (0.35 + j * 0.3), 1.1);
    const w = between(r, 0.5, 0.7) * s;
    out.push(part('leaf', cx, cy, cz, w, w * 0.7, w, ramp(FLORA.birchLeaf, 0.15), r() * TAU, r() * TAU, r() * TAU, 'crown'));
  }
  return out;
}

// ── 杉・針葉樹 ─────────────────────────────────────────
// 非対称にずれた3〜4段の円錐＋先端。下段ほど深緑、上段ほど明るい。
export function cedar(r, x, z, o = {}) {
  const y0 = o.y ?? 0, H = Math.max(2, o.height ?? 8), out = [];
  const { lx, lz } = leanOf(r, 0.01, 0.05);
  const minB = Math.max(o.minCrown ?? 0, H * 0.1), tiers = H > 6.5 ? 4 : 3;
  const crownTop = H * 0.8, step = (crownTop - minB) / tiers;
  const dia0 = H * between(r, 0.44, 0.52), barkC = pick(FLORA.bark, r);
  out.push(beam('tank', x, y0 - 0.05, z, x + lx * H * 0.6, y0 + H * 0.6, z + lz * H * 0.6,
    clamp(H * 0.05, 0.16, 0.5), clamp(H * 0.05, 0.16, 0.5), barkC, 'trunk'));
  for (let i = 0; i < tiers; i++) {
    const hgt = step * between(r, 1.75, 2.05), dia = Math.max(0.5, dia0 * (1 - i / (tiers + 0.7)) * between(r, 0.9, 1.08));
    const yc = minB + i * step + hgt * 0.5, off = dia * 0.07;
    const cx = x + lx * yc + between(r, -off, off), cz = z + lz * yc + between(r, -off, off);
    const tone = i / tiers, yaw = r() * TAU;
    const rx = between(r, -0.07, 0.07), rz = between(r, -0.07, 0.07);
    out.push(part('peak', cx, y0 + yc, cz, dia, hgt, dia * between(r, 0.9, 1.05), ramp(FLORA.cedar, tone + 0.08),
      rx, yaw, rz, 'tier'));
    // ずらした2枚目の円錐でギザギザの裾を作る（9角形×2＝18の切れ込み）
    out.push(part('peak', cx, y0 + yc - hgt * 0.06, cz, dia * 0.94, hgt * 0.94, dia * 0.94, ramp(FLORA.cedar, tone - 0.06),
      -rx, yaw + Math.PI / 9, -rz, 'tier'));
  }
  const tipH = H - crownTop + step * 0.6;
  out.push(part('peak', x + lx * H, y0 + H - tipH * 0.5, z + lz * H, Math.max(0.35, dia0 * 0.3), tipH, Math.max(0.35, dia0 * 0.3),
    ramp(FLORA.cedar, 1), between(r, -0.05, 0.05), r() * TAU, between(r, -0.05, 0.05), 'tier'));
  return out;
}

// ── 広葉樹 ────────────────────────────────────────────
// 二股の幹から大小の葉塊を楕円体に散らし、中心ほど大きく外周ほど小さくして「丸玉の羅列」を避ける。
export function broadleaf(r, x, z, o = {}, sun = [0.84, 0.54]) {
  const y0 = o.y ?? 0, H = Math.max(2, o.height ?? 6.5), out = [];
  const s = clamp(H / 6.5, 0.5, 1.7), { lx, lz } = leanOf(r, 0.02, 0.09), barkC = pick(FLORA.bark, r);
  const fork = H * between(r, 0.42, 0.52), dia = clamp(H * 0.075, 0.24, 0.62);
  const fx = x + lx * fork, fy = y0 + fork, fz = z + lz * fork;
  out.push(beam('tank', x, y0 - 0.05, z, fx, fy, fz, dia, dia, barkC, 'trunk'));
  out.push(part('peak', x, y0 + 0.18 * s, z, dia * 2, 0.5 * s, dia * 2, mixHex(barkC, 0x3b3a30, 0.25), 0, r() * TAU, 0, 'trunk'));
  const C = [x + lx * H * 0.72, y0 + H * 0.72, z + lz * H * 0.72];
  const R = [H * 0.34 * between(r, 0.88, 1.15), H * 0.24 * between(r, 0.9, 1.1), H * 0.34 * between(r, 0.88, 1.15)];
  const limbs = 2 + Math.floor(r() * 2), yaw0 = r() * TAU;
  for (let k = 0; k < limbs; k++) {
    const a = yaw0 + (k * TAU) / limbs;
    const ex = C[0] + Math.cos(a) * R[0] * 0.45, ey = C[1] - R[1] * 0.1, ez = C[2] + Math.sin(a) * R[2] * 0.45;
    out.push(beam('tank', fx, fy - 0.1, fz, ex, ey, ez, dia * 0.6, dia * 0.6, barkC, 'branch'));
  }
  out.push(part('leaf', C[0], C[1], C[2], R[0] * 0.72, R[1] * 0.8, R[2] * 0.72, ramp(FLORA.broad, 0.15), r() * TAU, r() * TAU, r() * TAU, 'crown'));
  const n = 9 + Math.floor(r() * 5);
  for (let j = 0; j < n; j++) {
    const a = r() * TAU, py = between(r, -0.5, 1), rad = Math.sqrt(between(r, 0.25, 1)) * Math.sqrt(1 - py * py * 0.55);
    const px = Math.cos(a) * rad, pz = Math.sin(a) * rad, dist = Math.min(1, Math.hypot(px, py, pz));
    const w = (0.95 - 0.38 * dist) * H * 0.2 * between(r, 0.85, 1.15);
    const tone = 0.48 + 0.34 * py + 0.2 * (px * sun[0] + pz * sun[1]) + between(r, -0.1, 0.1);
    const color = tone > 0.72 && r() < 0.28 ? pick(FLORA.warmLeaf, r) : ramp(FLORA.broad, tone);
    out.push(part('leaf', C[0] + px * R[0], C[1] + py * R[1], C[2] + pz * R[2], w, w * between(r, 0.7, 0.9), w * between(r, 0.85, 1.05),
      color, r() * TAU, r() * TAU, r() * TAU, 'crown'));
  }
  return out;
}

/** 低木（廃車の屋根・壁の根元・高架の上） */
export function shrub(r, x, y, z, size = 0.6) {
  const out = [], n = 3 + Math.floor(r() * 3);
  for (let j = 0; j < n; j++) {
    const a = r() * TAU, d = between(r, 0, 0.55) * size, w = between(r, 0.35, 0.6) * size * 1.4;
    out.push(part('leaf', x + Math.cos(a) * d, y + w * 0.45 + between(r, 0, 0.25) * size, z + Math.sin(a) * d,
      w, w * between(r, 0.6, 0.8), w, ramp(FLORA.broad, between(r, 0.2, 0.85)), r() * TAU, r() * TAU, r() * TAU, 'crown'));
  }
  return out;
}

/** 樹種名から木を生やす */
export function tree(kind, r, x, z, o = {}) {
  if (kind === 'birch') return birch(r, x, z, o);
  if (kind === 'cedar') return cedar(r, x, z, o);
  return broadleaf(r, x, z, o);
}

// ── 垂れツタのカーテン ──────────────────────────────────
// 壁の上端に沿って葉の帯（frond）を並べる。中央ほど長く垂れ、上端は濃い葉の塊で縁取る。
export function vineCurtain(r, o) {
  const { x0, z0, x1, z1, nx, nz, top } = o, out = [];
  const minBottom = o.minBottom ?? 0.35, maxLen = o.maxLen ?? top * 0.75;
  const width = o.width ?? [0.32, 0.55], density = o.density ?? 2.2, off = o.offset ?? 0.05;
  const len = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(nx, nz);
  const n = Math.max(1, Math.round(len * density * between(r, 0.75, 1.15)));
  for (let i = 0; i < n; i++) {
    const u = clamp((i + 0.5) / n + between(r, -0.3, 0.3) / n, 0, 1);
    const centre = 1 - Math.abs(2 * u - 1);
    const L = Math.min(maxLen * (0.3 + 0.7 * centre ** 0.8) * between(r, 0.62, 1.05), top - minBottom);
    if (L < 0.25) continue;
    out.push(part('frond', x0 + (x1 - x0) * u + nx * off, top + 0.04, z0 + (z1 - z0) * u + nz * off,
      between(r, width[0], width[1]), L, between(r, 0.9, 1.5), pick(FLORA.vine, r), 0, yaw + between(r, -0.12, 0.12), between(r, -0.05, 0.05), 'vine'));
  }
  const m = Math.max(1, Math.round(len * (o.clumps ?? 1.1)));
  for (let i = 0; i < m; i++) {
    const u = (i + 0.5) / m + between(r, -0.25, 0.25) / m, w = between(r, 0.26, 0.42) * (o.clumpScale ?? 1);
    out.push(part('leaf', x0 + (x1 - x0) * u + nx * (off + 0.04), top + between(r, -0.04, 0.06), z0 + (z1 - z0) * u + nz * (off + 0.04),
      w, w * between(r, 0.5, 0.7), w * between(r, 0.7, 0.9), pick(FLORA.vineTop, r), r() * TAU, r() * TAU, r() * TAU, 'vine'));
  }
  return out;
}

// ── 草花クラスタ ───────────────────────────────────────
// 苔マット＋背丈の違う草の束＋同じ種類でまとまる小さな花。maxY を超えない。
export function meadow(r, x, z, o = {}) {
  const out = [], R = o.radius ?? 0.8, maxY = o.maxY ?? GROUND_DECOR_MAX_Y, y0 = o.y ?? 0;
  if (o.moss !== false) {
    // 地面の苔マットはコンパクトに抑え（シール感を防ぐ）、立体的な草束でボリュームを出す
    const mossR = Math.min(R, 0.85);
    out.push(part('leaf', x, y0 + 0.012, z, mossR * between(r, 0.55, 0.8), 0.03, mossR * between(r, 0.45, 0.68),
      pick(FLORA.moss, r), 0, r() * TAU, 0, 'moss'));
  }
  const tufts = Math.max(2, Math.round((4 + r() * 5) * clamp(R, 0.5, 1.5)));
  const hMin = o.tall ? 0.32 : 0.16, hMax = o.tall ? 0.72 : maxY - 0.02;
  for (let i = 0; i < tufts; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * R * 0.82;
    const h = Math.min(between(r, hMin, hMax), maxY - y0 + (o.tall ? 1 : 0));
    out.push(part('tuft', x + Math.cos(a) * d, y0, z + Math.sin(a) * d, between(r, 0.28, 0.52), Math.max(0.08, h), between(r, 0.28, 0.52),
      pick(FLORA.grass, r), between(r, -0.1, 0.1), r() * TAU, between(r, -0.1, 0.1), 'tuft'));
  }
  if (r() < (o.flowers ?? 0.65)) {
    const kinds = Object.values(FLORA.flowers), color = pick(kinds, r), n = 2 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * R * 0.75, w = between(r, 0.04, 0.065), h = w * 0.7;
      const top = o.tall ? 0.6 : maxY - y0;
      out.push(part('leaf', x + Math.cos(a) * d, y0 + Math.min(between(r, 0.15, 0.25), top - h), z + Math.sin(a) * d, w, h, w,
        color, 0, r() * TAU, 0, 'flower'));
    }
  }
  return out;
}

/** 路面の割れ目（細いジグザグ）と、そこから芽吹く草 */
export function crack(r, x, z, angle) {
  const out = [], segs = 3 + Math.floor(r() * 4);
  let px = x, pz = z, a = angle;
  for (let i = 0; i < segs; i++) {
    const len = between(r, 0.45, 1.1);
    a += between(r, -0.7, 0.7);
    const qx = px + Math.cos(a) * len, qz = pz + Math.sin(a) * len;
    out.push(part('box', (px + qx) / 2, 0.026, (pz + qz) / 2, len + 0.04, 0.01, between(r, 0.04, 0.08), FLORA.crack, 0, -a, 0, 'crack'));
    if (r() < 0.6) {
      out.push(part('tuft', qx, 0, qz, between(r, 0.18, 0.32), between(r, 0.07, 0.17), between(r, 0.18, 0.32), pick(FLORA.grass, r),
        0, r() * TAU, 0, 'tuft'));
    }
    px = qx; pz = qz;
  }
  if (r() < 0.5) out.push(part('leaf', x, 0.026, z, between(r, 0.2, 0.45), 0.02, between(r, 0.15, 0.3), pick(FLORA.moss, r), 0, r() * TAU, 0, 'moss'));
  return out;
}

/** 形状ごとの上端（原点の違いを吸収） */
export function partTop(p) {
  if (p.shape === 'tuft') return p.y + p.h;
  if (p.shape === 'frond') return p.y;
  if (p.shape === 'leaf') return p.y + p.h;
  return p.y + p.h / 2;
}
/** 形状ごとの下端 */
export function partBottom(p) {
  if (p.shape === 'tuft') return p.y;
  if (p.shape === 'frond') return p.y - p.h;
  if (p.shape === 'leaf') return p.y - p.h;
  return p.y - p.h / 2;
}

const DEFAULT_RUIN_FOOTPRINTS = Object.freeze(
  buildAllRuins(RUIN_SITES).map((r) => Object.freeze({ x: r.x, z: r.z, w: r.w, d: r.d }))
);

/**
 * 廃墟4棟の外壁内側（+margin）および家の床内を植生禁止の予約矩形として返す。
 * @param {{ruins?:Array, houses?:Array, includeDefaultRuins?:boolean, margin?:number}} [opt]
 */
export function buildReservedRects({ ruins = null, houses = null, includeDefaultRuins = true, margin = 0.5 } = {}) {
  const m = Number.isFinite(margin) ? margin : 0.5;
  const rects = [];
  const ruinList = Array.isArray(ruins) && ruins.length ? ruins : (includeDefaultRuins ? DEFAULT_RUIN_FOOTPRINTS : []);
  for (const r of ruinList) {
    if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.z)) continue;
    const hw = (Number.isFinite(r.w) ? r.w : 14) / 2 + m;
    const hd = (Number.isFinite(r.d) ? r.d : 11) / 2 + m;
    rects.push({ minX: r.x - hw, maxX: r.x + hw, minZ: r.z - hd, maxZ: r.z + hd });
  }
  if (Array.isArray(houses)) {
    for (const h of houses) {
      if (!h || !Number.isFinite(h.x) || !Number.isFinite(h.z)) continue;
      const hw = (Number.isFinite(h.w) ? h.w / 2 : 3.6) + m;
      const hd = (Number.isFinite(h.d) ? h.d / 2 : 3.6) + m;
      rects.push({ minX: h.x - hw, maxX: h.x + hw, minZ: h.z - hd, maxZ: h.z + hd });
    }
  }
  return rects;
}

/** 点 (x, z) が予約矩形のいずれかの内側にあるか */
export function isInReservedRect(x, z, rects) {
  if (!Array.isArray(rects) || !rects.length) return false;
  for (const rc of rects) {
    if (x >= rc.minX && x <= rc.maxX && z >= rc.minZ && z <= rc.maxZ) return true;
  }
  return false;
}

/** 予約矩形内に入る地上草花・ツタパーツを除外する */
export function filterFloraParts(parts, rects) {
  if (!Array.isArray(parts) || !Array.isArray(rects) || !rects.length) return parts || [];
  return parts.filter((p) => !isInReservedRect(p.x, p.z, rects));
}

/** frontier 広大フィールドの野草クラスターを決定論的に散布（予約矩形を回避） */
export function scatterFrontierMeadows(rng, half, rects = [], count = 160) {
  const out = [];
  if (half <= 60) return out;
  for (let i = 0; i < count; i++) {
    const mx = (rng() * 2 - 1) * (half - 10);
    const mz = (rng() * 2 - 1) * (half - 10);
    if (Math.abs(mx + 7) < 6.5 || Math.abs(mz - 26) < 5.5) continue;
    if (isInReservedRect(mx, mz, rects)) continue;
    const parts = filterFloraParts(meadow(rng, mx, mz, { radius: 1.6, flowers: 0.65 }), rects);
    for (const p of parts) out.push(p);
  }
  return out;
}
