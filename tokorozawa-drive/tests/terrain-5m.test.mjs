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
  kyujoRoadBlend,
  cutKyujoRoadIntrusions,
  lowerVisualGridAtRoad,
} from '../js/terrain-5m.js';
import { computeRoadGrade, driveStep } from '../js/drive.js';
import { buildPlaceholderHouses } from '../js/placeholder-houses.js';
import { generateRoadsideLayout } from '../js/roadside-scenery.js';
import {
  applyStorePadBlend,
  computeFootprintElevation,
  sampleEdgeHeights,
  computeApronSlopeY,
  TERRAIN_5M_CORE_KEYS,
} from '../js/core-terrain-5m.js';
import { KonbiniActionGame, GAME_VERSION, SEIBU_KYUJO_SPAWN } from '../js/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T5_DIR = path.join(ROOT, 'assets', 'map', 'terrain-5m');

function loadBin(key) {
  const buf = fs.readFileSync(path.join(T5_DIR, `t${key}.bin`));
  assert.equal(buf.byteLength, TERRAIN_5M_BYTES, `cell ${key} byte size must be ${TERRAIN_5M_BYTES}`);
  return new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

test('release manifest matches the runtime version 1.12.7 and 90 5km-radius 5m terrain cells exist', () => {
  const manifest = fs.readFileSync(path.join(ROOT, 'sw-assets.js'), 'utf8');
  assert.equal(manifest.match(/gameVersion:\s*'([^']+)'/)?.[1], GAME_VERSION);
  assert.equal(GAME_VERSION, '1.12.7');
  const idx = JSON.parse(fs.readFileSync(path.join(T5_DIR, 'index.json'), 'utf8'));
  assert.equal(idx.cells.length, 90);
  assert.equal(idx.radiusM, 5000);
  for (const c of idx.cells) {
    loadBin(c.key);
  }
  // Every city-roads cell intersecting r <= 5000m is covered
  const cr = JSON.parse(fs.readFileSync(path.resolve('assets/map/city-roads/index.json'), 'utf8'));
  const t5Set = new Set(idx.cells.map((c) => c.key));
  for (const [gx, gz] of cr.cells) {
    const dx = Math.max(0, gx * 1000, -(gx + 1) * 1000);
    const dz = Math.max(0, gz * 1000, -(gz + 1) * 1000);
    if (Math.hypot(dx, dz) <= 5000) {
      assert.ok(t5Set.has(`${gx}_${gz}`), `5km city cell ${gx}_${gz} missing from terrain-5m`);
    }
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

test('stadium road refinement fully covers the start and fades before other districts', () => {
  const { x, z } = SEIBU_KYUJO_SPAWN;
  assert.equal(kyujoRoadBlend(x,z), 1);
  assert.equal(kyujoRoadBlend(x+170,z), 1);
  assert.equal(kyujoRoadBlend(x+215,z), .5);
  assert.equal(kyujoRoadBlend(x+260,z), 0);
  assert.equal(kyujoRoadBlend(0,0), 0);
  const y = new Float64Array(101*101).fill(1);
  const pos = { getY: i => y[i], setY: (i,h) => { y[i]=h; } };
  cutKyujoRoadIntrusions(pos, -5, -4, 100, () => 0);
  const changed = y.filter(h => h !== 1);
  assert.ok(changed.length > 30 && changed.length < 250);
  assert.equal(y[0],1);
  assert.ok(changed.every(h => h <= 1));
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

test('v1.3.0 BOB hero car, roadside props GLBs, and MatSynth scenery WebPs are valid', () => {
  const readGlb = (rel) => {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF', `${rel} magic`);
    const jlen = buf.readUInt32LE(12);
    const doc = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8'));
    const out = {};
    for (const m of doc.meshes || []) {
      const acc = doc.accessors[m.primitives[0].attributes.POSITION];
      out[m.name] = { min: acc.min, max: acc.max };
    }
    return { size: buf.byteLength, meshes: out };
  };

  const car = readGlb('assets/models/hero_car_bob.glb');
  assert.ok(car.size > 40000 && car.size < 450000, `unexpected hero car size: ${car.size}`);
  for (const name of ['body', 'glass', 'trim', 'tail_lights', 'head_lights', 'alloy', 'plate', 'wheel_tire', 'wheel_rim', 'wheel_caliper']) {
    assert.ok(car.meshes[name], `missing hero car mesh: ${name}`);
  }
  assert.ok(car.meshes.head_lights.max[2] > 1.5, 'headlights must face +Z');
  assert.ok(car.meshes.tail_lights.min[2] < -1.5, 'taillights must face -Z');

  const props = readGlb('assets/models/roadside_race_bob.glb');
  for (const name of ['guardrail', 'delineator_post', 'delineator_ref', 'lamp_pole', 'lamp_head', 'pine_trunk', 'pine_crown']) {
    assert.ok(props.meshes[name], `missing prop mesh: ${name}`);
  }

  for (const f of [
    'ms_terrain_meadow_albedo.webp',
    'ms_terrain_meadow_normal.webp',
    'ms_asphalt_race_albedo.webp',
    'ms_asphalt_race_normal.webp',
    'ms_asphalt_race_rough.webp',
  ]) {
    const st = fs.statSync(path.join(ROOT, 'assets', 'textures', 'matsynth', f));
    assert.ok(st.size > 2000, `MatSynth map too small: ${f} (${st.size})`);
  }
});

test('generateRoadsideLayout populates Sayama hill road while keeping carriageway clear', () => {
  const cm = loadBin('-5_-4');
  const gy = (x, z) => sampleTerrain5mCell(cm, -5, -4, x, z);
  const cityIdx = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'map', 'city-roads', 'index.json'), 'utf8'));
  const major = cityIdx.major.map((r) => {
    const pts = [];
    for (let i = 2; i < r.length; i += 2) pts.push([r[i], r[i + 1]]);
    return { width: r[0], cls: r[1], points: pts };
  });
  const layout = generateRoadsideLayout(-5, -4, major, [], gy);
  assert.ok(layout.guardrails.length > 10, `expected guardrails on -5_-4, got ${layout.guardrails.length}`);
  assert.ok(layout.delineators.length > 4, `expected delineators on -5_-4, got ${layout.delineators.length}`);
  assert.ok(layout.lamps.length > 1, `expected lamps on -5_-4, got ${layout.lamps.length}`);
  assert.ok(layout.pines.length + layout.broadleaves.length > 50, 'expected Sayama hillside forest');

  const segs = [];
  for (const rd of major) {
    for (let i = 0; i < rd.points.length - 1; i++) {
      const [ax, az] = rd.points[i], [bx, bz] = rd.points[i + 1];
      if (Math.max(ax, bx) < -5050 || Math.min(ax, bx) > -3950) continue;
      if (Math.max(az, bz) < -4050 || Math.min(az, bz) > -2950) continue;
      segs.push({ ax, az, bx, bz, halfW: rd.width * 0.5 });
    }
  }
  const distTo = (px, pz, s) => {
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const l2 = dx * dx + dz * dz;
    const t = l2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((px - s.ax) * dx + (pz - s.az) * dz) / l2));
    return Math.hypot(px - (s.ax + dx * t), pz - (s.az + dz * t)) - s.halfW;
  };
  for (const it of [...layout.guardrails, ...layout.delineators, ...layout.lamps]) {
    for (const s of segs) {
      assert.ok(distTo(it.x, it.z, s) >= 0.45, `roadside prop intrudes on road: ${JSON.stringify(it)}`);
    }
  }
  for (const tr of [...layout.pines, ...layout.broadleaves]) {
    for (const s of segs) {
      assert.ok(distTo(tr.x, tr.z, s) >= 3.8, `tree too close to road: ${JSON.stringify(tr)}`);
    }
  }
});

test('Stage 4 core 5m pad blend, building foundations/retaining walls, school edge & apron slope', () => {
  // Store pad blend: strict 0 inside 24m, smooth transition 24..36m, exact y5 outside 36m
  assert.equal(applyStorePadBlend(0, 0, 2.5), 0);
  assert.equal(applyStorePadBlend(18, 15, -1.8), 0);
  assert.equal(applyStorePadBlend(36, 0, -1.8), -1.8);
  assert.equal(applyStorePadBlend(100, 100, 3.2), 3.2);
  const mid = applyStorePadBlend(30, 0, -2.0);
  assert.ok(mid < -0.5 && mid > -1.5, `expected midpoint blend around -1.0, got ${mid}`);

  // Load actual 4 core 5m terrain cells covering the 1km detailed core
  const cells = new Map();
  for (const key of TERRAIN_5M_CORE_KEYS) cells.set(key, loadBin(key));
  const coreGround = (x, z) => {
    const gx = Math.floor(x / TERRAIN_5M_SIZE);
    const gz = Math.floor(z / TERRAIN_5M_SIZE);
    const cm = cells.get(`${gx}_${gz}`);
    assert.ok(cm, `missing core cell ${gx}_${gz}`);
    return applyStorePadBlend(x, z, sampleTerrain5mCell(cm, gx, gz, x, z));
  };

  // Validate foundations & retaining walls across EVERY real GSI building in mihara_1km.json
  const mihara = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'map', 'mihara_1km.json'), 'utf8'));
  let wallCount = 0;
  let railCount = 0;
  for (const b of mihara.b) {
    const pts = [];
    for (let i = 2; i < b.length; i += 2) pts.push([b[i] * 0.1, b[i + 1] * 0.1]);
    if (pts.length < 3) continue;
    const elev = computeFootprintElevation(pts, coreGround);
    assert.ok(elev.foundationBot <= elev.minY - 0.85, `foundation too shallow: ${JSON.stringify(elev)}`);
    assert.ok(elev.padY >= elev.maxY - 0.25, `uphill side buried: ${JSON.stringify(elev)}`);
    if (elev.hasRetainingWall) wallCount++;
    if (elev.hasRetainingRail) railCount++;
  }
  assert.ok(wallCount >= 50, `expected retaining walls on sloped 1km lots, got ${wallCount}`);
  assert.ok(railCount >= 3, `expected safety rails on steepest 1km lots, got ${railCount}`);

  // Steepest building #1409 must trigger both retaining wall & safety rail
  const b1409 = mihara.b[1409];
  const pts1409 = [];
  for (let i = 2; i < b1409.length; i += 2) pts1409.push([b1409[i] * 0.1, b1409[i + 1] * 0.1]);
  const e1409 = computeFootprintElevation(pts1409, coreGround);
  assert.equal(e1409.hasRetainingWall, true);
  assert.equal(e1409.hasRetainingRail, true);

  // School wall subdivision & apron slope continuity
  const wallPts = sampleEdgeHeights(67.74, 26.6, 138.0, 26.6, coreGround, 4.5);
  assert.ok(wallPts.length >= 16);
  for (let i = 1; i < wallPts.length; i++) {
    assert.ok(Math.hypot(wallPts[i][0] - wallPts[i - 1][0], wallPts[i][1] - wallPts[i - 1][1]) <= 4.51);
  }
  const rect = { minZ: -3.0, maxZ: 12.2 };
  const yLot = computeApronSlopeY(232, 12.2, rect, 14.8, () => -0.7);
  const yRoad = computeApronSlopeY(232, 14.8, rect, 14.8, () => -0.7);
  assert.ok(Math.abs(yLot - (-0.652)) < 1e-4);
  assert.ok(Math.abs(yRoad - (-0.678)) < 1e-4);
});

test('visual grid trims the obstructing triangle while leaving neighbours and tile edges alone',()=>{
  const seg=4,y=new Float64Array(25).fill(1);
  const pos={getY:i=>y[i],setY:(i,h)=>{y[i]=h;}};
  assert.equal(lowerVisualGridAtRoad(pos,-10,-10,seg,5,-4,-4,0),true);
  assert.equal(y[0],1);
  assert.ok(y[6]<0&&y[7]<0&&y[11]<0&&y[12]===1);
  assert.equal(lowerVisualGridAtRoad(pos,-10,-10,seg,5,-4,-4,0),false);
  assert.equal(lowerVisualGridAtRoad(pos,-10,-10,seg,5,-9,-9,0),false);
});
