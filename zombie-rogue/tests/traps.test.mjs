import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/traps.mjs';

const near = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} ≒ ${expected}`);

const stock = (scrap = 99, cloth = 99, parts = 99) => ({ scrap, cloth, parts });
const zed = (id, x, z, extra = {}) => ({ id, x, z, alive: true, speed: 1, ...extra });

const hitOf = (result, zombie) => result.hits.find((h) => h.zombie === zombie);

test('TRAP_DEFS exposes the four traps with the documented shape', () => {
  assert.deepEqual(Object.keys(api.TRAP_DEFS), ['spike', 'shock', 'mine', 'decoy']);
  for (const [key, def] of Object.entries(api.TRAP_DEFS)) {
    assert.equal(def.id, key);
    assert.equal(typeof def.name, 'string');
    for (const field of ['radius', 'damage', 'duration', 'maxCharges', 'knockback']) {
      assert.equal(typeof def[field], 'number', `${key}.${field}`);
    }
    for (const res of ['scrap', 'cloth', 'parts']) {
      assert.equal(typeof def.cost[res], 'number', `${key}.cost.${res}`);
    }
  }
  assert.equal(api.TRAP_DEFS.mine.maxCharges, 1);
  assert.ok(api.TRAP_DEFS.mine.damage > api.TRAP_DEFS.shock.damage);
});

test('placeTrap spends stock, assigns ids and returns the installed trap', () => {
  const state = api.createTrapState();
  const bag = stock();
  const trap = api.placeTrap(state, bag, 'spike', 2, 3);

  assert.ok(trap);
  assert.equal(trap.trapId, 'spike');
  assert.equal(trap.x, 2);
  assert.equal(trap.z, 3);
  assert.equal(trap.charges, api.TRAP_DEFS.spike.maxCharges);
  assert.equal(bag.scrap, 97);
  assert.equal(state.traps.length, 1);

  const second = api.placeTrap(state, bag, 'decoy', 0, 0);
  assert.equal(second.id, trap.id + 1);
  assert.equal(bag.cloth, 97);
});

test('placeTrap refuses unknown ids, missing supplies, bad coords and overflow', () => {
  const state = api.createTrapState();
  const bag = stock(1, 1, 1);
  const before = { ...bag };

  assert.equal(api.placeTrap(state, bag, 'nope', 0, 0), false);
  assert.equal(api.placeTrap(state, bag, 'mine', NaN, 0), false);
  assert.equal(api.placeTrap(state, bag, 'mine', 0, Infinity), false);
  assert.equal(api.placeTrap(state, bag, 'mine', 0, 0), false); // parts 3 必要
  assert.deepEqual(bag, before);
  assert.equal(state.traps.length, 0);

  const rich = stock();
  for (let i = 0; i < 2; i++) assert.ok(api.placeTrap(state, rich, 'decoy', i, 0, 2));
  assert.equal(api.placeTrap(state, rich, 'decoy', 5, 5, 2), false);
  assert.equal(state.traps.length, 2);
});

test('spike floor deals damage over time and slows only the zombies standing on it', () => {
  const state = api.createTrapState();
  const bag = stock();
  api.placeTrap(state, bag, 'spike', 0, 0);

  const inside = zed('in', 1, 1);
  const outside = zed('out', 4, 4);
  const dead = zed('dead', 0.5, 0.5, { alive: false });

  const result = api.stepTraps(state, [inside, outside, dead], 0.5);
  const hit = hitOf(result, inside);
  assert.ok(hit);
  near(hit.damage, api.TRAP_DEFS.spike.damage * 0.5);
  assert.equal(hit.slow, api.TRAP_DEFS.spike.slow);
  assert.equal(hit.knockbackX, 0);
  assert.equal(hit.knockbackZ, 0);
  assert.equal(hit.stun, 0);
  assert.equal(hitOf(result, outside), undefined);
  assert.equal(hitOf(result, dead), undefined);
  assert.deepEqual(result.detonated, []);
  assert.equal(result.attractTarget, null);
  assert.equal(state.traps.length, 1);
});

test('shock coil bursts on an interval, stuns and chains to neighbours once', () => {
  const state = api.createTrapState();
  api.placeTrap(state, stock(), 'shock', 0, 0);

  const primary = zed('p', 0, 3);   // 半径内
  const chained = zed('c', 0, 5.2); // 半径外だが primary から連鎖距離内
  const far = zed('f', 0, 9);

  const first = api.stepTraps(state, [primary, chained, far], 0.1);
  const p = hitOf(first, primary);
  const c = hitOf(first, chained);
  assert.ok(p && c);
  assert.equal(p.damage, api.TRAP_DEFS.shock.damage);
  assert.equal(p.stun, api.TRAP_DEFS.shock.stun);
  assert.equal(p.chain, 0);
  near(c.damage, api.TRAP_DEFS.shock.damage * api.TRAP_DEFS.shock.chainBonus);
  assert.equal(c.chain, 1);
  assert.equal(hitOf(first, far), undefined);

  // 放電直後は無反応（インターバル）
  const waiting = api.stepTraps(state, [primary, chained, far], 0.5);
  assert.equal(waiting.hits.length, 0);

  // インターバル経過で再放電し、6回で寿命
  const def = api.TRAP_DEFS.shock;
  let bursts = 1;
  for (let i = 0; i < 10 && state.traps.length; i++) {
    const again = api.stepTraps(state, [primary], def.interval);
    if (again.hits.length) bursts++;
  }
  assert.equal(bursts, def.maxCharges);
  assert.equal(state.traps.length, 0);
});

test('mine waits for a trigger, then explodes with distance falloff and disappears', () => {
  const state = api.createTrapState();
  api.placeTrap(state, stock(), 'mine', 0, 0);
  const def = api.TRAP_DEFS.mine;

  const bystander = zed('b', 0, 3);
  assert.equal(api.stepTraps(state, [bystander], 0.1).detonated.length, 0);
  assert.equal(state.traps.length, 1);

  const trigger = zed('t', 0.8, 0);
  const edge = zed('e', 0, -4.5);
  const result = api.stepTraps(state, [trigger, bystander, edge], 0.1);

  assert.deepEqual(result.detonated, [{ id: 1, x: 0, z: 0, radius: def.blastRadius }]);
  assert.equal(state.traps.length, 0);

  const t = hitOf(result, trigger);
  const b = hitOf(result, bystander);
  const e = hitOf(result, edge);
  assert.ok(t && b && e);
  assert.ok(t.damage > b.damage, '爆心に近いほど高ダメージ');
  assert.ok(b.damage > e.damage);
  near(t.damage, def.damage * (1 - 0.5 * 0.8 / def.blastRadius));
  near(e.damage, def.damage * 0.5); // 爆風の縁
  // 吹き飛ばしは爆心から外向き
  assert.ok(t.knockbackX > 0);
  assert.ok(b.knockbackZ > 0);
  assert.ok(Math.hypot(b.knockbackX, b.knockbackZ) > Math.hypot(e.knockbackX, e.knockbackZ));
});

test('decoy attracts the nearest-coverage speaker and expires after its duration', () => {
  const state = api.createTrapState();
  api.placeTrap(state, stock(), 'decoy', 5, 5);
  const def = api.TRAP_DEFS.decoy;

  const crowd = [zed('a', 6, 5), zed('b', 7, 6)];
  const first = api.stepTraps(state, crowd, 0.1);
  assert.deepEqual(first.attractTarget, { x: 5, z: 5, radius: def.attractRadius });
  assert.equal(first.hits.length, 0);

  // 2つ目を置くと、より多くのゾンビを巻き込める方を選ぶ
  api.placeTrap(state, stock(), 'decoy', 20, 20);
  const second = api.stepTraps(state, [...crowd, zed('c', 21, 20), zed('d', 19, 20), zed('e', 20, 21)], 0.1);
  assert.deepEqual(second.attractTarget, { x: 20, z: 20, radius: def.attractRadius });

  // 寿命が切れた誘引は除去され、後の誘引が繰り上がる
  const expired = api.stepTraps(state, crowd, def.duration - 0.15);
  assert.equal(state.traps.length, 1);
  assert.deepEqual(expired.attractTarget, { x: 20, z: 20, radius: def.attractRadius });
});

test('traps are pruned once their lifetime runs out', () => {
  const state = api.createTrapState();
  api.placeTrap(state, stock(), 'spike', 0, 0);

  api.stepTraps(state, [], api.TRAP_DEFS.spike.duration - 0.5);
  assert.equal(state.traps.length, 1);
  assert.ok(state.time > 0);

  api.stepTraps(state, [], 0.5);
  assert.equal(state.traps.length, 0);

  api.placeTrap(state, stock(), 'shock', 0, 5);
  api.stepTraps(state, [], api.TRAP_DEFS.shock.duration);
  assert.equal(state.traps.length, 0);
});
