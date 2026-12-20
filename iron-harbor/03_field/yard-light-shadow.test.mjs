import assert from 'node:assert/strict';
import test from 'node:test';
import {yardShadowTip,yardLamps} from './shadows.js';

test('an occluder casts away from each lamp independently',()=>{
  const left=yardShadowTip([-5,3,0],[0,0,0],1);
  const right=yardShadowTip([5,3,0],[0,0,0],1);
  assert.deepEqual(left,[2.5,0]);
  assert.deepEqual(right,[-2.5,0]);
  assert.equal(yardLamps.length,2);
});
test('low props have short shadows and tall occluders are capped',()=>{
  const lamp=[0,3,0],point=[0,0,4];
  assert.deepEqual(yardShadowTip(lamp,point,0),[0,4]);
  assert.ok(yardShadowTip(lamp,point,1)[1]<yardShadowTip(lamp,point,2)[1]);
  assert.deepEqual(yardShadowTip(lamp,point,5),[0,12]);
});
