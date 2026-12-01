import assert from 'node:assert/strict';
import test from 'node:test';
import { createHousesState } from '../js/houses.mjs';
import { sites } from '../js/field.mjs';
import { WORLD_SCALE, planWideSites, planWideHouses, planWideEncounters } from '../js/world_scale.mjs';

const start = { x: 0, z: 4 };
const lcg = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const assertSeparated = (points, min) => {
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
    assert.ok(dist(points[i], points[j]) >= min, `${points[i].id} / ${points[j].id}`);
  }
};

test('recommended map and player-local enemy pacing obey the scale contract', () => {
  const { half, spawn } = WORLD_SCALE;
  assert.equal(half, 105);
  const { minDist, maxDist, despawnDist, initialCount, targetAlive, defenseTargetAlive, respawnInterval, defenseRespawnInterval } = spawn;
  assert.deepEqual([minDist, maxDist, despawnDist], [28, 82, 115]);
  for (const ratio of [10 / initialCount, 12 / targetAlive, 16 / defenseTargetAlive, respawnInterval / 1.8, defenseRespawnInterval / 1.0]) {
    assert.ok(ratio >= 3 && ratio <= 5, ratio);
  }
});

test('sites and houses approximately one fifth as dense as the current 88 m map', () => {
  const oldMap = { half: 44, playerStart: start };
  const half = WORLD_SCALE.half;
  const oldCount = createHousesState(oldMap, lcg(1)).items.length + sites(oldMap).length - 1;
  const wideCount = planWideHouses(start, half, lcg(1)).length + planWideSites(start, half, lcg(1)).length - 1;
  const densityRatio = (wideCount / (2 * half) ** 2) / (oldCount / (2 * oldMap.half) ** 2);
  assert.ok(densityRatio >= 0.16 && densityRatio <= 0.22, densityRatio);
});

test('recommended map meets distances and bounds across seeds and start locations', () => {
  const half = WORLD_SCALE.half;
  const starts = [start, { x: 83, z: -79 }, { x: -86, z: 91 }];
  for (const origin of starts) for (let seed = 0; seed < 32; seed++) {
    const supply = planWideSites(origin, half, lcg(seed));
    const houses = planWideHouses(origin, half, lcg(seed));
    assert.equal(supply.length, 4);
    assert.deepEqual({ x: supply[0].x, z: supply[0].z }, origin);
    assert.equal(supply[0].id, 'home');
    assert.equal(houses.length, 5);
    assert.ok(['ordinary', 'friendly', 'trader', 'bandit'].every((kind) => houses.some((h) => h.kind === kind)));
    assertSeparated(supply.slice(1), 55);
    assertSeparated(houses, 42);
    for (const p of [...supply.slice(1), ...houses]) {
      assert.ok(dist(p, origin) >= 32, p.id);
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) <= half - 10, p.id);
      if ('yaw' in p) assert.equal(p.yaw, Math.atan2(origin.x - p.x, origin.z - p.z));
    }
  }
});

test('layouts repeat with equal RNG seeds and change with different seeds', () => {
  for (const plan of [planWideSites, planWideHouses, planWideEncounters]) {
    assert.deepEqual(plan(start, 105, lcg(43)), plan(start, 105, lcg(43)));
    assert.notDeepEqual(plan(start, 105, lcg(43)), plan(start, 105, lcg(5)));
  }
});

test('navigation gate and occupied clearance apply without bypassing layout rules', () => {
  const supply = planWideSites(start, 105, lcg(17));
  const avoid = supply.slice(1);
  const isOpen = ({ z }) => z < 70;
  const houses = planWideHouses(start, 105, lcg(17), { isOpen, avoid });
  assert.equal(houses.length, 5);
  const encounters = planWideEncounters(start, 105, lcg(17), { isOpen, avoid: [...avoid, ...houses] });
  assert.equal(encounters.length, 1);
  for (const p of [...houses, ...encounters]) {
    assert.ok(isOpen(p));
    assert.ok(avoid.every((pt) => dist(pt, p) >= WORLD_SCALE.landmarks.crossSpacing));
  }
  assert.ok(houses.every((h) => dist(h, encounters[0]) >= WORLD_SCALE.landmarks.crossSpacing));
});

test('persistent enemy anchors retain about one fifth of the old global density without widening the active budget', async () => {
  const scale = await import('../js/world_scale.mjs');
  const { half, spawn } = scale.WORLD_SCALE;
  const anchors = scale.planWideEnemyAnchors(start, half, lcg(21));
  assert.equal(anchors.length, spawn.worldAnchorCount);
  const densityRatio = (anchors.length / (2 * half) ** 2) / (12 / 88 ** 2);
  assert.ok(densityRatio >= 0.18 && densityRatio <= 0.22, densityRatio);
  assert.ok(anchors.length > spawn.targetAlive);
  assertSeparated(anchors, 24);
  for (const p of anchors) {
    assert.ok(dist(start, p) >= spawn.minDist);
    assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) <= half - 10);
  }
  assert.deepEqual(anchors, scale.planWideEnemyAnchors(start, half, lcg(21)));
  assert.deepEqual(scale.planWideEnemyAnchors(start, half, lcg(21), { isOpen: () => false }), []);
});

test('unplaceable layouts return fewer points, never invalid fallback locations', () => {
  const alwaysBlocked = { isOpen: () => false };
  assert.deepEqual(planWideHouses(start, 105, lcg(1), alwaysBlocked), []);
  assert.deepEqual(planWideEncounters(start, 105, lcg(1), alwaysBlocked), []);
  assert.equal(planWideSites(start, 105, lcg(1), alwaysBlocked).length, 1);
  assert.deepEqual(planWideHouses(start, 11, lcg(1)), []);
});
