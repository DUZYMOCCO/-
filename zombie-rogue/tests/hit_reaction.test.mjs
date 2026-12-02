import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HURT_CLIP, PAIN_PHASES, PAIN_TOTAL, PAIN_EXTEND_MAX, DOWNED_DMG_MUL, KNOCKDOWN_IMMUNE_SEC,
  KNOCKDOWN_MIN_KNOCK, KNOCKDOWN_DMG_SHARE, KNOCK_FRICTION_RATE,
  classifyHit, startPainState, advancePainState, extendPain, downedDamageMultiplier,
  consumeLandingDust, applyHitReaction, reactionClip, playerReactionClip, stepKnockbackFriction,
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

test('knockdown hit during pain extends pain by 0.25s without rewinding to knockdown', () => {
  const enemy = { x: 2, z: -3, y: 0 };
  applyHitReaction(enemy, { dmg: 40, maxHp: 100, knock: 2.5 });
  assert.equal(enemy.painState.phase, 'knockdown');
  advancePainState(enemy.painState, PAIN_PHASES[0].duration + 0.1);
  assert.equal(enemy.painState.phase, 'pain');
  const tBefore = enemy.painState.t;

  const res = applyHitReaction(enemy, { dmg: 50, maxHp: 100, knock: 3.0 });
  assert.equal(enemy.painState.phase, 'pain');
  assert.equal(enemy.painState.t, tBefore);
  assert.equal(res.extended, 0.25);
  assert.equal(enemy.painState.extraPain, 0.25);
});

test('pain extension caps at 0.75s total and getup hits do not extend', () => {
  const enemy = { x: 0, z: 0, y: 0, painState: startPainState() };
  advancePainState(enemy.painState, PAIN_PHASES[0].duration + 0.05);
  assert.equal(enemy.painState.phase, 'pain');
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += extendPain(enemy.painState, 0.25);
  assert.ok(Math.abs(sum - PAIN_EXTEND_MAX) < 1e-9);
  assert.ok(Math.abs(enemy.painState.extraPain - PAIN_EXTEND_MAX) < 1e-9);

  // getup フェーズへ進めてから再ヒットしても延長されない
  advancePainState(enemy.painState, PAIN_PHASES[1].duration + PAIN_EXTEND_MAX + 0.05);
  assert.equal(enemy.painState.phase, 'getup');
  assert.equal(extendPain(enemy.painState, 0.25), 0);
});

test('knockdown immunity lasts 1.2s after getup and downgrades knockdown to heavy', () => {
  const enemy = { x: 0, z: 0, y: 0, painState: startPainState() };
  // 最後まで進めて起き上がり完了
  for (let i = 0; i < 180; i++) reactionClip(enemy, 1 / 60);
  assert.equal(enemy.painState, null);
  assert.ok(enemy.knockdownImmuneT > 0 && enemy.knockdownImmuneT <= KNOCKDOWN_IMMUNE_SEC);

  // 1.2s 以内のダウン級ヒットは heavy に格下げ
  const blocked = applyHitReaction(enemy, { dmg: 50, maxHp: 100, blast: true });
  assert.equal(blocked.kind, 'heavy');
  assert.equal(enemy.painState, null);
  assert.equal(enemy.hurtKind, HURT_CLIP.heavy);

  // 1.2s 経過後は再びダウンできる
  reactionClip(enemy, KNOCKDOWN_IMMUNE_SEC + 0.1);
  const ok = applyHitReaction(enemy, { dmg: 50, maxHp: 100, blast: true });
  assert.equal(ok.kind, 'knockdown');
  assert.ok(enemy.painState);
});

test('downedDamageMultiplier is 1.4 only during late knockdown and pain', () => {
  const enemy = { painState: null };
  assert.equal(downedDamageMultiplier(enemy), 1);
  enemy.painState = startPainState();
  // knockdown 前半は 1.0
  assert.equal(downedDamageMultiplier(enemy), 1);
  // knockdown 後半（>= 0.5）は 1.4
  advancePainState(enemy.painState, PAIN_PHASES[0].duration * 0.55);
  assert.equal(downedDamageMultiplier(enemy), DOWNED_DMG_MUL);
  // pain 中も 1.4
  advancePainState(enemy.painState, PAIN_PHASES[0].duration * 0.5);
  assert.equal(enemy.painState.phase, 'pain');
  assert.equal(downedDamageMultiplier(enemy), DOWNED_DMG_MUL);
  // getup 中は 1.0
  advancePainState(enemy.painState, PAIN_PHASES[1].duration + 0.05);
  assert.equal(enemy.painState.phase, 'getup');
  assert.equal(downedDamageMultiplier(enemy), 1);
});

test('consumeLandingDust fires once near 80% of knockdown', () => {
  const enemy = { painState: startPainState() };
  advancePainState(enemy.painState, PAIN_PHASES[0].duration * 0.4);
  assert.equal(consumeLandingDust(enemy), false);
  advancePainState(enemy.painState, PAIN_PHASES[0].duration * 0.45);
  assert.equal(consumeLandingDust(enemy), true);
  assert.equal(consumeLandingDust(enemy), false);
});

test('only decisive blows floor a standing target', () => {
  // 押し込みが足りない・体力バーに対して浅い一撃は、のけぞりで踏ん張る
  assert.equal(classifyHit({ dmg: 22, maxHp: 100, knock: 0.9 }), 'heavy');
  assert.equal(classifyHit({ dmg: 12, maxHp: 100, knock: 2.4 }), 'light');
  assert.equal(classifyHit({ dmg: 100, maxHp: 400, knock: 2.4 }), 'heavy');
  assert.equal(classifyHit({ dmg: 10, maxHp: 100, head: true, knock: 0.2 }), 'heavy');
  // フィニッシャー・爆風・十分な押し込み＋ダメージはダウン
  assert.equal(classifyHit({ dmg: 8, maxHp: 100, blast: true }), 'knockdown');
  assert.equal(classifyHit({ dmg: 8, maxHp: 100, finisher: true }), 'knockdown');
  assert.equal(classifyHit({ dmg: 60, maxHp: 100, knock: KNOCKDOWN_MIN_KNOCK }), 'knockdown');
  assert.equal(classifyHit({ dmg: 100 * KNOCKDOWN_DMG_SHARE, maxHp: 100, knock: 3 }), 'knockdown');
});

test('knockback dies off fast on the ground instead of sliding on ice', () => {
  const enemy = { kvx: 2.0, kvz: 0 };
  let travelled = 0;
  const dt = 1 / 60;
  for (let i = 0; i < 90; i++) {
    travelled += Math.hypot(enemy.kvx, enemy.kvz) * dt;
    stepKnockbackFriction(enemy, dt);
  }
  assert.equal(enemy.kvx, 0, '止まりきる');
  assert.equal(enemy.kvz, 0);
  // 2.0m/s から 1 秒以内に 30cm 未満しか滑らない＝その場で踏ん張る
  assert.ok(travelled < 0.3, `滑走距離 ${travelled}`);
  assert.ok(KNOCK_FRICTION_RATE >= 10);

  // 摩擦係数を弱めると遠くまで滑る（引数が効いている）
  const slow = { kvx: 2.0, kvz: 0 };
  let slowTravel = 0;
  for (let i = 0; i < 90; i++) {
    slowTravel += Math.hypot(slow.kvx, slow.kvz) * dt;
    stepKnockbackFriction(slow, dt, 2);
  }
  assert.ok(slowTravel > travelled * 3, `${slowTravel} vs ${travelled}`);

  // dt = 0 / NaN / 対象なしでも安全
  assert.equal(stepKnockbackFriction({ kvx: 1, kvz: 1 }, 0), 1);
  assert.equal(stepKnockbackFriction(null, 0.016), 1);
  const nanTarget = { kvx: 1, kvz: 0 };
  stepKnockbackFriction(nanTarget, Number.NaN);
  assert.ok(Number.isFinite(nanTarget.kvx));
});
