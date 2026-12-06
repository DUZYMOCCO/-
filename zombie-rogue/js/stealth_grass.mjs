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
import { applyHeightFog } from './render_profile.mjs?v=41';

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
 * バイオーム別の茎色・穂先色。普通の草より背が高く、穂が揺れる「隠れられる
 * 茂み」と視覚的に区別できるコントラストにする。town（core）と highway は同系。
 */
const TOWN_PALETTE = Object.freeze({
  stems: Object.freeze([0x3b6144, 0x2f5d3a, 0x35593a, 0x46543a, 0x2c4f36]),
  tips: Object.freeze([0xb5bd6a, 0xa9b65a, 0xc9c27a, 0xd0c078]),
});
export const STEALTH_GRASS_PALETTES = Object.freeze({
  forest: Object.freeze({
    stems: Object.freeze([0x2c4f43, 0x365c47, 0x2f5d3a, 0x224434, 0x3d6b40]),
    tips: Object.freeze([0xa9b65a, 0x8fa852, 0xc2c978, 0x9ab85e]),
  }),
  wetlands: Object.freeze({
    stems: Object.freeze([0x4a7a6a, 0x5c8a72, 0x3f6d62, 0x6a9a7a, 0x557f66]),
    tips: Object.freeze([0xd8d3b8, 0xcac29a, 0xe2dcc4, 0xbfae8a]),
  }),
  wasteland: Object.freeze({
    stems: Object.freeze([0x8a5a34, 0x7d5a36, 0x9a6a3e, 0xa08b58, 0x6e4a2c]),
    tips: Object.freeze([0xd8b36a, 0xc49a52, 0xb06838, 0xe0c284]),
  }),
  highway: Object.freeze({
    stems: Object.freeze([0x3b6144, 0x2f5d3a, 0x35593a, 0x46543a, 0x2c4f36]),
    tips: Object.freeze([0xb5bd6a, 0xa9b65a, 0xc9c27a, 0xd0c078]),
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

function bladeSpecs() {
  const specs = [];
  const blades = 11;
  for (let i = 0; i < blades; i++) {
    const a = (i * TAU) / blades + ((i * 37) % 5) * 0.07;
    specs.push({
      dx: Math.cos(a),
      dz: Math.sin(a),
      px: -Math.sin(a),
      pz: Math.cos(a),
      h: 0.84 + ((i * 29) % 4) * 0.055,
      w: 0.026 + (i % 3) * 0.008,
      bend: 0.3 + ((i * 13) % 3) * 0.05,
    });
  }
  return specs;
}

/** 背の高い湾曲ブレード束（根元原点・高さ約1.0）。色は階調のみでインスタンス色と掛け合わせる。 */
function makeBladeGeometry(T) {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  for (const b of bladeSpecs()) {
    const base = pos.length / 3;
    const rows = [
      { t: 0, halfW: b.w, shade: 0.42 },
      { t: 0.38, halfW: b.w * 0.62, shade: 0.72 },
      { t: 0.72, halfW: b.w * 0.34, shade: 0.94 },
    ];
    for (const row of rows) {
      const cx = b.dx * b.bend * row.t * row.t;
      const cz = b.dz * b.bend * row.t * row.t;
      const cy = b.h * row.t;
      pos.push(
        cx - b.px * row.halfW, cy, cz - b.pz * row.halfW,
        cx + b.px * row.halfW, cy, cz + b.pz * row.halfW,
      );
      nor.push(b.px, 0.25, b.pz, b.px, 0.25, b.pz);
      col.push(row.shade, row.shade, row.shade, row.shade, row.shade, row.shade);
      uv.push(0, row.t, 1, row.t);
    }
    pos.push(b.dx * b.bend, b.h, b.dz * b.bend);
    nor.push(b.px, 0.25, b.pz);
    col.push(1, 1, 1);
    uv.push(0.5, 1);
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
    idx.push(base + 2, base + 3, base + 5, base + 2, base + 5, base + 4);
    idx.push(base + 4, base + 5, base + 6);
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

/** 穂先クラスター（各ブレード頂上に重なる十字の種穂カード。tipColor で塗り分ける）。 */
function makeTipGeometry(T) {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  for (const b of bladeSpecs()) {
    const centerAt = (f) => {
      const t = Math.min(1.15, f);
      return [b.dx * b.bend * t * t, b.h * f, b.dz * b.bend * t * t];
    };
    const rows = [
      { f: 0.8, halfW: 0.018, shade: 0.82 },
      { f: 0.95, halfW: 0.034, shade: 1.0 },
      { f: 1.06, halfW: 0.02, shade: 1.0 },
    ];
    // 面A: 外向き方向を法線とする面（横方向はブレード幅方向）。面B: 十字に直交。
    const planes = [
      { ax: b.px, az: b.pz, nx: b.dx, nz: b.dz },
      { ax: b.dx, az: b.dz, nx: b.px, nz: b.pz },
    ];
    for (const pl of planes) {
      const base = pos.length / 3;
      for (const row of rows) {
        const [cx, cy, cz] = centerAt(row.f);
        pos.push(
          cx - pl.ax * row.halfW, cy, cz - pl.az * row.halfW,
          cx + pl.ax * row.halfW, cy, cz + pl.az * row.halfW,
        );
        nor.push(pl.nx, 0.2, pl.nz, pl.nx, 0.2, pl.nz);
        col.push(row.shade, row.shade, row.shade, row.shade, row.shade, row.shade);
        uv.push(0, row.f, 1, row.f);
      }
      const [tx, ty, tz] = centerAt(1.13);
      pos.push(tx, ty, tz);
      nor.push(pl.nx, 0.2, pl.nz);
      col.push(1, 1, 1);
      uv.push(0.5, 1.13);
      idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
      idx.push(base + 2, base + 3, base + 5, base + 2, base + 5, base + 4);
      idx.push(base + 4, base + 5, base + 6);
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
 * 風揺れ＋プレイヤーかき分けを MeshStandardMaterial へ注入する。
 * applyHeightFog の後に包み、キャッシュキーへ suffix を足して衝突させない。
 * project_vertex の後にワールド／ビュー空間でオフセットするので、
 * インスタンス回転に依存せず「プレイヤーから外側へ」しなって見える。
 */
function patchStealthWind(mat, uniforms) {
  applyHeightFog(mat);
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(mat, shader, renderer);
    shader.uniforms.uStealthTime = uniforms.uTime;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uStealthTime;
uniform vec3 uPlayerPos;`,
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
      );
  };
  mat.customProgramCacheKey = () => `${prevKey.call(mat)}:stealth-grass-v1`;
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
    const windMat = (extra) => {
      const mat = new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide ?? 2,
        roughness: 0.86,
        metalness: 0.0,
        envMapIntensity: 0.5,
        ...extra,
      });
      patchStealthWind(mat, uniforms);
      return mat;
    };

    const bladeGeo = makeBladeGeometry(T);
    const tipGeo = makeTipGeometry(T);
    const bladeMat = windMat({});
    const tipMat = windMat({});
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
        if (tmpColor && typeof bladeMesh.setColorAt === 'function'
          && Number.isFinite(patch.color)) {
          bladeMesh.setColorAt(index, tmpColor.setHex(jitterColor(patch.color, rng, 0.1)));
        }
        if (tmpColor && typeof tipMesh.setColorAt === 'function'
          && Number.isFinite(patch.tipColor)) {
          tipMesh.setColorAt(index, tmpColor.setHex(jitterColor(patch.tipColor, rng, 0.1)));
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
    counts.meshes = meshes.length;
  }

  function update(dt = 0, clock = null, playerPos = null) {
    void clock;
    if (!alive) return;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    elapsed += step;
    uniforms.uTime.value = elapsed;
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
