import test from 'node:test';
import assert from 'node:assert/strict';
import {LAKE_CFG,lakePoint,isInParkLake,resolveParkLakeCollision} from '../js/scene/lake_layout.mjs';
import {WORLD_BOUNDS,PLAYER_RADIUS,resolveTownCollisions,stepFreeRoamCharacter} from '../js/scene/town_nav.mjs';
import {RIVER_CFG,BRIDGE_CFG} from '../js/scene/river_bridge.mjs';
import {DISTRICT_ZONES} from '../js/scene/town_district.mjs';
import {TRAFFIC_CFG} from '../js/scene/city_life.mjs';

test('lake collision and geometry share shoreline and whole promenade fits in world', () => {
  for (let i=0;i<360;i++) {
    const a=i*Math.PI/180, a0=lakePoint(a,-.020), a1=lakePoint(a,.15);
    assert.equal(isInParkLake(a0[0],a0[2]),true);
    assert.equal(isInParkLake(a1[0],a1[2]),false);
    assert.equal(isInParkLake(LAKE_CFG.x,LAKE_CFG.z),true);
    const p=resolveParkLakeCollision(a0[0],a0[2],PLAYER_RADIUS);
    assert.equal(isInParkLake(p.x,p.z),false);
    assert.deepEqual(resolveParkLakeCollision(a1[0],a1[2],PLAYER_RADIUS),{x:a1[0],z:a1[2]});
    assert.ok(p.x<WORLD_BOUNDS.maxX && p.z<WORLD_BOUNDS.maxZ && p.z>WORLD_BOUNDS.minZ);
  }
});

test('a traversal crosses the footbridge and reaches the lake but not the wet basin', () => {
  const a={x:23,z:BRIDGE_CFG.centerZ,y:.12,vy:0,onGround:true,yaw:0};
  let maxY=0,result,firstShore;
  for(let i=0;i<690;i++) {
    result=stepFreeRoamCharacter(a,1/60,{moveX:1,camYaw:0});
    maxY=Math.max(a.y,maxY);
    if (i===288) firstShore={x:a.x,z:a.z,y:a.y};
    assert.equal(isInParkLake(a.x,a.z),false);
  }
  const inwardX=firstShore.x+(LAKE_CFG.x-firstShore.x)*.01;
  const inwardZ=firstShore.z+(LAKE_CFG.z-firstShore.z)*.01;
  const bound=resolveParkLakeCollision(inwardX,inwardZ,PLAYER_RADIUS);
  assert.ok(maxY>.29 && firstShore.x>LAKE_CFG.west && Math.hypot(firstShore.x-bound.x,firstShore.z-bound.z)<.001);
  assert.ok(Math.hypot(bound.x-inwardX,bound.z-inwardZ)>.1);
  assert.ok(a.x>firstShore.x+2,'continued input slides around the bank, never through it');
  assert.equal(result.areaName,'東の湖公園・湖畔遊歩道');
});

test('bridge rail holds its course instead of pushing the actor sideways onto a bank', () => {
  const a={x:28.2,z:BRIDGE_CFG.centerZ,y:.31,onGround:true};
  for(let i=0;i<120;i++)stepFreeRoamCharacter(a,1/60,{moveY:1,camYaw:0});
  assert.equal(a.x,28.2);
  assert.ok(a.z>=BRIDGE_CFG.z0+PLAYER_RADIUS);
  assert.equal(a.y,.31);
  const west=resolveTownCollisions(25.3,1,.04);
  assert.ok(west.x<RIVER_CFG.x0-RIVER_CFG.fenceSetback);
});

test('car hard-stop setup keeps body/paint west of the existing embankment', () => {
  const end=DISTRICT_ZONES.find(({id})=>id==='roadway').x1;
  assert.ok(TRAFFIC_CFG.x1+TRAFFIC_CFG.carHalfLength<end);
  assert.ok(end<RIVER_CFG.x0-RIVER_CFG.fenceSetback);
});
