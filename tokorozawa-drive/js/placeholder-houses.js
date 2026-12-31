/**
 * 僕、アルバイトォォ！3D — 近場の暫定住宅（昼夜ライティング＋BOB破壊＋ランドマーク差し替え対応）
 * 3ドローコール（壁A / 壁B / 切妻屋根）で最大約1,100棟を描画し、
 * 個別ID（ph_<blockKey>_<nn>）で破壊・復元・本物ランドマークへの自動差し替えに対応する。
 * decodePlaceholderHouses は DOM / Three.js 非依存で単体テスト可能。
 */
import { filterActivePlaceholders } from './landmark-spec.js?v=67';
import { attachFacadeInterior } from './facade-interior-shader.js?v=67';

const WALL_COLORS = ['#ffffff', '#f5efe6', '#eaedf2', '#efe7dc'];
const ROOF_COLORS = ['#4f5d73', '#8c5a4a', '#3d4552', '#5f685c'];

/**
 * placeholder-houses-near.json を標準化された暫定住宅オブジェクト配列へ復号する
 */
export function decodePlaceholderHouses(data) {
  if (!data || !Array.isArray(data.houses) || !Array.isArray(data.blocks)) return [];
  const blocks = data.blocks;
  const out = [];
  for (let i = 0; i < data.houses.length; i++) {
    const row = data.houses[i];
    if (!row || row.length < 9) continue;
    const blockKey = blocks[row[0]] || `blk${row[0]}`;
    const localIdx = row[1];
    const x = row[2] * 0.1;
    const z = row[3] * 0.1;
    const w = row[4] * 0.1;
    const d = row[5] * 0.1;
    const h = row[6] * 0.1;
    const yaw = row[7] * 0.01;
    const style = row[8] & 3;
    const c = Math.abs(Math.cos(yaw));
    const s = Math.abs(Math.sin(yaw));
    const hx = (w * c + d * s) * 0.5;
    const hz = (w * s + d * c) * 0.5;
    out.push({
      id: `ph_${blockKey}_${String(localIdx).padStart(2, '0')}`,
      blockKey,
      x,
      z,
      w,
      d,
      h,
      yaw,
      style,
      minX: x - hx,
      maxX: x + hx,
      minZ: z - hz,
      maxZ: z + hz,
    });
  }
  return out;
}

function createWallGeo(THREE, uShift = 0) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  if (uShift !== 0) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, uv.getX(i) + uShift);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

/**
 * 軒先オーバーハング付きの切妻屋根ユニットジオメトリ（頂点カラー陰影付き）
 * 底面 y = 0、棟は X 軸沿い y = 1.0。
 */
function createGabledRoofGeo(THREE) {
  const hx = 0.55;
  const hz = 0.54;
  const y0 = 0.0;
  const y1 = 1.0;

  const pos = [];
  const nor = [];
  const col = [];
  const idx = [];

  const shadeLow = [0.76, 0.78, 0.80];
  const shadeHigh = [1.0, 1.0, 1.0];
  const shadeGable = [0.84, 0.84, 0.86];

  const pushTri = (a, b, c, ca, cb, cc) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const start = pos.length / 3;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    col.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
    idx.push(start, start + 1, start + 2);
  };

  // Front slope (+Z)
  pushTri([-hx, y0, hz], [hx, y0, hz], [hx, y1, 0], shadeLow, shadeLow, shadeHigh);
  pushTri([-hx, y0, hz], [hx, y1, 0], [-hx, y1, 0], shadeLow, shadeHigh, shadeHigh);
  // Back slope (-Z)
  pushTri([hx, y0, -hz], [-hx, y0, -hz], [-hx, y1, 0], shadeLow, shadeLow, shadeHigh);
  pushTri([hx, y0, -hz], [-hx, y1, 0], [hx, y1, 0], shadeLow, shadeHigh, shadeHigh);
  // East gable (+X)
  pushTri([hx, y0, hz], [hx, y0, -hz], [hx, y1, 0], shadeGable, shadeGable, shadeHigh);
  // West gable (-X)
  pushTri([-hx, y0, -hz], [-hx, y0, hz], [-hx, y1, 0], shadeGable, shadeGable, shadeHigh);
  // Underside soffit cap
  pushTri([-hx, y0, -hz], [hx, y0, -hz], [hx, y0, hz], [0.55, 0.55, 0.58], [0.55, 0.55, 0.58], [0.55, 0.55, 0.58]);
  pushTri([-hx, y0, -hz], [hx, y0, hz], [-hx, y0, hz], [0.55, 0.55, 0.58], [0.55, 0.55, 0.58], [0.55, 0.55, 0.58]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

/**
 * 近場の暫定住宅群を構築し、昼夜切替・ランドマーク置換除外・BOB破壊/復元へ登録する
 */
export function buildPlaceholderHouses(THREE, parent, data, opts = {}) {
  const {
    ground = () => 0,
    pbr = null,
    atlases = {},
    landmarkSpecs = [],
    dayNightMats = null,
    surfaceMats = null,
    destructionSim = null,
    destroyedIds = null,
    onCollapseSync = null,
    facadeInteriorUniforms = null,
  } = opts;

  const decoded = decodePlaceholderHouses(data);
  const activeHouses = filterActivePlaceholders(decoded, landmarkSpecs);

  const group = new THREE.Group();
  group.name = 'placeholder_houses_near';
  parent.add(group);

  if (activeHouses.length === 0) {
    return {
      colliders: [],
      count: 0,
      activeHouses: [],
      restoreAll() {},
      getStats: () => ({ total: decoded.length, active: 0, replaced: decoded.length, destroyed: 0 }),
      dispose() { group.removeFromParent(); },
    };
  }

  const msConc = pbr?.sets?.ms_concrete || null;
  const wallNormScale = new THREE.Vector2(0.32, 0.32);

  const wallMatA = new THREE.MeshStandardMaterial({
    color: '#b8c0cc',
    map: atlases.residentialWindowsTex || atlases.buildingWindowsTex || null,
    normalMap: msConc?.normalMap || null,
    normalScale: wallNormScale,
    roughnessMap: msConc?.roughnessMap || null,
    emissiveMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex || null,
    emissive: '#ffe6bc',
    emissiveIntensity: 0.58,
    roughness: 0.90,
  });
  const wallMatB = new THREE.MeshStandardMaterial({
    color: '#c6b7a4',
    map: atlases.residentialWindowsTex || atlases.buildingWindowsTex || null,
    normalMap: msConc?.normalMap || null,
    normalScale: wallNormScale,
    roughnessMap: msConc?.roughnessMap || null,
    emissiveMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex || null,
    emissive: '#ffd29a',
    emissiveIntensity: 0.54,
    roughness: 0.90,
  });
  if (facadeInteriorUniforms) {
    attachFacadeInterior(wallMatA, 'residential', facadeInteriorUniforms);
    attachFacadeInterior(wallMatB, 'residential', facadeInteriorUniforms);
  }
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#566275',
    vertexColors: true,
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.30, 0.30),
    emissive: '#1e2736',
    emissiveIntensity: 0.36,
    roughness: 0.84,
    metalness: 0.06,
  });

  if (dayNightMats) {
    dayNightMats.push(
      {
        mat: wallMatA,
        dayMap: atlases.residentialWindowsDayTex || atlases.residentialWindowsTex,
        nightMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        dayColor: '#e2dfd8',
        nightColor: '#b8c0cc',
        eve: 0.72,
      },
      {
        mat: wallMatB,
        dayMap: atlases.residentialWindowsDayTex || atlases.residentialWindowsTex,
        nightMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        dayColor: '#e6dac9',
        nightColor: '#c6b7a4',
        eve: 0.66,
      }
    );
  }
  if (surfaceMats) {
    surfaceMats.push({
      mat: roofMat,
      dayColor: '#9ca4ae',
      nightColor: '#566275',
      nightEmissive: 0.36,
    });
  }

  const wallGeoA = createWallGeo(THREE, 0);
  const wallGeoB = createWallGeo(THREE, 0.5);
  const roofGeo = createGabledRoofGeo(THREE);

  const groupA = [];
  const groupB = [];
  activeHouses.forEach((house, i) => {
    if (i % 2 === 0) groupA.push(house);
    else groupB.push(house);
  });

  const meshA = groupA.length > 0 ? new THREE.InstancedMesh(wallGeoA, wallMatA, groupA.length) : null;
  const meshB = groupB.length > 0 ? new THREE.InstancedMesh(wallGeoB, wallMatB, groupB.length) : null;
  const meshRoof = new THREE.InstancedMesh(roofGeo, roofMat, activeHouses.length);

  if (meshA) { meshA.name = 'placeholder_houses_a'; meshA.frustumCulled = false; group.add(meshA); }
  if (meshB) { meshB.name = 'placeholder_houses_b'; meshB.frustumCulled = false; group.add(meshB); }
  meshRoof.name = 'placeholder_houses_roof';
  meshRoof.frustumCulled = false;
  group.add(meshRoof);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const zeroScaleMat = new THREE.Matrix4().makeScale(0, 0, 0);
  const colliders = [];
  const records = [];
  const localDestroyed = new Set();

  let idxA = 0;
  let idxB = 0;
  activeHouses.forEach((house, rIdx) => {
    const gy = ground(house.x, house.z);
    const foundation = 2.2;
    const roofH = 1.35 + (house.style % 3) * 0.22;

    // Wall instance
    dummy.position.set(house.x, gy - foundation, house.z);
    dummy.rotation.set(0, -house.yaw, 0);
    dummy.scale.set(house.w, house.h + foundation, house.d);
    dummy.updateMatrix();
    const wallMatrix = dummy.matrix.clone();

    const isA = rIdx % 2 === 0;
    const wMesh = isA ? meshA : meshB;
    const wIdx = isA ? idxA++ : idxB++;
    wMesh.setMatrixAt(wIdx, wallMatrix);
    wMesh.setColorAt(wIdx, tint.set(WALL_COLORS[house.style]));

    // Gabled roof instance
    dummy.position.set(house.x, gy + house.h - 0.05, house.z);
    dummy.rotation.set(0, -house.yaw, 0);
    dummy.scale.set(house.w, roofH, house.d);
    dummy.updateMatrix();
    const roofMatrix = dummy.matrix.clone();

    meshRoof.setMatrixAt(rIdx, roofMatrix);
    meshRoof.setColorAt(rIdx, tint.set(ROOF_COLORS[house.style]));

    const box = {
      minX: house.minX,
      maxX: house.maxX,
      minZ: house.minZ,
      maxZ: house.maxZ,
      bldId: house.id,
    };
    colliders.push(box);
    records.push({ wMesh, wIdx, wallMatrix, rIdx, roofMatrix, id: house.id, house, roofH, foundation });

    if (destructionSim) {
      destructionSim.registerBuilding({
        id: house.id,
        name: '住宅（暫定）',
        cx: house.x,
        cz: house.z,
        minX: house.minX,
        maxX: house.maxX,
        minZ: house.minZ,
        maxZ: house.maxZ,
        gy,
        h: house.h + roofH,
        color: WALL_COLORS[house.style],
        roofColor: ROOF_COLORS[house.style],
        hp: 1,
        onCollapse: () => {
          localDestroyed.add(house.id);
          if (destroyedIds) destroyedIds.add(house.id);
          wMesh.setMatrixAt(wIdx, zeroScaleMat);
          wMesh.instanceMatrix.needsUpdate = true;
          meshRoof.setMatrixAt(rIdx, zeroScaleMat);
          meshRoof.instanceMatrix.needsUpdate = true;
          onCollapseSync?.();
        },
      });
    }
  });

  if (meshA) {
    meshA.instanceMatrix.needsUpdate = true;
    if (meshA.instanceColor) meshA.instanceColor.needsUpdate = true;
  }
  if (meshB) {
    meshB.instanceMatrix.needsUpdate = true;
    if (meshB.instanceColor) meshB.instanceColor.needsUpdate = true;
  }
  meshRoof.instanceMatrix.needsUpdate = true;
  if (meshRoof.instanceColor) meshRoof.instanceColor.needsUpdate = true;

  const groundCell=x=>Math.floor(x/250), groundBuckets=new Map();
  for(const rec of records){
    const k=groundCell(rec.house.x)+'_'+groundCell(rec.house.z);
    if(!groundBuckets.has(k))groundBuckets.set(k,[]);
    groundBuckets.get(k).push(rec);
  }
  function* housesInRegion(x0,x1,z0,z1){
    if(![x0,x1,z0,z1].every(Number.isFinite)){yield* records;return;}
    for(let gz=groundCell(z0);gz<=groundCell(z1);gz++)
      for(let gx=groundCell(x0);gx<=groundCell(x1);gx++)
        yield* groundBuckets.get(gx+'_'+gz)||[];
  }
  return {
    colliders,
    count: activeHouses.length,
    activeHouses,
    restoreAll() {
      localDestroyed.clear();
      for (const rec of records) {
        rec.wMesh.setMatrixAt(rec.wIdx, rec.wallMatrix);
        meshRoof.setMatrixAt(rec.rIdx, rec.roofMatrix);
      }
      for(const mesh of [meshA,meshB,meshRoof])if(mesh){
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.needsUpdate=true;
      }
    },
    syncGround(getY, x0 = -Infinity, x1 = Infinity, z0 = -Infinity, z1 = Infinity) {
      if (typeof getY !== 'function') return 0;
      let dirtyA = false;
      let dirtyB = false;
      let dirtyRoof = false;
      let updated = 0;
      for (const rec of housesInRegion(x0,x1,z0,z1)) {
        const h = rec.house;
        if (h.x < x0 || h.x > x1 || h.z < z0 || h.z > z1) continue;
        const gy = getY(h.x, h.z);
        dummy.position.set(h.x, gy - rec.foundation, h.z);
        dummy.rotation.set(0, -h.yaw, 0);
        dummy.scale.set(h.w, h.h + rec.foundation, h.d);
        dummy.updateMatrix();
        rec.wallMatrix.copy(dummy.matrix);

        dummy.position.set(h.x, gy + h.h - 0.05, h.z);
        dummy.rotation.set(0, -h.yaw, 0);
        dummy.scale.set(h.w, rec.roofH, h.d);
        dummy.updateMatrix();
        rec.roofMatrix.copy(dummy.matrix);

        if (!localDestroyed.has(rec.id)) {
          rec.wMesh.setMatrixAt(rec.wIdx, rec.wallMatrix);
          meshRoof.setMatrixAt(rec.rIdx, rec.roofMatrix);
          rec.wMesh.instanceMatrix.addUpdateRange(rec.wIdx*16,16);
          meshRoof.instanceMatrix.addUpdateRange(rec.rIdx*16,16);
          if (rec.wMesh === meshA) dirtyA = true;
          else if (rec.wMesh === meshB) dirtyB = true;
          dirtyRoof = true;
        }
        updated++;
      }
      if (dirtyA && meshA) meshA.instanceMatrix.needsUpdate = true;
      if (dirtyB && meshB) meshB.instanceMatrix.needsUpdate = true;
      if (dirtyRoof) meshRoof.instanceMatrix.needsUpdate = true;
      return updated;
    },
    getStats() {
      return {
        total: decoded.length,
        active: activeHouses.length,
        replaced: decoded.length - activeHouses.length,
        destroyed: localDestroyed.size,
      };
    },
    dispose() {
      wallGeoA.dispose();
      wallGeoB.dispose();
      roofGeo.dispose();
      wallMatA.dispose();
      wallMatB.dispose();
      roofMat.dispose();
      group.removeFromParent();
    },
  };
}
