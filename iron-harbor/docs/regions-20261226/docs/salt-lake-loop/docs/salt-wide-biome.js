// 非公開・ローカルオプトイン試作「流星の塩湖：4500m四方のバイオーム」。
// 既存の塩湖子シーン（salt-meteor-lookout）は、地上の短い支道入口から
// 「?salt-wide=1&salt-from=ground」を付けて開かれたときだけ、この広域表示を使う。
// 既定の index.html / 地図の遠征先 / 直接 URL では無効（salt-meteor-lookout.js 側で判定）。
//
// - 単位: x / z / y はすべて m（+x 東、+z 南）。速度は m/s、時間は s。
//   走行の物理は既存 SALT_LOOKOUT.drive のまま（m/s² の加速・減速、1 ステップ最大 0.05s）。
//   1 バイオーム = 1 辺 4500m の正方形。中心は既存の塩湖開始地点 (515, -250)。
//   走行できる範囲は中心から ±2250m（x -1735..2765、z -2500..2000）。
// - 水鏡は固定の高さ 1 面。既存の塩湖開始地点の高さ（heightAt + 既存 lift）を基準にし、
//   補間の段差を作らない。走行の groundY も同じ値。
// - 近く: 既存 salt-open-panorama の水鏡メッシュ（176×109、2m 刻みの頂点配置）と
//   既存マテリアル（共有 uniform・流星/星の夜シェーダを含む）をそのまま再利用する。
//   頂点の x/z を車に合わせて 2m 単位で追従させ、外周 14m で mirrorMask を 0 へ落とす。
//   インデックスは既存の切り抜きではなく、同じ頂点群の全セルを張る連続な近景にする。
// - 遠く: 同じマテリアルを共有する 4 頂点・2 三角形の平面を 24000m 四方（±12000m）に置く。
//   走行範囲の外側 2250m から先も続き、カメラ far 9000m より外まで広がるので、
//   走行中に板の端や段差は見えない。内部の継ぎ目は 1 枚の平面（対角線 1 本）だけ。
//   全域を 2m 刻みの高密度メッシュにはしない（近景の再利用部分だけが細かい）。
// - 星空・流星・車体反射: 既存の sky ドーム、nightPaint、salt-meteor-night-panorama の
//   applySaltMeteorVariant が mirror.material を差し替えると、遠景も同じ material なので
//   そのまま同じ星・流星になる。新しい画像・テクスチャ・シェーダ・uniform は作らない。
// - セーブ・通信・外部サービスには触れない。DOM 非依存（Three の BufferGeometry まで）。
import * as T from '../03_field/vendor/three.module.min.js';
import {heightAt} from '../03_field/world.js';
import {SALT_LOOKOUT} from './salt-lookout-core.js';
import {SALT_OPEN_PANORAMA} from './salt-open-panorama.js';

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = v => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const snapTo = (value, step) => Math.round(value / step) * step;

export const WIDE_OPT_IN_PARAM = 'salt-wide';
export const WIDE_SOURCE_PARAM = 'salt-from';
export const WIDE_SOURCE_VALUE = 'ground';

function queryValue(search, key) {
  if (typeof search !== 'string') return null;
  try {
    return new URLSearchParams(search).get(key);
  } catch {
    return null;
  }
}

// 地上のローカル opt-in ページ用（?salt-branch=1&salt-wide=1）。
export function isSaltWideBranchOptIn(search) {
  return queryValue(search, WIDE_OPT_IN_PARAM) === '1';
}

// 子画面用。地上の入口ブリッジが付けた salt-from=ground と salt-wide=1 が両方あるときだけ。
// 直接 URL や地図の遠征先（どちらも salt-from が無い）では false のまま。
export function isSaltWideGroundChildOptIn(search) {
  return queryValue(search, WIDE_OPT_IN_PARAM) === '1'
    && queryValue(search, WIDE_SOURCE_PARAM) === WIDE_SOURCE_VALUE;
}

// 子画面内の空切替リンク（./salt-meteor-lookout.html、?night=band、?sky=blue ...）に
// 広域 opt-in を保ったまま移動できるよう、2 つのクエリだけを足す。既にあれば変えない。
export function withSaltWideChildParams(href) {
  if (typeof href !== 'string' || href === '') return href;
  const hashAt = href.indexOf('#');
  const base = hashAt >= 0 ? href.slice(0, hashAt) : href;
  const hash = hashAt >= 0 ? href.slice(hashAt) : '';
  const hasWide = new RegExp(`(?:^|[?&])${WIDE_OPT_IN_PARAM}=1(?:&|$)`).test(base);
  const hasGround = new RegExp(`(?:^|[?&])${WIDE_SOURCE_PARAM}=${WIDE_SOURCE_VALUE}(?:&|$)`).test(base);
  if (hasWide && hasGround) return href;
  const params = [];
  if (!hasWide) params.push(`${WIDE_OPT_IN_PARAM}=1`);
  if (!hasGround) params.push(`${WIDE_SOURCE_PARAM}=${WIDE_SOURCE_VALUE}`);
  return `${base}${base.includes('?') ? '&' : '?'}${params.join('&')}${hash}`;
}

// 既存の空切替ナビ（#salt-meteor-skies）のリンクだけを書き換える。href 属性は残し、
// 行き先のファイル・空の選択は変えない。DOM 非依存で、querySelectorAll を持つ要素に使える。
export function preserveSaltWideSkyLinks(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let changed = 0;
  for (const link of root.querySelectorAll('a[data-sky]')) {
    const href = link?.getAttribute?.('href');
    if (!href) continue;
    const next = withSaltWideChildParams(href);
    if (next !== href) {
      link.setAttribute('href', next);
      changed++;
    }
  }
  return changed;
}

export function saltWideGroundY() {
  return SALT_WIDE_BIOME.waterY;
}

const START = SALT_LOOKOUT.start;
// 既存の塩湖開始地点と同じ高さ。既存の水鏡と同じ lift を使い、ここでは固定値にする。
const WATER_Y = heightAt(START.x, START.z) + SALT_OPEN_PANORAMA.mirror.lift;
const BIOME_SIZE = 4500;
const BIOME_HALF = BIOME_SIZE / 2;

export const SALT_WIDE_BIOME = Object.freeze({
  id: 'salt-wide-4500',
  label: '流星の塩湖 4500m四方',
  size: BIOME_SIZE,
  half: BIOME_HALF,
  center: Object.freeze({x: START.x, z: START.z}),
  area: Object.freeze({
    x0: START.x - BIOME_HALF, x1: START.x + BIOME_HALF,
    z0: START.z - BIOME_HALF, z1: START.z + BIOME_HALF,
  }),
  waterY: WATER_Y,
  groundY: saltWideGroundY,
  // 走行の単位。テストと結果報告で同じ値を確認する。
  unit: Object.freeze({
    length: 'm',
    coordinate: '1 = 1m（x/z/y とも。+x 東、+z 南）',
    speed: 'm/s',
    time: 's',
    acceleration: 'm/s2',
    stepMaxSeconds: SALT_LOOKOUT.maxStep,
    biome: '4500m × 4500m（面積 20.25km2）',
    start: '既存の塩湖子シーン開始地点 (515, -250) = この正方形の中心',
  }),
  near: Object.freeze({
    reuse: 'existing salt-open-panorama mirror vertex grid + existing mirror material',
    step: SALT_OPEN_PANORAMA.mirror.step,
    fade: 14,
    followsVehicle: true,
    height: WATER_Y,
  }),
  far: Object.freeze({
    name: '流星の塩湖・遠景の連続した水鏡（4500mバイオーム）',
    half: 12000,
    size: 24000,
    vertices: 4,
    triangles: 2,
    renderOrder: 19,
    height: WATER_Y,
    materialSharedWithNear: true,
  }),
  render: Object.freeze({
    cameraNear: 0.5,
    cameraFar: 9000,
    // 走行範囲のどこにいても、far 面の外周はカメラ far の外（12000-2250=9750 > 9000）。
    farEdgeBeyondCamera: 12000 - BIOME_HALF > 9000,
    // 空ドームは既存の半径 1230m のまま。ここでは変えない（空だけ広げない）。
    skyDomeRadiusUnchanged: true,
  }),
});

// 描画量の計測（Node でも同じ値を返す）。実メッシュの BufferGeometry と
// バイオーム設定から、メッシュ数・頂点数・三角形数・比較用の全域高密度メッシュを出す。
export function saltWideDrawStats(range = SALT_OPEN_PANORAMA.mirror, biome = SALT_WIDE_BIOME) {
  const nx = Math.round((range.x1 - range.x0) / range.step) + 1;
  const nz = Math.round((range.z1 - range.z0) / range.step) + 1;
  const nearVertices = nx * nz;
  const nearTriangles = (nx - 1) * (nz - 1) * 2;
  const denseCells = Math.round(biome.size / biome.near.step);
  const denseVertices = (denseCells + 1) * (denseCells + 1);
  const denseTriangles = denseCells * denseCells * 2;
  return {
    unit: biome.unit,
    biome: {size: biome.size, areaWidth: biome.area.x1 - biome.area.x0, areaDepth: biome.area.z1 - biome.area.z0},
    meshes: 2,
    materials: 1,
    near: {vertices: nearVertices, triangles: nearTriangles, nx, nz, step: range.step},
    far: {vertices: biome.far.vertices, triangles: biome.far.triangles, size: biome.far.size},
    total: {
      vertices: nearVertices + biome.far.vertices,
      triangles: nearTriangles + biome.far.triangles,
      indexCount: nearTriangles * 3 + biome.far.triangles * 3,
    },
    denseReference: {
      step: biome.near.step,
      vertices: denseVertices,
      triangles: denseTriangles,
      vertexRatio: (nearVertices + biome.far.vertices) / denseVertices,
      triangleRatio: (nearTriangles + biome.far.triangles) / denseTriangles,
    },
  };
}

// 既存の createSaltOpenMirror が返した mirror（{mesh, material, geometry, positions, masks}）を受け取り、
// 近景を追従メッシュへ、遠景を連続平面として同じシーンへ足す。新しいマテリアル・画像・uniform は作らない。
export function createSaltWideWorld(mirror, options = {}) {
  if (!mirror || !mirror.geometry || !mirror.material) {
    throw new Error('既存の塩湖の水鏡が必要です');
  }
  const geometry = mirror.geometry;
  const posAttr = geometry.attributes.position;
  const maskAttr = geometry.attributes.mirrorMask;
  const range = options.range ?? SALT_OPEN_PANORAMA.mirror;
  const biome = SALT_WIDE_BIOME;
  const y = options.y ?? biome.waterY;
  const nx = Math.round((range.x1 - range.x0) / range.step) + 1;
  const nz = Math.round((range.z1 - range.z0) / range.step) + 1;
  if (!posAttr || posAttr.count !== nx * nz || !maskAttr || maskAttr.count !== nx * nz) {
    throw new Error('既存の水鏡の頂点配置が想定と違います');
  }

  const count = posAttr.count;
  const width = range.x1 - range.x0;
  const depth = range.z1 - range.z0;
  const step = range.step;
  const fade = Math.min(biome.near.fade, Math.min(width, depth) / 4);
  const pos = posAttr.array;
  const masks = maskAttr.array;
  const templateX = new Float32Array(count);
  const templateZ = new Float32Array(count);

  // 頂点の平らな面・追従用の元 x/z・外周のフェード（mirrorMask）を設定する。
  for (let k = 0; k < count; k++) {
    const x = pos[k * 3], z = pos[k * 3 + 2];
    templateX[k] = x;
    templateZ[k] = z;
    pos[k * 3 + 1] = y;
    const tx = x - range.x0, tz = z - range.z0;
    const edge = Math.min(tx, width - tx, tz, depth - tz);
    masks[k] = smooth01(edge / fade);
  }
  posAttr.needsUpdate = true;
  maskAttr.needsUpdate = true;

  // 既存の頂点群をそのまま使い、全セルを 2 三角形で張る（既存の切り抜き穴を持ち込まない）。
  // 表向きは既存と同じ +Y（p,r,q と q,r,s）。
  const index = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let w = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const p = j * nx + i, q = p + 1, r = p + nx, s = r + 1;
      index[w++] = p; index[w++] = r; index[w++] = q;
      index[w++] = q; index[w++] = r; index[w++] = s;
    }
  }
  geometry.setIndex(new T.Uint32BufferAttribute(index, 1));
  geometry.index.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  // 遠景: 同じマテリアルを共有する 1 枚の連続な平面（4 頂点・2 三角形）。
  const scene = mirror.mesh?.parent ?? options.scene ?? null;
  if (!scene || typeof scene.add !== 'function') {
    throw new Error('水鏡を置くシーンが必要です');
  }
  const cx = biome.center.x, cz = biome.center.z;
  const farHalf = biome.far.half;
  const farPositions = new Float32Array([
    cx - farHalf, y, cz - farHalf,
    cx + farHalf, y, cz - farHalf,
    cx - farHalf, y, cz + farHalf,
    cx + farHalf, y, cz + farHalf,
  ]);
  const farGeometry = new T.BufferGeometry();
  farGeometry.setAttribute('position', new T.Float32BufferAttribute(farPositions, 3));
  farGeometry.setAttribute('mirrorMask', new T.Float32BufferAttribute([1, 1, 1, 1], 1));
  farGeometry.setIndex([0, 2, 1, 1, 2, 3]);
  farGeometry.computeBoundingBox();
  farGeometry.computeBoundingSphere();
  const farMesh = new T.Mesh(farGeometry, mirror.material);
  farMesh.name = biome.far.name;
  farMesh.renderOrder = biome.far.renderOrder;
  farMesh.frustumCulled = false;
  scene.add(farMesh);

  let lastOx = NaN, lastOz = NaN;
  let followUpdates = 0;
  let disposed = false;

  // 車（x,z）に合わせて 2m 単位で近景の位置を合わせる。車は常にフェード外の
  // 中央（全開 mask=1 の領域）にいる。動かすのは既存頂点の x/z だけ。
  function follow(x, z) {
    if (disposed) return false;
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const ox = snapTo(x - width / 2, step);
    const oz = snapTo(z - depth / 2, step);
    if (ox === lastOx && oz === lastOz) return false;
    const dx = ox - range.x0, dz = oz - range.z0;
    for (let k = 0; k < count; k++) {
      pos[k * 3] = templateX[k] + dx;
      pos[k * 3 + 2] = templateZ[k] + dz;
    }
    posAttr.needsUpdate = true;
    lastOx = ox; lastOz = oz;
    followUpdates++;
    return true;
  }
  follow(options.x ?? biome.center.x, options.z ?? biome.center.z);

  function stats() {
    const base = saltWideDrawStats(range, biome);
    return {
      ...base,
      materialShared: farMesh.material === mirror.material,
      farMeshAdded: farMesh.parent === scene,
      followUpdates,
      nearOffset: {x: lastOx, z: lastOz},
      nearCenter: {x: lastOx + width / 2, z: lastOz + depth / 2},
      nearCoversCar: true,
      heights: {near: y, far: y},
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (typeof scene.remove === 'function') scene.remove(farMesh);
    farGeometry.dispose();
  }

  return Object.freeze({
    near: mirror.mesh,
    far: farMesh,
    material: mirror.material,
    geometry,
    range,
    width,
    depth,
    fade,
    follow,
    stats,
    dispose,
  });
}
