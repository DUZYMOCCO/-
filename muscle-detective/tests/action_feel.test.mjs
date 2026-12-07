import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STRIKE_COMBO,
  createStrikeComboState,
  triggerStrikeCombo,
  stepStrikeCombo,
  createActionFeelState,
  triggerHitStop,
  getEffectiveDt,
  triggerCameraImpulse,
  updateCameraShake,
  computeDynamicFov,
  computeTurnWeightShift,
  HIT_STOP_DEFAULT_SECONDS,
  HIT_STOP_TIME_SCALE,
  DASH_FOV_BOOST_MAX,
} from '../js/combat/action_feel.mjs';

// 60fps 相当で n フレーム進め、イベントを集める
function simulate(state, frames, dt = 1 / 60) {
  const events = [];
  for (let i = 0; i < frames; i++) events.push(stepStrikeCombo(state, dt));
  return events;
}

test('Jab の受付窓内入力で Cross へ繋がり、Cross 終了で justFinished が一度だけ出る', () => {
  const st = createStrikeComboState();
  assert.equal(st.active, false);

  // 1段目 Jab 発火
  const r1 = triggerStrikeCombo(st);
  assert.equal(r1.accepted, true);
  assert.equal(r1.stage, 1);
  assert.equal(st.clip, STRIKE_COMBO.JAB.clip);
  assert.equal(st.clip, 'Loco_PunchJab');

  // 受付窓が開くまで進める（0.10s < elapsed）
  let events = simulate(st, 8);
  assert.equal(st.active, true);
  assert.equal(st.stage, 1);
  assert.equal(events.some((e) => e.hitWindowTriggered), true, 'Jab hit must fire');
  assert.equal(st.comboWindowOpen, true);

  // 窓内で 2 段目入力 → バッファされる
  const r2 = triggerStrikeCombo(st);
  assert.equal(r2.accepted, true);
  assert.equal(r2.queued, true);
  assert.equal(st.queuedChain, true);

  // Jab 終了 → 自動で Cross へ（justFinished ではなく chained）
  events = simulate(st, 20);
  const chainEv = events.find((e) => e.chained);
  assert.ok(chainEv, 'Cross must chain from Jab');
  assert.equal(chainEv.clipChanged, 'Loco_PunchCross');
  assert.equal(chainEv.stage, 2);
  assert.equal(chainEv.justFinished, false);
  assert.equal(st.clip, 'Loco_PunchCross');

  // Cross 終了まで進める
  const tail = simulate(st, 40);

  // Cross のヒット通知はちゃんと1回だけ（Jab のヒットとは別）
  const crossHits = [...events, ...tail].filter((e) => e.hitWindowTriggered);
  assert.equal(crossHits.length, 1, 'Cross hit must fire exactly once');
  assert.equal(crossHits[0].stage, 2);
  assert.equal(crossHits[0].hit.knockback, 1.0);

  // Cross 終了 → justFinished が一度だけ
  const finishes = [...events, ...tail].filter((e) => e.justFinished);
  assert.equal(finishes.length, 1);
  assert.equal(st.active, false);
  assert.equal(st.stage, 0);
  assert.equal(st.clip, null);

  // 終了後はもうイベントは出ない
  const after = stepStrikeCombo(st, 1 / 60);
  assert.equal(after.justFinished, false);
  assert.equal(after.active, false);
});

test('受付窓外（振り始め直後）の入力では Cross に繋がらない', () => {
  const st = createStrikeComboState();
  triggerStrikeCombo(st);
  // elapsed 0 のまま即入力 → 窓前なので拒否
  const r = triggerStrikeCombo(st);
  assert.equal(r.accepted, false);
  assert.equal(st.queuedChain, false);

  // 3フレーム後（0.05s）でもまだ窓前
  simulate(st, 3);
  assert.equal(st.comboWindowOpen, false);
  assert.equal(triggerStrikeCombo(st).accepted, false);

  // 追加入力なしで最後まで → Jab 単発で終了
  const events = simulate(st, 30);
  assert.equal(events.filter((e) => e.justFinished).length, 1);
  assert.equal(events.some((e) => e.chained), false);
  assert.equal(st.active, false);
});

test('ヒットストップ中は getEffectiveDt が dt*0.08 に減速し、45ms 経過後は通常 dt に戻る', () => {
  const feel = createActionFeelState();
  const dt = 1 / 60;

  // 通常時は素通し
  assert.equal(getEffectiveDt(feel, dt), dt);

  triggerHitStop(feel);
  assert.equal(feel.hitStopDuration, HIT_STOP_DEFAULT_SECONDS);
  assert.ok(feel.hitStopRemaining > 0);

  // ヒットストップ中はスロー
  const slowed = getEffectiveDt(feel, dt);
  assert.ok(Math.abs(slowed - dt * HIT_STOP_TIME_SCALE) < 1e-12);
  assert.ok(slowed < dt * 0.1);

  // 残り時間を実時間で消化しきる（45ms は 60fps で約3フレーム）
  for (let i = 0; i < 5; i++) getEffectiveDt(feel, dt);
  assert.equal(feel.hitStopRemaining, 0);
  assert.equal(getEffectiveDt(feel, dt), dt);

  // 長さ指定もクランプされる
  triggerHitStop(feel, 0.09);
  assert.ok(feel.hitStopRemaining <= 0.09 + 1e-12);
});

test('computeDynamicFov はダッシュ時に広がり、停止すると baseFov に戻る', () => {
  const base = 60;
  let fov = base;

  // ダッシュ（6.5 m/s）で 1 秒
  for (let i = 0; i < 60; i++) fov = computeDynamicFov(base, 6.5, 1 / 60, fov);
  assert.ok(fov > base + 3.0, `dash must widen FOV, got ${fov}`);
  assert.ok(fov <= base + DASH_FOV_BOOST_MAX + 1e-9, `FOV must not exceed boost, got ${fov}`);

  // 停止後 3 秒で base へ収束（オーバーシュートなし）
  for (let i = 0; i < 180; i++) {
    const next = computeDynamicFov(base, 0, 1 / 60, fov);
    assert.ok(next <= fov + 1e-9, 'FOV must decay monotonically when stopping');
    fov = next;
  }
  assert.ok(Math.abs(fov - base) < 0.05, `FOV must return to base, got ${fov}`);

  // 歩行速度ではほぼ広がらない
  let walkFov = base;
  for (let i = 0; i < 60; i++) walkFov = computeDynamicFov(base, 3.0, 1 / 60, walkFov);
  assert.ok(walkFov - base < 0.05, `walk should not widen FOV, got ${walkFov}`);
});

test('カメラシェイクは時間経過で 0 へ減衰して必ず終わる', () => {
  const feel = createActionFeelState();
  assert.equal(updateCameraShake(feel, 1 / 60).amplitude, 0);

  triggerCameraImpulse(feel, 0.12);
  const first = updateCameraShake(feel, 1 / 60);
  assert.ok(first.active);
  assert.ok(first.amplitude > 0 && first.amplitude <= 0.12);

  // 振幅は単調減少
  let prev = first.amplitude;
  for (let i = 0; i < 30; i++) {
    const s = updateCameraShake(feel, 1 / 60);
    assert.ok(s.amplitude <= prev + 1e-12, 'shake must decay');
    prev = s.amplitude;
  }

  // 1 秒後には完全に 0
  let last = null;
  for (let i = 0; i < 60; i++) last = updateCameraShake(feel, 1 / 60);
  assert.equal(last.amplitude, 0);
  assert.equal(last.x, 0);
  assert.equal(last.y, 0);
  assert.equal(last.active, false);
  assert.equal(feel.shakePeak, 0);
});

test('computeTurnWeightShift は 180° 急旋回で最大、無旋回で 0、常に -1..1', () => {
  // 無旋回
  assert.equal(computeTurnWeightShift(0.5, 0.5, 5, 1 / 60), 0);

  // 180° 即時ターン（速度あり）→ ほぼ 1
  const full = computeTurnWeightShift(0, Math.PI, 5, 1 / 60);
  assert.ok(Math.abs(full) > 0.95, `180deg turn should saturate, got ${full}`);

  // 逆方向の旋回 → 符号が反転
  const rev = computeTurnWeightShift(0, -2.0, 5, 1 / 60);
  const fwd = computeTurnWeightShift(0, 2.0, 5, 1 / 60);
  assert.equal(Math.sign(rev), -Math.sign(fwd));

  // 90° は 180° より小さい
  const half = computeTurnWeightShift(0, Math.PI / 2, 5, 1 / 60);
  assert.ok(Math.abs(half) < Math.abs(full));

  // 旋回が遅いと小さい
  const slow = computeTurnWeightShift(0, Math.PI, 5, 1.0);
  assert.ok(Math.abs(slow) < Math.abs(full));

  // 速度 0 でも 180° ならそこそこ出る（その場ターン）
  const stand = computeTurnWeightShift(0, Math.PI, 0, 1 / 60);
  assert.ok(Math.abs(stand) > 0.3 && Math.abs(stand) < 1);

  // 範囲外入力は 0
  assert.equal(computeTurnWeightShift(NaN, 0, 5, 1 / 60), 0);
});
