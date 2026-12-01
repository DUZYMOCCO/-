import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/melee_arts.mjs';

test('ARROW_TYPES describes wood, iron, fire and shock shots', () => {
  assert.deepEqual(Object.keys(api.ARROW_TYPES), ['wood', 'iron', 'fire', 'shock']);
  assert.equal(api.ARROW_TYPES.wood.dmgMul, 1, '木矢は基本');
  assert.equal(api.ARROW_TYPES.wood.noiseRadius, 4, '静音4m');
  assert.equal(api.ARROW_TYPES.iron.dmgMul, 1.45);
  assert.equal(api.ARROW_TYPES.iron.pierce, true);
  assert.deepEqual(api.ARROW_TYPES.iron.cost, { scrap: 1 });
  assert.equal(api.ARROW_TYPES.iron.batch, 5);
  assert.equal(api.ARROW_TYPES.fire.dmgMul, 1.2);
  assert.equal(api.ARROW_TYPES.fire.burnDps, 14);
  assert.equal(api.ARROW_TYPES.fire.burnTime, 4);
  assert.deepEqual(api.ARROW_TYPES.fire.cost, { cloth: 1, fuel: 1 });
  assert.equal(api.ARROW_TYPES.fire.batch, 3);
  assert.equal(api.ARROW_TYPES.shock.stun, 1.2);
  assert.equal(api.ARROW_TYPES.shock.knockback, 6);
  assert.equal(api.ARROW_TYPES.shock.dmgMul, 1.1);
  assert.equal(api.ARROW_TYPES.shock.batch, 3);
});

test('createMeleeArtsState starts with wood arrows and a pristine weapon', () => {
  assert.deepEqual(api.createMeleeArtsState(), {
    arrowType: 'wood',
    arrows: { iron: 0, fire: 0, shock: 0 },
    durability: 100,
    sharpT: 0,
    guardT: 0,
  });
});

test('craftArrows spends supplies in batches and never crafts wood', () => {
  const state = api.createMeleeArtsState();
  const bag = { scrap: 3, cloth: 1, parts: 1, fuel: 1 };

  assert.equal(api.craftArrows(state, bag, 'wood'), false);
  assert.equal(api.craftArrows(state, bag, 'stone'), false);
  assert.deepEqual(bag, { scrap: 3, cloth: 1, parts: 1, fuel: 1 });

  assert.equal(api.craftArrows(state, bag, 'iron'), true);
  assert.equal(state.arrows.iron, 5);
  assert.equal(bag.scrap, 2);

  assert.equal(api.craftArrows(state, bag, 'fire'), true);
  assert.equal(state.arrows.fire, 3);
  assert.deepEqual(bag, { scrap: 2, cloth: 0, parts: 1, fuel: 0 });

  assert.equal(api.craftArrows(state, bag, 'shock'), true);
  assert.equal(state.arrows.shock, 3);
  assert.deepEqual(bag, { scrap: 1, cloth: 0, parts: 0, fuel: 0 });

  const before = { ...bag };
  assert.equal(api.craftArrows(state, bag, 'shock'), false, ' parts 不足');
  assert.deepEqual(bag, before);
  assert.equal(state.arrows.shock, 3);
});

test('selectArrow refuses an empty quiver and accepts wood for free', () => {
  const state = api.createMeleeArtsState();
  assert.equal(api.selectArrow(state, 'iron'), false);
  assert.equal(state.arrowType, 'wood');

  state.arrows.iron = 2;
  assert.equal(api.selectArrow(state, 'iron'), true);
  assert.equal(state.arrowType, 'iron');
  assert.equal(api.selectArrow(state, 'wood'), true);
  assert.equal(api.selectArrow(state, 'pierce'), false);
});

test('consumeArrow spends stock and falls back to wood when empty', () => {
  const state = api.createMeleeArtsState();
  state.arrows.iron = 2;
  api.selectArrow(state, 'iron');

  const first = api.consumeArrow(state);
  assert.deepEqual(first, {
    type: 'iron', dmgMul: 1.45, pierce: true, burnDps: 0, burnTime: 0, stun: 0, knockback: 0,
  });
  assert.equal(state.arrows.iron, 1);

  api.consumeArrow(state);
  assert.equal(state.arrows.iron, 0);

  const fallback = api.consumeArrow(state);
  assert.equal(fallback.type, 'wood');
  assert.equal(fallback.dmgMul, 1);
  assert.equal(fallback.pierce, false);
  assert.equal(state.arrowType, 'wood');
});

test('fire and shock arrows carry their status effects', () => {
  const state = api.createMeleeArtsState();
  state.arrows.fire = 1;
  state.arrows.shock = 1;

  api.selectArrow(state, 'fire');
  const fire = api.consumeArrow(state);
  assert.equal(fire.burnDps, 14);
  assert.equal(fire.burnTime, 4);
  assert.equal(fire.dmgMul, 1.2);

  api.selectArrow(state, 'shock');
  const shock = api.consumeArrow(state);
  assert.equal(shock.stun, 1.2);
  assert.equal(shock.knockback, 6);
  assert.equal(shock.dmgMul, 1.1);
});

test('a well timed guard parries damage once and opens a counter window', () => {
  const state = api.createMeleeArtsState();
  assert.deepEqual(api.resolveParry(state, 30), {
    parried: false, damageTaken: 30, counterMul: 1, stun: 0,
  });

  assert.equal(api.triggerGuard(state), 0.45);
  assert.deepEqual(api.resolveParry(state, 30), {
    parried: true, damageTaken: 0, counterMul: 2.2, stun: 1.4,
  });
  assert.equal(state.guardT, 0, 'パリィは1回で消費');

  // 窓が閉じれば通常被弾
  assert.deepEqual(api.resolveParry(state, 12), {
    parried: false, damageTaken: 12, counterMul: 1, stun: 0,
  });
  assert.equal(api.resolveParry(state, Number.NaN).damageTaken, 0);
});

test('stepMeleeArts closes the guard window and runs down the sharpness timer', () => {
  const state = api.createMeleeArtsState();
  api.triggerGuard(state);
  assert.deepEqual(api.stepMeleeArts(state, 0.2), { meleeDmgMul: 1 });
  assert.ok(Math.abs(state.guardT - 0.25) < 1e-9);

  api.stepMeleeArts(state, 0.3);
  assert.equal(state.guardT, 0);
  assert.equal(api.resolveParry(state, 10).parried, false);

  assert.equal(api.stepMeleeArts(state, -1).meleeDmgMul, 1);
  assert.equal(state.guardT, 0);
});

test('sharpening costs one scrap, restores durability and boosts damage for 30s', () => {
  const state = api.createMeleeArtsState();
  state.durability = 12;
  const bag = { scrap: 2 };

  assert.equal(api.sharpenWeapon(state, bag), true);
  assert.deepEqual(bag, { scrap: 1 });
  assert.equal(state.durability, 100);
  assert.equal(state.sharpT, 30);
  assert.deepEqual(api.stepMeleeArts(state, 1), { meleeDmgMul: 1.3 });

  api.stepMeleeArts(state, 28.5);
  assert.ok(state.sharpT > 0);
  assert.deepEqual(api.stepMeleeArts(state, 0.6), { meleeDmgMul: 1 });
  assert.equal(state.sharpT, 0);

  const broke = { scrap: 0 };
  assert.equal(api.sharpenWeapon(state, broke), false);
  assert.deepEqual(broke, { scrap: 0 });
});
