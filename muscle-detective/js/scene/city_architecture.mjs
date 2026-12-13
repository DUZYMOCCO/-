import { CITY_STREET_DETAIL } from './street_finish.mjs?v=32';
// muscle-detective/js/scene/city_architecture.mjs
// パンプアップ・シティ 建造物アーキテクチャ刷新モジュール（市役所・商店街・探偵事務所外装・シャッター店舗）。
//
// 設計の正（既存ファイルは変更しない）:
// - 建物フットプリントは town_nav.mjs TOWN_COLLIDERS / viz/town-block DIMENSIONS_ja.md と同一。
//   市役所(-3.5..10.5, 11.4..19.6) / 青果店(-13.0..-6.2, -13.0..-6.0) /
//   探偵事務所(-2.0..6.4, -13.0..-6.0) / シャッター店舗(8.8..14.0, -12.9..-6.7) /
//   向かいの商店(-14.5..-5.5, 11.4..17.8)。
// - 戦闘範囲（ファイトサークル x: -1.8..6.2, z: -6.0..0.5）へは一切はみ出さない。
//   2.2m 未満の高さで張り出す部材（地上の陸屋根・段差・看板など）はフットプリントに含めて判定する。
// - 路地（青果と探偵の間 / 西の戻り / 東の戻り / 裏の路地）の最小有効幅 >= 1.7m を維持する。
//
// iPhone Safari WebGL 60fps 厳守:
// - 窓・レンガ・石造り・看板・波板・日除けは 1024px の CanvasTexture アトラスへ事前ベイクし、
//   壁・窓・看板・金属・木部の 5 つの共有マテリアルへマージして描く（総ドローコール 5 / 予算 26）。
// - 水彩ガッシュ調は applyWorldV2Painterly を共有マテリアル全数へ適用（日向=温かな黄金、影側=澄んだ青紫）。
//
// 純データ BUILDING_SPECS と純関数 validateBuildingClearance(specs) は Three.js 非依存で
// Node の node --test からそのまま検証できる。実描画は createCityArchitecture(T, parent, worldV2Uniforms)。

import { applyWorldV2Painterly, evaluateClockWeights } from '../world_v2/palette.mjs?v=32';

/** 店先ファイトサークル（戦闘範囲）。この矩形への建築物の侵入は 0 件でなければならない。 */
export const FIGHT_CIRCLE_RECT = Object.freeze({ x0: -1.8, x1: 6.2, z0: -6.0, z1: 0.5 });

/**
 * 路地コリドー（street_props.mjs の ALLEY_CORRIDORS と同じ値。依存を避けるためこのファイルに持つ）。
 * narrowAxis: 'x' は幅が X 方向、'z' は幅が Z 方向。
 */
export const ALLEY_CORRIDORS = Object.freeze([
  { id: 'gap-produce', name: '青果と探偵の間', x0: -6.2, x1: -2.0, z0: -13.0, z1: -6.0, narrowAxis: 'x' },
  { id: 'return-west', name: '西の戻り', x0: -15.35, x1: -13.0, z0: -17.6, z1: -6.0, narrowAxis: 'x' },
  { id: 'return-east', name: '東の戻り', x0: 14.0, x1: 16.65, z0: -17.6, z1: -6.0, narrowAxis: 'x' },
  { id: 'alley-back', name: '裏の路地', x0: -22.0, x1: 22.0, z0: -17.6, z1: -13.0, narrowAxis: 'z' },
]);

export const MIN_ALLEY_CLEAR_WIDTH = 1.7;

/** ドローコール総予算（iPhone Safari 60fps 厳守）と、本モジュールが実際に作るコール数。 */
export const CITY_ARCH_DRAW_CALL_BUDGET = 26;
export const CITY_ARCH_DRAW_CALLS = 5;

/** 戦闘範囲・路地判定の基準高さ（これより高い張り出しは 2D 判定に含めない）。 */
export const GROUND_CLEARANCE_HEIGHT = 2.2;

// ---------------------------------------------------------------------------
// 純データ: 建物仕様
// ---------------------------------------------------------------------------

/**
 * 窓配置を決定的に生成する（シード付き・乱数 API 不使用）。
 * 返す矩形は「ファサード面上の局所座標」で、cx は建物中心からの X オフセット、cy は床からの高さ。
 */
function makeWindowBays(buildingWidth, floors, baysPerFloor, opts = {}) {
  const out = [];
  const margin = opts.margin ?? 0.9;
  const usable = Math.max(0.6, buildingWidth - margin * 2);
  const bayW = Math.min(opts.maxBayWidth ?? 1.35, usable / (baysPerFloor + 0.6));
  const gap = baysPerFloor > 1 ? (usable - bayW * baysPerFloor) / (baysPerFloor - 1) : 0;
  const floorH = opts.floorHeight ?? 3.1;
  const sill = opts.sill ?? 0.95;
  for (let f = 0; f < floors; f++) {
    for (let b = 0; b < baysPerFloor; b++) {
      const x = -usable / 2 + bayW / 2 + b * (bayW + gap);
      out.push({
        cx: +(x + (f % 2 === 0 ? 0 : 0.06)).toFixed(3),
        cy: +(sill + f * floorH).toFixed(3),
        w: +bayW.toFixed(3),
        h: +(opts.windowHeight ?? 1.65).toFixed(3),
        lit: (f + b) % 3 !== 2,
      });
    }
  }
  return out;
}

function freezeDeep(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(freezeDeep));
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value)) out[k] = freezeDeep(value[k]);
    return Object.freeze(out);
  }
  return value;
}

const CITY_HALL = {
  id: 'city_hall',
  name: 'パンプアップ市役所（ライオンマスク市長の職場）',
  kind: 'civic',
  style: 'classical_stone',
  face: 'south', // 正面は -Z（通り側）
  x0: -3.5, x1: 10.5, z0: 11.4, z1: 19.6,
  baseY: 0.16, height: 10.0,
  floors: 3,
  wallTile: 'stone_ashlar',
  trimTile: 'stone_trim',
  windows: makeWindowBays(14.0, 2, 5, { floorHeight: 3.3, sill: 4.3, windowHeight: 1.9, maxBayWidth: 1.2 }),
  parts: {
    columns: { count: 6, height: 6.2, radius: 0.34, tile: 'stone_fluted', insetZ: 1.05 },
    podium: { width: 14.6, depth: 0.9, height: 0.9 },
    steps: { count: 3, rise: 0.2, run: 0.28, width: 14.2 },
    pediment: { width: 15.0, height: 1.55, depth: 3.0, tile: 'stone_ashlar' },
    entablature: { width: 15.0, height: 0.8, depth: 2.6 },
    clockTower: { width: 2.8, depth: 2.8, height: 3.0, tile: 'stone_ashlar' },
    clockFace: { diameter: 1.5 },
    plate: { text: 'CITY HALL', width: 4.8, height: 0.95 },
    archWindows: { count: 4, width: 1.5, height: 3.0, cy: 3.0 },
  },
};

const GREENGROCER = {
  id: 'greengrocer',
  name: '青果店＆商店街ビル',
  kind: 'shop',
  style: 'brick_plaster',
  face: 'north', // 正面は +Z（歩道側）
  x0: -13.0, x1: -6.2, z0: -13.0, z1: -6.0,
  baseY: 0.16, height: 6.6,
  floors: 3,
  wallTile: 'brick_red',
  trimTile: 'plaster_cream',
  windows: makeWindowBays(6.8, 1, 3, { floorHeight: 2.9, sill: 4.55, windowHeight: 1.5, maxBayWidth: 1.1 }),
  parts: {
    cornice: { height: 0.34, depth: 0.42 },
    awnings: [
      { cx: -1.5, cy: 2.95, width: 3.1, depth: 1.35, tile: 'awning_stripe' },
      { cx: 1.9, cy: 2.95, width: 2.4, depth: 1.35, tile: 'awning_stripe' },
    ],
    shopWindows: [{ cx: -1.4, cy: 1.55, w: 2.6, h: 1.9 }],
    waterTower: { cx: 1.9, cy: 8.0, radius: 1.12, bodyHeight: 2.5 },
    fireEscape: { side: 'east', width: 1.15, platforms: 2 },
  },
};

const DETECTIVE = {
  id: 'tank_detective_agency',
  name: 'タンク探偵事務所（外装ブラウンストーン）',
  kind: 'office',
  style: 'brownstone',
  face: 'north',
  x0: -2.0, x1: 6.4, z0: -13.0, z1: -6.0,
  baseY: 0.16, height: 6.8,
  floors: 2,
  wallTile: 'brick_brown',
  trimTile: 'stone_trim',
  windows: makeWindowBays(8.4, 2, 3, { floorHeight: 3.15, sill: 1.35, windowHeight: 1.72, maxBayWidth: 1.5 }),
  parts: {
    cornice: { height: 0.4, depth: 0.5 },
    blinds: { tile: 'window_blind' },
    sign: { text: 'TANK DETECTIVE AGENCY', width: 4.4, height: 0.86, cy: 3.05 },
  },
};

const SHUTTER_SHOP = {
  id: 'shutter_shop',
  name: 'シャッター店舗＆2階テラス',
  kind: 'shop',
  style: 'shutter_terrace',
  face: 'north',
  x0: 8.8, x1: 14.0, z0: -12.9, z1: -6.7,
  baseY: 0.16, height: 6.5,
  floors: 2,
  wallTile: 'plaster_cream',
  trimTile: 'brick_red',
  windows: makeWindowBays(5.2, 1, 2, { floorHeight: 3.0, sill: 4.35, windowHeight: 1.4, maxBayWidth: 1.2 }),
  parts: {
    shutter: { width: 4.3, height: 2.9, tile: 'shutter' },
    terrace: { x0: 6.4, x1: 9.8, z0: -8.8, z1: -6.0, deckY: 3.36, railing: 0.9, drop: 3.2 },
    terraceStairs: { width: 1.05, steps: 14, rise: 0.24, run: 0.2 },
    cornice: { height: 0.3, depth: 0.36 },
  },
};

const SOUTH_SHOPS = {
  id: 'south_shop',
  name: '向かいの商店街ビル',
  kind: 'shop',
  style: 'brick_arcade',
  face: 'south',
  x0: -14.5, x1: -5.5, z0: 11.4, z1: 17.8,
  baseY: 0.16, height: 7.5,
  floors: 3,
  wallTile: 'brick_ochre',
  trimTile: 'plaster_cream',
  windows: makeWindowBays(9.0, 1, 4, { floorHeight: 2.95, sill: 4.3, windowHeight: 1.55, maxBayWidth: 1.1 }),
  parts: {
    cornice: { height: 0.36, depth: 0.44 },
    awnings: [{ cx: 0, cy: 2.9, width: 6.4, depth: 1.4, tile: 'awning_stripe_blue' }],
    shopWindows: [{ cx: 0, cy: 1.5, w: 5.4, h: 1.95 }],
  },
};

/** 建物仕様（純データ・凍結）。 */
export const BUILDING_SPECS = freezeDeep([
  CITY_HALL, GREENGROCER, DETECTIVE, SHUTTER_SHOP, SOUTH_SHOPS,
]);

// ---------------------------------------------------------------------------
// 純関数: フットプリントと検証
// ---------------------------------------------------------------------------

/**
 * 建物の水平 AABB を返す。options.groundOnly=true のときは
 * 高さ GROUND_CLEARANCE_HEIGHT 未満で張り出す部材（基壇・正面階段・テラス・外階段・ポーチ）だけを
 * 含めた「地上の占有矩形」を返す（戦闘範囲・路地の判定はこちらを使う）。
 */
export function buildingFootprintAABB(spec, options = {}) {
  const groundOnly = options.groundOnly === true;
  let { x0, x1, z0, z1 } = spec;
  if (!groundOnly) {
    const podiumHalf = Number(spec.parts?.podium?.width ?? 0) / 2;
    if (podiumHalf > (x1 - x0) / 2) {
      const cx = (x0 + x1) / 2;
      x0 = cx - podiumHalf;
      x1 = cx + podiumHalf;
    }
    return { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
  }

  const cx = (x0 + x1) / 2;
  const podium = spec.parts?.podium;
  if (podium) {
    x0 = Math.min(x0, cx - podium.width / 2);
    x1 = Math.max(x1, cx + podium.width / 2);
    if (spec.face === 'south') z0 = Math.min(z0, z0 - (podium.depth ?? 0));
    else z1 = Math.max(z1, z1 + (podium.depth ?? 0));
  }
  const steps = spec.parts?.steps;
  if (steps) {
    const run = steps.count * steps.run;
    if (spec.face === 'south') z0 = Math.min(z0, z0 - run);
    else z1 = Math.max(z1, z1 + run);
  }
  const stoop = spec.parts?.stoop;
  if (stoop && spec.face === 'north') {
    z1 = Math.max(z1, z1 + stoop.depth);
    x0 = x0;
  }
  const terrace = spec.parts?.terrace;
  if (terrace) {
    x0 = Math.min(x0, terrace.x0);
    x1 = Math.max(x1, terrace.x1);
    z0 = Math.min(z0, terrace.z0);
    z1 = Math.max(z1, terrace.z1);
  }
  return { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
}

const rectOverlap = (a, f) => ({
  dx: Math.min(a.maxX, f.x1) - Math.max(a.minX, f.x0),
  dz: Math.min(a.maxZ, f.z1) - Math.max(a.minZ, f.z0),
});

/**
 * 建物仕様の検証（純関数）。
 * 1. 戦闘範囲（ファイトサークル）への地上占有矩形の侵入 0 件
 * 2. 全路地の最小有効幅 >= MIN_ALLEY_CLEAR_WIDTH（建物の地上占有矩形で塞いだ残りの幅を 0.05m 刻みで実測）
 * 3. 建物どうしの地上占有矩形の重なり 0 件
 * 4. 座標・高さが有限で正、階数が正、窓がファサード内に収まる
 */
export function validateBuildingClearance(specs) {
  const list = Array.isArray(specs) ? specs : [];
  const violations = [];
  const footprints = [];

  for (const spec of list) {
    const finite =
      Number.isFinite(spec.x0) && Number.isFinite(spec.x1) &&
      Number.isFinite(spec.z0) && Number.isFinite(spec.z1) &&
      Number.isFinite(spec.baseY) && Number.isFinite(spec.height);
    if (!finite) {
      violations.push({ id: spec.id ?? '(unknown)', reason: 'non-finite-bounds' });
      continue;
    }
    if (!(spec.x1 > spec.x0) || !(spec.z1 > spec.z0)) {
      violations.push({ id: spec.id, reason: 'empty-footprint' });
      continue;
    }
    if (!(spec.height > 0)) violations.push({ id: spec.id, reason: 'height-not-positive' });
    if (!(Number(spec.floors) >= 1)) violations.push({ id: spec.id, reason: 'floors<1' });

    for (const win of spec.windows ?? []) {
      const halfW = (spec.x1 - spec.x0) / 2;
      if (Math.abs(win.cx) + win.w / 2 > halfW + 1e-6) {
        violations.push({ id: spec.id, reason: 'window-outside-facade-x', cx: win.cx, w: win.w });
      }
      if (win.cy + win.h / 2 > spec.height + 1e-6) {
        violations.push({ id: spec.id, reason: 'window-above-roof', cy: win.cy, h: win.h });
      }
    }
    footprints.push({ id: spec.id, aabb: buildingFootprintAABB(spec, { groundOnly: true }) });
  }

  const fightCircleIntrusions = [];
  for (const { id, aabb } of footprints) {
    const { dx, dz } = rectOverlap(aabb, FIGHT_CIRCLE_RECT);
    if (dx > 0 && dz > 0) {
      fightCircleIntrusions.push({ id, dx: +dx.toFixed(3), dz: +dz.toFixed(3) });
      violations.push({ id, reason: 'inside-fight-circle' });
    }
  }

  const overlaps = [];
  for (let i = 0; i < footprints.length; i++) {
    for (let j = i + 1; j < footprints.length; j++) {
      const { dx, dz } = rectOverlap(footprints[i].aabb, {
        x0: footprints[j].aabb.minX, x1: footprints[j].aabb.maxX,
        z0: footprints[j].aabb.minZ, z1: footprints[j].aabb.maxZ,
      });
      if (dx > 1e-6 && dz > 1e-6) {
        overlaps.push({ a: footprints[i].id, b: footprints[j].id, dx: +dx.toFixed(3), dz: +dz.toFixed(3) });
        violations.push({ id: `${footprints[i].id}~${footprints[j].id}`, reason: 'building-overlap' });
      }
    }
  }

  const alleyClearWidths = {};
  for (const alley of ALLEY_CORRIDORS) {
    const blocking = footprints.filter(({ aabb }) => {
      const { dx, dz } = rectOverlap(aabb, alley);
      return dx > 0 && dz > 0;
    });
    const narrowX = alley.narrowAxis === 'x';
    const span = narrowX ? [alley.x0, alley.x1] : [alley.z0, alley.z1];
    const length = narrowX ? [alley.z0, alley.z1] : [alley.x0, alley.x1];
    let narrowest = span[1] - span[0];
    for (let t = length[0] + 0.05; t <= length[1]; t += 0.05) {
      const blocked = [];
      for (const { aabb } of blocking) {
        const a0 = narrowX ? aabb.minZ : aabb.minX;
        const a1 = narrowX ? aabb.maxZ : aabb.maxX;
        if (t < a0 || t > a1) continue;
        blocked.push(narrowX
          ? [Math.max(aabb.minX, span[0]), Math.min(aabb.maxX, span[1])]
          : [Math.max(aabb.minZ, span[0]), Math.min(aabb.maxZ, span[1])]);
      }
      blocked.sort((a, b) => a[0] - b[0]);
      let cursor = span[0];
      let widest = 0;
      for (const [b0, b1] of blocked) {
        widest = Math.max(widest, b0 - cursor);
        cursor = Math.max(cursor, b1);
      }
      widest = Math.max(widest, span[1] - cursor);
      narrowest = Math.min(narrowest, widest);
    }
    const narrowestFree = +narrowest.toFixed(2);
    alleyClearWidths[alley.id] = {
      name: alley.name,
      total: +(span[1] - span[0]).toFixed(2),
      narrowestFree,
      ok: narrowestFree >= MIN_ALLEY_CLEAR_WIDTH,
    };
    if (narrowestFree < MIN_ALLEY_CLEAR_WIDTH) {
      violations.push({
        id: alley.id,
        reason: `clear-width-${narrowestFree}<${MIN_ALLEY_CLEAR_WIDTH}`,
      });
    }
  }

  return {
    ok: violations.length === 0,
    checkedCount: list.length,
    fightCircleIntrusions,
    overlaps,
    alleyClearWidths,
    violations,
  };
}

/** 仕様 id から建物仕様を返す純関数。 */
export function getBuildingSpec(id) {
  return BUILDING_SPECS.find((b) => b.id === id) ?? null;
}

// ---------------------------------------------------------------------------
// 水彩ガッシュ調アトラス（1024px・1 枚）
// ---------------------------------------------------------------------------

/** タイル矩形（px）。u/v は 0..1 へ変換して使う。 */
const TILE_PX = Object.freeze({
  brick_red: [0, 0, 128, 128],
  brick_brown: [128, 0, 128, 128],
  brick_ochre: [256, 0, 128, 128],
  stone_ashlar: [384, 0, 128, 128],
  stone_fluted: [512, 0, 128, 128],
  stone_trim: [640, 0, 128, 128],
  plaster_cream: [768, 0, 128, 128],
  awning_stripe: [896, 0, 128, 128],
  awning_stripe_blue: [0, 128, 128, 128],
  shutter: [128, 128, 128, 128],
  metal_rib: [256, 128, 128, 128],
  wood_plank: [384, 128, 128, 128],
  roof_slate: [512, 128, 128, 128],
  glass_shop: [640, 128, 128, 128],
  window_plain: [768, 128, 128, 128],
  window_blind: [896, 128, 128, 128],
  clock_face: [0, 256, 128, 128],
  gold_plate: [128, 256, 128, 128],
  sign_cityhall: [256, 256, 256, 128],
  sign_agency: [512, 256, 256, 128],
});

const ATLAS_SIZE = 1024;

/** タイル名 → UV 矩形（flipY に合わせ v を反転）。 */
export const ATLAS_TILES = Object.freeze(
  Object.fromEntries(
    Object.entries(TILE_PX).map(([name, [x, y, w, h]]) => [
      name,
      Object.freeze({
        u0: x / ATLAS_SIZE,
        u1: (x + w) / ATLAS_SIZE,
        v0: 1 - (y + h) / ATLAS_SIZE,
        v1: 1 - y / ATLAS_SIZE,
        px: Object.freeze([x, y, w, h]),
      }),
    ]),
  ),
);

/** 手描き水彩ガッシュ風の下地（筆ムラ）。 */
function washUnder(ctx, x, y, w, h, base, seed) {
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i < 90; i++) {
    const t = (i * 37 + seed * 11) % 997 / 997;
    const u = (i * 61 + seed * 7) % 991 / 991;
    const r = 6 + ((i * 13 + seed) % 22);
    ctx.beginPath();
    ctx.arc(x + u * w, y + t * h, r, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(36,30,52,0.05)';
    ctx.fill();
  }
}

function paintBrickTile(ctx, x, y, w, h, opts) {
  washUnder(ctx, x, y, w, h, opts.base, opts.seed);
  const rows = 7;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 0.5;
    const cols = 4;
    for (let c = 0; c < cols; c++) {
      const bw = w / cols;
      const bx = x + ((c + offset) % cols) * bw;
      const by = y + r * rowH;
      const tint = ((r * 7 + c * 13 + opts.seed) % 5) - 2;
      ctx.fillStyle = `rgba(${Math.round(opts.brick[0] + tint * 5)},${Math.round(opts.brick[1] + tint * 4)},${Math.round(opts.brick[2] + tint * 3)},0.92)`;
      ctx.fillRect(bx + 1.2, by + 1.2, bw - 2.4, rowH - 2.4);
      // 上の光（ガッシュの白ハイライト）
      ctx.fillStyle = 'rgba(255,244,222,0.16)';
      ctx.fillRect(bx + 1.2, by + 1.2, bw - 2.4, rowH * 0.22);
    }
    ctx.fillStyle = opts.mortar;
    ctx.fillRect(x, y + r * rowH, w, 1.6);
  }
  for (let c = 0; c <= 4; c++) {
    ctx.fillStyle = opts.mortar;
    ctx.fillRect(x + (c / 4) * w - 0.8, y, 1.6, h);
  }
}

function paintAshlarTile(ctx, x, y, w, h, opts) {
  washUnder(ctx, x, y, w, h, opts.base, opts.seed);
  const rows = 4;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 2 : 2;
    const offset = r % 2 === 0 ? 0 : 0.5;
    for (let c = 0; c < cols; c++) {
      const bw = w / cols;
      const bx = x + (((c + offset) % cols) * bw);
      ctx.fillStyle = `rgba(255,250,240,${0.05 + ((r + c) % 3) * 0.03})`;
      ctx.fillRect(bx + 2, y + r * rowH + 2, bw - 4, rowH - 4);
      ctx.strokeStyle = 'rgba(120,104,86,0.22)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(bx + 2, y + r * rowH + 2, bw - 4, rowH - 4);
    }
    ctx.fillStyle = opts.joint;
    ctx.fillRect(x, y + r * rowH, w, 2);
  }
}

function paintFluted(ctx, x, y, w, h) {
  washUnder(ctx, x, y, w, h, '#ddd5c4', 5);
  const ribs = 8;
  for (let i = 0; i < ribs; i++) {
    const rx = x + (i / ribs) * w;
    const rw = w / ribs;
    const g = ctx.createLinearGradient(rx, 0, rx + rw, 0);
    g.addColorStop(0, 'rgba(86,74,60,0.30)');
    g.addColorStop(0.35, 'rgba(255,252,240,0.38)');
    g.addColorStop(0.75, 'rgba(196,184,164,0.20)');
    g.addColorStop(1, 'rgba(86,74,60,0.26)');
    ctx.fillStyle = g;
    ctx.fillRect(rx, y, rw, h);
  }
  ctx.fillStyle = 'rgba(120,104,86,0.20)';
  ctx.fillRect(x, y, w, 3);
  ctx.fillRect(x, y + h - 3, w, 3);
}

function paintPlaster(ctx, x, y, w, h, opts) {
  washUnder(ctx, x, y, w, h, opts.base, opts.seed);
  for (let i = 0; i < 26; i++) {
    const u = ((i * 53 + opts.seed * 17) % 991) / 991;
    const v = ((i * 89 + opts.seed * 29) % 983) / 983;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(160,142,112,0.10)' : 'rgba(255,252,238,0.10)';
    ctx.beginPath();
    ctx.ellipse(x + u * w, y + v * h, 9 + (i % 7), 5 + (i % 4), (i % 5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintAwning(ctx, x, y, w, h, stripes) {
  washUnder(ctx, x, y, w, h, '#f2e8d2', 9);
  const n = stripes.length;
  const sw = w / (n * 2);
  for (let i = 0; i < n * 2; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripes[i % n] : 'rgba(248,240,222,0.94)';
    ctx.fillRect(x + i * sw, y, sw + 0.6, h);
  }
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,255,255,0.20)');
  g.addColorStop(1, 'rgba(60,52,44,0.24)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

function paintShutter(ctx, x, y, w, h) {
  washUnder(ctx, x, y, w, h, '#b9bec4', 13);
  const ribs = 10;
  for (let i = 0; i < ribs; i++) {
    const ry = y + (i / ribs) * h;
    const rh = h / ribs;
    const g = ctx.createLinearGradient(0, ry, 0, ry + rh);
    g.addColorStop(0, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.5, 'rgba(150,158,168,0.28)');
    g.addColorStop(1, 'rgba(70,74,84,0.30)');
    ctx.fillStyle = g;
    ctx.fillRect(x, ry, w, rh);
  }
  // 錆・貼り紙の名残
  for (let i = 0; i < 16; i++) {
    const u = ((i * 71 + 17) % 991) / 991;
    const v = ((i * 43 + 31) % 983) / 983;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(146,92,52,0.16)' : 'rgba(236,232,220,0.14)';
    ctx.beginPath();
    ctx.ellipse(x + u * w, y + v * h, 4 + (i % 6), 3 + (i % 4), i * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintMetalRib(ctx, x, y, w, h) {
  washUnder(ctx, x, y, w, h, '#4a4f57', 21);
  for (let i = 0; i < 8; i++) {
    const rx = x + (i / 8) * w;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(196,204,214,0.20)' : 'rgba(20,22,26,0.24)';
    ctx.fillRect(rx, y, w / 8, h);
  }
}

function paintWoodPlank(ctx, x, y, w, h) {
  washUnder(ctx, x, y, w, h, '#8a6242', 33);
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const px = x + (i / planks) * w;
    const pw = w / planks;
    ctx.fillStyle = `rgba(${88 + (i % 3) * 10},${58 + (i % 4) * 8},${34 + (i % 3) * 6},0.55)`;
    ctx.fillRect(px + 1, y, pw - 2, h);
    ctx.fillStyle = 'rgba(38,24,14,0.5)';
    ctx.fillRect(px, y, 1.6, h);
    for (let g = 0; g < 5; g++) {
      ctx.fillStyle = 'rgba(196,164,120,0.10)';
      ctx.fillRect(px + 2, y + ((g * 29 + i * 11) % 120), pw - 4, 2);
    }
  }
  ctx.fillStyle = 'rgba(48,30,18,0.55)';
  ctx.fillRect(x, y, w, 6);
  ctx.fillRect(x, y + h - 6, w, 6);
}

function paintSlate(ctx, x, y, w, h) {
  washUnder(ctx, x, y, w, h, '#4d5560', 41);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 5; c++) {
      const bw = w / 5;
      const bh = h / 6;
      ctx.fillStyle = `rgba(${96 + ((r + c) % 4) * 8},${106 + ((r + c) % 3) * 8},${122 + ((r + c) % 5) * 6},0.55)`;
      ctx.fillRect(x + c * bw + 1, y + r * bh + 1, bw - 2, bh - 2);
    }
  }
}

function paintWindow(ctx, x, y, w, h, opts = {}) {
  const blinds = opts.blinds === true;
  const lit = opts.lit !== false;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  if (lit) {
    g.addColorStop(0, '#f6d79a');
    g.addColorStop(0.45, '#e8a961');
    g.addColorStop(1, '#a8673c');
  } else {
    g.addColorStop(0, '#5c6a84');
    g.addColorStop(1, '#2c344a');
  }
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // ガラスの映り込み（斜めの白帯）
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,250,232,0.20)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.05, y + h);
  ctx.lineTo(x + w * 0.45, y);
  ctx.lineTo(x + w * 0.62, y);
  ctx.lineTo(x + w * 0.22, y + h);
  ctx.closePath();
  ctx.fill();
  if (blinds) {
    const slats = 11;
    for (let i = 0; i < slats; i++) {
      const sy = y + (i / slats) * h;
      ctx.fillStyle = 'rgba(250,240,214,0.86)';
      ctx.fillRect(x + 2, sy + 2, w - 4, (h / slats) * 0.52);
    }
    ctx.fillStyle = 'rgba(232,169,97,0.30)';
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  }
  ctx.restore();
  // 窓枠（白い木枠＋十字の桟）
  ctx.strokeStyle = 'rgba(246,241,228,0.95)';
  ctx.lineWidth = 5;
  ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 3);
  ctx.lineTo(x + w / 2, y + h - 3);
  ctx.moveTo(x + 3, y + h * 0.42);
  ctx.lineTo(x + w - 3, y + h * 0.42);
  ctx.stroke();
  ctx.fillStyle = 'rgba(70,58,46,0.22)';
  ctx.fillRect(x, y + h - 3, w, 3);
}

function paintGlassShop(ctx, x, y, w, h) {
  paintWindow(ctx, x, y, w, h, { lit: true });
  ctx.fillStyle = 'rgba(255,246,224,0.16)';
  for (let i = 0; i < 6; i++) ctx.fillRect(x + 4, y + 8 + i * 16, w - 8, 4);
}

function paintSignPlate(ctx, x, y, w, h, text, opts = {}) {
  const bg = opts.bg ?? '#2c2419';
  const ink = opts.ink ?? '#f2c65c';
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  // 金縁
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(3, h * 0.06);
  ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
  ctx.strokeStyle = 'rgba(255,236,180,0.55)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x + 10, y + 10, w - 20, h - 20);
  ctx.fillStyle = ink;
  ctx.font = `700 ${Math.round(h * 0.42)}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(x + 4, y + 4, w - 8, h * 0.22);
}

function paintClockFace(ctx, x, y, w, h) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(w, h) * 0.44;
  ctx.fillStyle = '#f6efdc';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a6f3f';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#3b3222';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(-Math.PI / 2.6) * r * 0.55, cy + Math.sin(-Math.PI / 2.6) * r * 0.55);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(-Math.PI / 12) * r * 0.78, cy + Math.sin(-Math.PI / 12) * r * 0.78);
  ctx.stroke();
}

/**
 * 1024px の水彩ガッシュ調アトラスを CanvasTexture として焼く。
 * Node（document なし）では null を返す。
 */
export function bakeCityArchitectureAtlas(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#8d8578';
  ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  const at = (name) => TILE_PX[name];
  const [bx, by, bw, bh] = at('brick_red');
  paintBrickTile(ctx, bx, by, bw, bh, { base: '#a9583f', brick: [168, 88, 63], mortar: 'rgba(238,226,206,0.55)', seed: 3 });
  paintBrickTile(ctx, ...at('brick_brown'), { base: '#8a5340', brick: [138, 83, 64], mortar: 'rgba(228,214,192,0.45)', seed: 11 });
  paintBrickTile(ctx, ...at('brick_ochre'), { base: '#b98a5d', brick: [185, 138, 93], mortar: 'rgba(232,222,202,0.5)', seed: 17 });
  paintAshlarTile(ctx, ...at('stone_ashlar'), { base: '#ddd6c4', joint: 'rgba(150,134,110,0.35)', seed: 5 });
  paintFluted(ctx, ...at('stone_fluted'));
  paintAshlarTile(ctx, ...at('stone_trim'), { base: '#e6dfcd', joint: 'rgba(138,122,98,0.30)', seed: 7 });
  ctx.fillStyle = '#efe6d0';
  ctx.fillRect(...at('stone_trim'));
  paintAshlarTile(ctx, ...at('stone_trim'), { base: '#efe6d0', joint: 'rgba(150,136,112,0.26)', seed: 9 });
  paintPlaster(ctx, ...at('plaster_cream'), { base: '#e8dcc2', seed: 13 });
  paintAwning(ctx, ...at('awning_stripe'), ['#2f7d57', '#c9553f']);
  paintAwning(ctx, ...at('awning_stripe_blue'), ['#2d5488', '#e9e2cc']);
  paintShutter(ctx, ...at('shutter'));
  paintMetalRib(ctx, ...at('metal_rib'));
  paintWoodPlank(ctx, ...at('wood_plank'));
  paintSlate(ctx, ...at('roof_slate'));
  paintGlassShop(ctx, ...at('glass_shop'));
  paintWindow(ctx, ...at('window_plain'), { lit: true });
  paintWindow(ctx, ...at('window_blind'), { lit: true, blinds: true });
  paintClockFace(ctx, ...at('clock_face'));
  paintSignPlate(ctx, ...at('gold_plate'), '', { bg: '#2b2318', ink: '#e8bf5a' });
  paintSignPlate(ctx, ...at('sign_cityhall'), 'CITY HALL', { bg: '#2a2f3a', ink: '#f4d47a' });
  paintSignPlate(ctx, ...at('sign_agency'), 'TANK DETECTIVE AGENCY', { bg: '#31251a', ink: '#f6cf70' });

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// ジオメトリ生成（1 マテリアル = 1 ドローコールへマージ）
// ---------------------------------------------------------------------------

function newBatch() {
  return { position: [], normal: [], uv: [], color: [] };
}

const tmpColor = { r: 1, g: 1, b: 1 };

function pushQuad(batch, corners, tile, colorHex, shade = 1) {
  const [p0, p1, p2, p3] = corners;
  const ux = p1[0] - p0[0];
  const uy = p1[1] - p0[1];
  const uz = p1[2] - p0[2];
  const vx = p3[0] - p0[0];
  const vy = p3[1] - p0[1];
  const vz = p3[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;

  tmpColor.r = ((colorHex >> 16) & 255) / 255;
  tmpColor.g = ((colorHex >> 8) & 255) / 255;
  tmpColor.b = (colorHex & 255) / 255;

  const uvCorners = [
    [tile.u0, tile.v0],
    [tile.u1, tile.v0],
    [tile.u1, tile.v1],
    [tile.u0, tile.v1],
  ];
  const order = [0, 1, 2, 0, 2, 3];
  for (const idx of order) {
    const p = corners[idx];
    batch.position.push(p[0], p[1], p[2]);
    batch.normal.push(nx, ny, nz);
    batch.uv.push(uvCorners[idx][0], uvCorners[idx][1]);
    batch.color.push(tmpColor.r * shade, tmpColor.g * shade, tmpColor.b * shade);
  }
}

const rotYPoint = (p, yaw, ox, oy, oz) => {
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  return [ox + p[0] * cs + p[2] * sn, oy + p[1], oz - p[0] * sn + p[2] * cs];
};

/**
 * 局所座標の面（segU × segV に分割）を押し込む。各セルはタイルを 1 枚まるごと使うので
 * アトラス内で隣のタイルを拾わず、かつ 1.6m 前後の細かさで柄が繰り返される。
 */
function pushPanel(batch, opts) {
  const {
    cx = 0, cy = 0, cz = 0, w, h, yaw = 0, tile, color = 0xffffff,
    segU, segV, shade = 1, flip = false,
  } = opts;
  const uSeg = Math.max(1, segU ?? Math.round(Math.abs(w) / 1.6));
  const vSeg = Math.max(1, segV ?? Math.round(Math.abs(h) / 1.6));
  for (let i = 0; i < uSeg; i++) {
    for (let j = 0; j < vSeg; j++) {
      const x0 = -w / 2 + (w * i) / uSeg;
      const x1 = -w / 2 + (w * (i + 1)) / uSeg;
      const y0 = -h / 2 + (h * j) / vSeg;
      const y1 = -h / 2 + (h * (j + 1)) / vSeg;
      const local = [
        [x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0],
      ];
      // 局所座標を yaw 回転してから中心を足す（中心そのものは回さない）
      const world = local.map((p) => rotYPoint(p, yaw, cx, cy, cz));
      const ordered = flip ? [world[1], world[0], world[3], world[2]] : world;
      pushQuad(batch, ordered, tile, color, shade);
    }
  }
}

function pushBox(batch, opts) {
  const { x, y, z, w, h, d, yaw = 0, tiles = {}, color = 0xffffff, shade = 1 } = opts;
  const tileFor = (face) => tiles[face] ?? tiles.all;
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;

  // 各面の局所コーナー（反時計回り＝外向き法線）と面法線
  const faces = [
    { face: 'front', n: [0, 0, 1], corners: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { face: 'back', n: [0, 0, -1], corners: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { face: 'right', n: [1, 0, 0], corners: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { face: 'left', n: [-1, 0, 0], corners: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { face: 'top', n: [0, 1, 0], corners: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { face: 'bottom', n: [0, -1, 0], corners: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
  ];

  for (const f of faces) {
    const tile = tileFor(f.face);
    if (!tile) continue;
    const world = f.corners.map((p) => rotYPoint(p, yaw, x, y, z));
    pushQuad(batch, world, tile, color, shade * (f.face === 'bottom' ? 0.7 : 1));
  }
}

function pushGeometry(batch, geo, matrix, tile, color = 0xffffff, shade = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.applyMatrix4(matrix);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const uv = g.attributes.uv;
  tmpColor.r = ((color >> 16) & 255) / 255;
  tmpColor.g = ((color >> 8) & 255) / 255;
  tmpColor.b = (color & 255) / 255;
  for (let i = 0; i < pos.count; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = i + k;
      batch.position.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      if (nor) batch.normal.push(nor.getX(v), nor.getY(v), nor.getZ(v));
      else batch.normal.push(0, 1, 0);
      const u = uv ? uv.getX(v) : 0;
      const w = uv ? uv.getY(v) : 0;
      batch.uv.push(tile.u0 + u * (tile.u1 - tile.u0), tile.v0 + w * (tile.v1 - tile.v0));
      batch.color.push(tmpColor.r * shade, tmpColor.g * shade, tmpColor.b * shade);
    }
  }
  if (g !== geo) g.dispose();
}

function batchToGeometry(T, batch) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(batch.position, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(batch.normal, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(batch.uv, 2));
  geo.setAttribute('color', new T.Float32BufferAttribute(batch.color, 3));
  geo.computeBoundingSphere();
  return geo;
}

// ---------------------------------------------------------------------------
// 建物ごとの構造（壁・窓・付属部材）
// ---------------------------------------------------------------------------

/** 建物の中心と正面の向き。face 'north' は +Z 側が正面、'south' は -Z 側が正面。 */
function facadeFrame(spec) {
  const cx = (spec.x0 + spec.x1) / 2;
  const cz = (spec.z0 + spec.z1) / 2;
  const width = spec.x1 - spec.x0;
  const depth = spec.z1 - spec.z0;
  const frontZ = spec.face === 'south' ? spec.z0 : spec.z1;
  const frontYaw = spec.face === 'south' ? Math.PI : 0;
  const normalZ = spec.face === 'south' ? -1 : 1;
  return { cx, cz, width, depth, frontZ, frontYaw, normalZ };
}

function buildShell(T, batches, spec, tiles) {
  const { A, W, S, M, D } = batches;
  const f = facadeFrame(spec);
  const { cx, cz, width, depth, frontZ, frontYaw } = f;
  const y0 = spec.baseY;
  const H = spec.height;
  const wallTile = tiles[spec.wallTile] ?? tiles.stone_ashlar;
  const trimTile = tiles[spec.trimTile] ?? tiles.stone_trim;

  // 外壁 4 面（正面・背面・左右）。1 面を 1.6m 格子で水彩タイル化。
  // 探偵事務所（kind === 'office'）の 1 階（高さ 3.4m）は office_sunset.mjs の室内＋ドア開口が担当するため、
  // 外装シェルと窓は 2 階部分のみを描画して入口・室内視界を塞がない。
  const isOffice = spec.kind === 'office';
  const shellY0 = isOffice ? y0 + 3.4 : y0;
  const shellH = isOffice ? Math.max(0.5, H - 3.4) : H;
  const inset = 0;
  pushPanel(A, { cx, cy: shellY0 + shellH / 2, cz: frontZ + (spec.face === 'south' ? inset : -inset), w: width, h: shellH, yaw: frontYaw, tile: wallTile });
  pushPanel(A, { cx, cy: shellY0 + shellH / 2, cz: frontZ + (spec.face === 'south' ? depth - inset : -(depth - inset)), w: width, h: shellH, yaw: frontYaw + Math.PI, tile: wallTile, shade: 0.92 });
  pushPanel(A, { cx: spec.x0 + inset, cy: shellY0 + shellH / 2, cz, w: depth, h: shellH, yaw: -Math.PI / 2, tile: wallTile, shade: 0.88 });
  pushPanel(A, { cx: spec.x1 - inset, cy: shellY0 + shellH / 2, cz, w: depth, h: shellH, yaw: Math.PI / 2, tile: wallTile, shade: 0.88 });

  // 屋根（パラペット付き陸屋根）
  pushBox(A, {
    x: cx, y: y0 + H + 0.06, z: cz, w: width + 0.24, h: 0.2, d: depth + 0.24,
    tiles: { all: tiles.roof_slate }, color: 0x9aa2ad,
  });


  // Render-only within existing footprints. Use the existing atlas and mesh batches.
  const ng = CITY_STREET_DETAIL;
  if (ng && spec.id === 'shutter_shop') {
    const z = frontZ - f.normalZ * 0.21;
    const top = y0 + H;
    const left = cx-0.32, base=Math.min(1.10,ng.north*0.61);
    const brick=tiles.brick_red, cap=tiles.stone_trim;
    pushBox(A,{x:left,y:top+base/2,z,w:width-0.50,h:base,d:0.38,tiles:{all:brick},color:0xba9b83});
    pushBox(A,{x:left,y:top+(base+ng.north)/2,z,w:width*0.53,h:ng.north-base,d:0.40,tiles:{all:brick},color:0xba9b83});
    pushBox(A,{x:left,y:top+ng.north,z,w:width*0.53+0.22,h:0.14,d:0.57,tiles:{all:cap},color:0xd9c4a8});
    if(ng.facade){
      const a=ng.facade, c=a.trim==='teal'?0x628a82:0xd0b390;
      const height=a.height, topY=top-0.85, middle=topY-height/2;
      const skinZ=frontZ+f.normalZ*.095;
      pushBox(A,{x:left,y:top-.62,z:skinZ,w:4.2,h:.13,d:.28,tiles:{all:cap},color:c});
      for(let j=0;j<a.columns;j++){
        const x=left+(j-(a.columns-1)/2)*1.25;
        pushPanel(A,{cx:x,cy:middle,cz:skinZ,w:a.width+a.jamb*2,h:height+a.jamb*2,yaw:frontYaw,tile:tiles.stone_trim,color:c});
        pushPanel(A,{cx:x,cy:middle,cz:skinZ+f.normalZ*.014,w:a.width,h:height,yaw:frontYaw,tile:tiles.glass_shop,segU:1,segV:1,color:0xa8b4af,shade:0.92});
        pushBox(A,{x,y:middle-height*.5,z:skinZ,w:a.width+.29,h:.12,d:.30,tiles:{all:cap},color:c});
        pushBox(A,{x,y:middle+height*.17,z:skinZ+f.normalZ*.034,w:a.width,h:.078,d:.04,tiles:{all:cap},color:c});
      }
    }
    for(const sign of [-1,1]) pushBox(A,{x:left+sign*width*0.36,y:top+base,z,w:width*0.25,h:0.12,d:0.55,tiles:{all:cap},color:0xd9c4a8});
  }
  if (ng && spec.id === 'south_shop') {
    const top=y0+H, roomWidth=width*0.67, roomDepth=depth*.52, side=cx+width*.115;
    const innerZ=cz-f.normalZ*depth*.13, front=innerZ+f.normalZ*roomDepth*.501;
    const wall=tiles[spec.wallTile], cap=tiles.stone_trim;
    pushBox(A,{x:side,y:top+ng.south/2,z:innerZ,w:roomWidth,h:ng.south,d:roomDepth,tiles:{all:wall},color:0xcab59b});
    pushBox(A,{x:side,y:top+ng.south,z:innerZ,w:roomWidth+.18,h:.16,d:roomDepth+.18,tiles:{all:cap},color:0xcbbb9c});
    for(const k of [-1,0,1]){
      const x=side+k*roomWidth*.29;
      pushPanel(A,{cx:x,cy:top+ng.south*.56,cz:front+f.normalZ*.045,w:.83,h:ng.south*.59,yaw:frontYaw,tile:tiles.glass_shop,segU:1,segV:1});
      pushBox(A,{x,y:top+ng.south*.24,z:front,w:1.04,h:.12,d:.18,tiles:{all:cap},color:0xc4ab8f});
    }
  }

  // コーニス（軒蛇腹）
  const cornice = spec.parts.cornice;
  if (cornice) {
    pushBox(A, {
      x: cx, y: y0 + H - cornice.height * 0.4, z: frontZ + f.normalZ * (cornice.depth * 0.45),
      w: width + 0.36, h: cornice.height, d: cornice.depth,
      tiles: { all: trimTile }, color: 0xf2e6cc,
    });
    // 持ち送り（歯飾り）を一定間隔で
    const teeth = Math.max(4, Math.round(width / 0.9));
    for (let i = 0; i < teeth; i++) {
      const tx = spec.x0 + 0.5 + ((width - 1.0) * i) / Math.max(1, teeth - 1);
      pushBox(A, {
        x: tx, y: y0 + H - cornice.height * 0.95, z: frontZ + f.normalZ * (cornice.depth * 0.3),
        w: 0.26, h: 0.24, d: cornice.depth * 0.75,
        tiles: { all: trimTile }, color: 0xe4d6b8, shade: 0.9,
      });
    }
  }

  // 窓（ブラインド／夕陽グロー）
  const blindTile = spec.parts.blinds ? tiles.window_blind : null;
  for (const win of (spec.id === "shutter_shop" ? [] : spec.windows)) {
    if (isOffice && win.cy < 3.4) continue;
    const tile = win.lit ? (blindTile ?? tiles.window_plain) : tiles.window_plain;
    pushPanel(W, {
      cx: cx + win.cx, cy: y0 + win.cy, cz: frontZ + f.normalZ * 0.04,
      w: win.w, h: win.h, yaw: frontYaw, tile, color: win.lit ? 0xffffff : 0xc8d2e4,
      segU: 1, segV: 1,
    });
    // 窓台（石のまぐさ）
    pushBox(A, {
      x: cx + win.cx, y: y0 + win.cy - win.h / 2 - 0.07, z: frontZ + f.normalZ * 0.08,
      w: win.w + 0.22, h: 0.11, d: 0.2, tiles: { all: trimTile }, color: 0xefe4cb,
    });
  }

  // 店先ショーウィンドウ
  for (const sw of spec.parts.shopWindows ?? []) {
    const gx = cx + sw.cx;
    pushPanel(W, {
      cx: gx, cy: y0 + sw.cy + sw.h / 2, cz: frontZ + f.normalZ * 0.05,
      w: sw.w, h: sw.h, yaw: frontYaw, tile: tiles.glass_shop, segU: 2, segV: 1,
    });
    // 木の額縁
    const fr = 0.11;
    for (const [dx, dy, fw, fh] of [
      [0, sw.h / 2 + fr / 2, sw.w + fr * 2, fr],
      [0, -sw.h / 2 - fr / 2, sw.w + fr * 2, fr],
      [sw.w / 2 + fr / 2, 0, fr, sw.h],
      [-sw.w / 2 - fr / 2, 0, fr, sw.h],
    ]) {
      pushBox(A, {
        x: gx + dx, y: y0 + sw.cy + sw.h / 2 + dy, z: frontZ + f.normalZ * 0.08,
        w: fw, h: fh, d: 0.14, tiles: { all: trimTile }, color: 0xe8dcc0,
      });
    }
  }

  // 日除け（ストライプ柄オーニング）
  for (const aw of spec.parts.awnings ?? []) {
    const ax = cx + aw.cx;
    const ay = y0 + aw.cy;
    const az = frontZ + f.normalZ * (aw.depth / 2);
    // 傾斜した天幕
    const slope = 0.22;
    const corners = [
      [ax - aw.width / 2, ay, frontZ + f.normalZ * 0.02],
      [ax + aw.width / 2, ay, frontZ + f.normalZ * 0.02],
      [ax + aw.width / 2, ay - slope, az + f.normalZ * (aw.depth / 2)],
      [ax - aw.width / 2, ay - slope, az + f.normalZ * (aw.depth / 2)],
    ];
    const ordered = f.normalZ > 0 ? corners : [corners[1], corners[0], corners[3], corners[2]];
    pushQuad(A, ordered, tiles[aw.tile] ?? tiles.awning_stripe, 0xffffff, 0.98);
    // 垂れ幕（バランス）
    pushPanel(A, {
      cx: ax, cy: ay - slope - 0.16, cz: az + f.normalZ * (aw.depth / 2),
      w: aw.width, h: 0.32, yaw: frontYaw, tile: tiles[aw.tile] ?? tiles.awning_stripe, segU: 3, segV: 1,
    });
    // 支柱
    for (const sxe of [-1, 1]) {
      pushBox(M, {
        x: ax + sxe * (aw.width / 2 - 0.1), y: ay - 0.35,
        z: frontZ + f.normalZ * (aw.depth * 0.75),
        w: 0.05, h: 0.7, d: 0.05, tiles: { all: tiles.metal_rib }, color: 0x8f949c,
      });
    }
  }

  // 看板（金縁プレート）
  if (spec.parts.sign) {
    const sg = spec.parts.sign;
    const tile = spec.id === 'city_hall' ? tiles.sign_cityhall : tiles.sign_agency;
    pushPanel(S, {
      cx, cy: y0 + sg.cy, cz: frontZ + f.normalZ * 0.16,
      w: sg.width, h: sg.height, yaw: frontYaw, tile, segU: 1, segV: 1,
    });
    // 金の縁取り
    pushBox(M, {
      x: cx, y: y0 + sg.cy, z: frontZ + f.normalZ * 0.1,
      w: sg.width + 0.12, h: sg.height + 0.12, d: 0.06,
      tiles: { all: tiles.gold_plate }, color: 0xc79b3c,
    });
  }

  void D;
}

function buildCityHallExtras(T, batches, spec, tiles) {
  const { A, W, M, S } = batches;
  const f = facadeFrame(spec);
  const { cx, width, frontZ, frontYaw } = f;
  const y0 = spec.baseY;
  const p = spec.parts;

  // 基壇（ポディウム）と正面大階段
  const podium = p.podium;
  const podZ = frontZ - podium.depth / 2;
  pushBox(A, {
    x: cx, y: y0 + podium.height / 2, z: podZ,
    w: podium.width, h: podium.height, d: podium.depth,
    tiles: { all: tiles.stone_ashlar }, color: 0xefe6d2,
  });
  for (let s = 0; s < p.steps.count; s++) {
    const t = s / p.steps.count;
    pushBox(A, {
      x: cx, y: y0 + p.steps.rise * (s + 0.5),
      z: podZ - podium.depth / 2 - p.steps.run * (s + 0.5),
      w: p.steps.width - t * 1.6, h: p.steps.rise * (s + 1), d: p.steps.run + 0.02,
      tiles: { all: tiles.stone_trim }, color: 0xf4ecd8,
    });
  }

  // フルーテッド柱列 × 6
  const col = p.columns;
  const colY = y0 + podium.height;
  const span = width - 2.6;
  for (let i = 0; i < col.count; i++) {
    const cxp = cx - span / 2 + (span * i) / (col.count - 1);
    const czp = frontZ - col.insetZ;
    const geo = new T.CylinderGeometry(col.radius, col.radius * 1.06, col.height, 14, 1, false);
    const m = new T.Matrix4().makeTranslation(cxp, colY + col.height / 2, czp);
    pushGeometry(A, geo, m, tiles[col.tile] ?? tiles.stone_fluted, 0xf0e8d4);
    geo.dispose();
    // 柱頭・柱脚
    pushBox(A, {
      x: cxp, y: colY + col.height + 0.14, z: czp, w: col.radius * 2.7, h: 0.28, d: col.radius * 2.7,
      tiles: { all: tiles.stone_trim }, color: 0xf6eedb,
    });
    pushBox(A, {
      x: cxp, y: colY + 0.1, z: czp, w: col.radius * 2.5, h: 0.2, d: col.radius * 2.5,
      tiles: { all: tiles.stone_trim }, color: 0xf0e7d2,
    });
  }

  // エンタブラチュアとペディメント（三角破風）
  const entY = colY + col.height + 0.28;
  pushBox(A, {
    x: cx, y: entY + p.entablature.height / 2, z: frontZ - p.entablature.depth / 2,
    w: p.entablature.width, h: p.entablature.height, d: p.entablature.depth,
    tiles: { all: tiles.stone_trim }, color: 0xf2e9d4,
  });

  const pedH = p.pediment.height;
  const pedW = p.pediment.width;
  const pedD = p.pediment.depth;
  const pedBase = entY + p.entablature.height;
  const shape = new T.Shape();
  shape.moveTo(-pedW / 2, 0);
  shape.lineTo(pedW / 2, 0);
  shape.lineTo(0, pedH);
  shape.lineTo(-pedW / 2, 0);
  const pedGeo = new T.ExtrudeGeometry(shape, { depth: pedD, bevelEnabled: false });
  // 三角形は XY 平面上（幅 = X、高さ = Y）。押し出しは +Z なので、
  // 正面が frontZ に来るよう奥行きぶん手前へ置く。
  const pedZ = f.normalZ < 0 ? frontZ - pedD : frontZ;
  const pedMatrix = new T.Matrix4().makeTranslation(cx, pedBase, pedZ);
  pushGeometry(A, pedGeo, pedMatrix, tiles.stone_ashlar, 0xf6eedb);
  pedGeo.dispose();

  // 時計塔
  const ct = p.clockTower;
  const ctY = y0 + spec.height;
  pushBox(A, {
    x: cx, y: ctY + ct.height / 2, z: f.cz - 1.2,
    w: ct.width, h: ct.height, d: ct.depth,
    tiles: { all: tiles[ct.tile] ?? tiles.stone_ashlar }, color: 0xf0e7d3,
  });
  pushBox(A, {
    x: cx, y: ctY + ct.height + 0.18, z: f.cz - 1.2,
    w: ct.width + 0.5, h: 0.36, d: ct.depth + 0.5,
    tiles: { all: tiles.stone_trim }, color: 0xe9dfc8,
  });
  // 時計面（正面）
  pushPanel(S, {
    cx, cy: ctY + ct.height * 0.62, cz: f.cz - 1.2 + ct.depth / 2 + 0.03,
    w: p.clockFace.diameter, h: p.clockFace.diameter, yaw: 0,
    tile: tiles.clock_face, segU: 1, segV: 1,
  });

  // 「CITY HALL」プレート（正面エンタブラチュア中央）
  pushPanel(S, {
    cx, cy: entY + p.entablature.height * 0.52, cz: frontZ + f.normalZ * 0.04,
    w: p.plate.width, h: p.plate.height, yaw: frontYaw, tile: tiles.sign_cityhall, segU: 1, segV: 1,
  });

  // アーチ窓（正面両翼）
  const archY = y0 + p.archWindows.cy;
  for (let i = 0; i < p.archWindows.count; i++) {
    const t = (i + 0.5) / p.archWindows.count;
    const ax = cx - width / 2 + width * t;
    const axw = p.archWindows.width;
    const axh = p.archWindows.height;
    // アーチの丸い頭（半円を三角形で近似）
    pushPanel(W, {
      cx: ax, cy: archY + axh * 0.5 - axw * 0.25, cz: frontZ + f.normalZ * 0.05,
      w: axw, h: axh - axw * 0.5, yaw: frontYaw, tile: tiles.window_plain, segU: 1, segV: 1,
    });
    const arcSeg = 6;
    for (let s = 0; s < arcSeg; s++) {
      const a0 = Math.PI * (s / arcSeg);
      const a1 = Math.PI * ((s + 1) / arcSeg);
      const r = axw / 2;
      const yBase = archY + axh * 0.5 - axw * 0.25 + (axh - axw * 0.5) / 2;
      const corners = [
        [ax, yBase, frontZ + f.normalZ * 0.05],
        [ax + Math.cos(a1) * r, yBase + Math.sin(a1) * r, frontZ + f.normalZ * 0.05],
        [ax + Math.cos(a0) * r, yBase + Math.sin(a0) * r, frontZ + f.normalZ * 0.05],
        [ax, yBase, frontZ + f.normalZ * 0.05],
      ];
      const ordered = frontYaw === 0 ? corners : [corners[1], corners[0], corners[3], corners[2]];
      pushQuad(W, ordered, tiles.window_plain, 0xffffff);
    }
    // 石のアーチ縁
    for (let s = 0; s <= arcSeg; s++) {
      const a = Math.PI * (s / arcSeg);
      const r = axw / 2 + 0.1;
      pushBox(A, {
        x: ax + Math.cos(a) * r, y: archY + axh * 0.5 - axw * 0.25 + (axh - axw * 0.5) / 2 + Math.sin(a) * r,
        z: frontZ + f.normalZ * 0.06, w: 0.26, h: 0.22, d: 0.18,
        tiles: { all: tiles.stone_trim }, color: 0xf2e9d2,
      });
    }
  }
  void M; void S;
}

function buildShopExtras(T, batches, spec, tiles) {
  const { A, W, M, D } = batches;
  const f = facadeFrame(spec);
  const { cx, frontZ, frontYaw, normalZ, cz } = f;
  const y0 = spec.baseY;
  const p = spec.parts;

  // 波板シャッター
  if (p.shutter) {
    pushPanel(A, {
      cx, cy: y0 + p.shutter.height / 2, cz: frontZ + normalZ * 0.06,
      w: p.shutter.width, h: p.shutter.height, yaw: frontYaw,
      tile: tiles.shutter, segU: 2, segV: 1,
    });
    // シャッターのガイドレール
    for (const sxe of [-1, 1]) {
      pushBox(M, {
        x: cx + sxe * (p.shutter.width / 2 + 0.05), y: y0 + p.shutter.height / 2,
        z: frontZ + normalZ * 0.08, w: 0.1, h: p.shutter.height, d: 0.12,
        tiles: { all: tiles.metal_rib }, color: 0x8b9099,
      });
    }
    pushBox(A, {
      x: cx, y: y0 + p.shutter.height + 0.09, z: frontZ + normalZ * 0.1,
      w: p.shutter.width + 0.3, h: 0.18, d: 0.3, tiles: { all: tiles.stone_trim }, color: 0xe6dbc2,
    });
  }

  // 2 階テラス（デッキ 3.36m・手すり 0.9m・落ち口 3.2m）
  if (p.terrace) {
    const tr = p.terrace;
    const tcx = (tr.x0 + tr.x1) / 2;
    const tcz = (tr.z0 + tr.z1) / 2;
    const tw = tr.x1 - tr.x0;
    const td = tr.z1 - tr.z0;
    pushBox(A, {
      x: tcx, y: tr.deckY - 0.11, z: tcz, w: tw, h: 0.22, d: td,
      tiles: { all: tiles.stone_trim }, color: 0xe8ddc4,
    });
    // 手すり（上端 0.9m・支柱 0.06m）
    const railY = tr.deckY + tr.railing;
    for (const side of ['front', 'left', 'right']) {
      const alongX = side === 'front';
      const len = alongX ? tw : td;
      pushBox(M, {
        x: alongX ? tcx : (side === 'left' ? tr.x0 : tr.x1),
        y: railY,
        z: alongX ? tr.z1 : tcz,
        w: alongX ? len : 0.07, h: 0.07, d: alongX ? 0.07 : len,
        tiles: { all: tiles.metal_rib }, color: 0x3a3f47,
      });
      const posts = Math.max(3, Math.round(len / 0.8));
      for (let i = 0; i < posts; i++) {
        const t = (i + 0.5) / posts;
        pushBox(M, {
          x: alongX ? tr.x0 + len * t : (side === 'left' ? tr.x0 : tr.x1),
          y: (tr.deckY + railY) / 2,
          z: alongX ? tr.z1 : tr.z0 + len * t,
          w: 0.055, h: tr.railing, d: 0.055,
          tiles: { all: tiles.metal_rib }, color: 0x33383f,
        });
      }
    }
    // 外階段（テラスへ上がる 14 段・テラス前端の真下から）
    const st = p.terraceStairs;
    const stepTop = tr.deckY;
    const totalRun = st.steps * st.run;
    const sxc = (tr.x0 + tr.x1) / 2 - 0.4;
    for (let s = 0; s < st.steps; s++) {
      const sy = (stepTop / st.steps) * (s + 1);
      const sz = tr.z1 + totalRun - s * st.run;
      pushBox(A, {
        x: sxc, y: sy / 2, z: sz, w: st.width, h: sy, d: st.run + 0.02,
        tiles: { all: tiles.stone_trim }, color: 0xdfd4bb,
      });
    }
  }

  // 木製給水塔（青果店の屋上）
  if (p.waterTower) {
    const wt = p.waterTower;
    const wx = cx + wt.cx;
    const wz = cz - 0.6;
    const bodyY = y0 + wt.cy;
    // 脚（4 本・鉄）
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      pushBox(M, {
        x: wx + dx * (wt.radius * 0.72), y: (y0 + spec.height + bodyY) / 2,
        z: wz + dz * (wt.radius * 0.72), w: 0.11, h: bodyY - (y0 + spec.height), d: 0.11,
        tiles: { all: tiles.metal_rib }, color: 0x4a4f57,
      });
    }
    // 樽（木）
    const barrel = new T.CylinderGeometry(wt.radius, wt.radius, wt.bodyHeight, 14, 1, false);
    const bm = new T.Matrix4().makeTranslation(wx, bodyY + wt.bodyHeight / 2, wz);
    pushGeometry(D, barrel, bm, tiles.wood_plank, 0xe8d6bc);
    barrel.dispose();
    // 鉄のタガ 2 本
    for (const dy of [0.35, 0.75]) {
      const ring = new T.CylinderGeometry(wt.radius * 1.02, wt.radius * 1.02, 0.09, 14, 1, true);
      const rm = new T.Matrix4().makeTranslation(wx, bodyY + wt.bodyHeight * dy, wz);
      pushGeometry(M, ring, rm, tiles.metal_rib, 0x555b64);
      ring.dispose();
    }
    // 屋根（円錐・スレート）
    const cone = new T.ConeGeometry(wt.radius * 1.12, 0.9, 14, 1);
    const cm = new T.Matrix4().makeTranslation(wx, bodyY + wt.bodyHeight + 0.45, wz);
    pushGeometry(A, cone, cm, tiles.roof_slate, 0xa8b0bc);
    cone.dispose();
  }

  // スチール非常階段（青果店の東側面＝探偵事務所との路地側。路地 4.2m のうち 0.9m だけ使う）
  if (p.fireEscape) {
    const fe = p.fireEscape;
    const sideX = fe.side === 'east' ? spec.x1 : spec.x0;
    const dir = fe.side === 'east' ? 1 : -1;
    for (let pl = 0; pl < fe.platforms; pl++) {
      const py = y0 + 3.1 + pl * 2.6;
      // 踊り場
      pushBox(M, {
        x: sideX + dir * 0.5, y: py, z: cz + 0.4, w: 1.0, h: 0.08, d: 2.1,
        tiles: { all: tiles.metal_rib }, color: 0x51565e,
      });
      // 手すり
      pushBox(M, {
        x: sideX + dir * 0.98, y: py + 0.5, z: cz + 0.4, w: 0.06, h: 0.06, d: 2.1,
        tiles: { all: tiles.metal_rib }, color: 0x2f3439,
      });
      for (let i = 0; i < 4; i++) {
        pushBox(M, {
          x: sideX + dir * 0.98, y: py + 0.26, z: cz - 0.6 + i * 0.66, w: 0.05, h: 0.5, d: 0.05,
          tiles: { all: tiles.metal_rib }, color: 0x2f3439,
        });
      }
      // 斜路（次段への階段）
      if (pl < fe.platforms - 1) {
        const steps = 8;
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          pushBox(M, {
            x: sideX + dir * (0.3 + t * 0.5), y: py + 0.16 + t * 2.4,
            z: cz - 0.9 + (t * 2.6),
            w: 0.66, h: 0.06, d: 0.34, tiles: { all: tiles.metal_rib }, color: 0x585d66,
          });
        }
      }
    }
  }

  // ブラウンストーン風の玄関ポーチ（探偵事務所）
  if (p.stoop) {
    const st = p.stoop;
    for (let s = 0; s < st.steps; s++) {
      const h = (st.steps - s) * 0.16;
      pushBox(A, {
        x: cx, y: y0 + h / 2, z: frontZ + normalZ * (0.2 + (st.steps - 1 - s) * (st.depth / st.steps)),
        w: st.width * (1 - s * 0.06), h, d: st.depth / st.steps + 0.02,
        tiles: { all: tiles.stone_trim }, color: 0xe0d4bb,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// 実描画
// ---------------------------------------------------------------------------

/**
 * 建造物アーキテクチャ群を生成して parent へ追加する。
 * 戻り値 { group, specs, audit, drawCallBudget, drawCalls, update(dt, clock), dispose() }。
 */

function addWestFacade(T,batches,s,tiles){
  const {A,W,D,M}=batches;
  const cx=(s.x0+s.x1)*.5, cz=(s.z0+s.z1)*.5, z=s.z1;
  const w=s.x1-s.x0, d=s.z1-s.z0, y=s.baseY, top=y+s.height;
  const green=s.roof==='gable', trim=tiles.stone_trim;
  const brass=green?0x687567:0x8f6948;
  const slot={all:trim};
  const masonry={all:tiles[s.wallTile]};
  pushBox(A,{x:cx,y:y+.34,z:z+.025,w,h:.67,d:.13,tiles:slot,color:0xa99b86});
  // Painted shopfront and recessed-looking doors, backed by a closed wall (no interiors in this pilot).
  const dx=green?cx:cx-w*.30, door=green?1.62:1.48;
  pushBox(D,{x:dx,y:y+1.27,z:z+.045,w:door+.17,h:2.58,d:.14,tiles:slot,color:green?0x526957:0x624735});
  pushPanel(W,{cx:dx,cy:y+1.75,cz:z+.123,w:door-.20,h:1.12,yaw:0,tile:tiles.glass_shop,segU:1,segV:1,color:green?0xa28b6c:0x92735e});
  pushBox(D,{x:dx,y:y+1.36,z:z+.13,w:.05,h:1.96,d:.055,tiles:slot,color:green?0x536a55:0x594434});
  for(const dir of [-1,1])pushBox(M,{x:dx+dir*.13,y:y+1.15,z:z+.17,w:.045,h:.21,d:.06,tiles:slot,color:0xbc945c});
  const bays=green ? [cx-w*.28,cx+w*.28] : [cx-w*.033,cx+w*.257];
  for(const x of bays){
    const bay=green?1.58:2.34;
    pushBox(A,{x,y:y+1.77,z:z+.041,w:bay+.23,h:1.77,d:.11,tiles:slot,color:0xb7ab93});
    pushPanel(W,{cx:x,cy:y+1.77,cz:z+.10,w:bay,h:1.56,yaw:0,tile:tiles.glass_shop,segU:1,segV:1,color:green?0xb09072:0xc2ab91});
    for(const ox of [-bay*.17,bay*.17])pushBox(D,{x:x+ox,y:y+1.77,z:z+.12,w:.051,h:1.61,d:.05,tiles:slot,color:brass});
    pushBox(A,{x,y:y+.88,z:z+.11,w:bay+.30,h:.11,d:.32,tiles:slot,color:0xc4b8a1});
  }
  // Two roof lines and two awning shapes instead of the same box twice.
  const frontOver=green?1.05:.64;
  pushBox(M,{x:green?cx:dx,y:green?2.90:2.94,z:z+frontOver*.5,w:green?w-.4:2.2,h:.18,d:frontOver,tiles:slot,color:brass});
  // Mullion crossbars and raised lintels add readable depth at normal camera distance.
  for(const x of bays){
    pushBox(D,{x,y:y+2.03,z:z+.147,w:green?1.62:2.38,h:.079,d:.07,tiles:slot,color:brass});
    pushBox(A,{x,y:y+2.70,z:z+.098,w:green?1.90:2.72,h:.21,d:.25,tiles:slot,color:0xb7a998});
  }
  if(green){
    const left=s.x0-.16,right=s.x1+.16, ridge=top+1.5,back=s.z0-.18,front=z+.19;
    pushQuad(A,[[left,top,front],[cx,ridge,front],[cx,ridge,back],[left,top,back]],tiles.roof_slate,0x53575b);
    pushQuad(A,[[cx,ridge,front],[right,top,front],[right,top,back],[cx,ridge,back]],tiles.roof_slate,0x64676a);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([s.x0,top,z,s.x1,top,z,cx,ridge,z,s.x1,top,s.z0,s.x0,top,s.z0,cx,ridge,s.z0],3));
    g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,.5,1,0,0,1,0,.5,1],2));g.computeVertexNormals();
    pushGeometry(A,g,new T.Matrix4(),tiles[s.wallTile],0xe2d5c1);g.dispose();
    pushPanel(W,{cx,cy:top+.48,cz:z+.035,w:.88,h:.59,yaw:0,tile:tiles.window_blind,segU:1,segV:1,color:0x887f71});
  }else{
    pushBox(A,{x:cx,y:top+.27,z:z-.09,w:w+.10,h:.48,d:.27,tiles:masonry,color:0xbfa48c});
    pushBox(A,{x:cx-.65,y:top+.56,z:z-.09,w:w*.56,h:.25,d:.28,tiles:masonry,color:0xb9a08c});
    pushBox(A,{x:cx-.65,y:top+.73,z:z-.09,w:w*.56+.16,h:.12,d:.42,tiles:slot,color:0xc1b19b});
  }
  // Vertical drain pipes and layered stone outside the wide walking corridor.
  for(const x of [s.x0+.16,s.x1-.16]){
    pushBox(M,{x,y:y+s.height*.48,z:z+.083,w:.075,h:s.height*.93,d:.075,tiles:slot,color:0x5a4c40});
  }
}

export function createCityArchitecture(T, parent, worldV2Uniforms, opts = {}) {
  if (!T || !parent) return null;
  const group = new T.Group();
  group.name = 'PumpUpCity Architecture';
  const disposables = [];

  const track = (d) => {
    disposables.push(d);
    return d;
  };

  const atlas = bakeCityArchitectureAtlas(T);
  if (atlas) track(atlas);
  const tiles = ATLAS_TILES;

  const painterly = (mat, tag) => {
    if (worldV2Uniforms) applyWorldV2Painterly(mat, worldV2Uniforms, { tag, rimScale: 0.9 });
    return mat;
  };

  const matWall = track(painterly(new T.MeshStandardMaterial({
    map: atlas ?? null, color: 0xffffff, vertexColors: true, roughness: 0.88, metalness: 0.03,
  }), 'ca-wall'));
  const matWindow = track(painterly(new T.MeshStandardMaterial({
    map: atlas ?? null, color: 0xffffff, vertexColors: true, roughness: 0.28, metalness: 0.08,
    emissive: 0xffb968, emissiveMap: atlas ?? null, emissiveIntensity: 0.35,
  }), 'ca-window'));
  const matSign = track(new T.MeshStandardMaterial({
    map: atlas ?? null, color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.35,
    emissive: 0xffd58a, emissiveMap: atlas ?? null, emissiveIntensity: 0.12,
  }));
  const matMetal = track(painterly(new T.MeshStandardMaterial({
    map: atlas ?? null, color: 0xffffff, vertexColors: true, roughness: 0.46, metalness: 0.62,
  }), 'ca-metal'));
  const matWood = track(painterly(new T.MeshStandardMaterial({
    map: atlas ?? null, color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0.02,
  }), 'ca-wood'));

  const batches = { A: newBatch(), W: newBatch(), S: newBatch(), M: newBatch(), D: newBatch(), W2:newBatch() };
  const activeSpecs = [...BUILDING_SPECS, ...(opts.extraSpecs || [])];
  for (const spec of activeSpecs) {
    const active = spec.parts.westFacade ? {...batches, W:batches.W2} : batches;
    buildShell(T, active, spec, tiles);
    if (spec.id === 'city_hall') buildCityHallExtras(T, batches, spec, tiles);
    else buildShopExtras(T, active, spec, tiles);
    if (spec.parts.westFacade) addWestFacade(T,active,spec,tiles);
  }

  const w2 = track(new T.MeshStandardMaterial({map:atlas,color:0xcbbfac,vertexColors:true,
    roughness:.55, metalness:.03, emissive:0xb8a586,emissiveMap:atlas,emissiveIntensity:.17}));
  const defs = [
    { batch: batches.W2, mat:w2, cast:false, receive:true,name:'west-windows' },
    { batch: batches.A, mat: matWall, cast: true, receive: true, name: 'architecture-masonry' },
    { batch: batches.W, mat: matWindow, cast: false, receive: false, name: 'architecture-windows' },
    { batch: batches.S, mat: matSign, cast: false, receive: false, name: 'architecture-signs' },
    { batch: batches.M, mat: matMetal, cast: true, receive: true, name: 'architecture-metal' },
    { batch: batches.D, mat: matWood, cast: true, receive: true, name: 'architecture-wood' },
  ];

  let meshCount = 0;
  for (const def of defs) {
    if (!def.batch.position.length) continue;
    const geo = track(batchToGeometry(T, def.batch));
    const mesh = new T.Mesh(geo, def.mat);
    mesh.name = def.name;
    mesh.castShadow = def.cast;
    mesh.receiveShadow = def.receive;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshCount++;
  }

  parent.add(group);

  const audit = validateBuildingClearance(BUILDING_SPECS);
  let glowCur = -1;
  let disposed = false;

  return {
    group,
    specs: BUILDING_SPECS,
    audit,
    drawCallBudget: CITY_ARCH_DRAW_CALL_BUDGET,
    drawCalls: meshCount,
    update(dt = 0, clock = null) {
      if (disposed) return { glow: 0 };
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
      const { night, eveningW } = evaluateClockWeights(clock || {});
      const target = Math.max(0, Math.min(1, night * 1.2 + eveningW * 0.45));
      glowCur = glowCur < 0 || step === 0 ? target : glowCur + (target - glowCur) * Math.min(1, step * 3);
      const g = Math.max(0, Math.min(1, glowCur));
      matWindow.emissiveIntensity = 0.28 + g * 1.9;
      w2.emissiveIntensity=.12+g*.40;
      matSign.emissiveIntensity = 0.1 + g * 0.9;
      return { glow: g };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const d of disposables) d?.dispose?.();
    },
  };
}
