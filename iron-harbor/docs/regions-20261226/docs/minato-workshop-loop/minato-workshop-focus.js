// Keyboard-only focus recovery for the B (3D) workshop trial.
//
// The shared trial disables a button right after a successful action. In a
// real browser that drops focus from the disabled control to BODY, so keyboard
// users lose their place inside the modal. This helper moves focus only for a
// keyboard activation, only to the existing control that naturally continues
// the same trial inside the B dialog, and only with preventScroll. Pointer /
// touch activation never moves focus, so repeated taps at the same position
// hit the same (now disabled) control and cannot amplify into the next action.
//
// A held activation key is latched until keyup: even if the target moves focus
// to confirm/close, the same physical Enter/Space press cannot chain into the
// next destructive or confirming action. Native button activation is left to
// the browser; this module never synthesizes clicks, timers, storage or DOM.

export const WORKSHOP3D_FOCUS_TARGETS = Object.freeze({
  // 仮置き -> enabled 装着確定, or 元に戻す when confirm is unavailable.
  stage: Object.freeze(['ws3dConfirmArmorBtn', 'ws3dUnstageArmorBtn']),
  // 取消 -> 仮置き.
  unstage: Object.freeze(['ws3dStageArmorBtn']),
  // 確定後 -> 工房を閉じる (the existing close button; no new button).
  confirm: Object.freeze(['ws3dCloseBtn']),
});

export function activationKeyOf(event) {
  if (!event || typeof event !== 'object') return null;
  if (event.key === 'Enter') return 'Enter';
  if (event.key === ' ' || event.key === 'Spacebar' || event.key === 'Space') return 'Space';
  if (event.key == null && event.code === 'Space') return 'Space';
  return null;
}

export function nextWorkshopFocusTarget(action, isEnabled) {
  const ids = WORKSHOP3D_FOCUS_TARGETS[action];
  if (!ids || typeof isEnabled !== 'function') return null;
  return ids.find(id => Boolean(isEnabled(id))) || null;
}

export function createWorkshopFocusRecovery({win, isOpen, resolve, dialog} = {}) {
  if (!win || typeof win.addEventListener !== 'function') {
    throw new TypeError('win.addEventListener is required');
  }
  if (typeof isOpen !== 'function' || typeof resolve !== 'function') {
    throw new TypeError('isOpen and resolve are required');
  }
  const held = new Set();
  let keyboardIntent = false;

  function reject(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
  }

  function onKeyDown(event) {
    const key = activationKeyOf(event);
    if (!key) return;
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    keyboardIntent = true;
    // Repeat or a second keydown before keyup of the same physical key:
    // never let it activate the newly focused confirm/close control.
    if (event.repeat || held.has(key)) {
      if (isOpen()) reject(event);
      return;
    }
    held.add(key);
  }

  function onKeyUp(event) {
    const key = activationKeyOf(event);
    if (key) held.delete(key);
  }

  function onPointer() {
    keyboardIntent = false;
  }

  function onBlur() {
    held.clear();
  }

  win.addEventListener('keydown', onKeyDown, true);
  win.addEventListener('keyup', onKeyUp, true);
  win.addEventListener('pointerdown', onPointer, true);
  win.addEventListener('mousedown', onPointer, true);
  win.addEventListener('touchstart', onPointer, true);
  win.addEventListener('blur', onBlur);

  function resolveEnabled(id) {
    const el = resolve(id);
    if (!el || el.disabled || el.hidden) return null;
    const root = typeof dialog === 'function' ? dialog() : null;
    if (root && typeof root.contains === 'function' && !root.contains(el)) return null;
    return el;
  }

  function afterAction(action, ok, event) {
    if (!ok || !isOpen()) return null;
    if (!keyboardIntent) return null;
    const detail = event && event.detail;
    if (detail !== undefined && detail !== 0) return null;
    const id = nextWorkshopFocusTarget(action, targetId => Boolean(resolveEnabled(targetId)));
    if (!id) return null;
    const el = resolveEnabled(id);
    if (!el || typeof el.focus !== 'function') return null;
    el.focus({preventScroll: true});
    return id;
  }

  return {
    afterAction,
    isKeyHeld: key => held.has(key),
    lastInput: () => (keyboardIntent ? 'keyboard' : 'pointer'),
  };
}
