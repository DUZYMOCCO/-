/**
 * 所沢ドライブシミュレータ 3D — 沿道レースプロップ＆狭山丘陵森林（BOB 1.3.3 + MatSynth）
 * ガードレール・デリネーター・カーブアーム街灯・針葉樹/広葉樹混交林を
 * 道路クリアランスを厳密に守りながらセル単位 InstancedMesh で超低ドローコール描画する。
 * generateRoadsideLayout は DOM/WebGL 非依存で単体テスト可能。
 */
import {fixture,fixtureFall} from './drive.js?v=74';
import { GLTFLoader } from '../vendor/r188/GLTFLoader.js';
import { inCountryShopClearance } from './country-roadside.js?v=67';
import { inPlacePlantingClearance } from './roadside-places.js?v=67';
import { inShopPlantingClearance } from './roadside-shops.js?v=67';
import { isInReservedZone } from './reserved-zones.js?v=67';
import { SITE } from './rural-site.js?v=67';
import { ARTERIAL_FESTIVAL_SITES, RURAL_SCENERY_SITES } from './world-scenery-sites.js?v=67';

import { STADIUM, inStadiumForest, cedarCards } from './stadium-forest.js?v=67';

const ALL_RURAL_EXCLUDE = [SITE, ...RURAL_SCENERY_SITES].map((s) => ({
  x: s.x, z: s.z, sin: Math.sin(s.yaw), cos: Math.cos(s.yaw),
  minS: s.first - 14, maxS: s.last + 14, halfT: 95,
}));
const ALL_FEST_EXCLUDE = ARTERIAL_FESTIVAL_SITES.map((s) => ({
  x: s.x, z: s.z, sin: Math.sin(s.yaw), cos: Math.cos(s.yaw),
  halfS: (s.length || 88) * 0.5 + 16, halfT: (s.halfW || 4) + 18,
}));

/**
 * 湯楽の里保護ゾーン・下富／広域田園＆森林・広域お祭り幹線の中かを判定（沿道プロップ誤配置防止）
 */
export function isInsideSceneryZone(x, z) {
  if (isInReservedZone(x, z, 20)) return true;
  for (let i = 0; i < ALL_RURAL_EXCLUDE.length; i++) {
    const r = ALL_RURAL_EXCLUDE[i];
    const dx = x - r.x, dz = z - r.z;
    if (Math.abs(dx) > 260 || Math.abs(dz) > 260) continue;
    const s = dx * r.sin + dz * r.cos;
    const t = -dx * r.cos + dz * r.sin;
    if (s >= r.minS && s <= r.maxS && Math.abs(t) <= r.halfT) return true;
  }
  for (let i = 0; i < ALL_FEST_EXCLUDE.length; i++) {
    const f = ALL_FEST_EXCLUDE[i];
    const dx = x - f.x, dz = z - f.z;
    if (Math.abs(dx) > 95 || Math.abs(dz) > 95) continue;
    const s = dx * f.sin + dz * f.cos;
    const t = -dx * f.cos + dz * f.sin;
    if (Math.abs(s) <= f.halfS && Math.abs(t) <= f.halfT) return true;
  }
  return false;
}

const CELL_SIZE = 1000;

function hash01(x, z, salt = 0) {
  let n = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

function distToSegSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function collectCellRoadSegs(gx, gz, majorRoads, cellRoads, pad = 24) {
  const x0 = gx * CELL_SIZE - pad;
  const x1 = (gx + 1) * CELL_SIZE + pad;
  const z0 = gz * CELL_SIZE - pad;
  const z1 = (gz + 1) * CELL_SIZE + pad;
  const segs = [];
  const pushPts = (pts, width, cls) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], az = pts[i][1];
      const bx = pts[i + 1][0], bz = pts[i + 1][1];
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1) continue;
      if (Math.max(az, bz) < z0 || Math.min(az, bz) > z1) continue;
      segs.push({ ax, az, bx, bz, halfW: (width || 6) * 0.5, cls: cls || 0 });
    }
  };
  for (const r of majorRoads || []) {
    if (r?.points?.length >= 2) pushPts(r.points, r.width, r.cls);
  }
  for (const r of cellRoads || []) {
    if (r?.points?.length >= 2) pushPts(r.points, r.width, r.cls);
  }
  return segs;
}

// Index coarse arterials once. Keep source order and resample the original
// segments in each requested cell so existing prop spacing is unchanged.
export function indexRoadsideArterials(majorRoads) {
  const byCell=new Map();
  for(const road of majorRoads){
    const occupied=new Set();
    const pts=road.points||[];
    for(let i=1;i<pts.length;i++){
      const [x,z]=pts[i-1],[u,v]=pts[i];
      const minX=Math.floor((Math.min(x,u)-24)/CELL_SIZE),maxX=Math.floor((Math.max(x,u)+24)/CELL_SIZE);
      const minZ=Math.floor((Math.min(z,v)-24)/CELL_SIZE),maxZ=Math.floor((Math.max(z,v)+24)/CELL_SIZE);
      for(let iz=minZ;iz<=maxZ;iz++)for(let ix=minX;ix<=maxX;ix++)
        occupied.add(ix+'_'+iz);
    }
    for(const k of occupied){
      if(!byCell.has(k))byCell.set(k,[]);
      byCell.get(k).push(road);
    }
  }
  return byCell;
}

function minClearance(px, pz, segs, skipSegIdx = -1, minMargin = 0) {
  let minGap = Infinity;
  for (let i = 0; i < segs.length; i++) {
    if (i === skipSegIdx) continue;
    const s = segs[i];
    if (Math.abs(px - (s.ax + s.bx) * 0.5) > Math.abs(s.bx - s.ax) * 0.5 + s.halfW + Math.max(18,minMargin)) continue;
    if (Math.abs(pz - (s.az + s.bz) * 0.5) > Math.abs(s.bz - s.az) * 0.5 + s.halfW + Math.max(18,minMargin)) continue;
    const d = Math.sqrt(distToSegSq(px, pz, s.ax, s.az, s.bx, s.bz));
    const gap = d - s.halfW;
    if (gap < minGap) minGap = gap;
    if (minGap < minMargin) return minGap;
  }
  return minGap;
}

/**
 * 1kmセル内の沿道レースプロップ（ガードレール・デリネーター・街灯・狭山丘陵の混交林）の配置を算出
 */
export function generateRoadsideLayout(gx, gz, majorRoads, cellRoads, getGroundY, opts = {}) {
  const xMin = gx * CELL_SIZE;
  const xMax = (gx + 1) * CELL_SIZE;
  const zMin = gz * CELL_SIZE;
  const zMax = (gz + 1) * CELL_SIZE;
  const isOuter4k = gx >= -2 && gx <= 1 && gz >= -2 && gz <= 1;
  const maxTrees = opts.maxTrees ?? (isOuter4k ? 56 : 240);
  const maxRails = opts.maxRails ?? (isOuter4k ? 140 : 280);
  const maxDelin = opts.maxDelin ?? 130;
  const maxLamps = opts.maxLamps ?? 48;

  const guardrails = [];
  const delineators = [];
  const lamps = [];
  const pines = [];
  const broadleaves = [];

  const segs = collectCellRoadSegs(gx, gz, majorRoads, cellRoads, 24);
  if (segs.length === 0) return { guardrails, delineators, lamps, pines, broadleaves };

  let accDelin = 0;
  let accLamp = 0;
  let lampSide = 1;
  let treeAttempts = 0;

  for (let si = 0; si < segs.length; si++) {
    const s = segs[si];
    if (s.cls < 1 && s.halfW < 3.4) continue; // major & wider collector roads
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len = Math.hypot(dx, dz);
    if (len < 6.0) continue;
    const ux = dx / len;
    const uz = dz / len;
    const rx = -uz; // right normal
    const rz = ux;
    const roadYaw = Math.atan2(ux, uz);

    const step = 4.0;
    const nSteps = Math.max(1, Math.floor(len / step));
    for (let k = 0; k < nSteps; k++) {
      const distAlong = (k + 0.5) * (len / nSteps);
      const cx = s.ax + ux * distAlong;
      const cz = s.az + uz * distAlong;
      if (cx < xMin || cx >= xMax || cz < zMin || cz >= zMax) continue;
      // Avoid 1km detailed Mihara core (handled by avenue.js & roadside-details.js)
      if (Math.max(Math.abs(cx), Math.abs(cz)) < 512) continue;
      // Strictly keep 所沢温泉 湯楽の里, Shimotomi, rural/forest & festival corridors clear of stray props
      if (isInsideSceneryZone(cx, cz)) continue;

      const y0 = getGroundY(cx - ux * 2.0, cz - uz * 2.0);
      const y1 = getGroundY(cx + ux * 2.0, cz + uz * 2.0);
      const grade = Math.abs(y1 - y0) / 4.0;
      const slopePitch = Math.atan2(y1 - y0, 4.0);
      const placeRailHere = !isOuter4k || grade >= 0.024;

      if (placeRailHere && guardrails.length < maxRails) {
        const railOff = s.halfW + 0.58;
        for (const side of [-1, 1]) {
          if (guardrails.length >= maxRails) break;
          const px = cx + rx * side * railOff;
          const pz = cz + rz * side * railOff;
          // Ensure clear of intersecting/other roads so junctions stay wide open
          if (minClearance(px, pz, segs, si, 0.52) < 0.52) continue;
          const py = getGroundY(cx, cz) + 0.08;
          // YXZ Euler: local +Z has y = -sin(pitch). For side=-1 (+Z=+u) use -slopePitch; for side=+1 (+Z=-u) use +slopePitch.
          const yaw = side > 0 ? roadYaw + Math.PI : roadYaw;
          const pitch = side > 0 ? slopePitch : -slopePitch;
          guardrails.push({ x: px, y: py, z: pz, yaw, pitch });
        }
      }

      // Delineators every ~16m (tighter on steeper slopes)
      accDelin += step;
      const delinGap = grade >= 0.03 ? 12 : 18;
      if (accDelin >= delinGap && delineators.length < maxDelin) {
        accDelin = 0;
        const dOff = s.halfW + 0.72;
        for (const side of [-1, 1]) {
          if (delineators.length >= maxDelin) break;
          const px = cx + rx * side * dOff;
          const pz = cz + rz * side * dOff;
          if (minClearance(px, pz, segs, si, 0.52) < 0.52) continue;
          const py = getGroundY(px, pz);
          const yaw = side > 0 ? roadYaw + Math.PI : roadYaw;
          delineators.push({ x: px, y: py, z: pz, yaw });
        }
      }

      // Sleek curved-arm highway LED streetlights every ~48m alternating sides
      accLamp += step;
      if (accLamp >= 48 && lamps.length < maxLamps) {
        accLamp = 0;
        lampSide = -lampSide;
        const lOff = s.halfW + 1.25;
        const px = cx + rx * lampSide * lOff;
        const pz = cz + rz * lampSide * lOff;
        if (minClearance(px, pz, segs, si, 0.85) >= 0.85) {
          const py = getGroundY(px, pz);
          // Lamp arm extends along local +X toward road center
          lamps.push({ x: px, y: py, z: pz, yaw: lampSide > 0 ? roadYaw + Math.PI : roadYaw });
        }
      }

      // Roadside treeline & hillside clusters
      if (pines.length + broadleaves.length < maxTrees && k % 2 === 0) {
        treeAttempts++;
        const side = treeAttempts % 2 === 0 ? 1 : -1;
        const r = hash01(cx, cz, 11);
        if (isOuter4k && r > 0.35) continue;
        const off = s.halfW + 4.8 + hash01(cx, cz, 23) * (isOuter4k ? 5.5 : 28.0);
        const px = cx + rx * side * off;
        const pz = cz + rz * side * off;
        if (px < xMin || px >= xMax || pz < zMin || pz >= zMax) continue;
        if (Math.max(Math.abs(px), Math.abs(pz)) < 520 || inShopPlantingClearance(px,pz) || inPlacePlantingClearance(px,pz) || inCountryShopClearance(px,pz,1)) continue;
        if (minClearance(px, pz, segs, -1, 4.0) < 4.0) continue;
        const py = getGroundY(px, pz);
        const scale = 0.85 + hash01(px, pz, 31) * 0.62;
        const yaw = hash01(px, pz, 47) * Math.PI * 2;
        const tint = hash01(px, pz, 59);
        const item = { x: px, y: py, z: pz, scale, yaw, tint };
        if (isOuter4k ? tint > 0.65 : tint > 0.32) pines.push(item);
        else broadleaves.push(item);
      }
    }
  }

  // Extra scattered woodland groves across Sayama hills (outside 4km ortho)
  if (!isOuter4k && pines.length + broadleaves.length < maxTrees) {
    const target = maxTrees - (pines.length + broadleaves.length);
    for (let i = 0; i < target * 2 && pines.length + broadleaves.length < maxTrees; i++) {
      const px = xMin + 24 + hash01(gx * 17 + i, gz * 31 + i, 71) * (CELL_SIZE - 48);
      const pz = zMin + 24 + hash01(gz * 29 + i, gx * 13 + i, 83) * (CELL_SIZE - 48);
      if (isInsideSceneryZone(px, pz) || inShopPlantingClearance(px,pz) || inPlacePlantingClearance(px,pz) || inCountryShopClearance(px,pz,1)) continue;
      if (minClearance(px, pz, segs, -1, 6.2) < 6.2) continue;
      const py = getGroundY(px, pz);
      const scale = 0.90 + hash01(px, pz, 97) * 0.85;
      const yaw = hash01(px, pz, 103) * Math.PI * 2;
      const tint = hash01(px, pz, 113);
      if (tint > 0.28) pines.push({ x: px, y: py, z: pz, scale, yaw, tint });
      else broadleaves.push({ x: px, y: py, z: pz, scale, yaw, tint });
    }
  }

  return { guardrails, delineators, lamps, pines, broadleaves };
}

/**
 * 3D沿道プロップ＆狭山丘陵森林マネージャ
 */
// Groups of cedars on a few hillsides, with clear gaps between them.
export function stadiumGrove(gx,gz,major,roads,getY,layout) {
  if(gx < -5 || gx > -4 || gz < -5 || gz > -4)return [];
  const segs=collectCellRoadSegs(gx,gz,major,roads,75);
  if(!segs.length)return [];
  const trees=[];
  for(let cluster=0;cluster<6;cluster++){
    const angle=cluster*Math.PI/3+.22, radius=126+(cluster%3)*47;
    const cx=STADIUM.x+Math.cos(angle)*radius, cz=STADIUM.z+Math.sin(angle)*radius;
    for(let i=0;i<11;i++){
      const x=cx+(hash01(cluster,i,132)-.5)*67, z=cz+(hash01(cluster,i,254)-.5)*55;
      if(Math.floor(x/1000)!==gx||Math.floor(z/1000)!==gz||!inStadiumForest(x,z)||isInsideSceneryZone(x,z))continue;
      const clearance=minClearance(x,z,segs,-1,33);
      if(clearance<33)continue;
      const y=getY(x,z);
      if(!Number.isFinite(y)||Math.abs(getY(x+3,z)-y)>2.1||Math.abs(getY(x,z+3)-y)>2.1)continue;
      if([layout.pines,layout.broadleaves,trees].some(group=>group.some(t=>(t.x-x)**2+(t.z-z)**2<5.5**2)))continue;
      trees.push({x,y,z,scale:.8+hash01(x,z,45)*.55,yaw:hash01(x,z,33)*Math.PI,tint:hash01(x,z,47)});
    }
  }
  return trees;
}

export function makeRoadsideBroadleafStem(THREE) {
  const stem=new THREE.CylinderGeometry(.095,.21,4.45,6);
  stem.translate(0,2.225,0);
  return stem;
}
export function createRoadsideScenery(THREE, parent, { getGroundY, pbr, getMajorRoads, getCellRoads, inShopApron } = {}) {
  const group = new THREE.Group();
  group.name = 'tokorozawa_roadside_race';
  parent.add(group);

  const cellMeshes = new Map(); // key -> Group
  const broken=new Map(), moving=new Set();
  const pendingCells = new Map(); // key -> { gx, gz }
  let arterialSource,arterialsByCell,builtCells=0;
  let geos = null; // { guardrail, delineator_post, delineator_ref, lamp_pole, lamp_head, pine_trunk, pine_crown }
  let broadGeo = null;
  const broadStem = makeRoadsideBroadleafStem(THREE);
  const forestMode = new URLSearchParams(globalThis.location?.search).get('forest');
  const enableForest=forestMode!=='old';
  const cedarMat = new THREE.MeshBasicMaterial({side:THREE.DoubleSide, alphaTest:.42});
  let cedarTex=null, cedarNear=null, cedarReady=false;
  function loadCedar(){
    cedarTex=new THREE.TextureLoader().load(new URL('../assets/avenue/stadium-cedar.webp',import.meta.url).href,()=>{
      if(disposed)return;
      cedarNear=cedarCards(THREE,3,5.7,1.9,9.65);
      cedarReady=true;
      for(const [key,cell] of [...cellMeshes])if(cell.userData.cedarCell)
        requestCell(key,cell.userData.gx,cell.userData.gz);
    },undefined,()=>{});
    cedarTex.colorSpace=THREE.SRGBColorSpace; cedarTex.anisotropy=2;
    cedarMat.map=cedarTex; cedarMat.needsUpdate=true;
  }
  let disposed = false;
  let isNight = false;

  const railMat = new THREE.MeshStandardMaterial({
    color: '#e5ebf2',
    normalMap: pbr?.sets?.ms_mill_steel?.normalMap || null,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughnessMap: pbr?.sets?.ms_mill_steel?.roughnessMap || null,
    roughness: 0.42,
    metalness: 0.38,
  });
  const delinPostMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.46, metalness: 0.08 });
  const delinRefMat = new THREE.MeshStandardMaterial({
    color: '#fb923c',
    emissive: '#f97316',
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.15,
  });
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.46, metalness: 0.55 });
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    emissive: '#fff4d6',
    emissiveIntensity: 0.25,
    roughness: 0.25,
    metalness: 0.2,
  });
  const pineTrunkMat = new THREE.MeshStandardMaterial({
    color: '#5c4433',
    normalMap: pbr?.sets?.ms_oak?.normalMap || null,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.94,
    metalness: 0.0,
  });
  const pineCrownMat = new THREE.MeshStandardMaterial({
    color: '#6b8562',
    roughness: 0.98,
    metalness: 0.0,
    envMapIntensity: 0.04,
  });
  const broadMat = new THREE.MeshLambertMaterial({
    color: '#b6c0aa',
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: 0.44,
  });

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const baseM=new THREE.Matrix4(), finalM=new THREE.Matrix4(), turn=new THREE.Matrix4(), axis=new THREE.Vector3();
  const bucketKey=(x,z)=>Math.floor(x/24)+'_'+Math.floor(z/24);
  function applyFall(rec,now){
    const {f,it,batches,hit}=rec;
    const fall=hit&&fixtureFall(hit.at,now,hit.distance,f.kind==='rail'?1.18:1.48);
    const travel=fall?.travel||0, x=f.x+(hit?.dx||0)*travel,z=f.z+(hit?.dz||0)*travel;
    const y=it.y+(fall?getGroundY(x,z)-getGroundY(f.x,f.z)+fall.rise-(f.kind==='rail'?.38*travel/hit.distance:0):0);
    if(fall)turn.makeRotationAxis(axis.set(hit.dz,0,-hit.dx),fall.tilt);
    for(const [mesh,i,original] of batches){
      baseM.fromArray(original);
      if(fall)finalM.copy(baseM).premultiply(turn).setPosition(x,y+(original[13]-it.y),z);
      else finalM.copy(baseM);
      mesh.setMatrixAt(i,finalM);mesh.instanceMatrix.needsUpdate=true;
    }
    return fall?.done;
  }
  function addBreakaways(cg,key,kind,tag,items,meshes,trunkOffset=0){
    if(!meshes.every(Boolean))return;
    const bounds=meshes[0].geometry;
    if(!bounds.boundingBox)bounds.computeBoundingBox();
    const dims=bounds.boundingBox;
    const rw=Math.max(.09,Math.min(.35,(dims.max.x-dims.min.x)*.45));
    const rl=kind==='rail'?Math.max(.8,(dims.max.z-dims.min.z)*.5):rw;
    for(let i=0;i<items.length;i++){
      const it=items[i], id=tag+'_'+it.x.toFixed(2)+'_'+it.z.toFixed(2);
      const hit=broken.get(id);
      const batches=meshes.map((mesh,part)=>{
        const index=part===0?i+trunkOffset:i;
        mesh.getMatrixAt(index,baseM);
        return [mesh,index,baseM.toArray()];
      });
      const rec={it,key,id,hit,batches};
      const f=rec.f=fixture(kind,it.x,it.z,rw*(it.scale||1),rl*(it.scale||1),(dx,dz,ev)=>{
        moving.delete(rec);
        if(!ev){rec.hit=null;broken.delete(id);applyFall(rec,performance.now());return;}
        rec.hit={dx,dz,at:performance.now(),distance:Math.min(3.2,.36+ev.speed*(kind==='wood'?.08:.12))};
        if(broken.size>=1024&&!broken.has(id))broken.delete(broken.keys().next().value);
        broken.set(id,rec.hit);moving.add(rec);
      },{breakaway:true,id});
      f.yaw=it.yaw;
      if(hit){f.broken=true;f.damage=.06;if(!applyFall(rec,performance.now()))moving.add(rec);}
      const cell=bucketKey(f.x,f.z), map=cg.userData.fixtures;
      if(!map.has(cell))map.set(cell,[]);
      map.get(cell).push(f);
    }
  }

  function requestCell(key,gx,gz){
    if(!disposed)pendingCells.set(key,{gx,gz});
  }

  function buildCellGroup(key,gx,gz) {
    if(disposed||!geos)return;
    releaseCell(key);
    const source=getMajorRoads?.()||[];
    if(source!==arterialSource){
      arterialSource=source;
      arterialsByCell=indexRoadsideArterials(source);
    }
    const major=arterialsByCell.get(key)||[];
    const cellSegs=getCellRoads?.(gx,gz)||[];
    builtCells++;
    const layout = generateRoadsideLayout(gx, gz, major, cellSegs, getGroundY);
    if(inShopApron)for(const name of Object.keys(layout)){
      layout[name]=layout[name].filter(p=>!inShopApron(p.x,p.z));
    }
    const cg = new THREE.Group();
    cg.name = `race_scenery_${key}`;
    cg.userData.fixtures=new Map();
    cg.userData.gx=gx; cg.userData.gz=gz;
    const pilot=enableForest?layout.pines.filter(p=>inStadiumForest(p.x,p.z)):[];
    cg.userData.cedarCell=pilot.length>0;
    if(pilot.length&&!cedarTex)loadCedar();

    const mkInst = (geo, mat, items, applyFn, name, frustumCulled = false) => {
      if (!geo || items.length === 0) return;
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      im.name = name;
      im.receiveShadow = true;
      im.frustumCulled = frustumCulled; // broadleaf pairs also cull off-screen cells
      for (let i = 0; i < items.length; i++) {
        applyFn(im, i, items[i]);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere?.();
      cg.add(im);
      return im;
    };

    const rails=mkInst(geos.guardrail, railMat, layout.guardrails, (im, i, it) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.pitch || 0, it.yaw, 0, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }, `gr_${key}`);

    const posts=mkInst(geos.delineator_post, delinPostMat, layout.delineators, (im, i, it) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }, `dp_${key}`);

    const refs=mkInst(geos.delineator_ref, delinRefMat, layout.delineators, (im, i, it) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }, `dr_${key}`);

    mkInst(geos.lamp_pole, lampPoleMat, layout.lamps, (im, i, it) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }, `lp_${key}`);

    mkInst(geos.lamp_head, lampHeadMat, layout.lamps, (im, i, it) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }, `lh_${key}`);

    const regular=cedarReady&&pilot.length?layout.pines.filter(p=>!inStadiumForest(p.x,p.z)):layout.pines;
    const placeTrunk=(im,i,it)=>{
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(it.scale, it.scale, it.scale);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    };
    const mapped=regular!==layout.pines;
    const backing=mapped?stadiumGrove(gx,gz,major,cellSegs,getGroundY,layout):[];
    const cedars=mapped?pilot.concat(backing):[];
    const trunks=mkInst(geos.pine_trunk,pineTrunkMat,mapped?regular.concat(cedars):regular,placeTrunk,`pt_${key}`);

    const crowns=mkInst(geos.pine_crown, pineCrownMat, regular, (im, i, it) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.yaw, 0);
      dummy.scale.set(it.scale, it.scale * (0.94 + it.tint * 0.18), it.scale);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      // Deep evergreen Japanese cedar / cypress tones (sRGB hex matches broadleaves nicely)
      const pinePalette = ['#234424', '#2a5228', '#1e3c20', '#31592b', '#264926'];
      color.set(pinePalette[Math.floor(it.tint * pinePalette.length) % pinePalette.length]);
      im.setColorAt(i, color);
    }, `pc_${key}`);

    addBreakaways(cg,key,'rail','gr',layout.guardrails,[rails]);
    addBreakaways(cg,key,'pole','post',layout.delineators,[posts,refs]);
    addBreakaways(cg,key,'wood','pine',regular,[trunks,crowns]);
    if(mapped){
      const crown=mkInst(cedarNear,cedarMat,cedars,(im,i,it)=>{
        placeTrunk(im,i,it);
        color.setRGB(.80+it.tint*.18,.88+it.tint*.12,.74+it.tint*.20);
        im.setColorAt(i,color);
      },`cedar-crown-near-${key}`,true);
      crown.receiveShadow=false;
      addBreakaways(cg,key,'wood','pine',cedars,[trunks,crown],regular.length);
    }
    if (broadGeo && layout.broadleaves.length > 0) {
      const placeBroadleaf = (im, i, it) => {
        dummy.position.set(it.x, it.y - 0.15, it.z);
        dummy.rotation.set(0, it.yaw, 0);
        dummy.scale.setScalar(it.scale * 1.15);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      };
      // The far/mid GLB geometry is foliage-only; use the same stand-in stem as the avenue LOD.
      const bt=mkInst(broadStem, pineTrunkMat, layout.broadleaves, placeBroadleaf, `bt_${key}`, true);
      const bc=mkInst(broadGeo, broadMat, layout.broadleaves, (im, i, it) => {
        placeBroadleaf(im, i, it);
        color.setRGB(0.75 + it.tint * 0.25, 0.85 + it.tint * 0.18, 0.65 + it.tint * 0.12);
        im.setColorAt(i, color);
      }, `bc_${key}`, true);
      addBreakaways(cg,key,'wood','broad',layout.broadleaves,[bt,bc]);
    }

    if (cg.children.length > 0) {
      group.add(cg);
      cellMeshes.set(key, cg);
    }
  }

  function releaseCell(key) {
    pendingCells.delete(key);
    const cg = cellMeshes.get(key);
    if (!cg) return;
    for(const rec of moving)if(rec.key===key)moving.delete(rec);
    cg.removeFromParent();
    for(const mesh of cg.children)mesh.dispose?.();
    cellMeshes.delete(key);
  }

  const loader = new GLTFLoader();
  const propsUrl = new URL('../assets/models/roadside_race_bob.glb?v=37', import.meta.url).href;
  loader.load(propsUrl, ({ scene }) => {
    const map = {};
    scene.traverse((m) => {
      if (!m.isMesh) return;
      map[m.name] = m.geometry;
      m.material?.dispose?.();
      if (disposed) m.geometry?.dispose?.();
    });
    if (disposed) return;
    geos = map;
  }, undefined, () => {});

  const broadUrl = new URL('../assets/avenue/spreading.glb', import.meta.url).href;
  const sprayUrl = new URL('../assets/avenue/spray.webp', import.meta.url).href;
  const sprayTex = new THREE.TextureLoader().load(sprayUrl);
  sprayTex.colorSpace = THREE.SRGBColorSpace;
  broadMat.map = sprayTex;
  loader.load(broadUrl, ({ scene }) => {
    scene.traverse((m) => {
      if (!m.isMesh) return;
      if (m.name === 'far' || m.name === 'mid') {
        if (!broadGeo || m.name === 'far') broadGeo = m.geometry;
        else m.geometry?.dispose?.();
      } else {
        m.geometry?.dispose?.();
      }
      m.material?.dispose?.();
    });
  }, undefined, () => {});

  return {
    refreshCell: requestCell,
    stats:()=>({pending:pendingCells.size,resident:cellMeshes.size,built:builtCells}),
    nearbyFixtures(x,z){
      const out=[], pad=13;
      for(let gx=Math.floor((x-pad)/1000);gx<=Math.floor((x+pad)/1000);gx++)
        for(let gz=Math.floor((z-pad)/1000);gz<=Math.floor((z+pad)/1000);gz++){
          const map=cellMeshes.get(gx+'_'+gz)?.userData.fixtures;
          if(!map)continue;
          for(let a=Math.floor((x-pad)/24);a<=Math.floor((x+pad)/24);a++)
            for(let b=Math.floor((z-pad)/24);b<=Math.floor((z+pad)/24);b++)
              for(const f of map.get(a+'_'+b)||[])
                if(!f.broken&&Math.abs(f.x-x)<pad&&Math.abs(f.z-z)<pad)out.push(f);
        }
      return out;
    },
    update(player){
      if(geos && pendingCells.size){
        let next,dist=Infinity;
        for(const [key,cell] of pendingCells){
          const d=player?Math.hypot((cell.gx+.5)*CELL_SIZE-player.x,(cell.gz+.5)*CELL_SIZE-player.z):0;
          if(d<dist){next=[key,cell];dist=d;}
        }
        if(next){
          const [key,{gx,gz}]=next;
          pendingCells.delete(key);
          buildCellGroup(key,gx,gz);
        }
      }
      if(!moving.size)return;
      const now=performance.now();
      for(const rec of moving)if(applyFall(rec,now))moving.delete(rec);
    },
    restoreFixtures(){
      for(const g of cellMeshes.values())for(const fs of g.userData.fixtures.values())for(const f of fs)f.reset();
      moving.clear();broken.clear();
    },
    releaseCell,
    setTimeOfDay(presetId) {
      isNight = presetId === 'night';
      const isEve = presetId === 'evening';
      lampHeadMat.emissiveIntensity = isNight ? 2.6 : isEve ? 1.5 : 0.12;
      delinRefMat.emissiveIntensity = isNight ? 2.0 : isEve ? 1.15 : 0.45;
      pineCrownMat.color.set(isNight ? '#26342b' : isEve ? '#6e6a56' : '#6b8562');
      cedarMat.color.set(isNight?'#374542':isEve?'#c4a987':'#d4e0c3');
      railMat.color.set(isNight ? '#9fb0c4' : isEve ? '#e6d8cc' : '#e5ebf2');
    },
    getCellCount: () => cellMeshes.size,
    dispose() {
      disposed = true;
      for (const key of [...cellMeshes.keys()]) releaseCell(key);
      pendingCells.clear();
      arterialsByCell?.clear();
      arterialSource=null;
      if (geos) {
        Object.values(geos).forEach((g) => g?.dispose?.());
        geos = null;
      }
      broadGeo?.dispose?.();
      broadStem.dispose();
      broadGeo = null;
      moving.clear();broken.clear();
      sprayTex.dispose();
      cedarNear?.dispose(); cedarTex?.dispose(); cedarMat.dispose();
      [railMat, delinPostMat, delinRefMat, lampPoleMat, lampHeadMat, pineTrunkMat, pineCrownMat, broadMat].forEach((m) => m.dispose());
      group.removeFromParent();
    },
  };
}
