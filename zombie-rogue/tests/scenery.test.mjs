import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { buildMap } from '../../zombie-tps/js/map.js';

const load = () => import('../js/scenery.mjs');
test('the original city daylight and night fog drive distinct sky exposures', async () => {
  const {attachScenery}=await load(), s=new T.Scene(); s.fog=new T.Fog(0x5a6068,14,80);
  const art=attachScenery(s,T); const sky=s.getObjectByName('Painted mountain pass');
  assert.ok(sky.material.uniforms.uDay.value>.85); s.fog.color.set(0x0a1612);art.update(.016);
  assert.ok(sky.material.uniforms.uDay.value<.09); art.dispose();
});
test('city dressing mounts within a mobile draw budget and leaves the host intact on disposal', async () => {
  const {attachScenery} = await load();
  const s = new T.Scene(), original = new T.Group(), map = buildMap('city');
  const fog = s.fog = new T.Fog(0xddccaa,22,70); s.add(original);
  const before = JSON.stringify(map.boxes);
  const art = attachScenery(s,T,{map});
  const meshes = []; s.traverse(o => { if(o.isMesh) meshes.push(o); });
  assert.ok(meshes.length > 1 && meshes.length <= 8);
  const disposed = new Set(); for(const m of meshes) m.geometry.addEventListener('dispose', () => disposed.add(m.geometry));
  art.update(1/60); assert.equal(JSON.stringify(map.boxes),before); assert.equal(s.fog,fog);
  art.dispose(); art.dispose(); art.update(1/60);
  assert.deepEqual(s.children,[original]); assert.equal(disposed.size,new Set(meshes.map(m=>m.geometry)).size);
});
