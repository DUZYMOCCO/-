import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/base.mjs';

test('each run starts with its own full, unbuilt base', () => {
  const b = api.createBase();
  assert.deepEqual([b.hp, b.maxHp, b.wall, b.infirmary, b.remaining], [100, 100, 0, 0, 0]);
  b.hp = 1;
  assert.equal(api.createBase().hp, 100);
});

test('wall upgrades spend the displayed escalating scrap cost', () => {
  const b = api.createBase(), bag = { scrap: 5, cloth: 1 };
  for (const scrap of [2, 3]) {
    assert.deepEqual(api.baseCost(b, 'wall'), { scrap, cloth: 0 });
    assert.equal(api.buildBase(b, bag, 'wall'), true);
  }
  assert.equal(b.wall, 2);
  assert.deepEqual(bag, { scrap: 0, cloth: 1 });
});

test('infirmary upgrades provide six relief HP per level', () => {
  const b = api.createBase(), bag = { scrap: 2, cloth: 3 };
  assert.equal(api.reliefHp(b), 0);
  for (const cloth of [1, 2]) {
    assert.deepEqual(api.baseCost(b, 'infirmary'), { scrap: 1, cloth });
    assert.equal(api.buildBase(b, bag, 'infirmary'), true);
    assert.equal(api.reliefHp(b), 6 * cloth);
  }
  assert.deepEqual(bag, { scrap: 0, cloth: 0 });
});

test('a shortage in either resource leaves both inventory and base untouched', () => {
  for (const bag of [{ scrap: 1, cloth: 0 }, { scrap: 0, cloth: 1 }]) {
    const b = api.createBase(), before = structuredClone([b, bag]);
    assert.equal(api.buildBase(b, bag, 'infirmary'), false);
    assert.deepEqual([b, bag], before);
  }
});

test('surviving the timer without a kill loses even if enemies approach', () => {
  for (const threat of [0, 1]) {
    const b = api.createBase();
    api.beginDefense(b, 1);
    assert.equal(b.remaining, 12);
    assert.equal(api.advanceDefense(b, 1, threat, 0), 'active');
    assert.equal(b.remaining, 11);
    assert.equal(api.advanceDefense(b, 20, threat, 0), 'lost');
    assert.equal(b.remaining, 0);
  }
});

test('a kill during the defense counts at the deadline, not in the next district', () => {
  const b = api.createBase();
  api.beginDefense(b, 1);
  assert.equal(api.advanceDefense(b, 0.5, 0, 1), 'active');
  assert.equal(api.advanceDefense(b, 11.5, 0, 0), 'held');
  api.beginDefense(b, 2);
  assert.equal(b.remaining, 14);
  assert.equal(api.advanceDefense(b, 14, 0, 0), 'lost');
});

test('wall levels mitigate incoming damage from each nearby enemy per second', () => {
  for (const wall of [0, 1, 2]) {
    const b = api.createBase();
    b.wall = wall;
    api.beginDefense(b, 1);
    api.advanceDefense(b, 0.5, 4, 1);
    assert.equal(b.hp, 100 - 6 / (1 + wall));
  }
});

test('a destroyed base immediately loses despite kills', () => {
  const b = api.createBase();
  api.beginDefense(b, 1);
  assert.equal(api.advanceDefense(b, 2, 20, 3), 'lost');
  assert.equal(b.hp, 0);
});

test('late ticks cannot change a resolved defense', () => {
  for (const [kills, outcome] of [[0, 'lost'], [1, 'held']]) {
    const b = api.createBase();
    api.beginDefense(b, 1);
    assert.equal(api.advanceDefense(b, 12, 0, kills), outcome);
    const done = { ...b };
    assert.equal(api.advanceDefense(b, 2, 10, 1), outcome);
    assert.deepEqual(b, done);
  }
});

test('unknown buildings cannot charge the bag or mutate a base field', () => {
  const b = api.createBase(), bag = { scrap: 9, cloth: 9 };
  const before = structuredClone([b, bag]);
  assert.equal(api.baseCost(b, 'hp'), null);
  assert.equal(api.buildBase(b, bag, 'hp'), false);
  assert.deepEqual([b, bag], before);
});
