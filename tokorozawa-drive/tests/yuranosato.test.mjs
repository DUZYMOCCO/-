import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateLandmarkSpec } from '../js/landmark-spec.js';
import { isInReservedZone, YURAKU_NO_SATO_ZONE } from '../js/reserved-zones.js';
import { findNearestRoadPose } from '../js/city-roads.js';
import { sedan, sweepBox } from '../js/drive.js';
import { ROAD, YURA_SPEC, YURA_START, bays, house, signs, wings, world, yuraBounds, yuraPlantingIsBlocked } from '../js/yura-site.js';

const read = name => JSON.parse(readFileSync(new URL('../assets/map/' + name + '.json', import.meta.url), 'utf8'));
const bodies = yuraBounds();

test('Shimotomi 604 is the custom landmark inside protected block 0570-072', () => {
  assert.deepEqual(validateLandmarkSpec(YURA_SPEC).errors, []);
  assert.equal(YURA_SPEC.id, YURAKU_NO_SATO_ZONE.id);
  assert.ok(YURA_SPEC.replaces.planBlocks.includes('0570-072'));
  const index = read('plan/city').areas.findIndex(([code]) => code === '112080570');
  const ring = read('plan/outer').find(([area, block]) => area === index && block === 72)[3];
  function inside({x,z}) {
    assert.ok(isInReservedZone(x,z));
    let hit = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = ring[j], az = ring[j+1], bx = ring[i], bz = ring[i+1];
      if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) hit = !hit;
    }
    assert.ok(hit, [x,z].join(','));
  }
  inside(YURA_START);
  for (const [,a,b,c,d] of wings) {
    for (const x of [a,b]) for (const z of [c,d]) inside(world(...house(x,z)));
  }
  for (const {u,d} of bays) inside(world(u,d));
  for (const [u,d] of signs) inside(world(u,d));
});

test('the public road, driveway, opening between both signs and spawn are clear', () => {
  const roads = read('city-roads/c2_0').map(([width,cls,...xy]) => ({
    width, cls, points:xy.flatMap((x,i) => i % 2 ? [] : [[x,xy[i+1]]]),
  }));
  const pose = findNearestRoadPose(roads,ROAD.x,ROAD.z);
  assert.equal(pose.width,8);
  assert.ok(pose.dist < .05 && Math.abs(pose.yaw - ROAD.yaw) < .04);
  for (const [start,length] of [[{...world(-56,0),yaw:ROAD.yaw},120],
    [{...world(2,0),yaw:ROAD.yaw+Math.PI/2},14], [YURA_START,12]]) {
    const dx = length*Math.sin(start.yaw), dz = length*Math.cos(start.yaw);
    for (const b of bodies) assert.equal(sweepBox({...sedan,...start}, b, dx, dz), null, b.id);
  }
});

test('parked cars have independent collision boxes clear of walls and other cars', () => {
  const cars = bodies.filter(b => b.kind === 'metal');
  assert.equal(cars.length, bays.filter(b => b.car).length);
  assert.ok(cars.length > 0);
  for (const car of cars) for (const b of bodies) {
    if (car !== b) assert.equal(sweepBox(car,b,0,0), null, car.id + ' / ' + b.id);
  }
});

test('the gate has two solid wings and a walkable paved passage', () => {
  const blocked = (u,d) => {
    const {x,z} = world(...house(u,d));
    return bodies.some(b => x > b.minX-.34 && x < b.maxX+.34 && z > b.minZ-.34 && z < b.maxZ+.34);
  };
  for (let z = -9; z <= -.5; z += .25) {
    for (const x of [13.45,13.9,14.35]) assert.equal(blocked(x,z), false, [x,z].join(','));
  }
  for (const x of [9,18]) assert.equal(blocked(x,-6.8),true);
});

test('Yura planting clears lobby walls and occupied bays while keeping the planted forecourt', () => {
  assert.equal(yuraPlantingIsBlocked(...house(-17.8+8*1.29,5.28),1.01),true);
  assert.equal(yuraPlantingIsBlocked(...house(-17.8+9*1.29,5.28),1.01),true);
  const {u,d}=bays[22];
  assert.equal(yuraPlantingIsBlocked(u,d,.7),true);
  assert.equal(yuraPlantingIsBlocked(...house(-15,5.28),1.01),false);
});

test('outer 4km roads clip beyond 2002m and sync bordering 5m cells including Yuraku-no-Sato', () => {
  const mihara = readFileSync(new URL('../js/mihara-town.js', import.meta.url), 'utf8');
  assert.match(mihara, /Math\.max\(Math\.abs\(mx\),Math\.abs\(mz\)\) > 2002/);
  assert.match(mihara, /Math\.max\(Math\.abs\(px0\), Math\.abs\(pz0\), Math\.abs\(px1\), Math\.abs\(pz1\)\) > 2002/);
  assert.match(mihara, /gx>=-3 && gx<=2 && gz>=-3 && gz<=2/);
  assert.match(mihara, /syncOuterMeshesForRegion\(-2060, 2060, -2060, 2060\)/);
  assert.match(mihara, /key==='2_0'\|\|key==='1_0'/);
  const cityRoads = readFileSync(new URL('../js/city-roads.js', import.meta.url), 'utf8');
  assert.match(cityRoads, /function rebuildCell5mRoads\(/);
  assert.match(cityRoads, /\[\[gx - 1, gz\], \[gx \+ 1, gz\], \[gx, gz - 1\], \[gx, gz \+ 1\]\]/);
});
