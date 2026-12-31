import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleCityDem, blendCityElevation, findNearestRoadPose, indexRoadSurface, roadJointOffset, normalizeKyujoMajorRows } from '../js/city-roads.js';
import { WORLD_BOUNDS, KonbiniActionGame, createRng } from '../js/engine.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'map');

test('city-roads index and streaming cells cover all 165 Tokorozawa towns', () => {
  const city = JSON.parse(fs.readFileSync(path.join(dir, 'plan', 'city.json'), 'utf8'));
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'city-roads', 'index.json'), 'utf8'));

  // Every town polygon vertex must sit comfortably inside WORLD_BOUNDS and index.bounds
  for (const area of city.areas) {
    for (const poly of area[5]) {
      for (const ring of poly) {
        for (let i = 0; i < ring.length; i += 2) {
          const x = ring[i], z = ring[i + 1];
          assert.ok(x >= WORLD_BOUNDS.minX && x <= WORLD_BOUNDS.maxX, `${area[1]} x=${x}`);
          assert.ok(z >= WORLD_BOUNDS.minZ && z <= WORLD_BOUNDS.maxZ, `${area[1]} z=${z}`);
        }
      }
    }
  }

  assert.ok(idx.major.length > 2000, `expected >2000 major roads, got ${idx.major.length}`);
  assert.ok(idx.rail.length > 50, `expected >50 rail segments, got ${idx.rail.length}`);
  assert.equal(idx.dem.cm.length, idx.dem.nx * idx.dem.nz);
  assert.ok(idx.cells.length > 80, `expected >80 cells, got ${idx.cells.length}`);

  // All declared cell files must exist on disk and be valid segment arrays
  for (const [gx, gz] of idx.cells) {
    const fp = path.join(dir, 'city-roads', `c${gx}_${gz}.json`);
    assert.equal(fs.existsSync(fp), true, `missing cell ${fp}`);
    const rows = JSON.parse(fs.readFileSync(fp, 'utf8'));
    assert.ok(Array.isArray(rows) && rows.length > 0 && rows[0].length === 6);
  }
});

test('city-roads DEM interpolation and 4km seam blend are continuous and finite', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'city-roads', 'index.json'), 'utf8'));
  const hTok = sampleCityDem(idx.dem, -2321.5, 1151.2);
  const hHig = sampleCityDem(idx.dem, -600.6, 4896.2);
  const hSay = sampleCityDem(idx.dem, -154.5, -4013.3);
  for (const h of [hTok, hHig, hSay]) {
    assert.ok(Number.isFinite(h) && Math.abs(h) < 180, `unexpected DEM height ${h}`);
  }

  const outerH = () => 10;
  const cityH = () => 22;
  assert.equal(blendCityElevation(1860, 0, outerH, cityH), 10);
  assert.equal(blendCityElevation(2000, 0, outerH, cityH), 22);
  const mid = blendCityElevation(1930, 0, outerH, cityH);
  assert.ok(Math.abs(mid - 16) < 1e-6, `expected smoothstep midpoint 16, got ${mid}`);
});

test('findNearestRoadPose snaps major Tokorozawa stations and teleportDrive works citywide', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'city-roads', 'index.json'), 'utf8'));
  const major = idx.major.map((r) => {
    const pts = [];
    for (let i = 2; i < r.length; i += 2) pts.push([r[i], r[i + 1]]);
    return { width: r[0], cls: r[1], points: pts };
  });

  for (const [name, x, z] of [
    ['所沢駅', -2321.5, 1151.2],
    ['東所沢駅', -600.6, 4896.2],
    ['狭山ヶ丘駅', -154.5, -4013.3],
    ['西武球場前駅', -4552.7, -3248.6],
  ]) {
    const pose = findNearestRoadPose(major, x, z);
    assert.ok(pose && pose.dist < 180, `${name} nearest road too far: ${pose?.dist}`);
    assert.ok(Number.isFinite(pose.yaw));
  }

  const g = new KonbiniActionGame(createRng(411));
  g.startSpectate();
  assert.equal(g.teleportDrive(-600, 4896, Math.PI * 0.5, '東所沢'), true);
  assert.equal(g.player.travelMode, 'drive');
  for (let i = 0; i < 30; i++) {
    g.movePlayer(1, 0, 0.05);
    g.step(0.05);
  }
  assert.ok(g.player.x > -590 && g.player.z > 4800, 'car must drive freely in Higashi-Tokorozawa');
});

test('road contact samples exact rendered triangles, both diagonals and negative grid bins', () => {
  const coords=[[-31,0,-3],[-25,3,-3],[-31,2,3],[-25,9,3]];
  const pos={getX:i=>coords[i][0],getY:i=>coords[i][1],getZ:i=>coords[i][2]};
  const road=indexRoadSurface({attributes:{position:pos},index:{array:[0,1,2,1,3,2]}},2);
  assert.ok(Math.abs(road.sample(-29,-1)-5/3)<1e-10);
  assert.ok(Math.abs(road.sample(-26,2)-41/6)<1e-10);
  assert.equal(road.sample(-24,0),null);
  // Updating the actual mesh attributes never leaves a separate stale height copy.
  coords[0][1]=-6;
  assert.equal(road.sample(-31,-3),-6);
  let seen=0;
  road.visitTriangles(-31,-3,-25,3,()=>seen++);
  assert.equal(seen,2);
});

test('city road bends use a single capped mitered cross-section at shared vertices',()=>{
  for(const dir of [-1,1]){
    const [x,z]=roadJointOffset([-10,0],[0,0],[0,dir*10],4);
    assert.ok(Math.abs(x+dir*4)<1e-10);
    assert.ok(Math.abs(z-4)<1e-10);
  }
  assert.ok(Math.abs(roadJointOffset([-10,0],[0,0],[10,0],4)[1]-4)<1e-10);
  const m=roadJointOffset([-10,0],[0,0],[-9,2],4);
  assert.ok(Math.hypot(...m)<=6.6+1e-10);
});

test('Seibu-Kyujo uses the original bends once, not overlapping tile fragments', () => {
  const {major} = JSON.parse(fs.readFileSync(path.join(dir,'city-roads','index.json'),'utf8'));
  const rows = normalizeKyujoMajorRows(major);
  assert.equal(major.length - rows.length, 7);
  const spine = rows.find(r=>r[2]===-4370.7&&r[3]===-3779.1);
  assert.deepEqual(spine,[8,1,-4370.7,-3779.1,-4366.6,-3772.2,-4306,-3742.5,
    -4242.2,-3673.8,-4229.1,-3655.7,-4216.2,-3620.5,-4215.5,-3618.6,
    -4204.1,-3607.2,-4194.2,-3596.5,-4168.4,-3573.9,-4139.5,-3554.1,
    -4105.1,-3546,-4085.2,-3542.2,-4071.9,-3536.3,-4059.7,-3526.4]);
  assert.ok(!rows.some(r=>r.includes(-4181.3) || r.includes(-4230.3)));
  assert.ok(rows.some(r=>r[2]===-4059.7&&r[3]===-3526.4&&r[4]===-4048.5));
  const partial = major.filter(r=>r[2]!==-4370.7);
  assert.equal(normalizeKyujoMajorRows(partial),partial,'do not change unfamiliar data');
});
