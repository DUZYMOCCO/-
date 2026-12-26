import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {Batch} from './geometry.js';
import {makeMaterials} from './material.js';
import {noise,rng,smooth,clamp,lerp,TAU} from './world.js';
import {forge,noiseAtlas,surface} from '../05_art/foundry.js';
import {buildCart} from '../05_art/cart.js';
import {lightingAt} from './observation.js';


export async function mountBasinRuntime(root,host,requestExit,snowLink=null){
const $=s=>root.querySelector(s),angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
const renderer=host.renderer, lifecycle=new AbortController(),sig={signal:lifecycle.signal};
let active=false,discarded=false,raf=0;
const globalOn=(k,f,capture=false)=>addEventListener(k,f,{...sig,capture});
const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.15,810),materials=makeMaterials(scene);
const hour=Number.isFinite(host.state.hour)?host.state.hour:17.28;
const light=lightingAt(hour).day;
const day={x:0,z:12,heading:0,speed:0,day:light,hour,time:0,thermal:false};
const rn=rng(61409);
function road(z){return 26*smooth(20,116,-z)-20*smooth(126,196,-z)+2.0*Math.sin(z*.057)*smooth(20,75,-z);}
const s={z:11.5,x:0,side:0,heading:0,face:1,yaw:0,turn:false,movedDeep:false,seen:false,digs:2,speed:0,distance:0,finished:false,time:0};
if(snowLink?.origin==='snow')Object.assign(s,{z:-172,side:0,x:road(-172),face:-1,yaw:Math.PI,heading:Math.PI,seen:true,movedDeep:true});
const north=$('#north-exit');
const shore=(x,z)=>Math.hypot((x+50+(z+114)*.066)/61,(z+113)/52)+.032*Math.sin(z*.22)+.017*Math.cos(x*.29);
function hill(x,z,c,d,a,b,h){return h*(1-smooth(.05,1,((x-c)/a)**2+((z-d)/b)**2));}
function high(x,z){
  const d=Math.abs(x-road(z)),n=-z,edge=smooth(5,34,d);
  const ramp=19.6-15.7*smooth(16,108,n)+.7*smooth(159,194,n)+.27*Math.sin(n*.139)*smooth(30,75,n);
  const grade=(noise(x*.087,z*.087)-.5)*.26+.1*Math.sin(x*.72+z*.3);
  const bulges=hill(x,z,-88,-45,57,94,24)+hill(x,z,-143,-136,80,105,28)+hill(x,z,-166,-195,116,104,34)+
   hill(x,z,143,-70,90,117,29)+hill(x,z,128,-149,100,84,26)+hill(x,z,92,-238,97,88,42)+
   hill(x,z,0,-270,95,92,36)+hill(x,z,-90,-269,102,76,35)+hill(x,z,217,-222,120,156,52);
  const cut=(1-smooth(15,30,n))*smooth(3.4,17,d)*14*(.75+noise(x*.095,z*.13)*.43);
  const base=ramp+grade+edge*(bulges-2)+(noise(x*.078,z*.065)-.5)*edge*smooth(12,86,n)*3.1+cut;
  return lerp(base,-1.42+.12*Math.sin(.17*x),(1-smooth(.88,1.12,shore(x,z)))*smooth(6,12,d));
}
function landscape(){
 const X=151,Z=137,z0=-305,x0=-215,step=2.98,n=X*Z;
 const pos=new Float32Array(n*3),nor=new Float32Array(n*3),zone=new Float32Array(n*4),ao=new Float32Array(n),ids=[];
 for(let j=0;j<Z;j++)for(let i=0;i<X;i++){
  const x=x0+i*step,z=z0+j*step,y=high(x,z),k=j*X+i,d=Math.abs(x-road(z));pos.set([x,y,z],3*k);
  const vx=(high(x+.65,z)-high(x-.65,z))/1.3,vz=(high(x,z+.65)-high(x,z-.65))/1.3,q=1/Math.hypot(vx,1,vz);
  nor.set([-vx*q,q,-vz*q],3*k);
  const lake=shore(x,z),moist=smooth(.82,.98,lake)*(1-smooth(1.10,1.28,lake));
  const woods=smooth(12,31,d)*smooth(27,92,-z)*(1-smooth(8,41,y))*(.47+.55*noise(x*.027,z*.033));
  // A narrow strip of moss on the outside shoulders uses the existing terrain shader.
  // The valley, water, trail width, and all geometry remain as before.
  const approachMoss=.66*(1-smooth(0,17,-z))*smooth(2.8,7.5,d);
  zone.set([d,moist*.28,0,Math.max(woods,approachMoss)],4*k);
  ao[k]=.96-.11*(1-smooth(5,15,d))*(1-smooth(0,24,-z))-.09*(1-smooth(.97,1.22,lake));
  if(i+1<X&&j+1<Z)ids.push(k,k+X,k+1,k+1,k+X,k+X+1);
 }
 const g=new T.BufferGeometry();
 for(const [name,arr,n] of [['position',pos,3],['normal',nor,3],['zone',zone,4],['ao',ao,1]])g.setAttribute(name,new T.BufferAttribute(arr,n));
 g.setIndex(new T.Uint32BufferAttribute(ids,1));return new T.Mesh(g,materials.land);
}
scene.add(landscape());
const b=new Batch(),rockTint=[0x8b705b,0x9a7963,0x886c5f,0x997b67,0xa6876a,0x827368];
// Match the exterior forest-side rubble first, then reveal the tall warm rock faces as the cut closes in.
const mouthTint=[0x776454,0x8c755f,0x907b67,0x81796c,0x625d55,0x827368];
function rock(batch,x,y,z,rx,h,rz,seed,tint=rockTint){
 const r=rng(seed),n=7+Math.floor(r()*3),theta=TAU*r(),rings=[];
 for(const [scale,v] of [[.90,-.16],[1,.12],[.83,.65],[.53,.94]]){
  const row=[];
  for(let i=0;i<n;i++){const t=theta+i*TAU/n,q=.78+r()*.29;
    row.push([x+rx*Math.cos(t)*scale*q+(v-.12)*.13*rx,y+h*(v+r()*.1),z+rz*Math.sin(t)*scale*q-(v-.22)*.13*rz]);}
  rings.push(row);
 }
 for(let j=1;j<rings.length;j++)for(let i=0;i<n;i++){
  const u=(i+1)%n,a=rings[j-1],c=rings[j],t=tint[(seed+i+j)%tint.length];
  batch.face(t,0,a[i],a[u],c[u]);batch.face(t,0,a[i],c[u],c[i]);
 }
 batch.face(tint[seed%tint.length],0,...rings.at(-1).reverse());
}
for(const side of [-1,1]){
 for(let i=0;i<12;i++){
  const z=13-i*3.55,rad=3.5+rn()*3.8,x=side*(5.65+rad*.90+rn()*.9)+road(z);
  const y=Math.min(high(x,z),high(x-side*rad*.61,z));
  const shoulder=i<4,step=shoulder?[.45,.57,.72,.87][i]:1;
  rock(b,x,y-.6,z,rad,(5.4+rn()*8)*step,4.5+rn()*4,8021+i+side*28,shoulder?mouthTint:rockTint);
 }
 for(let i=0;i<24;i++){
  const x=side*(20+rn()*65),z=-62-rn()*150,y=high(x,z);
  if(y<.45||Math.abs(x-road(z))<6)continue;
  const r=.88+rn()*4.8,rz=1.22+rn()*4.7;
  const low=Math.min(y,high(x-r*.55,z),high(x+r*.55,z),high(x,z-rz*.48),high(x,z+rz*.48));
  rock(b,x,low-.42,z,r,1.4+rn()*5.7,rz,3025+i+side*24);
 }
}
for(let i=0;i<46;i++){
 const z=-23-rn()*156,x=road(z)+(rn()>.53?1:-1)*(5.4+rn()*10),y=high(x,z);if(y<1.4)continue;
 rock(b,x,y-.15,z,.27+rn()*1.27,.22+rn()*1.11,.35+rn()*1.5,15310+i);
}
const rust=0x895b3e,beam=0x66574b,metal=0x65706b,slate=0x6c6458,ochre=0xa99566;
for(const side of [-1,1])for(let i=0;i<9;i++){
 const z=-32-i*3.85,x=road(z)+side*4.9,y=high(x,z);
 if(side!==1||i%4!==2)b.box(i%3?0x9a7a5e:0xa58b70,x,y-.035,z,1.08,.78,2.94,-.044*Math.cos(i),-.14*Math.cos(i*.36),0,0);
}
for(let i=0;i<8;i++){
 const x=-79+14.1*i,z=-151+i*.48,y=high(x,z);
 b.box(slate,x,(14.7+y)*.5,z,2.53,15-y,4.52,0,0,.023*Math.sin(i),0);
 b.box(0x847364,x,14.92,z,3.05,.73,5.02,0,0,0,0);
 if(i<7&&i!==3){
  b.box(0x89765d,x+7.05,15.76,z+.2,14.8,1.43,5.05,0,0,0,0);
  for(const side of [-1,1]){
   b.beam(metal,[x,16.8,z+side*1.73],[x+14.08,16.8,z+.47+side*1.73],.103,.1);
   b.beam(beam,[x,14.36,z+side*2.05],[x+7.03,11.18,z+.24+side*2.05],.28,.42);
   b.beam(beam,[x+7.03,11.18,z+.24+side*2.05],[x+14.08,14.36,z+.46+side*2.05],.28,.42);
  }
 }
}
for(const [z,side] of [[4.5,-1],[-14,1],[-76,-1],[-119,1]]){
 const x=road(z)+side*4.1,y=high(x,z);
 b.box(beam,x,y+1.3,z,.15,2.65,.18,0,0,side*.11,2);
 b.box(z>0?0x4e6a62:rust,x+side*.18,y+2.36,z,1.02,.44,.14,0,0,.095*side);
 b.box(ochre,x+side*.18,y+2.38,z+.088,.8,.092,.025,0,0,.095*side,3);
}
scene.add(b.mesh(materials.paint,'風化した層と旧導水橋'));
const ps=new T.Shape();
for(let i=0;i<78;i++){
 const a=i*TAU/77,c=Math.cos(a),t=Math.sin(a),k=.989+.031*Math.sin(a*5)+.020*Math.cos(a*9);
 const z=-113+t*52*k,x=-50-(z+114)*.066+c*61*k;if(!i)ps.moveTo(x,-z);else ps.lineTo(x,-z);
}
const lakeMat=new T.ShaderMaterial({
 uniforms:{clock:materials.uniforms.clock,light:materials.uniforms.skyLow,deep:{value:new T.Color(0x385f64)}},
 vertexShader:'varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}',
 fragmentShader:[
 'varying vec3 wp;uniform float clock;uniform vec3 light,deep;',
 'void main(){vec3 eye=normalize(cameraPosition-wp);',
 'float ribbon=sin(wp.z*.76+wp.x*.34+sin(wp.x*.237+clock*.53)*.86+clock*.7);',
 'float grit=sin(wp.z*2.4-wp.x*.74+clock*.84)*sin(wp.x*.88-wp.z*.53-clock*.31);',
 'float fres=pow(1.-max(0.,eye.y),4.);float mid=exp(-.00068*(wp.x+46.)*(wp.x+46.));',
 'vec3 water=mix(deep*.78,deep*1.79,mid*.66+.25);water=mix(water,light*.68,fres*.56);',
 'water+=light*.10*smoothstep(.45,.99,.74*ribbon+.26*grit)*(.2+.8*mid);',
 'water+=light*.12*fres*exp(-.099*abs(wp.x+42.+(wp.z+128.)*.31+sin(wp.x*.198+clock*.6)*.28));',
 'water=mix(water,light*.70,1.-exp(-.000012*distance(cameraPosition,wp)*distance(cameraPosition,wp)));',
 'gl_FragColor=vec4(water,1.);','#include <colorspace_fragment>','}'].join('\n')
});
const lake=new T.Mesh(new T.ShapeGeometry(ps),lakeMat);lake.rotation.x=-Math.PI/2;lake.position.y=.72;scene.add(lake);

const gate=new T.Group();scene.add(gate);const parts=[];
function rubble(x,y,z,rx,h,rz,seed,j){
 const block=new Batch();rock(block,0,-.36,0,rx,h,rz,seed);
 const m=block.mesh(materials.paint,'崩れた岩');m.position.set(x,y,z);gate.add(m);
 parts.push({m,y,x,z,dir:Math.sign(x),speed:1.5+rn()*2.5,fall:-1,j});
}
// Offset slabs break the skyline of the heap instead of stacking in towers.
const fallShape=[
 [-4.75,-11.5,0,1.92,3.17,2.30,-.49],[-2.81,-9.1,.06,1.78,2.64,2.11,.36],
 [-.31,-10.3,0,2.55,2.77,2.37,-.28],[2.39,-9.3,.1,1.81,2.88,2.32,.49],
 [4.52,-11.7,0,2.19,3.35,2.18,-.34],[-3.18,-12.3,1.64,2.01,2.96,1.95,.38],
 [-.91,-12.7,2.27,2.18,3.01,2.06,-.48],[1.80,-11.5,1.72,2.02,2.64,1.67,-.61],
 [2.97,-13.14,2.16,1.91,2.78,1.73,.56],[-2.0,-10.29,.95,1.71,2.13,1.35,.77],
 [.19,-8.95,.4,1.27,1.68,1.28,-.38],[3.02,-8.6,0,1.65,1.21,1.21,.39]
];
for(const [i,[x,z,y,w,h,l,tilt]] of fallShape.entries()){
 rubble(x,high(x,z)+y,z,w,h,l,421+i,y>1.25?2:0);
 parts.at(-1).m.rotation.set(.3*Math.cos(i),.4*Math.sin(i*8),tilt);
}
for(let i=0;i<13;i++){const x=(rn()-.5)*8.6,z=-7.9+rn()*1.84;rubble(x,high(x,z),z,.34+rn()*.5,.52+rn()*.33,.38+rn()*.54,825+i,0);}
// Ground excavation already removed the blocking rocks in the linked preview.
gate.visible=false;
const dustPos=new Float32Array(110*3),a0=new Float32Array(110),dustG=new T.BufferGeometry();
dustG.setAttribute('position',new T.BufferAttribute(dustPos,3));dustG.setAttribute('opacity',new T.BufferAttribute(a0,1));
const dust=new T.Points(dustG,new T.ShaderMaterial({
 transparent:true,depthWrite:false,
 vertexShader:'attribute float opacity;varying float a;void main(){a=opacity;vec4 p=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(74.,135./max(1.,-p.z));}',
 fragmentShader:'varying float a;void main(){float r=distance(gl_PointCoord,vec2(.5));gl_FragColor=vec4(.74,.56,.38,a*(1.-smoothstep(.045,.5,r))*.63);}'
}));dust.frustumCulled=false;scene.add(dust);
const sparks=Array.from(a0,()=>({x:(rn()-.5)*7.2,z:-9.7+rn()*3.2,y:rn()*3.9,u:(rn()-.5)*2.1,v:.42+rn()*1.9,w:.74+rn()*1.31,t0:rn()*.35}));
let puff=-100,note='',until=0;
function prompt(txt,d){note=txt;until=s.time+d;}
function canDig(){return s.digs<2&&s.z<=-1.1&&s.z>=-7.5&&Math.abs(s.speed)<1.2;}
function dig(){
 if(!canDig())return;
 const n=++s.digs;puff=s.time;
 for(const [i,p] of parts.entries())if(p.fall<0&&(n===2||p.j>=2||i%7===2))p.fall=s.time+.032*(i%6);
 prompt(n===1?'岩が崩れた。残った土砂をどけよう。':'抜け道が開いた。前進して峠を抜ける。',n===1?2.5:3.4);
}
function animateGate(){
 for(const p of parts){
  if(p.fall<0)continue;const t=s.time-p.fall;if(t<0)continue;
  const m=p.m;m.position.x=p.x+p.dir*(1.9*t+.22*t*t);m.position.z=p.z+t*p.speed;
  m.position.y=Math.max(high(m.position.x,m.position.z)+(p.j?-.94:-.08),p.y-4.8*t*t+(p.j?.17:.52)*t);
  m.rotation.set(.57*t,.37*t*p.dir,.72*t*p.dir);
  m.scale.setScalar(1-smooth(.72,1.48,t));m.visible=t<1.48;
 }
 dust.visible=s.time-puff<1.73;
 if(dust.visible){
  for(let i=0;i<sparks.length;i++){const k=sparks[i],t=s.time-puff-k.t0,j=i*3;
   a0[i]=smooth(0,.17,t)*(1-smooth(.38,1.37,t))*.23;
   dustPos[j]=k.x+k.u*Math.max(0,t);dustPos[j+1]=high(k.x,k.z)+k.y+k.v*Math.max(0,t);dustPos[j+2]=k.z+k.w*Math.max(0,t);
  }
  dustG.attributes.position.needsUpdate=true;dustG.attributes.opacity.needsUpdate=true;
 }
}

const kit=forge(T),vehEnv={uNoise:{value:noiseAtlas(T)},uDay:{value:light},uThermal:{value:0}};
const art=buildCart(kit,surface(T,vehEnv,.27,.59));kit.clear();scene.add(art.car);
const contact=new T.Mesh(new T.PlaneGeometry(4.04,6.27),new T.ShaderMaterial({
 transparent:true,depthWrite:false,
 vertexShader:'varying vec2 q;void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'varying vec2 q;void main(){gl_FragColor=vec4(.055,.043,.049,(1.-smoothstep(.09,1.,dot(q,q)))*.46);}'
}));contact.rotation.x=-Math.PI/2;contact.renderOrder=1;scene.add(contact);
function plantable(x,z){
 const dx=(high(x+1.0,z)-high(x-1.0,z))*.5,dz=(high(x,z+1.0)-high(x,z-1.0))*.5;
 return Math.hypot(dx,dz)<.62;
}
async function trees(){
 const {scene:source}=await new GLTFLoader().loadAsync(new URL('./assets/trees.glb',import.meta.url).href),forest=[],birches=[];
 for(let i=0;i<325;i++){
  const z=-40-rn()*188,x=(rn()<.54?-1:1)*(14+rn()*115),h=high(x,z);
  if(h<2.4||h>41||Math.abs(x-road(z))<13||shore(x,z)<1.11||!plantable(x,z))continue;
  (i%4?forest:birches).push({x,z,h,angle:rn()*TAU,s:.49+rn()*.66});
 }
 for(const [x,z,f] of [[-12,-53,.6],[18,-61,.58],[-12,-64,.57],[24,-80,.62],[34,-84,.65],[-13,-98,.64],[35,-102,.72],
   [34,-133,.8],[45,-145,.9],[29,-150,.66],[-5,-165,.78],[2,-169,.58],[-25,-173,1]])
   if(high(x,z)>1.1&&Math.abs(x-road(z))>13&&plantable(x,z))forest.push({x,z,h:high(x,z),angle:rn()*TAU,s:f});
 const m=new T.Matrix4(),p=new T.Vector3(),q=new T.Quaternion(),v=new T.Vector3(),up=new T.Vector3(0,1,0);
 source.traverse(o=>{
  if(!o.isMesh||!['_LOD','_Trunk','_Leaves'].some(x=>o.name.endsWith(x)))return;
  const cedar=o.name.startsWith('TreeCedar'),birch=o.name.startsWith('TreeBirch');if(!cedar&&!birch)return;
  const items=cedar?forest:birches,lod=o.name.endsWith('_LOD');
  const list=items.filter(k=>lod?k.z<-85||Math.abs(k.x)>38:k.z>=-85&&Math.abs(k.x)<=38);if(!list.length)return;
  const ob=new T.InstancedMesh(o.geometry,new T.MeshLambertMaterial({map:o.material.map,color:lod?0xe3ca9c:0xe6cea3,
    alphaTest:lod?.23:o.material.transparent?.31:0,side:o.material.side}),list.length);
  for(const [i,a] of list.entries()){m.compose(p.set(a.x,a.h-.06,a.z),q.setFromAxisAngle(up,a.angle),v.setScalar(a.s));ob.setMatrixAt(i,m);}
  scene.add(ob);
 });return true;
}
let treeReady=false;try{treeReady=await trees();}catch(e){console.warn('遠景の木を省きます',e);}
$('#loading').hidden=true;
const held=new Map(),keys=new Set();
const input={KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'};
for(const el of root.querySelectorAll('[data-hold]')){
 el.addEventListener('pointerdown',e=>{e.preventDefault();if(s.finished)return;el.setPointerCapture(e.pointerId);held.set(e.pointerId,el.dataset.hold);el.classList.add('held');});
 for(const k of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(k,e=>{
   held.delete(e.pointerId);if(![...held.values()].includes(el.dataset.hold))el.classList.remove('held');
 });
}
function release(){held.clear();keys.clear();for(const e of root.querySelectorAll('.held'))e.classList.remove('held');}
globalOn('blur',release);document.addEventListener('visibilitychange',()=>{if(document.hidden)release();},sig);
// Rotating can preserve an active PointerEvent capture. Treat it as the
// driver releasing the controls, without changing pose or stored cargo.
globalOn('orientationchange',release);
globalThis.screen?.orientation?.addEventListener?.('change',release,sig);
function turn(){if(s.digs<2||s.turn||s.finished)return;s.face*=-1;s.speed=0;s.turn=true;}
globalOn('keydown',e=>{
 if(!active||e.altKey||e.ctrlKey||e.metaKey)return;
 if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();requestExit();return;}
 if(input[e.code]){e.preventDefault();e.stopImmediatePropagation();if(!s.finished)keys.add(input[e.code]);}
 if(!e.repeat&&e.code==='KeyE')dig();
 if(!e.repeat&&e.code==='KeyQ'){e.preventDefault();e.stopImmediatePropagation();turn();}
},true);
globalOn('keyup',e=>{if(active&&input[e.code]){e.stopImmediatePropagation();keys.delete(input[e.code]);}},true);
$('#dig').addEventListener('click',dig);$('#turn').addEventListener('click',turn);
$('#again').addEventListener('click',()=>{
 if(snowLink?.origin==='snow'){
  if(snowLink.canSwitch('woods')){requestExit();return;}
  const reason=requestExit('woods');if(reason)prompt(reason,4.0);
 }else requestExit();
});
const northStop=()=>Boolean(snowLink&&s.z<=-174&&Math.abs(s.speed)<.5&&!s.turn&&!s.finished);
north?.addEventListener('click',()=>{
 if(!northStop())return;
 if(snowLink.origin==='snow'){requestExit();return;}
 const reason=requestExit('snow');if(reason)prompt(reason,4.0);
});
function drive(dt){
 const k=new Set([...keys,...held.values()]),d=Number(k.has('forward'))-Number(k.has('back')),
  dir=Number(k.has('right'))-Number(k.has('left')),cap=s.digs===2?-177:-5.9;
 if(s.turn){
  const a=s.face===1?0:Math.PI,e=angle(a-s.yaw),lim=dt*2.36;
  if(Math.abs(e)<lim){s.yaw=a;s.turn=false;}else s.yaw=angle(s.yaw+Math.sign(e)*lim);
  s.speed=0;return;
 }
 const aim=d*(d<0?8.3:17.3),dv=(d?9.6:24)*dt;
 s.speed+=clamp(aim-s.speed,-dv,dv);
 const z0=s.z;s.z=clamp(z0-s.speed*s.face*dt,cap,11.5);
 if(s.z!==z0-s.speed*s.face*dt)s.speed=0;
 const lat=dir*s.face*dt*Math.min(3.69,Math.abs(s.speed)*.51);
 s.side=clamp(s.side+lat,-3.4,3.4);s.x=road(s.z)+s.side;s.distance+=Math.hypot(s.z-z0,lat);
 if(s.z<-31&&!s.seen){s.seen=true;prompt('風鳴りの盆地。池沿いの旧道が続いている。',3.7);}
 if(s.z<-96)s.movedDeep=true;
 if(s.z>=8&&s.movedDeep){
  s.finished=true;release();
  if(snowLink?.origin==='snow'){
   const limit=snowLink.canSwitch('woods');
   $('#finished-title').textContent=limit?'西の林道口で停止した':'西の林道口に着いた';
   $('#finished p').textContent=limit?limit:'停車地点から既存の林道へ戻れる。';
   $('#again').textContent=limit?'来た雪道へ戻る':'西の林道へ出る';
  }
  $('#finished').hidden=false;$('#again').focus({preventScroll:true});
 }
}
const set=(q,text)=>{const el=$(q);if(el.textContent!==text)el.textContent=text;};
function ui(){
 $('#dig').hidden=!canDig();$('#turn').hidden=s.digs!==2||s.finished||s.z>-4;
 if(s.digs<2){
  set('#place','崩れた旧峠');set('#caption',s.digs?'土砂の撤去　1 / 2':'土砂で道が途切れている');
  set('#trip',s.z>-2?'掘れる所まで '+Math.ceil(s.z+2)+' m':'閉鎖');
  if(s.time>=until&&canDig())prompt('停止中に「土砂を掘る」。',1);
 }else{
  set('#place',s.seen?'風鳴りの盆地':'開いた旧峠');
  set('#caption',s.z<-92?'水辺の旧道 ｜ 峠口へ戻れる':s.seen?'池沿いの道を進む':'崩れた抜け道が通れる');
  set('#trip',s.z>-2?'峠口':'峠口まで '+Math.round(11.5-s.z)+' m');
 }
 if(north)north.hidden=!northStop();
 $('#prompt').hidden=s.time>=until||s.finished;if(!$('#prompt').hidden)set('#prompt',note);
}
function rear(){
 const z=s.z,x=s.x,y=high(x,z),p=Math.atan2(high(road(z-1.35),z-1.35)-high(road(z+1.35),z+1.35),2.7)*s.face;
 const dx=(road(z+.58)-road(z-.58))/1.16;
 const f=s.heading=s.yaw-Math.atan(dx);
 art.car.position.set(x,y+.03,z);art.car.rotation.set(p,-f,0,'YXZ');
 contact.position.set(x,y+.06,z);art.update({distance:s.distance,speed:s.speed,steering:0,chassis:'cart',armor:'bare'});
 const outward=z<-17&&s.face===1,wide=smooth(14,37,-z)*(1-smooth(123,160,-z)),narrow=camera.aspect<.8;
 const dist=(narrow?10.9:10.1)+wide*2.2,oz=z+Math.cos(f)*dist;
 const center=road(oz),ox=clamp(x-Math.sin(f)*dist+(narrow?.22:1.08),center-2.8,center+2.8);
 const h=(narrow?4.6:4.25)+wide*(narrow?2.25:2.16);
 camera.position.set(ox,Math.max(y,high(ox,oz)*.95)+h,oz);
 const az=f-(outward?(narrow?.285:.40)*wide:0);
 camera.lookAt(x+Math.sin(az)*17,y+1.2+wide*.45,z-Math.cos(az)*17);
}
let last=0;
function redraw(now){
 if(!active||discarded)return;
 raf=requestAnimationFrame(redraw);if(document.hidden){last=0;return;}
 const dt=last?Math.min(.04,(now-last)/1000):0;last=now;s.time+=dt;
 if(!s.finished)drive(dt);
 animateGate();rear();ui();
 day.x=s.x;day.z=s.z;day.speed=s.speed;day.heading=s.heading;day.time=s.time;materials.update(day,camera);renderer.render(scene,camera);
}
let wasPortrait=null;
function resize(){
 const w=innerWidth,h=innerHeight,tall=w<h;
 if(wasPortrait!==null&&wasPortrait!==tall)release();
 wasPortrait=tall;camera.aspect=w/h;camera.fov=tall?69:51;camera.updateProjectionMatrix();
}
globalOn('resize',resize);resize();
function dispose(){
 if(discarded)return;
 discarded=true;active=false;lifecycle.abort();cancelAnimationFrame(raf);release();
 // The local cart noise is installed by onBeforeCompile, not exposed in material.uniforms.
 const geo=new Set(),mat=new Set(),tex=new Set([vehEnv.uNoise.value]);
 scene.traverse(o=>{
  if(o.geometry)geo.add(o.geometry);
  for(const m of (o.material?(Array.isArray(o.material)?o.material:[o.material]):[])){
   mat.add(m);
   for(const v of Object.values(m))if(v?.isTexture)tex.add(v);
   for(const v of Object.values(m.uniforms||{}))if(v?.value?.isTexture)tex.add(v.value);
  }
 });
 for(const v of geo)v.dispose();
 for(const v of mat)v.dispose();
 for(const v of tex)v.dispose();
}
return { start(){if(discarded||active)return;active=true;raf=requestAnimationFrame(redraw);}, dispose };
}
