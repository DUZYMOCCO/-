import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../03_field/vendor/three.module.min.js';
import {isBlocked,roadDistance,terrainAt} from '../../03_field/world.js';
import {makeState,tick} from '../../03_field/travel.js';
import {createRouteWatch,createLeafRoutePlan} from './leaf-route-core.js';
import {openLeafDriveRequest} from './leaf-route-drive.js';
import {addWildernessTrack,createWildernessPlan,mayEnterWilderness,observeWilderness} from './leaf-wilderness.js';

const plan=createWildernessPlan(), dt=1/60;
const point=at=>({x:plan.from.x+(plan.to.x-plan.from.x)*at/plan.length,
 z:plan.from.z+(plan.to.z-plan.from.z)*at/plan.length,dt,speed:12});
const run=(watch,from,to)=>{
 const n=Math.ceil(Math.abs(to-from)*5);
 for(let i=0;i<=n;i++){observeWilderness(watch,point(from+(to-from)*i/Math.max(1,n)));}
 return watch;
};

test('branch starts on the existing road and crosses only dry ground, separate from the old portal',()=>{
 assert.equal(roadDistance(plan.from.x,plan.from.z)<.02,true);
 assert.equal(plan.length,75);
 assert.ok(Math.hypot(plan.gate.x-414,plan.gate.z+312)>100);
 for(let at=0;at<=plan.length;at+=.5){
  const p=point(at);
  assert.equal(isBlocked(p.x,p.z,3.4,{treads:true}),false);
  assert.notEqual(terrainAt(p.x,p.z).type,'shallow');
 }
 assert.equal(createWildernessPlan({blocked:()=>true}),null);
 assert.deepEqual(createLeafRoutePlan().gate,{x:414,z:-312,r:9});
});

test('normal vehicle physics actually drives the dry spur outbound and can return on the same way',()=>{
 const s=makeState(),w=createRouteWatch(plan),dz=plan.to.z-plan.from.z,dx=plan.to.x-plan.from.x;
 Object.assign(s,{x:plan.from.x,z:plan.from.z,heading:Math.atan2(dx,-dz),atHome:false,departed:true,
  cargo:3,cargoGoods:{salt:1},driveProfile:{...s.driveProfile,armor:'patch'}});
 let frame=0, enterAt;
 for (;frame<1300;frame++){
  tick(s,{drive:1},dt);
  observeWilderness(w,{...s,dt});
  if(mayEnterWilderness(w,s)){enterAt=frame;break;}
 }
 assert.ok(enterAt>0);
 const at={x:s.x,z:s.z,h:s.heading,cargo:s.cargo,goods:{...s.cargoGoods},profile:s.driveProfile};
 const launch=openLeafDriveRequest(w,'ginkgo',s.driveProfile);
 assert.equal(launch.ok,true);
 assert.match(launch.src,/leaf=ginkgo.*armor=patch/);
 assert.deepEqual({x:s.x,z:s.z,h:s.heading,cargo:s.cargo,goods:s.cargoGoods,profile:s.driveProfile},at);
 assert.equal(s.cargo,3);
 assert.deepEqual(s.cargoGoods,{salt:1});
 s.heading+=Math.PI;s.speed=0;
 let returned=false;
 for (let i=0;i<1300;i++){
  tick(s,{drive:1},dt);observeWilderness(w,{...s,dt});
  assert.equal(mayEnterWilderness(w,s),false);
  if(Math.hypot(s.x-plan.from.x,s.z-plan.from.z)<4){returned=true;break;}
 }
 assert.equal(returned,true);
});

test('a teleport, starting near the gate, or entering from the far side does not count',()=>{
 const jump=createRouteWatch(plan);
 run(jump,0,20);observeWilderness(jump,point(plan.length));
 assert.equal(jump.rejectedJumps,1);assert.equal(jump.arrived,false);
 assert.equal(run(createRouteWatch(plan),plan.length-7,plan.length).arrived,false);
 assert.equal(run(createRouteWatch(plan),plan.length+15,plan.length).arrived,false);
});

test('skipping the lane or picking up after a large wrong-way retreat does not count',()=>{
 const w=run(createRouteWatch(plan),0,36);
 assert.equal(w.armed,true);
 run(w,36,25);
 assert.equal(w.armed,false);
 run(w,25,plan.length);
 assert.equal(w.arrived,false);
 const off=run(createRouteWatch(plan),0,15);
 observeWilderness(off,{...point(15),x:point(15).x+14});
 run(off,15,plan.length);
 assert.equal(off.arrived,false);
});

test('auto entry is refused under another screen, in automatic driving, and in invalid player modes',()=>{
 const w=run(createRouteWatch(plan),0,plan.length);
 assert.equal(w.arrived,true);
 assert.equal(mayEnterWilderness(w,{speed:12}),true);
 for(const key of ['paused','otherScreen','autoDriving'])assert.equal(mayEnterWilderness(w,{speed:12},{[key]:true}),false);
 for(const state of [{speed:0},{speed:-1},{speed:12,disabled:true},{speed:12,evacuationMode:'foot'}]){
  assert.equal(mayEnterWilderness(w,state),false);
 }
});

test('visual trail is one disposable draw object',()=>{
 const scene=new T.Scene(), remove=addWildernessTrack(scene,plan);
 assert.equal(scene.children.length,1);
 assert.ok(scene.children[0].geometry.attributes.position.count>100);
 assert.equal(scene.children[0].isMesh,true);
 let disposed=0;scene.children[0].geometry.addEventListener('dispose',()=>disposed++);
 scene.children[0].material.addEventListener('dispose',()=>disposed++);
 remove();assert.equal(scene.children.length,0);assert.equal(disposed,2);
});

test('field plugin opens the existing child once and restores the parent in place',async()=>{
 const {installLeafRoute}=await import('./leaf-route-plugin.js');
 const handlers=new Map(), doc={};let opened=0;
 class El{
  constructor(tag){this.tag=tag;this.children=[];this.attrs=new Map();this.hidden=false;}
  setAttribute(k,v){this.attrs.set(k,String(v));}
  getAttribute(k){return this.attrs.get(k)??null;}
  append(...nodes){for(const child of nodes){child.parentNode=this;this.children.push(child);}}
  removeChild(child){this.children=this.children.filter(n=>n!==child);child.parentNode=null;}
  addEventListener(){}
  focus(){doc.activeElement=this;}
 }
 const hud=new El('hud'),canvas=new El('canvas');
 Object.assign(doc,{body:new El('body'),createElement:tag=>{if(tag==='iframe')opened++;return new El(tag);},
  querySelector:id=>id==='#field-view'?canvas:id==='#field-hud'?hud:null});
 const host={state:{...point(0),heading:.4,cargo:7,cargoGoods:{salt:3},driveProfile:{chassis:'skiff',armor:'shell'}},
  scene:new T.Scene(),paused:false,on(type,cb){handlers.set(type,cb);return ()=>handlers.delete(type);},
  setPaused(value){this.paused=value;}};
 const handle=installLeafRoute(host,{doc,wilderness:true,drive:true});
 const step=at=>{Object.assign(host.state,point(at));handlers.get('step')?.({state:host.state,dt});};
 let t=0;
 do { step(t);t+=.2; } while(!handle.sceneryOpen && t<=75);
 assert.equal(doc.body.children[0].hidden,true);
 assert.equal(handle.sceneryOpen,true);assert.equal(handle.activeKind,'ginkgo');
 assert.equal(host.paused,true);assert.equal(hud.inert,true);
 const p=handle.snapshot().entryPose;const car=handle.snapshot().vehicle;
 assert.equal(car.armor,'shell');assert.equal(car.chassis,'skiff');
 assert.equal(handle.closeScenery(),true);
 assert.equal(host.paused,false);assert.equal(hud.inert,false);assert.equal(handle.snapshot().samePlace,true);
 assert.deepEqual(p,{x:host.state.x,z:host.state.z,heading:.4});
 assert.equal(host.state.cargo,7);assert.deepEqual(host.state.cargoGoods,{salt:3});
 step(t);step(t+.2);
 assert.equal(opened,1);
 handle.dispose();
 assert.equal(host.scene.children.length,0);
 assert.equal(doc.body.children.length,0);
});
