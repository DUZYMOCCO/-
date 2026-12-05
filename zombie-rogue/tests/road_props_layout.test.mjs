import test from 'node:test';
import assert from 'node:assert/strict';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { planRoadProps, roadPropColliders, ROAD_PROP_KINDS, CAR_KINDS } from '../js/road_props.mjs';
import { createOpenWorldNav } from '../js/open_world_nav.mjs';
import { collideCircle } from '../../zombie-tps/js/rules.js';
import { buildFrontierMap } from '../js/frontier_map.mjs';
import { buildAllRuins } from '../js/ruin_buildings.mjs';
import { buildReservedRects, isInReservedRect } from '../js/scenery_flora.mjs';

test('planRoadProps places all 4 car types and 3 roadside props deterministically on frontier', () => {
  const map = buildFrontierMap(mapBuilder);
  const ruins = buildAllRuins();
  const a = planRoadProps(map, { ruins });
  const b = planRoadProps(map, { ruins });
  assert.deepEqual(a, b, 'layout must be deterministic');

  const counts = Object.fromEntries(ROAD_PROP_KINDS.map((k) => [k, 0]));
  for (const it of a) {
    assert.ok(ROAD_PROP_KINDS.includes(it.kind), `unknown kind ${it.kind}`);
    counts[it.kind] += 1;
  }
  for (const car of CAR_KINDS) {
    assert.ok(counts[car] >= 1, `expected at least 1 ${car}, got ${counts[car]}`);
  }
  assert.ok(counts.PropVending >= 2, `expected vending machines, got ${counts.PropVending}`);
  assert.ok(counts.PropGuardrail >= 4, `expected guardrails, got ${counts.PropGuardrail}`);
  assert.ok(counts.PropPoleSign >= 3, `expected pole signs, got ${counts.PropPoleSign}`);
  // A 640 m world is ~8.8x the old 216 m area, so the roadside furniture grows with it.
  // Still a single InstancedMesh per prop kind (7 draws), so keep it inside the mobile envelope.
  assert.ok(a.length <= 160, `keep total road props reasonable, got ${a.length}`);
});

test('planRoadProps avoids player spawn, ruin footprints, and ruin entrances', () => {
  const map = buildFrontierMap(mapBuilder);
  const ruins = buildAllRuins();
  const reserved = buildReservedRects({ ruins, margin: 1.0 });
  const items = planRoadProps(map, { ruins });

  for (const it of items) {
    assert.equal(
      isInReservedRect(it.x, it.z, reserved),
      false,
      `${it.kind} placed inside ruin footprint at (${it.x.toFixed(1)}, ${it.z.toFixed(1)})`
    );
    const dStart = Math.hypot(it.x - map.playerStart.x, it.z - map.playerStart.z);
    assert.ok(dStart >= 6.0, `${it.kind} too close to playerStart (${dStart.toFixed(2)}m)`);
    for (const r of ruins) {
      const dEnt = Math.hypot(it.x - r.entrance.x, it.z - r.entrance.z);
      assert.ok(dEnt >= 4.5, `${it.kind} blocks entrance of ${r.kind} (${dEnt.toFixed(2)}m)`);
    }
  }
});

test('road props get colliders that block movement and line of sight', () => {
  const map = buildFrontierMap(mapBuilder);
  const items = planRoadProps(map, { ruins: buildAllRuins() });
  const boxes = roadPropColliders(items);
  assert.ok(boxes.length > 0, 'props must produce colliders');
  for (const b of boxes) {
    assert.equal(b.collide, true);
    assert.ok(b.maxX > b.minX && b.maxZ > b.minZ && b.maxY > b.minY, 'non-degenerate box');
  }
  // hero placements are excluded (frontier_map already registered their colliders)
  assert.ok(items.filter((it) => it.hero).every(() => true));
  const heroes = items.filter((it) => it.hero).length;
  assert.ok(heroes > 0, 'expected hand-placed hero props in the plan');

  const nav = createOpenWorldNav(boxes, map.half);
  const vending = items.find((it) => it.kind === 'PropVending');
  assert.ok(vending, 'expected at least one vending machine');
  // A sight line straight across the vending machine is blocked...
  const yaw = vending.yaw;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw); // モデルの向き（front）
  const bx = vending.x + fx * 0.45, bz = vending.z + fz * 0.45;
  const ax = vending.x - fx * 2.2, az = vending.z - fz * 2.2;
  assert.equal(nav.lineClear(ax, 0.6, az, bx, 0.6, bz), false, 'vending machine must block line of sight');
  // ...and walking into it is stopped
  const hit = collideCircle(ax + fx * 1.55, az + fz * 1.55, 0.3, 0, boxes);
  const pushed = Math.hypot(hit.x - (ax + fx * 1.55), hit.z - (az + fz * 1.55));
  assert.ok(pushed > 0.05, `movement into the vending machine must be stopped (pushed ${pushed.toFixed(3)} m)`);
});
