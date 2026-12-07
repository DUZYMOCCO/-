import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { playerClip, playerRunPlaybackSpeed } from '../js/actor_scene.mjs';

test('player Run cadence tracks movement and caps the trial at 1.42x', () => {
  for (const amount of [.6, .72, .85, .93, 1]) {
    const speed = playerRunPlaybackSpeed(amount);
    assert.ok(speed >= .85 && speed <= 1.42);
    const slide = Math.abs(3.10 * speed - 4.7 * amount);
    assert.ok(slide <= Math.abs(3.10 * (.82 + amount * .38) - 4.7 * amount) + .01);
  }
  assert.equal(playerRunPlaybackSpeed(1), 1.42);
  assert.equal(playerClip('stand', false, null, .5), 'Walk');
  assert.equal(playerClip('stand', false, null, 1), 'Run');
});

test('the player update feeds the experimental cadence to the actor only in the Run branch', () => {
  const source = readFileSync(new URL('../js/actor_scene.mjs', import.meta.url), 'utf8');
  const update = source.slice(source.indexOf('  function updatePlayer('));
  assert.match(update, /const moveSpeed = finishing \? \.92 : clip === 'Run' \? playerRunPlaybackSpeed\(game\.moveAmt\)/);
  assert.match(update, /player\.update\(finishing && finish\.pairedPose \? 0 : dt,\s*\{\s*clip, progress, speed: moveSpeed, pitch, moving, stopPitch(?:, turnLean: turnVisLean)?,?\s*\}\)/);
});
