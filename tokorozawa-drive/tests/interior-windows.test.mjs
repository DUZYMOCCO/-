import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/r188/three.module.min.js';
import { createInteriorWindowBatch, interiorWindowMode, cityInteriorEnabled } from '../js/interior-windows.js';
import {
  FACADE_ARCHETYPES,
  createFacadeInteriorUniforms,
  setFacadeInteriorTime,
  attachFacadeInterior,
} from '../js/facade-interior-shader.js';
import { batch, farm } from '../js/rural-art.js';

test('interior window pilot is opt-in and cannot silently affect the regular drive',()=>{
  for(const s of [undefined,'?windows=flat','?windows=anything']) assert.equal(interiorWindowMode(s),'flat');
  assert.equal(interiorWindowMode('?windows=depth'),'depth');
});
test('all virtual windows share one opaque batch and keep an inward basis',()=>{
  const parent=new T.Group();
  const batch=createInteriorWindowBatch(parent);
  assert.equal(batch.build(),null);
  for(let i=0;i<15;i++) batch.add((x,y,z)=>[x, y+x*.02, -z],i*2.5,.3,0,2,2.2,3.5,i/15);
  const mesh=batch.build(),g=mesh.geometry;
  assert.equal(parent.children.length,1);
  assert.equal(g.index.count/3,30);
  assert.equal(mesh.material.transparent,false);
  assert.equal(mesh.material.depthWrite,true);
  const attrs=['roomRight','roomUp','roomIn'].map(name=>new T.Vector3().fromBufferAttribute(g.attributes[name],0));
  assert.ok(attrs.every(v=>Math.abs(v.length()-1)<1e-5));
  assert.ok(Math.abs(attrs[0].dot(attrs[1]))<1e-5);
  assert.equal(attrs[2].z,-1);
  assert.ok(!Object.values(mesh.material.uniforms).some(u=>u.value?.isTexture));
  g.dispose();mesh.material.dispose();
});
test('cityInteriorEnabled turns on 5km parallax interiors by default and respects ?windows=flat', () => {
  assert.equal(cityInteriorEnabled(''), true);
  assert.equal(cityInteriorEnabled('?windows=depth'), true);
  assert.equal(cityInteriorEnabled('?windows=flat'), false);
});
test('facade-interior-shader injects cleanly for all 6 archetypes with instancing support and zero textures', () => {
  const uniforms = createFacadeInteriorUniforms(T, true);
  assert.equal(uniforms.uInteriorEnabled.value, 1);
  setFacadeInteriorTime(uniforms, 'noon');
  assert.ok(uniforms.uInteriorLight.value < 0.15);
  setFacadeInteriorTime(uniforms, 'night');
  assert.equal(uniforms.uInteriorLight.value, 1.0);
  const keys = new Set();
  for (const [name, id] of Object.entries(FACADE_ARCHETYPES)) {
    const mat = new T.MeshStandardMaterial();
    attachFacadeInterior(mat, name, uniforms);
    keys.add(mat.customProgramCacheKey());
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <project_vertex>',
      fragmentShader: '#include <uv_pars_fragment>\n#include <map_fragment>\n#include <emissivemap_fragment>',
    };
    mat.onBeforeCompile(shader);
    assert.ok(shader.vertexShader.includes('USE_INSTANCING'));
    assert.ok(shader.fragmentShader.includes(`fiPaneRect(fract(vMapUv), ${id}`));
    assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance = fiLin * fiEmit'));
    assert.ok(!Object.values(shader.uniforms).some((u) => u.value?.isTexture));
    mat.dispose();
  }
  assert.equal(keys.size, 6);
});
test('rural farm() routes all 16 window openings into the shared interior batch when provided', () => {
  const b = batch();
  const added = [];
  farm(b, 0, 0, 0, 1, '#5a3d33', (pt, x, y, z, w, h, d, seed) => {
    const o = new T.Vector3(...pt(x, y, z));
    const inn = new T.Vector3(...pt(x, y, z + 0.1)).sub(o);
    added.push({ w, h, d, seed, inwardLen: inn.length() });
  });
  assert.equal(added.length, 16);
  assert.ok(added.every((w) => w.d >= 3.0 && w.inwardLen > 0.05 && w.seed >= 0 && w.seed < 1));
});
