import test from 'node:test';
import assert from 'node:assert/strict';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { collideCircle, groundHeight } from '../../zombie-tps/js/rules.js';
import { FRONTIER, buildFrontierMap, frontierClear, frontierOpenRatio } from '../js/frontier_map.mjs';
import { biomeAt } from '../js/world_biomes.mjs';
import { planWideHouses, WORLD_SCALE } from '../js/world_scale.mjs';
import { sites } from '../js/field.mjs';
import { createHousesState } from '../js/houses.mjs';

const build = () => buildFrontierMap(mapBuilder);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const near = (b, p, r) => Math.hypot((b.minX + b.maxX) / 2 - p.x, (b.minZ + b.maxZ) / 2 - p.z) <= r;

test('frontier is a 1200m open field with a grass theme and a clear start', () => {
  const map = build();
  assert.equal(FRONTIER.half, 600);
  assert.equal(map.half, 600);
  assert.equal(map.theme.ground, 'grass');
  assert.equal(map.theme.far, 'office');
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
  const inRuin = (b) => (map.ruins ?? []).some((r) => (b.minX + b.maxX) / 2 > r.x - r.w / 2 - 1 && (b.minX + b.maxX) / 2 < r.x + r.w / 2 + 1
    && (b.minZ + b.maxZ) / 2 > r.z - r.d / 2 - 1 && (b.minZ + b.maxZ) / 2 < r.z + r.d / 2 + 1);
  assert.equal(map.boxes.filter((b) => (b.mat === 'crate' || b.mat === 'sandbag') && !inRuin(b)).length, 0);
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
  assert.ok(map.boxes.some((b) => near(b, mark('radio'), 8) && b.maxY >= 20), '無線塔');
  assert.equal(FRONTIER.landmarks.some((m) => m.id === 'ruins'), false, '廃墟は建物モジュールへ移行');
});

test('no old cone trees or green canopy boxes remain in the map data', () => {
  const map = build();
  const logs = map.boxes.filter((b) => b.mat === 'log');
  assert.ok(logs.length > 20, `trunks ${logs.length}`);
  for (const b of logs) {
    assert.ok(b.maxX - b.minX <= 0.6 && b.maxZ - b.minZ <= 0.6, 'trunk-only colliders');
  }
  assert.equal(map.theme.far, 'office', '外周は緑の豆腐ではなく遠景シルエット');
});

test('four walk-in ruins are part of the map with reachable entrances', () => {
  const map = build();
  assert.equal(map.ruins.length, 4);
  assert.deepEqual(map.ruins.map((r) => r.kind).sort(), ['apartment', 'office', 'store', 'warehouse']);
  for (const ruin of map.ruins) {
    const approachX = ruin.entrance.x, approachZ = ruin.entrance.z + 2.5;
    const blocked = map.boxes.some((b) => b.collide && b.maxY > 0.4 && b.minY < 2.0
      && approachX + 1.2 > b.minX && approachX - 1.2 < b.maxX
      && approachZ + 1.2 > b.minZ && approachZ - 1.2 < b.maxZ);
    assert.equal(blocked, false, `${ruin.id} approach`);
    const lowDoor = [0.6, -0.6, 1.4, -1.4].some((dz) => map.boxes.some((b) => b.collide && b.maxY > 0.4 && b.minY < 2.2
      && ruin.entrance.x + 0.5 > b.minX && ruin.entrance.x - 0.5 < b.maxX
      && ruin.entrance.z + dz + 0.5 > b.minZ && ruin.entrance.z + dz - 0.5 < b.maxZ));
    assert.equal(lowDoor, false, `${ruin.id} doorway is open at walking height`);
    assert.ok(ruin.loot.length >= 2);
    for (const p of ruin.loot) {
      assert.ok(Math.abs(p.x) < map.half && Math.abs(p.z) < map.half, p.id);
    }
  }
});

test('highway markings and cracks retain the abandoned road look', () => {
  const map = build();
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
  // 640m 四方の外周ランドマーク込みで総箱数 1,400 以内（旧 216m は 900 だった）。
  assert.ok(map.boxes.length <= 1400, `boxes ${map.boxes.length}`);
  assert.ok(map.boxes.filter((b) => b.collide).length <= 500);
  assert.ok(map.lamps.length <= 12, `lamps ${map.lamps.length}`);
  assert.ok(map.spawns.length >= 4 && map.spawns.length <= 12);
});

test('every grassy and rock hill can be walked from base to summit using real host physics', () => {
  const map = build();
  const col = map.boxes.filter((b) => b.collide);
  col.groundAt = map.terrain.heightAt;
  col.terrainCollide = map.terrain.collide;
  const rPlayer = 0.4;
  assert.ok(map.hills.length >= 5, `hills ${map.hills.length}`);
  for (const hill of map.hills) {
    let x = hill.x - hill.rBase - 1.5;
    let z = hill.z;
    let y = map.terrain.heightAt(x, z);
    for (let i = 0; i < 200; i++) {
      const nextX = x + 0.18;
      const c = collideCircle(nextX, z, rPlayer, y, col, 0.3);
      x = c.x;
      z = c.z;
      y = groundHeight(x, z, rPlayer, y, col, 0.3);
      if (x >= hill.x - 4.5) break;
    }
    assert.ok(y >= hill.height - 0.26, `${hill.id} reached y=${y.toFixed(2)} < ${hill.height - 0.26}`);
  }
});

test('continuous terrain provides roadside ditches, craters, mesa cliffs/ramps, 3D LOS, and flat ruin pads', () => {
  const map = build();
  const T = map.terrain;
  assert.ok(T && typeof T.heightAt === 'function');
  // 4棟の廃墟の四隅と中央はすべてフラット y=0 で浮き・埋まりゼロ
  for (const r of map.ruins) {
    for (const [dx, dz] of [[0, 0], [-r.w / 2, -r.d / 2], [r.w / 2, -r.d / 2], [-r.w / 2, r.d / 2], [r.w / 2, r.d / 2]]) {
      const h = T.heightAt(r.x + dx, r.z + dz);
      assert.ok(Math.abs(h) < 0.02, `${r.id} corner (${dx},${dz}) floated at y=${h.toFixed(3)}`);
    }
  }
  // 道路脇の側溝（マイナス標高）と小クレーター底
  assert.ok(T.heightAt(-14.5, 42) < -0.35, 'roadside ditch dips below road grade');
  assert.ok(T.heightAt(-48, -78) < -1.0, 'core crater has deep bowl');
  // 荒野メサ：崖側は急斜面ブロック、スロープ側は歩行可能
  const m = T.mesas[1];
  const cliffX = m.x - Math.cos(m.rampAng) * m.rx * 0.93;
  const cliffZ = m.z - Math.sin(m.rampAng) * m.rz * 0.93;
  const rampX = m.x + Math.cos(m.rampAng) * m.rx * 1.05;
  const rampZ = m.z + Math.sin(m.rampAng) * m.rz * 1.05;
  assert.equal(T.isCliff(cliffX, cliffZ), true, 'mesa cliff wall blocks direct climb');
  assert.equal(T.isCliff(rampX, rampZ), false, 'mesa access ramp is walkable');
  assert.ok(T.heightAt(m.x, m.z) > 6.5, 'mesa summit rises above 6.5m');
  // 3D 地形視線遮蔽：東丘の反対側同士は地面に遮られる
  assert.equal(T.lineClear(32, 1.0, -58, 80, 1.0, -58), false, 'east hill blocks low sightline');
});

test('village houses cluster in the eastern neighborhood while bandit hideout sits west', () => {
  const map = build();
  const houses = createHousesState(map, mulberry(42)).items;
  assert.equal(houses.length, 5);
  const village = houses.filter((h) => h.kind !== 'bandit');
  const bandit = houses.find((h) => h.kind === 'bandit');
  assert.equal(village.length, 4);
  assert.ok(bandit && bandit.x < -30, 'bandit hideout sits in western industrial zone');
  for (const h of village) {
    const d = Math.hypot(h.x - 36, h.z - 14);
    assert.ok(d <= 22, `${h.id} should sit inside eastern village cluster (dist=${d.toFixed(1)})`);
  }
});

test('southeastern pond and outer lakes contain no solid building colliders', () => {
  const map = build();
  const waters = [FRONTIER.pond, ...FRONTIER.lakes];
  assert.ok(FRONTIER.lakes.length >= 3, '外周の大湖が3つ以上');
  for (const p of waters) {
    for (const b of map.boxes) {
      if (!b.collide || b.hill || b.barrier || b.walk || b.bridge) continue; // 桟橋・土塁は水上可
      const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5;
      const norm = ((cx - p.x) / p.rx) ** 2 + ((cz - p.z) / p.rz) ** 2;
      assert.ok(norm > 1.0, `solid collider (${b.mat}) sits inside ${p.id ?? 'pond'} at (${cx.toFixed(1)}, ${cz.toFixed(1)})`);
    }
  }
});

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
