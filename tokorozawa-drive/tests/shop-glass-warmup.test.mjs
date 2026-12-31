import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as T from '../vendor/r188/three.module.min.js';
import {createShopStreets} from '../js/shop-streets.js';

test('shop glass primes exactly once without geometry visible or shops instantiated',()=>{
  const root=new T.Group();
  const windows=new T.Texture();
  const uniforms={
    uInteriorLight:{value:0},uInteriorEnabled:{value:1},uSkyTint:{value:new T.Color()},
  };
  const shops=createShopStreets(T,root,()=>0,windows,uniforms);
  assert.equal(root.children.length,0);
  const finish=shops.primeGlassForFrame();
  const [mesh]=root.children;
  assert.equal(mesh.receiveShadow,true);
  assert.equal(mesh.frustumCulled,false);
  assert.equal(mesh.material.map,windows);
  assert.equal(mesh.material.customProgramCacheKey().endsWith('-pane'),true);
  assert.equal(mesh.geometry.index.count,3);
  assert.ok(mesh.geometry.attributes.position.array.every(p=>p===0));
  assert.equal(mesh.geometry.attributes.paneOrigin.itemSize,4);
  let disposed=0;
  mesh.geometry.addEventListener('dispose',()=>disposed++);
  finish();
  assert.equal(disposed,1);
  assert.equal(root.children.length,0);
  assert.equal(shops.primeGlassForFrame(),null);
  assert.deepEqual(shops.stats(),{pages:0,meshes:0,damage:[]});
  shops.dispose();
});
