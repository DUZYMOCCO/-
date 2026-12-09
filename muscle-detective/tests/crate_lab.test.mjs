import test from 'node:test';
import assert from 'node:assert/strict';
import {checkDebris,createBurst,sweptCrate} from '../crate-lab/debris.mjs';
const profile={shards:14,life:.5,lift:2.4,spread:2.2};
test('swept crossing but no false higher pass or side miss',()=>{
 assert.equal(sweptCrate([-2,.1,0],[2,.1,0],[0,0,0]),true);
 assert.equal(sweptCrate([-2,1.1,0],[2,1.1,0],[0,0,0]),false);
 assert.equal(sweptCrate([-2,.1,1],[2,.1,1],[0,0,0]),false);
});
test('500 consecutive shatters, never beyond fixed capacity; no remaining shards after expiry',()=>{
 const pool=createBurst(profile),sample=new Float32Array(6);
 for(let i=0;i<500;i++){
   pool.spawn(1,17);assert.equal(pool.active,14);
   for(let step=0;step<32;step++){
     const n=pool.step(1/60);assert.ok(n>=0&&n<=14);
     for(let j=0;j<14;j++)if(pool.sample(j,sample))assert.ok(sample[1]>=.034);
   }
   assert.equal(pool.active,0);
   assert.equal(pool.sample(0,sample),false);
 }
});
test('bounds reject runaway or malformed proposals',()=>{
 assert.throws(()=>checkDebris({...profile,shards:100}));
 assert.throws(()=>checkDebris({...profile,life:Infinity}));
});
