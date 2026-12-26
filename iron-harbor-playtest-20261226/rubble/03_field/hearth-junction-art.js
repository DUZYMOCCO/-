import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {thresholds} from './hearth-thresholds.js';
import {garageSurface} from './hearth-garage-material.js';
import {ROOMS} from './hearth-town-routes.js';

export function makeHearthJunction(scene){
 const b=new Batch(),g=new Batch(),badges=[];
 const stops=thresholds('crossing',12),iron=0x3b3f39,stone=0x6a6c62,trim=0x7e7e6b,wall=0x6b6a5d;
 const shelf=(c,x,y,z,w,h,d,k=2)=>b.box(c,x,y,z,w,h,d,0,0,0,k);
 const tube=(c,a,d,r=.036)=>b.beam(c,a,d,r,r,3,8);
 const glow=(...a)=>g.box(...a);
 const paint=[0x64645b,0x686e67,0x727569,0x696b60,0x6c6256,0x777467];
 const q=(a,z,r=0)=>[(5.08-r)*Math.cos(a),2.70+(2.84-r)*Math.sin(a),z];
 shelf(0x6d6a61,0,-.16,0,10.45,.28,26.15,1);
 for(const s of [-1,1]){
  shelf(0x5c6054,s*3.77,.051,.04,2.39,.104,25.95);
  shelf(trim,s*2.65,.05,.01,.115,.113,25.95);
  for(let j=0;j<5;j++){const z=10.9-j*5.15;
   shelf(iron,s*2.95,.112,z,.19,.032,.69,3);
   for(let k=0;k<8;k++)shelf(0x777768,s*2.95,.132,z-.28+k*.078,.165,.017,.029,3);
  }
  const doors=stops.filter(t=>Math.sign(t.x)===s).sort((a,c)=>a.z-c.z);
  let z=-13.04;
  for(const d of [...doors,{z:14.1}]){
    const edge=Math.min(d.z-1.06,13);
    if(edge>z){shelf(wall,s*5.05,1.385,(z+edge)*.5,.50,2.77,edge-z);
     for(let y=.30;y<2.65;y+=.55) for(let v=z+.76;v<edge;v+=1.53){const w=Math.min(1.47,2*(edge-v));if(w>.075)shelf(paint[Math.floor((v+20+y*4))%6],s*4.77,y,v,.16,.49,w);}
    }z=d.z+1.06;
  }
  tube(0x57766a,[s*4.82,2.94,-13],[s*4.82,2.94,12.8],.092);
  tube(0x7a6650,[s*4.87,3.24,-13],[s*4.87,3.24,12.8],.048);
 }
 for(let j=0;j<11;j++){
  const z=-13.0+j*2.36;
  for(let k=0;k<18;k++)b.face(paint[(k+j)%6],2,q(Math.PI*k/18,z),q(Math.PI*(k+1)/18,z),q(Math.PI*(k+1)/18,z+2.37),q(Math.PI*k/18,z+2.37));
 }
 for(const z of [10.3,4.02,-.51,-4.88,-8.15,-12.35])for(let k=0;k<14;k++){
  b.beam(k%2?stone:trim,q(Math.PI*k/14,z,.18),q(Math.PI*(k+1)/14,z,.18),.31,.39,2);
 }
 shelf(wall,0,2.66,-12.88,10.51,5.32,.35);shelf(0x61645b,0,2.52,12.97,10.56,5.02,.24);
 // End of the old waterworks: sight line finishes at the closed sluice rather than a bare wall.
 shelf(0x353e38,0,1.10,-12.65,2.63,2.26,.16);shelf(0x686d5e,0,.122,-12.27,2.96,.238,.61);
 for(let i=0;i<12;i++)shelf(0x616d63,-1.16+i*.209,1.10,-12.48,.051,2.18,.081,3);
 for(const v of [.28,1.94])shelf(0x77786c,0,v,-12.44,2.56,.11,.11,3);
 for(const side of [-1,1]){
  shelf(trim,side*1.39,1.22,-12.55,.196,2.47,.30);
  tube(0x778270,[side*1.94,2.82,-12.54],[side*1.94,.14,-12.50],.082);
  glow(0x8cb194,side*1.87,2.46,-12.23,.12,.095,.074);
 }
 shelf(trim,0,2.294,-12.53,2.92,.19,.26);
 for(let j=0;j<5;j++)shelf(0x697160,-.84+.42*j,.004,-11.28,.37,.025,.71,3);
 // A lived-in waterworks threshold between the hall and the lake. The crew's own
 // objects carry the silhouette (feed valve, hose coil, pails, bench, sandbags at
 // the sluice); seepage and oxide live in the surface finish, not in new shading.
 const floor=.103,sack=0x7b7560,rubber=0x474e49;
 const pail=(c,x,y,z,r=.185,h=.32)=>{
  b.cyl(c,x,y+h*.5,z,r,h,12,0,0,0,3);
  b.cyl(0x717a6f,x,y+h*.97,z,r*1.045,.037,14,0,0,0,3);
  b.cyl(0x2b322e,x,y+h*.945,z,r*.86,.012,12,0,0,0,3);
  for(const s of [-1,1])b.beam(0x4a5148,[x+s*r*.94,y+h*.97,z],[x+s*r*.40,y+h*1.32,z],.014,.014,3);
 };
 const coil=(x,y,z,r,tint=rubber)=>{
  for(const [rr,w] of [[r,.042],[r*.80,.036]])for(let i=0;i<8;i++){
   const a=i*Math.PI/4,e=a+Math.PI/4;
   b.beam(tint,[x,y+rr*Math.cos(a),z+rr*Math.sin(a)],[x,y+rr*Math.cos(e),z+rr*Math.sin(e)],w,.055,3);
  }
  b.beam(0x6a6455,[x-.02,y,z],[x+.16,y,z],.05,.05,3);
 };
 for(const s of [-1,1]){
  // Seepage skirt and an old painted course: the wall tells you water has been here.
  const doors=stops.filter(t=>Math.sign(t.x)===s).sort((a,c)=>a.z-c.z);
  let z=-13.05;
  for(const d of [...doors,{z:13.2}]){
   const edge=Math.min(d.z-1.10,13);
   if(edge>z){
    shelf(0x494d44,s*4.755,.30,(z+edge)*.5,.145,.52,edge-z,2);
    shelf(0x5b5d51,s*4.745,.582,(z+edge)*.5,.055,.072,edge-z,2);
   }
   z=d.z+1.10;
  }
 }
 // Left wall: the feed valve that keeps this stretch of corridor pressurised.
 const fx=-4.44,fz=1.55;
 tube(0x5d675e,[fx,floor,fz],[fx,2.60,fz],.088);
 shelf(0x464d45,fx,floor+.03,fz,.52,.10,.42,3);
 shelf(0x77786c,fx,2.585,fz,.52,.10,.30,3);
 b.cyl(0x5d655c,fx,1.58,fz,.135,.09,14,0,0,Math.PI/2,3);
 b.cyl(0x414a44,fx-.10,1.58,fz,.50,.05,18,0,0,Math.PI/2,3);
 for(let i=0;i<6;i++){
  const a=i*Math.PI/3;
  b.beam(0x4d564e,[fx-.11,1.58,fz],[fx-.11,1.58+.49*Math.sin(a),fz+.49*Math.cos(a)],.026,.026,3);
 }
 for(let i=0;i<10;i++){
  const a=i*Math.PI/5,e=a+Math.PI/5;
  b.beam(0x565f56,[fx-.11,1.58+.49*Math.sin(a),fz+.49*Math.cos(a)],[fx-.11,1.58+.49*Math.sin(e),fz+.49*Math.cos(e)],.030,.038,3);
 }
 tube(0x626c60,[fx,1.30,fz],[fx,1.02,fz],.052);
 tube(0x626c60,[fx,1.02,fz],[fx+.40,1.02,fz],.052);
 shelf(0x77786c,fx+.40,1.00,fz,.09,.10,.10,3);
 pail(0x6b7268,fx+.40,floor,fz,.19,.34);
 shelf(0x8a8175,fx+.40,floor+.02,fz,.60,.012,.52,1);
 // A coil of the old canvas hose, still hung on its two pegs.
 shelf(0x5b5a4c,-4.66,1.42,3.30,.05,.10,.72,3);
 for(const zz of [3.02,3.58])tube(0x6a6455,[-4.66,1.42,zz],[-4.40,1.42,zz],.030);
 coil(-4.58,1.42,3.30,.30);
 // Gauge board: brass graduations, a floating needle, and the drip line under it.
 shelf(0x57564a,-4.66,1.62,4.22,.05,1.20,.36,2);
 for(let i=0;i<9;i++)shelf(0x8a7b53,-4.63,1.13+i*.116,4.11,.045,.016,i%3?0.19:0.25,3);
 shelf(0xb0996a,-4.62,1.74,4.19,.04,.05,.14,3);
 shelf(0x4a4d44,-4.65,.62,4.22,.06,.62,.22,2);
 // The maintenance bench under the lake door: jug, folded rags, a tin cup.
 shelf(0x7b715c,-4.46,.72,-5.20,.62,.09,1.50,2);
 for(const zz of [-5.85,-4.55])shelf(0x5d5546,-4.46,.36,zz,.44,.72,.09,2);
 b.cyl(0x74766b,-4.44,.94,-5.62,.13,.35,12,0,0,0,3);
 b.cyl(0x56584d,-4.44,1.11,-5.62,.075,.06,10,0,0,0,3);
 for(let i=0;i<3;i++)shelf([0x8d8471,0x7a7364,0x968c76][i],-4.44,.79+i*.033,-4.86,.34,.031,.40,2);
 b.cyl(0x8a8471,-4.42,.81,-4.28,.062,.11,10,0,0,0,3);
 pail(0x687068,-4.30,floor,-4.30,.17,.30);
 // A mop left standing against the wall where the lake door was last washed out.
 tube(0x8a7a58,[-4.62,.10,-3.55],[-4.70,1.42,-3.30],.028);
 shelf(0x6d6353,-4.62,.11,-3.56,.30,.09,.44,2);
 for(let i=0;i<5;i++)shelf(0x8b8168,-4.62+i*.055,.055,-3.57,.042,.05,.40,2);
 // Right wall: the corridor workshop. Bench, hanging tools, and the drain it feeds.
 shelf(0x7b715c,4.46,.74,-3.55,.60,.09,1.42,2);
 for(const zz of [-4.16,-2.94])shelf(0x5b5445,4.46,.36,zz,.42,.74,.09,2);
 shelf(0x5b5a4c,4.66,1.62,-3.55,.05,.09,1.32,3);
 for(let i=0;i<5;i++){
  const h=.34-i*.015,zz=-4.02+i*.235;
  tube(0x4d544c,[4.64,1.58,zz],[4.64,1.58-h,zz],.019);
  shelf(0x6d6a58,4.62,1.58-h,zz,.055,.10,.075,3);
 }
 shelf(0x7f7561,4.64,1.06,-2.86,.04,.92,.44,2);
 for(const yy of [1.44,1.10])shelf(0x6b6353,4.62,yy,-2.86,.045,.035,.40,2);
 for(let i=0;i<3;i++)shelf(0x8b8168,4.62,1.94-i*.30,-1.99,.05,.045,.30,2);
 shelf(0x565b52,4.60,.115,-1.42,.60,.045,.42,3);
 for(let i=0;i<6;i++)shelf(0x2f352f,4.36+i*.092,.135,-1.42,.048,.02,.36,3);
 // The sluice end is still worked: sandbags stacked at the sill and a scraper at rest.
 for(const [x,zz,rr] of [[2.86,-11.52,.16],[2.42,-11.60,-.11],[2.64,-11.05,.07]]){
  b.box(sack,x,.20,zz,.62,.24,.46,0,rr,0,2);
  b.box(0x6b6553,x,.34,zz,.58,.05,.42,0,rr,0,2);
 }
 tube(0x8a7a58,[3.10,.16,-11.15],[3.42,1.52,-11.86],.030);
 shelf(0x77786c,3.44,1.60,-11.90,.30,.12,.10,3);
 pail(0x6b7268,3.16,floor,-11.02,.18,.33);
 // One pail waiting on a bent bracket hook above the lake door.
 tube(iron,[4.70,2.62,-.90],[4.22,2.58,-.90],.024);
 tube(0x4a5148,[4.22,2.54,-.90],[4.24,2.30,-.90],.022);
 for(const s of [-1,1])b.beam(0x4a5148,[4.24,2.30,-.90],[4.24+s*.15,2.02,-.90],.012,.012,3);
 b.cyl(0x6b7268,4.24,1.95,-.90,.15,.26,12,0,0,0,3);
 b.cyl(0x717a6f,4.24,2.06,-.90,.158,.03,14,0,0,0,3);
 // The washing-out tray and its buckets stay in the middle distance, on the
 // walking line to the lake door but off the centre of the corridor.
 for(let i=0;i<5;i++)shelf(0x8a7f66,-3.24+i*.30,.115,-2.20,.24,.028,.86,1);
 for(const zz of [-2.62,-1.80])shelf(0x5d5546,-3.24,.075,zz,.22,.055,.07,2);
 pail(0x6b7268,-2.86,floor,-2.24,.185,.32);
 pail(0x6d7468,-2.86,floor+.26,-2.24,.175,.30);
 // A maintenance cart left where the sluice crew parks it, hoses still aboard.
 const cx=2.35,cz=-7.40;
 shelf(0x5d675e,cx,.50,cz,.74,.09,1.10,3);
 for(const zz of [-.42,.42]){
  shelf(0x565b52,cx,.36,cz+zz,.62,.05,1.12,3);
  for(const s of [-1,1])b.cyl(0x3f463f,cx+s*.30,.13,cz+zz,.13,.08,10,0,0,Math.PI/2,3);
 }
 tube(0x6a6455,[cx-.37,.53,cz-.54],[cx-.37,1.02,cz-.54],.028);
 tube(0x6a6455,[cx+.37,.53,cz-.54],[cx+.37,1.02,cz-.54],.028);
 tube(0x6a6455,[cx-.37,1.02,cz-.54],[cx+.37,1.02,cz-.54],.028);
 coil(cx-.02,.80,cz+.14,.26);
 pail(0x687068,cx+.24,.55,cz-.34,.15,.26);
 shelf(0x77786c,cx-.18,.60,cz+.46,.30,.06,.36,3);
 // One tight vista down the wet working stretch: two depths of pipe support,
 // worn brackets, a broken drip and its pool, and the one warm lamp that
 // hangs over the shoulder against the cold, wet vault.
 const vista={x:3.86,z:-9.55},wet=0x3d4b47,mineral=0x64695c;
 // Service run kept clear of the two doorways on this wall (|z| gaps at the
 // garage and core openings), so the supports never bridge a threshold.
 for(const [z0,z1] of [[-1.52,-4.56],[-7.18,-11.54]]){
  tube(0x6b5a48,[4.55,2.52,z0],[4.55,2.52,z1],.055);
  tube(0x5b6a61,[4.62,2.98,z0],[4.62,2.98,z1],.032);
  for(const z of [z0,z1]){
   tube(0x7b7d6c,[4.55,2.52,z],[4.55,2.52,z+Math.sign(z1-z0)*.055],.073);
   tube(0x7b7d6c,[4.62,2.98,z],[4.62,2.98,z+Math.sign(z1-z0)*.050],.046);
  }
 }
 // Near support: two wall brackets standing off the panel face.
 const nearZ=-3.05;
 shelf(0x4f564d,4.672,2.75,nearZ,.038,.60,.24,3);
 for(const [y,px] of [[2.52,4.55],[2.98,4.62]]){
  tube(0x616b60,[4.665,y,nearZ],[px+.05,y,nearZ],.026);
  shelf(0x77786c,px,y-.065,nearZ,.15,.055,.10,3);
 }
 tube(0x586256,[4.60,2.46,nearZ],[4.60,3.04,nearZ],.016);
 shelf(0x8c8471,4.588,2.43,nearZ+.055,.10,.013,.06,3);
 shelf(0x5a4534,4.663,2.16,nearZ,.018,.30,.11,3);
 // Far support: the same pipes carried from the vault on a threaded hanger.
 const farZ=-10.42;
 shelf(0x4f564d,4.665,2.75,farZ,.038,.60,.24,3);
 tube(0x616b60,[4.665,2.52,farZ],[4.60,2.52,farZ],.026);
 shelf(0x77786c,4.56,2.455,farZ,.15,.055,.10,3);
 tube(iron,[4.62,3.88,farZ],[4.62,3.06,farZ],.015);
 shelf(0x4f564d,4.62,3.855,farZ,.10,.045,.10,3);
 b.cyl(0x77786c,4.62,3.10,farZ,.034,.085,8,0,0,0,3);
 shelf(0x8c8471,4.646,2.70,farZ,.014,.16,.09,3);
 // Years of runoff down both plates, in the material's own damp shading.
 for(const z of [nearZ,farZ])shelf(mineral,4.674,2.18,z,.016,.52,.30,2);
 // Pooling at the shoulder under the drip, in the old damp of the sluice end.
 b.cyl(mineral,4.12,.1025,-9.98,.56,.006,18,0,0,0,2);
 b.cyl(wet,4.10,.1045,-9.98,.44,.006,18,0,0,0,1);
 b.cyl(wet,3.84,.1045,-9.73,.25,.006,16,0,0,0,1);
 b.cyl(wet,4.35,.1045,-10.24,.19,.006,14,0,0,0,1);
 b.cyl(0x5c6e69,4.11,.108,-9.99,.10,.003,14,0,0,0,1);
 // A second, older pool at the wall drain by the lake door.
 b.cyl(wet,4.18,.1045,-1.44,.27,.006,16,0,0,0,1);
 b.cyl(wet,4.42,.1045,-1.31,.14,.005,12,0,0,0,1);
 // Broken drip from the wet joint down to the pool.
 for(const [y0,y1] of [[2.44,2.16],[1.99,1.73],[1.56,1.24],[1.07,0.71],[0.53,0.20]])
  tube(0x536662,[4.34,y0,-9.9],[4.34,y1,-9.9],.012);
 b.cyl(0x62756f,4.34,2.45,-9.9,.022,.035,10,0,0,0,1);
 b.cyl(0x62756f,4.34,0.16,-9.9,.028,.05,10,0,0,0,1);
 // Scuffed, wet-worn shoulder and a lifted mineral seam at the pool edge.
 shelf(0x565e55,4.18,.106,-8.62,.52,.004,.06,0,.28,0,1);
 shelf(0x4e564e,3.90,.106,-8.10,.34,.004,.05,0,-.42,0,1);
 shelf(mineral,3.82,.1055,-10.58,.26,.004,.05,0,.18,0,2);
 // The one warm lamp in this cool stretch, hung over the wet shoulder.
 shelf(0x4f564d,vista.x,4.50,vista.z,.17,.045,.17,3);
 tube(iron,[vista.x,4.48,vista.z],[vista.x,2.99,vista.z],.014);
 shelf(0x4f564d,vista.x,3.00,vista.z,.07,.09,.07,3);
 b.cyl(0x59604f,vista.x,2.92,vista.z,.19,.15,14,0,0,0,3);
 b.cyl(0x7c7e6c,vista.x,2.835,vista.z,.205,.032,14,0,0,0,3);
 glow(0xffc17c,vista.x,2.77,vista.z,.105,.15,10);
 b.cyl(0x3f463f,vista.x,2.60,vista.z,.105,.018,12,0,0,0,3);
 for(let i=0;i<4;i++){const a=i*Math.PI/2;
  tube(0x3f463f,[vista.x+.185*Math.cos(a),2.835,vista.z+.185*Math.sin(a)],[vista.x+.10*Math.cos(a),2.62,vista.z+.10*Math.sin(a)],.011);
 }
 shelf(0x8b8168,vista.x+.10,2.88,vista.z-.06,.06,.012,.09,3);
 shelf(0x5a4534,vista.x-.09,2.72,vista.z+.05,.012,.18,.07,3);
 // A small warm source, additive to the existing vault, doorway and work lights.
 const vistaLamp=new T.PointLight(0xffb06a,8,6.5,1.9);vistaLamp.position.set(vista.x,2.64,vista.z);scene.add(vistaLamp);
 // ── Route readability: each way out keeps its own local silhouette and a worn
 // stencilled mark, so the five doors read apart from either end of the corridor
 // before the plate is legible. Geometry only: the same vertex-colour batch, no
 // new material, texture or light. Navigation, thresholds and floor marks are
 // untouched; the dressing sits on the panel face, clear of the door openings.
 const face=4.679,platePale=[0xd2c8a2,0xb9b08e,0xa49b80],plateDark=0x6a6c5c;
 const line=(c,r,z,y0,d0,y1,d1,w=.034)=>b.beam(c,[r*face,y0,z+d0],[r*face,y1,z+d1],.011,w,2);
 const ink=(c,r,z,y,d,h,d2,rx=0)=>b.box(c,r*face,y,z+d,.012,h,d2,rx,0,0,2);
 function stencil(dest,r,z){
  const P=platePale[(dest.length+dest.charCodeAt(0))%3];
  if(dest==='homes'){
   // A pitched roof over a doorway, one course of it rubbed out.
   line(P,r,z,1.98,0,1.78,-.20,.040);line(P,r,z,1.98,0,1.78,.20,.040);
   line(P,r,z,1.78,-.21,1.78,.21,.034);
   for(const s of [-1,1])line(P,r,z,1.78,s*.19,1.42,s*.19,.032);
   line(P,r,z,1.42,-.20,1.42,.20,.030);
   ink(plateDark,r,z,1.49,.11,.23,.09);ink(platePale[2],r,z,1.93,.13,.11,.06);
  }else if(dest==='garage'){
   // A treaded wheel against the wall, hub and three tread ticks worn through.
   const ry=1.70,rr=.235;
   for(let i=0;i<12;i++){if(i===4||i===9)continue;const a=i*Math.PI/6,c=a+Math.PI/6;
    line(P,r,z,ry+rr*Math.sin(a),rr*Math.cos(a),ry+rr*Math.sin(c),rr*Math.cos(c),.030);}
   for(const a of [.3,2.0,4.4])line(platePale[2],r,z,ry+rr*Math.sin(a),rr*Math.cos(a),ry+rr*1.28*Math.sin(a),rr*1.28*Math.cos(a),.026);
   ink(plateDark,r,z,ry,.075,.075,.075);
  }else if(dest==='lake'){
   // Three water lines breaking on the sill.
   for(let w=0;w<3;w++){
    const y=1.90-w*.19;
    for(let i=0;i<4;i++){const dz=-.28+i*.16,a=(i%2?-.04:.04);
     line(w===1?P:platePale[(w+i)%3],r,z,y+a,dz,y-a,dz+.16,.030);}
   }
   line(plateDark,r,z,1.32,-.26,1.32,.26,.026);
  }else if(dest==='core'){
   // A valve handwheel, one spoke and one rim segment gone.
   const ry=1.70,rr=.225;
   for(let i=0;i<12;i++){if(i===1||i===7)continue;const a=i*Math.PI/6,c=a+Math.PI/6;
    line(P,r,z,ry+rr*Math.sin(a),rr*Math.cos(a),ry+rr*Math.sin(c),rr*Math.cos(c),.032);}
   for(let i=0;i<5;i++){const a=i*Math.PI*2/5;line(P,r,z,ry+rr*.94*Math.sin(a),rr*.94*Math.cos(a),ry,0,.026);}
   ink(platePale[1],r,z,ry,.075,.075,.075);
  }else{
   // A seedling over its pot.
   line(P,r,z,1.44,0,1.92,0,.032);
   for(const s of [-1,1]){line(P,r,z,1.66,0,1.86,s*.15,.036);line(P,r,z,1.56,0,1.75,s*.11,.028);}
   line(P,r,z,1.42,-.19,1.42,.19,.032);
   line(P,r,z,1.42,-.19,1.24,-.14,.028);line(P,r,z,1.42,.19,1.24,.14,.028);
   line(P,r,z,1.24,-.15,1.24,.15,.028);
   ink(plateDark,r,z,1.40,.04,.30,.06);
  }
 }
 function doorDressing(dest,r,z){
  if(dest==='homes'){
   // Work clothes on the peg rail, boots and a dinner bench: the tenement side.
   shelf(0x5b5a4c,r*4.62,2.02,z-.52,.07,.09,.86,3);
   for(let i=0;i<4;i++)tube(0x6d6a58,[r*4.60,2.00,z-.86+i*.23],[r*4.39,2.00,z-.86+i*.23],.020);
   b.box(0x8a7a61,r*4.60,1.61,z-.52,.30,.80,.035,0,0,.05,2);
   b.box(0x66755f,r*4.60,1.68,z-.10,.28,.64,.033,0,0,-.04,2);
   shelf(0x9a8a6b,r*4.60,1.20,z-.52,.26,.05,.60,2);
   for(const dz of [-.58,-.36]){b.box(0x403b33,r*4.48,.13,z+dz,.17,.18,.10,0,0,.03,2);b.box(0x585047,r*4.48,.25,z+dz,.15,.11,.09,0,0,.03,2);}
   shelf(0x7b715c,r*4.36,.30,z+.50,.40,.07,.92,2);
   for(const dz of [.16,.84])shelf(0x5d5546,r*4.36,.15,z+dz,.34,.34,.09,2);
   for(let i=0;i<3;i++)b.box(0x78664a,r*4.36,.09+i*.17,z+.56,.38,.16,.34,0,(i%2?.05:-.04),0,2);
   b.box(0x7b7560,r*4.36,.15,z+1.12,.32,.27,.22,0,.18,0,2);
  }else if(dest==='garage'){
   // An oil drum with its funnel, a leaning spare tyre, a tool board.
   b.cyl(0x545d54,r*4.28,.46,z,.28,.86,14,0,0,0,2);
   for(const yy of [.26,.56,.79])b.cyl(0x6b756a,r*4.28,yy,z,.305,.035,16,0,0,0,3);
   b.cyl(0x6b756a,r*4.28,.895,z,.29,.03,14,0,0,0,2);
   b.cyl(0x404840,r*4.28,.912,z,.10,.026,10,0,0,0,3);
   tube(0x6b756a,[r*4.28,.90,z+.06],[r*4.14,1.10,z+.14],.026);
   shelf(0x77786c,r*4.14,1.115,z+.14,.13,.02,.13,3);
   b.cyl(0x3b423d,r*4.30,.34,z+.92,.30,.10,16,0,0,Math.PI/2,2);
   b.cyl(0x5a6157,r*4.30,.34,z+.92,.16,.115,12,0,0,Math.PI/2,2);
   for(let i=0;i<9;i++){const a=i*Math.PI*2/9;b.box(0x747a69,r*4.36,.34+.23*Math.sin(a),z+.92+.23*Math.cos(a),.055,.05,.045,0,0,a,3);}
   shelf(0x5b5a4c,r*4.63,1.62,z-.36,.06,.52,.86,3);
   for(const [dz,hh] of [[-.60,.32],[-.36,.42],[-.12,.28]]){
    tube(0x4d544c,[r*4.57,1.84,z+dz],[r*4.57,1.84-hh,z+dz],.017);
    shelf(0x6d6a58,r*4.55,1.84-hh,z+dz,.04,.09,.06,3);
   }
  }else if(dest==='lake'){
   // A mooring bollard, its rope, a painted depth strip and a boat hook.
   b.cyl(0x4e4f45,r*4.36,.13,z-.30,.12,.26,12,0,0,0,3);
   b.cyl(0x77786c,r*4.36,.28,z-.30,.145,.05,12,0,0,0,3);
   tube(0x6a6455,[r*4.60,1.56,z-.30],[r*4.36,1.50,z-.30],.024);
   coil(r*4.50,1.21,z-.30,.24,0x9a8b66);
   shelf(0x3d5157,r*4.66,1.02,z+.45,.014,1.10,.15,2);
   for(let i=0;i<6;i++)shelf(i%2?0xbfc4b4:0x6e817f,r*4.64,.58+i*.15,z+.45,.010,.05,.09,3);
   shelf(0x8fa5a3,r*4.64,1.53,z+.45,.012,.02,.09,3);
   tube(0x7a6b52,[r*4.36,.10,z+1.06],[r*4.10,1.66,z+.76],.028);
   shelf(0x8a8175,r*4.10,1.67,z+.74,.09,.03,.22,3);
   pail(0x6b7268,r*4.18,floor,z+.72,.17,.30);
  }else if(dest==='core'){
   // A wall manifold with two handwheels and a dial; a cable drum on the floor.
   shelf(0x57564a,r*4.66,1.46,z,.05,1.16,.92,2);
   for(const yy of [1.18,1.66]){
    tube(0x6a6455,[r*4.58,yy,z-.36],[r*4.58,yy,z+.36],.050);
    for(const dz of [-.38,.38])shelf(0x77786c,r*4.56,yy,z+dz,.10,.16,.10,3);
   }
   for(const [yy,dz] of [[1.18,.16],[1.66,-.14]]){
    b.cyl(0x77786c,r*4.48,yy,z+dz,.19,.055,14,0,0,Math.PI/2,3);
    b.cyl(0x555f54,r*4.48,yy,z+dz,.065,.075,10,0,0,Math.PI/2,3);
    for(let i=0;i<5;i++){const a=i*Math.PI*2/5;
     b.beam(0x77786c,[r*4.48,yy+.185*Math.sin(a),z+dz+.185*Math.cos(a)],[r*4.48,yy+.06*Math.sin(a),z+dz+.06*Math.cos(a)],.020,.026,3);}
   }
   b.cyl(0xcdc6a6,r*4.56,1.44,z+.42,.115,.03,14,0,0,Math.PI/2,3);
   b.cyl(0x2c352f,r*4.55,1.44,z+.42,.085,.02,14,0,0,Math.PI/2,3);
   b.box(0xb08a55,r*4.53,1.44,z+.42,.02,.015,.13,0,0,.5,3);
   for(let i=0;i<7;i++)shelf(i%2?0x8a7b53:0x333a34,r*4.65,1.00,z-.36+i*.12,.014,.10,.07,3);
   b.cyl(0x4f4639,r*4.10,.34,z-.70,.34,.22,14,0,0,Math.PI/2,2);
   b.cyl(0x6a6455,r*4.10,.34,z-.70,.27,.24,12,0,0,Math.PI/2,3);
   for(let i=0;i<8;i++){const a=i*Math.PI/4;b.box(0x77786c,r*4.10,.34+.29*Math.sin(a),z-.70+.29*Math.cos(a),.22,.035,.035,0,0,a,3);}
  }else{
   // A seedling trough, a watering can, a herb bundle and a rake.
   shelf(0x6b5a44,r*4.36,.30,z,.42,.10,1.04,2);
   shelf(0x4e4035,r*4.36,.37,z,.38,.035,.96,2);
   for(const dz of [-.46,.46])shelf(0x5d5546,r*4.36,.20,z+dz,.38,.22,.08,2);
   for(let i=0;i<9;i++){
    const dz=-.40+i*.10,hh=.18+.08*Math.sin(i*1.7),lean=.03*Math.sin(i*.9);
    b.beam([0x6f7c4d,0x829356,0x94a766,0x5f6f48][i%4],[r*4.36,.39,z+dz],[r*4.36+lean,.39+hh,z+dz+.02*Math.cos(i)],.012,.032,2);
    b.box([0x7d8a55,0x93a367,0x6a7850][i%3],r*4.34+lean,.39+hh*.66,z+dz,.07,.016,.05,0,.5,0,2);
   }
   b.cyl(0x5f6a60,r*4.06,.25,z+.74,.13,.22,12,0,0,0,3);
   b.cyl(0x717a6f,r*4.06,.37,z+.74,.138,.022,12,0,0,0,3);
   tube(0x5f6a60,[r*4.06,.31,z+.82],[r*4.02,.45,z+.98],.024);
   b.cyl(0x4a5148,r*4.06,.38,z+.70,.032,.14,8,0,0,0,3);
   tube(0x6a6455,[r*4.60,2.02,z-.44],[r*4.44,1.98,z-.44],.020);
   for(let i=0;i<5;i++)b.beam(0x8a815f,[r*4.51,1.96,z-.46+i*.018],[r*4.51,1.70-i*.02,z-.60+i*.04],.055,.012,2);
   tube(0x7a6b52,[r*4.30,.10,z-.80],[r*4.10,1.44,z-.52],.026);
   shelf(0x77786c,r*4.10,1.45,z-.50,.07,.04,.22,3);
  }
 }
 // One fixture cluster and one stencil per exit, on the side away from its door
 // frame. The anchors are the live door z from the threshold graph.
 const routeStops={homes:{glyph:7.42,fixture:8.20},garage:{glyph:3.48,fixture:4.28},
  lake:{glyph:-.50,fixture:.12},core:{glyph:-7.42,fixture:-8.30},garden:{glyph:-8.32,fixture:-7.55}};
 for(const D of stops){const spec=routeStops[D.dest];if(!spec)continue;
  stencil(D.dest,Math.sign(D.x),spec.glyph);doorDressing(D.dest,Math.sign(D.x),spec.fixture);}
 // ── The lake gateway is the one threshold that has been under water: the pier
 // is broken out at its corners and the old lake levels are still painted round
 // it, on both faces and through to the far reveal, with the damp edge each
 // flood left under them. Baked into the same stone batch and the same surface
 // classes; no new light, material or texture, and nothing added to the opening
 // or to the walking line.
 function lakeGateway(r,z0){
  const A=r*4.398,B=z0-1.1155,rev=z0+.8645,pale=[0xbcc1ad,0xb0b7a4,0xa2aa97],seam=0x3a3d33;
  const onA=(c,y,h,za,zb)=>shelf(c,A,y,(za+zb)*.5,.012,h,Math.abs(zb-za),2);
  const onB=(c,y,h,u0,u1)=>shelf(c,r*(u0+u1)*.5,y,B,Math.abs(u1-u0),h,.012,2);
  const onR=(c,y,h,u0,u1)=>shelf(c,r*(u0+u1)*.5,y,rev,Math.abs(u1-u0),h,.012,2);
  const spall=(c,p,pts)=>b.face(c,2,...pts.map(p));
  // Three old level lines round the pier nearest the camera; the highest only
  // survives as one short length where the paint has held.
  for(const [y,h,segs] of [[1.792,.026,[[-1.098,-1.046]]],
    [1.660,.038,[[-1.100,-1.012],[-.994,-.930],[-.916,-.878]]],
    [1.520,.050,[[-1.104,-1.008],[-.990,-.922],[-.906,-.874]]]])
   segs.forEach(([a,d],i)=>onA(pale[i%3],y,h,z0+a,z0+d));
  for(const [y,h,segs] of [[1.792,.026,[[4.47,4.55]]],
    [1.660,.038,[[4.46,4.58],[4.62,4.80],[4.85,5.02]]],
    [1.520,.050,[[4.46,4.62],[4.66,4.84],[4.88,5.04]]]])
   segs.forEach(([a,d],i)=>onB(pale[i%3],y,h,a,d));
  // The damp edge the last flood left below the line it stopped at: broken into
  // the separate runs the water dried back in, not one painted band.
  for(const [c,h,a,d] of [[0x4c5247,.050,-1.102,-1.012],[0x545a4d,.038,-.996,-.934],[0x5b6153,.030,-.922,-.878]])
   onA(c,1.446,h,z0+a,z0+d);
  onB(0x4c5247,1.446,.050,4.46,4.70);onB(0x545a4d,1.446,.038,4.71,4.88);onB(0x5b6153,1.446,.030,4.89,5.05);
  onA(0x585e51,1.396,.020,z0-1.062,z0-.940);
  // The graduated staff under them, read against the standing water.
  for(let i=0;i<5;i++){const y=1.372-i*.088,k=i%2,len=k?.048:.088;
   onA(k?pale[2]:pale[1],y,.026,z0-.876-len,z0-.876);onB(k?pale[2]:pale[1],y,.026,4.46,4.46+len);}
  // The same levels carry on through the opening, on the far reveal.
  for(const [y,h,segs] of [[1.660,.038,[[4.46,4.62],[4.66,4.84],[4.88,5.03]]],
    [1.520,.050,[[4.46,4.64],[4.68,4.86],[4.90,5.05]]]])
   segs.forEach(([a,d],i)=>onR(pale[i%3],y,h,a,d));
  onR(0x4c5247,1.446,.048,4.46,4.72);onR(0x545a4d,1.446,.036,4.73,4.90);onR(0x5b6153,1.446,.028,4.91,5.05);
  for(let i=0;i<3;i++)shelf(pale[2],r*(4.50+i*.21),1.338,rev,.028,.074,.012,2);
  // Stone broken out of the corner the walker passes, the pier's inner arris,
  // its south face and the reveal: a pale fresh face with the break's shadow.
  // (Not the arch crown: it sits 0.47m from the doorway lamp and blows out.)
  spall(pale[0],([y,z])=>[A,y,z],[[1.16,z0-1.104],[1.28,z0-1.086],[1.35,z0-1.046],[1.24,z0-1.038],[1.14,z0-1.062]]);
  spall(0x939a8a,([y,z])=>[A,y,z],[[1.62,z0-.906],[1.74,z0-.898],[1.82,z0-.884],[1.70,z0-.878],[1.60,z0-.892]]);
  spall(pale[0],([y,u])=>[r*u,y,B],[[1.18,4.47],[1.30,4.53],[1.33,4.62],[1.21,4.61],[1.15,4.52]]);
  spall(0x939a8a,([y,u])=>[r*u,y,rev-.008],[[1.57,4.58],[1.66,4.62],[1.63,4.73],[1.51,4.72],[1.49,4.60]]);
  onA(seam,1.128,.018,z0-1.072,z0-1.010);onA(seam,1.590,.016,z0-.900,z0-.876);
  onB(seam,1.144,.018,4.48,4.62);
 }
 for(const D of stops)if(D.dest==='lake')lakeGateway(Math.sign(D.x),D.z);
 const plateGlyph=(ctx,dest,cx,cy,s)=>{
  ctx.save();ctx.strokeStyle='#e7d9ae';ctx.lineWidth=Math.max(4,s*.075);ctx.lineCap='round';ctx.lineJoin='round';
  const ln=(a,b2,c,d)=>{ctx.beginPath();ctx.moveTo(cx+a*s,cy+b2*s);ctx.lineTo(cx+c*s,cy+d*s);ctx.stroke();};
  if(dest==='homes'){
   ln(-.62,-.26,.62,-.26);ln(-.62,-.26,-.62,.42);ln(.62,-.26,.62,.42);
   ln(-.40,-.52,0,-.84);ln(0,-.84,.40,-.52);ln(-.40,-.52,.40,-.52);
   ln(-.14,.42,-.14,-.02);ln(.16,.42,.16,-.02);ln(-.14,-.02,.16,-.02);
  }else if(dest==='garage'){
   ctx.beginPath();ctx.arc(cx,cy,s*.54,0,Math.PI*2);ctx.stroke();
   ctx.beginPath();ctx.arc(cx,cy,s*.24,0,Math.PI*2);ctx.stroke();
   for(let i=0;i<9;i++){const a=i*Math.PI*2/9;ln(Math.cos(a)*.54,Math.sin(a)*.54,Math.cos(a)*.70,Math.sin(a)*.70);}
  }else if(dest==='lake'){
   for(let i=0;i<3;i++){const y=.34-i*.30;
    ln(-.66,y,-.40,y-.08);ln(-.40,y-.08,-.14,y+.02);ln(-.14,y+.02,.12,y-.08);ln(.12,y-.08,.38,y+.02);ln(.38,y+.02,.62,y-.08);}
  }else if(dest==='core'){
   ctx.beginPath();ctx.arc(cx,cy,s*.52,0,Math.PI*2);ctx.stroke();
   for(let i=0;i<5;i++){const a=i*Math.PI*2/5-Math.PI/2;ln(0,0,Math.cos(a)*.52,Math.sin(a)*.52);}
   ctx.beginPath();ctx.arc(cx,cy,s*.14,0,Math.PI*2);ctx.stroke();
  }else{
   ln(0,.62,0,-.18);ln(0,-.18,-.36,-.46);ln(0,-.18,.36,-.46);
   ln(-.48,.68,-.48,.44);ln(-.48,.44,.18,.44);ln(.18,.44,.18,.68);
   ln(-.30,.50,.00,.50);
  }
  ctx.restore();
 };
 function routePlate(dest,tint){
  const name=ROOMS[dest].name.replace(/へ$/,''),sub=ROOMS[dest].sub||'';
  const cv=document.createElement('canvas');cv.width=512;cv.height=152;const ctx=cv.getContext('2d');
  let seed=4099+name.length*977;const rr=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  ctx.fillStyle='#213430';ctx.fillRect(0,0,512,152);
  for(let i=0;i<16;i++){ctx.fillStyle=['#2a3d37','#1b2b29','#33463f'][i%3];ctx.globalAlpha=.12+rr()*.16;
   ctx.fillRect(rr()*500,rr()*142,22+rr()*130,10+rr()*40);}
  ctx.globalAlpha=1;
  ctx.strokeStyle='#a9baa9';ctx.lineWidth=4;ctx.strokeRect(5,5,502,142);
  for(let i=0;i<8;i++){ctx.fillStyle='#565b4f';ctx.fillRect(20+rr()*470,8+rr()*130,12+rr()*48,5+rr()*11);}
  ctx.fillStyle='#333b34';
  for(const [x,y] of [[16,16],[496,16],[16,136],[496,136]]){ctx.beginPath();ctx.arc(x,y,4,0,7);ctx.fill();}
  ctx.strokeStyle='#6b4b36';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(20,21);ctx.lineTo(27,58);ctx.stroke();
  plateGlyph(ctx,dest,68,76,52);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold 44px "Yu Gothic",Meiryo,sans-serif';ctx.fillStyle='#f4e7c4';ctx.fillText(name,302,66,368);
  ctx.font='600 21px "Yu Gothic",Meiryo,sans-serif';ctx.fillStyle='#c0c3ac';ctx.fillText(sub,302,112,356);
  ctx.fillStyle='#'+tint.toString(16).padStart(6,'0');ctx.globalAlpha=.72;ctx.fillRect(52,129,408,4);ctx.globalAlpha=1;
  for(let i=0;i<10;i++){ctx.fillStyle='#565b4f';ctx.fillRect(40+rr()*440,128,6+rr()*26,4+rr()*5);}
  ctx.fillStyle='#2b3a35';
  for(let i=0;i<24;i++){ctx.globalAlpha=.2+rr()*.3;ctx.fillRect(20+rr()*470,7+rr()*138,2+rr()*12,1+rr()*2);}
  ctx.globalAlpha=1;return cv;
 }
 for(const D of stops){
  const r=Math.sign(D.x),z=D.z,x=r*4.75,co=D.tint;
  shelf(0x313b36,r*5.87,1.19,z,.22,2.46,2.17);
  shelf(0x535850,r*5.18,.02,z,.93,.11,2.08);
  for(const e of [-1,1]){
    shelf(trim,x,1.02,z+e*.99,.69,2.05,.235);
    shelf(wall,x,.108,z+e*.99,.75,.216,.322);
    shelf(iron,r*4.33,1.98,z+e*1.18,.14,.34,.139,3);
    glow(co,r*4.255,2.005,z+e*1.18,.096,.228,.079);
  }
  for(let j=0;j<11;j++){const aa=j/11*Math.PI,aa2=(j+1)/11*Math.PI;
    b.beam(j%2?trim:stone,[x,2.03+.56*Math.sin(aa),z+.99*Math.cos(aa)],[x,2.03+.56*Math.sin(aa2),z+.99*Math.cos(aa2)],.205,.675,2);
  }
  shelf(0x8a8470,r*3.68,.126,z,.43,.037,1.82);
  shelf(co,r*3.3,.036,z,.81,.026,.10,3);
  shelf(co,r*2.96,.035,z-.13,.11,.024,.31,3);
  const tx=new T.CanvasTexture(routePlate(D.dest,co));tx.colorSpace=T.SRGBColorSpace;const m=new T.MeshBasicMaterial({map:tx,side:T.DoubleSide}),w=new T.PlaneGeometry(1.62,.481),o=new T.Mesh(w,m);
  o.position.set(r*4.285,2.78,z);o.rotation.y=-r*Math.PI/2;scene.add(o);badges.push(tx,m,w);
  const l=new T.PointLight(co,22,7,1.70);l.position.set(r*4.05,2.24,z);scene.add(l);
 }
 for(const z of [9.44,1.10,-7.21]){
   tube(iron,[0,4.95,z],[0,3.36,z],.021);
   b.cyl(0x434a40,0,3.33,z,.252,.15,12,0,0,0,3);g.cyl(0xffce85,0,3.228,z,.191,.04,12);
 }
 const material=garageSurface(),emit=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const attach=(B,m,n)=>{const o=B.mesh(m,n),geo=o.geometry;geo.setAttribute('color',geo.getAttribute('pigment'));geo.deleteAttribute('pigment');scene.add(o);return o};
 const obs=[attach(b,material,'Hearth Junction | stone and trim'),attach(g,emit,'Hearth Junction | doorway lights')];
 return {dispose(){for(const o of obs){scene.remove(o);o.geometry.dispose();o.material.dispose();}for(const k of badges)k.dispose();}};
}
