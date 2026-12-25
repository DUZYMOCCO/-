// Minato-loop prototype (private playtest, not connected to the main game).
// Input, contextual-control and focus rules. No DOM globals are read here so
// the same decisions can be regression-tested in Node. DOM wiring lives in
// createMinatoInteractions(), which receives the document/window objects.

export const INPUT = Object.freeze({
  // A newly shown/enabled button only accepts a pointer press after this quiet
  // period, so a held attack or same-coordinate mashing cannot spill into the
  // collect / retreat control that appears in its place.
  settleMs: 280,
  // A pointer click must belong to a press that was accepted on the same
  // actionability generation and released on the same control.
  clickWindowMs: 1500,
});

export const BUTTON_IDS = Object.freeze([
  'forkGo', 'step', 'stageBtn', 'runBtn', 'returnBtn', 'resetBtn',
  'branchEnter', 'branchRetreat', 'fightMain', 'fightSecondary', 'collectBtn',
]);

// Everything the renderer needs for hidden/disabled state, derived only from
// the flow snapshot. During the encounter only the combat controls (plus the
// always-available reset) stay on screen so the 3D view and the few operations
// that matter share the small landscape viewport.
export function controlPlan(s) {
  const enc = s.phase === 'encounter';
  const e = s.enemy;
  const alive = Boolean(enc && e && e.hp > 0);
  const c = s.collectible;
  const canCollect = Boolean(s.onBranch && enc && c && c.available && !s.collected);
  const done = Boolean(s.onBranch && enc && s.collected);
  const fork = Number.isFinite(s.branch?.fork) ? s.branch.fork : Infinity;
  const notFinished = s.walkPhase !== 'atGate' && s.walkPhase !== 'done';
  const mainOrApproach = !s.onBranch || s.phase === 'approach';
  const atFork = !s.onBranch && s.walkPhase === 'outbound' &&
    s.distance < fork - 1e-6 && s.distance <= fork + 1;

  const buttons = {
    forkGo: {visible: !s.onBranch, enabled: atFork},
    step: {visible: mainOrApproach, enabled: !enc && notFinished},
    stageBtn: {visible: !s.onBranch, enabled: !s.onBranch && notFinished},
    runBtn: {visible: mainOrApproach, enabled: !enc && notFinished},
    returnBtn: {visible: !s.onBranch, enabled: Boolean(s.canReturn)},
    resetBtn: {visible: true, enabled: true},
    branchEnter: {visible: Boolean(!s.onBranch && s.canEnterBranch), enabled: Boolean(s.canEnterBranch)},
    branchRetreat: {visible: Boolean(s.onBranch), enabled: Boolean(s.onBranch)},
    fightMain: {visible: alive, enabled: alive},
    fightSecondary: {visible: alive, enabled: alive},
    collectBtn: {visible: canCollect, enabled: canCollect},
  };
  return {
    buttons,
    branchControls: {visible: Boolean(s.onBranch || s.canEnterBranch)},
    collectSlot: {visible: Boolean(canCollect || done), state: canCollect ? 'ready' : done ? 'done' : 'off'},
    collectedLabel: {visible: done},
  };
}

export function actionableMap(plan) {
  const out = {};
  for (const id of BUTTON_IDS) out[id] = Boolean(plan.buttons[id].visible && plan.buttons[id].enabled);
  return out;
}

// The single meaningful "next operation" for Enter and for focus recovery.
// Only visible, enabled controls can be returned. Reset is the only next
// operation after the loop reaches Shio (done); hidden/disabled route buttons
// are never chosen.
export function primaryActionId(s) {
  if (!s) return null;
  const p = controlPlan(s).buttons;
  const pick = (...ids) => ids.find(id => p[id] && p[id].visible && p[id].enabled) || null;
  if (s.phase === 'encounter') {
    return pick('collectBtn', 'fightMain', 'branchRetreat', 'resetBtn');
  }
  if (s.onBranch) {
    if (s.phase === 'approach') return pick('step', 'runBtn', 'branchRetreat', 'resetBtn');
    return pick('branchRetreat', 'runBtn', 'step', 'resetBtn');
  }
  if (s.canEnterBranch && !s.collected) return pick('branchEnter', 'forkGo', 'stageBtn');
  if (s.walkPhase === 'outbound') return pick('forkGo', 'stageBtn', 'runBtn');
  if (s.walkPhase === 'atGate') return pick('returnBtn', 'resetBtn');
  if (s.walkPhase === 'return') return pick('stageBtn', 'runBtn', 'resetBtn');
  return pick('resetBtn');
}

// Press/click gate.
// - pointerDown is accepted only after the control has been actionable and
//   visible for settleMs; a press that began before the control appeared (or
//   during the quiet period) never produces a click token.
// - pointerUp remembers a matching press on the same actionability generation.
// - allowClick for a pointer click requires that released token; keyboard
//   activation (detail 0) is allowed as soon as the control is actionable,
//   because held Enter is handled separately by the keydown repeat guard.
export function createControlGate({settleMs = INPUT.settleMs, clickWindowMs = INPUT.clickWindowMs} = {}) {
  let clock = 0, generation = 0;
  const states = new Map();
  const presses = new Map();
  const releases = new Map();

  function dropStale() {
    for (const [pointerId, p] of presses) {
      const st = states.get(p.id);
      if (!st || !st.actionable || st.gen !== p.gen) presses.delete(pointerId);
    }
    for (const [id, r] of releases) {
      const st = states.get(id);
      if (!st || !st.actionable || st.gen !== r.gen) releases.delete(id);
    }
  }

  return {
    settleMs,
    advance(ms) { clock += Math.max(0, Number(ms) || 0); },
    now: () => clock,
    sync(actionable = {}) {
      for (const [id, on] of Object.entries(actionable)) {
        const prev = states.get(id);
        const next = Boolean(on);
        if (!prev) {
          states.set(id, {actionable: next, since: clock, gen: next ? ++generation : 0});
        } else if (next && !prev.actionable) {
          states.set(id, {actionable: true, since: clock, gen: ++generation});
        } else if (!next && prev.actionable) {
          states.set(id, {actionable: false, since: clock, gen: prev.gen});
        }
      }
      dropStale();
    },
    isActionable(id) { return Boolean(states.get(id)?.actionable); },
    isSettled(id) {
      const st = states.get(id);
      return Boolean(st && st.actionable && clock - st.since >= settleMs);
    },
    pointerDown(id, pointerId) {
      const st = states.get(id);
      if (!st || !st.actionable) return false;
      if (clock - st.since < settleMs) return false;
      if (presses.has(pointerId)) return false;
      presses.set(pointerId, {id, gen: st.gen, at: clock});
      releases.delete(id);
      return true;
    },
    pointerUp(id, pointerId) {
      const p = presses.get(pointerId);
      if (!p) return false;
      presses.delete(pointerId);
      const st = states.get(id);
      if (!st || !st.actionable || st.gen !== p.gen || p.id !== id) return false;
      releases.set(id, {gen: st.gen, at: clock});
      return true;
    },
    pointerCancel(pointerId) { presses.delete(pointerId); },
    allowClick(id, detail) {
      const st = states.get(id);
      if (!st || !st.actionable) return false;
      if (!detail) return true; // keyboard or programmatic Enter activation
      if (clock - st.since < settleMs) return false;
      const r = releases.get(id);
      if (!r || r.gen !== st.gen || clock - r.at > clickWindowMs) return false;
      releases.delete(id);
      return true;
    },
  };
}

function controlIdFrom(target, controls) {
  if (!target) return null;
  if (typeof target.closest === 'function') {
    const el = target.closest('button[id]');
    return el && controls[el.id] === el ? el.id : null;
  }
  return target.id && controls[target.id] === target ? target.id : null;
}

// Wires the controls' pointer/click/Enter/focus behaviour with the gate above.
// `handlers` supplies the game actions:
//   forkGo, step, stageBtn, runBtn, returnBtn, resetBtn, branchEnter,
//   branchRetreat, collectBtn, fightSecondary, fightMain (keyboard pulse),
//   fightMainStart / fightMainStop (continuous pointer hold).
export function createMinatoInteractions({
  doc, win, controls, handlers = {},
  settleMs = INPUT.settleMs, clickWindowMs = INPUT.clickWindowMs,
} = {}) {
  const gate = createControlGate({settleMs, clickWindowMs});
  let lastSnapshot = null;
  let lastFocusedId = null;
  let activePointer = null;
  let lastRecovery = null;

  function focusEl(id) {
    const el = controls[id];
    if (!el) return;
    if (typeof el.focus === 'function') {
      try { el.focus({preventScroll: true}); } catch { el.focus(); }
    }
    lastFocusedId = id;
  }
  const clearFocusMemory = () => { lastFocusedId = null; };

  function sync(snapshot, plan) {
    lastSnapshot = snapshot;
    const actionable = actionableMap(plan);
    gate.sync(actionable);
    lastRecovery = null;
    // Focus recovery only when the control that had focus stopped being a
    // meaningful operation (hidden or disabled by the new state). The browser
    // may have already dropped focus to BODY; either way the next operation is
    // the single primary control, never BODY and never an unrelated button.
    if (lastFocusedId) {
      const from = lastFocusedId;
      if (controls[from] && !actionable[from]) {
        const targetId = primaryActionId(snapshot);
        if (targetId && actionable[targetId] && controls[targetId]) {
          focusEl(targetId);
          lastRecovery = {from, to: targetId};
        } else {
          lastFocusedId = null;
          if (doc.activeElement === controls[from] && typeof controls[from].blur === 'function') controls[from].blur();
          lastRecovery = {from, to: null};
        }
      }
    }
    return {actionable, recovery: lastRecovery};
  }

  function activate(id, detail) {
    if (!controls[id]) return false;
    if (!gate.allowClick(id, detail)) return false;
    focusEl(id);
    // A pointer press on the main gun already fired through fightMainStart;
    // only a keyboard click / one-shot activation needs the pulse handler.
    if (id === 'fightMain' && detail) return true;
    const fn = handlers[id];
    if (typeof fn === 'function') fn({source: detail ? 'pointer' : 'key', detail});
    return true;
  }

  function onPointerDown(e) {
    const id = controlIdFrom(e?.target, controls);
    if (!id) { clearFocusMemory(); return; }
    const pointerId = e.pointerId ?? 1;
    if (!gate.pointerDown(id, pointerId)) return;
    lastFocusedId = id;
    if (id === 'fightMain') {
      activePointer = pointerId;
      if (typeof handlers.fightMainStart === 'function') handlers.fightMainStart({source: 'pointer'});
    }
  }
  function releasePointer(e, cancelled) {
    const id = controlIdFrom(e?.target, controls);
    const pointerId = e?.pointerId ?? 1;
    if (cancelled) gate.pointerCancel(pointerId);
    else gate.pointerUp(id, pointerId);
    if (activePointer === pointerId) {
      activePointer = null;
      if (typeof handlers.fightMainStop === 'function') handlers.fightMainStop({source: 'pointer', cancelled});
    }
  }
  function onPointerUp(e) { releasePointer(e, false); }
  function onPointerCancel(e) { releasePointer(e, true); }
  function onLostCapture(e) { releasePointer(e, true); }
  function onBlur() {
    if (activePointer !== null) {
      gate.pointerCancel(activePointer);
      activePointer = null;
      if (typeof handlers.fightMainStop === 'function') handlers.fightMainStop({source: 'blur', cancelled: true});
    }
  }
  function onClick(e) {
    const id = controlIdFrom(e?.target, controls);
    if (!id) return;
    activate(id, e.detail);
    // The gate owns activation; suppress the browser default / duplicate
    // propagation so a blocked click can never fall through to another path.
    if (typeof e.preventDefault === 'function') e.preventDefault();
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
  }
  function onKeyDown(e) {
    if (!e || e.key !== 'Enter' || e.isComposing) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.repeat) {
      // Held Enter: never re-activate a control or synthesize native clicks.
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
      return;
    }
    const activeId = controlIdFrom(doc.activeElement, controls);
    let targetId = null;
    if (activeId && gate.isActionable(activeId)) targetId = activeId;
    else if (lastSnapshot) {
      const primary = primaryActionId(lastSnapshot);
      if (primary && gate.isActionable(primary)) targetId = primary;
    }
    if (!targetId) return;
    if (typeof e.preventDefault === 'function') e.preventDefault();
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    activate(targetId, 0);
  }
  function onFocusIn(e) {
    const id = controlIdFrom(e?.target, controls);
    if (id) lastFocusedId = id;
    else if (e?.target && e.target !== doc.body && e.target !== doc.documentElement) clearFocusMemory();
  }
  function onVisibility() {
    if (doc.hidden) onBlur();
  }

  if (doc?.addEventListener) {
    doc.addEventListener('pointerdown', onPointerDown, true);
    doc.addEventListener('lostpointercapture', onLostCapture, true);
    doc.addEventListener('click', onClick, true);
    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('focusin', onFocusIn, true);
    doc.addEventListener('visibilitychange', onVisibility, true);
  }
  if (win?.addEventListener) {
    win.addEventListener('pointerup', onPointerUp, true);
    win.addEventListener('pointercancel', onPointerCancel, true);
    win.addEventListener('blur', onBlur);
  }

  return {
    gate, sync, activate,
    state: () => ({lastFocusedId, activePointer, recovery: lastRecovery}),
  };
}
