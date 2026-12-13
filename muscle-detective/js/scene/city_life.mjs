// muscle-detective/js/scene/city_life.mjs
// 夜間追加依頼9: 街の活気＆カオスギミック（走行車両・プロレス用ロープ物理・信号＆ネオン）。
//
// - 東西大通り（車道 z: -1.3..7.7）を巡回するセダン／タクシーと、接触時の
//   吹き飛びベクトル＆ダメージ計算（純関数）。
// - 店先ファイトサークルの南端（z = -1.45）に張られた3本ロープの臨界減衰
//   スプリング（たわみ＋反発速度）の純関数群。
// - 赤・黄・青で自動遷移する交差点信号機と、夜間に温かく点灯する商店街
//   ネオンサインの実描画（createCityLifeVisuals）。
//
// iPhone Safari WebGL 60fps 厳守: 本モジュールのドローコールは 13（予算 <= 14）。
// 車両は InstancedMesh 4 種（塗装／ディテール／車輪／ライト）＋タクシーサイン 1、
// ロープは柱 InstancedMesh 1 ＋ 3本マージ 1、信号は構造 1 ＋ ランプ色別 3、
// ネオンは裏板 1 ＋ チューブ 1。影は生成せず、光源はポイントライト 1 灯のみ。

import { applyWorldV2Painterly, evaluateClockWeights } from '../world_v2/palette.mjs?v=32';

const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrapMod = (v, m) => ((v % m) + m) % m;

// ---------------------------------------------------------------------------
// 走行車両（東西大通り・2車線）
// ---------------------------------------------------------------------------

/** Existing wrap service; east bound includes clearance for the nose before the canal rail. */
export const TRAFFIC_CFG = Object.freeze({
  x0: -34,
  x1: 22.10,
  span: 56.10,
  // z = 1.0 は西行き（-x 方向）、z = 5.4 は東行き（+x 方向）。
  lanes: Object.freeze([
    Object.freeze({ id: 'westbound', z: 1.0, dir: -1, speed: 8.5 }),
    Object.freeze({ id: 'eastbound', z: 5.4, dir: 1, speed: 9.5 }),
  ]),
  carHalfLength: 2.75,
  carHalfWidth: 1.15,
  minFollowDistance: 7.6,
  followRange: 11,
});

/** 車種別の塗装色（タクシーはイエロー、その他はセダン色）。 */
export const VEHICLE_COLORS = Object.freeze({
  taxi: 0xf5b921,
  sedanBlue: 0x2e4f7e,
  sedanRed: 0xa83a2c,
  sedanTeal: 0x2f7a68,
});

const DEFAULT_FLEET = Object.freeze([
  Object.freeze({ id: 'west_sedan_red', kind: 'sedan', laneId: 'westbound', x: 13.0, color: VEHICLE_COLORS.sedanRed }),
  Object.freeze({ id: 'west_taxi', kind: 'taxi', laneId: 'westbound', x: -14.0, color: VEHICLE_COLORS.taxi }),
  Object.freeze({ id: 'east_sedan_blue', kind: 'sedan', laneId: 'eastbound', x: -7.0, color: VEHICLE_COLORS.sedanBlue }),
  Object.freeze({ id: 'east_taxi', kind: 'taxi', laneId: 'eastbound', x: 19.0, color: VEHICLE_COLORS.taxi }),
]);

function makeVehicle(spec, index) {
  const lane = TRAFFIC_CFG.lanes.find((l) => l.id === spec.laneId) || TRAFFIC_CFG.lanes[index % TRAFFIC_CFG.lanes.length];
  const speed = Number.isFinite(spec.speed) && spec.speed > 0 ? spec.speed : lane.speed;
  const x = Number.isFinite(spec.x) ? spec.x : 0;
  return {
    id: spec.id ?? `vehicle_${index}`,
    kind: spec.kind === 'taxi' ? 'taxi' : 'sedan',
    laneId: lane.id,
    z: lane.z,
    dir: lane.dir,
    x: TRAFFIC_CFG.x0 + wrapMod(x - TRAFFIC_CFG.x0, TRAFFIC_CFG.span),
    speed,
    speedNow: speed,
    color: Number.isFinite(spec.color) ? spec.color : (spec.kind === 'taxi' ? VEHICLE_COLORS.taxi : VEHICLE_COLORS.sedanBlue),
    wheelAngle: 0,
    distance: 0,
  };
}

/**
 * 交通状態を作る純粋な初期化。opts.vehicles を渡すとその編成で作る
 * （テスト用の合成交通）。返り値 { vehicles, time }。
 */
export function createTrafficState(opts = {}) {
  const specs = Array.isArray(opts.vehicles) && opts.vehicles.length ? opts.vehicles : DEFAULT_FLEET;
  return {
    vehicles: specs.map((s, i) => makeVehicle(s, i)),
    time: 0,
  };
}

/** 同一レーンで先行する車両までのループ距離（前方方向のみ）。 */
function leaderGap(vehicles, v) {
  let best = Infinity;
  for (const other of vehicles) {
    if (other === v || other.laneId !== v.laneId) continue;
    const gap = v.dir > 0
      ? wrapMod(other.x - v.x, TRAFFIC_CFG.span)
      : wrapMod(v.x - other.x, TRAFFIC_CFG.span);
    if (gap > 0.001 && gap < best) best = gap;
  }
  return best;
}

/**
 * 交通を dt 秒進める（破壊的更新して state を返す）。
 * 両端でラップアラウンドするループ走行とし、同一レーンの先行車に
 * 近付きすぎたら速度を絞って重なりを防ぐ（追随）。
 */
export function stepTraffic(state, dt) {
  if (!state || !Array.isArray(state.vehicles)) return state;
  const total = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 2) : 0;
  if (total === 0) {
    for (const v of state.vehicles) v.speedNow = v.speed;
    return state;
  }
  let remaining = total;
  while (remaining > 0) {
    const h = Math.min(0.05, remaining);
    remaining -= h;
    for (const v of state.vehicles) {
      let s = v.speed;
      const gap = leaderGap(state.vehicles, v);
      if (gap < TRAFFIC_CFG.followRange) {
        const f = clamp01((gap - TRAFFIC_CFG.minFollowDistance) / (TRAFFIC_CFG.followRange - TRAFFIC_CFG.minFollowDistance));
        s = Math.min(s, v.speed * f);
      }
      v.speedNow = s;
      const dx = v.dir * s * h;
      v.x = TRAFFIC_CFG.x0 + wrapMod(v.x + dx - TRAFFIC_CFG.x0, TRAFFIC_CFG.span);
      v.distance = (v.distance || 0) + Math.abs(dx);
      v.wheelAngle = (v.wheelAngle || 0) - Math.abs(dx) / 0.36;
    }
  }
  state.time = (state.time || 0) + total;
  return state;
}

/**
 * 接触時の吹き飛びベクトルとダメージ（純関数）。
 * 車の進行方向へ弾き飛ばしつつ、キャラがいた側（中心からの相対 z）へ
 * 横にも放り出す。y は跳ね上がり速度。
 */
export function vehicleKnockback(vehicle, dz = 0) {
  const speed = Number.isFinite(vehicle?.speed) ? Math.max(0, vehicle.speed) : 0;
  const dir = vehicle?.dir === -1 ? -1 : 1;
  const side = dz === 0 ? 1 : Math.sign(dz);
  const damage = Math.round(10 + speed * 2);
  return {
    x: dir * (speed * 1.1 + 5),
    y: 7 + speed * 0.25,
    z: side * (5 + speed * 0.35),
    damage,
    spin: dir * (8 + speed * 0.2),
  };
}

/**
 * キャラ位置 {x, z, y?, radius?} と各車両の AABB が重なればヒットを返す。
 * キャラの足元 y が 1.05m より高ければ（ジャンプで屋根を越えていれば）当たらない。
 * 複数台と重なる場合は中心に最も近い1台を選ぶ。ヒットなしは null。
 */
export function checkVehicleHit(state, pos, opts = {}) {
  if (!state || !Array.isArray(state.vehicles) || !pos) return null;
  const px = Number(pos.x);
  const pz = Number(pos.z);
  if (!Number.isFinite(px) || !Number.isFinite(pz)) return null;
  const py = Number.isFinite(pos.y) ? pos.y : 0;
  if (py > 1.05) return null;
  const radius = Number.isFinite(pos.radius) ? pos.radius : (Number.isFinite(opts.radius) ? opts.radius : 0.45);
  let best = null;
  let bestScore = Infinity;
  for (const v of state.vehicles) {
    const dx = px - v.x;
    const dz = pz - v.z;
    const overlapX = Math.abs(dx) < TRAFFIC_CFG.carHalfLength + radius;
    const overlapZ = Math.abs(dz) < TRAFFIC_CFG.carHalfWidth + radius;
    if (!overlapX || !overlapZ) continue;
    const score = Math.abs(dx) / TRAFFIC_CFG.carHalfLength + Math.abs(dz) / TRAFFIC_CFG.carHalfWidth;
    if (score < bestScore) {
      bestScore = score;
      const kb = vehicleKnockback(v, dz);
      best = {
        vehicleId: v.id,
        kind: v.kind,
        laneId: v.laneId,
        dir: v.dir,
        impactSpeed: v.speed,
        knockback: { x: kb.x, y: kb.y, z: kb.z },
        velocity: { x: kb.x, y: kb.y, z: kb.z },
        damage: kb.damage,
        spin: kb.spin,
      };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// プロレス用ロープ（臨界減衰スプリング）
// ---------------------------------------------------------------------------

export const ROPE_CFG = Object.freeze({
  // ファイトサークル前（x: -1.8..6.2, z = -1.45）に張る3本ロープ。
  x0: -1.8,
  x1: 6.2,
  z: -1.45,
  length: 8.0,
  groundY: 0.16,
  heights: Object.freeze([0.96, 1.31, 1.66]),
  postHeight: 1.85,
  spring: Object.freeze({
    stiffness: 90,
    mass: 1,
    dampingRatio: 1.0, // 臨界減衰（オーバーシュートなしで最速に復帰）
    restitution: 0.62,
    maxDeflection: 0.85,
  }),
});

/** 臨界減衰スプリングの状態を作る。damping c = 2 * zeta * sqrt(k * m)。 */
export function createRopeSpring(opts = {}) {
  const k = Number.isFinite(opts.stiffness) && opts.stiffness > 0 ? opts.stiffness : ROPE_CFG.spring.stiffness;
  const m = Number.isFinite(opts.mass) && opts.mass > 0 ? opts.mass : ROPE_CFG.spring.mass;
  const zeta = Number.isFinite(opts.dampingRatio) && opts.dampingRatio >= 0 ? opts.dampingRatio : ROPE_CFG.spring.dampingRatio;
  return {
    ropeIndex: Number.isFinite(opts.ropeIndex) ? opts.ropeIndex : 0,
    displacement: 0,
    velocity: 0,
    stiffness: k,
    mass: m,
    dampingRatio: zeta,
    damping: 2 * zeta * Math.sqrt(k * m),
    maxDeflection: Number.isFinite(opts.maxDeflection) && opts.maxDeflection > 0 ? opts.maxDeflection : ROPE_CFG.spring.maxDeflection,
  };
}

/** スプリングへ速度インパルスを与える（キャラがロープへぶつかった分）。 */
export function applyRopeImpulse(spring, impulseVelocity) {
  if (!spring || !Number.isFinite(impulseVelocity)) return spring;
  spring.velocity += impulseVelocity;
  return spring;
}

/**
 * ロープスプリングを dt 秒積分する（半陰的オイラー、サブステップ制限付き）。
 * 第3引数 impulseVelocity を渡すと積分の前にインパルスを加える。
 * 返り値 { displacement, velocity, settled }。
 */
export function stepRopeBounce(spring, dt, impulseVelocity = 0) {
  if (!spring) return { displacement: 0, velocity: 0, settled: true };
  if (Number.isFinite(impulseVelocity) && impulseVelocity !== 0) applyRopeImpulse(spring, impulseVelocity);
  const total = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1) : 0;
  if (total > 0) {
    const steps = Math.max(1, Math.min(250, Math.ceil(total / 0.004)));
    const h = total / steps;
    const k = spring.stiffness;
    const c = spring.damping;
    const m = spring.mass || 1;
    const maxD = spring.maxDeflection ?? ROPE_CFG.spring.maxDeflection;
    for (let i = 0; i < steps; i++) {
      const a = (-k * spring.displacement - c * spring.velocity) / m;
      spring.velocity += a * h;
      spring.displacement += spring.velocity * h;
      if (spring.displacement > maxD) spring.displacement = maxD;
      else if (spring.displacement < -maxD) spring.displacement = -maxD;
    }
    if (Math.abs(spring.displacement) < 1e-4 && Math.abs(spring.velocity) < 1e-3) {
      spring.displacement = 0;
      spring.velocity = 0;
    }
  }
  return {
    displacement: spring.displacement,
    velocity: spring.velocity,
    settled: spring.displacement === 0 && spring.velocity === 0,
  };
}

/**
 * 座標 (x, z, y) のキャラがどのロープに当たるか（当たらなければ null）。
 * 高さ y に最も近いロープを返し、侵入深さ penetration = radius - |z - ropeZ| を含む。
 * y が非数値なら中央ロープとして扱う。
 */
export function ropeHitAt(x, z, y, radius = 0.45) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const r = Number.isFinite(radius) && radius >= 0 ? radius : 0.45;
  if (x < ROPE_CFG.x0 - r || x > ROPE_CFG.x1 + r) return null;
  const dz = Math.abs(z - ROPE_CFG.z);
  if (dz > r + 0.05) return null;
  const py = Number.isFinite(y) ? y + 0.9 : ROPE_CFG.heights[1]; // 足元＋胴体中心の高さで判定
  let best = 0;
  let bestDist = Infinity;
  ROPE_CFG.heights.forEach((h, i) => {
    const d = Math.abs(py - h);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  return {
    ropeIndex: best,
    height: ROPE_CFG.heights[best],
    penetration: Math.max(0, r - dz),
    displacementZ: (z - ROPE_CFG.z),
  };
}

/**
 * ロープがキャラへ返す反発速度（純関数）。衝突速度の逆向きに
 * restitution 倍を返す（例: +5 m/s でぶつかれば -3.1 m/s で弾かれる）。
 */
export function computeRopeRebound(impactVelocityZ, opts = {}) {
  const v = Number.isFinite(impactVelocityZ) ? impactVelocityZ : 0;
  const restitution = Number.isFinite(opts.restitution) ? opts.restitution : ROPE_CFG.spring.restitution;
  const rebound = -v * restitution;
  return rebound === 0 ? 0 : rebound;
}

// ---------------------------------------------------------------------------
// 信号機サイクル（赤・黄・青）
// ---------------------------------------------------------------------------

export const SIGNAL_CFG = Object.freeze({
  phases: Object.freeze([
    Object.freeze({ phase: 'green', duration: 8 }),
    Object.freeze({ phase: 'amber', duration: 2 }),
    Object.freeze({ phase: 'red', duration: 6 }),
  ]),
  totalDuration: 16,
});

/** 時刻 t の信号フェーズを返す純関数。負数・大数でも周期へ正規化する。 */
export function signalPhaseAt(t) {
  const total = SIGNAL_CFG.totalDuration;
  const cycleTime = wrapMod(Number.isFinite(t) ? t : 0, total);
  let acc = 0;
  for (let i = 0; i < SIGNAL_CFG.phases.length; i++) {
    const p = SIGNAL_CFG.phases[i];
    if (cycleTime < acc + p.duration) {
      return {
        phase: p.phase,
        index: i,
        cycleTime,
        phaseTime: cycleTime - acc,
        remaining: acc + p.duration - cycleTime,
      };
    }
    acc += p.duration;
  }
  // 数値境界のフォールバック（通常到達しない）
  const last = SIGNAL_CFG.phases[SIGNAL_CFG.phases.length - 1];
  return { phase: last.phase, index: SIGNAL_CFG.phases.length - 1, cycleTime, phaseTime: 0, remaining: 0 };
}

export function createSignalState(startTime = 0) {
  return { time: Number.isFinite(startTime) ? startTime : 0 };
}

/** 信号状態を dt 秒進め、現在のフェーズ詳細を返す。 */
export function stepSignal(state, dt) {
  if (!state) return signalPhaseAt(0);
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.time += step;
  return signalPhaseAt(state.time);
}

/**
 * 交差点の東西／南北フェーズ。南北は半周期ずらすため、両方向が同時に
 * 青になることはない（東西=青なら南北=赤、境界では黄が受け渡す）。
 */
export function intersectionPhasesAt(t) {
  const half = SIGNAL_CFG.totalDuration / 2;
  return {
    eastWest: signalPhaseAt(t).phase,
    northSouth: signalPhaseAt((Number.isFinite(t) ? t : 0) + half).phase,
  };
}

// ---------------------------------------------------------------------------
// ネオンサイン配置と輝度（純データ／純関数）
// ---------------------------------------------------------------------------

export const NEON_SIGNS = Object.freeze(
  [
    { id: 'neon_shop_pink', x: -4.5, y: 3.45, z: -5.82, rotY: 0, w: 3.0, h: 0.95, color: 0xff5da2 },
    { id: 'neon_office_amber', x: 1.6, y: 3.55, z: -5.82, rotY: 0, w: 2.4, h: 0.85, color: 0xffa63d },
    { id: 'neon_park_cyan', x: 17.5, y: 3.4, z: -5.82, rotY: 0, w: 2.6, h: 0.9, color: 0x3fd6e8 },
    { id: 'neon_west_violet', x: -11.0, y: 3.5, z: -5.82, rotY: 0, w: 2.2, h: 0.85, color: 0xb47aff },
    { id: 'neon_south_coral', x: -8.0, y: 3.3, z: 11.22, rotY: Math.PI, w: 2.8, h: 0.95, color: 0xff7a5c },
  ].map((s) => Object.freeze(s)),
);

/** 夜間・夕方の重みからネオン輝度目標（0..1）を返す純関数。 */
export function neonGlowTarget(clock = {}) {
  const { night, eveningW } = evaluateClockWeights(clock || {});
  return clamp01(night * 1.15 + eveningW * 0.6);
}

// ---------------------------------------------------------------------------
// 実描画（Three.js 依存）
// ---------------------------------------------------------------------------

function mergeParts(T, parts) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const s = new T.Vector3();
  for (const part of parts) {
    let geo = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    e.set(part.rx || 0, part.ry || 0, part.rz || 0);
    q.setFromEuler(e);
    v.set(part.x || 0, part.y || 0, part.z || 0);
    s.set(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1);
    m.compose(v, q, s);
    geo.applyMatrix4(m);
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const col = new T.Color(part.color ?? 0xffffff);
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (nor) normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      else normals.push(0, 1, 0);
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0, 0);
      colors.push(col.r, col.g, col.b);
    }
    geo.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  out.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  out.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return out;
}

/** 信号ポール配置（2基）。前面（ランプ面）の向き rotY: +X 面 / -X 面。 */
const SIGNAL_POLES = Object.freeze([
  Object.freeze({ id: 'sig_west_far', x: -6.5, y: 0.16, z: 8.35, rotY: Math.PI / 2 }),
  Object.freeze({ id: 'sig_east_far', x: 9.5, y: 0.16, z: -1.85, rotY: -Math.PI / 2 }),
]);

const SIGNAL_LAMP_Y = Object.freeze({ red: 3.95, amber: 3.6, green: 3.25 });

export const CITY_LIFE_DRAW_CALL_BUDGET = 14;
/** 実ドローコール: 車両4＋タクシーサイン1＋ロープ柱1＋ロープ1＋信号(構造1+色3)＋ネオン2。 */
export const CITY_LIFE_DRAW_CALLS = 13;

/**
 * 走行車両・ロープ・信号機・ネオンを生成して parent へ追加する。
 * 戻り値 { group, traffic, ropes, signal, update(dt, clock), applyRopeImpact(i, v), dispose(), drawCalls, drawCallBudget }。
 * update は車両巡回・車輪回転・信号遷移・ロープたわみ・ネオン点灯（clock 連動）を進める。
 */
export function createCityLifeVisuals(T, parent, worldV2Uniforms) {
  if (!T || !parent) return null;
  const group = new T.Group();
  group.name = 'City Life (Traffic, Ropes, Signals, Neon)';
  const disposables = [];
  const track = (d) => { disposables.push(d); return d; };
  const painterly = (mat, tag, rimScale) => {
    if (worldV2Uniforms) applyWorldV2Painterly(mat, worldV2Uniforms, { tag, rimScale: rimScale ?? 0.9 });
    return mat;
  };

  const traffic = createTrafficState();
  const signal = createSignalState(0);
  const ropes = ROPE_CFG.heights.map((_, i) => createRopeSpring({ ropeIndex: i }));

  // --- 共有マテリアル ---------------------------------------------------------
  const matPaint = track(painterly(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.12 }), 'cl-paint', 1.0));
  const matVertex = track(painterly(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }), 'cl-vertex'));
  const matLights = track(new T.MeshBasicMaterial({ vertexColors: true }));
  const matTaxiSign = track(new T.MeshBasicMaterial({ color: 0xffedb5 }));
  const matSignalRed = track(new T.MeshBasicMaterial({ color: 0xff3527 }));
  const matSignalAmber = track(new T.MeshBasicMaterial({ color: 0xffb020 }));
  const matSignalGreen = track(new T.MeshBasicMaterial({ color: 0x2fe06a }));
  const matNeonBack = track(painterly(new T.MeshStandardMaterial({ color: 0x232733, roughness: 0.7, metalness: 0.1 }), 'cl-neonback'));
  const matNeonTube = track(new T.MeshBasicMaterial({ color: 0xffffff }));

  const localMatrix = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) =>
    new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)),
      new T.Vector3(sx, sy, sz),
    );
  const placementMatrix = (x, y, z, ry = 0) => localMatrix(x, y, z, ry);

  function addInstanced(geo, mat, count, { cast = true, receive = true } = {}) {
    const mesh = new T.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  // --- 車両（区画ジオメトリを InstancedMesh 化し、毎フレーム行列を更新） -------
  const paintGeo = track(mergeParts(T, [
    { geo: new T.BoxGeometry(4.9, 0.62, 1.95), y: 0.62 },
    { geo: new T.BoxGeometry(4.55, 0.16, 1.82), x: -0.05, y: 0.99 },
    { geo: new T.BoxGeometry(2.3, 0.55, 1.74), x: -0.25, y: 1.28 },
    { geo: new T.BoxGeometry(1.55, 0.09, 1.66), x: -0.3, y: 1.62 },
    // フード／トランクの緩いスロープ（セダンの側面シルエットを作る）
    { geo: new T.BoxGeometry(1.5, 0.14, 1.8), x: 1.85, y: 0.98, rz: -0.07 },
    { geo: new T.BoxGeometry(1.3, 0.14, 1.8), x: -2.0, y: 0.98, rz: 0.05 },
  ]));
  const detailGeo = track(mergeParts(T, [
    { geo: new T.BoxGeometry(1.7, 0.34, 1.8), x: -0.25, y: 1.32, color: 0x243b4d }, // ガラス帯
    // 前後ウインドウの傾斜ガラス（屋根へなだれる面）
    { geo: new T.BoxGeometry(0.8, 0.08, 1.72), x: 0.88, y: 1.34, rz: -0.69, color: 0x243b4d },
    { geo: new T.BoxGeometry(0.72, 0.08, 1.72), x: -1.28, y: 1.34, rz: 0.9, color: 0x243b4d },
    { geo: new T.BoxGeometry(0.3, 0.24, 2.02), x: 2.58, y: 0.52, color: 0xd7dde6 },
    { geo: new T.BoxGeometry(0.3, 0.24, 2.02), x: -2.58, y: 0.52, color: 0xd7dde6 },
    { geo: new T.BoxGeometry(0.08, 0.3, 1.0), x: 2.46, y: 0.66, color: 0x2b3038 },
    { geo: new T.BoxGeometry(4.2, 0.07, 0.04), y: 0.78, z: 0.99, color: 0xd7dde6 },
    { geo: new T.BoxGeometry(4.2, 0.07, 0.04), y: 0.78, z: -0.99, color: 0xd7dde6 },
    { geo: new T.BoxGeometry(0.07, 0.16, 0.24), x: 1.02, y: 1.18, z: 1.0, color: 0x2b3038 },
    { geo: new T.BoxGeometry(0.07, 0.16, 0.24), x: 1.02, y: 1.18, z: -1.0, color: 0x2b3038 },
    // サイドストライプ帯（タクシーは黄色塗装＋ルーフサインで判別する）
    { geo: new T.BoxGeometry(1.8, 0.14, 0.03), x: -0.2, y: 0.86, z: 0.99, color: 0x1c1f24 },
    { geo: new T.BoxGeometry(1.8, 0.14, 0.03), x: -0.2, y: 0.86, z: -0.99, color: 0x1c1f24 },
  ]));
  const wheelGeo = track(mergeParts(T, [
    { geo: new T.CylinderGeometry(0.36, 0.36, 0.24, 14), rx: Math.PI / 2, color: 0x17181c },
    { geo: new T.CylinderGeometry(0.19, 0.19, 0.27, 12), rx: Math.PI / 2, color: 0xb9c0c9 },
    { geo: new T.CylinderGeometry(0.07, 0.07, 0.29, 8), rx: Math.PI / 2, color: 0x3a4048 },
  ]));
  const lightsGeo = track(mergeParts(T, [
    { geo: new T.BoxGeometry(0.07, 0.17, 0.4), x: 2.47, y: 0.72, z: 0.72, color: 0xffedb8 },
    { geo: new T.BoxGeometry(0.07, 0.17, 0.4), x: 2.47, y: 0.72, z: -0.72, color: 0xffedb8 },
    { geo: new T.BoxGeometry(0.07, 0.15, 0.5), x: -2.47, y: 0.74, z: 0.66, color: 0xff3b30 },
    { geo: new T.BoxGeometry(0.07, 0.15, 0.5), x: -2.47, y: 0.74, z: -0.66, color: 0xff3b30 },
  ]));
  const vehicles = traffic.vehicles;
  const paintMesh = addInstanced(paintGeo, matPaint, vehicles.length);
  vehicles.forEach((v, i) => paintMesh.setColorAt(i, new T.Color(v.color)));
  if (paintMesh.instanceColor) paintMesh.instanceColor.needsUpdate = true;
  const detailMesh = addInstanced(detailGeo, matVertex, vehicles.length);
  const lightsMesh = addInstanced(lightsGeo, matLights, vehicles.length, { cast: false, receive: false });
  const WHEELS_PER_CAR = 4;
  const wheelMesh = addInstanced(wheelGeo, matVertex, vehicles.length * WHEELS_PER_CAR);
  const taxis = vehicles.map((v, i) => (v.kind === 'taxi' ? i : -1)).filter((i) => i >= 0);
  const taxiSignGeo = track(new T.BoxGeometry(0.9, 0.22, 0.3));
  const taxiSignMesh = addInstanced(taxiSignGeo, matTaxiSign, Math.max(1, taxis.length), { cast: false, receive: false });
  taxiSignMesh.count = taxis.length;

  const _m = new T.Matrix4();
  const _qYaw = new T.Quaternion();
  const _qSpin = new T.Quaternion();
  const _qFlip = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
  const _e = new T.Euler();
  const _p = new T.Vector3();
  const _sOne = new T.Vector3(1, 1, 1);
  const _axisZ = new T.Vector3(0, 0, 1);
  let wheelLocal3D = [[1.62, 0.36, 0.95], [1.62, 0.36, -0.95], [-1.62, 0.36, 0.95], [-1.62, 0.36, -0.95]];
  let taxiSignLocal = [-0.2, 1.8, 0];
  let wheelFlipRight = false;
  let hasTaxiSignTex = false;

  function updateVehicleMatrices() {
    vehicles.forEach((v, i) => {
      const yaw = v.dir > 0 ? 0 : Math.PI;
      _e.set(0, yaw, 0);
      _qYaw.setFromEuler(_e);
      _p.set(v.x, 0.04, v.z);
      _m.compose(_p, _qYaw, _sOne);
      paintMesh.setMatrixAt(i, _m);
      detailMesh.setMatrixAt(i, _m);
      lightsMesh.setMatrixAt(i, _m);
      // 車輪: 位置は車のヨーで回したローカル位置、姿勢はヨー×(右輪反転)×転がり
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      wheelLocal3D.forEach(([lx, ly, lz], w) => {
        const flip = wheelFlipRight && lz > 0;
        _qSpin.setFromAxisAngle(_axisZ, flip ? -(v.wheelAngle || 0) : (v.wheelAngle || 0));
        const q = _qYaw.clone();
        if (flip) q.multiply(_qFlip);
        q.multiply(_qSpin);
        _p.set(v.x + lx * c + lz * s, 0.04 + ly, v.z - lx * s + lz * c);
        _m.compose(_p, q, _sOne);
        wheelMesh.setMatrixAt(i * WHEELS_PER_CAR + w, _m);
      });
    });
    taxis.forEach((vi, t) => {
      const v = vehicles[vi];
      const yaw = v.dir > 0 ? 0 : Math.PI;
      _e.set(0, yaw, 0);
      _qYaw.setFromEuler(_e);
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const [sx, sy, sz] = taxiSignLocal;
      _p.set(v.x + sx * c + sz * s, 0.04 + sy, v.z - sx * s + sz * c);
      _m.compose(_p, _qYaw, _sOne);
      taxiSignMesh.setMatrixAt(t, _m);
    });
    paintMesh.instanceMatrix.needsUpdate = true;
    detailMesh.instanceMatrix.needsUpdate = true;
    lightsMesh.instanceMatrix.needsUpdate = true;
    wheelMesh.instanceMatrix.needsUpdate = true;
    taxiSignMesh.instanceMatrix.needsUpdate = true;
  }

  // --- プロレス用ロープ（柱 InstancedMesh ＋ 3本マージのチューブ1本） ----------
  const postParts = [
    { geo: new T.CylinderGeometry(0.055, 0.07, ROPE_CFG.postHeight, 10), y: ROPE_CFG.postHeight / 2, color: 0x3a3f46 },
    { geo: new T.SphereGeometry(0.09, 10, 8), y: ROPE_CFG.postHeight + 0.04, color: 0xc22e24 },
    { geo: new T.BoxGeometry(0.34, 0.1, 0.34), y: 0.05, color: 0x2b3038 },
  ];
  for (const h of ROPE_CFG.heights) {
    postParts.push({ geo: new T.BoxGeometry(0.16, 0.22, 0.1), y: h - ROPE_CFG.groundY, color: 0x8e2f28 });
  }
  const postGeo = track(mergeParts(T, postParts));
  const postMesh = addInstanced(postGeo, matVertex, 2);
  [ROPE_CFG.x0, ROPE_CFG.x1].forEach((px, i) => {
    postMesh.setMatrixAt(i, placementMatrix(px, ROPE_CFG.groundY, ROPE_CFG.z, 0));
  });
  postMesh.instanceMatrix.needsUpdate = true;

  const ropeColors = [0xc22e24, 0xf2efe6, 0x2456a6];
  const ropeTubeParts = ROPE_CFG.heights.map((h, ri) => {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new T.Vector3(
        ROPE_CFG.x0 + ROPE_CFG.length * t,
        h - 0.06 * 4 * t * (1 - t) * 0.25,
        ROPE_CFG.z,
      ));
    }
    return { geo: new T.TubeGeometry(new T.CatmullRomCurve3(pts), 48, 0.035, 6), color: ropeColors[ri] };
  });
  const ropeGeo = track(mergeParts(T, ropeTubeParts));
  const ropeMesh = new T.Mesh(ropeGeo, matVertex);
  ropeMesh.castShadow = true;
  ropeMesh.receiveShadow = true;
  ropeMesh.frustumCulled = false;
  group.add(ropeMesh);
  const ropeBasePos = ropeGeo.attributes.position.array.slice();
  const ropePosAttr = ropeGeo.attributes.position;
  let ropeDirty = true;

  function bendRopes() {
    const disp = ropes.map((r) => r.displacement);
    if (!ropeDirty && disp.every((d) => Math.abs(d) < 1e-5)) return;
    for (let i = 0; i < ropePosAttr.count; i++) {
      const bx = ropeBasePos[i * 3];
      const by = ropeBasePos[i * 3 + 1];
      const bz = ropeBasePos[i * 3 + 2];
      let ri = 0;
      let best = Infinity;
      ROPE_CFG.heights.forEach((h, idx) => {
        const d = Math.abs(by - h);
        if (d < best) { best = d; ri = idx; }
      });
      const t = clamp01((bx - ROPE_CFG.x0) / ROPE_CFG.length);
      const w = Math.sin(Math.PI * t);
      ropePosAttr.setXYZ(i, bx, by - Math.abs(disp[ri]) * 0.18 * w, bz + disp[ri] * w);
    }
    ropePosAttr.needsUpdate = true;
    ropeGeo.computeVertexNormals();
    ropeDirty = disp.some((d) => Math.abs(d) > 1e-5);
  }

  // --- 信号機（構造 InstancedMesh ＋ ランプ色別 InstancedMesh） ----------------
  const iron = 0x22282b;
  const signalStructParts = [
    { geo: new T.CylinderGeometry(0.07, 0.09, 4.4, 10), y: 2.2, color: iron },
    { geo: new T.BoxGeometry(0.34, 0.35, 0.34), y: 0.17, color: iron },
    { geo: new T.BoxGeometry(0.44, 1.18, 0.32), y: 3.6, z: 0.1, color: 0x2c3236 },
  ];
  for (const ly of [SIGNAL_LAMP_Y.red, SIGNAL_LAMP_Y.amber, SIGNAL_LAMP_Y.green]) {
    signalStructParts.push({ geo: new T.BoxGeometry(0.32, 0.04, 0.26), y: ly + 0.17, z: 0.34, color: iron });
  }
  const signalStructGeo = track(mergeParts(T, signalStructParts));
  const signalStructMesh = addInstanced(signalStructGeo, matVertex, SIGNAL_POLES.length);
  SIGNAL_POLES.forEach((p, i) => {
    signalStructMesh.setMatrixAt(i, placementMatrix(p.x, p.y, p.z, p.rotY));
  });
  signalStructMesh.instanceMatrix.needsUpdate = true;

  const lampGeo = track(new T.CylinderGeometry(0.115, 0.115, 0.06, 14));
  lampGeo.rotateX(Math.PI / 2);
  const lampMeshes = {
    red: addInstanced(lampGeo.clone(), matSignalRed, SIGNAL_POLES.length, { cast: false, receive: false }),
    amber: addInstanced(lampGeo.clone(), matSignalAmber, SIGNAL_POLES.length, { cast: false, receive: false }),
    green: addInstanced(lampGeo.clone(), matSignalGreen, SIGNAL_POLES.length, { cast: false, receive: false }),
  };
  track(lampGeo);
  for (const mesh of Object.values(lampMeshes)) track(mesh.geometry);
  SIGNAL_POLES.forEach((p, i) => {
    const base = placementMatrix(p.x, p.y, p.z, p.rotY);
    for (const phase of ['red', 'amber', 'green']) {
      const m = base.clone().multiply(localMatrix(0, SIGNAL_LAMP_Y[phase], 0.28));
      lampMeshes[phase].setMatrixAt(i, m);
    }
  });
  for (const mesh of Object.values(lampMeshes)) mesh.instanceMatrix.needsUpdate = true;

  // --- ネオンサイン（裏板 InstancedMesh ＋ チューブ InstancedMesh）------------
  const backGeo = track(new T.BoxGeometry(1, 1, 0.08));
  const neonBackMesh = addInstanced(backGeo, matNeonBack, NEON_SIGNS.length, { cast: false, receive: false });
  NEON_SIGNS.forEach((s, i) => {
    neonBackMesh.setMatrixAt(i, localMatrix(s.x, s.y, s.z, s.rotY, s.w + 0.28, s.h + 0.28, 1));
  });
  neonBackMesh.instanceMatrix.needsUpdate = true;

  const borderPts = [
    new T.Vector3(-0.46, -0.4, 0), new T.Vector3(0.46, -0.4, 0),
    new T.Vector3(0.46, 0.4, 0), new T.Vector3(-0.46, 0.4, 0),
  ];
  const innerPts = [
    new T.Vector3(-0.3, 0.12, 0), new T.Vector3(-0.12, -0.14, 0),
    new T.Vector3(0.02, 0.14, 0), new T.Vector3(0.18, -0.12, 0),
    new T.Vector3(0.3, 0.1, 0),
  ];
  const neonTubeGeo = track(mergeParts(T, [
    { geo: new T.TubeGeometry(new T.CatmullRomCurve3(borderPts, true), 40, 0.035, 6, true), color: 0xffffff },
    { geo: new T.TubeGeometry(new T.CatmullRomCurve3(innerPts), 24, 0.03, 6), color: 0xffffff },
  ]));
  const neonTubeMesh = addInstanced(neonTubeGeo, matNeonTube, NEON_SIGNS.length, { cast: false, receive: false });
  NEON_SIGNS.forEach((s, i) => {
    const c = s.rotY === 0
      ? placementMatrix(s.x, s.y, s.z + 0.07, 0)
      : placementMatrix(s.x, s.y, s.z - 0.07, Math.PI);
    // 看板サイズへ拡縮（チューブ矩形は単位看板として設計）
    const scale = new T.Matrix4().makeScale(s.w, s.h, 1);
    neonTubeMesh.setMatrixAt(i, c.multiply(scale));
    neonTubeMesh.setColorAt(i, new T.Color(s.color));
  });
  neonTubeMesh.instanceMatrix.needsUpdate = true;
  if (neonTubeMesh.instanceColor) neonTubeMesh.instanceColor.needsUpdate = true;

  // 夜間の温かな光プール（影なしポイントライト 1 灯。商店街ファサード前）
  const neonLight = new T.PointLight(0xff9a5c, 0, 15, 1.8);
  neonLight.position.set(0.5, 3.2, -4.0);
  neonLight.castShadow = false;
  group.add(neonLight);

  parent.add(group);
  updateVehicleMatrices();

  let glowCur = -1;
  let elapsed = 0;
  let disposed = false;
  const lampMats = { red: matSignalRed, amber: matSignalAmber, green: matSignalGreen };
  const lampBase = { red: new T.Color(0xff3527), amber: new T.Color(0xffb020), green: new T.Color(0x2fe06a) };

  function upgradeVehicles(pack) {
    if (disposed || !pack) return false;
    paintMesh.geometry = pack.paintGeo;
    detailMesh.geometry = pack.detailGeo;
    lightsMesh.geometry = pack.lightsGeo;
    wheelMesh.geometry = pack.wheelGeo;
    matPaint.roughness = 0.34;
    matPaint.metalness = 0.22;
    matPaint.needsUpdate = true;
    if (Array.isArray(pack.metrics?.wheelOffsets) && pack.metrics.wheelOffsets.length === 4) {
      wheelLocal3D = pack.metrics.wheelOffsets;
      wheelFlipRight = true;
    }
    if (pack.taxiSignGeo) {
      taxiSignMesh.geometry = pack.taxiSignGeo;
      if (Array.isArray(pack.metrics?.taxiSignOffset)) {
        taxiSignLocal = pack.metrics.taxiSignOffset;
      }
      if (pack.taxiSignTex) {
        matTaxiSign.map = pack.taxiSignTex;
        matTaxiSign.color.setHex(0xffffff);
        matTaxiSign.needsUpdate = true;
        hasTaxiSignTex = true;
      }
    }
    updateVehicleMatrices();
    return true;
  }

  return {
    group,
    traffic,
    ropes,
    signal,
    neonSigns: NEON_SIGNS,
    signalPoles: SIGNAL_POLES,
    drawCallBudget: CITY_LIFE_DRAW_CALL_BUDGET,
    drawCalls: CITY_LIFE_DRAW_CALLS,
    upgradeVehicles,
    applyRopeImpact(ropeIndex, velocityZ) {
      const idx = Number.isFinite(ropeIndex) ? Math.trunc(ropeIndex) : 0;
      if (idx < 0 || idx >= ropes.length) return null;
      applyRopeImpulse(ropes[idx], velocityZ);
      ropeDirty = true;
      return ropes[idx];
    },
    update(dt = 0, clock = null) {
      if (disposed) return { signalPhase: signalPhaseAt(signal.time).phase, neonGlow: clamp01(glowCur) };
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
      elapsed += step;

      stepTraffic(traffic, step);
      updateVehicleMatrices();
      const phaseInfo = stepSignal(signal, step);
      for (const r of ropes) {
        const before = r.displacement;
        stepRopeBounce(r, step);
        if (r.displacement !== before) ropeDirty = true;
      }
      bendRopes();

      for (const phase of ['red', 'amber', 'green']) {
        const active = phaseInfo.phase === phase;
        lampMats[phase].color.copy(lampBase[phase]).multiplyScalar(active ? 2.0 : 0.07);
      }

      const { night, eveningW } = evaluateClockWeights(clock || {});
      const target = clamp01(night * 1.15 + eveningW * 0.6);
      glowCur = glowCur < 0 || step === 0 ? target : glowCur + (target - glowCur) * Math.min(1, step * 3);
      const g = clamp01(glowCur);
      const flicker = 0.95 + 0.05 * Math.sin(elapsed * 23.0) * Math.sin(elapsed * 7.3);
      matNeonTube.color.setScalar((0.22 + g * 1.9) * flicker);
      neonLight.intensity = g * 22 * flicker;
      matLights.color.setScalar(0.85 + g * 1.1);
      matTaxiSign.color.setHex(hasTaxiSignTex ? 0xffffff : 0xffedb5).multiplyScalar(0.8 + g * 0.75);

      return { signalPhase: phaseInfo.phase, neonGlow: g, elapsed };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose?.();
      });
      for (const d of disposables) d?.dispose?.();
    },
  };
}
