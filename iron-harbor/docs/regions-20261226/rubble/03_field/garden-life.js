import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';

// Small, grounded signs of occupation. All static materials share two opaque draws;
// the contact patches are one separate cheap draw, not a shadow-map pass.
export function makeGardenLife(scene){
 const solid=new Batch(),glow=new Batch(),shade=new Batch();
 const box=(...a)=>solid.box(...a),beam=(c,a,b,r=.035,n=8)=>solid.beam(c,a,b,r,r,1,n);
 const iron=0x363b39,copper=0x8e6245,brass=0xab8b5b,wood=0x5a4536,blue=0x667f76,ground=.129;
 const sphere=new T.SphereGeometry(1,12,8),torus=new T.TorusGeometry(1,.095,6,16);
 const egg=(c,x,y,z,a,b,d,rx=0,ry=0,rz=0)=>solid.primitive(sphere,c,x,y,z,a,b,d,rx,ry,rz);
 const ring=(c,x,y,z,a,b,d,rx=0,ry=0,rz=0)=>solid.primitive(torus,c,x,y,z,a,b,d,rx,ry,rz);
 let seed=37219;const r=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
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
 function crate(x,y,z,w=.66,d=.54,h=.48){
  box(0x554233,x,y+h*.5,z,w,h,d);
  for(let i=0;i<4;i++){
   const zz=z-d*.5+d*(i+.5)/4;
   box([0x837259,0x6e5842,0x8b7658,0x746047][i],x,y+h,zz,w+.018,.034,d/4-.012);
   for(const s of [-1,1]){
    box(0x453a31,x+s*(w*.39),y+.069,z+d*.51,.067,h*.25,.034);
    box([0x7b644c,0x6d5a46,0x7f7057,0x8d7457][i],x+s*(w*.505),y+h*(i+.5)/4,z,.037,h/4-.012,d-.047);
   }
  }
  for(const s of [-1,1]){
    box(iron,x+s*w*.42,y+h*.53,z+d*.523,.071,h+.031,.034,0,0,s*.06);
    box(0x695740,x+s*w*.41,y+h*.524,z-d*.53,.058,h+.018,.031,0,0,-s*.05);
    for(const j of [.15,.82])solid.cyl(copper,x+s*w*.42,y+h*j,z+d*.551,.014,.012,6,Math.PI*.5);
  }
  for(let i=0;i<4;i++)box(i%2?0x8a775c:0x77634d,x,y+h*(i+.5)/4,z+d*.515,w-.07,h/4-.012,.040);
  box(0x57564d,x-.09,y+h*.57,z+d*.548,.15,.093,.015,0,0,-.11);
  box(0xa89a73,x-.091,y+h*.56,z+d*.557,.112,.027,.005,0,0,-.11);
 }
 function pot(x,y,z,o,plant){
  const prof=[[.001,0],[.73,0],[1,1.25],[1.05,1.40],[1.04,1.60],[.88,1.59],[.83,1.27],[.57,.35],[.001,.34]];
  const mesh=new T.LatheGeometry(prof.map(([a,b])=>new T.Vector2(a,b)),10);
  solid.primitive(mesh,0x9d5942,x,y,z,o,o,o);mesh.dispose();
  solid.cyl(0x534334,x,y+o*1.22,z,o*.848,.028,10);
  if(!plant)return;
  const types=[0x649440,0x84a556,0x436c37,0x668f39];
  for(let i=0;i<5;i++){
    const a=r()*Math.PI*2, n=o*(.8+r()*.65),s=[x,y+o*1.31,z],e=[x+Math.cos(a)*n,y+o*(2.70+r()*.50),z+Math.sin(a)*n];
    beam(0x679052,s,e,.008,5);
    const c=types[i%4];
    egg(c,e[0],e[1],e[2],o*.49,.032,o*.22,0,-a,Math.cos(a)*.46);
  }
 }
 function kettle(x,y,z){
  const lathe=new T.LatheGeometry([[0,0],[.132,0],[.197,.028],[.206,.095],[.191,.185],[.134,.237],[.104,.247],[.103,.255],[0,.255]].map(v=>new T.Vector2(...v)),18);
  solid.primitive(lathe,0x707873,x,y,z,1,1,1);lathe.dispose();
  solid.cyl(0x979783,x,y+.251,z,.112,.032,14);
  egg(0x534536,x,y+.290,z,.045,.025,.041);
  ring(iron,x,y+.271,z,.172,.15,.11,0,.33);
  const points=[[x+.159,y+.054,z],[x+.218,y+.087,z],[x+.273,y+.154,z],[x+.275,y+.223,z],[x+.299,y+.248,z]];
  for(let i=0;i<points.length-1;i++)beam(0x727769,points[i],points[i+1],.037-i*.004,9);
  solid.cyl(iron,x+.306,y+.254,z,.033,.008,9,.38,0,-.48);
 }
 function basin(x,y,z){
  // Deep dented enamel basin inset into the boards, with the recirculation feed.
  box(0x627573,x,y+.03,z,.62,.057,.57);
  box(0x424d48,x,y+.062,z,.50,.021,.43);
  for(const k of [-1,1]){
   box(0xa2a392,x+k*.278,y+.094,z,.047,.078,.58,0,0,k*.17);
   box(blue,x,y+.089,z+k*.260,.55,.079,.053,k*.20);
  }
  const p=[[x-.231,y+.065,z-.178],[x-.231,y+.312,z-.178],[x-.197,y+.366,z-.178],[x-.078,y+.366,z-.13],[x-.048,y+.319,z-.103]];
  for(let i=0;i<p.length-1;i++)beam(copper,p[i],p[i+1],.031,9);
  solid.cyl(0x738477,x-.231,y+.196,z-.177,.043,.035,9);
  box(brass,x-.251,y+.207,z-.178,.136,.035,.029);
 }
 function bench(x,z){
  const y=.985,w=1.22,d=2.70;
  contact(x,z,w*.75,d*.63);
  for(const u of [-1,1]) for(const v of [-1,1]){
   beam(wood,[x+u*.484,ground,z+v*1.20],[x+u*.489,y-.058,z+v*1.17],.139,0);
   box(0x4d4638,x+u*.486,.235,z+v*1.188,.195,.15,.201);
  }
  for(const side of [-1,1]){
   box(0x5b4231,x+side*.53,y-.112,z,.119,.176,d-.046);
   box(0x675141,x+side*.52,.505,z,.116,.098,d-.17);
  }
  for(let i=0;i<5;i++){
   const tone=[0x92795c,0x8c7053,0x786345,0x927253,0x8a6a4f][i];
   box(tone,x-w*.5+w*(i+.5)/5,y,z,w/5-.012,.079,d-.018,0,(r()-.5)*.007);
  }
  box(0x735949,x-.35,y-.183,z+.26,.38,.222,.65,0,0,-.052);
  box(iron,x-.144,y-.151,z+.24,.045,.059,.19,0,0,.02);
  for(let i=0;i<3;i++)box(0x695b4c,x-.363+i*.185,.411,z+.532,.17,.045,1.08);
  basin(x-.18,y+.014,z-.46);
  kettle(x+.20,y+.05,z+.485);
  for(let i=0;i<5;i++)pot(x-.34+r()*.32,y+.047,z+.69+i*.117,.063+r()*.039,i!==1);
  crate(x-.05,.435,z+.58,.51,.60,.295);
  box(0x655c4c,x+.16,y+.05,z-1.04,.41,.039,.35,0,-.081);
  for(let i=0;i<4;i++){
   const c=i===1?0xb89864:0x785b38;
   box(c,x+.09+i*.078,y+.084,z-1.11,.038,.021,.22,0,.20*(i+1));
  }
 }
 function lantern(x,z,y,angle){
  const pos=(u,v,w)=>[x+u*Math.cos(angle)+w*Math.sin(angle),y+v,z-u*Math.sin(angle)+w*Math.cos(angle)];
  const p0=pos(-.03,.14,-.21),p1=pos(-.03,.30,-.10),p2=pos(-.03,.30,.15),p3=pos(-.03,.15,.15);
  beam(iron,p0,p1,.035);beam(iron,p1,p2,.044);beam(iron,p2,p3,.030);
  const [k,m,n]=pos(-.03,.0,.15);
  solid.cyl(iron,k,m-.148,n,.167,.076,10);
  solid.cyl(copper,k,m-.102,n,.133,.031,11);
  solid.cyl(0x5e4d34,k,m+.102,n,.158,.038,10);
  solid.cyl(brass,k,m+.150,n,.107,.071,9);
  glow.cyl(0xfeb66d,k,m+.003,n,.105,.181,12);
  glow.cyl(0xffe1a0,k,m+.013,n,.080,.165,9);
  for(let i=0;i<6;i++){
   const a=i*Math.PI/3;
   const u=k+.122*Math.cos(a),v=n+.122*Math.sin(a);
   beam(iron,[u,m-.113,v],[u,m+.106,v],.013,6);
  }
  solid.cyl(iron,k,m-.173,n,.086,.044,9);
 }
 // The first workbench is in the left foreground, on the paved side of the race.
 bench(-4.46,-2.95);
 crate(-5.40,ground,-1.64,.74,.55,.54);crate(-5.44,ground+.555,-1.60,.64,.50,.38);
 crate(-5.60,ground,-2.37,.61,.52,.41);
 pot(-5.42,ground+.96,-1.74,.130,true);
 box(0x626856,-5.43,1.37,-3.48,.092,2.48,.098);
 box(0x88673f,-5.43,ground+.05,-3.48,.203,.095,.216);
 lantern(-5.22,-3.51,2.31,Math.PI*.5);
 lantern(-7.89,-6.28,2.23,Math.PI*.5);
 lantern(-7.89,-12.28,2.27,Math.PI*.5);
 lantern(-7.89,-18.28,2.23,Math.PI*.5);
 // Staged propagation rack: one growth stage per shelf, told by plant form and a
 // pressed leaf-count tag on each lip. Seed plugs below, nursery pots between,
 // harvest-ready heads overhead. Existing grow strips stay; a top cap adds the
 // strip above the top tier so every stage reads from the aisle.
 const lx=-5.66,lz=-18.31,jit=a=>(r()-.5)*a;
 for(const k of [-1,1])for(const j of [-1,1])beam(iron,[lx+k*.31,.13,lz+j*.93],[lx+k*.31,2.36,lz+j*.93],.049,0);
 for(let i=0;i<3;i++){const y=.43+i*.62;box(0x685641,lx,y,lz,.86,.081,2.08);
  if(i>0)glow.box(0xf6bd75,lx+.05,y-.073,lz,.119,.038,1.52);}
 box(0x5b4a3a,lx,2.388,lz,.90,.048,2.12);glow.box(0xf6bd75,lx+.05,2.338,lz,.119,.038,1.52);
 // Tier 0 · germination: two flats of dark compost with paired seed leaves.
 for(const dz of [-.50,.50]){
  const tz=lz+dz;
  box(0x4f4234,lx,.497,tz,.68,.055,.40);box(0x362d24,lx,.528,tz,.60,.012,.32);
  for(let row=0;row<2;row++)for(let col=0;col<5;col++){
   const px=lx-.225+col*.112+jit(.014),pz=tz-.085+row*.17+jit(.014),h=.034+r()*.026;
   beam(0x8baf58,[px,.534,pz],[px+jit(.012),.534+h,pz+jit(.012)],.009,4);
   egg(col%3?0x95bb63:0xa9c977,px,.537+h,pz,.029,.009,.017,0,r()*3.1,r()*.5);
   if(r()>.5)egg(0x7fa653,px+.015,.532+h,pz+.006,.020,.007,.012,0,r()*3.1,.6);
   if(r()>.82)egg(0x9a8a61,px-.016,.536,pz-.008,.016,.008,.020,0,r()*3.1,.4);
  }
 }
 // Tier 1 · nursery: six young pots with small leaves.
 {const y=1.0905;for(let j=0;j<6;j++)pot(lx+(j%2?.17:-.15),y,lz-.78+j*.29,.076+r()*.032,true);}
 // Tier 2 · harvest-ready heads: broad rosettes, some fruiting.
 {const y=1.7105;
  const heads=[[-.14,-.72,.152,0],[.13,-.37,.128,1],[-.13,-.01,.158,0],[.12,.34,.130,1],[-.15,.70,.146,0]];
  for(const [ox,oz,o,fruit] of heads){
   pot(lx+ox,y,lz+oz,o,false);
   for(let i=0;i<8;i++){
    const a=i*Math.PI*.25+r()*.32,n=o*(.95+r()*.35),up=o*(1.05+r()*.5);
    egg([0x6d9a41,0x82ae4f,0x588438,0x93b95b][i%4],lx+ox+Math.cos(a)*n*.62,y+o*1.24+up,lz+oz+Math.sin(a)*n*.62,o*.62,o*.17,o*.37,.28,-a,Math.cos(a)*.15);
   }
   egg(0xa5c46b,lx+ox,y+o*2.92,lz+oz,o*.5,o*.24,o*.5);
   if(fruit)for(let k=0;k<3;k++){const a=k*2.12+r();egg(k%2?0xb9442a:0xc8562d,lx+ox+Math.cos(a)*o*1.06,y+o*2.06,lz+oz+Math.sin(a)*o*1.06,.040,.036,.040);}
  }
 }
 // Pressed brass leaf-count tags on the shelf lips: one, two, then three leaves.
 for(let i=0;i<3;i++){
  const ty=.43+i*.62,tz=lz+.74;
  box(0x8a6b3f,lx+.438,ty,tz,.014,.118,.152);box(0x6d5432,lx+.446,ty,tz,.007,.092,.126);
  const spots=i===0?[[0,.016]]:i===1?[[-.018,.012],[.018,.012]]:[[-.024,.006],[.024,.006],[0,.022]];
  for(let k=0;k<spots.length;k++){const [oz,oy]=spots[k],tilt=i===1?(k===0?-.58:.58):i===2?(k===2?0:(k===0?-.62:.62)):0;
   egg(0xd9bd7f,lx+.451,ty+oy+.022,tz+oz,.006,.028,.013,tilt,0,0);}
 }
 crate(-5.25,ground,-16.47,.87,.63,.46);
 crate(-6.20,ground,-16.53,.73,.52,.42);
 for(let i=0;i<5;i++){
  const z=-15.75+i*.34;
  solid.cyl(0x4e4337,-6.19,.145+i*.009,z,.095+r()*.049,.069,9);
 }
 beam(iron,[-5.97,2.36,-19.24],[-6.52,2.77,-18.45],.030);
 lantern(-6.31,-18.48,2.48,Math.PI*.5);
 // Platform straddles the water boundary; the character leans onto a crop-bed rim,
 // not into the walking line. Limbs are separate, overlapping shaped volumes.
 const bx=-.47,bz=-5.60,plankY=.15;
 for(let i=0;i<5;i++)box([0x76593e,0x8b7355,0x68705a,0x836542,0x7e6a52][i],bx,plankY-.041,bz-.38+i*.187,1.01,.090,.175,0,0,(i-2)*.007);
 contact(bx,bz,.55,.44,plankY+.006);
 const S=(u,v,w)=>[bx+u,plankY+v,bz+w];
 const B=(c,a,b,w)=>beam(c,S(...a),S(...b),w,10);
 const E=(c,p,q,rx=0,ry=0,rz=0)=>egg(c,...S(...p),...q,rx,ry,rz);
 const pants=0x535a55,boot=0x554638,coat=0x667976,coatDark=0x465e5e,skin=0xb78a64,apron=0x9b825c;
 // Rear left knee down, right boot stabilized in front.
 E(pants,[-.14,.40,.135],[.20,.175,.16],0,0,-.24);
 B(pants,[-.20,.37,.139],[-.09,.10,.174],.138);
 E(pants,[-.097,.122,.178],[.137,.118,.118]);
 B(pants,[-.107,.087,.177],[-.459,.073,.213],.094);
 E(boot,[-.461,.067,.213],[.173,.062,.099],0,.06,.08);
 B(pants,[-.127,.384,-.119],[.124,.165,-.169],.132);
 E(pants,[.127,.164,-.167],[.126,.111,.103]);
 B(pants,[.121,.163,-.165],[.314,.088,-.251],.083);
 E(boot,[.309,.060,-.253],[.159,.061,.099],0,.29,-.04);
 E(coat,[-.038,.633,.018],[.213,.356,.225],.02,-.12,-.59);
 E(coatDark,[-.086,.550,.00],[.205,.147,.225],0,.05,-.42);
 E(apron,[.084,.538,.029],[.085,.245,.205],-.02,-.08,-.57);
 box(0x7a694d,...S(.104,.617,.018),.024,.149,.187,0,-.12,-.57);
 B(0x827152,[-.173,.553,.178],[.129,.525,.174],.018);
 B(0x827152,[-.174,.550,-.138],[.130,.519,-.126],.018);
 B(0xa48762,[.084,.617,.159],[.200,.861,.098],.021);
 B(0xa48762,[.085,.618,-.09],[.198,.861,-.080],.019);
 B(skin,[.167,.829,.012],[.217,.990,.011],.082);
 E(skin,[.273,1.010,.012],[.127,.172,.124],.04,0,-.205);
 E(0x584b3c,[.249,1.044,.008],[.137,.131,.132],.0,.02,-.15);
 E(skin,[.302,.994,.118],[.051,.073,.034],0,-.18,-.14);
 E(skin,[.373,.988,.024],[.048,.038,.034],0,0,-.11);
 E(0x4f4539,[.355,1.013,.086],[.026,.011,.015],0,.19,-.03);
 const [hx,hy,hz]=S(.269,1.116,.008);
 solid.cyl(0x796b4b,hx,hy,hz,.178,.034,13,.03,0,-.26);
 E(0x78694d,[.254,1.170,.008],[.132,.093,.136],.02,.08,-.19);
 solid.cyl(0x4b4637,hx+.001,hy+.027,hz,.136,.025,13,.03,0,-.26);
 E(coat,[.116,.786,.220],[.132,.132,.113],0,-.28,.24);
 E(coat,[.089,.786,-.182],[.124,.131,.111],0,.25,.08);
 B(coat,[.122,.765,.220],[.276,.605,.299],.082);
 B(coat,[.099,.765,-.192],[.310,.633,-.213],.081);
 B(skin,[.276,.605,.299],[.426,.699,.238],.058);
 B(skin,[.310,.633,-.213],[.457,.779,-.143],.052);
 E(skin,[.440,.712,.233],[.082,.048,.056],0,.04,.21);
 E(skin,[.475,.780,-.141],[.074,.044,.052],0,-.17,.11);
 const basketX=bx+.35,basketZ=bz+.73;
 const basket=new T.LatheGeometry([[.001,0],[.134,0],[.186,.20],[.197,.213],[.189,.23],[.17,.226],[.14,.035],[.001,.038]].map(v=>new T.Vector2(...v)),12);
 solid.primitive(basket,0x8f6c43,basketX,.16,basketZ,1,1,1);basket.dispose();
 ring(0x81623f,basketX,.335,basketZ,.127,.161,.120,0,-.36);
 for(let i=0;i<5;i++)E(0x67893d,[.28+r()*.17,.18+r()*.04,.65+r()*.14],[.067,.035,.043],.38,.65*i,.1);
 const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const emiss=new T.MeshBasicMaterial({vertexColors:true});
 const shadow=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:'attribute float surface;attribute vec3 pigment;varying vec3 tint;varying float opacity;void main(){tint=pigment;opacity=surface;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 tint;varying float opacity;void main(){gl_FragColor=vec4(tint,opacity);\n#include <colorspace_fragment>\n}'});
 function mesh(b,m,n){const o=b.mesh(m,n);if(m!==shadow){o.geometry.setAttribute('color',o.geometry.getAttribute('pigment'));o.geometry.deleteAttribute('pigment');o.geometry.deleteAttribute('surface');}return o;}
 const meshes=[mesh(solid,material,'Hydroponics • occupied potting station and gardener'),mesh(glow,emiss,'Hydroponics • lantern flames'),mesh(shade,shadow,'Hydroponics • contact shadows')];
 // Warm spill from the rack's grow strips so every staged tier and its leaf tag reads from the aisle.
 const stageLight=new T.PointLight(0xffcf92,21,7.2,1.8);stageLight.position.set(-4.5,2.3,-17.45);scene.add(stageLight);
 sphere.dispose();torus.dispose();
 scene.add(...meshes);
 return {triangles:meshes.reduce((n,o)=>n+o.geometry.index.count/3,0),draws:3};
}
