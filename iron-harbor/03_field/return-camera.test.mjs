import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeState,tick,turnAround} from './travel.js';
import {introRide,startIntroRide,installIntroRide} from './ponco-intro.js';
import {combatRide} from './ponco-combat.js';
import {createPassengerViewOwnership} from '../04_encounters/seat-aim.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');

test('passenger view ownership only remembers a drive-to-seat auto change and never overwrites a change',()=>{
  const owned=createPassengerViewOwnership();
  assert.equal(owned.pending,null);
  assert.equal(owned.claim('main','secondary'),false);
  assert.equal(owned.pending,null);
  assert.equal(owned.claim('drive','main'),true);
  assert.deepEqual(owned.pending,{from:'drive',to:'main'});
  assert.equal(owned.take('secondary'),null);
  assert.equal(owned.pending,null);
  assert.equal(owned.claim('drive','main'),true);
  assert.equal(owned.take('main'),'drive');
  assert.equal(owned.pending,null);
  assert.equal(owned.take('main'),null);
  assert.equal(owned.claim('drive','main'),true);
  owned.cancel();
  assert.equal(owned.take('main'),null);
});

test('first PONCO auto-collection from the drive view never changes the view through arrival or re-departure',()=>{
  const s=makeState();
  s.crewView='drive';
  const ride=introRide(s,{turn:()=>turnAround(s),notify:()=>{}});
  assert.equal(ride.start(),true);
  for(let i=0;i<60*200&&ride.mode!=='off';i++)tick(s,ride.input({}),1/60,()=>{});
  assert.equal(ride.mode,'off');
  assert.equal(s.stage,'home');
  assert.equal(s.returns,1);
  assert.deepEqual(s.delivered,{'鉄片':2});
  assert.equal(ride.restartable,true);
  assert.equal(s.crewView,'drive');
  assert.equal(startIntroRide(ride,()=>{}),true);
  assert.equal(s.crewView,'drive');
});

function handoverRig(view='drive'){
  const s=Object.assign(makeState(),{crewView:view,x:0,z:-45,heading:0,speed:0,stage:'salvage',
    atHome:false,departed:true,destination:null,hold:null,tier:0,disabled:false,
    evacuationMode:'vehicle',turnTarget:null,time:0,blockageTime:0,lastImpact:-10});
  const ownership=createPassengerViewOwnership();
  const cycle=()=>{
    ownership.cancel();
    const list=['drive','main','secondary','turret'];
    s.crewView=list[(list.indexOf(s.crewView)+1)%list.length];
    return s.crewView;
  };
  const prefer=()=>{
    if(s.crewView!=='drive')return false;
    const from=s.crewView;
    cycle();
    return s.crewView!==from&&ownership.claim(from,s.crewView);
  };
  const release=()=>{
    const view=ownership.take(s.crewView);
    if(!view)return false;
    s.crewView=view;
    return true;
  };
  return {s,ownership,cycle,prefer,release,combat:combatRide(s)};
}

test('combat handover restores drive when the automatic seat view is still owned',()=>{
  const r=handoverRig('drive');
  assert.equal(r.combat.start(),true);
  assert.equal(r.prefer(),true);
  assert.deepEqual(r.ownership.pending,{from:'drive',to:'main'});
  assert.equal(r.s.crewView,'main');
  const raw={drive:-.7};
  assert.equal(r.combat.input(raw),raw);
  assert.equal(r.combat.active,false);
  assert.equal(r.release(),true);
  assert.equal(r.s.crewView,'drive');
});

test('combat handover restores drive on a brake stop and on arrival while still active',()=>{
  const blocked=handoverRig('drive');
  assert.equal(blocked.combat.start(),true);
  assert.equal(blocked.prefer(),true);
  blocked.s.blockageTime=.19;
  assert.deepEqual(blocked.combat.input({}),{brake:true});
  assert.equal(blocked.combat.active,false);
  assert.equal(blocked.release(),true);
  assert.equal(blocked.s.crewView,'drive');

  const arriving=handoverRig('drive');
  assert.equal(arriving.combat.start(),true);
  assert.equal(arriving.prefer(),true);
  assert.equal(arriving.release(),true);
  assert.equal(arriving.s.crewView,'drive');
  arriving.combat.stop();
  assert.equal(arriving.release(),false);
  assert.equal(arriving.s.crewView,'drive');
});

test('a manual view choice during combat cancels the return even when the player cycles back',()=>{
  const r=handoverRig('drive');
  assert.equal(r.combat.start(),true);
  assert.equal(r.prefer(),true);
  assert.equal(r.s.crewView,'main');
  assert.equal(r.cycle(),'secondary');
  assert.equal(r.ownership.pending,null);
  assert.equal(r.cycle(),'turret');
  assert.equal(r.cycle(),'drive');
  assert.equal(r.cycle(),'main');
  r.combat.stop();
  assert.equal(r.release(),false);
  assert.equal(r.s.crewView,'main');
});

test('seat views the player chose before combat are never overwritten on stop or arrival',()=>{
  for(const chosen of ['main','secondary','turret']){
    const r=handoverRig(chosen);
    assert.equal(r.combat.start(),true);
    assert.equal(r.prefer(),false);
    assert.equal(r.ownership.pending,null);
    assert.equal(r.s.crewView,chosen);
    r.combat.stop();
    assert.equal(r.release(),false);
    assert.equal(r.s.crewView,chosen);
  }
});

test('field host keeps the temporary passenger view and restores it only while unchanged',()=>{
  const field=read('./field.js');
  assert.ok(field.includes("import {seatView,mainSeat,turretSeat,createPassengerViewOwnership} from '../04_encounters/seat-aim.js';"));
  assert.ok(field.includes('const passengerView=createPassengerViewOwnership();'));
  assert.match(field,/preferPassengerView\(\)\{[\s\S]*?passengerView\.claim\(from,state\.crewView\)/);
  assert.match(field,/releasePassengerView\(\)\{[\s\S]*?passengerView\.take\(state\.crewView\)/);
  assert.match(field,/cycleCrewView\(\)\{\s*passengerView\.cancel\(\);/);
  assert.ok(field.includes('host.releasePassengerView();'),'entering the town seat releases an owned auto view first');
});

test('combat entrance is the only automatic view switch and releases it on stop or arrival',()=>{
  const src=read('./ponco-intro.js');
  const b=src.slice(src.indexOf("b.addEventListener('click'"),src.indexOf("host.setIntroInput"));
  assert.ok(b.includes('startIntroRide(ride'));
  assert.ok(!b.includes('preferPassengerView'));
  const seat=src.slice(src.indexOf('seatTap(combatButton'),src.indexOf('if(eligible)'));
  assert.ok(seat.includes('if(combat.start()){host.preferPassengerView();'));
  assert.ok(seat.includes('host.releasePassengerView?.()'));
  assert.ok(src.includes("if(e.type==='return'||e.type==='arrive'||e.type==='workshop'||e.type==='fast-travel')host.releasePassengerView?.();"));
  assert.ok(src.includes('if(combatWasActive&&!combat.active)host.releasePassengerView?.();'));
  assert.ok(src.includes("if(was&&!combat.active)host.releasePassengerView?.();"));
});

function fakeElement(tag){
  const listeners=new Map();
  const el={tag,listeners,children:[],dataset:{},style:{},hidden:false,textContent:'',
    id:'',className:'',type:'',disabled:false,ariaPressed:null,
    addEventListener(type,fn){const list=listeners.get(type)??[];list.push(fn);listeners.set(type,list);},
    removeEventListener(){},
    setAttribute(k,v){el[k]=v;},
    getAttribute(k){return el[k];},
    append(...nodes){el.children.push(...nodes);},
    remove(){},
    contains(){return true;},
    setPointerCapture(){},
    releasePointerCapture(){},
    fire(type,event={}){
      for(const fn of listeners.get(type)??[])fn({preventDefault(){},...event});
    }};
  return el;
}

test('installIntroRide leaves the intro trip view alone and restores only the auto-changed combat view',()=>{
  const previous={document:globalThis.document,addEventListener:globalThis.addEventListener,removeEventListener:globalThis.removeEventListener};
  const had=k=>Object.hasOwn(globalThis,k);
  const seatTools=fakeElement('div'),hud=fakeElement('main');
  const document={
    hidden:false,
    createElement:tag=>fakeElement(tag),
    querySelector(selector){
      if(selector==='.adventure-seat-tools')return seatTools;
      if(selector==='#field-hud')return hud;
      if(selector==='#field-turn')return null;
      return null;
    },
    addEventListener(){},
    removeEventListener(){},
    elementFromPoint(){return {};},
  };
  globalThis.document=document;
  globalThis.addEventListener=()=>{};
  globalThis.removeEventListener=()=>{};

  const s=makeState();
  const listeners=new Map();
  const toasts=[];
  const ownership=createPassengerViewOwnership();
  let introInput=null,preferCalls=0,releaseCalls=0;
  const host={
    state:s,
    get paused(){return false;},
    toast:(text)=>toasts.push(text),
    turnAround:()=>turnAround(s),
    setIntroInput(fn){introInput=fn;},
    on(key,fn){const set=listeners.get(key)??new Set();set.add(fn);listeners.set(key,set);return()=>set.delete(fn);},
    preferPassengerView(){
      preferCalls++;
      if(s.crewView!=='drive')return false;
      const from=s.crewView;
      host.cycleCrewView();
      return s.crewView!==from&&ownership.claim(from,s.crewView);
    },
    cycleCrewView(){
      ownership.cancel();
      const list=['drive','main','secondary','turret'];
      s.crewView=list[(list.indexOf(s.crewView)+1)%list.length];
      return s.crewView;
    },
    releasePassengerView(){
      releaseCalls++;
      const view=ownership.take(s.crewView);
      if(!view)return false;
      s.crewView=view;
      return true;
    },
  };
  const emit=(key,payload)=>{for(const fn of listeners.get(key)??[])fn(payload);};
  const frame=(input={})=>{
    const next=introInput?introInput(input):input;
    tick(s,next,1/60,event=>emit('event',event));
    emit('render',{dt:1/60,state:s});
  };
  const cleanup=installIntroRide(host,{revision:0,returns:0});
  try{
    const b=hud.children.find(el=>el.id==='ponco-intro-drive');
    const combatButton=seatTools.children.find(el=>'poncoCombat' in el.dataset);
    assert.ok(b&&combatButton,'intro and combat controls are mounted');
    s.crewView='drive';
    b.fire('click');
    for(let i=0;i<60*200&&!(s.stage==='home'&&s.returns===1&&b.textContent==='PONCOで再出発');i++)frame();
    assert.equal(s.stage,'home');
    assert.equal(s.returns,1);
    assert.deepEqual(s.delivered,{'鉄片':2});
    assert.equal(s.crewView,'drive');
    assert.equal(preferCalls,0);
    assert.equal(ownership.pending,null);
    assert.equal(b.textContent,'PONCOで再出発');

    const reset=(extra={})=>Object.assign(s,{x:0,z:-45,heading:0,speed:0,steering:0,drift:0,time:0,
      stage:'salvage',atHome:false,departed:true,passed:true,destination:null,hold:null,cargo:0,
      cargoGoods:{},hasPickedParts:false,digCargo:{},sourced:[],returns:1,delivered:{'鉄片':2},
      turnTarget:null,tier:0,thermal:false,disabled:false,evacuationMode:'vehicle',townSeat:false,
      blockageTime:0,lastImpact:-10,crewView:'drive',...extra});

    reset();
    combatButton.fire('click',{detail:1});
    assert.equal(s.crewView,'main');
    assert.equal(preferCalls,1);
    assert.equal(introInput({drive:1}).drive,1);
    assert.equal(s.crewView,'drive');

    reset();
    combatButton.fire('click',{detail:1});
    assert.equal(s.crewView,'main');
    emit('event',{type:'return',marker:{id:'workshop'}});
    assert.equal(s.crewView,'drive');
    combatButton.fire('click',{detail:1});
    assert.equal(s.crewView,'drive');

    reset();
    combatButton.fire('click',{detail:1});
    assert.equal(s.crewView,'main');
    host.cycleCrewView();
    assert.equal(s.crewView,'secondary');
    host.cycleCrewView();host.cycleCrewView();host.cycleCrewView();
    assert.equal(s.crewView,'main');
    combatButton.fire('click',{detail:1});
    assert.equal(s.crewView,'main');

    reset({crewView:'secondary'});
    const before=preferCalls;
    combatButton.fire('click',{detail:1});
    assert.equal(preferCalls,before+1);
    assert.equal(s.crewView,'secondary');
    combatButton.fire('click',{detail:1});
    assert.equal(s.crewView,'secondary');
  }finally{
    cleanup();
    for(const [key,value] of Object.entries(previous)){
      if(had(key))globalThis[key]=value;
      else delete globalThis[key];
    }
  }
});
