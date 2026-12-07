import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WRESTLE_GUARDRAILS,
  WRESTLE_MOVES,
  PAIN_TEMPLATE_CLIPS,
  selectDownSubmission,
  isValidGrappleTargetScale,
  createGrappleState,
  beginGrapple,
  stepGrapple,
  registerPainLingerBody,
} from '../js/combat/wrestle_moves.mjs';
import { CINEMA_ANGLES, CINEMA_CAMERA_MIN_HEIGHT, computeCinemaCameraPose } from '../js/combat/cinema_camera.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = path.resolve(__dirname, '../assets/models/wrestler_m25_manifest.json');
const GLB_PATH = path.resolve(__dirname, '../assets/models/wrestler_m25.glb');

test('wrestler_m25.glb が存在し、25骨中量リグ・53クリップ・バウンド誤差 0.000m である', () => {
  assert.ok(fs.existsSync(GLB_PATH), 'wrestler_m25.glb must exist');
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  assert.equal(manifest.joints.length, 25);
  assert.equal(manifest.fps, 30);
  assert.equal(manifest.totalClips, 53);
  assert.equal(manifest.pairedMoveCount, 19);
  assert.equal(manifest.painClipCount, 15);
  assert.equal(manifest.maxBounceDriftMeters, 0);
  // 鎖骨・多段背骨・手首・足先が温存され、指ボーンが 0 であること
  for (const required of ['clavicle_l', 'clavicle_r', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'hand_l', 'hand_r', 'ball_l', 'ball_r']) {
    assert.ok(manifest.joints.includes(required), `missing required bone: ${required}`);
  }
  for (const j of manifest.joints) {
    assert.ok(!/(thumb|index|middle|ring|pinky)/i.test(j), `finger bone leaked: ${j}`);
  }
});

test('ダウン4ポジション自動判定が仕様（仰向け/うつ伏せ × 頭側/足側）通りに分岐する', () => {
  // 仰向け × 頭側 → スリーパーホールド
  assert.equal(selectDownSubmission({ x: 0, y: 1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: 1 }), 'DownSleeperHold');
  // 仰向け × 足側 → アキレス腱固め
  assert.equal(selectDownSubmission({ x: 0, y: 1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }), 'DownAchillesLock');
  // うつ伏せ × 頭側 → キャメルクラッチ
  assert.equal(selectDownSubmission({ x: 0, y: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: 1 }), 'DownCamelClutch');
  // うつ伏せ × 足側 → 逆エビ固め
  assert.equal(selectDownSubmission({ x: 0, y: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }), 'DownBostonCrab');
});

test('ペア技の等身大スケール制限・playerFreeAt即解放・12秒余韻・6体キャップが守られる', () => {
  assert.equal(isValidGrappleTargetScale(1.0), true);
  assert.equal(isValidGrappleTargetScale(1.05), true);
  assert.equal(isValidGrappleTargetScale(1.4), false); // brute系巨大敵はペア投げ禁止

  const st = createGrappleState();
  assert.equal(beginGrapple(st, 'PowerbombRelease', { x: 2.2, y: 0.16, z: -2.8 }, 0, 1.0), true);
  assert.equal(st.playerFree, false);

  // playerFreeAt 到達で即解放
  let freed = false;
  for (let i = 0; i < 80; i++) {
    const ev = stepGrapple(st, 0.05, () => 0.5);
    if (ev.playerJustFreed) freed = true;
  }
  assert.equal(freed, true);
  assert.equal(st.playerFree, true);

  // 6体キャップ検証
  for (let i = 0; i < 10; i++) {
    registerPainLingerBody(st, { id: `b${i}`, ttl: 12 });
  }
  assert.equal(st.lingerBodies.length, WRESTLE_GUARDRAILS.MAX_PAIN_BODIES);
});

test('俯瞰シネマカメラは全6アングルで height >= 1.45m を維持し、playerFree で即通常カメラへ復帰する', () => {
  for (const [key, spec] of Object.entries(CINEMA_ANGLES)) {
    assert.ok(spec.height >= CINEMA_CAMERA_MIN_HEIGHT, `${key} height must be >= ${CINEMA_CAMERA_MIN_HEIGHT}`);
  }
  const st = createGrappleState();
  beginGrapple(st, 'GermanSuplex', { x: 2.2, y: 0.16, z: -2.8 }, 0, 1.0);
  const pose = computeCinemaCameraPose(st);
  assert.ok(pose !== null);
  assert.ok(pose.pos.y >= 0.16 + CINEMA_CAMERA_MIN_HEIGHT);

  // playerFree 到達で即 null（通常カメラ復帰）
  st.playerFree = true;
  assert.equal(computeCinemaCameraPose(st), null);
});

test('全19ペア技と痛がり6種がカタログ定義済み', () => {
  assert.equal(WRESTLE_MOVES.length, 19);
  assert.equal(PAIN_TEMPLATE_CLIPS.length, 6);
});
