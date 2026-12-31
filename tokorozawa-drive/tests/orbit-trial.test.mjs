import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ROUTES,routeInput,frameStats } from '../js/orbit-trial.js';

test('trial steers toward its road line and backs off the throttle at speed',()=>{
  for(const r of Object.values(ROUTES)){
    const s=Math.sin(r.yaw),c=Math.cos(r.yaw);
    const p={x:r.x+c,z:r.z-s,carSpeed:0,carYaw:r.yaw};
    const f=routeInput(r,p);
    assert.ok(Math.abs(f.along)<1e-8);
    assert.ok(f.cross>.99&&f.strafe>0&&f.fwd>0);
    assert.ok(routeInput(r,{...p,carSpeed:9}).fwd<0);
  }
});
test('frame p95 and hitch coordinates use unclamped timing',()=>{
  assert.deepEqual(frameStats([]),{count:0,median_ms:null,p95_ms:null,max_ms:null,over_50ms:[]});
  const spike={dt_ms:410,x:-430,z:170};
  const r=frameStats([{dt_ms:16},{dt_ms:17},spike]);
  assert.equal(r.median_ms,17);
  assert.equal(r.p95_ms,410);
  assert.deepEqual(r.over_50ms,[spike]);
});
test('adapted runtime uses the pinned ORBIT trace sampler unchanged',async()=>{
  const a=await readFile(new URL('../js/orbit-trace.mjs',import.meta.url));
  const b=await readFile(new URL('../.agents/skills/realistic-3d/scripts/trace.mjs',import.meta.url));
  assert.equal(a.toString().replace(/\r\n/g,'\n'),b.toString().replace(/\r\n/g,'\n'));
});