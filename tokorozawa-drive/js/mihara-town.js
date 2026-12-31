import {createHeightRegionEditor} from './height-region.js?v=69';
/**
 * 僕、アルバイトォォ！3D — 所沢市美原町 1km×1km 実在街並みレンダラー（v3.2.0）
 * 道路 → 並木（植樹帯＋街路樹） → 広い歩道の3層断面、弥生町歩道橋、
 * 2023年新築8階建「所沢美原総合病院」、隣の10階建大規模マンション（オハナ新所沢モデル）、
 * 美原小学校（校舎・かまぼこ屋根体育館・実在プール・並木）、切妻屋根住宅群、西武新宿線を低ドローコール描画。
 */
import {buildKitaCampus,KITA_NAME,KITA_LOTS,kitaTrees,kitaBounds} from './kita-campus.js?v=69';
import {buildResidence,residenceBounds,residenceTrees} from './home-residence.js?v=67';
import {HOME_LOTS,HOME} from './home-plan.js?v=67';
import {buildRoadsideGardens} from './roadside-gardens.js?v=67';
import {footprintStrips,streetBuildings,createRoadNetwork,decodeRoads,blendElevation,roadAttitude} from './road-network.js?v=67';
import {buildRoadsideDetails} from './roadside-details.js?v=67';
import {createShopStreets,inShopApron} from './shop-streets.js?v=71';
import {fixture} from './drive.js?v=67';
import { createPavilion } from './pavilion.js?v=67';
import { buildAvenue, frontageBounds, streetZ } from './avenue.js?v=69';
import { createFestivalBlock, walkingOffset } from './festival-block.js?v=69';
import { createTownLife } from './town-life.js?v=67';
import { createCityRoads, blendCityElevation, findNearestRoadPose } from './city-roads.js?v=69';
import { createTerrain5m, lowerVisualGridAtRoad } from './terrain-5m.js?v=67';
import { applyStorePadBlend, computeFootprintElevation, sampleEdgeHeights } from './core-terrain-5m.js?v=67';
import { createRoadsideScenery } from './roadside-scenery.js?v=69';
import { countryShopColliders, COUNTRY_ROADSIDE_ENABLED } from './country-roadside.js?v=67';
import { createRailways } from './railways.js?v=68';
import {refineGuardTerrain,isGuardArterial,appendGuardRoad,inGuardCut,clipGuardLot,shadeGuard} from './guard-road.js?v=67';
import { viaductGround, yayoiDriveHeight, shinGuardRoadCoordinates, UNDERPASS_BRIDGES, needsShinGuardRoadDetail, tessellateGuardSurface, shinGuardDriveHeight, shinGuardTerrainUndercut } from './railway-grade.js?v=67';
import { TIME_PRESETS } from './exterior-scenery.js?v=70';
import { DestructionSim, createDestructionView } from './destruction-engine.js?v=68';
import { collectReplacedGsiLots, matchesAnyDriveway } from './landmark-spec.js?v=67';
import { SEVEN_SPEC, buildSevenEleven } from './seven-eleven.js?v=67';
import { buildPlaceholderHouses } from './placeholder-houses.js?v=69';
import { YURA_SPEC, yuraBounds } from './yura-site.js?v=67';
import { createYuranosato } from './yuranosato.js?v=67';
import { cityInteriorEnabled } from './interior-windows.js?v=67';
import { createFacadeInteriorUniforms, setFacadeInteriorTime, attachFacadeInterior } from './facade-interior-shader.js?v=67';

import { SHOPS, INNER_SHOPS, SHOP_DUPLICATE_LOTS, OUTER_SHOPS, SHOP_LANDMARKS, shopFrontage, createShopAtlas, shopWallUV } from './roadside-shops.js?v=67';

import { ROADSIDE_PLACES, PLACE_LANDMARKS, roadsidePlaceColliders } from './roadside-places.js?v=67';

const CUSTOM_LANDMARK_SPECS = [SEVEN_SPEC, YURA_SPEC];
const REPLACED_GSI_LOTS = collectReplacedGsiLots(CUSTOM_LANDMARK_SPECS);

export function sampleTownGroundY(townData, x, z) {
  if (!townData || !townData.dem || !townData.dem.cm) return 0;
  const r = Math.hypot(x, z);
  if (r <= 24) return 0;
  const { n, step, cm } = townData.dem;
  const half = ((n - 1) * step) * 0.5;
  const fx = (x + half) / step;
  const fz = (z + half) / step;
  const ix = Math.max(0, Math.min(n - 2, Math.floor(fx)));
  const iz = Math.max(0, Math.min(n - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - ix));
  const tz = Math.max(0, Math.min(1, fz - iz));
  const h00 = cm[iz * n + ix];
  const h10 = cm[iz * n + ix + 1];
  const h01 = cm[(iz + 1) * n + ix];
  const h11 = cm[(iz + 1) * n + ix + 1];
  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return (hx0 + (hx1 - hx0) * tz) * 0.01 * Math.min(1,(r-24)/8);
}

function signedAreaXZ(pts) {
  let s = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return 0.5 * s;
}

function createGeoBucket() {
  return { pos: [], nor: [], uv: [], idx: [] };
}

function finalizeBucket(THREE, bucket, mat, parent, name = '', cullStatic = false) {
  if (bucket.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uv, 2));
  geo.setIndex(bucket.idx);
  const mesh = new THREE.Mesh(geo, mat);
  if (name) mesh.name = name;
  // These batches only hide buildings by collapsing triangles to a single point.
  // The original sphere still bounds every drawable triangle, including after restore.
  mesh.frustumCulled = cullStatic;
  if (cullStatic) geo.computeBoundingSphere();
  mesh.receiveShadow = ['mihara_roads','mihara_sidewalks','mihara_planting_strips','school_wall'].includes(name);
  if (name==='school_fence' || name==='school_wall') mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function appendQuad(bucket, p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1) {
  const base = bucket.pos.length / 3;
  bucket.pos.push(
    p0[0], p0[1], p0[2],
    p1[0], p1[1], p1[2],
    p2[0], p2[1], p2[2],
    p3[0], p3[1], p3[2]
  );
  bucket.nor.push(
    nx, ny, nz,
    nx, ny, nz,
    nx, ny, nz,
    nx, ny, nz
  );
  bucket.uv.push(
    u0, v0,
    u1, v0,
    u1, v1,
    u0, v1
  );
  bucket.idx.push(
    base, base + 1, base + 2,
    base, base + 2, base + 3
  );
}

function appendOrientedQuad(bucket, p0, p1, p2, p3, u0, v0, u1, v1, wantDir) {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
  const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const dot = nx * wantDir[0] + ny * wantDir[1] + nz * wantDir[2];
  if (dot >= 0) {
    appendQuad(bucket, p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1);
  } else {
    appendQuad(bucket, p0, p3, p2, p1, -nx, -ny, -nz, u0, v0, u1, v1);
  }
}

function appendOrientedTri(bucket, a, b, c, wantDir, uvA = [0.2, 0.72], uvB = [0.8, 0.72], uvC = [0.5, 0.96]) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  const base = bucket.pos.length / 3;
  const dot = nx * wantDir[0] + ny * wantDir[1] + nz * wantDir[2];
  if (dot >= 0) {
    bucket.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    bucket.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    bucket.uv.push(uvA[0], uvA[1], uvB[0], uvB[1], uvC[0], uvC[1]);
  } else {
    bucket.pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    bucket.nor.push(-nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz);
    bucket.uv.push(uvA[0], uvA[1], uvC[0], uvC[1], uvB[0], uvB[1]);
  }
  bucket.idx.push(base, base + 1, base + 2);
}

function appendBox(bk, cx, cy, cz, w, h, d, uvU = 1, uvV = 1) {
  const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
  appendQuad(bk, [cx - hw, cy - hh, cz + hd], [cx + hw, cy - hh, cz + hd], [cx + hw, cy + hh, cz + hd], [cx - hw, cy + hh, cz + hd], 0, 0, 1, 0, 0, uvU, uvV);
  appendQuad(bk, [cx + hw, cy - hh, cz - hd], [cx - hw, cy - hh, cz - hd], [cx - hw, cy + hh, cz - hd], [cx + hw, cy + hh, cz - hd], 0, 0, -1, 0, 0, uvU, uvV);
  appendQuad(bk, [cx - hw, cy - hh, cz - hd], [cx - hw, cy - hh, cz + hd], [cx - hw, cy + hh, cz + hd], [cx - hw, cy + hh, cz - hd], -1, 0, 0, 0, 0, uvU, uvV);
  appendQuad(bk, [cx + hw, cy - hh, cz + hd], [cx + hw, cy - hh, cz - hd], [cx + hw, cy + hh, cz - hd], [cx + hw, cy + hh, cz + hd], 1, 0, 0, 0, 0, uvU, uvV);
  appendQuad(bk, [cx - hw, cy + hh, cz + hd], [cx + hw, cy + hh, cz + hd], [cx + hw, cy + hh, cz - hd], [cx - hw, cy + hh, cz - hd], 0, 1, 0, 0, 0, uvU, uvV);
}

function appendBeamBetween(bk, ax, ay, az, bx, by, bz, width, height) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const hLen = Math.hypot(dx, dz) || 1;
  const nx = (-dz / hLen) * (width * 0.5);
  const nz = (dx / hLen) * (width * 0.5);
  const hh = height * 0.5;
  const aTL = [ax - nx, ay + hh, az - nz];
  const aTR = [ax + nx, ay + hh, az + nz];
  const bTR = [bx + nx, by + hh, bz + nz];
  const bTL = [bx - nx, by + hh, bz - nz];
  const aBL = [ax - nx, ay - hh, az - nz];
  const aBR = [ax + nx, ay - hh, az + nz];
  const bBR = [bx + nx, by - hh, bz + nz];
  const bBL = [bx - nx, by - hh, bz - nz];
  appendOrientedQuad(bk, aTL, aTR, bTR, bTL, 0, 0, 1, 1, [0, 1, 0]);
  appendOrientedQuad(bk, aBL, bBL, bBR, aBR, 0, 0, 1, 1, [0, -1, 0]);
  appendOrientedQuad(bk, aBL, aTL, bTL, bBL, 0, 0, 1, 1, [-nx, 0, -nz]);
  appendOrientedQuad(bk, aBR, bBR, bTR, aTR, 0, 0, 1, 1, [nx, 0, nz]);
  appendOrientedQuad(bk, aBL, aBR, aTR, aTL, 0, 0, 1, 1, [-dx, -dy, -dz]);
  appendOrientedQuad(bk, bBL, bTL, bTR, bBR, 0, 0, 1, 1, [dx, dy, dz]);
}

// Conform every corner (including the road paint) to the sampled surface.
// At a junction cut only the verge on the side where another road actually enters.
function appendRoadNetwork(buckets,treeSpots,road,net,ground) {
  const {asphalt,paint,walk,soil,gutter}=buckets;
  const {points,width,cls}=road, r=width*.5;
  let treeAt=4,dashAt=1.4;
  for(let i=1;i<points.length;i++){
    const [x,z]=points[i-1],[u,v]=points[i],len=Math.hypot(u-x,v-z);
    const dx=(u-x)/len,dz=(v-z)/len;
    const X=(t,d)=>x+dx*t-dz*d,Z=(t,d)=>z+dz*t+dx*d;
    const point=(t,d,h)=>[X(t,d),ground(X(t,d),Z(t,d))+h,Z(t,d)];
    if(isGuardArterial(x,z,u,v,width))continue;
    const guardDetail=needsShinGuardRoadDetail(x,z,u,v);
    const face=(bk,a,b,d0,d1,h)=>{
      if(guardDetail && (bk===asphalt||bk===paint||bk===walk||bk===soil)){
        const p=(t,d)=>[X(t,d),Z(t,d)];
        tessellateGuardSurface(p(a,d0),p(a,d1),p(b,d1),p(b,d0),(x,z)=>ground(x,z)+h,
          (p0,p1,p2,p3)=>{
            if(!inGuardCut((p0[0]+p2[0])/2,(p0[2]+p2[2])/2))
              appendOrientedQuad(bk,p0,p1,p2,p3,0,0,.14,.14,[0,1,0]);
          });
        return;
      }
      appendOrientedQuad(bk,point(a,d0,h),point(b,d0,h),point(b,d1,h),point(a,d1,h),
        a/6,0,b/6,Math.abs(d1-d0)/6,[0,1,0]);
    };
    const nearLoop=Math.max(x,u)>-50 && Math.min(x,u)<435 && Math.max(z,v)>-135 && Math.min(z,v)<40;
    const n=Math.ceil(len/(nearLoop?1.35:cls?3.25:5)),step=len/n;
    const atBranch=(t,d,pad)=>net.branch(X(t,d),Z(t,d),dx,dz,pad);
    for(let j=0;j<n;j++){
      const a=j*step,b=a+step,m=a+step*.5;
      const ext=Math.min(.78,.24*width);
      // In particular, retain the 4.6 m lane alongside the shop parking lot.
      face(asphalt,j?a:a-ext,j===n-1?b:b+ext,-r,r,cls ? .018:.012);
      for(const sign of [-1,1]){
        const edge=sign*r,ex=X(m,edge),ez=Z(m,edge);
        const shop=cls && ((Math.abs(ex)<13.1 && ez>8.5 && ez<16.4) || matchesAnyDriveway(ex,ez,CUSTOM_LANDMARK_SPECS));
        const crossing=cls && Math.abs(ex)<2.35 && ez>18 && ez<25;
        const branch=atBranch(m,edge,step*.49+.5);
        // A narrow, flush concrete drainage strip on the smaller lanes.
        if(!branch && !shop && !crossing){
          if(!cls && nearLoop){
            face(gutter,a,b,edge,edge-sign*.24,.025);
            face(walk,a,b,edge,edge+sign*.5,.021);
            const d=edge+sign*.5;
            appendOrientedQuad(walk,point(a,d,.021),point(a,d,-.24),point(b,d,-.24),point(b,d,.021),
              0,0,step/4,.18,[-dz*sign,0,dx*sign]);
            if(j%7===2){
              for(let k=0;k<6;k++)face(gutter,a+.16+k*.095,a+.2+k*.095,edge-sign*.24,edge-sign*.36,.031);
            }
          }
          const inset=cls ? .16:nearLoop ? .34:.17;
          if(width>=4)face(paint,a,b,edge-sign*(inset+.055),edge-sign*(inset-.055),.042);
        }
        if(!cls || shop || crossing)continue;
        const joins=branch || atBranch(m,edge+sign*2,step*.5+.6) || atBranch(m,edge+sign*4,step*.5+.25);
        if(joins || Math.hypot(ex+155,ez+12)<9){
          if(joins){
            const inner=edge-sign*.07,outer=edge+sign*4.18,center=(inner+outer)*.5;
            face(asphalt,a,b,inner,outer,.014);
            net.reserveApron(X(m,center),Z(m,center),dx,dz,step*.5,Math.abs(outer-inner)*.5);
          }
          continue;
        }
        appendOrientedQuad(walk,point(a,edge,-.19),point(a,edge,.185),point(b,edge,.185),point(b,edge,-.19),
          0,0,step/4,.25,[dz*sign,0,-dx*sign]);
        face(walk,a,b,edge,edge+sign*.16,.185);
        face(soil,a,b,edge+sign*.16,edge+sign*1.43,.158);
        face(walk,a,b,edge+sign*1.43,edge+sign*4.15,.15);
        const outer=edge+sign*4.15;
        appendOrientedQuad(walk,point(a,outer,-.25),point(a,outer,.15),point(b,outer,.15),point(b,outer,-.25),
          0,0,step/4,.24,[-dz*sign,0,dx*sign]);
      }
    }
    if(!cls)continue;
    for(;dashAt+2.6<len;dashAt+=5.8){
      const m=dashAt+1.3,px=X(m,0),pz=Z(m,0);
      if(atBranch(m,0,3.5) || (pz>13 && pz<23 && (Math.abs(px)<3 || Math.abs(px-200)<4 || Math.abs(px-318)<3)))continue;
      face(paint,dashAt,dashAt+2.6,-.086,.086,.045);
    }
    dashAt=Math.max(.1,dashAt+5.8-len)%5.8;
    for(;treeAt<len;treeAt+=14.5)for(const sign of [-1,1]){
      const tx=X(treeAt,sign*(r+.8)),tz=Z(treeAt,sign*(r+.8));
      if(tx<-240 || tx>430 || tz<-240 || tz>260 || net.covers(tx,tz,.5) ||
        atBranch(treeAt,sign*(r+.8),3) || (Math.abs(tx)<16 && tz>7 && tz<25) ||
        Math.hypot(tx+155,tz+12)<15)continue;
      treeSpots.push([tx,tz,.92+(Math.abs(Math.round(tx+tz))%3)*.14]);
    }
    treeAt-=len;
  }
}

// Markings are game art. Heights and orientations follow their approach roads.
function appendJunctions(THREE,parent,registry,bk,ground){
  const stopLabels=[];
  function markings(x,z,yaw){
    const dx=Math.sin(yaw),dz=Math.cos(yaw);
    const pt=(t,r)=>{
      const a=x+dx*t-dz*r,b=z+dz*t+dx*r;
      return [a,ground(a,b)+.058,b];
    };
    function quad(a,b,c,d){
      appendOrientedQuad(bk,pt(...a),pt(...b),pt(...c),pt(...d),0,0,1,1,[0,1,0]);
    }
    return {
      crossing(w){
        const n=Math.floor(w/.86);
        for(let j=0;j<n;j++){
          const d=(j-(n-1)/2)*.86;
          quad([-1.54,d-.205],[1.54,d-.205],[1.54,d+.205],[-1.54,d+.205]);
        }
      },
      diamond(t){
        for(const side of [-1,1])for(const dir of [-1,1]){
          const at=(s,k)=>[t+dir*2.15*s,-1.86+side*((1-s)*.79+k)];
          quad(at(0,0),at(0,-.13),at(1,-.13),at(1,0));
        }
      },
      stop(){
        quad([-.18,-1.9],[.18,-1.9],[.18,.55],[-.18,.55]);
        stopLabels.push([pt(-3.15,-.65),yaw]);
      }
    };
  }
  for(const x of [200,318,390]){
    const p=markings(x,streetZ(x),Math.PI/2+.012);
    p.crossing(7.8);
    if(x!==200){p.diamond(-24);p.diamond(-35);}
  }
  markings(208.77,24.72,.383).crossing(7.8);
  markings(206.08,10.45,.013).stop();
  markings(395.63,8.4,-.003).stop();
  markings(18,-105.5,-1.568).stop();
  markings(209.45,-107,-1.581).stop();
  markings(11.62,10.6,-.025).stop();
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=512;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#f0eee6';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold 115px "Yu Gothic",sans-serif';
  [...'止まれ'].forEach((c,i)=>ctx.fillText(c,64,88+163*i));
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;registry.push(map);
  const mat=new THREE.MeshBasicMaterial({map,alphaTest:.46,color:'#e6e4de'});
  const geo=new THREE.PlaneGeometry(1.08,4.25).rotateX(-Math.PI/2);
  const labels=new THREE.InstancedMesh(geo,mat,stopLabels.length);
  const dummy=new THREE.Object3D();
  for(const [i,[[x,y,z],yaw]] of stopLabels.entries()){
    const grade=roadAttitude(x,z,yaw,ground);
    dummy.position.set(x,y+.004,z);
    dummy.rotation.set(-grade.pitch,yaw+Math.PI,-grade.roll,'YXZ');
    dummy.updateMatrix();labels.setMatrixAt(i,dummy.matrix);
  }
  labels.name='mihara_stop_paint';labels.computeBoundingSphere();parent.add(labels);
}

/**
 * 4頂点住宅向けの切妻屋根（＋三角形の妻壁）
 */
function appendGabledRoof(roofBucket, wallBucket, pts, yTop, ridgeH) {
  const d01 = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
  const d12 = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);
  let a, b, c, d;
  if (d01 >= d12) {
    a = pts[0]; b = pts[1]; c = pts[2]; d = pts[3];
  } else {
    a = pts[1]; b = pts[2]; c = pts[3]; d = pts[0];
  }
  const mA = [(d[0] + a[0]) * 0.5, yTop + ridgeH, (d[1] + a[1]) * 0.5];
  const mB = [(b[0] + c[0]) * 0.5, yTop + ridgeH, (b[1] + c[1]) * 0.5];
  const centerX = (a[0] + b[0] + c[0] + d[0]) * 0.25;
  const centerZ = (a[1] + b[1] + c[1] + d[1]) * 0.25;

  const eA = [a[0], yTop, a[1]];
  const eB = [b[0], yTop, b[1]];
  const eC = [c[0], yTop, c[1]];
  const eD = [d[0], yTop, d[1]];

  appendOrientedQuad(roofBucket, eA, eB, mB, mA, 0, 0, 1, 1, [0, 1, 0]);
  appendOrientedQuad(roofBucket, eC, eD, mA, mB, 0, 0, 1, 1, [0, 1, 0]);
  appendOrientedTri(wallBucket, eD, eA, mA, [mA[0] - centerX, 0, mA[2] - centerZ]);
  appendOrientedTri(wallBucket, eB, eC, mB, [mB[0] - centerX, 0, mB[2] - centerZ]);
}

/**
 * 美原小学校体育館のアーチ型かまぼこ屋根（8分割スムースアーチ）
 */
function appendGymBarrelRoof(roofBucket, wallBucket, pts, yTop, archRise = 3.2) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1];
    if (p[1] > maxZ) maxZ = p[1];
  }
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const segs = 8;
  const zMid = (minZ + maxZ) * 0.5;
  const xMid = (minX + maxX) * 0.5;
  const gUv = [0.06, 0.52];

  if (spanX >= spanZ) {
    const halfSpan = spanZ * 0.5;
    for (let s = 0; s < segs; s++) {
      const a0 = Math.PI * (s / segs);
      const a1 = Math.PI * ((s + 1) / segs);
      const z0 = zMid - Math.cos(a0) * halfSpan;
      const y0 = yTop + Math.sin(a0) * archRise;
      const z1 = zMid - Math.cos(a1) * halfSpan;
      const y1 = yTop + Math.sin(a1) * archRise;
      appendOrientedQuad(
        roofBucket,
        [minX - 0.35, y0, z0],
        [maxX + 0.35, y0, z0],
        [maxX + 0.35, y1, z1],
        [minX - 0.35, y1, z1],
        0, s / segs, 1, (s + 1) / segs,
        [0, 1, 0]
      );
      appendOrientedTri(wallBucket, [minX, yTop, z0], [minX, yTop, z1], [minX, y1, z1], [-1, 0, 0], gUv, gUv, gUv);
      if (y0 > yTop + 0.05) {
        appendOrientedTri(wallBucket, [minX, yTop, z0], [minX, y1, z1], [minX, y0, z0], [-1, 0, 0], gUv, gUv, gUv);
      }
      appendOrientedTri(wallBucket, [maxX, yTop, z0], [maxX, yTop, z1], [maxX, y1, z1], [1, 0, 0], gUv, gUv, gUv);
      if (y0 > yTop + 0.05) {
        appendOrientedTri(wallBucket, [maxX, yTop, z0], [maxX, y1, z1], [maxX, y0, z0], [1, 0, 0], gUv, gUv, gUv);
      }
    }
  } else {
    const halfSpan = spanX * 0.5;
    for (let s = 0; s < segs; s++) {
      const a0 = Math.PI * (s / segs);
      const a1 = Math.PI * ((s + 1) / segs);
      const x0 = xMid - Math.cos(a0) * halfSpan;
      const y0 = yTop + Math.sin(a0) * archRise;
      const x1 = xMid - Math.cos(a1) * halfSpan;
      const y1 = yTop + Math.sin(a1) * archRise;
      appendOrientedQuad(
        roofBucket,
        [x0, y0, minZ - 0.35],
        [x0, y0, maxZ + 0.35],
        [x1, y1, maxZ + 0.35],
        [x1, y1, minZ - 0.35],
        0, s / segs, 1, (s + 1) / segs,
        [0, 1, 0]
      );
    }
  }
}

function collapseVertexSlices(slices, extraMeshes, cx, gy, cz, backupStore) {
  for (const s of slices) {
    if (!s.mesh || !s.mesh.geometry) continue;
    const pos = s.mesh.geometry.attributes.position;
    if (!pos) continue;
    const arr = pos.array;
    const i0 = s.vStart * 3;
    const i1 = (s.vStart + s.vCount) * 3;
    if (!backupStore.has(s)) {
      backupStore.set(s, arr.slice(i0, i1));
    }
    for (let i = s.vStart; i < s.vStart + s.vCount; i++) {
      const o = i * 3;
      arr[o] = cx;
      arr[o + 1] = gy - 60;
      arr[o + 2] = cz;
    }
    if (pos.addUpdateRange) pos.addUpdateRange(i0, i1 - i0);
    pos.needsUpdate = true;
  }
  for (const m of extraMeshes || []) {
    if (m) m.visible = false;
  }
}

function restoreAllSlices(backupStore, extraMeshSets) {
  const touched = new Set();
  for (const [s, orig] of backupStore.entries()) {
    if (!s.mesh || !s.mesh.geometry) continue;
    const pos = s.mesh.geometry.attributes.position;
    if (!pos) continue;
    pos.array.set(orig, s.vStart * 3);
    touched.add(pos);
  }
  for (const pos of touched) {
    pos.clearUpdateRanges?.();
    pos.needsUpdate = true;
  }
  backupStore.clear();
  for (const arr of extraMeshSets) {
    for (const m of arr) {
      if (m) m.visible = true;
    }
  }
}

/**
 * 弥生町歩道橋（3スパン立体鋼製歩道橋・支柱・転落防止柵・階段付き！2ドローコール）
 */
function buildPedestrianOverpass(THREE, townGroup, townData, newColliders, pbr, groundFn) {
  const op = townData?.meta?.overpass || {
    A: [-137.0, -28.9],
    B: [-144.7, -9.6],
    C: [-163.4, 7.4],
    D: [-176.7, -17.9],
  };
  const steelBucket = createGeoBucket();
  const deckBucket = createGeoBucket();
  const deckW = 2.4;
  const deckH = 5.2;

  const nodes = [op.A, op.B, op.C, op.D];
  const nodeY = nodes.map(([nx, nz]) => groundFn(nx, nz) + deckH);

  // 支柱＋深埋め基礎＋フーチング台座＋コライダー
  for (let i = 0; i < nodes.length; i++) {
    const [px, pz] = nodes[i];
    const gy = groundFn(px, pz);
    appendBox(steelBucket, px, (gy - 1.1 + nodeY[i]) * 0.5, pz, 0.72, nodeY[i] - gy + 1.1, 0.72);
    appendBox(deckBucket, px, gy - 0.15, pz, 1.38, 1.05, 1.38);
    // 踊り場デッキ
    appendBox(steelBucket, px, nodeY[i] - 0.25, pz, 2.8, 0.52, 2.8);
    appendBox(deckBucket, px, nodeY[i] + 0.03, pz, 2.6, 0.06, 2.6);
    newColliders.push({ minX: px - 0.55, maxX: px + 0.55, minZ: pz - 0.55, maxZ: pz + 0.55, bldId: 'overpass' });
  }

  // 3スパン桁（A→B, B→C, C→D）＋両側安全柵（2段横レール＋縦柱）
  const spans = [[0, 1], [1, 2], [2, 3]];
  for (const [i0, i1] of spans) {
    const [ax, az] = nodes[i0];
    const [bx, bz] = nodes[i1];
    const ay = nodeY[i0];
    const by = nodeY[i1];
    const len = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;

    // 鋼製主桁＆床版
    appendBeamBetween(steelBucket, ax, ay - 0.28, az, bx, by - 0.28, bz, deckW, 0.55);
    appendBeamBetween(deckBucket, ax, ay + 0.03, az, bx, by + 0.03, bz, deckW - 0.22, 0.06);

    // 両側の転落防止柵（高さ 0.55m & 1.15m）
    for (const side of [-1, 1]) {
      const ox = nx * (deckW * 0.5 - 0.08) * side;
      const oz = nz * (deckW * 0.5 - 0.08) * side;
      appendBeamBetween(steelBucket, ax + ox, ay + 1.15, az + oz, bx + ox, by + 1.15, bz + oz, 0.09, 0.09);
      appendBeamBetween(steelBucket, ax + ox, ay + 0.58, az + oz, bx + ox, by + 0.58, bz + oz, 0.07, 0.07);
      const posts = Math.max(3, Math.floor(len / 2.6));
      for (let p = 0; p <= posts; p++) {
        const t = p / posts;
        const px = ax + (bx - ax) * t + ox;
        const pz = az + (bz - az) * t + oz;
        const py = ay + (by - ay) * t;
        appendBox(steelBucket, px, py + 0.58, pz, 0.09, 1.18, 0.09);
      }
    }
  }

  // 歩道側へ降りる3本の階段フライト（A北向き, B北東向き, D南向き）
  const stairs = [
    { top: op.A, topY: nodeY[0], dx: 0.72, dz: -0.69 },
    { top: op.B, topY: nodeY[1], dx: 0.75, dz: 0.66 },
    { top: op.D, topY: nodeY[3], dx: -0.65, dz: -0.76 },
  ];
  for (const st of stairs) {
    const stairLen = 11.2;
    const stairW = 1.65;
    const ex = st.top[0] + st.dx * stairLen;
    const ez = st.top[1] + st.dz * stairLen;
    const ey = groundFn(ex, ez) + 0.14;
    const sNx = -st.dz;
    const sNz = st.dx;
    appendBeamBetween(steelBucket, st.top[0], st.topY - 0.15, st.top[1], ex, ey, ez, stairW, 0.36);
    appendBeamBetween(deckBucket, st.top[0], st.topY + 0.02, st.top[1], ex, ey + 0.08, ez, stairW - 0.24, 0.08);
    for (const side of [-1, 1]) {
      const ox = sNx * (stairW * 0.5 - 0.06) * side;
      const oz = sNz * (stairW * 0.5 - 0.06) * side;
      appendBeamBetween(steelBucket, st.top[0] + ox, st.topY + 0.98, st.top[1] + oz, ex + ox, ey + 0.98, ez + oz, 0.08, 0.08);
    }
    // 接地台（5m地形下端まで確実に埋設）
    appendBox(steelBucket, ex, ey - 0.42, ez, 2.0, 1.05, 2.0);
  }

  const msMill = pbr?.sets?.ms_mill_steel || null;
  const msConc = pbr?.sets?.ms_concrete || null;
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#9eb4c9',
    map: msMill?.map || null,
    normalMap: msMill?.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: msMill?.roughnessMap || null,
    emissive: '#223142',
    emissiveIntensity: 0.35,
    roughness: 0.52,
    metalness: 0.56,
    envMapIntensity: 1.15,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: '#4f5763',
    map: msConc?.map || null,
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: msConc?.roughnessMap || null,
    roughness: 0.90,
    metalness: 0.05,
  });
  const steelMesh = finalizeBucket(THREE, steelBucket, steelMat, townGroup, 'mihara_overpass_steel');
  const deckMesh = finalizeBucket(THREE, deckBucket, deckMat, townGroup, 'mihara_overpass_deck');
  const xs = nodes.map((n) => n[0]);
  const zs = nodes.map((n) => n[1]);
  const minX = Math.min(...xs) - 8;
  const maxX = Math.max(...xs) + 8;
  const minZ = Math.min(...zs) - 8;
  const maxZ = Math.max(...zs) + 8;
  return {
    id: 'overpass',
    name: '弥生町歩道橋',
    cx: (minX + maxX) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    minX, maxX, minZ, maxZ,
    gy: groundFn((minX + maxX) * 0.5, (minZ + maxZ) * 0.5),
    h: 6.8,
    color: '#8aa4bc',
    roofColor: '#4f5763',
    hp: 2,
    slices: [
      ...(steelMesh ? [{ mesh: steelMesh, vStart: 0, vCount: steelMesh.geometry.attributes.position.count }] : []),
      ...(deckMesh ? [{ mesh: deckMesh, vStart: 0, vCount: deckMesh.geometry.attributes.position.count }] : []),
    ],
    extraMeshes: [],
  };
}

/**
 * 2023年新築・地上8階建「所沢美原総合病院」（メイン病棟・玄関棟・車寄せキャノピー・屋上看板）
 */
function buildHospitalLandmark(THREE, townGroup, townData, atlases, newColliders, pbr, emissiveMats, dayNightMats, groundFn, facadeInteriorUniforms = null) {
  const lot = townData?.meta?.hospitalLot || { cx: 290.0, cz: -32.0, minX: 266.0, maxX: 314.0, minZ: -56.0, maxZ: -8.0, h: 28.0 };
  const hospFootprint = [
    [lot.cx - 21.2, lot.cz - 19.2],
    [lot.cx + 21.2, lot.cz - 19.2],
    [lot.cx + 21.2, lot.cz + 24.2],
    [lot.cx - 21.2, lot.cz + 24.2],
  ];
  const hospElev = computeFootprintElevation(hospFootprint, groundFn);
  const gy = hospElev.padY;
  const msConc = pbr?.sets?.ms_concrete || null;

  const wallMat = new THREE.MeshStandardMaterial({
    color: '#f2efe7',
    map: atlases.hospitalFacadeTex || atlases.schoolWindowsTex,
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: msConc?.roughnessMap || null,
    emissiveMap: atlases.hospitalFacadeTex || atlases.schoolWindowsTex,
    emissive: '#fff4dc',
    emissiveIntensity: 0.56,
    roughness: 0.85,
  });
  if (facadeInteriorUniforms) attachFacadeInterior(wallMat, 'hospital', facadeInteriorUniforms);
  if (dayNightMats) {
    dayNightMats.push({
      mat: wallMat,
      dayMap: atlases.hospitalFacadeDayTex || atlases.hospitalFacadeTex,
      nightMap: atlases.hospitalFacadeTex || atlases.schoolWindowsTex,
      dayColor: '#f6f4ee',
      nightColor: '#f2efe7',
      eve: 0.56,
    });
  }
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#6e7784',
    map: msConc?.map || null,
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughnessMap: msConc?.roughnessMap || null,
    emissive: '#252b34',
    emissiveIntensity: 0.42,
    roughness: 0.85,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#d8e0dc',
    map: msConc?.map || null,
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: msConc?.roughnessMap || null,
    emissive: '#26302d',
    emissiveIntensity: 0.32,
    roughness: 0.72,
  });
  if (emissiveMats) {
    emissiveMats.push(
      { mat: roofMat, eve: 0.42, kind: 'roof' },
      { mat: trimMat, eve: 0.32, kind: 'roof' }
    );
  }

  const bodyBucket = createGeoBucket();
  // メイン8階建病棟（42×34×28m）
  appendBox(bodyBucket, lot.cx, gy + lot.h * 0.5 - 1.0, lot.cz - 2.0, 42.0, lot.h + 2.0, 34.0, 2.0, 1.0);
  // 通り寄り低層外来ウィング（34×12×11.5m）
  appendBox(bodyBucket, lot.cx, gy + 5.75 - 1.0, lot.cz + 18.0, 34.0, 13.5, 12.0, 1.8, 0.42);
  const hospWallMesh = finalizeBucket(THREE, bodyBucket, wallMat, townGroup, 'mihara_hospital_walls');

  const detailBucket = createGeoBucket();
  // MatSynth コンクリート擁壁基礎テラス（5m斜面下端まで完全埋設）＋車寄せスロープ
  const plinthH = Math.max(0.8, gy - hospElev.foundationBot);
  appendBox(detailBucket, lot.cx, (gy + hospElev.foundationBot) * 0.5, lot.cz + 2.5, 43.2, plinthH, 44.2, 4.0, 0.5);
  const approachY = groundFn(lot.cx, lot.cz + 29.0);
  appendBeamBetween(detailBucket, lot.cx, gy - 0.04, lot.cz + 24.2, lot.cx, approachY + 0.02, lot.cz + 29.6, 14.0, 0.22);
  // 屋上ペントハウス機械室＆パラペット
  appendBox(detailBucket, lot.cx, gy + lot.h + 2.0, lot.cz - 4.0, 18.0, 4.0, 12.0);
  appendBox(detailBucket, lot.cx, gy + lot.h + 0.35, lot.cz - 2.0, 43.0, 0.7, 35.0);
  // 1F 車寄せ（Porte-Cochère）キャノピー＋柱
  appendBox(detailBucket, lot.cx, gy + 4.8, lot.cz + 26.2, 16.0, 0.65, 5.6);
  appendBox(detailBucket, lot.cx - 6.8, gy + 2.4, lot.cz + 28.4, 0.6, 4.8, 0.6);
  appendBox(detailBucket, lot.cx + 6.8, gy + 2.4, lot.cz + 28.4, 0.6, 4.8, 0.6);
  const hospTrimMesh = finalizeBucket(THREE, detailBucket, trimMat, townGroup, 'mihara_hospital_trim');

  // 病院屋上看板「✚ 所沢美原総合病院」（-X ミニストップ側 ＆ +Z 通り側の2面発光！）
  const extraMeshes = [];
  if (atlases.hospitalSignTex) {
    const signMat = new THREE.MeshStandardMaterial({
      map: atlases.hospitalSignTex,
      emissiveMap: atlases.hospitalSignTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.75,
      roughness: 0.3,
    });
    const signW = 16.0;
    const signH = 4.0;
    // -X側（ミニストップ・歩道橋方向から正面！）
    const signWest = new THREE.Mesh(new THREE.BoxGeometry(0.45, signH, signW), [
      signMat, signMat, roofMat, roofMat, roofMat, roofMat,
    ]);
    signWest.position.set(lot.cx - 21.1, gy + lot.h - 2.2, lot.cz - 2.0);
    townGroup.add(signWest);
    // +Z側（美原小学校前通り・市民体育館側から正面！）
    const signAve = new THREE.Mesh(new THREE.BoxGeometry(signW, signH, 0.45), [
      roofMat, roofMat, roofMat, roofMat, signMat, signMat,
    ]);
    signAve.position.set(lot.cx, gy + lot.h - 2.2, lot.cz + 15.2);
    townGroup.add(signAve);
    extraMeshes.push(signWest, signAve);
  }

  newColliders.push({ minX: lot.cx - 21.5, maxX: lot.cx + 21.5, minZ: lot.cz - 19.5, maxZ: lot.cz + 24.5, bldId: 'hospital' });
  return {
    id: 'hospital',
    name: '所沢美原総合病院',
    cx: lot.cx,
    cz: lot.cz,
    minX: lot.cx - 21.5,
    maxX: lot.cx + 21.5,
    minZ: lot.cz - 19.5,
    maxZ: lot.cz + 24.5,
    gy,
    h: lot.h + 4.0,
    color: '#e8e3d8',
    roofColor: '#6e7784',
    hp: 2,
    slices: [
      ...(hospWallMesh ? [{ mesh: hospWallMesh, vStart: 0, vCount: hospWallMesh.geometry.attributes.position.count }] : []),
      ...(hospTrimMesh ? [{ mesh: hospTrimMesh, vStart: 0, vCount: hospTrimMesh.geometry.attributes.position.count }] : []),
    ],
    extraMeshes,
  };
}

function buildSchoolAndRoadsideProps(THREE, townGroup, townData, atlases, avenueTreeSpots, pbr, lampRefs, poolRefs, avenue, network, groundFn) {
  const lm = (townData.landmarks || []).find((l) => l.name && l.name.includes('美原小学校'));
  const baseSchoolX = lm ? lm.x : 109.0;
  const baseSchoolZ = lm ? lm.z : 83.4;

  // 美原小学校の実在プール水面（航空写真より x=161.8, z=127.1）
  const poolY = groundFn(161.8, 127.1) + 0.08;
  const poolWater = new THREE.Mesh(
    new THREE.PlaneGeometry(25.0, 13.5),
    new THREE.MeshStandardMaterial({
      color: '#1fa2dc',
      emissive: '#0c4a6e',
      emissiveIntensity: 0.35,
      roughness: 0.12,
      metalness: 0.25,
    })
  );
  poolWater.rotation.x = -Math.PI * 0.5;
  poolWater.position.set(161.8, poolY, 127.1);
  townGroup.add(poolWater);

  // 校庭道路沿いコンクリート擁壁塀＋フェンス（5m実地形に沿って約4.5m刻みで連続追従！）
  const baseWallBucket = createGeoBucket();
  const fenceBucket = createGeoBucket();
  const fyGate = groundFn(64.3, 26.6);
  // The wall stops at the open gate. Keep the same spans for the physics proxies.
  avenue.fixtures.push(
    {kind:'fence',x:57.5,z:26.6,w:3.5,l:.175,height:.90},
    {kind:'fence',x:102.5,z:26.6,w:35.5,l:.175,height:2.16},
    ...[61.2,67.4].map(x=>({kind:'fence',x,z:26.6,w:.34,l:.34,height:2.16}))
  );
  const addSlopeWallSpan = (x0, x1) => {
    const pts = sampleEdgeHeights(x0, 26.6, x1, 26.6, groundFn, 4.5);
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az, ay] = pts[i];
      const [bx, bz, by] = pts[i + 1];
      const segLen = bx - ax;
      const topA = ay + 0.90, topB = by + 0.90;
      const botA = ay - 0.85, botB = by - 0.85;
      appendOrientedQuad(baseWallBucket, [ax, botA, az - 0.18], [bx, botB, bz - 0.18], [bx, topB, bz - 0.18], [ax, topA, az - 0.18], 0, 0, segLen / 4, 0.8, [0, 0, -1]);
      appendOrientedQuad(baseWallBucket, [bx, botB, bz + 0.18], [ax, botA, az + 0.18], [ax, topA, az + 0.18], [bx, topB, bz + 0.18], 0, 0, segLen / 4, 0.8, [0, 0, 1]);
      appendOrientedQuad(baseWallBucket, [ax, topA, az - 0.18], [bx, topB, bz - 0.18], [bx, topB, bz + 0.18], [ax, topA, az + 0.18], 0, 0, segLen / 4, 0.2, [0, 1, 0]);
    }
  };
  addSlopeWallSpan(54.0, 60.86);
  addSlopeWallSpan(67.74, 138.0);
  for (const gx of [61.2, 67.4]) {
    const gyP = groundFn(gx, 26.6);
    appendBox(baseWallBucket, gx, gyP + 0.65, 26.6, 0.68, 3.02, 0.68);
  }
  const fencePts = sampleEdgeHeights(68.0, 26.6, 138.0, 26.6, groundFn, 4.5);
  for (let i = 0; i < fencePts.length - 1; i++) {
    const [ax, az, ay] = fencePts[i];
    const [bx, bz, by] = fencePts[i + 1];
    appendBeamBetween(fenceBucket, ax, ay + 2.14, az, bx, by + 2.14, bz, 0.08, 0.08);
    appendBeamBetween(fenceBucket, ax, ay + 1.50, az, bx, by + 1.50, bz, 0.08, 0.06);
  }
  for (let fx = 68.5; fx <= 137.5; fx += 4.5) {
    const pyF = groundFn(fx, 26.6);
    appendBox(fenceBucket, fx, pyF + 1.48, 26.6, 0.08, 1.35, 0.08);
  }
  for (let x = 68; x <= 137.9; x += 0.36) {
    const pyF = groundFn(x, 26.6);
    appendBox(fenceBucket, x, pyF + 1.51, 26.6, 0.019, 1.17, 0.019);
  }

  const msConc = pbr?.sets?.ms_concrete || null;
  const concreteFenceMat = new THREE.MeshStandardMaterial({
    color: '#c4beb2',
    map: msConc?.map || null,
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: msConc?.roughnessMap || null,
    roughness: 0.88,
  });
  const steelFenceMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.52, metalness: 0.62 });
  finalizeBucket(THREE, baseWallBucket, concreteFenceMat, townGroup, 'school_wall');
  finalizeBucket(THREE, fenceBucket, steelFenceMat, townGroup, 'school_fence');

  // 校門サイン「所沢市立 美原小学校」
  if (atlases.schoolSignTex) {
    const signMat = new THREE.MeshStandardMaterial({
      map: atlases.schoolSignTex,
      emissiveMap: atlases.schoolSignTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.38,
      roughness: 0.4,
    });
    const gateSign = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 0.14), [
      concreteFenceMat, concreteFenceMat, concreteFenceMat, concreteFenceMat, signMat, signMat,
    ]);
    gateSign.position.set(64.3, fyGate + 2.48, 26.6);
    townGroup.add(gateSign);
  }

  // 交差点標識「美原小学校前」
  if (atlases.intersectionSignTex) {
    const py = groundFn(16.5, 22.8);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 4.6, 8), steelFenceMat);
    pole.position.set(16.5, py + 2.3, 22.8);
    townGroup.add(pole);
    const intMat = new THREE.MeshStandardMaterial({
      map: atlases.intersectionSignTex,
      emissiveMap: atlases.intersectionSignTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.42,
      roughness: 0.35,
    });
    const intSign = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.62, 0.08), [
      steelFenceMat, steelFenceMat, steelFenceMat, steelFenceMat, intMat, intMat,
    ]);
    intSign.position.set(16.5, py + 4.35, 22.8);
    townGroup.add(intSign);
  }

  // 校舎屋上の時計塔シルエット
  const schoolClock = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 2.8, 4.2),
    new THREE.MeshStandardMaterial({ color: '#e5e0d3', roughness: 0.75 })
  );
  schoolClock.position.set(baseSchoolX - 24, groundFn(baseSchoolX, baseSchoolZ) + 13.4, baseSchoolZ - 32);
  townGroup.add(schoolClock);

  // ---- 実在の並木ベルト（植樹帯の中＋美原小外周＋並木四丁目：InstancedMesh 2コール！） ----
  const treeCoords = [...avenueTreeSpots];
  // 美原小学校 南側校庭外周
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    treeCoords.push([16 + t * 38, 65 + t * 69, 1.1 + (i % 3) * 0.2]);
  }
  // 並木四丁目・南側通りのケヤキ並木
  for (let i = 0; i <= 11; i++) {
    const t = i / 11;
    treeCoords.push([-30 - t * 80, 34 - t * 12, 1.05 + (i % 3) * 0.18]);
  }
  // 体育館わき＆校舎裏の植栽
  for (let z = 62; z <= 132; z += 11) treeCoords.push([142, z, 1.05]);

  treeCoords.push(...residenceTrees(),...kitaTrees());
  avenue.initTrees(treeCoords,network);

  // ---- 美原小学校前〜病院通りの沿道街灯（InstancedMesh 2コール！） ----
  const poleSpots = [];
  for (let px = -140; px <= 380; px += 28) {
    if (Math.abs(px) < 18) continue;
    if (Math.abs(px-206)>11 && Math.abs(px-318)>10 && Math.abs(px-114.7)>7) poleSpots.push([px, streetZ(px)+4.65]);
  }
  const poleMat = new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.8 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffe8b5' });
  if (lampRefs) lampRefs.push(bulbMat);
  const dm = new THREE.Object3D();
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 7.6, 6), poleMat, poleSpots.length);
  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.14, 0.85), bulbMat, poleSpots.length);
  const avePoolMat = new THREE.MeshBasicMaterial({
    color: '#ffd89b',
    map: atlases.lightPoolTex,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const avePools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), avePoolMat, poleSpots.length);
  if (poolRefs) poolRefs.push(avePoolMat);
  poleSpots.forEach(([px, pz], i) => {
    const gy = groundFn(px, pz);
    dm.position.set(px, gy + 3.78, pz);
    dm.rotation.set(0, 0, 0);
    dm.scale.set(1, 1, 1);
    dm.updateMatrix();
    poles.setMatrixAt(i, dm.matrix);

    dm.position.set(px, gy + 5.75, pz - 0.85);
    dm.updateMatrix();
    bulbs.setMatrixAt(i, dm.matrix);

    dm.position.set(px, gy + 0.04, pz - 3.0);
    dm.rotation.set(-Math.PI * 0.5, 0, 0);
    dm.scale.set(11.5, 11.5, 1);
    dm.updateMatrix();
    avePools.setMatrixAt(i, dm.matrix);
    avenue.fixtures.push(fixture('pole',px,pz,.16,.16,(x,z)=>{
      dm.rotation.set(z*.42,0,-x*.42);dm.scale.set(1,1,1);
      for(const [m,h,off] of [[poles,3.78,0],[bulbs,5.75,-.85]]){
        dm.position.set(0,h,off).applyQuaternion(dm.quaternion);
        dm.position.add(new THREE.Vector3(px,gy,pz));
        dm.updateMatrix();m.setMatrixAt(i,dm.matrix);m.instanceMatrix.needsUpdate=true;
      }
    }));
  });
  poles.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  avePools.instanceMatrix.needsUpdate = true;
  poles.name = 'mihara_ave_poles';
  bulbs.name = 'mihara_ave_lamps';
  avePools.name = 'mihara_ave_pools';
  townGroup.add(poles, bulbs, avePools);
}

function sampleOuterGroundY(outerData, x, z) {
  if (!outerData || !outerData.dem || !outerData.dem.cm) return 0;
  const r = Math.hypot(x, z);
  if (r <= 24) return 0;
  const { n, step, cm } = outerData.dem;
  const half = ((n - 1) * step) * 0.5;
  const fx = (x + half) / step;
  const fz = (z + half) / step;
  const ix = Math.max(0, Math.min(n - 2, Math.floor(fx)));
  const iz = Math.max(0, Math.min(n - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - ix));
  const tz = Math.max(0, Math.min(1, fz - iz));
  const h00 = cm[iz * n + ix];
  const h10 = cm[iz * n + ix + 1];
  const h01 = cm[(iz + 1) * n + ix];
  const h11 = cm[(iz + 1) * n + ix + 1];
  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return (hx0 + (hx1 - hx0) * tz) * 0.01 * Math.min(1,(r-24)/8);
}

/**
 * 国土地理院1km×1km詳細街並み＋4km×4km広域道路網ローダー
 */
export function buildMiharaTown(THREE, root, pbr, atlases, registry, opts = {}) {
  const townGroup = new THREE.Group();
  townGroup.name = 'mihara_town_1km';
  root.add(townGroup);

  let disposed = false;
  let ready = false;
  let outerReady = false;
  let townData = null;
  let outerData = null;
  let colliders = [];

  const emissiveMats = [];
  const dayNightMats = [];
  const surfaceMats = [];
  const orthoRefs = [];
  const skirtRefs = [];
  const lampRefs = [];
  const poolRefs = [];
  let currentTimeOfDay = 'evening';
  const facadeInteriorUniforms = createFacadeInteriorUniforms(THREE, cityInteriorEnabled(globalThis.location?.search));

  const applyPresetToRefs = (presetId) => {
    const p = TIME_PRESETS[presetId] || TIME_PRESETS.evening;
    setFacadeInteriorTime(facadeInteriorUniforms, presetId);
    residence?.time(p);
    kita?.time(p);
    sevenEleven?.time(p);
    railways?.time(p);
    terrain5m?.setTimeOfDay(presetId);
    roadsideScenery?.setTimeOfDay(presetId);
    for (const dn of dayNightMats) {
      if (p.isDay) {
        if (dn.mat.map !== dn.dayMap) {
          dn.mat.map = dn.dayMap;
          dn.mat.emissiveMap = null;
          dn.mat.needsUpdate = true;
        }
        dn.mat.color.set(dn.dayColor);
        dn.mat.emissiveIntensity = 0.0;
      } else {
        if (dn.mat.map !== dn.nightMap) {
          dn.mat.map = dn.nightMap;
          dn.mat.emissiveMap = dn.nightMap;
          dn.mat.needsUpdate = true;
        }
        dn.mat.color.set(dn.nightColor);
        dn.mat.emissiveIntensity = dn.eve * p.winScale;
      }
    }
    for (const sm of surfaceMats) {
      sm.mat.color.set(p.isDay ? sm.dayColor : sm.nightColor);
      sm.mat.emissiveIntensity = p.isDay ? 0.0 : sm.nightEmissive;
    }
    for (const item of emissiveMats) {
      if (item.kind === 'win') {
        item.mat.emissiveIntensity = p.isDay ? 0.0 : item.eve * p.winScale;
      } else if (item.kind === 'roof') {
        item.mat.emissiveIntensity = p.isDay ? 0.0 : item.eve * (0.45 + 0.55 * Math.min(1.2, p.hemiInt));
      } else if (item.kind === 'steel') {
        item.mat.emissiveIntensity = p.isDay ? 0.0 : item.eve * (p.id === 'night' ? 0.65 : 1.0);
      } else {
        item.mat.emissiveIntensity = p.id === 'night' ? (item.night ?? item.eve) : item.eve;
      }
    }
    for (const om of orthoRefs) {
      om.color.set(p.orthoColor);
      om.emissive.set(p.orthoEmissive);
      om.emissiveIntensity = p.orthoEmissiveInt;
    }
    for (const sm of skirtRefs) {
      sm.color.set(p.skirtColor);
      sm.emissive.set(p.skirtEmissive);
    }
    for (const lm of lampRefs) {
      if (p.lampScale <= 0.05) lm.color.set('#cbd5e1');
      else if (p.lampScale <= 0.25) lm.color.set('#fde68a');
      else lm.color.set('#ffe8b5');
    }
    for (const pm of poolRefs) {
      pm.opacity = 0.62 * p.lampScale;
    }
  };

  const innerHeight=(x,z)=>sampleTownGroundY(townData,x,z);
  const outerHeight=(x,z)=>sampleOuterGroundY(outerData,x,z);
  let cityRoads=null;
  let terrain5m=null;
  let roadsideScenery=null;
  let outerTerrainMesh=null;
  let refreshOuterTerrain,refreshOuterRoads,refreshOuterLines;
  let outerRoadsMesh=null;
  let outerRoadLinesMesh=null;
  const outerBeacons=[];
  const getCoarseGroundY=(x,z)=>{
    const core=townData && outerData
      ? blendElevation(x,z,innerHeight,outerHeight)
      : townData?innerHeight(x,z):outerHeight(x,z);
    if(cityRoads && cityRoads.isReady())
      return blendCityElevation(x,z,()=>core,(a,b)=>cityRoads.sampleGroundY(a,b));
    return core;
  };
  const getRawUnifiedGroundY=(x,z)=>{
    const coarse=getCoarseGroundY(x,z);
    if(!terrain5m)return coarse;
    const h5=terrain5m.sampleGroundY(x,z,coarse);
    if(h5===null)return coarse;
    return applyStorePadBlend(x,z,h5);
  };
  const getUnifiedGroundY=(x,z)=>{
    const raw=viaductGround(x,z,getRawUnifiedGroundY(x,z));
    return yayoiDriveHeight(x,z,shinGuardDriveHeight(x,z,raw));
  };
  const outerTerrainVertexY = (vx, vz) => {
    const gy = getUnifiedGroundY(vx, vz)-shinGuardTerrainUndercut(vx,vz);
    // The detailed terrain ends exactly on x=-500. Share the same edge
    // vertices and heights before tucking the outer sheet underneath it.
    if(vx>=-710&&vx<=-250&&vz>=-300&&vz<=-34){
      const {along,across}=shinGuardRoadCoordinates(vx,vz);
      if(along>=-209&&along<=197&&Math.abs(across)<16){
        if(vx> -500)return gy-10;
        return gy-(vx===-500?.14:.22);
      }
    }
    const insideCore = Math.max(Math.abs(vx), Math.abs(vz)) < 490;
    if (insideCore) return gy - 10.0;
    // Lower the coarse 20m outer grid beneath depressed underpass roads so it never bridges across the trench
    for (let bi = 0; bi < UNDERPASS_BRIDGES.length; bi++) {
      const b = UNDERPASS_BRIDGES[bi];
      const dx = vx - b.x, dz = vz - b.z;
      const rux = Math.sin(b.roadYaw), ruz = Math.cos(b.roadYaw);
      const along = Math.abs(dx * rux + dz * ruz);
      const across = Math.abs(-dx * ruz + dz * rux);
      if (along < 44 && across < 14) {
        return Math.min(gy - 0.22, getUnifiedGroundY(b.x, b.z) - 0.55);
      }
    }
    return gy - 0.22;
  };
  const fitShinGuardTerrain=(pos,origin,step)=>{
    const bridge=UNDERPASS_BRIDGES[0], u=Math.sin(bridge.roadYaw),v=Math.cos(bridge.roadYaw);
    for(let d=-77;d<=77;d+=1)for(let r=-4.5;r<=4.5;r+=1){
      const x=bridge.x+d*u-r*v,z=bridge.z+d*v+r*u;
      lowerVisualGridAtRoad(pos,origin,origin,200,step,x,z,getUnifiedGroundY(x,z));
    }
  };
  const syncOuterMeshesForRegion=(x0,x1,z0,z1)=>{
    const fitGuard=x0<-392&&x1>-553&&z0<-105&&z1>-235;
    refreshOuterTerrain?.(x0,x1,z0,z1,outerTerrainVertexY,fitGuard?pos=>fitShinGuardTerrain(pos,-2000,20):null);
    refreshOuterRoads?.(x0,x1,z0,z1,(x,z)=>getUnifiedGroundY(x,z)+(inGuardCut(x,z)?.017:.045));
    refreshOuterLines?.(x0,x1,z0,z1,(x,z)=>getUnifiedGroundY(x,z)+.105);
    avenue.refreshRoadHeights?.(getUnifiedGroundY,x0,x1,z0,z1);
    placeholderHouses?.syncGround?.(getUnifiedGroundY,x0,x1,z0,z1);
    for(const b of outerBeacons){
      if(b.x<x0||b.x>x1||b.z<z0||b.z>z1)continue;
      const gy=getUnifiedGroundY(b.x,b.z);
      b.rm.position.y=gy+0.6;
      b.pm.position.y=gy+21;
    }
  };
  const onTerrainCellChanged=(key,gx,gz)=>{
    if(gx>=-3 && gx<=2 && gz>=-3 && gz<=2){
      syncOuterMeshesForRegion(gx*1000-60,(gx+1)*1000+60,gz*1000-60,(gz+1)*1000+60);
    }
    railways.refreshElevations?.(gx*1000-60,(gx+1)*1000+60,gz*1000-60,(gz+1)*1000+60);
  };
  roadsideScenery=createRoadsideScenery(THREE,townGroup,{
    getGroundY:getUnifiedGroundY,inShopApron,
    pbr,
    getMajorRoads:()=>cityRoads?.getMajorRoads?.()||[],
    getCellRoads:(gx,gz)=>cityRoads?.getCellRoadsNear?.(gx,gz)||[],
  });
  const shops=createShopStreets(THREE,townGroup,getUnifiedGroundY,atlases.buildingWindowsTex,facadeInteriorUniforms);
  const terrainCellListeners = new Set([shops.refresh]);
  // Both sides of a newly resolved terrain border blend over 28m.
  const refreshRoadsideNear=(gx,gz,r=1)=>{
    for(let z=gz-r;z<=gz+r;z++)for(let x=gx-r;x<=gx+r;x++)
      if(terrain5m?.hasCell(x,z))roadsideScenery?.refreshCell?.(x+'_'+z,x,z);
  };
  terrain5m=createTerrain5m(THREE,townGroup,{
    getCoarseGroundY,
    pbr,
    onCellLoaded(key,gx,gz){
      onTerrainCellChanged(key,gx,gz);
      cityRoads?.refreshCellFor5m?.(key,gx,gz);
      refreshRoadsideNear(gx,gz);
      for(const fn of terrainCellListeners)fn(key,gx,gz);
    },
    onCellReleased(key,gx,gz){
      onTerrainCellChanged(key,gx,gz);
      cityRoads?.releaseTerrainCell?.(key,gx,gz);
      roadsideScenery?.releaseCell?.(key);
      refreshRoadsideNear(gx,gz);
      for(const fn of terrainCellListeners)fn(key,gx,gz);
    },
  });
  let network=null,mapData=null,mapDirty=true,roadside=null,gardens=null,major=[];
  const minorPages=new Map();
  function refreshMap(){mapDirty=true;}
  function getRoadMap(){
    if(!mapDirty || !network || disposed)return mapData;
    mapDirty=false;
    const high=townData?.landmarks.find(l=>l.name===KITA_NAME);
    const cityMajor=cityRoads?cityRoads.getMajorRoads():[];
    const cityCells=cityRoads?cityRoads.getCellRoads():[];
    mapData={school:network.school,kita:high?[high.x,high.z]:null,home:[HOME.x,HOME.z],seven:SEVEN_SPEC.center,loops:network.loops,
      shops:SHOPS.map(shop=>[...shop.center,'店',shop.style?'#83caff':'#94e399']).concat(
        OUTER_SHOPS.filter(s=>s.kind).map(s=>[...s.center,s.kind==='drug'?'薬':'市','#ffc488']),
        ROADSIDE_PLACES.map(s=>[...s.center,s.kind==='fuel'?'油':'緑',s.kind==='fuel'?'#ffd285':'#b2deb0'])),
      roads:network.roads.concat(major,...minorPages.values(),cityMajor,cityCells)};
    return mapData;
  }

  const avenue = buildAvenue(THREE, townGroup, registry, getUnifiedGroundY, atlases, 6);
  const yuranosato=createYuranosato(townGroup,getUnifiedGroundY,pbr);
  // Refit the foundations if the Shimotomi tile or its 28m-blend west neighbor arrives after the coarse DEM.
  terrainCellListeners.add(key=>{if(key==='2_0'||key==='1_0')yuranosato.dispose();});
  let festival;
  const townLife = createTownLife(THREE, townGroup, getUnifiedGroundY, walkingOffset);
  const railways = createRailways(THREE, townGroup, getUnifiedGroundY, registry, { pbr, atlases });
  const destructionSim = new DestructionSim({ getGroundY: getUnifiedGroundY });
  const destructionView = createDestructionView(THREE, townGroup, pbr, destructionSim);
  const sliceBackup = new Map();
  const extraMeshSets = [];
  const destroyedIds = new Set();
  const pendingChainForGame = [];
  let pavilion,residence,kita,sevenEleven,placeholderHouses,placeholderData=null;
  let allColliderRecords = [];
  let revision=0, nextSync=0;
  const impactSounds=[];

  const syncActiveColliders = () => {
    colliders = destroyedIds.size === 0
      ? allColliderRecords
      : allColliderRecords.filter((c) => !c.bldId || !destroyedIds.has(c.bldId));
    if(pavilion)colliders=colliders.concat(pavilion.colliders());
    revision=destructionSim.panelRevision;
    const rubble=destructionSim.rubbleBounds();
    // Keep transient rubble out of the static grid when a dynamic grid is available.
    if (!opts.onRubbleCollidersReady) colliders=colliders.concat(rubble);
    if (opts.onCollidersReady) opts.onCollidersReady(colliders);
    opts.onRubbleCollidersReady?.(rubble);
  };

  const removeColliderForBuilding = (bldId) => {
    if (!bldId) return;
    if (opts.onRemoveCollider) {
      opts.onRemoveCollider(bldId);
    } else {
      syncActiveColliders();
    }
  };

  const syncRubbleOnly = () => {
    revision = destructionSim.panelRevision;
    if (opts.onRubbleCollidersReady) {
      opts.onRubbleCollidersReady(destructionSim.rubbleBounds());
    } else {
      syncActiveColliders();
    }
  };

  const tryBuildPlaceholderHouses = () => {
    if (disposed || placeholderHouses || !ready || !outerReady || !placeholderData) return;
    placeholderHouses = buildPlaceholderHouses(THREE, townGroup, placeholderData, {
      ground: getUnifiedGroundY,
      pbr,
      atlases,
      landmarkSpecs: CUSTOM_LANDMARK_SPECS.concat(SHOP_LANDMARKS,PLACE_LANDMARKS),
      dayNightMats,
      surfaceMats,
      destructionSim,
      destroyedIds,
      onCollapseSync: null,
      facadeInteriorUniforms,
    });
    allColliderRecords = allColliderRecords.concat(placeholderHouses.colliders);
    syncActiveColliders();
    applyPresetToRefs(currentTimeOfDay);
  };

  const controller = {
    shops,
    fixtures:avenue.fixtures, traffic:townLife.traffic,
    getStreamedRoadBodies:(x,z)=>roadsideScenery?.nearbyFixtures(x,z)??[],
    getStreamStats:()=>({...avenue.stats(),roadside:roadsideScenery?.stats()}),
    getPavilion: ()=>pavilion?.status(),
    drainImpacts: ()=>impactSounds.splice(0).concat(pavilion?.drainSounds()||[]),
    isReady: () => ready,
    isOuterReady: () => outerReady,
    getSevenEleven: () => sevenEleven,
    getPlaceholderHouses: () => placeholderHouses,
    getLandmarkSpecs: () => CUSTOM_LANDMARK_SPECS,
    getApartmentFloorY: () => residence?.getApartmentFloorY?.() ?? (getUnifiedGroundY(HOME.x, HOME.z) + 18.77),
    setApartmentActive: (active) => residence?.setInteriorActive?.(active),
    getRailways: () => railways,
    getGroundY(x,z){
      if(residence && x>343 && x<390 && z< -92)return residence.surface(x,z);
      if(kita && x>220 && x<500 && z>24 && z<130)return kita.surface(x,z);
      return getUnifiedGroundY(x,z);
    },
    getDriveSurfaceY(x,z){
      // Keep the surveyed underpass / town / parking floor independent from
      // other layers at the same x,z. City meshes only own the outlying roads.
      if(Math.max(Math.abs(x),Math.abs(z))>=2002){
        const road=cityRoads?.sampleRoadSurface(x,z);
        if(road!=null)return road;
      }
      return this.getGroundY(x,z);
    },
    getRoadMap,
    getRoadNetwork: ()=>network,
    getCityRoads: ()=>cityRoads,
    getTerrain5m: ()=>terrain5m,
    addTerrainCellListener(fn){if(typeof fn==='function')terrainCellListeners.add(fn);},
    findNearestDrivePose(x,z){
      const pools=[network?.roads||[],major,cityRoads?cityRoads.getCellRoads():[],cityRoads?cityRoads.getMajorRoads():[]];
      let best=null;
      for(const list of pools){
        const cand=findNearestRoadPose(list,x,z);
        if(cand && (!best || cand.dist<best.dist))best=cand;
      }
      return best;
    },
    getColliders: () => colliders,
    getOuterLandmarks: () => (outerData?.landmarks || []),
    getLifeStats: () => ({ ...townLife.getStats(), ...railways.getStats() }),
    getDestructionStats: () => destructionSim.getStats(),
    countTargetsInRadius(x, z, radius = 14) {
      return destructionSim.countInRadius(x, z, radius);
    },
    setBlastPreview(x, y, z, radius, hitCount, visible, driving=false) {
      destructionView.setBlastPreview(x, y, z, radius, hitCount, visible, driving);
    },
    drainChainCollapsed() {
      if (pendingChainForGame.length === 0) return [];
      return pendingChainForGame.splice(0, pendingChainForGame.length);
    },
    pickDestructibleTarget(ox, oy, oz, dx, dy, dz, maxDist = 650) {
      return destructionSim.pickTarget(ox, oy, oz, dx, dy, dz, maxDist);
    },
    warmupDestruction(renderer, camera, scene) {
      destructionView.warmup?.(renderer, camera, scene);
    },
    ram(event) {
      const hit=destructionSim.ram(event);
      if(hit)removeColliderForBuilding(hit.id);
      return hit;
    },
    detonateAt(x, y, z, radius = 18, power = 24, beamFromY = null) {
      if (beamFromY != null) destructionView.triggerBeam(x, y, z, beamFromY);
      const res = destructionSim.detonate(x, y, z, radius, power);
      for (const b of res.collapsed) removeColliderForBuilding(b.id);
      return res;
    },
    restoreAllBuildings() {
      restoreAllSlices(sliceBackup, extraMeshSets);
      destroyedIds.clear();
      pendingChainForGame.length = 0;
      for(const item of avenue.fixtures)item.reset?.();
      roadsideScenery?.restoreFixtures();
      shops.restore();
      townLife.restore();
      impactSounds.length=0;nextSync=0;
      placeholderHouses?.restoreAll();
      destructionSim.reset();
      destructionView.reset();
      pavilion?.reset();
      syncActiveColliders();
    },
    update(dt, elapsed, playerInfo) {
      if (ready) avenue.update(playerInfo);
      roadsideScenery?.update(playerInfo);
      if(playerInfo){
        shops.update(dt,playerInfo.x,playerInfo.z);
        kita?.update(playerInfo.x,playerInfo.z);
        residence?.update(playerInfo.x,playerInfo.z,playerInfo.commute?.door,Boolean(playerInfo.insideHome));
        sevenEleven?.update(dt,elapsed,playerInfo.x,playerInfo.z);
        yuranosato.update(playerInfo,currentTimeOfDay,cityRoads?.isReady());
        roadside?.update(playerInfo.x,playerInfo.z);
        gardens?.update(playerInfo.x,playerInfo.z);
      }
      townLife.update(dt, elapsed, playerInfo);
      festival?.update(dt, playerInfo, TIME_PRESETS[currentTimeOfDay].isDay);
      railways.update(dt, elapsed, playerInfo);
      if(cityRoads && playerInfo)cityRoads.update(playerInfo);
      if(terrain5m && playerInfo)terrain5m.update(playerInfo);
      pavilion?.update(dt,playerInfo);
      destructionView.sync(dt,playerInfo);
      const contact=destructionSim.panelContact;
      if(contact){
        if(playerInfo && Math.hypot(contact.x-playerInfo.x,contact.z-playerInfo.z)<50)impactSounds.push('panel');
        destructionSim.panelContact=null;
      }
      nextSync-=dt;
      if(revision!==destructionSim.panelRevision && nextSync<=0){
        syncRubbleOnly();nextSync=.35;
      }
      const chains = destructionSim.drainChainCollapsed();
      if (chains.length > 0) {
        for (const nb of chains) {
          removeColliderForBuilding(nb.id);
          pendingChainForGame.push(nb);
        }
      }
    },
    setFacadeInteriorEnabled(on) {
      facadeInteriorUniforms.uInteriorEnabled.value = on ? 1.0 : 0.0;
    },
    setTimeOfDay(presetId) {
      currentTimeOfDay = TIME_PRESETS[presetId] ? presetId : 'evening';
      applyPresetToRefs(currentTimeOfDay);
    },
    setNight(night01) {
      this.setTimeOfDay(night01 > 0.5 ? 'night' : 'evening');
    },
    dispose() {
      disposed = true;
      pavilion?.dispose();
      residence?.dispose();
      sevenEleven?.dispose();
      yuranosato.dispose();
      placeholderHouses?.dispose();
      gardens?.dispose();
      roadside?.dispose();
      shops.dispose();
      avenue.dispose();
      cityRoads?.dispose();
      terrain5m?.dispose();
      roadsideScenery?.dispose();
      festival?.dispose();
      townLife.dispose();
      railways.dispose();
      destructionView.dispose();
      townGroup.traverse((obj) => {
        if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
        if (obj.material) {
          const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of ms) {
            if (m && m.dispose) m.dispose();
          }
        }
      });
    },
  };

  const url = new URL('../assets/map/mihara_1km.json', import.meta.url).href;
  const orthoUrl = new URL('../assets/map/mihara_ortho.webp', import.meta.url).href;
  const outerUrl = new URL('../assets/avenue/arteries.json', import.meta.url).href;
  const outerOrthoUrl = new URL('../assets/map/mihara_ortho_4km.webp', import.meta.url).href;
  const texLoader = new THREE.TextureLoader();

  // ---- 4km×4km 広域道路網・鉄道路線・空中写真地形（ドライブ＆空飛行用・5メッシュのみ！） ----
  const adjustments=fetch(new URL('../assets/avenue/clearance.json',import.meta.url))
    .then(res=>{if(!res.ok)throw new Error('Road clearance '+res.status);return res.json();})
    .catch(error=>{console.warn('[mihara-town] clearance skipped',error);return {};});
  const detailed=fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
  const core5mReady = terrain5m ? terrain5m.preloadCore() : Promise.resolve({ loaded: 0, total: 0 });
  fetch(new URL('../assets/map/placeholder-houses-near.json?v=32', import.meta.url).href)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((ph) => {
      if (disposed) return;
      placeholderData = ph;
      tryBuildPlaceholderHouses();
    })
    .catch((err) => {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[mihara-town] placeholder houses skipped:', err?.message || err);
      }
    });
  fetch(outerUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then(async (odata) => {
      await Promise.all([detailed,adjustments]).catch(()=>null);
      if (disposed) return;
      outerData = odata;
      major=decodeRoads(odata.r,1);
      refreshMap();

      // The outer 20 m grid deforms dynamically to live 5 m terrain cells when they finish loading.
      const oTerrainGeo = new THREE.PlaneGeometry(4000, 4000, 200, 200);
      oTerrainGeo.rotateX(-Math.PI * 0.5);
      refineGuardTerrain(THREE,oTerrainGeo,20);
      const oPos = oTerrainGeo.attributes.position;
      for (let i = 0; i < oPos.count; i++) {
        const vx = oPos.getX(i);
        const vz = oPos.getZ(i);
        oPos.setY(i, outerTerrainVertexY(vx, vz));
      }
      fitShinGuardTerrain(oPos,-2000,20);
      oTerrainGeo.computeVertexNormals();
      const oOrthoTex = texLoader.load(outerOrthoUrl);
      oOrthoTex.colorSpace = THREE.SRGBColorSpace;
      oOrthoTex.anisotropy = 4;
      registry.push(oOrthoTex);
      const oTerrainMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: oOrthoTex,
        emissiveMap: oOrthoTex,
        emissive: '#a8bdd8',
        emissiveIntensity: 0.34,
        roughness: 0.98,
        metalness: 0.0,
        envMapIntensity: 0.10,
      });
      orthoRefs.push(oTerrainMat);
      outerTerrainMesh = new THREE.Mesh(oTerrainGeo, oTerrainMat);
      refreshOuterTerrain=createHeightRegionEditor(oTerrainGeo,{normals:true});
      outerTerrainMesh.name = 'mihara_outer_ortho_terrain';
      townGroup.add(outerTerrainMesh);

      // 2. 4km×4km 外側道路リボン＆幹線中央破線（6m分割で5m地形へリアルタイム追従・2ドローコール）
      const oRoadBucket = createGeoBucket();
      const oDashBucket = createGeoBucket();
      for (const rd of odata.r || []) {
        const halfW = rd[0] * 0.5;
        const cls = rd[1];
        const pts = [];
        for (let i = 2; i < rd.length; i += 2) pts.push([rd[i], rd[i + 1]]);
        for (let i = 0; i < pts.length - 1; i++) {
          const ax0 = pts[i][0], az0 = pts[i][1];
          const ax1 = pts[i + 1][0], az1 = pts[i + 1][1];
          if(isGuardArterial(ax0,az0,ax1,az1,rd[0]))continue;
          const tLen = Math.hypot(ax1 - ax0, az1 - az0);
          if (tLen < 0.8) continue;
          const ux = (ax1 - ax0) / tLen, uz = (az1 - az0) / tLen;
          const rx = -uz * halfW, rz = ux * halfW;
          const steps = Math.max(1, Math.ceil(tLen / 6.0));
          for (let s = 0; s < steps; s++) {
            const k0 = s / steps, k1 = (s + 1) / steps;
            const sx0 = ax0 + (ax1 - ax0) * k0, sz0 = az0 + (az1 - az0) * k0;
            const sx1 = ax0 + (ax1 - ax0) * k1, sz1 = az0 + (az1 - az0) * k1;
            const mx = (sx0 + sx1) * 0.5, mz = (sz0 + sz1) * 0.5;
            if (Math.max(Math.abs(mx),Math.abs(mz)) < 488 || Math.max(Math.abs(mx),Math.abs(mz)) > 2002) continue;
            if(needsShinGuardRoadDetail(sx0,sz0,sx1,sz1)){
              tessellateGuardSurface([sx0-rx,sz0-rz],[sx0+rx,sz0+rz],[sx1+rx,sz1+rz],[sx1-rx,sz1-rz],
                (x,z)=>getUnifiedGroundY(x,z)+.017,
                (a,b,c,d)=>appendOrientedQuad(oRoadBucket,a,b,c,d,0,0,.14,.14,[0,1,0]));
              continue;
            }
            const edge=(x,z)=>[x,getUnifiedGroundY(x,z)+.045,z];
            appendOrientedQuad(
              oRoadBucket,
              edge(sx0 - rx, sz0 - rz),
              edge(sx0 + rx, sz0 + rz),
              edge(sx1 + rx, sz1 + rz),
              edge(sx1 - rx, sz1 - rz),
              0, 0, Math.hypot(sx1 - sx0, sz1 - sz0) / 10, halfW / 5,
              [0, 1, 0]
            );
          }
          if (cls >= 1 && tLen >= 8.0) {
            const nx = -uz * 0.14, nz = ux * 0.14;
            for (let d = 2.5; d + 4.5 < tLen; d += 10.0) {
              const px0 = ax0 + ux * d, pz0 = az0 + uz * d;
              const px1 = ax0 + ux * (d + 4.5), pz1 = az0 + uz * (d + 4.5);
              if ((Math.abs(px0) < 495 && Math.abs(pz0) < 495) || Math.max(Math.abs(px0), Math.abs(pz0), Math.abs(px1), Math.abs(pz1)) > 2002) continue;
              const ay = getUnifiedGroundY(px0, pz0) + 0.105;
              const by = getUnifiedGroundY(px1, pz1) + 0.105;
              appendOrientedQuad(
                oDashBucket,
                [px0 - nx, ay, pz0 - nz],
                [px0 + nx, ay, pz0 + nz],
                [px1 + nx, by, pz1 + nz],
                [px1 - nx, by, pz1 - nz],
                0, 0, 1, 1,
                [0, 1, 0]
              );
            }
          }
        }
      }
      const oRoadAsph = pbr?.sets?.ms_asphalt_race || pbr?.sets?.asphalt || null;
      const oRoadMat = new THREE.MeshStandardMaterial({
        color: '#6b7280',
        map: oRoadAsph?.map || null,
        normalMap: oRoadAsph?.normalMap || null,
        normalScale: new THREE.Vector2(0.32, 0.32),
        roughnessMap: oRoadAsph?.roughnessMap || null,
        emissive: '#11151d',
        emissiveIntensity: 0.12,
        roughness: 0.96,
        metalness: 0.02,
        envMapIntensity: 0.10,
        polygonOffset: true,
        polygonOffsetFactor: 0,
        polygonOffsetUnits: -1,
      });
      surfaceMats.push({ mat: oRoadMat, dayColor: '#8d949e', nightColor: '#768090', nightEmissive: 0.24 });
      outerRoadsMesh = finalizeBucket(THREE, oRoadBucket, oRoadMat, townGroup, 'mihara_outer_roads');
      outerRoadLinesMesh = finalizeBucket(THREE, oDashBucket, new THREE.MeshBasicMaterial({ color: '#cfd8e3' }), townGroup, 'mihara_outer_road_lines');
      if(outerRoadsMesh)refreshOuterRoads=createHeightRegionEditor(outerRoadsMesh.geometry);
      if(outerRoadLinesMesh)refreshOuterLines=createHeightRegionEditor(outerRoadLinesMesh.geometry);

      // 3. 4km×4km 鉄道路線（西武新宿線・西武池袋線 — 3Dバラスト・PC枕木・鋼製レール・架線柱）
      const outerRailLines = [];
      for (const line of odata.rail || []) {
        const pts = [];
        for (let i = 0; i < line.length; i += 2) pts.push([line[i], line[i + 1]]);
        if (pts.length >= 2) outerRailLines.push(pts);
      }
      railways.addTrackPolylines('outer', outerRailLines, true);
      railways.rebuildOuterRoutes();

      // 4. 空飛行用ランドマーク光の輪＆ビーコン（新所沢駅・航空公園駅・所沢航空記念公園・小手指駅）
      const beaconSpots = (odata.landmarks || []).filter((l) =>
        ['新所沢駅', '航空公園駅', '所沢航空記念公園', '小手指駅'].some((k) => l.name.includes(k))
      );
      if (beaconSpots.length > 0) {
        const ringGeo = new THREE.RingGeometry(18, 25, 24);
        ringGeo.rotateX(-Math.PI * 0.5);
        const pillarGeo = new THREE.CylinderGeometry(1.4, 1.4, 42, 8);
        const ringMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false });
        const pillarMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.24, depthWrite: false });
        const bGroup = new THREE.Group();
        bGroup.name = 'mihara_outer_beacons';
        for (const lm of beaconSpots) {
          const gy = getUnifiedGroundY(lm.x, lm.z);
          const rm = new THREE.Mesh(ringGeo, ringMat);
          rm.position.set(lm.x, gy + 0.6, lm.z);
          const pm = new THREE.Mesh(pillarGeo, pillarMat);
          pm.position.set(lm.x, gy + 21, lm.z);
          bGroup.add(rm, pm);
          outerBeacons.push({ rm, pm, x: lm.x, z: lm.z });
        }
        townGroup.add(bGroup);
      }

      avenue.setRoads(odata.pages, (root,rows)=>{
        const minor=createGeoBucket(),segments=[];
        minorPages.set(root.name,segments);
        root.userData.onRoadRelease=()=>{minorPages.delete(root.name);refreshMap()};
        for (const [w,x,z,u,v] of rows) {
          const len=Math.hypot(u-x,v-z);
          if(len<.5)continue;
          const dx=(z-v)*w/(2*len),dz=(u-x)*w/(2*len);
          segments.push({points:[[x,z],[u,v]],width:w});
          if(needsShinGuardRoadDetail(x,z,u,v)){
            tessellateGuardSurface([x-dx,z-dz],[x+dx,z+dz],[u+dx,v+dz],[u-dx,v-dz],
              (a,b)=>getUnifiedGroundY(a,b)+.016,
              (a,b,c,d)=>appendOrientedQuad(minor,a,b,c,d,0,0,.08,.08,[0,1,0]));
            continue;
          }
          const n=Math.ceil(len/12);
          const pt=(t,side)=>{
            const a=x+(u-x)*t+side*dx,b=z+(v-z)*t+side*dz;
            return [a,getUnifiedGroundY(a,b)+.027,b];
          };
          for(let j=0;j<n;j++){
            appendOrientedQuad(minor,pt(j/n,-1),pt(j/n,1),pt((j+1)/n,1),pt((j+1)/n,-1),0,0,len/n/10,w/10,[0,1,0]);
          }
        }
        refreshMap();
        finalizeBucket(THREE,minor,oRoadMat,root,'minor_roads');
      });
      townLife.initOuter(odata);
      const meadowTex=pbr?.sets?.ms_terrain_meadow||null;
      const cityGroundMat=new THREE.MeshStandardMaterial({
        color:'#697859',
        map:meadowTex?.map||null,
        normalMap:meadowTex?.normalMap||null,
        normalScale:new THREE.Vector2(0.7,0.7),
        emissive:'#1d261e',
        emissiveIntensity:0.18,
        roughness:0.96,
        metalness:0.0,
        envMapIntensity:0.10,
      });
      surfaceMats.push({mat:cityGroundMat,dayColor:'#707e60',nightColor:'#222c28',nightEmissive:0.28});
      let syncedOuterForCityDem = false;
      cityRoads=createCityRoads(
        THREE,townGroup,getUnifiedGroundY,{roadMat:oRoadMat,groundMat:cityGroundMat,getCoarseGroundY:(x,z)=>{
          const raw=viaductGround(x,z,getCoarseGroundY(x,z));
          return yayoiDriveHeight(x,z,shinGuardDriveHeight(x,z,raw));
        }},(gx,gz)=>{
          refreshMap();
          if (!syncedOuterForCityDem && cityRoads?.isReady?.()) {
            syncedOuterForCityDem = true;
            syncOuterMeshesForRegion(-2060, 2060, -2060, 2060);
          }
          if(Number.isFinite(gx)&&Number.isFinite(gz))refreshRoadsideNear(gx,gz);
          else if(terrain5m){
            for(const k of terrain5m.getStats().resident||[]){
              const [gx,gz]=k.split('_').map(Number);
              roadsideScenery?.refreshCell?.(k,gx,gz);
            }
          }
        },
        (cityRailLines)=>{
          railways.addTrackPolylines('city',cityRailLines,true);
          railways.rebuildOuterRoutes();
          railways.time(TIME_PRESETS[currentTimeOfDay]||TIME_PRESETS.evening);
        },
        (gx,gz)=>terrain5m?.fitVisualRoads(gx,gz,cityRoads.getRoadSurfacesForCell(gx,gz))
      );
      applyPresetToRefs(currentTimeOfDay);
      outerReady = true;
      // In case any ±2km 5m cells finished loading before arteries.json finished, re-sync all outer meshes.
      syncOuterMeshesForRegion(-2060, 2060, -2060, 2060);
      tryBuildPlaceholderHouses();
    })
    .catch((err) => {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[mihara-town] outer 4km load skipped:', err?.message || err);
      }
    });

  Promise.all([detailed,adjustments,core5mReady])
    .then(([data,patch]) => {
      if (disposed) return;
      townData = data;
      railways.refreshElevations?.();

      // 1a. 外側地平線スカート（所沢市全域±7.7kmの外までシームレスに繋ぐ26kmスカート）
      const skirtGeo = new THREE.PlaneGeometry(26000, 26000);
      skirtGeo.rotateX(-Math.PI * 0.5);
      const skirtMat = new THREE.MeshStandardMaterial({
        color: '#25302e',
        emissive: '#0c1215',
        emissiveIntensity: 0.45,
        roughness: 0.98,
      });
      skirtRefs.push(skirtMat);
      const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
      skirtMesh.position.y = -66.0;
      skirtMesh.name = 'mihara_horizon_skirt';
      townGroup.add(skirtMesh);

      // 1b. 1km×1km 航空写真ドレープ地形（5m格子 200×200 で実寸5m DEMに完全一致）
      const terrainGeo = new THREE.PlaneGeometry(1000, 1000, 200, 200);
      terrainGeo.rotateX(-Math.PI * 0.5);
      refineGuardTerrain(THREE,terrainGeo,5);
      const tPos = terrainGeo.attributes.position;
      for (let i = 0; i < tPos.count; i++) {
        const vx = tPos.getX(i);
        const vz = tPos.getZ(i);
        const gy = getUnifiedGroundY(vx, vz);
        const underLocal = vx > -32 && vx < 405 && vz >= -8 && vz <= 37.5;
        tPos.setY(i, gy - (underLocal ? 0.20 : 0.14) - shinGuardTerrainUndercut(vx,vz));
      }
      fitShinGuardTerrain(tPos,-500,5);
      terrainGeo.computeVertexNormals();
      const orthoTex = texLoader.load(orthoUrl);
      orthoTex.colorSpace = THREE.SRGBColorSpace;
      orthoTex.anisotropy = 4;
      registry.push(orthoTex);
      const terrainMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: orthoTex,
        emissiveMap: orthoTex,
        emissive: '#a8bdd8',
        emissiveIntensity: 0.36,
        roughness: 0.98,
        metalness: 0.0,
        envMapIntensity: 0.10,
      });
      orthoRefs.push(terrainMat);
      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      terrainMesh.name = 'mihara_terrain_ortho';
      townGroup.add(terrainMesh);

      // 2. 細分割道路ネットワーク＋白線＋植樹帯＋広い立体歩道（4ドローコール）
      const roadBucket = createGeoBucket();
      const dashBucket = createGeoBucket();
      const sidewalkBucket = createGeoBucket();
      const plantingBucket = createGeoBucket();
      const avenueTreeSpots = [];

      network=createRoadNetwork(data);
      for (const spec of CUSTOM_LANDMARK_SPECS) {
        const a = spec.apron;
        if (a) network.reserveApron(a.cx, a.cz, 1, 0, a.halfX, a.halfZ);
      }
      refreshMap();
      const gutter=createGeoBucket();
      const buckets={asphalt:roadBucket,paint:dashBucket,walk:sidewalkBucket,soil:plantingBucket,gutter};
      for(const road of network.roads)appendRoadNetwork(buckets,avenueTreeSpots,road,network,getUnifiedGroundY);
      appendGuardRoad(buckets,getUnifiedGroundY,appendOrientedQuad);
      appendJunctions(THREE,townGroup,registry,dashBucket,getUnifiedGroundY);
      const gutterConc = pbr?.sets?.ms_concrete || null;
      finalizeBucket(THREE,gutter,new THREE.MeshStandardMaterial({
        color:'#7d838b',
        map:gutterConc?.map||null,
        normalMap:gutterConc?.normalMap||null,
        normalScale:new THREE.Vector2(0.45,0.45),
        roughness:0.90,
        metalness:0.04,
      }),townGroup,'mihara_drainage');

      const roadAsph = pbr?.sets?.ms_asphalt_race || pbr?.sets?.asphalt || null;
      const roadMat = new THREE.MeshStandardMaterial({
        color: '#4e545d',
        map: roadAsph?.map || null,
        normalMap: roadAsph?.normalMap || null,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughnessMap: roadAsph?.roughnessMap || null,
        emissive: '#11161e',
        emissiveIntensity: 0.14,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.12,
        polygonOffset: true,
        polygonOffsetFactor: 0,
        polygonOffsetUnits: -1,
      });
      surfaceMats.push({ mat: roadMat, dayColor: '#4e545d', nightColor: '#3a404a', nightEmissive: 0.22 });
      const dashMat = new THREE.MeshBasicMaterial({ color: '#edf1f7',polygonOffset:true,polygonOffsetFactor:-.45,polygonOffsetUnits:-2 });
      const swConc = pbr?.sets?.concrete || null;
      const sidewalkMat = new THREE.MeshStandardMaterial({
        color: swConc?.map ? '#ccc7bd' : '#b4b0a8',
        map: swConc?.map || null,
        normalMap: swConc?.normalMap || null,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughnessMap: swConc?.roughnessMap || null,
        emissive: '#26282e',
        emissiveIntensity: 0.28,
        roughness: 0.90,
        metalness: 0.0,
        envMapIntensity: 0.14,
      });
      surfaceMats.push({ mat: sidewalkMat, dayColor: '#ccc7bd', nightColor: '#9c9890', nightEmissive: 0.34 });
      const plantingMat = new THREE.MeshStandardMaterial({
        map: avenue.soil,
        emissive: '#140f08',
        emissiveIntensity: 0.50,
        roughness: 0.94,
        metalness: 0.0,
      });
      shadeGuard(THREE,finalizeBucket(THREE, roadBucket, roadMat, townGroup, 'mihara_roads'));
      shadeGuard(THREE,finalizeBucket(THREE, dashBucket, dashMat, townGroup, 'mihara_road_lines'));
      shadeGuard(THREE,finalizeBucket(THREE, sidewalkBucket, sidewalkMat, townGroup, 'mihara_sidewalks'));
      finalizeBucket(THREE, plantingBucket, plantingMat, townGroup, 'mihara_planting_strips');

      // 3. 西武新宿線（3D線路は railways.js の core レイヤーで描画済み）

      // 4. 結合建物群（2,225棟 → 7材質壁＋平屋根＋切妻2色＋体育館かまぼこ屋根！）
      const wallBuckets = [
        createGeoBucket(), // 0: school
        createGeoBucket(), // 1: house_light
        createGeoBucket(), // 2: house_warm
        createGeoBucket(), // 3: apartment
        createGeoBucket(), // 4: commercial_near
        createGeoBucket(), // 5: school_gym
        createGeoBucket(), // 6: shared convenience-store facade atlas
      ];
      const flatRoofBucket = createGeoBucket();
      const slateRoofBucket = createGeoBucket();
      const terraRoofBucket = createGeoBucket();
      const gymRoofBucket = createGeoBucket();
      const foundationBucket = createGeoBucket();
      const retainingRailBucket = createGeoBucket();
      residence=buildResidence(THREE,townGroup,registry,getUnifiedGroundY,pbr);
      kita=buildKitaCampus(THREE,townGroup,registry,getUnifiedGroundY,avenue.grit);
      sevenEleven=buildSevenEleven({THREE,parent:townGroup,pbr,atlases,registry,ground:getUnifiedGroundY});
      const newColliders = [...residenceBounds(),...kitaBounds(),...sevenEleven.bounds(),...roadsidePlaceColliders(),...(COUNTRY_ROADSIDE_ENABLED ? countryShopColliders() : [])];
      const bldSpecs = [];
      const BUCKET_COLORS = ['#e8e2d5', '#c5cad2', '#d4c3af', '#9aa4b4', '#c2cbd8', '#e0dfd8'];
      const BUCKET_NAMES = ['美原小学校', '住宅', '住宅', 'マンション', '商業ビル', '美原小学校 体育館'];

      const shopRows = OUTER_SHOPS.map(s => [[4,(s.height??4.2)*10,...s.points.flat().map(v=>v*10)], 'shop_'+s.id, s]);
      streetBuildings(data.b,patch).concat(shopRows).forEach(([b, bIdx, outerShop]) => {
        const lot=typeof bIdx==='string'?parseInt(bIdx,10):bIdx;
        if(HOME_LOTS.includes(lot)||KITA_LOTS.has(lot)||REPLACED_GSI_LOTS.has(lot)||SHOP_DUPLICATE_LOTS.has(lot))return;
        const shop = outerShop || INNER_SHOPS.get(bIdx);
        const bk = shop ? 6 : Math.max(0, Math.min(5, b[0]));
        const h = b[1] * 0.1;
        const pts = [];
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (let i = 2; i < b.length; i += 2) {
          const px = b[i] * 0.1;
          const pz = b[i + 1] * 0.1;
          pts.push([px, pz]);
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
        if(lot===1409){
          const kept=clipGuardLot(pts);
          pts.splice(0,pts.length,...kept);
          minX=Math.min(...pts.map(p=>p[0]));maxX=Math.max(...pts.map(p=>p[0]));
          minZ=Math.min(...pts.map(p=>p[1]));maxZ=Math.max(...pts.map(p=>p[1]));
        }
        if (pts.length < 3) return;
        const bldId = `bld_${bIdx}`;
        const box={minX,maxX,minZ,maxZ,bldId};
        const frontage=frontageBounds(pts,box);
        const bounds=shop?footprintStrips(pts,box):frontage.length>1?frontage:footprintStrips(pts,box,network);
        newColliders.push(...bounds);

        if (signedAreaXZ(pts) > 0) pts.reverse();

        const cx = (minX + maxX) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const elev = outerShop ? { padY:outerShop.ground[0], foundationBot:outerShop.ground[1],
          hasRetainingWall:outerShop.ground[2], hasRetainingRail:false } : computeFootprintElevation(pts, getUnifiedGroundY);
        const gy = elev.padY;
        const yBot = elev.padY;
        const yTop = elev.padY + h;
        const targetWall = wallBuckets[bk];
        const front = shop ? shopFrontage(pts,shop.faces) : -1;
        const isRes = bk === 1 || bk === 2;
        const vTop = bk === 0 ? (h / 12.0) : (bk === 5 ? 1.0 : (isRes ? Math.max(0.85, h / 6.8) : (h / 12.0)));
        const uScale = bk === 0 ? 16.0 : (bk === 5 ? 14.0 : (isRes ? 11.0 : 10.0));

        const wallVStart = targetWall.pos.length / 3;
        const foundationVStart = foundationBucket.pos.length / 3;
        const railVStart = retainingRailBucket.pos.length / 3;
        const fTopOff = 0.06;
        const fBotOff = elev.hasRetainingWall ? 0.18 : 0.06;
        const fTopY = elev.padY + 0.04;
        const fBotY = elev.foundationBot;
        const pn = pts.length;
        for (let i = 0; i < pn; i++) {
          const p0 = pts[i];
          const p1 = pts[(i + 1) % pn];
          const dx = p1[0] - p0[0];
          const dz = p1[1] - p0[1];
          const edgeLen = Math.hypot(dx, dz);
          if (edgeLen < 0.05) continue;
          const nx = -dz / edgeLen;
          const nz = dx / edgeLen;
          const u1 = edgeLen / uScale;
          if (shop) {
            const face = i === front;
            const glassTop = face ? Math.min(yTop,yBot+(shop.kind==='market'?4.6:shop.kind==='drug'?4.1:3.55)) : yTop;
            const drawSection = (bottom,top,uv,a=0,b=1) => appendQuad(targetWall,
              [p0[0]+dx*a,bottom,p0[1]+dz*a], [p0[0]+dx*b,bottom,p0[1]+dz*b],
              [p0[0]+dx*b,top,p0[1]+dz*b], [p0[0]+dx*a,top,p0[1]+dz*a], nx,0,nz,...uv);
            if(face && shop.kind && edgeLen>26){
              const inset=(1-(shop.kind==='market'?23:20)/edgeLen)*.5;
              drawSection(yBot,glassTop,shopWallUV(0,false),0,inset);
              drawSection(yBot,glassTop,shopWallUV(shop.style,true),inset,1-inset);
              drawSection(yBot,glassTop,shopWallUV(0,false),1-inset,1);
            }else drawSection(yBot,glassTop,shopWallUV(shop.style,face));
            if (glassTop < yTop) drawSection(glassTop,yTop,shopWallUV(0,false));
            if (face) {
              const ox=nx*.22, oz=nz*.22;
              appendBeamBetween(foundationBucket,
                p0[0]+ox,glassTop+.015,p0[1]+oz,
                p1[0]+ox,glassTop+.015,p1[1]+oz,.73,.14);
            }
          } else appendQuad(
            targetWall,
            [p0[0], yBot, p0[1]],
            [p1[0], yBot, p1[1]],
            [p1[0], yTop, p1[1]],
            [p0[0], yTop, p0[1]],
            nx, 0, nz,
            0, 0, u1, vTop
          );

          // Concrete foundation plinth & sloped retaining wall down to 5m terrain + embedment
          const p0T = [p0[0] + nx * fTopOff, fTopY, p0[1] + nz * fTopOff];
          const p1T = [p1[0] + nx * fTopOff, fTopY, p1[1] + nz * fTopOff];
          const p0B = [p0[0] + nx * fBotOff, fBotY, p0[1] + nz * fBotOff];
          const p1B = [p1[0] + nx * fBotOff, fBotY, p1[1] + nz * fBotOff];
          const fV = Math.max(0.25, (fTopY - fBotY) * 0.45);
          appendOrientedQuad(foundationBucket, p0B, p1B, p1T, p0T, 0, 0, edgeLen * 0.35, fV, [nx, 0, nz]);
          appendOrientedQuad(foundationBucket, [p0[0], fTopY, p0[1]], [p1[0], fTopY, p1[1]], p1T, p0T, 0, 0, edgeLen * 0.35, 0.12, [0, 1, 0]);

          // Steep retaining wall safety rail on high exposed faces (>= 0.95m drop)
          if (elev.hasRetainingRail && edgeLen >= 1.2) {
            const mgy = getUnifiedGroundY((p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5);
            if (elev.padY - mgy >= 0.95) {
              const rx0 = p0[0] + nx * (fTopOff + 0.10), rz0 = p0[1] + nz * (fTopOff + 0.10);
              const rx1 = p1[0] + nx * (fTopOff + 0.10), rz1 = p1[1] + nz * (fTopOff + 0.10);
              appendBeamBetween(retainingRailBucket, rx0, fTopY + 0.95, rz0, rx1, fTopY + 0.95, rz1, 0.08, 0.08);
              appendBeamBetween(retainingRailBucket, rx0, fTopY + 0.50, rz0, rx1, fTopY + 0.50, rz1, 0.06, 0.06);
              const posts = Math.max(2, Math.floor(edgeLen / 2.5) + 1);
              for (let pi = 0; pi < posts; pi++) {
                const pt = posts === 1 ? 0.5 : pi / (posts - 1);
                appendBox(retainingRailBucket, rx0 + (rx1 - rx0) * pt, fTopY + 0.48, rz0 + (rz1 - rz0) * pt, 0.08, 0.96, 0.08);
              }
            }
          }
        }

        let roofKey = 'flat';
        let roofBucket = flatRoofBucket;
        let roofColor = '#6b778a';
        let roofVStart = 0;
        let roofVCount = 0;

        if (bk === 5) {
          roofKey = 'gym';
          roofBucket = gymRoofBucket;
          roofColor = '#8f9aac';
          roofVStart = roofBucket.pos.length / 3;
          appendGymBarrelRoof(gymRoofBucket, targetWall, pts, yTop, 3.2);
          roofVCount = roofBucket.pos.length / 3 - roofVStart;
        } else if (isRes && pts.length === 4 && h >= 4.5) {
          const ridgeH = 1.35 + (parseInt(bIdx,10) % 6) * 0.1;
          const isTerra = (parseInt(bIdx,10) % 3 === 0);
          roofKey = isTerra ? 'terra' : 'slate';
          roofBucket = isTerra ? terraRoofBucket : slateRoofBucket;
          roofColor = isTerra ? '#6e4e42' : '#3f4b60';
          roofVStart = roofBucket.pos.length / 3;
          appendGabledRoof(roofBucket, targetWall, pts, yTop, ridgeH);
          roofVCount = roofBucket.pos.length / 3 - roofVStart;
        } else {
          roofVStart = roofBucket.pos.length / 3;
          const contour2D = pts.map((p) => new THREE.Vector2(p[0], -p[1]));
          const tris = THREE.ShapeUtils.triangulateShape(contour2D, []);
          const rBase = flatRoofBucket.pos.length / 3;
          for (const p of pts) {
            flatRoofBucket.pos.push(p[0], yTop, p[1]);
            flatRoofBucket.nor.push(0, 1, 0);
            flatRoofBucket.uv.push((p[0] - minX) * 0.1, (p[1] - minZ) * 0.1);
          }
          for (const tri of tris) {
            const [i0, i1, i2] = tri;
            const a = pts[i0], c = pts[i1], d = pts[i2];
            const ny = (c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]);
            if (ny >= 0) flatRoofBucket.idx.push(rBase + i0, rBase + i1, rBase + i2);
            else flatRoofBucket.idx.push(rBase + i0, rBase + i2, rBase + i1);
          }
          roofVCount = roofBucket.pos.length / 3 - roofVStart;
          // Parapet coping rim for flat-roof apartments/commercial buildings (0 extra draw calls)
          if (h >= 6.5) {
            for (let i = 0; i < pn; i++) {
              const p0 = pts[i], p1 = pts[(i + 1) % pn];
              const edgeLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
              if (edgeLen < 0.25) continue;
              appendBeamBetween(foundationBucket, p0[0], yTop + 0.19, p0[1], p1[0], yTop + 0.19, p1[1], 0.24, 0.38);
            }
          }
        }
        const wallVCount = targetWall.pos.length / 3 - wallVStart;
        const foundationVCount = foundationBucket.pos.length / 3 - foundationVStart;
        const railVCount = retainingRailBucket.pos.length / 3 - railVStart;

        const extraMeshes = [];
        bldSpecs.push({
          id: bldId, bounds,
          name: shop?.name || BUCKET_NAMES[bk] || '建物',
          bk,
          roofKey,
          wallVStart,
          wallVCount,
          roofVStart,
          roofVCount,
          foundationVStart,
          foundationVCount,
          railVStart,
          railVCount,
          extraMeshes,
          cx, cz, minX, maxX, minZ, maxZ, gy, h,
          color: BUCKET_COLORS[bk] || '#cbd5e1',
          roofColor,
          hp: isRes ? 1 : 2,
        });
      });

      const msConc = pbr?.sets?.ms_concrete || null;
      const msBrush = pbr?.sets?.ms_brushed_steel || null;
      const msMill = pbr?.sets?.ms_mill_steel || null;
      const wallNormScale = new THREE.Vector2(0.40, 0.40);

      const schoolWallMat = new THREE.MeshStandardMaterial({
        color: '#e8e2d5',
        map: atlases.schoolWindowsTex || atlases.buildingWindowsTex,
        normalMap: msConc?.normalMap || null,
        normalScale: wallNormScale,
        roughnessMap: msConc?.roughnessMap || null,
        emissiveMap: atlases.schoolWindowsTex || atlases.buildingWindowsTex,
        emissive: '#fff4dc',
        emissiveIntensity: 0.50,
        roughness: 0.86,
        envMapIntensity: 0.30,
      });
      const houseLightMat = new THREE.MeshStandardMaterial({
        color: '#aeb6c4',
        map: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        normalMap: msConc?.normalMap || null,
        normalScale: wallNormScale,
        roughnessMap: msConc?.roughnessMap || null,
        emissiveMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissive: '#f5dfc4',
        emissiveIntensity: 0.44,
        roughness: 0.88,
        envMapIntensity: 0.28,
      });
      const houseWarmMat = new THREE.MeshStandardMaterial({
        color: '#c4b4a2',
        map: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        normalMap: msConc?.normalMap || null,
        normalScale: wallNormScale,
        roughnessMap: msConc?.roughnessMap || null,
        emissiveMap: atlases.residentialWindowsTex || atlases.buildingWindowsTex,
        emissive: '#ffd5a2',
        emissiveIntensity: 0.44,
        roughness: 0.88,
        envMapIntensity: 0.28,
      });
      const aptMat = new THREE.MeshStandardMaterial({
        color: '#9aa4b4',
        map: atlases.buildingWindowsTex,
        normalMap: msConc?.normalMap || null,
        normalScale: wallNormScale,
        roughnessMap: msConc?.roughnessMap || null,
        emissiveMap: atlases.buildingWindowsTex,
        emissive: '#ffe7be',
        emissiveIntensity: 0.50,
        roughness: 0.84,
        envMapIntensity: 0.32,
      });
      const commMat = new THREE.MeshStandardMaterial({
        color: '#c2cbd8',
        map: atlases.buildingWindowsTex,
        normalMap: msConc?.normalMap || null,
        normalScale: wallNormScale,
        roughnessMap: msConc?.roughnessMap || null,
        emissiveMap: atlases.buildingWindowsTex,
        emissive: '#fff1cc',
        emissiveIntensity: 0.58,
        roughness: 0.82,
        envMapIntensity: 0.34,
      });
      const gymWallMat = new THREE.MeshStandardMaterial({
        color: '#e0dfd8',
        map: atlases.gymWindowsTex || atlases.schoolWindowsTex,
        normalMap: msConc?.normalMap || null,
        normalScale: wallNormScale,
        roughnessMap: msConc?.roughnessMap || null,
        emissiveMap: atlases.gymWindowsTex || atlases.schoolWindowsTex,
        emissive: '#ffecc4',
        emissiveIntensity: 0.48,
        roughness: 0.86,
        envMapIntensity: 0.30,
      });
      const shopTex = createShopAtlas(THREE,registry);
      const shopMat = new THREE.MeshStandardMaterial({
        map:shopTex, emissiveMap:shopTex, emissive:'#fff0d4',
        emissiveIntensity:.38, roughness:.89, envMapIntensity:.24,
      });
      const foundationMat = new THREE.MeshStandardMaterial({
        color: '#aba79f',
        map: msConc?.map || null,
        normalMap: msConc?.normalMap || null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: msConc?.roughnessMap || null,
        emissive: '#222327',
        emissiveIntensity: 0.0,
        roughness: 0.92,
        metalness: 0.02,
        envMapIntensity: 0.16,
      });
      const retainingRailMat = new THREE.MeshStandardMaterial({
        color: '#3b4450',
        map: msMill?.map || null,
        normalMap: msMill?.normalMap || null,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: msMill?.roughnessMap || null,
        roughness: 0.40,
        metalness: 0.68,
        envMapIntensity: 0.95,
      });
      const flatRoofMat = new THREE.MeshStandardMaterial({
        color: '#6b778a',
        map: msConc?.map || null,
        normalMap: msConc?.normalMap || null,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: msConc?.roughnessMap || null,
        emissive: '#202938',
        emissiveIntensity: 0.48,
        roughness: 0.86,
        metalness: 0.06,
      });
      const slateRoofMat = new THREE.MeshStandardMaterial({
        color: '#3f4b60',
        normalMap: msConc?.normalMap || null,
        normalScale: new THREE.Vector2(0.36, 0.36),
        roughnessMap: msConc?.roughnessMap || null,
        emissive: '#171e2b',
        emissiveIntensity: 0.45,
        roughness: 0.82,
        metalness: 0.08,
      });
      const terraRoofMat = new THREE.MeshStandardMaterial({
        color: '#6e4e42',
        normalMap: msConc?.normalMap || null,
        normalScale: new THREE.Vector2(0.36, 0.36),
        roughnessMap: msConc?.roughnessMap || null,
        emissive: '#241815',
        emissiveIntensity: 0.44,
        roughness: 0.86,
        metalness: 0.04,
      });
      const gymRoofMat = new THREE.MeshStandardMaterial({
        color: '#8f9aac',
        normalMap: msBrush?.normalMap || null,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: msBrush?.roughnessMap || null,
        emissive: '#27303e',
        emissiveIntensity: 0.42,
        roughness: 0.48,
        metalness: 0.44,
        envMapIntensity: 1.15,
      });

      dayNightMats.push(
        { mat: schoolWallMat, dayMap: atlases.schoolWindowsDayTex, nightMap: atlases.schoolWindowsTex, dayColor: '#f2ede0', nightColor: '#e8e2d5', eve: 0.50 },
        { mat: houseLightMat, dayMap: atlases.residentialWindowsDayTex, nightMap: atlases.residentialWindowsTex, dayColor: '#dad8d2', nightColor: '#aeb6c4', eve: 0.44 },
        { mat: houseWarmMat, dayMap: atlases.residentialWindowsDayTex, nightMap: atlases.residentialWindowsTex, dayColor: '#e4d8c8', nightColor: '#c4b4a2', eve: 0.44 },
        { mat: aptMat, dayMap: atlases.buildingWindowsDayTex, nightMap: atlases.buildingWindowsTex, dayColor: '#d0d2d6', nightColor: '#9aa4b4', eve: 0.50 },
        { mat: commMat, dayMap: atlases.buildingWindowsDayTex, nightMap: atlases.buildingWindowsTex, dayColor: '#d8dce2', nightColor: '#c2cbd8', eve: 0.58 },
        { mat: gymWallMat, dayMap: atlases.gymWindowsDayTex, nightMap: atlases.gymWindowsTex, dayColor: '#e8e6de', nightColor: '#e0dfd8', eve: 0.48 },
      );
      dayNightMats.push({mat:shopMat,dayMap:shopTex,nightMap:shopTex,dayColor:'#ffffff',nightColor:'#a9a9b5',eve:.44});
      attachFacadeInterior(schoolWallMat, 'school', facadeInteriorUniforms);
      attachFacadeInterior(houseLightMat, 'residential', facadeInteriorUniforms);
      attachFacadeInterior(houseWarmMat, 'residential', facadeInteriorUniforms);
      attachFacadeInterior(aptMat, 'apartment', facadeInteriorUniforms);
      attachFacadeInterior(commMat, 'commercial', facadeInteriorUniforms);
      attachFacadeInterior(gymWallMat, 'gym', facadeInteriorUniforms);
      surfaceMats.push(
        { mat: foundationMat, dayColor: '#aba79f', nightColor: '#5c5f68', nightEmissive: 0.24 },
        { mat: flatRoofMat, dayColor: '#9ea6b0', nightColor: '#6b778a', nightEmissive: 0.44 },
        { mat: slateRoofMat, dayColor: '#687485', nightColor: '#3f4b60', nightEmissive: 0.40 },
        { mat: terraRoofMat, dayColor: '#9c6c5a', nightColor: '#6e4e42', nightEmissive: 0.40 },
        { mat: gymRoofMat, dayColor: '#b8c0ca', nightColor: '#8f9aac', nightEmissive: 0.38 }
      );

      const wallMeshes = [
        finalizeBucket(THREE, wallBuckets[0], schoolWallMat, townGroup, 'mihara_school_walls', true),
        finalizeBucket(THREE, wallBuckets[1], houseLightMat, townGroup, 'mihara_houses_light', true),
        finalizeBucket(THREE, wallBuckets[2], houseWarmMat, townGroup, 'mihara_houses_warm', true),
        finalizeBucket(THREE, wallBuckets[3], aptMat, townGroup, 'mihara_apartments', true),
        finalizeBucket(THREE, wallBuckets[4], commMat, townGroup, 'mihara_commercial', true),
        finalizeBucket(THREE, wallBuckets[5], gymWallMat, townGroup, 'mihara_gym_walls', true),
        finalizeBucket(THREE, wallBuckets[6], shopMat, townGroup, 'roadside_shop_facades', true),
      ];
      const roofMeshes = {
        flat: finalizeBucket(THREE, flatRoofBucket, flatRoofMat, townGroup, 'mihara_roofs_flat', true),
        slate: finalizeBucket(THREE, slateRoofBucket, slateRoofMat, townGroup, 'mihara_roofs_slate', true),
        terra: finalizeBucket(THREE, terraRoofBucket, terraRoofMat, townGroup, 'mihara_roofs_terra', true),
        gym: finalizeBucket(THREE, gymRoofBucket, gymRoofMat, townGroup, 'mihara_gym_roof', true),
      };
      const foundationMesh = finalizeBucket(THREE, foundationBucket, foundationMat, townGroup, 'mihara_foundations', true);
      const retainingRailMesh = finalizeBucket(THREE, retainingRailBucket, retainingRailMat, townGroup, 'mihara_retaining_rails', true);

      // 屋上ペントハウス・連装空調室外機・受水槽（フラット屋根 h>=7.0m に1〜3基自動配置・最大780基：InstancedMesh 1コール！）
      const roofUnitEntries = [];
      const MAX_ROOF_UNITS = 780;
      const ruCols = ['#cbc9c4', '#b4b9c0', '#d6d2c9', '#9ea6af', '#dfd9cd'];
      const roofCandidates = bldSpecs.filter(
        (sp) => sp.roofKey === 'flat' && sp.h >= 7.0 && (sp.maxX - sp.minX) > 5.5 && (sp.maxZ - sp.minZ) > 5.5
      );
      for (let bi = 0; bi < roofCandidates.length && roofUnitEntries.length < MAX_ROOF_UNITS; bi++) {
        const sp = roofCandidates[bi];
        const bw = sp.maxX - sp.minX;
        const bd = sp.maxZ - sp.minZ;
        const area = bw * bd;
        const count = area >= 360 ? 3 : area >= 140 ? 2 : 1;
        // 1. ペントハウス機械室
        const phW = Math.min(9.5, Math.max(2.4, bw * (0.24 + (bi % 3) * 0.04)));
        const phD = Math.min(8.0, Math.max(2.2, bd * (0.24 + ((bi * 3) % 3) * 0.03)));
        const phH = 1.65 + (bi % 4) * 0.52;
        const sx = (bi % 2 === 0) ? -1 : 1;
        const sz = (bi % 3 === 0) ? -1 : 1;
        roofUnitEntries.push({
          bldId: sp.id,
          x: sp.cx + sx * Math.min(bw * 0.22, bw * 0.5 - phW * 0.55),
          y: sp.gy + sp.h + phH * 0.5,
          z: sp.cz + sz * Math.min(bd * 0.20, bd * 0.5 - phD * 0.55),
          w: phW, h: phH, d: phD,
          col: ruCols[bi % ruCols.length],
        });
        // 2. 連装エアコン室外機ユニット
        if (count >= 2 && roofUnitEntries.length < MAX_ROOF_UNITS) {
          const acW = Math.min(5.2, Math.max(1.8, bw * 0.19));
          const acD = Math.min(3.4, Math.max(1.3, bd * 0.14));
          const acH = 0.95 + (bi % 2) * 0.4;
          roofUnitEntries.push({
            bldId: sp.id,
            x: sp.cx - sx * Math.min(bw * 0.24, bw * 0.5 - acW * 0.55),
            y: sp.gy + sp.h + acH * 0.5,
            z: sp.cz - sz * Math.min(bd * 0.18, bd * 0.5 - acD * 0.55),
            w: acW, h: acH, d: acD,
            col: ruCols[(bi + 2) % ruCols.length],
          });
        }
        // 3. 大面積屋上用の受水槽／トップライト箱
        if (count >= 3 && roofUnitEntries.length < MAX_ROOF_UNITS) {
          const tkW = Math.min(4.8, Math.max(2.0, bw * 0.14));
          const tkD = Math.min(4.2, Math.max(1.8, bd * 0.13));
          const tkH = 1.9 + (bi % 3) * 0.45;
          roofUnitEntries.push({
            bldId: sp.id,
            x: sp.cx + sx * Math.min(bw * 0.16, bw * 0.5 - tkW * 0.55),
            y: sp.gy + sp.h + tkH * 0.5,
            z: sp.cz - sz * Math.min(bd * 0.24, bd * 0.5 - tkD * 0.55),
            w: tkW, h: tkH, d: tkD,
            col: ruCols[(bi + 4) % ruCols.length],
          });
        }
      }

      const roofUnitInst = new Map();
      let roofUnitMesh = null;
      if (roofUnitEntries.length > 0) {
        const ruGeo = new THREE.BoxGeometry(1, 1, 1);
        const ruMat = new THREE.MeshStandardMaterial({
          color: '#ffffff',
          map: msConc?.map || null,
          normalMap: msConc?.normalMap || null,
          normalScale: new THREE.Vector2(0.42, 0.42),
          roughness: 0.84,
          metalness: 0.14,
        });
        roofUnitMesh = new THREE.InstancedMesh(ruGeo, ruMat, roofUnitEntries.length);
        roofUnitMesh.name = 'mihara_rooftop_units';
        const ruDummy = new THREE.Object3D();
        const ruCol = new THREE.Color();
        roofUnitEntries.forEach((u, i) => {
          ruDummy.position.set(u.x, u.y, u.z);
          ruDummy.rotation.set(0, 0, 0);
          ruDummy.scale.set(u.w, u.h, u.d);
          ruDummy.updateMatrix();
          roofUnitMesh.setMatrixAt(i, ruDummy.matrix);
          ruCol.set(u.col);
          roofUnitMesh.setColorAt(i, ruCol);
          if (!roofUnitInst.has(u.bldId)) roofUnitInst.set(u.bldId, []);
          roofUnitInst.get(u.bldId).push({ idx: i, mat: ruDummy.matrix.clone() });
        });
        roofUnitMesh.instanceMatrix.needsUpdate = true;
        if (roofUnitMesh.instanceColor) roofUnitMesh.instanceColor.needsUpdate = true;
        townGroup.add(roofUnitMesh);
      }
      const zeroScaleMat = new THREE.Matrix4().makeScale(0, 0, 0);
      const origRestore = controller.restoreAllBuildings;
      controller.restoreAllBuildings = () => {
        if (roofUnitMesh) {
          for (const list of roofUnitInst.values()) {
            for (const ru of list) roofUnitMesh.setMatrixAt(ru.idx, ru.mat);
          }
          roofUnitMesh.instanceMatrix.needsUpdate = true;
        }
        origRestore();
      };

      // 全2,225棟を BOB 破壊シミュレーターへ登録（追加ドローコール 0！）
      for (const spec of bldSpecs) {
        const slices = [];
        if (wallMeshes[spec.bk] && spec.wallVCount > 0) {
          slices.push({ mesh: wallMeshes[spec.bk], vStart: spec.wallVStart, vCount: spec.wallVCount });
        }
        const rm = roofMeshes[spec.roofKey];
        if (rm && spec.roofVCount > 0) {
          slices.push({ mesh: rm, vStart: spec.roofVStart, vCount: spec.roofVCount });
        }
        if (foundationMesh && spec.foundationVCount > 0) {
          slices.push({ mesh: foundationMesh, vStart: spec.foundationVStart, vCount: spec.foundationVCount });
        }
        if (retainingRailMesh && spec.railVCount > 0) {
          slices.push({ mesh: retainingRailMesh, vStart: spec.railVStart, vCount: spec.railVCount });
        }
        destructionSim.registerBuilding({
          id: spec.id, bounds: spec.bounds,
          name: spec.name,
          cx: spec.cx, cz: spec.cz,
          minX: spec.minX, maxX: spec.maxX,
          minZ: spec.minZ, maxZ: spec.maxZ,
          gy: spec.gy, h: spec.h,
          color: spec.color, roofColor: spec.roofColor,
          hp: spec.hp,
          onCollapse: () => {
            destroyedIds.add(spec.id);
            collapseVertexSlices(slices, spec.extraMeshes, spec.cx, spec.gy, spec.cz, sliceBackup);
            if (roofUnitMesh && roofUnitInst.has(spec.id)) {
              for (const ru of roofUnitInst.get(spec.id)) {
                roofUnitMesh.setMatrixAt(ru.idx, zeroScaleMat);
              }
              roofUnitMesh.instanceMatrix.needsUpdate = true;
            }
          },
        });
      }

      // 5. 弥生町歩道橋 & 所沢美原総合病院（同じく破壊・復元可能！）
      const overpassInfo = buildPedestrianOverpass(THREE, townGroup, data, newColliders, pbr, getUnifiedGroundY);
      if (overpassInfo) {
        destructionSim.registerBuilding({
          ...overpassInfo,
          onCollapse: () => {
            destroyedIds.add(overpassInfo.id);
            collapseVertexSlices(overpassInfo.slices, overpassInfo.extraMeshes, overpassInfo.cx, overpassInfo.gy, overpassInfo.cz, sliceBackup);
          },
        });
      }
      const hospitalInfo = buildHospitalLandmark(THREE, townGroup, data, atlases, newColliders, pbr, emissiveMats, dayNightMats, getUnifiedGroundY, facadeInteriorUniforms);
      if (hospitalInfo) {
        extraMeshSets.push(hospitalInfo.extraMeshes);
        destructionSim.registerBuilding({
          ...hospitalInfo,
          onCollapse: () => {
            destroyedIds.add(hospitalInfo.id);
            collapseVertexSlices(hospitalInfo.slices, hospitalInfo.extraMeshes, hospitalInfo.cx, hospitalInfo.gy, hospitalInfo.cz, sliceBackup);
          },
        });
      }

      // 6. 美原小学校プール・校門フェンス・標識・実在並木ベルト（植樹帯の中！）・沿道街灯
      buildSchoolAndRoadsideProps(THREE, townGroup, data, atlases, avenueTreeSpots, pbr, lampRefs, poolRefs, avenue, network, getUnifiedGroundY);

      roadside=buildRoadsideDetails(THREE,townGroup,registry,getUnifiedGroundY,network,newColliders.concat(avenue.fixtures));
      avenue.fixtures.push(...roadside.fixtures);
      gardens=buildRoadsideGardens(THREE,townGroup,registry,getUnifiedGroundY,network,newColliders.concat(avenue.fixtures));
      avenue.fixtures.push(...gardens.fixtures);
      festival = createFestivalBlock(townGroup, getUnifiedGroundY);
      townLife.initInner(data);
      applyPresetToRefs(currentTimeOfDay);
      allColliderRecords = newColliders.concat(yuraBounds());
      const pavilionParams = new URLSearchParams(globalThis.location?.search);
      const collapseVariant = pavilionParams.get('collapse');
      const impactDust = pavilionParams.get('pavilionDust');
      pavilion=createPavilion(THREE,townGroup,destructionSim,pbr,syncActiveColliders,{
        baked: collapseVariant !== 'legacy',
        fullRubble: !['thin','legacy'].includes(collapseVariant),
        fractures: collapseVariant !== 'blocks',
        impactDust: ['off','standard'].includes(impactDust)?impactDust:'low',
      });
      ready = true;
      syncActiveColliders();
      tryBuildPlaceholderHouses();
    })
    .catch((err) => {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[mihara-town] load skipped:', err?.message || err);
      }
    });

  return controller;
}
