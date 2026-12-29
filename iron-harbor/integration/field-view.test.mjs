import test from 'node:test';
import assert from 'node:assert/strict';
import {scenicTurretPose} from './field-view.js';

test('ordinary turret convention: camera is over the vehicle, swipe up looks higher',()=>{
  const p={x:10,y:2,z:-7,heading:0};
  const level=scenicTurretPose(p);
  const up=scenicTurretPose(p,0,.8);
  assert.deepEqual(level.origin,up.origin);
  assert.ok(level.origin.y>p.y);
  assert.ok(level.target.z<level.origin.z);
  assert.ok(up.target.y>up.origin.y+10);
  assert.ok(scenicTurretPose(p,Math.PI/2).target.x>level.origin.x+10);
});
