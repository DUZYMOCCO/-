// 安全地帯・室内セーフハウス「黄金の夕陽差し込みセット」（十三機兵防衛圏風・廃校の教室拠点）。
//
// 設計:
// - 配置・室内判定・フェード・時間帯パレットは Three.js 非依存の純データ／純関数。
//   Node（document 無し）でも import・テストできる。描画だけが createSafehouseClassroom。
// - 位置は実マップ（frontier_map.mjs の buildFrontierMap）を走査して選んだ空き地。
//   中央核 (18, -5)、幅 13.5m × 奥行 9.2m × 天井 3.8m。最寄りの既存コライダーまで 9.5m、
//   住宅集落まで 16.6m、旧国道・道路・池・丘・ランドマーク・獣道のいずれにも触れない。
//   スタート (0, 6) から北面の扉 (19.4, -9.6) まで 24.9m、途中に障害物は無い。
// - ドローコールは合計 9（シェル1 / 窓外グロー1 / 枝葉1 / カーテン1 / 家具1 / 光の筋1 /
//   埃1 / 窓グレア1 / ランタン1）。屋外では演出グループ（7 本）を隠し、室内専用の太陽光・
//   影も切るので、屋外で残るのは建物としてのシェルと家具の 2 本だけ。
// - 西〜南西（夕陽の方位 258°）を向いた 4 連大窓から、低仰角 14° の黄金光が差し込む。

export const SAFEHOUSE_CFG = Object.freeze({
  id: 'safehouse_sunset',
  name: '黄金の夕陽差し込み教室',
  // 中央核。frontier_map.mjs の既存配置と重ならない検証済みの空き地。
  x: 18, z: -5,
  width: 13.5, depth: 9.2, height: 3.8,
  wallThickness: 0.24,
  doorSide: 'north',            // 北 = -Z（旧国道2号の北口と同じ向き）
  doorWidth: 2.4, doorHeight: 2.4,
  doorOffset: 1.4,              // 北面の中心から東へずらす
  windowBays: 4,                // 西〜南西向きの 4 連大窓
  windowSill: 0.95, windowHead: 2.95,
  blendInSeconds: 0.75,         // 0.6〜1.0 秒で室内の空気へ
  blendOutSeconds: 0.35,        // 屋外へ出るときは素早く
  sunElevationDeg: 14,          // 低仰角。影を長く落とす
  sunAzimuthDeg: 258,           // 西〜南西（夕方 17 時の太陽方位）
  rayTiltDeg: 16,               // 窓からの光柱の傾き
  dustCount: 220,
  shadowMapSize: 1024,
  drawCallBudget: 10,           // 仕様の上限（テストは 12 で検証）
  baseHour: 17.5,
});

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);
export const smoothstep01 = (t) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const finiteOr = (v, fallback) => (Number.isFinite(v) ? v : fallback);

// ─────────────────────────────────────────────────────────────
// 1. 純データ: 教室の配置
// ─────────────────────────────────────────────────────────────

/** 弧の中心を保ったまま回す（机・椅子の小ヨレ用）。 */
function rotateAround(cx, cz, dx, dz, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: cx + dx * c + dz * s, z: cz - dx * s + dz * c };
}

/**
 * 教室セーフハウスの構造データ。Three.js を一切使わない。
 * 地形があれば床基準高さ y に接地する（無ければ y = 0）。
 */
export function planSafehouseClassroom({ terrain = null, x = SAFEHOUSE_CFG.x, z = SAFEHOUSE_CFG.z } = {}) {
  const cfg = SAFEHOUSE_CFG;
  const cx = finiteOr(x, cfg.x), cz = finiteOr(z, cfg.z);
  const y = terrain && typeof terrain.heightAt === 'function' ? finiteOr(terrain.heightAt(cx, cz), 0) : 0;
  const halfW = cfg.width / 2, halfD = cfg.depth / 2, t = cfg.wallThickness;

  const bounds = Object.freeze({
    x0: cx - halfW, x1: cx + halfW, z0: cz - halfD, z1: cz + halfD,
    cx, cz, y, width: cfg.width, depth: cfg.depth, height: cfg.height,
  });
  const inner = Object.freeze({
    x0: cx - halfW + t, x1: cx + halfW - t, z0: cz - halfD + t, z1: cz + halfD - t,
  });

  // ── 北面の出入口（幅 2.4m、天井までの吹き抜けではなく 2.4m の開口＋まぐさ）──
  const doorX = cx + cfg.doorOffset;
  const doorHalf = cfg.doorWidth / 2;
  const door = Object.freeze({
    side: 'north',
    x: doorX, z: bounds.z0,
    cx: doorX, cz: bounds.z0 + t / 2,
    width: cfg.doorWidth, height: cfg.doorHeight,
    x0: doorX - doorHalf, x1: doorX + doorHalf,
    y0: y, y1: y + cfg.doorHeight,
    outside: { x: doorX, z: bounds.z0 - 2.6 },
    inside: { x: doorX, z: inner.z0 - 0.4 },
  });

  // ── 西〜南西向きの 4 連大窓（桟・方立で 8 面取り）──
  const pierW = t;
  const spanZ = cfg.depth - 2 * t;                       // 内側の壁長
  const bayW = (spanZ - (cfg.windowBays + 1) * pierW) / cfg.windowBays;
  const windowX = bounds.x0 + t / 2;
  const piers = [];
  const windows = [];
  let cursor = -spanZ / 2;
  for (let i = 0; i < cfg.windowBays; i++) {
    piers.push(Object.freeze({ cz: cz + cursor + pierW / 2, width: pierW }));
    cursor += pierW;
    const bayCz = cz + cursor + bayW / 2;
    windows.push(Object.freeze({
      index: i, side: 'west', facing: 'WSW',
      x: windowX, cz: bayCz,
      z0: bayCz - bayW / 2, z1: bayCz + bayW / 2, width: bayW,
      y0: y + cfg.windowSill, y1: y + cfg.windowHead,
      lights: 2,                                           // 中央の方立で 2 面取り
    }));
    cursor += bayW;
  }
  piers.push(Object.freeze({ cz: cz + cursor + pierW / 2, width: pierW }));

  // ── 壁のコライダー（出入口だけ開口した軽量 AABB）──
  const colliders = Object.freeze([
    Object.freeze({ id: 'wall_east', minX: bounds.x1 - t, maxX: bounds.x1, minZ: bounds.z0, maxZ: bounds.z1, minY: y, maxY: y + cfg.height }),
    Object.freeze({ id: 'wall_south', minX: bounds.x0, maxX: bounds.x1, minZ: bounds.z1 - t, maxZ: bounds.z1, minY: y, maxY: y + cfg.height }),
    Object.freeze({ id: 'wall_west', minX: bounds.x0, maxX: bounds.x0 + t, minZ: bounds.z0, maxZ: bounds.z1, minY: y, maxY: y + cfg.height }),
    Object.freeze({ id: 'wall_north_left', minX: bounds.x0, maxX: door.x0, minZ: bounds.z0, maxZ: bounds.z0 + t, minY: y, maxY: y + cfg.height }),
    Object.freeze({ id: 'wall_north_right', minX: door.x1, maxX: bounds.x1, minZ: bounds.z0, maxZ: bounds.z0 + t, minY: y, maxY: y + cfg.height }),
  ]);

  // ── 3 列 × 4 行の机と椅子（窓を背に、黒板＝東壁へ向く）──
  const colX = [-4.3, -2.3, -0.3];
  const rowZ = [-3.2, -1.2, 0.8, 2.8];
  const desks = [];
  let seed = 0x9e3779b9;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let r = 0; r < rowZ.length; r++) {
    for (let c = 0; c < colX.length; c++) {
      const yaw = (rand() - 0.5) * 0.16;
      const x = cx + colX[c] + (rand() - 0.5) * 0.12;
      const z = cz + rowZ[r] + (rand() - 0.5) * 0.14;
      const chair = rotateAround(x, z, 0.62, 0, yaw);       // 黒板側（東）に椅子
      desks.push(Object.freeze({
        id: `desk_${r}_${c}`, x, z, y: y + 0.02, yaw,
        w: 1.5, d: 0.75, top: 0.70,
        chair: Object.freeze({ x: chair.x, z: chair.z, y: y + 0.02, w: 0.46, d: 0.46, seat: 0.44 }),
      }));
    }
  }

  const lockers = Object.freeze([
    Object.freeze({ x: cx + 5.10, z: cz + 4.02, w: 1.05, d: 0.56, h: 1.86, yaw: 0 }),
    Object.freeze({ x: cx + 3.98, z: cz + 4.02, w: 1.05, d: 0.56, h: 1.86, yaw: 0 }),
    Object.freeze({ x: cx + 2.86, z: cz + 4.02, w: 1.05, d: 0.56, h: 1.72, yaw: 0.02 }),
  ]);

  const chalkboard = Object.freeze({
    side: 'east', x: bounds.x1 - t - 0.03, z: cz + 1.15,
    width: 5.6, height: 1.5, y0: y + 0.95, y1: y + 2.45, tray: y + 0.92,
  });

  const props = Object.freeze([
    Object.freeze({ kind: 'crate', x: cx + 5.55, z: cz - 3.55, w: 0.82, h: 0.72, d: 0.66, yaw: 0.22 }),
    Object.freeze({ kind: 'crate', x: cx + 4.86, z: cz - 3.02, w: 0.62, h: 0.52, d: 0.52, yaw: -0.34 }),
    Object.freeze({ kind: 'crate', x: cx + 5.62, z: cz + 3.30, w: 0.70, h: 0.60, d: 0.58, yaw: 0.08 }),
    Object.freeze({ kind: 'lantern', x: cx + 2.42, z: cz + 4.20, y: y + 2.62, r: 0.10 }),
    Object.freeze({ kind: 'lantern', x: cx + 5.62, z: cz + 0.20, y: y + 1.94, r: 0.10 }),
    Object.freeze({ kind: 'lantern', x: cx - 0.18, z: cz - 4.02, y: y + 0.90, r: 0.09 }),
  ]);

  const lanterns = Object.freeze(props.filter((p) => p.kind === 'lantern'));

  return Object.freeze({
    id: cfg.id, name: cfg.name,
    x: cx, z: cz, y,
    width: cfg.width, depth: cfg.depth, height: cfg.height,
    bounds, inner, door, windows, piers: Object.freeze(piers),
    colliders, desks: Object.freeze(desks), lockers, chalkboard, props, lanterns,
    sun: Object.freeze({
      elevationDeg: cfg.sunElevationDeg,
      azimuthDeg: cfg.sunAzimuthDeg,
      direction: Object.freeze(sunDirection()),
    }),
  });
}

/** 教室の低仰角の太陽方向（正規化ベクトル、太陽の側を向く）。 */
function sunDirection() {
  const el = SAFEHOUSE_CFG.sunElevationDeg * DEG;
  const az = SAFEHOUSE_CFG.sunAzimuthDeg * DEG;
  const dir = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  const len = Math.hypot(...dir) || 1;
  return { x: dir[0] / len, y: dir[1] / len, z: dir[2] / len };
}

/** 室内ゾーン判定（O(1)）。扉の開口部も室内として扱い、出入りの境目を滑らかにする。 */
export function isInsideSafehouse(x, z, plan = null) {
  if (!plan || !plan.bounds) return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const b = plan.bounds;
  return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
}

/** 扉の外側（アプローチ地点）。室内判定とセットで使う。 */
export function safehouseDoorApproach(plan) {
  return plan?.door?.outside ? { x: plan.door.outside.x, z: plan.door.outside.z } : { x: SAFEHOUSE_CFG.x, z: SAFEHOUSE_CFG.z - SAFEHOUSE_CFG.depth / 2 - 2.6 };
}

/** ブレンド状態の初期値。 */
export function createSafehouseBlendState(overrides = {}) {
  return { blend: 0, weight: 0, inside: false, ...overrides };
}

/**
 * 室内ブレンドの純関数。state を更新し、smoothstep 済みの weight (0..1) を返す。
 * 入室 0.75 秒 / 退出 0.35 秒。dt が NaN でも壊れない。
 */
export function stepSafehouseBlend(state, inside, dt) {
  if (!state || typeof state !== 'object') return 0;
  // 時間に対して線形（dt を切り詰めない）。0.75 秒ぶんを一度に渡せば 1 になる。
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const target = inside ? 1 : 0;
  const seconds = inside
    ? finiteOr(state.fadeIn, SAFEHOUSE_CFG.blendInSeconds)
    : finiteOr(state.fadeOut, SAFEHOUSE_CFG.blendOutSeconds);
  const rate = 1 / Math.max(0.01, seconds);
  if (!Number.isFinite(state.blend)) state.blend = 0;
  state.blend = clamp01(state.blend);
  const delta = step * rate;
  state.blend = target > state.blend
    ? Math.min(target, state.blend + delta)
    : Math.max(target, state.blend - delta);
  state.inside = !!inside;
  state.weight = smoothstep01(state.blend);
  return state.weight;
}

// ─────────────────────────────────────────────────────────────
// 2. 時間帯パレット（黄金 → 茜 → 逢魔時・紫紺 → 夜のランタン）
// ─────────────────────────────────────────────────────────────

// 色は sRGB の整数。h は 0..24。
const PALETTE_KEYS = Object.freeze([
  { h: 0.0, sun: 0x262a4c, top: 0x252a52, glow: 0xa9713e, shadow: 0x0b0d1e, rim: 0xbf8a5e, ray: 0x584766, dust: 0xd29a64, sunI: 0.10, exp: 0.36 },
  { h: 4.5, sun: 0x3a3a62, top: 0x46406e, glow: 0xa87a58, shadow: 0x111430, rim: 0xb4826a, ray: 0x6a5a78, dust: 0xd6a271, sunI: 0.16, exp: 0.32 },
  { h: 6.5, sun: 0xd0a08c, top: 0xe4c3a6, glow: 0xffcda0, shadow: 0x2b3055, rim: 0xe8b68e, ray: 0xf0c19a, dust: 0xf2c79c, sunI: 0.62, exp: 0.18 },
  { h: 9.0, sun: 0xfff0d2, top: 0xfbf0dc, glow: 0xfff6e0, shadow: 0x33436e, rim: 0xffe2b4, ray: 0xffeccc, dust: 0xfff0d8, sunI: 1.24, exp: 0.06 },
  { h: 12.0, sun: 0xfff6e2, top: 0xf6f1e4, glow: 0xffffff, shadow: 0x36466f, rim: 0xffeacb, ray: 0xfff2dc, dust: 0xfff3e2, sunI: 1.60, exp: 0.00 },
  { h: 15.0, sun: 0xffd9a0, top: 0xffeec0, glow: 0xfff0c4, shadow: 0x2f3a68, rim: 0xffd08a, ray: 0xffe9b8, dust: 0xffe3ac, sunI: 1.05, exp: 0.05 },
  { h: 16.5, sun: 0xffd07a, top: 0xfff2bc, glow: 0xffe9a0, shadow: 0x2c3768, rim: 0xffd68e, ray: 0xffecb4, dust: 0xffdf9c, sunI: 1.25, exp: 0.10 },
  { h: 17.0, sun: 0xffc964, top: 0xfff4be, glow: 0xffe68c, shadow: 0x2a3566, rim: 0xffd98a, ray: 0xffeeb2, dust: 0xffdc92, sunI: 1.35, exp: 0.12 },
  { h: 17.6, sun: 0xffab5a, top: 0xffcf92, glow: 0xffa768, shadow: 0x2f2b60, rim: 0xffb078, ray: 0xffc084, dust: 0xffc98f, sunI: 1.18, exp: 0.15 },
  { h: 18.2, sun: 0xff8a4e, top: 0xff9d6c, glow: 0xff7f52, shadow: 0x33275c, rim: 0xffa066, ray: 0xff9a62, dust: 0xffb482, sunI: 0.95, exp: 0.19 },
  { h: 19.0, sun: 0xc06a86, top: 0x8f6a9c, glow: 0xb06490, shadow: 0x1f2250, rim: 0xd08aa4, ray: 0x9c6690, dust: 0xcf9ec0, sunI: 0.52, exp: 0.24 },
  { h: 19.8, sun: 0x4e4e96, top: 0x3c4184, glow: 0x5f4d8c, shadow: 0x121738, rim: 0x7f6db8, ray: 0x4c4e8c, dust: 0x938bc2, sunI: 0.24, exp: 0.30 },
  { h: 21.0, sun: 0x2c2c50, top: 0x2b2c58, glow: 0xb8763f, shadow: 0x0d0e22, rim: 0xc68f5e, ray: 0x60476a, dust: 0xd9a06a, sunI: 0.12, exp: 0.34 },
  { h: 24.0, sun: 0x262a4c, top: 0x252a52, glow: 0xa9713e, shadow: 0x0b0d1e, rim: 0xbf8a5e, ray: 0x584766, dust: 0xd29a64, sunI: 0.10, exp: 0.36 },
]);

const ch = (hex, shift) => ((hex >> shift) & 0xff) / 255;
function lerpHex(a, b, t) {
  const r = Math.round(lerp(ch(a, 16), ch(b, 16), t) * 255);
  const g = Math.round(lerp(ch(a, 8), ch(b, 8), t) * 255);
  const bl = Math.round(lerp(ch(a, 0), ch(b, 0), t) * 255);
  return (r << 16) | (g << 8) | bl;
}

/**
 * 夕方 16:30〜18:30 の「黄金の夕陽 × 深い群青の影」を中心に、
 * 黄金（16:30〜17:30）→ 茜（17:30〜18:30）→ 逢魔時・紫紺（18:30〜20:00）へ緩やかに移る。
 * 夜間（20:00〜）は室内の温かなランタンと逢魔時の残照が残る。
 */
export function evaluateSafehouseSunsetPalette(hour = SAFEHOUSE_CFG.baseHour) {
  const h = ((Number.isFinite(hour) ? hour : SAFEHOUSE_CFG.baseHour) % 24 + 24) % 24;
  let lo = PALETTE_KEYS[0], hi = PALETTE_KEYS[PALETTE_KEYS.length - 1];
  for (let i = 0; i < PALETTE_KEYS.length - 1; i++) {
    if (h >= PALETTE_KEYS[i].h && h <= PALETTE_KEYS[i + 1].h) { lo = PALETTE_KEYS[i]; hi = PALETTE_KEYS[i + 1]; break; }
  }
  const span = hi.h - lo.h;
  const t = smoothstep01(span > 1e-6 ? (h - lo.h) / span : 0);
  return Object.freeze({
    hour: h,
    sunColor: lerpHex(lo.sun, hi.sun, t),
    windowTopColor: lerpHex(lo.top, hi.top, t),
    windowGlowColor: lerpHex(lo.glow, hi.glow, t),
    shadowAmbientColor: lerpHex(lo.shadow, hi.shadow, t),
    rimColor: lerpHex(lo.rim, hi.rim, t),
    rayColor: lerpHex(lo.ray, hi.ray, t),
    dustColor: lerpHex(lo.dust, hi.dust, t),
    sunIntensity: lerp(lo.sunI, hi.sunI, t),
    exposureBoost: lerp(lo.exp, hi.exp, t),
  });
}

// ─────────────────────────────────────────────────────────────
// 3. 室内空間・プロップ・黄金夕陽の描画（Three.js）
//    ドローコールは 9。シェル1 / 窓外グラデーション1 / 逆光シルエット1 / カーテン1 /
//    家具1（InstancedMesh）/ 光の筋1 / 埃1 / 窓グレア1 / ランタン光1。
// ─────────────────────────────────────────────────────────────

// 太陽方位（西 258°・仰角 14°）を視線側へ 1.05 倒した半ベクトル。リムライトが
// 「窓の光を浴びた縁」を拾うための向き。
const SHEEN_DIR = (() => {
  const d = sunDirection();
  const v = [1, 0.22, 0];
  const len = Math.hypot(...v);
  const mixed = [d.x + v[0] / len * 1.05, d.y + v[1] / len * 1.05, d.z + v[2] / len * 1.05];
  const l = Math.hypot(...mixed) || 1;
  return Object.freeze([mixed[0] / l, mixed[1] / l, mixed[2] / l]);
})();

const SHELL_COLORS = Object.freeze({
  floor: 0x9c673b, floorAlt: 0x6b4528, wall: 0x7b85a4, wallWarm: 0x6a7394,
  ceiling: 0x4b557a, frame: 0x5c3c24, board: 0x223632, tray: 0x7c5836, skirting: 0x5c3e28,
});

const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const col3 = (hex) => [ch(hex, 16), ch(hex, 8), ch(hex, 0)];

/** 位置・法線・色を積む最小のジオメトリビルダ。四角形だけを並べる。 */
function makeQuadBuilder() {
  const pos = [], nor = [], col = [], idx = [];
  const push = (a, b, c, d, color) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const base = pos.length / 3;
    for (const v of [a, b, c, d]) { pos.push(v[0], v[1], v[2]); nor.push(nx, ny, nz); col.push(color[0], color[1], color[2]); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  /** 軸並行の直方体（6面）。 */
  const box = (x0, y0, z0, x1, y1, z1, color) => {
    const c = Array.isArray(color) ? color : col3(color);
    push([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c); // +Y
    push([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c); // -Y
    push([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], c); // -Z
    push([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c); // +Z
    push([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c); // -X
    push([x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0], c); // +X
  };
  const quad = (a, b, c, d, color) => push(a, b, c, d, Array.isArray(color) ? color : col3(color));
  return { pos, nor, col, idx, box, quad };
}

function geometryOf(T, b) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3));
  g.setIndex(b.idx);
  return g;
}

/** 視線×法線のフレネルで細い黄金のリムを足す（室内ブレンド連動）。 */
export function applyGoldenRim(material, uniforms) {
  if (!material) return material;
  const prevCompile = material.onBeforeCompile;
  const prevKey = typeof material.customProgramCacheKey === 'function' ? material.customProgramCacheKey() : '';
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
    shader.uniforms.uSafehouseBlend = uniforms.uSafehouseBlend;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uSheenDir = uniforms.uSheenDir;
    shader.vertexShader = `varying vec3 vSnPos;\nvarying vec3 vSnNormal;\n${shader.vertexShader}`.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vSnPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vSnNormal = normalize(mat3(modelMatrix) * objectNormal);`,
    );
    shader.fragmentShader = `varying vec3 vSnPos;\nvarying vec3 vSnNormal;\nuniform float uSafehouseBlend;\nuniform vec3 uRimColor;\nuniform vec3 uSheenDir;\n${shader.fragmentShader}`;
    const rim = `
      {
        vec3 snN = normalize(vSnNormal);
        vec3 snV = normalize(cameraPosition - vSnPos);
        float snFres = pow(1.0 - clamp(abs(dot(snN, snV)), 0.0, 1.0), 3.0);
        float snSheen = clamp(dot(snN, normalize(uSheenDir)), 0.0, 1.0);
        gl_FragColor.rgb += uRimColor * snFres * (0.30 + 0.70 * snSheen) * uSafehouseBlend;
      }`;
    shader.fragmentShader = shader.fragmentShader.includes('#include <opaque_fragment>')
      ? shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>${rim}`)
      : `${shader.fragmentShader}${rim}`;
  };
  material.customProgramCacheKey = () => `${prevKey}:zr-safehouse-rim-v1`;
  material.needsUpdate = true;
  return material;
}

/** 教室シェル（床板・壁・天井・黒板・窓枠と格子桟・扉枠）。 */
function buildShell(Context, plan) {
  const { T } = Context;
  const b = makeQuadBuilder();
  const bb = plan.bounds, y = plan.y, t = SAFEHOUSE_CFG.wallThickness;
  const top = y + SAFEHOUSE_CFG.height;

  // 床板（Z 方向へ板を並べる。地表メッシュの貫通を防ぐため +0.08m 浮かせる）
  const planks = 18, plankD = SAFEHOUSE_CFG.depth / planks, fy = y + 0.08;
  for (let i = 0; i < planks; i++) {
    const z0 = bb.z0 + i * plankD, z1 = z0 + plankD;
    const wiggle = ((i * 37) % 7) / 7;
    b.quad([bb.x0, fy, z1], [bb.x1, fy, z1], [bb.x1, fy, z0], [bb.x0, fy, z0],
      lerp3(col3(SHELL_COLORS.floor), col3(SHELL_COLORS.floorAlt), wiggle * 0.85));
  }
  // 天井（室内から見上げる面）
  b.quad([bb.x0, top, bb.z0], [bb.x1, top, bb.z0], [bb.x1, top, bb.z1], [bb.x0, top, bb.z1], SHELL_COLORS.ceiling);

  const wallC = col3(SHELL_COLORS.wall);
  // 東壁（黒板側）・南壁
  b.quad([bb.x1, y, bb.z0], [bb.x1, y, bb.z1], [bb.x1, top, bb.z1], [bb.x1, top, bb.z0], wallC);
  b.quad([bb.x0, y, bb.z1], [bb.x1, y, bb.z1], [bb.x1, top, bb.z1], [bb.x0, top, bb.z1], wallC);
  // 北壁（扉の開口を残す）
  const d = plan.door;
  b.quad([bb.x0, y, bb.z0], [d.x0, y, bb.z0], [d.x0, top, bb.z0], [bb.x0, top, bb.z0], wallC);
  b.quad([d.x1, y, bb.z0], [bb.x1, y, bb.z0], [bb.x1, top, bb.z0], [d.x1, top, bb.z0], wallC);
  b.quad([d.x0, d.y1, bb.z0], [d.x1, d.y1, bb.z0], [d.x1, top, bb.z0], [d.x0, top, bb.z0], wallC);

  // 西壁（4 連窓の腰壁・まぐさ・方立）
  const sill = y + SAFEHOUSE_CFG.windowSill, head = y + SAFEHOUSE_CFG.windowHead;
  b.quad([bb.x0, y, bb.z0], [bb.x0, y, bb.z1], [bb.x0, sill, bb.z1], [bb.x0, sill, bb.z0], wallC);
  b.quad([bb.x0, head, bb.z0], [bb.x0, head, bb.z1], [bb.x0, top, bb.z1], [bb.x0, top, bb.z0], wallC);
  for (const pier of plan.piers) {
    const z0 = pier.cz - pier.width / 2, z1 = pier.cz + pier.width / 2;
    b.quad([bb.x0, sill, z0], [bb.x0, sill, z1], [bb.x0, head, z1], [bb.x0, head, z0], wallC);
  }

  // 窓枠（木の框）＋ 縦の格子桟と横の貫
  const frameC = SHELL_COLORS.frame;
  const fx0 = bb.x0 + 0.02, fx1 = bb.x0 + 0.16;
  for (const w of plan.windows) {
    b.box(fx0, sill - 0.06, w.z0 - 0.05, fx1, sill + 0.02, w.z1 + 0.05, frameC);          // 窓台
    b.box(fx0, head - 0.02, w.z0 - 0.05, fx1, head + 0.08, w.z1 + 0.05, frameC);          // 鴨居
    const midZ = (w.z0 + w.z1) / 2;
    b.box(fx0, sill, midZ - 0.035, fx1 - 0.02, head, midZ + 0.035, frameC);               // 方立
    const midY = (sill + head) / 2;
    b.box(fx0, midY - 0.028, w.z0, fx1 - 0.02, midY + 0.028, w.z1, frameC);               // 横桟
  }

  // 扉枠（沓摺・鴨居・袖柱）
  b.box(d.x0 - 0.08, d.y0, bb.z0 - 0.02, d.x0, d.y1 + 0.08, bb.z0 + t + 0.02, frameC);
  b.box(d.x1, d.y0, bb.z0 - 0.02, d.x1 + 0.08, d.y1 + 0.08, bb.z0 + t + 0.02, frameC);
  b.box(d.x0 - 0.08, d.y1, bb.z0 - 0.02, d.x1 + 0.08, d.y1 + 0.08, bb.z0 + t + 0.02, frameC);

  // 幅木（壁の足元を締める）
  const sk = SHELL_COLORS.skirting;
  b.box(bb.x1 - t, y, bb.z0 + t, bb.x1 - t + 0.03, y + 0.11, bb.z1 - t, sk);
  b.box(bb.x0 + t, y, bb.z1 - t - 0.03, bb.x1 - t, y + 0.11, bb.z1 - t, sk);

  // 黒板（東壁）とチョーク受け
  const cb = plan.chalkboard;
  b.quad([cb.x - 0.02, cb.y1, cb.z - cb.width / 2], [cb.x - 0.02, cb.y1, cb.z + cb.width / 2],
    [cb.x - 0.02, cb.y0, cb.z + cb.width / 2], [cb.x - 0.02, cb.y0, cb.z - cb.width / 2], SHELL_COLORS.board);
  b.box(cb.x - 0.14, cb.tray - 0.06, cb.z - cb.width / 2, cb.x - 0.02, cb.tray, cb.z + cb.width / 2, SHELL_COLORS.tray);

  const geo = geometryOf(T, b);
  const mat = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.86, metalness: 0.02, side: T.DoubleSide,
  });
  applyGoldenRim(mat, Context.uniforms);
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'safehouse_shell';
  mesh.receiveShadow = true;
  return mesh;
}

/** 窓の外の高輝度グラデーション（白飛び寸前のレモンイエロー〜黄金）。 */
function buildWindowSky(Context, plan) {
  const { T } = Context;
  const bb = plan.bounds, y = plan.y;
  const z0 = bb.z0 - 5.5, z1 = bb.z1 + 5.5;
  const y0 = y - 0.5, y1 = y + 6.0;
  const geo = new T.PlaneGeometry(z1 - z0, y1 - y0, 1, 1);
  const mat = new T.ShaderMaterial({
    transparent: false, depthWrite: true, fog: false, side: T.DoubleSide,
    uniforms: {
      uTop: { value: new T.Color(0xfff4be) },
      uGlow: { value: new T.Color(0xffe68c) },
      uHorizon: { value: new T.Color(0xffd27a) },
      uBlend: Context.uniforms.uSafehouseBlend,
      uTime: Context.uniforms.uTime,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uGlow; uniform vec3 uHorizon;
      uniform float uBlend; uniform float uTime;
      varying vec2 vUv;
      void main() {
        float vertical = clamp(vUv.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.92, vertical));
        // 白飛び寸前の核（太陽の当たり）
        float core = smoothstep(0.62, 1.0, vertical) * smoothstep(0.02, 0.55, 1.0 - abs(vUv.x - 0.5) * 2.0);
        col = mix(col, vec3(1.0, 0.995, 0.93), core * 0.85);
        // ゆっくり流れる葉の隙間の明滅
        float shimmer = 0.5 + 0.5 * sin(uTime * 0.35 + vUv.x * 26.0 + vUv.y * 9.0);
        col += uGlow * 0.06 * shimmer;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'safehouse_window_sky';
  // 窓の外 3.4m。逆光の枝葉カード（2.2〜3.0m）より奥に置き、必ず手前の枝が影絵になる。
  mesh.position.set(bb.x0 - 3.4, (y0 + y1) / 2, (z0 + z1) / 2);
  mesh.rotation.y = -Math.PI / 2;
  return mesh;
}

/** 窓外の逆光シルエット（木の枝葉カード）。 */
function buildBacklitBranches(Context, plan) {
  const { T } = Context;
  const bb = plan.bounds, y = plan.y;
  const cards = [];
  let seed = 0x2f6b17;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 14; i++) {
    const cz = lerp(bb.z0 - 0.6, bb.z1 + 0.6, rand());
    const cy = lerp(y + 0.8, y + 3.9, rand());
    const w = lerp(0.7, 1.9, rand());
    const h = lerp(0.5, 1.5, rand());
    // 窓（x0）と空の板（x0-3.4）のあいだ。内側から見て必ず空を背負う。
    cards.push({ x: bb.x0 - 2.15 - rand() * 0.75, y: cy, z: cz, w, h, rot: (rand() - 0.5) * 0.8 });
  }
  const pos = [], uv = [], idx = [];
  for (const c of cards) {
    const base = pos.length / 3;
    const cos = Math.cos(c.rot), sin = Math.sin(c.rot);
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (const [u, v] of corners) {
      const du = u * c.w, dv = v * c.h;
      pos.push(c.x, c.y + dv * cos - du * sin, c.z + du * cos + dv * sin);
      uv.push(u + 0.5, v + 0.5);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, fog: false,
    uniforms: { uTint: { value: new T.Color(0xb86424) } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uTint; varying vec2 vUv;
      void main() {
        // 逆光の夕陽に透ける繊細な木の葉シルエット（十三機兵風の温かな琥珀〜黄金縁）
        vec2 p = vUv * 2.0 - 1.0;
        float leaf = sin(p.x * 11.0 + p.y * 5.0) * cos(p.y * 13.0 - p.x * 4.0) * 0.24
                   + sin(p.x * 23.0 - p.y * 17.0) * 0.10;
        float r = length(p * vec2(0.95, 1.05)) + leaf;
        float a = smoothstep(0.92, 0.36, r);
        if (a < 0.08) discard;
        vec3 col = mix(vec3(1.0, 0.78, 0.32), uTint, smoothstep(0.15, 0.82, a));
        gl_FragColor = vec4(col, a * 0.78);
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'safehouse_branches';
  return mesh;
}

/** 風に揺れる半透過カーテン（4 連窓の端と間に吊るす）。 */
function buildCurtains(Context, plan) {
  const { T } = Context;
  const bb = plan.bounds, y = plan.y;
  const sill = y + SAFEHOUSE_CFG.windowSill;
  const rod = y + SAFEHOUSE_CFG.windowHead + 0.16;
  const x = bb.x0 + 0.30;
  const pos = [], uv = [], idx = [];
  let seed = 0x77aa31;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const panels = [];
  for (let i = 0; i <= plan.windows.length; i++) {
    const w = i < plan.windows.length ? plan.windows[i] : null;
    const cz = w ? w.z0 - 0.10 : plan.windows[plan.windows.length - 1].z1 + 0.10;
    panels.push({ cz, w: 0.82 + rand() * 0.16, phase: rand() * TAU });
  }
  const rows = 6;
  for (const p of panels) {
    const base = pos.length / 3;
    const hw = p.w / 2, hgt = rod - sill;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const yy = sill + hgt * v;
      for (let cIdx = 0; cIdx <= 1; cIdx++) {
        const zz = p.cz + (cIdx === 0 ? -hw : hw) * (0.55 + 0.45 * (1 - v));
        pos.push(x, yy, zz);
        uv.push(cIdx, v);
      }
    }
    for (let r = 0; r < rows; r++) {
      const a = base + r * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    p.base = base;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const phases = new Float32Array(pos.length / 3).fill(0);
  panels.forEach((p, i) => { for (let k = 0; k < (rows + 1) * 2; k++) phases[p.base + k] = p.phase + i * 0.9; });
  geo.setAttribute('aPhase', new T.Float32BufferAttribute(phases, 1));

  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, fog: false,
    uniforms: {
      uTime: Context.uniforms.uTime,
      uBlend: Context.uniforms.uSafehouseBlend,
      uWarm: { value: new T.Color(0xffd9a0) },
      uShade: { value: new T.Color(0x6a5b8c) },
      uRod: { value: rod },
      uSill: { value: sill },
    },
    vertexShader: `
      attribute float aPhase;
      uniform float uTime; uniform float uRod; uniform float uSill;
      varying vec2 vUv; varying float vSun; varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float h = clamp((p.y - uSill) / max(0.001, uRod - uSill), 0.0, 1.0);
        // 上端は固定、裾ほど大きく揺れる 2 層の風
        float wave = sin(uTime * 1.15 + p.z * 1.6 + aPhase) * 0.085
                   + sin(uTime * 0.62 + p.z * 3.1 + aPhase * 1.7) * 0.045;
        p.x += wave * h * h;
        p.z += cos(uTime * 0.85 + p.y * 1.2 + aPhase) * 0.035 * h;
        vSun = h;
        vWave = 0.5 + 0.5 * sin(uTime * 1.15 + p.z * 1.6 + aPhase);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uBlend; uniform vec3 uWarm; uniform vec3 uShade;
      varying vec2 vUv; varying float vSun; varying float vWave;
      void main() {
        // 太陽の裏透け: 裾に向かって黄金 → 上端は淡いピンク紫の影
        vec3 cloth = mix(uShade, uWarm, 0.35 + 0.65 * (1.0 - vUv.y));
        cloth = mix(cloth, vec3(1.0, 0.93, 0.78), vWave * 0.22 * uBlend);
        float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float alpha = (0.34 + 0.26 * vSun) * edge;
        gl_FragColor = vec4(cloth, alpha * uBlend);
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'safehouse_curtains';
  mesh.renderOrder = 2;
  return mesh;
}

/** 机・椅子・ロッカー・物資箱・ランタンを 1 本の InstancedMesh にまとめる。 */
function buildFurniture(Context, plan) {
  const { T } = Context;
  const specs = [];
  const push = (x, y, z, sx, sy, sz, ry, color) => specs.push({ x, y, z, sx, sy, sz, ry, color });
  const wood = 0xa87a4c, woodAlt = 0x9a6b40, steel = 0x5b5d63, steelDark = 0x474a50;
  const seatC = 0xb1875a, lockerC = 0x7d8a86, crateC = 0x9b7040, lanternC = 0x3f3a33;

  for (const d of plan.desks) {
    push(d.x, d.y + d.top, d.z, d.w, 0.06, d.d, d.yaw, wood);                     // 天板
    push(d.x, d.y + d.top - 0.10, d.z, d.w - 0.10, 0.10, d.d - 0.10, d.yaw, woodAlt); // 幕板
    const legH = d.top - 0.03;
    for (const [ox, oz] of [[-0.66, -0.28], [0.66, -0.28], [-0.66, 0.28], [0.66, 0.28]]) {
      push(d.x + ox, d.y + legH / 2, d.z + oz, 0.055, legH, 0.055, d.yaw, steel);   // スチール脚
    }
    const ch = d.chair;
    push(ch.x, ch.y + ch.seat, ch.z, ch.w, 0.05, ch.d, ch.yaw, seatC);              // 座面
    push(ch.x + 0.19, ch.y + ch.seat + 0.24, ch.z, 0.05, 0.44, ch.d, ch.yaw, seatC); // 背
    for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      push(ch.x + ox, ch.y + ch.seat / 2, ch.z + oz, 0.035, ch.seat, 0.035, ch.yaw, steelDark);
    }
  }
  for (const l of plan.lockers) {
    push(l.x, plan.y + l.h / 2, l.z, l.w, l.h, l.d, l.yaw, lockerC);
    push(l.x, plan.y + l.h - 0.08, l.z, l.w - 0.06, 0.10, l.d - 0.04, l.yaw, 0x6d7a76);
    for (const dz of [-0.12, 0.12]) push(l.x - 0.02, plan.y + 1.1, l.z + dz, 0.03, 0.10, 0.03, l.yaw, 0x3e4643);
  }
  for (const p of plan.props) {
    if (p.kind === 'crate') {
      push(p.x, plan.y + p.h / 2, p.z, p.w, p.h, p.d, p.yaw, crateC);
      push(p.x, plan.y + p.h - 0.03, p.z, p.w + 0.02, 0.05, p.d + 0.02, p.yaw, 0xb99157);
    } else if (p.kind === 'lantern') {
      const ly = p.y ?? plan.y + 2.5;
      push(p.x, ly, p.z, p.r * 2.1, 0.06, p.r * 2.1, 0, 0x2e2a25);
      push(p.x, ly + 0.22, p.z, p.r * 1.2, 0.42, p.r * 1.2, 0, lanternC);
      push(p.x, ly + 0.46, p.z, p.r * 1.6, 0.05, p.r * 1.6, 0, 0x2e2a25);
    }
  }

  const geo = new T.BoxGeometry(1, 1, 1);
  const mat = new T.MeshStandardMaterial({ vertexColors: false, roughness: 0.78, metalness: 0.16 });
  applyGoldenRim(mat, Context.uniforms);
  const inst = new T.InstancedMesh(geo, mat, specs.length);
  const dummy = new T.Object3D();
  const c = new T.Color();
  specs.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.ry ?? 0, 0);
    dummy.scale.set(s.sx, s.sy, s.sz);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    inst.setColorAt(i, c.set(s.color));
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.name = 'safehouse_furniture';
  inst.castShadow = true;
  inst.receiveShadow = true;
  return inst;
}

/** 4 連の窓から差し込む光の筋（加算・エッジと視線角でフェード）。 */
function buildGodRays(Context, plan) {
  const { T } = Context;
  const bb = plan.bounds, y = plan.y;
  const sill = y + SAFEHOUSE_CFG.windowSill;
  const head = y + SAFEHOUSE_CFG.windowHead;
  const tilt = SAFEHOUSE_CFG.rayTiltDeg * DEG;
  const reach = 6.2;
  // 光は西の窓から東へ 16° 下りながら入る。届いた区間で光は床に落ちて帯になり、
  // 柱の下端は床より下へ抜けない（上端は窓の高さぶん下降した位置）。
  const lowerOff = Math.tan(tilt) * reach;
  const farTop = head - lowerOff;
  const farBottom = Math.max(y + 0.30, sill - lowerOff);
  const pos = [], uv = [], idx = [];
  plan.windows.forEach((w) => {
    const base = pos.length / 3;
    const xStart = bb.x0 + 0.12;
    const xEnd = xStart + Math.cos(tilt) * reach;
    const zTop = w.z1 - 0.06, zBot = w.z0 + 0.06;
    const zTopEnd = zTop - reach * 0.26, zBotEnd = zBot + reach * 0.26;
    pos.push(xStart, head, zTop, xStart, sill, zBot,
      xEnd, farTop, zTopEnd, xEnd, farBottom, zBotEnd);
    uv.push(0, 1, 0, 0, 1, 1, 1, 0);
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, fog: false,
    blending: T.AdditiveBlending,
    uniforms: {
      uBlend: Context.uniforms.uSafehouseBlend,
      uTime: Context.uniforms.uTime,
      uColor: { value: new T.Color(0xffeeb2) },
      uViewFade: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv; varying vec3 vPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uBlend; uniform float uTime; uniform vec3 uColor; uniform float uViewFade;
      varying vec2 vUv; varying vec3 vPos;
      void main() {
        float edgeZ = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.70, vUv.y);
        float lengthFade = smoothstep(1.0, 0.18, vUv.x) * smoothstep(0.0, 0.08, vUv.x);
        float breathe = 0.82 + 0.18 * sin(uTime * 0.7 + vUv.x * 6.2831);
        float alpha = edgeZ * lengthFade * breathe * 0.28 * uBlend * uViewFade;
        gl_FragColor = vec4(uColor, alpha);
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'safehouse_godrays';
  mesh.renderOrder = 3;
  return mesh;
}

/** 光の中で舞う黄金の埃（220 粒、CPU 更新なし）。 */
function buildDust(Context, plan) {
  const { T } = Context;
  const count = SAFEHOUSE_CFG.dustCount;
  const bb = plan.bounds, y = plan.y;
  const pos = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const size = new Float32Array(count);
  let seed = 0x51ee3;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    // 光の筋の範囲（西側の 4 連窓から東へ伸びる帯）に寄せる
    const t = Math.pow(rand(), 0.7);
    pos[i * 3] = bb.x0 + 0.4 + t * 5.6;
    pos[i * 3 + 1] = y + 0.35 + rand() * 3.1;
    pos[i * 3 + 2] = bb.z0 + 0.5 + rand() * (bb.z1 - bb.z0 - 1.0);
    phase[i] = rand() * TAU;
    size[i] = 0.020 + rand() * 0.045;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aPhase', new T.Float32BufferAttribute(phase, 1));
  geo.setAttribute('aSize', new T.Float32BufferAttribute(size, 1));
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending,
    uniforms: {
      uTime: Context.uniforms.uTime,
      uBlend: Context.uniforms.uSafehouseBlend,
      uColor: { value: new T.Color(0xffdc92) },
      uPixelRatio: { value: 1 },
    },
    vertexShader: `
      attribute float aPhase; attribute float aSize;
      uniform float uTime; uniform float uPixelRatio; uniform float uBlend;
      varying float vGlow;
      void main() {
        vec3 p = position;
        float t = uTime * 0.22 + aPhase;
        p.x += sin(t * 1.3 + aPhase) * 0.30;
        p.y += sin(t * 0.9 + aPhase * 1.7) * 0.42 + sin(t * 0.31) * 0.10;
        p.z += cos(t * 1.1 + aPhase) * 0.28;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vGlow = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.6 + aPhase * 3.1));
        gl_PointSize = aSize * 620.0 * uPixelRatio / max(0.001, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uBlend;
      varying float vGlow;
      void main() {
        vec2 d = gl_PointCoord * 2.0 - 1.0;
        float a = smoothstep(1.0, 0.05, length(d));
        if (a <= 0.01) discard;
        gl_FragColor = vec4(uColor, a * vGlow * 0.55 * uBlend);
      }`,
  });
  const points = new T.Points(geo, mat);
  points.name = 'safehouse_dust';
  points.renderOrder = 4;
  points.frustumCulled = false;
  return points;
}

/** 室内限定・窓の加算グレア（軽量ブルーム代わり）。 */
function buildWindowGlare(Context, plan) {
  const { T } = Context;
  const bb = plan.bounds, y = plan.y;
  const h = SAFEHOUSE_CFG.windowHead - SAFEHOUSE_CFG.windowSill + 1.2;
  const geo = new T.PlaneGeometry(bb.z1 - bb.z0 + 1.4, h, 1, 1);
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: T.DoubleSide,
    blending: T.AdditiveBlending,
    uniforms: {
      uBlend: Context.uniforms.uSafehouseBlend,
      uTime: Context.uniforms.uTime,
      uColor: { value: new T.Color(0xfff3c4) },
      uStrength: { value: 0.34 },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uBlend; uniform float uTime; uniform vec3 uColor; uniform float uStrength;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p * vec2(1.0, 0.72));
        float glow = pow(smoothstep(1.0, 0.0, r), 2.4);
        float pulse = 0.88 + 0.12 * sin(uTime * 0.5);
        gl_FragColor = vec4(uColor, glow * uStrength * pulse * uBlend);
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'safehouse_glare';
  mesh.rotation.y = -Math.PI / 2;   // 窓面（Z 方向）に沿わせる
  mesh.position.set(bb.x0 + 0.45, y + (SAFEHOUSE_CFG.windowSill + SAFEHOUSE_CFG.windowHead) / 2 + 0.1, bb.cz);
  mesh.renderOrder = 5;
  return mesh;
}

/** 室内のランタン光（逢魔時・夜に残る温かな灯り）。 */
function buildLanternGlow(Context, plan) {
  const { T } = Context;
  const count = plan.lanterns.length;
  const pos = new Float32Array(count * 3);
  plan.lanterns.forEach((p, i) => {
    pos[i * 3] = p.x;
    pos[i * 3 + 1] = (p.y ?? plan.y + 2.5) + 0.22;
    pos[i * 3 + 2] = p.z;
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  const mat = new T.PointsMaterial({
    color: 0xffc477, size: 1.05, sizeAttenuation: true,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0,
  });
  const points = new T.Points(geo, mat);
  points.name = 'safehouse_lantern_glow';
  points.renderOrder = 6;
  points.frustumCulled = false;
  return points;
}

/**
 * 教室セーフハウスの描画一式。T / parent / plan が null でも落ちない。
 */
export function createSafehouseClassroom(T, parent, plan = null, opts = {}) {
  const ready = !!(T && typeof T.Group === 'function' && typeof T.Mesh === 'function'
    && typeof T.BufferGeometry === 'function' && typeof T.MeshStandardMaterial === 'function');
  const autoFallback = opts.autoBloomFallback !== false;
  const stubState = () => ({
    blend: 0, weight: 0, inside: false, hour: SAFEHOUSE_CFG.baseHour,
    bloomEnabled: false, bloomAutoDisabled: false, shadowEnabled: false,
    drawCallCount: 0, elapsed: 0, drawCallBudget: SAFEHOUSE_CFG.drawCallBudget,
  });

  if (!ready) {
    let state = stubState();
    return {
      root: null, plan: plan ?? null, lights: null, meshes: [], uniforms: null,
      drawCallCount: 0, bloomEnabled: false,
      update() { return state; },
      setBloomEnabled(on) { state = { ...state, bloomEnabled: !!on }; return state; },
      setHour() { return state; },
      getState() { return { ...state }; },
      dispose() {},
    };
  }

  const resolved = plan && plan.bounds ? plan : planSafehouseClassroom({ terrain: opts.terrain ?? null });
  const uniforms = {
    uTime: { value: 0 },
    uSafehouseBlend: { value: 0 },
    uRimColor: { value: new T.Color(0xffd18a) },
    // 視線×法線のリムを照らす向き。太陽の方位を視線側へ倒した半ベクトル近似
    // （低い夕陽が窓から差すと、窓を見る側の家具の縁が金色に縁取られる）。
    uSheenDir: { value: typeof T.Vector3 === 'function' ? new T.Vector3().set(...SHEEN_DIR) : null },
  };

  const root = new T.Group();
  root.name = SAFEHOUSE_CFG.id;
  root.position.set(0, 0, 0);
  if (parent && typeof parent.add === 'function') parent.add(root);

  const effects = new T.Group();
  effects.name = `${SAFEHOUSE_CFG.id}_effects`;
  root.add(effects);

  const meshes = [];
  const add = (mesh, toEffects = false) => { (toEffects ? effects : root).add(mesh); meshes.push(mesh); return mesh; };

  const shell = add(buildShell({ T, uniforms }, resolved));
  const sky = add(buildWindowSky({ T, uniforms }, resolved), true);
  const branches = add(buildBacklitBranches({ T, uniforms }, resolved), true);
  const curtains = add(buildCurtains({ T, uniforms }, resolved), true);
  const furniture = add(buildFurniture({ T, uniforms }, resolved));
  const rays = add(buildGodRays({ T, uniforms }, resolved), true);
  const dust = add(buildDust({ T, uniforms }, resolved), true);
  const glare = add(buildWindowGlare({ T, uniforms }, resolved), true);
  const lanternGlow = add(buildLanternGlow({ T, uniforms }, resolved), true);
  void sky; void branches; void curtains;

  // ── 室内専用の低い夕陽＋深い群青の環境光 ──
  const dir = resolved.sun?.direction ?? sunDirection();
  const sun = new T.DirectionalLight(0xffc964, 0);
  sun.name = `${SAFEHOUSE_CFG.id}_sun`;
  // 太陽方向そのものから位置を作る（仰角 14°・方位 258° と陰影の向きを一致させる）。
  const sunDistance = 16;
  const aimY = resolved.y + 0.9;              // 室内の見付け高さ
  sun.target.position.set(resolved.x, aimY, resolved.z);
  sun.position.set(
    resolved.x + dir.x * sunDistance,
    aimY + dir.y * sunDistance,
    resolved.z + dir.z * sunDistance,
  );
  if (typeof sun.castShadow === 'boolean') sun.castShadow = false;
  const shadowSize = SAFEHOUSE_CFG.shadowMapSize;
  if (sun.shadow) {
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 8;
    sun.shadow.camera.bottom = -8;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 40;
    sun.shadow.bias = -0.0016;
    sun.shadow.normalBias = 0.02;
    if (sun.shadow.camera.updateProjectionMatrix) sun.shadow.camera.updateProjectionMatrix();
  }
  root.add(sun);
  if (sun.target && typeof root.add === 'function') root.add(sun.target);

  const ambient = new T.HemisphereLight(0x2c3768, 0x493f5e, 0.55);
  ambient.name = `${SAFEHOUSE_CFG.id}_ambient`;
  root.add(ambient);

  const lamp = new T.PointLight(0xffb877, 0, 7.5, 1.7);
  lamp.name = `${SAFEHOUSE_CFG.id}_lamp`;
  lamp.position.set(resolved.x + 2.6, resolved.y + 2.9, resolved.z + 1.4);
  root.add(lamp);

  const lights = { sun, ambient, lamp };

  let disposed = false;
  let elapsed = 0;
  let hour = finiteOr(opts.hour, SAFEHOUSE_CFG.baseHour);
  let bloomEnabled = opts.bloom !== false;
  let bloomAutoDisabled = false;
  let slowFrames = 0;
  const blendState = createSafehouseBlendState({ fadeIn: SAFEHOUSE_CFG.blendInSeconds, fadeOut: SAFEHOUSE_CFG.blendOutSeconds });

  const readHour = (clock) => {
    if (Number.isFinite(clock)) return clock;
    if (!clock || typeof clock !== 'object') return hour;
    if (Number.isFinite(clock.hour)) return clock.hour;
    if (typeof clock.clockText === 'string') {
      const m = /^(\d{1,2}):(\d{2})$/.exec(clock.clockText);
      if (m) return Number(m[1]) + Number(m[2]) / 60;
    }
    return hour;
  };

  const applyPalette = (palette) => {
    if (sun.color && sun.color.setHex) sun.color.setHex(palette.sunColor);
    uniforms.uRimColor.value.setHex?.(palette.rimColor);
    const tints = [[rays, palette.rayColor], [dust, palette.dustColor], [glare, palette.windowGlowColor]];
    for (const [mesh, hex] of tints) {
      const c = mesh.material?.uniforms?.uColor?.value;
      if (c && c.setHex) c.setHex(hex);
    }
    const curtain = curtains.material?.uniforms;
    if (curtain?.uWarm?.value?.setHex) curtain.uWarm.value.setHex(palette.windowGlowColor);
    if (curtain?.uShade?.value?.setHex) curtain.uShade.value.setHex(palette.shadowAmbientColor);
    const skyU = sky.material?.uniforms;
    if (skyU?.uTop?.value?.setHex) skyU.uTop.value.setHex(palette.windowTopColor);
    if (skyU?.uGlow?.value?.setHex) skyU.uGlow.value.setHex(palette.windowGlowColor);
    if (skyU?.uHorizon?.value?.setHex) skyU.uHorizon.value.setHex(palette.sunColor);
    if (ambient.color?.setHex) ambient.color.setHex(palette.shadowAmbientColor);
    const lanternColor = lanternGlow.material?.color;
    if (lanternColor?.setHex) lanternColor.setHex(palette.dustColor);
  };

  const state = {
    blend: 0, weight: 0, inside: false, hour, bloomEnabled, bloomAutoDisabled: false,
    shadowEnabled: false, drawCallCount: meshes.length, elapsed: 0,
    drawCallBudget: SAFEHOUSE_CFG.drawCallBudget, palette: evaluateSafehouseSunsetPalette(hour),
  };

  function setBloomEnabled(on) {
    bloomEnabled = !!on;
    const mat = glare.material;
    if (mat?.uniforms?.uStrength) mat.uniforms.uStrength.value = bloomEnabled ? 0.34 : 0.10;
    glare.visible = bloomEnabled;
    if (!bloomEnabled) glare.scale.setScalar(1);
    state.bloomEnabled = bloomEnabled;
    return { ...state };
  }

  function setHour(value) {
    const next = Number.isFinite(value) ? value : hour;
    hour = ((next % 24) + 24) % 24;
    return { ...state, hour };
  }

  function update(dt = 0, clock = null, playerPos = null, camera = null) {
    if (disposed) return { ...state };
    const raw = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    const step = Math.min(0.25, raw);
    elapsed += step;
    uniforms.uTime.value = elapsed;
    hour = readHour(clock);

    const inside = playerPos ? isInsideSafehouse(playerPos.x, playerPos.z, resolved) : blendState.inside;
    const weight = stepSafehouseBlend(blendState, inside, raw);
    uniforms.uSafehouseBlend.value = weight;

    const palette = evaluateSafehouseSunsetPalette(hour);
    applyPalette(palette);

    // 屋外では演出グループごと隠し、室内専用の太陽光も消灯する（屋外 FPS への影響ゼロ）。
    effects.visible = weight > 0.001;
    const sunIntensity = palette.sunIntensity * weight;
    sun.intensity = sunIntensity;
    sun.castShadow = weight > 0.35 && opts.shadows !== false;
    // 環境光・ランタンも室内専用。屋外では 0 にして世界全体を明るくしない。
    ambient.intensity = 0.62 * weight;
    const duskFill = 1 - clamp01((palette.sunIntensity - 0.25) / 0.9);
    lamp.intensity = weight * (0.45 + 1.85 * duskFill) * (hour >= 17.6 || hour <= 6.5 ? 1 : 0.5);

    // 窓のグレアは視線が窓に正対するほど強く（板感を消す）。
    if (glare.material?.uniforms?.uStrength) {
      const strength = (bloomEnabled ? 0.34 : 0.10) * (0.55 + 0.45 * weight);
      glare.material.uniforms.uStrength.value = strength;
    }
    if (camera && camera.position && rays.material?.uniforms?.uViewFade) {
      const dx = (camera.position.x ?? 0) - resolved.x;
      const dz = (camera.position.z ?? 0) - resolved.z;
      const len = Math.hypot(dx, dz) || 1;
      const facing = Math.abs(dx / len);
      rays.material.uniforms.uViewFade.value = 0.35 + 0.65 * facing;
    }
    if (dust.material?.uniforms?.uPixelRatio && typeof opts.pixelRatio === 'number') {
      dust.material.uniforms.uPixelRatio.value = opts.pixelRatio;
    }

    // 60fps を割り続けたら自動でブルーム（窓グレア）を落とす。
    if (autoFallback && bloomEnabled && raw > 0) {
      slowFrames = raw > 1 / 52 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
      if (slowFrames > 90) { bloomAutoDisabled = true; setBloomEnabled(false); slowFrames = 0; }
    }

    state.blend = blendState.blend;
    state.weight = weight;
    state.inside = inside;
    state.hour = hour;
    state.elapsed = elapsed;
    state.drawCallCount = meshes.length;
    state.shadowEnabled = sun.castShadow;
    state.bloomEnabled = bloomEnabled;
    state.bloomAutoDisabled = bloomAutoDisabled;
    state.palette = palette;
    return { ...state };
  }

  function getState() {
    return { ...state, blend: blendState.blend, weight: blendState.weight };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    root.removeFromParent?.();
    if (parent && typeof parent.remove === 'function') parent.remove(root);
    for (const mesh of meshes) {
      mesh.geometry?.dispose?.();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => { m.map?.dispose?.(); m.dispose?.(); });
      else { mat?.map?.dispose?.(); mat?.dispose?.(); }
    }
    meshes.length = 0;
    if (sun.dispose) sun.dispose();
    if (sun.shadow?.map) sun.shadow.map.dispose();
    if (lamp.dispose) lamp.dispose();
    if (ambient.dispose) ambient.dispose();
    state.drawCallCount = 0;
  }

  setBloomEnabled(bloomEnabled);
  update(0, null, null, null);

  return {
    root, plan: resolved, lights, meshes, uniforms,
    drawCallCount: meshes.length,
    get bloomEnabled() { return bloomEnabled; },
    update, setBloomEnabled, setHour, getState, dispose,
  };
}
