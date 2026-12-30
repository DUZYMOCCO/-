import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/r188/three.module.min.js';
import { ROADSIDE_RETAIL, ROADSIDE_PLACES, placeOutline, inPlacePlantingClearance, roadsidePlaceColliders, buildRoadsidePlace } from '../js/roadside-places.js';
import { SHOPS, shopApron, shopWallUV } from '../js/roadside-shops.js';
test('all four approved types have two locations; no large park or duplicate shop site',()=>{
  const all=[...ROADSIDE_PLACES,...ROADSIDE_RETAIL];
  assert.equal(new Set(all.map(s=>s.id)).size,8);
  for(const kind of ['fuel','market','drug','park'])assert.equal(all.filter(s=>s.kind===kind).length,2);
  for(const s of all){
    assert.ok(Math.hypot(...s.center)<5000 && s.source.startsWith('https://'));
    assert.ok(SHOPS.every(old=>Math.hypot(old.center[0]-s.center[0],old.center[1]-s.center[1])>25));
    if(s.kind==='park')assert.ok(s.width*s.depth<1700);
  }
  for(const s of ROADSIDE_RETAIL){
    const apron=shopApron(s);
    assert.ok(apron.width>7,s.id);
    const uv=shopWallUV(s.style,true);
    assert.ok(uv.every(x=>x>0&&x<1));
  }
});
test('each small-site model is one finite static mesh and its planting clearance matches its footprint',()=>{
  const ground=(x,z)=>.023*x+.009*z;
  for(const s of ROADSIDE_PLACES){
    for(const p of placeOutline(s))assert.ok(inPlacePlantingClearance(...p));
    const mesh=buildRoadsidePlace(T,s,ground);
    assert.ok(mesh.isMesh);
    assert.ok(mesh.geometry.attributes.position.count>100 && mesh.geometry.attributes.position.count<9000,s.id);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(mesh.geometry.boundingSphere.radius<40);
    mesh.geometry.dispose();mesh.material.dispose();
  }
  assert.equal(roadsidePlaceColliders().length,4);
  assert.equal(inPlacePlantingClearance(0,0),false);
});
