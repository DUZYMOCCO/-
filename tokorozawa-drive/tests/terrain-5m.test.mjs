import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TERRAIN_5M_N,
  TERRAIN_5M_BYTES,
  TERRAIN_5M_SIZE,
  sampleTerrain5mCell,
  prioritizeTerrainCells,
} from '../js/terrain-5m.js';
import { computeRoadGrade, driveStep } from '../js/drive.js';
import { buildPlaceholderHouses } from '../js/placeholder-houses.js';
import { KonbiniActionGame, GAME_VERSION } from '../js/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T5_DIR = path.join(ROOT, 'assets', 'map', 'terrain-5m');

function loadBin(key) {
  const buf = fs.readFileSync(path.join(T5_DIR, `t${key}.bin`));
  assert.equal(buf.byteLength, TERRAIN_5M_BYTES, `cell ${key} byte size must be ${TERRAIN_5M_BYTES}`);
  return new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

test('tokorozawa-drive version is 1.1.0 and 16 priority 5m terrain cells exist', () => {
  assert.equal(GAME_VERSION, '1.1.0');
  const idx = JSON.parse(fs.readFileSync(path.join(T5_DIR, 'index.json'), 'utf8'));
  assert.equal(idx.cells.length, 16);
  for (const c of idx.cells) {
    loadBin(c.key);
  }
});

test('all adjacent 5m terrain cell borders share identical elevation (0.00 cm seam)', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(T5_DIR, 'index.json'), 'utf8'));
  const grids = new Map();
  for (const c of idx.cells) grids.set(c.key, { ...c, cm: loadBin(c.key) });

  let pairs = 0;
  for (const c of grids.values()) {
    const right = grids.get(`${c.gx + 1}_${c.gz}`);
    if (right) {
      pairs++;
      for (let iz = 0; iz < TERRAIN_5M_N; iz++) {
        const a = c.cm[iz * TERRAIN_5M_N + (TERRAIN_5M_N - 1)];
        const b = right.cm[iz * TERRAIN_5M_N + 0];
        assert.equal(a, b, `east-west seam mismatch between ${c.key} and ${right.key} at row ${iz}`);
      }
    }
    const south = grids.get(`${c.gx}_${c.gz + 1}`);
    if (south) {
      pairs++;
      for (let ix = 0; ix < TERRAIN_5M_N; ix++) {
        const a = c.cm[(TERRAIN_5M_N - 1) * TERRAIN_5M_N + ix];
        const b = south.cm[0 * TERRAIN_5M_N + ix];
        assert.equal(a, b, `north-south seam mismatch between ${c.key} and ${south.key} at col ${ix}`);
      }
    }
  }
  assert.ok(pairs >= 14, `expected >= 14 adjacent pairs, got ${pairs}`);
});

test('Seibu-Kyujo pilot zone has realistic relief (> 25m) and steep slopes (>= 7%)', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(T5_DIR, 'index.json'), 'utf8'));
  const kyujo = idx.cells.find((c) => c.key === '-5_-4');
  assert.ok(kyujo, 'missing Seibu-Kyujo cell -5_-4');
  assert.ok(kyujo.reliefM > 25, `relief ${kyujo.reliefM}m should exceed 25m`);
  assert.ok(kyujo.maxSlopePct >= 7.0, `maxSlope ${kyujo.maxSlopePct}% should be >= 7%`);

  const cm = loadBin('-5_-4');
  const y0 = sampleTerrain5mCell(cm, -5, -4, -4754, -3228);
  const y1 = sampleTerrain5mCell(cm, -5, -4, -4754 + 50, -3228);
  assert.ok(Number.isFinite(y0) && Number.isFinite(y1));
  assert.ok(Math.abs(y1 - y0) > 0.05, 'expected measurable real terrain gradient near station');
});

test('prioritizeTerrainCells ranks forward-direction cell ahead of rear equidistant cell', () => {
  const cells = [
    { gx: 1, gz: 0, key: '1_0' },   // +X (right, dist=500)
    { gx: 0, gz: -1, key: '0_-1' }, // -Z (behind when yaw=0, dist=500)
    { gx: 0, gz: 1, key: '0_1' },   // +Z (ahead when yaw=0, dist=500)
  ];
  const ordered = prioritizeTerrainCells(cells, 500, 500, 0, 3000);
  assert.equal(ordered[0].key, '0_1');
  assert.equal(ordered[2].key, '0_-1');
});

test('slope driving physics: uphill slows, downhill accelerates, braking holds on steep slope', () => {
  const makeGame = (grade, yaw = 0) => {
    const g = new KonbiniActionGame();
    g.startSpectate(false);
    g.setTravelMode('drive');
    g.player.x = 120;
    g.player.z = 120;
    g.player.yaw = yaw;
    g.player.carYaw = yaw;
    g.player.carSpeed = 10;
    g.getGroundY = (x, z) => z * grade;
    return g;
  };

  // Check grade calculation on +8% uphill
  assert.ok(Math.abs(computeRoadGrade(0, 0, 0, (x, z) => z * 0.08) - 0.08) < 1e-4);

  const uphill = makeGame(0.08);
  driveStep(uphill, 0.5);
  assert.ok(uphill.player.carSpeed < 9.7, `uphill should decelerate car, got ${uphill.player.carSpeed}`);
  assert.ok(uphill.player.gradePct > 7.5);

  const downhill = makeGame(-0.08);
  driveStep(downhill, 0.5);
  assert.ok(downhill.player.carSpeed > 10.3, `downhill should accelerate car, got ${downhill.player.carSpeed}`);
  assert.ok(downhill.player.gradePct < -7.5);

  const hold = makeGame(0.10);
  hold.player.carSpeed = 0.2;
  hold.player.braking = true;
  hold.player.lastDriveInput = false;
  driveStep(hold, 0.5);
  assert.equal(hold.player.carSpeed, 0, 'braking while stopped on steep hill must hold car steady');
});

test('placeholderHouses.syncGround updates active house wall & roof heights when 5m terrain shifts', async () => {
  const THREE = await import('../vendor/r188/three.module.min.js');
  const group = new THREE.Group();
  const sampleData = {
    blocks: ['test'],
    houses: [
      [0, 1, 5800, 120, 80, 60, 60, 0, 0], // x=580, z=12
      [0, 2, 1200, 120, 80, 60, 60, 0, 1], // x=120, z=12 (outside region)
    ],
  };
  let h = 0;
  const ph = buildPlaceholderHouses(THREE, group, sampleData, {
    ground: () => h,
    pbr: {},
    atlases: {},
    landmarkSpecs: [],
  });
  const meshA = group.getObjectByName('placeholder_houses_a');
  const meshRoof = group.getObjectByName('placeholder_houses_roof');
  const m0 = new THREE.Matrix4();
  const r0 = new THREE.Matrix4();
  meshA.getMatrixAt(0, m0);
  meshRoof.getMatrixAt(0, r0);
  const wallYBefore = m0.elements[13];
  const roofYBefore = r0.elements[13];

  h = -1.25;
  const updated = ph.syncGround(() => h, 500, 700, -100, 100);
  assert.equal(updated, 1);

  const m1 = new THREE.Matrix4();
  const r1 = new THREE.Matrix4();
  meshA.getMatrixAt(0, m1);
  meshRoof.getMatrixAt(0, r1);
  assert.ok(Math.abs((m1.elements[13] - wallYBefore) - (-1.25)) < 1e-4, `expected wall shift -1.25, got ${m1.elements[13] - wallYBefore}`);
  assert.ok(Math.abs((r1.elements[13] - roofYBefore) - (-1.25)) < 1e-4, `expected roof shift -1.25, got ${r1.elements[13] - roofYBefore}`);
  ph.dispose();
});
