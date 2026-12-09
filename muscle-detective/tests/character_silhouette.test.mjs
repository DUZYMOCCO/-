import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTOR_BODY_PROFILES,
  getBodyProfile,
  computeEffectiveActorScale,
  chestFrontZAt,
  hairMaskAtHeadLocal,
  isShortSleeveDistance,
  computeFootContactShadowTransform,
} from '../js/actors/character_silhouette.mjs';

test('character_silhouette: 3体格プロファイル（tank / bobby / heavy）が差別化されペア技中は等身大 1.0 に戻る', () => {
  const tank = getBodyProfile('tank');
  const bobby = getBodyProfile('bobby');
  const heavy = getBodyProfile('heavy');
  assert.equal(Object.keys(ACTOR_BODY_PROFILES).length, 3);
  assert.equal(tank.scaleY, 1.0);
  assert.ok(bobby.scaleY < tank.scaleY && bobby.scaleX < tank.scaleX);
  assert.ok(heavy.scaleY > tank.scaleY && heavy.scaleX > tank.scaleX);

  const normalHeavy = computeEffectiveActorScale(heavy, false);
  assert.equal(normalHeavy.x, heavy.scaleX);
  const grappleHeavy = computeEffectiveActorScale(heavy, true);
  assert.deepEqual(grappleHeavy, { x: 1, y: 1, z: 1 });
});

test('character_silhouette: 胸板実測表面プロファイルが喉元〜みぞおちで連続かつ妥当範囲', () => {
  const zPeak = chestFrontZAt(0.05);
  const zThroat = chestFrontZAt(0.18);
  assert.ok(zPeak > 0.12 && zPeak < 0.13);
  assert.ok(zThroat < zPeak && zThroat > 0.07);
});

test('character_silhouette: 短髪マスクは顔前面を地肌のまま保ち頭頂・後頭部を髪とする', () => {
  assert.ok(hairMaskAtHeadLocal(0, 0.20, 0.02) > 0.9, '頭頂は髪');
  assert.ok(hairMaskAtHeadLocal(0, 0.10, -0.07) > 0.9, '後頭部は髪');
  assert.ok(hairMaskAtHeadLocal(0, 0.06, 0.11) < 0.05, '鼻・頬は地肌');
});

test('character_silhouette: 白シャツ半袖は肩から 13.5cm 以内、接地影は空中浮上で縮小する', () => {
  assert.equal(isShortSleeveDistance(0.05), true);
  assert.equal(isShortSleeveDistance(0.13), true);
  assert.equal(isShortSleeveDistance(0.20), false);

  const grounded = computeFootContactShadowTransform({ x: 1, y: 0.25, z: -2 }, 0.16, 0.5);
  assert.equal(grounded.visible, true);
  assert.ok(grounded.scaleX > 0.14);
  const airborne = computeFootContactShadowTransform({ x: 1, y: 1.2, z: -2 }, 0.16, 0.5);
  assert.equal(airborne.visible, false);
});
