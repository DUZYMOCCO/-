import {farRubble,START,FAR_X} from './rubble-far-procedural.js';
import {colossalRibs} from './rubble-colossal-remains.js';
import {GLTFLoader} from '../03_field/vendor/GLTFLoader.js';
import {heightAt,roadDistance,block,obstacles,isBlocked,rng,bounds} from '../03_field/world.js';

// Art study only. Playable host remains the original east road and tidal plain.
const east=478,z0=-312,step=.03370786516854,entry=357,passEnd=412;
const LIMIT=Object.freeze({chips:200,ribs:190,wreck:16,maxTriangles:48000,maxDraws:12});
export const routePosition=x=>({x,z:-315+(x-325)*step,heading:Math.atan2(1,-step)});
const lerp=(a,b,t)=>a+(b-a)*t;
function sm(a,b,x){const q=Math.max(0,Math.min(1,(x-a)/(b-a)));return q*q*(3-2*q)}
function channelDistance(x,z){return Math.abs(z-routePosition(x).z)}
// アサセ is an already selectable route pin reached from the existing east
// road end. Its 7m footprint stays free; the art never invents a shortcut.
export function rubbleApproachFree(x,z,r=0){
 const dx=6.,dz=12.,u=Math.max(0,Math.min(1,((x-414)*dx+(z+312)*dz)/(dx*dx+dz*dz)));
 return Math.hypot(x-420,z+300)>8+r && Math.hypot(x-(414+u*dx),z-(-312+u*dz))>4.6+r;
}

function bed(x,z){const y=heightAt(Math.min(east,x),z);let f=sm(east,560,x);
 const relief=-1.6+1.05*Math.cos((z+205)*.014+x*.023)+.61*Math.sin(z*.032-x*.019);
 return lerp(y,relief,f);
}
const steel=[0x71665b,0x979083,0x506167,0x7a817b,0x985f4a,0x777565,0x9c8a71,0x5e6463,0x566e70,0x65594d];
const stone=[0x8f897c,0xa69b83,0x817c70,0x797168,0x6f7775,0x98836d,0xa79d8c,0x6b6e67];
const wrecks=[
 ['CarVan',369,-322,1.44,2.6],['CarKeiTruck',382,-301,-.74,2.7],['CarSedan',407,-333,1.21,3.9],
 ['CarVan',432,-286,-1.1,3.1],['CarKeiTruck',469,-337,2.48,5.1],['CarSedan',508,-304,.74,5.4]
];
const stacks=[
 {x:393,z:-324.85,yaw:1.03,r:4.6,tiers:[
  ['CarVan',0,0,1.50,.91,1.65,.12,-.11,0x83746b],
  ['CarSedan',.2,1.02,1.76,.86,1.64,-.14,.17,0xc39981],
  ['CarKeiTruck',-.45,.39,2.26,.98,1.55,.11,.23,0xcbc8ad],
  ['CarSedan',.62,.23,1.79,.82,1.66,-.16,-.18,0x9bbab1],
 ]},
 {x:402,z:-298.7,yaw:-.68,r:4.2,tiers:[
  ['CarKeiTruck',0,0,1.91,.98,1.73,-.09,.18,0xbdb1a0],
  ['CarVan',-.51,-.13,1.34,.90,1.68,.20,-.15,0xabaea8],
  ['CarSedan',.42,-.34,.83,.98,1.51,-.11,.28,0xce957c],
 ]},
 {x:455,z:-326.5,yaw:2.28,r:5.5,tiers:[
  ['CarSedan',0,0,2.47,1.02,1.9,.14,.13,0xaebfb4],
  ['CarKeiTruck',-.47,.1,2.74,1.08,1.8,.13,.32,0xd0a485],
  ['CarVan',.59,1.05,1.92,1.0,2.1,.10,-.12,0x929d9b],
 ]},
];
const wreckNames=[...wrecks.map(v=>v[0]),...stacks.flatMap(s=>s.tiers.map(v=>v[0]))];
export const stackPlan=Object.freeze({heights:stacks.map(s=>s.tiers.length),wreckNames,maxWreckDraws:new Set(wreckNames).size,
 centers:stacks.map(s=>({x:s.x,z:s.z,r:s.r})),landmark:'古い巨獣の残骸'});
export function routeAudit(){
 const points=[];for(let x=entry;x<=passEnd;x+=1){
  const q=routePosition(x);
  points.push({...q,height:heightAt(q.x,q.z),blocked:isBlocked(q.x,q.z,2.75,{treads:true}),road:roadDistance(q.x,q.z)});
 }
 return {points,meters:Math.hypot(55,55*step),maxRoadDistance:Math.max(...points.map(q=>q.road)),closed:points.filter(q=>q.blocked)};
}
function seededLayout(){
 const rand=rng(42581389);
 const mix=(lo,hi)=>lo+(hi-lo)*rand();
 const pick=(list,i)=>list[i%list.length], chips=[], ribs=[], reefs=[];
 // Readable sliver along the tank crossing, no art on the playable road.
 const safe=(x,z,r)=>x<=east?(roadDistance(x,z)>7.1+r&&channelDistance(x,z)>8.1+r):channelDistance(x,z)>8+r;
 function little(x,z,r,h,d,kind,i){
   if(!safe(x,z,Math.max(r,d)*.70))return;
   const turn=.9+rand()*1.7+.36*Math.sin(z*.043+x*.02);
   (kind==='chip'?chips:ribs).push({x,z,r,h,d,yaw:turn,lean:mix(-.30,.29),bank:mix(-.45,.44),tint:pick(kind==='chip'?stone:steel,i)});
 }
 // Near foreshore: selected areas of salt grit, broken slabs and less dense rills, two flanks.
 for(let i=0;i<1300;i++){
  const s=i%2?1:-1,x=mix(351,478),z=routePosition(x).z+s*mix(8.9,116);
  const strip=Math.abs(z-routePosition(x).z);
  const drift=.59+.34*Math.sin(x*.225+z*.14)+.26*Math.sin(z*.081-x*.084);
  if(rand()>drift||chips.length>=LIMIT.chips)continue;
  const r=mix(.47,2.8)*(strip<15?.64:1);
  little(x,z,r,mix(.16,.65),r*mix(.56,1.16),'chip',i);
 }
 // Loose larger plates run along flow, not individual random confetti.
 for(let i=0;i<1180;i++){
  const x=mix(356,945),z=routePosition(x).z+mix(-321,301);
  if(rand()>.51+.33*Math.sin(x*.24+z*.09)||ribs.length>=LIMIT.ribs)continue;
  const far=sm(440,920,x);
  const r=mix(1.15,4.9)*(1+far*1.53);
  little(x,z,r,mix(.26,1.42)*(1+far),r*mix(.46,.93),'rib',i);
 }
 // Flow-lines of collapsed walls, crushed objects and plates. These are waves, not roadside markers.
 // Far forms are wider, less vertically tall by perspective, and drift left/right as a series.
 const bands=[
  [374,15,77,7.8,6.7],[388,-125,108,13,8.8],[408,33,205,15,13.2],[427,-249,207,21,12.1],
  [461,54,301,25,15.0],[506,-356,662,34,19.2],[550,-450,870,42,24.2],[635,-532,1088,43,30.7],
  [740,-610,1200,35,34.4],[868,-731,1462,43,38.5],[1012,-810,1640,56,42.2],[1160,-975,1940,71,50.0]
 ];
 for(let j=0;j<bands.length;j++){
  const [x0,za,length,w,h]=bands[j],n=Math.ceil(length/(j<4?13:j<8?24:47));
  for(let i=0;i<n;i++){
   const z=routePosition(x0).z+za+length*(i+.5)/n, edge=Math.sin(Math.PI*(i+.5)/n)**.39;
   const x=x0+Math.sin(z*.030+j*.63)*(5+j*2.05)+Math.sin(z*.073+j*1.03)*w*.31;
   const lean=1.2+.42*Math.sin(z*.18);
   const ww=w*mix(.57,1.08)*(.80+.27*edge),ll=length/n*mix(.61,1.04);
   if(!safe(x,z,ww*.57))continue;
   const hh=h*edge*mix(.36,1.0)*(.55+.45*Math.abs(Math.sin(j*.8+z*.07)));
   if(x<east&&Math.abs(z-routePosition(x).z)<12)continue;
   const tint=(i+j*3)%stone.length;
   reefs.push({x,z,w:ww,l:ll,h:hh,lean,tint,phase:rand(),stain:i%4});
  }
 }
 // Smaller heaps sit between the broad reef lines: staggered foot-high and higher shoulders.
 for(let i=0;i<46;i++){
   const x=mix(363,710),z=routePosition(x).z+(i%2===0?-1:1)*mix(14,112+sm(445,650,x)*136);
   const w=mix(3.4,18),l=mix(8.5,33),h=mix(.85,4.6)*(1+sm(456,700,x)*.74);
   if(safe(x,z,w*.75+l*.09))reefs.push({x,z,w,l,h,lean:mix(.57,1.1),tint:(i+2)%stone.length,phase:rand(),stain:i%4});
 }
 // Art-direct several near enough to show parallax at the ordinary pursuit height.
 const humps=[
  [388,-334,9,15,1.30],[402,-329,9,14,2.0],[401,-292,8,15,1.70],
  [425,-289,11,18,2.86],[441,-342,16,23,2.80],[446,-285,15,16,3.15],
  [459,-358,20,31,5.70],[473,-273,15,18,3.88],[498,-333,19,26,4.92],
  [515,-304,18,29,4.20],[554,-293,25,30,4.7],[584,-322,28,33,5.34],
  [684,-300,35,42,5.35],[727,-337,36,47,5.9]
 ];
 for(const [x,z,w,l,h] of humps)if(x>east||safe(x,z,w*.56)){
   reefs.push({x,z,w,l,h,lean:1.1,tint:(Math.round(x)+2)%stone.length,phase:rand(),stain:3});
 }
 return {chips,ribs,reefs};
}
function geom(T,pts,cols){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setAttribute('color',new T.Float32BufferAttribute(cols,3));g.computeVertexNormals();g.computeBoundingSphere();return g;
}
function ridgeGeometries(T,items){
 const grouped=[[],[]], pal=[[],[]];
 const c=new T.Color(),tmp=new T.Color();
 function face(p,cs,t,...v){
  for(let i=1;i<v.length-1;i++){
   p.push(...v[0],...v[i],...v[i+1]);
   for(let j=0;j<3;j++)cs.push(t.r,t.g,t.b);
  }
 }
 for(const a of items){
  const b=a.x<east?0:1;
  const p=grouped[b],cs=pal[b],{x,z,w,l,h,phase}=a;
  function vert(u,f){const z0=z+(u-.5)*l;
   const x0=x+Math.sin(u*4.2+phase*5)*w*.15, cur=h*(.38+.62*Math.sin(u*Math.PI)**.73)*( .87+.13*Math.cos(u*16+phase*4));
   let H=[0,.31,1,.58,0][f]*cur;
   const X=x0+w*[-.68,-.39,.1,.39,.78][f], Z=z0+[0,.20,-.22,.05,0][f]*l*(.85+.19*Math.cos(phase*17));
   if(X<east&&!rubbleApproachFree(X,Z))H*=.026;
   // Keep the debris as a soft bank around the stack, but no crest can
   // obscure or cut through the stacked shells at the three curated feet.
   for(const scene of stacks)H*=sm(scene.r*.85,scene.r*2.95,Math.hypot(X-scene.x,Z-scene.z));
   return [X,bed(X,Z)-.26+H,Z];
  }
  for(let i=0;i<4;i++)for(let f=0;f<4;f++){
   const u=i/4,v=(i+1)/4,first=vert(u,f),second=vert(v,f),third=vert(v,f+1),fourth=vert(u,f+1);
   c.setHex(stone[a.tint]).lerp(tmp.setHex(steel[(a.tint+i+f)%steel.length]),(i+f)%3===0?.48:.16);
   c.multiplyScalar((f===1?.78:f===2?1.11:.86)+(i%2)*.07);
   face(p,cs,c,first,second,third);
   c.multiplyScalar(1+((i%3)-1)*.08);
   face(p,cs,c,first,third,fourth);
   // Broken sheet edges on the crests. A narrower mineral edge catching the light.
   if(f===2&&((i+a.stain)%3!==0)){
    const t0=lerp(.20,.66,phase),a0=first.map((n,j)=>lerp(n,fourth[j],t0)+(j===1?.045:0)),a1=second.map((n,j)=>lerp(n,third[j],t0)+(j===1?.06:0));
    const b0=a0.map((n,j)=>lerp(n,fourth[j],.063)),b1=a1.map((n,j)=>lerp(n,third[j],.063));
    c.lerp(tmp.setHex(a.stain%2===0?0xc2aa8f:0xabbeb7),.34);
    face(p,cs,c,a0,a1,b1,b0);
   }
  }
 }
 // Broad salt-cement crust: patchwork beds, not a new road nor free-standing cliff walls.
 const rr=rng(207233);
 for(let i=0;i<800;i++){
  const x=365+rr()*145,z=routePosition(x).z+(i%2?-1:1)*(9.8+rr()*83);
  const rim=Math.abs(z-routePosition(x).z);
  const w=1.65+rr()*3.4,l=1.9+rr()*4.3;
  if(roadDistance(x,z)<7.4+w*.62||rim<7.7+l*.79||rr()>.50+.36*Math.cos(x*.054+z*.087))continue;
  const yaw=.18+rr()*.6,q=.1+rr()*.28;
  const verts=[[-.6,-.48],[-.30,-.58],[.41,-.36],[.57,.1],[.23,.49],[-.42,.4]].map(([a,b],k)=>{
   const x0=x+a*w+b*l*yaw,z0=z+b*l-a*w*yaw;
   return [x0,bed(x0,z0)+.066+q*(.3+rr()*.7),z0];
  });
  c.setHex(stone[i%stone.length]).lerp(tmp.setHex(i%3?0xbcc8bf:0xc4ad92),.23+.31*rr());
  const off=x>east?1:0;
  face(grouped[off],pal[off],c,...verts.reverse());
  if(i%4===0){
   const a=verts[1],b=verts[2],aa=[a[0],a[1]-.17,a[2]],bb=[b[0],b[1]-.18,b[2]];
   c.multiplyScalar(.46);face(grouped[off],pal[off],c,a,b,bb,aa);
  }
 }
 // A few vertical remnants confirm the terrain is made of old structures, not just stone.
 for(const [x,z,width,h] of [[468,-342,9,4],[510,-272,14,6],[549,-366,13,8],[610,-250,18,10],[633,-398,22,11],[712,-315,19,13]]){
  const p=grouped[x>east?1:0],cs=pal[x>east?1:0], base=bed(x,z);
  const c2=new T.Color(),d=width*.25;
  for(let j=0;j<3;j++){
   const a=j/2-.5, Z=z+width*a, X=x+width*a*.59;
   const Y=base+h*(.75+.24*Math.cos(a*8.+x*.04));
   const grade=bed(X,Z);
   c2.setHex(j%2?0x8a7565:0x675d53);
   face(p,cs,c2,[X-d*.15,grade,Z-d*.12],[X+d*.17,grade,Z+d*.11],[X+d*.13,Y,Z+d*.17],[X-d*.18,Y+.4,Z-d*.04]);
   c2.multiplyScalar(.67);
   face(p,cs,c2,[X+d*.17,grade,Z+d*.11],[X+d*.36,grade,Z-d*.01],[X+d*.31,Y+.18,Z],[X+d*.13,Y,Z+d*.17]);
   if(j<2){
    c2.setHex(0x616a65);
    const u=[X,Y*.81+grade*.19,Z],v=[X+width*.295+(j===0?-.46:0),Y*.83+grade*.17+(j===0?.55:-.9),Z+width*.49];
    face(p,cs,c2,u,v,[v[0]+.14,v[1]-.35,v[2]],[u[0]+.13,u[1]-.4,u[2]]);
   }
  }
 }
 return grouped.map((p,i)=>geom(T,p,pal[i]));
}
function chipGeometry(T,metal){
 const p=[],pal=[],base=new T.Color();const c=[];
 const tops=metal?[
 [-.58,.46,-.26],[-.36,.54,-.52],[.33,.45,-.66],[.60,.30,-.15],[.41,.18,.57],[-.22,.33,.47],[-.54,.29,.26]
 ]:[
 [-.57,.17,-.32],[-.38,.39,-.55],[.45,.36,-.39],[.57,.28,.21],[.21,.34,.46],[-.33,.22,.53],[-.60,.18,.06]
 ];
 const bottom=tops.map(([x,y,z])=>[x*1.035,.00,z*1.043]);
 const peak=metal?[-.16,.57,-.08]:[.035,.49,-.04];
 const add=(v,t)=>{base.setHex(t);for(const q of v){p.push(...q);pal.push(base.r,base.g,base.b)}};
 for(let i=0;i<tops.length;i++){
  const j=(i+1)%tops.length;
  add([peak,tops[j],tops[i]],i%4===1?0x9c8f79:i%3===0?0xc2b6a6:0xd2c8b6);
  add([bottom[i],tops[i],tops[j],bottom[i],tops[j],bottom[j]],i%3===0?0x735044:0x747669);
  if(metal&&i%2===0){
   const a=tops[i],b=tops[j],u=a.map((x,k)=>lerp(x,peak[k],.067)+(k===1?.013:0)),v=b.map((x,k)=>lerp(x,peak[k],.067)+(k===1?.013:0));
   add([a,v,u,a,b,v],0xc7b9a3);
  }
 }
 return geom(T,p,pal);
}
function farFloor(T,procedural=false){
 const p=[],pal=[],c=new T.Color(),xS=procedural?FAR_X:[478,489,510,541,581,644,722,834,957,1110,1295,1530]; const rust=new T.Color(0x97745b),slate=new T.Color(0x676761),crust=new T.Color(0xc4ae8a),tmp=new T.Color();
 const zS=[];for(let z=-1234;z<=778;z+=21)zS.push(z);
 function shade(x,z){let a=.14+.25*Math.sin(z*.021+x*.012)**2+.18*Math.sin(z*.123-x*.082)**2;
  const lane=1-sm(4.8,14.1,channelDistance(x,z));
  return c.setHex(0x625d55).lerp(new T.Color(0xa4a391),a).lerp(new T.Color(0xc6ad86),lane*.20*(1-sm(482,537,x)));
 }
 for(let j=1;j<zS.length;j++)for(let i=1;i<xS.length;i++){
  const a=[xS[i-1],zS[j-1]],b=[xS[i-1],zS[j]],e=[xS[i],zS[j-1]],f=[xS[i],zS[j]];
  for(const [x,z] of [a,b,e,b,f,e]){
      const s=shade(x,z),far=procedural?farRubble(x,z):null;
   if(far?.fade)s.lerp(tmp.copy(slate).lerp(rust,far.oxidation).lerp(crust,far.salt*.39),far.fade*.78);
   p.push(x,bed(x,z)-.07+(far?.height??0),z);pal.push(s.r,s.g,s.b);
  }
 }
 return geom(T,p,pal);
}
function loadRubbleRaster(T){
 const tex=new T.TextureLoader().load(new URL('./rubble-sea-bed.webp',import.meta.url).href);
 tex.colorSpace=T.SRGBColorSpace;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.minFilter=T.LinearMipmapLinearFilter;
 tex.magFilter=T.LinearFilter;tex.anisotropy=4;
 return tex;
}
// Weakly correlated salt-stained shards. Keep world scale under mip filtering,
// not a screen-noise layer. Sample the same atlas at unrelated angle / scale to
// avoid a checkerboard of recognizable cells.
const rasterGLSL=`
uniform sampler2D rubbleRaster;
vec3 rubbleAtlas(vec2 p,float dist,float compact){
 vec2 v=mat2(.823,.568,-.568,.823)*p;
 vec3 a=texture2D(rubbleRaster,(p+vec2(23.6,-105.1))*(.104+compact*.033)).rgb;
 vec3 b=texture2D(rubbleRaster,(v+vec2(71.2,42.2))*.056).rgb;
 vec3 c=texture2D(rubbleRaster,(p+vec2(-54.9,143.1))*.011).rgb;
 float f=smoothstep(.08,.7,.18+.22*sin(p.x*.075+p.y*.051)+.17*sin(p.y*.063-p.x*.044)+.19*sin(p.y*.193+p.x*.053));
 vec3 k=mix(a,b,mix(.23,.78,f));k=mix(k,c,smoothstep(54.,289.,dist)*.56);
 // Macro palette: corroded plate in the hollows, cooler salt-grit on the ridges.
 float m=.5+.28*cos(p.y*.042+p.x*.038)+.16*sin(p.y*.096-p.x*.024);
 vec3 tint=mix(vec3(1.09,.94,.77),vec3(.78,.95,1.07),m);
 return k*tint;
}
`;
function setBedMaterial(scene,tex,view){
 const probe=scene.children.find(n=>n.material?.isShaderMaterial&&n.geometry?.getAttribute('zone')&&n.material.fragmentShader?.includes('varying vec4 mask;'));
 if(!probe) throw new Error('rubble sea: stock terrain material not found');
 const m=probe.material, original=m.fragmentShader, origU=m.uniforms.rubbleRaster,origView=m.uniforms.rubbleOpen;
 if(!original.includes('vec3 c=soil*illumination(n)*occ;'))throw new Error('rubble sea: stock terrain changed');
 m.uniforms.rubbleRaster={value:tex};m.uniforms.rubbleOpen=view;
 m.fragmentShader=original.replace('varying vec4 mask;',rasterGLSL+'uniform float rubbleOpen; varying vec4 mask;')
 .replace('vec3 c=soil*illumination(n)*occ;',`
   if(rubbleOpen>.001&&thermal<.5&&uv.x>348.&&abs(uv.y+312.)<234.){
      float shoreR=1.-smoothstep(202.,234.,abs(uv.y+312.));
      float enter=smoothstep(348.,378.,uv.x+(cut.r-.5)*5.1 )*shoreR*rubbleOpen;
      float lane=abs(uv.y-(-315.+(uv.x-325.)*.03370786));
      float compact=(1.-smoothstep(2.0,6.7,lane))*(.67+.33*mid.r);
      vec3 b=rubbleAtlas(uv,dist,compact);
      // Raised rubble and individual faces are carried in the atlas, not a
      // smooth grey overlay. Color joins the actual original terrain lights.
      b*=1.32+.45*cut.r+.25*grit.g;
      vec3 mixBed=mix(b,b*vec3(1.14,1.07,.90)+.009,compact*.66);
      soil=mix(soil,mixBed,enter*(.99-.15*compact));
      pool*=1.-enter*(.97-.05*compact);
      // Small existing texture gradient under directed light. No new light or path.
      n=normalize(mix(n,normalize(N+vec3((grit.r-.5)*.61,(grit.g-.5)*.11,(cut.r-.5)*.27)),enter*.58));
   }
   vec3 c=soil*illumination(n)*occ;
 `);
 m.needsUpdate=true;
 return ()=>{m.fragmentShader=original;if(origU)m.uniforms.rubbleRaster=origU;else delete m.uniforms.rubbleRaster;if(origView)m.uniforms.rubbleOpen=origView;else delete m.uniforms.rubbleOpen;m.needsUpdate=true;};
}

function metalFinish(T,roughness=.85){
 const mat=new T.MeshStandardMaterial({color:0xffffff,metalness:.12,roughness,vertexColors:true,flatShading:true,side:T.DoubleSide});
 mat.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRubbleWorld;')
    .replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      vec4 rubP=vec4(transformed,1.);
      #ifdef USE_INSTANCING
       rubP=instanceMatrix*rubP;
      #endif
      vRubbleWorld=(modelMatrix*rubP).xyz;
    `);
  s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 vRubbleWorld;
    float rubH(vec2 q){return fract(sin(dot(q,vec2(35.2134,194.197)))*45321.93);}
    float rubN(vec2 q){vec2 f=fract(q);vec2 i=floor(q);f=f*f*(3.-2.*f);return mix(mix(rubH(i),rubH(i+vec2(1.,0.)),f.x),mix(rubH(i+vec2(0.,1.)),rubH(i+1.),f.x),f.y);}
   `).replace('#include <color_fragment>',`#include <color_fragment>
        vec2 rubUv=vRubbleWorld.xz+.31*vRubbleWorld.y;
        float rubA=rubN(rubUv*.65)*.70+rubN(rubUv*2.05)*.30;
        float nearR=1.-smoothstep(38.,250.,length(cameraPosition-vRubbleWorld));
        float stain=smoothstep(.4,.69,rubA);
        diffuseColor.rgb*=mix(vec3(.72,.83,.89),vec3(1.05,.98,.85),stain);
        diffuseColor.rgb*=mix(1.,.69+.47*rubA,nearR);
   `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor*=.55+rubA*.55;');
 };
 mat.customProgramCacheKey=()=> 'rubble-matte-wear-v1';
 return mat;
}

// Existing 3D route only; no destination or persistence. Smooth ramp applies
// only along the east entrance, never the other branch out of シオ.
export function eastEntranceWeight(x,z){
 if(!Number.isFinite(x)||!Number.isFinite(z))return 0;
 const cross=Math.abs(z-routePosition(x).z);
 return sm(294.,323.,x)*(1-sm(49.,78.,cross));
}
export function installRubbleSea(h,{loadWrecks=true,regional=false,proceduralFar=regional}={}){
 const {THREE:T,scene}=h;
 const rr=seededLayout();
 const root=new T.Group();root.name='瓦礫の海｜東岸 試作';scene.add(root);
 // The source ring is a decorative mesh, not the grid or collider. Lower only the eastern horizon.
 const ring=scene.getObjectByName('外輪山と卓状地');
 const originalRing=ring?.geometry??null;
 const ringMaterial=ring?.material??null;
 const view={value:regional?0:1};
 let studyRing=null,studyRimMaterial=null,changedRimVerts=0;
 if(originalRing){
  studyRing=originalRing.clone();
  const p=studyRing.attributes.position, drop=new Float32Array(p.count);
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   const band=sm(east,513,x)*(1-sm(440,735,Math.abs(z+302)))*sm(7,17,y);
   if(band>.0001){
    const low=lerp(y,-2.4+y*.025,band*.9995);
    drop[i]=low-y;p.setY(i,low);changedRimVerts++;
   }
  }
  p.needsUpdate=true;studyRing.computeVertexNormals();
  if(regional&&ringMaterial?.isShaderMaterial){
   // GPU interpolates just the visual rim. Original mesh bounds stay valid;
   // no physical height grid, collision, shadow atlas, camera or sun edits.
   const flatNormals=studyRing.attributes.normal.clone();
   studyRing.setAttribute('position',originalRing.attributes.position);
   studyRing.setAttribute('normal',originalRing.attributes.normal);
   studyRing.setAttribute('rubbleDrop',new T.BufferAttribute(drop,1));
   studyRing.setAttribute('rubbleFlatNormal',flatNormals);
   const v=ringMaterial.vertexShader;
   const a='wp=(modelMatrix*vec4(position,1.)).xyz;', b='N=normalize(mat3(modelMatrix)*normal);';
   if(!v.includes(a)||!v.includes(b))throw new Error('rubble sea: stock rim material changed');
   studyRimMaterial=ringMaterial.clone();
   studyRimMaterial.uniforms={...ringMaterial.uniforms,rubbleOpen:view};
   studyRimMaterial.vertexShader='uniform float rubbleOpen; attribute float rubbleDrop; attribute vec3 rubbleFlatNormal;\n'+v
    .replace(a,'wp=(modelMatrix*vec4(position+vec3(0.,rubbleDrop*rubbleOpen,0.),1.)).xyz;')
    .replace(b,'N=normalize(mat3(modelMatrix)*mix(normal,rubbleFlatNormal,rubbleOpen));');
  }else{
   studyRing.computeBoundingSphere();ring.geometry=studyRing;
  }
 }

 const mats=[metalFinish(T,.93),metalFinish(T,.75),metalFinish(T,.88)];
 const tex=loadWrecks?loadRubbleRaster(T):null;
 const restoreBed=tex?setBedMaterial(scene,tex,view):null;
 if(tex)for(const index of [0,2]){
   const m=mats[index], old=m.onBeforeCompile;
   m.onBeforeCompile=a=>{
    old(a);
    a.uniforms.rubbleRaster={value:tex};
    a.fragmentShader=a.fragmentShader.replace('varying vec3 vRubbleWorld;',rasterGLSL+'varying vec3 vRubbleWorld;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 farR=rubbleAtlas(vRubbleWorld.xz,length(cameraPosition-vRubbleWorld),0.);
        diffuseColor.rgb*=mix(vec3(.85),farR*3.1,.78);
      `);
   };
   m.customProgramCacheKey=()=> 'rubble-painted-tex-far-near-v4';
 }

 const geo=[], bStats=[], cols=new T.Color(), ready={count:0,error:null};
 let active=true;
 const tri=g=>(g.index?.count??g.attributes.position.count)/3;
 const put=(g,m,name)=>{const o=new T.Mesh(g,m);o.name=name;root.add(o);geo.push(g);bStats.push([name,tri(g)]);return o};
 const structures=ridgeGeometries(T,proceduralFar?rr.reefs.filter(item=>item.x<START):rr.reefs);
 put(structures[0],mats[2],'砂と鋼の手前のうねり');
 put(structures[1],mats[2],'沖の崩れた防波堤');
 put(farFloor(T,proceduralFar),mats[0],'既存地形の東端をつなぐ遠景のみ');
 const fossilPaint=new T.MeshStandardMaterial({color:0xfffdee,vertexColors:true,side:T.DoubleSide,roughness:.95,metalness:.015,flatShading:false});
 // Dry, mineralized patches (not the rusty metal projection used for car wrecks).
 fossilPaint.onBeforeCompile=sh=>{
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 fossilP;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nfossilP=position-vec3(581.,0.,-306.);');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
   varying vec3 fossilP;
   float fh(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
   float fsn(vec3 p){vec3 i=floor(p),q=fract(p);q=q*q*(3.-2.*q);
    return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),q.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),q.x),q.y),mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),q.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1)),q.x),q.y),q.z);}
   `).replace('#include <color_fragment>',`#include <color_fragment>
   vec3 fp=fossilP;float coarse=fsn(fp*.23), flakes=fsn(fp*1.65);
   float pockets=smoothstep(.56,.82,.73*coarse+.27*flakes);
   float shale=fp.y*.38+fp.z*.13+coarse*2.9;float aa=min(.49,.5*fwidth(shale));
   float vein=(1.-smoothstep(.018,.07+aa,abs(fract(shale)-.5)))*smoothstep(.43,.72,coarse)*(1.-smoothstep(.12,.5,aa));
   diffuseColor.rgb*=mix(vec3(1.02,1.025,1.02),vec3(.63,.62,.55),pockets);
   diffuseColor.rgb*=mix(1.,.74,vein)*(.965+.07*flakes);
  `);
 };fossilPaint.customProgramCacheKey=()=> 'rubble-leviathan-mineral-v6';
mats.push(fossilPaint);
 const ancient=put(colossalRibs(T,bed),fossilPaint,stackPlan.landmark);
 const boneBox=ancient.geometry.boundingBox;


 const d=new T.Object3D();
 function instance(list,isMetal){
  const g=chipGeometry(T,isMetal),o=new T.InstancedMesh(g,mats[isMetal?1:0],list.length);
  for(let i=0;i<list.length;i++){
   const a=list[i];d.position.set(a.x,bed(a.x,a.z)-(rubbleApproachFree(a.x,a.z,a.r*.4)?.025:Math.max(.8,a.h)),a.z);d.rotation.set(a.lean,a.yaw,a.bank,'YXZ');d.scale.set(a.r,a.h,a.d);d.updateMatrix();
   o.setMatrixAt(i,d.matrix);o.setColorAt(i,cols.setHex(a.tint));
  }
  o.name=isMetal?'破断面のある鋼板':'乾いた塩とコンクリート片';o.computeBoundingSphere();root.add(o);geo.push(g);bStats.push([o.name,tri(g)*list.length]);
 }
 instance(rr.chips,false);instance(rr.ribs,true);
 const rocks=rr.reefs.filter(a=>a.x<=east-10&&a.h>2.9&&a.x>361&&Math.abs(a.z-z0)<105);
 const limits=[];
 for(const a of rocks.slice(0,28)){
  const radius=Math.min(a.w*.38,a.l*.47);
  if((!regional||eastEntranceWeight(a.x,a.z)>.7)&&rubbleApproachFree(a.x,a.z,radius)&&roadDistance(a.x,a.z)>radius+10)limits.push(block(a.x,a.z,radius,a.h*.47,'rubble-sea-reef'));
 }
 for(const [kind,x,z,yaw,count] of wrecks)if(x<east&&(!regional||eastEntranceWeight(x,z)>.7)&&rubbleApproachFree(x,z,Math.min(3.2,count*.51))&&roadDistance(x,z)>7)limits.push(block(x,z,Math.min(3.2,count*.51),Math.min(2.4,count*.49),'rubble-sea-wreck'));
 for(const a of stacks){
   if(a.x<east&&rubbleApproachFree(a.x,a.z,a.r)&&roadDistance(a.x,a.z)>a.r+6)
      limits.push(block(a.x,a.z,a.r,6.3,'rubble-sea-stacked-wreck'));
 }
 const l=new GLTFLoader();
 const stacksQA=[];
 const glb=!loadWrecks?Promise.resolve():l.loadAsync(new URL('../03_field/assets/wrecks.glb',import.meta.url).href).then(({scene:model})=>{
  if(!active)return;
  const sources=new Map();model.traverse(n=>{if(n.isMesh&&wreckNames.includes(n.name))sources.set(n.name,n)});
  const variants=new Map();
  const box=new T.Box3(),tint=new T.Color(),tmpColor=new T.Color();
  const areas=new Map([...sources.keys()].map(n=>[n,[]]));
  function scar(name,mesh){
    const geom=mesh.geometry.clone(),p=geom.attributes.position;
    const bias=name==='CarVan'?.67:name==='CarKeiTruck'?-.82:.45;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const buckle=sm(.24,1.55,y)*sm(.58,2.18,z*bias+.96);
      p.setXYZ(i,x+.14*y*Math.sin(z*1.9+bias)-.18*buckle*Math.sign(x),y-(.48+.08*Math.sin(z*4.61))*buckle,z+.063*Math.sin(z*2+bias)*y);
    }
    geom.computeVertexNormals();geom.computeBoundingBox();geom.computeBoundingSphere();geo.push(geom);
    variants.set(name,geom);return geom;
  }
  for(const [name,x,z,yaw,s] of wrecks){
   if(!areas.has(name)) continue;
   d.position.set(x,bed(x,z)-.20,z);d.rotation.set(.18*Math.sin(x),yaw,.23*Math.cos(z),'YXZ');
   d.scale.set(1.05*s,.52*s,.98*s);d.updateMatrix();
   areas.get(name).push({m:d.matrix.clone(),t:0xd7c6af});
  }
  for(const stack of stacks){
   let lastTop=null;
   const heights=[];
   for(const [name,dx,dz,yaw,sy,sx,tilt,bank,paint] of stack.tiers){
    const m=sources.get(name);
    if(!m)continue;
    const g=variants.get(name)??scar(name,m);
    const x=stack.x+dx,z=stack.z+dz;
    d.position.set(x,0,z);d.scale.set(sx,sy*.72,sx*.97);
    d.rotation.set(tilt,yaw,bank,'YXZ');d.updateMatrix();
    box.copy(g.boundingBox).applyMatrix4(d.matrix);
    // Crushed shells nest by a small amount, not hover above their support.
    const embed=lastTop==null?.23:1.07;
    const base=lastTop??bed(stack.x,stack.z);
    d.position.y=base-box.min.y-embed;d.updateMatrix();
    lastTop=box.max.y+d.position.y;
    heights.push([+(base-embed).toFixed(3),+lastTop.toFixed(3)]);
    areas.get(name).push({m:d.matrix.clone(),t:paint});
   }
   stacksQA.push(heights);
  }
  for(const [name,list] of areas){
   if(!list.length)continue;
   const source=sources.get(name),g=variants.get(name)??scar(name,source),mat=source.material.clone();
   mat.roughness=Math.min(.89,(mat.roughness??.83)+.08);mats.push(mat);
   const o=new T.InstancedMesh(g,mat,list.length);
   for(let i=0;i<list.length;i++){
    o.setMatrixAt(i,list[i].m);
    o.setColorAt(i,tint.setHex(list[i].t).lerp(tmpColor.setHex(0xf1e9de),.26));
   }
   o.name='古い廃車・集積｜'+name;o.computeBoundingSphere();root.add(o);ready.count+=list.length;
   bStats.push([o.name,tri(g)*list.length]);
  }
 }).catch(e=>{ready.error=String(e)});
 let live=false;
 function update(state){
  if(!regional)return;
  const f=eastEntranceWeight(state.x,state.z);
  view.value=f;
  root.visible=f>.001;
  const enable=f>.001;
  if(enable!==live&&studyRimMaterial){
   ring.geometry=enable?studyRing:originalRing;
   ring.material=enable?studyRimMaterial:ringMaterial;
  }
  live=enable;
 }
 if(regional)update(h.state??{});
 function stats(){
  return {expectedRoad:routeAudit(),drawCap:LIMIT.maxDraws,triCap:LIMIT.maxTriangles,potentialAddedDraws:bStats.length,potentialAddedTriangles:bStats.reduce((s,[,v])=>s+v,0),
   visualBlend:view.value,regionalVisible:root.visible,changedRimVerts,loadedWrecks:ready.count,plannedWrecks:wreckNames.length,plannedWreckDraws:stackPlan.maxWreckDraws,stacksQA,landmark:{bounds:[boneBox.min.toArray(),boneBox.max.toArray()],draws:1},loadProblem:ready.error,layout:{chips:rr.chips.length,ribs:rr.ribs.length,reefs:rr.reefs.length,colliders:limits.length}};
 }
 return {root,stats,glb,update,dispose(){active=false;root.removeFromParent();restoreBed?.();tex?.dispose();if(studyRing){ring.geometry=originalRing;ring.material=ringMaterial;studyRimMaterial?.dispose();studyRing.dispose()}for(const g of geo)g.dispose();for(const m of mats)m.dispose();for(const o of limits){const i=obstacles.indexOf(o);if(i>=0)obstacles.splice(i,1)}}};
}
export const BUDGET=LIMIT;
export function auditLayout(){
 const r=seededLayout();
 return {...routeAudit(),chips:r.chips.length,ribs:r.ribs.length,reefs:r.reefs.length,drawsWithoutClip:6+stackPlan.maxWreckDraws};
}


