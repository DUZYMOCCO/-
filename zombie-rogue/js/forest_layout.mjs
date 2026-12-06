// 原生林＆周辺林分の決定論的配置・16m空間ハッシュ（純データ・Three.js 非依存）。
// 道路・建物・川湖・崖を厳格に除外しつつ、東の原生林へ高密度な多層植生
// （巨木・中木・林床シダ・濃緑低木・苔倒木・木漏れ日ゴッドレイ）を配置する。
//
// map.boxes を一切増やさず（1,400箱予算を完全維持）、16m空間ハッシュで
// 幹の円柱コリジョン・弾道遮蔽・ステルス視線切りを O(1) で提供する。

import { biomeAt } from './world_biomes.mjs?v=1';
import { WATER_Y } from './terrain.mjs?v=96';

const TAU = Math.PI * 2;

function makeRng(seed = 0x5f3759df) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 樹種ごとの基本寸法（forest_trees.glb の実寸に一致）
export const TREE_SPECS = Object.freeze({
  cedar:     Object.freeze({ trunkR: 0.48, height: 15.8, minSpacing: 7.2 }),
  broadleaf: Object.freeze({ trunkR: 0.42, height: 11.4, minSpacing: 6.4 }),
  birch:     Object.freeze({ trunkR: 0.28, height: 10.8, minSpacing: 5.4 }),
  dead:      Object.freeze({ trunkR: 0.36, height: 7.8,  minSpacing: 7.0 }),
});

function insideAnyPad(x, z, pads, margin = 4.5) {
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (x < p.minX - margin || x > p.maxX + margin || z < p.minZ - margin || z > p.maxZ + margin) continue;
    if (p.shape === 'rect') {
      if (Math.abs(x - p.x) < p.hw + p.fade * 0.4 + margin && Math.abs(z - p.z) < p.hd + p.fade * 0.4 + margin) return true;
    } else {
      const r = p.r + p.fade * 0.4 + margin;
      if ((x - p.x) ** 2 + (z - p.z) ** 2 < r * r) return true;
    }
  }
  return false;
}

function insideAnyBasin(x, z, basins, margin = 3.0) {
  for (let i = 0; i < basins.length; i++) {
    const b = basins[i];
    const rx = b.rx + margin, rz = b.rz + margin;
    const dx = (x - b.x) / rx, dz = (z - b.z) / rz;
    if (dx * dx + dz * dz < 1.0) return true;
  }
  return false;
}

function nearExisting(x, z, minDist, grid, cellSize) {
  const cx = Math.floor(x / cellSize), cz = Math.floor(z / cellSize);
  const m2 = minDist * minDist;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const list = grid.get(`${cx + dx},${cz + dz}`);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const ex = p.x - x, ez = p.z - z;
        if (ex * ex + ez * ez < m2) return true;
      }
    }
  }
  return false;
}

function pushGrid(grid, cellSize, item) {
  const key = `${Math.floor(item.x / cellSize)},${Math.floor(item.z / cellSize)}`;
  let list = grid.get(key);
  if (!list) { list = []; grid.set(key, list); }
  list.push(item);
}

/**
 * 原生林＆周辺バイオームの完全レイアウトを生成する。
 * @param {{half?:number, terrain?:object, pond?:object, lakes?:Array, river?:object, waterwayTest?:function}} opts
 * @returns {{trees:Array, ferns:Array, shrubs:Array, logs:Array, godRays:Array}}
 */
export function planForestLayout({
  half = 600,
  terrain = null,
  pond = null,
  lakes = [],
  waterwayTest = null,
  seed = 0x7a3c19e1,
} = {}) {
  const rng = makeRng(seed);
  const pads = terrain?.pads ?? [];
  const basins = pond ? [pond, ...lakes] : [...lakes];
  const limit = Math.max(120, half - 22);
  const scaleK = half / 600;

  const trees = [];
  const ferns = [];
  const shrubs = [];
  const logs = [];
  const godRays = [];

  const treeGrid = new Map();
  const CELL = 16;

  function canPlace(x, z, {
    roadClear = 11.5,
    padMargin = 4.5,
    waterMargin = 2.4,
    minY = WATER_Y + 0.18,
    maxSlope = 0.68,
  } = {}) {
    if (Math.abs(x) > limit || Math.abs(z) > limit) return false;
    if (Math.hypot(x, z) < 98) return false; // 中央境界街コアは既存街並みを維持
    if (terrain) {
      if (terrain.roadDistance(x, z) < roadClear) return false;
      const y = terrain.heightAt(x, z);
      if (y < minY) return false;
      const n = terrain.normalAt(x, z, 0.5);
      if (n.slope > maxSlope) return false;
    }
    if (insideAnyPad(x, z, pads, padMargin)) return false;
    if (insideAnyBasin(x, z, basins, waterMargin)) return false;
    if (waterwayTest && waterwayTest(x, z, waterMargin)) return false;
    return true;
  }

  function tryAddTree(x, z, kind, scaleMin, scaleMax, minSpacingMul = 1.0) {
    const spec = TREE_SPECS[kind] || TREE_SPECS.cedar;
    if (!canPlace(x, z, { roadClear: 12.0, padMargin: 5.0, waterMargin: 2.8, minY: WATER_Y + 0.22, maxSlope: 0.65 })) {
      return null;
    }
    const minDist = spec.minSpacing * minSpacingMul;
    if (nearExisting(x, z, minDist, treeGrid, CELL)) return null;
    const scale = scaleMin + rng() * (scaleMax - scaleMin);
    const y = terrain ? terrain.heightAt(x, z) : 0;
    const item = {
      kind,
      x, y, z,
      yaw: rng() * TAU,
      scale,
      tiltX: (rng() - 0.5) * 0.06,
      tiltZ: (rng() - 0.5) * 0.06,
      trunkR: spec.trunkR * scale,
      height: spec.height * scale,
    };
    trees.push(item);
    pushGrid(treeGrid, CELL, item);
    return item;
  }

  // 1. 東の深い原生林コア（目標: ~320本、巨木クラスタ＋木漏れ日ギャップの有機的密度）
  //    東象限 (+x, |z| <= x * 1.08) に高密度で配置
  const forestTarget = Math.round(320 * Math.max(0.45, Math.min(1.25, scaleK)));
  let attempts = 0;
  while (trees.length < forestTarget && attempts < forestTarget * 18) {
    attempts++;
    // 極座標サンプリング（手前 108m〜奥 limit まで自然に分布、やや手前〜中距離を密に）
    const u = Math.pow(rng(), 0.72);
    const r = 108 + u * (limit - 108);
    const ang = (rng() - 0.5) * (Math.PI * 0.54); // 東を中心に ±48.6°
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    // 自然な林間ギャップ（木漏れ日が差す小径・広場を残す低周波ノイズ）
    const gap = Math.sin(x * 0.032 + z * 0.024) * Math.cos(x * 0.021 - z * 0.037);
    if (gap > 0.62 && rng() < 0.72) continue;

    const roll = rng();
    let kind = 'cedar';
    let sMin = 0.88, sMax = 1.24;
    if (roll < 0.54) { kind = 'cedar'; sMin = 0.90; sMax = 1.28; }
    else if (roll < 0.84) { kind = 'broadleaf'; sMin = 0.88; sMax = 1.22; }
    else if (roll < 0.94) { kind = 'birch'; sMin = 0.85; sMax = 1.15; }
    else { kind = 'dead'; sMin = 0.85; sMax = 1.18; }
    tryAddTree(x, z, kind, sMin, sMax, 0.95);
  }

  // 2. 南の湿地帯・湖畔（白樺＋広葉樹 ~80本）
  const wetTarget = trees.length + Math.round(80 * Math.max(0.45, Math.min(1.2, scaleK)));
  attempts = 0;
  while (trees.length < wetTarget && attempts < 1400) {
    attempts++;
    const r = 112 + Math.pow(rng(), 0.78) * (limit - 112);
    const ang = Math.PI * 0.5 + (rng() - 0.5) * (Math.PI * 0.52);
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const kind = rng() < 0.68 ? 'birch' : (rng() < 0.82 ? 'broadleaf' : 'cedar');
    tryAddTree(x, z, kind, 0.84, 1.16, 1.15);
  }

  // 3. 北の荒野・西の旧国道（枯れ木＋点在する針葉・広葉樹 ~75本）
  const outerTarget = trees.length + Math.round(75 * Math.max(0.45, Math.min(1.2, scaleK)));
  attempts = 0;
  while (trees.length < outerTarget && attempts < 1500) {
    attempts++;
    const r = 115 + Math.pow(rng(), 0.82) * (limit - 115);
    const ang = (rng() < 0.55 ? -Math.PI * 0.5 : Math.PI) + (rng() - 0.5) * (Math.PI * 0.55);
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    const b = biomeAt(x, z);
    const kind = b.id === 'wasteland'
      ? (rng() < 0.74 ? 'dead' : 'cedar')
      : (rng() < 0.45 ? 'dead' : (rng() < 0.75 ? 'broadleaf' : 'birch'));
    tryAddTree(x, z, kind, 0.82, 1.15, 1.45);
  }

  // 4. 林床の重層密度（シダ・濃緑低木・苔むした倒木）
  //    主木の足元・根張り周囲にシダと低木を寄せることで、幹と地面の境界を完全に溶け込ませる！
  const maxFerns = Math.round(300 * Math.max(0.45, Math.min(1.25, scaleK)));
  const maxShrubs = Math.round(210 * Math.max(0.45, Math.min(1.25, scaleK)));
  const maxLogs = Math.round(52 * Math.max(0.45, Math.min(1.25, scaleK)));

  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const b = biomeAt(t.x, t.z);
    const isForest = b.id === 'forest';
    const isWet = b.id === 'wetlands';
    if (!isForest && !isWet) continue;

    // 根元周囲にシダを 1〜2 株（原生林は高確率、湿地も岸辺にシダ）
    const fernN = isForest ? (rng() < 0.72 ? (rng() < 0.42 ? 2 : 1) : 0) : (rng() < 0.35 ? 1 : 0);
    for (let k = 0; k < fernN && ferns.length < maxFerns; k++) {
      const a = rng() * TAU;
      const dist = t.trunkR + 0.9 + rng() * 3.4;
      const fx = t.x + Math.cos(a) * dist;
      const fz = t.z + Math.sin(a) * dist;
      if (!canPlace(fx, fz, { roadClear: 9.5, padMargin: 3.0, waterMargin: 1.0, minY: WATER_Y + 0.08, maxSlope: 0.76 })) continue;
      ferns.push({
        x: fx,
        y: terrain ? terrain.heightAt(fx, fz) : 0,
        z: fz,
        yaw: rng() * TAU,
        scale: 0.78 + rng() * 0.44,
      });
    }

    // 木陰・林縁に濃緑の低木を 1 株
    if (shrubs.length < maxShrubs && (isForest ? rng() < 0.56 : rng() < 0.25)) {
      const a = rng() * TAU;
      const dist = t.trunkR + 1.8 + rng() * 4.2;
      const sx = t.x + Math.cos(a) * dist;
      const sz = t.z + Math.sin(a) * dist;
      if (canPlace(sx, sz, { roadClear: 10.2, padMargin: 3.5, waterMargin: 1.5, minY: WATER_Y + 0.14, maxSlope: 0.72 })) {
        shrubs.push({
          x: sx,
          y: terrain ? terrain.heightAt(sx, sz) : 0,
          z: sz,
          yaw: rng() * TAU,
          scale: 0.80 + rng() * 0.48,
        });
      }
    }

    // 原生林の林床に苔むした倒木
    if (isForest && logs.length < maxLogs && rng() < 0.18) {
      const a = rng() * TAU;
      const dist = t.trunkR + 3.0 + rng() * 5.0;
      const lx = t.x + Math.cos(a) * dist;
      const lz = t.z + Math.sin(a) * dist;
      if (canPlace(lx, lz, { roadClear: 12.0, padMargin: 4.5, waterMargin: 2.2, minY: WATER_Y + 0.18, maxSlope: 0.48 })) {
        logs.push({
          x: lx,
          y: terrain ? terrain.heightAt(lx, lz) : 0,
          z: lz,
          yaw: rng() * TAU,
          scale: 0.85 + rng() * 0.35,
        });
      }
    }
  }

  // 5. 木漏れ日ゴッドレイ（斜め光の筋）アンカー（原生林の木間に ~68 本）
  const maxRays = Math.round(68 * Math.max(0.5, Math.min(1.2, scaleK)));
  let rayAttempts = 0;
  while (godRays.length < maxRays && rayAttempts < maxRays * 12) {
    rayAttempts++;
    const r = 112 + Math.pow(rng(), 0.78) * (Math.min(460, limit) - 112);
    const ang = (rng() - 0.5) * (Math.PI * 0.48);
    const gx = Math.cos(ang) * r;
    const gz = Math.sin(ang) * r;
    if (!canPlace(gx, gz, { roadClear: 10.0, padMargin: 5.0, waterMargin: 1.5, minY: WATER_Y + 0.12, maxSlope: 0.65 })) continue;
    // 近くに木がある場所（木漏れ日の隙間）を優先し、ゴッドレイ同士は最低 14m 離す
    if (nearExisting(gx, gz, 2.2, treeGrid, CELL)) continue; // 幹の真上は避ける
    if (godRays.some((g) => (g.x - gx) ** 2 + (g.z - gz) ** 2 < 14 * 14)) continue;
    godRays.push({
      x: gx,
      y: terrain ? terrain.heightAt(gx, gz) : 0,
      z: gz,
      width: 2.2 + rng() * 2.4,
      height: 14.0 + rng() * 7.5,
      phase: rng() * TAU,
      strength: 0.68 + rng() * 0.42,
    });
  }

  return { trees, ferns, shrubs, logs, godRays };
}

/**
 * 16m 空間ハッシュによる O(1) 幹コリジョン・弾道遮蔽・ステルス視線切りインデックス。
 * terrain.mjs の collide / rayHit / lineClear に直接統合される。
 */
export function createForestColliderIndex(trees, cellSize = 16) {
  const cells = new Map();
  const list = Array.isArray(trees) ? trees : [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (!t || !(t.trunkR > 0)) continue;
    const key = `${Math.floor(t.x / cellSize)},${Math.floor(t.z / cellSize)}`;
    let bucket = cells.get(key);
    if (!bucket) { bucket = []; cells.set(key, bucket); }
    bucket.push({
      x: t.x,
      y: t.y ?? 0,
      z: t.z,
      r: t.trunkR,
      topY: (t.y ?? 0) + (t.height ?? 10) * 0.85,
    });
  }

  /** 円柱（幹）に対する水平押し戻し。 */
  function collide(x, z, r = 0.35, y = 0) {
    if (!cells.size) return { x, z };
    let cx = x, cz = z;
    const gx = Math.floor(cx / cellSize), gz = Math.floor(cz / cellSize);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = cells.get(`${gx + dx},${gz + dz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const tr = bucket[i];
          if (y > tr.topY) continue;
          const vx = cx - tr.x, vz = cz - tr.z;
          const minD = tr.r + r;
          const d2 = vx * vx + vz * vz;
          if (d2 < minD * minD) {
            const d = Math.sqrt(d2);
            if (d > 1e-5) {
              const push = (minD - d) / d;
              cx += vx * push;
              cz += vz * push;
            } else {
              cx += minD;
            }
          }
        }
      }
    }
    return { x: cx, z: cz };
  }

  /** 3D レイと幹円柱群の最近交差距離 t を返す（当たらなければ -1）。 */
  function rayHit(ox, oy, oz, dx, dy, dz, maxT) {
    if (!cells.size || !(maxT > 0)) return -1;
    const horizLen = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil((horizLen * maxT) / (cellSize * 0.75)));
    const visited = new Set();
    let bestT = -1;
    const a = dx * dx + dz * dz;
    if (a < 1e-8) return -1;

    for (let s = 0; s <= steps; s++) {
      const frac = s / steps;
      const sx = ox + dx * maxT * frac;
      const sz = oz + dz * maxT * frac;
      const gx = Math.floor(sx / cellSize), gz = Math.floor(sz / cellSize);
      for (let ozCell = -1; ozCell <= 1; ozCell++) {
        for (let oxCell = -1; oxCell <= 1; oxCell++) {
          const key = `${gx + oxCell},${gz + ozCell}`;
          if (visited.has(key)) continue;
          visited.add(key);
          const bucket = cells.get(key);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const tr = bucket[i];
            const fx = ox - tr.x, fz = oz - tr.z;
            const b = 2 * (fx * dx + fz * dz);
            const c = fx * fx + fz * fz - tr.r * tr.r;
            const disc = b * b - 4 * a * c;
            if (disc < 0) continue;
            const t = (-b - Math.sqrt(disc)) / (2 * a);
            if (t >= 0 && t <= maxT && (bestT < 0 || t < bestT)) {
              const hy = oy + dy * t;
              if (hy >= tr.y - 0.5 && hy <= tr.topY) {
                bestT = t;
              }
            }
          }
        }
      }
    }
    return bestT;
  }

  /** 2点間の視線が幹で遮られていないか（ステルス視線切り判定）。 */
  function lineClear(x0, y0, z0, x1, y1, z1) {
    if (!cells.size) return true;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.8) return true;
    const inv = 1 / dist;
    const hit = rayHit(x0, y0, z0, dx * inv, dy * inv, dz * inv, dist);
    return hit < 0;
  }

  return {
    count: list.length,
    cellSize,
    collide,
    rayHit,
    lineClear,
  };
}
