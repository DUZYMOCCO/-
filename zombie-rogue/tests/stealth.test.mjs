import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STEALTH_CFG,
  canSeePlayer,
  alertNoise,
  stepStealth,
  findStealthTarget,
  tryStealthKill,
} from '../js/stealth.mjs';

test('vision cone detects standing player in front but misses behind or outside sneak range', () => {
  // yaw = 0 -> facing -z
  const z = { x: 0, z: 0, yaw: 0, alive: true };
  assert.equal(canSeePlayer(z, { x: 0, z: -10, sneaking: false }), true);
  assert.equal(canSeePlayer(z, { x: 0, z: -10, sneaking: true }), false); // > 7m while sneaking
  assert.equal(canSeePlayer(z, { x: 0, z: -5, sneaking: true }), true);
  assert.equal(canSeePlayer(z, { x: 0, z: 6, sneaking: false }), false); // behind > senseDist
  assert.equal(canSeePlayer(z, { x: 0, z: 2.5, sneaking: false }), true); // running close behind
  assert.equal(canSeePlayer(z, { x: 0, z: 2.5, sneaking: true }), false); // sneaking behind stays hidden
  // Blocked by wall
  assert.equal(canSeePlayer(z, { x: 0, z: -5, sneaking: false }, () => false), false);
});

test('stepStealth keeps unaware zombies wandering and alerts them on sight or noise', () => {
  const z1 = { x: 0, z: 0, yaw: 0, alive: true, alerted: false, aware: 0, smokeT: 0 };
  const z2 = { x: 20, z: 0, yaw: 0, alive: true, alerted: false, aware: 0, smokeT: 0 };

  const s1 = stepStealth([z1, z2], { x: 0, z: 10, sneaking: true }, 0.5);
  assert.equal(s1.alerted, 0);
  assert.equal(s1.unaware, 2);
  assert.ok(z1.smokeT > 0);

  // Move into z1's frontal vision
  const s2 = stepStealth([z1, z2], { x: 0, z: -6, sneaking: false }, 0.5);
  assert.equal(z1.alerted, true);
  assert.equal(s2.newlyAlerted.length, 1);
  assert.equal(z2.alerted, false);

  // Noise alerts z2 within radius
  const n = alertNoise([z1, z2], { x: 10, z: 0 }, 15);
  assert.equal(n, 1);
  assert.equal(z2.alerted, true);

  // Moving far away out of sight eventually drops alert
  stepStealth([z1], { x: 0, z: 40, sneaking: true }, STEALTH_CFG.loseDelay + 0.5);
  assert.equal(z1.alerted, false);
});

test('stealth kill targets unaware zombie from behind and skips alerted ones', () => {
  const unawareZ = { x: 0, z: 0, yaw: 0, alive: true, alerted: false };
  const alertedZ = { x: 0, z: 1, yaw: 0, alive: true, alerted: true };

  // Behind unawareZ (+z side when yaw=0 faces -z)
  const target = findStealthTarget([alertedZ, unawareZ], { x: 0, z: 2.0, sneaking: true });
  assert.equal(target, unawareZ);

  const kill = tryStealthKill([alertedZ, unawareZ], { x: 0, z: 2.0, sneaking: true });
  assert.ok(kill);
  assert.equal(kill.target, unawareZ);
  assert.equal(kill.quiet, true);
  assert.ok(kill.damage >= 999);

  // Cannot stealth-kill when all nearby enemies are alerted
  assert.equal(tryStealthKill([alertedZ], { x: 0, z: 1.5, sneaking: true }), null);
});
