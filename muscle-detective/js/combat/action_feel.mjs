// muscle-detective/js/combat/action_feel.mjs
// 立ち打撃 1-2 コンボ（Jab → Cross）＋ ヒットストップ・カメラ躍動感（スピードFOV/着地シェイク/急旋回体重移動）。
//
// 設計方針:
// - Three.js 非依存の純JS。Node の `node --test` でそのまま検証できる。
// - 呼び出し側（play_v2.html）は数行で組み込める:
//     const combo = createStrikeComboState();
//     const feel  = createActionFeelState();
//     // 入力時: triggerStrikeCombo(combo) → 返り値 clip を mixin で再生
//     // 毎フレーム:
//     const ev = stepStrikeCombo(combo, dt);
//     if (ev.clipChanged) playStrikeClip(ev.clip);
//     if (ev.hitWindowTriggered) { triggerHitStop(feel); triggerCameraImpulse(feel, ev.knockback * 0.12); }
//     if (ev.justFinished) locoBlender.resumeFromExternalPose(0.09);
// - クリップは wrestler_m25.glb 収録済みの Loco_PunchJab / Loco_PunchCross を使用する。

// ---------------------------------------------------------------------------
// 立ち打撃 1-2 コンボ
// ---------------------------------------------------------------------------

export const STRIKE_COMBO = Object.freeze({
  // 1段目: ジャブ（速い・低威力）。ヒット後しばらくコンボ受付窓が開く。
  JAB: Object.freeze({
    clip: 'Loco_PunchJab',
    duration: 0.38,
    hitAt: 0.11,
    windowStart: 0.10,
    windowEnd: 0.37,
    power: 0.5,
    knockback: 0.35,
  }),
  // 2段目: クロス（威力高・強ノックバック）。追加入力は受け付けない。
  CROSS: Object.freeze({
    clip: 'Loco_PunchCross',
    duration: 0.48,
    hitAt: 0.16,
    windowStart: 0.0,
    windowEnd: 0.0,
    power: 1.0,
    knockback: 1.0,
  }),
});

const COMBO_MAX_STEP = 0.05;

/**
 * コンボの状態を生成する。
 */
export function createStrikeComboState() {
  return {
    active: false,
    stage: 0, // 0 = 待機, 1 = Jab, 2 = Cross
    elapsed: 0,
    clip: null, // 現在再生すべきクリップ名（呼び出し側が mixer に渡す）
    comboWindowOpen: false,
    queuedChain: false,
    hitDone: false,
  };
}

function startStage(state, stage) {
  const spec = stage === 2 ? STRIKE_COMBO.CROSS : STRIKE_COMBO.JAB;
  state.active = true;
  state.stage = stage;
  state.elapsed = 0;
  state.clip = spec.clip;
  state.queuedChain = false;
  state.hitDone = false;
  state.comboWindowOpen = false;
  return spec;
}

function idleStrikeEvent() {
  return {
    active: false,
    stage: 0,
    clip: null,
    clipChanged: null,
    hitWindowTriggered: false,
    hit: null,
    comboWindowOpen: false,
    justFinished: false,
    chained: false,
  };
}

/**
 * 打撃コンボを発火する。
 * - 待機中: Jab を開始。
 * - Jab 中かつ受付窓内: Cross への繋ぎをバッファ（Jab 終了時に即 Cross へ）。
 * - 受付窓外 / Cross 中: 受け付けない。
 * @returns {{ accepted: boolean, queued: boolean, started: boolean, stage: number, clip: string|null }}
 */
export function triggerStrikeCombo(state) {
  if (!state) return { accepted: false, queued: false, started: false, stage: 0, clip: null };

  if (!state.active) {
    const spec = startStage(state, 1);
    return { accepted: true, queued: false, started: true, stage: 1, clip: spec.clip };
  }

  if (state.stage === 1) {
    const withinWindow = state.elapsed >= STRIKE_COMBO.JAB.windowStart
      && state.elapsed < STRIKE_COMBO.JAB.windowEnd;
    if (withinWindow) {
      state.queuedChain = true;
      return { accepted: true, queued: true, started: false, stage: 1, clip: state.clip };
    }
    return { accepted: false, queued: false, started: false, stage: 1, clip: state.clip };
  }

  return { accepted: false, queued: false, started: false, stage: state.stage, clip: state.clip };
}

/**
 * コンボの1フレーム更新。dt は実時間。
 * `justFinished` が true のフレームで、呼び出し側は `locoBlender.resumeFromExternalPose(0.09)` を呼ぶ。
 */
export function stepStrikeCombo(state, dt) {
  if (!state || !state.active) return idleStrikeEvent();

  const raw = Number.isFinite(dt) && dt > 0 ? Math.min(COMBO_MAX_STEP, dt) : 0;
  const spec = state.stage === 2 ? STRIKE_COMBO.CROSS : STRIKE_COMBO.JAB;
  const prevElapsed = state.elapsed;
  state.elapsed += raw;

  // ヒットタイミング（前フレームが hitAt 未満、今フレームが hitAt 以上）
  let hitWindowTriggered = false;
  if (!state.hitDone && prevElapsed < spec.hitAt && state.elapsed >= spec.hitAt) {
    state.hitDone = true;
    hitWindowTriggered = true;
  }

  let clipChanged = null;
  let justFinished = false;
  let chained = false;
  let hit = null;
  if (hitWindowTriggered) {
    hit = {
      stage: state.stage,
      clip: spec.clip,
      power: spec.power,
      knockback: spec.knockback,
    };
  }

  if (state.stage === 1) {
    state.comboWindowOpen = state.elapsed >= STRIKE_COMBO.JAB.windowStart
      && state.elapsed < STRIKE_COMBO.JAB.windowEnd;

    if (state.elapsed >= STRIKE_COMBO.JAB.duration) {
      if (state.queuedChain) {
        startStage(state, 2);
        chained = true;
        clipChanged = STRIKE_COMBO.CROSS.clip;
      } else {
        state.active = false;
        state.stage = 0;
        state.elapsed = 0;
        state.clip = null;
        state.comboWindowOpen = false;
        justFinished = true;
      }
    }
  } else if (state.stage === 2) {
    state.comboWindowOpen = false;
    if (state.elapsed >= STRIKE_COMBO.CROSS.duration) {
      state.active = false;
      state.stage = 0;
      state.elapsed = 0;
      state.clip = null;
      justFinished = true;
    }
  }

  return {
    active: state.active,
    stage: state.stage,
    clip: state.clip,
    clipChanged,
    hitWindowTriggered,
    hit,
    comboWindowOpen: state.comboWindowOpen,
    justFinished,
    chained,
  };
}

// ---------------------------------------------------------------------------
// ヒットストップ・カメラ躍動感
// ---------------------------------------------------------------------------

export const HIT_STOP_DEFAULT_SECONDS = 0.045;
export const HIT_STOP_TIME_SCALE = 0.08;
export const MAX_HIT_STOP_SECONDS = 0.12;

export const CAMERA_SHAKE_DURATION = 0.32;
export const CAMERA_SHAKE_DECAY_TAU = 0.075;
export const CAMERA_SHAKE_MAX_STRENGTH = 0.5;

export const DASH_FOV_BOOST_MAX = 6.0; // ダッシュ時の最大 FOV 拡大量（度）
export const DASH_FOV_ONSET_SPEED = 3.0; // ここから広がり始める
export const DASH_FOV_FULL_SPEED = 7.0; // ここで最大まで広がる
export const FOV_SMOOTH_RATE = 8.0; // 1/s（フレームレート非依存の指数平滑）

export const TURN_SPEED_REF = 4.0; // 体重移動が最大になる速度
export const TURN_FULL_RATE = Math.PI / 0.25; // 0.25秒で180° = 最大の急旋回

/**
 * アクション躍動感の状態を生成する。
 */
export function createActionFeelState() {
  return {
    hitStopRemaining: 0,
    hitStopDuration: HIT_STOP_DEFAULT_SECONDS,
    shakePeak: 0,
    shakeElapsed: 0,
    shakeAmplitude: 0,
  };
}

/**
 * 打撃ヒット時の気持ちいいヒットストップを発動する（既定 45ms）。
 */
export function triggerHitStop(feel, durationSec = HIT_STOP_DEFAULT_SECONDS) {
  if (!feel) return;
  const d = Number.isFinite(durationSec) && durationSec > 0
    ? Math.min(MAX_HIT_STOP_SECONDS, durationSec)
    : 0;
  if (d <= 0) return;
  feel.hitStopDuration = d;
  feel.hitStopRemaining = Math.max(feel.hitStopRemaining || 0, d);
}

/**
 * ヒットストップを加味した実効 dt を返す。ヒットストップ中は dt * 0.08 に減速する。
 * タイマーは実時間（生の dt）で消費するので、体感は常に 45ms。
 */
export function getEffectiveDt(feel, dt) {
  const raw = Number.isFinite(dt) && dt > 0 ? dt : 0;
  if (!feel || feel.hitStopRemaining <= 0) return raw;
  feel.hitStopRemaining = Math.max(0, feel.hitStopRemaining - raw);
  return raw * HIT_STOP_TIME_SCALE;
}

/**
 * 着地・叩きつけ・ヒット時の減衰マイクロシェイクを発動する（酔わない微小振幅）。
 */
export function triggerCameraImpulse(feel, strength = 0.12) {
  if (!feel) return;
  const s = Number.isFinite(strength)
    ? Math.max(0, Math.min(CAMERA_SHAKE_MAX_STRENGTH, strength))
    : 0;
  if (s <= 0) return;
  // 既存の揺れより強いときだけ位相をリセット（連続ヒットでも暴れない）
  if (s >= feel.shakeAmplitude) {
    feel.shakePeak = s;
    feel.shakeElapsed = 0;
  } else {
    feel.shakePeak = Math.max(feel.shakePeak, s);
  }
  feel.shakeAmplitude = s;
}

/**
 * カメラシェイクの1フレーム更新。減衰した振幅と画面オフセット（x, y）を返す。
 * 振幅が十分小さくなる／持続時間を超えると 0 に落ちる（必ず終わる）。
 */
export function updateCameraShake(feel, dt) {
  if (!feel || feel.shakePeak <= 0) {
    return { x: 0, y: 0, amplitude: 0, active: false };
  }
  const raw = Number.isFinite(dt) && dt > 0 ? dt : 0;
  feel.shakeElapsed += raw;

  const amp = feel.shakePeak * Math.exp(-feel.shakeElapsed / CAMERA_SHAKE_DECAY_TAU);
  if (feel.shakeElapsed >= CAMERA_SHAKE_DURATION || amp < 1e-4) {
    feel.shakePeak = 0;
    feel.shakeElapsed = 0;
    feel.shakeAmplitude = 0;
    return { x: 0, y: 0, amplitude: 0, active: false };
  }

  feel.shakeAmplitude = amp;
  const t = feel.shakeElapsed;
  return {
    x: amp * Math.sin(2 * Math.PI * 18 * t),
    y: amp * 0.7 * Math.sin(2 * Math.PI * 23 * t + 1.3),
    amplitude: amp,
    active: true,
  };
}

/**
 * ダッシュ時のスピード感 FOV。速度に応じて最大 +6° 広げ、指数平滑で滑らかに追従する。
 * @param {number} baseFov 通常時の FOV
 * @param {number} speed 水平移動速度
 * @param {number} dt フレーム時間
 * @param {number} currentFov 前フレームの出力値（初回は baseFov を渡す）
 */
export function computeDynamicFov(baseFov, speed, dt, currentFov) {
  const base = Number.isFinite(baseFov) ? baseFov : 60;
  const cur = Number.isFinite(currentFov) ? currentFov : base;
  const sp = Number.isFinite(speed) && speed > 0 ? speed : 0;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;

  const t = Math.max(0, Math.min(1,
    (sp - DASH_FOV_ONSET_SPEED) / (DASH_FOV_FULL_SPEED - DASH_FOV_ONSET_SPEED)));
  // smoothstep（加速開始・終了をなめらかに）
  const eased = t * t * (3 - 2 * t);
  const target = base + DASH_FOV_BOOST_MAX * eased;

  const k = 1 - Math.exp(-FOV_SMOOTH_RATE * step);
  const next = cur + (target - cur) * k;
  return Math.max(base - 0.5, Math.min(base + DASH_FOV_BOOST_MAX + 0.5, next));
}

/**
 * 急旋回（特に 180° ターン）時の体重移動・踏み込み量を -1..1 で返す。
 * 旋回量が大きいほど、速度が高いほど、旋回が速いほど大きくなる。
 */
export function computeTurnWeightShift(prevYaw, curYaw, speed, dt) {
  if (!Number.isFinite(prevYaw) || !Number.isFinite(curYaw)) return 0;
  const sp = Number.isFinite(speed) && speed > 0 ? speed : 0;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;

  // 角度差を -π..π に正規化
  let delta = curYaw - prevYaw;
  delta = ((delta + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

  const turnNorm = Math.max(-1, Math.min(1, delta / Math.PI));
  const speedFactor = Math.max(0, Math.min(1, sp / TURN_SPEED_REF));
  const rate = step > 0 ? Math.abs(delta) / step : Math.abs(delta) / (1 / 240);
  const urgency = Math.max(0, Math.min(1, rate / TURN_FULL_RATE));

  const weight = turnNorm * (0.35 + 0.65 * speedFactor) * (0.4 + 0.6 * urgency);
  return Math.max(-1, Math.min(1, weight));
}
