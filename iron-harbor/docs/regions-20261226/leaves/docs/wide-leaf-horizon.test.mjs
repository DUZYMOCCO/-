import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../03_field/vendor/three.module.min.js';
import {attachWideLeafHorizon} from './wide-leaf-horizon.js';

for(const kind of ['maple','ginkgo']){
  test(kind+' uses one 4500m backstop without owning shared texture',()=>{
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,2,.2,560);
    const fog=new T.FogExp2(0xcabfac,.0064);scene.fog=fog;
    const ground=new T.Mesh(new T.PlaneGeometry(449,468),new T.MeshBasicMaterial());
    ground.rotateX(-Math.PI/2);scene.add(ground);
    const tex=new T.Texture();tex.wrapS=tex.wrapT=T.RepeatWrapping;
    let texDisposal=0;tex.addEventListener('dispose',()=>texDisposal++);
    const w=attachWideLeafHorizon(scene,camera,ground,tex,kind);
    assert.deepEqual([w.stats.width,w.stats.depth,w.stats.triangles,w.stats.draws],[4500,4500,800,1]);
    assert.ok(new T.Box3().setFromObject(w.mesh).max.y<new T.Box3().setFromObject(ground).min.y);
    assert.equal(scene.children.length,2);
    assert.equal(w.mesh.material.map,tex);
    assert.equal(tex.wrapS,T.RepeatWrapping);
    w.dispose();w.dispose();
    assert.equal(scene.children.length,1);
    assert.equal(camera.far,560);
    assert.equal(scene.fog,fog);
    assert.equal(texDisposal,0);
  });
}

import {createGinkgoDriveState,stepGinkgoDrive,GINKGO_WIDE_LANE} from './ginkgo-avenue-core.js';
test('optional lane really drives through the old end and stops at new end',()=>{
  const stock=createGinkgoDriveState();
  let a=stock,b=stock;
  for(let i=0;i<10500;i++){
    a=stepGinkgoDrive(a,{throttle:1},.05);
    b=stepGinkgoDrive(b,{throttle:1},.05,GINKGO_WIDE_LANE);
  }
  assert.equal(a.z,560);
  assert.equal(b.z,4400);
  assert.equal(b.speed,0);
  assert.ok(Math.abs(b.odometer-4400)<.5);
});

import {makeTreeProxy} from './ginkgo-tree-proxy.js';
test('tree proxy is one 108-slot batch with a grounded and shared bake',()=>{
  const tex=new T.Texture();
  let disposed=0;tex.addEventListener('dispose',()=>disposed++);
  const p=makeTreeProxy(tex);
  p.setAt(0,-7.5,1224,.8,1);
  p.setAt(1,7.5,1224,.8,.98);
  p.commit(2);
  assert.equal(p.mesh.instanceMatrix.count,108);
  assert.equal(p.mesh.count,2);
  assert.equal(p.mesh.geometry.index.count/3,2);
  assert.equal(p.mesh.material.map,tex);
  assert.equal(p.mesh.material.transparent,false);
  assert.equal(p.mesh.material.fog,true);
  const world=new T.Matrix4();p.mesh.getMatrixAt(0,world);
  const root=new T.Vector3(0,0,0).applyMatrix4(world);
  assert.deepEqual(root.toArray(),[-7.5,0,1224]);
  p.mesh.geometry.computeBoundingBox();
  assert.equal(p.mesh.geometry.boundingBox.min.y,-16*11/512);
  p.dispose();assert.equal(disposed,0);
});

import {leafOceanFrameSrc} from './leaf-ocean-entry.js';
test('wide driving is restricted to the golden district and retains equipped armor',()=>{
  const opts='?gold-route=1&leaf-armor=shell';
  assert.equal(leafOceanFrameSrc('ginkgo',opts),'ginkgo-leaf-ocean.html?wide=1&leaf-armor=shell');
  assert.equal(leafOceanFrameSrc('maple',opts),'maple-leaf-ocean.html?leaf-armor=shell');
  assert.equal(leafOceanFrameSrc('ginkgo','?leaf-armor=patch'),'ginkgo-leaf-ocean.html?leaf-armor=patch');
});
