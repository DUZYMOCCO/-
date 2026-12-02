import test from 'node:test';
import assert from 'node:assert/strict';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { FRONTIER, buildFrontierMap, frontierClear, frontierOpenRatio } from '../js/frontier_map.mjs';
import { planWideHouses, WORLD_SCALE } from '../js/world_scale.mjs';
import { sites } from '../js/field.mjs';
import { createHousesState } from '../js/houses.mjs';

const build = () => buildFrontierMap(mapBuilder);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const near = (b, p, r) => Math.hypot((b.minX + b.maxX) / 2 - p.x, (b.minZ + b.maxZ) / 2 - p.z) <= r;

test('frontier is a 216m open field with a grass theme and a clear start', () => {
  const map = build();
  assert.equal(FRONTIER.half, 108);
  assert.equal(map.half, 108);
  assert.equal(map.theme.ground, 'grass');
  assert.equal(map.theme.far, 'forest');
  assert.deepEqual(map.playerStart, { x: 0, z: 6, yaw: 0 });
  assert.ok(map.boxes.length > 120, 'ランドマークの造形が入る');
  assert.ok(frontierClear(map, map.playerStart.x, map.playerStart.z, 4));
});

test('no grey perimeter wall or cluttering crates remain', () => {
  const map = build();
  const H = map.half;
  const wall = map.boxes.filter((b) => b.collide && !b.barrier && Math.max(Math.abs(b.minX), Math.abs(b.maxX), Math.abs(b.minZ), Math.abs(b.maxZ)) >= H - 1);
  assert.deepEqual(wall, []);
  assert.equal(map.boxes.filter((b) => b.mat === 'brick').length, 0);
  assert.equal(map.boxes.filter((b) => b.mat === 'crate' || b.mat === 'sandbag').length, 0);
  const barrier = map.boxes.filter((b) => b.barrier);
  assert.ok(barrier.length >= 4, '見えない外周境界');
  for (const b of barrier) assert.ok(Math.max(Math.abs(b.minX), Math.abs(b.maxX), Math.abs(b.minZ), Math.abs(b.maxZ)) >= H - 1);
  assert.equal(map.boxes.filter((b) => b.barrier && b.mat !== 'none').length, 0);
});

test('landmarks stand at least 40m apart and keep 90% of the ground open', () => {
  const map = build();
  const marks = FRONTIER.landmarks;
  for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
    assert.ok(dist(marks[i], marks[j]) >= 40, `${marks[i].id}/${marks[j].id}`);
  }
  for (const m of marks) {
    assert.ok(Math.abs(m.x) + m.radius <= map.half - 2, m.id);
    assert.ok(Math.abs(m.z) + m.radius <= map.half - 2, m.id);
    assert.ok(map.boxes.some((b) => near(b, m, m.radius)), m.id);
  }
  const open = frontierOpenRatio(map);
  assert.ok(open >= 0.9, `open ${open}`);
  assert.ok(open <= 1);
});

test('each landmark reads as a distinct silhouette from a distance', () => {
  const map = build();
  const mark = (id) => FRONTIER.landmarks.find((m) => m.id === id);
  const tall = (p) => map.boxes.filter((b) => near(b, p, p.radius) && b.maxY - b.minY >= 6);
  assert.ok(tall(mark('overpass')).length >= 2, '高架の桁');
  assert.ok(map.boxes.some((b) => near(b, mark('overpass'), 16) && b.minY >= 6), 'くぐれる桁');
  assert.ok(tall(mark('watertower')).length >= 2, '給水塔の脚とタンク');
  assert.ok(map.boxes.some((b) => near(b, mark('watertower'), 10) && b.maxY >= 10), 'タンクの高さ');
  assert.ok(tall(mark('ruins')).length >= 1, '廃墟ビル');
  assert.ok(map.boxes.some((b) => near(b, mark('radio'), 8) && b.maxY >= 20), '無線塔');
});

test('old highway runs across the field with markings and cracks', () => {
  const map = build();
  const road = map.boxes.filter((b) => b.mat === 'road');
  assert.ok(road.some((b) => (b.maxZ - b.minZ) > 190), '南北の旧国道');
  assert.ok(road.some((b) => (b.maxX - b.minX) > 190), '東西の旧道');
  assert.ok(map.boxes.filter((b) => b.mat === 'roadLine').length >= 30);
  assert.ok(map.boxes.filter((b) => b.mat === 'dark' && b.maxY <= 0.1).length >= 10, 'ひび');
  assert.ok(map.boxes.filter((b) => b.mat === 'leaves').length >= 20, '緑');
});

test('the frontier is deterministic for the same seed', () => {
  assert.deepEqual(build(), build());
});

test('wide houses fit the frontier without touching a single collider', () => {
  const map = build();
  const start = map.playerStart;
  const houses = planWideHouses(start, map.half, mulberry(7), { isOpen: (p) => frontierClear(map, p.x, p.z, 4.2) });
  assert.equal(houses.length, 5);
  for (const h of houses) {
    assert.ok(dist(h, start) >= WORLD_SCALE.landmarks.fromStart);
    assert.ok(frontierClear(map, h.x, h.z, 4.2), h.id);
  }
  const runtime = createHousesState(map, mulberry(11));
  assert.ok(runtime.items.length >= 4);
  for (const h of runtime.items) assert.ok(frontierClear(map, h.x, h.z, 4.2), h.id);
});

test('supply sites spread over the wide map instead of the old 24m ring', () => {
  const map = build();
  const list = sites(map);
  assert.equal(list.length, 4);
  assert.equal(list[0].id, 'home');
  for (const s of list.slice(1)) {
    assert.ok(dist(s, map.playerStart) >= 32, s.id);
    assert.ok(Math.abs(s.x) <= map.half && Math.abs(s.z) <= map.half, s.id);
  }
  for (let i = 1; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    assert.ok(dist(list[i], list[j]) >= 55, `${list[i].id}/${list[j].id}`);
  }
});

test('render budget stays inside the mobile envelope', () => {
  const map = build();
  assert.ok(map.boxes.length <= 900, `boxes ${map.boxes.length}`);
  assert.ok(map.boxes.filter((b) => b.collide).length <= 500);
  assert.ok(map.lamps.length <= 12, `lamps ${map.lamps.length}`);
  assert.ok(map.spawns.length >= 4 && map.spawns.length <= 12);
});

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
