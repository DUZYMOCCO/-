import {viaductGround,deckShade} from './railway-grade.js?v=67';
import { createStreamScanGate, STREAM_MOVEMENT_M } from './stream-scan.js?v=67';

/**
 * 所沢ドライブシミュレータ 3D — 国土地理院 5m実地形ストリーミング（v1.0.0）
 * 1km×1kmセル（201×201共有頂点・Int16 LE cm相対標高 = 80,802 B）を
 * 進行方向優先で非同期ロード＆解放し、近景5mの坂道・起伏をシームレスに再現する。
 * sampleTerrain5mCell / prioritizeTerrainCells は DOM・WebGL 非依存で単体テスト可能。
 */

import { TERRAIN_5M_CORE_KEYS } from './core-terrain-5m.js?v=67';

export const TERRAIN_5M_STEP = 5;
export const TERRAIN_5M_SIZE = 1000;
export const TERRAIN_5M_N = 201; // 1000 / 5 + 1 shared border vertices
export const TERRAIN_5M_DATUM = 71.58;
export const TERRAIN_5M_BYTES = TERRAIN_5M_N * TERRAIN_5M_N * 2; // 80,802 bytes
export const TERRAIN_5M_BLEND = 28; // smooth blend margin (m) toward coarse DEM when neighbor unloaded

// Stadium approach only: taper the fine road finish into the ordinary outer road.
export function kyujoRoadBlend(x, z) {
  const dx = x + 4274.1, dz = z + 3708.2;
  const d2 = dx*dx + dz*dz;
  if (d2 <= 170*170) return 1;
  if (d2 >= 260*260) return 0;
  const t = (260 - Math.sqrt(d2)) / 90;
  return t*t*(3-2*t);
}

// Verified stadium approach centerline from city-roads/index.json. Cut only the
// rendered hillside beside this ribbon; the sampled driving grade is unchanged.
const KYUJO_ROAD_CUT = [
  [-4370.7,-3779.1],[-4366.6,-3772.2],[-4306,-3742.5],[-4242.2,-3673.8],
  [-4229.1,-3655.7],[-4216.2,-3620.5],[-4215.5,-3618.6],[-4204.1,-3607.2],
  [-4194.2,-3596.5],[-4168.4,-3573.9],[-4139.5,-3554.1],[-4105.1,-3546],
  [-4085.2,-3542.2],
];

export function cutKyujoRoadIntrusions(pos, gx, gz, seg, sample) {
  if (gx !== -5 || gz !== -4) return;
  const size = TERRAIN_5M_SIZE / seg, stride = seg + 1;
  for (let i=1; i<KYUJO_ROAD_CUT.length; i++) {
    const [ax,az]=KYUJO_ROAD_CUT[i-1], [bx,bz]=KYUJO_ROAD_CUT[i];
    const dx=bx-ax, dz=bz-az, len=Math.hypot(dx,dz), steps=Math.ceil(len/.75);
    for (let j=0; j<=steps; j++) {
      for (let side=-4; side<=4; side+=.5) {
        const x=ax+dx*j/steps-dz/len*side, z=az+dz*j/steps+dx/len*side;
        const sx=(x-gx*TERRAIN_5M_SIZE)/size, sz=(z-gz*TERRAIN_5M_SIZE)/size;
        const ix=Math.floor(sx), iz=Math.floor(sz);
        if(ix<0||iz<0||ix>=seg||iz>=seg) continue;
        const u=sx-ix,v=sz-iz, a=iz*stride+ix, b=a+stride, c=b+1, d=a+1;
        // PlaneGeometry triangles share the b–d diagonal. Lower only the
        // triangle intruding into the asphalt, and only by the excess.
        const lowerLeft=u+v<=1;
        const mid=lowerLeft?a:c;
        const h=lowerLeft
          ?pos.getY(a)*(1-u-v)+pos.getY(b)*v+pos.getY(d)*u
          :pos.getY(c)*(u+v-1)+pos.getY(b)*(1-u)+pos.getY(d)*(1-v);
        const excess=h-sample(x,z)+.08;
        if(excess>0) {
          pos.setY(mid,pos.getY(mid)-excess);
          pos.setY(b,pos.getY(b)-excess);
          pos.setY(d,pos.getY(d)-excess);
        }
      }
    }
  }
}

// PlaneGeometry's two triangles share the b-d diagonal. Carve the visual
// grid only where it would otherwise obscure the road; never change the DEM.
export function lowerVisualGridAtRoad(pos, ox, oz, seg, step, x, z, roadY) {
  const sx=(x-ox)/step,sz=(z-oz)/step,ix=Math.floor(sx),iz=Math.floor(sz);
  // Leave the shared one-vertex border alone to preserve tile seams.
  if(ix<1||iz<1||ix>=seg-1||iz>=seg-1)return false;
  const u=sx-ix,v=sz-iz,a=iz*(seg+1)+ix,b=a+seg+1,c=b+1,d=a+1;
  const left=u+v<=1, mid=left?a:c;
  const h=left
    ?pos.getY(a)*(1-u-v)+pos.getY(b)*v+pos.getY(d)*u
    :pos.getY(c)*(u+v-1)+pos.getY(b)*(1-u)+pos.getY(d)*(1-v);
  const excess=h-roadY+.075;
  if(excess<=1e-5)return false;
  pos.setY(mid,pos.getY(mid)-excess);
  pos.setY(b,pos.getY(b)-excess);
  pos.setY(d,pos.getY(d)-excess);
  return true;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 1セル（201×201 Int16Array cm値）内の双線形補間（m単位・datum相対）
 */
export function sampleTerrain5mCell(cm, gx, gz, x, z) {
  const lx = clamp(x - gx * TERRAIN_5M_SIZE, 0, TERRAIN_5M_SIZE);
  const lz = clamp(z - gz * TERRAIN_5M_SIZE, 0, TERRAIN_5M_SIZE);
  const fx = clamp(lx / TERRAIN_5M_STEP, 0, TERRAIN_5M_N - 1.0001);
  const fz = clamp(lz / TERRAIN_5M_STEP, 0, TERRAIN_5M_N - 1.0001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const h00 = cm[iz * TERRAIN_5M_N + ix];
  const h10 = cm[iz * TERRAIN_5M_N + ix + 1];
  const h01 = cm[(iz + 1) * TERRAIN_5M_N + ix];
  const h11 = cm[(iz + 1) * TERRAIN_5M_N + ix + 1];
  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return (hx0 + (hx1 - hx0) * tz) * 0.01;
}

/**
 * プレイヤー座標と進行方向から、次に読み込む5mセルの優先順位を決める
 */
export function prioritizeTerrainCells(cells, px, pz, yaw = 0, maxDist = 2200) {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const list = [];
  for (const c of cells || []) {
    const cx = c.gx * TERRAIN_5M_SIZE + TERRAIN_5M_SIZE * 0.5;
    const cz = c.gz * TERRAIN_5M_SIZE + TERRAIN_5M_SIZE * 0.5;
    const dx = Math.max(0, Math.abs(px - cx) - TERRAIN_5M_SIZE * 0.5);
    const dz = Math.max(0, Math.abs(pz - cz) - TERRAIN_5M_SIZE * 0.5);
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist) continue;
    const toX = cx - px;
    const toZ = cz - pz;
    const len = Math.hypot(toX, toZ) || 1;
    const dot = (toX * fx + toZ * fz) / len;
    // Favor cells directly ahead of the car (up to 380m priority bonus)
    const score = dist - Math.max(0, dot) * 380;
    list.push({ ...c, dist, score });
  }
  list.sort((a, b) => a.score - b.score);
  return list;
}

function elevationColorRGB(relM, slopePct, aspectShade = 1.0) {
  // Rich natural Sayama hills / Kanto plain vertex shading with contour & directional slope relief.
  const h = clamp((relM + 10) / 70, 0, 1);
  const s = clamp(slopePct / 16, 0, 1);
  // Deep cool valley woodland -> lush sunlit mid-slope -> warm ridge meadow
  let r = (0.24 + h * 0.16 - s * 0.06) * aspectShade;
  let g = (0.39 + h * 0.11 - s * 0.09) * aspectShade;
  let b = (0.21 + h * 0.06 - s * 0.06) * aspectShade;
  // Soft 5m contour darkening for immediate topographic readability
  const mod5 = Math.abs((((relM % 5) + 5) % 5) - 2.5);
  const contour = mod5 > 2.30 ? 0.91 : 1.0;
  // Steeper embankment cuts take on warm loamy Kanto earth tones
  if (slopePct > 10) {
    const k = clamp((slopePct - 10) / 16, 0, 0.62);
    r = r * (1 - k) + 0.44 * aspectShade * k;
    g = g * (1 - k) + 0.37 * aspectShade * k;
    b = b * (1 - k) + 0.27 * aspectShade * k;
  }
  return [clamp(r * contour, 0, 1), clamp(g * contour, 0, 1), clamp(b * contour, 0, 1)];
}

/**
 * 5m地形ストリーミング＆近景地形メッシュ生成器
 */
export function createTerrain5m(THREE, parent, { getCoarseGroundY, pbr, onCellLoaded, onCellReleased } = {}) {
  const group = new THREE.Group();
  group.name = 'tokorozawa_terrain_5m';
  parent.add(group);

  const baseUrl = new URL('../assets/map/terrain-5m/', import.meta.url).href;
  const resident = new Map(); // key -> { gx, gz, cm, mesh, pinned }
  const scanGate = createStreamScanGate({ trackHeading: true });
  const loading = new Map();  // key -> AbortController
  const inflight = new Map(); // key -> Promise<boolean>
  const failed = new Map();   // key -> retryAt ms
  let cellMeta = [];
  let cellSet = new Set();
  let ready = false;
  let disposed = false;
  let isNight = false;
  let loadedCount = 0;
  let evictedCount = 0;

  // Vertex-colored matte terrain mesh enriched with MatSynth meadow albedo & normal maps
  const meadow = pbr?.sets?.ms_terrain_meadow || null;
  const visualMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: meadow?.map || null,
    normalMap: meadow?.normalMap || null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.10,
    emissive: '#121814',
    emissiveIntensity: 0.06,
  });

  function isCoveredBy4kmOrtho(gx, gz) {
    // 4km aerial ortho mesh covers [-2000..+2000]^2 -> cells gx,gz in [-2..1].
    // Inside this range mihara_outer_ortho_terrain deforms directly to 5m instead of double-rendering.
    return gx >= -2 && gx <= 1 && gz >= -2 && gz <= 1;
  }

  function buildVisualMesh(gx, gz, cm) {
    // Outside 4km ortho, render a shaded 5m-sampled mesh at 10m grid spacing (101x101 = 20k tris)
    // so Sayama hills, valley walls, and road cuts look crisp right under the car!
    if (isCoveredBy4kmOrtho(gx, gz)) return null;
    const seg = 100;
    const geo = new THREE.PlaneGeometry(TERRAIN_5M_SIZE, TERRAIN_5M_SIZE, seg, seg);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position;
    const colArr = new Float32Array(pos.count * 3);
    const cx = gx * TERRAIN_5M_SIZE + TERRAIN_5M_SIZE * 0.5;
    const cz = gz * TERRAIN_5M_SIZE + TERRAIN_5M_SIZE * 0.5;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const rel = viaductGround(wx,wz,sampleTerrain5mCell(cm, gx, gz, wx, wz));
      const hx = viaductGround(wx+5,wz,sampleTerrain5mCell(cm, gx, gz, wx + 5, wz));
      const hz = viaductGround(wx,wz+5,sampleTerrain5mCell(cm, gx, gz, wx, wz + 5));
      const dx = (hx - rel) / 5;
      const dz = (hz - rel) / 5;
      const slopePct = Math.hypot(dx, dz) * 100;
      // Subtle sun-facing relief shading aligned with noon oblique sunDir (0.46, 0.58, -0.67)
      const aspectShade = clamp(1.0 + (-dx * 0.46 + dz * 0.67) * 0.85, 0.80, 1.18);
      const [r, g, b] = elevationColorRGB(rel, slopePct, aspectShade);
      const ao=deckShade(wx,wz);
      colArr[i * 3] = r*ao;
      colArr[i * 3 + 1] = g*ao;
      colArr[i * 3 + 2] = b*ao;
      // Tuck well beneath 6m-subdivided slope roads so steep triangles never poke through asphalt
      pos.setY(i, rel - 0.38);
    }
    cutKyujoRoadIntrusions(pos,gx,gz,seg,(x,z)=>sampleTerrain5mCell(cm,gx,gz,x,z));
    geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, visualMat);
    mesh.position.set(cx, 0, cz);
    mesh.name = `terrain_5m_mesh_${gx}_${gz}`;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  function hasCellData(gx, gz) {
    return resident.has(`${gx}_${gz}`);
  }

  /**
   * 5m実地形の標高を返す。セル未ロード時は null。
   * 隣接セルが未ロードの辺だけ TERRAIN_5M_BLEND(28m) 幅で粗いDEMへ滑らかに接続し、段差を防ぐ。
   */
  function sampleGroundY(x, z, coarseFallbackY = null) {
    const gx = Math.floor(x / TERRAIN_5M_SIZE);
    const gz = Math.floor(z / TERRAIN_5M_SIZE);
    const rec = resident.get(`${gx}_${gz}`);
    if (!rec) return null;
    const h = sampleTerrain5mCell(rec.cm, gx, gz, x, z);
    if (coarseFallbackY === null && !getCoarseGroundY) return h;

    const lx = x - gx * TERRAIN_5M_SIZE;
    const lz = z - gz * TERRAIN_5M_SIZE;
    let w = 1.0;
    if (lx < TERRAIN_5M_BLEND && !hasCellData(gx - 1, gz)) {
      w = Math.min(w, lx / TERRAIN_5M_BLEND);
    }
    if (lx > TERRAIN_5M_SIZE - TERRAIN_5M_BLEND && !hasCellData(gx + 1, gz)) {
      w = Math.min(w, (TERRAIN_5M_SIZE - lx) / TERRAIN_5M_BLEND);
    }
    if (lz < TERRAIN_5M_BLEND && !hasCellData(gx, gz - 1)) {
      w = Math.min(w, lz / TERRAIN_5M_BLEND);
    }
    if (lz > TERRAIN_5M_SIZE - TERRAIN_5M_BLEND && !hasCellData(gx, gz + 1)) {
      w = Math.min(w, (TERRAIN_5M_SIZE - lz) / TERRAIN_5M_BLEND);
    }
    if (w >= 0.999) return h;
    const s = w * w * (3 - 2 * w);
    const coarse = coarseFallbackY !== null ? coarseFallbackY : getCoarseGroundY(x, z);
    return coarse + (h - coarse) * s;
  }

  function releaseCell(key) {
    const rec = resident.get(key);
    if (!rec) return;
    if (rec.mesh) {
      rec.mesh.removeFromParent();
      rec.mesh.geometry?.dispose();
    }
    resident.delete(key);
    evictedCount++;
    if (onCellReleased) onCellReleased(key, rec.gx, rec.gz);
  }

  fetch(`${baseUrl}index.json?v=2`)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((idx) => {
      if (disposed) return;
      cellMeta = idx.cells || [];
      cellSet = new Set(cellMeta.map((c) => c.key));
      ready = true;
    })
    .catch((err) => {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[terrain-5m] index load skipped:', err?.message || err);
      }
    });

  function loadCellByCoords(gx, gz, { pinned = false } = {}) {
    const key = `${gx}_${gz}`;
    const existing = resident.get(key);
    if (existing) {
      if (pinned) existing.pinned = true;
      return Promise.resolve(true);
    }
    if (inflight.has(key)) return inflight.get(key);
    const ac = new AbortController();
    loading.set(key, ac);
    const p = fetch(`${baseUrl}t${key}.bin?v=1`, { signal: ac.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => {
        if (disposed || ac.signal.aborted) return false;
        if (buf.byteLength !== TERRAIN_5M_BYTES) throw new Error(`bad size ${buf.byteLength}`);
        const cm = new Int16Array(buf);
        const mesh = buildVisualMesh(gx, gz, cm);
        resident.set(key, { gx, gz, cm, mesh, pinned });
        loadedCount++;
        if (onCellLoaded) onCellLoaded(key, gx, gz);
        return true;
      })
      .catch(() => {
        if (!ac.signal.aborted) failed.set(key, Date.now() + 8000);
        return false;
      })
      .finally(() => {
        loading.delete(key);
        inflight.delete(key);
        scanGate.invalidate();
      });
    inflight.set(key, p);
    return p;
  }

  let corePromise = null;
  function preloadCore() {
    if (corePromise) return corePromise;
    corePromise = Promise.allSettled(
      TERRAIN_5M_CORE_KEYS.map((key) => {
        const [gx, gz] = key.split('_').map(Number);
        return loadCellByCoords(gx, gz, { pinned: true });
      })
    ).then((results) => ({
      loaded: results.filter((r) => r.status === 'fulfilled' && r.value).length,
      total: TERRAIN_5M_CORE_KEYS.length,
    }));
    return corePromise;
  }

  return {
    isReady: () => ready,
    hasCell: (gx, gz) => resident.has(`${gx}_${gz}`),
    hasAnyInIndex: (gx, gz) => cellSet.has(`${gx}_${gz}`),
    preloadCore,
    sampleGroundY,
    setTimeOfDay(presetId) {
      isNight = presetId === 'night';
      if (presetId === 'night') {
        visualMat.color.set('#384742');
        visualMat.emissive.set('#141c1d');
        visualMat.emissiveIntensity = 0.28;
      } else if (presetId === 'evening') {
        visualMat.color.set('#cbb296');
        visualMat.emissive.set('#1f1a18');
        visualMat.emissiveIntensity = 0.14;
      } else if (presetId === 'morning') {
        visualMat.color.set('#d8e2cc');
        visualMat.emissive.set('#18201e');
        visualMat.emissiveIntensity = 0.12;
      } else {
        visualMat.color.set('#eef2e6');
        visualMat.emissive.set('#101612');
        visualMat.emissiveIntensity = 0.05;
      }
    },
    update(playerInfo) {
      if (!ready || disposed || !playerInfo) return;
      const now = Date.now();
      if (!scanGate.shouldScan(playerInfo, now)) return;
      const px = playerInfo.x;
      const pz = playerInfo.z;
      const yaw = playerInfo.carYaw ?? playerInfo.yaw ?? 0;
      const maxDist = (playerInfo.travelMode === 'fly' ? 2900 : 1950) + STREAM_MOVEMENT_M;
      const evictDist = (playerInfo.travelMode === 'fly' ? 3900 : 2750) + STREAM_MOVEMENT_M;

      const outside=(gx,gz)=>Math.hypot(
        Math.max(0,Math.abs(px-(gx+.5)*TERRAIN_5M_SIZE)-TERRAIN_5M_SIZE*.5),
        Math.max(0,Math.abs(pz-(gz+.5)*TERRAIN_5M_SIZE)-TERRAIN_5M_SIZE*.5)
      )>evictDist;
      // Fast travel can invalidate several requests at once. Do not let a
      // stale response build geometry or occupy a slot meant for this area.
      for(const [key,ac] of loading){
        if(!TERRAIN_5M_CORE_KEYS.includes(key)&&outside(...key.split('_').map(Number)))ac.abort();
      }
      let remainingEvictions=2;
      for(const [key,rec] of resident){
        if(rec.pinned||!outside(rec.gx,rec.gz))continue;
        if(remainingEvictions--===0){scanGate.invalidate();break;}
        releaseCell(key);
      }

      if (loading.size >= 3) return;
      const candidates = prioritizeTerrainCells(cellMeta, px, pz, yaw, maxDist)
        .filter(({ key }) => {
          if (resident.has(key) || loading.has(key)) return false;
          const retry = failed.get(key) || 0;
          if (retry <= now) return true;
          scanGate.retryAt(retry);
          return false;
        });

      for (const c of candidates.slice(0, 3 - loading.size)) {
        loadCellByCoords(c.gx, c.gz, { pinned: TERRAIN_5M_CORE_KEYS.includes(c.key) });
      }
    },
    fitVisualRoads(gx,gz,surfaces){
      const rec=resident.get(gx+'_'+gz),g=rec?.mesh?.geometry;
      if(!g||!surfaces.length)return;
      const pos=g.attributes.position,seg=100,step=TERRAIN_5M_SIZE/seg;
      const ox=gx*TERRAIN_5M_SIZE,oz=gz*TERRAIN_5M_SIZE;
      let dirty=false;
      for(const surface of surfaces)surface.visitTriangles(ox,oz,ox+TERRAIN_5M_SIZE,oz+TERRAIN_5M_SIZE,
        (ax,ay,az,bx,by,bz,cx,cy,cz)=>{
          // 6m road quads can intersect a rolling 10m terrain triangle in the
          // interior; sample across the real triangle, not just its corners.
          const subdivisions=Math.max(1,Math.ceil(Math.max(Math.abs(ax-bx),Math.abs(az-bz),
            Math.abs(cx-bx),Math.abs(cz-bz),Math.abs(ax-cx),Math.abs(az-cz))/1.75));
          for(let i=0;i<=subdivisions;i++)for(let j=0;j<=subdivisions-i;j++){
            const u=i/subdivisions,v=j/subdivisions;
            const x=ax+(bx-ax)*u+(cx-ax)*v,z=az+(bz-az)*u+(cz-az)*v;
            const y=ay+(by-ay)*u+(cy-ay)*v;
            if(lowerVisualGridAtRoad(pos,ox,oz,seg,step,x,z,y))dirty=true;
          }
        });
      if(dirty){pos.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();}
    },
    getStats: () => ({
      ready,
      cellCount: cellMeta.length,
      coreLoaded: TERRAIN_5M_CORE_KEYS.every((k) => resident.has(k)),
      resident: [...resident.keys()],
      loaded: loadedCount,
      evicted: evictedCount,
      night: isNight,
    }),
    dispose() {
      disposed = true;
      for (const ac of loading.values()) ac.abort();
      loading.clear();
      for (const key of [...resident.keys()]) releaseCell(key);
      visualMat.dispose();
      group.removeFromParent();
    },
  };
}
