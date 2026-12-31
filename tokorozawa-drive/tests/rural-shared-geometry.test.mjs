import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/r188/three.module.min.js';
import { batch } from '../js/rural-art.js';
import { foliageCards } from '../js/rural-shared-geometry.js';

test('shared foliage cards preserve skewed corners, vertex tint, atlas UVs and winding', () => {
  const source=batch(), packed=foliageCards();
  const corners=[[-1,1,-2],[2,1,3],[2.03,7,3],[-.97,7,-2]];
  for (const assembler of [source,packed]) {
    assembler.quad(...corners,'#e0ffd0',.54,1.22,[.003,.503,.497,.997]);
  }
  const map=new T.Texture();
  const a=source.mesh(new T.MeshBasicMaterial({map}),'source');
  const b=packed.mesh(new T.MeshBasicMaterial({map}),'packed');
  const g=b.geometry;
  const vals=(key,i,n)=>Array.from({length:n},(_,j)=>g.attributes[key].getComponent(i,j));
  const bottom=vals('bottom',0,4),top=vals('top',0,4),uv=vals('region',0,4);
  const points=[[bottom[0],bottom[2],bottom[3]],[bottom[1],bottom[2],top[3]],
    [top[1],top[2],top[3]],[top[0],top[2],bottom[3]]];
  const c0=vals('tint0',0,3),c1=vals('tint1',0,3);
  assert.deepEqual(points.flat(),Array.from(a.geometry.attributes.position.array));
  assert.deepEqual([...c0,...c0,...c1,...c1],Array.from(a.geometry.attributes.color.array));
  assert.deepEqual([uv[0],uv[1],uv[2],uv[1],uv[2],uv[3],uv[0],uv[3]],Array.from(a.geometry.attributes.uv.array));
  assert.deepEqual(Array.from(g.index.array),Array.from(a.geometry.index.array));
  assert.equal(g.instanceCount,1);
  assert.ok(corners.every(p=>g.boundingBox.containsPoint(new T.Vector3(...p))));
});
