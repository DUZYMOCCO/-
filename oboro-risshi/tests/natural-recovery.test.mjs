import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleWorld } from '../js/world.js?v=89';
import { createInitialSave, normalizeSave, recoveryInterval } from '../js/rules.js?v=89';
import { STAGES } from '../js/data.js';

function makeWorld(mastery = 0) {
  const save = createInitialSave('archer');
  save.recoveryMastery = mastery;
  const w = new BattleWorld(STAGES[0], save, {});
  w.startPlaying();
  w.stats.guard = 0;
  return w;
}
const at = (w, actor, seconds) => {
  w.specializationTime = seconds;
  w.updateNaturalRecovery(actor);
};
function hit(w, amount) {
  w.player.invuln = 0;
  w.damagePlayer(amount);
}

test('first natural heal is one HP at 12s, then one every 12s, and only actual healing counts', () => {
  const w = makeWorld(), p = w.player;
  const full = p.hp;
  hit(w, 12);
  at(w, p, 11.99);
  assert.equal(p.hp, full - 12);
  assert.equal(p.recoveryMasteryEarned || 0, 0);
  at(w, p, 12);
  assert.equal(p.hp, full - 11);
  at(w, p, 24);
  assert.equal(p.hp, full - 10);
  at(w, p, 36);
  assert.equal(p.hp, full - 9);
  assert.equal(p.recoveryMasteryEarned, 2);
  p.hp = p.maxHp;
  at(w, p, 48);
  assert.equal(p.hp, p.maxHp);
  assert.ok(p.nextRecoveryAt > w.specializationTime);
});

test('a fresh wound does not reset the clock; allies can recover but never self-revive', () => {
  const w = makeWorld(12), p = w.player;
  const full = p.hp;
  hit(w, 6);
  at(w, p, 8.9);
  hit(w, 4);
  at(w, p, 8.99);
  assert.equal(p.hp, full - 10);
  at(w, p, 9);
  assert.equal(p.hp, full - 9);

  const ally = w.allies.find(a => a.isPeer);
  const start = ally.hp;
  w.landParadeAttack({ id: 'test', x: ally.x, y: ally.y, atk: 40 },
    { targetId: ally.id, x: ally.x, y: ally.y, radius: 12 });
  assert.ok(ally.hp < start);
  const wounded = ally.hp;
  at(w, ally, 12);
  assert.equal(ally.hp, wounded + 1);
  w.handleAllyDeath(ally);
  at(w, ally, 122);
  assert.equal(ally.hp, 0);
  assert.ok(ally.nextRecoveryAt > w.specializationTime);
});

test('only actual active battle time advances recovery; healing and pause do not train it', () => {
  const w = makeWorld(), p = w.player;
  hit(w, 12);
  w.togglePause();
  const clock = w.specializationTime;
  for (let i = 0; i < 400; ++i) w.update(.05);
  assert.equal(w.specializationTime, clock);
  assert.equal(p.recoveryMasteryEarned || 0, 0);
  w.togglePause();
  p.hp = p.maxHp;
  at(w, p, 25);
  assert.ok(p.nextRecoveryAt > w.specializationTime);
  assert.equal(p.recoveryMasteryEarned || 0, 0);
});

test('recovery mastery persists for player and living peers only, shortens interval, and rolls back on death', () => {
  const w = makeWorld(), p = w.player;
  hit(w, 12);
  at(w, p, 12);
  at(w, p, 24);
  const a = w.allies.find(a => a.isPeer);
  const fallen = w.allies.find(b => b.isPeer && b !== a);
  a.recoveryMasteryEarned = 2;
  fallen.recoveryMasteryEarned = 2;
  fallen.alive = false;
  fallen.hp = 0;
  w.retreatTimer = 0;
  w.finishBattle('retreat');
  const saved = normalizeSave(JSON.parse(JSON.stringify(w.result.nextSave)));
  assert.equal(saved.recoveryMastery, 2);
  assert.equal(saved.roster.find(b => b.id === a.peerId).recoveryMastery, 2);
  assert.equal(saved.roster.some(b => b.id === fallen.peerId), false);
  assert.equal(w.result.heroRecoveryMasteryEarned, 2);
  assert.equal(recoveryInterval(saved.recoveryMastery), 11);
  assert.equal(recoveryInterval(999), 9);
  const lost = makeWorld();
  hit(lost, 6);
  at(lost, lost.player, 12);
  hit(lost, 5000);
  assert.equal(lost.result.nextSave, null);
});

test('a full-health tick cannot be banked; taking a hit just before the next tick still heals', () => {
  const w = makeWorld(), p = w.player;
  at(w, p, 12);
  assert.equal(p.nextRecoveryAt, 24);
  assert.equal(p.recoveryMasteryEarned || 0, 0);
  at(w, p, 23.9);
  hit(w, 8);
  const wounded = p.hp;
  at(w, p, 23.99);
  assert.equal(p.hp, wounded);
  at(w, p, 24);
  assert.equal(p.hp, wounded + 1);
});
