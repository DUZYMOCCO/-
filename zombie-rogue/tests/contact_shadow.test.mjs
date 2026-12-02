import test from 'node:test';
import assert from 'node:assert/strict';
import { computeContactShadowTransform } from '../js/render_profile.mjs';
import { PAIN_PHASES, startPainState, advancePainState } from '../js/hit_reaction.mjs';

test('standing enemy keeps compact contact shadow', () => {
  const tr = computeContactShadowTransform({ x: 4, y: 0, z: -2, scale: 1, yaw: 1.2, alive: true });
  assert.equal(tr.lie, 0);
  assert.ok(Math.abs(tr.width - 0.93) < 1e-6);
  assert.ok(Math.abs(tr.depth - 1.38) < 1e-6);
  assert.ok(Math.abs(tr.opacity - 0.55) < 1e-6);
  assert.equal(tr.yaw, 0.54);
  assert.equal(tr.x, 4);
  assert.equal(tr.z, -2);
});

test('painState stretches shadow along enemy yaw and shifts toward head', () => {
  const enemy = { x: 10, y: 3.75, z: 5, scale: 1, yaw: Math.PI / 2, alive: true, painState: startPainState(10, 5, 3.75) };

  // knockdown 中盤: lie ~ 0.5
  advancePainState(enemy.painState, PAIN_PHASES[0].duration * 0.5);
  const mid = computeContactShadowTransform(enemy);
  assert.ok(mid.lie > 0.4 && mid.lie < 0.6);
  assert.ok(mid.depth > 1.6 && mid.depth < 1.85);
  assert.equal(mid.yaw, Math.PI / 2);

  // pain 中: lie = 1, 0.95 x 2.05, opacity 0.70, 頭方向へ 0.45m オフセット
  advancePainState(enemy.painState, PAIN_PHASES[0].duration * 0.6);
  assert.equal(enemy.painState.phase, 'pain');
  const full = computeContactShadowTransform(enemy);
  assert.equal(full.lie, 1);
  assert.ok(Math.abs(full.width - 0.95) < 1e-6);
  assert.ok(Math.abs(full.depth - 2.05) < 1e-6);
  assert.ok(Math.abs(full.opacity - 0.70) < 1e-6);
  assert.equal(full.y, 3.75);
  assert.ok(Math.abs(full.x - (10 - 0.45)) < 1e-6);
  assert.ok(Math.abs(full.z - 5) < 1e-6);

  // getup 中盤: lie が減少
  advancePainState(enemy.painState, PAIN_PHASES[1].duration + PAIN_PHASES[2].duration * 0.5);
  assert.equal(enemy.painState.phase, 'getup');
  const rising = computeContactShadowTransform(enemy);
  assert.ok(rising.lie > 0.3 && rising.lie < 0.7);
});

test('dead enemy with deathAnim also stretches contact shadow', () => {
  const dead = { x: 0, y: 0, z: 0, scale: 1.2, yaw: 0, alive: false, deathAnim: { t: 0.6, dur: 0.5 } };
  const tr = computeContactShadowTransform(dead);
  assert.equal(tr.lie, 1);
  assert.ok(Math.abs(tr.depth - 2.05 * 1.2) < 1e-6);
  assert.ok(Math.abs(tr.z + 0.45 * 1.2) < 1e-6);
});
