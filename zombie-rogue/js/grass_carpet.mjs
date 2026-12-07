// プレイヤー追従ストリーミング雑草カーペット（普通の草、Track 1）。
//
// - sampleGrassRing: Three.js 非依存の純データ層。ワールド座標グリッド
//   (gx, gz) だけを種にした決定論的ハッシュでジッター散布するため、
//   プレイヤー中心が動いても既存セルは位置・高さ・色・向きが 1mm もズレない。
//   新しく入る外周セルだけがシームレスに現れる。
// - createGrassCarpet: THREE.InstancedMesh 1 本（1 ドローコール）で
//   最大 2,600 株のマルチブレード草束を描く。風の波・足元の草かき分け・
//   外周距離フェードは頂点シェーダー側で処理し、インスタンス行列の
//   再構築はプレイヤーが 2.0m 以上移動したときだけ行う。
//
// 接続（scenery.mjs / index.js / sw-assets.js）は統合側の担当。
// このモジュール単体では既存ファイルを変更しない。

import { biomeAt } from './world_biomes.mjs?v=1';
import { WATER_Y } from './terrain.mjs?v=96';
import { applyHeightFog } from './render_profile.mjs?v=124';

const TAU = Math.PI * 2;

export const GRASS_DEFAULT_RADIUS = 44;
// セル 1.65m は既存テスト契約（外部の見た目グリッド）なので据え置き。
// 「ポツポツ均等」はセルではなく、株の横幅（1.1〜1.7m）と群生マスクで解消する。
export const GRASS_DEFAULT_CELL_SIZE = 1.65;
export const GRASS_DEFAULT_MAX_INSTANCES = 2600;
export const GRASS_REBUILD_DISTANCE = 2.0;
export const GRASS_MAX_SLOPE = 0.72;
export const GRASS_ROAD_CLEAR = 5.0;
export const GRASS_ROAD_CRACK_MIN = 3.8;
export const GRASS_ROAD_CRACK_CHANCE = 0.15;
export const GRASS_WATER_MARGIN = 0.08;
export const GRASS_WATERWAY_MARGIN = 0.9;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const finiteOr = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

// ── バイオーム別の草の表情 ─────────────────────────────────────────────
// world_biomes.mjs の中央核は id='town'。本モジュールの仕様語彙では
// 'core' と呼ぶため、town は core の別名として扱う（同一スペックを共有）。

// 色は「水彩・ガッシュのアルベド」寄りに、明るい若草／澄んだセージ／
// 日差しで透ける薄黄緑へ寄せる。（インスタンス色はカードのテクスチャへ掛ける
// ティントとして働くため、泥緑ではなく絵具の明度に近づけてある。）
const CORE_SPEC = Object.freeze({
  id: 'core',
  density: 0.65,
  heightMin: 0.26,
  heightMax: 0.58,
  palette: Object.freeze([0x74914c, 0x8ca85c, 0xa7b06e, 0xc2ba80]),
});

export const GRASS_BIOME_SPECS = Object.freeze({
  core: CORE_SPEC,
  town: CORE_SPEC,
  forest: Object.freeze({
    id: 'forest',
    density: 0.92,
    heightMin: 0.38,
    heightMax: 0.78,
    palette: Object.freeze([0x4f7442, 0x648a4c, 0x83a25e, 0xa0b874]),
  }),
  wetlands: Object.freeze({
    id: 'wetlands',
    density: 0.88,
    heightMin: 0.45,
    heightMax: 0.88,
    palette: Object.freeze([0x6d8c58, 0x86a26a, 0x9eb47a, 0xb2c08e]),
  }),
  wasteland: Object.freeze({
    id: 'wasteland',
    density: 0.72,
    heightMin: 0.28,
    heightMax: 0.62,
    palette: Object.freeze([0xba9c60, 0xd0b680, 0xa9aa79, 0xbe9c65]),
  }),
  highway: Object.freeze({
    id: 'highway',
    density: 0.68,
    heightMin: 0.3,
    heightMax: 0.68,
    palette: Object.freeze([0x7d9158, 0x94a468, 0xbdb088, 0xa8ad7c]),
  }),
});

/** town → core に正規化し、未知 id は core へ倒す。 */
export function normalizeGrassBiomeId(id) {
  if (id === 'town') return 'core';
  return Object.prototype.hasOwnProperty.call(GRASS_BIOME_SPECS, id) && id !== 'town' ? id : 'core';
}

function specForBiomeId(id) {
  return GRASS_BIOME_SPECS[normalizeGrassBiomeId(id)];
}

// ── 決定論的ハッシュ（ワールドグリッドセル基準） ──────────────────────
// 中心座標は混ぜない。同じ (gx, gz, salt) は常に同じ値を返すため、
// ストリーミングで再サンプルしてもセルの草は完全に一致する。

export function hashGrassCell(gx, gz, salt = 0) {
  let n = (Math.imul(gx | 0, 374761393)
    + Math.imul(gz | 0, 668265263)
    + Math.imul((salt | 0) + 1, 974634281)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

// ── 低周波の群生ノイズ（clump mask） ─────────────────────────────────
// 座標だけを種にするので、リング中心が動いても同じ地面の濃淡は完全に一致する。
// 22m の大きなうねりと 8m の細かなムラを重ね、「フサフサに密集した草の海」と
// 「土や踏み跡が覗く隙間」を自然に作る。

function valueNoise2D(x, z, salt) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const n00 = hashGrassCell(ix, iz, salt);
  const n10 = hashGrassCell(ix + 1, iz, salt);
  const n01 = hashGrassCell(ix, iz + 1, salt);
  const n11 = hashGrassCell(ix + 1, iz + 1, salt);
  const a = n00 + (n10 - n00) * ux;
  const b = n01 + (n11 - n01) * ux;
  return a + (b - a) * uz;
}

/**
 * 群生マスク 0..1（1 = 密生、0 = 土が覗く隙間）。
 * 22m の大きなうねり（草の海と踏み跡）＋ 9m のムラ ＋ 3m の細かな密度差。
 * 帯状に固まりすぎて「黒い塊とスカスカの隙間」に割れないよう、
 * コントラストは緩め（0.10..0.90 をフルレンジへ広げるだけ）にしてある。
 */
export function grassClumpMask(x, z) {
  const n1 = valueNoise2D(x * 0.045, z * 0.045, 11);
  const n2 = valueNoise2D(x * 0.11, z * 0.11, 12);
  const n3 = valueNoise2D(x * 0.33, z * 0.33, 13);
  let m = n1 * 0.58 + n2 * 0.29 + n3 * 0.13;
  m = clamp((m - 0.10) / 0.80, 0, 1);
  return m * m * (3 - 2 * m);
}

function srgbByteToLinear(byte) {
  const c = clamp(byte, 0, 255) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** 16進色 → (byte を明暗ジッター) → {hex, r, g, b（linear 0..1）}。 */
function jitteredColor(hex, factor) {
  const bytes = [
    clamp(Math.round(((hex >> 16) & 255) * factor), 0, 255),
    clamp(Math.round(((hex >> 8) & 255) * factor), 0, 255),
    clamp(Math.round((hex & 255) * factor), 0, 255),
  ];
  return {
    hex: (bytes[0] << 16) | (bytes[1] << 8) | bytes[2],
    r: srgbByteToLinear(bytes[0]),
    g: srgbByteToLinear(bytes[1]),
    b: srgbByteToLinear(bytes[2]),
  };
}

// ── 造成パッド / 池・湖の判定 ──────────────────────────────────────────
// パッドは「建物基礎のフットプリント内」だけを除外する。fade 帯や
// 外縁の芝生・空き地には草が生えてよい（biome_props の +4m 厳格除外とは別仕様）。

function padRectHalf(p) {
  if (Number.isFinite(p.hw) && Number.isFinite(p.hd)) return { hw: p.hw, hd: p.hd };
  if (Number.isFinite(p.w) || Number.isFinite(p.d)) {
    return { hw: (Number.isFinite(p.w) ? p.w : 0) * 0.5, hd: (Number.isFinite(p.d) ? p.d : 0) * 0.5 };
  }
  if (Number.isFinite(p.minX) && Number.isFinite(p.maxX) && Number.isFinite(p.minZ) && Number.isFinite(p.maxZ)) {
    const fade = Number.isFinite(p.fade) ? p.fade : 0;
    return {
      hw: Math.max(0, (p.maxX - p.minX) * 0.5 - fade),
      hd: Math.max(0, (p.maxZ - p.minZ) * 0.5 - fade),
    };
  }
  return { hw: 0, hd: 0 };
}

function padRadius(p) {
  if (Number.isFinite(p.r)) return p.r;
  if (Number.isFinite(p.w) && Number.isFinite(p.d)) return Math.max(p.w, p.d) * 0.5;
  if (Number.isFinite(p.minX) && Number.isFinite(p.maxX)) {
    return Math.max(0, (p.maxX - p.minX) * 0.5 - (Number.isFinite(p.fade) ? p.fade : 0));
  }
  return 0;
}

function isRectPad(p) {
  return p.shape === 'rect' || (p.shape !== 'circle' && (Number.isFinite(p.hw) || Number.isFinite(p.w)));
}

/** パッドの粗いバウンディング（リング走査前の事前絞り込み用。fade 分だけ広げる）。 */
function padBounds(p) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return null;
  const fade = Number.isFinite(p.fade) ? p.fade : 4.5;
  if (isRectPad(p)) {
    const { hw, hd } = padRectHalf(p);
    return { minX: p.x - hw - fade, maxX: p.x + hw + fade, minZ: p.z - hd - fade, maxZ: p.z + hd + fade };
  }
  const r = padRadius(p) + fade;
  return { minX: p.x - r, maxX: p.x + r, minZ: p.z - r, maxZ: p.z + r };
}

function insidePadFootprint(x, z, p) {
  if (isRectPad(p)) {
    const { hw, hd } = padRectHalf(p);
    return hw > 0 && hd > 0 && Math.abs(x - p.x) < hw && Math.abs(z - p.z) < hd;
  }
  const r = padRadius(p);
  if (!(r > 0)) return false;
  const dx = x - p.x, dz = z - p.z;
  return dx * dx + dz * dz < r * r;
}

function insideAnyBasin(x, z, basins, margin) {
  for (let i = 0; i < basins.length; i++) {
    const b = basins[i];
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.z) || !Number.isFinite(b.rx)) continue;
    const rx = b.rx + margin;
    const rz = (Number.isFinite(b.rz) ? b.rz : b.rx) + margin;
    if (rx <= 0 || rz <= 0) continue;
    const dx = (x - b.x) / rx, dz = (z - b.z) / rz;
    if (dx * dx + dz * dz < 1) return true;
  }
  return false;
}

function biomeIdAt(x, z, terrain, biomeAtFn) {
  let raw;
  try {
    if (typeof biomeAtFn === 'function') raw = biomeAtFn(x, z);
    else if (typeof terrain?.biomeAt === 'function') raw = terrain.biomeAt(x, z);
    else raw = biomeAt(x, z);
  } catch {
    raw = null;
  }
  if (raw && typeof raw === 'object') raw = raw.id;
  return normalizeGrassBiomeId(typeof raw === 'string' ? raw : 'core');
}

function emptyGrassResult(meta) {
  return {
    count: 0,
    xs: new Float32Array(0), ys: new Float32Array(0), zs: new Float32Array(0),
    yaws: new Float32Array(0), scaleX: new Float32Array(0), scaleY: new Float32Array(0),
    scaleZ: new Float32Array(0), colors: new Float32Array(0),
    roadCracks: new Uint8Array(0),
    biomes: [],
    items: [],
    ...meta,
  };
}

/**
 * プレイヤー周囲のワールドグリッドから決定論的に草をサンプリングする（純データ）。
 *
 * @param {object} opts
 * @param {number} [opts.centerX=0] リング中心のワールド X
 * @param {number} [opts.centerZ=0] リング中心のワールド Z
 * @param {number} [opts.radius=44] リング半径 m
 * @param {number} [opts.cellSize=1.65] ワールドグリッド 1 セルの一辺 m
 * @param {number} [opts.maxInstances=2600] 上限株数
 * @param {number} [opts.half] ワールド半幅。これを超えるセルは除外（未指定なら無制限）
 * @param {object} [opts.terrain] heightAt / normalAt / roadDistance / pads を持つ地形
 * @param {object} [opts.pond] 池 {x, z, rx, rz}
 * @param {Array} [opts.lakes] 湖の配列
 * @param {Function} [opts.waterwayTest] (x, z, margin) => boolean
 * @param {Function} [opts.biomeAt] バイオーム判定の差し替え（既定は world_biomes.biomeAt）
 * @param {object} [opts.out] 再利用バッファ {xs, ys, zs, yaws, scaleX, scaleY, scaleZ, colors}
 *        （Float32Array）。渡された配列へ書き込み、count 件ぶんの subarray ビューを返す。
 * @returns {{count:number, xs:Float32Array, ys:Float32Array, zs:Float32Array,
 *            yaws:Float32Array, scaleX:Float32Array, scaleY:Float32Array,
 *            scaleZ:Float32Array, colors:Float32Array, roadCracks:Uint8Array,
 *            biomes:string[], items:Array}}
 *   scaleY がその株の背丈（m）。colors は linear RGB を株ごとに 3 要素で並べる。
 *   items は統合・デバッグ用のスナップショット [{x,y,z,yaw,scaleX,scaleY,scaleZ,color,biome,roadCrack}]。
 */
export function sampleGrassRing(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const centerOpt = o.center && typeof o.center === 'object' ? o.center : null;
  const centerX = finiteOr(o.centerX ?? o.cx ?? centerOpt?.x, 0);
  const centerZ = finiteOr(o.centerZ ?? o.cz ?? centerOpt?.z, 0);
  const radius = finiteOr(o.radius, GRASS_DEFAULT_RADIUS);
  const cellSize = finiteOr(o.cellSize, GRASS_DEFAULT_CELL_SIZE);
  const maxInstancesRaw = finiteOr(o.maxInstances ?? o.max, GRASS_DEFAULT_MAX_INSTANCES);
  const maxInstances = Math.max(0, Math.floor(maxInstancesRaw));
  const half = Number.isFinite(Number(o.half)) && Number(o.half) > 0 ? Number(o.half) : Infinity;
  const terrain = o.terrain && typeof o.terrain === 'object' ? o.terrain : null;
  const meta = { centerX, centerZ, radius, cellSize, maxInstances, half: half === Infinity ? undefined : half };

  if (!(radius > 0) || !(cellSize > 0) || maxInstances === 0) {
    return emptyGrassResult(meta);
  }

  const out = o.out && typeof o.out === 'object' ? o.out : null;
  // 再利用バッファは必須フィールドが揃った TypedArray 群のときだけ使う。
  // 不完全な out は無視して通常確保へ倒れる（部分的に壊れた書き込みをしない）。
  const outUsable = out
    && ['xs', 'ys', 'zs', 'yaws', 'scaleX', 'scaleY', 'scaleZ', 'colors'].every(
      (k) => out[k] && out[k].length >= 1 && typeof out[k].subarray === 'function',
    );
  const effectiveMax = outUsable ? Math.min(maxInstances, out.xs.length) : maxInstances;
  if (effectiveMax <= 0) return emptyGrassResult(meta);

  const hasHeight = typeof terrain?.heightAt === 'function';
  const hasNormal = typeof terrain?.normalAt === 'function';
  const hasRoad = typeof terrain?.roadDistance === 'function';
  const hasWaterway = typeof o.waterwayTest === 'function';

  const padsRaw = [
    ...(Array.isArray(terrain?.pads) ? terrain.pads : []),
    ...(Array.isArray(o.pads) ? o.pads : []),
  ];
  // リング範囲に触れるパッドだけに絞る（パッド総数に依らず走査を安く保つ）。
  const pads = [];
  for (const p of padsRaw) {
    const b = padBounds(p);
    if (!b) continue;
    if (b.maxX < centerX - radius || b.minX > centerX + radius
      || b.maxZ < centerZ - radius || b.minZ > centerZ + radius) continue;
    pads.push(p);
  }

  const basins = [];
  if (o.pond) basins.push(o.pond);
  if (Array.isArray(o.lakes)) for (const l of o.lakes) if (l) basins.push(l);
  else if (o.lakes && typeof o.lakes === 'object') basins.push(o.lakes);

  const minGx = Math.floor((centerX - radius) / cellSize);
  const maxGx = Math.floor((centerX + radius) / cellSize);
  const minGz = Math.floor((centerZ - radius) / cellSize);
  const maxGz = Math.floor((centerZ + radius) / cellSize);
  const radiusSq = radius * radius;

  // 走査中は素の配列へ積み、最後に Float32Array へ変換する（既定パラメータで
  // 2,600 株規模のため、再構築は 2m 移動毎に 1 回だけ。毎フレームではない）。
  const xs = [], ys = [], zs = [], yaws = [];
  const scaleXArr = [], scaleYArr = [], scaleZArr = [], colorArr = [];
  const crackArr = [], biomeArr = [], hexArr = [];
  const useOut = outUsable;
  const put = (i, x, y, z, yaw, sx, sy, sz, r, g, b, crack, biome, hex) => {
    if (useOut && i < effectiveMax) {
      out.xs[i] = x; out.ys[i] = y; out.zs[i] = z; out.yaws[i] = yaw;
      out.scaleX[i] = sx; out.scaleY[i] = sy;
      if (out.scaleZ) out.scaleZ[i] = sz;
      out.colors[i * 3] = r; out.colors[i * 3 + 1] = g; out.colors[i * 3 + 2] = b;
      crackArr.push(crack); biomeArr.push(biome); hexArr.push(hex);
    } else if (useOut) {
      // out バッファ超過分は素配列へ退避し、最後の等間隔間引きで回収する。
      xs.push(x); ys.push(y); zs.push(z); yaws.push(yaw);
      scaleXArr.push(sx); scaleYArr.push(sy); scaleZArr.push(sz);
      colorArr.push(r, g, b);
      crackArr.push(crack); biomeArr.push(biome); hexArr.push(hex);
    } else {
      xs.push(x); ys.push(y); zs.push(z); yaws.push(yaw);
      scaleXArr.push(sx); scaleYArr.push(sy); scaleZArr.push(sz);
      colorArr.push(r, g, b);
      crackArr.push(crack); biomeArr.push(biome); hexArr.push(hex);
    }
  };

  let found = 0;

  for (let gz = minGz; gz <= maxGz; gz++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      // ワールドグリッド基準のジッター。中心座標は種に一切混ぜない。
      const jx = hashGrassCell(gx, gz, 1);
      const jz = hashGrassCell(gx, gz, 2);
      const x = (gx + 0.12 + 0.76 * jx) * cellSize;
      const z = (gz + 0.12 + 0.76 * jz) * cellSize;

      const dx = x - centerX, dz = z - centerZ;
      if (dx * dx + dz * dz > radiusSq) continue;
      if (Math.abs(x) > half || Math.abs(z) > half) continue;

      let inPad = false;
      for (let i = 0; i < pads.length; i++) {
        if (insidePadFootprint(x, z, pads[i])) { inPad = true; break; }
      }
      if (inPad) continue;

      if (basins.length && insideAnyBasin(x, z, basins, GRASS_WATERWAY_MARGIN)) continue;
      if (hasWaterway) {
        let wet = false;
        try { wet = Boolean(o.waterwayTest(x, z, GRASS_WATERWAY_MARGIN)); } catch { wet = false; }
        if (wet) continue;
      }

      let y = 0;
      if (hasHeight) {
        try { y = terrain.heightAt(x, z); } catch { continue; }
        if (!Number.isFinite(y)) continue;
        if (y < WATER_Y + GRASS_WATER_MARGIN) continue; // 水面下を厳格に除外
      }

      // 道路: 中央は除外。路肩 (3.8 <= d < 5.0) だけ割れ目雑草として
      // 確率 15% で低めに生やす（ポストアポカリプスのアスファルト感）。
      let crack = false;
      if (hasRoad) {
        let rd;
        try { rd = terrain.roadDistance(x, z); } catch { rd = Infinity; }
        if (Number.isFinite(rd)) {
          if (rd < GRASS_ROAD_CRACK_MIN) continue;
          if (rd < GRASS_ROAD_CLEAR) {
            if (hashGrassCell(gx, gz, 99) >= GRASS_ROAD_CRACK_CHANCE) continue;
            crack = true;
          }
        }
      }

      const biome = biomeIdAt(x, z, terrain, o.biomeAt);
      const spec = specForBiomeId(biome);
      // 低周波の群生マスク。密生地はほぼ空隙なしで受け、隙間は土が覗く。
      const clump = grassClumpMask(x, z);
      if (!crack && hashGrassCell(gx, gz, 10) >= spec.density * (0.78 + 0.24 * clump)) continue;

      if (hasNormal) {
        let slope;
        try {
          const n = terrain.normalAt(x, z, 0.45);
          slope = typeof n === 'number' ? n : n?.slope;
        } catch { slope = undefined; }
        if (Number.isFinite(slope) && slope > GRASS_MAX_SLOPE) continue;
      }

      // 背丈はスペック範囲を守ったまま、密生地ほど高く・隙間ほど低く寄せる。
      const hHash = hashGrassCell(gx, gz, 3);
      let height = lerp(spec.heightMin, spec.heightMax, clamp(hHash * 0.55 + clump * 0.45, 0, 1));
      if (crack) height *= 0.45 + 0.2 * hashGrassCell(gx, gz, 30);

      const palette = spec.palette;
      const pickIdx = Math.min(palette.length - 1, Math.floor(hashGrassCell(gx, gz, 4) * palette.length));
      const factor = 0.84 + hashGrassCell(gx, gz, 5) * 0.32;
      let col = jitteredColor(palette[pickIdx], factor);
      if (crack) {
        // 割れ目雑草は少し褪せさせる（乾いた土色へ寄せる）。
        const dry = [141, 124, 92];
        const rb = clamp(Math.round(((col.hex >> 16) & 255) * 0.75 + dry[0] * 0.25), 0, 255);
        const gb = clamp(Math.round(((col.hex >> 8) & 255) * 0.75 + dry[1] * 0.25), 0, 255);
        const bb = clamp(Math.round((col.hex & 255) * 0.75 + dry[2] * 0.25), 0, 255);
        col = {
          hex: (rb << 16) | (gb << 8) | bb,
          r: srgbByteToLinear(rb), g: srgbByteToLinear(gb), b: srgbByteToLinear(bb),
        };
      }

      const yaw = hashGrassCell(gx, gz, 6) * TAU;
      // 株の横幅は 1.6〜2.4m 級（カード幅 0.56 × scaleX）。点々ではなく面で埋め、
      // 隣の株と柔らかく重なって「隙間のない群生塊」を作る。
      const sx = 1.52 + hashGrassCell(gx, gz, 7) * 0.86;
      // 密生地ほど株も大きくなり、隣と重なって「草の海」の面を作る。
      const clumpW = 1.0 + clump * 0.14;
      const sz = sx * clumpW * (0.9 + hashGrassCell(gx, gz, 8) * 0.3);

      put(found, x, y, z, yaw, sx, height, sz, col.r, col.g, col.b, crack ? 1 : 0, biome, col.hex);
      found++;
      // 上限超過分も走査は続ける（下の等間隔間引きで空間分布を保つ）。
    }
  }

  const total = useOut ? found : xs.length;
  if (total === 0) {
    return {
      count: 0,
      xs: useOut ? out.xs.subarray(0, 0) : new Float32Array(0),
      ys: useOut ? out.ys.subarray(0, 0) : new Float32Array(0),
      zs: useOut ? out.zs.subarray(0, 0) : new Float32Array(0),
      yaws: useOut ? out.yaws.subarray(0, 0) : new Float32Array(0),
      scaleX: useOut ? out.scaleX.subarray(0, 0) : new Float32Array(0),
      scaleY: useOut ? out.scaleY.subarray(0, 0) : new Float32Array(0),
      scaleZ: useOut ? (out.scaleZ ? out.scaleZ.subarray(0, 0) : new Float32Array(0)) : new Float32Array(0),
      colors: useOut ? out.colors.subarray(0, 0) : new Float32Array(0),
      roadCracks: new Uint8Array(0),
      biomes: [],
      items: [],
      ...meta,
    };
  }

  // 既定パラメータでは上限に届かない（円内セル≒2,207 < 2,600）。
  // 極端なパラメータで超過した場合は等間隔に間引き、北西側へ偏るのを避ける。
  const count = Math.min(total, effectiveMax);
  const stridePick = count < total;
  const pickSrc = (i) => (stridePick ? Math.floor(((i + 0.5) * total) / count) : i);

  let fx, fy, fz, fyaw, fsx, fsy, fsz, fcol;
  if (useOut) {
    if (stridePick) {
      // 前方へ詰め直す。pickSrc(i) >= i かつ単調増加なので、未読のソースを
      // 先に上書きしない。超過分は put() が素配列へ退避済みで、そこから読む。
      const srcAt = (outArr, overArr, s) => (s < effectiveMax ? outArr[s] : overArr[s - effectiveMax]);
      for (let i = 0; i < count; i++) {
        const s = pickSrc(i);
        if (s === i) continue;
        out.xs[i] = srcAt(out.xs, xs, s);
        out.ys[i] = srcAt(out.ys, ys, s);
        out.zs[i] = srcAt(out.zs, zs, s);
        out.yaws[i] = srcAt(out.yaws, yaws, s);
        out.scaleX[i] = srcAt(out.scaleX, scaleXArr, s);
        out.scaleY[i] = srcAt(out.scaleY, scaleYArr, s);
        if (out.scaleZ) out.scaleZ[i] = srcAt(out.scaleZ, scaleZArr, s);
        const so = s < effectiveMax ? s * 3 : (s - effectiveMax) * 3;
        out.colors[i * 3] = s < effectiveMax ? out.colors[so] : colorArr[so];
        out.colors[i * 3 + 1] = s < effectiveMax ? out.colors[so + 1] : colorArr[so + 1];
        out.colors[i * 3 + 2] = s < effectiveMax ? out.colors[so + 2] : colorArr[so + 2];
      }
    }
    fx = out.xs.subarray(0, count);
    fy = out.ys.subarray(0, count);
    fz = out.zs.subarray(0, count);
    fyaw = out.yaws.subarray(0, count);
    fsx = out.scaleX.subarray(0, count);
    fsy = out.scaleY.subarray(0, count);
    fsz = out.scaleZ ? out.scaleZ.subarray(0, count) : new Float32Array(count);
    fcol = out.colors.subarray(0, count * 3);
  } else if (!stridePick) {
    fx = Float32Array.from(xs); fy = Float32Array.from(ys); fz = Float32Array.from(zs);
    fyaw = Float32Array.from(yaws); fsx = Float32Array.from(scaleXArr);
    fsy = Float32Array.from(scaleYArr); fsz = Float32Array.from(scaleZArr);
    fcol = Float32Array.from(colorArr);
  } else {
    fx = new Float32Array(count); fy = new Float32Array(count); fz = new Float32Array(count);
    fyaw = new Float32Array(count); fsx = new Float32Array(count); fsy = new Float32Array(count);
    fsz = new Float32Array(count); fcol = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const s = pickSrc(i);
      fx[i] = xs[s]; fy[i] = ys[s]; fz[i] = zs[s]; fyaw[i] = yaws[s];
      fsx[i] = scaleXArr[s]; fsy[i] = scaleYArr[s]; fsz[i] = scaleZArr[s];
      fcol[i * 3] = colorArr[s * 3]; fcol[i * 3 + 1] = colorArr[s * 3 + 1]; fcol[i * 3 + 2] = colorArr[s * 3 + 2];
    }
  }

  const roadCracks = new Uint8Array(count);
  const biomes = new Array(count);
  const items = new Array(count);
  for (let i = 0; i < count; i++) {
    const s = pickSrc(i);
    roadCracks[i] = crackArr[s] ? 1 : 0;
    biomes[i] = biomeArr[s];
    items[i] = {
      x: fx[i], y: fy[i], z: fz[i],
      yaw: fyaw[i],
      scaleX: fsx[i], scaleY: fsy[i], scaleZ: fsz[i],
      color: hexArr[s],
      r: fcol[i * 3], g: fcol[i * 3 + 1], b: fcol[i * 3 + 2],
      biome: biomeArr[s],
      roadCrack: crackArr[s] ? true : false,
    };
  }

  return {
    count,
    xs: fx, ys: fy, zs: fz, yaws: fyaw,
    scaleX: fsx, scaleY: fsy, scaleZ: fsz,
    colors: fcol,
    roadCracks,
    biomes,
    items,
    ...meta,
  };
}

// ── 描画ジオメトリ: 厚塗り油彩クロスカード（原点接地・高さ 1 単位） ──────

/**
 * 1 株を表す油彩カード束ジオメトリ（3 枚交差・わずかに湾曲したクロスカード）。
 *
 * 1 枚のカードにプロシージャル油彩テクスチャ（`createGrassCardTexture`）で
 * 28〜40 本の繊細な草の葉が描かれているため、ポリゴンは四角い板でも
 * シルエットはテクスチャのアルファが作る。結果として、1 ドローコールのまま
 * 画面上の「草の本数感」が一桁上がり、太い三角ポリゴンの点々から卒業する。
 *
 * - 3 枚 × 7 段 × 2 頂点 = 42 頂点（既存テスト契約: 6 blades x 7 vertices）
 * - 法線は上向き (0,1,0) へ大きくブレンド済み（黒いプラスチック影を消す土台）
 * - 頂点カラーは根元暗め→穂先明るめの AO（テクスチャへ掛けるティント）
 *
 * 高さはちょうど 1.0 単位で、背丈はインスタンスの scaleY が決める。
 */
export const GRASS_CARD_COUNT = 3;
export const GRASS_CARD_ROWS = 7;

export function makeGrassTuftGeometry(T, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const cards = Math.max(1, Math.floor(finiteOr(o.cards, GRASS_CARD_COUNT)));
  const rows = Math.max(2, Math.floor(finiteOr(o.rows, GRASS_CARD_ROWS)));
  // カード幅（無次元）。scaleX と掛け合わさって 1.6〜2.4m の株幅になり、
  // 隣の株と重なって「隙間のない草の海」の面を作る（ポツポツ感の解消）。
  const halfW = finiteOr(o.halfWidth, 0.44);
  const pos = [], nor = [], col = [], uv = [], idx = [];
  // 上向きへ 95% ブレンドした柔らかい法線（残り 5% だけ横へ倒す）。
  const normalOf = (nx, nz) => {
    const len = Math.hypot(nx, nz);
    const sx = len > 1e-6 ? nx / len : 1, sz = len > 1e-6 ? nz / len : 0;
    const upY = 1.0, sideAmp = 0.05;
    const vx = sx * sideAmp, vz = sz * sideAmp;
    const l = Math.hypot(vx, upY, vz);
    return [vx / l, upY / l, vz / l];
  };

  for (let c = 0; c < cards; c++) {
    // 60° ずつ直立交差（watercolor_meadow_sim.html の createUprightClumpGeometry 準拠）。
    const a = (c * Math.PI) / cards;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz, pz = dx;
    // 上部だけわずかに外へ湾曲（地面に寝かせない・星形に開かせない）。
    const bend = 0.14 * (c % 2 === 0 ? 1 : -1);
    const [nx, ny, nz] = normalOf(dx, dz);
    const flipU = c % 2 === 1;
    const base = pos.length / 3;
    // 接地の陰りは最下段だけ（ROOT_GROUNDING 倍）に留め、シェーダーの
    // groundAO と重ねて柔らかい接地感を出す。
    const shades = [0.78, 0.86, 0.92, 0.96, 1.0, 1.0, 1.0];
    const ROOT_GROUNDING = 0.62;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const w = halfW;
      const drift = bend * t * t;
      const cx = dx * drift;
      const cz = dz * drift;
      const flare = 1.0;
      pos.push(
        cx - px * w * flare, t, cz - pz * w * flare,
        cx + px * w * flare, t, cz + pz * w * flare,
      );
      nor.push(nx, ny, nz, nx, ny, nz);
      const sh = r === 0 ? shades[0] * ROOT_GROUNDING : shades[r];
      // 左右でごく僅かに明暗をずらし、平面ののっぺり感を避ける。
      col.push(sh * 0.96, sh * 0.96, sh * 0.96, sh, sh, sh);
      const u0 = flipU ? 0.98 : 0.02;
      const u1 = flipU ? 0.02 : 0.98;
      uv.push(u0, t, u1, t);
    }
    for (let r = 0; r < rows - 1; r++) {
      const v0 = base + r * 2, v1 = v0 + 1, v2 = v0 + 2, v3 = v0 + 3;
      idx.push(v0, v1, v3, v0, v3, v2);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// ── プロシージャル厚塗り油彩テクスチャ（512²・アルファ抜き草束カード） ────
//
// CanvasTexture はブラウザ専用。Node（テスト）では `document` が無いので
// 安全に null を返し、呼び出し側はテクスチャ無しの頂点カラー描画へ倒れる。
// ブラシは「太い芯 → 明るいハイライト → 乾いたドライブラシ」の 3 層で塗り、
// ディスコ・エリジウムの絵本のような、濁った温かい緑を作る。

export const GRASS_CARD_TEX_SIZE = 512;
export const GRASS_CARD_BLADES_MIN = 28;
export const GRASS_CARD_BLADES_MAX = 40;

// Golden Reference（watercolor_meadow_sim.html）準拠の水彩草原パレット：
// 根元: 澄んだ青緑ティール (#4c756c / #567c64) → 中間: 温かな若草 (#8eb359 / #7ba65b)
// → 穂先: 陽だまりの黄緑〜淡黄金 (#d0d972 / #bccf69 / #efe7a1)。
const GRASS_PAINT_ROOT = [[76, 117, 108], [86, 124, 100], [82, 120, 104], [94, 130, 98]];
const GRASS_PAINT_MID = [[142, 179, 89], [123, 166, 91], [154, 186, 96], [136, 174, 92]];
const GRASS_PAINT_TIP = [[246, 242, 176], [208, 217, 114], [188, 207, 105], [239, 231, 161]];
// 可憐な白い野花のアクセント（#fffdf5 / #f7f1d7）。
const GRASS_FLOWER_COLS = [[255, 253, 245], [247, 241, 215], [250, 248, 234]];

function cardRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    s = Math.imul(s, 1274126177) >>> 0;
    return (s >>> 0) / 4294967296;
  };
}

function mixPaint(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function paintColor(c, alpha) {
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

/** 草束カード 1 枚を油彩で塗る（28〜40 本のしなやかな葉）。 */
export function paintGrassCard(canvas) {
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (!ctx) return null;
  const size = canvas.width || GRASS_CARD_TEX_SIZE;
  const rng = cardRng(0x51ed2a3b);
  const rnd = (lo, hi) => lo + (hi - lo) * rng();
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

  ctx.clearRect(0, 0, size, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const totalBlades = GRASS_CARD_BLADES_MIN
    + Math.floor(rng() * (GRASS_CARD_BLADES_MAX - GRASS_CARD_BLADES_MIN + 1));

  // 奥 → 手前に 3 パス。ミップマップ下でも alphaTest で消えない太さ（14〜26px→先端4〜7px）の
  // 豊かな水彩ガッシュ筆致で、根元から穂先へ抜ける草束を描く（水平帯の塗りつぶしは禁止）。
  const passes = [
    { share: 0.36, width: [13.0, 19.0], length: [0.46, 0.78], shade: 0.90, alpha: 1.0, hi: 0.40 },
    { share: 0.30, width: [16.0, 23.0], length: [0.62, 0.90], shade: 1.00, alpha: 1.0, hi: 0.48 },
    { share: 0.34, width: [18.0, 26.0], length: [0.76, 1.00], shade: 1.08, alpha: 1.0, hi: 0.56 },
  ];

  let painted = 0;
  for (let p = 0; p < passes.length; p++) {
    const pass = passes[p];
    const count = p === passes.length - 1 ? totalBlades - painted : Math.round(totalBlades * pass.share);
    painted += count;
    for (let i = 0; i < count; i++) {
      const rootX = size * rnd(0.04, 0.96);
      const len = rnd(pass.length[0], pass.length[1]);
      const tipY = size * (1 - len);
      const sway = (rng() * 2 - 1) * size * rnd(0.02, 0.16) * (pass.length[1] - len + 0.5);
      const tipX = clamp(rootX + sway, size * 0.01, size * 0.99);
      const ctrlX = rootX + sway * rnd(0.15, 0.5);
      const ctrlY = (size + tipY) * 0.5;
      const w0 = rnd(pass.width[0], pass.width[1]);
      const w1 = w0 * rnd(0.22, 0.36);
      const rootCol = pick(GRASS_PAINT_ROOT);
      const midCol = mixPaint(pick(GRASS_PAINT_MID), rootCol, rnd(0, 0.35));
      const tipCol = mixPaint(pick(GRASS_PAINT_TIP), midCol, rnd(0, 0.3));
      const shade = pass.shade * rnd(0.86, 1.06);
      const bez = (t) => {
        const mt = 1 - t;
        return [
          mt * mt * rootX + 2 * mt * t * ctrlX + t * t * tipX,
          mt * mt * size + 2 * mt * t * ctrlY + t * t * tipY,
        ];
      };
      const segs = 16;
      let prev = bez(0);
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const cur = bez(t);
        const w = w0 + (w1 - w0) * Math.pow(t, 0.75);
        const base = t < 0.45
          ? mixPaint(rootCol, midCol, t / 0.45)
          : mixPaint(midCol, tipCol, (t - 0.45) / 0.55);
        const colr = [
          clamp(Math.round(base[0] * shade), 0, 255),
          clamp(Math.round(base[1] * shade), 0, 255),
          clamp(Math.round(base[2] * shade), 0, 255),
        ];
        // 芯の筆致（厚塗りの本体）。
        ctx.strokeStyle = paintColor(colr, pass.alpha);
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(prev[0], prev[1]);
        ctx.lineTo(cur[0], cur[1]);
        ctx.stroke();
        // 硬い光のハイライト（筆の峰が光を受けた部分）。
        if (t > 0.2 && w > 2.2) {
          const hl = [
            clamp(Math.round(colr[0] * 1.22 + 16), 0, 255),
            clamp(Math.round(colr[1] * 1.2 + 14), 0, 255),
            clamp(Math.round(colr[2] * 1.16 + 10), 0, 255),
          ];
          ctx.strokeStyle = paintColor(hl, pass.hi);
          ctx.lineWidth = Math.max(1, w * 0.34);
          ctx.beginPath();
          ctx.moveTo(prev[0] - w * 0.26, prev[1] - w * 0.2);
          ctx.lineTo(cur[0] - w * 0.26, cur[1] - w * 0.2);
          ctx.stroke();
        }
        prev = cur;
      }
      // 乾いた穂先（ドライブラシ）: 短い途切れ筆致を数本。
      if (rng() < 0.45) {
        const t0 = rnd(0.6, 0.86);
        const a = bez(t0), b = bez(Math.min(1, t0 + rnd(0.06, 0.14)));
        ctx.strokeStyle = paintColor(mixPaint(tipCol, [252, 240, 206], rnd(0.1, 0.5)), rnd(0.62, 0.9));
        ctx.lineWidth = Math.max(0.8, w1 * rnd(0.5, 1.2));
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      // 種穂の粒（油彩の点描）。
      if (p === 2 && rng() < 0.22) {
        const tip = bez(1);
        ctx.fillStyle = paintColor(mixPaint(tipCol, [246, 232, 190], 0.4), rnd(0.7, 0.95));
        for (let d = 0; d < 3; d++) {
          ctx.beginPath();
          ctx.ellipse(
            tip[0] + rnd(-3.5, 3.5), tip[1] + rnd(-7, 3),
            rnd(1.1, 2.4), rnd(1.8, 3.4), rnd(-0.6, 0.6), 0, Math.PI * 2,
          );
          ctx.fill();
        }
      }
    }
  }
  // ── ごく控えめな白い野花・綿毛のアクセント ─────────────────────────
  // 水彩ガッシュの点景として、カードの 4〜7 箇所に小さな白い花を点す
  // （株全体でチラチラ光る程度。遠景では「日差しの粒」に見える）。
  const flowerCount = 4 + Math.floor(rng() * 4);
  for (let f = 0; f < flowerCount; f++) {
    const fx = size * rnd(0.08, 0.92);
    const fy = size * rnd(0.18, 0.72);
    const petalCol = pick(GRASS_FLOWER_COLS);
    const petalR = rnd(1.6, 3.4);
    // 柔らかな輪郭の花弁（半透明の白を数枚重ねる）。
    for (let p = 0; p < 4; p++) {
      const ang = rng() * TAU;
      const dist = petalR * rnd(0.4, 0.9);
      ctx.fillStyle = paintColor(petalCol, rnd(0.38, 0.68));
      ctx.beginPath();
      ctx.ellipse(
        fx + Math.cos(ang) * dist, fy + Math.sin(ang) * dist,
        petalR * rnd(0.5, 0.9), petalR * rnd(0.35, 0.7), ang, 0, TAU,
      );
      ctx.fill();
    }
    // 中心の淡い黄金の蕊。
    ctx.fillStyle = paintColor(mixPaint(petalCol, [216, 198, 132], 0.5), rnd(0.3, 0.55));
    ctx.beginPath();
    ctx.arc(fx, fy, petalR * rnd(0.22, 0.42), 0, TAU);
    ctx.fill();
  }
  // ごくたまに綿毛（タンポポの冠毛）を細い放射線で 1 つだけ。
  if (rng() < 0.35) {
    const fx = size * rnd(0.18, 0.82);
    const fy = size * rnd(0.16, 0.42);
    const fluffCol = pick(GRASS_FLOWER_COLS);
    const spokes = 7 + Math.floor(rng() * 5);
    const flen = rnd(4, 9);
    for (let s = 0; s < spokes; s++) {
      const ang = rng() * TAU;
      ctx.strokeStyle = paintColor(fluffCol, rnd(0.24, 0.44));
      ctx.lineWidth = rnd(0.6, 1.3);
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(ang) * flen, fy + Math.sin(ang) * flen);
      ctx.stroke();
    }
  }

  return { blades: totalBlades };
}

/** 透過ピクセルへ近傍の不透明色を拡張し、ミップマップ時の白フチ・黒ハローを消す。 */
function applyColorBleed(canvas, passes = 10) {
  const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx || typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') return;
  const w = canvas.width | 0, h = canvas.height | 0;
  if (w < 3 || h < 3) return;
  let img;
  try { img = ctx.getImageData(0, 0, w, h); } catch { return; }
  const data = img.data;
  const n = w * h;
  const alphaCopy = new Uint8ClampedArray(n);
  const valid = new Uint8Array(n);
  const tempR = new Uint8ClampedArray(n);
  const tempG = new Uint8ClampedArray(n);
  const tempB = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    tempR[i] = data[i * 4];
    tempG[i] = data[i * 4 + 1];
    tempB[i] = data[i * 4 + 2];
    alphaCopy[i] = data[i * 4 + 3];
    if (alphaCopy[i] > 16) valid[i] = 1;
  }
  const nextValid = new Uint8Array(valid);
  const offsets = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (valid[idx]) continue;
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let k = 0; k < 8; k++) {
          const nb = idx + offsets[k];
          if (valid[nb]) { sr += tempR[nb]; sg += tempG[nb]; sb += tempB[nb]; cnt++; }
        }
        if (cnt > 0) {
          tempR[idx] = (sr / cnt) | 0;
          tempG[idx] = (sg / cnt) | 0;
          tempB[idx] = (sb / cnt) | 0;
          nextValid[idx] = 1;
        }
      }
    }
    valid.set(nextValid);
  }
  for (let i = 0; i < n; i++) {
    data[i * 4] = tempR[i];
    data[i * 4 + 1] = tempG[i];
    data[i * 4 + 2] = tempB[i];
    data[i * 4 + 3] = alphaCopy[i];
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * 512×512 のアルファ抜き水彩草束テクスチャを作る（カラーブリード付き）。
 * `document`（または canvas / CanvasTexture）が無い環境では安全に null。
 */
export function createGrassCardTexture(T, size = GRASS_CARD_TEX_SIZE) {
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  if (!T || typeof T.CanvasTexture !== 'function') return null;
  let canvas;
  try {
    canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
  } catch {
    return null;
  }
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) return null;
  paintGrassCard(canvas);
  applyColorBleed(canvas, 10);

  const tex = new T.CanvasTexture(canvas);
  tex.name = 'oil-paint grass card';
  if (typeof T.SRGBColorSpace !== 'undefined') tex.colorSpace = T.SRGBColorSpace;
  else if (typeof T.sRGBEncoding !== 'undefined') tex.encoding = T.sRGBEncoding;
  tex.anisotropy = 4;
  if (T.LinearMipmapLinearFilter !== undefined) tex.minFilter = T.LinearMipmapLinearFilter;
  if (T.LinearFilter !== undefined) tex.magFilter = T.LinearFilter;
  if (T.ClampToEdgeWrapping !== undefined) {
    tex.wrapS = T.ClampToEdgeWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
  }
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ── 1 ドローコール描画 ────────────────────────────────────────────────

function readXZ(p) {
  if (!p || typeof p !== 'object') return null;
  const x = Number.isFinite(p.x) ? p.x : (Number.isFinite(p[0]) ? p[0] : NaN);
  const z = Number.isFinite(p.z) ? p.z : (Number.isFinite(p[1]) ? p[1] : NaN);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x, z, y: Number.isFinite(p.y) ? p.y : (Number.isFinite(p[1]) && p.length > 2 ? p[1] : 0) };
}

/**
 * 草カーペットを InstancedMesh 1 本で描画する。
 *
 * @param {object} T Three.js 名前空間。無い／壊れていても安全に no-op を返す。
 * @param {object} parent 追加先（Group / Scene）。null でも安全。
 * @param {object} opts {half, terrain, pond, lakes, waterwayTest, radius,
 *        cellSize, maxInstances, centerX, centerZ}（すべて省略可）
 * @returns {{root:object|null, mesh:object|null, meshes:Array, counts:object,
 *            count:number, uniforms:object|null, stats:object,
 *            update:Function, dispose:Function}}
 *   update(dt, clock, playerPos): uTime / uPlayerPos は毎回更新するが、
 *   インスタンス行列の再構築は初回と前回構築位置から 2.0m 以上移動した時だけ。
 */
export function createGrassCarpet(T, parent, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const stats = { rebuilds: 0, samples: 0, lastCount: 0 };

  if (!T || typeof T.InstancedMesh !== 'function' || typeof T.BufferGeometry !== 'function'
    || typeof T.MeshStandardMaterial !== 'function' || typeof T.Group !== 'function'
    || typeof T.Vector3 !== 'function' || typeof T.Float32BufferAttribute !== 'function') {
    return {
      root: null, mesh: null, meshes: [],
      counts: { total: 0, count: 0 }, count: 0,
      uniforms: null, stats,
      update() {}, dispose() {},
    };
  }

  const radius = (() => {
    const r = finiteOr(o.radius, GRASS_DEFAULT_RADIUS);
    return r > 0 ? r : GRASS_DEFAULT_RADIUS;
  })();
  const cellSize = (() => {
    const c = finiteOr(o.cellSize, GRASS_DEFAULT_CELL_SIZE);
    return c > 0 ? c : GRASS_DEFAULT_CELL_SIZE;
  })();
  const maxInstances = Math.max(0, Math.floor(finiteOr(o.maxInstances ?? o.max, GRASS_DEFAULT_MAX_INSTANCES)));
  const capacity = Math.max(1, maxInstances);

  const root = new T.Group();
  root.name = 'Boundary City grass carpet';
  if (parent && typeof parent.add === 'function') parent.add(root);

  const uniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new T.Vector3(0, 0, 0) },
    uRingCenter: { value: new T.Vector3(0, 0, 0) },
    uRingRadius: { value: radius },
    // 昼夜（clock.night）。昼のアンリット底上げを夜だけ静かに落とす。
    uNight: { value: 0 },
  };

  const geometry = makeGrassTuftGeometry(T);
  // Golden Reference 準拠の 512² 水彩草束カード（カラーブリード済み・白フチゼロ）。
  // 足元草は緑〜黄緑の草タフト＋小さな野花に特化し、ススキ穂は背高 stealth_grass へ分離する。
  const cardTexture = createGrassCardTexture(T);
  const loadedCardTexture = null;
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    side: T.DoubleSide,
    envMapIntensity: 0.4,
    // アルファ抜き（アルファテスト）。transparent:false なので深度ソート破綻ゼロ。
    ...(cardTexture ? {
      map: cardTexture,
      alphaTest: 0.42,
      transparent: false,
      depthWrite: true,
    } : {}),
  });
  applyHeightFog(material);

  // 草専用シェーダーフックを applyHeightFog の外側に巻く。
  // project_vertex を差し替え、インスタンス適用後のモデル空間で
  // 「外周フェード → 風の波 → 足元かき分け」を world 座標基準で加える。
  // （メッシュ自体は原点固定で、ワールド座標はインスタンス行列が持つ。）
  const prevCompile = material.onBeforeCompile;
  const prevKey = typeof material.customProgramCacheKey === 'function'
    ? material.customProgramCacheKey()
    : '';
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(material, shader, renderer);
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
    shader.uniforms.uRingCenter = uniforms.uRingCenter;
    shader.uniforms.uRingRadius = uniforms.uRingRadius;
    shader.uniforms.uNight = uniforms.uNight;
    shader.vertexShader = [
      'uniform float uTime;',
      'uniform vec3 uPlayerPos;',
      'uniform vec3 uRingCenter;',
      'uniform float uRingRadius;',
      'uniform float uNight;',
      'varying float vGrassTip;',
      'varying float vGrassWave;',
      'varying float vGrassNight;',
      '',
    ].join('\n') + shader.vertexShader.replace('#include <project_vertex>', `
vec4 mvPosition = vec4( transformed, 1.0 );
float grassH = clamp( position.y, 0.0, 1.2 );
vGrassTip = clamp( position.y, 0.0, 1.0 );
vGrassNight = uNight;
float grassBendW = grassH * grassH;
vec3 instPosW = vec3( 0.0 );
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
instPosW = vec3( instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2] );
#endif
{
  float ringFade = 1.0 - smoothstep( uRingRadius * 0.78, uRingRadius, length( instPosW.xz - uRingCenter.xz ) );
  mvPosition.xyz = instPosW + ( mvPosition.xyz - instPosW ) * ringFade;
  // ── 風の波（ウェーブ）: 草原を駆け抜ける広い2層うねり ─────────────
  // 単なる左右揺れではなく、ワールド空間の低周波ノイズで「傾きの帯」を
  // 走らせ、波の背では葉先が薄黄緑に明るく光る（vGrassWave で明暗波）。
  float wavePhase1 = instPosW.x * 0.11 + instPosW.z * 0.08 - uTime * 1.45;
  float wavePhase2 = instPosW.x * 0.047 - instPosW.z * 0.091 - uTime * 0.83;
  float waveCrest = sin( wavePhase1 ) * 0.64 + sin( wavePhase2 * 1.0 + 1.7 ) * 0.36;
  // 波の背（crest>0）では強く前傾し、谷では戻る。葉先ほど大きくしなる。
  float tempts = ( 0.34 + 0.66 * smoothstep( -0.4, 0.9, waveCrest ) );
  vec2 windDir = normalize( vec2( 0.86, 0.51 ) );
  mvPosition.xz += windDir * ( waveCrest * 0.095 * tempts * grassBendW * ringFade );
  // 細かなフラッター（葉先の生きた揺れ）。波と同じ位相に乗せる。
  float flutter = sin( uTime * 3.3 + wavePhase1 * 2.4 + instPosW.z * 0.9 ) * 0.020 * grassBendW;
  mvPosition.xz += vec2( -windDir.y, windDir.x ) * flutter * ringFade;
  mvPosition.y -= ( abs( waveCrest ) * 0.022 + abs( flutter ) * 0.35 ) * grassBendW * ringFade;
  // 波の背の強さを 0..1 でフラグメントへ（葉先の明暗波）。
  vGrassWave = clamp( waveCrest * 0.5 + 0.5, 0.0, 1.0 ) * smoothstep( 0.35, 1.0, grassH );
  // プレイヤーが草をかき分ける（足元ほど大きく外側へ）。
  vec2 toBlade = instPosW.xz - uPlayerPos.xz;
  float pDist = length( toBlade );
  float pT = 1.0 - smoothstep( 0.25, 1.15, pDist );
  pT *= pT;
  vec2 pushDir = pDist > 0.001 ? toBlade / pDist : vec2( 1.0, 0.0 );
  float pushAmt = grassBendW * pT * ringFade;
  mvPosition.xz += pushDir * ( pushAmt * 0.38 );
  mvPosition.y -= pushAmt * 0.16;
}
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`);

    // ── 法線: 面法線を上向き (0,1,0) へ 85% ブレンド。
    // カードが真横を向いたまま影を落とすと「黒いプラスチック」に見えるため、
    // 受ける光を地面並みに柔らかくする（逆光透過・寒色影の土台）。
    shader.vertexShader = shader.vertexShader.replace('#include <defaultnormal_vertex>', `
#include <defaultnormal_vertex>
{
  vec3 upN = vec3( 0.0, 1.0, 0.0 );
  #ifdef USE_INSTANCING
  {
    vec3 iy = vec3( instanceMatrix[1][0], instanceMatrix[1][1], instanceMatrix[1][2] );
    float il = length( iy );
    if ( il > 0.0001 ) upN = iy / il;
  }
  #endif
  vec3 baseN = normalize( ( modelMatrix * vec4( transformedNormal, 0.0 ) ).xyz );
  transformedNormal = normalize( mix( upN, baseN, 0.05 ) );
}`);

    // ── フラグメント: 水彩ガッシュの逆光透過・波の背の葉先発光・寒色の接地AO。
    shader.fragmentShader = 'uniform float uNight;\nvarying float vGrassTip;\nvarying float vGrassWave;\nvarying float vGrassNight;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
{
  float night = clamp( vGrassNight, 0.0, 1.0 );
  float tipMask = smoothstep( 0.24, 1.0, vGrassTip );
  vec3 viewDirW = normalize( vViewPosition );
  vec3 sunDirW = normalize( vec3( 0.42, 0.66, 0.62 ) );
  vec3 nrmW = normalize( ( viewMatrix * vec4( normalize( normal ), 0.0 ) ).xyz );
  // ── 昼の水彩発光ベース（アンリット寄りの底上げ）────────────────────
  // どの角度・どの影側から見ても草が黒い塊にならないよう、拡散色そのものを
  // 明るい水彩の絵具として下支えする。夜は uNight で静かに落とす。
  float dayLift = 0.46 * ( 1.0 - night * 0.88 );
  outgoingLight = max( outgoingLight, diffuseColor.rgb * dayLift );
  // 逆光: 穂先ほど太陽を強く柔らかく透かす（若草〜薄黄金のサブサーフェス）。
  float backLit = pow( max( dot( viewDirW, sunDirW ) * 0.5 + 0.5, 0.0 ), 2.0 );
  float rim = pow( 1.0 - abs( dot( nrmW, viewDirW ) ), 2.0 );
  vec3 warmTransmit = vec3( 0.94, 1.00, 0.66 );
  outgoingLight += warmTransmit * ( backLit * tipMask * 0.42 + rim * tipMask * 0.16 ) * diffuseColor.rgb;
  // 風の波の背: 葉先が薄黄緑に明るく光る（明暗変化を走らせる）。
  vec3 waveLit = vec3( 0.88, 1.00, 0.62 );
  outgoingLight += waveLit * vGrassWave * tipMask * 0.26 * diffuseColor.rgb;
  // 影側は真っ黒にせず、水彩の澄んだ青紫寄りへ乗算シフト（夜間発光しない乗算AO）。
  float litAmount = clamp( dot( nrmW, sunDirW ) * 0.5 + 0.62, 0.0, 1.0 );
  outgoingLight *= mix( vec3( 0.82, 0.89, 1.0 ), vec3( 1.0 ), 0.62 + 0.38 * litAmount );
  // 根元は地面の青紫影へごく柔らかく乗算接地AO（上へ滑らかに抜ける）。
  float groundAO = smoothstep( 0.0, 0.26, vGrassTip );
  outgoingLight *= mix( vec3( 0.66, 0.74, 0.86 ), vec3( 1.0 ), groundAO );
}
#include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => `${prevKey}:grass-carpet-v4-bright`;
  material.needsUpdate = true;

  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.name = 'Boundary City grass carpet tufts';
  mesh.frustumCulled = false;
  if (mesh.instanceMatrix && typeof mesh.instanceMatrix.setUsage === 'function' && T.DynamicDrawUsage !== undefined) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  mesh.count = 0;
  root.add(mesh);

  const tmp = typeof T.Object3D === 'function' ? new T.Object3D() : null;
  const tmpColor = typeof T.Color === 'function' ? new T.Color() : null;

  const centerOpt = o.center && typeof o.center === 'object' ? o.center : null;
  let lastBuildX = finiteOr(o.centerX ?? o.cx ?? centerOpt?.x, 0);
  let lastBuildZ = finiteOr(o.centerZ ?? o.cz ?? centerOpt?.z, 0);
  let elapsed = finiteOr(o.initialTime ?? o.time, 0);
  let alive = true;

  const api = {
    root,
    mesh,
    meshes: [mesh],
    counts: { total: 0, count: 0 },
    count: 0,
    uniforms,
    stats,
    update,
    dispose,
  };

  function rebuild(cx, cz) {
    const sample = sampleGrassRing({
      centerX: cx,
      centerZ: cz,
      radius,
      cellSize,
      maxInstances,
      half: o.half,
      terrain: o.terrain,
      pond: o.pond,
      lakes: o.lakes,
      waterwayTest: o.waterwayTest,
      biomeAt: o.biomeAt,
      pads: o.pads,
    });
    stats.rebuilds++;
    stats.samples++;
    stats.lastCount = sample.count;
    api.count = sample.count;
    api.counts.total = sample.count;
    api.counts.count = sample.count;
    lastBuildX = cx;
    lastBuildZ = cz;
    if (uniforms.uRingCenter.value && typeof uniforms.uRingCenter.value.set === 'function') {
      uniforms.uRingCenter.value.set(cx, 0, cz);
    }

    const n = Math.min(sample.count, capacity);
    for (let i = 0; i < n; i++) {
      if (tmp) {
        tmp.position.set(sample.xs[i], sample.ys[i] - 0.02, sample.zs[i]);
        tmp.rotation.set(0, sample.yaws[i], 0);
        tmp.scale.set(sample.scaleX[i], sample.scaleY[i], sample.scaleZ[i]);
        tmp.updateMatrix();
        mesh.setMatrixAt(i, tmp.matrix);
      }
      if (tmpColor && typeof mesh.setColorAt === 'function') {
        // 暗い緑をそのまま掛けず、明度を保ったティントにする（0.68 + 0.32 * linear）。
        tmpColor.setRGB(
          Math.min(1, 0.68 + 0.32 * sample.colors[i * 3]),
          Math.min(1, 0.68 + 0.32 * sample.colors[i * 3 + 1]),
          Math.min(1, 0.68 + 0.32 * sample.colors[i * 3 + 2]),
        );
        mesh.setColorAt(i, tmpColor);
      }
    }
    mesh.count = n;
    if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return sample.count;
  }

  function update(dt = 0, clock = null, playerPos = null) {
    if (!alive) return;
    // 呼び出し形の揺れに耐える: update(playerPos) / update(dt, playerPos) も受ける。
    let posArg = playerPos;
    let clockArg = clock;
    let dtArg = dt;
    if (posArg == null && clockArg && typeof clockArg === 'object' && readXZ(clockArg)) {
      posArg = clockArg;
      clockArg = null;
    }
    if (posArg == null && dtArg && typeof dtArg === 'object') {
      const p = readXZ(dtArg);
      if (p) { posArg = dtArg; dtArg = 0; clockArg = null; }
    }

    const step = Number.isFinite(Number(dtArg)) && Number(dtArg) > 0 ? Number(dtArg) : 0;
    elapsed += step;
    // 昼夜のアンリット底上げ量（昼 0 → 夜 1）。不明なら直前値を保持する。
    if (clockArg && typeof clockArg === 'object' && Number.isFinite(clockArg.night)) {
      uniforms.uNight.value = Math.min(1, Math.max(0, clockArg.night));
    }
    if (typeof clockArg === 'number' && Number.isFinite(clockArg)) elapsed = clockArg;
    else if (clockArg && Number.isFinite(clockArg.elapsedTime)) elapsed = clockArg.elapsedTime;
    else if (clockArg && Number.isFinite(clockArg.time)) elapsed = clockArg.time;
    uniforms.uTime.value = elapsed;

    const pos = readXZ(posArg);
    const px = pos ? pos.x : lastBuildX;
    const pz = pos ? pos.z : lastBuildZ;
    const py = pos ? pos.y : 0;
    if (uniforms.uPlayerPos.value && typeof uniforms.uPlayerPos.value.set === 'function') {
      uniforms.uPlayerPos.value.set(px, py, pz);
    }

    // 行列の再構築は 2.0m 以上の移動時だけ（立ち止まり中は CPU 0）。
    const dx = px - lastBuildX, dz = pz - lastBuildZ;
    if (dx * dx + dz * dz >= GRASS_REBUILD_DISTANCE * GRASS_REBUILD_DISTANCE) {
      rebuild(px, pz);
    }
  }

  function dispose() {
    if (!alive) return;
    alive = false;
    try {
      if (root && typeof root.removeFromParent === 'function') root.removeFromParent();
      else if (parent && typeof parent.remove === 'function') parent.remove(root);
    } catch { /* 安全に破棄を続ける */ }
    try { if (typeof mesh.dispose === 'function') mesh.dispose(); } catch { /* noop */ }
    try { if (typeof geometry.dispose === 'function') geometry.dispose(); } catch { /* noop */ }
    try { if (typeof material.dispose === 'function') material.dispose(); } catch { /* noop */ }
    try { if (cardTexture && typeof cardTexture.dispose === 'function') cardTexture.dispose(); } catch { /* noop */ }
    try { if (loadedCardTexture && typeof loadedCardTexture.dispose === 'function') loadedCardTexture.dispose(); } catch { /* noop */ }
  }

  // 初回構築（中心は opts.centerX/Z、既定で原点）。
  rebuild(lastBuildX, lastBuildZ);
  if (uniforms.uPlayerPos.value && typeof uniforms.uPlayerPos.value.set === 'function') {
    uniforms.uPlayerPos.value.set(lastBuildX, 0, lastBuildZ);
  }

  return api;
}
