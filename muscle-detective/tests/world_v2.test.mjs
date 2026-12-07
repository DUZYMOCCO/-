import test from 'node:test';
import assert from 'node:assert/strict';

import { WORLD_V2_TIME_PRESETS, evaluateClockWeights } from '../js/world_v2/palette.mjs';
import { HORIZON_PARALLAX_LAYERS, HORIZON_TEX_W, HORIZON_TEX_H, bakeCityLayerPixels } from '../js/world_v2/horizon_parallax.mjs';
import { IPHONE_GUARDRAILS } from '../js/world_v2/render_profile.mjs';
import { OFFICE_CFG, isInsideOffice, getOfficeDoorPos } from '../js/scene/office_sunset.mjs';
import { DISTRICT_ZONES, queryGroundSurface } from '../js/scene/town_district.mjs';

test('iPhone 厳守ガードレール定数が仕様通り固定されている', () => {
  assert.equal(IPHONE_GUARDRAILS.SHADOW_MAP_SIZE, 512);
  assert.equal(IPHONE_GUARDRAILS.SHADOW_CAMERA_EXTENT, 28);
  assert.equal(IPHONE_GUARDRAILS.SHADOW_MAP_FIXED_ON, true);
  assert.equal(IPHONE_GUARDRAILS.MAX_PAIN_BODIES, 6);
  assert.ok(IPHONE_GUARDRAILS.MAX_GRAPPLE_SCALE <= 1.05);
  assert.equal(IPHONE_GUARDRAILS.CAMERA_FAR, 160);
});

test('360° 3層パララックス都市遠景の DataTexture サイズとカメラ収容が仕様通り', () => {
  assert.equal(HORIZON_PARALLAX_LAYERS.length, 3);
  assert.equal(HORIZON_TEX_W, 512);
  assert.equal(HORIZON_TEX_H, 64);
  for (const layer of HORIZON_PARALLAX_LAYERS) {
    assert.ok(layer.radius < IPHONE_GUARDRAILS.CAMERA_FAR, `${layer.id} radius must be < camera.far`);
    const pixels = bakeCityLayerPixels(layer.layerIndex);
    assert.equal(pixels.length, 512 * 64 * 4);
    let opaqueCount = 0;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] > 128) opaqueCount++;
    }
    assert.ok(opaqueCount > 500, `${layer.id} should contain baked city silhouette`);
  }
});

test('時間帯プリセットとクロック補間が安全に動作する', () => {
  assert.ok(WORLD_V2_TIME_PRESETS.morning);
  assert.ok(WORLD_V2_TIME_PRESETS.afternoon);
  assert.ok(WORLD_V2_TIME_PRESETS.evening);
  const w = evaluateClockWeights({ hour: 17.2, sunset: 0.85, night: 0.0 });
  assert.ok(w.eveningW >= 0.85);
  assert.equal(w.night, 0);
});

test('タンク探偵事務所の室内判定と商店街ドア接続が整合している', () => {
  assert.equal(isInsideOffice(OFFICE_CFG.x, OFFICE_CFG.z), true);
  assert.equal(isInsideOffice(2.2, -2.5), false); // ファイトサークルは屋外
  const door = getOfficeDoorPos();
  assert.equal(door.x, 2.2);
  assert.equal(door.z, -6.0); // 店壁 z=-6.0 にぴったり接続
  assert.ok(OFFICE_CFG.drawCallBudget <= 12);
});

test('パンプアップ・シティ第1街区の床硬度ゾーニング（hard / soft）が正しく判定される', () => {
  assert.ok(DISTRICT_ZONES.length >= 7);
  // 店先ファイトサークル = hard
  const fc = queryGroundSurface(2.2, -3.0);
  assert.equal(fc.id, 'fight_circle');
  assert.equal(fc.hardness, 'hard');
  // 敷鉄板 = hard
  const steel = queryGroundSurface(2.3, 2.0);
  assert.equal(steel.id, 'steel_plate');
  assert.equal(steel.hardness, 'hard');
  // 東公園の芝 = soft
  const lawn = queryGroundSurface(18.0, -5.0);
  assert.equal(lawn.id, 'park_lawn');
  assert.equal(lawn.hardness, 'soft');
  // 段ボール＆パレット = soft
  const box = queryGroundSurface(-3.5, -4.8);
  assert.equal(box.id, 'cardboard_pile');
  assert.equal(box.hardness, 'soft');
});
