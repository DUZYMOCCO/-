import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/r188/three.module.min.js';
import { createInteriorWindowBatch, interiorWindowMode } from '../js/interior-windows.js';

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
