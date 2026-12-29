import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS, buildCoachwork } from '../js/vehicles.js';
import { KonbiniActionGame } from '../js/engine.js';

test('three different bodies retain their proportions at both traffic detail levels', () => {
  assert.deepEqual(CARS.map(c => c.id), ['gt', 'trail', 'box']);
  assert.equal(new Set(CARS.map(c => c.plate)).size, CARS.length);
  for (const spec of CARS) {
    assert.ok(spec.axle + spec.r + .055 < spec.l - .24, 'wheel arch ends before bumper');
    const counts = [false, true].map(distant => {
      const parts = buildCoachwork(spec, distant);
      assert.equal(Boolean(parts.plate), !distant);
      let triangles = 0;
      for (const g of Object.values(parts)) {
        for (const a of Object.values(g.attributes)) {
          assert.equal(a.count, g.attributes.position.count);
          assert.ok(a.array.every(Number.isFinite));
        }
        assert.ok(g.index.array.every(i => i < g.attributes.position.count));
        assert.ok(g.index.count > 0 && g.index.count % 3 === 0);
        triangles += g.index.count / 3;
      }
      parts.paint.computeBoundingBox();
      const { min, max } = parts.paint.boundingBox;
      assert.ok(Math.abs(max.z - spec.l) < .06 && Math.abs(min.z + spec.l) < .06);
      assert.ok(Math.abs(max.y - spec.h) < .06);
      parts.head.computeBoundingBox();
      parts.tail.computeBoundingBox();
      assert.ok(parts.head.boundingBox.max.z > spec.l - .16);
      assert.ok(parts.tail.boundingBox.max.z < 0);
      for (const g of Object.values(parts)) g.dispose();
      return triangles;
    });
    assert.ok(counts[1] < counts[0] / 5);
  }
});

test('drive state releases steering and brakes and leaves inspection on warp or mode change', () => {
  const g = new KonbiniActionGame();
  g.startSpectate();
  g.setTravelMode('drive');
  const p = g.player;
  assert.equal(p.carModel, 0);
  p.carModel = 2;
  g.movePlayer(1, 1, .1);
  g.movePlayer(-1, -1, .02);
  assert.equal(p.braking, true);
  assert.ok(p.carSteer < 0);
  g.movePlayer(0, 0, .02);
  assert.equal(p.braking, false);
  assert.equal(p.carSteer, 0);
  p.inspectCar = true;
  g.warpToStore();
  assert.equal(p.inspectCar, false);
  p.inspectCar = true;
  g.setTravelMode('fly');
  assert.equal(p.inspectCar, false);
  g.setTravelMode('drive');
  assert.equal(p.carModel, 2);
});
