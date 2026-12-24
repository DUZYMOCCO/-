import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RIVAL_MEET,RIVAL_MEET_KEY,createRivalMeet} from './rival-meet.js';
import {SALVAGE_MEET,SALVAGE_MEET_KEY,SALVAGE_MEET_SEEN,SALVAGE_MEET_DONE,createSalvageMeet} from './salvage-meet.js';
const at={x:0,z:-190,stage:'return'},road={x:0,z:-120,stage:'return'},home={x:0,z:20,stage:'home'},stock={x:0,z:-222,stage:'return'},S=RIVAL_MEET.seconds;
const outbound={x:0,z:-190,stage:'outbound'},passSalvage={x:0,z:-190,stage:'salvage'};
function memory(poncoState=SALVAGE_MEET_DONE){const map=new Map();if(poncoState)map.set(SALVAGE_MEET_KEY,poncoState);return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),map};}
// Mirrors adventure.js: PONCO gets the shared caption slot first; the rival steps
// only while the PONCO scene is not active and never on a frame that showed a line.
function makeFrame(ponco,rival){
  return (pose,dt,available=true,quiet=true)=>{
    const line=ponco.step(pose,dt,available,available&&quiet);
    const rivalAvailable=available&&!ponco.active;
    const rivalLine=rival.step(pose,dt,rivalAvailable,rivalAvailable&&quiet&&!line);
    return line??rivalLine??null;
  };
}
// First sortie from the home radius: road out, auto pickup at d<=6.6 from the yard
// (receipt 1800 ms / until turn), stop, turn, drive home. The speeds are chosen so
// departure-to-arrival matches the 35.1 s round trip Astra measured on PC.
function sortie(step,{outSpeed=13.5,backSpeed=11.8,dwell=.9,turn=1,dt=1/60}={}){
  const lines=[];let t=0,z=-20,stage='outbound',last=null,pickupT=null,receiptUntil=null;
  const feed=(z,stage,available,quiet)=>{
    const line=step({x:0,z,stage},dt,available,quiet);
    if(line){if(line!==last)lines.push({speaker:line.speaker,t,z});last=line;}else last=null;
  };
  while(z>-227){
    if(pickupT===null&&Math.hypot(z+222)<=6.6){pickupT=t;stage='return';receiptUntil=t+1.8;} // 鉄片 ×2 回収
    else if(z<-95&&stage!=='return')stage='salvage';
    feed(z,stage,true,!(receiptUntil!==null&&t<receiptUntil));
    z-=outSpeed*dt;t+=dt;
  }
  const dwellEnd=t+dwell;
  while(t<dwellEnd){feed(z,stage,true,!(pickupT!==null&&t<receiptUntil));t+=dt;} // receipt up, no quiet yet
  const turnStart=t; // pressing 切り返し clears the receipt (toast(''))
  while(t<turnStart+turn){feed(z,stage,true,true);t+=dt;}
  while(z<-16){feed(z,stage,true,true);z+=backSpeed*dt;t+=dt;}
  const arrival=t;
  feed(-16,'home',false,false); // arrival receipt and stage 'home'
  return {arrival,lines,pickupT,turnStart};
}
test('the rival waits until the PONCO core exchange is finished, and only meets Ren on the way home',()=>{
 for(const v of [null,SALVAGE_MEET_SEEN]){ // never started, or only the first line heard
  const storage=memory(v),meet=createRivalMeet(storage);
  for(let i=0;i<30;i++)assert.equal(meet.step(at,.5,true,true),null);
  assert.equal(meet.active,false);
  assert.equal(storage.getItem(RIVAL_MEET_KEY),null);
 }
 const storage=memory(),meet=createRivalMeet(storage);
 assert.equal(meet.step(outbound,.5,true,true),null);
 for(let i=0;i<20;i++)assert.equal(meet.step(passSalvage,.5,true,true),null);
 assert.equal(meet.active,false);
 assert.equal(meet.step(at,.5,true,true).speaker,'紅の新米'); // first real way home
});
test('first meeting auto-advances by action without input',()=>{
 const storage=memory(),meet=createRivalMeet(storage);
 const first=meet.step(at,.5,true,true);
 assert.equal(first.speaker,'紅の新米');
 assert.equal(storage.getItem(RIVAL_MEET_KEY),'seen');
 // Same frame-sized ticks return the same line object, so the caption is not re-announced.
 assert.equal(meet.step(at,.1,true,true),first);
 const seen=[first.speaker];
 for(const line of RIVAL_MEET.lines.slice(1)){
   const next=meet.step(at,S,true,true);
   assert.equal(next.speaker,line.speaker);
   seen.push(next.speaker);
 }
 assert.deepEqual(seen,['紅の新米','レン','紅の新米']);
 assert.equal(RIVAL_MEET.lines.length,3);
 assert.equal(meet.step(at,S,true,true),null);
 assert.equal(meet.step(at,S,true,true),null);
});
test('the voice introduction works without the car on screen and keeps the night-road hint',()=>{
 assert.notEqual(RIVAL_MEET_KEY,SALVAGE_MEET_KEY);
 assert.notEqual(RIVAL_MEET_KEY,'iron-harbor:ponco:first-dock:v1');
 const lines=RIVAL_MEET.lines,all=lines.map(l=>l.text).join('');
 assert.equal(lines.length,3);
 assert.equal(lines[0].text,'……あんたがレン？');
 assert.doesNotMatch(all,/赤い車|見えたろ/);
 assert.match(all,/夜の道なら/);assert.match(all,/走ってる/);
 assert.doesNotMatch(all,/空|ランク|登録|少し先|元凶|正体|原因|巨獣|仕業|犯人は|空を(壊|食|喰)/);
 assert.deepEqual([...new Set(lines.map(l=>l.speaker))].sort(),['レン','紅の新米'].sort());
 const rival=lines.filter(l=>l.speaker==='紅の新米').map(l=>l.text);
 assert.equal(rival.filter(t=>/夜の道|走って|慣れて|仕事/.test(t)).length,1); // the experience gap stays a single work hint
 assert.ok(lines.every(l=>l.text.length<=40),lines.map(l=>l.text.length).join(','));
});
test('revisit in the same play and after reload stays quiet',()=>{
 const storage=memory(),first=createRivalMeet(storage);
 assert.equal(first.step(at,.5,true,true).speaker,'紅の新米');
 const reload=createRivalMeet(storage); // same stored flag, fresh state
 assert.equal(reload.step(at,10,true,true),null);
 assert.equal(first.step(home,1,true,true),null);
 assert.equal(first.step(at,20,true,true),null);
});
test('leaving before the first line may retry; leaving mid-scene drops the rest',()=>{
 const a=createRivalMeet(memory());
 assert.equal(a.step(at,.15,true,true),null);
 assert.equal(a.step(at,.15,true,true),null); // still inside the wait
 assert.equal(a.step(road,.3,true,true),null); // left before wait elapsed
 assert.equal(a.step(at,.6,true,true).speaker,'紅の新米');
 assert.equal(a.step(home,1,true,true),null); // arrived home
 assert.equal(a.step(at,20,true,true),null); // no replay after leaving
 const b=createRivalMeet(memory());
 assert.equal(b.step(at,.5,true,true).speaker,'紅の新米');
 assert.equal(b.step(at,S,true,true).speaker,'レン');
 assert.equal(b.step({x:0,z:-215,stage:'return'},.1,true,true),null); // rolled back (wrong way) past the drop floor
 assert.equal(b.step(at,20,true,true),null);
});
test('read-aloud conditions: pause, threat or a receipt before starting does not consume the first return',()=>{
 const meet=createRivalMeet(memory());
 assert.equal(meet.step(at,2,true,false),null); // field message or battle noise
 assert.equal(meet.step(at,2,false,true),null); // paused or threat
 assert.equal(meet.step(road,.1,true,true),null);
 assert.equal(meet.step(at,.6,true,true).speaker,'紅の新米');
});
test('pause mid-scene hides the caption, drops the rest and never repeats a line',()=>{
 const paused=createRivalMeet(memory());
 assert.equal(paused.step(at,.5,true,true).speaker,'紅の新米');
 assert.equal(paused.step(at,.5,false,true),null); // game paused
 assert.equal(paused.active,false);
 assert.equal(paused.step(at,20,true,true),null); // resume: no duplicate, no restart
 assert.equal(paused.step(at,20,true,true),null);
});
test('a receipt toast mid-scene yields the caption and resumes at the next line without repeats',()=>{
 const meet=createRivalMeet(memory());
 assert.equal(meet.step(at,.5,true,true).speaker,'紅の新米');
 assert.equal(meet.step(at,.1,true,false),null); // receipt toast appears
 assert.equal(meet.step(at,.1,true,false),null); // still visible: must not skip again
 assert.equal(meet.step(at,.1,true,false),null);
 assert.equal(meet.active,true);
 assert.equal(meet.step(at,.1,true,true).speaker,'レン'); // no repeat of the rookie
 assert.equal(meet.step(at,S,true,true).speaker,'紅の新米');
 assert.equal(meet.step(at,S,true,true),null);
 const left=createRivalMeet(memory());
 assert.equal(left.step(at,.5,true,true).speaker,'紅の新米');
 assert.equal(left.step(at,.1,true,false),null);
 assert.equal(left.step(home,.1,true,true),null);
 assert.equal(left.step(at,20,true,true),null);
});
test('only its own flag is written and progress or cargo stay untouched',()=>{
 const storage=memory();
 const state={x:0,z:-190,stage:'return',cargo:2,delivered:{'鉄片':2},sourced:['salvage']};
 const before=JSON.stringify(state),meet=createRivalMeet(storage);
 assert.equal(meet.step(state,.5,true,true).speaker,'紅の新米');
 for(const line of RIVAL_MEET.lines.slice(1))meet.step(state,S,true,true);
 assert.equal(meet.step(state,S,true,true),null);
 assert.equal(JSON.stringify(state),before);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
 assert.deepEqual([...storage.map.keys()].sort(),[RIVAL_MEET_KEY,SALVAGE_MEET_KEY].sort());
});
test('missing or blocked storage stays silent; a failed write still plays once per play',()=>{
 const broken={getItem(){throw new Error('blocked')},setItem(){throw new Error('blocked')}};
 const silent=createRivalMeet(broken);
 for(let i=0;i<20;i++)assert.equal(silent.step(at,.5,true,true),null);
 assert.equal(silent.step(at,.5,true,true),null);
 const base=memory();
 const noWrite={getItem:base.getItem,setItem(){throw new Error('blocked')}};
 const once=createRivalMeet(noWrite);
 assert.equal(once.step(at,.5,true,true).speaker,'紅の新米');
 assert.equal(once.step(home,1,true,true),null);
 assert.equal(once.step(at,20,true,true),null);
});
test('shared caption: the rival waits for the finished PONCO core and is not on that first return',()=>{
 const storage=memory(null),ponco=createSalvageMeet(storage),rival=createRivalMeet(storage),frame=makeFrame(ponco,rival);
 const heard=[];let z=-222,last=null;
 while(z<-16){
   const line=frame({x:0,z,stage:'return'},1/60);
   if(line&&line!==last){heard.push(line.speaker);last=line;}else if(!line)last=null;
   z+=21/60;
 }
 assert.deepEqual(heard,['レン','ロック','PONCO']); // the core exchange comes first, the rival never cuts in
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
 assert.equal(storage.getItem(RIVAL_MEET_KEY),null);
 assert.equal(rival.active,false);
 // the rival's turn is the next real way home, once its own flag is clear
 let got=[];
 z=-203;
 while(z<-16){
   const line=frame({x:0,z,stage:'return'},1/60);
   if(line&&got[got.length-1]!==line)got.push(line);
   z+=21/60;
 }
 assert.deepEqual(got.map(l=>l.speaker),['紅の新米','レン','紅の新米']);
});
test('on the home road at top speed all three lines finish before the arrival radius',()=>{
 const meet=createRivalMeet(memory());
 let z=-203,got=[],lastAt=null;
 while(z<-16){ // the workshop's home radius is 16; the receipt toast fires there
   const line=meet.step({x:0,z,stage:'return'},1/60,true,true);
   if(line&&got[got.length-1]!==line){got.push(line);lastAt=z;}
   z+=21/60; // road top speed 21 m/s, heading home (+z)
 }
 assert.deepEqual(got.map(l=>l.speaker),RIVAL_MEET.lines.map(l=>l.speaker));
 assert.ok(lastAt<-40,lastAt); // last line starts well before arrival
 assert.equal(got.length,3);
 assert.equal(meet.active,false);
});
test('first round trip (35.1 s) finishes the PONCO core exchange on the quiet way home; the rival waits for the next return',()=>{
 const storage=memory(null),ponco=createSalvageMeet(storage),rival=createRivalMeet(storage),frame=makeFrame(ponco,rival);
 const first=sortie(frame);
 // 回収通知 (1800 ms) is up from the auto pickup and through the dwell at the yard.
 assert.ok(first.pickupT<first.turnStart&&first.turnStart<first.pickupT+1.8,{pickup:first.pickupT,turn:first.turnStart});
 assert.ok(Math.abs(first.arrival-35.1)<.2,first.arrival);
 assert.deepEqual(first.lines.filter(l=>l.speaker!=='紅の新米').map(l=>l.speaker),['レン','ロック','PONCO']);
 assert.ok(first.lines.every(l=>l.speaker!=='紅の新米')); // no rival this trip
 assert.ok(first.lines.find(l=>l.speaker==='PONCO').z<-90); // carried past the yard on the return road
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
 assert.equal(storage.getItem(RIVAL_MEET_KEY),null);
 // Next opportunity: outbound is silent, the following actual return is the rival's.
 for(let i=0;i<40;i++)assert.equal(frame({x:0,z:-203+i*.6,stage:'outbound'},.5,true,true),null);
 assert.equal(rival.active,false);
 const second=sortie(frame);
 assert.deepEqual(second.lines.map(l=>l.speaker),['紅の新米','レン','紅の新米']); // PONCO is silent now
 assert.ok(second.lines[0].z<-177,second.lines.map(l=>l.z)); // starts on the home road only after the yard
 assert.equal(storage.getItem(RIVAL_MEET_KEY),'seen');
});
test('reload after one line: PONCO retries on the next return, rival waits until the following return',()=>{
 const storage=memory(null),start=createSalvageMeet(storage);
 assert.equal(start.step(stock,.6).speaker,'レン');
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);
 // Reload: fresh instances, same storage.
 const ponco=createSalvageMeet(storage),rival=createRivalMeet(storage),frame=makeFrame(ponco,rival);
 for(let i=0;i<60;i++)assert.equal(frame({x:0,z:-190,stage:'outbound'},.3,true,true),null);
 for(let i=0;i<60;i++)assert.equal(frame({x:0,z:-190-i*.5,stage:'salvage'},.3,true,true),null); // reversing on the outbound road
 assert.equal(rival.active,false);
 const got=[];
 let z=-222;
 while(z<-16){
   const line=frame({x:0,z,stage:'return'},.3,true,true);
   if(line&&got.at(-1)!==line)got.push(line);
   z+=.3*13.5;
 }
 assert.deepEqual(got.map(l=>l.speaker),['レン','ロック','PONCO']);
 assert.equal(storage.getItem(RIVAL_MEET_KEY),null);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
 assert.equal(frame(home,.3),null);
 assert.equal(frame(outbound,.6),null);
 assert.equal(frame(at,.6).speaker,'紅の新米');
});
test('save reload after the core is done: no PONCO replay, no rival outbound, rival on the return',()=>{
 const storage=memory(null),first=createSalvageMeet(storage);
 assert.equal(first.step(stock,.6).speaker,'レン');
 for(const line of SALVAGE_MEET.lines.slice(1))first.step(stock,SALVAGE_MEET.seconds);
 assert.equal(first.step(stock,SALVAGE_MEET.seconds),null);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
 const reload=createSalvageMeet(storage),rival=createRivalMeet(storage),frame=makeFrame(reload,rival);
 assert.equal(reload.step(stock,10),null);
 // Outbound leg, including reversing homewards along the road: never the rival.
 for(let i=0;i<60;i++)assert.equal(frame({x:0,z:-203+i*.5,stage:'outbound'},.3,true,true),null);
 for(let i=0;i<60;i++)assert.equal(frame({x:0,z:-177-i*.5,stage:'salvage'},.3,true,true),null);
 assert.equal(rival.active,false);
 assert.equal(storage.getItem(RIVAL_MEET_KEY),null);
 // Actual return: the rival's three lines.
 const got=[];
 let z=-203;
 while(z<-16){
   const line=frame({x:0,z,stage:'return'},1/60);
   if(line&&got[got.length-1]!==line)got.push(line);
   z+=21/60;
 }
 assert.deepEqual(got.map(l=>l.speaker),['紅の新米','レン','紅の新米']);
 assert.equal(storage.getItem(RIVAL_MEET_KEY),'seen');
});
test('wiring: the rival shares the existing caption slot and the module is listed for loading',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 const js=read('../integration/adventure.js');
 assert.match(js,/import \{createRivalMeet\} from '[^']*rival-meet\.js';/);
 assert.match(js,/const rivalMeet=createRivalMeet\(storage\);/);
 assert.match(js,/!salvageMeet\.active/);
 assert.match(js,/rivalMeet\.step\(state,Math\.min\(\.15,dt\),rivalAvailable,/);
 assert.match(js,/showSalvageTalk\(salvageLine\?\?rivalLine\?\?null\)/);
 const html=read('../index.html'),sw=read('../sw-assets.js');
 assert.match(html,/".\/03_field\/rival-meet\.js":"\.\/03_field\/rival-meet\.js\?v=[0-9a-f]+"/);
 assert.match(sw,/03_field\/rival-meet\.js/);
});
test('night hour candidate and a night-time save are not changed by the rival caption scene',async()=>{
 const {lightingAt}=await import('./observation.js');
 const lit=lightingAt(23);
 assert.equal(lit.day,0);assert.equal(lit.night,1);
 const storage=memory(),meet=createRivalMeet(storage);
 const state={x:0,z:-190,stage:'return',hour:23,day:0,cargo:2,delivered:{'鉄片':2},sourced:['salvage']};
 const before=JSON.stringify(state);
 assert.equal(meet.step(state,.5,true,true).speaker,'紅の新米');
 for(const line of RIVAL_MEET.lines.slice(1))meet.step(state,S,true,true);
 assert.equal(meet.step(state,S,true,true),null);
 assert.equal(JSON.stringify(state),before);
 assert.deepEqual([...storage.map.keys()].sort(),[RIVAL_MEET_KEY,SALVAGE_MEET_KEY].sort());
 assert.deepEqual(lightingAt(23),lit);
});
