import assert from 'node:assert/strict';
import test from 'node:test';
import { stopPosturePitch } from '../js/actor_scene.mjs';

const CEILING = .10;

test('a normal slowdown raises a small positive pitch from zero', () => {
  const pitch = stopPosturePitch(0, .8, .6, 1 / 60, true);
  assert.ok(pitch > 0, `expected > 0, got ${pitch}`);
  assert.ok(pitch <= CEILING);
});

test('any amount of braking stays under the .10 rad ceiling', () => {
  for (const previous of [.2, .5, .8, 1]) {
    for (const decel of [.05, .2, .5, 1]) {
      let pitch = 0;
      for (let i = 0; i < 120; i++) {
        const move = Math.max(0, previous - decel * (i + 1) / 120);
        pitch = stopPosturePitch(pitch, previous - decel * i / 120, move, 1 / 120, true);
        assert.ok(pitch >= 0 && pitch <= CEILING + 1e-9, `frame ${i}: ${pitch}`);
      }
    }
  }
});

test('re-accelerating drops the correction immediately', () => {
  assert.equal(stopPosturePitch(.05, .5, .8, 1 / 60, true), 0);
  assert.equal(stopPosturePitch(.05, .5, .5005, 1 / 60, true), 0);
});

test('disabled or invalid dt yields zero', () => {
  assert.equal(stopPosturePitch(.05, .8, .6, 1 / 60, false), 0);
  assert.equal(stopPosturePitch(0, .8, .6, 0, true), 0);
  assert.equal(stopPosturePitch(0, .8, .6, -1 / 60, true), 0);
  assert.equal(stopPosturePitch(0, .8, .6, NaN, true), 0);
});

test('after stopping the pitch returns toward zero with roughly a 100ms tail', () => {
  let pitch = 0;
  for (let i = 0; i < 30; i++) pitch = stopPosturePitch(pitch, .8, .4, 1 / 60, true);
  assert.ok(pitch > .01);
  const start = pitch;
  pitch = stopPosturePitch(pitch, 0, 0, 1 / 60, true);
  assert.ok(pitch < start, 'should decay once braking stops');
  assert.ok(pitch > start * .5, '100ms tail should not snap to zero in one frame');
  for (let i = 0; i < 120; i++) pitch = stopPosturePitch(pitch, 0, 0, 1 / 60, true);
  assert.ok(pitch < 1e-4, `should settle near zero, got ${pitch}`);
});

test('one anomalous frame cannot spike the pose', () => {
  const spike = stopPosturePitch(0, 1, 0, 1 / 1000, true);
  assert.ok(spike <= CEILING);
  const fromHigh = stopPosturePitch(.09, 1, 0, 1 / 1000, true);
  assert.ok(fromHigh <= CEILING);
  const hugeDt = stopPosturePitch(0, 1, 0, 10, true);
  assert.ok(hugeDt <= CEILING);
});
