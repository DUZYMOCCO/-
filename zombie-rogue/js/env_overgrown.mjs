// 緑に侵食された美しい廃墟環境：環境プロップ設計図ジェネレータ
// ART_DIRECTION.md の「4層侵食ルール」（構造 → 風化 → 植生 → 生命・光）を7レイヤーで表現する。
// Three.js 非依存。返り値は scenery.mjs の InstancedMesh にそのまま流し込めるプリミティブ配列。
//
// 座標はメートル、+Y 上。プレイヤーの前方向は (-sin yaw, -cos yaw) だが、ここでは使わない。

import { buildReservedRects, isInReservedRect } from './scenery_flora.mjs?v=31';

export const ENV_PALETTE = Object.freeze({
  moss:    [0x78a65a, 0x5a8448, 0x3b6144, 0x698f52],
  vine:    [0x4f7d46, 0x659054, 0x7da35c, 0x3f683c],
  flower:  [0xf2e8b8, 0xd8c26b, 0xe89ca8, 0xf7f5e8],
  canopy:  [0x78a65a, 0x659071, 0xa69b56, 0x568259],
  trunk:   [0x6e5844, 0x5c4938],
  rust:    [0xa65236, 0x7d4432, 0x8f563e, 0x5a463c],
  carBody: [0x6e858a, 0xa65236, 0xc7b388, 0x526b5c, 0x8a6d62],
  steel:   [0x425456, 0x556668, 0x364345],
  puddle:  [0x7ba8be, 0x8db8c8],
  spore:   [0xfff2b8, 0xdff5b0, 0xffe49e],
});

export const ENV_BUDGET = Object.freeze({
  maxTotalParts: 900,
  maxSpores: 140,
  safeStartRadius: 5.5,
});

export const ENV_SHAPES = Object.freeze(['box', 'leaf', 'peak', 'tank']);
export const ENV_LAYERS = Object.freeze(['moss', 'flowers', 'vines', 'rooftopTrees', 'cars', 'relics', 'puddles']);

const TAU = Math.PI * 2;
const DEFAULT_SEED = 0x5e71a9;

const PALETTE_COLORS = new Set(
  Object.values(ENV_PALETTE).flatMap((list) => list),
);

function finite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

// 決定論的PRNG（mulberry32）。同シードなら完全に同じ街になる。
function makeRng(seed) {
  let state = (Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 0) || DEFAULT_SEED;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(list, rng) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

function between(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

// {minX..maxZ} 形式と {x,z,w,d} 形式の両方を受ける
function normalizeBox(raw) {
  if (!raw) return null;
  const hasMinMax = Number.isFinite(raw.minX) && Number.isFinite(raw.maxX)
    && Number.isFinite(raw.minZ) && Number.isFinite(raw.maxZ);
  let minX;
  let maxX;
  let minZ;
  let maxZ;
  if (hasMinMax) {
    minX = raw.minX;
    maxX = raw.maxX;
    minZ = raw.minZ;
    maxZ = raw.maxZ;
  } else if (Number.isFinite(raw.x) && Number.isFinite(raw.z)) {
    const w = finite(raw.w, 1);
    const d = finite(raw.d, 1);
    minX = raw.x - w / 2;
    maxX = raw.x + w / 2;
    minZ = raw.z - d / 2;
    maxZ = raw.z + d / 2;
  } else {
    return null;
  }
  if (maxX < minX) [minX, maxX] = [maxX, minX];
  if (maxZ < minZ) [minZ, maxZ] = [maxZ, minZ];
  return {
    minX, maxX, minZ, maxZ,
    maxY: finite(raw.maxY, finite(raw.h, 0)),
    mat: raw.mat ?? '',
    collide: raw.collide !== false,
    landmarkId: raw.landmarkId,
  };
}

function normalizeBoxes(boxes) {
  return (boxes ?? []).map(normalizeBox).filter(Boolean);
}

/** 2D円と map.boxes（collide !== false）の重なり判定 */
export function overlapsBox(x, z, r, boxes) {
  if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(z))) return false;
  const radius = Math.max(0, finite(r, 0));
  const px = finite(x, 0);
  const pz = finite(z, 0);
  for (const raw of boxes ?? []) {
    const box = normalizeBox(raw);
    if (!box || box.collide === false) continue;
    const nx = clamp(px, box.minX, box.maxX);
    const nz = clamp(pz, box.minZ, box.maxZ);
    const dx = px - nx;
    const dz = pz - nz;
    if (dx * dx + dz * dz <= radius * radius) return true;
  }
  return false;
}

// 建造物・他プロップ・開始地点を避けて地上の設置点を探す
function findSpot(rng, config) {
  const { half, playerStart, boxes, radius, minPlayerDist, avoid = [], tries = 60 } = config;
  const edge = Math.max(1, half - 2);
  for (let i = 0; i < tries; i++) {
    const x = between(rng, -edge, edge);
    const z = between(rng, -edge, edge);
    if (Math.hypot(x - playerStart.x, z - playerStart.z) < minPlayerDist) continue;
    if (overlapsBox(x, z, radius, boxes)) continue;
    if (avoid.some((p) => Math.hypot(p.x - x, p.z - z) < p.r)) continue;
    return { x, z };
  }
  // 最後の保険：開始地点を中心に輪状に探す
  for (const dist of [minPlayerDist + 0.5, minPlayerDist + 3, half * 0.8]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const x = clamp(playerStart.x + Math.cos(a) * dist, -edge, edge);
      const z = clamp(playerStart.z + Math.sin(a) * dist, -edge, edge);
      if (Math.hypot(x - playerStart.x, z - playerStart.z) < minPlayerDist) continue;
      if (overlapsBox(x, z, radius, boxes)) continue;
      if (avoid.some((p) => Math.hypot(p.x - x, p.z - z) < p.r)) continue;
      return { x, z };
    }
  }
  return null;
}

function boxPart(layer, values) {
  return {
    shape: 'box',
    x: 0, y: 0, z: 0,
    w: 0.2, h: 0.2, d: 0.2,
    color: ENV_PALETTE.steel[0],
    rx: 0, ry: 0, rz: 0,
    ...values,
    layer,
  };
}

// ── 各レイヤー ─────────────────────────────────────────

function buildMoss(rng, ctx) {
  const clusters = [];
  const count = 44 + Math.floor(rng() * 33); // 44〜76クラスタ
  for (let i = 0; i < count; i++) {
    let x = between(rng, -ctx.edge, ctx.edge);
    let z = between(rng, -ctx.edge, ctx.edge);

    // 建物があれば根元に寄せる（路肩の草むら）
    if (ctx.buildings.length && rng() < 0.6) {
      const b = pick(ctx.buildings, rng);
      const side = Math.floor(rng() * 4);
      const u = between(rng, 0, 1);
      const out = between(rng, 0.15, 0.9);
      if (side === 0) { x = between(rng, b.minX, b.maxX); z = b.minZ - out; }
      else if (side === 1) { x = between(rng, b.minX, b.maxX); z = b.maxZ + out; }
      else if (side === 2) { x = b.minX - out; z = between(rng, b.minZ, b.maxZ); }
      else { x = b.maxX + out; z = between(rng, b.minZ, b.maxZ); }
    }

    x = clamp(x, -ctx.edge, ctx.edge);
    z = clamp(z, -ctx.edge, ctx.edge);
    if (overlapsBox(x, z, 0.05, ctx.boxes)) continue;

    const w = between(rng, 0.6, 1.9);
    const d = between(rng, 0.6, 1.9);
    ctx.parts.push(boxPart('moss', {
      x, y: between(rng, 0.02, 0.08), z,
      w, h: between(rng, 0.03, 0.06), d,
      color: pick(ENV_PALETTE.moss, rng),
      ry: rng() * TAU,
    }));

    const tufts = 1 + (rng() < 0.6 ? 1 : 0);
    for (let t = 0; t < tufts; t++) {
      ctx.parts.push(boxPart('moss', {
        shape: 'peak',
        x: x + between(rng, -w * 0.35, w * 0.35),
        y: between(rng, 0.06, 0.18),
        z: z + between(rng, -d * 0.35, d * 0.35),
        w: between(rng, 0.16, 0.28),
        h: between(rng, 0.18, 0.34),
        d: between(rng, 0.14, 0.24),
        color: pick(ENV_PALETTE.moss, rng),
        ry: rng() * TAU,
        rz: between(rng, -0.2, 0.2),
      }));
    }
    clusters.push({ x, z, w, d });
  }
  return clusters;
}

function buildFlowers(rng, ctx, clusters) {
  clusters.forEach((cluster, i) => {
    if (i % 2 !== 0 || rng() > 0.6) return;
    const blooms = 2 + Math.floor(rng() * 4); // 2〜5輪
    for (let b = 0; b < blooms; b++) {
      const size = between(rng, 0.1, 0.18);
      ctx.parts.push(boxPart('flowers', {
        shape: 'leaf',
        x: cluster.x + between(rng, -0.55, 0.55),
        y: between(rng, 0.14, 0.26),
        z: cluster.z + between(rng, -0.55, 0.55),
        w: size, h: size, d: size,
        color: pick(ENV_PALETTE.flower, rng),
        ry: rng() * TAU,
        rz: between(rng, -0.3, 0.3),
      }));
    }
  });
}

function buildVines(rng, ctx) {
  const walls = ctx.buildings.filter((b) => b.maxY >= 2.2);
  const anchors = [];

  if (walls.length) {
    const count = Math.min(24, Math.max(6, Math.round(walls.length * 0.9)));
    for (let i = 0; i < count; i++) {
      const b = pick(walls, rng);
      const side = Math.floor(rng() * 4);
      if (side === 0) anchors.push({ x: between(rng, b.minX, b.maxX), z: b.minZ - 0.08, top: b.maxY });
      else if (side === 1) anchors.push({ x: between(rng, b.minX, b.maxX), z: b.maxZ + 0.08, top: b.maxY });
      else if (side === 2) anchors.push({ x: b.minX - 0.08, z: between(rng, b.minZ, b.maxZ), top: b.maxY });
      else anchors.push({ x: b.maxX + 0.08, z: between(rng, b.minZ, b.maxZ), top: b.maxY });
    }
  } else {
    // 建物が無いマップでも植生層は必ず出す（外縁に垂れる緑）
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      anchors.push({ x: side * (ctx.edge - 0.5), z: between(rng, -ctx.edge, ctx.edge), top: 2.8 });
    }
  }

  for (const anchor of anchors) {
    const n = 3 + Math.floor(rng() * 4); // 3〜6枚の葉
    for (let j = 0; j < n; j++) {
      const shrink = 1 - j * 0.14;
      const y = Math.max(0.35, anchor.top - 0.2 - j * 0.34);
      ctx.parts.push(boxPart('vines', {
        shape: 'leaf',
        x: anchor.x + between(rng, -0.06, 0.06),
        y,
        z: anchor.z + between(rng, -0.06, 0.06),
        w: between(rng, 0.34, 0.6) * shrink,
        h: between(rng, 0.24, 0.34) * shrink,
        d: between(rng, 0.3, 0.55) * shrink,
        color: pick(ENV_PALETTE.vine, rng),
        ry: rng() * TAU,
        rz: between(rng, -0.2, 0.2),
      }));
    }
  }
}

function buildRooftopTrees(rng, ctx) {
  const count = 12 + Math.floor(rng() * 5); // 12〜16本
  for (let i = 0; i < count; i++) {
    let x;
    let z;
    let baseY = 0;

    if (ctx.buildings.length && rng() < 0.6) {
      const b = pick(ctx.buildings, rng);
      if (b.maxX - b.minX < 1.5 || b.maxZ - b.minZ < 1.5) continue;
      x = between(rng, b.minX + 0.7, b.maxX - 0.7);
      z = between(rng, b.minZ + 0.7, b.maxZ - 0.7);
      baseY = b.maxY;
    } else {
      const a = rng() * TAU;
      const r = between(rng, ctx.half * 0.78, ctx.half * 1.02);
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    }

    const trunkH = between(rng, 1.4, 2.4);
    ctx.parts.push(boxPart('rooftopTrees', {
      x, y: baseY + trunkH / 2, z,
      w: between(rng, 0.18, 0.3), h: trunkH, d: between(rng, 0.18, 0.3),
      color: pick(ENV_PALETTE.trunk, rng),
      ry: rng() * TAU,
    }));

    const blobs = 3 + Math.floor(rng() * 2); // 3〜4個
    for (let j = 0; j < blobs; j++) {
      ctx.parts.push(boxPart('rooftopTrees', {
        shape: 'leaf',
        x: x + between(rng, -0.5, 0.5),
        y: baseY + trunkH + between(rng, -0.1, 0.6),
        z: z + between(rng, -0.5, 0.5),
        w: between(rng, 0.7, 1.3),
        h: between(rng, 0.4, 0.7),
        d: between(rng, 0.7, 1.2),
        color: pick(ENV_PALETTE.canopy, rng),
        ry: rng() * TAU,
        rz: between(rng, -0.2, 0.2),
      }));
    }
  }
}

function buildCars(rng, ctx) {
  const occupied = [];
  const target = 6 + Math.floor(rng() * 5); // 6〜10台
  let placed = 0;

  for (let attempt = 0; attempt < 120 && placed < target; attempt++) {
    const spot = findSpot(rng, {
      half: ctx.half,
      playerStart: ctx.playerStart,
      boxes: ctx.boxes,
      radius: 1.8,
      minPlayerDist: ENV_BUDGET.safeStartRadius + 1.8,
      avoid: occupied,
    });
    if (!spot) continue;

    const { x, z } = spot;
    const ry = rng() * TAU;
    const rz = between(rng, -0.06, 0.06);
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const at = (lx, lz) => ({ x: x + lx * cos + lz * sin, z: z - lx * sin + lz * cos });
    const bodyColor = pick(ENV_PALETTE.carBody, rng);

    const body = at(0, 0);
    ctx.parts.push(boxPart('cars', {
      x: body.x, y: 0.34, z: body.z, w: 1.9, h: 0.55, d: 0.95, color: bodyColor, ry, rz,
    }));
    const cabin = at(-0.15, 0);
    ctx.parts.push(boxPart('cars', {
      x: cabin.x, y: 0.82, z: cabin.z, w: 1.0, h: 0.5, d: 0.9,
      color: pick(ENV_PALETTE.steel, rng), ry, rz,
    }));

    for (const [lx, lz] of [[0.62, 0.48], [0.62, -0.48], [-0.62, 0.48], [-0.62, -0.48]]) {
      const wheel = at(lx, lz);
      ctx.parts.push(boxPart('cars', {
        x: wheel.x, y: 0.24, z: wheel.z, w: 0.24, h: 0.48, d: 0.24,
        color: ENV_PALETTE.rust[3], ry,
      }));
    }

    // ボンネットに載った苔と、その中に1輪の花
    const mossAt = at(0.55, 0);
    ctx.parts.push(boxPart('cars', {
      shape: 'leaf',
      x: mossAt.x, y: 0.66, z: mossAt.z, w: 0.5, h: 0.16, d: 0.45,
      color: pick(ENV_PALETTE.moss, rng), ry, rz,
    }));
    const flowerAt = at(0.5, 0.18);
    ctx.parts.push(boxPart('cars', {
      shape: 'leaf',
      x: flowerAt.x, y: 0.74, z: flowerAt.z, w: 0.14, h: 0.14, d: 0.14,
      color: pick(ENV_PALETTE.flower, rng), ry,
    }));

    occupied.push({ x, z, r: 3.6 });
    placed++;
  }
  return placed;
}

function buildRelics(rng, ctx) {
  const occupied = [];
  const target = 8 + Math.floor(rng() * 7); // 8〜14個
  let placed = 0;

  for (let attempt = 0; attempt < 160 && placed < target; attempt++) {
    const spot = findSpot(rng, {
      half: ctx.half,
      playerStart: ctx.playerStart,
      boxes: ctx.boxes,
      radius: 0.9,
      minPlayerDist: ENV_BUDGET.safeStartRadius + 1.0,
      avoid: occupied,
    });
    if (!spot) continue;

    const { x, z } = spot;
    const tilt = (rng() < 0.5 ? -1 : 1) * between(rng, 0.12, 0.24);
    const ry = rng() * TAU;
    const kind = rng();

    if (kind < 0.4) {
      // 傾いた信号機
      ctx.parts.push(boxPart('relics', {
        x, y: 1.4, z, w: 0.12, h: 2.8, d: 0.12,
        color: pick(ENV_PALETTE.steel, rng), ry, rz: tilt,
      }));
      ctx.parts.push(boxPart('relics', {
        x: x + Math.sin(tilt) * 1.1, y: 2.35, z, w: 0.34, h: 0.66, d: 0.3,
        color: ENV_PALETTE.steel[2], ry, rz: tilt,
      }));
      ctx.parts.push(boxPart('relics', {
        shape: 'leaf',
        x: x + Math.sin(tilt) * 1.1, y: 2.72, z, w: 0.4, h: 0.12, d: 0.36,
        color: pick(ENV_PALETTE.moss, rng), ry,
      }));
    } else if (kind < 0.72) {
      // 曲がった道路標識
      ctx.parts.push(boxPart('relics', {
        x, y: 1.3, z, w: 0.1, h: 2.6, d: 0.1,
        color: pick(ENV_PALETTE.steel, rng), ry, rz: tilt,
      }));
      ctx.parts.push(boxPart('relics', {
        x: x + Math.sin(tilt) * 1.05, y: 2.2, z, w: 0.8, h: 0.5, d: 0.06,
        color: pick(ENV_PALETTE.rust, rng), ry, rz: tilt * 1.4,
      }));
    } else {
      // 朽ちた木製ベンチ
      ctx.parts.push(boxPart('relics', {
        x, y: 0.46, z, w: 1.7, h: 0.1, d: 0.52, color: ENV_PALETTE.trunk[0], ry, rz: tilt * 0.4,
      }));
      for (const side of [-0.62, 0.62]) {
        ctx.parts.push(boxPart('relics', {
          x: x + Math.cos(ry) * side, y: 0.22, z: z - Math.sin(ry) * side,
          w: 0.12, h: 0.44, d: 0.44, color: ENV_PALETTE.rust[1], ry, rz: tilt * 0.5,
        }));
      }
      ctx.parts.push(boxPart('relics', {
        x, y: 0.78, z: z + Math.cos(ry) * 0.24, w: 1.7, h: 0.12, d: 0.1,
        color: ENV_PALETTE.trunk[1], ry, rz: tilt * 0.8,
      }));
    }

    occupied.push({ x, z, r: 2.4 });
    placed++;
  }
  return placed;
}

function buildPuddles(rng, ctx) {
  const count = 6 + Math.floor(rng() * 5); // 6〜10箇所
  let placed = 0;
  for (let attempt = 0; attempt < 80 && placed < count; attempt++) {
    const spot = findSpot(rng, {
      half: ctx.half,
      playerStart: ctx.playerStart,
      boxes: ctx.boxes,
      radius: 1.2,
      minPlayerDist: 1.5,
    });
    if (!spot) continue;
    ctx.parts.push(boxPart('puddles', {
      x: spot.x, y: 0.012, z: spot.z,
      w: between(rng, 1.4, 3.2), h: 0.015, d: between(rng, 1.4, 3.2),
      color: pick(ENV_PALETTE.puddle, rng),
      ry: rng() * TAU,
    }));
    placed++;
  }
  return placed;
}

function buildSpores(rng, ctx) {
  const count = 80 + Math.floor(rng() * 61); // 80〜140個
  const spores = [];
  for (let i = 0; i < count; i++) {
    spores.push({
      x: between(rng, -ctx.half, ctx.half),
      y: between(rng, 0.6, 6.5),
      z: between(rng, -ctx.half, ctx.half),
      phase: rng() * TAU,
      speed: between(rng, 0.25, 0.7),
      ampY: between(rng, 0.2, 0.6),
      color: pick(ENV_PALETTE.spore, rng),
    });
  }
  return spores;
}

/**
 * 緑に侵食された廃墟の環境プロップを生成する（決定論的）
 * @param {object} map 既存マップ（half / playerStart / boxes）
 * @param {number} seed
 */
export function generateOvergrownCity(map = {}, seed = DEFAULT_SEED) {
  const rng = makeRng(seed);
  const half = Math.max(8, finite(map?.half, 44));
  const ctx = {
    rng,
    half,
    edge: Math.max(1, half - 2),
    playerStart: {
      x: finite(map?.playerStart?.x, 0),
      z: finite(map?.playerStart?.z, 0),
    },
    boxes: normalizeBoxes(map?.boxes),
    parts: [],
    buildings: [],
  };
  // 手置きの路傍ランドマークは散布の衝突回避にだけ使用し、既存の抽選アンカーを変えない。
  ctx.buildings = ctx.boxes.filter((b) => !b.landmarkId && b.collide !== false && b.maxY > 0.4);

  const clusters = buildMoss(rng, ctx);
  buildFlowers(rng, ctx, clusters);
  buildVines(rng, ctx);
  buildRooftopTrees(rng, ctx);
  buildCars(rng, ctx);
  buildRelics(rng, ctx);
  buildPuddles(rng, ctx);

  // 廃墟4棟（+0.5m）および家の床内に入る地上植生を除外
  const reserved = buildReservedRects({
    ruins: map?.ruins,
    houses: map?.houses,
    includeDefaultRuins: half >= 90,
    margin: 0.5,
  });
  if (reserved.length) {
    ctx.parts = ctx.parts.filter((p) => {
      if (p.layer !== 'moss' && p.layer !== 'flowers' && p.layer !== 'vines') return true;
      return !isInReservedRect(p.x, p.z, reserved);
    });
  }

  // 予算の最終防衛線（設計上はここに来ない）
  if (ctx.parts.length > ENV_BUDGET.maxTotalParts) {
    ctx.parts.length = ENV_BUDGET.maxTotalParts;
  }

  const spores = buildSpores(rng, ctx).slice(0, ENV_BUDGET.maxSpores);

  const byLayer = {};
  for (const layer of ENV_LAYERS) byLayer[layer] = 0;
  for (const part of ctx.parts) {
    if (byLayer[part.layer] !== undefined) byLayer[part.layer] += 1;
  }

  return {
    parts: ctx.parts,
    spores,
    stats: {
      totalParts: ctx.parts.length,
      byLayer,
      sporeCount: spores.length,
    },
  };
}

/**
 * 光の胞子の現在位置を返す純関数（1ドローコール Points 用）
 * @param {Array} spores generateOvergrownCity().spores
 * @param {number} time 経過秒
 * @returns {{x:number,y:number,z:number}[]}
 */
export function stepSpores(spores, time) {
  const t = Number.isFinite(time) ? time : 0;
  return (spores ?? []).map((spore) => {
    const phase = finite(spore?.phase, 0);
    const speed = finite(spore?.speed, 0.4);
    const ampY = finite(spore?.ampY, 0.3);
    return {
      x: finite(spore?.x, 0) + Math.sin(t * speed * 0.6 + phase) * 0.35,
      y: finite(spore?.y, 1) + Math.sin(t * speed + phase) * ampY,
      z: finite(spore?.z, 0) + Math.cos(t * speed * 0.5 + phase * 1.3) * 0.35,
    };
  });
}

export function isPaletteColor(color) {
  return PALETTE_COLORS.has(color);
}
