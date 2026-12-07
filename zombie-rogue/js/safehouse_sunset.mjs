// 安全地帯・室内セーフハウス「黄金の夕陽差し込みセット」（十三機兵防衛圏風・廃校の教室拠点）。
//
// 設計:
// - 配置・室内判定・フェード・時間帯パレットは Three.js 非依存の純データ／純関数。
//   Node（document 無し）でも import・テストできる。描画だけが createSafehouseClassroom。
// - 位置は実マップ（frontier_map.mjs の buildFrontierMap）を走査して選んだ空き地。
//   中央核 (18, -5)、幅 13.5m × 奥行 9.2m × 天井 3.8m。最寄りの既存コライダーまで 9.5m、
//   住宅集落まで 16.6m、旧国道・道路・池・丘・ランドマーク・獣道のいずれにも触れない。
//   スタート (0, 6) から北面の扉 (19.4, -9.6) まで 24.9m、途中に障害物は無い。
// - 描画は「リアルタイム影マップを使わない」のが前提。iOS Safari WebGL で実行中に
//   shadowMap / castShadow を切り替えると全シェーダー再コンパイルでフリーズするため、
//   室内の影は「手描きガッシュのテクスチャへベイク」して構造的に回避する。
//   sun.castShadow は既定 false（opts.shadows === true の明示指定時のみ）。
// - 手描きテクスチャ（いずれもブラウザ専用・Node では null に倒れる）:
//     床     : 木目フローリング ＋ 西 4 連窓の黄金ライトパッチ（方立・横桟の影）
//              ＋ 深い群青の隅影 ＋ 机の接地影まで焼き込み（1024×512）
//     壁アトラス: 漆喰壁（上部の群青グラデ＋腰壁の羽目板）/ 黒板（チョークの霞・板書）
//              / 木枠 / 掲示物（1024×512 の 4 スロット）
//     家具   : 机天板の木目・落書き・擦れ／椅子／ロッカーの青灰スチール縦スリット／
//              物資箱の板目（1024×512 の 2×2 タイル、インスタンス属性 aTile で切替）
// - ドローコールは合計 10（床1 / 壁シェル1 / 窓外グロー1 / 枝葉1 / カーテン1 /
//   家具1 / 光の筋1 / 埃1 / 窓グレア1 / ランタン光1）。屋外では演出グループ（7 本）を
//   隠し、室内専用の太陽光・環境光も切るので、屋外で残るのは建物としての床＋シェル＋家具。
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
  vistaUrl: '../assets/textures/safehouse_window_vista.webp',
});

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);
export const smoothstep01 = (t) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const finiteOr = (v, fallback) => (Number.isFinite(v) ? v : fallback);

// ─────────────────────────────────────────────────────────────
// 0. 俳優（プレイヤー・敵）へ共有する室内ライティング
//    blend 0 = 屋外（影響ゼロ）/ 1 = 教室内。actor_scene.mjs の共有マテリアルが
//    この uniform をそのまま読み、家具と同じ「暗部の群青リフト＋西窓側の黄金
//    フレネルリム」を受ける。値は createSafehouseClassroom と update が毎フレーム書く。
// ─────────────────────────────────────────────────────────────
export function createSafehouseActorLight() {
  return {
    blend: { value: 0 },
    rimColor: { value: [1.0, 0.820, 0.541] },        // #ffd18a（パレットで更新）
    indigoColor: { value: [0.153, 0.169, 0.420] },   // #272b6b
    windowDir: { value: [-1.0, 0.25, 0.0] },         // 本教室の大窓は西（-X）
    sunDir: { value: [0.0, -1.0, 0.0] },             // 太陽の側を向く単位ベクトル
    winX0: { value: 0 },
    winX1: { value: 1 },
    room: { value: [0, 0, 6.75, 4.6] },              // cx, cz, halfW, halfD
    rimStrength: { value: 0.85 },
  };
}

export const SAFEHOUSE_ACTOR_LIGHT = createSafehouseActorLight();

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

  // 物資箱とランタン。ランタンは壁から浮かせず、物資箱の上・机の上へ確実に接地させる
  // （footing と supportY を持たせ、テストが接地を検証できるようにする）。
  const crates = [
    { x: cx + 5.55, z: cz - 3.55, w: 0.82, h: 0.72, d: 0.66, yaw: 0.22 },
    { x: cx + 4.86, z: cz - 3.02, w: 0.62, h: 0.52, d: 0.52, yaw: -0.34 },
    { x: cx + 5.62, z: cz + 3.30, w: 0.70, h: 0.60, d: 0.58, yaw: 0.08 },
  ];
  const deskHost = desks.find((d) => d.id === 'desk_0_0') ?? desks[0];
  const lanterns = [
    Object.freeze({ kind: 'lantern', x: crates[0].x, z: crates[0].z, y: y + crates[0].h + 0.02, r: 0.10, footing: 'crate', supportY: y + crates[0].h }),
    Object.freeze({ kind: 'lantern', x: crates[2].x, z: crates[2].z, y: y + crates[2].h + 0.02, r: 0.10, footing: 'crate', supportY: y + crates[2].h }),
    Object.freeze({ kind: 'lantern', x: deskHost.x + 0.46, z: deskHost.z - 0.10, y: y + deskHost.top + 0.02, r: 0.09, footing: 'desk', supportY: y + deskHost.top }),
  ];

  const props = Object.freeze([
    ...crates.map((c) => Object.freeze({ kind: 'crate', ...c })),
    ...lanterns,
  ]);

  return Object.freeze({
    id: cfg.id, name: cfg.name,
    x: cx, z: cz, y,
    width: cfg.width, depth: cfg.depth, height: cfg.height,
    bounds, inner, door, windows, piers: Object.freeze(piers),
    colliders, desks: Object.freeze(desks), lockers, chalkboard, props, lanterns, crates: Object.freeze(crates),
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

/** 正規化済みの太陽方向を [x, y, z] 配列で返す（シェーダ uniform 用）。 */
function sunDirectionV() {
  const d = sunDirection();
  return [d.x, d.y, d.z];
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
// 3. 焼き込みライトマップ（純データ・Three.js 非依存）
//    床へ落ちる「4 連窓の黄金の光パッチ」「群青の隅影」「机の接地影」を
//    UV 空間の矩形群として計算する。描画（Canvas）もテストもこの 1 つのデータを見る。
// ─────────────────────────────────────────────────────────────

const RAY_REACH_M = 6.2;            // 窓から東へ届く光の長さ（m）
const RAY_SKEW = 0.26;              // 光の帯が遠方で開く量（× reach）

/**
 * 床テクスチャへ焼き込むライトマップの純データ。UV は床の (x0..x1, z0..z1) を 0..1 に写す。
 * 返す矩形のうち、patches = 窓枠の黄金光、mullions/crossBars = 方立・横桟の影、
 * shadows = 柱・隅に落ちる群青、deskShadows = 机の下の柔らかな接地影。
 */
export function computeSafehouseFloorBake(plan) {
  const p = plan && plan.bounds ? plan : planSafehouseClassroom();
  const b = p.bounds;
  const w = Math.max(1e-6, b.width), d = Math.max(1e-6, b.depth);
  const u0 = 0.02;
  const u1 = clamp01(u0 + RAY_REACH_M / w);
  const spreadV = (RAY_REACH_M * RAY_SKEW) / d;

  const patches = [];
  const mullions = [];
  const crossBars = [];
  for (const win of p.windows) {
    const v0 = clamp01((win.z0 - b.z0) / d);
    const v1 = clamp01((win.z1 - b.z0) / d);
    patches.push(Object.freeze({
      u0, u1, v0, v1,
      farV0: clamp01(v0 - spreadV), farV1: clamp01(v1 + spreadV),
      strength: 0.92,
    }));
    // 中央の方立（バテン）の影: 窓の中央を縦に走る暗帯。遠方へ行くほど幅が広がる。
    const vMid = (v0 + v1) / 2;
    mullions.push(Object.freeze({ u0, u1, v: vMid, half: 0.006 + 0.5 * 0.012 }));
    // 横桟（トランサム）の影: 光の帯を横切る暗帯。
    const uMid = clamp01((u0 + u1) / 2);
    crossBars.push(Object.freeze({ u: uMid, half: clamp01(0.35 / w), v0: clamp01(v0 - spreadV * 0.5), v1: clamp01(v1 + spreadV * 0.5) }));
  }

  // 深い群青の影: 東壁際（黒板側）・南北の隅・窓間の柱の足元。
  // Golden Reference は「窓光の黄金」と「群青の影」のコントラストを大幅に強める。
  const shadows = [
    Object.freeze({ u0: 0.78, u1: 1.0, v0: 0.0, v1: 1.0, strength: 0.80 }),   // 東壁の寄せ影
    Object.freeze({ u0: 0.0, u1: 1.0, v0: 0.90, v1: 1.0, strength: 0.72 }),   // 南壁（+Z）の隅
    Object.freeze({ u0: 0.0, u1: 1.0, v0: 0.0, v1: 0.10, strength: 0.68 }),   // 北壁（-Z）の隅
    Object.freeze({ u0: 0.0, u1: 0.06, v0: 0.0, v1: 1.0, strength: 0.55 }),   // 窓壁の足元
  ];
  for (const pier of p.piers) {
    const v = clamp01((pier.cz - b.z0) / d);
    shadows.push(Object.freeze({ u0: 0.0, u1: 0.20, v0: clamp01(v - 0.035), v1: clamp01(v + 0.035), strength: 0.62 }));
  }

  const deskShadows = p.desks.map((desk) => Object.freeze({
    u: (desk.x - b.x0) / w, v: (desk.z - b.z0) / d,
    ru: (desk.w * 0.72) / w, rv: (desk.d * 0.86) / d,
    strength: 0.74,
  }));

  return Object.freeze({
    width: w, depth: d,
    patches: Object.freeze(patches),
    mullions: Object.freeze(mullions),
    crossBars: Object.freeze(crossBars),
    shadows: Object.freeze(shadows),
    deskShadows: Object.freeze(deskShadows),
  });
}

// ─────────────────────────────────────────────────────────────
// 4. 手描きガッシュ・テクスチャ（ブラウザ専用・Node では安全に null）
// ─────────────────────────────────────────────────────────────

export const SAFEHOUSE_TEX = Object.freeze({
  floor: Object.freeze({ w: 1024, h: 512 }),
  wall: Object.freeze({ w: 1024, h: 512 }),
  furniture: Object.freeze({ w: 1024, h: 512 }),
});

/** 壁アトラスの 4 スロット（UV。u,v が左下、su,sv が幅・高さ）。 */
export const SAFEHOUSE_ATLAS = Object.freeze({
  wall: Object.freeze({ u: 0.0, v: 0.0, su: 0.5, sv: 1.0 }),        // 漆喰＋腰壁（512×512）
  board: Object.freeze({ u: 0.5, v: 0.5, su: 0.5, sv: 0.5 }),        // 黒板（512×256）
  wood: Object.freeze({ u: 0.5, v: 0.25, su: 0.5, sv: 0.25 }),       // 框・羽目板（512×128）
  notice: Object.freeze({ u: 0.5, v: 0.0, su: 0.5, sv: 0.25 }),      // 掲示物（512×128）
});

/** 家具アトラスのタイル（2×2）。 */
export const SAFEHOUSE_FURNITURE_TILES = Object.freeze({
  desk: 0, seat: 1, steel: 2, crate: 3,
});

export const SAFEHOUSE_VISTA_URL = SAFEHOUSE_CFG.vistaUrl;

const tileOf = (slot) => [slot.u, slot.v, slot.su, slot.sv];

const canvas2d = (T, w, h, createCanvas) => {
  if (!T || typeof T.CanvasTexture !== 'function') return null;
  let canvas = null;
  try {
    if (typeof createCanvas === 'function') canvas = createCanvas(w, h);
    else if (typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
      canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
    }
  } catch {
    return null;
  }
  if (!canvas) return null;
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) return null;
  return { canvas, ctx };
};

const finishTexture = (T, canvas, name) => {
  const tex = new T.CanvasTexture(canvas);
  tex.name = name;
  if (typeof T.SRGBColorSpace !== 'undefined') tex.colorSpace = T.SRGBColorSpace;
  else if (typeof T.sRGBEncoding !== 'undefined') tex.encoding = T.sRGBEncoding;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  if (typeof T.LinearMipmapLinearFilter !== 'undefined') tex.minFilter = T.LinearMipmapLinearFilter;
  if (typeof T.ClampToEdgeWrapping !== 'undefined') { tex.wrapS = T.ClampToEdgeWrapping; tex.wrapT = T.ClampToEdgeWrapping; }
  tex.needsUpdate = true;
  return tex;
};

const paintRng = (seed) => {
  let s = (seed >>> 0) || 0x9e3779b1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    s = Math.imul(s, 1274126177) >>> 0;
    return (s >>> 0) / 4294967296;
  };
};

const rgba = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

/** 斜めに開く光の帯を縦スライスで塗る（UV → canvas 座標は呼び側で決める）。 */
function paintSkewedBand(ctx, x0, x1, y0a, y0b, y1a, y1b, steps, styleOf) {
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const xa = x0 + (x1 - x0) * t;
    const xb = x0 + (x1 - x0) * ((i + 1) / steps);
    const va = y0a + (y1a - y0a) * t;
    const vb = y0b + (y1b - y0b) * t;
    const top = Math.min(va, vb), bot = Math.max(va, vb);
    ctx.fillStyle = styleOf(t);
    ctx.fillRect(xa, top, Math.max(1, xb - xa + 1), Math.max(1, bot - top));
  }
}

/** 床: 木目フローリング ＋ 窓枠の黄金光・群青影・机の接地影を焼き込む。 */
export function createSafehouseFloorTexture(T, plan = null, opts = {}) {
  const bake = computeSafehouseFloorBake(plan);
  const size = SAFEHOUSE_TEX.floor;
  const surface = canvas2d(T, size.w, size.h, opts.createCanvas);
  if (!surface) return null;
  const { ctx } = surface;
  const W = size.w, H = size.h;
  const rand = paintRng(0x51ab77);

  // ── 板張りの下地（落ち着いた学校のフローリング #5c4132 を軸に沈める）──
  // 窓光は加算で焼き、影は群青の乗算で落とす。下地自体は明るくしすぎない
  // （全体が薄茶色に白飛びしないよう、ハイライト側を抑える）。
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, 'rgb(96,66,42)');
  base.addColorStop(0.55, 'rgb(78,52,32)');
  base.addColorStop(1, 'rgb(54,36,22)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  const planks = 18;
  const plankH = H / planks;
  for (let i = 0; i < planks; i++) {
    const y = i * plankH;
    const tone = 0.60 + rand() * 0.34;
    ctx.fillStyle = rgba(92 * tone, 62 * tone, 40 * tone, 0.95);
    ctx.fillRect(0, y, W, plankH - 1.5);
    // 板の継ぎ目（強く。遠目でも板が読める）
    ctx.fillStyle = 'rgba(24,14,7,0.78)';
    ctx.fillRect(0, y + plankH - 3, W, 3);
    // 年輪・筆致（乾いたガッシュのドライブラシ）
    for (let k = 0; k < 26; k++) {
      const gx = rand() * W, gy = y + rand() * plankH;
      const len = 30 + rand() * 220;
      ctx.fillStyle = rand() < 0.5 ? 'rgba(40,24,13,0.30)' : 'rgba(186,140,96,0.22)';
      ctx.fillRect(gx, gy, len, 1 + rand() * 2.4);
    }
    // 板の端の小口（縦の短い継ぎ目）
    const seams = 1 + ((i * 7) % 3);
    for (let k = 0; k < seams; k++) {
      ctx.fillStyle = 'rgba(38,22,10,0.55)';
      ctx.fillRect(((i * 331 + k * 419) % W), y, 2.5, plankH - 3);
    }
    // 擦れ傷
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = 'rgba(240,204,156,0.14)';
      ctx.fillRect(rand() * W, y + rand() * plankH, 18 + rand() * 90, 0.8 + rand() * 1.2);
    }
  }
  // 広い色ムラ（水彩の暈し）
  for (let i = 0; i < 40; i++) {
    const g = ctx.createRadialGradient(rand() * W, rand() * H, 2, rand() * W, rand() * H, 40 + rand() * 160);
    g.addColorStop(0, rand() < 0.5 ? 'rgba(255,214,150,0.07)' : 'rgba(52,36,60,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // ── 西 4 連窓の黄金ライトパッチ（加算で焼き込み）──
  ctx.globalCompositeOperation = 'lighter';
  for (const patch of bake.patches) {
    const x0 = patch.u0 * W, x1 = patch.u1 * W;
    // 床クアッドの uv は北 (z0) が v=1。flipY 済み CanvasTexture では canvas 上端が北なので
    // bake の b（0=北）はそのまま canvas y に写せる。
    const yNear0 = patch.v0 * H, yNear1 = patch.v1 * H;
    const yFar0 = patch.farV0 * H, yFar1 = patch.farV1 * H;
    paintSkewedBand(ctx, x0, x1, yNear0, yNear1, yFar0, yFar1, 40, (t) => {
      const fade = Math.pow(1 - t, 0.85) * (0.72 + rand() * 0.28);
      return rgba(255, 214, 126, 0.34 * fade + 0.03);
    });
    // 窓際の白飛び寸前の核
    ctx.fillStyle = 'rgba(255,246,214,0.46)';
    ctx.fillRect(x0, Math.min(yNear0, yNear1), Math.max(2, 0.02 * W), Math.abs(yNear1 - yNear0));
    // 遠方の裾の跳ね（窓光の反射）
    ctx.fillStyle = 'rgba(255,198,110,0.10)';
    ctx.fillRect(x1 - 0.04 * W, Math.min(yFar0, yFar1), 0.05 * W, Math.abs(yFar1 - yFar0));
  }
  // 埃のきらめき（黄金の粒子を床にも焼く）
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = 'rgba(255,232,176,0.12)';
    ctx.fillRect(rand() * W, rand() * H, 1 + rand() * 2, 1 + rand() * 2);
  }
  ctx.globalCompositeOperation = 'source-over';

  // ── 方立・横桟の影（乗算でクッキリ。黄金の光パッチに窓格子を刻む）──
  ctx.globalCompositeOperation = 'multiply';
  for (const m of bake.mullions) {
    const x0 = m.u0 * W, x1 = m.u1 * W, y = m.v * H, half = Math.max(1, m.half * H);
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, 'rgba(30,26,54,0.82)');
    g.addColorStop(1, 'rgba(78,66,62,0.06)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y - half, x1 - x0, half * 2);
  }
  for (const cb of bake.crossBars) {
    const x = cb.u * W, half = Math.max(1, cb.half * W);
    ctx.fillStyle = 'rgba(34,28,46,0.72)';
    ctx.fillRect(x - half, cb.v0 * H, half * 2, (cb.v1 - cb.v0) * H);
  }
  // 方立の足元の厚い影
  for (const s of bake.shadows) {
    if (s.u1 - s.u0 > 0.5) continue;                    // 壁沿いは別処理
    const x0 = s.u0 * W, w = (s.u1 - s.u0) * W;
    const y0 = s.v0 * H, h = (s.v1 - s.v0) * H;
    const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    g.addColorStop(0, rgba(38, 40, 82, 0.9 * s.strength));
    g.addColorStop(1, 'rgba(38,40,82,0.03)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);
  }

  // ── 深い群青〜藍紫の隅影（乗算）──
  for (const s of bake.shadows) {
    if (s.u1 - s.u0 > 0.5) {
      const y0 = s.v0 * H, h = (s.v1 - s.v0) * H;
      const g = ctx.createLinearGradient(0, 0, W, 0);
      if (s.u0 > 0.5) {                                  // 東壁の寄せ影
        g.addColorStop(0, 'rgba(52,56,110,0.05)');
        g.addColorStop(1, rgba(27, 30, 78, 0.92 * s.strength));
      } else {
        g.addColorStop(0, 'rgba(27,30,78,0.0)');
        g.addColorStop(1, rgba(27, 30, 78, 0.84 * s.strength));
      }
      ctx.fillStyle = g;
      ctx.fillRect(s.u0 * W, y0, (s.u1 - s.u0) * W, h);
    }
  }
  // 南・北の隅（v 方向グラデ）
  for (const s of bake.shadows) {
    if (s.u1 - s.u0 <= 0.5) continue;
    if (s.v1 - s.v0 > 0.5) continue;
    const y0 = s.v0 * H, h = (s.v1 - s.v0) * H;
    const fromNorth = s.v0 < 0.5;
    const g = ctx.createLinearGradient(0, fromNorth ? 0 : H, 0, fromNorth ? y0 + h : y0);
    g.addColorStop(0, 'rgba(30,34,80,0.0)');
    g.addColorStop(1, rgba(30, 34, 80, 0.88 * s.strength));
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, W, h);
  }
  // ── 机の下の柔らかな接地影 ──
  for (const ds of bake.deskShadows) {
    const cx = ds.u * W, cy = ds.v * H;
    const rx = Math.max(6, ds.ru * W), ry = Math.max(6, ds.rv * H);
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, rgba(30, 32, 78, 0.78 * ds.strength));
    g.addColorStop(0.7, rgba(30, 32, 78, 0.30 * ds.strength));
    g.addColorStop(1, 'rgba(30,32,78,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
  }
  ctx.globalCompositeOperation = 'source-over';

  return finishTexture(T, surface.canvas, 'safehouse floor (baked window light)');
}

/** 壁アトラス: 漆喰壁＋黒板＋木枠＋掲示物を 1 枚に描く。 */
export function createSafehouseWallAtlas(T, opts = {}) {
  const size = SAFEHOUSE_TEX.wall;
  const surface = canvas2d(T, size.w, size.h, opts.createCanvas);
  if (!surface) return null;
  const { ctx } = surface;
  const W = size.w, H = size.h;
  const rand = paintRng(0x7ab31c);
  const A = SAFEHOUSE_ATLAS;

  // ── 漆喰壁（左半分 512×512、下半分に腰壁の羽目板）──
  const wallSlot = { x: A.wall.u * W, y: (1 - A.wall.v - A.wall.sv) * H, w: A.wall.su * W, h: A.wall.sv * H };
  {
    const x = wallSlot.x, y = wallSlot.y, w = wallSlot.w, h = wallSlot.h;
    // 基本色 #9b9187（漆喰）を軸に、天井際は群青、腰壁際は沈む。
    // Golden Reference は「白飛びさせない」ので、上端の中間調を 178 までに抑える。
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgb(52,58,116)');        // 天井際の深い群青
    g.addColorStop(0.22, 'rgb(78,84,140)');
    g.addColorStop(0.46, 'rgb(132,126,138)');
    g.addColorStop(0.72, 'rgb(155,145,135)');   // #9b9187
    g.addColorStop(1, 'rgb(118,108,98)');       // 腰壁際へ落ちる
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    // 水彩の筆ムラ
    for (let i = 0; i < 260; i++) {
      const bx = x + rand() * w, by = y + rand() * h;
      ctx.fillStyle = rand() < 0.5 ? 'rgba(226,218,204,0.16)' : 'rgba(70,74,116,0.12)';
      ctx.fillRect(bx, by, 6 + rand() * 46, 1 + rand() * 3.4);
    }
    // 上端・隅の群青グラデーション
    for (const [gx0, gy0, gx1, gy1, a] of [
      [x, y, x + w, y + h * 0.5, 0.5],
      [x, y, x + w * 0.4, y + h, 0.34],
      [x + w, y, x + w * 0.6, y + h, 0.30],
    ]) {
      const rg = ctx.createRadialGradient(gx1, gy1, 8, gx1, gy1, Math.max(w, h) * (a + 0.4));
      rg.addColorStop(0, rgba(36, 42, 104, 0.72 * a));
      rg.addColorStop(1, 'rgba(36,42,104,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x, y, w, h);
    }
    // 腰壁の木の羽目板（下 32%）
    const wy = y + h * 0.68;
    ctx.fillStyle = 'rgb(104,70,44)';
    ctx.fillRect(x, wy, w, h - (wy - y));
    for (let i = 0; i < 9; i++) {
      const py = wy + i * ((h - (wy - y)) / 9);
      ctx.fillStyle = rgba(150 * (0.85 + rand() * 0.3), 102 * (0.85 + rand() * 0.3), 62, 0.9);
      ctx.fillRect(x, py + 1, w, (h - (wy - y)) / 9 - 2);
      ctx.fillStyle = 'rgba(38,24,14,0.5)';
      ctx.fillRect(x, py, w, 1.4);
      for (let k = 0; k < 12; k++) {
        ctx.fillStyle = rand() < 0.5 ? 'rgba(60,38,20,0.16)' : 'rgba(210,166,118,0.14)';
        ctx.fillRect(x + rand() * w, py + rand() * ((h - (wy - y)) / 9), 20 + rand() * 90, 1 + rand() * 2);
      }
    }
    // 見切り縁（腰壁の上の細い帯）
    ctx.fillStyle = 'rgba(70,48,30,0.9)';
    ctx.fillRect(x, wy - 4, w, 5);
  }

  // ── 黒板（右上 512×256）──
  {
    const x = A.board.u * W, y = (1 - A.board.v - A.board.sv) * H, w = A.board.su * W, h = A.board.sv * H;
    ctx.fillStyle = 'rgb(30,52,46)';
    ctx.fillRect(x, y, w, h);
    // 深い黒板緑のムラ
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = rand() < 0.5 ? 'rgba(18,38,34,0.5)' : 'rgba(58,92,78,0.30)';
      ctx.fillRect(x + rand() * w, y + rand() * h, 20 + rand() * 120, 2 + rand() * 6);
    }
    // チョークの消し跡（白い霞）
    for (let i = 0; i < 70; i++) {
      const rx = x + rand() * w, ry = y + rand() * h;
      const g = ctx.createRadialGradient(rx, ry, 1, rx, ry, 18 + rand() * 60);
      g.addColorStop(0, 'rgba(232,238,228,0.16)');
      g.addColorStop(1, 'rgba(232,238,228,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx - 60, ry - 60, 120, 120);
    }
    // 板書の掠れ（縦書き風の擦れ線・丸数字の残り）
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = 'rgba(238,244,234,0.22)';
      const lx = x + 18 + rand() * (w - 60), ly = y + 16 + rand() * (h - 40);
      ctx.fillRect(lx, ly, 3 + rand() * 46, 1.6 + rand() * 2.2);
    }
    // 木の枠
    ctx.fillStyle = 'rgb(96,66,42)';
    ctx.fillRect(x - 6, y - 6, w + 12, 6);
    ctx.fillRect(x - 6, y + h, w + 12, 8);
    ctx.fillRect(x - 6, y - 6, 6, h + 14);
    ctx.fillRect(x + w, y - 6, 6, h + 14);
    // チョーク受け（木目）
    ctx.fillStyle = 'rgb(140,104,64)';
    ctx.fillRect(x - 4, y + h + 8, w + 8, 12);
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = rand() < 0.5 ? 'rgba(70,46,24,0.35)' : 'rgba(214,176,128,0.28)';
      ctx.fillRect(x + rand() * w, y + h + 9 + rand() * 10, 16 + rand() * 60, 1);
    }
  }

  // ── 木（右中 512×128）──
  {
    const x = A.wood.u * W, y = (1 - A.wood.v - A.wood.sv) * H, w = A.wood.su * W, h = A.wood.sv * H;
    ctx.fillStyle = 'rgb(104,70,42)';
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < 6; i++) {
      const py = y + i * (h / 6);
      ctx.fillStyle = rgba(148 * (0.85 + rand() * 0.35), 100 * (0.85 + rand() * 0.35), 60, 0.95);
      ctx.fillRect(x, py + 1, w, h / 6 - 1.5);
      ctx.fillStyle = 'rgba(44,28,16,0.5)';
      ctx.fillRect(x, py, w, 1.2);
      for (let k = 0; k < 16; k++) {
        ctx.fillStyle = rand() < 0.5 ? 'rgba(60,38,20,0.20)' : 'rgba(216,170,120,0.16)';
        ctx.fillRect(x + rand() * w, py + rand() * (h / 6), 24 + rand() * 120, 1 + rand() * 2);
      }
    }
  }

  // ── 掲示物（右下 512×128）──
  {
    const x = A.notice.u * W, y = (1 - A.notice.v - A.notice.sv) * H, w = A.notice.su * W, h = A.notice.sv * H;
    ctx.fillStyle = 'rgb(126,96,66)';
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = rand() < 0.5 ? 'rgba(90,66,44,0.5)' : 'rgba(170,142,106,0.4)';
      ctx.fillRect(x + rand() * w, y + rand() * h, 2 + rand() * 10, 2 + rand() * 6);
    }
    // 画鋲の影（隅を落として貼ってある感を出す）
    const paperW = (w - 26) / 5;
    for (let i = 0; i < 5; i++) {
      const px = x + 10 + i * (paperW + 2);
      const ph = h * (0.56 + ((i * 37) % 5) * 0.05);
      ctx.fillStyle = 'rgba(40,30,22,0.45)';
      ctx.fillRect(px + 2, y + 12, paperW, ph);
      ctx.fillStyle = i === 1 ? 'rgb(240,232,206)' : 'rgb(224,214,186)';
      ctx.fillRect(px, y + 10, paperW, ph);
      ctx.fillStyle = 'rgba(60,56,50,0.45)';
      for (let k = 0; k < 5; k++) ctx.fillRect(px + 4, y + 18 + k * 7, paperW - 8, 1);
      // 画鋲
      ctx.fillStyle = i % 2 ? 'rgb(150,72,60)' : 'rgb(70,84,120)';
      ctx.fillRect(px + paperW / 2 - 2, y + 12, 4, 4);
    }
  }

  return finishTexture(T, surface.canvas, 'safehouse wall atlas (plaster, board, notice)');
}

/** 家具アトラス: 机天板の木目・落書き・擦れ／座面／ロッカーのスチール／物資箱。 */
export function createSafehouseFurnitureAtlas(T, opts = {}) {
  const size = SAFEHOUSE_TEX.furniture;
  const surface = canvas2d(T, size.w, size.h, opts.createCanvas);
  if (!surface) return null;
  const { ctx } = surface;
  const W = size.w, H = size.h;
  const rand = paintRng(0x2be1a4);
  const TW = W / 2, TH = H / 2;
  const tileAt = (index) => ({ x: (index % 2) * TW, y: Math.floor(index / 2) * TH });

  const woodGrain = (x, y, w, h, base, lines = 40) => {
    ctx.fillStyle = base;
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < lines; i++) {
      ctx.fillStyle = rand() < 0.45 ? 'rgba(66,40,22,0.24)' : 'rgba(226,182,130,0.18)';
      ctx.fillRect(x + rand() * w, y + rand() * h, 24 + rand() * 150, 1 + rand() * 2.6);
    }
    for (let i = 0; i < 6; i++) {                       // 節
      const nx = x + rand() * w, ny = y + rand() * h;
      const g = ctx.createRadialGradient(nx, ny, 1, nx, ny, 8 + rand() * 14);
      g.addColorStop(0, 'rgba(70,42,22,0.55)');
      g.addColorStop(1, 'rgba(70,42,22,0)');
      ctx.fillStyle = g;
      ctx.fillRect(nx - 16, ny - 16, 32, 32);
    }
  };

  // ── 机天板（左上）: 落ち着いた木目（#7e593e）＋落書き＋擦れ傷 ──
  {
    const { x, y } = tileAt(SAFEHOUSE_FURNITURE_TILES.desk);
    woodGrain(x, y, TW, TH, 'rgb(126,89,62)', 70);
    // 落書き（消しゴムで消し切れていない鉛筆の走り書き）
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = 'rgba(52,48,68,0.52)';
      const lx = x + 20 + rand() * (TW - 60), ly = y + 20 + rand() * (TH - 60);
      ctx.fillRect(lx, ly, 4 + rand() * 44, 1.4 + rand() * 2.4);
      if (i % 3 === 0) ctx.fillRect(lx, ly + 3, 1.8, 10 + rand() * 24);
      if (i % 5 === 0) {                                 // 小さい落書きの輪
        ctx.fillStyle = 'rgba(52,48,68,0.42)';
        ctx.fillRect(lx, ly - 2, 16 + rand() * 12, 2);
        ctx.fillRect(lx, ly + 8, 14 + rand() * 14, 2);
      }
    }
    // 目立つ擦れ（白い乾いた跡）
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = 'rgba(236,214,180,0.22)';
      ctx.fillRect(x + rand() * TW, y + rand() * TH, 20 + rand() * 90, 1.6 + rand() * 3);
    }
    // 木口の縁
    ctx.fillStyle = 'rgba(58,34,18,0.7)';
    ctx.fillRect(x, y, TW, 4);
    ctx.fillRect(x, y + TH - 4, TW, 4);
  }

  // ── 椅子の座面（右上）──
  {
    const { x, y } = tileAt(SAFEHOUSE_FURNITURE_TILES.seat);
    woodGrain(x, y, TW, TH, 'rgb(128,96,68)', 46);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = 'rgba(52,36,22,0.22)';
      ctx.fillRect(x + rand() * TW, y + rand() * TH, 30 + rand() * 120, 1.4 + rand() * 2);
    }
  }

  // ── ロッカーのスチール（左下）: くすんだ青灰（#454a63）＋縦スリット＋陰影 ──
  {
    const { x, y } = tileAt(SAFEHOUSE_FURNITURE_TILES.steel);
    const g = ctx.createLinearGradient(x, y, x + TW, y + TH);
    g.addColorStop(0, 'rgb(74,79,104)');
    g.addColorStop(0.5, 'rgb(58,63,88)');
    g.addColorStop(1, 'rgb(44,48,68)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, TW, TH);
    // 塗装のムラ・錆
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = rand() < 0.6 ? 'rgba(34,38,52,0.28)' : 'rgba(150,160,178,0.14)';
      ctx.fillRect(x + rand() * TW, y + rand() * TH, 3 + rand() * 30, 1 + rand() * 6);
    }
    // 縦スリット（通気孔）
    for (let i = 0; i < 8; i++) {
      const sx = x + 14 + i * (TW - 28) / 8;
      ctx.fillStyle = 'rgba(18,22,30,0.85)';
      ctx.fillRect(sx, y + 18, 3, TH - 36);
      ctx.fillStyle = 'rgba(170,180,196,0.30)';
      ctx.fillRect(sx + 3, y + 18, 1.4, TH - 36);
    }
    // パネルの境目・ハンドルの陰
    ctx.fillStyle = 'rgba(24,28,38,0.7)';
    ctx.fillRect(x + TW / 2 - 1.5, y, 3, TH);
    ctx.fillStyle = 'rgba(16,20,26,0.8)';
    ctx.fillRect(x + TW / 2 + 10, y + TH * 0.44, 6, 26);
    // 上端のハイライト（夕陽の面取り）
    ctx.fillStyle = 'rgba(196,202,214,0.24)';
    ctx.fillRect(x, y, TW, 3);
    ctx.fillStyle = 'rgba(16,20,26,0.45)';
    ctx.fillRect(x, y + TH - 4, TW, 4);
  }

  // ── 物資箱（右下）: 板目（#4c342a）・補強・スタンプ ──
  {
    const { x, y } = tileAt(SAFEHOUSE_FURNITURE_TILES.crate);
    woodGrain(x, y, TW, TH, 'rgb(76,52,42)', 40);
    for (let i = 0; i < 5; i++) {                       // 横板の継ぎ目
      const py = y + i * (TH / 5);
      ctx.fillStyle = 'rgba(46,28,14,0.6)';
      ctx.fillRect(x, py, TW, 2.4);
      ctx.fillStyle = 'rgba(214,170,120,0.18)';
      ctx.fillRect(x, py + 2.4, TW, 1.6);
    }
    // 角の補強金具（青灰のスチール帯）
    ctx.fillStyle = 'rgba(96,106,112,0.95)';
    ctx.fillRect(x, y, 14, TH);
    ctx.fillRect(x + TW - 14, y, 14, TH);
    ctx.fillStyle = 'rgba(196,206,208,0.55)';
    ctx.fillRect(x + 2, y, 2.4, TH);
    ctx.fillRect(x + TW - 12, y, 2.4, TH);
    // 上下の縁金具
    ctx.fillStyle = 'rgba(96,106,112,0.95)';
    ctx.fillRect(x, y, TW, 9);
    ctx.fillRect(x, y + TH - 9, TW, 9);
    ctx.fillStyle = 'rgba(210,218,218,0.4)';
    ctx.fillRect(x, y + 1.5, TW, 1.8);
    ctx.fillRect(x, y + TH - 7.5, TW, 1.8);
    // スタンプ（褪せた黒インク）
    ctx.fillStyle = 'rgba(40,36,32,0.5)';
    ctx.fillRect(x + TW * 0.3, y + TH * 0.34, TW * 0.34, 2.4);
    ctx.fillRect(x + TW * 0.3, y + TH * 0.34, 2.4, TH * 0.2);
    ctx.fillRect(x + TW * 0.3, y + TH * 0.54, TW * 0.34, 2.4);
  }

  return finishTexture(T, surface.canvas, 'safehouse furniture atlas (wood, steel, crate)');
}

/**
 * 窓外の実絵アセット（高輝度の夕陽）を非同期で読む。読み込み完了までは既存の
 * 黄金グラデ＋逆光葉シェーダーがそのまま見える（uVistaMix = 0）。
 * Node / TextureLoader 無し / 404 では何もしない（status を返すだけ）。
 */
export function loadSafehouseWindowVista(T, uniforms, opts = {}) {
  const result = { status: 'skipped', texture: null, url: opts.url ?? SAFEHOUSE_VISTA_URL };
  if (!T || typeof T.TextureLoader !== 'function') return result;
  if (typeof document === 'undefined' || !document) return result;
  try {
    const loader = new T.TextureLoader();
    if (typeof loader.setCrossOrigin === 'function') loader.setCrossOrigin?.('anonymous');
    result.status = 'loading';
    let loadUrl = result.url;
    try {
      if (typeof loadUrl === 'string' && !/^(https?:|data:|blob:|\/)/i.test(loadUrl)) {
        loadUrl = new URL(loadUrl, import.meta.url).href;
      }
    } catch { /* keep raw url */ }
    loader.load(
      loadUrl,
      (tex) => {
        if (!tex) { result.status = 'fallback'; return; }
        if (result.cancelled) { tex.dispose?.(); return; }
        if (typeof T.SRGBColorSpace !== 'undefined') tex.colorSpace = T.SRGBColorSpace;
        result.texture = tex;
        result.status = 'ready';
        if (uniforms?.uVista?.value !== undefined) uniforms.uVista.value = tex;
        if (uniforms?.uVistaMix?.value !== undefined) uniforms.uVistaMix.value = 1;
        if (typeof opts.onLoad === 'function') opts.onLoad(tex);
      },
      undefined,
      () => { result.status = 'fallback'; },
    );
  } catch {
    result.status = 'fallback';
  }
  return result;
}

// ─────────────────────────────────────────────────────────────
// 5. 室内空間・プロップ・黄金夕陽の描画（Three.js）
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
  // 手描きアトラスを貼る面は「ほぼ白」の頂点色にして、色はテクスチャに任せる
  // （頂点色は map に乗算されるので、濃い色を置くと漆喰が黒く潰れる）。
  floor: 0x9c673b, floorAlt: 0x6b4528, wall: 0xf2efe8, wallWarm: 0xeae4d8,
  ceiling: 0xa8aec4, frame: 0xf2e8dc, board: 0x223632, tray: 0xe8dcc8, skirting: 0xd8cbb8,
  paper: 0xefe6cf,
});

// Golden Reference（safehouse_sunset_sim.html）の家具・建築の基本色と粗さ。
// 白飛びしない落ち着いた学校の素材色で、焼き込み影の群青と対比させる。
export const SAFEHOUSE_SURFACE = Object.freeze({
  floor: Object.freeze({ color: 0x5c4132, roughness: 0.42, metalness: 0.06 }),
  deskTop: Object.freeze({ color: 0x7e593e, roughness: 0.48, metalness: 0.04 }),
  apron: Object.freeze({ color: 0x4c342a, roughness: 0.65, metalness: 0.02 }),
  steelLeg: Object.freeze({ color: 0x3c4054, roughness: 0.48, metalness: 0.40 }),
  locker: Object.freeze({ color: 0x454a63, roughness: 0.48, metalness: 0.40 }),
  plaster: Object.freeze({ color: 0x9b9187, roughness: 0.88, metalness: 0.02 }),
  board: Object.freeze({ color: 0x203832, roughness: 0.85, metalness: 0.02 }),
});

const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const col3 = (hex) => [ch(hex, 16), ch(hex, 8), ch(hex, 0)];

const TILE_FULL = Object.freeze([0, 0, 1, 1]);
const slabTile = (slot) => tileOf(slot);
const WALL_TILE = slabTile(SAFEHOUSE_ATLAS.wall);
const BOARD_TILE = slabTile(SAFEHOUSE_ATLAS.board);
const WOOD_TILE = slabTile(SAFEHOUSE_ATLAS.wood);
const NOTICE_TILE = slabTile(SAFEHOUSE_ATLAS.notice);
// 天井は漆喰の上半分（腰壁を含めない）だけを貼る。
const CEILING_TILE = Object.freeze([SAFEHOUSE_ATLAS.wall.u, 0.52, SAFEHOUSE_ATLAS.wall.su, 0.44]);

/** 位置・法線・色・UV・アトラスタイルを積む最小のジオメトリビルダ。四角形だけを並べる。 */
function makeQuadBuilder() {
  const pos = [], nor = [], col = [], uvArr = [], tileArr = [], idx = [];
  const push = (a, b, c, d, color, tile) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const base = pos.length / 3;
    const t = tile || TILE_FULL;
    for (const v of [a, b, c, d]) { pos.push(v[0], v[1], v[2]); nor.push(nx, ny, nz); col.push(color[0], color[1], color[2]); tileArr.push(t[0], t[1], t[2], t[3]); }
    uvArr.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  /** 軸並行の直方体（6面）。 */
  const box = (x0, y0, z0, x1, y1, z1, color, tile) => {
    const c = Array.isArray(color) ? color : col3(color);
    push([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c, tile); // +Y
    push([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c, tile); // -Y
    push([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], c, tile); // -Z
    push([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c, tile); // +Z
    push([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c, tile); // -X
    push([x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0], c, tile); // +X
  };
  const quad = (a, b, c, d, color, tile) => push(a, b, c, d, Array.isArray(color) ? color : col3(color), tile);
  return { pos, nor, col, uvArr, tileArr, idx, box, quad };
}

function geometryOf(T, b) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(b.uvArr, 2));
  g.setAttribute('aTile', new T.Float32BufferAttribute(b.tileArr, 4));
  g.setIndex(b.idx);
  return g;
}

/**
 * 視線×法線のフレネルで黄金のリムを足す（室内ブレンド連動・uRimStrength で強度制御）。
 * Golden Reference（safehouse_sunset_sim.html）の数式をそのまま移植:
 *  - 暗部（luma < 0.42）を黒ではなく深い群青へ持ち上げる（uIndigoColor）
 *  - 西窓（-X）を向くエッジへ、窓に近いほど強い黄金フレネルリム
 * さらに、アトラスを貼ったときの UV をインスタンス／面ごとに切り替えるため
 * `aTile`（offsetU, offsetV, scaleU, scaleV）で vMapUv を上書きする。
 */
export function applyGoldenRim(material, uniforms) {
  if (!material) return material;
  const prevCompile = material.onBeforeCompile;
  const prevKey = typeof material.customProgramCacheKey === 'function' ? material.customProgramCacheKey() : '';
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
    shader.uniforms.uSafehouseBlend = uniforms.uSafehouseBlend;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uSheenDir = uniforms.uSheenDir;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uIndigoColor = uniforms.uIndigoColor;
    shader.uniforms.uIndigoStrength = uniforms.uIndigoStrength;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uWindowDir = uniforms.uWindowDir;
    shader.uniforms.uWinX0 = uniforms.uWinX0;
    shader.uniforms.uWinX1 = uniforms.uWinX1;
    shader.vertexShader = `attribute vec4 aTile;\nvarying vec3 vSnPos;\nvarying vec3 vSnNormal;\n${shader.vertexShader}`.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vSnPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vSnNormal = normalize(mat3(modelMatrix) * objectNormal);`,
    ).replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      #ifdef USE_MAP
        vMapUv = uv * aTile.zw + aTile.xy;
      #endif`,
    );
    shader.fragmentShader = `varying vec3 vSnPos;\nvarying vec3 vSnNormal;\nuniform float uSafehouseBlend;\nuniform vec3 uRimColor;\nuniform vec3 uSheenDir;\nuniform float uRimStrength;\nuniform vec3 uIndigoColor;\nuniform float uIndigoStrength;\nuniform vec3 uSunDir;\nuniform vec3 uWindowDir;\nuniform float uWinX0;\nuniform float uWinX1;\n${shader.fragmentShader}`;
    const rim = `
      {
        vec3 snN = normalize(vSnNormal);
        vec3 snV = normalize(cameraPosition - vSnPos);
        // 暗部を黒ではなく深い群青（#272b6b）へ持ち上げる。床・壁・机が
        // 「のっぺり白飛び」せず、十三機兵の群青影になじむ。
        float snLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        float snShadowMask = 1.0 - smoothstep(0.04, 0.42, snLuma);
        gl_FragColor.rgb = mix(gl_FragColor.rgb,
          gl_FragColor.rgb + uIndigoColor * 0.26 * uIndigoStrength,
          snShadowMask * 0.85 * uSafehouseBlend);
        // 本教室の大窓は西（-X）。窓を向くエッジへ黄金フレネルリム。
        float snFres = pow(1.0 - max(dot(snN, snV), 0.0), 3.0);
        float snWindowFacing = smoothstep(-0.35, 0.75, dot(snN, normalize(uWindowDir)));
        float snBackSun = pow(max(dot(-snV, normalize(uSunDir)), 0.0), 1.8) * 0.55 + 0.45;
        float snWindowProx = smoothstep(uWinX1, uWinX0, vSnPos.x);
        vec3 snRim = uRimColor * snFres * snWindowFacing * snBackSun
          * (0.45 + 0.75 * snWindowProx) * uRimStrength * 1.15 * uSafehouseBlend;
        gl_FragColor.rgb += snRim;
      }`;
    shader.fragmentShader = shader.fragmentShader.includes('#include <opaque_fragment>')
      ? shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>${rim}`)
      : `${shader.fragmentShader}${rim}`;
  };
  material.customProgramCacheKey = () => `${prevKey}:zr-safehouse-rim-v3`;
  material.needsUpdate = true;
  return material;
}

/** 床（焼き込みライトマップつきの 1 枚板）。 */
function buildFloor(Context, plan) {
  const { T } = Context;
  const bb = plan.bounds, fy = plan.y + 0.08;
  const b = makeQuadBuilder();
  b.quad([bb.x0, fy, bb.z1], [bb.x1, fy, bb.z1], [bb.x1, fy, bb.z0], [bb.x0, fy, bb.z0], 0xffffff, TILE_FULL);
  const geo = geometryOf(T, b);
  // 落ち着いた学校の板張り（#5c4132 / roughness 0.42, metalness 0.06）。
  // テクスチャを貼るときは色を白にして焼き込みの明暗をそのまま活かし、
  // 貼れない環境では基調色へ倒す。
  const mat = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.42, metalness: 0.06, side: T.DoubleSide,
  });
  if (Context.floorTexture) mat.map = Context.floorTexture;
  else mat.color?.setHex?.(0x5c4132);
  applyGoldenRim(mat, Context.uniforms);
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'safehouse_floor';
  mesh.receiveShadow = true;
  return mesh;
}

/** 教室シェル（壁・天井・黒板・窓枠と格子桟・扉枠）。床は buildFloor。 */
function buildShell(Context, plan) {
  const { T } = Context;
  const b = makeQuadBuilder();
  const bb = plan.bounds, y = plan.y, t = SAFEHOUSE_CFG.wallThickness;
  const top = y + SAFEHOUSE_CFG.height;

  // 天井（室内から見上げる面。漆喰の上半分＋群青の頂点色）
  b.quad([bb.x0, top, bb.z0], [bb.x1, top, bb.z0], [bb.x1, top, bb.z1], [bb.x0, top, bb.z1], SHELL_COLORS.ceiling, CEILING_TILE);

  const wallC = col3(SHELL_COLORS.wall);
  // 東壁（黒板側）・南壁
  b.quad([bb.x1, y, bb.z0], [bb.x1, y, bb.z1], [bb.x1, top, bb.z1], [bb.x1, top, bb.z0], wallC, WALL_TILE);
  b.quad([bb.x0, y, bb.z1], [bb.x1, y, bb.z1], [bb.x1, top, bb.z1], [bb.x0, top, bb.z1], wallC, WALL_TILE);
  // 北壁（扉の開口を残す）
  const d = plan.door;
  b.quad([bb.x0, y, bb.z0], [d.x0, y, bb.z0], [d.x0, top, bb.z0], [bb.x0, top, bb.z0], wallC, WALL_TILE);
  b.quad([d.x1, y, bb.z0], [bb.x1, y, bb.z0], [bb.x1, top, bb.z0], [d.x1, top, bb.z0], wallC, WALL_TILE);
  b.quad([d.x0, d.y1, bb.z0], [d.x1, d.y1, bb.z0], [d.x1, top, bb.z0], [d.x0, top, bb.z0], wallC, WALL_TILE);

  // 西壁（4 連窓の腰壁・まぐさ・方立）
  const sill = y + SAFEHOUSE_CFG.windowSill, head = y + SAFEHOUSE_CFG.windowHead;
  b.quad([bb.x0, y, bb.z0], [bb.x0, y, bb.z1], [bb.x0, sill, bb.z1], [bb.x0, sill, bb.z0], wallC, WALL_TILE);
  b.quad([bb.x0, head, bb.z0], [bb.x0, head, bb.z1], [bb.x0, top, bb.z1], [bb.x0, top, bb.z0], wallC, WALL_TILE);
  for (const pier of plan.piers) {
    const z0 = pier.cz - pier.width / 2, z1 = pier.cz + pier.width / 2;
    b.quad([bb.x0, sill, z0], [bb.x0, sill, z1], [bb.x0, head, z1], [bb.x0, head, z0], wallC, WALL_TILE);
  }

  // 窓枠（木の框）＋ 縦の格子桟と横の貫
  const frameC = SHELL_COLORS.frame;
  const fx0 = bb.x0 + 0.02, fx1 = bb.x0 + 0.16;
  for (const w of plan.windows) {
    b.box(fx0, sill - 0.06, w.z0 - 0.05, fx1, sill + 0.02, w.z1 + 0.05, frameC, WOOD_TILE);          // 窓台
    b.box(fx0, head - 0.02, w.z0 - 0.05, fx1, head + 0.08, w.z1 + 0.05, frameC, WOOD_TILE);          // 鴨居
    const midZ = (w.z0 + w.z1) / 2;
    b.box(fx0, sill, midZ - 0.035, fx1 - 0.02, head, midZ + 0.035, frameC, WOOD_TILE);               // 方立
    const midY = (sill + head) / 2;
    b.box(fx0, midY - 0.028, w.z0, fx1 - 0.02, midY + 0.028, w.z1, frameC, WOOD_TILE);               // 横桟
  }

  // 扉枠（沓摺・鴨居・袖柱）
  b.box(d.x0 - 0.08, d.y0, bb.z0 - 0.02, d.x0, d.y1 + 0.08, bb.z0 + t + 0.02, frameC, WOOD_TILE);
  b.box(d.x1, d.y0, bb.z0 - 0.02, d.x1 + 0.08, d.y1 + 0.08, bb.z0 + t + 0.02, frameC, WOOD_TILE);
  b.box(d.x0 - 0.08, d.y1, bb.z0 - 0.02, d.x1 + 0.08, d.y1 + 0.08, bb.z0 + t + 0.02, frameC, WOOD_TILE);

  // 幅木（壁の足元を締める）
  const sk = SHELL_COLORS.skirting;
  b.box(bb.x1 - t, y, bb.z0 + t, bb.x1 - t + 0.03, y + 0.11, bb.z1 - t, sk, WOOD_TILE);
  b.box(bb.x0 + t, y, bb.z1 - t - 0.03, bb.x1 - t, y + 0.11, bb.z1 - t, sk, WOOD_TILE);

  // 黒板（東壁）とチョーク受け
  const cb = plan.chalkboard;
  b.quad([cb.x - 0.02, cb.y1, cb.z - cb.width / 2], [cb.x - 0.02, cb.y1, cb.z + cb.width / 2],
    [cb.x - 0.02, cb.y0, cb.z + cb.width / 2], [cb.x - 0.02, cb.y0, cb.z - cb.width / 2], 0xffffff, BOARD_TILE);
  b.box(cb.x - 0.14, cb.tray - 0.06, cb.z - cb.width / 2, cb.x - 0.02, cb.tray, cb.z + cb.width / 2, SHELL_COLORS.tray, WOOD_TILE);

  // 掲示物（南壁に貼られた紙の束）
  b.quad([bb.x0 + 1.2, y + 1.16, bb.z1 - 0.02], [bb.x0 + 2.9, y + 1.16, bb.z1 - 0.02],
    [bb.x0 + 2.9, y + 2.02, bb.z1 - 0.02], [bb.x0 + 1.2, y + 2.02, bb.z1 - 0.02], 0xffffff, NOTICE_TILE);

  // ── 外壁クラッディング（内壁の群青が外へ露出するのを完全防止・追加ドロー0）──
  // 木造廃校らしい温かなクリーム木壁（WOOD_TILE + 明るい風化漆喰ティント）＋庇付き屋根。
  const extC = col3(0xe2d6c2);
  const roofC = col3(0x6d5040);
  const ox0 = bb.x0 - 0.08, ox1 = bb.x1 + 0.08, oz0 = bb.z0 - 0.08, oz1 = bb.z1 + 0.08;
  // 東外壁・南外壁
  b.quad([ox1, y, oz1], [ox1, y, oz0], [ox1, top, oz0], [ox1, top, oz1], extC, WOOD_TILE);
  b.quad([ox1, y, oz1], [ox0, y, oz1], [ox0, top, oz1], [ox1, top, oz1], extC, WOOD_TILE);
  // 北外壁（扉開口を抜く）
  b.quad([ox0, y, oz0], [d.x0, y, oz0], [d.x0, top, oz0], [ox0, top, oz0], extC, WOOD_TILE);
  b.quad([d.x1, y, oz0], [ox1, y, oz0], [ox1, top, oz0], [d.x1, top, oz0], extC, WOOD_TILE);
  b.quad([d.x0, d.y1, oz0], [d.x1, d.y1, oz0], [d.x1, top, oz0], [d.x0, top, oz0], extC, WOOD_TILE);
  // 西外壁（4連窓の腰壁・まぐさ・方立）
  b.quad([ox0, y, oz0], [ox0, y, oz1], [ox0, sill, oz1], [ox0, sill, oz0], extC, WOOD_TILE);
  b.quad([ox0, head, oz0], [ox0, head, oz1], [ox0, top, oz1], [ox0, top, oz0], extC, WOOD_TILE);
  for (const pier of plan.piers) {
    const z0 = pier.cz - pier.width / 2, z1 = pier.cz + pier.width / 2;
    b.quad([ox0, sill, z0], [ox0, sill, z1], [ox0, head, z1], [ox0, head, z0], extC, WOOD_TILE);
  }
  // 軒庇と屋根スラブ（外から箱っぽさを消す）
  b.box(ox0 - 0.35, top, oz0 - 0.35, ox1 + 0.35, top + 0.24, oz1 + 0.35, roofC, WOOD_TILE);
  b.box(ox0 + 0.35, top + 0.24, oz0 + 0.35, ox1 - 0.35, top + 0.62, oz1 - 0.35, roofC, WOOD_TILE);

  const geo = geometryOf(T, b);
  const mat = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.88, metalness: 0.02, side: T.DoubleSide,
  });
  if (Context.wallTexture) mat.map = Context.wallTexture;
  else mat.color?.setHex?.(0x9b9187);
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
      uVista: Context.uniforms.uVista,
      uVistaMix: Context.uniforms.uVistaMix,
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
      uniform sampler2D uVista; uniform float uVistaMix;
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
        // 実絵アセット（サムネイル／撮影写真）が読めたら差し替え。無ければ上の絵がそのまま残る。
        if (uVistaMix > 0.001) {
          vec3 vista = texture2D(uVista, vUv).rgb;
          col = mix(col, vista * 1.06, uVistaMix * 0.92);
          col += uGlow * 0.05 * shimmer * (1.0 - uVistaMix);
        }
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

/** 風に揺れる半透過カーテン（紫〜薔薇色のひだと、夕陽を透かす黄金の裏透け）。 */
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
      uWarm: { value: new T.Color(0xffae42) },     // clothLit（黄金〜暖橙の裏透け）
      uShade: { value: new T.Color(0x272b6b) },    // clothShadow（紫〜群青）
      uRose: { value: new T.Color(0x6b52b8) },     // 逢魔時の紫
      uDrape: { value: 1 },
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
      uniform float uBlend; uniform vec3 uWarm; uniform vec3 uShade; uniform vec3 uRose; uniform float uDrape;
      varying vec2 vUv; varying float vSun; varying float vWave;
      void main() {
        // Golden Reference: 縦の深いドレープ（foldShade = sin(vUv.x * 16.0) * 0.5 + 0.5）。
        float foldShade = sin(vUv.x * 16.0) * 0.5 + 0.5;
        float folds = vUv.x * 22.0 + sin(vUv.x * 5.0 + vUv.y * 1.4) * 0.9;
        float drape = 0.5 + 0.5 * sin(folds * 3.14159);
        float litEdge = smoothstep(0.15, 0.85, drape);
        // 夕陽が布を透かして光る黄金〜暖橙の裏透け
        float backlit = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.35);
        // clothShadow（紫〜群青）↔ clothLit（黄金〜暖橙）。折り返しの谷だけ沈む。
        vec3 cloth = mix(uShade, uRose, 0.35 + 0.30 * vUv.y);
        cloth = mix(cloth, uWarm, 0.18 + 0.62 * backlit + 0.22 * foldShade);
        cloth = mix(cloth, vec3(1.0, 0.84, 0.60), litEdge * (0.16 + 0.30 * backlit));
        cloth *= 0.72 + 0.28 * drape * uDrape;
        cloth = mix(cloth, vec3(1.0, 0.93, 0.80), vWave * 0.14 * uBlend);
        float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float alpha = (0.46 + 0.30 * vSun) * edge * (0.84 + 0.16 * drape);
        gl_FragColor = vec4(cloth, alpha * 0.76 * uBlend);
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
  const push = (x, y, z, sx, sy, sz, ry, color, tile) => specs.push({ x, y, z, sx, sy, sz, ry, color, tile });
  // 家具のインスタンス色。手描きアトラスを貼れているときは色をテクスチャに任せ
  // （白）、貼れない環境では Golden Reference の基本色へ倒して白飛びを防ぐ。
  const tint = (hex) => (Context.furnitureTexture ? 0xffffff : hex);
  const seatC = tint(0x9b7a58), lanternC = 0x2b2723;
  const S = SAFEHOUSE_SURFACE;
  const deskTopC = tint(S.deskTop.color), apronC = tint(S.apron.color);
  const legC = tint(S.steelLeg.color), lockerBodyC = tint(S.locker.color);
  const TILE = SAFEHOUSE_FURNITURE_TILES;
  // BoxGeometry の UV は v が下から上（flipY 済みテクスチャの canvas 上端 = v1）。
  // タイルは canvas 座標の行で持っているので、v は上端から取る。
  const tile = (i) => [((i % 2) * 0.5), (Math.floor(i / 2) === 0 ? 0.5 : 0.0), 0.5, 0.5];

  for (const d of plan.desks) {
    push(d.x, d.y + d.top, d.z, d.w, 0.06, d.d, d.yaw, deskTopC, tile(TILE.desk));                 // 天板
    push(d.x, d.y + d.top - 0.10, d.z, d.w - 0.10, 0.10, d.d - 0.10, d.yaw, apronC, tile(TILE.desk)); // 幕板
    const legH = d.top - 0.03;
    for (const [ox, oz] of [[-0.66, -0.28], [0.66, -0.28], [-0.66, 0.28], [0.66, 0.28]]) {
      push(d.x + ox, d.y + legH / 2, d.z + oz, 0.055, legH, 0.055, d.yaw, legC, tile(TILE.steel)); // スチール脚
    }
    const ch = d.chair;
    push(ch.x, ch.y + ch.seat, ch.z, ch.w, 0.05, ch.d, ch.yaw, seatC, tile(TILE.seat));       // 座面
    push(ch.x + 0.19, ch.y + ch.seat + 0.24, ch.z, 0.05, 0.44, ch.d, ch.yaw, seatC, tile(TILE.seat)); // 背
    for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      push(ch.x + ox, ch.y + ch.seat / 2, ch.z + oz, 0.035, ch.seat, 0.035, ch.yaw, legC, tile(TILE.steel));
    }
  }
  for (const l of plan.lockers) {
    push(l.x, plan.y + l.h / 2, l.z, l.w, l.h, l.d, l.yaw, lockerBodyC, tile(TILE.steel));
    push(l.x, plan.y + l.h - 0.08, l.z, l.w - 0.06, 0.10, l.d - 0.04, l.yaw, tint(0x61677d), tile(TILE.steel));
    for (const dz of [-0.12, 0.12]) push(l.x - 0.02, plan.y + 1.1, l.z + dz, 0.03, 0.10, 0.03, l.yaw, tint(0x2b2f3c), tile(TILE.steel));
  }
  for (const p of plan.props) {
    if (p.kind === 'crate') {
      push(p.x, plan.y + p.h / 2, p.z, p.w, p.h, p.d, p.yaw, apronC, tile(TILE.crate));
      push(p.x, plan.y + p.h - 0.03, p.z, p.w + 0.02, 0.05, p.d + 0.02, p.yaw, tint(0x5e4232), tile(TILE.crate));
    } else if (p.kind === 'lantern') {
      // 支持物（机天板・物資箱の蓋）の上に足が着く。壁に浮かせない。
      const ly = p.y ?? plan.y + 0.8;
      push(p.x, ly + 0.03, p.z, p.r * 2.1, 0.06, p.r * 2.1, 0, 0x2e2a25, tile(TILE.steel));   // 台座
      push(p.x, ly + 0.22, p.z, p.r * 1.2, 0.38, p.r * 1.2, 0, lanternC, tile(TILE.steel));     // 筐体
      push(p.x, ly + 0.26, p.z, p.r * 0.92, 0.26, p.r * 0.92, 0, 0xffc06a, tile(TILE.steel));   // 琥珀の炎コア
      push(p.x, ly + 0.44, p.z, p.r * 1.6, 0.05, p.r * 1.6, 0, 0x2e2a25, tile(TILE.steel));     // 笠
    }
  }

  const geo = new T.BoxGeometry(1, 1, 1);
  const mat = new T.MeshStandardMaterial({ vertexColors: false, roughness: 0.72, metalness: 0.22 });
  if (Context.furnitureTexture) mat.map = Context.furnitureTexture;
  applyGoldenRim(mat, Context.uniforms);
  const inst = new T.InstancedMesh(geo, mat, specs.length);
  const dummy = new T.Object3D();
  const c = new T.Color();
  const tileAttr = new Float32Array(specs.length * 4);
  specs.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.ry ?? 0, 0);
    dummy.scale.set(s.sx, s.sy, s.sz);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    inst.setColorAt(i, c.set(s.color));
    tileAttr[i * 4] = s.tile[0]; tileAttr[i * 4 + 1] = s.tile[1];
    tileAttr[i * 4 + 2] = s.tile[2]; tileAttr[i * 4 + 3] = s.tile[3];
  });
  if (typeof T.InstancedBufferAttribute === 'function') {
    geo.setAttribute('aTile', new T.InstancedBufferAttribute(tileAttr, 4));
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.name = 'safehouse_furniture';
  inst.castShadow = false;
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
  const reach = RAY_REACH_M;
  // 光は西の窓から東へ 16° 下りながら入る。届いた区間で光は床に落ちて帯になり、
  // 柱の下端は床より下へ抜けない（上端は窓の高さぶん下降した位置）。
  const lowerOff = Math.tan(tilt) * reach;
  const farTop = head - lowerOff;
  const farBottom = Math.max(y + 0.30, sill - lowerOff);
  const pos = [], uv = [], nor = [], idx = [];
  plan.windows.forEach((w) => {
    const base = pos.length / 3;
    const xStart = bb.x0 + 0.12;
    const xEnd = xStart + Math.cos(tilt) * reach;
    const zTop = w.z1 - 0.06, zBot = w.z0 + 0.06;
    const zTopEnd = zTop - reach * RAY_SKEW, zBotEnd = zBot + reach * RAY_SKEW;
    pos.push(xStart, head, zTop, xStart, sill, zBot,
      xEnd, farTop, zTopEnd, xEnd, farBottom, zBotEnd);
    uv.push(0, 1, 0, 0, 1, 1, 1, 0);
    // 光柱の面法線（面が視線に対して寝るほど edgeSoft が弱まり、滑らかに消える）。
    const nx = 0, ny = 0.34, nz = 0.94;  // 窓の内側を向く斜めの板
    for (let k = 0; k < 4; k++) nor.push(nx, ny, nz);
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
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
      varying vec2 vUv; varying vec3 vPos; varying vec3 vNormal; varying vec3 vView;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uBlend; uniform float uTime; uniform vec3 uColor; uniform float uViewFade;
      varying vec2 vUv; varying vec3 vPos; varying vec3 vNormal; varying vec3 vView;
      void main() {
        // Golden Reference: edgeSoft × lengthFade × stripes × sideFade * 0.19
        vec3 V = normalize(vView);
        float edgeSoft = pow(abs(dot(normalize(vNormal), V)), 0.75);
        float lengthFade = smoothstep(1.0, 0.20, vUv.x) * smoothstep(0.0, 0.10, vUv.x);
        // 窓の桟の陰で分かれる薄い縞（光の帯が 4 枚の窓から来たことを読ませる）。
        float stripes = 0.82 + 0.18 * sin(vUv.y * 26.0 + uTime * 0.4);
        float sideFade = smoothstep(0.0, 0.26, vUv.y) * smoothstep(1.0, 0.74, vUv.y);
        float alpha = edgeSoft * lengthFade * stripes * sideFade * 0.19 * uBlend * uViewFade;
        gl_FragColor = vec4(uColor, alpha);
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'safehouse_godrays';
  mesh.renderOrder = 3;
  return mesh;
}

/**
 * 光の中で舞う黄金の埃（220 粒、CPU 更新なし）。
 * Golden Reference（safehouse_sunset_sim.html）の dustMat を移植: 西窓（x0）から
 * 斜めに差し込む光の筋の中だけを黄金に強く輝かせ（inBeam）、筋の外はほぼ透明にする。
 * 雪のように部屋全体へ白く散らないよう、点サイズもクランプする。
 */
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
      // 光の筋の定義（西窓 x0, 接地 y, 筋の幅）。inBeam の判定に使う。
      uWinX0: { value: bb.x0 },
      uWinX1: { value: bb.x1 },
      uFloorY: { value: y },
      uBeamTop: { value: y + SAFEHOUSE_CFG.windowHead },
      uBeamSill: { value: y + SAFEHOUSE_CFG.windowSill },
    },
    vertexShader: `
      attribute float aPhase; attribute float aSize;
      uniform float uTime; uniform float uPixelRatio; uniform float uBlend;
      uniform float uWinX0; uniform float uWinX1;
      uniform float uFloorY; uniform float uBeamTop; uniform float uBeamSill;
      varying float vGlow; varying float vBeam;
      void main() {
        vec3 p = position;
        float t = uTime * 0.22 + aPhase;
        p.x += sin(t * 1.3 + aPhase) * 0.30;
        p.y += sin(t * 0.9 + aPhase * 1.7) * 0.42 + sin(t * 0.31) * 0.10;
        p.z += cos(t * 1.1 + aPhase) * 0.28;
        // ── inBeam 判定 ──
        // 窓に近いほど強く、窓の高さ（桟〜鴨居）から斜めに落ちる帯の中だけを
        // 光の筋として扱う。筋の外はほぼ見えない（雪のようには散らさない）。
        float fromWindow = smoothstep(uWinX1, uWinX0, p.x);       // 1 = 窓際
        float ceilingBand = smoothstep(uBeamTop + 0.15, uBeamTop - 1.9, p.y);
        float aboveFloor = smoothstep(uFloorY + 0.05, uFloorY + 0.55, p.y);
        // 窓から東へ進むほど光は下へ落ちる（16° の傾き）ので、高さ帯も下げる。
        float drop = clamp((p.x - uWinX0) / max(0.001, uWinX1 - uWinX0), 0.0, 1.0) * 1.9;
        float band = smoothstep(uBeamSill - 0.15 - drop + 1.4, uBeamSill - drop - 0.2, p.y);
        band = min(band, smoothstep(uFloorY + 0.35, uFloorY + 1.0, p.y));
        float inBeam = clamp(fromWindow * ceilingBand * aboveFloor * band, 0.0, 1.0);
        vBeam = inBeam;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vGlow = 0.25 + inBeam * 1.45;
        float px = clamp((14.0 + inBeam * 10.0) / max(0.001, -mv.z), 1.5, 5.5);
        gl_PointSize = px * uPixelRatio * max(0.5, aSize * 60.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uBlend;
      varying float vGlow; varying float vBeam;
      void main() {
        vec2 d = gl_PointCoord * 2.0 - 1.0;
        float a = smoothstep(1.0, 0.05, length(d));
        if (a <= 0.01) discard;
        // 筋の中の粒は黄金に強く、外はほとんど透明。
        float alpha = a * (0.05 + vBeam * 0.85) * uBlend;
        vec3 col = uColor * (0.6 + vBeam * 0.9);
        gl_FragColor = vec4(col, alpha);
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
    pos[i * 3 + 1] = (p.y ?? plan.y + 0.8) + 0.26;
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
    textureCount: 0,
  });

  if (!ready) {
    let state = stubState();
    return {
      root: null, plan: plan ?? null, lights: null, meshes: [], uniforms: null, textures: [],
      drawCallCount: 0, bloomEnabled: false,
      update() { return state; },
      setBloomEnabled(on) { state = { ...state, bloomEnabled: !!on }; return state; },
      setHour() { return state; },
      getState() { return { ...state }; },
      dispose() {},
    };
  }

  const resolved = plan && plan.bounds ? plan : planSafehouseClassroom({ terrain: opts.terrain ?? null });

  // 共有アクターライトの号令（教室の範囲・窓の向き）。actor_scene.mjs が読む。
  SAFEHOUSE_ACTOR_LIGHT.room.value = [resolved.x, resolved.z, resolved.width / 2, resolved.depth / 2];
  SAFEHOUSE_ACTOR_LIGHT.winX0.value = resolved.bounds.x0;
  SAFEHOUSE_ACTOR_LIGHT.winX1.value = resolved.bounds.x1;
  SAFEHOUSE_ACTOR_LIGHT.windowDir.value = [-1.0, 0.25, 0.0];

  // ── 手描きガッシュ・テクスチャ（ブラウザのみ。Node では null）──
  const createCanvas = typeof opts.createCanvas === 'function' ? opts.createCanvas : undefined;
  const floorTexture = createSafehouseFloorTexture(T, resolved, { createCanvas });
  const wallTexture = createSafehouseWallAtlas(T, { createCanvas });
  const furnitureTexture = createSafehouseFurnitureAtlas(T, { createCanvas });
  const textures = [floorTexture, wallTexture, furnitureTexture].filter(Boolean);

  const uniforms = {
    uTime: { value: 0 },
    uSafehouseBlend: { value: 0 },
    uRimColor: { value: new T.Color(0xffd18a) },
    // 黄金フレネルリムの強度。影マップ無しでも縁が「夕陽を浴びた縁」として立つよう強めに。
    uRimStrength: { value: 1.35 },
    // 暗部を黒ではなく深い群青（#272b6b）へ持ち上げる量。焼き込み影の群青と揃える。
    uIndigoColor: { value: new T.Color(0x272b6b) },
    uIndigoStrength: { value: 1.0 },
    // 視線×法線のリムを照らす向き。太陽の方位を視線側へ倒した半ベクトル近似
    // （低い夕陽が窓から差すと、窓を見る側の家具の縁が金色に縁取られる）。
    uSheenDir: { value: typeof T.Vector3 === 'function' ? new T.Vector3().set(...SHEEN_DIR) : null },
    // Golden Reference のリム計算用: 太陽の側を向く向き／西窓の向き／窓の X 範囲。
    uSunDir: { value: typeof T.Vector3 === 'function' ? new T.Vector3().set(...sunDirectionV()) : null },
    uWindowDir: { value: typeof T.Vector3 === 'function' ? new T.Vector3(-1, 0.25, 0).normalize() : null },
    uWinX0: { value: resolved.bounds.x0 },
    uWinX1: { value: resolved.bounds.x1 },
    // 窓外の実絵アセット。読めたら差し替え、無ければ黄金グラデ＋逆光葉のまま。
    uVista: { value: null },
    uVistaMix: { value: 0 },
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

  const context = { T, uniforms, floorTexture, wallTexture, furnitureTexture };
  const floor = add(buildFloor(context, resolved));
  const shell = add(buildShell(context, resolved));
  const sky = add(buildWindowSky(context, resolved), true);
  const branches = add(buildBacklitBranches(context, resolved), true);
  const curtains = add(buildCurtains(context, resolved), true);
  const furniture = add(buildFurniture(context, resolved));
  const rays = add(buildGodRays(context, resolved), true);
  const dust = add(buildDust(context, resolved), true);
  const glare = add(buildWindowGlare(context, resolved), true);
  const lanternGlow = add(buildLanternGlow(context, resolved), true);
  void sky; void branches; void curtains; void floor; void shell;

  // 実絵アセット（親側の高輝度夕陽）を非同期に読み込む。読み込み完了時は
  // 既に手描き樹枝が描き込まれているためプロシージャル葉ブロブを隠す。
  const vista = loadSafehouseWindowVista(T, uniforms, {
    url: opts.vistaUrl ?? SAFEHOUSE_VISTA_URL,
    onLoad: () => { if (branches) branches.visible = false; },
  });
  if (vista.texture) textures.push(vista.texture);

  // ── 室内専用の低い夕陽＋深い群青の環境光 ──
  // 既定は影マップ無し（iOS Safari WebGL の再コンパイルフリーズ根絶）。
  // 影を使うのは opts.shadows === true を明示したときだけ。
  const shadowsRequested = opts.shadows === true;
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

  const ambient = new T.HemisphereLight(0x3d4a86, 0x6a5a72, 1.16);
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

  const tmpRimColor = new T.Color();
  const applyPalette = (palette) => {
    if (sun.color && sun.color.setHex) sun.color.setHex(palette.sunColor);
    uniforms.uRimColor.value.setHex?.(palette.rimColor);
    // 俳優（プレイヤー・敵）も同じ黄金リムと群青影になじませる（GCゼロ再利用）。
    if (typeof palette.rimColor === 'number') {
      tmpRimColor.setHex(palette.rimColor);
      const arr = SAFEHOUSE_ACTOR_LIGHT.rimColor.value;
      arr[0] = tmpRimColor.r; arr[1] = tmpRimColor.g; arr[2] = tmpRimColor.b;
    }
    const ind = SAFEHOUSE_ACTOR_LIGHT.indigoColor.value;
    ind[0] = 0.153; ind[1] = 0.169; ind[2] = 0.420;  // #272b6b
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
    textureCount: textures.length,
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
    // 共有アクターライト: 教室内(weight>0)だけプレイヤー/敵へ群青リフト＋西窓リムを掛ける。
    // 屋外（weight===0）では完全に 0 で、屋外の見た目へ一切影響しない。
    SAFEHOUSE_ACTOR_LIGHT.blend.value = weight;
    const sd = SAFEHOUSE_ACTOR_LIGHT.sunDir.value;
    sd[0] = resolved.sun.direction.x; sd[1] = resolved.sun.direction.y; sd[2] = resolved.sun.direction.z;
    SAFEHOUSE_ACTOR_LIGHT.winX0.value = resolved.bounds.x0;
    SAFEHOUSE_ACTOR_LIGHT.winX1.value = resolved.bounds.x1;

    const palette = evaluateSafehouseSunsetPalette(hour);
    if (weight > 0.001) applyPalette(palette);

    // 屋外では演出グループごと隠し、室内専用の太陽光も消灯する（屋外 FPS への影響ゼロ）。
    effects.visible = weight > 0.001;
    const sunIntensity = palette.sunIntensity * weight;
    sun.intensity = sunIntensity;
    // 影マップは明示指定時だけ。既定は焼き込みライトマップ（テクスチャ）で影を表現する。
    sun.castShadow = shadowsRequested && weight > 0.35;
    // 環境光・ランタンも室内専用。屋外では 0 にして世界全体を明るくしない。
    // 焼き込み影で群青を深く落とす代わりに、室内の環境光は「漆喰・木目が読める」明るさまで
    // 起こす（影マップ無しでもテクスチャの密度が見えるための床釣り）。
    ambient.intensity = 1.16 * weight;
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
    vista.cancelled = true;
    // 室内ライトを消灯してから片付ける（破棄後に屋外の俳優が青くならないように）。
    SAFEHOUSE_ACTOR_LIGHT.blend.value = 0;
    root.removeFromParent?.();
    if (parent && typeof parent.remove === 'function') parent.remove(root);
    const owned = new Set(textures);
    if (vista.texture) owned.add(vista.texture);
    for (const mesh of meshes) {
      mesh.geometry?.dispose?.();
      const mat = mesh.material;
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        if (!m) continue;
        m.map?.dispose?.();
        m.dispose?.();
      }
      if (mesh.dispose) mesh.dispose();
    }
    for (const tex of owned) tex?.dispose?.();
    textures.length = 0;
    if (sun.dispose) sun.dispose();
    if (sun.shadow?.map) sun.shadow.map.dispose();
    if (lamp.dispose) lamp.dispose();
    if (ambient.dispose) ambient.dispose();
    state.drawCallCount = 0;
    state.textureCount = 0;
  }

  setBloomEnabled(bloomEnabled);
  update(0, null, null, null);

  return {
    root, plan: resolved, lights, meshes, uniforms, textures,
    drawCallCount: meshes.length,
    get bloomEnabled() { return bloomEnabled; },
    update, setBloomEnabled, setHour, getState, dispose,
  };
}
