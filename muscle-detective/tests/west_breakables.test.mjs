import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../zombie-tps/vendor/three.module.min.js';
import {createWestBreakables,createCrateRegistry,impactWestCrates,CRATE_CAP} from '../js/scene/west_breakables.mjs';
import {resolveTownCollisions,setWestBlockEnabled} from '../js/scene/town_nav.mjs';

const ground=()=>.16;
const pos=[[-53.2,-4.76],[-55.12,-4.99],[-51.64,-4.84]];
test('only descending receiver contact can be delivered to the touched box, and only once',()=>{
 const rows=createCrateRegistry(pos,ground);
 assert.deepEqual(impactWestCrates(rows,[[-53.2,2,-4.6]],[[-53.2,1.3,-4.65]],[0,-1]),[]);
 assert.deepEqual(impactWestCrates(rows,[[-53.2,1.1,-4.6]],[[-53.2,.46,-4.7]],[0,-1]).map(c=>c.id),['west_crate_0']);
 assert.deepEqual(impactWestCrates(rows,[[-53.2,1.1,-4.6]],[[-53.2,.46,-4.7]],[0,-1]),[]);
 assert.equal(rows.filter(x=>x.broken).length,1);
});
test('shared fragments are bounded even at six simultaneous boxes; pool returns to zero',()=>{
 const scene=new T.Scene(), spots=Array.from({length:CRATE_CAP},(_,i)=>[-50-i,-4.7]);
 const p=createWestBreakables(T,scene,{positions:spots,ground});
 const a=spots.map(([x,z])=>[x,1.10,z]),b=spots.map(([x,z])=>[x,.46,z]);
 assert.equal(p.impact(a,b,[0,-1]).length,6);
 assert.equal(p.stats().active,84);
 p.step(.14,{x:-53});assert.ok(p.stats().active>0);
 p.step(.50,{x:-53});assert.equal(p.stats().active,0);
 assert.equal(scene.getObjectByName('Pooled flying wood').visible,false);
 p.reset();assert.equal(p.stats().broken,0);
});
test('player can walk over the spot after breaking but not through the intact box',()=>{
 setWestBlockEnabled(true);
 const p=createWestBreakables(T,new T.Scene(),{positions:pos,ground});
 const [x,z]=pos[0];const q=resolveTownCollisions(x,z+.53,.16,.42,p.collide);
 assert.ok(q.z>z+.8);
 p.impact([[x,1.1,z]],[[x,.48,z]],[0,-1]);
 assert.equal(resolveTownCollisions(x,z+.53,.16,.42,p.collide).z,z+.53);
 setWestBlockEnabled(false);
});
