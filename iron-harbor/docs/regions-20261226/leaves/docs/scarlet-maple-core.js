// 非公開・独立試作「紅葉の道・風が渡る並木」の DOM / WebGL 非依存コア。
// このファイルは描画もイベント購読もせず、Three.js も読み込まない。道の曲線、走行、
// 固定 seed の並木・落ち葉・風の帯、カメラ、画面幅ごとの配置、風の時計を進めてよい
// 条件、要求時だけ動くフレームポンプだけを持つ。Node でそのまま検証できる。
//
// 走行範囲はこの試作の道（t = 0..244 m の緩いカーブ）だけ。保存・音・目的地・敵・
// 公開データ・既存本編の状態には一切触れない。

export const SCARLET_MAPLE_DRIVE = Object.freeze({
  id: 'scarlet-maple-drive',
  entry: 'docs/scarlet-maple-drive.html',
  seed: 20261225,                       // 固定 seed。並木・落ち葉・風の帯はすべてこの値から決まる。
  road: Object.freeze({
    length: 244, tMin: 2, tMax: 242, start: 12,
    halfWidth: 5.4,                     // 道幅 10.8 m。既存車両（幅 3.64 m）に余白を残す。
    lateralLimit: 3.2,                  // 車体の中心が寄れる最大。車体端 + 1.8 m 弱の余白。
    rutOffset: 1.32, rutHalf: 0.24,     // 車輪の溝（左右）。
    curve: Object.freeze([
      Object.freeze({amp: 5.6, freq: 0.034, phase: 0.0}),
      Object.freeze({amp: 1.6, freq: 0.071, phase: 0.9}),
    ]),
    rise: Object.freeze([
      Object.freeze({amp: 0.65, freq: 0.028, phase: 0.3}),
      Object.freeze({amp: 0.30, freq: 0.061, phase: 1.4}),
    ]),
    columns: Object.freeze([-5.4, -5.1, -1.56, -1.08, 1.08, 1.56, 5.1, 5.4]),
  }),
  drive: Object.freeze({
    maxSpeed: 11, maxReverse: 3.2, accel: 6.2, brake: 12, coast: 3.4,
    lateralRate: 2.1, steerYaw: 0.15, steerFullSpeed: 1.5, gripSpeed: 1.5,
    startLateral: -1.32, stopSpeed: 0.04,
  }),
  camera: Object.freeze({
    distance: 9.0, stretch: 0.6, stretchSpeed: 11, height: 1.95, stretchHeight: 0.1,
    lookAhead: 15, lookHeight: 1.85, fov: 56, narrowFov: 66, narrowAspect: 1.4, near: 0.2, far: 560,
  }),
  render: Object.freeze({antialias: true, pixelRatioCap: 1.5, maxPixels: 1755000}),
  fog: Object.freeze({density: 0.0088, near: 0.0}),
  wind: Object.freeze({
    bands: 3, perBand: 14, nearQuota: Object.freeze([2, 2, 1]), nearStreamPerBand: 3,
    // nearQuota: いま「近い」として大きめ・裏返し・光りを与えるのは 3 帯で計 5 枚だけ
    //（3〜5 枚）。nearStreamPerBand は .151 比較 A と同じ乱数列を保つための旧判定で、
    // 見た目の近葉を減らしても位置・周期・揺れの並びを変えない。
    gapMin: 17, gapSpan: 6,             // 帯の間隔（m）。車の前後に 3 帯だけを循環させる。
    periodMin: 9.6, periodSpan: 2.8,
    spanAcross: 19, spanToward: 9, fall: 0.44, settleHeight: 0.04,
    heightMin: 1.0, heightMax: 5.8,
    nearHeightMin: 3.6, nearHeightSpan: 1.6,
    flutterU: 0.26, flutterT: 0.22, flutterH: 0.16,
    leafSizeMin: 0.20, leafSizeSpan: 0.09, nearSizeMin: 0.37, nearSizeSpan: 0.08,
    phaseJitter: 0.05, maxDt: 0.05,
  }),
  trees: Object.freeze({
    gapMin: 5.8, gapMax: 10.4, firstMin: 5, firstSpan: 4,
    offsetMin: 1.25, offsetMax: 4.3,
    heightMin: 4.4, heightSpan: 4.2,
    crownWidthMin: 0.50, crownWidthSpan: 0.28,
    crownHeightMin: 0.42, crownHeightSpan: 0.22,
    trunkMin: 0.13, trunkSpan: 0.11, crownTypes: 3, blobsPerLayer: 2,
  }),
  groundLeaves: Object.freeze({
    count: 360, edgeShare: 0.72, edgeInset: 0.12, edgeDepth: 1.12,
    sizeMin: 0.16, sizeSpan: 0.14, tilt: 0.32,
  }),
  viewports: Object.freeze([
    Object.freeze({label: '横568', width: 568, height: 320}),
    Object.freeze({label: '横844', width: 844, height: 390}),
  ]),
  button: Object.freeze({size: 52, compactSize: 48, compactWidth: 640, margin: 14, compactMargin: 12}),
  maxStep: 0.05,
});

// 画面のガイドは短く。色と流れが語るので、文字はこの3つだけ。
export const MAPLE_GUIDE = Object.freeze({
  title: '紅葉の道',
  keys: 'WASD／矢印・ドラッグ',
  rest: '止まっても風は流れる',
});
export const MAPLE_GUIDE_CHARS = MAPLE_GUIDE.title.length + MAPLE_GUIDE.keys.length + MAPLE_GUIDE.rest.length;

const num = (v, fallback = 0) => {const n = Number(v); return Number.isFinite(n) ? n : fallback;};
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = v => clamp(v, 0, 1);
const fract = v => v - Math.floor(v);
const smooth01 = t => {const s = clamp01(t); return s * s * (3 - 2 * s);};

// 固定 seed の決定論的乱数（mulberry32）。同じ seed なら同じ並びになる。
export function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 0;
  return function next() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 道（緩いカーブと小さな起伏）-------------------------------------------------------
const ROAD = SCARLET_MAPLE_DRIVE.road;
export const MAPLE_WIDE_LIMIT = 4400;
const roadT = t => clamp(num(t), 0, ROAD.length);

export function roadCenterX(t) {
  const s = roadT(t);
  let x = 0;
  for (const w of ROAD.curve) x += w.amp * Math.sin(w.freq * s + w.phase);
  const beyond = Math.max(0, num(t) - ROAD.length);
  return x + roadSlopeX(s) * 38 * (1 - Math.exp(-beyond / 38));
}
export function roadCenterY(t) {
  const s = roadT(t);
  let y = 0;
  for (const w of ROAD.rise) y += w.amp * Math.sin(w.freq * s + w.phase);
  const beyond = Math.max(0, num(t) - ROAD.length);
  return y + roadSlopeY(s) * 22 * (1 - Math.exp(-beyond / 22));
}
export function roadSlopeX(t) {
  const s = roadT(t);
  let d = 0;
  for (const w of ROAD.curve) d += w.amp * w.freq * Math.cos(w.freq * s + w.phase);
  return d;
}
export function roadSlopeY(t) {
  const s = roadT(t);
  let d = 0;
  for (const w of ROAD.rise) d += w.amp * w.freq * Math.cos(w.freq * s + w.phase);
  return d;
}
// 道の座標 t（m、前方へ増える）と横 u（m、右が +）。世界 z = -t。
export function roadFrame(t) {
  const s = Math.max(0,num(t)), beyond=Math.max(0,s-ROAD.length);
  const dx = roadSlopeX(s)*Math.exp(-beyond/38), len = Math.hypot(dx, 1);
  const fx = dx / len, fz = -1 / len;
  return {
    t: s, x: roadCenterX(s), y: roadCenterY(s), z: -s,
    fx, fz, rx: -fz, rz: fx, slopeY: roadSlopeY(s)*Math.exp(-beyond/22),
  };
}
export function roadPoint(t, u = 0) {
  const f = roadFrame(t);
  return [f.x + f.rx * u, f.y, f.z + f.rz * u];
}
export function roadYaw(t) {
  const f = roadFrame(t);
  return Math.atan2(f.fx, -f.fz);
}
// 道の外側（|u| が道幅を超えた所）の地面の高さ。並木はこの上に立つ。
export function terrainHeightAt(t, u = 0) {
  const s = roadT(t), d = Math.max(0, Math.abs(u) - ROAD.halfWidth - 0.35);
  const rise = d > 0 ? Math.min(7, Math.pow(d, 1.12) * 0.17) + 0.32 * Math.sin(s * 0.05 + u * 0.31) * Math.min(1, d) : 0;
  return roadCenterY(t) - 0.16 + rise;
}

// ---- 走行 ------------------------------------------------------------------------------
const DRIVE = SCARLET_MAPLE_DRIVE.drive;

export function createDriveState() {
  return {t: ROAD.start, u: DRIVE.startLateral, speed: 0, steer: 0, odometer: 0};
}
export function driveInputActive(input) {
  if (!input) return false;
  return Math.abs(num(input.throttle)) > 1e-3 || Math.abs(num(input.steer)) > 1e-3;
}
// 車の見た目の向き。道の接線へ、舵に応じた小さなヨーを足す（速度が乗ってから効く）。
export function carYaw(drive) {
  const grip = clamp01(Math.abs(num(drive?.speed)) / DRIVE.steerFullSpeed);
  return roadYaw(drive?.t) + clamp(num(drive?.steer), -1, 1) * DRIVE.steerYaw * grip;
}
// 1ステップ。入力が無ければ惰性で 0 まで減速し、自動発車はしない。
// 道の終わり（tMax / tMin）と横の余白（±lateralLimit）を越えない。
export function stepDrive(state, input = {}, dt = 0, limit=ROAD.tMax) {
  const step = clamp(num(dt), 0, SCARLET_MAPLE_DRIVE.maxStep);
  const throttle = clamp(num(input?.throttle), -1, 1);
  const steer = clamp(num(input?.steer), -1, 1);
  let {t, u, speed, odometer} = state;
  let nextSpeed = num(speed);
  if (step > 0) {
    if (throttle > 0) {
      nextSpeed = nextSpeed < -0.02
        ? Math.min(0, nextSpeed + DRIVE.brake * throttle * step)
        : Math.min(DRIVE.maxSpeed, nextSpeed + DRIVE.accel * throttle * step);
    } else if (throttle < 0) {
      nextSpeed = nextSpeed > 0.02
        ? Math.max(0, nextSpeed + DRIVE.brake * throttle * step)
        : Math.max(-DRIVE.maxReverse, nextSpeed + DRIVE.accel * throttle * step);
    } else {
      const drop = DRIVE.coast * step;
      nextSpeed = Math.abs(nextSpeed) <= drop ? 0 : nextSpeed - Math.sign(nextSpeed) * drop;
    }
    if (throttle === 0 && Math.abs(nextSpeed) < 0.0015) nextSpeed = 0;
    const grip = clamp01(Math.abs(nextSpeed) / DRIVE.gripSpeed);
    let nextT = t + nextSpeed * Math.cos(steer * DRIVE.steerYaw) * step;
    let nextU = u + steer * DRIVE.lateralRate * grip * (nextSpeed < 0 ? -1 : 1) * step;
    if (nextT < ROAD.tMin || nextT > limit) {
      nextT = clamp(nextT, ROAD.tMin, limit);
      nextSpeed = 0;
    }
    nextU = clamp(nextU, -ROAD.lateralLimit, ROAD.lateralLimit);
    odometer += Math.abs(nextSpeed) * step;
    t = nextT; u = nextU; speed = nextSpeed;
  }
  return {...state, t, u, speed, steer, odometer};
}

const hasCode = (codes, code) => {
  if (!codes) return false;
  if (typeof codes.has === 'function') return codes.has(code);
  if (typeof codes.includes === 'function') return codes.includes(code);
  if (typeof codes[Symbol.iterator] === 'function') {
    for (const value of codes) if (value === code) return true;
  }
  return false;
};
export const MAPLE_DRIVE_KEYS = Object.freeze([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);
export function mapleInputFromKeys(codes) {
  const throttle = (hasCode(codes, 'KeyW') || hasCode(codes, 'ArrowUp') ? 1 : 0)
    - (hasCode(codes, 'KeyS') || hasCode(codes, 'ArrowDown') ? 1 : 0);
  const steer = (hasCode(codes, 'KeyD') || hasCode(codes, 'ArrowRight') ? 1 : 0)
    - (hasCode(codes, 'KeyA') || hasCode(codes, 'ArrowLeft') ? 1 : 0);
  return {throttle: clamp(throttle, -1, 1), steer: clamp(steer, -1, 1)};
}
export function mapleInputFromStick(dx, dy, radius = 48) {
  const r = Math.max(12, num(radius, 48)), dead = 6;
  const x = num(dx), y = num(dy);
  const steer = Math.abs(x) > dead ? clamp((x - Math.sign(x) * dead) / (r - dead), -1, 1) : 0;
  const throttle = Math.abs(y) > dead ? clamp((-y - Math.sign(y) * dead) / (r - dead), -1, 1) : 0;
  return {throttle, steer};
}

// ---- カメラ（普通車に近い低い追走）------------------------------------------------------
const CAM = SCARLET_MAPLE_DRIVE.camera;
export function mapleCameraPose(drive, aspect = 16 / 9) {
  const yaw = carYaw(drive);
  const fx = Math.sin(yaw), fz = -Math.cos(yaw);
  const speedK = clamp01(Math.abs(num(drive?.speed)) / CAM.stretchSpeed);
  const distance = CAM.distance + CAM.stretch * speedK;
  const height = CAM.height + CAM.stretchHeight * speedK;
  const base = roadPoint(drive?.t, drive?.u);
  const camT = Math.max(0,num(drive?.t) - Math.cos(yaw) * distance);
  const position = [base[0] - fx * distance, roadCenterY(camT) + height, base[2] - fz * distance];
  const target = [base[0] + fx * CAM.lookAhead, base[1] + CAM.lookHeight, base[2] + fz * CAM.lookAhead];
  return {
    position, target, yaw, distance, height,
    fov: num(aspect) < CAM.narrowAspect ? CAM.narrowFov : CAM.fov,
  };
}
// カメラ姿勢（mapleCameraPose）へ点を投影する純関数。NDC の x,y と奥行き z を返す。
export function projectToView(pose, point, aspect = 16 / 9) {
  const p = pose.position, t = pose.target;
  let fx = t[0] - p[0], fy = t[1] - p[1], fz = t[2] - p[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, ry = -fy * 0, rz = fx; // right = normalize(cross(forward, up)), up = (0,1,0)
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; // up = cross(right, forward)
  const dx = point[0] - p[0], dy = point[1] - p[1], dz = point[2] - p[2];
  const cx = dx * rx + dy * 0 + dz * rz;
  const cy = dx * ux + dy * uy + dz * uz;
  const cz = dx * fx + dy * fy + dz * fz;
  if (cz <= 1e-4) return {x: NaN, y: NaN, z: cz, visible: false};
  const th = Math.tan(num(pose.fov) * Math.PI / 360);
  const nx = cx / (cz * th * num(aspect));
  const ny = cy / (cz * th);
  return {x: nx, y: ny, z: cz, visible: Math.abs(nx) <= 1 && Math.abs(ny) <= 1};
}

// ---- 並木（高さ・幹間隔・冠の形が違う紅葉した楓）------------------------------------------
const TREES = SCARLET_MAPLE_DRIVE.trees;
export function buildTrees(seed = SCARLET_MAPLE_DRIVE.seed) {
  const rng = mulberry32((Number(seed) >>> 0) ^ 0x7EE511);
  const out = [];
  for (const side of [-1, 1]) {
    let t = TREES.firstMin + rng() * TREES.firstSpan;
    let order = 0;
    while (t < ROAD.length - 6) {
      const gap = TREES.gapMin + rng() * (TREES.gapMax - TREES.gapMin);
      const crownType = Math.floor(rng() * TREES.crownTypes);
      const height = TREES.heightMin + rng() * TREES.heightSpan;
      const crownW = height * (TREES.crownWidthMin + rng() * TREES.crownWidthSpan);
      const crownH = height * (TREES.crownHeightMin + rng() * TREES.crownHeightSpan);
      const u = side * (ROAD.halfWidth + TREES.offsetMin + rng() * (TREES.offsetMax - TREES.offsetMin));
      const trunkRadius = TREES.trunkMin + rng() * TREES.trunkSpan;
      const shade = rng();
      const turn = rng() * Math.PI * 2;
      out.push({
        id: out.length, side, order, t, u, height, crownW, crownH, crownType, trunkRadius, shade, turn,
        groundY: terrainHeightAt(t, u),
      });
      order++;
      t += gap;
    }
  }
  return out;
}
// 片側ごとの幹の間隔（m）。並木の不揃いを検査するための読み出し。
export function treeGaps(trees) {
  const gaps = [];
  for (const side of [-1, 1]) {
    const row = trees.filter(tr => tr.side === side).sort((a, b) => a.t - b.t);
    for (let i = 1; i < row.length; i++) gaps.push(row[i].t - row[i - 1].t);
  }
  return gaps;
}

// ---- 乾いた落ち葉（道端と車輪の溝に溜める）----------------------------------------------
const GROUND = SCARLET_MAPLE_DRIVE.groundLeaves;
export function buildGroundLeaves(seed = SCARLET_MAPLE_DRIVE.seed) {
  const rng = mulberry32((Number(seed) >>> 0) ^ 0x6E4F11);
  const out = [];
  for (let i = 0; i < GROUND.count; i++) {
    const zone = rng() < GROUND.edgeShare ? 'edge' : 'rut';
    const side = rng() < 0.5 ? -1 : 1;
    let u;
    if (zone === 'edge') {
      const depth = Math.pow(rng(), 2.2);
      u = side * (ROAD.halfWidth - GROUND.edgeInset - depth * GROUND.edgeDepth);
    } else {
      u = side * (ROAD.rutOffset + (rng() * 2 - 1) * ROAD.rutHalf);
    }
    const t = 3 + rng() * (ROAD.length - 6);
    const size = GROUND.sizeMin + rng() * GROUND.sizeSpan;
    const yaw = rng() * Math.PI * 2;
    const tilt = (rng() - 0.5) * GROUND.tilt;
    const tone = Math.floor(rng() * 4);
    out.push({id: i, zone, side, t, u, size, yaw, tilt, tone});
  }
  return out;
}

// ---- 風の帯と舞う葉（固定 seed・有限個・奥から手前へ道を横切る）--------------------------
const WIND = SCARLET_MAPLE_DRIVE.wind;
// 風の帯は 3 本だけ。車の走行位置 carT に合わせて、道の上を循環する（固定 seed の間隔）。
// 帯の station は「いま車の前方どこを横切っているか」で、車が追い越すと window ぶん先へ移る。
// profile を省いたときは従来の 3 本・14 枚／帯のまま（既存の入口と検査を変えない）。
export function buildWindBands(seed = SCARLET_MAPLE_DRIVE.seed, profile = WIND) {
  const rng = mulberry32((Number(seed) >>> 0) ^ 0xA53C9E1);
  const bands = [];
  let offset = 0, span = 0;
  for (let i = 0; i < profile.bands; i++) {
    const gap = profile.gapMin + rng() * profile.gapSpan;
    if (i > 0) offset += gap;
    if (i === profile.bands - 1) span = offset + gap;
    bands.push({
      index: i, offset, span: 0,
      period: profile.periodMin + rng() * profile.periodSpan,
      phase: rng(),
      across: profile.spanAcross, toward: profile.spanToward, fall: profile.fall,
      sizeJitter: rng(),
    });
  }
  return bands.map(b => ({...b, span}));
}
export function windStationOf(band, bands, carT = 0) {
  const span = bands?.[0]?.span ?? band.span;
  const car = num(carT);
  return car + fract((band.offset - car) / span) * span;
}
export function buildWindLeaves(seed = SCARLET_MAPLE_DRIVE.seed, profile = WIND) {
  const bands = buildWindBands(seed, profile);
  const rng = mulberry32((Number(seed) >>> 0) ^ 0x51A7E1);
  const leaves = [];
  for (const band of bands) {
    const nearQuota = profile.nearQuota?.[band.index] ?? 0;
    for (let k = 0; k < profile.perBand; k++) {
      const near = k < nearQuota;
      // 旧 A の乱数消費（旧 near の k < 3 では tone 用の乱数を引かない）をそのまま保つ。
      // 位置に関わる uStart・hStart・tOff も旧 near の範囲で引き、同じ時刻なら 42 枚の
      // 軌道が A と一致する（新 B で変えるのは近い枚の大きさ・裏返し・色だけ）。
      const streamNear = k < (profile.nearStreamPerBand ?? 3);
      const nearU0 = profile.nearStartMin ?? -8.8, nearU1 = profile.nearStartSpan ?? 5.2;
      const farU0 = profile.farStartMin ?? -9.5, farU1 = profile.farStartSpan ?? 8.2;
      const uStart = streamNear ? nearU0 + rng() * nearU1 : farU0 + rng() * farU1;
      const hStart = streamNear
        ? profile.nearHeightMin + rng() * profile.nearHeightSpan
        : profile.heightMin + rng() * (profile.heightMax - profile.heightMin);
      const tOff = streamNear ? (rng() * 2 - 1) * 2.6 : (rng() * 2 - 1) * 4.2;
      const size = near
        ? profile.nearSizeMin + rng() * profile.nearSizeSpan
        : profile.leafSizeMin + rng() * profile.leafSizeSpan;
      const toneDraw = streamNear ? null : rng();
      const tone = near ? 3 : Math.floor((toneDraw ?? ((band.index + k) % 3 / 3)) * 3);
      const phaseOffset = (rng() * 2 - 1) * profile.phaseJitter;
      const turns = 1.2 + rng() * 2.2;
      const flutterA = rng() * Math.PI * 2;
      const flutterB = rng() * Math.PI * 2;
      const flutterFreq = 1.5 + rng() * 1.5;
      const flap = 0.6 + rng() * 1.0;
      const yaw0 = rng() * Math.PI * 2;
      leaves.push({
        id: leaves.length, band: band.index, near, uStart, hStart, tOff, size, tone,
        phaseOffset, turns, flutterA, flutterB, flutterFreq, flap, yaw0,
      });
    }
  }
  return leaves;
}
// 1枚の葉の、帯の進み p（0..1）における位置・姿勢・光り。
export function windLeafAtProgress(leaf, band, p, profile = WIND) {
  const pp = fract(p);
  const fp = 2 * Math.PI * leaf.flutterFreq * pp + leaf.flutterA;
  const u = leaf.uStart + band.across * pp + profile.flutterU * Math.sin(fp);
  const t = band.station + leaf.tOff + band.toward * (0.5 - pp) + profile.flutterT * Math.sin(fp + leaf.flutterB);
  const rawH = leaf.hStart - band.fall * band.period * pp;
  const h = Math.max(profile.settleHeight, rawH) + profile.flutterH * Math.abs(Math.sin(fp * 0.5 + leaf.flutterB));
  const f = roadFrame(t);
  const world = [f.x + f.rx * u, f.y + h, f.z + f.rz * u];
  // 近くの数枚は途中で裏返る（半回転）。光りは裏返る間に山を作る。
  const flip = leaf.near ? Math.PI * smooth01((pp - 0.30) / 0.42) : 0;
  const glow = leaf.near ? Math.max(0, Math.sin(Math.PI * clamp01((pp - 0.28) / 0.48))) : 0;
  return {
    p: pp, t, u, h, world, flip, glow,
    rotation: [
      leaf.turns * 2 * Math.PI * pp + leaf.flutterA + flip,
      leaf.yaw0 + 0.5 * Math.sin(fp * 0.5 + leaf.flutterB),
      0.6 * Math.sin(fp) * leaf.flap,
    ],
  };
}
export function windLeafAt(leaf, time, bands = null, carT = 0, seed = SCARLET_MAPLE_DRIVE.seed, profile = WIND) {
  const list = bands || buildWindBands(seed, profile);
  const band0 = list[leaf.band];
  const band = {...band0, station: windStationOf(band0, list, carT)};
  const p = fract(num(time) / band.period + band.phase + leaf.phaseOffset);
  const at = windLeafAtProgress(leaf, band, p, profile);
  return {...at, time: num(time), period: band.period, p, station: band.station};
}

// ---- 風の時計（停止中も流れる・画面外や非表示で止まる・減モーションは静止）--------------
export function createWindState() {
  return {time: 0, on: true};
}
export function toggleWind(wind) {
  return {...wind, on: !(wind?.on !== false)};
}
// 風を進めてよいか。風が入り・動きを減らす設定でなく・ページが表示中・画面内。
// 車が止まっていることは条件にしない（停止中も風を眺められる）。
export function windActive(wind, {reduced = false, hidden = false, intersecting = true} = {}) {
  return !!(wind && wind.on !== false) && !reduced && !hidden && intersecting !== false;
}
export function stepWind(wind, dt = 0, flags = {}) {
  const on = !(wind?.on === false);
  if (flags.reduced) return {time: 0, active: false, advanced: 0, on}; // 減モーションは固定位相で静止
  const active = windActive(wind, flags);
  if (!active) return {time: num(wind?.time), active: false, advanced: 0, on};
  const step = Math.max(0, Math.min(num(dt), WIND.maxDt));
  return {time: num(wind?.time) + step, active: true, advanced: step, on};
}

const same = (a, b) => a === b || Math.abs(a - b) < 1e-12;

// 1フレーム分の状態遷移。busy が false のフレームでフレームポンプは止まる。
export function stepMaple(status, input = {}, dt = 0, flags = {}) {
  const beforeDrive = status.drive, beforeWind = status.wind;
  const drive = stepDrive(beforeDrive, input, dt, flags.roadLimit);
  const windStep = stepWind(beforeWind, dt, flags);
  const nextWind = {...beforeWind, time: windStep.time};
  const driveChanged = !same(drive.t, beforeDrive.t) || !same(drive.u, beforeDrive.u)
    || !same(drive.speed, beforeDrive.speed) || !same(drive.odometer, beforeDrive.odometer);
  const windChanged = !same(windStep.time, beforeWind.time);
  const visible = !flags.hidden && flags.intersecting !== false;
  // 入力を持っている間（dt=0 の最初のフレームを含む）も次フレームを予約する。
  const busy = visible && (num(drive.speed) !== 0 || windStep.active || driveInputActive(input));
  const stopped = Math.abs(num(drive.speed)) <= DRIVE.stopSpeed;
  return {
    drive, wind: nextWind, driveChanged, windChanged, windStep,
    active: windStep.active, stopped, busy,
  };
}

// ---- 画面幅ごとの配置（568×320 / 844×390 に収まる）--------------------------------------
export function mapleLayout(width, height) {
  const B = SCARLET_MAPLE_DRIVE.button, C = CAM;
  const w = Math.max(1, Math.floor(num(width, 1))), h = Math.max(1, Math.floor(num(height, 1)));
  const compact = w <= B.compactWidth;
  const margin = compact ? B.compactMargin : B.margin;
  let size = compact ? B.compactSize : B.size;
  const room = Math.max(24, Math.min(w, h) - margin * 2);
  size = Math.min(size, room);
  const aspect = w / h;
  const narrow = aspect < C.narrowAspect;
  const button = {left: w - margin - size, top: h - margin - size, right: margin, bottom: margin, size};
  // ガイドは左上。1行の短い見出しと短い案内だけなので、幅は画面の内側に収まる。
  const guide = {left: margin, top: margin, maxWidth: Math.max(120, w - margin * 2 - size - margin), height: compact ? 50 : 56};
  return {width: w, height: h, aspect, narrow, fov: narrow ? C.narrowFov : C.fov, compact, margin, button, guide};
}

// ---- 本数・インスタンスの予算（有限個・低 draw）-----------------------------------------
export function mapleBudget(seed = SCARLET_MAPLE_DRIVE.seed) {
  const trees = buildTrees(seed);
  const leaves = buildWindLeaves(seed);
  const bands = buildWindBands(seed);
  const ground = buildGroundLeaves(seed);
  const nearLeaves = leaves.filter(l => l.near).length;
  // 冠は 5 群（奥の暗いえんじ 1・朱の手前/側面/上 3・透ける橙 1）を木ごとに 1 群ずつ。
  const canopyInstances = trees.length * 5;
  const branchInstances = trees.length;
  const ownDraws = 17; // 空1・稜線1・太陽1・地形1・道1・幹1・枝1・冠5・道端の落葉2・溝の落葉1・舞う葉2
  return {
    trees: trees.length,
    trunkInstances: trees.length,
    branchInstances,
    canopyLayers: 5,
    canopyInstances,
    airLeaves: leaves.length,
    nearLeaves,
    bands: bands.length,
    groundLeaves: ground.length,
    totalInstances: trees.length + branchInstances + canopyInstances + leaves.length + ground.length,
    ownDraws,
    ownTriangles: trees.length * 24 + branchInstances * 24 + canopyInstances * 26 + (leaves.length + ground.length) * 40 + 4200,
  };
}

// ---- 要求されたときだけ動くフレームポンプ ------------------------------------------------
export function createFramePump({requestFrame, onFrame, cancelFrame = () => {}} = {}) {
  if (typeof requestFrame !== 'function' || typeof onFrame !== 'function') {
    throw new TypeError('requestFrame と onFrame が必要です');
  }
  let pending = false, disposed = false, frames = 0;
  function run(arg) {
    pending = false;
    if (disposed) return;
    frames++;
    if (onFrame(arg) && !disposed) request();
  }
  function request() {
    if (pending || disposed) return false;
    pending = true;
    requestFrame(run);
    return true;
  }
  function dispose() {
    disposed = true;
    if (pending) {cancelFrame(run); pending = false;}
  }
  return {request, dispose, get pending() {return pending;}, get frames() {return frames;}, get disposed() {return disposed;}};
}
