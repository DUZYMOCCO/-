import test from 'node:test';
import assert from 'node:assert/strict';
import {makeState,tick} from './travel.js';
import {angle} from './world.js';

const dt=1/60;
const player={manualDrive:true,drive:1};
const start=(extra={})=>Object.assign(makeState(),{crewView:'turret',seatYaw:Math.PI/2,seatPitch:.4,...extra});
const near=(a,b)=>assert.ok(Math.abs(angle(a-b))<1e-8,`${a} != ${b}`);

for(const [view,heading,offset] of [['turret',0,Math.PI/2],['turret',0,-Math.PI/2],['turret',2.92,.85],['turret',0,Math.PI-.01],['main',0,1.05]]){
 test(`forward follows ${view} offset ${offset} from ${heading} without panning the view`,()=>{
  const state=start({crewView:view,heading,seatYaw:offset}), bearing=heading+offset;
  tick(state,player,dt);
  assert.ok(Math.sign(angle(state.heading-heading))===Math.sign(offset));
  assert.ok(Math.abs(angle(state.heading-heading))<.06);
  for(let i=0;i<105;i++){
   tick(state,player,dt);
   near(state.heading+state.seatYaw,bearing);
  }
  assert.ok(Math.abs(state.seatYaw)<.04);
  assert.ok(state.x*Math.sin(bearing)-state.z*Math.cos(bearing)>3);
  assert.equal(state.seatPitch,.4);
 });
}

test('idle, reverse, brake, direct steering, driving seat and PONCO keep their existing behavior',()=>{
 for(const [extra,input] of [
  [{},{manualDrive:true}], [{},{...player,drive:-1}], [{},{...player,brake:true}],
  [{},{...player,steer:-1}], [{crewView:'drive'},player], [{crewView:'secondary'},player],
  [{},{drive:1,steer:-.3}], [{townSeat:true},player], [{tier:'example'},player],
  [{evacuationMode:'foot'},player], [{turnTarget:-1},player]
 ]){
  const actual=start(extra), baseline=start(extra);
  for(let i=0;i<16;i++){tick(actual,input,dt);tick(baseline,{...input,manualDrive:false},dt);}
  for(const key of ['x','z','heading','seatYaw','seatPitch','speed'])assert.equal(actual[key],baseline[key],key);
 }
});
