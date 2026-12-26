import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {garageSurface} from './hearth-garage-material.js';

// Drafted in HERMES (Command Code), corrected and checked in the game.
export function makeHearthUtilityDressing(scene,id){
const G=new T.Group(),D=new Batch(),M=new Batch(),PI=Math.PI;G.name='utility-'+id;scene.add(G);
const bx=(b,t,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>b.box(t,x,y,z,w,h,d,rx,ry,rz),cy=(b,t,x,y,z,r,h,s=10,rx=0,ry=0,rz=0)=>b.cyl(t,x,y,z,r,h,s,rx,ry,rz);
let light;
if(id==='power'){
light=new T.PointLight(0xffc98a,23,8,1.65);light.position.set(4.78,2.68,2.04);
for(const s of [-1,1]){
const wall=[0xd7ccb2,0xc9bda3,0xe1d4b0,0xcfd6bf];
for(let i=0;i<6;i++){
const z=4.2-i*2.6,y=1.48+(i%3)*0.24,t=wall[i%4];
bx(D,0x3a3128,s*5.17,y,z,0.26,0.66,0.58);
bx(D,t,s*5.11,y,z,0.13,0.6,0.52);
bx(D,[0xbf7a45,0xd4a45c,0x9f8f76][i%3],s*5.03,y-0.05,z+0.02,0.04,0.32,0.42);
cy(D,0xe8dfc9,s*5.02,y+0.17,z,0.115,0.055,12,0,0,PI/2);
bx(D,0x2e2620,s*5.0,y+0.17,z,0.028,0.034,0.16,0.4*(i%3-1));
bx(D,0x3a3128,s*5.04,y-0.26,z-0.2,0.05,0.09,0.09);
bx(M,0xffb060,s*5.06,y+0.265,z-0.2,0.035,0.045,0.045);
}
for(const y of [2.62,2.8])cy(D,y>2.7?0x9c6a43:0xb9ad95,s*5.22,y,-3.65,0.06,16.4,8,PI/2);
for(const z of [3.0,-2.3,-7.5,-10.7])cy(D,0xc7b797,s*5.22,2.25,z,0.045,0.95,8);
bx(D,0x7c6a52,s*5.24,3.02,-3.65,0.05,0.05,16.4);
}
for(const z of [-1.36,-1.17,-0.98,-0.79,-0.60])bx(D,0x3c3a33,4.95,1.7,z,0.04,1.6,0.035);
for(const y of [0.92,2.44]){bx(D,0x3c3a33,4.95,y,-0.98,0.04,0.05,0.82);bx(D,0x3c3a33,5.1,y,-1.37,0.32,0.045,0.04);bx(D,0x3c3a33,5.1,y,-0.59,0.32,0.045,0.04);}
}else{
light=new T.PointLight(0x9fe0d0,25,9,1.72);light.position.set(-4.69,2.75,.72);
const pat=[0x6f9f8e,0x598a7d,0x86ac9c,0x4d7a71];
for(const s of [-1,1]){
for(let i=0;i<5;i++){
const z=3.8-i*3.3,y=1.72+(i%3)*0.3,r=0.19+0.035*(i%3);
bx(D,0x334846,s*5.19,y,z,0.24,1.12,0.98);
bx(D,pat[i%4],s*5.1,y,z,0.12,1.04,0.9);
cy(D,0x8fb3a2,s*5.02,y+0.12,z,r+0.05,0.08,14,0,0,PI/2);
cy(D,0x243836,s*4.975,y+0.12,z,r,0.035,14,0,0,PI/2);
bx(D,0xd9d2b8,s*4.95,y+0.12,z,0.022,0.035,r*1.35,0.55*(i%3-1));
bx(D,0xd6ceb4,s*4.93,y-0.3,z+0.22,0.025,0.18,0.24);
bx(D,0x2a3c3a,s*4.915,y-0.3,z+0.22,0.018,0.13,0.03);
bx(M,0x8fe6cc,s*4.925,y+0.3,z-0.28,0.028,0.05,0.05);
}
for(let j=0;j<4;j++){
const z=2.9-j*4.25,x=s*5.24,t=[0x5d8a7c,0x729e8c,0x4e7a70,0x86a898][j];
cy(D,t,x,1.8,z,0.075,2.5,10);
cy(D,0x3d5a55,x,2.98,z,0.12,0.07,10);
bx(D,0xd6ceb4,x-s*0.085,2.15,z+0.02,0.03,0.18,0.22);
for(let k=0;k<=j;k++)bx(D,0x2a3c3a,x-s*0.105,2.09+0.045*k,z+0.02,0.02,0.022,0.12);
}
bx(D,0x263533,s*5.08,0.03,-8,0.44,0.045,8);
for(let i=0;i<14;i++)bx(D,pat[(i+1)%4],s*5.08,0.055,-4.2-i*0.52,0.4,0.02,0.06);
}
}
const mat=garageSurface({workLights:false}),em=new T.MeshBasicMaterial({vertexColors:true});
D.k.fill(3);
const m1=D.mesh(mat,id+'-diffuse'),m2=M.mesh(em,id+'-emissive');G.add(m1,m2,light);
let triangles=0;for(const m of [m1,m2]){const g=m.geometry;g.setAttribute('color',g.getAttribute('pigment'));g.deleteAttribute('pigment');triangles+=g.index?g.index.count/3:g.attributes.position.count/3;}
const dispose=()=>{scene.remove(G);for(const m of [m1,m2])m.geometry.dispose();mat.dispose();em.dispose();};
return {triangles,draws:2,dispose};
}
