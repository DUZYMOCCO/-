// 3D art slice for the isolated tide-walk prototype (非公開・本編未接続).
// The passenger ship and the broken quay are carried over from the existing
// harbor prototype art (references/port-prototype/03_field/ruin-landmarks.js:
// ferry() and quay()). Only those two pieces are reused; the reference airport
// runway art is intentionally left out (SCOPE.airport === false).
//
// Anchors and proportions come from ./tidewalk-data.js (the coordinates fixed
// by the previous prototype run). Geometry is baked with the same Batch class
// the field uses (../03_field/geometry.js) and then converted to a plain
// vertex-coloured BufferGeometry so the preview needs no lights and no water
// material: the existing 光・星・反射 (03_field/material.js) stays untouched.

import * as T from '../../../03_field/vendor/three.module.min.js';
import {Batch} from '../../../03_field/geometry.js';
import {FERRY, QUAY} from './tidewalk-data.js';

const iron=0x34373c,rust=0x8b492f,oldPaint=0xc7b59b,concrete=0x77736b;

// ミナト・まだ浮く朽ちた旅客船 (reference ferry art, verbatim layout).
export function ferryArt(b){
  const rand=mulberry(3021);
  b.at(FERRY.x,FERRY.floatY,FERRY.z,FERRY.yaw);
  const rings=FERRY.rings;
  const pt=(i,s,t)=>{const [z,w,h]=rings[i],x=s*w*(.56+.44*t);return [x,-1.6+t*(h+1.6)-x*.12,z+(i===6?(t-1)*4:0)];};
  const plate=[0x413435,0x513838,0x322e31,0x754937],faded=[0xd5c2a2,0xb6ac9a,0xad9682,0xc3b6a4];
  for(let i=1;i<rings.length;i++){
    b.face(0x76624e,2,pt(i-1,-1,1),pt(i,-1,1),pt(i,1,1),pt(i-1,1,1));
    for(const s of [-1,1]){
      for(const [a,d,t] of [[0,.26,0],[.26,.46,1],[.46,.83,2],[.83,.94,3],[.94,1,4]]){
        if(i===2&&s===1&&t===2) {
          b.face(iron,1,pt(i-1,s,a),pt(i-1,s,d),pt(i,s,a));
          b.face(rust,1,pt(i-1,s,d),pt(i,s,d),pt(i,s,.72));
        } else {
          b.face(t===2?faded[i%4]:t===3?0x4d6f6c:plate[(i+t)%4],1,pt(i-1,s,a),pt(i-1,s,d),pt(i,s,d),pt(i,s,a));
        }
        if(t===2&&i<6)b.beam(rust,pt(i,s,a),pt(i,s,d),.09);
      }
      const a=pt(i-1,s,1),d=pt(i,s,1);
      b.beam(iron,a,d,.15,.25);
      if(i!==2&&i!==5)b.beam(iron,[a[0],a[1]+.74,a[2]],[d[0],d[1]+.74,d[2]],.08);
      for(let j=0;j<4;j++){
        if(i===2&&j>0) continue;
        const p=a.map((v,k)=>v+(d[k]-v)*j/4);
        b.beam(iron,p,[p[0],p[1]+.73,p[2]],.075);
      }
    }
  }
  for(const i of [0,rings.length-1])b.face(iron,1,pt(i,-1,0),pt(i,-1,1),pt(i,1,1),pt(i,1,0));
  // Two long rows of empty passenger windows, with real gaps between pillars.
  for(const [y,w,z0,n,span] of [[5.65,9.85,-18.4,13,2.3],[7.48,8.3,-15.9,11,2.25]]){
    const depth=n*span;
    b.box(iron,0,y-1.08,z0+depth*.5,w+.64,.18,depth+.3,0,0,-.12);
    for(const s of [-1,1]){
      const edge=s*w*.5;
      for(let j=0;j<n;j++){
        const z=z0+(j+.5)*span;
        if(j===4&&s===-1&&y>7)continue;
        const p=y-edge*.12;
        b.box(faded[j%4],edge,p-.52,z,.17,.60,span+.01,0,0,-.12);
        b.box(j%4===1?rust:oldPaint,edge,p+.38,z-span*.47,.16,1.15,.30,0,0,-.12);
        if(j%4!==2)b.box(j%3?iron:0x435b5d,edge-s*.38,p+.28,z+.11,.10,.97,span-.36,0,0,-.12);
        b.box(j%3?oldPaint:rust,edge,p+.98,z,.24,.24,span+.03,0,0,-.12);
      }
    }
    b.box(faded[1],0,y+.99,z0+depth*.5,w+.5,.2,depth+.2,0,0,-.12);
  }
  b.box(0x9e9c8a,0,9.37,5.2,7.5,1.70,4.3,0,0,-.12);
  b.box(iron,0,9.68,7.39,6.9,.74,.15,0,0,-.12);
  for(let i=-2;i<=2;i++)b.box(0x4b6264,i*1.31,9.68-i*.154,7.48,1.08,.51,.095,0,0,-.12);
  b.box(oldPaint,0,10.36,5.25,8.06,.21,4.74,0,0,-.12);
  b.box(rust,-1.2,10.05,-6.6,2.24,3.25,2.5,-.17,0,-.12);
  b.box(iron,-1.1,11.53,-6.88,2.38,.63,2.68,-.17,0,-.12);
  b.beam(iron,[.17,10.44,4.4],[-.36,14.75,3.92],.21);
  b.beam(rust,[-2.2,12.95,4.13],[1.66,13.18,4.03],.12);
  for(const s of [-1,1])for(let i=0;i<2;i++){
    const p=[s*5.35,6.45-s*.58,-12+i*7.7];
    b.beam(iron,[p[0]-.3,p[1],p[2]],[p[0]+s*.19,p[1]+1.25,p[2]],.14);
    b.beam(rust,[p[0]+s*.19,p[1]+1.25,p[2]],[p[0]+s*.73,p[1]+1.12,p[2]+1.12],.13);
  }
  // Broken brackets, plating streaks, and a remaining covered lifeboat.
  b.box(0x87563f,-5.2,6.65,-7.7,1.55,.53,5.2,.09,0,-.12);
  b.box(0x655e50,-5.2,6.98,-7.7,1.41,.23,4.8,.09,0,-.12,3);
  for(let i=0;i<45;i++){
    const j=1+Math.floor(rand()*5),s=i%2?1:-1,u=rand(),a=.47+rand()*.42,d=Math.min(.94,a+.025+rand()*.115);
    const v=(t)=>pt(j-1,s,t).map((p,k)=>p+(pt(j,s,t)[k]-p)*u+(k===0?s*.019:0));
    const p=v(a),q=v(d);
    b.face(i%3?0x80533a:0xa07655,1,p,[q[0],q[1],q[2]-.14-rand()*.33],[q[0],q[1],q[2]+.11]);
  }
}

// ミナト・途切れた桟橋 (reference quay art, verbatim layout; block i=4 is the gap).
export function quayArt(b){
  b.at(QUAY.x,0,QUAY.z,QUAY.yaw);
  for(let i=0;i<8;i++){
    const z=i*2.3-8;
    if(i===4)continue;
    const d=.12*Math.sin(i*2.1);
    b.box(i%3?concrete:0x67615a,d,.62+i*.012,z,5.1,.44,2.23,d*.12,0,d*.09);
    for(const x of [-2.05,2.05])b.box(0x524d48,x,.18,z,.47,1.92,.59);
    if(i%2===0)b.cyl(iron,-2.05,1.01,z,.16,.36,7);
  }
  b.beam(rust,[-2.15,.9,-6.2],[-2.5,4.42,-6.3],.29);
  b.beam(rust,[-2.5,4.42,-6.3],[2.22,4.38,-4.5],.22);
  b.beam(iron,[2.22,4.38,-4.5],[2.11,2.45,-4.71],.05);
}

// Same tiny LCG the reference art uses (world.js rng) so the plating streaks
// and tilted quay slabs land exactly where the reference prototype drew them.
function mulberry(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

export function ferryBatch(){const b=new Batch();ferryArt(b);return b;}
export function quayBatch(){const b=new Batch();quayArt(b);return b;}

// Baked key light direction for vertex colours only. No THREE.Light objects and
// no shared shader: the preview must not add or change the game's lighting.
const SUN=new T.Vector3(-.38,.82,.42).normalize();

// Convert a Batch (position / normal / pigment / surface) to a plain geometry
// with a 'color' attribute so MeshBasicMaterial({vertexColors:true}) can draw it.
export function batchGeometry(batch,{shade=true}={}){
  const g=new T.BufferGeometry();
  const colors=new Float32Array(batch.c.length);
  for(let i=0;i<batch.c.length;i+=3){
    let k=1;
    if(shade){
      const dot=batch.n[i]*SUN.x+batch.n[i+1]*SUN.y+batch.n[i+2]*SUN.z;
      k=.60+.40*Math.max(0,dot);
    }
    colors[i]=Math.min(1,batch.c[i]*k);
    colors[i+1]=Math.min(1,batch.c[i+1]*k);
    colors[i+2]=Math.min(1,batch.c[i+2]*k);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(batch.p,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(batch.n,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(batch.i);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// Unlit, vertex-coloured material shared by the harbor pieces and terrain.
export function previewMaterial(){
  return new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
}

// Mesh for one harbor batch. Name matches the landmark names used in the 2D page.
export function harborMesh(batch,name,material=previewMaterial()){
  const mesh=new T.Mesh(batchGeometry(batch),material);
  mesh.name=name;
  return mesh;
}

export function buildHarbor3D(material=previewMaterial()){
  const group=new T.Group();
  group.name='ミナト（旅客船と桟橋）';
  const ferry=harborMesh(ferryBatch(),FERRY.name,material);
  const quay=harborMesh(quayBatch(),QUAY.name,material);
  ferry.name=FERRY.name;quay.name=QUAY.name;
  group.add(ferry,quay);
  return {group,ferry,quay};
}
