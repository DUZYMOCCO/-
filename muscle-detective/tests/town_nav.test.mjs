import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveTownCollisions,
  sampleWalkableHeight,
  stepFreeRoamCharacter,
} from '../js/scene/town_nav.mjs';
import { isInsideOffice } from '../js/scene/office_sunset.mjs';

test('探偵事務所の南口ドア（x=2.2, z=-6.0）を通ってシームレスに出入りできる', () => {
  const actor = { x: 2.2, y: 0.16, z: -4.5, vy: 0, yaw: 0, onGround: true, speed: 0, turnLean: 0 };
  // 北（画面奥、camYaw=0 で moveY=+1）へ歩き続けるとドアを抜けて事務所内へ入る
  for (let i = 0; i < 40; i++) {
    stepFreeRoamCharacter(actor, 0.05, { camYaw: 0, moveX: 0, moveY: 1 });
  }
  assert.equal(isInsideOffice(actor.x, actor.z, 0.05), true);
  assert.ok(actor.z < -6.5);
});

test('建物の壁（青果店や探偵事務所の壁）をすり抜けない', () => {
  // 青果店内部へめり込もうとしても押し戻される
  const pushed = resolveTownCollisions(-9.5, -9.5, 0.16);
  assert.ok(pushed.x <= -13.0 || pushed.x >= -6.2 || pushed.z <= -13.0 || pushed.z >= -6.0);

  // 探偵事務所の南壁のドア外（x=0.0, z=-6.0）は通れない
  const wallHit = resolveTownCollisions(0.0, -6.0, 0.16);
  assert.ok(Math.abs(wallHit.z - (-6.0)) >= 0.4);
});

test('2階テラス階段を上って 3.36m へ到達し、飛び降りると重力で地面へ着地する', () => {
  const hBottom = sampleWalkableHeight(7.6, -2.1, 0.16);
  const hMid = sampleWalkableHeight(7.6, -4.05, 1.8);
  const hTop = sampleWalkableHeight(7.6, -6.0, 3.2);
  assert.ok(hMid > hBottom + 1.0);
  assert.ok(hTop >= 3.2);

  // テラス上からファイトサークルへ飛び降り
  const jumper = { x: 5.5, y: 3.36, z: -4.0, vy: 0, yaw: 0, onGround: false, speed: 0, turnLean: 0 };
  for (let i = 0; i < 40; i++) {
    stepFreeRoamCharacter(jumper, 0.05, { camYaw: 0, moveX: 0, moveY: 0 });
  }
  assert.equal(jumper.onGround, true);
  assert.ok(Math.abs(jumper.y - 0.16) < 0.05);
});

test('ジャンプ入力で浮き上がり、着地できる', () => {
  const actor = { x: 2.2, y: 0.16, z: 2.0, vy: 0, yaw: 0, onGround: true, speed: 0, turnLean: 0 };
  stepFreeRoamCharacter(actor, 0.05, { camYaw: 0, jump: true });
  assert.equal(actor.onGround, false);
  assert.ok(actor.y > 0.25);
});

test('歩道（0.12〜0.16m）から車道（0.00m）の縁石段差を歩いて降りても onGround が途切れない', () => {
  const actor = { x: -2.1, y: 0.16, z: -2.0, vy: 0, yaw: 0, onGround: true, speed: 0, turnLean: 0 };
  // 南（手前、moveY=-1）へ歩いて縁石（z=-1.3付近）を車道側へ降りる
  for (let i = 0; i < 30; i++) {
    stepFreeRoamCharacter(actor, 1 / 30, { camYaw: 0, moveX: 0, moveY: -1 });
    assert.equal(actor.onGround, true, `curb step-down should stay grounded at step ${i}, y=${actor.y}`);
  }
  assert.ok(actor.z > -1.0, `should have walked onto road, got z=${actor.z}`);
  assert.ok(actor.y <= 0.05, `should have settled onto road height, got y=${actor.y}`);
});
