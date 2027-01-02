import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleWorld } from '../js/world.js?v=74';
import { createInitialSave } from '../js/rules.js?v=74';
import { STAGES } from '../js/data.js';

function world(job = 'soldier') {
  const w = new BattleWorld(STAGES[0], createInitialSave(job), {});
  w.startPlaying();
  w.stats.guard = 0;
  return w;
}

function hit(w, kind) {
  const p = w.player;
  const before = p.hp;
  if (kind === 'melee') w.damagePlayer(40, { x: p.x + 30, y: p.y, alive: true, isBoss: true });
  if (kind === 'arrow') w.damagePlayer(40, null, Math.PI, 38, true);
  if (kind === 'area') w.damagePlayer(40, null, Math.PI, 120);
  if (kind === 'mist') w.damagePlayer(40);
  return before - p.hp;
}

test('idle and walking soldier guard direct attacks, halve damage and stay on their feet', () => {
  const w = world();
  assert.equal(hit(w, 'melee'), 20);
  assert.equal(w.player.reactionPhase, 'stagger');
  assert.ok(w.popups.some(p => p.text === 'ガード'));
  const moving = world();
  moving.player.moving = true;
  moving.player.slashCooldown = .2;
  assert.equal(hit(moving, 'arrow'), 20, 'ordinary cooldown is not an active swing');
});

test('wind-up, contact and follow-through exclude guard; spell action and knockdown also exclude it', () => {
  for (const active of [
    { pendingSlash: {} }, { slashAnim: .1 }, { meleeWeaponTime: .2 }, { autoGuardPause: .24 },
    { reactionPhase: 'down' }, { reactionPhase: 'rise' },
  ]) {
    const w = world();
    Object.assign(w.player, active);
    assert.equal(hit(w, 'melee'), 40, JSON.stringify(active));
  }
  const caster = world();
  caster.player.spirit = caster.player.maxSpirit;
  assert.equal(caster.triggerTalisman(), true);
  assert.equal(hit(caster, 'arrow'), 40);
});

test('telegraphed area attacks, terrain damage and the other three professions do not get auto guard', () => {
  assert.equal(hit(world(), 'area'), 40);
  assert.equal(hit(world(), 'mist'), 40);
  for (const job of ['archer', 'caster', 'shinobi']) assert.equal(hit(world(job), 'melee'), 40);
});

test('a soldier peer guards between actions, but attacking soldiers and archers take full direct hits', () => {
  for (const [classId, motion, expected] of [
    ['soldier', null, 20], ['soldier', { key: 'sword' }, 40], ['archer', null, 40],
  ]) {
    const w = world();
    const a = w.allies.find(p => p.isPeer && p.specializationClass === classId);
    assert.ok(a, classId);
    a.hp = a.maxHp = 100;
    a.attackMotion = motion;
    a.soldierMeleeGuard = a.gearGuard = a.toughnessGuard = 0;
    w.landParadeAttack({ atk: 40, id: 'foe', x: a.x - 25, y: a.y }, {
      targetId: a.id, x: a.x, y: a.y, radius: 12,
    });
    assert.equal(100 - a.hp, expected);
  }
});

test('guard and armor do not reduce enemy force credited to toughness', () => {
  const guarded = world();
  guarded.stats.guard = .25;
  assert.equal(hit(guarded, 'melee'), 15);
  assert.equal(guarded.player.toughnessDamage, 40);
  assert.equal(guarded.player.guardMasteryEarned, 1);
  const attacking = world();
  attacking.player.slashAnim = .2;
  assert.equal(hit(attacking, 'melee'), 40);
  assert.equal(attacking.player.toughnessDamage, 40);
  assert.equal(attacking.player.guardMasteryEarned || 0, 0);

  const a = guarded.allies.find(p => p.isPeer && p.specializationClass === 'soldier');
  a.hp = a.maxHp = 100;
  a.gearGuard = .25;
  a.toughnessGuard = a.soldierMeleeGuard = 0;
  guarded.landParadeAttack({ id: 'foe', atk: 40, x: a.x - 25, y: a.y }, {
    targetId: a.id, x: a.x, y: a.y, radius: 12,
  });
  assert.equal(a.hp, 85);
  assert.equal(a.toughnessDamage, 40);
  assert.equal(a.guardMasteryEarned, 1);
});

test('only living settlement keeps guard mastery and toughness; mastery improves the next battle', () => {
  const w = world();
  for (let i = 0; i < 3; i++) {
    w.clearImpactReaction(w.player);
    w.player.invuln = 0;
    assert.equal(hit(w, 'arrow'), 20);
  }
  assert.equal(w.player.guardMasteryEarned, 2);
  assert.equal(w.player.toughnessDamage, w.player.trainingBaseHp);
  w.retreatTimer = 0;
  w.finishBattle('retreat');
  const saved = w.result.nextSave;
  assert.equal(saved.guardMastery, 2);
  assert.equal(saved.toughness, 40);
  assert.equal(w.result.heroGuardMasteryEarned, 2);
  const next = new BattleWorld(STAGES[0], JSON.parse(JSON.stringify(saved)), {});
  next.startPlaying();
  next.stats.guard = 0;
  assert.equal(hit(next,'arrow'), 18, '55% mitigation at Lv 1');
  next.player.invuln = 0;
  next.damagePlayer(5000);
  assert.equal(next.result.nextSave, null);
});
