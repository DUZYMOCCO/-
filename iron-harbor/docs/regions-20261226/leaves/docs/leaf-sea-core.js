// 非公開・独立試作「紅葉の道・落ち葉の海」の DOM / WebGL / Three.js 非依存コア。
// ここには「海（地面の多色の落ち葉の層の配置）」「踏み跡（走った跡の押された帯）」
// 「舞い上がり（履帯の接地点と速度から生まれる葉の房）」の純粋な規則だけを置く。
// 色や葉形のデータは持たず、呼び出し側が渡す preset（leaf-sea-presets.js）を読む。
// そのため同じ関数・同じ seed のまま、楓（朱の裂片）からイチョウ（金の扇形）へ
// 色と形だけを差し替えて流用できる。ブラウザ・画像・外部通信・保存には触れない。
//
// 道の座標は既存の紅葉の道（scarlet-maple-core.js）の t（m、前方 +）・u（m、右 +）を共有し、
// 黄金のイチョウ並木（ginkgo-avenue-core.js）は +Z 直線の道を同じ t,u へ写して使う。
// 葉は t,u と路面上からの高さ h を持ち、固定 seed の mulberry32 だけで乱数を引く。
import {
  SCARLET_MAPLE_DRIVE, mulberry32, roadCenterY, roadPoint, roadYaw, terrainHeightAt,
  createDriveState, stepDrive, mapleCameraPose,
} from './scarlet-maple-core.js';
import {
  GINKGO_AVENUE, ginkgoGroundHeight, createGinkgoDriveState, stepGinkgoDrive, ginkgoCameraPose,
} from './ginkgo-avenue-core.js';

const ROAD = SCARLET_MAPLE_DRIVE.road;
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = v => clamp(v, 0, 1);
const fract = v => v - Math.floor(v);
const smooth01 = t => {const s = clamp01(t); return s * s * (3 - 2 * s);};
const finite = (v, fallback = 0) => {const n = Number(v); return Number.isFinite(n) ? n : fallback;};

// 2 つの道（楓の曲がる道 / イチョウの直線の並木道）を、同じ t,u の落ち葉の規則へ橋渡しする。
// 純データ + 既存の純関数だけで、描画・DOM・乱数・時刻には触れない。
const GINKGO_ROAD = GINKGO_AVENUE.road;
const GINKGO_T0 = -GINKGO_ROAD.z0;            // 世界 z=-60 を t=0 にする（開始地点 z=0 は t=60）
const GINKGO_FAR_END = GINKGO_T0 + 600;       // 視程（630m）に合わせた遠景の終わり（t=660）
const ROAD_MAPLE = Object.freeze({
  id: 'maple', seed: SCARLET_MAPLE_DRIVE.seed,
  halfWidth: ROAD.halfWidth, length: ROAD.length, start: ROAD.start, maxSpeed: SCARLET_MAPLE_DRIVE.drive.maxSpeed,
  nearStart: ROAD.start - 10, nearSpan: 58, farStart: ROAD.start - 10 + 58, farEnd: ROAD.length,
  point: (t, u) => roadPoint(t, u),
  baseY: t => roadCenterY(t) + 0.045,
  groundOffset: (t, u) => (Math.abs(u) <= ROAD.halfWidth ? 0 : terrainHeightAt(t, u) + 0.050 - (roadCenterY(t) + 0.045)),
  yaw: t => roadYaw(t),
  createDrive: () => createDriveState(),
  stepDrive: (state, input, dt) => stepDrive(state, input, dt),
  toLeaf: d => ({t: d.t, u: d.u, speed: d.speed, steer: d.steer, yawRate: finite(d.yawRate, 0)}),
  cameraPose: (drive, aspect) => mapleCameraPose(drive, aspect),
});
const ROAD_GINKGO = Object.freeze({
  id: 'ginkgo', seed: GINKGO_AVENUE.seed,
  halfWidth: GINKGO_ROAD.halfWidth, length: GINKGO_ROAD.z1 - GINKGO_ROAD.z0, start: GINKGO_T0,
  maxSpeed: GINKGO_AVENUE.drive.maxSpeed,
  nearStart: GINKGO_T0 - 10, nearSpan: 58, farStart: GINKGO_T0 - 10 + 58, farEnd: GINKGO_FAR_END,
  point: (t, u) => [u, GINKGO_ROAD.top, t - GINKGO_T0],
  baseY: () => GINKGO_ROAD.top + 0.045,
  groundOffset: (t, u) => (Math.abs(u) <= GINKGO_ROAD.halfWidth ? 0
    : ginkgoGroundHeight(u, t - GINKGO_T0) + 0.050 - (GINKGO_ROAD.top + 0.045)),
  yaw: () => 0,
  createDrive: () => createGinkgoDriveState(),
  stepDrive: (state, input, dt) => stepGinkgoDrive(state, input, dt),
  toLeaf: d => ({t: d.z + GINKGO_T0, u: d.x, speed: d.speed, steer: d.steer, yawRate: 0}),
  cameraPose: (drive, aspect) => ginkgoCameraPose(drive, aspect),
});
export const LEAF_SEA_ROADS = Object.freeze({maple: ROAD_MAPLE, ginkgo: ROAD_GINKGO});
export function leafSeaRoad(key = 'maple') {
  const road = (key && typeof key === 'object') ? key : LEAF_SEA_ROADS[String(key || 'maple')];
  if (!road || typeof road.point !== 'function' || typeof road.groundOffset !== 'function') {
    throw new Error(`未知の落ち葉の道です: ${key}`);
  }
  return road;
}

// 海（遠景・中景）と近景の範囲（楓の道の既定値）。イチョウは道ごとの nearStart..farEnd を使う。
export const LEAF_SEA_ZONES = Object.freeze({
  nearStart: ROAD.start - 10,   // 2 m
  nearSpan: 58,                 // 2..60 m
  farStart: ROAD.start - 10 + 58, // 60 m
  farEnd: ROAD.length,          // 244 m
});

// 生成・描画の上限。すべて固定値で、実行時の入力や時間では増えない。
export const LEAF_SEA_LIMITS = Object.freeze({
  seaPackInstances: 440,        // 遠景・中景の葉群（葉 5 枚の株）
  nearPackInstances: 760,       // 近景の平らな小葉の株（葉 9 枚）
  farLeafCount: 5,
  nearLeafCount: 9,
  wakePool: 64,                 // 舞い上がる葉の同時保持数（プール）
  wakeMaxAirborne: 16,          // 同時に空中にある葉の上限（煙幕にしない）
  burstMax: 5,                  // 1 房の最大枚数（短い房）
  burstIntervalMin: 0.16,       // 高速度の房の間隔（秒）
  burstIntervalMax: 0.30,       // 低速度の房の間隔（秒）
  spawnPerSecondMax: 32,        // 1 秒あたりの生成上限（5 枚 / 0.16 秒 = 31.25）
  maxBurstsPerStep: 3,
  minSpeed: 0.9,                // これ未満（m/s）は停止扱いで生成しない
  spinSpeedLimit: 1.6,          // スピン判定：速度が小さく
  spinYawRate: 0.35,            // 旋回角速度が大きいときは生成しない（rad/s）
  trackOffset: 1.32,            // 左右の履帯の接地点（既存のわだち ±1.32m と同じ）
  rearOffset: 1.0,              // 車体中心からの後方 1.0..1.6m
  rearSpan: 0.6,
  sideJitter: 0.12,
  wakeMaxHeight: 1.35,          // 路面からこの高さを超えない（車の輪郭を隠さない）
  gravity: 5.2,
  airDrag: 1.15,
  settleMin: 0.22, settleSpan: 0.22, // 着地後に平らへ戻る時間
  fadeTime: 0.75,               // 沈んで消える時間
  sinkDepth: 0.09,              // 停止後、葉が沈む深さ（m）
  trailMax: 96,                 // 踏み跡の最大スタンプ数（左右 48 組）
  trailSpacing: 0.65,           // 何 m 走るごとに 1 組押すか
  trailMinSpeed: 0.35,
  maxDt: 0.05,
  spawnLogMax: 128,
  burstLogMax: 128,
  caps: Object.freeze({
    leafSeaDraws: 4,
    leafSeaInstances: 1400,
    leafSeaTriangles: 145000,
    sceneDraws: 20,
    sceneInstances: 3200,
    sceneTriangles: 290000,
  }),
});

// ---- preset の検査（色と形のデータだけを要求し、描画の知識は持たない）----------------------
export function validateLeafSeaPreset(preset) {
  if (!preset || typeof preset !== 'object') throw new TypeError('落ち葉プリセットが必要です');
  if (typeof preset.id !== 'string' || !preset.id) throw new TypeError('preset.id が必要です');
  const c = preset.colors;
  if (!c || !Array.isArray(c.tones) || c.tones.length < 4) throw new TypeError('preset.colors.tones は 4 色以上');
  if (!Array.isArray(c.wake) || c.wake.length < 1) throw new TypeError('preset.colors.wake が必要です');
  if (!Number.isFinite(Number(c.trail))) throw new TypeError('preset.colors.trail が必要です');
  if (Array.isArray(c.toneWeights)) {
    if (c.toneWeights.length !== c.tones.length) throw new TypeError('toneWeights は tones と同じ長さ');
    const sum = c.toneWeights.reduce((s, w) => s + Number(w), 0);
    if (!(sum > 0.99 && sum < 1.01)) throw new TypeError('toneWeights の合計は 1');
  }
  const leaf = preset.leaf;
  if (!leaf || !Array.isArray(leaf.outline) || leaf.outline.length < 6) throw new TypeError('preset.leaf.outline が必要です');
  if (!Array.isArray(leaf.anchor) || leaf.anchor.length !== 2) throw new TypeError('preset.leaf.anchor が必要です');
  if (!leaf.stem || !Number.isFinite(Number(leaf.stem.y0)) || !Number.isFinite(Number(leaf.stem.y1))) {
    throw new TypeError('preset.leaf.stem が必要です');
  }
  return true;
}

// 重み付きで色番号を 1 つ選ぶ。乱数の消費は重みの有無に関わらず 1 回だけ。
function pickTone(rng, preset) {
  const n = preset.colors.tones.length;
  const weights = preset.colors.toneWeights;
  const r = rng();
  if (!Array.isArray(weights)) return Math.min(n - 1, Math.floor(r * n));
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += Number(weights[i]) || 0;
    if (r < acc) return i;
  }
  return n - 1;
}

// ---- 海：地面に乗る多色の落ち葉の層（固定 seed・格子にしない）----------------------------
// 遠景・中景は 60..244m の道と両脇を 5 枚の葉の株で覆い、近景は 2..60m を 9 枚の小葉の
// 株で覆う。t は層ごとに等間隔の区画内で乱数ジッター、u は道と両脇へ重み付きで散らす。
// 同じ層の株が同じ (t,u) に並ぶことはなく、手前の大模様（格子・縞・同色の帯）を作らない。
export function buildLeafSeaLayout(preset, seed = ROAD_MAPLE.seed, road = 'maple') {
  validateLeafSeaPreset(preset);
  const R = leafSeaRoad(road);
  const L = LEAF_SEA_LIMITS;
  const sd = (Number(seed) >>> 0) || 0;
  const farRng = mulberry32((sd ^ 0x5EA1F0A1) >>> 0);
  const nearRng = mulberry32((sd ^ 0x0EAF11B2) >>> 0);
  const far = [];
  for (let i = 0; i < L.seaPackInstances; i++) {
    // 区画で全体を均等に保ちつつ、区画内は乱数でずらす（規則正しい列にしない）。
    const t = clamp(R.farStart + ((i + farRng()) / L.seaPackInstances) * (R.farEnd - R.farStart), 1, R.length - 1);
    const onRoad = farRng() < 0.58;
    let u;
    if (onRoad) {
      u = (farRng() * 2 - 1) * (R.halfWidth + 1.6);
    } else {
      const side = farRng() < 0.5 ? -1 : 1;
      u = side * (R.halfWidth + 1.6 + Math.pow(farRng(), 1.35) * 26);
    }
    const scale = 1.80 + farRng() * 1.50;      // 1.80..3.30（遠い葉群ほど大きく読める）
    const stretch = 0.84 + farRng() * 0.32;    // 縦横比のばらつき
    const yaw = farRng() * TAU;
    const tiltX = (farRng() * 2 - 1) * 0.045;
    const tiltZ = (farRng() * 2 - 1) * 0.045;
    const tone = pickTone(farRng, preset);
    const tint = 0.78 + farRng() * 0.22;
    far.push({id: i, layer: 'far', t, u, scale, stretch, yaw, tiltX, tiltZ, tone, tint});
  }
  const near = [];
  for (let i = 0; i < L.nearPackInstances; i++) {
    const t = clamp(R.nearStart + ((i + nearRng()) / L.nearPackInstances) * R.nearSpan, 0.5, R.length - 0.5);
    const inner = nearRng() < 0.70;
    let u;
    if (inner) u = (nearRng() * 2 - 1) * (R.halfWidth + 0.4);
    else {
      const side = nearRng() < 0.5 ? -1 : 1;
      u = side * (R.halfWidth + 0.4 + Math.pow(nearRng(), 1.5) * 3.4);
    }
    const scale = 0.62 + nearRng() * 0.33;     // 0.62..0.95（小葉の株）
    const stretch = 0.90 + nearRng() * 0.20;
    const yaw = nearRng() * TAU;
    const tiltX = (nearRng() * 2 - 1) * 0.030;
    const tiltZ = (nearRng() * 2 - 1) * 0.030;
    const tone = pickTone(nearRng, preset);
    const tint = 0.82 + nearRng() * 0.18;
    near.push({id: far.length + i, layer: 'near', t, u, scale, stretch, yaw, tiltX, tiltZ, tone, tint});
  }
  return {seed: sd, presetId: preset.id, roadId: R.id, far: Object.freeze(far), near: Object.freeze(near), total: far.length + near.length};
}

// ---- 舞い上がり・踏み跡の状態 ---------------------------------------------------------------
function makeLeaf(id) {
  return {
    id, active: false, phase: 'idle', t: 0, u: 0, h: 0, landH: 0,
    vT: 0, vU: 0, vY: 0, age: 0, airTime: 1, yaw: 0, yawV: 0, tilt: 0, tiltV: 0,
    flip: 0, flipTotal: Math.PI, size: 0.16, tone: 0, side: 1,
    settleLeft: 0, settleTime: 0.3, fadeLeft: 0, rnd: 0,
  };
}

export function createLeafSeaState(preset, options = {}) {
  validateLeafSeaPreset(preset);
  const road = leafSeaRoad(options.road ?? 'maple');
  const seed = Number.isFinite(Number(options.seed)) ? (Number(options.seed) >>> 0) : (road.seed >>> 0);
  const leaves = [];
  for (let i = 0; i < LEAF_SEA_LIMITS.wakePool; i++) leaves.push(makeLeaf(i));
  return {
    preset, presetId: preset.id, seed, road, roadId: road.id,
    rng: mulberry32((seed ^ 0x1EAF5EA5) >>> 0),
    time: 0, leaves, poolCursor: 0, nextSide: 1,
    trail: [], trailAccum: 0, trailTotal: 0, trailChanged: false,
    accumulator: 0, bursts: 0, born: 0, settled: 0, sunken: 0,
    lastBurstStrength: 0, lastBurstCount: 0, lastSpeedK: 0,
    rateStart: 0, rateCount: 0,
    spawnLog: [], burstLog: [],
    flags: {reduced: false, hidden: false, intersecting: true},
    frozen: false,
    lastBurst: null,
  };
}

function phaseCounts(state) {
  let air = 0, settle = 0, fade = 0;
  for (const leaf of state.leaves) {
    if (!leaf.active) continue;
    if (leaf.phase === 'air') air++;
    else if (leaf.phase === 'settle') settle++;
    else if (leaf.phase === 'fade') fade++;
  }
  return {air, settle, fade, active: air + settle + fade};
}

// 路面基準の地面の高さ（h は roadBaseY からの差）。道の外は地形の高さに合わせる。
function groundOffsetAt(state, t, u) {return state.road.groundOffset(t, u);}

function acquireLeaf(state) {
  const pool = state.leaves;
  for (let k = 0; k < pool.length; k++) {
    const i = (state.poolCursor + k) % pool.length;
    if (!pool[i].active) {state.poolCursor = (i + 1) % pool.length; return pool[i];}
  }
  // 空きが無ければ、沈みかけ（fade）→ 着地直後（settle）の順で古いものを再利用する。
  let best = null;
  for (const leaf of pool) {
    if (leaf.phase === 'fade' && (!best || leaf.fadeLeft < best.fadeLeft)) best = leaf;
  }
  if (!best) for (const leaf of pool) {
    if (leaf.phase === 'settle' && (!best || leaf.settleLeft < best.settleLeft)) best = leaf;
  }
  return best; // 空中の葉は追い出さない（同時空中数は wakeMaxAirborne で別に制限）
}

function trimLog(list, max) {
  while (list.length > max) list.shift();
}

// 履帯の接地点から短い房を 1 つ出す。房の枚数と強さは速度に比例する。
// 戻り値は実際に出した枚数。空中上限・プール上限・毎秒上限に達したら出さない。
function emitBurst(state, drive, speedK, dir, absSpeed) {
  const L = LEAF_SEA_LIMITS, preset = state.preset, rng = state.rng;
  const counts = phaseCounts(state);
  if (counts.air >= L.wakeMaxAirborne) return 0;
  const want = clamp(Math.round(1 + speedK * (L.burstMax - 1)), 1, L.burstMax);
  // 毎秒上限（固定 1 秒窓）。窓を越えたら数え直す。
  if (state.time - state.rateStart >= 1) {state.rateStart = state.time; state.rateCount = 0;}
  const room = Math.max(0, L.spawnPerSecondMax - state.rateCount);
  const allowed = Math.min(want, L.wakeMaxAirborne - counts.air, room);
  if (allowed <= 0) return 0;
  const strength = 0.45 + 0.75 * speedK;      // 速度で短い房の強弱（低 0.45 → 高 1.20）
  const tones = preset.colors.wake;
  let made = 0;
  let t0 = 0, u0 = 0, side = state.nextSide;
  for (let k = 0; k < allowed; k++) {
    const leaf = acquireLeaf(state);
    if (!leaf) break;
    // 袖の左右：n>=2 のときは最初の 2 枚で両側を必ず踏む。1 枚なら房ごとに左右を交互。
    side = k === 0 ? state.nextSide : (k === 1 ? -state.nextSide : (k % 2 === 0 ? state.nextSide : -state.nextSide));
    const back = L.rearOffset + rng() * L.rearSpan;
    t0 = clamp(drive.t - dir * back, 0.5, state.road.length - 0.5);
    u0 = clamp(drive.u + side * L.trackOffset + (rng() * 2 - 1) * L.sideJitter, -state.road.halfWidth + 0.15, state.road.halfWidth - 0.15);
    const carry = 0.55 + rng() * 0.35;
    const outV = (0.45 + rng() * 0.95) * (0.55 + 0.55 * speedK);
    const upV = (1.35 + rng() * 0.95) * (0.50 + 0.62 * speedK);
    const size = 0.13 + rng() * 0.10 + speedK * 0.03;
    const tone = Math.min(tones.length - 1, Math.floor(rng() * tones.length));
    const flipTotal = Math.PI * (1.06 + rng() * 0.34);
    const yaw0 = rng() * TAU;
    const yawV = (rng() * 2 - 1) * 1.6;
    const tilt0 = (rng() * 2 - 1) * 0.25;
    const tiltV = (rng() * 2 - 1) * 1.5;
    const settleTime = L.settleMin + rng() * L.settleSpan;
    const rnd = rng();
    const airTime = Math.max(0.28, (2 * upV / L.gravity) * 1.08);
    leaf.active = true; leaf.phase = 'air';
    leaf.t = t0; leaf.u = u0; leaf.h = 0.02; leaf.landH = 0;
    leaf.vT = drive.speed * carry; leaf.vU = side * outV; leaf.vY = upV;
    leaf.age = 0; leaf.airTime = airTime; leaf.yaw = yaw0; leaf.yawV = yawV;
    leaf.tilt = tilt0; leaf.tiltV = tiltV; leaf.flip = 0; leaf.flipTotal = flipTotal;
    leaf.size = size; leaf.tone = tone; leaf.side = side;
    leaf.settleLeft = 0; leaf.settleTime = settleTime; leaf.fadeLeft = 0; leaf.rnd = rnd;
    state.born++; made++;
    state.spawnLog.push({
      at: state.time, driveT: drive.t, driveU: drive.u, driveSpeed: absSpeed, t: t0, u: u0,
      side, offsetU: u0 - drive.u, behind: drive.t - t0, speedK, strength, tone, size,
    });
    trimLog(state.spawnLog, L.spawnLogMax);
  }
  if (made > 0) {
    state.nextSide = -state.nextSide;
    state.rateCount += made;
    state.bursts++;
    state.lastBurstCount = made;
    state.lastBurstStrength = strength;
    state.lastBurst = {burst: state.bursts, time: state.time, speed: absSpeed, speedK, count: made, strength};
    state.burstLog.push(state.lastBurst);
    trimLog(state.burstLog, L.burstLogMax);
  }
  return made;
}

function addTrailStamp(state, drive) {
  const L = LEAF_SEA_LIMITS;
  const t = clamp(drive.t, 0.5, state.road.length - 0.5);
  const yaw = state.road.yaw(t);
  for (const side of [-1, 1]) {
    const u = clamp(drive.u + side * L.trackOffset, -state.road.halfWidth + 0.3, state.road.halfWidth - 0.3);
    state.trail.push({t, u, side, yaw, seq: state.trailTotal});
    state.trailTotal++;
  }
  while (state.trail.length > L.trailMax) state.trail.shift();
  state.trailChanged = true;
}

function advanceLeaf(leaf, dt, state) {
  const L = LEAF_SEA_LIMITS;
  leaf.age += dt;
  if (leaf.phase === 'air') {
    const drag = Math.exp(-L.airDrag * dt);
    leaf.vT *= drag; leaf.vU *= drag;
    leaf.vY += -L.gravity * dt;
    leaf.vY *= Math.exp(-L.airDrag * 0.35 * dt);
    leaf.t = clamp(leaf.t + leaf.vT * dt, 0, state.road.length);
    leaf.u = clamp(leaf.u + leaf.vU * dt, -state.road.halfWidth - 12, state.road.halfWidth + 12);
    leaf.h += leaf.vY * dt;
    if (leaf.h > L.wakeMaxHeight) {leaf.h = L.wakeMaxHeight; if (leaf.vY > 0) leaf.vY = 0;}
    const progress = clamp01(leaf.age / Math.max(0.2, leaf.airTime * 0.82));
    leaf.flip = leaf.flipTotal * smooth01(progress);
    leaf.yaw += leaf.yawV * dt;
    leaf.tilt = clamp(leaf.tilt + leaf.tiltV * dt, -0.6, 0.6);
    leaf.tiltV *= drag;
    const g = groundOffsetAt(state, leaf.t, leaf.u);
    if (leaf.h <= g && leaf.vY < 0) {
      leaf.h = g; leaf.landH = g; leaf.phase = 'settle';
      leaf.settleLeft = leaf.settleTime; leaf.vT = 0; leaf.vU = 0; leaf.vY = 0;
    }
  } else if (leaf.phase === 'settle') {
    const k = Math.min(1, dt * 9);
    leaf.flip += (Math.PI - leaf.flip) * k;
    leaf.tilt += (0 - leaf.tilt) * k;
    leaf.h = leaf.landH;
    leaf.settleLeft -= dt;
    if (leaf.settleLeft <= 0) {leaf.phase = 'fade'; leaf.fadeLeft = L.fadeTime;}
  } else if (leaf.phase === 'fade') {
    leaf.fadeLeft -= dt;
    const k = clamp01(leaf.fadeLeft / L.fadeTime);
    leaf.h = leaf.landH - L.sinkDepth * (1 - k); // 停止後は静かに沈む
    if (leaf.fadeLeft <= 0) {
      leaf.active = false; leaf.phase = 'idle'; leaf.h = 0; leaf.flip = 0; leaf.tilt = 0;
      leaf.vT = 0; leaf.vU = 0; leaf.vY = 0; leaf.age = 0;
      return true; // 沈み切ってプールへ戻った
    }
  }
  return false;
}

function settleAllImmediately(state) {
  for (const leaf of state.leaves) {
    if (!leaf.active) continue;
    leaf.active = false; leaf.phase = 'idle'; leaf.h = 0; leaf.flip = 0; leaf.tilt = 0;
    leaf.vT = 0; leaf.vU = 0; leaf.vY = 0; leaf.age = 0;
  }
  state.accumulator = 0;
  state.rateCount = 0;
}

function buildStats(state, extra = {}) {
  const c = phaseCounts(state);
  return {
    time: state.time, presetId: state.presetId, roadId: state.roadId ?? null, seed: state.seed,
    airborne: c.air, settling: c.settle, fading: c.fade, active: c.active,
    trail: state.trail.length, trailTotal: state.trailTotal, trailChanged: state.trailChanged,
    born: state.born, settled: state.settled, sunken: state.sunken,
    bursts: state.bursts, lastBurstCount: state.lastBurstCount, lastBurstStrength: state.lastBurstStrength,
    speedK: state.lastSpeedK, accumulator: state.accumulator,
    frozen: state.frozen, advanced: finite(extra.advanced, 0),
    reduced: !!extra.reduced, hidden: !!extra.hidden, emitted: finite(extra.emitted, 0),
  };
}

// 1 フレーム分。state を進め、統計を返す。DOM もタイマーも使わない。
// flags: {reduced: 動きを減らす, hidden: 非表示, intersecting: false なら画面外}
// - reduced: 新しく出さず、空中・着地中の葉を即座に片付けて静止（海の配置はそのまま）。
// - hidden / intersecting=false: 時計も葉も一切進めない（再表示で続きから）。
export function stepLeafSea(state, drive, dt = 0, flags = {}) {
  const L = LEAF_SEA_LIMITS;
  const reduced = !!flags.reduced;
  const hidden = !!flags.hidden || flags.intersecting === false;
  state.flags = {reduced, hidden, intersecting: flags.intersecting !== false};
  if (reduced) {
    settleAllImmediately(state);
    state.frozen = true;
    const stats = buildStats(state, {advanced: 0, reduced: true, hidden, emitted: 0});
    state.trailChanged = false;
    return stats;
  }
  if (hidden) {
    state.frozen = true;
    const stats = buildStats(state, {advanced: 0, reduced: false, hidden: true, emitted: 0});
    state.trailChanged = false;
    return stats;
  }
  state.frozen = false;
  state.trailChanged = false;
  const step = clamp(finite(dt, 0), 0, L.maxDt);
  if (!(step > 0)) return buildStats(state, {advanced: 0});

  const hasDrive = drive && Number.isFinite(Number(drive.t)) && Number.isFinite(Number(drive.u));
  const speed = hasDrive ? finite(drive.speed, 0) : 0;
  const absSpeed = Math.abs(speed);
  const yawRate = Math.abs(finite(drive?.yawRate, 0));
  const spinning = absSpeed < L.spinSpeedLimit && yawRate > L.spinYawRate;
  const speedK = clamp01((absSpeed - L.minSpeed) / (state.road.maxSpeed - L.minSpeed));
  state.lastSpeedK = speedK;

  state.time += step;

  // 1) 舞い上がり：速度があり、スピンでも停止でもないときだけ、短い房を出す。
  let emitted = 0;
  const canEmit = hasDrive && !spinning && absSpeed >= L.minSpeed;
  if (canEmit) {
    const interval = L.burstIntervalMax - (L.burstIntervalMax - L.burstIntervalMin) * speedK;
    state.accumulator += step;
    let guard = 0;
    while (state.accumulator >= interval && guard < L.maxBurstsPerStep) {
      const c = phaseCounts(state);
      if (c.air >= L.wakeMaxAirborne) {state.accumulator = Math.min(state.accumulator, interval); break;}
      state.accumulator -= interval;
      emitted += emitBurst(state, drive, speedK, Math.sign(speed) || 1, absSpeed);
      guard++;
    }
    if (state.accumulator > interval * 2) state.accumulator = interval * 2;
  } else {
    state.accumulator = 0; // 停止・スピン中は溜め込まない（再発進でまとめて増やさない）
  }

  // 2) 踏み跡：走った距離に比例して左右の帯を押す。停止・スピン中は増えない。
  const moved = absSpeed * step;
  if (hasDrive && !spinning && absSpeed >= L.trailMinSpeed) {
    state.trailAccum += moved;
    if (state.trailAccum >= L.trailSpacing) {
      state.trailAccum -= L.trailSpacing;
      addTrailStamp(state, drive);
    }
  } else if (absSpeed < L.trailMinSpeed) {
    state.trailAccum = Math.min(state.trailAccum, L.trailSpacing);
  }

  // 3) 葉の運動：空中 → 着地（平ら・裏返し）→ 沈んでプールへ戻る。
  for (const leaf of state.leaves) {
    if (!leaf.active) continue;
    const before = leaf.phase;
    const sank = advanceLeaf(leaf, step, state);
    if (before === 'air' && leaf.active && leaf.phase === 'settle') state.settled++;
    if (sank) state.sunken++;
  }

  const stats = buildStats(state, {advanced: step, emitted});
  state.trailChanged = false;
  return stats;
}

// 決定論の照合用：色や葉形ではなく、葉の運動（位置・速度・姿勢）と踏み跡だけを混ぜる。
// 同じ seed・同じ走行なら、楓でもイチョウでも同じ値になる。
export function leafSeaDigest(state) {
  let h = 2166136261 >>> 0;
  const mix = v => {
    const s = Math.round(finite(v, 0) * 1e4) | 0;
    h ^= (s >>> 0); h = Math.imul(h, 16777619) >>> 0;
  };
  mix(state.time);
  for (const leaf of state.leaves) {
    mix(leaf.active ? 1 : 0);
    if (!leaf.active) continue;
    mix(leaf.t); mix(leaf.u); mix(leaf.h); mix(leaf.flip); mix(leaf.yaw);
    mix(leaf.vT); mix(leaf.vU); mix(leaf.vY); mix(leaf.size);
    mix(leaf.phase === 'air' ? 1 : leaf.phase === 'settle' ? 2 : 3);
  }
  mix(state.trail.length); mix(state.trailTotal); mix(state.born); mix(state.bursts);
  for (const m of state.trail) {mix(m.t); mix(m.u); mix(m.side);}
  return h.toString(16).padStart(8, '0');
}

export function leafSeaStats(state) {
  const c = phaseCounts(state);
  return {airborne: c.air, settling: c.settle, fading: c.fade, active: c.active, trail: state.trail.length,
    trailTotal: state.trailTotal, born: state.born, settled: state.settled, sunken: state.sunken, bursts: state.bursts};
}

// ---- 固定 seed・同じ画角・開始地点の 停止 → 走行 → 停止 比較 --------------------------------
// 同じ開始状態（createDriveState）と同じ画角（844×390 で fov 56）から、停止→走行→停止を
// 同じ固定ステップで回す。結果は決定論で、楓とイチョウは運動の digest が一致する。
export const LEAF_SEA_COMPARISON = Object.freeze({
  seed: SCARLET_MAPLE_DRIVE.seed,
  ginkgoSeed: GINKGO_AVENUE.seed,
  aspect: 844 / 390,
  hubWidth: 844, hubHeight: 390,
  dt: 1 / 60,
  phases: Object.freeze([
    Object.freeze({key: 'stop-start', label: '停止（開始地点）', duration: 1.5, throttle: 0}),
    Object.freeze({key: 'drive', label: '走行', duration: 4.0, throttle: 1}),
    Object.freeze({key: 'stop-after', label: '停止（走行後）', duration: 4.8, throttle: 0}),
  ]),
});

export function runLeafSeaComparison(preset, options = {}) {
  validateLeafSeaPreset(preset);
  const C = LEAF_SEA_COMPARISON;
  const road = leafSeaRoad(options.road ?? 'maple');
  const defSeed = options.road ? road.seed : C.seed;
  const seed = Number.isFinite(Number(options.seed)) ? (Number(options.seed) >>> 0) : defSeed;
  const aspect = Number.isFinite(Number(options.aspect)) ? Number(options.aspect) : C.aspect;
  const dt = Number.isFinite(Number(options.dt)) ? Number(options.dt) : C.dt;
  const state = createLeafSeaState(preset, {seed, road});
  let drive = road.createDrive();
  const phases = [];
  let totalSpawned = 0;
  const cameraAt = d => {
    const pose = road.cameraPose(d, aspect);
    return {fov: pose.fov, distance: pose.distance, height: pose.height, position: pose.position.slice()};
  };
  for (const ph of C.phases) {
    const driveStart = {...drive};
    const camera = cameraAt(drive);
    const bornFrom = state.born, burstsFrom = state.bursts, trailFrom = state.trailTotal;
    let maxAirborne = 0;
    const steps = Math.round(ph.duration / dt);
    for (let i = 0; i < steps; i++) {
      drive = road.stepDrive(drive, {throttle: ph.throttle, steer: 0}, dt);
      const st = stepLeafSea(state, road.toLeaf(drive), dt, {});
      if (st.airborne > maxAirborne) maxAirborne = st.airborne;
    }
    const spawned = state.born - bornFrom;
    const end = leafSeaStats(state);
    phases.push({
      key: ph.key, label: ph.label, duration: ph.duration, throttle: ph.throttle, steps,
      camera, driveStart, driveEnd: {...drive},
      spawned, maxAirborne, airborneEnd: end.airborne, settlingEnd: end.settling, fadingEnd: end.fading,
      activeEnd: end.active, trailAtStart: trailFrom, trailAtEnd: state.trailTotal,
      trailStamps: state.trail.length, bursts: state.bursts - burstsFrom,
      digest: leafSeaDigest(state),
    });
    totalSpawned += spawned;
  }
  return {
    presetId: preset.id, roadId: road.id, seed, aspect, dt, phases, totalSpawned,
    bursts: state.bursts, finalStats: leafSeaStats(state), finalDigest: leafSeaDigest(state),
    burstLog: state.burstLog.slice(), spawnLog: state.spawnLog.slice(),
    initialCamera: phases[0].camera, sameFov: phases.every(p => p.camera.fov === phases[0].camera.fov),
  };
}
