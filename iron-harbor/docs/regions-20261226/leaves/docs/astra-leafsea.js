// 非公開・独立試作「秋の実物GLB並木・落ち葉の海と履帯のあと」の Three 側の層。
// .174 の落ち葉の海（海・踏み跡・舞い上がり）を、.175 の Astra 6.2 実物 GLB 並木の
// 2 入口（紅葉の道・黄金のイチョウ並木）へそのまま重ねる。既存の空・道・走行・車・
// カメラ・フレームポンプ・実物 GLB の差し替えには触れず、4 メッシュだけを足す。
//
// - 形の三角形化・インスタンス描画は .174 の scarlet-maple-leafsea.js と同じ規則・同じ数。
// - 道は leaf-sea-core.js の道アダプタ（maple = 既存の曲がる道 / ginkgo = +Z の直線）を使う。
// - 色と葉形は preset（楓=写真の朱の裂片 / イチョウ=黄金の扇形）だけで決まる。
// - 舞い上がりは走行中だけ履帯の左右 ±1.32m・後方 1.0..1.6m から出て、停止後は落ちて
//   平らになり、沈んで消える。画面非表示・画面外・減モーションでは進めない。
// - 既存の描画ループを 1 本だけ使う（新しい rAF・カメラ・シーン・レンダラーは作らない）。
//   舞い上がりの葉が残っている間だけ、既存の host.draw() で次フレームを頼む。
import * as T from '../03_field/vendor/three.module.min.js';
import {
  MAPLE_LEAF_SEA_PRESET, GINKGO_LEAF_SEA_PRESET, LEAF_SEA_PRESETS, leafSeaPreset,
} from './leaf-sea-presets.js';
import {
  LEAF_SEA_LIMITS, LEAF_SEA_ROADS, leafSeaRoad,
  buildLeafSeaLayout, createLeafSeaState, stepLeafSea, validateLeafSeaPreset,
} from './leaf-sea-core.js';
import {
  SCARLET_MAPLE_DRIVE, mulberry32, roadPoint, roadCenterY, terrainHeightAt,
} from './scarlet-maple-core.js';

export {
  MAPLE_LEAF_SEA_PRESET, GINKGO_LEAF_SEA_PRESET, LEAF_SEA_PRESETS,
  LEAF_SEA_LIMITS, LEAF_SEA_ROADS, leafSeaRoad,
};

export const ASTRA_LEAFSEA_BOUNDARY = Object.freeze({
  pureModule: 'docs/leaf-sea-core.js',
  presetModule: 'docs/leaf-sea-presets.js',
  sceneModule: 'docs/astra-leafsea.js',
  entries: Object.freeze(['docs/astra-maple-drive.html', 'docs/astra-ginkgo-avenue.html']),
  roads: Object.freeze(['maple', 'ginkgo']),
  presets: Object.freeze(['maple', 'ginkgo']),
  glbModified: false,
  drawsPerScene: 4,
  dominantLoops: 1,
});

// ---- 楓だけのローカル接地補正と疎な再配置（.222）-----------------------------------------
// 共通 core（leaf-sea-core.js）と黄金イチョウは変えず、楓の場面だけで使う。
// .206 で確認した露出帯（粗い実三角が滑らかな路肩より高い所）の周辺に限り、既存の
// 路肩葉の高さを実三角の面＋わずかな連続オフセットへ合わせる。帯の見える範囲だけに
// 既存近景株の一部を .206 と同じ位置へ移し、株数・色・大きさ・4 メッシュ・容量は増やさない。
const MAPLE_ROAD = SCARLET_MAPLE_DRIVE.road;
const MAPLE_TAU = Math.PI * 2;
const smoothStep01 = value => {const s = value < 0 ? 0 : value > 1 ? 1 : value; return s * s * (3 - 2 * s);};
const clampValue = (value, lo, hi, fallback = 0) => {
  const n = Number(value), v = Number.isFinite(n) ? n : fallback;
  return v < lo ? lo : v > hi ? hi : v;
};
export const ASTRA_MAPLE_LOCAL_GROUND = Object.freeze({
  terrainMeshT0: -30, terrainMeshT1: 420, terrainMeshRows: 45,
  terrainMeshU0: -72, terrainMeshU1: 72, terrainMeshCols: 16,
  bandExcessMin: 0.03,
  bandLiftMax: 0.030, bandLiftSpan: 0.040,
  bandMaxPacks: 28,
  bandNearPad: 0.90,             // 露出帯の左右 0.9m までを「帯周辺」とする
  bandTMin: 39.0, bandTMax: 58.0, // .206 の帯が見える範囲（右 39.4..57.2 / 左 40.2..57.2）＋余白
  donorMaxT: 36, donorRoadPad: 0.4,
  carpetRoadY: 0.032, carpetGroundY: 0.060, carpetShoulderBlend: 0.85, // .206 の帯判定と同じ面
  bandSpan: 6.4, bandStep: 0.05,
  // .231 手前側の段階拡張。合格した t=39..58 の帯は変えず、その手前 (t<39) だけを、
  // 道に接する内側から外側へ段階的に広げる。数値は実三角の露出帯の幅に対する割合。
  stagePadIn: 0.90, stageMinBandWidth: 0.60,
  stageMinDist: 0.98, stageDonorPool: 24, stageDonorBuriedMin: 0.16,
  stages: Object.freeze([
    Object.freeze({id: 's0', t0: 2, t1: 12, widthFrac: 0.12, outerPad: 0.30, target: 0.16, maxAdd: 2}),
    Object.freeze({id: 's3', t0: 12, t1: 20, widthFrac: 0.15, outerPad: 0.35, target: 0.20, maxAdd: 2}),
    Object.freeze({id: 's2', t0: 20, t1: 30, widthFrac: 0.30, outerPad: 0.35, target: 0.30, maxAdd: 5}),
    Object.freeze({id: 's1', t0: 30, t1: 39, widthFrac: 0.50, outerPad: 0.35, target: 0.38, maxAdd: 5}),
  ]),
});

// 既存の粗い地形メッシュ（45 行×16 列・t -30..420m・u -72..72m、各セルを対角 b-d で
// 2 三角形）の実三角形を、既存 buildTerrain と同じ頂点・同じ分割で復元した面の高さ。
// 滑らかな terrainHeightAt ではなく、画面に見えている実三角の高さを返す。
let mapleMeshGrid = null;
function mapleTerrainMeshGrid() {
  if (mapleMeshGrid) return mapleMeshGrid;
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const dt = (G.terrainMeshT1 - G.terrainMeshT0) / G.terrainMeshRows;
  const du = (G.terrainMeshU1 - G.terrainMeshU0) / G.terrainMeshCols;
  const rows = [];
  for (let r = 0; r <= G.terrainMeshRows; r++) {
    const t = G.terrainMeshT0 + r * dt;
    const row = [];
    for (let c = 0; c <= G.terrainMeshCols; c++) {
      const u = G.terrainMeshU0 + c * du;
      const p = roadPoint(t, u);
      row.push([p[0], terrainHeightAt(t, u), p[2]]);
    }
    rows.push(row);
  }
  mapleMeshGrid = rows;
  return rows;
}
export function mapleTerrainTriangleY(t, u = 0) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const R = G.terrainMeshRows, C = G.terrainMeshCols;
  const tt = clampValue(t, G.terrainMeshT0, G.terrainMeshT1);
  const uu = clampValue(u, G.terrainMeshU0, G.terrainMeshU1);
  const dt = (G.terrainMeshT1 - G.terrainMeshT0) / R;
  const du = (G.terrainMeshU1 - G.terrainMeshU0) / C;
  const p = roadPoint(tt, uu), x = p[0], z = p[2];
  const r0 = clampValue(Math.floor((tt - G.terrainMeshT0) / dt), 0, R - 1);
  const c0 = clampValue(Math.floor((uu - G.terrainMeshU0) / du), 0, C - 1);
  const grid = mapleTerrainMeshGrid();
  let fallback = null, fallbackD = Infinity;
  for (let dr = -2; dr <= 2; dr++) {
    const r = r0 + dr;
    if (r < 0 || r >= R) continue;
    for (let dc = -2; dc <= 2; dc++) {
      const c = c0 + dc;
      if (c < 0 || c >= C) continue;
      const A = grid[r][c], B = grid[r][c + 1], D = grid[r + 1][c], E = grid[r + 1][c + 1];
      for (const tri of [[A, B, D], [B, E, D]]) {
        const P = tri[0], Q = tri[1], S = tri[2];
        const den = (Q[2] - S[2]) * (P[0] - S[0]) + (S[0] - Q[0]) * (P[2] - S[2]);
        if (Math.abs(den) < 1e-12) continue;
        const w1 = ((Q[2] - S[2]) * (x - S[0]) + (S[0] - Q[0]) * (z - S[2])) / den;
        const w2 = ((S[2] - P[2]) * (x - S[0]) + (P[0] - S[0]) * (z - S[2])) / den;
        const w3 = 1 - w1 - w2;
        const y = w1 * P[1] + w2 * Q[1] + w3 * S[1];
        if (w1 >= -1e-9 && w2 >= -1e-9 && w3 >= -1e-9) return y;
        const outside = Math.max(0, -w1, -w2, -w3);
        if (outside < fallbackD) {fallbackD = outside; fallback = y;}
      }
    }
  }
  return fallback == null ? terrainHeightAt(tt, uu) : fallback;
}

// .206 の帯判定と同じ下地面（道の上 3.2cm、路肩 6.0cm を 0.85m でなじませる）。
function mapleBandCarpetY(t, u) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const roadY = roadCenterY(t) + G.carpetRoadY;
  const au = Math.abs(u);
  if (au <= MAPLE_ROAD.halfWidth) return roadY;
  const k = smoothStep01((au - MAPLE_ROAD.halfWidth) / G.carpetShoulderBlend);
  const shoulderY = terrainHeightAt(t, u) + G.carpetGroundY;
  return roadY + (shoulderY - roadY) * k;
}

// t 断面で、実三角が下地面より threshold 以上高い連続区間のうち、道に接する内側の帯を返す。
export function mapleExposedBand(t, side, threshold = ASTRA_MAPLE_LOCAL_GROUND.bandExcessMin) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const s = side < 0 ? -1 : 1;
  const runs = [];
  let cur = null;
  for (let d = 0; d <= G.bandSpan + 1e-9; d += G.bandStep) {
    const a = MAPLE_ROAD.halfWidth + Math.min(G.bandSpan, d);
    const excess = mapleTerrainTriangleY(t, s * a) - mapleBandCarpetY(t, s * a);
    if (excess > threshold) {
      if (!cur) cur = {a0: a, a1: a, peak: excess, peakA: a};
      cur.a1 = a;
      if (excess > cur.peak) {cur.peak = excess; cur.peakA = a;}
    } else if (cur) {runs.push(cur); cur = null;}
  }
  if (cur) runs.push(cur);
  const inner = runs.filter(r => r.a0 <= MAPLE_ROAD.halfWidth + 3.0 && r.peak > threshold);
  if (!inner.length) return null;
  let best = inner[0];
  for (const r of inner) if (r.peak > best.peak) best = r;
  const lo0 = s * best.a0, hi0 = s * best.a1;
  return {
    side: s, lo: Math.min(lo0, hi0), hi: Math.max(lo0, hi0),
    peak: best.peak, peakU: s * best.peakA, width: Math.abs(hi0 - lo0),
  };
}

// 共通 core の maple 路肩の基準面（レイヤー加算前）。道の外は地形 + 5.0cm。
function mapleNearBaseY(t, u) {
  const roadY = roadCenterY(t) + 0.045;
  return Math.abs(u) <= MAPLE_ROAD.halfWidth ? roadY : terrainHeightAt(t, u) + 0.050;
}

// .231 段階拡張: 未合格の手前側 (t<39m) だけ、露出帯の内側（車が通る道側）から
// widthFrac の幅＋外側の余白までを「可視の配置」として段階的に扱う。合格した
// t=39..58m の帯は下の base 判定のまま（t=44..56m の見え方は変えない）。
function mapleStageGeom(t, side, stage) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  if (t < stage.t0 || t >= stage.t1) return null;
  const band = mapleExposedBand(t, side, G.bandExcessMin);
  if (!band) return null;
  const inr = Math.min(Math.abs(band.lo), Math.abs(band.hi));
  const outr = Math.max(Math.abs(band.lo), Math.abs(band.hi));
  const width = outr - inr;
  return {
    inr, outr, width, band,
    lo: inr - G.stagePadIn,
    hi: inr + stage.widthFrac * width + stage.outerPad,
  };
}
export function mapleStageBandApplies(t, u, stageId = null) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const tt = Number(t), uu = Math.abs(Number(u));
  if (!Number.isFinite(tt) || !Number.isFinite(uu)) return false;
  if (uu <= MAPLE_ROAD.halfWidth + 1e-6) return false;
  const side = Number(u) < 0 ? -1 : 1;
  for (const stage of G.stages) {
    if (stageId && stage.id !== stageId) continue;
    const g = mapleStageGeom(tt, side, stage);
    if (g && g.width >= G.stageMinBandWidth && uu >= g.lo && uu <= g.hi) return true;
  }
  return false;
}

// ローカル補正を使ってよいのは、.206 の帯が見える t 範囲（39..58m）の路肩で、
// その時刻の露出帯（左右 0.9m の余白込み）に入る葉と、その手前に段階拡張した
// 内側の帯（mapleStageBandApplies）だけ。道の上・中央・外側は触らない。
export function mapleLocalBandApplies(t, u) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const tt = Number(t), uu = Number(u);
  if (!Number.isFinite(tt) || !Number.isFinite(uu)) return false;
  if (Math.abs(uu) <= MAPLE_ROAD.halfWidth + 1e-6) return false;
  if (tt >= G.bandTMin && tt <= G.bandTMax) {
    const side = uu < 0 ? -1 : 1;
    const band = mapleExposedBand(tt, side, G.bandExcessMin);
    if (band && uu >= band.lo - G.bandNearPad && uu <= band.hi + G.bandNearPad) return true;
  }
  return mapleStageBandApplies(tt, uu);
}

// 楓の近景株 1 株の接地。帯の周辺では、滑らかな基準面と実三角の高い方を採り、
// 露出 0..4cm で 0..3cm を連続的に足す（帯の縁でも段差なし）。帯の外は基準面そのまま。
export function mapleLocalGroundY(t, u, layerIndex = 1) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const base = mapleNearBaseY(t, u) + layerIndex * 0.004;
  const mesh = mapleTerrainTriangleY(t, u);
  const excess = Math.max(0, mesh - base);
  return base + excess + G.bandLiftMax * smoothStep01(excess / G.bandLiftSpan);
}

// .206 と同じ帯の位置（右 14・左 10、上限 28）を実三角と固定 seed から作る。
export function mapleBridgePlan(seed = SCARLET_MAPLE_DRIVE.seed) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const rng = mulberry32(((Number(seed) >>> 0) ^ 0xB71D6E01) >>> 0);
  const plan = [];
  const sides = [
    {side: 1, t0: 39.4, t1: 57.2, gapMin: 2.0, gapMax: 3.0, max: 14},
    {side: -1, t0: 40.2, t1: 57.2, gapMin: 2.1, gapMax: 3.1, max: 14},
  ];
  for (const s of sides) {
    let t = s.t0 + rng() * 0.9, used = 0, guard = 0;
    while (t <= s.t1 && used < s.max && plan.length < G.bandMaxPacks && guard < 24) {
      guard++;
      const band = mapleExposedBand(t, s.side, G.bandExcessMin);
      if (band && band.width >= 0.65) {
        const across = band.width >= 2.2 ? 2 : 1;
        for (let j = 0; j < across && used < s.max && plan.length < G.bandMaxPacks; j++) {
          const frac = across === 2 ? (j === 0 ? 0.29 : 0.71) : 0.5;
          const jitterU = (rng() - 0.5) * Math.min(0.55, band.width * 0.15);
          const u = band.lo + band.width * frac + jitterU;
          const jitterT = (rng() - 0.5) * 0.9 + (j === 0 ? -0.12 : 0.18);
          plan.push({
            t: clampValue(t + jitterT, s.t0 - 0.4, s.t1 + 0.4),
            u: clampValue(u, -(MAPLE_ROAD.halfWidth + 5.7), MAPLE_ROAD.halfWidth + 5.7),
            side: s.side, bandLo: band.lo, bandHi: band.hi,
            yaw: rng() * MAPLE_TAU,
            tiltX: (rng() * 2 - 1) * 0.026, tiltZ: (rng() * 2 - 1) * 0.026,
          });
          used++;
        }
      }
      t += s.gapMin + rng() * (s.gapMax - s.gapMin);
    }
  }
  plan.sort((a, b) => a.t - b.t || a.u - b.u);
  return plan;
}

// .222 の近景基準 y（レイヤー 1 の +4mm 込み）と、その可視判定。
function mapleOldRuleY(t, u) { return mapleNearBaseY(t, u) + 0.004; }
function mapleStageVisible(it) {
  if (mapleLocalBandApplies(it.t, it.u)) return true;
  return mapleOldRuleY(it.t, it.u) >= mapleTerrainTriangleY(it.t, it.u) - 0.001;
}

// .231 段階拡張の追加計画。既存の近景株（少し小さい 9 枚株の幾何）だけを使い、
// t<36m で実三角の下に十分沈んでいる道脇の株（画面では見えていない）から、
// 手前の段階帯のまだ空いている所へ疎に移す。道の上の株は動かさない。
// 位置は固定 seed と実三角の露出帯だけで決まり、各段階の目標被覆は合格した
// t=39..58m（.222: 右 0.54 / 左 0.69）より低い。新規インスタンス・新規描画は増やさない。
function buildMapleStagePlan(near, seed) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const visibleBySide = {1: [], '-1': []};
  for (const it of near) {
    if (Math.abs(it.u) < 1e-6) continue;
    if (mapleStageVisible(it)) visibleBySide[it.u < 0 ? -1 : 1].push(it);
  }
  const extraPool = [];
  for (let i = 0; i < near.length; i++) {
    const it = near[i];
    if (it.bridge) continue;
    if (it.t >= G.donorMaxT) continue;
    if (Math.abs(it.u) <= MAPLE_ROAD.halfWidth + G.donorRoadPad) continue;
    const buried = mapleOldRuleY(it.t, it.u) - mapleTerrainTriangleY(it.t, it.u);
    if (buried < -G.stageDonorBuriedMin && !mapleLocalBandApplies(it.t, it.u)) extraPool.push(i);
  }
  const poolN = Math.min(G.stageDonorPool, extraPool.length);
  const donorSlots = [];
  for (let k = 0; k < poolN; k++) donorSlots.push(extraPool[Math.floor(((k + 0.5) * extraPool.length) / poolN)]);
  const plan = [];
  let donorPtr = 0;
  G.stages.forEach((stage, si) => {
    for (const side of [1, -1]) {
      const pts = [];
      for (let t = stage.t0 + 0.25; t <= stage.t1 - 0.25 + 1e-9; t += 0.5) {
        const g = mapleStageGeom(t, side, stage);
        if (!g || g.width < G.stageMinBandWidth) continue;
        for (let u = g.band.lo + 0.125; u <= g.band.hi + 1e-9; u += 0.25) pts.push([t, u]);
      }
      if (!pts.length) continue;
      const live = visibleBySide[side].filter(it => it.t >= stage.t0 - 1.5 && it.t <= stage.t1 + 1.5);
      const coverage = () => {
        let hit = 0;
        for (const [t, u] of pts) {
          for (const it of live) {
            if (Math.hypot(it.t - t, it.u - u) <= 0.72 * it.scale) {hit++; break;}
          }
        }
        return hit / pts.length;
      };
      let cov = coverage();
      const rng = mulberry32(((Number(seed) >>> 0) ^ 0x5A17E123 ^ Math.imul(si + 1, 0x9E3779B1) ^ (side > 0 ? 0x1234 : 0x5678)) >>> 0);
      let guard = 0;
      while (cov < stage.target && donorPtr < donorSlots.length && guard < stage.maxAdd * 40) {
        guard++;
        const donor = near[donorSlots[donorPtr]];
        if (!donor) break;
        const sc = donor.scale;
        let bestGain = -1, bestT = 0, bestU = 0;
        for (let t = stage.t0 + 0.3; t <= stage.t1 - 0.3 + 1e-9; t += 0.25) {
          const g = mapleStageGeom(t, side, stage);
          if (!g || g.width < G.stageMinBandWidth) continue;
          const f0 = 0.30 + rng() * 0.62;
          const u = side * (g.inr + f0 * Math.max(0, g.hi - g.inr) + (rng() - 0.5) * 0.08);
          const au = Math.abs(u);
          if (au > g.hi - 0.05 || au < g.lo + 0.05 || au <= MAPLE_ROAD.halfWidth + G.donorRoadPad + 0.05) continue;
          if (live.some(it => Math.hypot(it.t - t, it.u - u) < G.stageMinDist)) continue;
          let gain = 0;
          for (const [pt, pu] of pts) {
            if (live.some(it => Math.hypot(it.t - pt, it.u - pu) <= 0.72 * it.scale)) continue;
            if (Math.hypot(pt - t, pu - u) <= 0.72 * sc) gain++;
          }
          if (gain > bestGain) {bestGain = gain; bestT = t; bestU = u;}
        }
        if (bestGain <= 0) break;
        live.push({t: bestT, u: bestU, scale: sc});
        plan.push({
          t: bestT, u: bestU, side, stage: stage.id, donorIdx: donorSlots[donorPtr],
          yaw: rng() * MAPLE_TAU,
          tiltX: (rng() * 2 - 1) * 0.030, tiltZ: (rng() * 2 - 1) * 0.030,
        });
        donorPtr++;
        cov = coverage();
      }
    }
  });
  return plan;
}

// 既存近景 760 株のコピーを作り、t < 36m の道の株から均等に最大 28 株だけを
// 位置・向きだけ移す。id・scale・stretch・tone・tint はそのままなので色と総数は不変。
function applyMapleLocalLayout(layout, seed) {
  const G = ASTRA_MAPLE_LOCAL_GROUND;
  const near = layout.near.map(it => ({...it}));
  const plan = mapleBridgePlan(seed);
  const donors = [];
  for (let i = 0; i < near.length; i++) {
    const it = near[i];
    if (it.t < G.donorMaxT && Math.abs(it.u) <= MAPLE_ROAD.halfWidth + G.donorRoadPad) donors.push(i);
  }
  if (donors.length < plan.length) {
    for (let i = 0; i < near.length && donors.length < plan.length; i++) {
      const it = near[i], au = Math.abs(it.u);
      if (it.t < G.donorMaxT && au > MAPLE_ROAD.halfWidth + G.donorRoadPad && au <= MAPLE_ROAD.halfWidth + 2) donors.push(i);
    }
  }
  const moved = Math.min(plan.length, donors.length);
  for (let k = 0; k < moved; k++) {
    const idx = donors[Math.floor(((k + 0.5) * donors.length) / moved)];
    const it = near[idx], p = plan[k];
    it.t = p.t; it.u = p.u; it.yaw = p.yaw; it.tiltX = p.tiltX; it.tiltZ = p.tiltZ;
    it.bridge = true; it.bridgeSide = p.side; it.bandLo = p.bandLo; it.bandHi = p.bandHi;
  }
  const stagePlan = buildMapleStagePlan(near, seed);
  let stageMoved = 0;
  for (const p of stagePlan) {
    const it = near[p.donorIdx];
    if (!it || it.bridge || it.stagePack) continue;
    it.t = p.t; it.u = p.u; it.yaw = p.yaw; it.tiltX = p.tiltX; it.tiltZ = p.tiltZ;
    it.stagePack = true; it.stageId = p.stage; it.stageSide = p.side;
    stageMoved++;
  }
  return {
    seed: layout.seed, presetId: layout.presetId, roadId: layout.roadId,
    far: layout.far, near: Object.freeze(near), total: layout.total,
    bridgeMoved: moved, stageMoved,
  };
}

// ---- 葉形の三角形化（preset.leaf の輪郭だけで決まる。.174 と同じ）-------------------------
function leafTriangles2D(preset) {
  const {outline, anchor, stem} = preset.leaf;
  const tris = [];
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const p = outline[i], q = outline[(i + 1) % n];
    tris.push([anchor[0], anchor[1], p[0], p[1], q[0], q[1], 0]);
  }
  const sx = Number(stem.x) || 0, w = Number(stem.w) || 0.03, y0 = Number(stem.y0), y1 = Number(stem.y1);
  const s0 = [sx - w, y0], s1 = [sx + w, y0], s2 = [sx + w * 0.55, y1], s3 = [sx - w * 0.55, y1];
  tris.push([...s0, ...s1, ...s2, 1]);
  tris.push([...s0, ...s2, ...s3, 1]);
  return tris;
}

// 1 枚の葉（舞い上がり用）。原点中心、平面 (x, 0, -y)、半径 1 の正規化。
export function buildLeafSeaLeafGeometry(preset = MAPLE_LEAF_SEA_PRESET) {
  validateLeafSeaPreset(preset);
  const tris = leafTriangles2D(preset);
  const pos = [];
  for (const [ax, ay, bx, by, cx, cy] of tris) pos.push(ax, 0, -ay, bx, 0, -by, cx, 0, -cy);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.userData = {presetId: preset.id, kind: 'single-leaf', leaves: 1, triangles: pos.length / 9};
  return g;
}

// 地面に乗る葉群（海）。遠景・中景は 5 枚、近景は 9 枚の平らな葉を 1 株にする。
const FAR_PACK_LAYOUT = Object.freeze([
  Object.freeze([0.00, 0.04, 0.62, 0.40]),
  Object.freeze([-0.50, 0.34, 0.56, 2.05]),
  Object.freeze([0.52, -0.20, 0.54, 4.10]),
  Object.freeze([-0.18, -0.56, 0.52, 1.20]),
  Object.freeze([0.24, 0.60, 0.50, 5.30]),
]);
const NEAR_PACK_LAYOUT = Object.freeze([
  Object.freeze([0.02, 0.00, 0.32, 0.10]),
  Object.freeze([-0.38, 0.18, 0.28, 1.90]),
  Object.freeze([0.40, 0.12, 0.30, 3.40]),
  Object.freeze([-0.30, -0.34, 0.26, 0.90]),
  Object.freeze([0.26, -0.40, 0.29, 4.60]),
  Object.freeze([-0.52, -0.08, 0.25, 2.80]),
  Object.freeze([0.54, -0.24, 0.27, 5.60]),
  Object.freeze([0.10, 0.42, 0.28, 1.40]),
  Object.freeze([-0.16, 0.52, 0.24, 0.40]),
]);
const PACK_SHADES = Object.freeze([1.00, 0.86, 0.94, 0.80, 0.90, 0.84, 0.97, 0.82, 0.88]);

export function buildLeafSeaPackGeometry(preset = MAPLE_LEAF_SEA_PRESET, variant = 'far') {
  validateLeafSeaPreset(preset);
  const layout = variant === 'near' ? NEAR_PACK_LAYOUT : FAR_PACK_LAYOUT;
  const tris = leafTriangles2D(preset);
  const pos = [], col = [];
  layout.forEach(([ox, ov, sc, rot], li) => {
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const y = 0.010 + ((li * 7) % 5) * 0.0035;
    const shade = PACK_SHADES[li % PACK_SHADES.length];
    for (const [ax, ay, bx, by, cx, cy, stem] of tris) {
      const pts = [[ax, ay], [bx, by], [cx, cy]];
      for (const [x, y2] of pts) {
        const rx = (x * cr - y2 * sr) * sc + ox;
        const rz = (x * sr + y2 * cr) * sc + ov;
        pos.push(rx, y, -rz);
        const c = stem ? shade * 0.68 : shade;
        col.push(c, c, c);
      }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.userData = {presetId: preset.id, kind: variant === 'near' ? 'near-pack' : 'far-pack', leaves: layout.length, triangles: pos.length / 9};
  return g;
}

// 踏み跡の 1 スタンプ。押し潰された落ち葉の細長い帯。
export function buildLeafSeaTrailGeometry(preset = MAPLE_LEAF_SEA_PRESET) {
  validateLeafSeaPreset(preset);
  const tris = leafTriangles2D(preset);
  const pos = [];
  for (const [ax, ay, bx, by, cx, cy, stem] of tris) {
    if (stem) continue;
    pos.push(ax * 0.34, 0, -ay * 0.55, bx * 0.34, 0, -by * 0.55, cx * 0.34, 0, -cy * 0.55);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.userData = {presetId: preset.id, kind: 'trail-stamp', triangles: pos.length / 9};
  return g;
}

export function resolveLeafSeaPreset(value) {
  if (value == null) return MAPLE_LEAF_SEA_PRESET;
  if (typeof value === 'string') return leafSeaPreset(value);
  validateLeafSeaPreset(value);
  return value;
}

function fillPackInstances(mesh, list, preset, layerIndex, road) {
  const dummy = new T.Object3D(), c = new T.Color(), tones = preset.colors.tones;
  const mapleLocal = road.id === 'maple' && layerIndex === 1;
  list.forEach((it, i) => {
    const p = road.point(it.t, it.u);
    const baseY = road.baseY(it.t) + road.groundOffset(it.t, it.u) + layerIndex * 0.004;
    const y = mapleLocal && mapleLocalBandApplies(it.t, it.u)
      ? mapleLocalGroundY(it.t, it.u, layerIndex) : baseY;
    dummy.position.set(p[0], y, p[2]);
    dummy.rotation.set(it.tiltX, it.yaw, it.tiltZ, 'YXZ');
    dummy.scale.set(it.scale * it.stretch, it.scale, it.scale / it.stretch);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.set(tones[it.tone % tones.length]).multiplyScalar(it.tint);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere?.();
  mesh.userData = {presetId: preset.id, layer: layerIndex ? 'near' : 'far', count: list.length, list};
}

function zeroInstances(mesh) {
  const dummy = new T.Object3D();
  dummy.position.set(0, -60, 0);
  dummy.scale.set(0, 0, 0);
  dummy.updateMatrix();
  for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, dummy.matrix);
  mesh.instanceMatrix.needsUpdate = true;
}

// 落ち葉の海・踏み跡・舞い上がりの 4 メッシュを scene へ足す。
// options.road は 'maple'（既定）| 'ginkgo' か道アダプタそのもの。
export function createLeafSeaField(scene, options = {}) {
  if (!scene || typeof scene.add !== 'function') throw new TypeError('scene が必要です');
  const preset = resolveLeafSeaPreset(options.preset);
  const road = leafSeaRoad(options.road ?? (preset.id === 'ginkgo' ? 'ginkgo' : 'maple'));
  const seed = Number.isFinite(Number(options.seed)) ? (Number(options.seed) >>> 0) : (road.seed >>> 0);
  const L = LEAF_SEA_LIMITS;
  const baseLayout = buildLeafSeaLayout(preset, seed, road);
  const layout = road.id === 'maple' ? applyMapleLocalLayout(baseLayout, seed) : baseLayout;
  const state = createLeafSeaState(preset, {seed, road});

  const leafGeo = buildLeafSeaLeafGeometry(preset);
  const farPackGeo = buildLeafSeaPackGeometry(preset, 'far');
  const nearPackGeo = buildLeafSeaPackGeometry(preset, 'near');
  const trailGeo = buildLeafSeaTrailGeometry(preset);
  const packMat = new T.MeshLambertMaterial({color: 0xffffff, side: T.DoubleSide, vertexColors: true});
  const wakeMat = new T.MeshLambertMaterial({color: 0xffffff, side: T.DoubleSide});
  const trailMat = new T.MeshLambertMaterial({color: new T.Color(preset.colors.trail), side: T.DoubleSide});

  const farMesh = new T.InstancedMesh(farPackGeo, packMat, layout.far.length);
  farMesh.name = `落ち葉の海・遠景中景（${preset.label}の多色の葉群）`;
  const nearMesh = new T.InstancedMesh(nearPackGeo, packMat, layout.near.length);
  nearMesh.name = `落ち葉の海・近景（${preset.label}の平らな小葉）`;
  fillPackInstances(farMesh, layout.far, preset, 0, road);
  fillPackInstances(nearMesh, layout.near, preset, 1, road);

  const wakeMesh = new T.InstancedMesh(leafGeo, wakeMat, L.wakePool);
  wakeMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  wakeMesh.frustumCulled = false;
  wakeMesh.name = '履帯の舞い上がり葉（両側と後方・裏返って落ちる）';
  zeroInstances(wakeMesh);
  for (let i = 0; i < wakeMesh.count; i++) wakeMesh.setColorAt(i, new T.Color(preset.colors.wake[i % preset.colors.wake.length]));

  const trailMesh = new T.InstancedMesh(trailGeo, trailMat, L.trailMax);
  trailMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  trailMesh.frustumCulled = false;
  trailMesh.count = 0;
  trailMesh.name = '踏み跡（押された落ち葉の左右の帯）';

  const group = new T.Group();
  group.name = `落ち葉の海（${preset.label}・${road.id}）`;
  group.userData = {leafSea: true, presetId: preset.id, roadId: road.id, seed};
  group.add(farMesh, nearMesh, wakeMesh, trailMesh);
  scene.add(group);

  const dummy = new T.Object3D(), color = new T.Color();

  function writeWake() {
    for (let i = 0; i < state.leaves.length; i++) {
      const leaf = state.leaves[i];
      if (!leaf.active) {
        dummy.position.set(0, -60, 0); dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0, 0, 0); dummy.updateMatrix();
        wakeMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const p = road.point(leaf.t, leaf.u);
      dummy.position.set(p[0], road.baseY(leaf.t) + leaf.h, p[2]);
      dummy.rotation.set(leaf.flip, leaf.yaw, leaf.tilt, 'YXZ');
      dummy.scale.setScalar(leaf.size);
      dummy.updateMatrix();
      wakeMesh.setMatrixAt(i, dummy.matrix);
      color.set(preset.colors.wake[leaf.tone % preset.colors.wake.length]);
      color.multiplyScalar(0.92 + (leaf.id % 5) * 0.03);
      wakeMesh.setColorAt(i, color);
    }
    wakeMesh.instanceMatrix.needsUpdate = true;
    if (wakeMesh.instanceColor) wakeMesh.instanceColor.needsUpdate = true;
  }

  function writeTrail() {
    const n = state.trail.length;
    for (let i = 0; i < n; i++) {
      const m = state.trail[i];
      const p = road.point(m.t, m.u);
      dummy.position.set(p[0], road.baseY(m.t) - 0.011, p[2]);
      dummy.rotation.set(0, m.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trailMesh.setMatrixAt(i, dummy.matrix);
    }
    trailMesh.count = n;
    trailMesh.instanceMatrix.needsUpdate = true;
  }

  let lastStats = stepLeafSea(state, null, 0, {});
  writeWake();
  writeTrail();

  function update(drive, dt = 0, flags = {}) {
    const stats = stepLeafSea(state, drive, dt, flags);
    if (stats.reduced) writeWake();
    else if (stats.advanced > 0) {
      writeWake();
      if (stats.trailChanged) writeTrail();
    }
    lastStats = stats;
    return stats;
  }

  function wantsFrame() {
    return state.leaves.some(l => l.active) || state.accumulator > 0;
  }

  function counts() {
    let active = 0;
    for (const l of state.leaves) if (l.active) active++;
    return {
      presetId: preset.id, roadId: road.id, seed,
      packsFar: farMesh.count, packsNear: nearMesh.count,
      wakePool: wakeMesh.count, wakeActive: active,
      trailStamps: state.trail.length, trailCapacity: L.trailMax,
      draws: 4, capacityInstances: farMesh.count + nearMesh.count + wakeMesh.count + L.trailMax,
      airborne: lastStats.airborne, born: state.born, bursts: state.bursts,
    };
  }

  function budget() {
    const farTris = farPackGeo.attributes.position.count / 3;
    const nearTris = nearPackGeo.attributes.position.count / 3;
    const wakeTris = leafGeo.attributes.position.count / 3;
    const trailTris = trailGeo.attributes.position.count / 3;
    const triangles = farMesh.count * farTris + nearMesh.count * nearTris + wakeMesh.count * wakeTris + L.trailMax * trailTris;
    return {
      presetId: preset.id, roadId: road.id,
      draws: 4, instances: farMesh.count + nearMesh.count + wakeMesh.count + L.trailMax,
      triangles, farTris, nearTris, wakeTris, trailTris,
      packsFar: farMesh.count, packsNear: nearMesh.count, wakePool: wakeMesh.count, trailCapacity: L.trailMax,
      caps: L.caps,
    };
  }

  function dispose() {
    scene.remove(group);
    for (const g of [leafGeo, farPackGeo, nearPackGeo, trailGeo]) g.dispose?.();
    for (const m of [packMat, wakeMat, trailMat]) m.dispose?.();
    for (const mesh of [farMesh, nearMesh, wakeMesh, trailMesh]) mesh.dispose?.();
    group.clear?.();
  }

  return {
    preset, presetId: preset.id, road, roadId: road.id, seed, layout, state, group,
    meshes: {far: farMesh, near: nearMesh, wake: wakeMesh, trail: trailMesh},
    geometries: {leaf: leafGeo, farPack: farPackGeo, nearPack: nearPackGeo, trail: trailGeo},
    materials: {pack: packMat, wake: wakeMat, trail: trailMat},
    update, wantsFrame, writeWake, writeTrail, counts, budget, dispose,
    get stats() {return lastStats;},
    get airborne() {return lastStats.airborne;},
  };
}

// 既存フレームの経過時間を dt に直す小さな時計（画面非表示・停止後の沈みも同じ刻み）。
function makeDeltaClock(optionNow) {
  const now = typeof optionNow === 'function' ? optionNow : () => (globalThis.performance?.now?.() ?? 0);
  let last = null;
  return () => {
    const stamp = Number(now());
    const dt = last === null ? 0 : Math.min(LEAF_SEA_LIMITS.maxDt, Math.max(0, (stamp - last) / 1000));
    last = stamp;
    return dt;
  };
}

// 紅葉の道（startAstraMapleDrive / startBlueMapleDrive の戻り値 host）へ落ち葉の海を重ねる。
// 既存の draw が描画直前に呼ぶ built.updateWind を包み、そこで葉を進める。
export function attachMapleLeafSea(host, options = {}) {
  if (!host || !host.scene || !host.built || typeof host.built.updateWind !== 'function') {
    throw new TypeError('紅葉の道の host（scene / built.updateWind）が必要です');
  }
  const field = createLeafSeaField(host.scene, {
    preset: options.preset ?? MAPLE_LEAF_SEA_PRESET,
    road: options.wideRoute ? {...LEAF_SEA_ROADS.maple,length:4400} : 'maple', seed: options.seed,
  });
  const nextDt = makeDeltaClock(options.now);
  const built = host.built;
  const originalUpdateWind = built.updateWind;
  built.updateWind = (time, carT = 0) => {
    originalUpdateWind(time, carT);
    const drive = host.drive;
    field.update(roadDriveMaple(drive), nextDt(), {
      reduced: !!host.reduced,
      hidden: !!host.hidden,
      intersecting: host.intersecting !== false,
    });
    if (field.wantsFrame() && !host.reduced && !host.hidden && host.intersecting !== false && !host.pending) host.draw();
  };
  host.leafSea = field;
  Object.defineProperty(host, 'leafSeaStats', {get: () => field.stats, configurable: true});
  const prevDispose = host.dispose.bind(host);
  host.dispose = () => { field.dispose(); prevDispose(); };
  return field;
}

// 黄金のイチョウ並木（startAstraGinkgoAvenue / startGinkgoAvenue の戻り値 host）へ重ねる。
// 既存の描画は host.renderer.render を 1 回だけ呼ぶので、その直前で葉を進める（同じループ 1 本）。
export function attachGinkgoLeafSea(host, options = {}) {
  if (!host || !host.scene || !host.renderer || typeof host.renderer.render !== 'function') {
    throw new TypeError('イチョウ並木の host（scene / renderer.render）が必要です');
  }
  const field = createLeafSeaField(host.scene, {
    preset: options.preset ?? GINKGO_LEAF_SEA_PRESET, seed: options.seed,
    road: options.wideRoute ? {...LEAF_SEA_ROADS.ginkgo,length:4460,
      groundOffset:(t,u)=>t<=1260?LEAF_SEA_ROADS.ginkgo.groundOffset(t,u):0} : 'ginkgo',
  });
  const nextDt = makeDeltaClock(options.now);
  const renderer = host.renderer;
  const originalRender = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    const loop = host.loop;
    const visible = loop && typeof loop.visible === 'boolean' ? loop.visible : true;
    field.update(roadDriveGinkgo(host.drive), nextDt(), {
      reduced: !!host.reduced, hidden: !visible, intersecting: true,
    });
    originalRender(scene, camera);
    if (field.wantsFrame() && !host.reduced && visible) host.draw();
  };
  host.leafSea = field;
  Object.defineProperty(host, 'leafSeaStats', {get: () => field.stats, configurable: true});
  const prevDispose = host.dispose.bind(host);
  host.dispose = () => { field.dispose(); prevDispose(); };
  return field;
}

export function roadDriveMaple(drive) {
  return {t: Number(drive?.t) || 0, u: Number(drive?.u) || 0, speed: Number(drive?.speed) || 0,
    steer: Number(drive?.steer) || 0, yawRate: Number(drive?.yawRate) || 0};
}

export function roadDriveGinkgo(drive) {
  const R = LEAF_SEA_ROADS.ginkgo;
  const t0 = -R.point(0, 0)[2];   // 世界 z0 = -60 → t のずれ 60
  return {t: (Number(drive?.z) || 0) + t0, u: Number(drive?.x) || 0, speed: Number(drive?.speed) || 0,
    steer: Number(drive?.steer) || 0, yawRate: 0};
}
