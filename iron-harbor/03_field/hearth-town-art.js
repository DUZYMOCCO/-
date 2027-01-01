import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {annexStage,ROOMS} from './hearth-town-routes.js';
import {occupants} from './hearth-citizen-roster.js';
import {makeCitizenGroup} from './hearth-citizen-art.js';
import {makeHearthGarage} from './hearth-garage-stage.js';
import {garageSurface} from './hearth-garage-material.js';
import {makeHearthJunction} from './hearth-junction-art.js';
import {makeHearthHabitation} from './hearth-habitation.js';
import {makeSpring} from './hearth-lake-spring.js';
import {makeHearthLakeDressing} from './hearth-lake-dressing.js';
import {makeHearthUtilityDressing} from './hearth-utility-dressing.js';
import {makeGuildWantedBill} from './guild-wanted-bill.js';
import {thresholds,nearestThreshold,thresholdArrival} from './hearth-thresholds.js';
import {DOCKS} from './hearth-lake-drive.js';
import {makeStreetLife} from './hearth-town-street-life.js';
import {makeGarageErrand,GARAGE_ERRAND_OWNER} from './hearth-town-neighbor.js';
const masonry=[0x686052,0x4a4842,0x6a6657,0x56534b,0x777062,0x5e574c],stone=0x6b6355,iron=0x373c3c,wood=0x805c3e,aged=0x486b68,brass=0xb29059,black=0x252b2e;
const walls={garage:[10,17,4.4],guild:[10,17,4.4],homes:[6.5,13,3.3],annex:[5.6,13,2.3],power:[6.4,12,3.1],core:[6,12,3],lake:[10,16,3],crossing:[5,12,3],ramp:[6,14,4]};
// Numeric clearances for Ren's existing third-person view. The heights and spans
// below mirror the terrain already built in this file and in hearth-garage-stage.js;
// no new geometry or coordinates are introduced.
const clampN=(n,a,b)=>Math.max(a,Math.min(b,n));
export const TOWN_CLEARANCE=Object.freeze({
 // hearth-garage-stage.js: floor(0x806e57,0,4.742,-14.74,18.45,3.76) -> top 4.76.
 // Back window face at z=-16.605; mezzanine edge/rail at z=-12.87 (floor ends -12.86).
 guild:Object.freeze({floorTop:4.76,floorX:[-9.225,9.225],floorZ:[-16.62,-12.86],wallFaceZ:-16.605,railZ:-12.87,cameraX:[-9.005,9.005],cameraZ:[-16.385,-13.08]}),
 // shell() floor: center -.28, height .55 -> top -.005.
 shellFloorTop:-.005,
 // freight(): 12 planks, z=-13+j*1.95, center y=(12-j)*.16, h=.20, d=1.98, rx=.08.
 rampDeck:Object.freeze({firstZ:-13,stepZ:1.95,count:12,rise:.16,plankHeight:.20,plankDepth:1.98,tilt:.08}),
 // lake(): planks at y=.08, h=.15 (top .155), width 2.25, z centers 13-j*.48 (j=0..38).
 lake:Object.freeze({floorTop:.155,halfWidth:1.125,floorZ:[-5.47,13.23],cameraX:[-1.005,1.005],cameraZ:[-5.35,13.11]})
});
// Top of the real freight ramp plank at z, or null when z is off the deck.
export function rampDeckTop(z){
 const {firstZ,stepZ,count,rise,plankHeight,plankDepth,tilt}=TOWN_CLEARANCE.rampDeck;
 const c=Math.cos(tilt),s=Math.sin(tilt),halfH=plankHeight/2,halfD=plankDepth/2;
 let top=null;
 for(let j=0;j<count;j++){
  const zc=firstZ+j*stepZ,yc=(count-j)*rise;
  const lz=((z-zc)-halfH*s)/c;
  if(Math.abs(lz)<=halfD+1e-9){const y=yc+halfH*c-lz*s;top=top===null?y:Math.max(top,y);}
 }
 return top;
}
export function rampFootHeight(z){
 const deck=rampDeckTop(z);
 return deck===null?TOWN_CLEARANCE.shellFloorTop:deck;
}
// Feet sit on the actual top surface of each described room's existing terrain.
// Every other room (including Roka's tenement) keeps the prior zero floor.
export function townFootHeight(id,x,z,poseY=0){
 if(id==='guild')return TOWN_CLEARANCE.guild.floorTop;
 if(id==='ramp')return rampFootHeight(z);
 if(id==='lake')return TOWN_CLEARANCE.lake.floorTop;
 return 0;
}
// Existing Ren follow framing, with the boom kept over the real floor and in front
// of the existing walls in the guild and on the lake pier.
export function townFollowCamera(id,pose,aspect,clamp){
 const sin=Math.sin(pose.yaw),cos=Math.cos(pose.yaw),d=aspect<.8?2.25:1.95,floor=townFootHeight(id,pose.x,pose.z,pose.y);
 const rawX=pose.x+sin*d,rawZ=pose.z+cos*d;
 const [bx,bz]=clamp(rawX,rawZ);
 let cx=bx+clampN(rawX-bx,-.34,.34);
 let cz=bz+clampN(rawZ-bz,-.9,.9);
 let cy=floor+1.87+pose.pitch*.42;
 const clear=TOWN_CLEARANCE[id];
 if(clear?.cameraX)cx=clampN(cx,clear.cameraX[0],clear.cameraX[1]);
 if(clear?.cameraZ)cz=clampN(cz,clear.cameraZ[0],clear.cameraZ[1]);
 if(id==='ramp')cy=Math.max(cy,rampFootHeight(cz)+.55);
 else if(id==='guild')cy=Math.max(cy,TOWN_CLEARANCE.guild.floorTop+1.0);
 else if(id==='lake')cy=Math.max(cy,TOWN_CLEARANCE.lake.floorTop+.9);
 return {x:cx,y:cy,z:cz,lookX:pose.x-sin*.56,lookY:floor+1.05+pose.pitch*.8,lookZ:pose.z-cos*.56};
}
// Adapted from Tokorozawa Drive's facade-interior technique: the existing
// batched window faces shade a closed room box, never a second scene or pass.
function applyTenementDepth(material,geometry,panes){
 const a=geometry.attributes,pos=a.position,n=a.normal;
 const uv=new Float32Array(pos.count*3);
 for(const {first,end,px,py,style} of panes)for(let i=first;i<end;i++){
   if(n.getZ(i)<.99)continue;
   uv.set([.5+(pos.getX(i)-px)/1.09,.5+(pos.getY(i)-py)/.82,style],i*3);
 }
 geometry.setAttribute('roomPane',new T.BufferAttribute(uv,3));
 const clock={value:0};
 material.customProgramCacheKey=()=> 'hearth-tenement-pane-v2';
 material.userData.tenementClock=clock;
 material.onBeforeCompile=shader=>{
  shader.uniforms.uTenementClock=clock;
  shader.vertexShader=shader.vertexShader
    .replace('#include <common>',`#include <common>
      attribute vec3 roomPane;
      varying vec3 vRoomPane;
      varying vec3 vPaneWorld;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      vRoomPane=roomPane;
      vPaneWorld=(modelMatrix*vec4(transformed,1.0)).xyz;`);
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>',`#include <common>
      varying vec3 vRoomPane;
      varying vec3 vPaneWorld;
      uniform float uTenementClock;
      float roomRect(vec2 p,vec2 lo,vec2 hi,float aa){
        vec2 f=smoothstep(lo-aa,lo+aa,p)*(1.0-smoothstep(hi-aa,hi+aa,p));
        return f.x*f.y;
      }`)
    .replace('#include <color_fragment>',`#include <color_fragment>
      float aa=clamp(max(length(dFdx(vPaneWorld)),length(dFdy(vPaneWorld)))*1.2,.012,.14);
      if(vRoomPane.z>.5){
        vec2 p=vRoomPane.xy;
        vec3 eye=cameraPosition-vPaneWorld;
        vec2 ray=clamp(-eye.xy/max(eye.z,.15),vec2(-6.),vec2(6.))*vec2(.76,1.0);
        float tx=((ray.x>=0.?1.:0.)-p.x)/(ray.x>=0.?max(ray.x,.001):min(ray.x,-.001));
        float ty=((ray.y>=0.?1.:0.)-p.y)/(ray.y>=0.?max(ray.y,.001):min(ray.y,-.001));
        float dep=max(0.,min(.79,min(tx,ty)));
        vec2 back=clamp(p+ray*dep,0.,1.);
        float isBack=smoothstep(.68,.79,dep);
        float roomId=floor(vRoomPane.z+.5);
        float kind=mod(roomId,4.);
        float shelf=roomRect(back,vec2(.12,.20),vec2(.88,.26),aa);
        float vessel=roomRect(back,vec2(.23+kind*.09,.26),vec2(.32+kind*.09,.46),aa);
        float hanging=roomRect(back,vec2(.58,.51),vec2(.79,.79),aa)*step(1.5,kind);
        float backShade=.67+.25*back.y;
        float detail=.35*shelf+.33*vessel+.36*hanging;
        // A closer layer reads as furniture, not a decal on the far wall.
        vec2 nearP=p+ray*.36;
        float nearMask=smoothstep(.32,.39,dep);
        float table=roomRect(nearP,vec2(.42,.32),vec2(.91,.40),aa)
          +roomRect(nearP,vec2(.48,.03),vec2(.53,.33),aa)
          +roomRect(nearP,vec2(.80,.03),vec2(.85,.33),aa);
        float chair=roomRect(nearP,vec2(.20,.29),vec2(.39,.35),aa)
          +roomRect(nearP,vec2(.20,.31),vec2(.25,.58),aa)
          +roomRect(nearP,vec2(.34,.07),vec2(.39,.33),aa);
        float furniture=clamp(mix(table,chair,step(1.5,kind)),0.,1.)*nearMask;
        float passing=0.;
        // Only three of the twelve lit rooms ever show a passing silhouette.
        if(kind>1.5&&kind<2.5){
          float phase=fract((uTenementClock+roomId*.69)/20.);
          float walk=smoothstep(.08,.33,phase);
          vec2 q=p+ray*.27-vec2(mix(.08,.85,walk),.52);
          float head=1.-smoothstep(.071-aa,.071+aa,length(q-vec2(0.,.16)));
          float coat=1.-smoothstep(.84,1.04,length((q+vec2(0.,.12))/vec2(.099,.25)));
          float linger=smoothstep(.07,.11,phase)*(1.-smoothstep(.31,.35,phase));
          passing=max(head,coat)*linger*smoothstep(.23,.29,dep);
        }
        float curtain=(1.-smoothstep(.17-aa,.23+aa,p.x))*step(.5,mod(kind,2.));
        float windowEdge=smoothstep(.015,.095,min(min(p.x,1.-p.x),min(p.y,1.-p.y)));
        float glow=mix(.27,backShade-detail,isBack);
        vec3 color=diffuseColor.rgb;
        vec3 interior=color*max(.14,glow)*mix(.76,1.,windowEdge)*(1.-.51*furniture)*(1.-.68*passing);
        interior=mix(interior,color*vec3(.43,.58,.57),curtain*.87);
        // Tiny reflection at grazing angles, not a light source.
        float grazing=1.-clamp(eye.z/max(length(eye),.001),0.,1.);
        diffuseColor.rgb=mix(interior,color*.49,grazing*grazing*.24);
      }`);
 };
}
export function makeTownRoom(id,{rescued=0,living=false}={}){
 const [W,D,spring]=walls[id]; const scene=new T.Scene(), camera=new T.PerspectiveCamera(64,1,.08,100);
 const rich=id==='garage'||id==='guild',cavern=id==='lake',bg=cavern?0x0b1b27:rich?0x212825:0x252b30;
 scene.background=new T.Color(bg);scene.fog=new T.FogExp2(bg,cavern?.033:rich?.016:.021);
 scene.add(new T.HemisphereLight(cavern?0x9bc6da:rich?0xbac4be:0xc6c2ae,cavern?0x414653:rich?0x5c5f52:0x9e8068,cavern?1.18:rich?1.19:1.48));
 const sun=new T.DirectionalLight(cavern?0x80c9db:rich?0xcacebf:0xffe0ae,rich?.72:1.38);sun.position.set(cavern?3:-6,9,6);scene.add(sun);
 const mesh=new Batch(),glow=new Batch(),ground=new Batch(),extras=[],labels=[];
 const panes=[];
 let seed=4001;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296),pick=a=>a[(rnd()*a.length)|0];
 const box=(c,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>mesh.box(c,x,y,z,w,h,d,rx,ry,rz,4);
 const cyl=(c,x,y,z,r,h,n=10,rx=0,ry=0,rz=0)=>mesh.cyl(c,x,y,z,r,h,n,rx,ry,rz,4);
 const beam=(...a)=>mesh.beam(...a);
 function pole(c,a,b,r=.04){beam(c,a,b,r,r,3,8)}
 function sign(text,x,y,z,w=2.1,h=.48){
  box(black,x,y,z,w+.12,h+.11,.10);const cv=document.createElement('canvas');cv.width=512;cv.height=128;
  const c=cv.getContext('2d');c.fillStyle='#253d3e';c.fillRect(0,0,512,128);c.strokeStyle='#c8aa77';c.lineWidth=4;c.strokeRect(7,7,498,114);
  c.fillStyle='#fff1cf';c.font='bold 60px "Yu Gothic", sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(text,256,65,476);
  const tx=new T.CanvasTexture(cv);tx.colorSpace=T.SRGBColorSpace;const fm=new T.MeshBasicMaterial({map:tx,side:T.DoubleSide});const g=new T.PlaneGeometry(w,h),pl=new T.Mesh(g,fm);pl.position.set(x,y,z+.061);scene.add(pl);labels.push(tx,g,fm);
 }
 function light(x,y,z,tint=0xffc581,power=32){
  const l=new T.PointLight(tint,power,17,1.65);l.position.set(x,y,z);scene.add(l);
 }
 function lamp(x,y,z,p=.0){
  pole(iron,[x,y+.04,z],[x,y+.78,z],.026);cyl(iron,x,y+.15,z,.31,.09,12);cyl(brass,x,y+.09,z,.24,.13,10);
  glow.cyl(0xffcf82,x,y-.03,z,.128,.18,10);cyl(iron,x,y-.14,z,.16,.035,10);if(p)light(x,y-.23,z,0xffad6a,p);
 }
 function crate(x,y,z,w=1,s=1){
  box(wood,x,y+.35*s,z,w,.7*s,.72*s);for(const d of [-1,1]){box(0x4f4035,x+d*w*.4,y+.35*s,z,.073,.73*s,.76*s);box(0x98794e,x,y+.35*s,z+d*.367*s,w*.92,.055,.04,.0,.0,.35);}
 }
 function shell(){
  const sx=(c,x,y,z,w,h,d)=>mesh.box(c,x,y,z,w,h,d,0,0,0,2);
  const flat=(c,x,y,z,w,h,d)=>mesh.box(c,x,y,z,w,h,d,0,0,0,1);
  const hy=spring+W*.48;
  flat(0x444640,0,-.28,0,2*W+.3,.55,2*D+.3);
  for(let j=-D+.35;j<D;j+=1.55)for(let i=-W+1.07;i<W;i+=2.15){
    const l=Math.min(2.12,2*(W-i));if(l>.02)flat(pick([0x655e52,0x776b59,0x756d60,0x5b5a54]),i,.0,j,l,.035,1.49);
  }
  // Dark mortar with irregular, slightly recessed infill. Rib stones trace a barrel vault.
  for(const s of [-1,1]){
   sx(0x454542,s*(W+.15),spring*.5,0,.44,spring,2*D+.5);
   for(let level=0;level<Math.floor(spring/.61);level++)for(let z=-D+1.2-(level%2)*.95;z<D;z+=2.0){
    sx(pick(masonry),s*W,level*.61+.30,z,.14+rnd()*.085,.55,1.91);
   }
  }
  sx(0x4c4b44,0,hy*.5,-D-.35,2*W+.5,hy+.6,.55);
  for(let z=-D+.4;z<=D+.1;z+=2.0){
   const rib=Math.round((z+D-.4)/2)%3===0,n=rib?17:13;
   for(let k=0;k<n;k++){
    const a=Math.PI*k/n,b=Math.PI*(k+1)/n;
    const pr=rib?.17:0;
    const p=(a,z)=>[(W-pr)*Math.cos(a),spring+(W*.48-pr)*Math.sin(a),z];
    mesh.face(rib?pick([0x7e7260,0x817666,0x666258]):pick(masonry),2,p(a,z-1),p(b,z-1),p(b,z+1),p(a,z+1));
   }
   if(rib)for(const s of [-1,1]){sx(stone,s*(W-.16),spring/2,z,.37,spring,.64);sx(0x88806b,s*(W-.22),spring-.12,z,.59,.22,.82);}
  }
  for(const s of [-1,1])pole(aged,[s*(W-.4),spring-.28,-D],[s*(W-.4),spring-.28,D],.085);
 }
 function rail(x1,z1,x2,z2,y=0){
   const len=Math.hypot(x2-x1,z2-z1),n=Math.max(1,Math.ceil(len/1.8));
   for(let i=0;i<=n;i++){const x=x1+(x2-x1)*i/n,z=z1+(z2-z1)*i/n;pole(iron,[x,y,z],[x,y+.96,z],.035);}
   pole(brass,[x1,y+.96,z1],[x2,y+.96,z2],.039);
 }
 function stair(x,z,w,height,len,n){for(let i=0;i<n;i++)box(i%2?0x6f6655:0x847b64,x,height*(i+1)/n-.12,z-len*i/n,w,.24,len/n+.04)}
 function hut(x,z,y,k){
  // Back wall with lit window, curtain, sill, door and room-number stripe.
  box(k%2?0x5c6760:0x646255,x,y+1.36,z,3.35,2.7,.38);
  box(0x4e4035,x-.7,y+.95,z+.22,.95,1.9,.11);box(0xa27c4e,x-.70,y+1.56,z+.29,.15,.10,.03);
  box(black,x+.67,y+1.38,z+.24,1.25,.98,.14);
  const px=x+.67,py=y+1.38,first=glow.k.length;
  glow.box(k%3?0xe2a35d:0xbf935b,px,py,z+.32,1.09,.82,.03);
  panes.push({first,end:glow.k.length,px,py,style:panes.length+1});
  box(wood,x+.67,y+1.38,z+.35,.08,.88,.04);box(wood,x+.67,y+1.4,z+.36,1.1,.055,.04);
  box(stone,x+.67,y+.90,z+.32,1.34,.10,.3);
  if(k%2)box(0x827752,x+.25,y+1.40,z+.4,.28,.84,.045);
 }
 function homes(){
  for(let j=0;j<4;j++)for(let k=0;k<3;k++)hut(-4.0+k*3.7,-D+.19,j*1.92,j+k);
  box(wood,0,2.74,-D+1.15,11.6,.23,2.35);rail(-5.5,-D+2.22,5.5,-D+2.22,2.85);
  stair(-4.4,-D+6.9,1.55,2.78,4.5,14);
  for(let k=0;k<3;k++){const z=-4.4+k*4.0;box(wood,3.1,.85,z,3.2,.15,1.18);for(const x of [2,4.2])box(iron,x,.40,z,.14,.8,.65);
   for(const f of [-1,1])box(0x835f3f,3,.46,z+.82*f,2.85,.12,.29);for(let a=0;a<3;a++)cyl(0xa29471,2.0+a*.78,.96,z,.19,.07,10);
   if(living){
     // Four feet tie each bench to the floor. Scuffed board joints, individually
     // glazed bowls and a folded tea towel tell a different meal at each table.
     for(const f of [-1,1])for(const px of [1.92,4.06])box(0x574935,px,.208,z+.82*f,.11,.414,.18);
     for(const dd of [-.337,-.075,.179,.394])box(0x705236,3.1,.926,z+dd,3.16,.004,.008);
     for(let seat=0;seat<3;seat++){
      const x=2+.78*seat, zz=z+.025*Math.sin(seat*2+k), glaze=[0x577973,0x977758,0x576774][(seat+k)%3];
      cyl(glaze,x,1.004,zz,.134,.058,14);cyl(glaze,x,1.050,zz,.158,.040,14);
      cyl(0x493b26,x,1.071,zz,.142,.009,14);cyl(0x96734a,x,1.077,zz,.128,.004,14);
      if((seat+k)%3!==0){cyl(0x6f8753,x+.024,1.082,zz-.023,.028,.008,8);cyl(0x9d7144,x-.045,1.083,zz+.037,.031,.007,8);}
      for(const n of [-1,1])pole(0x5e4a35,[x+.203,0.932,z-.166+n*.012],[x+.275,.934,z+.117+n*.012],.009);
     }
     const xx=4.22,zz=z+.14;
     box(k===1?0x7f8776:0x9e8b70,xx,.934,zz,.50,.022,.41,0,.055,0);
     for(const n of [-1,1])box(0x746955,xx+.008,.948,zz+n*.12,.47,.006,.014);
     cyl(0x69746e,xx-.06,1.016,zz,.080,.139,14);cyl(0xb7b39d,xx-.06,1.090,zz,.082,.012,14);cyl(0x383e39,xx-.06,1.098,zz,.069,.006,14);
    }
    lamp(3.15,3.45,z,k===1?42:0);
  }
  for(let i=0;i<4;i++){const x=-5.6+i*.57,z=-6.6;mesh.face(pick([0xa99b77,0x8b6150,0x7a877c]),1,[x,2.23,z],[x+.43,2.30,z],[x+.45,1.71,z+.1],[x+.05,1.64,z+.12]);}
  pole(iron,[-5.9,2.3,-6.6],[-2.9,2.3,-6.6],.018);
  lamp(-2.0,3,-8,31);sign('共同食堂',2,2.8,-D+.46);
 }
 function annex(){
  let stage=annexStage(rescued);
  for(let j=0;j<4;j++){const z=-8+j*3.5;for(const side of [-1,1]){
   box(wood,side*4,1.48,z,.26,2.96,.25);beam(wood,[side*4,2.93,z],[side*2.2,3.65,z],.23);
   if(!stage||j>stage){box(0x635c4a,side*3,.27,z,1.7,.4,1.03);if(j%2)crate(side*2.8,.48,z,.78,.8);}
   else {hut(side*3.0,z-.25,0,j);box(0x869075,side*3.05,.49,z+.76,1.16,.22,1.50);lamp(side*2.5,2.5,z+1.6);}
  }}sign('居住拡張区',0,2.45,-D+.12);lamp(0,2.85,2,38);
 }
 function shaft(){
  const skin=(c,x,y,z,w,h,d)=>mesh.box(c,x,y,z,w,h,d,0,0,0,3);
  const wheel=(c,x,y,z,r,h,n=10,rx=0,ry=0,rz=0)=>mesh.cyl(c,x,y,z,r,h,n,rx,ry,rz,3);
  for(let j=0;j<5;j++){const z=-9+j*4,s=.4+j*.07;
   beam(aged,[-W+.3,.55,z],[-W+.3,2.6,z],s,s,1,14);
   if(id==='power'){const x=j%2===0?-3.3:3.3,sign=Math.sign(x);skin(iron,x,.29,z,3,.52,2.3);
    wheel(0x5b6d60,x,1.17,z,.84,2.4,16,0,0,Math.PI/2);for(let k=0;k<6;k++)wheel(0x77755e,x-1.1+k*.42,1.17,z,.87,.08,16,0,0,Math.PI/2);skin(aged,x,2.19,z,1.20,.48,.68);
    for(const side of [-1,1]){
     const a=x+side*1.217;
     wheel(0x4d5e52,a,1.17,z,.76,.121,14,0,0,Math.PI/2);
     wheel(0x718072,a+.075*side,1.17,z,.63,.049,14,0,0,Math.PI/2);
     wheel(0x3d5145,a+.111*side,1.17,z,.49,.058,12,0,0,Math.PI/2);
     for(let h=0;h<8;h++){const k=h*Math.PI*.25;wheel(0x8a8977,a+side*.104,1.17+.665*Math.cos(k),z+.666*Math.sin(k),.043,.036,6,0,0,Math.PI/2);}
    }
    skin(0x68756b,x-sign*1.26,1.17,z+.33,.18,.57,.38);
    pole(0x7a6d55,[x+sign*.21,2.36,z+.32],[x+sign*1.3,2.36,z+.32],.089);
   }else{for(const side of [-1,1]){const x=side*3.45;skin(side<0?0x52605d:0x3d5555,x,1.01,z,2.1,2.0,.56);
     skin(0x77877e,x,1.398,z+.300,1.93,.604,.061);
     skin(0x404c43,x,.407,z+.32,1.84,.36,.078);
     for(let v=0;v<9;v++)skin(0x647265,x-.735+.185*v,.394,z+.363,.101,.053,.031);
     for(const a of [-1,1])skin(0x879182,x+a*.981,.953,z+.331,.038,1.88,.05);
     for(let v=0;v<3;v++){cyl(black,x-.62+v*.62,1.40,z+.31,.21,.05,14,Math.PI/2);
     cyl(0xd4b888,x-.62+v*.62,1.40,z+.346,.163,.025,14,Math.PI/2);
     box(0x4c4440,x-.62+v*.62,1.4,z+.365,.028,.19,.012,0,0,(v-1)*.58);}
     for(let v=0;v<5;v++)glow.box(v%3?0x988659:0x8dc5a2,x-.67+v*.34,.78,z+.31,.1,.1,.033);
   }} lamp(0,3.2,z,j===1||j===3?27:0);
  }sign(id==='power'?'発電機室':'水路管制',0,2.67,-D+.2);
 }
 function landing(){
  for(const s of [-1,1]){for(let j=0;j<3;j++){const z=-8+j*6;box(stone,s*3.5,1.48,z,.73,2.96,.73);beam(stone,[s*3.5,2.97,z],[s*2.13,3.92,z],.59,.68);lamp(s*3.1,2.73,z,j===1?34:0);}}
  sign('旧水路通廊',0,2.68,-D+.2);for(let j=0;j<6;j++)box(0x4f6f69,-3.4,.039,-9+j*3,1.36,.025,2.94);crate(2.8,0,-3);crate(3.2,0,-5);
 }
 function freight(){for(let j=0;j<12;j++){let z=-D+1+j*1.95;box(living?[0x6b685a,0x686758,0x6e695b,0x6b695c][j%4]:0x6b685a,0,(12-j)*.16,z,7,.20,1.98,.08);
    if(living){
     // Narrow flush joints and worn check marks on the board edges, not physical
     // bumps. The plank shape in rampDeckTop and the drive scene stay unchanged.
     const seamZ=z+.844,y=rampDeckTop(seamZ);
     box(0x545348,0,y+.006,seamZ,6.92,.007,.023,.08);
     for(const side of [-1,1]){
      const zz=z+.19,yy=rampDeckTop(zz),xx=side*2.94;
      box(0x82785d,xx,yy+.007,zz,.047,.009,.88,.08);
      box(0x797057,xx-side*.077,yy+.006,zz,.045,.007,.45,.08);
     }
    }
    if(j%3===0)lamp(4.25,3.4,z,j===6?51:0);}
  for(const s of [-1,1]){
    rail(s*3.8,-D+.5,s*3.8,D-1);for(let j=0;j<4;j++)crate(s*4.7,0,-8+j*4,.85,.85);
    pole(0x737469,[s*1.46,2.01,-13.2],[s*1.46,.15,8.9],.044);
    pole(0x535952,[s*1.62,2.00,-13.16],[s*1.62,.15,8.91],.025);
    box(0x646254,s*3.26,2.87,-13.28,.25,4.28,.43);
    glow.box(0xffcc80,s*3.47,3.27,-12.99,.228,.141,.08);
  }
  box(0x323834,0,2.89,-13.44,6.13,4.22,.30);
  for(let j=0;j<14;j++)box(j%2?0x5d6457:0x646854,0,1.18+j*.279,-13.26,5.94,.251,.067);
  box(0x777b69,0,5.006,-13.19,6.71,.161,.193);
  sign('旧搬入口',0,4.75,-13.14);
 }
 let waterMat, springArt;
 function lake(){
  springArt=makeSpring(scene);
  const rand=()=>rnd();const rim=[0x465a66,0x2f424e,0x536170,0x384f5c];
  // An irregular grotto roof and sides, leaving an unlit water tunnel at the far right.
  for(let ring=0;ring<15;ring++){const z=14-ring*3.0;
   for(let i=0;i<14;i++){const a=i*Math.PI/14,b=(i+1)*Math.PI/14;
    const xyz=(ang,d,k)=>[(15.4+1.1*Math.sin(k*.7+ang*5))*Math.cos(ang),-.8+(8.5+.75*Math.sin(k*.4+ang*6))*Math.sin(ang),d];
    mesh.face(pick(rim),2,xyz(a,z,ring),xyz(b,z,ring),xyz(b,z-3,ring+1),xyz(a,z-3,ring+1));
   }
  }
  const outcrop=new T.DodecahedronGeometry(1,0);
  for(let j=0;j<82;j++){const z=-29+rand()*40,x=(rand()<.50?-1:1)*(9+rand()*7),h=.33+rand()*2.43;
   const rockColor=pick(rim);mesh.primitive(outcrop,rockColor,x,-.91+h*.21,z,.47+rand()*1.89,h,.51+rand()*1.73,rand()*.70,rand()*3.1,rand()*.50,2);}
  outcrop.dispose();
  for(let j=0;j<39;j++){const z=13-j*.48;box(pick([0x78583c,0x976e46,0x6b5444]),0,.08,z,2.25,.15,.46);
   if(j%5===0){for(const q of [-1,1]){cyl(wood,q*1.04,-.45,z,.09,1.8,9);if(j<34)pole(wood,[q*1.04,.38,z],[q*1.04,.31,z-2.45],.018);}}
  }
  for(let j=0;j<3;j++){const z=8.4-j*6.0;pole(iron,[-1.32,0,z],[-1.32,1.91,z],.06);pole(brass,[-1.32,1.88,z],[-.87,1.88,z],.056);lamp(-.87,1.65,z,j===2?33:0);}
  const water=new T.PlaneGeometry(35,59,1,1);water.rotateX(-Math.PI/2);water.translate(0,-.60,-7);
  waterMat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{time:{value:0}},vertexShader:`varying vec3 v; void main(){v=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);}`,
   fragmentShader:`varying vec3 v;uniform float time;
   float waterHash(vec2 p){return fract(sin(dot(p,vec2(27.62,113.91)))*43758.55);}
   float waterNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(waterHash(i),waterHash(i+vec2(1,0)),f.x),mix(waterHash(i+vec2(0,1)),waterHash(i+1.),f.x),f.y);}
   float dockGlow(vec3 p,vec3 r,vec3 l){
     vec3 q=p+r*(l.y-p.y)/max(.035,r.y);
     vec2 d=(q.xz-l.xz)*vec2(2.,.38);
     return exp(-dot(d,d)*2.7)*smoothstep(.03,.14,r.y);
   }
   void main(){
    vec2 p=v.xz;float t=time;float chop=waterNoise(p*vec2(1.16,.74)+vec2(t*.073,t*.041));float chop2=waterNoise(p*vec2(2.57,.80)-vec2(t*.06,t*.04));
    float w1=sin(p.y*3.6+p.x*.49+4.65*chop+.88*sin(p.x*1.51+p.y*.46+t*.34)+t*.76);
    float w2=sin(p.y*8.7-p.x*.96+4.46*chop2+1.32*sin(p.x*1.85-t*.37)-t*.93);
    float w3=sin(p.y*13.9+p.x*2.2+2.61*chop+1.5*sin(p.x*.83+p.y*.41)+t*1.05);
    float w=w1*.57+w2*.28+w3*.15;
    float fine=.50*sin(p.y*30.+p.x*3.8+t*1.21)+.31*sin(p.y*23.-p.x*4.1+sin(t*.71+p.y))+ .19*sin(p.y*41.+p.x*8.1-t);float flakes=smoothstep(.25,.81,w*.68+fine*.32);float rib=smoothstep(.27,.89,w)*(.24+.76*chop2)*(.44+.56*smoothstep(-.52,.75,sin(p.x*1.38-p.y*.85+t*.29)));
    vec3 normal=normalize(vec3(.028*cos(p.x*1.9+p.y*3.4+t*.61)+.013*w2,1.,w*.031));
    vec3 r=reflect(normalize(v-cameraPosition),normal);
    float warm=dockGlow(v,r,vec3(-.87,1.62,2.4))+.9*dockGlow(v,r,vec3(-.87,1.62,-3.6))+.65*dockGlow(v,r,vec3(-3.04,1.53,4.75));
    float springLight=0.;
    for(int k=0;k<3;k++){
     float n=float(k);vec3 l=vec3(4.25+n*.77,.45+n*1.29,-8.9-n*1.64);vec3 q=v+r*(l.y-v.y)/max(.040,r.y);
     vec2 d=(q.xz-l.xz)*vec2(.51,.19);springLight+=exp(-dot(d,d)*.70)*(.42+.15*n);
    }
    float blackShore=.18+.82*smoothstep(-32.,-3.,p.y);
    float blue=exp(-.16*abs(p.x-4.6+.74*sin(p.y*.29)));
    vec3 c=mix(vec3(.035,.064,.079),vec3(.054,.109,.134),blue)*(.81+.28*w1)*blackShore;
    c+=vec3(.033,.128,.134)*rib*blue*blackShore;
    c+=vec3(.054,.263,.27)*min(springLight,1.4)*(.16+.5*rib+.12*flakes)*(.61+.39*chop2);
    c+=vec3(.71,.39,.166)*min(1.,warm)*(.31+.64*rib);
    float dist=length((p-vec2(3.75,-8.62))*vec2(.72,1.24));float wake=exp(-dist*.81)*smoothstep(-.30,.43,sin(dist*13.-t*1.77+.62*sin(p.x*3.)));
    c+=vec3(.074,.16,.156)*wake*(.27+.68*flakes);
    float finePath=exp(-.31*abs(p.x-3.8-.28*sin(p.y*.39)))*smoothstep(-18.,-8.9,p.y);
    c+=vec3(.080,.169,.181)*flakes*finePath*(.36+.43*smoothstep(-.42,.75,w2));
    gl_FragColor=vec4(c,1.);}`});
  let o=new T.Mesh(water,waterMat);scene.add(o);extras.push(water,waterMat);
 }
 const stops=thresholds(id,D);
 const workshopDoor=id==='garage'?stops.find(k=>k.dest==='bench'):null;
 const enhanced=rich?makeHearthGarage(scene,{sign,workshopDoor}):id==='crossing'?makeHearthJunction(scene):null;
 if(cavern)lake();else if(!enhanced){shell();if(id==='homes')homes();else if(id==='annex')annex();else if(id==='power'||id==='core')shaft();else if(id==='ramp')freight();else landing();}
// The guild mezzanine posts its public WANTED as physical scenery over the counter:
// readable from the counter on entry, no window, no new control.
const guildBill=id==='guild'?makeGuildWantedBill(scene):null;
 // Local footway stations. The same graph drives physical threshold interactions and
 // the optional travel menu. A split arrow on the floor stays visible as one walks.
 const dock=DOCKS.find(d=>d.room===id)||null;
 const [gx,gz]=dock?clamp(dock.town.x,dock.town.z):[0,0];
 const gf=id==='ramp'?Math.max(0,(D-gz)*.08):0;
 if(dock){
  // The walking town's side of the same doorway the drive scene builds. A stencilled
  // track and a lit floor plate mark where the crew boards, not a new room.
  box(0x8a8570,gx,gf+.043,gz,.17,.016,.92);
  for(const s of [-1,1])box(0x8a8570,gx+s*.16,gf+.044,gz,.60,.016,.12,0,s*.55);
  for(const s of [-1,1])box(0xb08a55,gx+s*.62,gf+.045,gz+s*.30,.30,.016,.10,0,s*.9);
  box(0x5d5e52,gx,gf+.052,gz+.62,.98,.02,.10);
  pole(iron,[gx,gf+.03,gz+.98],[gx,gf+1.09,gz+.98],.032);
  sign('車両路',gx,gf+1.14,gz+.98,.98,.245);
  lamp(gx,gf,gz-.45,.0);
  light(gx,gf+1.55,gz-.4,0xffbe7d,22);
 }
 if(!cavern&&id!=='guild'&&id!=='crossing')for(const k of stops){
   const x=k.x,z=k.z;
   box(0x849079,x,.042,z,.16,.015,.85);
   for(const s of [-1,1])box(0x849079,x+k.side*.14,.043,z+s*.23,.58,.015,.11,0,-k.side*s*.52);
   const floor=id==='ramp'?(D-z)*.08:0;
   pole(iron,[x,floor+.026,z],[x,floor+1.07,z],.031);sign(ROOMS[k.dest].name.replace(/へ$/,''),x,floor+1.12,z,.99,.245);
 }
 function add(b,unlit){if(!b.i.length)return;const mat=unlit?new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}):!rich&&id!=='crossing'?garageSurface({workLights:false}):new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});const obj=b.mesh(mat,'town-'+id);obj.geometry.setAttribute('color',obj.geometry.getAttribute('pigment'));if(unlit&&panes.length)applyTenementDepth(mat,obj.geometry,panes);scene.add(obj);extras.push(mat,obj.geometry);return mat;}
 add(mesh,false);const glowArt=add(glow,true);
 const stage=annexStage(rescued);
 const street=living?makeStreetLife(scene,id,{stage,footHeight:(x,z)=>townFootHeight(id,x,z)}):null;
 // Candidate: the shared garage's own mechanic walks a short errand instead of
 // standing at his post. He is dropped from the static crowd so no double NPC.
 const errand=living&&id==='garage'?makeGarageErrand(scene):null;
 const locals=makeCitizenGroup(scene,(street?[]:occupants(id,stage)).filter(p=>!(errand&&p.id===GARAGE_ERRAND_OWNER)));
 const habitation=id==='homes'||id==='annex'?makeHearthHabitation(scene,id,stage):null;
 const dressing=cavern?makeHearthLakeDressing(scene):id==='power'||id==='core'?makeHearthUtilityDressing(scene,id):null;
 const start=id==='guild'?[3.5,6.42,-D+2.9,2.85,-.17]:id==='lake'?[0,1.72,8,-.15,-.08]:id==='garage'?[.6,1.74,9,.07,.045]:id==='ramp'?[0,1.82,8,0,.04]:[0,1.73,7,0,.02];
 function clamp(x,z){if(id==='guild')return [T.MathUtils.clamp(x,-8.2,7.6),T.MathUtils.clamp(z,-D+1,-D+3.6),6.42];
  const range=cavern?.82:id==='garage'?2.05:id==='crossing'?4.02:1.60;
  return [T.MathUtils.clamp(x,-range,range),T.MathUtils.clamp(z,cavern?-4.9:-D+4-(id==='crossing'?3:0),cavern?11:D-2),id==='ramp'?1.83+(D-z)*.081:1.74];}
 const walkFloor=p=>townFootHeight(id,p.x,p.z,p.y);
 return {scene,camera,start,walkFloor,street,errand,nearest(p){
   const near=nearestThreshold(stops,p);
   // The vehicle landing competes with the footway stops by distance, so no room
   // gains a second, ambiguous prompt.
   if(dock){
    const toGate=Math.hypot((p.x-gx)*.22,p.z-gz);
    const toStop=near?Math.hypot((p.x-near.x)*.22,p.z-near.z):Infinity;
    if(toGate<1.5&&toGate<=toStop)return 'vehicle:'+id;
   }
   return near?.dest||null;
  },arrival(from){return thresholdArrival(stops,from,clamp);},
  gateArrival(){if(!dock)return null;const [x,z,y]=clamp(gx,gz);return {x,y,z,yaw:dock.town.yaw,pitch:.015};},draw(renderer,aspect,pose,t,follow=false){
   enhanced?.updateDoor?.(t,pose);
   if(glowArt?.userData.tenementClock)glowArt.userData.tenementClock.value=t;
   if(waterMat){waterMat.uniforms.time.value=t;springArt?.update(t); }camera.aspect=aspect;camera.fov=aspect<.75?72:62;camera.updateProjectionMatrix();
   if(follow){
    const v=townFollowCamera(id,pose,aspect,clamp);
    camera.position.set(v.x,v.y,v.z);
    camera.lookAt(v.lookX,v.lookY,v.lookZ);
   }else{
    camera.position.set(pose.x,pose.y,pose.z);camera.rotation.order='YXZ';camera.rotation.set(pose.pitch,pose.yaw,0,'YXZ');
   }
   renderer.render(scene,camera);
 },clamp,
 dispose(){street?.dispose();errand?.dispose();springArt?.dispose();guildBill?.dispose();enhanced?.dispose();habitation?.dispose();dressing?.dispose();locals.dispose();for(const o of [...extras,...labels])o.dispose();scene.clear();}};
}
