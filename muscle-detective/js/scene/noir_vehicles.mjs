// muscle-detective/js/scene/noir_vehicles.mjs
// Quaternius CC0-1.0（Public Domain）セダン GLB（sedan_cc0.glb）を読み込み、
// パンプアップ・シティ第1街区の +X 前方座標系・実寸スケール・iPhone 60fps
// InstancedMesh 構造へ正規化するモジュール。
//
// ライセンス: Quaternius Cars Pack (NormalCar1) — CC0-1.0 Public Domain.
// 座標仕様（GLB 実測値に基づく）:
// - 元モデル: +Z 前方、幅 1.807m、全長 4.221m、ルーフ高 1.183m、タイヤ半径 0.262m、中心 y=0.268m。
// - 正規化後 (scale = 1.24, rotY = +PI/2):
//   +X 前方、全長 5.23m、幅 2.24m、ルーフ高 1.47m、タイヤ半径 0.325m、タイヤ接地面 y = 0.000m。
// - ドローコール増加: 0（street_props / city_life の既存 InstancedMesh ジオメトリを差し替え）。

export const NOIR_VEHICLE_GLB = 'assets/models/vehicles/sedan_cc0.glb';
export const NOIR_VEHICLE_SCALE = 1.24;

/** 元 GLB（+Z 前方）の実測値。 */
export const RAW_SEDAN_METRICS = Object.freeze({
  widthX: 1.8074,
  lengthZ: 4.2208,
  roofY: 1.1826,
  wheelRadius: 0.2619,
  wheelCenterY: 0.2679,
  frontWheelZ: 1.1959,
  rearWheelZ: -1.2433,
  wheelTrackHalfX: 0.6898,
  zCenterOffset: 0.0031,
  groundOffsetY: 0.0060, // wheelCenterY - wheelRadius
});

/** ノワール街並みに調和する 1980s ボディ塗装色。 */
export const NOIR_VEHICLE_COLORS = Object.freeze({
  taxi: 0xf0ae1e,
  navy: 0x1c2f4d,
  red: 0x8f2820,
  teal: 0x245d52,
});

/**
 * 元 GLB（+Z 前方）を +X 前方（rotY = +PI/2）・底面接地・指定スケールへ
 * 変換したときの 4 輪ローカル座標 [lx, ly, lz] とルーフサイン座標を返す純関数。
 * Three.js の rotY(+PI/2) は (x, y, z) -> (z, y, -x)。
 */
export function computeNormalizedVehicleMetrics(scale = NOIR_VEHICLE_SCALE) {
  const s = Number.isFinite(scale) && scale > 0 ? scale : NOIR_VEHICLE_SCALE;
  const m = RAW_SEDAN_METRICS;
  const wheelY = +(m.wheelRadius * s).toFixed(4);
  const frontX = +((m.frontWheelZ - m.zCenterOffset) * s).toFixed(4);
  const rearX = +((m.rearWheelZ - m.zCenterOffset) * s).toFixed(4);
  const halfZ = +(m.wheelTrackHalfX * s).toFixed(4);
  const roofY = +((m.roofY - m.groundOffsetY) * s).toFixed(4);
  return {
    scale: s,
    lengthX: +(m.lengthZ * s).toFixed(3),
    widthZ: +(m.widthX * s).toFixed(3),
    roofY,
    wheelRadius: wheelY,
    wheelOffsets: [
      [frontX, wheelY, halfZ],
      [frontX, wheelY, -halfZ],
      [rearX, wheelY, halfZ],
      [rearX, wheelY, -halfZ],
    ],
    taxiSignOffset: [-0.22 * s, +(roofY + 0.095).toFixed(4), 0],
  };
}

export const NOIR_VEHICLE_METRICS = Object.freeze(computeNormalizedVehicleMetrics(NOIR_VEHICLE_SCALE));

// Keep hard trim/corner breaks while letting adjacent paint facets share a coat normal.
export function smoothCarMetalNormals(positions,normals,cosAngle=.74,amount=.75){
  const cells=new Map();
  const keys=[];
  for(let i=0;i<positions.length;i+=3){
    const k=positions.slice(i,i+3).map(n=>Math.round(n*8000)).join(',');
    keys.push(k);let list=cells.get(k);if(!list)cells.set(k,list=[]);list.push(i);
  }
  const out=new Float32Array(normals);
  for(let i=0;i<normals.length;i+=3){
    const nx=normals[i],ny=normals[i+1],nz=normals[i+2];
    let x=0,y=0,z=0;
    for(const j of cells.get(keys[i/3])){
      const w=Math.max(0,(nx*normals[j]+ny*normals[j+1]+nz*normals[j+2]-cosAngle)/(1-cosAngle));
      x+=normals[j]*w;y+=normals[j+1]*w;z+=normals[j+2]*w;
    }
    const l=Math.hypot(x,y,z)||1;
    x=nx*(1-amount)+x/l*amount;y=ny*(1-amount)+y/l*amount;z=nz*(1-amount)+z/l*amount;
    const f=Math.hypot(x,y,z)||1;out.set([x/f,y/f,z/f],i);
  }
  return out;
}

// Keep the pillar breaks, but remove per-face normal jumps within each pane.
// Used by both the separate parked glass and the moving vehicle's trim pack.
function weldedGlassNormals(positions,normals,finishes){
  const a=new Float32Array(normals), welds=new Map();
  for(let i=0;i<normals.length;i+=3){
    if(finishes[i/3]!==1)continue;
    const nx=normals[i],ny=normals[i+1],nz=normals[i+2];
    const pane=ny>.60&&nx>.25?'front':ny>.60&&nx<-.18?'rear':nz>=0?'right':'left';
    const key=positions.slice(i,i+3).map(v=>Math.round(v*8000)).join(',')+pane;
    let group=welds.get(key);
    if(!group)welds.set(key,group={indices:[], unique:new Map()});
    group.indices.push(i);
    group.unique.set([nx,ny,nz].map(v=>Math.round(v*1e5)).join(','),[nx,ny,nz]);
  }
  for(const group of welds.values()){
    let x=0,y=0,z=0;
    for(const n of group.unique.values()){x+=n[0];y+=n[1];z+=n[2];}
    const len=Math.hypot(x,y,z);
    if(len>0) for(const i of group.indices)a.set([x/len,y/len,z/len],i);
  }
  return a;
}

/** 頂点カラー付き非インデックス BufferGeometry へ複数メッシュを統合する。 */
function mergeBakedParts(T, entries, smoothPaint=false) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const finishes = [];
  const normalMat = new T.Matrix3();
  const nVec = new T.Vector3();

  for (const { geo, matrix, color, finish=0 } of entries) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uv = g.attributes.uv;
    const col = new T.Color(color ?? 0xffffff);
    normalMat.identity();
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (nor) {
        nVec.set(nor.getX(i), nor.getY(i), nor.getZ(i)).normalize();
        normals.push(nVec.x, nVec.y, nVec.z);
      } else {
        normals.push(0, 1, 0);
      }
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0, 0);
      colors.push(col.r, col.g, col.b);
      finishes.push(finish);
    }
    g.dispose();
  }

  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(smoothPaint?smoothCarMetalNormals(positions,normals):weldedGlassNormals(positions,normals,finishes), 3));
  out.setAttribute('aStreetFinish',new T.Float32BufferAttribute(finishes,1));
  out.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  out.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return out;
}

/** 鮮明な「TAXI」ルーフサイン用 CanvasTexture（256x64）。 */
export function createTaxiSignTexture(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffdf78';
  ctx.fillRect(0, 0, 256, 64);
  // 黒い上下縁取り
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(0, 0, 256, 7);
  ctx.fillRect(0, 57, 256, 7);
  ctx.fillRect(0, 0, 7, 64);
  ctx.fillRect(249, 0, 7, 64);
  // 中央の TAXI 文字
  ctx.fillStyle = '#14161a';
  ctx.font = '900 40px "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TAXI', 128, 34);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 傾斜台形の立体タクシールーフサインジオメトリ（幅 Z=0.72m、奥行 X=0.28m、高さ Y=0.20m）。 */
export function buildTaxiSignGeometry(T) {
  // 進行方向 +X に対して横長（Z方向 0.72m）の 1980s NY イエローキャブ型ルーフ灯
  const geo = new T.BoxGeometry(0.28, 0.19, 0.76);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > 0) {
      // 上面を少し絞って台形フォルムにする
      pos.setX(i, pos.getX(i) * 0.72);
      pos.setZ(i, pos.getZ(i) * 0.86);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Quaternius CC0 セダン GLB を読み込み、street_props / city_life 双方で使える
 * 正規化済みジオメトリパックを返す。
 */
export async function loadNoirVehiclePack(T, GLTFLoaderClass, opts = {}) {
  if (!T || !GLTFLoaderClass) return null;
  const ver = opts.version ? `?v=${opts.version}` : '';
  const url = `${opts.url || `./${NOIR_VEHICLE_GLB}`}${ver}`;
  const scale = Number.isFinite(opts.scale) && opts.scale > 0 ? opts.scale : NOIR_VEHICLE_SCALE;
  const metrics = computeNormalizedVehicleMetrics(scale);
  const m = RAW_SEDAN_METRICS;

  const loader = new GLTFLoaderClass();
  const gltf = await new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });

  // ボディ変換行列: Z中心揃え＆接地シフト → +Y 90°回転（+Z前方→+X前方）→ scale
  const bodyPre = new T.Matrix4().makeTranslation(0, -m.groundOffsetY, -m.zCenterOffset);
  const bodyRot = new T.Matrix4().makeRotationY(Math.PI / 2);
  const bodyScale = new T.Matrix4().makeScale(scale, scale, scale);
  const bodyMatrix = new T.Matrix4().multiplyMatrices(bodyScale, bodyRot).multiply(bodyPre);

  // ホイール変換行列: 単一ホイール（原点中心、軸 X）を +Y 90°回転して軸 Z（+X走行でZ軸回転）→ scale
  const wheelMatrix = new T.Matrix4().multiplyMatrices(bodyScale, bodyRot);

  const paintEntries = [];
  const glassEntries = [];
  const trimEntries = [];
  const detailCombinedEntries = [];
  const lightEntries = [];
  const wheelEntries = [];

  const COLORS = {
    Windows: 0x162432,
    Black: 0x1b1e24,
    Grey: 0xc8d2de,
    Headlights: 0xffedb8,
    TailLights: 0xff3b30,
    Tire: 0x15171b,
    Rim: 0xc4ccd6,
  };

  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const nodeName = (obj.name || '') + ' ' + (obj.parent?.name || '');
    const matName = obj.material?.name || '';

    // 単一ホイール（FrontLeftWheel）から 1 本分の立体スポークホイールを抽出
    if (nodeName.includes('FrontLeftWheel')) {
      const col = matName === 'Grey' ? COLORS.Rim : COLORS.Tire;
      wheelEntries.push({ geo: obj.geometry, matrix: wheelMatrix, color: col });
      return;
    }
    // 他のホイールノードはスキップ（4輪は InstancedMesh で配置する）
    if (nodeName.includes('Wheel')) return;

    // ボディ本体の各マテリアルを機能別に仕分け
    if (matName === 'Blue' || matName === 'Yellow') {
      paintEntries.push({ geo: obj.geometry, matrix: bodyMatrix, color: 0xffffff });
    } else if (matName === 'Windows') {
      glassEntries.push({ geo: obj.geometry, matrix: bodyMatrix, color: COLORS.Windows, finish: 1 });
      detailCombinedEntries.push({ geo: obj.geometry, matrix: bodyMatrix, color: COLORS.Windows, finish: 1 });
    } else if (matName === 'Headlights' || matName === 'TailLights') {
      lightEntries.push({ geo: obj.geometry, matrix: bodyMatrix, color: COLORS[matName] });
    } else {
      const col = matName === 'Grey' ? COLORS.Grey : COLORS.Black;
      trimEntries.push({ geo: obj.geometry, matrix: bodyMatrix, color: col });
      detailCombinedEntries.push({ geo: obj.geometry, matrix: bodyMatrix, color: col, finish: matName==='Grey'?2:0 });
    }
  });

  if (!paintEntries.length || !wheelEntries.length) {
    throw new Error('noir_vehicles: GLB からボディまたはホイールを抽出できませんでした');
  }

  const paintGeo = mergeBakedParts(T, paintEntries,true);
  const glassGeo = mergeBakedParts(T, glassEntries);
  const trimGeo = mergeBakedParts(T, trimEntries);
  const detailGeo = mergeBakedParts(T, detailCombinedEntries);
  const lightsGeo = mergeBakedParts(T, lightEntries);
  const wheelGeo = mergeBakedParts(T, wheelEntries);
  const taxiSignGeo = buildTaxiSignGeometry(T);
  const taxiSignTex = createTaxiSignTexture(T);

  const dispose = () => {
    for (const d of [paintGeo, glassGeo, trimGeo, detailGeo, lightsGeo, wheelGeo, taxiSignGeo, taxiSignTex]) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }
  };

  return {
    paintGeo,
    glassGeo,
    trimGeo,
    detailGeo,
    lightsGeo,
    wheelGeo,
    taxiSignGeo,
    taxiSignTex,
    metrics,
    dispose,
  };
}
