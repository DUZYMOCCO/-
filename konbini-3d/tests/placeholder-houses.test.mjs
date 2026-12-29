import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodePlaceholderHouses } from '../js/placeholder-houses.js';
import { DestructionSim } from '../js/destruction-engine.js';

const data = JSON.parse(
  fs.readFileSync(new URL('../assets/map/placeholder-houses-near.json', import.meta.url), 'utf8')
);

test('placeholder-houses-near.json decodes cleanly and excludes 1km detailed core', () => {
  assert.equal(data.schema, 1);
  assert.ok(data.count >= 500 && data.count <= 1200, `unexpected count: ${data.count}`);
  const houses = decodePlaceholderHouses(data);
  assert.equal(houses.length, data.count);

  const ids = new Set();
  for (const h of houses) {
    assert.ok(h.id.startsWith('ph_'), `bad id: ${h.id}`);
    assert.equal(ids.has(h.id), false, `duplicate id: ${h.id}`);
    ids.add(h.id);
    assert.ok(h.w >= 6 && h.w <= 15, `bad width: ${h.w}`);
    assert.ok(h.d >= 5 && h.d <= 15, `bad depth: ${h.d}`);
    assert.ok(h.h >= 4.5 && h.h <= 11, `bad height: ${h.h}`);
    assert.equal(Math.abs(h.x) < 508 && Math.abs(h.z) < 508, false, `intrudes 1km core: (${h.x},${h.z})`);
    assert.ok(h.minX < h.maxX && h.minZ < h.maxZ);
  }
});

test('placeholder house registers with DestructionSim, collapses, and resets cleanly', () => {
  const houses = decodePlaceholderHouses(data);
  const sample = houses[0];
  let collapsedCount = 0;
  const sim = new DestructionSim({ getGroundY: () => 0 });
  sim.registerBuilding({
    id: sample.id,
    name: '住宅（暫定）',
    cx: sample.x,
    cz: sample.z,
    minX: sample.minX,
    maxX: sample.maxX,
    minZ: sample.minZ,
    maxZ: sample.maxZ,
    gy: 0,
    h: sample.h + 1.4,
    color: '#ffffff',
    roofColor: '#4f5d73',
    hp: 1,
    onCollapse: () => { collapsedCount++; },
  });

  const res = sim.detonate(sample.x, 2, sample.z, 16, 24);
  assert.equal(res.collapsed.length, 1);
  assert.equal(collapsedCount, 1);
  assert.ok(sim.buildings[0].hp <= 0);
  assert.equal(sim.buildings[0].destroyed, true);
  assert.ok(sim.fallingParts.length > 0 || sim.chunks.length > 0);

  sim.reset();
  assert.equal(sim.buildings[0].hp, 1);
  assert.equal(sim.buildings[0].destroyed, false);
});
