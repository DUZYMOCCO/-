import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/combos.mjs';

test('createComboState starts idle with no multiplier', () => {
  assert.deepEqual(api.createComboState(), {
    count: 0, timer: 0, best: 0, streakCause: null, scoreMul: 1, banner: '',
  });
});

test('a single kill raises the multiplier slightly without a banner', () => {
  const state = api.createComboState();
  const result = api.registerKill(state);

  assert.equal(result.count, 1);
  assert.equal(result.scoreMul, 1.05);
  assert.equal(result.banner, '');
  assert.deepEqual(result.buff, { speedMul: 1, reloadMul: 1 });
  assert.equal(state.timer, 6);
  assert.equal(state.best, 1);
  assert.equal(state.streakCause, 'gun');
});

test('two stealth kills in a row award 連続暗殺！ and a gun kill breaks the streak', () => {
  const state = api.createComboState();
  assert.equal(api.registerKill(state, 'stealth').banner, '');
  assert.equal(api.registerKill(state, 'stealth').banner, '連続暗殺！');

  const broken = api.createComboState();
  api.registerKill(broken, 'stealth');
  api.registerKill(broken, 'gun');
  assert.equal(api.registerKill(broken, 'stealth').banner, '');
  assert.equal(broken.streakCause, 'stealth');
  assert.equal(broken.streak, 1);

  // 3体同時の背後暗殺でも称号が出る
  const triple = api.createComboState();
  assert.equal(api.registerKill(triple, 'stealth', 2).banner, '連続暗殺！');
});

test('vehicle, trap and blast banners fire on their streaks', () => {
  const vehicle = api.createComboState();
  assert.equal(api.registerKill(vehicle, 'vehicle').banner, '');
  assert.equal(api.registerKill(vehicle, 'vehicle').banner, '');
  assert.equal(api.registerKill(vehicle, 'vehicle').banner, '車両無双！');

  const trap = api.createComboState();
  api.registerKill(trap, 'trap');
  api.registerKill(trap, 'trap');
  assert.equal(api.registerKill(trap, 'trap').banner, '罠の達人！');

  const blastStreak = api.createComboState();
  api.registerKill(blastStreak, 'blast');
  assert.equal(api.registerKill(blastStreak, 'blast').banner, '');
  assert.equal(api.registerKill(blastStreak, 'blast').banner, '大爆破！');

  const simultaneous = api.createComboState();
  assert.equal(api.registerKill(simultaneous, 'blast', 3).banner, '大爆破！');
  assert.equal(simultaneous.count, 3);
});

test('combo milestones call out 5 / 10 / 20 and the multiplier caps at 3', () => {
  const state = api.createComboState();
  const banners = [];
  for (let i = 1; i <= 20; i++) banners.push(api.registerKill(state, 'gun').banner);
  assert.equal(banners[4], '5コンボ！');
  assert.equal(banners[9], '10コンボ！');
  assert.equal(banners[19], '20コンボ！');
  assert.equal(banners.filter(Boolean).length, 3);

  assert.equal(state.count, 20);
  assert.equal(state.scoreMul, 2);
  assert.deepEqual(api.comboBuffs(state), { speedMul: 1.2, reloadMul: 1.35 });

  const big = api.createComboState();
  api.registerKill(big, 'gun', 100);
  assert.equal(big.count, 100);
  assert.equal(big.scoreMul, 3);
});

test('comboBuffs tiers at 5 and 10 kills', () => {
  const buffs = (count) => api.comboBuffs({ count });
  assert.deepEqual(buffs(0), { speedMul: 1, reloadMul: 1 });
  assert.deepEqual(buffs(4), { speedMul: 1, reloadMul: 1 });
  assert.deepEqual(buffs(5), { speedMul: 1.12, reloadMul: 1.2 });
  assert.deepEqual(buffs(9), { speedMul: 1.12, reloadMul: 1.2 });
  assert.deepEqual(buffs(10), { speedMul: 1.2, reloadMul: 1.35 });
  assert.deepEqual(buffs(40), { speedMul: 1.2, reloadMul: 1.35 });
});

test('the combo drops after six seconds without a kill but keeps the best', () => {
  const state = api.createComboState();
  api.registerKill(state, 'vehicle');
  api.registerKill(state, 'vehicle');

  api.stepCombo(state, 5.9);
  assert.equal(state.count, 2);
  assert.ok(state.timer > 0);

  api.stepCombo(state, 0.2);
  assert.equal(state.count, 0);
  assert.equal(state.timer, 0);
  assert.equal(state.scoreMul, 1);
  assert.equal(state.banner, '');
  assert.equal(state.streakCause, null);
  assert.equal(state.best, 2);

  // 途切れた後に再開すれば1から
  assert.equal(api.registerKill(state, 'gun').count, 1);
  assert.equal(api.stepCombo(state, -1).count, 1, '負のdtでは何も起きない');
});
