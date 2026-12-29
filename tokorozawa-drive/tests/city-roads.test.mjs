import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleCityDem, blendCityElevation, findNearestRoadPose } from '../js/city-roads.js';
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
