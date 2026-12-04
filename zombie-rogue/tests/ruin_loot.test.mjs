import test from 'node:test';
import assert from 'node:assert/strict';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { buildFrontierMap } from '../js/frontier_map.mjs';
import { createField, stepField } from '../js/field.mjs';

const map = buildFrontierMap(mapBuilder);
const ground = (f, g) => { g.zombies = []; g.kills = 0; return g; };

function stand(f, p, y) {
  const g = ground(f, { pos: { x: p.x, y, z: p.z }, kills: 0, hp: 100, maxHp: 100, zombies: [] });
  stepField(f, g, 0.1, () => 0.5);
  return g;
}

test('the frontier field carries the four ruins and their interior loot', () => {
  const f = createField(map);
  assert.equal(f.ruins.length, 4);
  assert.equal(f.ruins.reduce((n, r) => n + r.loot.length, 0), 10);
  for (const r of f.ruins) for (const p of r.loot) assert.equal(p.taken, false);
});

test('standing on the right floor collects an interior stash, and it stays spent', () => {
  const f = createField(map);
  const office = f.ruins.find((r) => r.kind === 'office');
  const upstairs = office.loot.find((p) => p.y > 1);
  const before = { ...f.stock };
  const g = stand(f, upstairs, upstairs.y);
  assert.ok(f.stock.parts >= (before.parts || 0) + 2, `parts ${f.stock.parts}`);
  assert.ok(f.stock.scrap > (before.scrap || 0), 'scrap');
  assert.match(f.message, /2階のオフィス/);
  assert.ok(upstairs.ready > 0);

  // 同じ場所に居続けても二度は取れない
  const after = { ...f.stock };
  stepField(f, g, 1, () => 0.5);
  assert.equal(f.stock.parts, after.parts);
});

test('a point directly below the stash (ground floor) cannot reach it', () => {
  const f = createField(map);
  const office = f.ruins.find((r) => r.kind === 'office');
  const roof = office.loot.find((p) => p.id === 'office-roof');
  const before = f.stock.parts || 0;
  stand(f, roof, 0);
  assert.equal(f.stock.parts || 0, before);
  assert.equal(roof.ready, 0, '未取得のまま残る');
});

test('each ruin has one premium cache that guarantees a valuable plan and cannot be farmed', () => {
  const f = createField(map);
  for (const ruin of f.ruins) {
    const caches = ruin.loot.filter(p => p.treasure);
    assert.equal(caches.length, 1, ruin.id);
    const [p] = caches;
    const prev = f.blueprints.owned.length;
    const g = { pos: { ...p }, hp: 100, maxHp: 100, zombies: [], kills: 0 };
    stepField(f, g, .1, () => .99);
    assert.equal(f.blueprints.owned.length, prev + 1);
    assert.ok(['gunsmith','bike','mine','tank','heli'].includes(f.blueprints.owned.at(-1)));
    assert.match(f.message, /隠し物資箱/);
    assert.equal(p.taken, true);
    stepField(f, g, 151, () => .99);
    assert.equal(f.blueprints.owned.length, prev + 1);
  }
  assert.ok(createField(map).ruins.every(r => r.loot.every(p => !p.taken)));
});

test('an approach outside the 2.6m radius does nothing', () => {
  const f = createField(map);
  const p = f.ruins[0].loot[0];
  const before = f.stock.parts || 0;
  stand(f, { x: p.x + 6, z: p.z + 6 }, p.y);
  assert.equal(f.stock.parts || 0, before);
});

test('every loot point on the frontier lies clear of solid map geometry at its height', () => {
  for (const r of map.ruins) {
    for (const p of r.loot) {
      const hit = map.boxes.some((b) => b.collide && b.maxY > p.y + 0.35 && b.minY < p.y + 1.6
        && p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ);
      assert.equal(hit, false, `${r.id}/${p.id}`);
    }
  }
});
