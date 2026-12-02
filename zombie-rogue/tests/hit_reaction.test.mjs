import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HURT_CLIP, PAIN_PHASES, PAIN_TOTAL, classifyHit, startPainState, advancePainState, reactionClip, playerReactionClip,
} from '../js/hit_reaction.mjs';

test('light taps barely move the target, heavy blows and headshots rock it', () => {
  assert.equal(classifyHit({ dmg: 6, maxHp: 100 }), 'light');
  assert.equal(classifyHit({ dmg: 30, maxHp: 100 }), 'heavy');
  assert.equal(classifyHit({ dmg: 5, maxHp: 100, head: true }), 'heavy');
  assert.equal(classifyHit({ dmg: 12, maxHp: 100, heavy: true }), 'heavy');
  assert.equal(classifyHit({}), 'light');
  assert.equal(classifyHit({ dmg: NaN, maxHp: 0 }), 'light');
});

test('a hard hit with real knockback knocks the target down', () => {
  assert.equal(classifyHit({ dmg: 40, maxHp: 100, knock: 2.4 }), 'knockdown');
  assert.equal(classifyHit({ dmg: 4, maxHp: 100, blast: true }), 'knockdown');
  assert.equal(classifyHit({ dmg: 30, maxHp: 100, finisher: true }), 'knockdown');
  // 強いが押し込みが弱い打撃はダウンまで行かない
  assert.equal(classifyHit({ dmg: 30, maxHp: 100, knock: 0.4 }), 'heavy');
});

test('the down state runs knockdown -> pain -> getup in order and then ends', () => {
  const pain = startPainState(4, -2);
  assert.deepEqual([pain.phase, pain.t, pain.x, pain.z], ['knockdown', 0, 4, -2]);
  const seen = [];
  let dt = 1 / 60;
  for (let i = 0; i < 600; i++) {
    const r = advancePainState(pain, dt);
    if (!r.done && seen[seen.length - 1] !== r.phase) seen.push(r.phase);
    assert.ok(Number.isFinite(r.progress) && r.progress >= 0 && r.progress <= 1);
  }
  assert.deepEqual(seen, ['knockdown', 'pain', 'getup']);
  assert.equal(advancePainState(pain, dt).done, true);
  assert.ok(PAIN_TOTAL > 1.9 && PAIN_TOTAL < 2.4, `total ${PAIN_TOTAL}`);
});

test('phase durations and clips match the authored animations', () => {
  assert.deepEqual(PAIN_PHASES.map((p) => p.clip), ['Knockdown', 'PainHold', 'Getup']);
  const pain = startPainState();
  advancePainState(pain, PAIN_PHASES[0].duration + 0.01);
  assert.equal(pain.phase, 'pain');
  const r = advancePainState(pain, 0);
  assert.equal(r.clip, 'PainHold');
});

test('enemy reactions pick the right clip and consume the timer', () => {
  const enemy = { hurtT: 0.55, hurtKind: 'HurtHeavy' };
  const first = reactionClip(enemy, 0);
  assert.equal(first.clip, HURT_CLIP.heavy);
  assert.ok(first.progress >= 0 && first.progress <= 1);
  const ticked = reactionClip(enemy, 0.2);
  assert.ok(ticked.progress > first.progress);
  for (let i = 0; i < 60; i++) reactionClip(enemy, 1 / 60);
  assert.equal(enemy.hurtT, 0);
  assert.equal(reactionClip(enemy, 1 / 60), null);

  const light = { hurtT: 0.35, hurtKind: 'HurtLight' };
  assert.equal(reactionClip(light, 0).clip, 'HurtLight');
  assert.equal(reactionClip(null, 0.1), null);
});

test('a downed enemy keeps reporting pain clips until it gets up', () => {
  const enemy = { hurtT: 0, painState: startPainState(1, 1) };
  const clips = new Set();
  for (let i = 0; i < 200; i++) {
    const r = reactionClip(enemy, 1 / 60);
    if (r) clips.add(r.clip);
  }
  assert.ok(clips.has('Knockdown'));
  assert.ok(clips.has('PainHold'));
  assert.ok(clips.has('Getup'));
});

test('the player reaction is short and never blocks input', () => {
  const game = { playerHurtT: 0.24, playerHurtKind: 'HurtLight' };
  assert.equal(playerReactionClip(game, 0).clip, 'HurtLight');
  game.playerHurtT = 0.1;
  assert.equal(playerReactionClip(game, 0).clip, 'HurtLight');
  game.playerHurtT = 0.01;
  playerReactionClip(game, 1);
  assert.equal(playerReactionClip(game, 0), null);
  const heavy = { playerHurtT: 0.36, playerHurtKind: 'HurtHeavy' };
  assert.equal(playerReactionClip(heavy, 0).clip, 'HurtHeavy');
  assert.equal(playerReactionClip({}, 0), null);
});
