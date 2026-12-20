import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';

// Harvest staging for the hydroponic garden. The purpose is carried by silhouette
// rather than paint: a two-wheel harvest barrow parked along the left wall, a
// shoulder yoke with two hanging baskets on a low wooden trestle, and a shallow
// grading tray of cut greens with shears at the foot of the propagation rack.
// One vertex-coloured Lambert draw, one contact-shadow draw, no new textures.
export function makeGardenHarvest(scene){
 const solid=new Batch(),shade=new Batch();
 const ground=.13;
 const iron=0x363b39,copper=0x8e6245,brass=0xab8b5b,steel=0x9aa198,wood=0x5a4536,woodPale=0x8a7150,woodDark=0x4d3d2f,rope=0x4c4236;
 const leaf=[0x7fae42,0x69993a,0x93bb55,0x5f8d37],fruit=[0xc8562d,0xb9442a,0xd46a35];
 const sphere=new T.SphereGeometry(1,12,8),torus=new T.TorusGeometry(1,.095,6,16);
 const egg=(c,x,y,z,a,b,d,rx=0,ry=0,rz=0)=>solid.primitive(sphere,c,x,y,z,a,b,d,rx,ry,rz);
 const ring=(c,x,y,z,a,b,d,rx=0,ry=0,rz=0)=>solid.primitive(torus,c,x,y,z,a,b,d,rx,ry,rz);
 const box=(...a)=>solid.box(...a);
 const beam=(c,a,b,w=.03,sides=0)=>solid.beam(c,a,b,w,w,1,sides);
 let seed=90771;const r=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 function contact(x,z,w,d,y=ground+.003){
  for(let i=0;i<16;i++){
   const v=(rr,j)=>[x+w*rr*Math.cos(j*Math.PI/8),y,z+d*rr*Math.sin(j*Math.PI/8)];
   const n=shade.k.length;
   shade.face(0x2b2520,1,[x,y,z],v(.41,i+1),v(.41,i));
   shade.k[n]=.39;shade.k[n+1]=shade.k[n+2]=.24;
   shade.face(0x2b2520,0,v(.41,i),v(.41,i+1),v(1,i+1),v(1,i));
   shade.k[n+3]=shade.k[n+4]=.24;
  }
 }
 // ---- Zone 1: two-wheel harvest barrow, handles toward the entrance ----
 {
  const cx=-6.62,cz=-7.86,yaw=.11,c=Math.cos(yaw),s=Math.sin(yaw);
  const W=(u,w)=>[cx+u*c+w*s,cz-u*s+w*c];
  solid.at(cx,ground,cz,yaw);
  for(const side of [-1,1]){
   const wx=side*.445;
   ring(0x5d5142,wx,.30,-.10,.272,.272,.272,0,Math.PI*.5,0);
   ring(0x3a3b36,wx,.30,-.10,.238,.238,.238,0,Math.PI*.5,0);
   for(let k=0;k<8;k++){const a=k*Math.PI/4+jitter(.08);beam(0x77624a,[wx,.30,-.10],[wx,.30+Math.cos(a)*.232,-.10+Math.sin(a)*.232],.021,5);}
   solid.cyl(0x5f4c37,wx,.30,-.10,.064,.118,10,0,0,Math.PI*.5);
   solid.cyl(brass,wx+side*.066,.30,-.10,.030,.026,8,0,0,Math.PI*.5);
   beam(iron,[wx,.30,-.10],[side*.30,.302,-.10],.034);
   // handles with worn grip wraps
   beam(0x80623f,[side*.352,.665,-.34],[side*.372,.735,.55],.048);
   beam(0x80623f,[side*.372,.735,.55],[side*.378,.760,1.06],.045);
   beam(rope,[side*.373,.742,.72],[side*.377,.756,1.05],.054);
  }
  box(iron,0,.30,-.10,.86,.046,.05);
  box(woodPale,0,.395,-.06,.72,.055,.055);
  // plank body: floor, flared sides and end boards, iron corner straps
  box(0x6c5238,0,.372,-.06,.72,.032,1.04);
  for(const side of [-1,1]){
   box(0x7b5f43,side*.352,.53,-.06,.036,.325,1.04);
   box(woodDark,side*.372,.655,-.06,.022,.034,1.06);
   box(woodDark,side*.352,.48,-.585,.04,.11,.036,0,0,side*.10);
   box(woodDark,side*.352,.612,-.585,.04,.10,.036,0,0,side*.10);
   for(const e of [-.50,.40])box(iron,side*.371,.515,e,.018,.315,.058);
   box(iron,side*.374,.60,-.06,.014,.035,.85,0,0,side*.0);
   beam(0x6f553c,[side*.276,.365,.345],[side*.302,.022,.425],.034);
  }
  box(0x6a5037,0,.53,-.585,.70,.325,.036);
  box(0x6a5037,0,.56,.452,.70,.255,.032);
  box(woodDark,0,.692,.452,.74,.036,.05);
  box(woodDark,0,.028,.44,.62,.046,.058);
  // two shallow trays riding in the bed
  for(const tz of [-.30,.12]){
   box(0x7d6547,0,.708,tz,.58,.05,.37);
   box(0x8a7351,0,.737,tz,.54,.024,.33);
   for(const e of [-1,1])box(0x5f4b36,0,.745,tz+e*.182,.56,.05,.026);
  }
  // tray A: trimmed butterhead heads, outer leaves tucked in
  for(const [dx,dz,rad,tint] of [[-.17,-.04,.105,0],[-.02,.05,.112,2],[.16,-.03,.098,1]]){
   egg(leaf[tint],dx,.80+rad*.66,tzA(dz),rad,rad*.56,rad*.9,0,r()*3.1,0);
   egg(0xa6c96a,dx,.80+rad*.66+rad*.32,tzA(dz),rad*.55,rad*.26,rad*.55,0,r()*3.1,0);
   for(let k=0;k<4;k++){const a=k*Math.PI*.5+r()*.5;egg(leaf[(tint+k)%4],dx+Math.cos(a)*rad*.82,.79+rad*.4,tzA(dz)+Math.sin(a)*rad*.74,rad*.52,rad*.16,rad*.34,.22,-a,Math.cos(a)*.35);}
  }
  // tray B: tomato clusters with calyx stars and a tied chard bunch
  for(let k=0;k<5;k++){
   const dx=-.19+k*.085+r()*.02,dz=.12+(k%2?.055:-.04),rad=.050+r()*.014;
   egg(fruit[k%3],dx,.80+rad*.5,dz,rad,rad*.88,rad,0,r()*3.1,0);
   for(let q=0;q<5;q++){const a=q*Math.PI*2/5;egg(0x4e7033,dx,.80+rad*1.28,dz,rad*.2,.012,rad*.5,0,a,.6);}
  }
  for(let k=0;k<3;k++){
   const dx=.20+k*.028,dz=.17+k*.02;
   beam(0xd6d199,[dx,.745,dz],[dx+.02,.80,dz-.22],.016,5);
   egg(k%2?0x4d8037:0x5e913f,dx+.015,.81,dz-.25,.038,.036,.075,.5,r()*1.2,0);
  }
  // rope coil and brass hook on the forward end board
  solid.cyl(rope,-.20,.62,-.612,.085,.036,10,Math.PI*.5);
  solid.cyl(rope,-.20,.62,-.638,.062,.03,10,Math.PI*.5);
  box(brass,-.13,.72,-.605,.035,.12,.024,0,0,.2);
  solid.at(0,0,0,0,1);
  contact(cx,cz,.62,.92);
  let p=W(-.445,-.10);contact(p[0],p[1],.11,.17);
  p=W(.445,-.10);contact(p[0],p[1],.11,.17);
  p=W(0,.44);contact(p[0],p[1],.30,.16);
  function tzA(dz){return -.30+dz;}
 }
 // ---- Zone 2: shoulder yoke on a trestle with two hanging baskets ----
 {
  const tx=-7.12,tz=-10.62,yaw=.07,c=Math.cos(yaw),s=Math.sin(yaw);
  const W=(u,w)=>[tx+u*c+w*s,tz-u*s+w*c];
  solid.at(tx,ground,tz,yaw);
  for(const e of [-1,1])for(const side of [-1,1]){
   beam(0x6a5139,[side*.34,0,e*.62],[side*.07,.93,e*.62],.052);
   box(iron,side*.34,.028,e*.62,.11,.05,.12);
  }
  beam(0x7e6245,[0,.938,-.80],[0,.938,.80],.075);
  beam(0x6a5139,[0,.30,-.62],[0,.30,.62],.046);
  beam(0x5b4733,[0,.58,-.62],[0,.58,.62],.038);
  for(const e of [-1,1]){
   box(iron,0,.962,e*.72,.13,.04,.10);
   solid.cyl(brass,0,1.005,e*.755,.03,.085,8);
   solid.cyl(woodDark,0,1.055,e*.755,.052,.032,8);
  }
  // arched carrying pole with a stitched shoulder pad and iron end ferrules
  beam(0x8a6a47,[0,.955,-.95],[0,1.02,-.36],.072);
  beam(0x8a6a47,[0,1.02,-.36],[0,1.02,.36],.075);
  beam(0x8a6a47,[0,1.02,.36],[0,.955,.95],.072);
  box(0x4a392c,0,1.05,-.17,.105,.024,.23);
  box(0x4a392c,0,1.05,.17,.105,.024,.23);
  box(0x6d5338,0,1.026,0,.085,.028,.14);
  for(const e of [-1,1]){solid.cyl(iron,0,.955,e*.94,.04,.07,8,.0,0,Math.PI*.25);}
  // baskets hanging from the pole ends
  const lathe=new T.LatheGeometry([[.001,0],[.106,0],[.146,.158],[.156,.168],[.150,.184],[.134,.180],[.111,.030],[.001,.032]].map(v=>new T.Vector2(...v)),12);
  for(const e of [-1,1]){
   const bz=e*.80,by=.29;
   solid.primitive(lathe,0x8f6c43,0,by,bz,1,1,1);
   ring(0x81623f,0,by+.176,bz,.127,.128,.126,0,Math.PI*.5,0);
   ring(0x6d5338,0,by+.186,bz,.098,.098,.098,0,Math.PI*.5,0);
   beam(0x6a5236,[-.132,by+.168,bz],[-.02,by+.345,bz],.017,6);
   beam(0x6a5236,[.132,by+.168,bz],[.02,by+.345,bz],.017,6);
   beam(0x6a5236,[-.02,by+.345,bz],[.02,by+.345,bz],.022,6);
   beam(rope,[0,.985,bz],[.035,by+.345,bz],.011,5);
   beam(rope,[0,.985,bz],[-.035,by+.345,bz],.011,5);
   for(let k=0;k<6;k++){
    const a=k*Math.PI/3+.4*r(),rr=.072+r()*.032;
    egg(leaf[k%4],Math.cos(a)*rr,by+.205+.02*r(),bz+Math.sin(a)*rr,rr*.95,rr*.62,rr*.88,.15,a,.3);
   }
   for(const [dx,dz] of [[-.05,.05],[.06,-.04]])egg(fruit[Math.abs(e)%2],dx,by+.232,dz,.044,.040,.044,0,r()*3,0);
   for(let k=0;k<3;k++)beam(0xd6d199,[.05+k*.01,by+.19,bz-.02],[.11+k*.012,by+.34,bz+e*.03],.013,5);
   const wb=W(0,bz);contact(wb[0],wb[1],.17,.17);
  }
  // nested spare baskets on the floor and a folded tarpaulin bundle
  for(const [oy,sc] of [[0,1],[.065,.96]]){
   solid.primitive(lathe,0x8f6c43,.46,oy,-.10,sc,sc,sc);
   ring(0x81623f,.46,oy+.176*sc,-.10,.127*sc,.128*sc,.126*sc,0,Math.PI*.5,0);
  }
  box(0x6d604c,-.42,.05,-.26,.34,.10,.50,.03,.18);
  box(0x78694f,-.42,.105,-.26,.30,.06,.42,-.02,.18);
  beam(rope,[-.57,.09,-.30],[-.26,.09,-.18],.012,5);
  solid.at(0,0,0,0,1);
  contact(tx,tz,.44,1.00);
  let p=W(.46,-.10);contact(p[0],p[1],.15,.17);
  p=W(-.42,-.26);contact(p[0],p[1],.22,.30);
  const light=new T.PointLight(0xffc98c,16,6.6,1.8);light.position.set(-5.35,2.4,-11.15);scene.add(light);
 }
 // ---- Zone 3: grading tray with shears at the foot of the propagation rack ----
 {
  const gx=-4.74,gz=-18.06,yaw=.18;
  solid.at(gx,ground,gz,yaw);
  box(0x66513a,0,.040,0,.66,.032,.46);
  for(const side of [-1,1]){
   box(0x7b6247,0,.092,side*.214,.68,.085,.038);
   box(0x7b6247,side*.322,.092,0,.038,.085,.42);
  }
  box(0x573f30,0,.138,.228,.72,.022,.05);
  box(0x573f30,0,.138,-.228,.72,.022,.05);
  for(let k=-2;k<=2;k++)box(woodPale,0,.060,k*.085,.62,.012,.020);
  for(const side of [-1,1])box(iron,side*.342,.092,.0,.012,.088,.045);
  // cut produce: heads, tomato cluster, a chard bunch tied with twine
  const heads=[[-.17,.158,-.05,.108,0],[.0,.150,.095,.100,2],[.17,.148,-.02,.105,1]];
  for(const [dx,dy,dz,rad,tint] of heads){
   egg(leaf[tint],dx,dy,dz,rad,rad*.58,rad*.86,0,r()*3.1,0);
   egg(0xa6c96a,dx,dy+rad*.3,dz,rad*.55,rad*.25,rad*.55,0,r()*3.1,0);
   for(let k=0;k<3;k++){const a=k*2.1+r();egg(leaf[(tint+k+1)%4],dx+Math.cos(a)*rad*.8,dy-rad*.06,dz+Math.sin(a)*rad*.72,rad*.5,rad*.15,rad*.33,.2,-a,.3);}
  }
  for(let k=0;k<4;k++){
   const dx=-.10+k*.07,dz=-.15+((k%2)?.02:-.02),rad=.046+r()*.012;
   egg(fruit[k%3],dx,.148+rad*.5,dz,rad,rad*.86,rad,0,r()*3,0);
   for(let q=0;q<5;q++)egg(0x4e7033,dx,.148+rad*1.28,dz,rad*.2,.012,rad*.5,0,q*1.256,.6);
  }
  for(let k=0;k<4;k++){
   beam(0xd6d199,[.24,.10,-.16+k*.035],[.33,.14,.06+k*.03],.015,5);
   egg(k%2?0x4d8037:0x5e913f,.335,.142,.09+k*.032,.036,.032,.070,.5,k*1.1,0);
  }
  beam(rope,[.262,.118,-.145],[.275,.122,.035],.016,5);
  // hand shears across the right lip: two crossed blades, brass pivot, loop grips
  const sx=.13,sz=.235,sy=.158;
  box(steel,sx+.055,sy+.006,sz,.17,.012,.038,0,.13,.02);
  box(0x7f8a84,sx+.055,sy-.004,sz,.17,.012,.034,0,-.09,.02);
  solid.cyl(brass,sx-.025,sy+.012,sz,.024,.024,8);
  ring(iron,sx-.115,sy+.006,sz+.035,.042,.042,.042,Math.PI*.5,0,.35);
  ring(iron,sx-.115,sy+.006,sz-.035,.042,.042,.042,Math.PI*.5,0,-.35);
  solid.at(0,0,0,0,1);
  contact(gx,gz,.40,.30);
 }
 const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const shadow=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`attribute float surface;attribute vec3 pigment;varying vec3 tint;varying float opacity;void main(){tint=pigment;opacity=surface;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 tint;varying float opacity;void main(){gl_FragColor=vec4(tint,opacity);
#include <colorspace_fragment>
}`});
 function mesh(b,m,n){const o=b.mesh(m,n);if(m!==shadow){o.geometry.setAttribute('color',o.geometry.getAttribute('pigment'));o.geometry.deleteAttribute('pigment');o.geometry.deleteAttribute('surface');}return o;}
 const meshes=[mesh(solid,material,'Hydroponics • harvest barrow, yoke and grading tray'),mesh(shade,shadow,'Hydroponics • harvest contact shadows')];
 sphere.dispose();torus.dispose();
 scene.add(...meshes);
 return {triangles:meshes.reduce((n,o)=>n+o.geometry.index.count/3,0),draws:2};
}
function jitter(a){return (rngState()-.5)*a;}
let _seed=7719;function rngState(){_seed=(Math.imul(_seed,1664525)+1013904223)>>>0;return _seed/4294967296;}
