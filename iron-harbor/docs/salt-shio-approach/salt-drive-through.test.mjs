import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectApproach} from './approach-model.js';
import {saltApproachGate} from './field-bridge.js';
import {makeState,tick} from '../../03_field/travel.js';

const i=inspectApproach(),dt=1/60;
const [start,end]=i.route;
const sample=(u,extras={})=>({x:start.x+(end.x-start.x)*u,z:start.z+(end.z-start.z)*u,speed:12,...extras});

test('the normal car can enter the salt basin and drive away from the same edge',()=>{
 const s=makeState(),g=saltApproachGate(i);
 Object.assign(s,{...start,heading:Math.atan2(end.x-start.x,start.z-end.z),atHome:false,departed:true,stage:'return'});
 let entered=false;
 for(let k=0;k<1000;k++){
  tick(s,{drive:1},dt);
  if(g(s,dt)){entered=true;break;}
 }
 assert.equal(entered,true);
 assert.ok(Math.hypot(s.x-end.x,s.z-end.z)<2.3);
 s.heading+=Math.PI;s.speed=0;
 let returned=false;
 for(let k=0;k<1000;k++){
  tick(s,{drive:1},dt);
  assert.equal(g(s,dt),false);
  if(Math.hypot(s.x-start.x,s.z-start.z)<4){returned=true;break;}
 }
 assert.equal(returned,true);
});
test('teleport, reverse, or a closed travel gate cannot trigger the transition',()=>{
 let g=saltApproachGate(i);g(sample(0),dt);assert.equal(g(sample(1),dt),false);
 g=saltApproachGate(i);
 for(let k=0;k<=300;k++)assert.equal(g(sample(k/300,{speed:-2}),dt),false);
 g=saltApproachGate(i);
 for(let k=0;k<=300;k++)assert.equal(g(sample(k/300),dt,k<220),false);
 assert.equal(g(sample(1),dt),false);
});
