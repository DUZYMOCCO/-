import test from 'node:test';
import assert from 'node:assert/strict';
import { BREEZE_GAP, BREEZE_SITES, createBreezeGate } from '../js/road-breeze.js';

const gateSpec=(id,x)=>({id,group:id,x,z:0,ux:1,uz:0,halfWidth:4,kind:0});
const frame=(gate,x,z=0,carSpeed=8)=>gate(.05,{x,z,drive:true,car:{carSpeed}});

test('breeze starts only on a moving road entry and cannot repeat by rocking near the gate',()=>{
 const gate=createBreezeGate([gateSpec('A',0),gateSpec('B',70)]);
 assert.equal(frame(gate,-30),null);
 assert.equal(frame(gate,-22).match.id,'A');
 for(let i=0;i<500;i++)assert.equal(frame(gate,-22,0,0),null);
 for(let i=0;i<20;i++)assert.equal(frame(gate,i%2?-27:-22),null);
 for(let x=-22;x<=53;x+=3)assert.equal(frame(gate,x)?.match,undefined);
 assert.equal(frame(gate,140).stop,true);
});

test('driving cooldown expires, stationary time does not, and opposite directions work',()=>{
 const gate=createBreezeGate([gateSpec('A',0),gateSpec('B',300)]);
 frame(gate,-30);
 assert.equal(frame(gate,-22).match.id,'A');
 frame(gate,115); // large position change stops the previous burst
 for(let i=0;i<10000;i++)assert.equal(frame(gate,115,0,0),null);
 for(let i=0;i<Math.ceil(BREEZE_GAP/.05)+2;i++)frame(gate,115+i%2);
 frame(gate,330);
 const next=frame(gate,320);
 assert.equal(next.match.id,'B');
 assert.equal(next.fx,-1);
 assert.equal(gate(.05,{drive:false}).stop,true);
});

test('only selected district roads qualify, not every forest',()=>{
 assert.ok(BREEZE_SITES.length>=7);
 assert.deepEqual([...new Set(BREEZE_SITES.map(site=>site.kind))],[0,1]);
 assert.ok(BREEZE_SITES.every(site=>Number.isFinite(site.x)&&Number.isFinite(site.z)));
 const gate=createBreezeGate([gateSpec('A',0)]);
 frame(gate,-26,7);
 assert.equal(frame(gate,-22,7),null);
});
