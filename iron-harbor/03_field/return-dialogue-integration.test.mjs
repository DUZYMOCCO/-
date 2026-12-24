import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makeState,tick,turnAround} from './travel.js';
import {introRide,startIntroRide} from './ponco-intro.js';
import {createTripNarrator} from './ponco-trip.js';
import {createSalvageMeet,SALVAGE_MEET,SALVAGE_MEET_KEY,SALVAGE_MEET_DONE} from './salvage-meet.js';
import {createRivalMeet,RIVAL_MEET,RIVAL_MEET_KEY} from './rival-meet.js';

// Mirrors the browser loop closely enough to catch caption/notice collisions:
// ride input (and PONCO notices) -> travel tick (field event receipts) -> trip
// narrator -> the shared caption slot in adventure.js. A notice is one HUD
// message board; while it is up, both dialogue modules are told "not quiet".
function rig(){
  const map=new Map();
  const storage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),map};
  const state=makeState();
  state.crewView='main'; // a seat view the player chose; PONCO must not change it
  const dt=1/60;
  let now=0,toast={text:'',until:-1},lastLine=null,narrating=false;
  const toasts=[],captions=[],duringNotice=[];
  const say=(text,ms=2600)=>{
    toast={text,until:now+(Number.isFinite(ms)?ms:2600)/1000};
    toasts.push({t:now,text,until:toast.until});
  };
  const ride=introRide(state,{turn:()=>turnAround(state),notify:(t,ms)=>say(t,ms??2200)});
  const voice=createTripNarrator(state,{say:(t,ms)=>say(t,ms)});
  const salvage=createSalvageMeet(storage),rival=createRivalMeet(storage);
  function frame(){
    const input=ride.mode==='running'?ride.input({}):{};
    tick(state,input,dt,event=>{
      if(ride.mode==='running')voice.observe(event);
      // Same notices the field controls raise, with their real durations.
      if(event.type==='discover'&&event.marker.type!=='salvage')say(event.marker.name+'　｜　'+event.marker.trade,2600);
      if(event.type==='salvage')say('鉄片 ×2 回収'+(ride.mode==='running'?'　PONCOが工房へ運びます':''),1800);
      if(event.type==='return')say('帰着。工房で装甲を作ろう',1700);
    });
    if(ride.mode==='running'){
      if(!narrating){voice.begin();narrating=true;}
      voice.update();
    }else narrating=false;
    const quiet=now>=toast.until;
    const salvageLine=salvage.step(state,dt,true,true&&quiet);
    const rivalAvailable=true&&!salvage.active;
    const rivalLine=rival.step(state,dt,rivalAvailable,rivalAvailable&&quiet&&!salvageLine);
    const line=salvageLine??rivalLine??null;
    if(line!==lastLine){
      if(line){
        captions.push({t:now,speaker:line.speaker,text:line.text,z:state.z,stage:state.stage,quiet});
        if(!quiet)duringNotice.push({t:now,text:line.text});
      }
      lastLine=line;
    }
    now+=dt;
  }
  function trip(){
    const from=0;
    for(let i=0;i<60*120;i++){
      frame();
      if(ride.mode==='off'&&state.stage==='home')break;
    }
    return from;
  }
  return {map,storage,state,ride,toasts,captions,duringNotice,frame,trip,announce:say,get now(){return now}};
}
const h12=rel=>createHash('sha256').update(readFileSync(new URL(rel,import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex').slice(0,12);

test('first PONCO round trip: PONCO core on the quiet way home, no notice overlap, arrival leaves re-departure ready',()=>{
  const r=rig(),{state,ride,toasts,captions,duringNotice}=r;
  assert.equal(startIntroRide(ride,r.announce),true);
  r.trip();
  assert.equal(state.stage,'home');
  assert.equal(state.returns,1);
  assert.deepEqual(state.delivered,{'鉄片':2});
  assert.equal(ride.mode,'off');
  assert.equal(ride.restartable,true);
  assert.equal(state.crewView,'main'); // arrival never swaps the player's seat view
  // 1周目: only the PONCO core exchange, each speaker once, on the return leg.
  assert.deepEqual(captions.map(c=>c.speaker),['レン','ロック','PONCO']);
  assert.ok(captions.every(c=>c.stage==='return'),'captions only on the way home');
  assert.ok(captions.every(c=>c.quiet),'a live notice never shares the caption slot');
  assert.deepEqual(duringNotice,[]);
  assert.equal(captions.filter(c=>c.speaker==='紅の新米').length,0);
  assert.ok(captions[0].z<=SALVAGE_MEET.startZ,`starts before startZ: ${captions[0].z}`);
  const lastEnd=captions.at(-1).t+SALVAGE_MEET.seconds;
  assert.ok(captions.at(-1).z<-60,`last line starts well before the arrival radius: ${captions.at(-1).z}`);
  assert.ok(lastEnd<toasts.at(-1).t,`core ends ${lastEnd.toFixed(2)}s before the arrival notice at ${toasts.at(-1).t.toFixed(2)}s`);
  // No toast lives inside a caption's display window either.
  for(const c of captions){
    for(const toast of toasts){
      assert.ok(toast.until<=c.t||toast.t>=c.t+SALVAGE_MEET.seconds,
        `notice "${toast.text}" overlaps "${c.text}" at ${c.t.toFixed(2)}s`);
    }
  }
  assert.ok(toasts.some(x=>/PONCO：回収完了/.test(x.text)));
  assert.ok(toasts.some(x=>/PONCO：工房に到着しました。納品 鉄片 ×2/.test(x.text)));
  assert.equal(r.storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE);
  assert.equal(r.storage.getItem(RIVAL_MEET_KEY),null);
  assert.deepEqual([...r.map.keys()],[SALVAGE_MEET_KEY]);
});
test('same button re-departs after arrival without changing the seat view; second return is the rival only',()=>{
  const r=rig(),{state,ride,toasts,captions,duringNotice}=r;
  assert.equal(startIntroRide(ride,()=>{}),true);
  r.trip();
  const viewBefore=state.crewView,firstCount=captions.length,toastMark=toasts.length;
  assert.equal(ride.restartable,true);
  assert.equal(viewBefore,'main');
  // Re-departure through the existing button path: no passenger-view request, turn only.
  assert.equal(startIntroRide(ride,()=>{}),true);
  assert.equal(ride.mode,'running');
  assert.equal(state.crewView,viewBefore); // viewpoint is preserved on re-departure
  r.trip();
  const second=captions.slice(firstCount),secondToasts=toasts.slice(toastMark);
  assert.equal(state.returns,2);
  assert.deepEqual(state.delivered,{'鉄片':4});
  assert.equal(ride.restartable,true);
  assert.equal(state.crewView,viewBefore);
  // 2周目: PONCO is done; the rival gets the return captions, PONCO stays quiet.
  assert.deepEqual(second.map(c=>c.speaker),['紅の新米','レン','紅の新米']);
  assert.ok(second.every(c=>c.stage==='return'));
  assert.ok(second.every(c=>c.quiet));
  assert.deepEqual(duringNotice,[]);
  assert.ok(second[0].z<-177,`rival starts on the home road after the yard: ${second[0].z}`);
  assert.equal(second.filter(c=>c.speaker==='PONCO'||c.speaker==='ロック').length,0);
  assert.equal(r.storage.getItem(SALVAGE_MEET_KEY),SALVAGE_MEET_DONE); // not reopened or overwritten
  assert.equal(r.storage.getItem(RIVAL_MEET_KEY),'seen');
  assert.ok(secondToasts.some(x=>/PONCO：工房に到着しました。納品 鉄片 ×2/.test(x.text)));
  for(const c of second){
    for(const toast of secondToasts){
      assert.ok(toast.until<=c.t||toast.t>=c.t+RIVAL_MEET.seconds,
        `notice "${toast.text}" overlaps rival "${c.text}" at ${c.t.toFixed(2)}s`);
    }
  }
  const src=readFileSync(new URL('./ponco-intro.js',import.meta.url),'utf8');
  const click=src.slice(src.indexOf("b.addEventListener('click'"),src.indexOf('host.setIntroInput'));
  assert.ok(click.includes('startIntroRide(ride'));
  assert.ok(!click.includes('preferPassengerView'));
  assert.match(src,/PONCOで再出発/);
});

test('the rival never claims the red car was visible when only the voice is on screen',()=>{
  const text=RIVAL_MEET.lines.map(l=>l.text).join('');
  assert.equal(RIVAL_MEET.lines[0].text,'……あんたがレン？'); // voice first, no silhouette
  assert.doesNotMatch(text,/赤い車|赤い|見えた|見える|見た|姿|画面|そこに|車/);
  assert.match(text,/夜の道なら/); // the only hint of experience is night driving
  assert.ok(RIVAL_MEET.lines.every(l=>l.text.length<=40));
  assert.deepEqual(RIVAL_MEET.lines.map(l=>l.speaker),['紅の新米','レン','紅の新米']);
});

test('versioned import map and service-worker manifest carry the dialogue modules',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const build=html.match(/<meta name="iron-harbor-build" content="([^"]+)">/)?.[1];
  assert.ok(build);
  const map=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  for(const target of ['03_field/salvage-meet.js','03_field/rival-meet.js','integration/adventure.js']){
    assert.equal(map['./'+target],'./'+target+'?v='+h12('../'+target),target+' is pinned to its current content');
  }
  const sw=JSON.parse(readFileSync(new URL('../sw-assets.js',import.meta.url),'utf8')
    .match(/self\.GAME_ASSETS\['iron-harbor'\]=(\{[\s\S]*\});/)[1]);
  assert.ok(sw.version.startsWith('v'+build.replace('.','_')+'_'));
  assert.ok(sw.files.includes('03_field/salvage-meet.js'));
  assert.ok(sw.files.includes('03_field/rival-meet.js'));
  assert.ok(sw.files.includes('integration/adventure.js'));
});
