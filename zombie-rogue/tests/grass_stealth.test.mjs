import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STEALTH_CFG,
  canSeePlayer,
  effectiveVisionLength,
  isConcealedInTallGrass,
} from '../js/stealth.mjs';

// yaw = 0 は -z 方向を向く。正面前方 = (0, -d)、真横 = (d, 0)
const z = { x: 0, z: 0, yaw: 0, alive: true };
const front = (d, o = {}) => ({ x: 0, z: -d, ...o });
const side = (d, o = {}) => ({ x: d, z: 0, ...o });
const approx = (actual, expected, label) => {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} != ${expected}`);
};

test('STEALTH_CFG: 草むら設定値が仕様どおりで既存値は維持される', () => {
  assert.equal(STEALTH_CFG.tallGrassVisionMul, 0.28);
  assert.equal(STEALTH_CFG.tallGrassStandVisionMul, 0.78);
  assert.equal(STEALTH_CFG.senseDistTallGrassSneak, 0.55);
  assert.equal(STEALTH_CFG.senseDistTallGrassProne, 0.35);
  assert.equal(STEALTH_CFG.senseDistTallGrassDark, 0.25);
  // 既存値の維持（草むら未指定時は従来挙動）
  assert.equal(STEALTH_CFG.visionDistNormal, 15);
  assert.equal(STEALTH_CFG.visionDistSneak, 7);
  assert.equal(STEALTH_CFG.visionDistProne, 4.2);
  assert.equal(STEALTH_CFG.senseDistSneak, 1.25);
  assert.equal(STEALTH_CFG.senseDistProne, 0.85);
  assert.equal(STEALTH_CFG.senseDistDarkSneak, 0.35);
  assert.equal(STEALTH_CFG.senseDistDarkProne, 0.25);
});

test('canSeePlayer: 昼間は草むら外正面4mしゃがみが見え、草むら内正面4m・2.5mしゃがみは隠れ切れる', () => {
  // 草むら外（inTallGrass 未指定＝従来挙動）
  assert.equal(canSeePlayer(z, front(4, { sneaking: true })), true);
  // 草むら内しゃがみ：視認距離 7 * 0.28 = 1.96m の外側なので見えない
  assert.equal(canSeePlayer(z, front(4, { sneaking: true, inTallGrass: true })), false);
  assert.equal(canSeePlayer(z, front(2.5, { sneaking: true, inTallGrass: true })), false);
  // inTallGrass: false 明示も未指定と同一
  assert.equal(canSeePlayer(z, front(4, { sneaking: true, inTallGrass: false })), true);
  // 視認距離内（1.96m）でも目線コーン下端の死角に入る近距離は見えない
  assert.equal(canSeePlayer(z, front(1.5, { sneaking: true, inTallGrass: true })), false);
  // コーン内に入る 1.8m では草むら内でも発見される（無敵ではない）
  assert.equal(canSeePlayer(z, front(1.8, { sneaking: true, inTallGrass: true })), true);
});

test('canSeePlayer: 昼間・草むら内で立ち上がると正面5mで発見される', () => {
  assert.equal(canSeePlayer(z, front(5, { sneaking: false, inTallGrass: true })), true);
  // 立ち姿の遮蔽は 15 * 0.78 = 11.7m まで。13m では草むら外（15m）なら見えるが草むら内では見えない
  assert.equal(canSeePlayer(z, front(13, { sneaking: false })), true);
  assert.equal(canSeePlayer(z, front(13, { sneaking: false, inTallGrass: true })), false);
});

test('canSeePlayer: 草むら内しゃがみでもライトONにすると発見される', () => {
  assert.equal(canSeePlayer(z, front(4, { sneaking: true, inTallGrass: true, lightOn: true })), true);
  // 夜でもライトONなら草むらボーナスは消える
  assert.equal(
    canSeePlayer(z, front(4, { sneaking: true, inTallGrass: true, night: 1, lightOn: true })),
    true,
  );
  // 対照：同条件でライトOFFなら見えない
  assert.equal(canSeePlayer(z, front(4, { sneaking: true, inTallGrass: true, lightOn: false })), false);
});

test('canSeePlayer: 草むら内しゃがみでも真横の接触距離なら察知される', () => {
  // 昼：極近接察知 0.55m 以内は真横でも察知される
  assert.equal(canSeePlayer(z, side(0.4, { sneaking: true, inTallGrass: true })), true);
  // 夜：暗闇補間で察知距離 0.25m 以内の 0.2m は察知される
  assert.equal(
    canSeePlayer(z, side(0.2, { sneaking: true, inTallGrass: true, night: 1, lightOn: false })),
    true,
  );
  // 昼の 0.6m は草むら外（察知 1.25m）なら真横でも察知されるが、草むら内（0.55m）では察知されない
  assert.equal(canSeePlayer(z, side(0.6, { sneaking: true })), true);
  assert.equal(canSeePlayer(z, side(0.6, { sneaking: true, inTallGrass: true })), false);
});

test('canSeePlayer: 暗闇＋草むらしゃがみなら 0.4m でも隠れ切れる', () => {
  const darkGrassSneak = { sneaking: true, inTallGrass: true, night: 1, lightOn: false };
  assert.equal(canSeePlayer(z, front(0.4, darkGrassSneak)), false);
  assert.equal(canSeePlayer(z, side(0.4, darkGrassSneak)), false);
});

test('canSeePlayer: 草むら内伏せの極近接察知は昼 0.35m・暗闇 0.25m まで縮む', () => {
  // 昼・伏せ・草むら内：0.3m は真横でも察知、0.4m は察知されない
  assert.equal(canSeePlayer(z, side(0.3, { prone: true, inTallGrass: true })), true);
  assert.equal(canSeePlayer(z, side(0.4, { prone: true, inTallGrass: true })), false);
  // 草むら外の伏せなら 0.4m でも察知される（察知距離 0.85m）
  assert.equal(canSeePlayer(z, side(0.4, { prone: true })), true);
  // 暗闇・伏せ・草むら内：察知距離は 0.25m へ補間される
  assert.equal(
    canSeePlayer(z, side(0.2, { prone: true, inTallGrass: true, night: 1, lightOn: false })),
    true,
  );
  assert.equal(
    canSeePlayer(z, side(0.3, { prone: true, inTallGrass: true, night: 1, lightOn: false })),
    false,
  );
});

test('canSeePlayer: 草むら内でも立ち姿の極近接察知距離は通常どおり（3.4m）', () => {
  // 立ち姿には察知距離の短縮ボーナスは無い（視認倍率 0.78 のみ）
  assert.equal(canSeePlayer(z, side(2, { sneaking: false, inTallGrass: true })), true);
});

test('effectiveVisionLength: inTallGrass と lightOn / sneaking / prone / night に連動する', () => {
  const zm = { visionMul: 1 };
  // 草むら未指定・明示 false は従来値と同一
  assert.equal(effectiveVisionLength(zm, { sneaking: true }), STEALTH_CFG.visionDistSneak);
  assert.equal(effectiveVisionLength(zm, { sneaking: true, inTallGrass: false }), STEALTH_CFG.visionDistSneak);

  // 昼・ライトOFF・草むら内
  approx(effectiveVisionLength(zm, { sneaking: true, inTallGrass: true }), 7 * 0.28, '昼しゃがみ草むら');
  approx(effectiveVisionLength(zm, { prone: true, inTallGrass: true }), 4.2 * 0.28, '昼伏せ草むら');
  approx(effectiveVisionLength(zm, { sneaking: false, inTallGrass: true }), 15 * 0.78, '昼立ち草むら');

  // ライトONでは草むら倍率が一切掛からない
  assert.equal(effectiveVisionLength(zm, { sneaking: true, inTallGrass: true, lightOn: true }), 7);
  assert.equal(effectiveVisionLength(zm, { prone: true, inTallGrass: true, lightOn: true }), 4.2);
  assert.equal(effectiveVisionLength(zm, { sneaking: false, inTallGrass: true, lightOn: true }), 15);

  // 暗闇（night=1, ライトOFF）：既存の暗闇縮小 × 草むら倍率
  approx(
    effectiveVisionLength(zm, { sneaking: true, inTallGrass: true, night: 1, lightOn: false }),
    7 * 0.45 * 0.28,
    '暗闇しゃがみ草むら',
  );
  approx(
    effectiveVisionLength(zm, { prone: true, inTallGrass: true, night: 1, lightOn: false }),
    4.2 * 0.45 * 0.28,
    '暗闇伏せ草むら',
  );
  // 立ち姿には暗闇の姿勢縮小が掛からないため草むら倍率のみ
  approx(
    effectiveVisionLength(zm, { sneaking: false, inTallGrass: true, night: 1, lightOn: false }),
    15 * 0.78,
    '暗闇立ち草むら',
  );

  // visionMul / stealthMul とも従来どおり掛け算される
  approx(effectiveVisionLength({ visionMul: 2 }, { sneaking: true, inTallGrass: true }), 7 * 2 * 0.28, 'visionMul2');
  approx(
    effectiveVisionLength(zm, { sneaking: true, inTallGrass: true, stealthMul: 0.5 }),
    7 * 0.28 * 0.5,
    'stealthMul0.5',
  );
});

test('isConcealedInTallGrass: 草むら＋しゃがみ／伏せ＋ライトOFFのみ true', () => {
  assert.equal(isConcealedInTallGrass({ inTallGrass: true, sneaking: true, lightOn: false }), true);
  assert.equal(isConcealedInTallGrass({ inTallGrass: true, sneaking: true }), true);
  assert.equal(isConcealedInTallGrass({ inTallGrass: true, prone: true, lightOn: false }), true);
  assert.equal(isConcealedInTallGrass({ inTallGrass: true, prone: true }), true);

  // 立ち姿は頭・肩が出るため隠れ切れではない
  assert.equal(isConcealedInTallGrass({ inTallGrass: true, sneaking: false, prone: false }), false);
  assert.equal(isConcealedInTallGrass({ inTallGrass: true }), false);

  // ライトONでは隠れ切れない
  assert.equal(isConcealedInTallGrass({ inTallGrass: true, sneaking: true, lightOn: true }), false);
  assert.equal(isConcealedInTallGrass({ inTallGrass: true, prone: true, lightOn: true }), false);

  // 草むら外・未指定
  assert.equal(isConcealedInTallGrass({ sneaking: true }), false);
  assert.equal(isConcealedInTallGrass({ inTallGrass: false, sneaking: true }), false);
  assert.equal(isConcealedInTallGrass({}), false);
  assert.equal(isConcealedInTallGrass(), false);
  assert.equal(isConcealedInTallGrass(null), false);
});
