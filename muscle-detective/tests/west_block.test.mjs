import test from 'node:test';
import assert from 'node:assert/strict';
import { WEST_BLOCK_SPECS, WEST_MIN_X, WEST_COLLIDERS, sampleWestSurface } from '../js/scene/west_block.mjs';
import { setWestBlockEnabled, resolveTownCollisions, sampleWalkableHeight, WORLD_BOUNDS } from '../js/scene/town_nav.mjs';
test('rows: separate footprints and gable/parapet variation',()=>{
 const [a,b]=WEST_BLOCK_SPECS;
 assert.equal(WEST_BLOCK_SPECS.length,2);
 assert.equal(WEST_COLLIDERS.length,2);
 assert.ok(b.x0-a.x1>=2.6);
 assert.ok(b.profileHeight-a.profileHeight>2);
 assert.notEqual(a.roof,b.roof);
});
test('west feature is isolated behind preview switch',()=>{
 setWestBlockEnabled(false);
 assert.equal(resolveTownCollisions(-46,3.2).x,WORLD_BOUNDS.minX);
 setWestBlockEnabled(true);
 assert.equal(resolveTownCollisions(-46,3.2).x,-46);
 assert.equal(resolveTownCollisions(-64,3.2).x,WEST_MIN_X);
 assert.equal(sampleWalkableHeight(-46,-3),.16);
 assert.equal(sampleWalkableHeight(-31,-3),.04);
 setWestBlockEnabled(false);
});
test('alley is walkable and both fronts use original player radius',()=>{
 setWestBlockEnabled(true);
 assert.deepEqual(resolveTownCollisions(-47.25,-10,.16),{x:-47.25,z:-10});
 for(const b of WEST_BLOCK_SPECS){
  const x=(b.x0+b.x1)*.5;
  const r=resolveTownCollisions(x,b.z1+.04,.16);
  assert.ok(r.z>=b.z1+.4199);
 }
 assert.equal(sampleWestSurface(2.2,-3.3),null);
 setWestBlockEnabled(false);
});
