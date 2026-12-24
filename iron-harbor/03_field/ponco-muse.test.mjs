import test from 'node:test';
import assert from 'node:assert/strict';
import {introRide,combatRideRefusal,introEligible,introGuideVisible,INTRO_GUIDE} from './ponco-intro.js';
import {fieldHint} from './controls.js';
import {makeState,tick,turnAround,actionFor} from './travel.js';

function fixture(){
 const s={atHome:true,departed:false,trip:0,x:0,z:0,stage:'outbound',turnTarget:null,returns:0,heading:0,speed:0,fieldMode:'field',time:0};
 const notes=[];
 const ride=introRide(s,{notify:t=>notes.push(t)});
 assert.equal(ride.start(),true);
 return {s,notes,ride};
}
test('map waypoint rejection explains lack of navigation rather than road alignment',()=>{
 assert.match(combatRideRefusal({destination:'market'}),/地図で指定した目的地/);
 assert.doesNotMatch(combatRideRefusal({destination:'market'}),/方向を向いて/);
 assert.match(combatRideRefusal({turnTarget:null}),/方向を向いて/);
});
test('PONCO auto-drive hides departure guidance but keeps the two-scrap goal and restores the return guide',()=>{
 const s=makeState();
 const hint=(autoDriving,touched=false)=>fieldHint(s,{touched,arrow:0,actionNow:actionFor(s),autoDriving}).next;
 assert.equal(hint(false),'W を長押しで出発。鉄片を2枚拾おう');
 assert.equal(hint(false,true),'前進を長押しで出発。鉄片を2枚拾おう');
 const ride=introRide(s,{turn:()=>turnAround(s),notify:()=>{}});
 assert.equal(ride.start(),true);
 assert.doesNotMatch(hint(true),/出発/);
 assert.match(hint(true),/鉄片を2枚/);
 for(let i=0;i<20;i++)tick(s,ride.input({}),1/60,()=>{});
 assert.equal(s.stage,'outbound');
 assert.equal(s.atHome,true);
 assert.doesNotMatch(hint(true),/出発/);
 for(let i=0;i<60*70&&ride.mode==='running';i++)tick(s,ride.input({}),1/60,()=>{});
 assert.equal(ride.mode,'off');
 assert.equal(s.stage,'home');
 assert.equal(s.returns,1);
 assert.deepEqual(s.delivered,{'鉄片':2});
 assert.doesNotMatch(hint(false),/出発/);
 assert.match(hint(false),/製作/);
});
test('announce the switch to return and require a new delivery at home',()=>{
 const {s,notes,ride}=fixture();
 Object.assign(s,{atHome:false,departed:true,z:-95,stage:'return'});
 ride.input({});
 assert.match(notes[0],/工房へ戻ります/);
 Object.assign(s,{z:0,atHome:true,departed:false,stage:'home',returns:1});
 assert.deepEqual(ride.input({}),{brake:true});
 assert.match(notes.at(-1),/工房に到着/);
});
test('unloaded arrival is not implied by a stale return count or home stage',()=>{
 const {s,notes,ride}=fixture();
 Object.assign(s,{atHome:false,departed:true,z:-95,stage:'return'});
 ride.input({});
 Object.assign(s,{z:0,atHome:true,departed:false,stage:'home'});
 assert.deepEqual(ride.input({}),{brake:true});
 assert.match(notes.at(-1),/搬入は完了していません/);
});
test('PONCO guide is offered only on the first outbound departure',()=>{
 const fresh={stage:'outbound',destination:null,cargo:0,hasPickedParts:false,cargoGoods:{}};
 assert.equal(introEligible({revision:0,returns:0},fresh),true);
 assert.equal(introEligible({revision:1,returns:0},fresh),false);
 assert.equal(introEligible({revision:0,returns:1},fresh),false);
 assert.equal(introEligible({revision:0,returns:0},{...fresh,stage:'return'}),false);
 assert.equal(introEligible({revision:0,returns:0},{...fresh,cargo:1}),false);
 assert.equal(introEligible({revision:0,returns:0},{...fresh,hasPickedParts:true}),false);
 assert.equal(introEligible({revision:0,returns:0},{...fresh,cargoGoods:{scrap:1}}),false);
 assert.equal(introEligible(undefined,fresh),false);
});
test('PONCO guide caption shows only while the departure button is still ready',()=>{
 assert.equal(introGuideVisible(true,'ready',false),true);
 assert.equal(introGuideVisible(true,'ready',true),false);
 assert.equal(introGuideVisible(true,'running',false),false);
 assert.equal(introGuideVisible(true,'off',false),false);
 assert.equal(introGuideVisible(false,'ready',false),false);
 assert.match(INTRO_GUIDE,/PONCOは車を運転する仲間/);
 assert.ok(INTRO_GUIDE.length<=20);
});
