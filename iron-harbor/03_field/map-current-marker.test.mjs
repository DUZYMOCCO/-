import test from 'node:test';
import assert from 'node:assert/strict';
import {mapPoint,mapHereInfo} from './controls.js';

test('current-location marker uses the map projection and legend triangle',()=>{
  const p=mapPoint(0,0);
  assert.deepEqual(p,{x:50,z:87});
  const info=mapHereInfo({x:0,z:0,heading:0,evacuationMode:'vehicle'});
  assert.deepEqual(info.here,{x:50,z:87,cls:'is-here',label:'現在地',aria:'現在地（車両）',glyph:'▲'});
  assert.equal(info.wreck,null);
  assert.equal(info.offRange,false);
});

test('on-foot marker keeps the walker position and shows the wreck separately',()=>{
  const info=mapHereInfo({x:10,z:-20,evacuationMode:'foot',evacuationSnapshot:{wreck:{x:24,z:-50}}});
  assert.deepEqual({x:info.here.x,z:info.here.z},{x:mapPoint(10,-20).x,z:mapPoint(10,-20).z});
  assert.equal(info.here.glyph,'▲');
  assert.match(info.here.aria,/徒歩/);
  assert.equal(info.wreck.cls,'is-wreck');
  assert.deepEqual({x:info.wreck.x,z:info.wreck.z},{x:mapPoint(24,-50).x,z:mapPoint(24,-50).z});
  const same=mapHereInfo({x:10,z:-20,evacuationMode:'foot',evacuationSnapshot:{wreck:{x:10.5,z:-20}}});
  assert.equal(same.wreck,null);
});

test('position outside the map is reported instead of drawn at a false point',()=>{
  const info=mapHereInfo({x:0,z:200,evacuationMode:'vehicle'});
  assert.equal(info.here,null);
  assert.equal(info.offRange,true);
  const far=mapHereInfo({x:-600,z:-800,evacuationMode:'down'});
  assert.equal(far.here,null);
  assert.equal(far.wreck,null);
  assert.equal(far.offRange,true);
});

test('mapHereInfo handles invalid coordinates for offRange and foot wreck', () => {
  const wreck = { x: 0, z: 0 };
  for (const bad of [
    { x: null, z: 0 },
    { x: 0, z: null },
    { x: '0', z: 0 },
    { x: 0, z: '10' },
  ]) {
    const info = mapHereInfo({
      ...bad,
      evacuationMode: 'foot',
      evacuationSnapshot: { wreck },
    });
    assert.equal(info.here, null);
    assert.equal(info.offRange, false);
    assert.equal(info.wreck?.x, 50);
    assert.equal(info.wreck?.z, 87);
  }
  const badWreck = mapHereInfo({
    x: null, z: 0, evacuationMode: 'foot',
    evacuationSnapshot: { wreck: { x: '0', z: 0 } },
  });
  assert.equal(badWreck.wreck, null);

  const notFoot = mapHereInfo({
    x: null, z: 0, evacuationMode: 'vehicle', evacuationSnapshot: { wreck },
  });
  assert.equal(notFoot.wreck, null);

  const overlap = mapHereInfo({
    x: 0, z: 0, evacuationMode: 'foot', evacuationSnapshot: { wreck },
  });
  assert.equal(overlap.here?.x, 50);
  assert.equal(overlap.here?.z, 87);
  assert.equal(overlap.offRange, false);
  assert.equal(overlap.wreck, null);

  const out = mapHereInfo({
    x: 1000, z: 0, evacuationMode: 'foot', evacuationSnapshot: { wreck },
  });
  assert.equal(out.here, null);
  assert.equal(out.offRange, true);
  assert.equal(out.wreck?.x, 50);
  assert.equal(out.wreck?.z, 87);
});
