// ステルスできる背の高い草むら（純データ配置 + O(1) 空間ハッシュ + 描画）。
// 普通の足元草と一目で区別できる「隠れられる茂み」を、core の空き地・路傍から
// 外周4バイオームまで決定論的に配置する。しゃがみ頭頂 0.85m を完全に覆い、
// 立ち姿 1.45m は頭が少し出る 1.20〜1.50m の背丈で統一する。
//
// - planStealthGrass: Three.js 非依存の純データ配置。道路舗装上・水面下・造成
//   パッド・急崖・スタート直近を厳格に除外し、中央核と道路脇にも意図的に置く。
//   map.boxes には一切触れない（衝突は空間ハッシュで毎フレーム O(1) 判定）。
// - createStealthGrassIndex: 16m 空間ハッシュによる隠蔽判定（depth 0..1）。
// - createStealthGrassVisuals: 2 InstancedMesh 以内（背の高い湾曲ブレード＋
//   穂先クラスター）＋ applyHeightFog ＋ 風揺れ／プレイヤーかき分けシェーダ。

import { biomeAt } from './world_biomes.mjs?v=1';
import { WATER_Y } from './terrain.mjs?v=96';
import { applyHeightFog } from './render_profile.mjs?v=124';

const TAU = Math.PI * 2;

export const STEALTH_GRASS_DEFAULT_SEED = 0x5eed57a5;
export const STEALTH_GRASS_MIN_RADIUS = 2.2;
export const STEALTH_GRASS_MAX_RADIUS = 3.8;
export const STEALTH_GRASS_MIN_HEIGHT = 1.2;
export const STEALTH_GRASS_MAX_HEIGHT = 1.5;
export const STEALTH_GRASS_MIN_CLUMPS = 10;
export const STEALTH_GRASS_MAX_CLUMPS = 18;
/** 幹線道路からの最低離隔（m）。roadDistance < 6.2 は禁止。 */
export const STEALTH_GRASS_ROAD_CLEARANCE = 6.2;
/** 待ち伏せに使える道路脇の帯（m）。この帯へ意図的に多めに生やす。 */
export const STEALTH_GRASS_ROAD_BAND = Object.freeze([6.5, 14]);
/** 造成パッドからの追加マージン（m）。terrain.pads の縁 + 2.5m を空ける。 */
export const STEALTH_GRASS_PAD_MARGIN = 2.5;
/** 急崖の除外勾配。normalAt().slope > 0.65 は禁止（実際は 0.60 を上限に採用）。 */
export const STEALTH_GRASS_MAX_SLOPE = 0.65;
/** スタート地点直近の除外半径（m）。 */
export const STEALTH_GRASS_START_CLEARANCE = 18;

const MAX_SLOPE_INTERNAL = 0.6;
const MIN_SPACING = 7.5;
const CELL = 16;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);
const finiteOr = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

function makeRng(seed = STEALTH_GRASS_DEFAULT_SEED) {
  let s = (Number.isFinite(seed) ? seed : STEALTH_GRASS_DEFAULT_SEED) >>> 0;
  if (!s) s = STEALTH_GRASS_DEFAULT_SEED;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 16進色を決定的にわずかへ明暗をずらす（パッチごとの質感差）。 */
function jitterColor(hex, rng, amount = 0.08) {
  const f = 1 + (rng() * 2 - 1) * amount;
  const r = Math.round(clamp(((hex >> 16) & 255) * f, 0, 255));
  const g = Math.round(clamp(((hex >> 8) & 255) * f, 0, 255));
  const b = Math.round(clamp((hex & 255) * f, 0, 255));
  return (r << 16) | (g << 8) | b;
}

function pick(rng, list) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

/**
 * バイオーム別の茎色・穂先色。水彩・ガッシュ背景美術に溶け込む深緑〜若草の
 * 細長いアシ／ススキの茎と、光に透ける淡いアイボリー〜薄黄金の穂。
 * 真っ黄色のバナナ葉（旧 0xd0c078 等）は全廃。town（core）と highway は同系。
 */
const TOWN_PALETTE = Object.freeze({
  stems: Object.freeze([0x8fa864, 0x9cb46f, 0x82a05e, 0xa8bc7d, 0x93ab68]),
  tips: Object.freeze([0xf2ecc8, 0xe8e2b4, 0xfaf2d4, 0xeee4ae]),
});
export const STEALTH_GRASS_PALETTES = Object.freeze({
  forest: Object.freeze({
    stems: Object.freeze([0x7d9a63, 0x8ca971, 0x86a266, 0x74925a, 0x97b176]),
    tips: Object.freeze([0xeee8c2, 0xe2dcb2, 0xf4edd0, 0xdfe0b0]),
  }),
  wetlands: Object.freeze({
    stems: Object.freeze([0x93b096, 0xa2c0a6, 0x88a68f, 0xacc8ac, 0x9ab99d]),
    tips: Object.freeze([0xf6efd4, 0xeee5c6, 0xfcf5dc, 0xe8e0b8]),
  }),
  wasteland: Object.freeze({
    stems: Object.freeze([0xbfa374, 0xc9ad7e, 0xd2b785, 0xc6bc8e, 0xb69870]),
    tips: Object.freeze([0xf2e2b8, 0xe8d6a8, 0xf8ecc4, 0xe0cc9e]),
  }),
  highway: Object.freeze({
    stems: Object.freeze([0x9cb46f, 0x8fa864, 0x82a05e, 0xa8bc7d, 0x93ab68]),
    tips: Object.freeze([0xf2ecc8, 0xe8e2b4, 0xfaf2d4, 0xeee4ae]),
  }),
  town: TOWN_PALETTE,
  core: TOWN_PALETTE,
});

/**
 * 造成パッド（terrain.pads の正規化済み形式にも、生の {shape,x,z,w,d,r} 形式にも
 * 対応）の縁 + 2.5m の内側に入るかを返す。
 */
function insideAnyPad(x, z, pads, margin = STEALTH_GRASS_PAD_MARGIN) {
  if (!Array.isArray(pads)) return false;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    if (p.shape === 'rect') {
      const hw = Number.isFinite(p.hw) ? p.hw : (Number.isFinite(p.w) ? p.w * 0.5 : 0);
      const hd = Number.isFinite(p.hd) ? p.hd : (Number.isFinite(p.d) ? p.d * 0.5 : 0);
      if (Math.abs(x - p.x) < hw + margin && Math.abs(z - p.z) < hd + margin) return true;
    } else {
      const r = Number.isFinite(p.r) ? p.r : (Number.isFinite(p.w) ? p.w * 0.5 : 0);
      const dx = x - p.x, dz = z - p.z, rr = r + margin;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
  }
  return false;
}

/** 池・湖の楕円内（margin 拡張込み）かどうか。 */
function insideAnyBasin(x, z, basins, margin) {
  for (let i = 0; i < basins.length; i++) {
    const b = basins[i];
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.rx)) continue;
    const rx = b.rx + margin, rz = (Number.isFinite(b.rz) ? b.rz : b.rx) + margin;
    if (rx <= 0 || rz <= 0) continue;
    const dx = (x - b.x) / rx, dz = (z - b.z) / rz;
    if (dx * dx + dz * dz < 1) return true;
  }
  return false;
}

/**
 * 背の高いステルス草むらパッチを決定論的に配置する（純データ・Three.js 非依存）。
 *
 * 除外条件（すべて厳格）:
 * - スタート直近 r < 18m（配置範囲は r <= half - 14m）
 * - 道路舗装上 roadDistance < 6.2m（道路脇 6.5〜14m へは意図的に多めに生やす）
 * - 水面下（terrain.heightAt < WATER_Y + 0.10m、pond / lakes 楕円内、
 *   waterwayTest(x, z, radius * 0.6)）
 * - 造成パッド terrain.pads の縁 + 2.5m
 * - 急崖 normalAt().slope > 0.65（実際は 0.60 を上限に採用）
 *
 * 目標数: half=600 で約230パッチ。half=320〜1000 へ面積スケールする
 * （half=320 で約65、half=1000 で約639）。r=20〜95m の中央核へも
 * 20〜35パッチを先に配置し、ゲーム開始直後からステルスを体験できる。
 *
 * @param {{half?:number, terrain?:object, pond?:object, lakes?:Array,
 *          waterwayTest?:function, seed?:number}} opts
 * @returns {{patches:Array, half:number, seed:number, count:number, total:number, counts:object}}
 *   各パッチは { id, x, y, z, radius, height, biome, color, tipColor, clumpCount, seed }。
 */
export function planStealthGrass({
  half = 600,
  terrain = null,
  pond = null,
  lakes = [],
  waterwayTest = null,
  seed = STEALTH_GRASS_DEFAULT_SEED,
} = {}) {
  const safeHalf = Number.isFinite(Number(half)) && Number(half) > 0 ? Number(half) : 600;
  const numericSeed = finiteOr(seed, STEALTH_GRASS_DEFAULT_SEED);
  const rng = makeRng(numericSeed);
  const pads = Array.isArray(terrain?.pads) ? terrain.pads : [];
  const basins = [];
  if (pond) basins.push(pond);
  if (Array.isArray(lakes)) for (const l of lakes) if (l) basins.push(l);
  const hasRoad = typeof terrain?.roadDistance === 'function';
  const hasHeight = typeof terrain?.heightAt === 'function';
  const hasNormal = typeof terrain?.normalAt === 'function';
  const hasWaterway = typeof waterwayTest === 'function';

  const limit = Math.max(48, safeHalf - 14);
  const areaScale = (safeHalf / 600) ** 2;
  const totalTarget = Math.max(12, Math.round(230 * areaScale));
  const coreTarget = clamp(
    Math.round(28 * clamp(safeHalf / 600, 0.72, 1.25)),
    10,
    Math.min(35, totalTarget),
  );
  const roadTarget = hasRoad ? Math.round(totalTarget * 0.2) : 0;

  const patches = [];
  let corePlaced = 0;
  const grid = new Map();
  const pushGrid = (item) => {
    const key = `${Math.floor(item.x / CELL)},${Math.floor(item.z / CELL)}`;
    let list = grid.get(key);
    if (!list) { list = []; grid.set(key, list); }
    list.push(item);
  };
  const tooClose = (x, z, radius) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = grid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const ex = p.x - x, ez = p.z - z;
          const d2 = ex * ex + ez * ez;
          if (d2 < MIN_SPACING * MIN_SPACING) return true;
          const overlap = (radius + p.radius) * 0.78;
          if (d2 < overlap * overlap) return true;
        }
      }
    }
    return false;
  };

  function canPlace(x, z, radius) {
    const r = Math.hypot(x, z);
    if (r < STEALTH_GRASS_START_CLEARANCE || r > limit) return false;
    if (hasRoad && terrain.roadDistance(x, z) < STEALTH_GRASS_ROAD_CLEARANCE) return false;
    if (insideAnyPad(x, z, pads)) return false;
    if (insideAnyBasin(x, z, basins, 1.0 + radius * 0.35)) return false;
    if (hasWaterway) {
      let inWaterway = false;
      try { inWaterway = !!waterwayTest(x, z, radius * 0.6); } catch { return false; }
      if (inWaterway) return false;
    }
    if (hasHeight) {
      const y = terrain.heightAt(x, z);
      if (!Number.isFinite(y) || y < WATER_Y + 0.1) return false;
    }
    if (hasNormal) {
      const slope = terrain.normalAt(x, z, 0.5)?.slope;
      if (!Number.isFinite(slope) || slope > MAX_SLOPE_INTERNAL) return false;
    }
    return true;
  }

  function tryAdd(x, z) {
    const radius = STEALTH_GRASS_MIN_RADIUS + rng() * (STEALTH_GRASS_MAX_RADIUS - STEALTH_GRASS_MIN_RADIUS);
    const height = STEALTH_GRASS_MIN_HEIGHT + rng() * (STEALTH_GRASS_MAX_HEIGHT - STEALTH_GRASS_MIN_HEIGHT);
    if (!canPlace(x, z, radius)) return false;
    // 中央核（r=20〜95m）は全フェーズ通して最大35個に収める。
    const fromCenter = Math.hypot(x, z);
    if (fromCenter >= 20 && fromCenter <= 95 && corePlaced >= 35) return false;
    if (tooClose(x, z, radius)) return false;
    const biome = biomeAt(x, z).id;
    const palette = STEALTH_GRASS_PALETTES[biome] || STEALTH_GRASS_PALETTES.town;
    const patch = {
      id: patches.length,
      x,
      y: hasHeight ? terrain.heightAt(x, z) : 0,
      z,
      radius,
      height,
      biome,
      color: jitterColor(pick(rng, palette.stems), rng),
      tipColor: jitterColor(pick(rng, palette.tips), rng),
      clumpCount: STEALTH_GRASS_MIN_CLUMPS
        + Math.floor(rng() * (STEALTH_GRASS_MAX_CLUMPS - STEALTH_GRASS_MIN_CLUMPS + 1)),
      seed: Math.floor(rng() * 4294967296) >>> 0,
    };
    if (!Number.isFinite(patch.y)) return false;
    patches.push(patch);
    if (fromCenter >= 20 && fromCenter <= 95) corePlaced++;
    pushGrid(patch);
    return true;
  }

  // 1. 中央核（r=20〜95m）へ先に配置し、開始直後からステルス草むらを体験できるようにする。
  {
    const coreMax = Math.min(95, limit);
    let attempts = 0;
    const maxAttempts = coreTarget * 160 + 800;
    while (patches.length < coreTarget && attempts++ < maxAttempts && coreMax > 22) {
      const r = Math.sqrt(20 * 20 + rng() * (coreMax * coreMax - 20 * 20));
      const a = rng() * TAU;
      tryAdd(Math.cos(a) * r, Math.sin(a) * r);
    }
  }

  // 2. 道路脇（6.5〜14m）へ待ち伏せ用の帯を意図的に生やす。
  if (hasRoad && roadTarget > 0) {
    const roadStart = patches.length;
    let attempts = 0;
    const maxAttempts = roadTarget * 300 + 1000;
    while (patches.length - roadStart < roadTarget && attempts++ < maxAttempts) {
      const x = (rng() * 2 - 1) * limit;
      const z = (rng() * 2 - 1) * limit;
      const d = terrain.roadDistance(x, z);
      if (d < STEALTH_GRASS_ROAD_BAND[0] || d > STEALTH_GRASS_ROAD_BAND[1]) continue;
      tryAdd(x, z);
    }
  }

  // 3. ワールド全体（r=18m〜half-14m の円盤）へ不足分を補う。
  {
    let attempts = 0;
    const maxAttempts = totalTarget * 80 + 1500;
    while (patches.length < totalTarget && attempts++ < maxAttempts) {
      const x = (rng() * 2 - 1) * limit;
      const z = (rng() * 2 - 1) * limit;
      tryAdd(x, z);
    }
  }

  const byBiome = {};
  let core = 0;
  let roadside = 0;
  for (const p of patches) {
    byBiome[p.biome] = (byBiome[p.biome] || 0) + 1;
    const r = Math.hypot(p.x, p.z);
    if (r >= 20 && r <= 95) core++;
    if (hasRoad) {
      const d = terrain.roadDistance(p.x, p.z);
      if (d >= STEALTH_GRASS_ROAD_BAND[0] && d <= STEALTH_GRASS_ROAD_BAND[1]) roadside++;
    }
  }
  const counts = { total: patches.length, byBiome, core, roadside };
  return { patches, half: safeHalf, seed: numericSeed, count: patches.length, total: patches.length, counts };
}

/**
 * 配置（planStealthGrass）と描画（createStealthGrassVisuals）で完全同一の株数表を作る。
 * パッチごとの clumpCount は plan に記録済みで、描画側はそれをそのまま使う。
 * ここでは「総株数」の 1 箇所定義だけを担う（テストが合計を突き合わせる）。
 */
export function stealthGrassClumpTotal(plan) {
  const list = patchListOf(plan);
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    if (!Number.isFinite(p.radius) || p.radius <= 0) continue;
    total += clamp(Math.floor(finiteOr(p.clumpCount, STEALTH_GRASS_MIN_CLUMPS)), 1, 64);
  }
  return total;
}


/** plan オブジェクト／配列のどちらからでもパッチ一覧を取り出す。 */
function patchListOf(input) {
  if (Array.isArray(input)) return input;
  if (input && Array.isArray(input.patches)) return input.patches;
  return [];
}

/**
 * O(1) 空間ハッシュによる隠蔽判定インデックス。map.boxes は一切増やさない。
 * 各パッチを「中心±radius の円が重なる全セル」へ登録するので、query は
 * 自セルの候補だけを見れば円内判定が完結する（毎フレーム定数時間）。
 *
 * @param {Array|object} patches planStealthGrass の patches（配列）または plan 自体。
 * @param {number} cellSize セルサイズ（m）。不正値は16にフォールバックする。
 * @returns {{count:number, cellSize:number, query:function}}
 */
export function createStealthGrassIndex(patches, cellSize = 16) {
  const safeCell = Number.isFinite(Number(cellSize)) && Number(cellSize) > 0 ? Number(cellSize) : 16;
  const cells = new Map();
  const list = patchListOf(patches);
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const radius = Number(p.radius);
    if (!Number.isFinite(radius) || radius <= 0) continue;
    const minCx = Math.floor((p.x - radius) / safeCell);
    const maxCx = Math.floor((p.x + radius) / safeCell);
    const minCz = Math.floor((p.z - radius) / safeCell);
    const maxCz = Math.floor((p.z + radius) / safeCell);
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = `${cx},${cz}`;
        let bucket = cells.get(key);
        if (!bucket) { bucket = []; cells.set(key, bucket); }
        bucket.push(p);
      }
    }
  }

  function query(x, z) {
    const miss = { inGrass: false, depth: 0, patch: null };
    if (!cells.size) return miss;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return miss;
    const bucket = cells.get(`${Math.floor(x / safeCell)},${Math.floor(z / safeCell)}`);
    if (!bucket) return miss;
    let best = null;
    let bestDepth = 0;
    for (let i = 0; i < bucket.length; i++) {
      const p = bucket[i];
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > p.radius) continue;
      const depth = clamp01(1 - (d / p.radius) * 0.85);
      if (!best || depth > bestDepth) {
        best = p;
        bestDepth = depth;
      }
    }
    if (!best) return miss;
    return { inGrass: true, depth: bestDepth, patch: best };
  }

  return { count: list.length, cellSize: safeCell, query };
}

// ── 描画ジオメトリ（単位高さ1・原点接地の株。インスタンスで patch.height へ伸ばす） ──
//
// 旧: 11 本の「先細りブレード板」＋頂上の十字カード → 太い三角ポリゴンが
//     浮いて見えた。新: 3 枚交差のわずかに湾曲した大きなクロスカードに、
//     24〜36 本のアシ・ススキ（羽毛状の穂つき）をプロシージャル油彩で描く。
//     同じ 2 InstancedMesh（ブレード＋穂先）の枠をそのまま使い、
//     1 枚あたりの情報量でフサフサ感を出す（ドローコールは増やさない）。

/** クロスカードの配置（3 枚・60° 交差・有機的なねじれ）。 */
function cardSpecs() {
  const specs = [];
  const count = 3;
  for (let i = 0; i < count; i++) {
    const a = (i * Math.PI) / count + 0.13 * Math.sin(i * 2.1 + 0.7);
    const bend = (0.10 + 0.04 * Math.sin(i * 3.7)) * (i % 2 === 0 ? 1 : -1);
    specs.push({
      dx: Math.cos(a),
      dz: Math.sin(a),
      px: -Math.sin(a),
      pz: Math.cos(a),
      bend,
      halfW: 0.60 + 0.06 * Math.sin(i * 4.3),
      twist: 0.24 * Math.sin(i * 2.9),
    });
  }
  return specs;
}

/** 現在のブレード/穂先ジオメトリが持つカード仕様（テスト・デバッグ用）。 */
export function stealthCardSpecs() {
  return cardSpecs();
}

/** 上向き (0,1,0) へ 85% ブレンドした柔らかい法線。 */
function upBlendedNormal(nx, nz) {
  const len = Math.hypot(nx, nz);
  const sx = len > 1e-6 ? nx / len : 1;
  const sz = len > 1e-6 ? nz / len : 0;
  const vx = sx * 0.15, vy = 1.0, vz = sz * 0.15;
  const l = Math.hypot(vx, vy, vz);
  return [vx / l, vy / l, vz / l];
}

/** 背の高い油彩クロスカード（根元原点・高さ約1.0）。色は階調のみでインスタンス色と掛け合わせる。 */
function makeBladeGeometry(T) {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  const rows = 9;
  // 3 重乗算の黒潰れを解消するため、ほぼ全段を陽だまりの明度に保つ
  // （接地の陰りはシェーダー側の _sgAO だけで付ける）。
  const shades = [0.76, 0.83, 0.89, 0.94, 0.97, 1.0, 1.0, 1.0, 1.0];
  for (const b of cardSpecs()) {
    const base = pos.length / 3;
    const [nx, ny, nz] = upBlendedNormal(b.dx, b.dz);
    const flipU = b.px > 0; // 裏表で U を反転（同じ絵柄を両面で見せる）
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const w = b.halfW * (1.0 - 0.30 * t * t);
      const drift = b.bend * (t * t);
      const cx = b.dx * drift + b.px * b.twist * t * t * w;
      const cz = b.dz * drift + b.pz * b.twist * t * t * w;
      pos.push(
        cx - b.px * w, t, cz - b.pz * w,
        cx + b.px * w, t, cz + b.pz * w,
      );
      nor.push(nx, ny, nz, nx, ny, nz);
      const sh = shades[r];
      col.push(sh * 0.97, sh * 0.97, sh * 0.97, sh, sh, sh);
      const u0 = flipU ? 0.98 : 0.02;
      const u1 = flipU ? 0.02 : 0.98;
      uv.push(u0, t, u1, t);
    }
    for (let r = 0; r < rows - 1; r++) {
      const v0 = base + r * 2, v1 = v0 + 1, v2 = v0 + 2, v3 = v0 + 3;
      idx.push(v0, v1, v3, v0, v3, v2);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 穂先ジオメトリ。茂みの頭頂 0.82〜1.06 に、羽毛状の穂カードを 2 枚重ねる。
 * tipColor で塗り分け、インスタンスごとに色をジッターして「銀褐の波」を作る。
 */
function makeTipGeometry(T) {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  for (let c = 0; c < cardSpecs().length; c++) {
    const b = cardSpecs()[c];
    for (let plane = 0; plane < 2; plane++) {
      const ax = plane === 0 ? b.px : b.dx;
      const az = plane === 0 ? b.pz : b.dz;
      const [nx, ny, nz] = upBlendedNormal(plane === 0 ? b.dx : b.px, plane === 0 ? b.dz : b.pz);
      const base = pos.length / 3;
      const y0 = 0.80 + 0.03 * plane;
      const y1 = 0.90 + 0.02 * Math.sin(c * 3.1 + plane);
      const y2 = 1.0 + 0.03 * Math.sin(c * 2.3);
      const wpx = b.halfW * 0.52;
      const rows = [
        { t: y0, w: wpx * 1.06, shade: 0.82 },
        { t: y1, w: wpx * 0.86, shade: 0.95 },
        { t: y2, w: wpx * 0.46, shade: 1.0 },
      ];
      for (const row of rows) {
        const cx = b.dx * b.bend * row.t * row.t;
        const cz = b.dz * b.bend * row.t * row.t;
        pos.push(
          cx - ax * row.w, row.t, cz - az * row.w,
          cx + ax * row.w, row.t, cz + az * row.w,
        );
        nor.push(nx, ny, nz, nx, ny, nz);
        col.push(row.shade, row.shade, row.shade, row.shade, row.shade, row.shade);
        // 穂の帯（テクスチャ中央の羽毛部分）を V 方向に引き伸ばして使う。
        uv.push(0.08, row.t, 0.92, row.t);
      }
      idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
      idx.push(base + 2, base + 3, base + 5, base + 2, base + 5, base + 4);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// ── プロシージャル厚塗り油彩テクスチャ（512²・アルファ抜きアシ／ススキカード） ──
//
// 1 枚に 24〜36 本の細いアシ・ススキの葉と、柔らかな羽毛状の穂（銀ベージュ〜
// くすんだ黄金アンバー）を油彩筆致で描く。`document` が無い Node 環境では
// 安全に null（テクスチャ無しの頂点カラー描画へ倒れる）。

export const STEALTH_CARD_TEX_SIZE = 512;
export const STEALTH_CARD_BLADES_MIN = 24;
export const STEALTH_CARD_BLADES_MAX = 36;

// 陽だまりの黄緑の茎 × 明るいアイボリー黄金の穂（リファレンス左下のススキの明るさ）。
const REED_STEM_COLS = [[138, 166, 96], [156, 180, 110], [124, 158, 90], [172, 188, 118]];
const REED_LEAF_COLS = [[180, 204, 116], [200, 216, 134], [164, 196, 108], [214, 220, 146]];
const PLUME_COLS = [[246, 240, 200], [234, 226, 178], [252, 248, 214], [228, 226, 176]];

function cardRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    s = Math.imul(s, 1274126177) >>> 0;
    return (s >>> 0) / 4294967296;
  };
}

function mixPaint(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

const rgbaOf = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** アシ・ススキの茂みカード 1 枚を油彩で塗る（24〜36 本＋羽毛の穂）。 */
export function paintReedCard(canvas) {
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (!ctx) return null;
  const size = canvas.width || STEALTH_CARD_TEX_SIZE;
  const rng = cardRng(0x7ea4c0de);
  const rnd = (lo, hi) => lo + (hi - lo) * rng();
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

  ctx.clearRect(0, 0, size, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const total = STEALTH_CARD_BLADES_MIN
    + Math.floor(rng() * (STEALTH_CARD_BLADES_MAX - STEALTH_CARD_BLADES_MIN + 1));

  for (let i = 0; i < total; i++) {
    // 背の高いアシ: 根元は下部にまとまり、ミップマップでも消えない太さ(12〜22px→先端3〜6px)でしなる。
    const rootX = size * rnd(0.06, 0.94);
    const len = rnd(0.64, 1.0);
    const tipY = size * (1 - len);
    const sway = (rng() * 2 - 1) * size * rnd(0.05, 0.22);
    const tipX = Math.max(size * 0.02, Math.min(size * 0.98, rootX + sway));
    const ctrlX = rootX + sway * rnd(0.2, 0.6);
    const ctrlY = (size + tipY) * 0.52;
    const w0 = rnd(12.0, 21.0);
    const w1 = w0 * rnd(0.20, 0.34);
    const isLeaf = rng() < 0.45;
    const stemCol = pick(REED_STEM_COLS);
    const leafCol = pick(REED_LEAF_COLS);
    const shade = rnd(0.84, 1.06);
    const bez = (t) => {
      const mt = 1 - t;
      return [
        mt * mt * rootX + 2 * mt * t * ctrlX + t * t * tipX,
        mt * mt * size + 2 * mt * t * ctrlY + t * t * tipY,
      ];
    };
    let prev = bez(0);
    const segs = 15;
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      const cur = bez(t);
      const colr = isLeaf
        ? mixPaint(stemCol, leafCol, 0.35 + 0.65 * Math.sin(t * Math.PI))
        : mixPaint(stemCol, leafCol, t * 0.8);
      const c = [
        Math.max(0, Math.min(255, Math.round(colr[0] * shade))),
        Math.max(0, Math.min(255, Math.round(colr[1] * shade))),
        Math.max(0, Math.min(255, Math.round(colr[2] * shade))),
      ];
      ctx.strokeStyle = rgbaOf(c, 1.0);
      ctx.lineWidth = w0 + (w1 - w0) * t;
      ctx.beginPath();
      ctx.moveTo(prev[0], prev[1]);
      ctx.lineTo(cur[0], cur[1]);
      ctx.stroke();
      if (t > 0.25 && t < 0.9) {
        const hl = [
          Math.min(255, Math.round(c[0] * 1.18 + 10)),
          Math.min(255, Math.round(c[1] * 1.16 + 10)),
          Math.min(255, Math.round(c[2] * 1.1 + 8)),
        ];
        ctx.strokeStyle = rgbaOf(hl, 0.22);
        ctx.lineWidth = Math.max(1, (w0 + (w1 - w0) * t) * 0.32);
        ctx.beginPath();
        ctx.moveTo(prev[0] - 1.2, prev[1]);
        ctx.lineTo(cur[0] - 1.2, cur[1]);
        ctx.stroke();
      }
      // 光に透ける淡いアイボリー〜薄黄金の穂先（水彩の透明感）。
      if (t > 0.62) {
        const glow = mixPaint(c, [240, 232, 200], 0.55 * (t - 0.62) / 0.38);
        ctx.strokeStyle = rgbaOf(glow, 0.20 + 0.24 * (t - 0.62) / 0.38);
        ctx.lineWidth = Math.max(0.8, (w0 + (w1 - w0) * t) * 0.5);
        ctx.beginPath();
        ctx.moveTo(prev[0], prev[1]);
        ctx.lineTo(cur[0], cur[1]);
        ctx.stroke();
      }
      prev = cur;
    }

    // 羽毛状の穂（ススキ）: 先端に柔らかな毛羽を放射状に重ねる。
    if (rng() < 0.72) {
      const tip = bez(1);
      const plumeLen = size * rnd(0.06, 0.15);
      const plumeCol = pick(PLUME_COLS);
      const barbs = 10 + Math.floor(rng() * 10);
      const angJitter = rnd(-0.35, 0.35);
      for (let b = 0; b < barbs; b++) {
        const ang = angJitter + (b / (barbs - 1) - 0.5) * 1.5;
        const dirX = Math.sin(ang);
        const dirY = -Math.cos(ang) - 0.15;
        const dx = dirX * plumeLen * rnd(0.5, 1.0);
        const dy = dirY * plumeLen * rnd(0.5, 1.0);
        const c = [
          Math.max(0, Math.min(255, Math.round(plumeCol[0] * rnd(0.88, 1.06)))),
          Math.max(0, Math.min(255, Math.round(plumeCol[1] * rnd(0.88, 1.06)))),
          Math.max(0, Math.min(255, Math.round(plumeCol[2] * rnd(0.88, 1.06)))),
        ];
        ctx.strokeStyle = rgbaOf(c, rnd(0.24, 0.56));
        ctx.lineWidth = rnd(1.0, 2.6);
        ctx.beginPath();
        ctx.moveTo(tip[0], tip[1]);
        ctx.quadraticCurveTo(
          tip[0] + dx * 0.4, tip[1] + dy * 0.7,
          tip[0] + dx, tip[1] + dy,
        );
        ctx.stroke();
      }
      ctx.fillStyle = rgbaOf(mixPaint(plumeCol, [222, 206, 168], 0.35), 0.5);
      for (let d = 0; d < 4; d++) {
        ctx.beginPath();
        ctx.ellipse(
          tip[0] + rnd(-4, 4), tip[1] + rnd(-10, 3),
          rnd(1.2, 2.6), rnd(1.8, 3.6), rnd(-0.7, 0.7), 0, Math.PI * 2,
        );
        ctx.fill();
      }
    }
  }
  return { blades: total };
}

/** 透過ピクセルへ近傍の不透明色を拡張し、ミップマップ時の白フチ・黒ハローを消す。 */
function applyColorBleed(canvas, passes = 10) {
  const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx || typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') return;
  const w = canvas.width | 0, h = canvas.height | 0;
  if (w < 3 || h < 3) return;
  let img;
  try { img = ctx.getImageData(0, 0, w, h); } catch { return; }
  const data = img.data;
  const n = w * h;
  const alphaCopy = new Uint8ClampedArray(n);
  const valid = new Uint8Array(n);
  const tempR = new Uint8ClampedArray(n);
  const tempG = new Uint8ClampedArray(n);
  const tempB = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    tempR[i] = data[i * 4];
    tempG[i] = data[i * 4 + 1];
    tempB[i] = data[i * 4 + 2];
    alphaCopy[i] = data[i * 4 + 3];
    if (alphaCopy[i] > 16) valid[i] = 1;
  }
  const nextValid = new Uint8Array(valid);
  const offsets = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (valid[idx]) continue;
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let k = 0; k < 8; k++) {
          const nb = idx + offsets[k];
          if (valid[nb]) { sr += tempR[nb]; sg += tempG[nb]; sb += tempB[nb]; cnt++; }
        }
        if (cnt > 0) {
          tempR[idx] = (sr / cnt) | 0;
          tempG[idx] = (sg / cnt) | 0;
          tempB[idx] = (sb / cnt) | 0;
          nextValid[idx] = 1;
        }
      }
    }
    valid.set(nextValid);
  }
  for (let i = 0; i < n; i++) {
    data[i * 4] = tempR[i];
    data[i * 4 + 1] = tempG[i];
    data[i * 4 + 2] = tempB[i];
    data[i * 4 + 3] = alphaCopy[i];
  }
  ctx.putImageData(img, 0, 0);
}

/** 512×512 のアルファ抜き水彩アシ／ススキテクスチャ（カラーブリード付き）。`document` 無しなら null。 */
export function createStealthCardTexture(T, size = STEALTH_CARD_TEX_SIZE) {
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  if (!T || typeof T.CanvasTexture !== 'function') return null;
  let canvas;
  try {
    canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
  } catch {
    return null;
  }
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) return null;
  paintReedCard(canvas);
  applyColorBleed(canvas, 10);

  const tex = new T.CanvasTexture(canvas);
  tex.name = 'oil-paint reed card';
  if (typeof T.SRGBColorSpace !== 'undefined') tex.colorSpace = T.SRGBColorSpace;
  else if (typeof T.sRGBEncoding !== 'undefined') tex.encoding = T.sRGBEncoding;
  tex.anisotropy = 4;
  if (T.LinearMipmapLinearFilter !== undefined) tex.minFilter = T.LinearMipmapLinearFilter;
  if (T.LinearFilter !== undefined) tex.magFilter = T.LinearFilter;
  if (T.ClampToEdgeWrapping !== undefined) {
    tex.wrapS = T.ClampToEdgeWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
  }
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 風揺れ＋プレイヤーかき分けを MeshStandardMaterial へ注入する。
 * applyHeightFog の後に包み、キャッシュキーへ suffix を足して衝突させない。
 * project_vertex の後にワールド／ビュー空間でオフセットするので、
 * インスタンス回転に依存せず「プレイヤーから外側へ」しなって見える。
 *
 * あわせて油彩の陰影を作る:
 * - 法線を上向き (0,1,0) へ 85% ブレンド（黒いプラスチック影の解消）
 * - 穂先ほど太陽を柔らかく透かす温色の逆光透過＋リムハイライト
 * - 影側は真っ黒にせず、絵画的な深い青緑（プルシアン）に留める
 */
function patchStealthWind(mat, uniforms) {
  applyHeightFog(mat);
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(mat, shader, renderer);
    shader.uniforms.uStealthTime = uniforms.uTime;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
    shader.uniforms.uNight = uniforms.uNight;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uStealthTime;
uniform vec3 uPlayerPos;
uniform float uNight;
varying float vReedTip;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  vec4 _sgW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    _sgW = instanceMatrix * _sgW;
  #endif
  _sgW = modelMatrix * _sgW;
  float _sgH = clamp(position.y, 0.0, 1.0);
  vReedTip = clamp(position.y, 0.0, 1.10);
  float _sgHW = _sgH * _sgH;
  float _sgPh = _sgW.x * 0.32 + _sgW.z * 0.24 - uStealthTime * 1.55;
  float _sgGust = sin(_sgPh) * 0.62 + sin(_sgPh * 2.17 + 1.3) * 0.38;
  vec3 _sgOff = vec3(_sgGust * 0.13, sin(_sgPh * 1.31) * 0.035, cos(_sgPh * 0.83) * 0.09) * _sgHW;
  vec2 _sgTo = _sgW.xz - uPlayerPos.xz;
  float _sgD = length(_sgTo);
  float _sgPart = 1.0 - smoothstep(0.20, 1.40, _sgD);
  _sgPart = _sgPart * _sgPart * (0.35 + 0.65 * _sgH);
  vec2 _sgDir = _sgD > 0.0001 ? _sgTo / _sgD : vec2(1.0, 0.0);
  _sgOff.xz += _sgDir * (_sgPart * 0.55);
  _sgOff.y -= _sgPart * 0.10 * _sgH;
  mvPosition.xyz += (viewMatrix * vec4(_sgOff, 0.0)).xyz;
}`,
      )
      // 法線: 上向き (0,1,0) へ 85% ブレンド（カード板の硬い陰影を殺す）。
      .replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
{
  vec3 _sgUpN = vec3( 0.0, 1.0, 0.0 );
  #ifdef USE_INSTANCING
  {
    vec3 _sgIy = vec3( instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2] );
    float _sgIl = length( _sgIy );
    if ( _sgIl > 0.0001 ) _sgUpN = _sgIy / _sgIl;
  }
  #endif
  vec3 _sgBaseN = normalize( ( modelMatrix * vec4( transformedNormal, 0.0 ) ).xyz );
  transformedNormal = normalize( mix( _sgUpN, _sgBaseN, 0.05 ) );
}`,
      );
    shader.fragmentShader = 'uniform float uNight;\nvarying float vReedTip;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
{
  float _sgNight = clamp( uNight, 0.0, 1.0 );
  float _sgTip = smoothstep( 0.36, 1.05, vReedTip );
  vec3 _sgView = normalize( vViewPosition );
  vec3 _sgSun = normalize( vec3( 0.42, 0.66, 0.62 ) );
  vec3 _sgN = normalize( ( viewMatrix * vec4( normalize( normal ), 0.0 ) ).xyz );
  // ── 昼の水彩発光ベース（アンリット寄りの底上げ）────────────────────
  // どの角度から見ても茂みが黒い塊にならないよう拡散色を下支えし、夜は落とす。
  float _sgLift = 0.48 * ( 1.0 - _sgNight * 0.88 );
  outgoingLight = max( outgoingLight, diffuseColor.rgb * _sgLift );
  float _sgBack = pow( max( dot( _sgView, _sgSun ) * 0.5 + 0.5, 0.0 ), 2.0 );
  float _sgRim = pow( 1.0 - abs( dot( _sgN, _sgView ) ), 2.0 );
  // 光に透ける明るいアイボリー黄金の強い逆光透過（水彩ガッシュの透明感）。
  vec3 _sgWarm = vec3( 1.00, 0.97, 0.76 );
  outgoingLight += _sgWarm * ( _sgBack * _sgTip * 0.46 + _sgRim * _sgTip * 0.18 ) * diffuseColor.rgb;
  float _sgLit = clamp( dot( _sgN, _sgSun ) * 0.5 + 0.62, 0.0, 1.0 );
  outgoingLight *= mix( vec3( 0.84, 0.90, 1.0 ), vec3( 1.0 ), 0.62 + 0.38 * _sgLit );
  // 根元は地面の青紫影へ柔らかく乗算接地AO（夜間も不自然に光らない）。
  float _sgAO = smoothstep( 0.0, 0.28, vReedTip );
  outgoingLight *= mix( vec3( 0.66, 0.74, 0.86 ), vec3( 1.0 ), _sgAO );
}
#include <opaque_fragment>`,
    );
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}:stealth-grass-v4-bright`;
  mat.needsUpdate = true;
  return mat;
}

/**
 * 背の高いステルス草むらの描画インスタンスを生成する（Three.js）。
 * 最大2 InstancedMesh（ブレード＋穂先。同一インスタンス行列を共有する）に収め、
 * 各パッチ内に clumpCount 株の密な茂みを作る（half=600 で約2,200〜3,600株）。
 * update(dt, clock, playerPos) で大きな風うねりと、プレイヤーが中に入ったときの
 * かき分け（uPlayerPos）を駆動する。T や plan が null でも安全。
 *
 * @param {object} T Three.js 名前空間
 * @param {object} parent 追加先（Group / Scene）。null でも安全。
 * @param {object|Array} plan planStealthGrass の戻り値（または patches 配列）。null / 空でも安全。
 * @returns {{root:object|null, counts:object, meshes:Array, uniforms:object, update:Function, dispose:Function}}
 */
export function createStealthGrassVisuals(T, parent, plan) {
  const patches = patchListOf(plan).filter(
    (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.radius) && p.radius > 0,
  );
  const totalClumps = patches.reduce(
    (sum, p) => sum + clamp(Math.floor(finiteOr(p.clumpCount, STEALTH_GRASS_MIN_CLUMPS)), 1, 64),
    0,
  );
  const emptyCounts = () => ({
    patches: patches.length,
    clumps: totalClumps,
    instances: totalClumps,
    total: totalClumps,
    meshes: 0,
  });

  if (!T || typeof T.Group !== 'function' || typeof T.InstancedMesh !== 'function'
    || typeof T.MeshStandardMaterial !== 'function' || typeof T.BufferGeometry !== 'function') {
    return {
      root: null,
      counts: emptyCounts(),
      meshes: [],
      uniforms: null,
      update() {},
      dispose() {},
    };
  }

  const playerVec = typeof T.Vector3 === 'function'
    ? new T.Vector3(0, -1000, 0)
    : { x: 0, y: -1000, z: 0 };
  const uniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: playerVec },
    // 昼夜（clock.night）。昼のアンリット底上げを夜だけ静かに落とす。
    uNight: { value: 0 },
  };

  const root = new T.Group();
  root.name = 'Boundary City stealth grass';
  if (parent && typeof parent.add === 'function') parent.add(root);

  let alive = true;
  let elapsed = 0;
  const meshes = [];
  const disposables = [];
  const counts = emptyCounts();

  if (patches.length && totalClumps > 0) {
    // 厚塗り油彩のアシ／ススキカード（512²）。ブレードと穂で 1 枚を共有する。
    const cardTexture = createStealthCardTexture(T);
    const windMat = (extra) => {
      const mat = new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide ?? 2,
        roughness: 0.86,
        metalness: 0.0,
        envMapIntensity: 0.5,
        ...(cardTexture ? {
          map: cardTexture,
          alphaTest: 0.42,
          transparent: false,
          depthWrite: true,
        } : {}),
        ...extra,
      });
      patchStealthWind(mat, uniforms);
      return mat;
    };

    const bladeGeo = makeBladeGeometry(T);
    const tipGeo = makeTipGeometry(T);
    const bladeMat = windMat({});
    const tipMat = windMat({});
    if (typeof window !== 'undefined' && typeof T.TextureLoader === 'function') {
      try {
        const url = new URL('../assets/textures/wc_grass_card.webp?v=110', import.meta.url).href;
        new T.TextureLoader().load(url, (tex) => {
          if (!alive) {
            if (typeof tex.dispose === 'function') tex.dispose();
            return;
          }
          if (typeof T.SRGBColorSpace !== 'undefined') tex.colorSpace = T.SRGBColorSpace;
          else if (typeof T.sRGBEncoding !== 'undefined') tex.encoding = T.sRGBEncoding;
          tex.anisotropy = 4;
          if (T.LinearMipmapLinearFilter !== undefined) tex.minFilter = T.LinearMipmapLinearFilter;
          if (T.LinearFilter !== undefined) tex.magFilter = T.LinearFilter;
          if (T.ClampToEdgeWrapping !== undefined) {
            tex.wrapS = T.ClampToEdgeWrapping;
            tex.wrapT = T.ClampToEdgeWrapping;
          }
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
          disposables.push(tex);
          for (const m of [bladeMat, tipMat]) {
            m.map = tex;
            m.alphaTest = 0.42;
            m.transparent = false;
            m.depthWrite = true;
            m.needsUpdate = true;
          }
        });
      } catch { /* フォールバック CanvasTexture のまま維持 */ }
    }
    const bladeMesh = new T.InstancedMesh(bladeGeo, bladeMat, totalClumps);
    bladeMesh.name = 'Stealth grass blades';
    bladeMesh.frustumCulled = false;
    const tipMesh = new T.InstancedMesh(tipGeo, tipMat, totalClumps);
    tipMesh.name = 'Stealth grass tips';
    tipMesh.frustumCulled = false;

    const tmp = typeof T.Object3D === 'function' ? new T.Object3D() : null;
    const tmpColor = typeof T.Color === 'function' ? new T.Color() : null;
    let index = 0;
    for (const patch of patches) {
      const rng = makeRng(patch.seed ?? STEALTH_GRASS_DEFAULT_SEED);
      const clumps = clamp(Math.floor(finiteOr(patch.clumpCount, STEALTH_GRASS_MIN_CLUMPS)), 1, 64);
      const baseY = finiteOr(patch.y, 0);
      const patchH = finiteOr(patch.height, 1.35) || 1.35;
      const reach = finiteOr(patch.radius, 3) * 0.74;
      for (let k = 0; k < clumps; k++) {
        const a = rng() * TAU;
        const rr = reach * Math.sqrt(rng());
        const cx = patch.x + Math.cos(a) * rr;
        const cz = patch.z + Math.sin(a) * rr;
        const yaw = rng() * TAU;
        const sxz = 1.4 + rng() * 0.75;
        const sy = patchH * (0.92 + rng() * 0.2);
        if (tmp) {
          tmp.position.set(cx, baseY - 0.1, cz);
          tmp.rotation.set(0, yaw, 0);
          tmp.scale.set(sxz, sy, sxz);
          tmp.updateMatrix();
          bladeMesh.setMatrixAt(index, tmp.matrix);
          tipMesh.setMatrixAt(index, tmp.matrix);
        }
        // 暗い色をそのまま掛けず、明度を保ったティントにする（0.68 + 0.32 * 線形値）。
        const tintUp = (hex) => {
          const c = jitterColor(hex, rng, 0.1);
          const toLin = (b) => {
            const v = b / 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          };
          return [
            Math.min(1, 0.68 + 0.32 * toLin((c >> 16) & 255)),
            Math.min(1, 0.68 + 0.32 * toLin((c >> 8) & 255)),
            Math.min(1, 0.68 + 0.32 * toLin(c & 255)),
          ];
        };
        if (tmpColor && typeof bladeMesh.setColorAt === 'function'
          && Number.isFinite(patch.color)) {
          const [r, g, b] = tintUp(patch.color);
          bladeMesh.setColorAt(index, tmpColor.setRGB(r, g, b));
        }
        if (tmpColor && typeof tipMesh.setColorAt === 'function'
          && Number.isFinite(patch.tipColor)) {
          const [r, g, b] = tintUp(patch.tipColor);
          tipMesh.setColorAt(index, tmpColor.setRGB(r, g, b));
        }
        index++;
      }
    }
    bladeMesh.instanceMatrix.needsUpdate = true;
    tipMesh.instanceMatrix.needsUpdate = true;
    if (bladeMesh.instanceColor) bladeMesh.instanceColor.needsUpdate = true;
    if (tipMesh.instanceColor) tipMesh.instanceColor.needsUpdate = true;
    root.add(bladeMesh);
    root.add(tipMesh);
    meshes.push(bladeMesh, tipMesh);
    disposables.push(bladeGeo, tipGeo, bladeMat, tipMat);
    if (cardTexture) disposables.push(cardTexture);
    counts.meshes = meshes.length;
  }

  function update(dt = 0, clock = null, playerPos = null) {
    if (!alive) return;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    elapsed += step;
    uniforms.uTime.value = elapsed;
    // 昼夜のアンリット底上げ量（昼 0 → 夜 1）。不明なら直前値を保持する。
    if (clock && typeof clock === 'object' && Number.isFinite(clock.night)) {
      uniforms.uNight.value = Math.min(1, Math.max(0, clock.night));
    }
    if (playerPos) {
      const px = Array.isArray(playerPos) ? Number(playerPos[0]) : Number(playerPos.x);
      const py = Array.isArray(playerPos) ? Number(playerPos[1] ?? 0) : Number(playerPos.y ?? 0);
      const pz = Array.isArray(playerPos) ? Number(playerPos[2]) : Number(playerPos.z);
      if (Number.isFinite(px) && Number.isFinite(pz)) {
        const v = uniforms.uPlayerPos.value;
        if (v && typeof v.set === 'function') v.set(px, Number.isFinite(py) ? py : 0, pz);
        else if (v) { v.x = px; v.y = Number.isFinite(py) ? py : 0; v.z = pz; }
      }
    }
  }

  function dispose() {
    if (!alive) return;
    alive = false;
    if (typeof root.removeFromParent === 'function') root.removeFromParent();
    else if (parent && typeof parent.remove === 'function') parent.remove(root);
    for (const mesh of meshes) {
      if (typeof mesh.dispose === 'function') mesh.dispose();
    }
    for (const d of disposables) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }
  }

  return { root, counts, meshes, uniforms, update, dispose };
}
