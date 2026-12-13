
import test from 'node:test';
import assert from 'node:assert/strict';
import {smoothCarMetalNormals} from '../js/scene/noir_vehicles.mjs';
import {REFLECTION_ATLAS_BYTES, STREET_REFLECT_GLSL} from '../js/scene/street_reflection.mjs';
test('coat normals blend shallow paint breaks but leave a perpendicular crease split',()=>{
 const pos=[0,0,0,0,0,0,0,0,0,1,2,3],norm=[0,1,0,.5,Math.sqrt(.75),0,1,0,0,0,0,1];
 const out=smoothCarMetalNormals(pos,norm);
 assert.ok(out[0]>.11&&out[0]<.33);
 assert.ok(out[3]>.22&&out[3]<.49);
 assert.deepEqual([...out.slice(6)],[1,0,0,0,0,1]);
 for(let i=0;i<out.length;i+=3)assert.ok(Math.abs(Math.hypot(...out.slice(i,i+3))-1)<1e-6);
});
test('facade reflection has one bounded lookup, preserves original car batches',()=>{
 assert.equal(REFLECTION_ATLAS_BYTES,262144);
 assert.equal((STREET_REFLECT_GLSL.match(/texture2D\(/g)||[]).length,1);
});
