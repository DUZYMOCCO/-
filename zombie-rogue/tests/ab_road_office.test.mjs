import assert from 'node:assert/strict';
import test from 'node:test';
import { mapBuilder, playerColliders } from '../../zombie-tps/js/map.js';
import { collideCircle, groundHeight, makeBoxIndex } from '../../zombie-tps/js/rules.js';
import { buildFrontierMapAt } from '../js/frontier_map.mjs';
import { createField, stepField } from '../js/field.mjs';

const ID = 'ab_road_office';
const HALVES = [320, 600, 1000];
const map = (half = 320) => buildFrontierMapAt(mapBuilder, half);
// 詰所は廃墟4棟ではなく map.roadsideLandmarks に載る（待合所と同じ枠）。
const office = (world) => world.roadsideLandmarks?.find(({ id }) => id === ID);

function walk(col, from, to) {
  let { x, z, y = 0 } = from;
  const n = Math.ceil(Math.hypot(to.x - x, to.z - z) / 0.12);
  const dx = (to.x - x) / n, dz = (to.z - z) / n;
  for (let i = 0; i < n; i++) {
    ({ x, z } = collideCircle(x + dx, z + dz, .35, y, col));
    y = groundHeight(x, z, .35, y, col);
  }
  return { x, y, z };
}

const close = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < .02, JSON.stringify(a));

test('the road office is unique on every frontier size and keeps Route 2 clear', () => {
  for (const half of HALVES) {
    const world = map(half);
    assert.equal(world.roadsideLandmarks.filter(({ id }) => id === ID).length, 1);
    const site = office(world);
    assert.deepEqual([site.x, site.z], [-16.6, 64.5]);
    assert.equal(site.loot.length, 1);
    assert.ok(!site.ambush?.length);
    assert.deepEqual(world.playerStart, { x: 0, z: 6, yaw: 0 });
    // 既存の廃墟4棟は増減しない（詰所は別枠）。
    assert.equal(world.ruins.length, 4);
    for (let z = site.z - 6; z <= site.z + 6; z += .5) {
      for (const x of [-10.2, -7, -3.8]) {
        close(collideCircle(x, z, 1.8, 0, playerColliders(world)), { x, z });
      }
    }
    // 総箱数は 1,400 箱の上限に余裕をもって収まる（目標 1,385 以下）。
    assert.ok(world.boxes.length <= 1385, `half ${half}: boxes ${world.boxes.length}`);
  }
});

test('the live player collision allows the doorway round trip and blocks the wall', () => {
  const world = map(), site = office(world);
  assert.ok(site, 'road office must be part of the normal map');
  const col = makeBoxIndex(playerColliders(world), world.half);
  const start = { x: -7, z: site.entrance.z };
  const justInside = { x: site.x, z: site.entrance.z };
  const stash = site.loot[0];
  const entered = walk(col, start, justInside);
  close(entered, justInside);
  const reached = walk(col, entered, stash);
  close(reached, stash);
  const turned = walk(col, reached, justInside);
  close(turned, justInside);
  close(walk(col, turned, start), start);
  // 南の腰壁・受付窓の下を外から通り抜けられない。
  const wall = { x: site.entrance.x - .15, z: site.z - 2.08 };
  const blocked = walk(col, { x: site.entrance.x + .75, z: wall.z }, wall);
  assert.ok(blocked.x >= site.entrance.x + .30, JSON.stringify(blocked));
  // 背壁も外から抜けない。
  const back = { x: site.x - site.w / 2, z: site.z };
  const stopped = walk(col, { x: back.x - .8, z: back.z }, { x: back.x + .15, z: back.z });
  assert.ok(stopped.x <= back.x - .30, JSON.stringify(stopped));
});

test('the locker pays only from inside the office and observes the usual cooldown', () => {
  const world = map(), site = office(world);
  assert.ok(site, 'road office must be part of the normal map');
  const f = createField(world);
  const building = f.lootBuildings.find(({ id }) => id === ID);
  assert.ok(building, 'roadside loot is part of the interior loot loop');
  const stash = building.loot[0];
  // 外からは通常の回収半径に入る位置でも、屋内矩形の外なら拾えない。
  const game = { pos: { x: site.x - site.w / 2 - .4, y: 0, z: stash.z }, kills: 0, hp: 100, maxHp: 100, zombies: [] };
  assert.ok(Math.abs(game.pos.x - stash.x) < 2.6, 'test must reach the normal pickup radius through the rear wall');
  const start = { ...f.stock };
  stepField(f, game, .1, () => .5);
  assert.equal(f.stock.parts, start.parts);
  assert.equal(stash.ready, 0);
  game.pos = { x: stash.x, z: stash.z, y: stash.y };
  stepField(f, game, .1, () => .5);
  assert.equal(f.stock.parts, start.parts + 2);
  assert.equal(f.stock.scrap, start.scrap + 3);
  assert.equal(f.stock.meds, start.meds + 1);
  assert.match(f.message, /道路管理詰所/);
  stepField(f, game, .1, () => .5);
  assert.equal(f.stock.parts, start.parts + 2);
  assert.ok(stash.ready > f.time);
  // マップ原本の物資は書き換えない（周回ごとに初期化される）。
  assert.equal(office(world).loot[0].ready, 0);
});
