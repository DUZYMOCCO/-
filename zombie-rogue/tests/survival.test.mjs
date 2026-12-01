import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/survival.mjs';

test('each run starts with its own mutable starter supplies', () => {
  const state = api.createSurvival();
  assert.deepEqual(state, { scrap: 2, cloth: 1, meds: 1, armor: 0, filters: 0, infection: 0 });
  state.scrap = 0;
  assert.equal(api.createSurvival().scrap, 2);
});

test('every search pays out and ten of 100 evenly spaced rolls are rare', () => {
  const counts = {};
  for (let i = 0; i < 100; i++) {
    const s = api.createSurvival();
    assert.match(api.scavenge(s, () => i / 100), /[ぁ-んァ-ヶ一-龯]/u);
    const gains = [s.scrap - 2, s.cloth - 1, s.meds - 1].join('/');
    counts[gains] = (counts[gains] ?? 0) + 1;
  }
  assert.deepEqual(counts, { '3/1/0': 35, '1/2/0': 30, '0/1/2': 25, '4/3/2': 10 });
});

test('medkit spends one cloth and one medicine; healing belongs to caller', () => {
  const s = { ...api.createSurvival(), hp: 10 };
  assert.equal(api.craft(s, 'medkit'), true);
  assert.deepEqual(s, { ...api.createSurvival(), cloth: 0, meds: 0, hp: 10 });
  for (const [cloth, meds] of [[1, 0], [0, 1]]) {
    Object.assign(s, { cloth, meds });
    const before = { ...s };
    assert.equal(api.craft(s, 'medkit'), false);
    assert.deepEqual(s, before);
  }
  assert.equal(api.craft(s, 'unknown'), false);
});

test('plating converts two scrap to one armor', () => {
  const s = api.createSurvival();
  assert.equal(api.craft(s, 'plating'), true);
  assert.deepEqual(s, { ...api.createSurvival(), scrap: 0, armor: 1 });
  s.scrap = 1;
  const before = { ...s };
  assert.equal(api.craft(s, 'plating'), false);
  assert.deepEqual(s, before);
});

test('filter spends cloth and scrap to remove up to 25 infection', () => {
  for (const infection of [5, 50]) {
    const s = { ...api.createSurvival(), infection };
    assert.equal(api.craft(s, 'filter'), true);
    assert.deepEqual(s, { ...api.createSurvival(), cloth: 0, scrap: 1, filters: 1,
      infection: Math.max(0, infection - 25) });
  }
  for (const [cloth, scrap] of [[1, 0], [0, 1]]) {
    const s = { ...api.createSurvival(), cloth, scrap };
    const before = { ...s };
    assert.equal(api.craft(s, 'filter'), false);
    assert.deepEqual(s, before);
  }
});

test('infection advances by elapsed seconds, slows with filters and stops at 100', () => {
  for (const filters of [0, 1, 2]) {
    const s = { ...api.createSurvival(), filters };
    assert.equal(api.tickSurvival(s, -1), false);
    assert.equal(s.infection, 0);
    for (let n = 0; n < 4; n++) api.tickSurvival(s, 0.25);
    assert.equal(s.infection, 0.5 / (1 + filters));
    s.infection = 99;
    assert.equal(api.tickSurvival(s, 2 * (1 + filters)), true);
    assert.equal(api.tickSurvival(s, 500), true);
    assert.equal(s.infection, 100);
  }
});

test('districts raise the normal cap while slow frames use lower fixed limits', () => {
  for (const [district, normal] of [[0, 64], [1, 64], [2.5, 72], [5, 96], [50, 96]]) {
    for (const [ms, limit] of [[16.7, normal], [21.99, normal], [22, 48], [32.99, 48], [33, 32], [100, 32]]) {
      assert.equal(api.hordeCap(district, ms), limit);
      assert.equal(api.hordeCap(district, ms), limit);
    }
  }
});
