import test from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { collideCircle, groundHeight, makeBoxIndex } from '../../zombie-tps/js/rules.js';
import { buildFrontierMapAt, highwayDistance } from '../js/frontier_map.mjs';
import { createField, stepField } from '../js/field.mjs';
import { planRoadProps } from '../js/road_props.mjs';
import { generateOvergrownCity } from '../js/env_overgrown.mjs';

const ID = 'ab_bus_shelter';
const PLAYER_R = 0.35; // zombie-tps/js/game.js
const HALVES = [320, 600, 1000];
const maps = HALVES.map((half) => buildFrontierMapAt(mapBuilder, half));
const solids = (map) => makeBoxIndex(map.boxes.filter((b) => b.collide), map.half);
function shelterOf(map) {
  const matching = map.roadsideLandmarks?.filter((s) => s.id === ID) ?? [];
  assert.equal(matching.length, 1, `half ${map.half}: one shelter must be integrated in the frontier map`);
  const office = map.roadsideLandmarks?.filter((s) => s.id === 'ab_road_office') ?? [];
  assert.equal(office.length, 1, `half ${map.half}: the road office shares map.roadsideLandmarks`);
  return matching[0];
}
function walk(col, from, to, open = true) {
  let { x, y, z } = from;
  const n = Math.ceil(Math.hypot(to.x - x, to.z - z) / 0.1);
  const dx = (to.x - x) / n, dz = (to.z - z) / n;
  for (let i = 0; i < n; i++) {
    const tx = x + dx, tz = z + dz;
    ({ x, z } = collideCircle(tx, tz, PLAYER_R, y, col));
    if (open) assert.ok(Math.hypot(x - tx, z - tz) < 1e-6, `blocked at ${tx}, ${tz}`);
    y = groundHeight(x, z, PLAYER_R, y + 0.001, col);
  }
  return { x, y, z };
}

function overlaps(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

for (const map of maps) {
  test(`half ${map.half}: one fixed shelter, outside the full paved width and clear of existing features`, () => {
    const s = shelterOf(map);
    assert.deepEqual([s.x, s.z, s.yaw], [9.1, -74, -Math.PI / 2]);
    assert.ok(s.w >= 4 && s.w <= 6 && s.d >= 3 && s.d <= 4);
    assert.ok(s.entrance.x < s.x && s.entrance.width >= 2);
    assert.deepEqual(map.playerStart, { x: 0, z: 6, yaw: 0 });
    assert.deepEqual(new Set(map.ruins.map((r) => r.kind)), new Set(['office', 'store', 'apartment', 'warehouse']));
    assert.ok(!s.ambush?.length);
    const authored = map.boxes.filter((b) => b.landmarkId === ID);
    assert.ok(authored.some((b) => b.collide && b.maxY > 2.5), 'a structural roof');
    assert.ok(authored.length <= 40, 'leave room in the existing map box budget');
    // 同じ map.roadsideLandmarks に載る南の詰所（ab_road_office）の箱も「既存」ではない。
    const landmarkIds = new Set(map.roadsideLandmarks.map((s) => s.id));
    const existing = map.boxes.filter((b) => !landmarkIds.has(b.landmarkId) && (b.collide || b.mat === 'road'));
    const road = map.highways.find((h) => h.id === 'route_2');
    for (const b of [...authored, ...s.details]) {
      assert.ok(existing.every((a) => !overlaps(a, b)), 'new geometry overlaps the base');
      for (const x of [b.minX, b.maxX]) for (const z of [b.minZ, b.maxZ]) {
        assert.ok(highwayDistance([road], x, z) >= road.width / 2, `geometry intrudes at ${x}, ${z}`);
      }
    }
    for (const p of [...createField(map).sites.slice(1), ...map.outerSites]) {
      assert.ok(Math.hypot(p.x - s.x, p.z - s.z) > 8, `existing supply site ${p.id}`);
    }
    const props = planRoadProps(map);
    assert.ok(!props.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 6), 'approach free from road props');
    const original = { ...map, roadsideLandmarks: [], boxes: map.boxes.filter((b) => !landmarkIds.has(b.landmarkId)) };
    assert.ok(isDeepStrictEqual(props, planRoadProps(original)), 'do not reshuffle existing roadside props');
    assert.ok(isDeepStrictEqual(generateOvergrownCity(map), generateOvergrownCity(original)), 'do not reseed the existing landscape');
    const col = solids(map);
    for (const x of [-3.6, 1, 5.6]) walk(col, { x, y: 0, z: s.z + 10 }, { x, z: s.z - 10 });
  });

  test(`half ${map.half}: player collision lets us enter, reach the cache, and return to the road`, () => {
    const s = shelterOf(map), col = solids(map);
    const road = { x: 1, y: 0, z: s.entrance.z };
    const door = walk(col, road, s.entrance);
    const cache = walk(col, door, s.loot[0]);
    assert.ok(Math.abs(cache.y - s.loot[0].y) < 1e-6, 'cache on a walkable floor');
    const exit = walk(col, walk(col, cache, s.entrance), road);
    assert.ok(Math.hypot(exit.x - road.x, exit.z - road.z) < 1e-6 && exit.y === 0);
  });
}

test('the rear and both side walls resist walking from outside, including below the windows', () => {
  const map = maps[0], s = shelterOf(map), col = solids(map);
  const rear = walk(col, { x: s.x + 4, y: 0, z: s.z }, { x: s.x, z: s.z }, false);
  assert.ok(rear.x > s.x + 1.5, `walked through rear wall: x=${rear.x}`);
  for (const sign of [-1, 1]) {
    const side = walk(col, { x: s.x, y: 0, z: s.z + sign * 4 }, { x: s.x, z: s.z }, false);
    assert.ok((side.z - s.z) * sign > 2.2, `walked through side wall: z=${side.z}`);
  }
  const front = walk(col, { x: s.x - 4, y: 0, z: s.z - 1.9 }, { x: s.x, z: s.z - 1.9 }, false);
  assert.ok(front.x < s.entrance.x, 'walked through the front screen');
});

test('there is one interior cache; existing loot pays once per cooldown and resets per run', () => {
  const map = maps[0], s = shelterOf(map);
  assert.equal(s.loot.length, 1);
  const [p] = s.loot;
  const f = createField(map);
  const g = { pos: null, hp: 100, maxHp: 100, kills: 0, zombies: [] };
  const stepAt = (field, point) => { g.pos = point; stepField(field, g, 0.1, () => 0.99); };
  const stock = () => [f.stock.parts, f.stock.scrap, f.stock.meds ?? 0];
  const initial = stock();
  stepAt(f, { ...s.entrance, y: 0 });
  stepAt(f, { x: s.x + s.d / 2 + PLAYER_R, y: 0, z: p.z });
  assert.deepEqual(stock(), initial, 'no pickup from the entrance or through the rear wall');
  stepAt(f, p);
  const reward = [2, 3, 1];
  assert.deepEqual(stock(), initial.map((v, i) => v + reward[i]));
  assert.match(f.message, /待合所/);
  stepAt(f, p);
  assert.deepEqual(stock(), initial.map((v, i) => v + reward[i]));
  assert.equal(p.ready, 0, 'runtime cooldown must not mutate map data');
  const restarted = createField(map);
  stepAt(restarted, p);
  assert.equal(restarted.stock.parts, initial[0] + 2);
});
