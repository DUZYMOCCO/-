import test from 'node:test';
import assert from 'node:assert/strict';

import { computeJoystickVector } from '../js/input/virtual_joystick.mjs';

test('デッドゾーン内の微小な触れはゼロ出力になり暴発しない', () => {
  const zero = computeJoystickVector(0, 0, 50);
  assert.equal(zero.x, 0);
  assert.equal(zero.y, 0);
  assert.equal(zero.magnitude, 0);
  assert.equal(zero.sprint, false);

  const tiny = computeJoystickVector(3, -3, 50); // dist=4.24 < 6 (12%)
  assert.equal(tiny.x, 0);
  assert.equal(tiny.y, 0);
  assert.equal(tiny.magnitude, 0);
  assert.equal(tiny.sprint, false);
});

test('浅い倒しは連続歩行（sprint=false）、深い倒しは自動フリーラン（sprint=true）になる', () => {
  // 上方向へ 50% 倒し → 歩行
  const walk = computeJoystickVector(0, -25, 50);
  assert.equal(walk.x, 0);
  assert.ok(walk.y > 0.3 && walk.y < 0.7, `expected mid forward walk, got ${walk.y}`);
  assert.equal(walk.sprint, false);

  // 右上 45° へ最大倒し（リング外までドラッグ）→ 正規化＆自動ダッシュ
  const run = computeJoystickVector(80, -80, 50);
  assert.ok(Math.abs(run.magnitude - 1.0) < 1e-6);
  assert.ok(Math.abs(Math.hypot(run.x, run.y) - 1.0) < 1e-6);
  assert.ok(run.x > 0.7 && run.y > 0.7);
  assert.equal(run.sprint, true);
  assert.ok(Math.abs(Math.hypot(run.knobX, run.knobY) - 50) < 1e-6);
});
