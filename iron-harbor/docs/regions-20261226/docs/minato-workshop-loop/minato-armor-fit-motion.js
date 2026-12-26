// 非公開r180ミナト統合版の装甲装着モーション（純粋モデル）。
// 工房Bの固定カメラ内で、既存の甲殻装甲（05_art/cart.js の側面板を含む）を
// 車輪の外側へ短く滑らせ、続けて所定の取付位置 (0,0,0) へ嵌める。
// 車輪の外（+X）では板が車輪より手前に見え、収まると車輪が板の一部を隠すため、
// 車輪側の見えている輪郭が装着前後で変わる。新しい形状・画像・灯り・音・保存は持たない。
// No DOM, clock, random, storage, audio, network or imports.
//
// 仮置き（guide）: 既存の離したガイド位置のまま。受領票は消費しない。
// 確定（docking）: 1回だけ、車輪の外を短く滑る区間 → 所定位置へ嵌まる区間。
// 取消（idle）: ガイドを消して待機へ。受領票は消費しない。
// 閉じる（settle）: 動作中でも確定済みとして最終位置へ。再開時に再演出しない。
// 減モーション: 確定時は中間フレームなしで即座に最終位置（オフセット 0）。

export const ARMOR_FIT = Object.freeze({
  // 短い1動作。0.46 秒（車輪の外を滑る区間 56% + 嵌まる区間 44%）。
  durationMs: 460,
  slideEnd: 0.56,
  // 仮置きのガイド位置は従来と同じ（車体から少し離して暗い半透明で見せる）。
  guideOffset: Object.freeze({x: 0.6, y: 0.24, z: -0.04}),
  // 確定直後: 既存の右側面板（車ローカル最小 x≈0.936）が車輪外面（≈1.70）より
  // 外側に来る位置。ここから車輪の外を短く滑り、seatOffset で嵌まり始める。
  outsideOffset: Object.freeze({x: 0.92, y: 0.14, z: -0.04}),
  seatOffset: Object.freeze({x: 0.64, y: 0.06, z: 0}),
  mount: Object.freeze({x: 0, y: 0, z: 0}),
  armorPart: 'shell',
  armorObject: '甲殻装甲',
  parent: '車枠',
  armorSource: '05_art/cart.js: shellBatch',
  motionCount: 1,
  guideStyle: 'dark-translucent-offset',
});

export const ARMOR_FIT_PHASES = Object.freeze({
  idle: 'idle',       // 装甲なし（素体・受領票のみ・取消後）
  guide: 'guide',     // 仮置き: 実側板を暗い半透明・離れた位置のガイドで表示
  docking: 'docking', // 確定の瞬間だけの短い「外を滑る→嵌まる」動作
  docked: 'docked',   // 取付点に収まりそのまま残る（確定・最終）
});

export const ARMOR_FIT_BEATS = Object.freeze({
  idle: 'idle',
  guide: 'guide',
  slide: 'outside-slide', // 車輪の外を短く滑る
  seat: 'seat',           // 所定の位置へ嵌まる
  docked: 'docked',
});

const ZERO = Object.freeze({x: 0, y: 0, z: 0});
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = n => Math.abs(n) < 1e-15 ? 0 : n;
const finite = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);

function mix(a, b, t) {
  return {
    x: round(a.x + (b.x - a.x) * t),
    y: round(a.y + (b.y - a.y) * t),
    z: round(a.z + (b.z - a.z) * t),
  };
}

// 既存 trial スナップショットの実確定だけ（確定・装甲1・shell・受領票消費1）。
export function isConfirmedFitArmor(snapshot) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  return s.diagram?.confirmed === true &&
    s.armorCount === 1 &&
    s.armor?.part === ARMOR_FIT.armorPart &&
    s.receipt?.consumed === 1;
}

// 仮置き（未確定）の装甲。
export function isTentativeFitArmor(snapshot) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  if (isConfirmedFitArmor(s)) return false;
  return s.staged === true || s.stage === 'staged' || s.diagram?.tentative === true;
}

// 単調な2拍の変位。p=0 -> 車輪の外（outsideOffset）、
// p=slideEnd -> 嵌まり始め（seatOffset）、p>=1 -> 正確に {0,0,0}。
// 行き過ぎ・跳ね返り・2回目の動作はない。
export function fitOffset(progress) {
  const p = clamp(Number.isFinite(Number(progress)) ? Number(progress) : 0, 0, 1);
  if (p <= 0) return {...ARMOR_FIT.outsideOffset};
  if (p >= 1) return {...ZERO};
  const end = ARMOR_FIT.slideEnd;
  if (p <= end) {
    const t = clamp(p / end, 0, 1);
    return mix(ARMOR_FIT.outsideOffset, ARMOR_FIT.seatOffset, easeOutCubic(t));
  }
  const t = clamp((p - end) / (1 - end), 0, 1);
  return mix(ARMOR_FIT.seatOffset, ZERO, easeOutCubic(t));
}

export function fitBeat(phase, progress) {
  if (phase === ARMOR_FIT_PHASES.docking) {
    const p = clamp(Number.isFinite(Number(progress)) ? Number(progress) : 0, 0, 1);
    return p <= ARMOR_FIT.slideEnd ? ARMOR_FIT_BEATS.slide : ARMOR_FIT_BEATS.seat;
  }
  if (phase === ARMOR_FIT_PHASES.guide) return ARMOR_FIT_BEATS.guide;
  if (phase === ARMOR_FIT_PHASES.docked) return ARMOR_FIT_BEATS.docked;
  return ARMOR_FIT_BEATS.idle;
}

export function createArmorFitMotion({reducedMotion = false} = {}) {
  let reduced = Boolean(reducedMotion);
  let confirmed = false;
  let started = false;
  let phase = ARMOR_FIT_PHASES.idle;
  let elapsedMs = 0;

  function progress() {
    if (phase === ARMOR_FIT_PHASES.docked) return 1;
    if (phase === ARMOR_FIT_PHASES.docking) return clamp(elapsedMs / ARMOR_FIT.durationMs, 0, 1);
    return 0;
  }

  function phaseOffset() {
    if (phase === ARMOR_FIT_PHASES.guide) return {...ARMOR_FIT.guideOffset};
    if (phase === ARMOR_FIT_PHASES.docking) return fitOffset(progress());
    return {...ZERO};
  }

  function snapshot() {
    const p = progress();
    const visible = phase !== ARMOR_FIT_PHASES.idle;
    const guide = phase === ARMOR_FIT_PHASES.guide;
    const off = phaseOffset();
    return {
      phase,
      confirmed,
      started,
      reducedMotion: reduced,
      armorVisible: visible,
      guide,
      // 'guide' = 暗い半透明のガイド; 'shell' = 既存の実側板; 'bare' = 非表示。
      material: guide ? 'guide' : visible ? 'shell' : 'bare',
      armor: visible ? ARMOR_FIT.armorPart : 'bare',
      armorObject: ARMOR_FIT.armorObject,
      parent: ARMOR_FIT.parent,
      source: ARMOR_FIT.armorSource,
      durationMs: ARMOR_FIT.durationMs,
      elapsedMs,
      progress: p,
      beat: fitBeat(phase, p),
      offset: off,
      mount: {...ARMOR_FIT.mount},
      atMount: phase === ARMOR_FIT_PHASES.docked,
      settled: phase === ARMOR_FIT_PHASES.docked,
      motionCount: started ? 1 : 0,
    };
  }

  function startMotion(animate) {
    confirmed = true;
    started = true;
    if (reduced || animate === false) {
      elapsedMs = ARMOR_FIT.durationMs;
      phase = ARMOR_FIT_PHASES.docked;
    } else {
      elapsedMs = 0;
      phase = ARMOR_FIT_PHASES.docking;
    }
  }

  function settleNow() {
    if (phase === ARMOR_FIT_PHASES.docking) {
      elapsedMs = ARMOR_FIT.durationMs;
      phase = ARMOR_FIT_PHASES.docked;
    }
  }

  // 繰り返しの observe / 確定連打でも、1回の動作を再開・延長しない。
  function observe(trialSnapshot, {animate = true} = {}) {
    if (isConfirmedFitArmor(trialSnapshot)) {
      if (!started) startMotion(animate !== false);
      else if (reduced) settleNow();
      return snapshot();
    }
    if (started) return snapshot(); // 確定は最終。取消や素体へ戻さない。
    confirmed = false;
    elapsedMs = 0;
    phase = isTentativeFitArmor(trialSnapshot) ? ARMOR_FIT_PHASES.guide : ARMOR_FIT_PHASES.idle;
    return snapshot();
  }

  // dt はページの rAF から渡すミリ秒。docking 以外は進まない。
  function advance(dtMs) {
    if (phase !== ARMOR_FIT_PHASES.docking) return snapshot();
    const dt = finite(dtMs);
    if (dt > 0) elapsedMs = Math.min(ARMOR_FIT.durationMs, elapsedMs + dt);
    if (elapsedMs >= ARMOR_FIT.durationMs) {
      elapsedMs = ARMOR_FIT.durationMs;
      phase = ARMOR_FIT_PHASES.docked;
    }
    return snapshot();
  }

  // 動作中に閉じても確定済みとして最終位置へ。再開時に再演出しない。
  function settle() {
    settleNow();
    return snapshot();
  }

  // OS の prefers-reduced-motion や明示設定。動作中に有効化したら今すぐ最終位置。
  function setReducedMotion(value) {
    reduced = Boolean(value);
    if (reduced) settleNow();
    return snapshot();
  }

  return Object.freeze({observe, advance, settle, setReducedMotion, snapshot});
}
