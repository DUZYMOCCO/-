// 滝ランドマークと空間音源クエリ（Wave 3 Track 1）。
//
// - planWaterfalls: Three.js 非依存の純データ配置。境界川の下流段差と東の原生林の
//   渓谷に、地形へ自然に接地する滝を決定論的に置く。道路・造成パッド・水面・
//   スタート直近は厳格に除外し、map.boxes には一切触れない。
// - nearestWaterSoundSource: 毎フレーム呼ばれる超軽量純関数。境界川・池・湖・滝への
//   最短距離と、プレイヤーから水源へ向かう単位ベクトルを返す（左右ステレオ定位用）。
// - createWaterfallVisuals: 滝の見た目を 3 ドローコール以内（苔岩 InstancedMesh /
//   落下する水膜 ShaderMaterial / 水しぶき Points）に収める。
//
// 座標系は世界単位メートル、北は -Z。滝の yaw は「水流が落ちて流れて行く向き」で、
// 下流方向 = (sin(yaw), cos(yaw))。水面・川は sky_water.mjs / terrain.mjs の正本に従う。

import { WATER_Y } from './terrain.mjs?v=96';
import { applyHeightFog } from './render_profile.mjs?v=113';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const finiteOr = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export const WATERFALL_DEFAULT_SEED = 0x7a7e4f11;
/** 滝の幅（m）。 */
export const WATERFALL_MIN_WIDTH = 4.2;
export const WATERFALL_MAX_WIDTH = 6.5;
/** 滝の落差（m）。 */
export const WATERFALL_MIN_HEIGHT = 5.5;
export const WATERFALL_MAX_HEIGHT = 9.5;
/** 滝壺の半径（m）。 */
export const WATERFALL_MIN_POOL = 5.5;
export const WATERFALL_MAX_POOL = 8.0;
/** 幹線道路からの最低離隔（m）。 */
export const WATERFALL_ROAD_CLEARANCE = 16;
/** 造成パッドの縁からの追加マージン（m）。 */
export const WATERFALL_PAD_MARGIN = 3.5;
/** スタート地点直近の除外半径（m）。 */
export const WATERFALL_START_CLEARANCE = 24;
/** 2 箇所配置に必要な half（m）。 */
export const WATERFALL_DUAL_HALF = 240;

const SPRAY_PER_FALL = 60;

function makeRng(seed = WATERFALL_DEFAULT_SEED) {
  let s = (Number.isFinite(seed) ? seed : WATERFALL_DEFAULT_SEED) >>> 0;
  if (!s) s = WATERFALL_DEFAULT_SEED;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 池・湖の楕円（margin 拡張込み）の内側かどうか。 */
function insideBasin(x, z, basin, margin) {
  if (!basin || !Number.isFinite(basin.x) || !Number.isFinite(basin.rx)) return false;
  const rx = basin.rx + margin, rz = finiteOr(basin.rz, basin.rx) + margin;
  if (rx <= 0 || rz <= 0) return true;
  const dx = (x - basin.x) / rx, dz = (z - basin.z) / rz;
  return dx * dx + dz * dz < 1;
}

/** 造成パッド（正規化済み形式）の縁 + margin の内側かどうか。 */
function insideAnyPad(x, z, pads, margin = WATERFALL_PAD_MARGIN) {
  if (!Array.isArray(pads)) return false;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    if (p.shape === 'rect') {
      const hw = finiteOr(p.hw, finiteOr(p.w, 6) * 0.5);
      const hd = finiteOr(p.hd, finiteOr(p.d, 6) * 0.5);
      if (Math.abs(x - p.x) < hw + margin && Math.abs(z - p.z) < hd + margin) return true;
    } else if (Math.hypot(x - p.x, z - p.z) < finiteOr(p.r, 5) + margin) {
      return true;
    }
  }
  return false;
}

/**
 * 滝を置ける地面か（純関数）。terrain が無い場合は位置の数値検証だけ行う。
 */
function siteClear({ x, z, half, terrain, basins, ignoreBasinMargin = 0 }) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const reach = half - 30;
  if (Math.abs(x) > reach || Math.abs(z) > reach) return false;
  if (Math.hypot(x, z) < WATERFALL_START_CLEARANCE) return false;
  if (terrain) {
    if (typeof terrain.roadDistance === 'function' && terrain.roadDistance(x, z) < WATERFALL_ROAD_CLEARANCE) return false;
    if (insideAnyPad(x, z, terrain.pads)) return false;
  }
  for (let i = 0; i < basins.length; i++) {
    if (insideBasin(x, z, basins[i], ignoreBasinMargin)) return false;
  }
  return true;
}

/** 地形勾配から下り方向（水流の向き）を求める。 */
function downhillOf(terrain, x, z) {
  if (terrain && typeof terrain.normalAt === 'function') {
    const n = terrain.normalAt(x, z, 0.6);
    const gx = finiteOr(n.gx, 0), gz = finiteOr(n.gz, 0);
    const m = Math.hypot(gx, gz);
    if (m > 1e-4) return { x: -gx / m, z: -gz / m };
  }
  // 地形が無い／平坦: 世界の中心から外へ流す。
  const r = Math.hypot(x, z) || 1;
  return { x: x / r, z: z / r };
}

/** 下り方向へ 9m 進んだときの落差（m）。地形が無ければ 0。 */
function fallDropAt(terrain, x, z, dir) {
  if (!terrain || typeof terrain.heightAt !== 'function') return 0;
  const h0 = terrain.heightAt(x, z);
  const h1 = terrain.heightAt(x + dir.x * 9, z + dir.z * 9);
  if (!Number.isFinite(h0) || !Number.isFinite(h1)) return 0;
  return Math.max(0, h0 - h1);
}

/** 1 滝ぶんのパラメータを寸法レンジへ丸める。 */
function sizeWaterfall(rng, widthHint, heightHint) {
  const width = clamp(finiteOr(widthHint, 5.2), WATERFALL_MIN_WIDTH, WATERFALL_MAX_WIDTH);
  const height = clamp(finiteOr(heightHint, 7), WATERFALL_MIN_HEIGHT, WATERFALL_MAX_HEIGHT);
  const poolRadius = clamp(width + 1.6 + rng() * 0.9, WATERFALL_MIN_POOL, WATERFALL_MAX_POOL);
  return { width, height, poolRadius };
}

/**
 * 滝ランドマークを決定論的に配置する（純データ・Three.js 非依存）。
 *
 * 1. 東の原生林の高台（half>=240 のとき）: 東〜北東の外周を粗くスキャンし、
 *    勾配のある高台の高スコア地点へ渓谷滝を置く。落差は実測 9m 先の落差から決める。
 * 2. 境界川の下流（river があるとき）: 南湖へ注ぐ直前の区間で、川幅ぶん外側の
 *    一段高い岸を選び、川へ落ちる段差滝を置く。
 * river が無く half<240 のときは原生林滝 1 箇所だけを返す。
 *
 * @param {{half?:number, terrain?:object, pond?:object, lakes?:Array, river?:object, seed?:number}} opts
 * @returns {{waterfalls:Array, count:number, half:number}}
 *   各滝は { id, name, x, y, z, yaw, width, height, poolRadius }。
 *   y は滝壺の基準高さ（terrain.heightAt(x, z) と WATER_Y の高い方）。
 */
export function planWaterfalls({ half = 600, terrain = null, pond = null, lakes = [], river = null, seed = WATERFALL_DEFAULT_SEED } = {}) {
  const safeHalf = Number.isFinite(Number(half)) && Number(half) > 0 ? Number(half) : 600;
  const rng = makeRng(finiteOr(seed, WATERFALL_DEFAULT_SEED));
  const basins = [];
  if (pond) basins.push(pond);
  if (Array.isArray(lakes)) for (const l of lakes) if (l) basins.push(l);
  const hasHeight = typeof terrain?.heightAt === 'function';
  const heightOf = (x, z) => (hasHeight ? finiteOr(terrain.heightAt(x, z), WATER_Y) : WATER_Y);
  const poolY = (x, z) => Math.max(heightOf(x, z), WATER_Y);
  const sections = Array.isArray(river?.sections) && river.sections.length > 1 ? river.sections : null;

  const waterfalls = [];

  // ── 1. 東の原生林の渓谷滝 ───────────────────────────────
  const wantForest = safeHalf >= WATERFALL_DUAL_HALF || !sections;
  if (wantForest) {
    let best = null;
    const rInner = Math.max(120, safeHalf * 0.52), rOuter = safeHalf - 70;
    for (let ai = -4; ai <= 4; ai++) {
      const ang = (ai / 4) * (Math.PI / 4.4); // 東 ±41°
      const ca = Math.cos(ang), sa = Math.sin(ang);
      for (let ri = 0; ri < 7; ri++) {
        const rad = rInner + (rOuter - rInner) * (ri / 6);
        const x = ca * rad, z = sa * rad;
        if (!siteClear({ x, z, half: safeHalf, terrain, basins })) continue;
        const h = heightOf(x, z);
        if (h < WATER_Y + 0.3) continue;
        const slope = terrain && typeof terrain.normalAt === 'function'
          ? finiteOr(terrain.normalAt(x, z, 0.6).slope, 0) : 0;
        if (slope > 0.55) continue;
        const dir = downhillOf(terrain, x, z);
        const drop = fallDropAt(terrain, x, z, dir);
        // 川からの音と紛れない「森の奥」かつ高台・勾配・落差のある所を好む。
        // 同点は走査順で安定に決まるので決定論的。
        const inland = Math.abs(rad - safeHalf * 0.66);
        const score = h * 1.2 + slope * 7 + drop * 2.6 - inland * 0.28;
        if (!best || score > best.score) best = { x, z, y: h, dir, drop, score };
      }
    }
    if (!best) {
      const rad = safeHalf * 0.7;
      const x = rad * Math.cos(-0.7), z = rad * Math.sin(-0.7);
      best = { x, z, y: poolY(x, z), dir: { x: Math.cos(-0.7), z: Math.sin(-0.7) }, drop: 0 };
    }
    const size = sizeWaterfall(rng, 4.9 + rng() * 1.1, 4.9 + best.drop * 1.15 + rng() * 0.8);
    waterfalls.push({
      id: 'forest_gorge',
      name: '原生林の渓谷滝',
      x: best.x,
      y: poolY(best.x, best.z),
      z: best.z,
      yaw: Math.atan2(best.dir.x, best.dir.z),
      width: size.width,
      height: size.height,
      poolRadius: size.poolRadius,
    });
  }

  // ── 2. 境界川が南湖へ注ぐ直前の段差滝 ───────────────────
  if (sections) {
    let best = null;
    const n = sections.length;
    for (let i = Math.floor((n - 1) * 0.55); i < n; i++) {
      const s = sections[i];
      if (!Number.isFinite(s.x) || !Number.isFinite(s.z) || !s.flow) continue;
      const nx = -s.flow[1], nz = s.flow[0];
      const w = Math.max(
        Math.hypot(s.left[0] - s.x, s.left[1] - s.z),
        Math.hypot(s.right[0] - s.x, s.right[1] - s.z),
      );
      const off = Math.max(w, 3.6) + 3.4;
      for (let side = -1; side <= 1; side += 2) {
        const x = s.x + nx * side * off, z = s.z + nz * side * off;
        if (!siteClear({ x, z, half: safeHalf, terrain, basins })) continue;
        const h = heightOf(x, z);
        if (h < WATER_Y + 0.25 || h > WATER_Y + 6.5) continue;
        const slope = terrain && typeof terrain.normalAt === 'function'
          ? finiteOr(terrain.normalAt(x, z, 0.6).slope, 0) : 0;
        if (slope > 0.6) continue;
        // 川面より少し高い岸（段差を作れる高さ）を好む。
        const score = (h - WATER_Y) * 2.4 - Math.abs(slope - 0.14) * 2 + (i / n) * 0.4;
        if (!best || score > best.score) {
          best = {
            x, z, score,
            y: poolY(x, z),
            dir: { x: s.x - x, z: s.z - z },
          };
        }
      }
    }
    if (best) {
      const m = Math.hypot(best.dir.x, best.dir.z) || 1;
      const size = sizeWaterfall(rng, 4.4 + rng() * 1.2, 5.4 + rng() * 2.6);
      waterfalls.push({
        id: 'river_cascade',
        name: '南湖へ落ちる段差滝',
        x: best.x,
        y: best.y,
        z: best.z,
        yaw: Math.atan2(best.dir.x / m, best.dir.z / m),
        width: size.width,
        height: size.height,
        poolRadius: size.poolRadius,
      });
    }
  }

  return { waterfalls, count: waterfalls.length, half: safeHalf };
}

/**
 * プレイヤー位置から最寄りの水源までの距離と方向を返す（毎フレーム用・純関数）。
 *
 * 返り値の riverDist は境界川の中心線（線分距離）と pond / lakes 岸辺距離の最小値、
 * waterfallDist は最寄りの滝までの距離。どちらも該当なしなら Infinity。
 * riverDirX/Z・waterfallDirX/Z はプレイヤーから最寄りの水源へ向かう単位ベクトル
 * （距離 0 のときは 0,0）。NaN 入力でも安全。
 *
 * @param {number} x プレイヤー X
 * @param {number} z プレイヤー Z
 * @param {{river?:object, waterfalls?:Array, pond?:object, lakes?:Array}} opts
 * @returns {{riverDist:number, riverDirX:number, riverDirZ:number,
 *            waterfallDist:number, waterfallDirX:number, waterfallDirZ:number,
 *            waterfallId:(string|null)}}
 */
export function nearestWaterSoundSource(x, z, opts = {}) {
  const out = {
    riverDist: Infinity,
    riverDirX: 0,
    riverDirZ: 0,
    waterfallDist: Infinity,
    waterfallDirX: 0,
    waterfallDirZ: 0,
    waterfallId: null,
  };
  const px = Number(x), pz = Number(z);
  if (!Number.isFinite(px) || !Number.isFinite(pz)) return out;
  const o = opts && typeof opts === 'object' ? opts : {};

  // ── 境界川（中心線の線分距離）──
  let bestD = Infinity, bx = 0, bz = 0;
  const sections = o.river?.sections;
  if (Array.isArray(sections) && sections.length > 0) {
    if (sections.length === 1) {
      const s = sections[0];
      if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) {
        bestD = Math.hypot(px - s.x, pz - s.z);
        bx = s.x; bz = s.z;
      }
    }
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], b = sections[i];
      if (!a || !b) continue;
      const ax = a.x, az = a.z;
      const dx = b.x - ax, dz = b.z - az;
      const lenSq = dx * dx + dz * dz;
      let t = lenSq > 0 ? ((px - ax) * dx + (pz - az) * dz) / lenSq : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const cx = ax + dx * t, cz = az + dz * t;
      const d = Math.hypot(px - cx, pz - cz);
      if (d < bestD) { bestD = d; bx = cx; bz = cz; }
    }
  }

  // ── 池・湖の岸辺（楕円の外周）──
  const basins = [];
  if (o.pond) basins.push(o.pond);
  if (Array.isArray(o.lakes)) for (let i = 0; i < o.lakes.length; i++) if (o.lakes[i]) basins.push(o.lakes[i]);
  for (let i = 0; i < basins.length; i++) {
    const b = basins[i];
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.z) || !Number.isFinite(b.rx)) continue;
    const rx = b.rx, rz = finiteOr(b.rz, b.rx);
    if (rx <= 0 || rz <= 0) continue;
    const dx = px - b.x, dz = pz - b.z;
    const e = Math.hypot(dx / rx, dz / rz);
    if (e < 1e-6) { if (0 < bestD) { bestD = 0; bx = px; bz = pz; } continue; }
    const radial = Math.hypot(dx, dz);
    const d = e <= 1 ? 0 : radial * (1 - 1 / e);
    if (d < bestD) {
      bestD = d;
      if (e <= 1) { bx = px; bz = pz; }
      else {
        const k = 1 / e;
        bx = b.x + dx * k;
        bz = b.z + dz * k;
      }
    }
  }
  if (bestD !== Infinity) {
    out.riverDist = bestD;
    const m = Math.hypot(bx - px, bz - pz);
    if (bestD > 0 && m > 0) {
      out.riverDirX = (bx - px) / m;
      out.riverDirZ = (bz - pz) / m;
    }
  }

  // ── 滝 ──
  const falls = Array.isArray(o.waterfalls) ? o.waterfalls : null;
  if (falls) {
    let wd = Infinity, wx = 0, wz = 0, wid = null;
    for (let i = 0; i < falls.length; i++) {
      const f = falls[i];
      if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.z)) continue;
      const d = Math.hypot(px - f.x, pz - f.z);
      if (d < wd) { wd = d; wx = f.x; wz = f.z; wid = f.id ?? null; }
    }
    if (wd !== Infinity) {
      out.waterfallDist = wd;
      out.waterfallId = wid;
      if (wd > 0) {
        out.waterfallDirX = (wx - px) / wd;
        out.waterfallDirZ = (wz - pz) / wd;
      }
    }
  }
  return out;
}

// ─── 3D ビジュアル ──────────────────────────────────────────

/** 滝プランから滝の配列を取り出す（配列 / {waterfalls} / null に対応）。 */
function fallListOf(plan) {
  const list = Array.isArray(plan) ? plan : Array.isArray(plan?.waterfalls) ? plan.waterfalls : [];
  return list.filter(
    (f) => f && Number.isFinite(f.x) && Number.isFinite(f.z)
      && Number.isFinite(f.width) && f.width > 0
      && Number.isFinite(f.height) && f.height > 0,
  );
}

/** 苔岩の崖＋岩壁＋滝壺の縁岩をまとめた低ポリ岩メッシュ用ジオメトリ。 */
function makeRockGeometry(T) {
  if (typeof T.IcosahedronGeometry === 'function') return new T.IcosahedronGeometry(1, 0);
  return new T.BoxGeometry(1.6, 1.2, 1.6);
}

/** 落下する水膜（滝ごとにリボン面を連結した 1 ジオメトリ）。 */
function makeWaterGeometry(T, falls) {
  const ROWS = 9;
  const pos = [], uv = [], idx = [];
  for (const f of falls) {
    const yaw = finiteOr(f.yaw, 0);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    // 下流方向に直交する横方向（右）
    const sxz = Math.cos(yaw), szx = -Math.sin(yaw);
    const h = f.height, w = f.width;
    const baseY = finiteOr(f.y, WATER_Y);
    const base = pos.length / 3;
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS;
      const back = 0.34 * h * Math.pow(1 - t, 1.35);
      const bow = 0.14 * h * Math.sin(Math.PI * t);
      const cx = f.x - dx * back + dx * bow;
      const cz = f.z - dz * back + dz * bow;
      const cy = baseY + h * (1 - t) - 0.014 * h * Math.sin(Math.PI * t);
      const halfW = w * 0.5 * (1 - 0.16 * t);
      pos.push(cx - sxz * halfW, cy, cz - szx * halfW);
      pos.push(cx + sxz * halfW, cy, cz + szx * halfW);
      uv.push(0, t, 1, t);
    }
    for (let r = 0; r < ROWS; r++) {
      const a = base + r * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/** 水しぶき粒子（滝壺の着水点まわりに広がる）。 */
function makeSprayGeometry(T, falls) {
  const count = falls.length * SPRAY_PER_FALL;
  const pos = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const dir = new Float32Array(count * 2);
  const size = new Float32Array(count);
  const rng = makeRng(WATERFALL_DEFAULT_SEED ^ 0x51a7);
  let i = 0;
  for (const f of falls) {
    const baseY = finiteOr(f.y, WATER_Y);
    const r = finiteOr(f.poolRadius, 6) * 0.55;
    for (let k = 0; k < SPRAY_PER_FALL; k++) {
      const a = rng() * TAU;
      const rr = r * Math.sqrt(rng());
      pos[i * 3] = f.x + Math.cos(a) * rr;
      pos[i * 3 + 1] = baseY + 0.12 + rng() * 0.3;
      pos[i * 3 + 2] = f.z + Math.sin(a) * rr;
      phase[i] = rng();
      dir[i * 2] = Math.cos(a) * 0.6;
      dir[i * 2 + 1] = Math.sin(a) * 0.6;
      size[i] = 0.5 + rng() * 0.9;
      i++;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aPhase', new T.Float32BufferAttribute(phase, 1));
  geo.setAttribute('aDir', new T.Float32BufferAttribute(dir, 2));
  geo.setAttribute('aSize', new T.Float32BufferAttribute(size, 1));
  geo.computeBoundingSphere();
  return geo;
}

const WATER_VERT = /* glsl */`
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const WATER_FRAG = /* glsl */`
  uniform float uTime;
  uniform float uNight;
  varying vec2 vUv;
  varying float vDepth;

  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
      mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    // 縦へ流れる筋（下へ落ちるので uv.y は上→下で増える）。
    float scroll = vUv.y * 3.4 - uTime * 1.45;
    float bands = noise2(vec2(vUv.x * 7.0 + scroll * 0.35, scroll));
    float streak = smoothstep(0.32, 0.92, bands);
    float foam = smoothstep(0.62, 0.98, vUv.y);          // 着水点の白泡
    float threads = 0.35 + 0.65 * smoothstep(0.02, 0.12, abs(fract(vUv.x * 9.0 + scroll * 0.08) - 0.5));
    float body = 0.55 + 0.45 * streak * threads;
    vec3 day = mix(vec3(0.66, 0.79, 0.84), vec3(0.96, 0.99, 1.0), body);
    vec3 night = mix(vec3(0.10, 0.16, 0.24), vec3(0.42, 0.55, 0.72), body);
    vec3 col = mix(day, night, clamp(uNight, 0.0, 1.0));
    col = mix(col, vec3(0.94, 0.97, 1.0) * mix(1.0, 0.55, uNight), foam * 0.55);

    float edge = smoothstep(0.0, 0.10, vUv.x) * smoothstep(0.0, 0.10, 1.0 - vUv.x);
    float fade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
    float dist = 1.0 - smoothstep(150.0, 340.0, vDepth);
    float alpha = edge * (0.55 + 0.45 * body) * (0.70 + 0.30 * fade) * dist;
    alpha = clamp(alpha + foam * 0.12 * edge, 0.0, 0.95);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const SPRAY_VERT = /* glsl */`
  attribute float aPhase;
  attribute vec2 aDir;
  attribute float aSize;
  uniform float uTime;
  varying float vLife;
  varying float vSize;
  void main() {
    float speed = 0.30 + aSize * 0.16;
    float life = fract(uTime * speed + aPhase);
    vLife = life;
    vSize = aSize;
    float rise = life * (2.2 + aSize * 1.6);
    vec3 p = position;
    p.y += rise;
    p.xz += aDir * (life * 1.15 * aSize);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float grow = 0.5 + life * 0.9;
    float worldSize = 0.26 + aSize * 0.22;
    gl_PointSize = clamp(worldSize * grow * (520.0 / max(1.0, -mv.z)), 1.0, 72.0);
  }
`;

const SPRAY_FRAG = /* glsl */`
  uniform float uNight;
  varying float vLife;
  varying float vSize;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.06, d);
    float fade = sin(3.14159 * vLife);
    float a = soft * fade * (0.26 + 0.24 * vSize);
    vec3 day = vec3(0.92, 0.96, 1.0);
    vec3 night = vec3(0.34, 0.46, 0.62);
    vec3 col = mix(day, night, clamp(uNight, 0.0, 1.0));
    gl_FragColor = vec4(col, a);
  }
`;

/**
 * 滝の見た目を作る（合計 3 ドローコール以内・map.boxes 増 0）。
 *
 * 1. 苔岩の崖＋左右の岩壁＋滝壺の縁岩（1 InstancedMesh・applyHeightFog）
 * 2. 落下する水膜＋白泡（1 Mesh・ShaderMaterial）
 * 3. 滝壺の波紋と水しぶきミスト（1 THREE.Points・各滝 60 粒）
 *
 * @param {object} T Three.js 名前空間
 * @param {object} parent 追加先（Group / Scene）。null でも安全。
 * @param {object|Array} plan planWaterfalls の戻り値（または滝配列）。null / 空でも安全。
 * @returns {{root:object|null, counts:object, meshes:Array, uniforms:object|null, update:Function, dispose:Function}}
 */
export function createWaterfallVisuals(T, parent, plan) {
  const falls = fallListOf(plan);
  const emptyCounts = () => ({ waterfalls: falls.length, rocks: 0, spray: falls.length * SPRAY_PER_FALL, drawCalls: 0 });

  if (!T || typeof T.Group !== 'function' || typeof T.BufferGeometry !== 'function'
    || typeof T.MeshStandardMaterial !== 'function' || typeof T.ShaderMaterial !== 'function') {
    return { root: null, counts: emptyCounts(), meshes: [], uniforms: null, update() {}, dispose() {} };
  }

  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
  };

  const root = new T.Group();
  root.name = 'Boundary City waterfalls';
  if (parent && typeof parent.add === 'function') parent.add(root);

  let alive = true;
  let elapsed = 0;
  const meshes = [];
  const disposables = [];
  const counts = emptyCounts();

  if (falls.length) {
    const dummy = typeof T.Object3D === 'function' ? new T.Object3D() : null;
    const color = typeof T.Color === 'function' ? new T.Color() : null;

    // ── 1. 苔岩の崖＋岩壁＋縁岩 ──
    const rockSpecs = [];
    const rockRng = makeRng(WATERFALL_DEFAULT_SEED ^ 0x2b17);
    for (const f of falls) {
      const yaw = finiteOr(f.yaw, 0);
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      const sx = Math.cos(yaw), sz = -Math.sin(yaw);
      const h = f.height, w = f.width;
      const baseY = finiteOr(f.y, WATER_Y);
      const pr = finiteOr(f.poolRadius, 6);
      // 背後の崖（滝の真後ろに積む）
      const cliffRows = 5;
      for (let i = 0; i < cliffRows; i++) {
        const t = i / (cliffRows - 1);
        const bw = w * (1.05 - 0.25 * t) * (0.75 + rockRng() * 0.5);
        rockSpecs.push({
          x: f.x - dx * (1.35 + t * 0.5) + sx * (rockRng() - 0.5) * w * 0.5,
          y: baseY + h * t * 0.86 + h * 0.10,
          z: f.z - dz * (1.35 + t * 0.5) + sz * (rockRng() - 0.5) * w * 0.5,
          sx: bw * 0.5, sy: h * 0.30, sz: 2.4 + rockRng() * 1.2,
          ry: rockRng() * TAU,
        });
      }
      // 左右の岩壁
      for (let side = -1; side <= 1; side += 2) {
        rockSpecs.push({
          x: f.x + sx * side * (w * 0.62) - dx * 0.9,
          y: baseY + h * 0.42,
          z: f.z + sz * side * (w * 0.62) - dz * 0.9,
          sx: 1.5 + rockRng() * 0.8, sy: h * 0.46, sz: 2.2 + rockRng() * 0.9,
          ry: rockRng() * TAU,
        });
      }
      // 滝壺の縁岩（着水点まわりに半円で置く）
      const rim = 7;
      for (let i = 0; i < rim; i++) {
        const a = (i / rim) * TAU + rockRng() * 0.4;
        const rr = pr * (0.92 + rockRng() * 0.16);
        rockSpecs.push({
          x: f.x + Math.cos(a) * rr,
          y: baseY - 0.15 + rockRng() * 0.25,
          z: f.z + Math.sin(a) * rr,
          sx: 0.9 + rockRng() * 0.9, sy: 0.7 + rockRng() * 0.7, sz: 0.9 + rockRng() * 0.9,
          ry: rockRng() * TAU,
        });
      }
    }

    const rockGeo = makeRockGeometry(T);
    const rockMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.35,
    });
    applyHeightFog(rockMat);
    const rockMesh = typeof T.InstancedMesh === 'function'
      ? new T.InstancedMesh(rockGeo, rockMat, rockSpecs.length)
      : new T.Mesh(rockGeo, rockMat);
    rockMesh.name = 'Waterfall mossy rocks';
    rockMesh.frustumCulled = false;
    if (typeof T.InstancedMesh === 'function' && dummy) {
      const mossy = [0x2f4432, 0x3a5137, 0x44583c, 0x2b3c2c, 0x516045];
      for (let i = 0; i < rockSpecs.length; i++) {
        const s = rockSpecs[i];
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.scale.set(s.sx, s.sy, s.sz);
        dummy.updateMatrix();
        rockMesh.setMatrixAt(i, dummy.matrix);
        if (color && typeof rockMesh.setColorAt === 'function') {
          rockMesh.setColorAt(i, color.setHex(mossy[i % mossy.length]));
        }
      }
      rockMesh.instanceMatrix.needsUpdate = true;
      if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
    }
    root.add(rockMesh);
    meshes.push(rockMesh);
    disposables.push(rockGeo, rockMat);
    counts.rocks = rockSpecs.length;

    // ── 2. 落下する水膜 ──
    const waterGeo = makeWaterGeometry(T, falls);
    const waterMat = new T.ShaderMaterial({
      uniforms,
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide ?? 2,
    });
    const waterMesh = new T.Mesh(waterGeo, waterMat);
    waterMesh.name = 'Waterfall water sheet';
    waterMesh.frustumCulled = false;
    waterMesh.renderOrder = 2;
    root.add(waterMesh);
    meshes.push(waterMesh);
    disposables.push(waterGeo, waterMat);

    // ── 3. 水しぶき ──
    if (typeof T.Points === 'function' && typeof T.PointsMaterial !== 'undefined') {
      const sprayGeo = makeSprayGeometry(T, falls);
      const sprayMat = new T.ShaderMaterial({
        uniforms,
        vertexShader: SPRAY_VERT,
        fragmentShader: SPRAY_FRAG,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending ?? 2,
      });
      const spray = new T.Points(sprayGeo, sprayMat);
      spray.name = 'Waterfall spray';
      spray.frustumCulled = false;
      spray.renderOrder = 3;
      root.add(spray);
      meshes.push(spray);
      disposables.push(sprayGeo, sprayMat);
    }
    counts.drawCalls = meshes.length;
  }

  function update(dt = 0, clock = null, playerPos = null) {
    void playerPos;
    if (!alive) return;
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    elapsed += step;
    uniforms.uTime.value = elapsed;
    const night = Number(clock?.night ?? clock?.nightFactor ?? clock?.darkness);
    if (Number.isFinite(night)) uniforms.uNight.value = clamp(night, 0, 1);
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
