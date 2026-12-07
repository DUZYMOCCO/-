// ステルス暗殺中のシネマティックカメラ状態管理。
// Three.js 非依存の純データ（座標はすべてプレーンな {x,y,z}）。
// 座標系は zombie-tps に準拠：前方向 = (-sin(yaw), -cos(yaw))、右方向 = (cos(yaw), -sin(yaw))。
// カメラ方位角 φ は「プレイヤーの真後ろ」を 0、プレイヤー右側を正、真正面を ±π とする。

/** 暗殺カメラへ寄せる（blend 0 → 1）までの秒数。 */
export const STEALTH_CAMERA_BLEND_IN = 0.15;
/** 暗殺終了後に通常カメラへ戻す（blend 1 → 0）までの秒数。 */
export const STEALTH_CAMERA_BLEND_OUT = 0.3;
/** 壁クランプ時に注視点から最低限あける距離（m）。 */
const MIN_CLAMP_DIST = 0.35;

const D = (deg) => (deg * Math.PI) / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const finiteOr = (v, fallback) => (Number.isFinite(v) ? v : fallback);

/**
 * 映画的アングルプリセット。
 * azStart/azEnd: 進行度0→1 で移動する方位角（rad。0=真後ろ、正=右回り）
 * distStart/distEnd: アンカーからの水平距離（m）
 * heightStart/heightEnd: アンカー高さからの上下オフセット（m）
 * lookHeight: 注視点の上下オフセット（m）
 * hitDolly: ヒット確定（hitAt）付近で距離を縮める割合、hitDip: 同時に沈める量（m）
 */
export const STEALTH_CAMERA_ANGLES = Object.freeze([
  // 草むら（ススキ高 1.1〜1.3m）で視界が塞がれないよう、全6アングルを俯瞰・高め（アンカー+0.95〜+2.45m）へ統一。
  Object.freeze({
    id: 'low_side_orbit',
    azStart: D(-72), azEnd: D(-15),
    distStart: 3.4, distEnd: 2.7,
    heightStart: 1.15, heightEnd: 1.45,
    lookHeight: -0.10, hitDolly: 0.18, hitDip: 0.08,
  }),
  Object.freeze({
    id: 'front_diagonal_close',
    azStart: D(148), azEnd: D(170),
    distStart: 2.7, distEnd: 2.2,
    heightStart: 1.05, heightEnd: 1.35,
    lookHeight: -0.10, hitDolly: 0.20, hitDip: 0.06,
  }),
  Object.freeze({
    id: 'right_sweep',
    azStart: D(48), azEnd: D(88),
    distStart: 3.6, distEnd: 2.9,
    heightStart: 1.45, heightEnd: 1.25,
    lookHeight: -0.12, hitDolly: 0.16, hitDip: 0.08,
  }),
  Object.freeze({
    id: 'high_diagonal',
    azStart: D(-40), azEnd: D(-68),
    distStart: 4.3, distEnd: 3.5,
    heightStart: 2.35, heightEnd: 1.85,
    lookHeight: -0.20, hitDolly: 0.14, hitDip: 0.10,
  }),
  Object.freeze({
    id: 'over_shoulder_tight',
    azStart: D(16), azEnd: D(55),
    distStart: 2.1, distEnd: 2.8,
    heightStart: 1.10, heightEnd: 1.35,
    lookHeight: -0.08, hitDolly: 0.16, hitDip: 0.06,
  }),
  Object.freeze({
    id: 'low_front_angle',
    azStart: D(208), azEnd: D(186),
    distStart: 3.3, distEnd: 2.7,
    heightStart: 1.65, heightEnd: 2.10,
    lookHeight: -0.18, hitDolly: 0.18, hitDip: 0.08,
  }),
]);

export const STEALTH_CAMERA_ANGLE_IDS = Object.freeze(STEALTH_CAMERA_ANGLES.map((a) => a.id));

function safeRngValue(rng) {
  try {
    const v = Number(typeof rng === 'function' ? rng() : NaN);
    return Number.isFinite(v) ? Math.min(0.999999, Math.max(0, v)) : 0;
  } catch {
    return 0;
  }
}

/** 直前と同じアングルを連続させないランダム抽選。 */
export function pickStealthCameraAngle(lastId = null, rng = Math.random) {
  let pool = STEALTH_CAMERA_ANGLES;
  if (pool.length > 1 && lastId) {
    const rest = pool.filter((a) => a.id !== lastId);
    if (rest.length) pool = rest;
  }
  return pool[Math.floor(safeRngValue(rng) * pool.length)];
}

function readAnchor(anchor, fallback) {
  const src = anchor && typeof anchor === 'object' ? anchor : fallback;
  return {
    x: finiteOr(src?.x, 0),
    y: finiteOr(src?.y, 1.05),
    z: finiteOr(src?.z, 0),
  };
}

/** 進行度 progress（0..1）に対応するカメラ位置と注視点を計算する。 */
function computePose(angle, progress, anchor, yaw, hitAt) {
  const p = clamp01(progress);
  const t = p * p * (3 - 2 * p); // smoothstep で滑らかに補間
  const phi = lerp(angle.azStart, angle.azEnd, t);
  let dist = lerp(angle.distStart, angle.distEnd, t);
  let height = lerp(angle.heightStart, angle.heightEnd, t);
  // ヒット確定（hitAt）付近でわずかに寄るドラマ演出
  const punch = hitAt > 0 && hitAt < 1
    ? Math.exp(-(((p - hitAt) * (p - hitAt)) / (2 * 0.07 * 0.07)))
    : 0;
  dist *= 1 - (angle.hitDolly || 0) * punch;
  height -= (angle.hitDip || 0) * punch;
  dist = Math.max(0.85, dist);
  const backX = Math.sin(yaw), backZ = Math.cos(yaw);
  const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
  const dirX = backX * Math.cos(phi) + rightX * Math.sin(phi);
  const dirZ = backZ * Math.cos(phi) + rightZ * Math.sin(phi);
  return {
    pos: { x: anchor.x + dirX * dist, y: anchor.y + height, z: anchor.z + dirZ * dist },
    lookAt: { x: anchor.x, y: anchor.y + (angle.lookHeight || 0), z: anchor.z },
  };
}

export function createStealthCameraState() {
  return {
    angle: null,
    lastId: null,
    anchor: { x: 0, y: 1.05, z: 0 },
    yaw: 0,
    hitAt: 0.6,
    duration: 1.5,
    elapsed: 0,
    blend: 0,
    active: false,
    progress: 0,
    pos: null,
    lookAt: null,
  };
}

/**
 * 暗殺カメラを開始する。angleId を渡した場合はそのプリセットを強制する（テスト用）。
 * @returns 抽選されたプリセット定義（開始できなければ null）
 */
export function beginStealthCamera(state, opts = {}) {
  if (!state || typeof state !== 'object') return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  let def = null;
  if (o.angleId) def = STEALTH_CAMERA_ANGLES.find((a) => a.id === o.angleId) || null;
  if (!def && o.angle && typeof o.angle === 'object') {
    def = STEALTH_CAMERA_ANGLES.find((a) => a.id === o.angle.id) || null;
  }
  if (!def) def = pickStealthCameraAngle(state.lastId, o.rng);
  if (!def) return null;
  state.angle = def;
  state.lastId = def.id;
  state.anchor = readAnchor(o.anchor, state.anchor);
  state.yaw = finiteOr(o.yaw, 0);
  state.hitAt = Number.isFinite(o.hitAt) ? clamp01(o.hitAt) : def.hitAt ?? 0.6;
  state.duration = Number.isFinite(o.duration) && o.duration > 0 ? o.duration : 1.5;
  state.elapsed = 0;
  state.blend = 0;
  state.active = true;
  state.progress = 0;
  const pose = computePose(def, 0, state.anchor, state.yaw, state.hitAt);
  state.pos = pose.pos;
  state.lookAt = pose.lookAt;
  return def;
}

/**
 * 毎フレーム進行を進める。
 * active 中は blend を 1 へ寄せつつ progress 応じて軌道を計算し、
 * active が false になった後は最後の姿勢を保ちながら blend を 0.30 秒で 1 → 0 へ減衰させる。
 * @returns {{active:boolean, blend:number, progress:number, angleId:string|null, pos:object|null, lookAt:object|null}}
 */
export function stepStealthCamera(state, dt, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (!state || typeof state !== 'object' || !state.angle) {
    return { active: false, blend: 0, progress: 0, angleId: null, pos: null, lookAt: null };
  }
  const step = Number.isFinite(dt) ? Math.min(0.5, Math.max(0, dt)) : 0;
  if (o.anchor && typeof o.anchor === 'object') state.anchor = readAnchor(o.anchor, state.anchor);
  if (Number.isFinite(o.yaw)) state.yaw = o.yaw;
  if (o.active) {
    state.active = true;
    state.elapsed = (state.elapsed || 0) + step;
    state.blend = Math.min(1, (state.blend || 0) + step / STEALTH_CAMERA_BLEND_IN);
    const progress = Number.isFinite(o.progress)
      ? clamp01(o.progress)
      : clamp01(state.elapsed / (state.duration || 1.5));
    state.progress = progress;
    const pose = computePose(state.angle, progress, state.anchor, state.yaw, state.hitAt);
    state.pos = pose.pos;
    state.lookAt = pose.lookAt;
  } else {
    state.active = false;
    if ((state.blend || 0) > 0) {
      state.blend = Math.max(0, state.blend - step / STEALTH_CAMERA_BLEND_OUT);
    }
  }
  return {
    active: Boolean(state.active),
    blend: state.blend || 0,
    progress: state.progress || 0,
    angleId: state.angle.id,
    pos: state.pos ? { ...state.pos } : null,
    lookAt: state.lookAt ? { ...state.lookAt } : null,
  };
}

/** セグメントと AABB 群の最短ヒット距離（スラブ法）。ヒットがなければ Infinity。 */
function raycastBoxes(origin, dir, walls, maxT) {
  let best = Infinity;
  for (const b of walls) {
    if (!b || !Number.isFinite(b.minX) || !Number.isFinite(b.maxX)
      || !Number.isFinite(b.minY) || !Number.isFinite(b.maxY)
      || !Number.isFinite(b.minZ) || !Number.isFinite(b.maxZ)) continue;
    let tmin = 0;
    let tmax = maxT;
    let hit = true;
    const axes = [
      [origin.x, dir.x, b.minX, b.maxX],
      [origin.y, dir.y, b.minY, b.maxY],
      [origin.z, dir.z, b.minZ, b.maxZ],
    ];
    for (const [o, d, lo, hi] of axes) {
      if (d > -1e-9 && d < 1e-9) {
        if (o < lo || o > hi) { hit = false; break; }
      } else {
        let t1 = (lo - o) / d;
        let t2 = (hi - o) / d;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) { hit = false; break; }
      }
    }
    if (hit && tmin < best) best = tmin;
  }
  return best;
}

/**
 * 希望カメラ位置を壁・障害物と地形に合わせてクランプした新しい位置を返す（入力は変更しない）。
 * walls は AABB（minX/maxX/minY/maxY/minZ/maxZ）の配列。
 * castShot が与えられた場合は壁判定にそちらを優先し、失敗時は walls の自前レイキャストへ落とす。
 */
export function clampStealthCamera(desiredPos, lookAt, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const walls = Array.isArray(o.walls) ? o.walls : null;
  const cast = typeof o.castShot === 'function' ? o.castShot : null;
  const groundAt = typeof o.groundAt === 'function' ? o.groundAt : null;
  const minHeight = Number.isFinite(o.minHeight) && o.minHeight >= 0 ? o.minHeight : 0.48;
  const wallMargin = Number.isFinite(o.wallMargin) && o.wallMargin >= 0 ? o.wallMargin : 0.28;
  const pos = {
    x: finiteOr(desiredPos?.x, 0),
    y: finiteOr(desiredPos?.y, 0),
    z: finiteOr(desiredPos?.z, 0),
  };
  const look = {
    x: finiteOr(lookAt?.x, pos.x),
    y: finiteOr(lookAt?.y, pos.y),
    z: finiteOr(lookAt?.z, pos.z),
  };
  const dx = pos.x - look.x;
  const dy = pos.y - look.y;
  const dz = pos.z - look.z;
  const len = Math.hypot(dx, dy, dz);
  if (len > 1e-6) {
    const dir = { x: dx / len, y: dy / len, z: dz / len };
    let hitT = Infinity;
    if (cast) {
      try {
        const hit = cast(look.x, look.y, look.z, dir.x, dir.y, dir.z, [], walls || [], len);
        if (hit && hit.kind !== 'none' && Number.isFinite(hit.t)) hitT = hit.t;
      } catch {
        hitT = Infinity;
      }
    }
    if (!Number.isFinite(hitT) && walls) hitT = raycastBoxes(look, dir, walls, len);
    if (Number.isFinite(hitT) && hitT < len) {
      const t = Math.min(len, Math.max(MIN_CLAMP_DIST, hitT - wallMargin));
      pos.x = look.x + dir.x * t;
      pos.y = look.y + dir.y * t;
      pos.z = look.z + dir.z * t;
    }
  }
  // 地面めり込み防止：地形高さ + minHeight 以上に保つ
  let groundY = 0;
  if (groundAt) {
    try {
      const g = groundAt(pos.x, pos.z);
      if (Number.isFinite(g)) groundY = g;
    } catch {
      groundY = 0;
    }
  }
  if (pos.y < groundY + minHeight) pos.y = groundY + minHeight;
  return pos;
}
