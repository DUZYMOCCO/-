import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAllRuins } from '../js/ruin_buildings.mjs';
import {
  bakeInteriorAttributes, indoorFactor, openingClearance, ruinIndoorFactor,
  ruinLampSources, ruinOpenings,
} from '../js/interior_light.mjs';

const ruins = buildAllRuins();
const deepest = (ruin) => {
  let best = { factor: 0, x: 0, z: 0 };
  for (let x = ruin.interior.x0 + 0.2; x < ruin.interior.x1 - 0.2; x += 0.25) {
    for (let z = ruin.interior.z0 + 0.2; z < ruin.interior.z1 - 0.2; z += 0.25) {
      const factor = ruinIndoorFactor(ruin, x, 1.2, z);
      if (factor > best.factor) best = { factor, x, z };
    }
  }
  return best;
};

test('outdoors, rooftops and the wall line read as outside (indoor 0)', () => {
  for (const ruin of ruins) {
    const e = ruin.entrance;
    assert.equal(indoorFactor(ruins, e.x, 1.4, e.z + 2), 0, `${ruin.kind} 屋外`);
    assert.equal(indoorFactor(ruins, ruin.interior.x0 - 0.5, 1.2, (ruin.interior.z0 + ruin.interior.z1) / 2), 0);
    assert.equal(indoorFactor(ruins, (ruin.interior.x0 + ruin.interior.x1) / 2, ruin.top + 0.6,
      (ruin.interior.z0 + ruin.interior.z1) / 2), 0, `${ruin.kind} 屋上`);
    assert.equal(indoorFactor(ruins, (ruin.interior.x0 + ruin.interior.x1) / 2, -0.1,
      (ruin.interior.z0 + ruin.interior.z1) / 2), 0, `${ruin.kind} 地中`);
  }
  assert.equal(indoorFactor([], 44, 1, 40), 0);
  assert.equal(indoorFactor(null, 44, 1, 40), 0);
});

test('just inside the entrance is dim, the deepest corner is dark (0.35 -> 1.0)', () => {
  for (const ruin of ruins) {
    const e = ruin.entrance;
    const inside = indoorFactor(ruins, e.x, 1.4, e.z - 1.0);
    assert.ok(inside > 0.34 && inside <= 0.5, `${ruin.kind} 入口直内側 ${inside}`);
    const far = deepest(ruin);
    assert.ok(far.factor >= 0.9, `${ruin.kind} 最奥 ${far.factor}`);
    // 奥へ行くほど暗い（屋内度が上がる）
    assert.ok(indoorFactor(ruins, e.x, 1.4, e.z - 3.5) > inside, `${ruin.kind} 奥行きで上昇`);
  }
});

test('indoor factor is deterministic and independent of ruin order', () => {
  const probes = [[44, 1.2, 34], [6, 1.2, 50], [66, 1.2, -8], [-72, 1.2, -12]];
  for (const [x, y, z] of probes) {
    assert.equal(indoorFactor(ruins, x, y, z), indoorFactor(ruins, x, y, z));
    assert.equal(indoorFactor(ruins, x, y, z), indoorFactor([...ruins].reverse(), x, y, z));
    assert.ok(indoorFactor(ruins, x, y, z) >= 0 && indoorFactor(ruins, x, y, z) <= 1);
  }
});

test('every ruin enumerates real openings and ceiling lamps inside its footprint', () => {
  for (const ruin of ruins) {
    assert.ok(ruinOpenings(ruin).length > 0, ruin.kind);
    for (const o of ruinOpenings(ruin)) {
      assert.ok(o.y1 > o.y0);
      assert.ok(Number.isFinite(openingClearance(ruin, (o.ax + o.bx) / 2, (o.y0 + o.y1) / 2, (o.az + o.bz) / 2)));
    }
    const lamps = ruinLampSources(ruin);
    assert.ok(lamps.length >= 4, `${ruin.kind} lamps ${lamps.length}`);
    for (const lamp of lamps) {
      assert.ok(lamp.x > ruin.interior.x0 && lamp.x < ruin.interior.x1, `${ruin.kind} lamp x`);
      assert.ok(lamp.z > ruin.interior.z0 && lamp.z < ruin.interior.z1, `${ruin.kind} lamp z`);
      assert.ok(lamp.y > 2 && lamp.y < ruin.top, `${ruin.kind} lamp y`);
    }
  }
});

test('vertex baking lights ceilings and returns null when no vertex is inside', () => {
  assert.equal(bakeInteriorAttributes([], [0, 0, 0], [0, 1, 0]), null);
  const office = ruins.find((r) => r.kind === 'office');
  const lamp = ruinLampSources(office)[0];
  // 天井（下向き法線）と床（上向き法線）を、灯の真下と奥の隅で比べる。
  const positions = [
    lamp.x, office.top - 0.1, lamp.z,
    lamp.x, 0.1, lamp.z,
    office.interior.x0 + 0.1, 0.1, office.interior.z0 + 0.1,
    office.x, 0.1, office.z + 20,
  ];
  const normals = [0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const baked = bakeInteriorAttributes(ruins, positions, normals);
  assert.ok(baked, 'inside vertices are baked');
  assert.equal(baked.indoor.length, 4);
  assert.ok(baked.indoor[0] > 0.3 && baked.indoor[1] > 0.3);
  assert.equal(baked.indoor[3], 0, 'outdoor vertex stays zero');
  const ceiling = [baked.bounce[0], baked.bounce[1], baked.bounce[2]];
  assert.ok(ceiling[0] > 0 && ceiling[1] > 0 && ceiling[2] > 0, 'ceiling bounce is warm');
  assert.ok(Math.max(...ceiling) <= 1.2, 'bounce stays bounded');
  // 入隅は簡易AOで落ちる。
  const corner = baked.bounce.slice(6, 9);
  const center = baked.bounce.slice(3, 6);
  assert.ok(corner[0] < center[0], 'corner receives less bounce than the lamp centre');
  for (const value of baked.bounce) assert.ok(Number.isFinite(value));
});
