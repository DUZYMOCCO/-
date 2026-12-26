// Narrow real-input fix for the private Minato trial's "8m 進む" control.
//
// A short click keeps the existing single 8 m operation. Only a long press
// feeds the existing flow.advance() small real distance chunks (0.10 - 0.35 m)
// matched to the raw frame time, so the cart and camera render the flow's own
// logical position every frame. Nothing commits 8 m first and interpolates it
// later. Releasing, cancelling, losing focus, opening a workshop, reaching a
// branch/enemy/gate or an abnormal raw frame time stops immediately.
//
// Pure timing math + injected DOM wiring. No timers, storage, network, audio,
// external dependencies or new art files.

export const STEP_HOLD = Object.freeze({
  delayMs: 300,
  speedMps: 6,
  minStepM: 0.10,
  maxStepM: 0.35,
  abnormalFrameS: 0.25,
});

export function isAbnormalStepFrame(dtSeconds) {
  const dt = Number(dtSeconds);
  return !Number.isFinite(dt) || dt < 0 || dt > STEP_HOLD.abnormalFrameS;
}

// Accumulate real time and emit only small distance chunks. Keeping the
// remainder makes the average distance match elapsed time at any refresh rate
// while every single flow.advance() call stays inside [minStepM, maxStepM].
export function createStepHoldMeter({
  speedMps = STEP_HOLD.speedMps,
  minStepM = STEP_HOLD.minStepM,
  maxStepM = STEP_HOLD.maxStepM,
} = {}) {
  let pendingSeconds = 0;
  return {
    reset() { pendingSeconds = 0; },
    pending: () => pendingSeconds,
    take(dtSeconds) {
      const dt = Number(dtSeconds);
      if (!Number.isFinite(dt) || dt <= 0) return 0;
      pendingSeconds += dt;
      const wanted = pendingSeconds * speedMps;
      if (wanted + 1e-9 < minStepM) return 0;
      // Above the per-tick cap, drop the excess time instead of banking it for
      // a later burst; every emitted chunk stays inside the small-step range.
      if (wanted > maxStepM) {
        pendingSeconds = 0;
        return maxStepM;
      }
      const meters = Math.max(minStepM, wanted);
      pendingSeconds = Math.max(0, pendingSeconds - meters / speedMps);
      return meters;
    },
  };
}

function targetButtonId(target) {
  if (!target || typeof target.closest !== 'function') return null;
  const el = target.closest('button[id]');
  return el ? el.id : null;
}

function controlIdFrom(target, controls) {
  if (!target || typeof target.closest !== 'function' || !controls) return null;
  const el = target.closest('button[id]');
  return el && controls[el.id] === el ? el.id : null;
}

export function createStepHoldController({
  doc, win, controls, gate,
  advance = null,
  onStart = null,
  onStop = null,
  delayMs = STEP_HOLD.delayMs,
  meter = createStepHoldMeter(),
} = {}) {
  let press = null;
  let suppressClick = false;
  let lastSnapshot = null;
  let lastReason = null;
  let moved = 0;

  // Observe the pinned press gate without changing its decisions. A step hold
  // starts only for a press that the gate accepted; a second finger on step is
  // rejected so two hold clocks can never race.
  if (gate && typeof gate.pointerDown === 'function') {
    const originalDown = gate.pointerDown;
    gate.pointerDown = function (id, pointerId) {
      if (id === 'step' && press && press.pointerId !== pointerId) return false;
      const ok = originalDown.call(this, id, pointerId);
      if (id === 'step' && press && press.pointerId === pointerId) {
        if (ok) press.accepted = true;
        else cancel('rejected');
      }
      return ok;
    };
  }

  function stopBlocked(reason) {
    if (typeof onStop === 'function') onStop({reason, cancelled: true});
  }

  function cancel(reason) {
    if (!press) return false;
    const p = press;
    const held = p.held;
    press = null;
    meter.reset();
    lastReason = reason;
    if (gate && typeof gate.pointerCancel === 'function') gate.pointerCancel(p.pointerId);
    if (held || p.accepted) suppressClick = true;
    if (held) {
      stopBlocked(reason);
      return true;
    }
    return false;
  }

  function releasePress(pointerId) {
    if (!press || press.pointerId !== pointerId) return false;
    const p = press;
    press = null;
    meter.reset();
    if (p.held) {
      suppressClick = true;
      lastReason = 'release';
      if (typeof onStop === 'function') onStop({reason: 'release', cancelled: false});
    }
    return true;
  }

  function stopReason(snapshot) {
    if (snapshot) {
      if (snapshot.phase === 'encounter') return 'enemy';
      if (snapshot.walkPhase === 'atGate' || snapshot.walkPhase === 'done') return 'soft-stop';
      if (snapshot.canEnterBranch) return 'branch';
      if (!press.startedOnBranch && snapshot.onBranch) return 'branch';
    }
    if (!gate || typeof gate.isActionable !== 'function' || !gate.isActionable('step')) return 'soft-stop';
    return null;
  }

  function onPointerDown(e) {
    const targetId = targetButtonId(e && e.target);
    if (!targetId) return;
    if (press) {
      // Any other button (reset, branch, workshop door...) stops immediately.
      if (targetId !== 'step' || controlIdFrom(e.target, controls) !== 'step') cancel('other-control');
      return;
    }
    if (targetId !== 'step' || controlIdFrom(e && e.target, controls) !== 'step') return;
    if (!gate || typeof gate.isActionable !== 'function' || !gate.isActionable('step')) return;
    suppressClick = false;
    press = {
      pointerId: e.pointerId ?? 1,
      elapsedMs: 0,
      held: false,
      accepted: false,
      startedOnBranch: false,
    };
    meter.reset();
    // The gate still owns settle/quiet rejection; the wrapper above observes
    // it. Do not start a hold whose press was never accepted.
    if (gate && typeof gate.isSettled === 'function' && !gate.isSettled('step')) cancel('not-settled');
  }

  function onPointerUp(e) {
    const pointerId = e && e.pointerId !== undefined ? e.pointerId : 1;
    if (press && press.pointerId === pointerId) releasePress(pointerId);
  }

  function onPointerCancel(e) {
    const pointerId = e && e.pointerId !== undefined ? e.pointerId : 1;
    if (press && press.pointerId === pointerId) cancel('cancel');
  }

  function onLostCapture(e) {
    const pointerId = e && e.pointerId !== undefined ? e.pointerId : 1;
    if (press && press.pointerId === pointerId) cancel('lost-capture');
  }

  function onBlur() {
    if (press) cancel('blur');
  }

  function onVisibility() {
    if (doc && doc.hidden && press) cancel('visibility');
  }

  function hasImmediateStop(e) {
    return Boolean(e && typeof e.stopImmediatePropagation === 'function');
  }

  function onClick(e) {
    const targetId = targetButtonId(e && e.target);
    if (!targetId) return;
    if (targetId === 'step' && controlIdFrom(e.target, controls) === 'step' && suppressClick) {
      // The held/cancelled press's trailing click is never a second 8 m launch.
      // A deliberate new pointer press clears this flag before its own click;
      // keyboard Enter is handled by the keydown path, not this click path.
      suppressClick = false;
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (hasImmediateStop(e)) e.stopImmediatePropagation();
      else if (typeof e.stopPropagation === 'function') e.stopPropagation();
      return;
    }
    if (targetId !== 'step' && press) cancel('other-action');
  }

  function onKeyDown(e) {
    if (!e || e.key !== 'Enter' || !press) return;
    const activeId = controlIdFrom(doc && doc.activeElement, controls);
    cancel('keyboard');
    if (activeId === 'step' || activeId === null) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (hasImmediateStop(e)) e.stopImmediatePropagation();
      else if (typeof e.stopPropagation === 'function') e.stopPropagation();
    }
  }

  function tick(dtSeconds, snapshot = null) {
    if (snapshot) lastSnapshot = snapshot;
    if (!press) return {held: false, meters: 0, stopped: false, reason: null};
    // Raw frame time is tested directly. Callers must pass the unclamped value;
    // clamping first would hide a long/resume frame instead of stopping here.
    if (isAbnormalStepFrame(dtSeconds)) {
      cancel('raw-frame');
      return {held: false, meters: 0, stopped: true, reason: 'raw-frame'};
    }
    const dt = Number(dtSeconds) || 0;
    const snap = lastSnapshot;
    if (!press.held) {
      press.elapsedMs += dt * 1000;
      if (press.elapsedMs < delayMs) return {held: false, meters: 0, stopped: false, reason: null};
      press.startedOnBranch = Boolean(snap && snap.onBranch);
      const reason = stopReason(snap);
      if (reason) {
        cancel(reason);
        return {held: false, meters: 0, stopped: true, reason};
      }
      press.held = true;
      press.elapsedMs = 0;
      meter.reset();
      if (typeof onStart === 'function') onStart({source: 'pointer'});
      return {held: true, meters: 0, stopped: false, reason: null};
    }
    const reason = stopReason(snap);
    if (reason) {
      cancel(reason);
      return {held: false, meters: 0, stopped: true, reason};
    }
    const meters = meter.take(dt);
    if (meters > 0) {
      moved += meters;
      if (typeof advance === 'function') advance(meters, {snapshot: snap});
    }
    return {held: true, meters, stopped: false, reason: null};
  }

  function sync(snapshot, plan = null) {
    lastSnapshot = snapshot;
    if (!press) return {held: false, stopped: false, reason: null};
    const stepPlan = plan && plan.buttons ? plan.buttons.step : null;
    if (!press.held) {
      if ((stepPlan && (!stepPlan.visible || !stepPlan.enabled)) ||
          (gate && typeof gate.isActionable === 'function' && !gate.isActionable('step'))) {
        cancel('soft-stop');
        return {held: false, stopped: false, reason: 'soft-stop'};
      }
      return {held: false, stopped: false, reason: null};
    }
    const reason = stopReason(snapshot) || (stepPlan && (!stepPlan.visible || !stepPlan.enabled) ? 'soft-stop' : null);
    if (reason) {
      cancel(reason);
      return {held: false, stopped: true, reason};
    }
    return {held: true, stopped: false, reason: null};
  }

  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('pointerdown', onPointerDown, true);
    win.addEventListener('pointerup', onPointerUp, true);
    win.addEventListener('pointercancel', onPointerCancel, true);
    win.addEventListener('lostpointercapture', onLostCapture, true);
    win.addEventListener('click', onClick, true);
    win.addEventListener('keydown', onKeyDown, true);
    win.addEventListener('blur', onBlur);
  }
  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', onVisibility, true);
    doc.addEventListener('lostpointercapture', onLostCapture, true);
  }

  return {
    tick, sync, cancel,
    isHolding: () => Boolean(press && press.held),
    isPressed: () => Boolean(press),
    state: () => ({
      pressed: Boolean(press),
      held: Boolean(press && press.held),
      accepted: Boolean(press && press.accepted),
      elapsedMs: press ? press.elapsedMs : 0,
      pointerId: press ? press.pointerId : null,
      suppressClick,
      lastReason,
      moved,
    }),
  };
}
