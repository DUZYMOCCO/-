import test from 'node:test';
import assert from 'node:assert/strict';
import {makeState} from './travel.js';
import {combatRide} from './ponco-combat.js';
import {createSalvageMeet,SALVAGE_MEET_KEY,SALVAGE_MEET_SEEN,SALVAGE_MEET_DONE} from './salvage-meet.js';
import {createRivalMeet,RIVAL_MEET_KEY} from './rival-meet.js';
import {resumePileRun} from '../integration/road-cargo-checkpoint.js';

// Minimal interruption rig: the same caption slot order as adventure.js.
// PONCO gets the slot first; the rival steps only while the core is not active
// and never on a frame that showed a line.
const memory=()=>{
  const map=new Map();
  return {map,getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v))};
};
const save={revision:1,roadCargo:{version:1,tickets:{salvage:'test:reload'}}};
function pilePose(){
  const s=makeState();
  assert.equal(resumePileRun(save,undefined,s),true);
  assert.equal(s.stage,'return');
  return s;
}
function frame(ponco,rival,pose,dt,quiet=true,available=true){
  const line=ponco.step(pose,dt,available,available&&quiet);
  const rivalAvailable=available&&!ponco.active;
  const rivalLine=rival.step(pose,dt,rivalAvailable,rivalAvailable&&quiet&&!line);
  return line??rivalLine??null;
}
function recorder(){
  const heard=[];let last=null;
  return {
    heard,
    add(line){
      if(line&&line!==last)heard.push(line.speaker);
      last=line;
    },
  };
}
function rideHome(ponco,rival,state,out,quiet=true,seconds=20,speed=13.5){
  for(let t=0;t<seconds&&state.z<-16;t+=1/60){
    state.z+=speed/60;
    out.add(frame(ponco,rival,state,1/60,quiet));
  }
}

test('save reload while waiting on the restored return notice: no same-return replay, core recovers next return, rival follows',()=>{
  const storage=memory();
  // Before reload: the first core line was already shown on this return.
  const before=pilePose(),first=createSalvageMeet(storage);
  assert.equal(first.step(before,1,true,true).speaker,'レン');
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);

  // Save reload restores the same return at the pile; a fresh module resumes.
  const state=pilePose(),ponco=createSalvageMeet(storage),rival=createRivalMeet(storage);
  const out=recorder();
  // The restored pile notice holds the caption slot (4400 ms) while the car waits.
  for(let t=0;t<4.4;t+=1/60)out.add(frame(ponco,rival,state,1/60,false));
  assert.deepEqual(out.heard,[]);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);
  // Notice clears; finish the same return. The line heard before reload must not repeat.
  rideHome(ponco,rival,state,out,true);
  assert.ok(state.z>=-16);
  assert.deepEqual(out.heard,[],'same return after save reload must stay quiet');
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);

  // Next departure and return: the unfinished core recovers once, in order.
  state.stage='outbound';state.atHome=false;state.departed=true;
  for(let i=0;i<10;i++)out.add(frame(ponco,rival,state,1/60,true));
  state.stage='return';state.x=0;state.z=-219;
  for(let i=0;i<60*20&&storage.getItem(SALVAGE_MEET_KEY)!==SALVAGE_MEET_DONE;i++){
    state.z=Math.min(-16,state.z+13.5/60);
    out.add(frame(ponco,rival,state,1/60,true));
  }
  assert.deepEqual(out.heard,['レン','ロック','PONCO']);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);

  // The following return is the rival only (no PONCO replay).
  state.stage='outbound';state.atHome=false;state.z=-190;
  for(let i=0;i<10;i++)out.add(frame(ponco,rival,state,1/60,true));
  state.stage='return';state.x=0;state.z=-202;
  out.heard.length=0;
  rideHome(ponco,rival,state,out,true,30,13.5);
  assert.deepEqual(out.heard,['紅の新米','レン','紅の新米']);
  assert.equal(storage.getItem(RIVAL_MEET_KEY),'seen');
});

test('save reload before the first line still lets the core start once after the notice',()=>{
  const storage=memory(),state=pilePose();
  const ponco=createSalvageMeet(storage),rival=createRivalMeet(storage),out=recorder();
  for(let t=0;t<4.4;t+=1/60)out.add(frame(ponco,rival,state,1/60,false));
  assert.deepEqual(out.heard,[]);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),null);
  rideHome(ponco,rival,state,out,true);
  assert.deepEqual(out.heard,['レン','ロック','PONCO']);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
});

test('auto-driving cancelled midway and restarted skips without repeating; next return is the rival',()=>{
  const storage=memory(),state=makeState();
  Object.assign(state,{x:0,z:-219,heading:Math.PI,atHome:false,departed:true,passed:true,
    stage:'return',destination:null,hold:null});
  const auto=combatRide(state),ponco=createSalvageMeet(storage),rival=createRivalMeet(storage),out=recorder();
  assert.equal(auto.start(),true);
  out.add(frame(ponco,rival,state,.6,true));
  assert.deepEqual(out.heard,['レン']);
  // Cancel the PONCO auto-drive with manual input, then resume it on the same road.
  assert.equal(auto.input({drive:1}).drive,1);
  assert.equal(auto.active,false);
  assert.equal(auto.start(),true);
  // Resuming announces PONCO運転中 (2200 ms), which holds the caption slot.
  for(let t=0;t<2.2;t+=1/60)out.add(frame(ponco,rival,state,1/60,false));
  assert.deepEqual(out.heard,['レン']);
  assert.equal(ponco.active,true);
  for(let t=0;t<20&&storage.getItem(SALVAGE_MEET_KEY)!==SALVAGE_MEET_DONE;t+=1/60)
    out.add(frame(ponco,rival,state,1/60,true));
  assert.deepEqual(out.heard,['レン','ロック','PONCO']);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
  assert.equal(auto.active,true);

  // Next return is the rival once; the finished core stays silent.
  state.stage='outbound';state.atHome=false;
  for(let i=0;i<10;i++)out.add(frame(ponco,rival,state,1/60,true));
  state.stage='return';state.x=0;state.z=-202;out.heard.length=0;
  rideHome(ponco,rival,state,out,true,30,13.5);
  assert.deepEqual(out.heard,['紅の新米','レン','紅の新米']);
  assert.equal(storage.getItem(RIVAL_MEET_KEY),'seen');
});

test('switching to town during the return exchange stays quiet on that return and retries the core next return',()=>{
  const storage=memory(),state=makeState();
  Object.assign(state,{x:0,z:-219,heading:Math.PI,atHome:false,departed:true,passed:true,
    stage:'return',destination:null,hold:null});
  const ponco=createSalvageMeet(storage),rival=createRivalMeet(storage),out=recorder();
  out.add(frame(ponco,rival,state,.6,true));
  assert.deepEqual(out.heard,['レン']);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);

  // Town mode (post seat / underground town): the caption modules are unavailable.
  state.townSeat=true;
  for(let i=0;i<180;i++)out.add(frame(ponco,rival,state,1/60,true,false));
  assert.equal(ponco.active,false);
  assert.equal(rival.active,false);
  assert.deepEqual(out.heard,['レン']);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);

  // Back from town on the same return: no repeat or restart in the same trip.
  state.townSeat=false;
  for(let i=0;i<120;i++)out.add(frame(ponco,rival,state,1/60,true));
  assert.deepEqual(out.heard,['レン']);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);

  // Next departure and return: the unfinished core recovers once.
  state.stage='outbound';state.atHome=false;state.z=-190;
  for(let i=0;i<10;i++)out.add(frame(ponco,rival,state,1/60,true));
  state.stage='return';state.x=0;state.z=-219;out.heard.length=0;
  for(let i=0;i<60*20&&storage.getItem(SALVAGE_MEET_KEY)!==SALVAGE_MEET_DONE;i++){
    state.z=Math.min(-16,state.z+13.5/60);
    out.add(frame(ponco,rival,state,1/60,true));
  }
  assert.deepEqual(out.heard,['レン','ロック','PONCO']);
  assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);

  // Following return: rival only.
  state.stage='outbound';state.atHome=false;state.z=-190;
  for(let i=0;i<10;i++)out.add(frame(ponco,rival,state,1/60,true));
  state.stage='return';state.x=0;state.z=-202;out.heard.length=0;
  rideHome(ponco,rival,state,out,true,30,13.5);
  assert.deepEqual(out.heard,['紅の新米','レン','紅の新米']);
});
