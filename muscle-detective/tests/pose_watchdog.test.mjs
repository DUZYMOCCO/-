// muscle-detective/tests/pose_watchdog.test.mjs
// 動的ランタイム体勢ゲート（ワールド空間 Pose Watchdog）の単体テスト。
// 正常姿勢の PASS に加え、意図的に仕込んだ合成破綻データが確実に FAIL することを確認する。

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createPoseWatchdog,
  evaluatePoseFrame,
  evaluateConvergence,
  computeTiltDegrees,
  uprightnessLimitFor,
  DEFAULT_WATCHDOG_THRESHOLDS,
} from '../js/combat/pose_watchdog.mjs';

const GROUND_Y = 0.16;

function sampleFrom(opts = {}) {
  const {
    frame = 1,
    state = 'Idle',
    tiltDeg = 5,
    pelvisHeightM = 0.95,
    headAboveM = 1.3,
    footClearanceM = 0.09,
    footLateralL = -0.12,
    footLateralR = 0.12,
    handSpanM = 0.5,
    yaw = 0,
    forwardOffsetDeg = 0,
    speed = state === 'Walk' ? 3.5 : (state === 'Sprint' ? 6.0 : 0),
    turnLean = 0,
    groundY = GROUND_Y,
  } = opts;

  const pelvis = [0, groundY + pelvisHeightM, 0];
  const tiltRad = (tiltDeg * Math.PI) / 180;
  const head = [
    pelvis[0] + Math.sin(tiltRad) * headAboveM,
    pelvis[1] + Math.cos(tiltRad) * headAboveM,
    pelvis[2],
  ];
  const handY = pelvis[1] + 0.25;
  const handL = pelvis[0] - handSpanM / 2;
  const handR = pelvis[0] + handSpanM / 2;
  const footY = groundY + footClearanceM;
  const fwdRad = yaw + (forwardOffsetDeg * Math.PI) / 180;

  return {
    frame,
    state,
    groundY,
    playerYaw: yaw,
    speed,
    onGround: true,
    turnLean,
    joints: {
      pelvis,
      head,
      chest: [pelvis[0], pelvis[1] + 0.35, pelvis[2]],
      hand_l: [handL, handY, 0],
      hand_r: [handR, handY, 0],
      foot_l: [pelvis[0] + footLateralL, footY, 0],
      foot_r: [pelvis[0] + footLateralR, footY, 0],
    },
    chestForward: { x: Math.sin(fwdRad), y: 0, z: Math.cos(fwdRad) },
    chestForwardX: { x: Math.cos(fwdRad), y: 0, z: -Math.sin(fwdRad) },
    handSpanM,
  };
}

test('正常な Idle / Walk / Sprint は全フレーム PASS し統計が取れる', () => {
  const wd = createPoseWatchdog();
  for (let i = 0; i < 10; i++) {
    assert.equal(wd.record(sampleFrom({ frame: i + 1, state: 'Idle', tiltDeg: 4 })).ok, true);
    assert.equal(wd.record(sampleFrom({ frame: i + 11, state: 'Walk', tiltDeg: 12 })).ok, true);
    assert.equal(wd.record(sampleFrom({ frame: i + 21, state: 'Sprint', tiltDeg: 20 })).ok, true);
  }
  const summary = wd.getSummary();
  assert.equal(summary.violations, 0);
  assert.equal(summary.frames, 30);
  assert.equal(summary.maxTiltByState.Idle, 4);
  assert.ok(summary.pelvisHeightMinM > 0.9 && summary.pelvisHeightMaxM < 1.0);
  assert.ok(Math.abs(summary.minFootClearanceM - 0.09) < 1e-6);
  assert.equal(wd.getViolations().length, 0);
});

test('体幹 35° 傾き（横移動中の前後倒れ）は uprightness 違反になる', () => {
  const wd = createPoseWatchdog();
  const res = wd.record(sampleFrom({ state: 'Walk', tiltDeg: 35 }));
  assert.equal(res.ok, false);
  const v = res.violations.find((x) => x.rule === 'uprightness' && x.detail.includes('Walk'));
  assert.ok(v, 'uprightness violation expected');
  assert.ok(v.measured > 30 && v.measured <= 35.5);
  assert.equal(v.limit, DEFAULT_WATCHDOG_THRESHOLDS.uprightnessDeg.Walk);
  // Idle では同じ 12° でも違反（10° 上限）
  const idle = wd.record(sampleFrom({ frame: 2, state: 'Idle', tiltDeg: 12 }));
  assert.equal(idle.ok, false);
  assert.equal(idle.violations[0].rule, 'uprightness');
});

test('寝たまま平行移動（低腰高・頭が骨盤のすぐ上）は state_pose_contract 違反になる', () => {
  const wd = createPoseWatchdog();
  const res = wd.record(sampleFrom({ state: 'Walk', tiltDeg: 85, pelvisHeightM: 0.25, headAboveM: 0.1 }));
  assert.equal(res.ok, false);
  const rules = res.violations.filter((x) => x.rule === 'state_pose_contract').map((x) => x.detail);
  assert.ok(rules.includes('pelvis_height_above_ground'));
  assert.ok(rules.includes('head_above_pelvis'));
});

test('10 フレームの蓄積沈み込みは state_pose_contract で検出される', () => {
  const wd = createPoseWatchdog();
  let failed = null;
  for (let i = 0; i < 10; i++) {
    const height = 0.95 - i * 0.05; // 0.95 -> 0.50
    const res = wd.record(sampleFrom({ frame: i + 1, state: 'Walk', pelvisHeightM: height }));
    if (!res.ok && !failed) failed = { i, res };
  }
  assert.ok(failed, 'sinking must eventually violate');
  assert.ok(failed.res.violations.some((x) => x.rule === 'state_pose_contract' && x.detail === 'pelvis_height_above_ground'));
  assert.ok(failed.i >= 3, `violation should appear after a few frames, got frame ${failed.i}`);
});

test('ステート境界 1 フレームの T ポーズ瞬間ワープを検出する', () => {
  const wd = createPoseWatchdog();
  const prev = sampleFrom({ frame: 1, state: 'Idle', handSpanM: 0.5 });
  assert.equal(wd.record(prev).ok, true);
  const spike = sampleFrom({ frame: 2, state: 'Walk', handSpanM: 1.6 });
  const res = wd.record(spike);
  assert.equal(res.ok, false);
  const v = res.violations.find((x) => x.rule === 'contact_and_transition_flash' && x.detail.startsWith('t_pose_flash'));
  assert.ok(v, 't_pose_flash expected');
  assert.ok(v.measured > DEFAULT_WATCHDOG_THRESHOLDS.transitionHandSpanJumpM);
  // 直後フレームで腕が戻れば再検出しない
  const back = sampleFrom({ frame: 3, state: 'Walk', handSpanM: 0.5 });
  assert.equal(wd.record(back).ok, true);
  // 状態が変わらない通常の腕振りは T ポーズ扱いしない
  const same = sampleFrom({ frame: 4, state: 'Walk', handSpanM: 1.6 });
  assert.equal(wd.record(same).ok, true);
});

test('収束ドリフト（+0.03m / +3°）は multi_cycle_convergence 違反になる', () => {
  const baselineSample = sampleFrom({ frame: 1, state: 'Idle', pelvisHeightM: 0.95, tiltDeg: 5 });
  const wd = createPoseWatchdog();
  wd.record(baselineSample);
  assert.ok(wd.setBaseline(baselineSample));
  const converged = sampleFrom({ frame: 2, state: 'Idle', pelvisHeightM: 0.96, tiltDeg: 5.8 });
  assert.equal(wd.checkConvergence(converged).ok, true);

  const drifted = sampleFrom({ frame: 3, state: 'Idle', pelvisHeightM: 0.98, tiltDeg: 8.0 });
  const res = wd.checkConvergence(drifted);
  assert.equal(res.ok, false);
  const details = res.violations.map((x) => x.detail);
  assert.ok(details.includes('pelvis_height_drift'));
  assert.ok(details.includes('trunk_tilt_drift'));

  // 純関数版も同じ判定
  const pure = evaluateConvergence(
    { pelvisHeightM: 0.95, tiltDeg: 5 },
    drifted,
  );
  assert.equal(pure.ok, false);
  assert.ok(Math.abs(pure.heightDriftM - 0.03) < 1e-6);
});

test('左右の足が体軸の同じ側へ反転し続けると heading_and_crossover 違反になる', () => {
  // 通常（foot_l = -0.12, foot_r = +0.12）は反対側で違反しない
  const wdOk = createPoseWatchdog();
  let falsePositive = false;
  for (let i = 0; i < 8; i++) {
    const res = wdOk.record(sampleFrom({ frame: i + 1, state: 'Walk', speed: 4.0 }));
    if (res.violations.some((x) => x.detail.includes('foot_crossover'))) falsePositive = true;
  }
  assert.equal(falsePositive, false);

  // 両足とも +X 側（体軸をまたがない）を継続 → 違反
  const wd = createPoseWatchdog();
  let detected = null;
  for (let i = 0; i < DEFAULT_WATCHDOG_THRESHOLDS.crossoverPersistFrames; i++) {
    const res = wd.record(sampleFrom({
      frame: i + 1,
      state: 'Walk',
      speed: 4.0,
      footLateralL: 0.06,
      footLateralR: 0.18,
    }));
    if (res.violations.some((x) => x.detail.includes('foot_crossover'))) detected = res;
  }
  assert.ok(detected, 'foot_crossover must be detected');
  assert.equal(detected.violations.find((x) => x.detail.includes('foot_crossover')).rule, 'heading_and_crossover');
});

test('胸の前方が player.yaw と 90° 乖離し続けると heading 違反になる', () => {
  const wd = createPoseWatchdog();
  let detected = null;
  for (let i = 0; i < DEFAULT_WATCHDOG_THRESHOLDS.headingPersistFrames; i++) {
    const res = wd.record(sampleFrom({ frame: i + 1, state: 'Walk', speed: 0, forwardOffsetDeg: 90 }));
    if (res.violations.some((x) => x.detail.includes('heading_mismatch'))) detected = res;
  }
  assert.ok(detected, 'heading_mismatch must be detected');
  assert.ok(detected.violations.find((x) => x.detail.includes('heading_mismatch')).measured > 85);
});

test('足の地面潜り込み（-0.12m）は contact_and_transition_flash 違反になる', () => {
  const wd = createPoseWatchdog();
  const res = wd.record(sampleFrom({ state: 'Walk', footClearanceM: -0.12 }));
  assert.equal(res.ok, false);
  const v = res.violations.find((x) => x.detail === 'foot_ground_penetration');
  assert.ok(v);
  assert.ok(v.measured < -DEFAULT_WATCHDOG_THRESHOLDS.groundPenetrationM);
  // 許容内（-0.03m）は通る
  const ok = wd.record(sampleFrom({ frame: 2, state: 'Walk', footClearanceM: -0.03 }));
  assert.equal(ok.ok, true);
});

test('通常プレイ状態（Action / Jump）は姿勢契約の対象外', () => {
  const wd = createPoseWatchdog();
  assert.equal(wd.record(sampleFrom({ state: 'Action', tiltDeg: 80, pelvisHeightM: 0.2 })).ok, true);
  assert.equal(wd.record(sampleFrom({ frame: 2, state: 'Jump', tiltDeg: 60, footClearanceM: -0.4 })).ok, true);
  assert.equal(wd.getSummary().violations, 0);
});

test('reset は統計と違反を消すがベースラインは保持する', () => {
  const wd = createPoseWatchdog();
  const base = sampleFrom({ frame: 1 });
  wd.record(base);
  wd.setBaseline(base);
  wd.record(sampleFrom({ frame: 2, state: 'Walk', tiltDeg: 40 }));
  assert.ok(wd.getViolations().length > 0);
  wd.reset();
  assert.equal(wd.getViolations().length, 0);
  assert.equal(wd.getSummary().frames, 0);
  assert.ok(wd.getBaseline());
  assert.equal(wd.checkConvergence(base).ok, true);
  wd.resetAll();
  assert.equal(wd.getBaseline(), null);
});

test('傾き計算と状態別上限のヘルパー', () => {
  assert.ok(Math.abs(computeTiltDegrees([0, 1, 0], [0, 2, 0]) - 0) < 1e-9);
  assert.ok(Math.abs(computeTiltDegrees([0, 1, 0], [1, 1, 0]) - 90) < 1e-9);
  assert.equal(uprightnessLimitFor('Idle'), 10);
  assert.equal(uprightnessLimitFor('Walk'), 18);
  assert.equal(uprightnessLimitFor('Sprint'), 28);
  assert.equal(uprightnessLimitFor('Action'), null);
  // 純関数の単発判定
  const res = evaluatePoseFrame(sampleFrom({ state: 'Sprint', tiltDeg: 27 }));
  assert.equal(res.ok, true);
});
