import { kyujoRoadBlend } from './terrain-5m.js?v=67';
import { deckShade,viaductRoadWeight, needsShinGuardRoadDetail, tessellateGuardSurface } from './railway-grade.js?v=67';
import { createStreamScanGate, STREAM_MOVEMENT_M } from './stream-scan.js?v=67';

/**
 * 僕、アルバイトォォ！3D — 所沢市全域 道路網・鉄道・地形ストリーミング（v4.11.0）
 * 4km四方（±2,000m）の外側に広がる所沢市165町丁の実在道路・鉄道・200m標高を
 * 低ドローコール（常駐幹線3メッシュ＋周辺1kmセルのオンデマンド取得＆解放）で描画する。
 * sampleCityDem / blendCityElevation / findNearestRoadPose は DOM / WebGL 非依存で単体テスト可能。
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 全市200m DEMグリッドの双線形補間（範囲外は端へクランプ）
 */
export function sampleCityDem(dem, x, z) {
  if (!dem || !dem.cm || !dem.nx || !dem.nz) return 0;
  const { x0, z0, nx, nz, step, cm } = dem;
  const fx = clamp((x - x0) / step, 0, nx - 1.0001);
  const fz = clamp((z - z0) / step, 0, nz - 1.0001);
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const h00 = cm[iz * nx + ix];
  const h10 = cm[iz * nx + ix + 1];
  const h01 = cm[(iz + 1) * nx + ix];
  const h11 = cm[(iz + 1) * nx + ix + 1];
  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return (hx0 + (hx1 - hx0) * tz) * 0.01;
}

/**
 * 4km地形（±1860m）と全市200m DEM（±2000m外側）を滑らかに接続（段差0.00m）
 */
export function blendCityElevation(x, z, outerHeight, cityHeight) {
  const m = Math.max(Math.abs(x), Math.abs(z));
  if (m <= 1860) return outerHeight(x, z);
  if (m >= 2000) return cityHeight(x, z);
  const t = (m - 1860) / 140;
  const s = t * t * (3 - 2 * t);
  const a = outerHeight(x, z);
  const b = cityHeight(x, z);
  return a + (b - a) * s;
}

/**
 * 道路リスト（{ points, width }[]）から指定座標に最も近い路面座標と走行方位 yaw を返す
 */
export function findNearestRoadPose(roads, x, z) {
  let bestD2 = Infinity;
  let best = null;
  if (!Array.isArray(roads)) return null;
  for (let i = 0; i < roads.length; i++) {
    const rd = roads[i];
    const pts = rd?.points;
    if (!pts || pts.length < 2) continue;
    for (let j = 0; j < pts.length - 1; j++) {
      const ax = pts[j][0], az = pts[j][1];
      const bx = pts[j + 1][0], bz = pts[j + 1][1];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-4) continue;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
      const px = ax + dx * t;
      const pz = az + dz * t;
      const d2 = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (d2 < bestD2) {
        bestD2 = d2;
        const len = Math.sqrt(l2);
        const ux = dx / len, uz = dz / len;
        best = {
          x: px,
          z: pz,
          yaw: Math.atan2(ux, uz),
          width: rd.width || 6,
          dist: Math.sqrt(d2),
        };
      }
    }
  }
  return best;
}

// Query the same indexed triangles the renderer uses. Grid bins retain only
// triangle offsets and are prepared once per streamed mesh; no per-frame raycast.
export function indexRoadSurface(geometry, size=24) {
  if (!geometry) return null;
  const pos=geometry.attributes.position, idx=geometry.index.array, grid=new Map();
  const key=(i,j)=>i+65536*j;
  for(let t=0;t<idx.length;t+=3){
    const a=idx[t],b=idx[t+1],c=idx[t+2];
    const x0=Math.floor(Math.min(pos.getX(a),pos.getX(b),pos.getX(c))/size);
    const x1=Math.floor(Math.max(pos.getX(a),pos.getX(b),pos.getX(c))/size);
    const z0=Math.floor(Math.min(pos.getZ(a),pos.getZ(b),pos.getZ(c))/size);
    const z1=Math.floor(Math.max(pos.getZ(a),pos.getZ(b),pos.getZ(c))/size);
    for(let iz=z0;iz<=z1;iz++)for(let ix=x0;ix<=x1;ix++){
      const k=key(ix,iz);
      let bin=grid.get(k);
      if(!bin)grid.set(k,bin=[]);
      bin.push(t);
    }
  }
  function sample(x,z){
    const bin=grid.get(key(Math.floor(x/size),Math.floor(z/size)));
    if(!bin)return null;
    let best=-Infinity;
    for(const t of bin){
      const a=idx[t],b=idx[t+1],c=idx[t+2], ax=pos.getX(a),az=pos.getZ(a);
      const bx=pos.getX(b)-ax,bz=pos.getZ(b)-az,cx=pos.getX(c)-ax,cz=pos.getZ(c)-az;
      const vx=x-ax,vz=z-az,den=bx*cz-bz*cx;
      if(Math.abs(den)<1e-7)continue;
      const u=(vx*cz-vz*cx)/den,v=(bx*vz-bz*vx)/den;
      if(u<-.00001||v<-.00001||u+v>1.00001)continue;
      const ay=pos.getY(a);
      best=Math.max(best,ay+(pos.getY(b)-ay)*u+(pos.getY(c)-ay)*v);
    }
    return Number.isFinite(best)?best:null;
  }
  function visitTriangles(x0,z0,x1,z1,emit){
    const seen=new Set();
    for(let iz=Math.floor(z0/size);iz<=Math.floor(z1/size);iz++)
      for(let ix=Math.floor(x0/size);ix<=Math.floor(x1/size);ix++){
        const bin=grid.get(key(ix,iz));
        if(!bin)continue;
        for(const t of bin){
          if(seen.has(t))continue;
          seen.add(t);
          const a=idx[t],b=idx[t+1],c=idx[t+2];
          emit(pos.getX(a),pos.getY(a),pos.getZ(a),pos.getX(b),pos.getY(b),pos.getZ(b),pos.getX(c),pos.getY(c),pos.getZ(c));
        }
      }
  }
  return {sample,visitTriangles};
}

// A bend has one cross-section shared by both adjacent ribbons. Clamping the
// miter avoids spikes on U-turns; the shared vertices also close vertical
// seams where a sharply banked road changes direction.
export function roadJointOffset(prev,corner,next,halfW) {
  const [x,z]=corner;
  const a=prev?[x-prev[0],z-prev[1]]:null,b=next?[next[0]-x,next[1]-z]:null;
  const len=a?Math.hypot(...a):0, len2=b?Math.hypot(...b):0;
  if(len<.6&&len2<.6)return [0,0];
  const ux=len>=.6?a[0]/len:b[0]/len2,uz=len>=.6?a[1]/len:b[1]/len2;
  const vx=len2>=.6?b[0]/len2:ux,vz=len2>=.6?b[1]/len2:uz;
  const nx=-uz-vz,nz=ux+vx,m=Math.hypot(nx,nz);
  if(m<.15)return [-uz*halfW,ux*halfW];
  const factor=halfW*Math.min(1.65,2/m)/m;
  return [nx*factor,nz*factor];
}

function makeBucket() {
  return { pos: [], nor: [], uv: [], idx: [] };
}

function pushQuad(b, p0, p1, p2, p3, u0, v0, u1, v1) {
  const s = b.pos.length / 3;
  b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
  b.nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  b.uv.push(u0, v0, u0, v1, u1, v1, u1, v0);
  // Winding (p0->p1->p2) has +Y upward normal for p0=L0, p1=R0, p2=R1, p3=L1
  b.idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
}

function buildMesh(THREE, b, mat, parent, name) {
  if (b.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geo.setIndex(b.idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  parent.add(mesh);
  return mesh;
}

// These overlapping fragments come from adjacent GSI vector tiles. Keep the
// surveyed centerline (including each bend), rather than drawing the other
// simplification as a second strip. Match full rows; leave future data alone
// if the reference alignment changes. Real side roads remain untouched.
const KYUJO_MAJOR_SPINE = [
  [8,1,-4370.7,-3779.1,-4366.6,-3772.2],
  [8,1,-4366.6,-3772.2,-4306,-3742.5,-4242.2,-3673.8,-4229.1,-3655.7,-4216.2,-3620.5,-4215.5,-3618.6],
  [8,1,-4215.5,-3618.6,-4204.1,-3607.2],
  [8,1,-4204.1,-3607.2,-4194.2,-3596.5,-4168.4,-3573.9,-4139.5,-3554.1,-4105.1,-3546],
  [8,1,-4105.1,-3546,-4085.2,-3542.2,-4071.9,-3536.3,-4059.7,-3526.4],
];
const KYUJO_REDUNDANT = [
  [8,1,-4230.3,-3658,-4216.2,-3620.5,-4215.5,-3618.6],
  [8,1,-4204.1,-3607.2,-4181.3,-3585.2],
];

export function normalizeKyujoMajorRows(rows = []) {
  const spine = KYUJO_MAJOR_SPINE.map(r => r.join(','));
  const keys = rows.map(r => r.join(','));
  if (!spine.every(k => keys.includes(k))) return rows;
  const consumed = new Set([...spine, ...KYUJO_REDUNDANT.map(r => r.join(','))]);
  const joined = [8, 1, ...KYUJO_MAJOR_SPINE.flatMap((r, i) => r.slice(i ? 4 : 2))];
  let inserted = false;
  return rows.flatMap((r, i) => {
    if (!consumed.has(keys[i])) return [r];
    if (inserted) return [];
    inserted = true;
    return [joined];
  });
}

function decodeMajor(rows) {
  const out = [];
  for (const r of normalizeKyujoMajorRows(rows || [])) {
    const pts = [];
    for (let i = 2; i < r.length; i += 2) pts.push([r[i], r[i + 1]]);
    if (pts.length >= 2) out.push({ width: r[0], cls: r[1], points: pts });
  }
  return out;
}

/**
 * 所沢市全域（4km外側）の常駐幹線・鉄道・1kmセル細街路＋地形ストリーミング
 */
export function createCityRoads(THREE, parent, getGroundY, mats, onMapChange, onRailReady, onRoadSurfaceChange) {
  const group = new THREE.Group();
  group.name = 'tokorozawa_city_roads';
  parent.add(group);

  let disposed = false;
  let ready = false;
  let data = null;
  let majorRoads = [];
  let railPolylines = [];
  let cellList = [];
  let cellSet = new Set();
  const cellGroups = new Map();
  const cellRoadsMap = new Map();
  const scanGate = createStreamScanGate();
  const loading = new Map();
  const failed = new Map();
  const major5mOverlays = new Map();
  const has5mCell = new Set();
  let majorRoadsMesh = null, coarseSurface=null;
  const minorSurfaces=new Map(), fineSurfaces=new Map();
  let majorLinesMesh = null;
  let loadedCount = 0;
  let evictedCount = 0;

  const baseUrl = new URL('../assets/map/city-roads/', import.meta.url).href;
  const shadedRoad=mats.roadMat.clone();
  shadedRoad.vertexColors=true;
  shadedRoad.color=mats.roadMat.color;
  function buildRoadSurface(b,root,name){
    const mesh=buildMesh(THREE,b,mats.roadMat,root,name);
    if(!mesh)return mesh;
    const p=mesh.geometry.attributes.position;
    let colors;
    for(let i=0;i<p.count;i++){
      const ao=deckShade(p.getX(i),p.getZ(i));
      if(ao===1)continue;
      colors??=new Uint8Array(3*p.count).fill(255);
      colors.fill(255*ao,i*3,i*3+3);
    }
    if(colors){
      mesh.geometry.setAttribute('color',new THREE.Uint8BufferAttribute(colors,3,true));
      mesh.material=shadedRoad;
    }
    return mesh;
  }
  const lineMat = new THREE.MeshBasicMaterial({
    color: '#f1f5f9',
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    emissive: '#1e293b',
    emissiveIntensity: 0.35,
    roughness: 0.62,
    metalness: 0.45,
  });

  function appendRoadRibbon(roadB, dashB, width, cls, pts, yOff, subLen = 28) {
    const halfW = width * 0.5;
    const joint=pts.map((p,i)=>roadJointOffset(pts[i-1],p,pts[i+1],halfW));
    for (let i = 0; i < pts.length - 1; i++) {
      const ax0 = pts[i][0], az0 = pts[i][1];
      const ax1 = pts[i + 1][0], az1 = pts[i + 1][1];
      const tLen = Math.hypot(ax1 - ax0, az1 - az0);
      if (tLen < 0.6) continue;
      const ux = (ax1 - ax0) / tLen, uz = (az1 - az0) / tLen;
      const [rxa,rza]=joint[i], [rxb,rzb]=joint[i+1];
      const steps = Math.max(1, Math.ceil(tLen / subLen));
      for (let s = 0; s < steps; s++) {
        // Join angled strips across the actual road width at each node.
        const ext=Math.min(1.3,halfW*.18)/tLen;
        const k0=s===0&&viaductRoadWeight(ax0,az0)>0?-ext:s/steps;
        const k1=s+1===steps&&viaductRoadWeight(ax1,az1)>0?1+ext:(s+1)/steps;
        const sx0 = ax0 + (ax1 - ax0) * k0, sz0 = az0 + (az1 - az0) * k0;
        const sx1 = ax0 + (ax1 - ax0) * k1, sz1 = az0 + (az1 - az0) * k1;
        const rx0=rxa+(rxb-rxa)*k0, rz0=rza+(rzb-rza)*k0;
        const rx1=rxa+(rxb-rxa)*k1, rz1=rza+(rzb-rza)*k1;
        const fineStadium = subLen === 6 && (kyujoRoadBlend(sx0, sz0) > 0 || kyujoRoadBlend(sx1, sz1) > 0);
        const gy = (x, z) => getGroundY(x, z) + (fineStadium ? yOff + (0.032-yOff)*kyujoRoadBlend(x,z) : yOff) - (yOff-.022)*viaductRoadWeight(x,z);
        const guardDetail=needsShinGuardRoadDetail(sx0,sz0,sx1,sz1);
        const deck=viaductRoadWeight((sx0+sx1)/2,(sz0+sz1)/2)>0;
        if(fineStadium||guardDetail||deck){
          // Across-width rows share an identical count and identical vertex
          // sampling even when adjacent miter lengths differ.
          const across=Math.max(1,Math.ceil(width/(guardDetail ? .8 : 1)));
          const along=Math.max(1,Math.ceil((tLen/steps)/(guardDetail ? .8 : 1)));
          const row=(t)=>{
            const x=sx0+(sx1-sx0)*t,z=sz0+(sz1-sz0)*t;
            const ox=rx0+(rx1-rx0)*t,oz=rz0+(rz1-rz0)*t;
            return Array.from({length:across+1},(_,i)=>{
              const f=2*i/across-1,px=x+ox*f,pz=z+oz*f;
              return [px,gy(px,pz),pz];
            });
          };
          let a=row(0);
          for(let j=1;j<=along;j++){
            const b=row(j/along);
            for(let i=0;i<across;i++)pushQuad(roadB,a[i],a[i+1],b[i+1],b[i],0,0,.14,.14);
            a=b;
          }
          continue;
        }
        pushQuad(
          roadB,
          [sx0-rx0,gy(sx0-rx0,sz0-rz0),sz0-rz0],
          [sx0+rx0,gy(sx0+rx0,sz0+rz0),sz0+rz0],
          [sx1+rx1,gy(sx1+rx1,sz1+rz1),sz1+rz1],
          [sx1-rx1,gy(sx1-rx1,sz1-rz1),sz1-rz1],
          0, 0, Math.hypot(sx1 - sx0, sz1 - sz0) / 10, halfW / 5
        );
      }
      if (dashB && cls >= 1 && tLen >= 10.0) {
        const nx = -uz * 0.14, nz = ux * 0.14;
        for (let d = 3.0; d + 4.5 < tLen; d += 11.0) {
          const px0 = ax0 + ux * d, pz0 = az0 + uz * d;
          const px1 = ax0 + ux * (d + 4.5), pz1 = az0 + uz * (d + 4.5);
          if (subLen === 6 && (kyujoRoadBlend(px0,pz0) > 0 || kyujoRoadBlend(px1,pz1) > 0)) {
            const lineY = (x,z) => getGroundY(x,z) + yOff + .09 + (.046-yOff-.09)*kyujoRoadBlend(x,z);
            tessellateGuardSurface([px0-nx,pz0-nz],[px0+nx,pz0+nz],[px1+nx,pz1+nz],[px1-nx,pz1-nz],lineY,
              (a,b,c,d)=>pushQuad(dashB,a,b,c,d,0,0,1,1),1);
            continue;
          }
          const ay = getGroundY(px0,pz0)+yOff+.09-(yOff+.046)*viaductRoadWeight(px0,pz0);
          const by = getGroundY(px1,pz1)+yOff+.09-(yOff+.046)*viaductRoadWeight(px1,pz1);
          pushQuad(
            dashB,
            [px0 - nx, ay, pz0 - nz],
            [px0 + nx, ay, pz0 + nz],
            [px1 + nx, by, pz1 + nz],
            [px1 - nx, by, pz1 - nz],
            0, 0, 1, 1
          );
        }
      }
    }
  }

  function buildCell(key, gx, gz, rows) {
    const cg = new THREE.Group();
    cg.name = `city_cell_${key}`;

    // 1. 郊外地面パッチ（4km内側へ潜らせてシームレス接続！5mメッシュがあるセルは非表示にして重ねない）
    const cx = gx * 1000 + 500;
    const cz = gz * 1000 + 500;
    const gGeo = new THREE.PlaneGeometry(1000, 1000, 24, 24);
    gGeo.rotateX(-Math.PI * 0.5);
    const pos = gGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const inside4k = Math.max(Math.abs(wx), Math.abs(wz)) < 1995;
      pos.setY(i, getGroundY(wx, wz) - (inside4k ? 0.55 : 0.22));
    }
    gGeo.computeVertexNormals();
    const gMesh = new THREE.Mesh(gGeo, mats.groundMat);
    gMesh.position.set(cx, 0, cz);
    gMesh.name = `city_ground_${key}`;
    if (has5mCell.has(key)) gMesh.visible = false;
    cg.add(gMesh);

    // 2. セル内の細街路＆生活道路（cls === 0 を中心に描画。5mセルでは6m分割で坂に追従！）
    const roadB = makeBucket();
    const dashB = makeBucket();
    const segs = [];
    const localSubLen = has5mCell.has(key) ? 6 : 16;
    for (const r of rows) {
      const w = r[0], cls = r[1], x0 = r[2], z0 = r[3], x1 = r[4], z1 = r[5];
      segs.push({ width: w, cls, points: [[x0, z0], [x1, z1]] });
      if (cls === 0) {
        appendRoadRibbon(roadB, null, w, cls, [[x0, z0], [x1, z1]], has5mCell.has(key) ? 0.16 : 0.055, localSubLen);
      }
    }
    const roadMesh=buildRoadSurface(roadB, cg, `city_roads_${key}`);
      minorSurfaces.set(key,indexRoadSurface(roadMesh?.geometry));
    buildMesh(THREE, dashB, lineMat, cg, `city_lines_${key}`);

    group.add(cg);
    cellGroups.set(key, cg);
    cellRoadsMap.set(key, segs);
    if (has5mCell.has(key)) rebuildMajor5mOverlay(key, gx, gz);
    else onRoadSurfaceChange?.(gx,gz);
    loadedCount++;
    if (onMapChange) onMapChange();
  }

  function rebuildMajor5mOverlay(key, gx, gz) {
    const old = major5mOverlays.get(key);
    if (old) {
      old.removeFromParent();
      old.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      major5mOverlays.delete(key);
    }
    fineSurfaces.delete(key);
    if (!majorRoads.length) return;
    const x0 = gx * 1000 - 20, x1 = (gx + 1) * 1000 + 20;
    const z0 = gz * 1000 - 20, z1 = (gz + 1) * 1000 + 20;
    const ov = new THREE.Group();
    ov.name = `city_major_5m_${key}`;
    const roadB = makeBucket();
    const dashB = makeBucket();
    for (const rd of majorRoads) {
      const pts = rd.points;
      let hit = false;
      for (let i = 0; i < pts.length; i++) {
        if (pts[i][0] >= x0 && pts[i][0] <= x1 && pts[i][1] >= z0 && pts[i][1] <= z1) { hit = true; break; }
      }
      if (!hit) continue;
      appendRoadRibbon(roadB, dashB, rd.width, rd.cls, pts, 0.24, 6);
      // Crisp white edge lines along 5m slope roads so hill contours pop while driving
      const halfW = rd.width * 0.5 - 0.18;
      const lineJoints=pts.map((p,i)=>roadJointOffset(pts[i-1],p,pts[i+1],halfW));
      for (const side of [-1, 1]) {
        for (let i = 0; i < pts.length - 1; i++) {
          const ax0 = pts[i][0], az0 = pts[i][1];
          const ax1 = pts[i + 1][0], az1 = pts[i + 1][1];
          const tLen = Math.hypot(ax1 - ax0, az1 - az0);
          if (tLen < 1.0) continue;
          const ux = (ax1 - ax0) / tLen, uz = (az1 - az0) / tLen;
          const [exa,eza]=lineJoints[i], [exb,ezb]=lineJoints[i+1];
          const nx = -uz * 0.09, nz = ux * 0.09;
          const steps = Math.max(1, Math.ceil(tLen / 6));
          for (let s = 0; s < steps; s++) {
            const k0 = s / steps, k1 = (s + 1) / steps;
            const px0 = ax0 + (ax1 - ax0) * k0 + side*(exa+(exb-exa)*k0), pz0 = az0 + (az1 - az0) * k0 + side*(eza+(ezb-eza)*k0);
            const px1 = ax0 + (ax1 - ax0) * k1 + side*(exa+(exb-exa)*k1), pz1 = az0 + (az1 - az0) * k1 + side*(eza+(ezb-eza)*k1);
            if (kyujoRoadBlend(px0,pz0) > 0 || kyujoRoadBlend(px1,pz1) > 0) {
              const lineY=(x,z)=>getGroundY(x,z)+.31+(.046-.31)*kyujoRoadBlend(x,z);
              tessellateGuardSurface([px0-nx,pz0-nz],[px0+nx,pz0+nz],[px1+nx,pz1+nz],[px1-nx,pz1-nz],lineY,
                (a,b,c,d)=>pushQuad(dashB,a,b,c,d,0,0,1,1),1);
              continue;
            }
            const ay = getGroundY(px0,pz0)+.31-.266*viaductRoadWeight(px0,pz0);
            const by = getGroundY(px1,pz1)+.31-.266*viaductRoadWeight(px1,pz1);
            pushQuad(dashB, [px0 - nx, ay, pz0 - nz], [px0 + nx, ay, pz0 + nz], [px1 + nx, by, pz1 + nz], [px1 - nx, by, pz1 - nz], 0, 0, 1, 1);
          }
        }
      }
    }
    const mesh=buildRoadSurface(roadB, ov, `city_major_5m_roads_${key}`);
    fineSurfaces.set(key,indexRoadSurface(mesh?.geometry));
    buildMesh(THREE, dashB, lineMat, ov, `city_major_5m_lines_${key}`);
    if (ov.children.length > 0) {
      group.add(ov);
      major5mOverlays.set(key, ov);
    }
    onRoadSurfaceChange?.(gx,gz);
  }

  function depressCoarseMajorInCell(gx, gz) {
    const x0 = gx * 1000 - 8, x1 = (gx + 1) * 1000 + 8;
    const z0 = gz * 1000 - 8, z1 = (gz + 1) * 1000 + 8;
    for (const mesh of [majorRoadsMesh, majorLinesMesh]) {
      const pos = mesh?.geometry?.attributes?.position;
      if (!pos) continue;
      let dirty = false;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        if (vx < x0 || vx > x1 || vz < z0 || vz > z1) continue;
        pos.setY(i, getGroundY(vx, vz) - 1.5);
        dirty = true;
      }
      if (dirty) pos.needsUpdate = true;
    }
  }

  function rebuildCell5mRoads(key, gx, gz) {
    const cg = cellGroups.get(key);
    if (cg) {
      const gMesh = cg.getObjectByName(`city_ground_${key}`);
      if (gMesh) gMesh.visible = false;
      const oldRoads = cg.getObjectByName(`city_roads_${key}`);
      if (oldRoads) { oldRoads.removeFromParent(); oldRoads.geometry?.dispose(); }
      const segs = cellRoadsMap.get(key) || [];
      const roadB = makeBucket();
      for (const s of segs) {
        if (s.cls === 0) appendRoadRibbon(roadB, null, s.width, s.cls, s.points, 0.16, 6);
      }
      const roadMesh=buildRoadSurface(roadB, cg, `city_roads_${key}`);
      minorSurfaces.set(key,indexRoadSurface(roadMesh?.geometry));
    }
    depressCoarseMajorInCell(gx, gz);
    rebuildMajor5mOverlay(key, gx, gz);
  }

  function refreshCellFor5m(key, gx, gz) {
    if (disposed) return;
    has5mCell.add(key);
    rebuildCell5mRoads(key, gx, gz);
    // Neighbor cells may have built their 28m blend borders while this cell was still coarse DEM.
    for (const [nx, nz] of [[gx - 1, gz], [gx + 1, gz], [gx, gz - 1], [gx, gz + 1]]) {
      const nk = `${nx}_${nz}`;
      if (has5mCell.has(nk)) rebuildCell5mRoads(nk, nx, nz);
    }
  }

  function releaseCell(key) {
    const cg = cellGroups.get(key);
    if (!cg) return;
    cg.removeFromParent();
    cg.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    cellGroups.delete(key);
    cellRoadsMap.delete(key);
    minorSurfaces.delete(key);
    evictedCount++;
    if (onMapChange) onMapChange();
  }

  fetch(`${baseUrl}index.json?v=31`)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((json) => {
      if (disposed) return;
      data = json;
      majorRoads = decodeMajor(json.major);
      cellList = json.cells || [];
      cellSet = new Set(cellList.map(([x, z]) => `${x}_${z}`));
      // Set ready=true BEFORE building meshes so getGroundY() uses the real citywide DEM!
      ready = true;

      // 常駐の全市幹線道路＋中央破線＋鉄道（3ドローコール）
      const roadB = makeBucket();
      const dashB = makeBucket();
      for (const rd of majorRoads) {
        appendRoadRibbon(roadB, dashB, rd.width, rd.cls, rd.points, 0.075, 24);
      }
      majorRoadsMesh = buildRoadSurface(roadB, group, 'city_major_roads');
      coarseSurface=indexRoadSurface(majorRoadsMesh?.geometry);
      majorLinesMesh = buildMesh(THREE, dashB, lineMat, group, 'city_major_lines');

      railPolylines = [];
      for (const line of json.rail || []) {
        const pts = [];
        for (let i = 0; i < line.length; i += 2) pts.push([line[i], line[i + 1]]);
        if (pts.length >= 2) railPolylines.push(pts);
      }
      if (onRailReady) {
        onRailReady(railPolylines);
      } else {
        const railB = makeBucket();
        for (const pts of railPolylines) appendRoadRibbon(railB, null, 9.6, 0, pts, 0.18, 36);
        buildMesh(THREE, railB, railMat, group, 'city_railways');
      }
      // If any 5m terrain cells finished loading before city-roads index, depress coarse major & overlay 5m roads now.
      for (const key of has5mCell) {
        const [gx, gz] = key.split('_').map(Number);
        depressCoarseMajorInCell(gx, gz);
        rebuildMajor5mOverlay(key, gx, gz);
      }

      if (onMapChange) onMapChange();
    })
    .catch((err) => {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[city-roads] load skipped:', err?.message || err);
      }
    });

  return {
    isReady: () => ready,
    getDem: () => data?.dem || null,
    sampleGroundY(x, z) {
      return data?.dem ? sampleCityDem(data.dem, x, z) : 0;
    },
    sampleRoadSurface(x,z) {
      const gx=Math.floor(x/1000),gz=Math.floor(z/1000),k=gx+'_'+gz;
      let y=-Infinity;
      const near=(q)=>{
        const a=fineSurfaces.get(q)?.sample(x,z),b=minorSurfaces.get(q)?.sample(x,z);
        if(a!=null)y=Math.max(y,a);
        if(b!=null)y=Math.max(y,b);
      };
      near(k);
      // Only overlap neighbours along the visible tile border.
      const sx=x-gx*1000,sz=z-gz*1000;
      const dx=sx<20?-1:sx>980?1:0,dz=sz<20?-1:sz>980?1:0;
      if(dx)near((gx+dx)+'_'+gz);
      if(dz)near(gx+'_'+(gz+dz));
      if(dx&&dz)near((gx+dx)+'_'+(gz+dz));
      if(!has5mCell.has(k)){
        const c=coarseSurface?.sample(x,z);
        if(c!=null)y=Math.max(y,c);
      }
      return Number.isFinite(y)?y:null;
    },
    getRoadSurfacesForCell(gx,gz) {
      const key=gx+'_'+gz;
      return [fineSurfaces.get(key),minorSurfaces.get(key)].filter(Boolean);
    },
    getLandmarks: () => data?.landmarks || [],
    getMajorRoads: () => majorRoads,
    getRailPolylines: () => railPolylines,
    getCellRoadsAt(gx, gz) {
      const key = gx + '_' + gz;
      return cellRoadsMap.get(key) ?? (cellSet.has(key) ? null : []);
    },
    getCellRoads() {
      const out = [];
      for (const segs of cellRoadsMap.values()) {
        for (let i = 0; i < segs.length; i++) out.push(segs[i]);
      }
      return out;
    },
    update(player) {
      if (!ready || !player || disposed) return;
      const now = Date.now();
      if (!scanGate.shouldScan(player, now)) return;
      const px = player.x, pz = player.z;
      const maxDist = (player.travelMode === 'fly' ? 2350 : 1650) + STREAM_MOVEMENT_M;
      const evictDist = (player.travelMode === 'fly' ? 3100 : 2300) + STREAM_MOVEMENT_M;

      // 遠方の解放
      for (const key of [...cellGroups.keys()]) {
        const [gx, gz] = key.split('_').map(Number);
        const d = Math.hypot(
          Math.max(0, Math.abs(px - (gx * 1000 + 500)) - 500),
          Math.max(0, Math.abs(pz - (gz * 1000 + 500)) - 500)
        );
        if (d > evictDist) releaseCell(key);
      }

      // 4km境界に近づいたとき／外側で近い順にロード（同時最大2本）
      if (loading.size >= 2) return;
      const todo = [];
      for (const [gx, gz] of cellList) {
        const key = `${gx}_${gz}`;
        if (cellGroups.has(key) || loading.has(key)) continue;
        const d = Math.hypot(
          Math.max(0, Math.abs(px - (gx * 1000 + 500)) - 500),
          Math.max(0, Math.abs(pz - (gz * 1000 + 500)) - 500)
        );
        if (d > maxDist) continue;
        const retry = failed.get(key) || 0;
        if (retry > now) scanGate.retryAt(retry);
        else todo.push({ key, gx, gz, d });
      }
      todo.sort((a, b) => a.d - b.d);
      for (const item of todo.slice(0, 2 - loading.size)) {
        const ac = new AbortController();
        loading.set(item.key, ac);
        fetch(`${baseUrl}c${item.key}.json?v=31`, { signal: ac.signal })
          .then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json();
          })
          .then((rows) => {
            if (disposed || ac.signal.aborted) return;
            buildCell(item.key, item.gx, item.gz, rows);
          })
          .catch(() => {
            if (!ac.signal.aborted) failed.set(item.key, Date.now() + 10000);
          })
          .finally(() => {
            loading.delete(item.key);
            scanGate.invalidate();
          });
      }
    },
    hasCell: (gx, gz) => cellSet.has(`${gx}_${gz}`),
    refreshCellFor5m,
    getStats: () => ({
      ready,
      majorCount: majorRoads.length,
      cellCount: cellList.length,
      resident: [...cellGroups.keys()],
      loaded: loadedCount,
      evicted: evictedCount,
    }),
    dispose() {
      disposed = true;
      for (const ac of loading.values()) ac.abort();
      loading.clear();
      for (const key of [...cellGroups.keys()]) releaseCell(key);
      for (const ov of major5mOverlays.values()) {
        ov.removeFromParent();
        ov.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      }
      major5mOverlays.clear();
      minorSurfaces.clear();
      fineSurfaces.clear();
      coarseSurface=null;
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      shadedRoad.dispose();
      lineMat.dispose();
      railMat.dispose();
      group.removeFromParent();
    },
  };
}
