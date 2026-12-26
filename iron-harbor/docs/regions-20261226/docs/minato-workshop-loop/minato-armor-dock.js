// 非公開試作: B 工房の「直接装着ビュー」用の装甲ガイド／収まり動作モデル。
// .149 の minato-armor-dock-motion.js（純粋モデル）の考え方を再利用しつつ、
// この差分だけで移植できるよう .158 の実車統合には依存しない自己完結の純粋モデル。
// No DOM, clock, random, storage, audio, network or imports.
//
// 仮置き（tentative / staged）: 既存の本物の甲殻装甲メッシュを、取付位置から
//   わずかに離した位置に暗い半透明のガイドとして見せる。受領票は消費しない。
// 確定（confirmed: 装甲×1・受領票消費1）: その瞬間だけ、既存の本物のリブ側板を
//   車に向かって短く1回収め、取付点 (0,0,0) で止まり、そのまま残す。
// 取消（unstage）: ガイドを消して idle に戻す。受領票は消費しない。
// 閉じる（settle）: 動作中でも確定済みとして最終位置へ。再開時に再演出しない。
// 減モーション: 確定時は中間フレームなしで最終位置。

export const ARMOR_DOCK = Object.freeze({
  // 短い1動作。0.42 秒。リニアな時計に ease-out cubic の変位。
  durationMs: 420,
  // 車ローカル（cart.js: 前 -Z、上 +Y、右 +X）。既存の甲殻装甲を右側へ少し
  // 浮かせ、少し上げた位置から、取付点 (0,0,0) へ向かって収める。
  guideOffset: Object.freeze({x: 0.6, y: 0.24, z: -0.04}),
  mount: Object.freeze({x: 0, y: 0, z: 0}),
  armorPart: 'shell',
  armorObject: '甲殻装甲',
  parent: '車枠',
  armorSource: '05_art/cart.js: shellBatch',
  motionCount: 1,
  guideStyle: 'dark-translucent-offset',
});

export const ARMOR_DOCK_PHASES = Object.freeze({
  idle: 'idle',       // 装甲なし（素体・受領票のみ・取消後）
  guide: 'guide',     // 仮置き: 実側板を暗い半透明・離れた位置のガイドで表示
  docking: 'docking', // 確定の瞬間だけの短い収まり動作
  docked: 'docked',   // 取付点に収まりそのまま残る（確定・最終）
});

const ZERO = Object.freeze({x: 0, y: 0, z: 0});
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = n => Math.abs(n) < 1e-15 ? 0 : n;
const finite = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// The existing trial snapshot's real confirmation only:
// diagram.confirmed, exactly one armor, shell part, and the single receipt
// consumed. This mirrors the existing mount plan's armorVisible condition
// without importing the .158 integration module.
export function isConfirmedArmor(snapshot) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  return s.diagram?.confirmed === true &&
    s.armorCount === 1 &&
    s.armor?.part === ARMOR_DOCK.armorPart &&
    s.receipt?.consumed === 1;
}

// Tentative armor: staged / tentative and never confirmed. A receipt alone or
// a cancelled stage is not tentative.
export function isTentativeArmor(snapshot) {
  const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
  if (isConfirmedArmor(s)) return false;
  return s.staged === true || s.stage === 'staged' || s.diagram?.tentative === true;
}

// Single monotonic eased displacement. p=0 -> full guide/approach offset;
// p>=1 -> exact {0,0,0}. No overshoot, no bounce, no second motion.
export function dockOffset(progress) {
  const p = clamp(Number.isFinite(Number(progress)) ? Number(progress) : 0, 0, 1);
  const eased = 1 - Math.pow(1 - p, 3);
  const remaining = 1 - eased;
  const a = ARMOR_DOCK.guideOffset;
  return {
    x: round(a.x * remaining),
    y: round(a.y * remaining),
    z: round(a.z * remaining),
  };
}

export function createArmorDockMotion({reducedMotion = false} = {}) {
  let reduced = Boolean(reducedMotion);
  let confirmed = false;
  let started = false;
  let phase = ARMOR_DOCK_PHASES.idle;
  let elapsedMs = 0;

  function progress() {
    if (phase === ARMOR_DOCK_PHASES.docked) return 1;
    if (phase === ARMOR_DOCK_PHASES.docking) return clamp(elapsedMs / ARMOR_DOCK.durationMs, 0, 1);
    return 0;
  }

  function phaseOffset() {
    if (phase === ARMOR_DOCK_PHASES.guide) {
      return {...ARMOR_DOCK.guideOffset};
    }
    if (phase === ARMOR_DOCK_PHASES.docking) {
      return dockOffset(progress());
    }
    return {...ZERO};
  }

  function snapshot() {
    const p = progress();
    const visible = phase !== ARMOR_DOCK_PHASES.idle;
    const guide = phase === ARMOR_DOCK_PHASES.guide;
    const off = phaseOffset();
    return {
      phase,
      confirmed,
      started,
      reducedMotion: reduced,
      armorVisible: visible,
      guide,
      // 'guide' = dark translucent floating guide; 'shell' = existing real
      // ribbed shell (during/after docking); 'bare' = no armor shown.
      material: guide ? 'guide' : visible ? 'shell' : 'bare',
      armor: visible ? ARMOR_DOCK.armorPart : 'bare',
      armorObject: ARMOR_DOCK.armorObject,
      parent: ARMOR_DOCK.parent,
      source: ARMOR_DOCK.armorSource,
      durationMs: ARMOR_DOCK.durationMs,
      elapsedMs,
      progress: p,
      offset: off,
      mount: {...ARMOR_DOCK.mount},
      atMount: phase === ARMOR_DOCK_PHASES.docked,
      // Final fully mounted pose (used by road/resume/tests).
      settled: phase === ARMOR_DOCK_PHASES.docked,
      // One motion only; true once the confirm-triggered move has started.
      motionCount: started ? 1 : 0,
    };
  }

  function startMotion(animate) {
    confirmed = true;
    started = true;
    if (reduced || animate === false) {
      elapsedMs = ARMOR_DOCK.durationMs;
      phase = ARMOR_DOCK_PHASES.docked;
    } else {
      elapsedMs = 0;
      phase = ARMOR_DOCK_PHASES.docking;
    }
  }

  function settleNow() {
    if (phase === ARMOR_DOCK_PHASES.docking) {
      elapsedMs = ARMOR_DOCK.durationMs;
      phase = ARMOR_DOCK_PHASES.docked;
    }
  }

  // observe(trialSnapshot, {animate=true}):
  // - tentative snapshot -> guide (no consumption, no motion)
  // - bare/receipt/cancelled -> idle
  // - actual confirmation -> start the single motion once; animate:false is
  //   used when re-opening a view whose confirmation already happened outside
  //   this view (final pose immediately, no re-staging)
  // Repeated observe / confirm spam never restarts or extends the one motion.
  function observe(trialSnapshot, {animate = true} = {}) {
    if (isConfirmedArmor(trialSnapshot)) {
      if (!started) startMotion(animate !== false);
      else if (reduced) settleNow();
      return snapshot();
    }
    if (started) return snapshot(); // confirmed is final; never falls back
    confirmed = false;
    elapsedMs = 0;
    phase = isTentativeArmor(trialSnapshot) ? ARMOR_DOCK_PHASES.guide : ARMOR_DOCK_PHASES.idle;
    return snapshot();
  }

  // dt in milliseconds, supplied by the page. Only the single docking phase
  // advances; observe spam never changes elapsed.
  function advance(dtMs) {
    if (phase !== ARMOR_DOCK_PHASES.docking) return snapshot();
    const dt = finite(dtMs);
    if (dt > 0) elapsedMs = Math.min(ARMOR_DOCK.durationMs, elapsedMs + dt);
    if (elapsedMs >= ARMOR_DOCK.durationMs) {
      elapsedMs = ARMOR_DOCK.durationMs;
      phase = ARMOR_DOCK_PHASES.docked;
    }
    return snapshot();
  }

  // Closing the view during the short motion still counts as confirmed:
  // snap directly to the final mount pose. Reopening observes the same
  // already-started state and does not replay the motion.
  function settle() {
    settleNow();
    return snapshot();
  }

  // OS prefers-reduced-motion or explicit preference. Turning it on during
  // the motion snaps to the end now; at confirm it skips intermediates.
  function setReducedMotion(value) {
    reduced = Boolean(value);
    if (reduced) settleNow();
    return snapshot();
  }

  return Object.freeze({observe, advance, settle, setReducedMotion, snapshot});
}

export function armorDockKey(snapshot) {
  const s = snapshot || {};
  const o = s.offset || ZERO;
  return [
    s.phase || 'idle', s.material || 'bare',
    finite(o.x).toFixed(5), finite(o.y).toFixed(5), finite(o.z).toFixed(5),
  ].join('|');
}
