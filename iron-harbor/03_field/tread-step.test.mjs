import test from 'node:test';
import assert from 'node:assert/strict';
import {makeState,tick} from './travel.js';
import {heightAt,isBlocked,isRollOver,obstacles} from './world.js';
import {churchPoint} from './refuge-site.js';

for(const hz of [30,60,120])test('the low church sill is a tread bump, not a hidden wall ('+hz+'Hz)',()=>{
 const dt=1/hz,x=-10.43,z=-21.89,heading=-.095;
 const init=()=>Object.assign(makeState(),{x,z,heading,y:heightAt(x,z),sourced:['salvage']});
 const car=init(),events=[];let lift=0,stalled=0;
 for(let i=0;i<Math.round(hz*1.22);i++){
  tick(car,{drive:.82},dt,e=>events.push(e.type));
  lift=Math.max(lift,car.treadLift||0);stalled=Math.max(stalled,car.blockageTime);
 }
 assert.ok(car.z<-26.75,JSON.stringify({z:car.z,lift,stalled}));
 assert.ok(lift>.036&&lift<.15);
 assert.equal(stalled,0);assert.ok(!events.includes('impact'));
 for(let i=0;i<Math.round(hz*1.1);i++)tick(car,{brake:true},dt);
 assert.ok(car.treadLift<.002&&car.speed===0);
 const foot={...init(),evacuationMode:'foot'};
 for(let i=0;i<Math.round(hz*1.25);i++)tick(foot,{drive:1},dt);
 assert.ok(foot.z>-24.25);
 const [wx,wz]=churchPoint(0,-.25);
 assert.equal(isBlocked(wx,wz,1.75,{treads:true}),true);
 const [sx,sz]=churchPoint(0,-8.15);
 assert.equal(isBlocked(sx,sz,1.75,{treads:true}),false);
 assert.equal(isBlocked(sx,sz,.38),true);
 assert.ok(obstacles.some(o=>o.tag==='outskirts-wall'&&!isRollOver(o)));
});
