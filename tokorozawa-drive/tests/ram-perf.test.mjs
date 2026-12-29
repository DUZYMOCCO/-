import test from 'node:test';
import assert from 'node:assert/strict';
import {
  setTownColliders,
  removeTownCollidersByBldId,
  setDynamicRubbleColliders,
  clearTownColliders,
  queryTownColliders,
  getTownColliderCount,
} from '../js/store-layout.js?v=34';
import { DestructionSim } from '../js/destruction-engine.js?v=34';

test('removeTownCollidersByBldId deletes only target building in O(1) while preserving neighbors and dynamic rubble', (t) => {
  t.after(clearTownColliders);
  setTownColliders([
    { minX: 100, maxX: 110, minZ: 100, maxZ: 110, bldId: 'b1' },
    { minX: 110, maxX: 120, minZ: 100, maxZ: 110, bldId: 'b1' },
    { minX: 102, maxX: 112, minZ: 112, maxZ: 122, bldId: 'b2' },
  ]);
  assert.equal(getTownColliderCount(), 3);
  assert.equal(removeTownCollidersByBldId('b1'), 2);
  assert.equal(getTownColliderCount(), 1);
  assert.deepEqual(queryTownColliders(105, 108, 6).map((c) => c.bldId), ['b2']);

  setDynamicRubbleColliders([
    { minX: 104, maxX: 106, minZ: 104, maxZ: 106, kind: 'rubble', low: true },
  ]);
  const near = queryTownColliders(105, 105, 3);
  assert.ok(near.some((c) => c.kind === 'rubble'));
  setDynamicRubbleColliders([]);
  assert.equal(queryTownColliders(105, 105, 3).some((c) => c.kind === 'rubble'), false);
  assert.equal(getTownColliderCount(), 1);
});

test('DestructionSim.ram() caps panel count for smooth impact frames and settles fast', () => {
  const sim = new DestructionSim({ getGroundY: () => 0 });
  const big = sim.registerBuilding({
    id: 'big_b',
    name: '大型建物',
    cx: 50,
    cz: 50,
    minX: 35,
    maxX: 65,
    minZ: 40,
    maxZ: 60,
    gy: 0,
    h: 18,
    color: '#cbd5e1',
    roofColor: '#475569',
    hp: 1,
  });
  const t0 = performance.now();
  const hit = sim.ram({ id: big.id, x: 50, z: 40, nx: 0, nz: -1, speed: 22 });
  assert.equal(hit, big);
  assert.ok(sim.chunks.length <= 140, `expected <= 140 chunks from ram(), got ${sim.chunks.length}`);
  for (let i = 0; i < 120; i++) sim.step(1 / 60);
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 120, `expected 120 ram physics steps < 120ms, got ${elapsed.toFixed(1)}ms`);
  assert.ok(sim.chunks.some((c) => c.asleep && c.panel));
});
