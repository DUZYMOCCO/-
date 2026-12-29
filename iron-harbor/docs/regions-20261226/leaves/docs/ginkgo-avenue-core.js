// 非公開・独立試作「黄金のイチョウ並木」の DOM / WebGL 非依存コア。
// このファイルは描画もイベント購読もしない。固定 seed の並木配置、遠景 LOD の境目、
// 扇形の落ち葉の舞い、まっすぐな一本道の走行、通常運転視点のカメラ、画面幅ごとの
// 小ボタン、要求時だけ動くフレームポンプだけを持つ。Three.js も world.js も読み込まない。
//
// - 紅葉の試作 (.151) や既存の空・湖・本編・セーブ・設定・音には接続しない。
// - 並木は左右対称の二列を +Z 方向へ 7.6m 間隔で 630m 先まで置く。樹冠は車道へ
//   はみ出さない幅に抑え、中央の空の抜けと路面の見通しを残す。
// - .153 の金：近景は 1 本 180 枚（冠の房 150 + 枝に透ける粒 30。右手前の 2 本は +54）を
//   9〜12 の小さな房へまとめ、芯は 2 個の角塊へ縮める。枝は房の隙間の方位へ通す。
//   葉の色は葉の面ごとに 琥珀の影 → 陽の黄金 → 淡い金 の三段（ginkgoPickTone）。
// - 遠景は three の FogExp2 と同じ式で霞に溶かす。LOD は near（扇形の葉の房）/
//   mid（低ポリの塊）/ far（さらに簡略な紡錘）の三段。far より先は置かない。
// - 車は既存 salt-lookout の初号車「鴎」と同じ接地・同じ運転視点（lookoutCameraPose）を使う。
import {
  SALT_LOOKOUT, lookoutCameraPose, lookoutLayout, lookoutInputFromKeys, lookoutInputFromStick, createFramePump,
} from './salt-lookout-core.js';

export {
  lookoutCameraPose, lookoutLayout, lookoutInputFromKeys, lookoutInputFromStick, createFramePump,
};

export const GINKGO_AVENUE = Object.freeze({
  id: 'ginkgo-avenue',
  name: '黄金のイチョウ並木',
  entry: 'docs/ginkgo-avenue.html',
  seed: 0x91c0a5e1,                                    // 固定 seed。配置・葉・色ゆらぎはすべてここから決まる
  start: Object.freeze({x: 0, z: 0, heading: Math.PI}), // 前方 = (sin, -cos) = (0, +1)。長い直線は +Z へ続く
  road: Object.freeze({halfWidth: 4.6, z0: -60, z1: 1200, top: 0.02, groundTop: 0}),
  row: Object.freeze({x: 7.4, jitterX: 0.45, jitterZ: 0.85, spacing: 7.6, firstZ: -2, stagger: Object.freeze([0, 1.9]), rows: Object.freeze([-1, 1])}),
  tree: Object.freeze({
    minHeight: 12.4, heightSpan: 2.2, minCrownBase: 4.7, crownBaseSpan: 0.8,
    minCrownRadius: 1.82, crownRadiusSpan: 0.4, maxCrownRadius: 2.22,
    // 1 本あたり 180 枚（冠の房 150 + 枝に透ける粒 30）。右手前の 2 本だけ +54 枚で密にする。
    nearFans: 180, nearGrains: 30, nearBranches: 7, nearClusters: Object.freeze([9, 12]),
    heroFanBonus: 54, heroDistance: 20,
    coreScale: 0.78, corePad: 0.24,
  }),
  zones: Object.freeze({near: 80, mid: 270, far: 630}),  // カメラ平面からの距離 [m]
  drive: Object.freeze({
    maxSpeed: 8.6, maxReverse: 2.6, accel: 5.6, brake: 9.5, coast: 2.4, laneRate: 3.6, laneSpeed: 5.2, autoDistance: 26,
  }),
  lane: Object.freeze({x0: -2.7, x1: 2.7, z0: -2, z1: 560}),
  leaf: Object.freeze({
    count: 8, cycle: 11.2, startJitter: 0.18, firstStart: 1.2, minDuration: 4.4, durationSpan: 1.6,
    corridor: 3.5, minZ: 8, spanZ: 44, minScale: 0.28, scaleSpan: 0.13, stillTime: 4.4,
  }),
  stillTime: 4.4,
  maxStep: 0.05,
  render: Object.freeze({far: 1800, pixelRatioCap: 1.45, maxPixels: 1710000, skyRadius: 900, antialias: true}),
  viewports: Object.freeze([
    Object.freeze({label: '横568', width: 568, height: 320}),
    Object.freeze({label: '横844', width: 844, height: 390}),
  ]),
  button: Object.freeze({size: 52, compactSize: 48, compactWidth: 640, maxSize: 56, margin: 14, compactMargin: 12}),
});

// 新規美術の色と空の契約（sRGB の 16 進）。空・地面・並木・落ち葉・車体の光はすべてここから読む。
// .153 の金：黄土やオリーブの鈍さをやめ、葉の面ごとに 琥珀の影（amber）→ 陽の黄金（warm）→
// 淡い金（pale）の三段で光を受ける。緑はごく薄い黄緑の名残だけ（green、2〜8% 程度）。
export const GINKGO_ART = Object.freeze({
  fog: 0xf5da98, fogDensity: 0.0034,
  sky: Object.freeze({
    horizon: 0xf6dd9c, mid: 0xf0e2b6, zenith: 0x93bdd6, glow: 0xfff1c6,
    sun: Object.freeze([-0.55, 0.20, 0.81]),            // 進行方向の斜め手前、仰角 11.5° の低い午後の陽
  }),
  amber: Object.freeze([0xb06512, 0xc07a18, 0x9c5710, 0xcc8a22, 0xa96214]),
  warm: Object.freeze([0xf2b21c, 0xf7c52e, 0xe8a516, 0xfbd043, 0xeeae20]),
  pale: Object.freeze([0xffdf7a, 0xffe79a, 0xffefb8, 0xfbd96a, 0xffe289]),
  green: Object.freeze([0xb3a63a, 0x9f9c34, 0x989230, 0xb8ac44]),
  litter: Object.freeze([0xe2a22a, 0xf6c94a, 0xffdf7a, 0xc07a1a, 0xf7d469, 0xffe8a0]),
  litterTone: Object.freeze({amber: 0xb87116, gold: 0xf2bd32, pale: 0xffe58c}),
  road: 0x5b5046, roadEdge: 0x8a6d45, ground: 0xa57929, groundDry: 0xc39a45, groundOlive: 0x8f6a1e,
  trunk: Object.freeze([0x5c3f21, 0x6b4b27, 0x52351a, 0x76532d]),
  branch: 0x4f3216,
  lights: Object.freeze({hemiSky: 0xffe9b8, hemiGround: 0xb0721f, hemi: 1.36, sun: 0xffd066, sunPower: 2.5}),
  understory: Object.freeze([0xc28a22, 0xd6a334, 0xa66d1a, 0xe0b14a, 0xb9781e]),
  shadow: 0x3a2309, shadowOpacity: 0.28, roadShadow: 0x3a2408, roadShadowOpacity: 0.22,
});

const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = v => clamp(v, 0, 1);
const wrap01 = v => ((v % 1) + 1) % 1;

// ---------------------------------------------------------------------------
// 固定 seed の乱数（mulberry32）。同じ seed からは常に同じ並木・葉・色が生まれる。
// ---------------------------------------------------------------------------
export function ginkgoRandom(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function ginkgoMixSeed(seed, k) {
  // 32bit のまま混ぜる（浮動小数の掛け算にすると下位ビットが落ち、違う seed が同じ値に潰れる）
  const s = Number(seed) >>> 0, K = Number(k) >>> 0;
  return (((s ^ K) + Math.imul(0x9e3779b9, (K + 1) >>> 0)) >>> 0);
}

// 遠景 LOD。カメラ平面からの距離 d [m] で near / mid / far / cull を返す。
export function ginkgoLodForDistance(distance, zones = GINKGO_AVENUE.zones) {
  if (!Number.isFinite(distance) || distance < 0) return 'cull';
  if (distance <= zones.near) return 'near';
  if (distance <= zones.mid) return 'mid';
  if (distance <= zones.far) return 'far';
  return 'cull';
}

// 開始時の運転視点カメラの z。並木の距離はここからの前後で測る。
export function ginkgoCameraZ(startZ = GINKGO_AVENUE.start.z) {
  return startZ - SALT_LOOKOUT.camera.distance;
}

// 道の左右、並木の外側だけに緩い起伏を持たせる地面の高さ。車道と木の根元（|x|<=12）は 0 のまま。
const smooth01 = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function ginkgoGroundHeight(x, z) {
  const rise = smooth01(12, 70, Math.abs(num(x, 0)));
  if (rise <= 0) return 0;
  const wave = 2.0 + 1.6 * Math.sin(num(z) * 0.021 + num(x) * 0.017) + 1.0 * Math.sin(num(z) * 0.047 - num(x) * 0.011 + 1.3);
  return rise * Math.max(0.4, wave);
}

// 樹冠の半径プロファイル（0..1）。下寄りが太く、上へ細く伸びるイチョウの紡錘形。
export function ginkgoCrownProfile(t) {
  const u = Math.pow(clamp01(num(t)), 0.82);
  return Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.7);
}

// 左右二列の並木。位置・高さ・樹冠・緑の残り具合・LOD を固定 seed から決める。
// どの seed でも乱数の消費順は同じなので、LOD を変えても同じ木は同じ形になる。
export function ginkgoTrees(seed = GINKGO_AVENUE.seed, zones = GINKGO_AVENUE.zones) {
  const R = GINKGO_AVENUE.row, T = GINKGO_AVENUE.tree;
  const rand = ginkgoRandom(ginkgoMixSeed(seed, 0x7a3c19b5));
  const camZ = ginkgoCameraZ();
  const lastIndex = Math.floor((zones.far + camZ - R.firstZ) / R.spacing);
  const trees = [];
  for (let r = 0; r < R.rows.length; r++) {
    const side = R.rows[r];
    for (let i = 0; i <= lastIndex; i++) {
      const jx = (rand() - 0.5) * 2 * R.jitterX;
      const jz = (rand() - 0.5) * 2 * R.jitterZ;
      const height = T.minHeight + rand() * T.heightSpan;
      const crownBase = T.minCrownBase + rand() * T.crownBaseSpan;
      const crownRadius = T.minCrownRadius + rand() * T.crownRadiusSpan;
      const greenBias = Math.pow(rand(), 4.0) * 0.14 + 0.004;
      const yaw = rand() * Math.PI * 2;
      const girth = 0.92 + rand() * 0.16;
      const x = side * R.x + jx;
      const z = R.firstZ + i * R.spacing + R.stagger[r] + jz;   // 右列は半間隔ずらして、鏡写しの対称に見えないように
      const distance = z - camZ;
      const lod = ginkgoLodForDistance(distance, zones);
      if (lod === 'cull') continue;
      trees.push(Object.freeze({
        id: trees.length, rowIndex: r, side, x, z, distance, lod,
        height, crownBase, crownHeight: height - crownBase, crownRadius, greenBias, yaw, girth,
      }));
    }
  }
  return trees;
}

// 1 本の近景木が持つ扇形の葉の総数。右手前の 2 本だけ +54 枚で冠を密にする。
export function ginkgoFanBudget(tree) {
  const T = GINKGO_AVENUE.tree;
  if (!tree) return T.nearFans;
  const hero = tree.side > 0 && num(tree.distance, Infinity) <= T.heroDistance;
  return T.nearFans + (hero ? T.heroFanBonus : 0);
}

// 近景の木の樹冠を 9〜12 個の「葉の房」に分ける。房の間に空の抜けと枝の見える隙間を残す。
// 芯は小さめ（琥珀の影）にして、扇の葉を芯の外側へ広げる。粒（nearGrains）は枝の側で別に数える。
export function ginkgoClusters(tree, seed = GINKGO_AVENUE.seed) {
  if (!tree || tree.lod !== 'near') return [];
  const T = GINKGO_AVENUE.tree, H = GINKGO_AVENUE.road.halfWidth;
  const rand = ginkgoRandom(ginkgoMixSeed(seed, (tree.id * 7919 + 0x51f15eed) >>> 0));
  const n = T.nearClusters[0] + Math.floor(rand() * (T.nearClusters[1] - T.nearClusters[0] + 1));
  const crownFans = Math.max(n, ginkgoFanBudget(tree) - T.nearGrains);
  const base = Math.floor(crownFans / n), extra = crownFans - base * n;
  const clusters = [];
  for (let k = 0; k < n; k++) {
    const t = (k + 0.18 + rand() * 0.64) / n;
    const profile = ginkgoCrownProfile(t);
    const az = rand() * Math.PI * 2;
    const spread = 0.60 + 0.34 * rand();          // 房の広がり（m, 水平）
    const spreadY = 1.0 + 0.6 * rand();           // 房の広がり（m, 垂直）
    const coreRadius = spread * T.coreScale;
    let reach = tree.crownRadius * profile * (0.56 + 0.38 * rand());
    // 芯の縁が車道にかからないよう、道側へはみ出す分だけ幹寄りへ戻す（横方向の伸び |cos(az)| で割る）
    const cx0 = tree.x + Math.cos(az) * reach;
    const room = Math.abs(cx0) - H - T.corePad - coreRadius;
    const lateral = Math.abs(Math.cos(az));
    if (room < 0 && lateral > 1e-6) reach = Math.max(0, reach + room / lateral);
    else if (room < 0) reach = 0;
    clusters.push(Object.freeze({
      k, t, az, reach, spread, spreadY, coreRadius, leaves: base + (k < extra ? 1 : 0),
      x: tree.x + Math.cos(az) * reach, y: tree.crownBase + t * tree.crownHeight, z: tree.z + Math.sin(az) * reach,
    }));
  }
  return clusters;
}

// 枝：房と房の隙間の方位へ、幹から冠の外側へ斜めに伸ばす。明るい房の間から枝先が見える。
export function ginkgoBranchSpecs(tree, seed = GINKGO_AVENUE.seed) {
  if (!tree || tree.lod !== 'near') return [];
  const T = GINKGO_AVENUE.tree, H = GINKGO_AVENUE.road.halfWidth;
  const clusters = ginkgoClusters(tree, seed);
  const rb = ginkgoRandom(ginkgoMixSeed(seed, (tree.id * 131 + 0xb4a4c4) >>> 0));
  const specs = [];
  for (let k = 0; k < T.nearBranches; k++) {
    const tFrac = 0.12 + 0.72 * (k + 0.2 + rb() * 0.6) / T.nearBranches;
    const baseY = tree.crownBase + tFrac * tree.crownHeight;
    // 冠を一周する房の方位を並べ、同じ高さに近い大きな隙間の真ん中へ枝を通す。
    const TAU = Math.PI * 2, normAz = c => ((c.az % TAU) + TAU) % TAU;
    const order = clusters.slice().sort((a, b) => normAz(a) - normAz(b));
    let bestAz = normAz(order[0]) + Math.PI, bestGap = 0;
    for (let i = 0; i < order.length; i++) {
      const a = order[i], b = order[(i + 1) % order.length];
      const aN = normAz(a), bN = i === order.length - 1 ? normAz(order[0]) + TAU : normAz(b);
      const gap = bN - aN, mid = aN + gap / 2;
      const tMid = (a.t + b.t) / 2;
      const score = gap * (1 - 0.45 * Math.abs(tMid - tFrac));
      if (score > bestGap) { bestGap = score; bestAz = mid; }
    }
    let az = bestAz + (rb() - 0.5) * Math.min(0.16, bestGap * 0.2);
    const tilt = 0.95 + rb() * 0.38;               // 上向きに 40〜55° ほど
    const profile = ginkgoCrownProfile(tFrac);
    let len = Math.max(0.85, Math.min(2.85, tree.crownRadius * profile * (0.92 + 0.35 * rb())));
    const lateral = Math.abs(Math.cos(az)) * Math.sin(tilt);
    const clearance = H + 0.48;
    const room = Math.abs(tree.x) - clearance;      // 枝先を車道の外へ保つ
    if (room < 0) len = 0;
    else if (lateral > 1e-6 && lateral * len > room) len = room / lateral;
    len = Math.max(0, Math.min(len, 2.85));
    const dirX = Math.cos(az) * Math.sin(tilt), dirY = Math.cos(tilt), dirZ = Math.sin(az) * Math.sin(tilt);
    specs.push(Object.freeze({
      k, tFrac, baseY, az, tilt, len, dirX, dirY, dirZ,
      startX: tree.x + Math.cos(az) * 0.14, startZ: tree.z + Math.sin(az) * 0.14,
    }));
  }
  return Object.freeze(specs);
}

// 枝に透ける小さな金色の葉の粒（1 本 30 枚）。枝の外側半分に 4〜5 枚ずつ小さな房として寄せる。
export function ginkgoBranchGrains(tree, seed = GINKGO_AVENUE.seed) {
  if (!tree || tree.lod !== 'near') return [];
  const T = GINKGO_AVENUE.tree, H = GINKGO_AVENUE.road.halfWidth;
  const specs = ginkgoBranchSpecs(tree, seed);
  if (!specs.length) return [];
  const rg = ginkgoRandom(ginkgoMixSeed(seed, (tree.id * 2741 + 0x6a41e5) >>> 0));
  const grains = [];
  for (let i = 0; i < T.nearGrains; i++) {
    const s = specs[i % specs.length];
    const along = 0.52 + 0.42 * rg();
    const around = rg() * Math.PI * 2;
    const off = 0.07 + 0.25 * rg();
    let x = s.startX + s.dirX * s.len * along + Math.cos(around) * off;
    const y = Math.min(tree.crownBase + tree.crownHeight + 0.25, Math.max(tree.crownBase - 0.15,
      s.baseY + s.dirY * s.len * along + Math.sin(around) * off * 0.7));
    const z = s.startZ + s.dirZ * s.len * along + Math.sin(around) * off;
    if (Math.abs(x) < H + 0.5) x = (x < 0 ? -1 : 1) * (H + 0.5);
    const scale = 0.11 + 0.085 * rg();
    grains.push(Object.freeze({i, branch: i % specs.length, x, y, z, scale}));
  }
  return Object.freeze(grains);
}

// 扇形の葉の輪郭（葉の平面、付け根が原点、上方 +Y へ開く）。中央の切れ込みがあり、
// 縁は 28°〜152° の扇。return: [[x, y, 半径比], ...]。扇の中心ほど短い（切れ込み）。
export function ginkgoFanOutline(segments = 12) {
  const n = Math.max(4, Math.floor(num(segments, 12)));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const deg = 28 + (152 - 28) * i / n;
    const a = deg * Math.PI / 180;
    const notch = Math.max(0, 1 - Math.abs(deg - 90) / 12);   // 90° で 1、78°/102° で 0
    const r = 1 - 0.30 * notch;
    pts.push(Object.freeze([Math.cos(a) * r, Math.sin(a) * r, r]));
  }
  return Object.freeze(pts);
}

// 葉の色。greenChance の割合だけ薄い黄緑（green）を混ぜ、残りは暖かい黄・金・山吹。
export function ginkgoPickLeafColor(rand, greenChance = 0.16) {
  const g = clamp01(num(greenChance, 0.16));
  const list = (rand() < g) ? GINKGO_ART.green : GINKGO_ART.warm;
  const i = Math.min(list.length - 1, Math.floor(rand() * list.length));
  return list[i];
}

// 葉の面ごとの三段の金。exposure は 0..1（日差しの当たり具合と冠の中の外側・高さから出す）。
// 0.40 未満は琥珀の影、0.80 未満は陽の黄金、それ以上は淡い金。黄緑はごく薄く混ぜるだけ。
export function ginkgoPickTone(rand, exposure = 0.5, greenChance = 0.03) {
  const e = clamp01(num(exposure, 0.5)), g = clamp01(num(greenChance, 0.03));
  const list = rand() < g ? GINKGO_ART.green
    : e < 0.40 ? GINKGO_ART.amber
    : e < 0.80 ? GINKGO_ART.warm
    : GINKGO_ART.pale;
  const i = Math.min(list.length - 1, Math.floor(rand() * list.length));
  return list[i];
}

// 舞い落ちる葉の記述。8 枚の小さなプールを同じ周期で巡回させ、常時 3〜4 枚（最大 5 枚）
// だけが空中にある。各葉は周期の等間隔にずらして始まり、並木の奥を隠さない。
export function ginkgoLeafFall(seed = GINKGO_AVENUE.seed) {
  const L = GINKGO_AVENUE.leaf;
  const rand = ginkgoRandom(ginkgoMixSeed(seed, 0x1eaf9a11));
  const leaves = [];
  for (let i = 0; i < L.count; i++) {
    const cycle = L.cycle;
    const duration = L.minDuration + rand() * L.durationSpan;
    const startAt = L.firstStart + i * (L.cycle / L.count) + rand() * L.startJitter;
    const x0 = (rand() * 2 - 1) * L.corridor;
    const z0 = L.minZ + rand() * L.spanZ;
    const y0 = 11.2 + rand() * 2.4;
    const driftX = (rand() < 0.5 ? -1 : 1) * (0.45 + rand() * 0.85);
    const driftZ = (rand() * 2 - 1) * 0.45;
    const swayPhase = rand() * Math.PI * 2;
    const swayWaves = 1.0 + rand() * 0.9;
    const spin = (rand() < 0.5 ? -1 : 1) * (1.35 + rand() * 1.45);   // くるり：毎秒 1.4〜2.8rad
    const twirlPhase = rand() * Math.PI * 2;
    const flutter = 0.6 + rand() * 0.8;
    const scale = L.minScale + rand() * L.scaleSpan;
    const green = rand() < 0.06 ? 0.22 + rand() * 0.26 : rand() * 0.04;
    const color = ginkgoPickLeafColor(rand, green);
    leaves.push(Object.freeze({
      index: i, cycle, duration, startAt, x0, z0, y0, driftX, driftZ, swayPhase, swayWaves,
      spin, twirlPhase, flutter, scale, green, color,
    }));
  }
  return Object.freeze(leaves);
}

// 舞い落ちる葉 1 枚の姿勢（純関数）。cycle ごとに startAt から duration 秒だけ落ちる。
export function ginkgoLeafPose(leaf, time) {
  const t = num(time, 0);
  const local = ((t - leaf.startAt) % leaf.cycle + leaf.cycle) % leaf.cycle;
  if (local >= leaf.duration) {
    return {index: leaf.index, active: false, x: leaf.x0, y: 0, z: leaf.z0, yaw: 0, tiltX: 0, tiltZ: 0, scale: 0, u: 0};
  }
  const u = local / leaf.duration;
  const fall = u * u * 0.25 + u * 0.75;                        // ゆっくり沈んで、静かに着地
  const y = leaf.y0 - (leaf.y0 - 0.12) * fall;
  const wave = Math.sin(u * Math.PI * 2 * leaf.swayWaves + leaf.swayPhase);
  const x = leaf.x0 + leaf.driftX * wave * (0.35 + 0.65 * u);
  const z = leaf.z0 + leaf.driftZ * Math.sin(u * Math.PI * leaf.swayWaves + leaf.twirlPhase) * (0.3 + 0.7 * u);
  const yaw = leaf.spin * local + leaf.twirlPhase;
  const tiltX = 0.95 + 0.55 * Math.sin(u * Math.PI * 2 * leaf.flutter + leaf.twirlPhase);
  const tiltZ = 0.25 * Math.sin(u * Math.PI * 2 * leaf.flutter + leaf.swayPhase);
  return {index: leaf.index, active: true, x, y, z, yaw, tiltX, tiltZ, scale: leaf.scale, u};
}

export function ginkgoLeafStates(time, leaves = ginkgoLeafFall()) {
  return leaves.map(leaf => ginkgoLeafPose(leaf, time));
}

// 霞の濃さ。three の FogExp2 と同じ式（1 - exp(-(density * depth)^2)）。
export function ginkgoFogFactor(distance, density = GINKGO_ART.fogDensity) {
  const d = Math.max(0, num(distance)), k = Math.max(0, num(density));
  return 1 - Math.exp(-(k * d) * (k * d));
}

// ---------------------------------------------------------------------------
// URL と上書きからこの試遊の見え方を決める。
//   ?t=12.5  葉の時刻を固定（静止画）。?still=1 既定秒で静止。?run=1 で読み込み後すぐ少し走る。
// ---------------------------------------------------------------------------
export function ginkgoQueryPlan(search = '', overrides = {}) {
  const s = String(search ?? '');
  const m = /(?:^|[?&])t=(-?\d+(?:\.\d+)?)/i.exec(s);
  const t = m ? Number(m[1]) : null;
  const sec = t !== null && Number.isFinite(t) && t >= 0 ? t : null;
  const stillParam = /(?:^|[?&])still=1(?:&|$)/i.test(s);
  const runParam = /(?:^|[?&])run=1(?:&|$)/i.test(s);
  const overrideSeconds = overrides.seconds !== undefined && overrides.seconds !== null && Number.isFinite(Number(overrides.seconds))
    ? Math.max(0, Number(overrides.seconds)) : null;
  const fixed = sec !== null || stillParam || overrideSeconds !== null || overrides.still === true;
  const seconds = overrideSeconds !== null ? overrideSeconds : (sec !== null ? sec : GINKGO_AVENUE.stillTime);
  const auto = overrides.run !== undefined ? !!overrides.run : runParam;
  return Object.freeze({still: fixed, live: !fixed, seconds: fixed ? seconds : null, auto, search: s});
}

// 画面幅ごとの画角と右下の小ボタン。横 568×320 と 844×390 の両方で 44px 以上 56px 以下。
export function ginkgoLayout(width, height) {
  const base = lookoutLayout(width, height);
  const B = GINKGO_AVENUE.button;
  const compact = base.width <= B.compactWidth;
  const margin = Math.max(compact ? B.compactMargin : B.margin, base.margin);
  let size = Math.min(B.maxSize, compact ? B.compactSize : B.size, base.button.size);
  const room = Math.max(24, Math.min(base.width, base.height) - margin * 2);
  size = Math.min(size, room);
  const run = {size, margin, left: base.width - margin - size, top: base.height - margin - size, right: margin, bottom: margin};
  return {...base, compact, run};
}

// 通常運転視点。既存 .126 の見上げ progress=0 の姿勢をそのまま使う（運転席の後方・俯角 -10°）。
export function ginkgoCameraPose(drive, aspect = 16 / 9) {
  const pose = lookoutCameraPose(drive, 0, aspect);
  return {...pose, fov: num(aspect) < SALT_LOOKOUT.look.narrowAspect ? SALT_LOOKOUT.look.narrowFov : SALT_LOOKOUT.look.fov};
}

// ---------------------------------------------------------------------------
// 走行。まっすぐな並木道を +Z へ進み、舵は「車線内の横移動」だけ。向きは常に直線の消失点へ。
// ---------------------------------------------------------------------------
export function createGinkgoDriveState() {
  const s = GINKGO_AVENUE.start, R = GINKGO_AVENUE.road;
  return {x: s.x, z: s.z, y: R.top, heading: s.heading, speed: 0, steer: 0, odometer: 0, auto: false, autoLeft: 0};
}

// 「少し走る」ボタン。減モーション時は自動運転しない（手動の運転だけ）。
export function ginkgoAutoRequest(state, {reduced = false} = {}) {
  const base = {...state, auto: false, autoLeft: 0};
  if (reduced) return {...base, auto: false, autoLeft: 0};
  return {...state, auto: true, autoLeft: GINKGO_AVENUE.drive.autoDistance};
}

export const GINKGO_WIDE_LANE=Object.freeze({...GINKGO_AVENUE.lane,z1:4400});
export function stepGinkgoDrive(state, input = {}, dt = 0, lane = GINKGO_AVENUE.lane) {
  const D = GINKGO_AVENUE.drive, A = lane, S = GINKGO_AVENUE.start;
  const step = Math.max(0, num(dt));
  const manual = clamp(num(input?.throttle), -1, 1);
  const steer = clamp(num(input?.steer), -1, 1);
  let {x, z, heading, speed, odometer} = state;
  let nextSpeed = num(speed);
  let auto = !!state.auto, autoLeft = Math.max(0, num(state.autoLeft));
  if (manual < 0 && auto) {auto = false; autoLeft = 0;}      // ブレーキで自動走行は即座に降りる
  const throttle = manual !== 0 ? manual : (auto && autoLeft > 0 ? 1 : 0);
  heading = S.heading;                                        // 直線。消失点は常に正面
  let travelled = 0;
  if (step > 0) {
    if (throttle > 0) {
      nextSpeed = nextSpeed < -0.02
        ? Math.min(0, nextSpeed + D.brake * throttle * step)
        : Math.min(D.maxSpeed, nextSpeed + D.accel * throttle * step);
    } else if (throttle < 0) {
      nextSpeed = nextSpeed > 0.02
        ? Math.max(0, nextSpeed + D.brake * throttle * step)
        : Math.max(-D.maxReverse, nextSpeed + D.accel * throttle * step);
    } else {
      const drop = D.coast * step;
      nextSpeed = Math.abs(nextSpeed) <= drop ? 0 : nextSpeed - Math.sign(nextSpeed) * drop;
    }
    if (throttle === 0 && Math.abs(nextSpeed) < 0.0015) nextSpeed = 0;
    if (steer !== 0 && Math.abs(nextSpeed) > 0.02) {
      const grip = Math.min(1, Math.abs(nextSpeed) / D.laneSpeed);
      x += steer * D.laneRate * grip * Math.sign(nextSpeed) * step;
    }
    if (nextSpeed !== 0) {
      const fx = Math.sin(heading), fz = -Math.cos(heading);
      const nx = x + fx * nextSpeed * step, nz = z + fz * nextSpeed * step;
      const cx = clamp(nx, A.x0, A.x1), cz = clamp(nz, A.z0, A.z1);
      if (cz !== nz) {
        // 道の終端に届いたときだけ止まる。車線の端は沿って滑る（進行を止めない）。
        x = cx; z = cz; nextSpeed = 0;
      } else {
        x = cx; z = cz; travelled = Math.abs(nextSpeed) * step; odometer += nextSpeed * step;
      }
    }
    if (auto && autoLeft > 0) {
      autoLeft = Math.max(0, autoLeft - travelled);
      if (autoLeft === 0) auto = false;
    }
  }
  return {...state, x, z, y: GINKGO_AVENUE.road.top, heading, speed: nextSpeed, steer, odometer, auto, autoLeft};
}

const same = (a, b) => a === b || Math.abs(a - b) < 1e-12;

// 1フレーム分の状態遷移（純関数）。葉の時刻は「live かつ減モーションでない」ときだけ進む。
export function stepGinkgoAvenue(state, input = {}, dt = 0, {plan = null, reduced = false, visible = true, lane = GINKGO_AVENUE.lane} = {}) {
  const p = plan ?? ginkgoQueryPlan('');
  const beforeDrive = state.drive;
  const drive = stepGinkgoDrive(beforeDrive, input, dt, lane);
  const frozen = reduced || !p.live;
  const frozenTime = p.seconds ?? GINKGO_AVENUE.stillTime;
  const step = Math.max(0, num(dt));
  const time = frozen ? frozenTime : num(state.time, 0) + (visible ? step : 0);   // 画面が隠れている間は葉の時計も止める
  const driveChanged = !same(drive.x, beforeDrive.x) || !same(drive.z, beforeDrive.z) || !same(drive.y, beforeDrive.y)
    || !same(drive.heading, beforeDrive.heading) || !same(drive.speed, beforeDrive.speed) || !same(drive.steer, beforeDrive.steer)
    || drive.auto !== beforeDrive.auto || drive.autoLeft !== beforeDrive.autoLeft;
  const timeChanged = time !== num(state.time, 0);
  const moving = drive.speed !== 0 || drive.auto;
  const liveLeaves = !frozen;
  const wantsInput = Math.abs(num(input?.throttle)) > 1e-3 || Math.abs(num(input?.steer)) > 1e-3;
  // dt=0 の最初の 1 枚でも、入力が入っていれば次のフレームを予約する（動き出しで止まらない）
  const busy = visible && (moving || liveLeaves || wantsInput);
  return {drive, time, driveChanged, timeChanged, moving, liveLeaves, busy};
}

// ---------------------------------------------------------------------------
// フレームポンプ付きの進行役。onRender(snapshot) は描画側が渡す。
// live の間は葉が舞い続けるので動き続け、静止（?t=/?still=1）・減モーション・
// 画面非表示のときは、運転が動いている間だけ予約する。
// ---------------------------------------------------------------------------
export function createGinkgoLoop({
  plan = ginkgoQueryPlan(''), reduced = false, visible = true,
  requestFrame, cancelFrame = () => {}, onRender, runAtStart = null, lane = GINKGO_AVENUE.lane,
} = {}) {
  if (typeof requestFrame !== 'function' || typeof onRender !== 'function') {
    throw new TypeError('requestFrame と onRender が必要です');
  }
  let drive = createGinkgoDriveState();
  let time = plan.live ? 0 : (plan.seconds ?? GINKGO_AVENUE.stillTime);
  let input = {throttle: 0, steer: 0};
  let isReduced = !!reduced, isVisible = !!visible;
  let last = null, dirty = true, disposed = false, frames = 0, renders = 0, busyNow = false;
  const frozenNow = () => isReduced || !plan.live;
  const leafTimeNow = () => (frozenNow() ? (plan.seconds ?? GINKGO_AVENUE.stillTime) : time);
  const beginAuto = () => {
    if (isReduced) return false;
    drive = ginkgoAutoRequest({...drive, auto: false, autoLeft: 0}, {reduced: isReduced});
    return true;
  };
  if (plan.auto) beginAuto();

  const snapshot = () => ({
    frames, renders, pending: pump.pending, busy: busyNow,
    drive: {...drive}, time: leafTimeNow(), input: {...input},
    reduced: isReduced, visible: isVisible, live: plan.live && !isReduced, frozen: frozenNow(),
    moving: drive.speed !== 0 || drive.auto, plan,
  });

  function onFrame(now) {
    if (disposed) return false;
    const stamp = Number.isFinite(now) ? now : 0;
    const dt = last === null ? 0 : Math.min(GINKGO_AVENUE.maxStep, Math.max(0, (stamp - last) / 1000));
    last = stamp;
    const r = stepGinkgoAvenue({drive, time}, input, dt, {plan, reduced: isReduced, visible: isVisible, lane});
    drive = r.drive; time = r.time;
    frames++;
    if (dirty || r.driveChanged || r.timeChanged) {
      dirty = false; renders++;
      onRender(snapshot());
    }
    busyNow = r.busy;
    if (!r.busy) last = null;                 // 止まったら次の再開は dt=0 から
    return r.busy;
  }

  const pump = createFramePump({requestFrame, cancelFrame, onFrame});

  function request() { dirty = true; pump.request(); }

  return {
    request,
    setInput(next = {}) {
      const throttle = clamp(num(next.throttle), -1, 1), steer = clamp(num(next.steer), -1, 1);
      if (throttle === input.throttle && steer === input.steer) return;
      input = {throttle, steer};
      request();
    },
    redraw(){dirty=true;request();},
    cancelRun(){drive={...drive,auto:false,autoLeft:0};dirty=true;request();},
    pressRun() {
      if (isReduced || !beginAuto()) return false;
      request();
      return true;
    },
    setReduced(next) {
      const v = !!next;
      if (v === isReduced) return;
      isReduced = v;
      if (v) {drive = {...drive, auto: false, autoLeft: 0}; time = leafTimeNow();}
      last = null; dirty = true; request();
    },
    setVisible(next) {
      const v = !!next;
      if (v === isVisible) return;
      isVisible = v;
      if (v) {last = null; request();}
    },
    dispose() { disposed = true; pump.dispose(); },
    get frames() { return frames; },
    get renders() { return renders; },
    get pending() { return pump.pending; },
    get busy() { return busyNow; },
    get drive() { return {...drive}; },
    get time() { return leafTimeNow(); },
    get reduced() { return isReduced; },
    get visible() { return isVisible; },
    get live() { return plan.live && !isReduced; },
    get frozen() { return frozenNow(); },
    snapshot,
  };
}

// 葉の記述と並木をまとめて読むための小さな見取り図（検査と QA 用）。
export function ginkgoSummary(seed = GINKGO_AVENUE.seed) {
  const trees = ginkgoTrees(seed);
  const count = lod => trees.filter(t => t.lod === lod).length;
  return Object.freeze({
    seed, trees: trees.length, near: count('near'), mid: count('mid'), far: count('far'),
    leaves: GINKGO_AVENUE.leaf.count, roadLength: GINKGO_AVENUE.road.z1 - GINKGO_AVENUE.road.z0,
    fogAtFar: ginkgoFogFactor(GINKGO_AVENUE.zones.far - ginkgoCameraZ()),
    stillTime: GINKGO_AVENUE.stillTime,
  });
}

export {wrap01 as ginkgoWrap01};
