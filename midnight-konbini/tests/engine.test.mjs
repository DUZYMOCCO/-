import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHIFT_HOURS,
  CUSTOMERS_PER_HOUR,
  TOTAL_CUSTOMERS,
  RULES,
  UPGRADES,
  getUpgradeCost,
  getStoreLineup,
  buildShift,
  createRng,
  KonbiniShiftGame,
  defaultSaveData,
} from '../js/engine.js';

function stepFor(game, seconds, dt = 0.05) {
  let t = 0;
  while (t < seconds) {
    game.step(dt);
    t += dt;
  }
}

test('buildShift is deterministic, obeys repeat_customer rules, and never creates false positives', () => {
  const s1 = buildShift(1, {}, createRng(12345));
  const s2 = buildShift(1, {}, createRng(12345));
  assert.deepEqual(
    s1.ruleSequence.map((r) => r.id),
    s2.ruleSequence.map((r) => r.id)
  );
  assert.equal(s1.ruleSequence.length, SHIFT_HOURS);
  assert.equal(s1.schedule.length, TOTAL_CUSTOMERS);

  // 100シードで制約と人間無違反を総点検
  for (let seed = 1; seed <= 100; seed++) {
    const shift = buildShift(1 + (seed % 5), {}, createRng(seed * 997));
    const ids = shift.ruleSequence.map((r) => r.id);
    assert.equal(new Set(ids).size, SHIFT_HOURS, 'rules must be unique');
    assert.notEqual(ids[0], 'repeat_customer', 'repeat_customer must never be at 00:00');
    if (ids.includes('repeat_customer')) {
      assert.ok(ids.includes('unnatural_smile'), 'repeat_customer requires unnatural_smile for zero portrait reuse');
      const nonRepeatHumanAndAnomChars = shift.schedule
        .filter((c) => c.violatedRule !== 'repeat_customer' && c.violatedRule !== 'unnatural_smile')
        .map((c) => c.characterId);
      assert.equal(
        new Set(nonRepeatHumanAndAnomChars).size,
        nonRepeatHumanAndAnomChars.length,
        'no accidental portrait reuse when repeat_customer is active'
      );
    }

    for (let h = 0; h < SHIFT_HOURS; h++) {
      const pair = shift.schedule.slice(h * CUSTOMERS_PER_HOUR, (h + 1) * CUSTOMERS_PER_HOUR);
      const humans = pair.filter((c) => c.faction === 'human');
      const anoms = pair.filter((c) => c.faction === 'hostile_anomaly');
      assert.equal(humans.length, 1);
      assert.equal(anoms.length, 1);

      const hum = humans[0];
      assert.equal(hum.hasShadow, true);
      assert.equal(hum.cctvMode, 'normal');
      assert.equal(hum.violatedRule, null);
      assert.ok(hum.item.price > 0);

      const ano = anoms[0];
      assert.equal(ano.violatedRule, ids[h], 'anomaly should test the newly added rule for that hour');
    }
  }
});

function waitUntilAtCounter(game, maxSeconds = 12, dt = 0.05, defendBackdoor = false) {
  let t = 0;
  while (t < maxSeconds) {
    if (game.phase === 'hour_intro') game.dismissHourIntro();
    if (game.phase === 'dawn' || game.phase === 'gameover') return;
    if (defendBackdoor && game.backdoorState !== 'closed') {
      game.setViewMode('backdoor');
    } else if (defendBackdoor && game.viewMode === 'backdoor') {
      game.setViewMode('counter');
    }
    if (game.phase === 'playing' && game.customerStage === 'at_counter' && (!defendBackdoor || game.backdoorState === 'closed')) {
      return;
    }
    game.step(dt);
    t += dt;
  }
  assert.fail(`timed out waiting for customerStage=at_counter (got phase=${game.phase}, stage=${game.customerStage})`);
}

test('empty store idle -> outside -> entering -> at_counter -> leaving staging and door events', () => {
  const g = new KonbiniShiftGame(defaultSaveData(), createRng(101));
  g.startShift();
  assert.equal(g.phase, 'hour_intro');
  g.dismissHourIntro();
  assert.equal(g.phase, 'playing');
  assert.equal(g.customerStage, 'idle');
  assert.equal(g.currentCustomer, null);
  assert.equal(g.canDecide(), false);

  const startPatience = g.patience;
  const seenStages = new Set([g.customerStage]);
  const seenEvents = [];
  let maxDoorOpen = 0;

  for (let i = 0; i < 120; i++) {
    g.step(0.05);
    seenStages.add(g.customerStage);
    if (g.doorOpen > maxDoorOpen) maxDoorOpen = g.doorOpen;
    seenEvents.push(...g.drainEvents());
    if (g.customerStage === 'at_counter') break;
    assert.equal(g.patience, startPatience, 'patience must not drain before at_counter');
    assert.equal(g.canDecide(), false, 'cannot decide before at_counter');
  }

  assert.ok(seenStages.has('idle'));
  assert.ok(seenStages.has('outside'));
  assert.ok(seenStages.has('entering'));
  assert.equal(g.customerStage, 'at_counter');
  assert.equal(g.canDecide(), true);
  assert.ok(maxDoorOpen > 0.5, 'automatic door must slide open during entry');
  assert.ok(seenEvents.some((e) => e.type === 'doorSlide' && e.opening));
  assert.ok(seenEvents.some((e) => e.type === 'doorSlide' && !e.opening));
  assert.ok(seenEvents.some((e) => e.type === 'doorChime'));
  assert.ok(seenEvents.some((e) => e.type === 'footstep'), 'human customer should emit footsteps');

  // 会計後は leaving に遷移し、再度ドアが開いてから次の idle へ
  assert.equal(g.serve(), true);
  assert.equal(g.customerStage, 'leaving');
  assert.equal(g.canDecide(), false);
  let sawLeaveOpen = false;
  for (let i = 0; i < 60; i++) {
    g.step(0.05);
    const evs = g.drainEvents();
    if (evs.some((e) => e.type === 'doorSlide' && e.opening)) sawLeaveOpen = true;
    if (g.customerStage === 'idle') break;
  }
  assert.equal(sawLeaveOpen, true, 'automatic door must re-open when customer leaves');
  assert.equal(g.customerStage, 'idle');
});

test('serving human earns revenue and logs history; refusing human loses lights down to gameover', () => {
  const g = new KonbiniShiftGame(defaultSaveData(), createRng(42));
  g.startShift();
  assert.equal(g.phase, 'hour_intro');
  g.dismissHourIntro();
  assert.equal(g.phase, 'playing');
  waitUntilAtCounter(g);

  // 00:00 の1人目は人間
  assert.equal(g.currentCustomer.faction, 'human');
  const price = g.currentCustomer.item.price;
  assert.equal(g.serve(), true);
  assert.equal(g.shiftSales, price);
  assert.equal(g.servedCount, 1);
  assert.equal(g.servedHistory.length, 1);

  // 人間を3回断ると蛍光灯が消えきって閉店ゲームオーバー
  const g2 = new KonbiniShiftGame(defaultSaveData(), createRng(99));
  g2.startShift();
  g2.dismissHourIntro();
  for (let i = 0; i < 3; i++) {
    waitUntilAtCounter(g2);
    while (g2.phase === 'playing' && g2.currentCustomer && g2.currentCustomer.faction !== 'human') {
      g2.refuse();
      waitUntilAtCounter(g2);
    }
    if (g2.phase === 'playing') g2.refuse();
  }
  assert.equal(g2.lights, 0);
  assert.equal(g2.phase, 'gameover');
});

test('serving anomaly triggers instant gameover naming the rule; refusing grants hazard bonus', () => {
  const g = new KonbiniShiftGame(defaultSaveData(), createRng(7));
  g.startShift();
  g.dismissHourIntro();
  waitUntilAtCounter(g);
  g.serve(); // 00:00 の人間を会計
  waitUntilAtCounter(g);
  assert.equal(g.currentCustomer.faction, 'hostile_anomaly');
  const expectedTitle = g.shift.ruleSequence[0].title;
  g.serve();
  assert.equal(g.phase, 'gameover');
  assert.ok(g.gameOverReason.includes(expectedTitle), `reason should mention ${expectedTitle}`);

  const g2 = new KonbiniShiftGame(defaultSaveData(), createRng(7));
  g2.startShift();
  g2.dismissHourIntro();
  waitUntilAtCounter(g2);
  g2.serve();
  waitUntilAtCounter(g2);
  assert.equal(g2.refuse(), true);
  assert.equal(g2.refusedAnomalyCount, 1);
  assert.equal(g2.hazardBonus, 300);
  assert.equal(g2.customerStage, 'leaving');
  stepFor(g2, 1.5);
  assert.equal(g2.phase, 'hour_intro');
  assert.equal(g2.activeRules.length, 2);
});

test('backdoor event: staring closes door safely; ignoring costs 1 light', () => {
  const g = new KonbiniShiftGame(defaultSaveData(), createRng(15));
  g.startShift();
  g.dismissHourIntro();
  waitUntilAtCounter(g);
  g.backdoorState = 'creaking';
  g.backdoorTimer = g.backdoorGrace;
  g.backdoorCloseProgress = 0;

  assert.equal(g.setViewMode('backdoor'), true);
  stepFor(g, g.backdoorCloseDuration + 0.2);
  assert.equal(g.backdoorState, 'closed');
  assert.equal(g.backdoorSavedCount, 1);
  assert.equal(g.lights, g.maxLights);

  // 無視すると1灯消える
  g.backdoorState = 'creaking';
  g.backdoorTimer = 0.5;
  g.setViewMode('counter');
  stepFor(g, 0.8);
  assert.equal(g.backdoorState, 'closed');
  assert.equal(g.lights, g.maxLights - 1);
});

test('setPaused freezes stageTimer, doorOpen, patience, and backdoor timers', () => {
  const g = new KonbiniShiftGame(defaultSaveData(), createRng(21));
  g.startShift();
  g.dismissHourIntro();
  stepFor(g, 2.5); // entering 中
  g.backdoorState = 'creaking';
  g.backdoorTimer = 4.0;
  const stageBefore = g.customerStage;
  const timerBefore = g.stageTimer;
  const doorBefore = g.doorOpen;
  const pBefore = g.patience;
  g.setPaused(true);
  stepFor(g, 5.0);
  assert.equal(g.customerStage, stageBefore);
  assert.equal(g.stageTimer, timerBefore);
  assert.equal(g.doorOpen, doorBefore);
  assert.equal(g.patience, pBefore);
  assert.equal(g.backdoorTimer, 4.0);
  g.setPaused(false);
});

test('full shift dawn report, upgrades, and nextDay progression apply real effects', () => {
  const g = new KonbiniShiftGame(defaultSaveData(), createRng(33));
  g.startShift();
  let guard = 0;
  while (g.phase !== 'dawn' && guard++ < 50) {
    waitUntilAtCounter(g, 16, 0.05, true);
    if (g.phase === 'dawn') break;
    if (g.currentCustomer.faction === 'human') g.serve();
    else g.refuse();
  }
  assert.equal(g.phase, 'dawn');
  assert.equal(g.servedCount, 5);
  assert.equal(g.refusedAnomalyCount, 5);
  assert.equal(g.hazardBonus, 1500);
  assert.equal(g.lightBonus, 600);
  assert.equal(g.lastDayTotal, g.shiftSales + 1500 + 600);
  assert.equal(g.cash, g.lastDayTotal);

  const lightCost = getUpgradeCost('extra_light', 0);
  assert.ok(g.cash >= lightCost, '1 clear should earn enough to buy extra_light');
  assert.equal(g.buyUpgrade('extra_light'), true);
  assert.equal(g.maxLights, 4);
  const patienceBefore = g.maxPatience;

  const saltCost = getUpgradeCost('salt_ward', 0);
  if (g.cash >= saltCost) {
    assert.equal(g.buyUpgrade('salt_ward'), true);
    assert.ok(g.maxPatience > patienceBefore);
  }

  g.nextDay();
  assert.equal(g.day, 2);
  assert.equal(g.lights, 4);
  assert.equal(RULES.length, 7);
  assert.equal(UPGRADES.length, 5);
});

test('getStoreLineup matches buildShift human items and excludes all wrong_item anomalies', () => {
  const baseLineup = getStoreLineup({});
  assert.equal(baseLineup.length, 8);
  const upgLineup = getStoreLineup({ premium_stock: 1 });
  assert.equal(upgLineup.length, 12);
  assert.ok(upgLineup[0].price > baseLineup[0].price);

  const baseIds = new Map(baseLineup.map((it) => [it.id, it]));
  for (let seed = 1; seed <= 40; seed++) {
    const shift = buildShift(1, {}, createRng(seed * 311));
    for (const c of shift.schedule) {
      if (c.faction === 'human') {
        const ref = baseIds.get(c.item.id);
        assert.ok(ref, `human item ${c.item.id} must exist in store lineup`);
        assert.equal(c.item.name, ref.name);
        assert.equal(c.item.price, ref.price);
      } else if (c.violatedRule === 'wrong_item') {
        assert.equal(baseIds.has(c.item.id), false, `wrong_item ${c.item.id} must NOT be in lineup`);
      }
    }
  }

  const g = new KonbiniShiftGame(defaultSaveData(), createRng(5));
  assert.equal(g.getStoreLineup().length, 8);
});
