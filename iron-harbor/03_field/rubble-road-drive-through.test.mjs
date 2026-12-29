import test from 'node:test';
import assert from 'node:assert/strict';
import {makeState,tick} from './travel.js';
import {
  RUBBLE_ROAD_APPROACH,RUBBLE_ROUGH_GATE_RADIUS,RUBBLE_ROAD_SCENE_URL,createRubbleDriveWatch,
  mountRubbleRoadEntry,observeRubbleDrive,rubbleDriveThroughEntry,rubbleRoadEntry,
} from './rubble-road-entry.js';

const a=RUBBLE_ROAD_APPROACH, dt=1/60;
const heading=Math.atan2(a.portal.x-a.road.x,a.road.z-a.portal.z);
const roadState=()=>({...makeState(),...a.road,heading,speed:0,atHome:false,departed:true,hold:null,cargo:5,cargoGoods:{salt:3}});
function run(s,w,input,test,frames=300){
 for(let i=0;i<frames;i++){
  tick(s,input,dt);
  observeRubbleDrive(w,s,dt);
  if(test())return i;
 }
 return -1;
}

test('ordinary drive enters through verified shallows, keeping progress data',()=>{
 const s=roadState(),w=createRubbleDriveWatch();
 const at=run(s,w,{drive:1},()=>rubbleDriveThroughEntry(s,w));
 assert.ok(at>0);
 assert.ok(Math.hypot(s.x-a.portal.x,s.z-a.portal.z)<=RUBBLE_ROUGH_GATE_RADIUS);
 assert.ok(s.speed>0);
 assert.equal(rubbleDriveThroughEntry(s,w).type,'rubble-road-drive-through');
 assert.equal(s.cargo,5);assert.deepEqual(s.cargoGoods,{salt:3});
 assert.equal(new URL(RUBBLE_ROAD_SCENE_URL).searchParams.get('rubble-road-arrival'),'road');
});

test('drive along the old road, start at the portal or jump there: no opening',()=>{
 const s=roadState(),w=createRubbleDriveWatch();
 s.heading=Math.PI/2;
 assert.equal(run(s,w,{drive:1},()=>rubbleDriveThroughEntry(s,w),65),-1);
 const start=createRubbleDriveWatch();
 observeRubbleDrive(start,{x:a.portal.x-.1,z:a.portal.z-.2,speed:5},dt);
 assert.equal(observeRubbleDrive(start,{x:a.portal.x,z:a.portal.z,speed:5},dt),false);
 const jumped=createRubbleDriveWatch();
 observeRubbleDrive(jumped,roadState(),dt);
 observeRubbleDrive(jumped,{...a.portal,speed:20},dt);
 assert.equal(jumped.armed,false);
 assert.equal(rubbleDriveThroughEntry({...s,...a.portal},jumped),null);
});

test('returning inside the gate does not reopen; the driver must go back to the old road',()=>{
 const s=roadState(),w=createRubbleDriveWatch();
 assert.ok(run(s,w,{drive:1},()=>rubbleDriveThroughEntry(s,w))>0);w.entered=true;
 assert.equal(run(s,w,{drive:1},()=>rubbleDriveThroughEntry(s,w),12),-1);
 assert.ok(run(s,w,{drive:-1},()=>Math.hypot(s.x-a.road.x,s.z-a.road.z)<2)>0);
 assert.equal(w.entered,false);
 assert.ok(run(s,w,{drive:1},()=>rubbleDriveThroughEntry(s,w))>0);
});

test('wrong vehicle state, another screen and automatic driving cannot enter',()=>{
 const s=roadState(),w=createRubbleDriveWatch();
 assert.ok(run(s,w,{drive:1},()=>rubbleDriveThroughEntry(s,w))>0);
 for(const key of ['paused','opening','autoDriving'])assert.equal(rubbleDriveThroughEntry(s,w,{[key]:true}),null);
 for(const change of [{townSeat:true},{disabled:true},{evacuationMode:'foot'},{thermal:true},{tier:1},{turnTarget:0}]){
  assert.equal(rubbleDriveThroughEntry({...s,...change},w),null);
 }
 assert.equal(rubbleRoadEntry(roadState())?.type,'rubble-road-enter');
});

function fixture(s){
 const doc={};const events=new Map();
 class El{
  constructor(tag){this.tag=tag;this.children=[];this.ev=new Map();this.isConnected=true;this.attrs=new Map();}
  setAttribute(k,v){this.attrs.set(k,String(v));}
  getAttribute(k){return this.attrs.get(k)??null;}
  addEventListener(k,fn){this.ev.set(k,fn);}
  removeEventListener(k){this.ev.delete(k);}
  append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.isConnected=false;}
  focus(){doc.activeElement=this;}
  showModal(){this.open=true;}
  close(){this.open=false;this.ev.get('close')?.();}
 }
 const canvas=new El('canvas'),dialog=new El('dialog'),slot=new El('div'),title=new El('h2'),close=new El('button'),hud=new El('hud');
 close.textContent='地図へ戻る';
 dialog.querySelector=()=>slot;
 const aux=new El('aux');aux.inert=true;
 const nodes={'#district-view':dialog,'#district-title':title,'#district-close':close,'#field-view':canvas,'#field-hud':hud,'.adventure-tools':aux};
 Object.assign(doc,{body:new El('body'),head:new El('head'),createElement:tag=>new El(tag),querySelector:selector=>nodes[selector]??null});
 const host={state:s,paused:false,autoDriving:false,on(type,fn){events.set(type,fn);return()=>events.delete(type);},setPaused(p){this.paused=p;}};
 let keyAdds=0;
 const stop=mountRubbleRoadEntry(host,{document:doc,window:{addEventListener(){keyAdds++;},removeEventListener(){}},driveThrough:true});
 return {canvas,dialog,slot,close,hud,aux,doc,host,events,stop,keyAdds};
}
function stepLive(g,drive){
 tick(g.host.state,{drive},dt);g.events.get('step')?.({state:g.host.state,dt});
}

test('mounted drive-through has no entry UI and uses the existing child, then returns the untouched parent',()=>{
 const s=roadState(),g=fixture(s);
 assert.equal(g.doc.body.children.length,0);assert.equal(g.keyAdds,0);
 for(let i=0;i<300&&!g.dialog.open;i++)stepLive(g,1);
 assert.equal(g.dialog.open,true);assert.equal(g.host.paused,true);
 assert.equal(g.hud.inert,true);assert.equal(g.aux.inert,true);
 assert.equal(g.slot.children.length,1);
 const target=new URL(g.slot.children[0].src);
 assert.equal(target.pathname,RUBBLE_ROAD_SCENE_URL.pathname);
 assert.equal(target.searchParams.get('rubble-road-arrival'),'road');
 assert.equal(target.searchParams.get('rubble-vehicle'),'1');
 assert.equal(s.speed,0);
 const saved=JSON.stringify(s);
 g.dialog.close();
 assert.equal(g.host.paused,false);assert.equal(g.slot.children.length,0);
 assert.equal(g.hud.inert,false);assert.equal(g.aux.inert,true);
 assert.equal(g.doc.activeElement,g.canvas);
 assert.equal(g.close.textContent,'地図へ戻る');
 assert.equal(JSON.stringify(s),saved);
 for(let i=0;i<12;i++)stepLive(g,1);
 assert.equal(g.dialog.open,false);
 g.stop();assert.equal(g.events.size,0);
});

test('a failed child unpauses and does not repeatedly reopen at the retained point',()=>{
 const s=roadState(),g=fixture(s);
 for(let i=0;i<300&&!g.dialog.open;i++)stepLive(g,1);
 const saved=JSON.stringify(s);
 g.slot.children[0].ev.get('error')();
 assert.equal(g.dialog.open,false);
 assert.equal(g.host.paused,false);
 assert.equal(JSON.stringify(s),saved);
 for(let i=0;i<12;i++)stepLive(g,1);
 assert.equal(g.dialog.open,false);
 g.stop();
});
