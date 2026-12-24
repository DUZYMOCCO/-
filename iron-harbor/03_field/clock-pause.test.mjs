import test from 'node:test';
import assert from 'node:assert/strict';
import {clockStopped,frameDelta} from './clock-pause.js';
import {makeState,tick} from './travel.js';

test('map and every blocking menu flag stops the clock while ordinary play runs',()=>{
 assert.equal(clockStopped({}),false);
 assert.equal(clockStopped({menu:true}),true);
 assert.equal(clockStopped({paused:true}),true);
 assert.equal(clockStopped({lost:true}),true);
 assert.equal(clockStopped({hidden:true}),true);
 const s=makeState(),hour=s.hour;
 tick(s,{brake:true},1/60);
 assert.ok(s.time>0&&s.hour!==hour);
});

test('closing a menu does not replay the time spent reading it',()=>{
 let previous=0,wasStopped=null;
 const step=(now,stopped)=>{const f=frameDelta(now,previous,stopped,wasStopped);previous=f.previous;wasStopped=f.stopped;return f.dt;};
 assert.equal(step(1000,false),0);
 const drive=step(1000+1000/60,false);
 assert.ok(Math.abs(drive-1/60)<1e-9);
 // rAF was stalled or throttled while the map stayed open for 60 seconds.
 assert.equal(step(1000+1000/60+60000,true),0);
 // Closing the map: the first resumed frame is zero, then ordinary frames return.
 assert.equal(step(1000+1000/60+61000,false),0);
 assert.ok(Math.abs(step(1000+1000/60+61000+1000/60,false)-1/60)<1e-9);
});

test('a single stalled frame stays bounded in ordinary play',()=>{
 const f=frameDelta(5000,1000,false,false);
 assert.equal(f.dt,.17);
});
