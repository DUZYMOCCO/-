import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SALVAGE_MEET,SALVAGE_MEET_KEY,SALVAGE_MEET_SEEN,SALVAGE_MEET_DONE,createSalvageMeet} from './salvage-meet.js';
// The exchange only plays on an actual way home (stage 'return'); the outbound pass uses 'salvage'/'outbound'.
const at={x:0,z:-222,stage:'return'},road={x:0,z:-208,stage:'return'},S=SALVAGE_MEET.seconds;
const outbound={x:0,z:-222,stage:'salvage'},home={x:0,z:20,stage:'home'};
function memory(){const map=new Map();return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),map};}
test('first return plays only the short core exchange by action, auto-advancing without input',()=>{
 const storage=memory(),meet=createSalvageMeet(storage);
 assert.equal(meet.step(road,.1),null); // rolling home, wait not elapsed yet
 const first=meet.step(at,.6);
 assert.equal(first.speaker,'レン');
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);
 // Same frame-sized ticks return the same line object, so the caption is not re-announced.
 assert.equal(meet.step(at,.1),first);
 const seen=[first.speaker];
 for(const line of SALVAGE_MEET.lines.slice(1)){
   const next=meet.step(at,S);
   assert.equal(next.speaker,line.speaker);
   seen.push(next.speaker);
 }
 assert.deepEqual(seen,['レン','ロック','PONCO']);
 assert.equal(SALVAGE_MEET.lines.length,3);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN); // not finished until the last line's time is up
 assert.equal(meet.step(at,S),null);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
 assert.equal(meet.step(at,S),null);
 const texts=SALVAGE_MEET.lines.map(l=>l.text).join('');
 assert.match(texts,/鉄塔|車体/);
 assert.match(texts,/ポンプ|配線/);
 assert.match(texts,/制御盤|ハンドル/);
 assert.doesNotMatch(texts,/PONCOです|廃車|廃材|回った/); // flavour and self-intro lines are cut
});
test('the outbound pass at the stockyard never starts, even when quiet for a long time; the first return still can',()=>{
 const storage=memory(),meet=createSalvageMeet(storage);
 for(const pose of [outbound,{x:0,z:-222,stage:'outbound'},{x:0,z:-190,stage:'outbound'},{x:0,z:-200,stage:'salvage'}]){
   for(let i=0;i<40;i++)assert.equal(meet.step(pose,.5,true,true),null);
 }
 assert.equal(meet.active,false);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),null); // not consumed by the outbound pass
 assert.equal(meet.step(at,.6).speaker,'レン'); // first real chance on the way home
});
test('a pickup receipt at the yard wins the caption slot, then the exchange starts on the quiet return',()=>{
 const storage=memory(),meet=createSalvageMeet(storage);
 // 鉄片 ×2 回収 receipt (1800 ms) is up: no wait accumulates and nothing is marked.
 for(let t=0;t<1.8;t+=1/60)assert.equal(meet.step(at,1/60,true,false),null);
 assert.equal(meet.active,false);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),null);
 assert.equal(meet.step(at,.3,true,true),null); // quiet again, wait .55 not yet elapsed
 assert.equal(meet.step(at,.3,true,true).speaker,'レン');
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);
});
test('after the notice the whole exchange finishes on the way home before the workshop, at road top speed',()=>{
 const storage=memory(),meet=createSalvageMeet(storage);
 // Quiet starts at the yard in the middle of the turn; then drive the straight road home at 21 m/s.
 assert.equal(meet.step({x:0,z:-222,stage:'return'},.54),null);
 let z=-222,got=[];
 while(z<-16){
   const line=meet.step({x:0,z,stage:'return'},1/60);
   if(line&&got[got.length-1]!==line)got.push(line);
   z+=21/60;
 }
 assert.deepEqual(got.map(l=>l.speaker),['レン','ロック','PONCO']);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
 assert.equal(meet.active,false);
});
test('a quiet window that arrives late on the return road still plays the core; before startZ it is left for the next return',()=>{
 // The latest accepted start is line 1 at z=-178 (startZ); at road top speed the core still ends before z=-16.
 const a=createSalvageMeet(memory());
 let z=-190,got=[];
 while(z<-16){
   const line=a.step({x:0,z,stage:'return'},1/60);
   if(line&&got[got.length-1]!==line)got.push(line);
   z+=21/60;
 }
 assert.deepEqual(got.map(l=>l.speaker),['レン','ロック','PONCO']);
 // Past startZ there is not enough road left: no start, nothing written, retry on the next return.
 const storage=memory(),b=createSalvageMeet(storage);
 for(let i=0;i<40;i++)assert.equal(b.step({x:0,z:-150,stage:'return'},.5),null);
 assert.equal(b.active,false);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),null);
 assert.equal(b.step(at,.6).speaker,'レン');
});
test('an interrupted conversation does not restart on the same return but can retry on a fresh trip',()=>{
 const storage=memory(),first=createSalvageMeet(storage);
 assert.equal(first.step(at,.6).speaker,'レン');
 assert.equal(first.step(home,10),null);
 assert.equal(first.step(at,10),null);
 assert.equal(first.step(outbound,.6),null);
 assert.equal(first.step(at,.6).speaker,'レン');
});
test('leaving before the first line may retry; leaving mid-scene drops the rest and leaves the core unfinished',()=>{
 const a=createSalvageMeet(memory());
 assert.equal(a.step(at,.2),null);
 assert.equal(a.step(at,.2),null);
 assert.equal(a.step(outbound,.3),null); // left for the outbound pass before wait elapsed
 assert.equal(a.step(at,.6).speaker,'レン');
 assert.equal(a.step(home,1),null);
 assert.equal(a.step(at,20),null); // no replay after leaving
 const storage=memory(),b=createSalvageMeet(storage);
 assert.equal(b.step(at,.6).speaker,'レン');
 assert.equal(b.step(at,S).speaker,'ロック');
 assert.equal(b.step({x:0,z:-245,stage:'return'},.1),null); // rolled back the wrong way past the yard
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN); // seen, not done
 assert.equal(b.step(at,20),null);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);
});
test('read-aloud conditions: pause, threat or a receipt before starting does not consume the first return',()=>{
 const meet=createSalvageMeet(memory());
 assert.equal(meet.step(at,2,true,false),null); // pickup receipt or battle noise
 assert.equal(meet.step(at,2,false,true),null); // paused or threat
 assert.equal(meet.step(road,.1),null);
 assert.equal(meet.step(at,.6).speaker,'レン');
});
test('pause mid-scene hides the caption, drops the rest and never repeats a line',()=>{
 const storage=memory(),paused=createSalvageMeet(storage);
 assert.equal(paused.step(at,.6).speaker,'レン');
 assert.equal(paused.step(at,.5,false,true),null); // game paused
 assert.equal(paused.active,false);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_SEEN);
 assert.equal(paused.step(at,20,true,true),null); // resume: no duplicate, no restart
 assert.equal(paused.step(at,20,true,true),null);
});
test('a pickup receipt mid-scene yields the caption and resumes at the next line without repeats',()=>{
 const storage=memory(),meet=createSalvageMeet(storage);
 assert.equal(meet.step(at,.6).speaker,'レン');
 assert.equal(meet.step(at,.1,true,false),null); // receipt toast appears
 assert.equal(meet.step(at,.1,true,false),null); // still visible: must not skip again
 assert.equal(meet.step(at,.1,true,false),null);
 assert.equal(meet.active,true);
 assert.equal(meet.step(at,.1).speaker,'ロック'); // no repeat of Ren
 assert.equal(meet.step(at,S).speaker,'PONCO');
 assert.equal(meet.step(at,S),null);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
 const left=createSalvageMeet(memory());
 assert.equal(left.step(at,.6).speaker,'レン');
 assert.equal(left.step(at,.1,true,false),null);
 assert.equal(left.step(home,.1),null);
 assert.equal(left.step(at,20),null);
});
test('captions leave the scrap progress and cargo untouched',()=>{
 const state={x:0,z:-222,stage:'return',cargo:2,delivered:{'鉄片':2},sourced:['salvage']};
 const before=JSON.stringify(state),storage=memory(),meet=createSalvageMeet(storage);
 assert.equal(meet.step(state,.6).speaker,'レン');
 for(const line of SALVAGE_MEET.lines.slice(1))meet.step(state,S);
 assert.equal(meet.step(state,S),null);
 assert.equal(JSON.stringify(state),before);
 assert.deepEqual([...storage.map.keys()],[SALVAGE_MEET_KEY]);
 assert.equal(storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
});
test('storage failure does not throw and still plays once per play',()=>{
 const broken={getItem(){throw new Error('blocked')},setItem(){throw new Error('blocked')}};
 const meet=createSalvageMeet(broken);
 assert.equal(meet.step(at,.6).speaker,'レン');
 assert.equal(meet.step(home,1),null);
 assert.equal(meet.step(at,20),null);
});
test('outside the stockyard return road or completed storage never starts',()=>{
 for(const v of [SALVAGE_MEET_DONE]){
  const storage=memory();storage.setItem(SALVAGE_MEET_KEY,v);
  const meet=createSalvageMeet(storage);
  assert.equal(meet.step(at,10),null);
  assert.equal(meet.active,false);
 }
 const meet=createSalvageMeet(memory());
 for(let i=0;i<20;i++)assert.equal(meet.step({x:60,z:-222,stage:'return'},.5),null); // off the yard's road
 for(let i=0;i<20;i++)assert.equal(meet.step({x:0,z:-150,stage:'return'},.5),null); // too close to the workshop
 assert.equal(meet.active,false);
});
test('the meeting makes the reason clear: Rock fixes the chassis, PONCO rebuilds controls, Ren could not do it alone',()=>{
 const lines=SALVAGE_MEET.lines,by=s=>lines.filter(l=>l.speaker===s).map(l=>l.text).join('');
 const ren=by('レン'),rock=by('ロック'),ponco=by('PONCO');
 assert.match(ren,/鉄塔/);assert.match(ren,/車体/);assert.match(ren,/一人/);assert.match(ren,/直せない|頼める|手に負えない/);
 assert.match(rock,/車体/);assert.match(rock,/ポンプ|配線/);assert.match(rock,/任せ/);
 assert.match(ponco,/制御盤/);assert.match(ponco,/ハンドル/);
 // order: Ren asks -> Rock takes the chassis -> PONCO takes the controls
 assert.deepEqual(lines.map(l=>l.speaker),['レン','ロック','PONCO']);
 assert.ok(lines.every(l=>l.text.length<=40),lines.map(l=>l.text.length).join(','));
});
test('night hour candidate and a night-time save are not changed by the caption scene',async()=>{
 const {lightingAt}=await import('./observation.js');
 const lit=lightingAt(23);
 assert.equal(lit.day,0);assert.equal(lit.night,1);assert.equal(lit.twilight,0);
 const storage=memory(),meet=createSalvageMeet(storage);
 const state={x:0,z:-222,stage:'return',hour:23,day:0,cargo:2,delivered:{'鉄片':2},sourced:['salvage']};
 const before=JSON.stringify(state);
 assert.equal(meet.step(state,.6).speaker,'レン');
 for(const line of SALVAGE_MEET.lines.slice(1))meet.step(state,S);
 assert.equal(meet.step(state,S),null);
 assert.equal(JSON.stringify(state),before);
 assert.deepEqual([...storage.map.keys()],[SALVAGE_MEET_KEY]);
 assert.deepEqual(lightingAt(23),lit);
});
