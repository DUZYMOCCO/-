import test from 'node:test';
import assert from 'node:assert/strict';
import {introRide,combatRideRefusal} from './ponco-intro.js';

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
