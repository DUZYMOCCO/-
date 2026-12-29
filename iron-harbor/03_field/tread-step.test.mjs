import test from 'node:test';
import assert from 'node:assert/strict';
import {makeState,tick} from './travel.js';
import {heightAt,isBlocked,isRollOver,obstacles,trees,crushProps,canSee} from './world.js';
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

function crossing(o,drive,hz,seconds=1.6){
 const state=Object.assign(makeState(),{x:o.x,z:o.z+o.r+3,heading:drive>0?0:Math.PI,sourced:['salvage']});
 const events=[];
 let peak=0;
 for(let i=0;i<seconds*hz;i++){
  tick(state,{drive},1/hz,e=>events.push(e));
  assert.equal(state.blockageTime,0);
  assert.equal(isBlocked(state.x,state.z,1.75,{treads:true,destroyedRails:state.crushedRails}),false);
  peak=Math.max(peak,state.treadLift);
  assert.ok(Math.abs(state.treadPitch)<=.34&&Math.abs(state.treadRoll)<=.19);
 }
 assert.ok(!events.some(e=>e.type==='impact'));
 return {state,events,peak};
}
const van=obstacles.find(o=>o.tag==='CarVan'&&o.z===-220);
const tree=obstacles.find(o=>o.tag==='trunk'&&o.z===-74);
const stone=(x,z)=>obstacles.find(o=>o.tag==='rock'&&Math.hypot(o.x-x,o.z-z)<.01);
for(const hz of [30,60,120]){
 test('standing starts crush trees and parked vehicles in both gears at '+hz+' Hz',()=>{
  for(const o of [tree,van])for(const dir of [1,-1]){
   const {state,events}=crossing(o,dir,hz);
   assert.equal(events.filter(e=>e.type==='propCrush'&&e.id===o.propId).length,1);
   assert.ok(state.z<o.z-o.r&&state.speed*dir>5);
   assert.equal(state.cargo,0);
   assert.equal(isBlocked(o.x,o.z,.38),true);
   assert.equal(isBlocked(o.x,o.z,.38,{destroyedProps:state.crushedProps}),false);
  }
 });
 test('traverse the ridge and slide around a solid boulder from rest at '+hz+' Hz',()=>{
  const medium=stone(-22.95,-119.39),large=stone(31.65,-127.31);
  for(const o of [medium,...['fallen-trunk','scrap-cart','outcrop'].map(tag=>obstacles.find(o=>o.tag===tag))]){
   assert.ok(isRollOver(o));
   const {state,peak}=crossing(o,1,hz,2);
   assert.ok(peak>.2&&state.z<o.z-o.r);
   assert.equal(state.x,o.x);
  }
  assert.ok(!isRollOver(large));
  for(const dir of [1,-1]){
   const {state,events}=crossing(large,dir,hz,3.5);
   assert.ok(events.some(e=>e.type==='obstacleScrape'));
   assert.ok(state.z<large.z-large.r&&Math.abs(state.x-large.x)>large.r);
  }
 });
}

test('only the tank breaks standing trees and clears their line of sight',()=>{
 const ids=new Set(crushProps.map(p=>p.id));
 assert.equal(ids.size,crushProps.length);
 assert.ok(trees.every(o=>ids.has(o.propId)));
 const {x,z,base}=tree;
 const foot=Object.assign(makeState(),{x,z:z+2,evacuationMode:'foot'});
 for(let i=0;i<60;i++)tick(foot,{drive:1},1/60);
 assert.ok(foot.z>z+tree.r&&foot.crushedProps.size===0);
 const sight=broken=>canSee(x,base+2,z-1,x,base+2,z+1,undefined,broken);
 assert.equal(sight(foot.crushedProps),false);
 assert.equal(sight(crossing(tree,1,60).state.crushedProps),true);
});
