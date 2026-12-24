import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createTripNarrator} from './ponco-trip.js';
import {introRide,startIntroRide} from './ponco-intro.js';
import {makeState,tick,turnAround,actionFor} from './travel.js';
import {fieldHint} from './controls.js';

function rig(){
 const s=makeState(),trail=[],events=[];
 const ride=introRide(s,{turn:()=>turnAround(s),notify:t=>trail.push(t)});
 const voice=createTripNarrator(s,{say:t=>trail.push(t)});
 const drive=()=>{
   let frames=0;
   for(let i=0;i<60*200&&ride.mode!=='off';i++){
     frames++;
     tick(s,ride.input({}),1/60,e=>{events.push(e.type);voice.observe(e)},()=>{});
     voice.update();
   }
   return frames;
 };
 return {s,trail,events,ride,voice,drive};
}

test('Muse PONCO round trip is traced once through destination, encounter, cargo, return and arrival',()=>{
 const {s,trail,events,ride,voice,drive}=rig();
 assert.equal(ride.start(),true);
 voice.begin();
 const frames=drive();
 assert.equal(s.stage,'home');
 assert.equal(s.returns,1);
 assert.deepEqual(s.delivered,{'鉄片':2});
 assert.equal(ride.restartable,true);
 // One short line per milestone, in order. No per-frame narration.
 assert.deepEqual(trail,[
   '目的地：塩溜の積み場',
   '遭遇：塩溜の積み場',
   'PONCO：回収完了。鉄片 ×2　工房へ戻ります。',
   'PONCO：工房に到着しました。納品 鉄片 ×2',
 ]);
 assert.equal(new Set(trail).size,trail.length);
 assert.ok(trail.length<=frames/100,`${trail.length} lines in ${frames} frames`);
 // The canonical events and the delivery are exactly the existing ones.
 assert.deepEqual(events.filter(t=>['depart','overlook','discover','salvage','return','arrive'].includes(t)),
   ['depart','overlook','discover','salvage','return']);
});

test('the same button re-departs after arrival and the seat view is never requested',()=>{
 const {trail,ride,voice,drive}=rig();
 assert.equal(ride.start(),true);voice.begin();drive();
 assert.equal(ride.restartable,true);
 const said=[];
 assert.equal(startIntroRide(ride,(t,ms)=>said.push([t,ms])),true);
 assert.equal(ride.mode,'running');
 assert.deepEqual(said,[['PONCO運転中。操作で交代。',2200]]);
 trail.length=0;voice.begin();drive();
 assert.equal(ride.restartable,true);
 assert.deepEqual(trail,[
   '目的地：風切峠',
   '目的地：塩溜の積み場',
   'PONCO：回収完了。鉄片 ×2　工房へ戻ります。',
   'PONCO：工房に到着しました。納品 鉄片 ×2',
 ]);
 const src=readFileSync(new URL('./ponco-intro.js',import.meta.url),'utf8');
 const click=src.slice(src.indexOf("b.addEventListener('click'"),src.indexOf('host.setIntroInput'));
 assert.ok(click.includes('startIntroRide(ride'));
 assert.ok(!click.includes('preferPassengerView'));
});

test('the trip narrator speaks only when a milestone changes',()=>{
 const s=makeState(),lines=[];
 const voice=createTripNarrator(s,{say:t=>lines.push(t)});
 voice.begin();
 for(let i=0;i<300;i++)voice.update();
 assert.deepEqual(lines,[]);
 Object.assign(s,{cargo:2});voice.update();voice.update();
 assert.deepEqual(lines,['積荷：鉄片 ×2']);
 s.destination='timber';voice.update();
 assert.deepEqual(lines,['積荷：鉄片 ×2','目的地：樹皮市']);
});
test('a pinned map destination ends PONCO auto-drive and names it instead of stale guidance',()=>{
 const {s,trail,ride,voice}=rig();
 assert.equal(ride.start(),true);voice.begin();
 Object.assign(s,{destination:'timber'});
 assert.deepEqual(ride.input({}),{brake:true});
 assert.deepEqual(trail,['PONCO：停止しました。樹皮市へは手動で。']);
 assert.equal(ride.mode,'off');
 assert.equal(ride.restartable,false);
 assert.equal(s.destination,'timber');
});

test('re-departure turning shows the PONCO hint and never the workshop guide',()=>{
 const s=makeState();
 Object.assign(s,{atHome:true,departed:false,stage:'home',returns:1,delivered:{'鉄片':2}});
 assert.equal(fieldHint(s,{actionNow:actionFor(s),autoDriving:true}).next,'PONCOが道へ向きを戻しています');
 assert.match(fieldHint(s,{actionNow:actionFor(s)}).next,/製作/);
});
