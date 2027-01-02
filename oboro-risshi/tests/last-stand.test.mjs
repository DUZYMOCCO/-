import assert from 'node:assert/strict';
import test from 'node:test';
import { createLastStand, lastStandHit, updateLastStand } from '../js/last-stand.js';
const strike = Object.freeze({totalHpDamage: 740, wardDamage: 200, brokeWard: true});
const stage = id => ({id, waves:[{}, {}, {}]});
test('last stand affects only fourth and fifth finale bosses, not ordinary enemies or previous waves', () => {
  for (const id of [1,2,3,6]) assert.equal(createLastStand(stage(id), 2, true), null);
  assert.equal(createLastStand(stage(4), 2, false), null);
  assert.equal(createLastStand(stage(5), 1, true), null);
  assert.ok(createLastStand(stage(4), 2, true));
  assert.ok(createLastStand(stage(5), 2, true));
});
test('unupgraded damage only chips and cannot break the usual spirit ward through a closed seal', () => {
  const ward = createLastStand(stage(5), 2, true);
  const e = { hp: 1000, maxHp: 1000, alive: true, lastStand: ward };
  for (let s = 0; s < 45; s++) {
    for (let hit = 0; hit < 12; hit++) {
      const capped = lastStandHit(ward, strike, false);
      assert.equal(capped.result.wardDamage, 0);
      assert.equal(capped.result.brokeWard, false);
      e.hp -= capped.result.totalHpDamage;
    }
    updateLastStand(e, 1);
  }
  assert.equal(e.hp, e.maxHp);
  assert.equal(strike.totalHpDamage, 740);
  assert.equal(lastStandHit(ward, strike, false, 1).result.totalHpDamage, 0);
});
test('a class-up opens a bounded group attack window, then the seal returns', () => {
  const ward = createLastStand(stage(5), 2, true);
  const e = { hp: 450, maxHp: 1000, alive: true, lastStand: ward };
  assert.ok(lastStandHit(ward, {totalHpDamage:0, wardDamage:0}, true).muted);
  assert.ok(lastStandHit(ward, strike, true).opened);
  updateLastStand(e, 1);
  assert.equal(e.hp,450);
  assert.equal(lastStandHit(ward, strike, false).result, strike);
  assert.equal(lastStandHit(ward, strike, true).opened, false);
  updateLastStand(e, 4);
  assert.ok(lastStandHit(ward, strike, false).muted);
  updateLastStand(e, 1);
  assert.equal(e.hp,463);
});