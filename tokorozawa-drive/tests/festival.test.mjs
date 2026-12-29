import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRoadNetwork } from '../js/road-network.js';
import { streetZ } from '../js/avenue.js';
import { MIHARA, makeAudience, walkingOffset, updateSalute } from '../js/festival-block.js';

const road = createRoadNetwork(JSON.parse(readFileSync(new URL('../assets/map/mihara_1km.json', import.meta.url))));
const crowd = makeAudience();

test('both cheering sections stay on real sidewalks and leave the gate and junctions open', () => {
  assert.deepEqual(crowd, makeAudience());
  assert.equal(crowd.length, 312);
  for (const side of [-1, 1]) {
    for (const [lo, hi] of MIHARA.stands) {
      assert.ok(lo >= 16 && hi <= 104 && (hi <= 60 || lo >= 68.5));
      assert.ok(crowd.some(p => p.side === side && p.x > lo && p.x < hi));
    }
    for (const x of [...MIHARA.gates, ...MIHARA.flags, ...MIHARA.strings]) {
      assert.ok(x >= 16 && x <= 104 && (x <= 60 || x >= 68.5));
      assert.ok(!road.covers(x, streetZ(x) + side * 4.31, .36), 'pole clearance at ' + x);
    }
  }
  for (const { x, z, side } of crowd) {
    assert.ok(!road.covers(x, z, .4));
    const lateral = side * (z - streetZ(x));
    assert.ok(lateral > 5.55 && lateral < 6.65);
    assert.ok(MIHARA.stands.some(([a, b]) => x > a && x < b));
  }
});

test('walkers keep their side behind fans and return to the original path outside the block', () => {
  for (const base of [5.575, 6.925, -5.575, -6.925]) {
    for (const x of [-100, 12, 108, 300]) assert.equal(walkingOffset(x, base), base);
    for (let x = 16; x <= 104; x++) {
      const d = walkingOffset(x, base);
      assert.ok(Math.sign(d) === Math.sign(base));
      assert.ok(Math.abs(d) >= 7.1 && streetZ(x) + Math.abs(d) + .18 < 26.425);
    }
  }
});

test('at 90 km/h each salute fires once in each direction and never repeats while waiting', () => {
  for (const x of MIHARA.salutes) {
    const state = { armed: true };
    for (const dir of [1, -1]) {
      const hits = [];
      for (let i = -30; i <= 30; i++) {
        // Sample midway between metres to avoid floating-point ties at exactly 18 m.
        const at = x + dir * (i + .5);
        const info = { drive: true, x: at, z: streetZ(at) - dir * 1.95, car: { carSpeed: 25 } };
        if (updateSalute(state, info, x)) hits.push(i);
        if (i === 0) {
          for (let n = 0; n < 60; n++) assert.equal(updateSalute(state, info, x), false);
        }
      }
      assert.deepEqual(hits, [-18]);
    }
  }
});

test('salutes ignore walking, stationary cars and traffic off the avenue', () => {
  const x = MIHARA.salutes[0];
  const info = { drive: false, x, z: streetZ(x), car: { carSpeed: 7 } };
  const state = { armed: true };
  assert.equal(updateSalute(state, info, x), false);
  info.drive = true;
  assert.equal(updateSalute(state, { ...info, car: { carSpeed: 0 } }, x), false);
  assert.equal(updateSalute(state, { ...info, z: info.z + 5 }, x), false);
  assert.equal(updateSalute(state, info, x), true);
});
