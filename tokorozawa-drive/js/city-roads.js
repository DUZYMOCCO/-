import { kyujoRoadBlend } from './terrain-5m.js?v=72';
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

const TILE_M = 1000;
const tileKey=(gx,gz)=>gx+'_'+gz;
const adjacent4=[[1,0],[-1,0],[0,1],[0,-1]];
const tileBounds=(gx,gz)=>[gx*TILE_M,gz*TILE_M,(gx+1)*TILE_M,(gz+1)*TILE_M];

function makeBucket(bounds) {
  return { pos: [], nor: [], uv: [], idx: [], bounds };
}

// Coordinates and UVs use the same intersection rate. Independent cell meshes
// meet on the same XZ line, including the original diagonal of banked quads.
export function clipRoadPolygon(polygon, bounds) {
  let input=polygon;
  for(const [axis,edge,dir] of [[0,bounds[0],1],[2,bounds[1],1],[0,bounds[2],-1],[2,bounds[3],-1]]){
    if(!input.length)return input;
    if(input.every(v=>(v[axis]-edge)*dir>=0))continue;
    const out=[];
    let a=input.at(-1);
    for(const b of input){
      const ain=(a[axis]-edge)*dir>=0,bin=(b[axis]-edge)*dir>=0;
      if(ain!==bin){
        const t=(edge-a[axis])/(b[axis]-a[axis]);
        const v=a.map((x,i)=>x+(b[i]-x)*t);
        v[axis]=edge;
        out.push(v);
      }
      if(bin)out.push(b);
      a=b;
    }
    input=out;
  }
  return input;
}

function addClippedRoad(b,p,uv){
  const polygon=clipRoadPolygon(p.map((v,i)=>[...v,...uv[i]]),b.bounds);
  if(polygon.length<3)return;
  const start=b.pos.length/3;
  const a=polygon[0];
  let used=false;
  for(let i=1;i<polygon.length-1;i++){
    const c=polygon[i],d=polygon[i+1];
    if(Math.abs((c[0]-a[0])*(d[2]-a[2])-(c[2]-a[2])*(d[0]-a[0]))<1e-8)continue;
    b.idx.push(start,start+i,start+i+1);
    used=true;
  }
  if(used)for(const [x,y,z,u,v] of polygon){
    b.pos.push(x,y,z);
    b.nor.push(0,1,0);
    b.uv.push(u,v);
  }
}

function buildMajorTileIndex(roads){
  const out=new Map();
  for(const rd of roads){
    const pts=rd.points, half=rd.width*.5;
    const joints=pts.map((p,i)=>roadJointOffset(pts[i-1],p,pts[i+1],half));
    const lines=pts.map((p,i)=>roadJointOffset(pts[i-1],p,pts[i+1],half-.18));
    for(let i=0;i<pts.length-1;i++){
      const a=pts[i], b=pts[i+1], ja=joints[i], jb=joints[i+1];
      if(Math.hypot(b[0]-a[0],b[1]-a[1])<.6)continue;
      // Include the girth and join overhang, not just centerline endpoints;
      // a segment can pass across a whole tile with neither knot inside.
      const px=Math.max(Math.abs(ja[0]),Math.abs(jb[0]))+5;
      const pz=Math.max(Math.abs(ja[1]),Math.abs(jb[1]))+5;
      const entry={width:rd.width,cls:rd.cls,points:[a,b],joints:[ja,jb],lines:[lines[i],lines[i+1]]};
      for(let gx=Math.floor((Math.min(a[0],b[0])-px)/TILE_M);gx<=Math.floor((Math.max(a[0],b[0])+px)/TILE_M);gx++)
        for(let gz=Math.floor((Math.min(a[1],b[1])-pz)/TILE_M);gz<=Math.floor((Math.max(a[1],b[1])+pz)/TILE_M);gz++){
          const key=tileKey(gx,gz);
          let bin=out.get(key);
          if(!bin)out.set(key,bin=[]);
          bin.push(entry);
        }
    }
  }
  return out;
}

function pushQuad(b, p0, p1, p2, p3, u0, v0, u1, v1) {
  if(b.bounds){
    const [x0,z0,x1,z1]=b.bounds;
    if(Math.max(p0[0],p1[0],p2[0],p3[0])<=x0||Math.min(p0[0],p1[0],p2[0],p3[0])>=x1||
       Math.max(p0[2],p1[2],p2[2],p3[2])<=z0||Math.min(p0[2],p1[2],p2[2],p3[2])>=z1)return;
    if(Math.min(p0[0],p1[0],p2[0],p3[0])<x0||Math.max(p0[0],p1[0],p2[0],p3[0])>x1||
       Math.min(p0[2],p1[2],p2[2],p3[2])<z0||Math.max(p0[2],p1[2],p2[2],p3[2])>z1){
      addClippedRoad(b,[p0,p1,p2],[[u0,v0],[u0,v1],[u1,v1]]);
      addClippedRoad(b,[p0,p2,p3],[[u0,v0],[u1,v1],[u1,v0]]);
      return;
    }
  }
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
  let majorTiles=new Map();
  const coarseMajor=new Map(), coarseMinor=new Map(), pendingFine=new Map();
  const minorSurfaces=new Map(), fineSurfaces=new Map(), fineMinor=new Map();
  const coarseGround=mats.getCoarseGroundY || getGroundY;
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

  function appendRoadRibbon(roadB, dashB, width, cls, pts, yOff, subLen = 28, groundY=getGroundY, joins) {
    const halfW = width * 0.5;
    const joint=joins ?? pts.map((p,i)=>roadJointOffset(pts[i-1],p,pts[i+1],halfW));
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
        if(roadB.bounds){
          const [x0,z0,x1,z1]=roadB.bounds;
          const px=Math.max(Math.abs(rx0),Math.abs(rx1)),pz=Math.max(Math.abs(rz0),Math.abs(rz1));
          if(Math.max(sx0,sx1)+px<=x0||Math.min(sx0,sx1)-px>=x1||
             Math.max(sz0,sz1)+pz<=z0||Math.min(sz0,sz1)-pz>=z1)continue;
        }
        const fineStadium = subLen === 6 && (kyujoRoadBlend(sx0, sz0) > 0 || kyujoRoadBlend(sx1, sz1) > 0);
        const gy = (x, z) => groundY(x, z) + (fineStadium ? yOff + (0.032-yOff)*kyujoRoadBlend(x,z) : yOff) - (yOff-.022)*viaductRoadWeight(x,z);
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
            const lineY = (x,z) => groundY(x,z) + yOff + .09 + (.046-yOff-.09)*kyujoRoadBlend(x,z);
            tessellateGuardSurface([px0-nx,pz0-nz],[px0+nx,pz0+nz],[px1+nx,pz1+nz],[px1-nx,pz1-nz],lineY,
              (a,b,c,d)=>pushQuad(dashB,a,b,c,d,0,0,1,1),1);
            continue;
          }
          const ay = groundY(px0,pz0)+yOff+.09-(yOff+.046)*viaductRoadWeight(px0,pz0);
          const by = groundY(px1,pz1)+yOff+.09-(yOff+.046)*viaductRoadWeight(px1,pz1);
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
      pos.setY(i, coarseGround(wx, wz) - (inside4k ? 0.55 : 0.22));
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
    for (const r of rows) {
      const w = r[0], cls = r[1], x0 = r[2], z0 = r[3], x1 = r[4], z1 = r[5];
      segs.push({ width: w, cls, points: [[x0, z0], [x1, z1]] });
      if (cls === 0) {
        appendRoadRibbon(roadB, null, w, cls, [[x0, z0], [x1, z1]], .055, 16, coarseGround);
      }
    }
    const roadMesh=buildRoadSurface(roadB, cg, `city_roads_${key}`);
      const surface=indexRoadSurface(roadMesh?.geometry);
    coarseMinor.set(key,{mesh:roadMesh,surface});
    minorSurfaces.set(key,surface);
    buildMesh(THREE, dashB, lineMat, cg, `city_lines_${key}`);

    group.add(cg);
    cellGroups.set(key, cg);
    cellRoadsMap.set(key, segs);
    if (has5mCell.has(key)) queueFine(gx,gz);
    else onRoadSurfaceChange?.(gx,gz);
    loadedCount++;
    if (onMapChange) onMapChange(gx,gz);
  }

  function fineGroundAtBorder(x,z){
    const gx=Math.floor(x/TILE_M),gz=Math.floor(z/TILE_M);
    const lx=x-gx*TILE_M,lz=z-gz*TILE_M;
    let edge=1;
    // Terrain transitions to the same coarse DEM over its 28m border;
    // reconcile coarse/fine offsets at a visible fallback boundary as well.
    if(!has5mCell.has(tileKey(gx-1,gz)))edge=Math.min(edge,lx/12);
    if(!has5mCell.has(tileKey(gx+1,gz)))edge=Math.min(edge,(TILE_M-lx)/12);
    if(!has5mCell.has(tileKey(gx,gz-1)))edge=Math.min(edge,lz/12);
    if(!has5mCell.has(tileKey(gx,gz+1)))edge=Math.min(edge,(TILE_M-lz)/12);
    if(!has5mCell.has(tileKey(gx,gz)))edge=0;
    const h=getGroundY(x,z);
    const blend=edge*edge*(3-2*edge);
    return h-(1-blend)*(.24-.075)*(1-kyujoRoadBlend(x,z))*(1-viaductRoadWeight(x,z));
  }

  function buildMajorTile(key,gx,gz,fine){
    const bounds=tileBounds(gx,gz);
    const groundY=fine?fineGroundAtBorder:coarseGround;
    const root=new THREE.Group();
    root.name=fine?'city_major_5m_'+key:'city_major_coarse_'+key;
    const roadB=makeBucket(bounds),dashB=makeBucket(bounds);
    for(const rd of majorTiles.get(key)||[]){
      const pts=rd.points;
      appendRoadRibbon(roadB,dashB,rd.width,rd.cls,pts,fine?.24:.075,fine?6:24,groundY,rd.joints);
      if(!fine)continue;
      // Crisp white edge lines along 5m slope roads so hill contours pop while driving
      const lineJoints=rd.lines;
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
              const lineY=(x,z)=>groundY(x,z)+.31+(.046-.31)*kyujoRoadBlend(x,z);
              tessellateGuardSurface([px0-nx,pz0-nz],[px0+nx,pz0+nz],[px1+nx,pz1+nz],[px1-nx,pz1-nz],lineY,
                (a,b,c,d)=>pushQuad(dashB,a,b,c,d,0,0,1,1),1);
              continue;
            }
            const ay = groundY(px0,pz0)+.31-.266*viaductRoadWeight(px0,pz0);
            const by = groundY(px1,pz1)+.31-.266*viaductRoadWeight(px1,pz1);
            pushQuad(dashB, [px0 - nx, ay, pz0 - nz], [px0 + nx, ay, pz0 + nz], [px1 + nx, by, pz1 + nz], [px1 - nx, by, pz1 - nz], 0, 0, 1, 1);
          }
        }
      }
    }
    if(fine){
      const seam=coarseMajor.get(key)?.surface;
      if(seam)for(let i=0;i<roadB.pos.length;i+=3){
        const x=roadB.pos[i],z=roadB.pos[i+2];
        if((x===bounds[0]&&!has5mCell.has(tileKey(gx-1,gz)))||
           (x===bounds[2]&&!has5mCell.has(tileKey(gx+1,gz)))||
           (z===bounds[1]&&!has5mCell.has(tileKey(gx,gz-1)))||
           (z===bounds[3]&&!has5mCell.has(tileKey(gx,gz+1)))){
          const y=seam.sample(x,z);
          if(y!=null)roadB.pos[i+1]=y;
        }
      }
    }
    const mesh=buildRoadSurface(roadB,root,fine?'city_major_5m_roads_'+key:'city_major_roads_'+key);
    buildMesh(THREE,dashB,lineMat,root,fine?'city_major_5m_lines_'+key:'city_major_lines_'+key);
    if(!root.children.length)return null;
    return {root,surface:indexRoadSurface(mesh?.geometry)};
  }

  function removeMajorOverlay(key){
    const ov=major5mOverlays.get(key);
    if(ov){
      ov.removeFromParent();
      ov.traverse(o=>o.geometry?.dispose());
      major5mOverlays.delete(key);
    }
    fineSurfaces.delete(key);
    const coarse=coarseMajor.get(key);
    if(coarse)coarse.root.visible=true;
  }

  function restoreMinor(key){
    const mesh=fineMinor.get(key);
    if(mesh){
      mesh.removeFromParent();
      mesh.geometry.dispose();
      fineMinor.delete(key);
    }
    const coarse=coarseMinor.get(key);
    if(coarse){
      if(coarse.mesh)coarse.mesh.visible=true;
      minorSurfaces.set(key,coarse.surface);
    }
  }

  function processFine(player){
    if(!pendingFine.size)return;
    let entry=null,priority=Infinity;
    for(const next of pendingFine.values()){
      const [gx,gz]=next;
      const dist=Math.hypot(Math.max(0,Math.abs(player.x-(gx*TILE_M+500))-500),
        Math.max(0,Math.abs(player.z-(gz*TILE_M+500))-500));
      if(dist<priority){entry=next;priority=dist;}
    }
    const [gx,gz]=entry,key=tileKey(gx,gz);
    pendingFine.delete(key);
    if(!has5mCell.has(key))return;
    const cg=cellGroups.get(key);
    if(cg){
      // Minor source segments are already assigned to cells. Some cross
      // borders by design; keep their full length as the single owner.
      const b=makeBucket();
      for(const s of cellRoadsMap.get(key)||[])if(s.cls===0)
        appendRoadRibbon(b,null,s.width,s.cls,s.points,.16,6);
      restoreMinor(key);
      const mesh=buildRoadSurface(b,cg,'city_roads_fine_'+key);
      if(mesh){
        fineMinor.set(key,mesh);
        const coarse=coarseMinor.get(key)?.mesh;
        if(coarse)coarse.visible=false;
        minorSurfaces.set(key,indexRoadSurface(mesh.geometry));
      }
    }
    const rec=buildMajorTile(key,gx,gz,true);
    removeMajorOverlay(key);
    if(rec){
      group.add(rec.root);
      major5mOverlays.set(key,rec.root);
      fineSurfaces.set(key,rec.surface);
      const coarse=coarseMajor.get(key);
      if(coarse)coarse.root.visible=false;
    }
    onRoadSurfaceChange?.(gx,gz);
  }

  function queueFine(gx,gz){
    const key=tileKey(gx,gz);
    if(has5mCell.has(key))pendingFine.set(key,[gx,gz]);
  }

  function refreshCellFor5m(key,gx,gz){
    if(disposed)return;
    has5mCell.add(key);
    const mesh=cellGroups.get(key)?.getObjectByName('city_ground_'+key);
    if(mesh)mesh.visible=false;
    queueFine(gx,gz);
    // Existing 28m terrain blends change when a cardinal neighbour arrives.
    for(const [dx,dz] of adjacent4)queueFine(gx+dx,gz+dz);
  }

  function releaseTerrainCell(key,gx,gz){
    if(disposed||!has5mCell.delete(key))return;
    pendingFine.delete(key);
    removeMajorOverlay(key);
    restoreMinor(key);
    const mesh=cellGroups.get(key)?.getObjectByName('city_ground_'+key);
    if(mesh)mesh.visible=true;
    for(const [dx,dz] of adjacent4)queueFine(gx+dx,gz+dz);
  }

  function releaseCell(key) {
    const cg = cellGroups.get(key);
    if (!cg) return;
    cg.removeFromParent();
    cg.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    cellGroups.delete(key);
    cellRoadsMap.delete(key);
    minorSurfaces.delete(key);
    coarseMinor.delete(key);
    fineMinor.delete(key);
    evictedCount++;
    if (!disposed && onMapChange){
      const [gx,gz]=key.split('_').map(Number);
      onMapChange(gx,gz);
    }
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
      majorTiles=buildMajorTileIndex(majorRoads);
      for(const key of majorTiles.keys()){
        const [gx,gz]=key.split('_').map(Number);
        const rec=buildMajorTile(key,gx,gz,false);
        if(rec){
          coarseMajor.set(key,rec);
          group.add(rec.root);
        }
      }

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
      for(const key of has5mCell)queueFine(...key.split('_').map(Number));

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
        const a=(fineSurfaces.get(q) || coarseMajor.get(q)?.surface)?.sample(x,z),b=minorSurfaces.get(q)?.sample(x,z);
        if(a!=null)y=Math.max(y,a);
        if(b!=null)y=Math.max(y,b);
      };
      near(k);
      // Minor source segments and their width may extend across the cell border.
      const sx=x-gx*1000,sz=z-gz*1000;
      const dx=sx<60?-1:sx>940?1:0,dz=sz<60?-1:sz>940?1:0;
      if(dx)near((gx+dx)+'_'+gz);
      if(dz)near(gx+'_'+(gz+dz));
      if(dx&&dz)near((gx+dx)+'_'+(gz+dz));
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
    getCellRoadsNear(gx,gz){
      const out=[];
      // Preserve original residency/insertion order for stable roadside seeds.
      for(const [key,segs] of cellRoadsMap){
        const [x,z]=key.split('_').map(Number);
        if(Math.abs(x-gx)>1||Math.abs(z-gz)>1)continue;
        for(const s of segs)out.push(s);
      }
      return out;
    },
    update(player) {
      if (!ready || !player || disposed) return;
      processFine(player);
      const now = Date.now();
      if (!scanGate.shouldScan(player, now)) return;
      const px = player.x, pz = player.z;
      const maxDist = (player.travelMode === 'fly' ? 2350 : 1650) + STREAM_MOVEMENT_M;
      const evictDist = (player.travelMode === 'fly' ? 3100 : 2300) + STREAM_MOVEMENT_M;

      const outside=(key)=>{
        const [gx,gz]=key.split('_').map(Number);
        return Math.hypot(Math.max(0,Math.abs(px-(gx*1000+500))-500),
          Math.max(0,Math.abs(pz-(gz*1000+500))-500))>evictDist;
      };
      for(const [key,ac] of loading)if(outside(key))ac.abort();
      let remainingEvictions=2;
      for(const key of cellGroups.keys()){
        if(!outside(key))continue;
        if(remainingEvictions--===0){scanGate.invalidate();break;}
        releaseCell(key);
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
    refreshCellFor5m, releaseTerrainCell,
    getStats: () => ({
      ready,
      majorCount: majorRoads.length,
      cellCount: cellList.length,
      resident: [...cellGroups.keys()],
      fineMajor: [...major5mOverlays.keys()],
      queuedFine: [...pendingFine.keys()],
      loaded: loadedCount,
      evicted: evictedCount,
    }),
    dispose() {
      disposed = true;
      for (const ac of loading.values()) ac.abort();
      loading.clear();
      for (const key of [...cellGroups.keys()]) releaseCell(key);
      for(const key of major5mOverlays.keys())removeMajorOverlay(key);
      pendingFine.clear();
      has5mCell.clear();
      majorTiles.clear();
      coarseMajor.clear();
      fineMinor.clear();
      coarseMinor.clear();
      minorSurfaces.clear();
      fineSurfaces.clear();
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      shadedRoad.dispose();
      lineMat.dispose();
      railMat.dispose();
      group.removeFromParent();
    },
  };
}
