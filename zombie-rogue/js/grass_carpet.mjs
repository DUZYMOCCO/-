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
import { applyHeightFog } from './render_profile.mjs?v=41';

const TAU = Math.PI * 2;

export const GRASS_DEFAULT_RADIUS = 44;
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

const CORE_SPEC = Object.freeze({
  id: 'core',
  density: 0.65,
  heightMin: 0.26,
  heightMax: 0.58,
  palette: Object.freeze([0x4d6633, 0x5f7a3c, 0x8a8f52, 0x9c9a5c]),
});

export const GRASS_BIOME_SPECS = Object.freeze({
  core: CORE_SPEC,
  town: CORE_SPEC,
  forest: Object.freeze({
    id: 'forest',
    density: 0.92,
    heightMin: 0.38,
    heightMax: 0.78,
    palette: Object.freeze([0x2e4d26, 0x3f6130, 0x5c8438, 0x7aa84a]),
  }),
  wetlands: Object.freeze({
    id: 'wetlands',
    density: 0.88,
    heightMin: 0.45,
    heightMax: 0.88,
    palette: Object.freeze([0x556636, 0x6b7d3c, 0x7d9450, 0x8fa05e]),
  }),
  wasteland: Object.freeze({
    id: 'wasteland',
    density: 0.72,
    heightMin: 0.28,
    heightMax: 0.62,
    palette: Object.freeze([0xa37f3e, 0xbfa05e, 0x8a8f66, 0x9a7a48]),
  }),
  highway: Object.freeze({
    id: 'highway',
    density: 0.68,
    heightMin: 0.3,
    heightMax: 0.68,
    palette: Object.freeze([0x5c6b3d, 0x6e7d46, 0xa99a68, 0x8f955e]),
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
      if (!crack && hashGrassCell(gx, gz, 10) >= spec.density) continue;

      if (hasNormal) {
        let slope;
        try {
          const n = terrain.normalAt(x, z, 0.45);
          slope = typeof n === 'number' ? n : n?.slope;
        } catch { slope = undefined; }
        if (Number.isFinite(slope) && slope > GRASS_MAX_SLOPE) continue;
      }

      const hHash = hashGrassCell(gx, gz, 3);
      let height = lerp(spec.heightMin, spec.heightMax, hHash);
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
      const sx = 0.85 + hashGrassCell(gx, gz, 7) * 0.4;
      const sz = sx * (0.9 + hashGrassCell(gx, gz, 8) * 0.3);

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

// ── 描画ジオメトリ: 立体マルチブレード草束（原点接地・高さ 1 単位） ──

/**
 * 1 株を表す草束ジオメトリを作る（湾曲・先細りブレード 6 枚、
 * 根元暗め→穂先明るめの頂点カラー AO 付き）。
 * 高さはちょうど 1.0 単位で、背丈はインスタンスの scaleY が決める。
 */
export function makeGrassTuftGeometry(T) {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  const blades = 6;
  const shades = [0.36, 0.68, 0.88, 1.0];
  for (let i = 0; i < blades; i++) {
    const a = (i * TAU) / blades + (i % 2) * 0.35 + Math.sin(i * 12.9898) * 0.18;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz, pz = dx;
    const bh = 0.8 + ((i * 37) % 5) * 0.05; // 0.80 .. 1.00
    const halfW = 0.075 + (i % 3) * 0.015;
    const bendK = 0.85 + (i % 4) * 0.1;
    const baseOff = 0.04;
    const nLen = Math.hypot(px, 0.35, pz);
    const nx = px / nLen, ny = 0.35 / nLen, nz = pz / nLen;
    const base = pos.length / 3;
    const rows = [
      { y: 0, bend: 0.02 * bendK, w: halfW, shade: shades[0] },
      { y: bh * 0.5, bend: 0.1 * bendK, w: halfW * 0.62, shade: shades[1] },
      { y: bh * 0.85, bend: 0.2 * bendK, w: halfW * 0.3, shade: shades[2] },
    ];
    for (const row of rows) {
      const cxp = dx * (baseOff + row.bend), czp = dz * (baseOff + row.bend);
      pos.push(
        cxp - px * row.w, row.y, czp - pz * row.w,
        cxp + px * row.w, row.y, czp + pz * row.w,
      );
      nor.push(nx, ny, nz, nx, ny, nz);
      col.push(row.shade, row.shade, row.shade, row.shade, row.shade, row.shade);
      uv.push(0, row.y, 1, row.y);
    }
    const tipBend = 0.3 * bendK;
    pos.push(dx * (baseOff + tipBend), bh, dz * (baseOff + tipBend));
    nor.push(nx, ny, nz);
    col.push(shades[3], shades[3], shades[3]);
    uv.push(0.5, bh);
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
    idx.push(base + 2, base + 3, base + 5, base + 2, base + 5, base + 4);
    idx.push(base + 4, base + 5, base + 6);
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
  };

  const geometry = makeGrassTuftGeometry(T);
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    side: T.DoubleSide,
    envMapIntensity: 0.4,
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
    shader.vertexShader = [
      'uniform float uTime;',
      'uniform vec3 uPlayerPos;',
      'uniform vec3 uRingCenter;',
      'uniform float uRingRadius;',
      '',
    ].join('\n') + shader.vertexShader.replace('#include <project_vertex>', `
vec4 mvPosition = vec4( transformed, 1.0 );
float grassH = clamp( position.y, 0.0, 1.2 );
float grassBendW = grassH * grassH;
vec3 instPosW = vec3( 0.0 );
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
instPosW = vec3( instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2] );
#endif
{
  float ringFade = 1.0 - smoothstep( uRingRadius * 0.78, uRingRadius, length( instPosW.xz - uRingCenter.xz ) );
  mvPosition.xyz = instPosW + ( mvPosition.xyz - instPosW ) * ringFade;
  float wavePhase = instPosW.x * 0.45 + instPosW.z * 0.35;
  float gust = 0.55 + 0.45 * sin( uTime * 0.6 + instPosW.x * 0.06 - instPosW.z * 0.04 );
  float sway = sin( uTime * 1.7 + wavePhase ) + 0.5 * sin( uTime * 2.9 + wavePhase * 1.7 + instPosW.z * 0.8 );
  vec2 windPush = vec2( 0.89, 0.40 ) * ( sway * 0.045 * gust * grassBendW * ringFade );
  mvPosition.xz += windPush;
  mvPosition.y -= abs( sway ) * 0.012 * gust * grassBendW * ringFade;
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
  };
  material.customProgramCacheKey = () => `${prevKey}:grass-carpet-v1`;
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
        tmpColor.setRGB(sample.colors[i * 3], sample.colors[i * 3 + 1], sample.colors[i * 3 + 2]);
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
  }

  // 初回構築（中心は opts.centerX/Z、既定で原点）。
  rebuild(lastBuildX, lastBuildZ);
  if (uniforms.uPlayerPos.value && typeof uniforms.uPlayerPos.value.set === 'function') {
    uniforms.uPlayerPos.value.set(lastBuildX, 0, lastBuildZ);
  }

  return api;
}
