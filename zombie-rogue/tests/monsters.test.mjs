import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/monsters.mjs';

const near = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} ≒ ${expected}`);

const zed = (id, x, z, extra = {}) => ({ id, x, z, alive: true, speed: 1, ...extra });

// 決定的な疑似乱数（分布テスト用）
function lcg(seed = 12345) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('MONSTER_DEFS covers the six subspecies with the documented shape', () => {
  assert.deepEqual(Object.keys(api.MONSTER_DEFS),
    ['walker', 'runner', 'bomber', 'juggernaut', 'stalker', 'spitter']);

  const baseKinds = new Set(['walker', 'runner', 'brute', 'spitter']);
  for (const [key, def] of Object.entries(api.MONSTER_DEFS)) {
    assert.equal(def.id, key);
    assert.ok(baseKinds.has(def.baseKind), `${key}.baseKind`);
    assert.equal(typeof def.name, 'string');
    for (const field of ['hpMul', 'speedMul', 'scaleMul', 'tint', 'weight']) {
      assert.equal(typeof def[field], 'number', `${key}.${field}`);
    }
    for (const res of ['scrap', 'cloth', 'parts', 'fuel']) {
      assert.equal(typeof def.drops[res], 'number', `${key}.drops.${res}`);
    }
  }

  assert.equal(api.MONSTER_DEFS.bomber.baseKind, 'walker');
  assert.ok(api.MONSTER_DEFS.bomber.explodeRadius > 0);
  assert.ok(api.MONSTER_DEFS.bomber.explodeDamage > 0);
  assert.equal(api.MONSTER_DEFS.juggernaut.baseKind, 'brute');
  assert.equal(api.MONSTER_DEFS.stalker.baseKind, 'runner');
  assert.equal(api.MONSTER_DEFS.spitter.baseKind, 'spitter');

  // ジャガーノートはタフで機械部品が主ドロップ
  assert.ok(api.MONSTER_DEFS.juggernaut.hpMul > api.MONSTER_DEFS.walker.hpMul * 3);
  assert.ok(api.MONSTER_DEFS.juggernaut.scaleMul > 1.5);
  const jug = api.MONSTER_DEFS.juggernaut.drops;
  assert.ok(jug.parts >= jug.scrap && jug.parts >= jug.cloth && jug.parts >= jug.fuel);

  // ストーカーはランナーより速い
  assert.ok(api.MONSTER_DEFS.stalker.speedMul > api.MONSTER_DEFS.runner.speedMul);
});

test('rollMonsterKind maps the weight table boundaries exactly', () => {
  const cases = [
    [0, 'walker'], [0.3999, 'walker'],
    [0.4, 'runner'], [0.6199, 'runner'],
    [0.62, 'bomber'], [0.7399, 'bomber'],
    [0.74, 'juggernaut'], [0.7999, 'juggernaut'],
    [0.8, 'stalker'], [0.9199, 'stalker'],
    [0.92, 'spitter'], [1, 'spitter'],
    [-1, 'walker'], [Number.NaN, 'walker'],
  ];
  for (const [roll, expected] of cases) {
    assert.equal(api.rollMonsterKind(() => roll), expected, `roll=${roll}`);
  }
});

test('rollMonsterKind samples match the declared weights', () => {
  const rng = lcg(777);
  const total = 12000;
  const counts = Object.fromEntries(Object.keys(api.MONSTER_DEFS).map((id) => [id, 0]));
  for (let i = 0; i < total; i++) counts[api.rollMonsterKind(rng)]++;

  const sumWeights = Object.values(api.MONSTER_DEFS).reduce((sum, d) => sum + d.weight, 0);
  let seen = 0;
  for (const [id, def] of Object.entries(api.MONSTER_DEFS)) {
    const expected = (def.weight / sumWeights) * total;
    assert.ok(Math.abs(counts[id] - expected) < expected * 0.15 + 3,
      `${id}: ${counts[id]} vs ${expected.toFixed(1)}`);
    seen += counts[id];
  }
  assert.equal(seen, total);
});

test('rollLoot returns per-monster supplies with a Japanese label', () => {
  const walker = api.rollLoot('walker', () => 0.1);
  assert.deepEqual(walker, { scrap: 1, cloth: 0, parts: 0, fuel: 0, label: '徘徊ゾンビ：鉄くず+1' });

  assert.deepEqual(api.rollLoot('walker', () => 0.6).scrap, 2);
  assert.deepEqual(api.rollLoot('walker', () => 0.9).scrap, 3);

  const jug = api.rollLoot('juggernaut', () => 0.9);
  assert.equal(jug.parts, api.MONSTER_DEFS.juggernaut.drops.parts + 2);
  assert.ok(jug.parts >= 10);
  assert.match(jug.label, /機械部品\+\d+/u);

  // 0 個の資源はゼロのまま（スピッターの鉄くず）
  const spitter = api.rollLoot('spitter', () => 0.9);
  assert.equal(spitter.scrap, 0);
  assert.ok(!spitter.label.includes('鉄くず'));

  assert.equal(api.rollLoot('unknown'), null);
});

test('chainExplosion damages and pushes nearby zombies with falloff', () => {
  const near1 = zed('near', 2, 0);
  const edge = zed('edge', 0, 4.5);
  const outside = zed('outside', 0, 5);
  const dead = zed('dead', 1, 0, { alive: false });
  const center = zed('center', 0, 0);

  const hits = api.chainExplosion({ x: 0, z: 0 }, [near1, edge, outside, dead, center], 4.5, 90);
  assert.equal(hits.length, 3);

  const byZombie = new Map(hits.map((h) => [h.zombie, h]));
  assert.equal(byZombie.has(outside), false);
  assert.equal(byZombie.has(dead), false);

  near(byZombie.get(near1).damage, 90 * (1 - 0.6 * (2 / 4.5)));
  near(byZombie.get(edge).damage, 36);
  assert.ok(byZombie.get(near1).damage > byZombie.get(edge).damage);

  const pushedNear = byZombie.get(near1);
  assert.ok(pushedNear.knockbackX > 0);
  near(pushedNear.knockbackZ, 0);
  near(Math.hypot(pushedNear.knockbackX, pushedNear.knockbackZ), 6 * (1 - 0.5 * (2 / 4.5)));

  const pushedEdge = byZombie.get(edge);
  assert.ok(pushedEdge.knockbackZ > 0);
  assert.ok(Math.hypot(pushedEdge.knockbackX, pushedEdge.knockbackZ) < Math.hypot(pushedNear.knockbackX, pushedNear.knockbackZ));

  // 爆心に立つ敵は押されない
  const atCenter = byZombie.get(center);
  assert.equal(atCenter.knockbackX, 0);
  assert.equal(atCenter.knockbackZ, 0);
  near(atCenter.damage, 90);

  assert.deepEqual(api.chainExplosion({ x: 0, z: 0 }, [near1], 0, 90), []);
  assert.deepEqual(api.chainExplosion({ x: 0, z: 0 }, [near1], 4.5, 0), []);
});

test('a bomber detonation chains into its neighbours and can re-trigger them', () => {
  const bomber = zed('bomber', 0, 0, { kind: 'bomber', hp: 1 });
  const neighbour = zed('n', 3.9, 0);
  const survivors = [neighbour];

  const hits = api.chainExplosion(bomber, survivors, api.MONSTER_DEFS.bomber.explodeRadius,
    api.MONSTER_DEFS.bomber.explodeDamage);
  assert.equal(hits.length, 1);
  const hit = hits[0];
  assert.equal(hit.zombie, neighbour);
  assert.ok(hit.damage > api.MONSTER_DEFS.bomber.explodeDamage * 0.4);
  assert.ok(hit.damage <= api.MONSTER_DEFS.bomber.explodeDamage);
  assert.ok(hit.knockbackX > 0);
});
