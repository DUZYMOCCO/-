import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {garageSurface} from './hearth-garage-material.js';

export function makeHearthHabitation(scene,id,stage=0){
 const solid=new Batch(),emit=new Batch(),iron=0x484a43,wood=0x6f5941,linen=0x8e866f,brick=0x795c49;
 const box=(c,x,y,z,w,h,d,rx=0,ry=0,rz=0,k=3)=>solid.box(c,x,y,z,w,h,d,rx,ry,rz,k);
 const tube=(c,a,b,r=.028,n=7)=>solid.beam(c,a,b,r,r,3,n);
 const cylinder=(c,...a)=>solid.cyl(c,...a);
 const light=(x,y,z,tint,power)=>{const l=new T.PointLight(tint,power,7,1.64);l.position.set(x,y,z);scene.add(l);};
 function lowWorkbench(x,z){
  box(wood,x,.78,z,1.95,.105,.72);
  for(const q of [-1,1]){tube(iron,[x+q*.83,.018,z+.25],[x+q*.81,.735,z+.26],.047);tube(iron,[x+q*.83,.018,z-.24],[x+q*.81,.735,z-.26],.047);}
  box(brick,x-.54,.856,z+.064,.36,.055,.47,0,.08,.07);box(linen,x-.10,.824,z,.77,.028,.53);
  for(let j=0;j<4;j++)tube(0x989285,[x-.176+j*.093,.877,z-.12],[x-.12+j*.073,.858,z+.18],.013);
 }
 function cabinet(x,z){
  box(wood,x,1.01,z,.43,1.98,2.13);
  for(let i=0;i<3;i++){box(0x8f7352,x-.25,.49+i*.59,z,.055,.051,2.04);for(let j=0;j<4;j++){
    const h=.09+(i+j)%3*.043,c=[0x745249,0x94917d,0xa9a18b,0x596b63][(i+j)%4];
    cylinder(0x555447,x-.292,.57+i*.59,z-.73+j*.45,.103,.066,9);
    cylinder(c,x-.29,.59+h*.5+i*.59,z-.73+j*.45,.125,h,10);
    if((i+j)%2) box(0x292d2a,x-.305,.60+h+i*.59,z-.73+j*.45,.076,.032,.126);
  }}
 }
 function woolRack(x,z,open){
  const c=open?wood:0x766348;
  for(const y of [.11,.62,1.16])box(c,x,y,z,.76,.077,1.12);
  for(const s of [-1,1])for(const f of [-1,1])tube(iron,[x+s*.37,.018,z+f*.54],[x+s*.37,1.26,z+f*.54],.028);
  for(let j=0;j<3;j++){
   const cz=z-.31+j*.27;
   for(let i=0;i<(open?2:3);i++)box(open?(j%2?0x566e66:0x94785a):0x8b7a66,x-.09,.812+i*.082,cz,.49,.083,.21,.07,0,j*.047);
  }
 }
 if(id==='homes'){
  // Canteen: equipment sits behind the serving area, not in the pedestrian rail.
  cabinet(5.84,-.55);cabinet(5.84,-3.65);
  box(iron,5.35,.40,-6.13,1.13,.8,1.79);box(0x837764,5.36,.825,-6.12,1.24,.09,1.88);
  for(const z of [-5.67,-6.47]){
    cylinder(0x454940,5.19,.88,z,.245,.035,12);
    cylinder(0x7c7967,5.19,1.02,z,.171,.28,14);
    cylinder(0xa79e88,5.19,1.163,z,.177,.039,14);
    tube(iron,[5.09,1.18,z],[5.31,1.18,z],.03);
  }
  // Sleeves over a low pipe; cloth panels are not floating sheets.
  tube(iron,[-5.75,2.47,-9.2],[-3.10,2.47,-9.2],.024);
  for(let j=0;j<4;j++){
   const a=-5.72+j*.65,t=[0xb7a186,0x876d57,0x5c7d77,0x947952][j];
   solid.face(t,4,[a,2.47,-9.21],[a+.58,2.47,-9.21],[a+.61,1.97,-9.16],[a+.23,1.94,-9.09],[a-.015,1.96,-9.17]);
   for(const d of [0,.58])cylinder(wood,a+d,2.49,-9.195,.020,.10,6);
  }
  lowWorkbench(-4.64,2.96);woolRack(-4.54,4.41,true);light(4.79,2.81,-3.03,0xffc58b,24);
  // Narrow living thresholds above: tied paper packets and maintenance labels.
  for(let j=0;j<4;j++){const x=-4.78+j*2.94;
    box(0xb49a77,x,3.04,-12.05,.27,.37,.022,0,0,(j-2)*.038,4);
    tube(wood,[x-.12,3.19,-12.023],[x+.13,3.19,-12.022],.013);
  }
 }else{
  // Expansion: empty frame first; delivery staging appears before permanent life.
  lowWorkbench(-4.1,4.60);
  woolRack(4.30,5.05,stage>0);woolRack(4.35,2.51,stage===2);
  const c=stage>0?0x8f9d75:0x6d6959;
  for(const z of [-2.95,-7.12]){
    tube(0x727261,[4.65,2.21,z-1.22],[4.65,2.21,z+1.21],.035);
    for(let i=0;i<4;i++){
      solid.face((i%2)?c:0x88836b,4,[4.64,2.22,z-1.19+i*.58],[4.66,2.22,z-.65+i*.58],[4.60,1.21,z-.61+i*.58],[4.54,1.17,z-1.205+i*.58]);
    }
  }
  if(stage>0){
    box(wood,-3.2,.532,3.72,.76,.085,1.14);
    emit.box(0xf1bc72,-3.03,.614,3.78,.069,.083,.066);
    cylinder(iron,-3.04,.567,3.78,.084,.048,9);
    light(-3.06,.77,3.73,0xffc383,12);
  }
 }
 const mat=garageSurface(),emissive=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const to=(B,m)=>{if(!B.i.length){m.dispose();return null;}const o=B.mesh(m,id+' | small objects');o.geometry.setAttribute('color',o.geometry.getAttribute('pigment'));o.geometry.deleteAttribute('pigment');scene.add(o);return o;};
 const o=[to(solid,mat),to(emit,emissive)].filter(Boolean);
 return {dispose(){for(const a of o){scene.remove(a);a.geometry.dispose();a.material.dispose();}}};
}
