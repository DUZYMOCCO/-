// 他3バイオーム（赤土の荒野・南の湿地帯・西の旧国道・工業廃墟）の環境プロップ。
// 東の原生林（forest_layout.mjs）がリッチになった分、他バイオームの景観密度と
// 世界観を map.boxes 増 0・合計 4 InstancedMesh 以内で底上げする独立モジュール。
//
// - planBiomeProps: Three.js 非依存の純データ配置（道路・造成パッド・水面下・
//   急崖・中央核 r<105m を厳格に除外し、同シードで完全再現する決定論的散布）。
// - createBiomePropsVisuals: 4 ドローコール（rocks / debris / flora / mist）へ焼く描画。
//   scenery.mjs への接続とキャッシュ更新（sw-assets.js）は統合側の担当。

import { biomeAt } from './world_biomes.mjs?v=1';
import { WATER_Y } from './terrain.mjs?v=96';
import { applyHeightFog } from './render_profile.mjs?v=113';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

/** プロップを置かない中央核の半径（m）。r < 105 は厳格に除外する。 */
export const BIOME_PROPS_CORE_RADIUS = 105;
/** 幹線道路からの最低離隔（m）。roadDistance < 10.5 は禁止。 */
export const BIOME_PROPS_ROAD_CLEARANCE = 10.5;
/** 造成パッドからの追加マージン（m）。terrain.pads の縁から +4m を空ける。 */
export const BIOME_PROPS_PAD_MARGIN = 4;
/** 急崖の除外勾配。normalAt().slope > 0.72 は禁止。 */
export const BIOME_PROPS_MAX_SLOPE = 0.72;
export const DEFAULT_BIOME_PROPS_SEED = 0xb105e5;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);
const finiteOr = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

function makeRng(seed = DEFAULT_BIOME_PROPS_SEED) {
  let s = (Number.isFinite(seed) ? seed : DEFAULT_BIOME_PROPS_SEED) >>> 0;
  if (!s) s = DEFAULT_BIOME_PROPS_SEED;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 16進色を決定的にわずかへ明暗をずらす（インスタンスごとの質感差を作る）。 */
function jitterColor(hex, rng, amount = 0.09) {
  const f = 1 + (rng() * 2 - 1) * amount;
  const r = Math.round(clamp(((hex >> 16) & 255) * f, 0, 255));
  const g = Math.round(clamp(((hex >> 8) & 255) * f, 0, 255));
  const b = Math.round(clamp((hex & 255) * f, 0, 255));
  return (r << 16) | (g << 8) | b;
}

function pickWeighted(rng, entries) {
  let roll = rng();
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

function pickColor(rng, colors) {
  const hex = colors[Math.min(colors.length - 1, Math.floor(rng() * colors.length))];
  return jitterColor(hex, rng, 0.09);
}

/**
 * 造成パッド（terrain.pads の正規化済み形式にも、生の {shape,x,z,w,d,r,fade} 形式にも対応）
 * の内側 + fade + 4m に入るかを返す。fade まで空けるので「pads + 4m」より厳しい側に倒れる。
 */
function insideAnyPad(x, z, pads) {
  if (!Array.isArray(pads)) return false;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const expand = (Number.isFinite(p.fade) ? p.fade : 4.5) + BIOME_PROPS_PAD_MARGIN;
    if (p.shape === 'rect') {
      const hw = Number.isFinite(p.hw) ? p.hw : (Number.isFinite(p.w) ? p.w * 0.5 : 0);
      const hd = Number.isFinite(p.hd) ? p.hd : (Number.isFinite(p.d) ? p.d * 0.5 : 0);
      if (Math.abs(x - p.x) < hw + expand && Math.abs(z - p.z) < hd + expand) return true;
    } else {
      const r = Number.isFinite(p.r) ? p.r : (Number.isFinite(p.w) ? p.w * 0.5 : 0);
      const dx = x - p.x, dz = z - p.z, rr = r + expand;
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

// バイオーム別の散布仕様。count は half=600 基準の目標数（面積でスケールする）。
// kinds は [kind, 重み] の配列。scale は描画時の基本スケール（mist のみパッチ径 m）。
const PROP_SPECS = Object.freeze([
  Object.freeze({
    biome: 'wasteland', bucket: 'rocks', count: 115, minSpacing: 5, waterMargin: 1.6, minDry: 0.12,
    kinds: Object.freeze([['redRock', 1]]),
    colors: Object.freeze([0x9a5b38, 0x8a4a30, 0xa66a44, 0x7c3f28, 0x6e3a2a]),
    scaleMin: 0.7, scaleMax: 2.3,
  }),
  Object.freeze({
    biome: 'wasteland', bucket: 'debris', count: 65, minSpacing: 4, waterMargin: 1.6, minDry: 0.12,
    kinds: Object.freeze([['rustDrum', 0.55], ['steelBeam', 0.45]]),
    colors: Object.freeze([0x8a4f30, 0x7a4630, 0x6b4a38, 0x8a5a34]),
    scaleMin: 0.8, scaleMax: 1.5,
  }),
  Object.freeze({
    biome: 'wasteland', bucket: 'dryShrubs', count: 135, minSpacing: 3, waterMargin: 1.2, minDry: 0.08,
    kinds: Object.freeze([['dryShrub', 1]]),
    colors: Object.freeze([0x7d6640, 0x8a7a4a, 0xa08b58, 0x6e5a3c]),
    scaleMin: 0.75, scaleMax: 1.35,
  }),
  Object.freeze({
    biome: 'wetlands', bucket: 'reeds', count: 190, minSpacing: 2.5, waterMargin: 0.4, minDry: 0.04,
    maxY: 1.35,
    kinds: Object.freeze([['reed', 1]]),
    colors: Object.freeze([0x8fa06a, 0xa8b47c, 0x6f8f5e, 0xb5bd8a]),
    scaleMin: 0.8, scaleMax: 1.3,
  }),
  Object.freeze({
    biome: 'wetlands', bucket: 'rocks', count: 65, minSpacing: 4.5, waterMargin: 1.6, minDry: 0.12,
    kinds: Object.freeze([['mossRock', 1]]),
    colors: Object.freeze([0x6f7f66, 0x5d7268, 0x7d8b6a, 0x86957a]),
    scaleMin: 0.6, scaleMax: 1.8,
  }),
  Object.freeze({
    biome: 'wetlands', bucket: 'debris', count: 55, minSpacing: 4, waterMargin: 1.4, minDry: 0.1,
    kinds: Object.freeze([['rotStake', 1]]),
    colors: Object.freeze([0x5c4632, 0x6e563e, 0x4f3c2c]),
    scaleMin: 0.75, scaleMax: 1.3,
  }),
  Object.freeze({
    biome: 'wetlands', bucket: 'mistPatches', count: 26, minSpacing: 22, waterMargin: 1.2, minDry: 0.05,
    maxY: 1.5,
    kinds: Object.freeze([['mist', 1]]),
    colors: Object.freeze([0xdfe8e2]),
    scaleMin: 9, scaleMax: 20, yLiftMin: 0.55, yLiftMax: 1.4,
  }),
  Object.freeze({
    biome: 'highway', bucket: 'rocks', count: 95, minSpacing: 4.5, waterMargin: 1.6, minDry: 0.12,
    kinds: Object.freeze([['concreteChunk', 1]]),
    colors: Object.freeze([0x9a978c, 0x8b8880, 0xa8a49a, 0x7d7a72]),
    scaleMin: 0.7, scaleMax: 2.0,
  }),
  Object.freeze({
    biome: 'highway', bucket: 'debris', count: 125, minSpacing: 3.5, waterMargin: 1.6, minDry: 0.1,
    kinds: Object.freeze([['rustDrum', 0.4], ['wasteTire', 0.3], ['tinSheet', 0.3]]),
    colors: Object.freeze([0x8a4f30, 0x6e6a62, 0x7a5638, 0x556366, 0x3a3835]),
    scaleMin: 0.8, scaleMax: 1.5,
  }),
  Object.freeze({
    biome: 'highway', bucket: 'dryShrubs', count: 135, minSpacing: 3, waterMargin: 1.2, minDry: 0.08,
    kinds: Object.freeze([['dryGrass', 1]]),
    colors: Object.freeze([0x8a7a4e, 0x9c8a5c, 0x77683f, 0xa59468]),
    scaleMin: 0.7, scaleMax: 1.25,
  }),
]);

/** half=600 基準の目標数（面積スケールの基準値として公開する）。 */
export const BIOME_PROP_BASE_COUNTS = Object.freeze(Object.fromEntries(
  PROP_SPECS.map((s) => [`${s.biome}.${s.bucket}`, s.count]),
));

/**
 * 他3バイオームの環境プロップを決定論的に配置する（純データ・Three.js 非依存）。
 *
 * 除外条件（すべて厳格）:
 * - 中央核 r < 105m（サンプリング自体を r >= 110m に寄せる）
 * - 道路 roadDistance < 10.5m（実際は 11.0m 以上を採用）
 * - 造成パッド terrain.pads の縁 + fade + 4m
 * - 水面下（terrain.heightAt < WATER_Y + 種別 dry マージン、および pond/lakes・waterwayTest）
 * - 急崖 normalAt().slope > 0.72（実際は 0.70 を上限に採用）
 *
 * @param {{half?:number, terrain?:object, pond?:object, lakes?:Array,
 *          waterwayTest?:function, seed?:number}} opts
 * @returns {{rocks:Array, debris:Array, dryShrubs:Array, reeds:Array,
 *            mistPatches:Array, counts:object, half:number, seed:number}}
 *   各要素は { kind, biome, x, y, z, yaw, scale, color } 形式で統一される。
 */
export function planBiomeProps({
  half = 600,
  terrain = null,
  pond = null,
  lakes = [],
  waterwayTest = null,
  seed = DEFAULT_BIOME_PROPS_SEED,
} = {}) {
  const safeHalf = Number.isFinite(Number(half)) && Number(half) > 0 ? Number(half) : 600;
  const rng = makeRng(seed);
  const pads = Array.isArray(terrain?.pads) ? terrain.pads : [];
  const basins = [];
  if (pond) basins.push(pond);
  if (Array.isArray(lakes)) for (const l of lakes) if (l) basins.push(l);
  const hasRoad = typeof terrain?.roadDistance === 'function';
  const hasHeight = typeof terrain?.heightAt === 'function';
  const hasNormal = typeof terrain?.normalAt === 'function';
  const hasWaterway = typeof waterwayTest === 'function';
  const limit = Math.max(118, safeHalf - 12);
  // 面積スケール（half=320 で約 0.32 倍、half=1000 で約 2.1 倍。インスタンス総数の暴走を抑える上限付き）。
  const areaScale = clamp((safeHalf / 600) ** 2, 0.32, 2.1);

  const plan = { rocks: [], debris: [], dryShrubs: [], reeds: [], mistPatches: [] };

  for (const spec of PROP_SPECS) {
    const target = Math.round(spec.count * areaScale);
    if (target <= 0) continue;
    const out = plan[spec.bucket];
    const cell = Math.max(4, spec.minSpacing);
    const grid = new Map();
    const tooClose = (x, z) => {
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      const m2 = spec.minSpacing * spec.minSpacing;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const list = grid.get(`${cx + dx},${cz + dz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const ex = list[i].x - x, ez = list[i].z - z;
            if (ex * ex + ez * ez < m2) return true;
          }
        }
      }
      return false;
    };
    const pushGrid = (item) => {
      const key = `${Math.floor(item.x / cell)},${Math.floor(item.z / cell)}`;
      let list = grid.get(key);
      if (!list) { list = []; grid.set(key, list); }
      list.push(item);
    };

    let placed = 0;
    let attempts = 0;
    const maxAttempts = target * 60 + 400;
    while (placed < target && attempts < maxAttempts) {
      attempts++;
      const x = (rng() * 2 - 1) * limit;
      const z = (rng() * 2 - 1) * limit;
      const r = Math.hypot(x, z);
      if (r < BIOME_PROPS_CORE_RADIUS + 5) continue; // 中央核（105m+安全余白）を厳格に除外
      if (biomeAt(x, z).id !== spec.biome) continue;
      if (tooClose(x, z)) continue;
      if (hasRoad && terrain.roadDistance(x, z) < BIOME_PROPS_ROAD_CLEARANCE + 0.5) continue;
      if (insideAnyPad(x, z, pads)) continue;
      if (insideAnyBasin(x, z, basins, spec.waterMargin)) continue;
      if (hasWaterway && waterwayTest(x, z, spec.waterMargin)) continue;
      const groundY = hasHeight ? terrain.heightAt(x, z) : 0;
      if (!Number.isFinite(groundY)) continue;
      if (groundY < WATER_Y + spec.minDry) continue; // 水面下を厳格に除外
      if (Number.isFinite(spec.maxY) && groundY > spec.maxY) continue;
      if (hasNormal && terrain.normalAt(x, z, 0.5).slope > BIOME_PROPS_MAX_SLOPE - 0.02) continue;

      const kind = pickWeighted(rng, spec.kinds);
      const scale = spec.scaleMin + rng() * (spec.scaleMax - spec.scaleMin);
      const color = pickColor(rng, spec.colors);
      let y = groundY;
      if (spec.bucket === 'mistPatches') {
        y = groundY + spec.yLiftMin + rng() * (spec.yLiftMax - spec.yLiftMin);
      } else if (spec.bucket === 'rocks') {
        y = groundY - 0.05 * scale;
      }
      const item = {
        kind,
        biome: spec.biome,
        x, y, z,
        yaw: rng() * TAU,
        scale,
        color,
      };
      out.push(item);
      pushGrid(item);
      placed++;
    }
  }

  const counts = {
    rocks: plan.rocks.length,
    debris: plan.debris.length,
    dryShrubs: plan.dryShrubs.length,
    reeds: plan.reeds.length,
    mistPatches: plan.mistPatches.length,
    flora: plan.dryShrubs.length + plan.reeds.length,
    mist: plan.mistPatches.length,
    total: plan.rocks.length + plan.debris.length + plan.dryShrubs.length
      + plan.reeds.length + plan.mistPatches.length,
  };
  return { ...plan, counts, half: safeHalf, seed: finiteOr(seed, DEFAULT_BIOME_PROPS_SEED) };
}

// ── 描画ジオメトリ（すべて軽量・原点接地） ─────────────────────────────

function hashUnit(x, y, z) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

/** 有機的に歪ませた多面体岩（赤岩・苔岩・コンクリート瓦礫で共用。色はインスタンス色で塗り分ける）。 */
function makeRockGeometry(T) {
  const geo = new T.IcosahedronGeometry(0.62, 1);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
    const h = hashUnit(Math.round(px * 40) / 40, Math.round(py * 40) / 40, Math.round(pz * 40) / 40);
    const k = 0.8 + h * 0.42;
    pos.setXYZ(i, px * k, py * k * 0.72, pz * k);
  }
  geo.computeVertexNormals();
  for (let i = 0; i < pos.count; i++) {
    // 根元ほど暗く頂上ほど明るく（インスタンス色と掛け算される質感の底上げ）。
    const t = clamp(0.55 + (pos.getY(i) + 0.45) * 0.55, 0.4, 1.0);
    colors[i * 3] = t;
    colors[i * 3 + 1] = t;
    colors[i * 3 + 2] = t;
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  geo.translate(0, 0.3, 0);
  return geo;
}

function tintGeometry(T, geo, shade) {
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  return geo;
}

/** 錆ドラム缶・倒れたドラム・鉄骨片・朽ち杭・トタン板・廃タイヤを1ジオメトリへ合成した工業／湿地残骸。 */
function makeDebrisGeometry(T) {
  const parts = [];
  const drum = new T.CylinderGeometry(0.34, 0.34, 0.95, 10);
  drum.translate(-0.42, 0.48, 0);
  parts.push(tintGeometry(T, drum, 1.0));
  const fallen = new T.CylinderGeometry(0.34, 0.34, 0.95, 10);
  fallen.rotateZ(Math.PI / 2);
  fallen.rotateY(0.5);
  fallen.translate(0.48, 0.34, 0.2);
  parts.push(tintGeometry(T, fallen, 0.82));
  const beam = new T.BoxGeometry(1.7, 0.13, 0.13);
  beam.rotateY(0.45);
  beam.rotateZ(0.1);
  beam.translate(0.1, 0.66, -0.28);
  parts.push(tintGeometry(T, beam, 0.72));
  const stake = new T.BoxGeometry(0.13, 1.05, 0.13);
  stake.rotateZ(0.3);
  stake.rotateX(0.12);
  stake.translate(0.66, 0.44, -0.32);
  parts.push(tintGeometry(T, stake, 0.6));
  const sheet = new T.BoxGeometry(0.95, 0.05, 0.7);
  sheet.rotateY(-0.3);
  sheet.translate(-0.08, 0.06, 0.46);
  parts.push(tintGeometry(T, sheet, 0.9));
  const tire = new T.TorusGeometry(0.3, 0.11, 6, 12);
  tire.rotateX(-Math.PI / 2);
  tire.translate(-0.6, 0.11, -0.42);
  parts.push(tintGeometry(T, tire, 0.45));

  let merged = null;
  try { merged = mergeGeometries(parts, false); } catch { merged = null; }
  for (const g of parts) g.dispose();
  return merged || new T.BoxGeometry(1, 0.6, 1);
}

/** 根元原点の交差ブレード束（乾燥低木・湿地の葦で共用。葦は描画側で縦に伸ばす）。 */
function makeFloraGeometry(T) {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  const blades = 7;
  for (let i = 0; i < blades; i++) {
    const a = (i * TAU) / blades + (i % 2) * 0.22;
    const dx = Math.cos(a), dz = Math.sin(a); // 外向き
    const px = -dz, pz = dx; // ブレード面の横方向
    const h = 0.82 + ((i * 37) % 5) * 0.09;
    const w = 0.085 + (i % 3) * 0.012;
    const base = pos.length / 3;
    const rows = [
      { y: 0, bend: 0, halfW: w, shade: 0.42 },
      { y: h * 0.55, bend: 0.13, halfW: w * 0.6, shade: 0.78 },
    ];
    for (const row of rows) {
      pos.push(
        dx * row.bend - px * row.halfW, row.y, dz * row.bend - pz * row.halfW,
        dx * row.bend + px * row.halfW, row.y, dz * row.bend + pz * row.halfW,
      );
      nor.push(px, 0.25, pz, px, 0.25, pz);
      col.push(row.shade, row.shade, row.shade, row.shade, row.shade, row.shade);
      uv.push(0, row.y, 1, row.y);
    }
    pos.push(dx * 0.3, h, dz * 0.3);
    nor.push(px, 0.25, pz);
    col.push(1, 1, 1);
    uv.push(0.5, h);
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
    idx.push(base + 2, base + 3, base + 4);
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

/** 霧もやカード：水平1枚＋垂直交差2枚を合成したソフトな霧の塊（原点接地・高さ1）。 */
function makeMistGeometry(T) {
  const horizontal = new T.PlaneGeometry(1, 1);
  horizontal.rotateX(-Math.PI / 2);
  horizontal.translate(0, 0.38, 0);
  const verticalA = new T.PlaneGeometry(1, 1);
  verticalA.translate(0, 0.5, 0);
  const verticalB = new T.PlaneGeometry(1, 1);
  verticalB.rotateY(Math.PI / 2);
  verticalB.translate(0, 0.5, 0);
  const parts = [horizontal, verticalA, verticalB];
  let merged = null;
  try { merged = mergeGeometries(parts, false); } catch { merged = null; }
  for (const g of parts) g.dispose();
  return merged || horizontal;
}

function emptyCounts() {
  return {
    rocks: 0, debris: 0, flora: 0, mist: 0,
    dryShrubs: 0, reeds: 0, mistPatches: 0, total: 0,
  };
}

function planCounts(plan) {
  const c = emptyCounts();
  if (!plan || typeof plan !== 'object') return c;
  c.rocks = Array.isArray(plan.rocks) ? plan.rocks.length : 0;
  c.debris = Array.isArray(plan.debris) ? plan.debris.length : 0;
  c.dryShrubs = Array.isArray(plan.dryShrubs) ? plan.dryShrubs.length : 0;
  c.reeds = Array.isArray(plan.reeds) ? plan.reeds.length : 0;
  c.mistPatches = Array.isArray(plan.mistPatches) ? plan.mistPatches.length : 0;
  c.flora = c.dryShrubs + c.reeds;
  c.mist = c.mistPatches;
  c.total = c.rocks + c.debris + c.flora + c.mist;
  return c;
}

/**
 * バイオームプロップの描画インスタンスを生成する（Three.js）。
 * 合計 4 ドローコール（rocks / debris / flora / mist の InstancedMesh 最大4つ）に収める。
 * rocks・debris・flora には render_profile.mjs の applyHeightFog を適用する。
 * mist はカスタム ShaderMaterial のソフトカードで、朝・夕・夜に濃く昼は薄く、
 * update(dt, clock, playerPos) でゆっくり漂う。
 *
 * @param {object} T Three.js 名前空間
 * @param {object} parent 追加先（Group / Scene）。null でも安全。
 * @param {object} plan planBiomeProps() の戻り値。null / 空でも安全。
 * @returns {{root:object|null, counts:object, meshes:Array, update:Function, dispose:Function}}
 */
export function createBiomePropsVisuals(T, parent, plan) {
  const counts = planCounts(plan);
  if (!T || typeof T.Group !== 'function' || typeof T.InstancedMesh !== 'function') {
    return { root: null, counts, meshes: [], update() {}, dispose() {} };
  }

  const root = new T.Group();
  root.name = 'Boundary City biome props';
  if (parent && typeof parent.add === 'function') parent.add(root);

  let alive = true;
  const meshes = [];
  const disposables = [];
  const tmp = new T.Object3D();
  const tmpColor = typeof T.Color === 'function' ? new T.Color() : null;

  const writeInstance = (mesh, index, item, sx, sy, sz, yOff = 0) => {
    tmp.position.set(
      finiteOr(item.x, 0),
      finiteOr(item.y, 0) + yOff,
      finiteOr(item.z, 0),
    );
    tmp.rotation.set(
      finiteOr(item.tiltX, 0),
      finiteOr(item.yaw, 0),
      finiteOr(item.tiltZ, 0),
    );
    tmp.scale.set(sx, sy, sz);
    tmp.updateMatrix();
    mesh.setMatrixAt(index, tmp.matrix);
  };
  const writeColor = (mesh, index, item) => {
    if (tmpColor && typeof mesh.setColorAt === 'function' && Number.isFinite(item.color)) {
      mesh.setColorAt(index, tmpColor.setHex(item.color));
    }
  };

  // ── rocks / debris / flora（標準マテリアル＋ハイトフォグ） ──
  const rockItems = Array.isArray(plan?.rocks) ? plan.rocks : [];
  if (rockItems.length) {
    const geo = makeRockGeometry(T);
    const mat = new T.MeshStandardMaterial({
      vertexColors: true, roughness: 0.96, metalness: 0.0,
      envMapIntensity: 0.45, flatShading: true,
    });
    applyHeightFog(mat);
    const mesh = new T.InstancedMesh(geo, mat, rockItems.length);
    mesh.name = 'Boundary biome rocks';
    mesh.frustumCulled = false;
    rockItems.forEach((item, i) => {
      const s = finiteOr(item.scale, 1) || 1;
      writeInstance(mesh, i, item, s, s * 0.78, s * 0.92, -0.02);
      writeColor(mesh, i, item);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    root.add(mesh);
    meshes.push(mesh);
    disposables.push(geo, mat);
  }

  const debrisItems = Array.isArray(plan?.debris) ? plan.debris : [];
  if (debrisItems.length) {
    const geo = makeDebrisGeometry(T);
    const mat = new T.MeshStandardMaterial({
      vertexColors: true, roughness: 0.84, metalness: 0.28,
      envMapIntensity: 0.5,
    });
    applyHeightFog(mat);
    const mesh = new T.InstancedMesh(geo, mat, debrisItems.length);
    mesh.name = 'Boundary biome debris';
    mesh.frustumCulled = false;
    debrisItems.forEach((item, i) => {
      const s = finiteOr(item.scale, 1) || 1;
      writeInstance(mesh, i, item, s, s, s, -0.03 * s);
      writeColor(mesh, i, item);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    root.add(mesh);
    meshes.push(mesh);
    disposables.push(geo, mat);
  }

  const floraItems = [
    ...(Array.isArray(plan?.dryShrubs) ? plan.dryShrubs : []),
    ...(Array.isArray(plan?.reeds) ? plan.reeds : []),
  ];
  if (floraItems.length) {
    const geo = makeFloraGeometry(T);
    const mat = new T.MeshStandardMaterial({
      vertexColors: true, roughness: 0.92, metalness: 0.0,
      envMapIntensity: 0.4, side: T.DoubleSide,
    });
    applyHeightFog(mat);
    const mesh = new T.InstancedMesh(geo, mat, floraItems.length);
    mesh.name = 'Boundary biome flora';
    mesh.frustumCulled = false;
    floraItems.forEach((item, i) => {
      const s = finiteOr(item.scale, 1) || 1;
      let sx, sy, sz;
      if (item.kind === 'reed') { sx = s * 0.9; sy = s * 1.85; sz = s * 0.9; }
      else if (item.kind === 'dryGrass') { sx = s * 1.05; sy = s * 0.6; sz = s * 1.05; }
      else { sx = s * 1.25; sy = s * 0.8; sz = s * 1.25; }
      writeInstance(mesh, i, item, sx, sy, sz, -0.02);
      writeColor(mesh, i, item);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    root.add(mesh);
    meshes.push(mesh);
    disposables.push(geo, mat);
  }

  // ── mist（湿地帯の低地を漂うソフト霧もやカード） ──
  const mistItems = Array.isArray(plan?.mistPatches) ? plan.mistPatches : [];
  let mistMesh = null;
  let mistUniforms = null;
  const mistBase = [];
  if (mistItems.length) {
    const geo = makeMistGeometry(T);
    const phases = new Float32Array(mistItems.length);
    const strengths = new Float32Array(mistItems.length);
    mistItems.forEach((item, i) => {
      const h = hashUnit(finiteOr(item.x, 0), finiteOr(item.z, 0), i * 0.37);
      phases[i] = h * TAU;
      strengths[i] = 0.7 + h * 0.5;
      mistBase.push({
        x: finiteOr(item.x, 0),
        y: finiteOr(item.y, 0),
        z: finiteOr(item.z, 0),
        yaw: finiteOr(item.yaw, 0),
        scale: finiteOr(item.scale, 12) || 12,
        phase: phases[i],
      });
    });
    if (typeof T.InstancedBufferAttribute === 'function') {
      geo.setAttribute('aPhase', new T.InstancedBufferAttribute(phases, 1));
      geo.setAttribute('aStrength', new T.InstancedBufferAttribute(strengths, 1));
    }
    mistUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.26 },
      uNight: { value: 0 },
      uColor: { value: new T.Color(0xe8f0ea) },
    };
    const mat = new T.ShaderMaterial({
      uniforms: mistUniforms,
      vertexShader: `
        attribute float aPhase;
        attribute float aStrength;
        varying vec2 vUv;
        varying float vPhase;
        varying float vStrength;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vPhase = aPhase;
          vStrength = aStrength;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform float uNight;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vPhase;
        varying float vStrength;
        varying vec3 vWorldPos;
        void main() {
          vec2 c = vUv - 0.5;
          float d = length(c) * 2.0;
          float soft = pow(smoothstep(1.0, 0.12, d), 1.6);
          float noise = 0.78 + 0.22 * sin(vUv.x * 17.0 + vPhase * 7.0 + uTime * 0.24)
                               * sin(vUv.y * 13.0 - vPhase * 3.0 - uTime * 0.17);
          float camDist = length(cameraPosition - vWorldPos);
          float distFade = smoothstep(2.5, 11.0, camDist) * (1.0 - smoothstep(130.0, 270.0, camDist));
          float alpha = soft * noise * uOpacity * vStrength * distFade;
          if (alpha < 0.004) discard;
          vec3 col = mix(uColor, uColor * vec3(0.42, 0.5, 0.68), uNight * 0.75);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: T.DoubleSide,
    });
    mistMesh = new T.InstancedMesh(geo, mat, mistItems.length);
    mistMesh.name = 'Boundary wetlands mist';
    mistMesh.frustumCulled = false;
    mistMesh.renderOrder = 6;
    root.add(mistMesh);
    meshes.push(mistMesh);
    disposables.push(geo, mat);
  }

  let elapsed = 0;
  function writeMistMatrices() {
    if (!mistMesh) return;
    for (let i = 0; i < mistBase.length; i++) {
      const b = mistBase[i];
      const dx = Math.sin(elapsed * 0.07 + b.phase) * 2.0;
      const dz = Math.cos(elapsed * 0.05 + b.phase * 1.3) * 1.3;
      const dy = Math.sin(elapsed * 0.11 + b.phase * 2.0) * 0.16;
      tmp.position.set(b.x + dx, b.y + dy, b.z + dz);
      tmp.rotation.set(0, b.yaw + elapsed * 0.012 * Math.sin(b.phase), 0);
      tmp.scale.set(b.scale, b.scale * 0.16, b.scale);
      tmp.updateMatrix();
      mistMesh.setMatrixAt(i, tmp.matrix);
    }
    mistMesh.instanceMatrix.needsUpdate = true;
  }
  if (mistMesh) writeMistMatrices();

  function update(dt = 0, clock = null, playerPos = null) {
    void playerPos; // 漂いはアンカー基準の時間アニメーションで完結する（将来の近接フェード用の引数互換）。
    if (!alive) return;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    elapsed += step;
    if (mistUniforms) {
      const night = clamp01(clock?.night);
      const twilight = clamp01(Math.max(
        finiteOr(clock?.sunset, 0),
        finiteOr(clock?.dawn, 0),
        finiteOr(clock?.dusk, 0),
      ));
      mistUniforms.uTime.value = elapsed;
      mistUniforms.uNight.value = night;
      // 朝・夕（トワイライト）と夜に濃く、昼は薄く。
      mistUniforms.uOpacity.value = clamp(0.24 + night * 0.34 + twilight * 0.3, 0.2, 0.85);
    }
    if (mistMesh) writeMistMatrices();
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

  return { root, counts, meshes, update, dispose };
}
