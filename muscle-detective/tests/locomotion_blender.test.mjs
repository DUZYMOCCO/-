import test from 'node:test';
import assert from 'node:assert/strict';

import {
  springDamperScalar,
  selectLocomotionState,
  shouldTriggerJumpLand,
} from '../js/combat/locomotion_blender.mjs';

test('Daniel Holden 式臨界減衰スプリングがオーバーシュートせず目標値へ滑らかに収束する', () => {
  let x = 1.0;
  let v = 0.0;
  for (let i = 0; i < 60; i++) {
    const next = springDamperScalar(x, v, 0.0, 0.08, 1 / 60);
    assert.ok(next.x >= -1e-4, `critically damped spring should not overshoot: ${next.x}`);
    x = next.x;
    v = next.v;
  }
  assert.ok(x < 0.01, `spring should converge near 0, got ${x}`);
});

test('速度・接地・垂直速度から適切なロコモーションクリップが選ばれる', () => {
  assert.equal(selectLocomotionState({ speed: 0, onGround: true }), 'Loco_Idle');
  assert.equal(selectLocomotionState({ speed: 3.5, onGround: true }), 'Loco_Walk');
  assert.equal(selectLocomotionState({ speed: 6.2, onGround: true }), 'Loco_Sprint');
  assert.equal(selectLocomotionState({ speed: 2.0, onGround: false, vy: 4.5 }), 'Loco_JumpStart');
  assert.equal(selectLocomotionState({ speed: 2.0, onGround: false, vy: -1.5 }), 'Loco_JumpLoop');
  assert.equal(selectLocomotionState({ speed: 1.0, onGround: true, landTimer: 0.15 }), 'Loco_JumpLand');
});

test('微小な段差の浮きでは着地モーションを発火せず、本物のジャンプ・高所落下のみ発火する', () => {
  assert.equal(shouldTriggerJumpLand(0.05, 1.0), false);
  assert.equal(shouldTriggerJumpLand(0.12, 2.1), false);
  assert.equal(shouldTriggerJumpLand(0.25, 2.0), true);
  assert.equal(shouldTriggerJumpLand(0.10, 4.5), true);
});
