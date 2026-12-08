// スマホ式 360° バーチャルアナログレバー（フリーラン対応）
// - 指の倒し方向そのままの 360° 連続移動（デッドゾーン付き）
// - 浅い倒し = 連続速度の歩き、深い倒し（>= sprintThreshold）= 自動フリーラン（走り）
// - pointerId 単位でトラッキングするため、右手のカメラ回転・ジャンプ・技ボタンと完全同時操作可能

/**
 * 中心からのピクセル差分 (dx, dy) をアナログ移動ベクトルへ変換する純粋関数。
 * 画面座標系（右=+X, 下=+Y）を受け取り、ゲーム移動入力（右=+x, 前進[上]=+y）を返す。
 */
export function computeJoystickVector(dx, dy, maxRadius = 46, opts = {}) {
  const radius = Math.max(8, Number(maxRadius) || 46);
  const deadZone = Number.isFinite(opts.deadZone) ? opts.deadZone : 0.12;
  const sprintThreshold = Number.isFinite(opts.sprintThreshold) ? opts.sprintThreshold : 0.78;

  const dist = Math.hypot(dx, dy);
  if (!Number.isFinite(dist) || dist <= 1e-6) {
    return { x: 0, y: 0, magnitude: 0, sprint: false, knobX: 0, knobY: 0 };
  }

  const clampedDist = Math.min(dist, radius);
  const rawNorm = clampedDist / radius;
  const dirX = dx / dist;
  const dirY = dy / dist;
  const knobX = dirX * clampedDist;
  const knobY = dirY * clampedDist;

  if (rawNorm < deadZone) {
    return { x: 0, y: 0, magnitude: 0, sprint: false, knobX, knobY };
  }

  // デッドゾーン外を 0..1 へ滑らかにリマップ
  const mag = Math.min(1, (rawNorm - deadZone) / Math.max(1e-4, 1 - deadZone));
  return {
    x: dirX * mag,
    y: -dirY * mag, // 画面上方向（dy < 0）が前進（+y）
    magnitude: mag,
    sprint: rawNorm >= sprintThreshold,
    knobX,
    knobY,
  };
}

/**
 * DOM 要素（タッチ領域・ベースリング・ノブ）にバーチャルレバーを接続する。
 * @returns {{ state: { x:number, y:number, magnitude:number, sprint:boolean, active:boolean }, reset: () => void, destroy: () => void }}
 */
export function attachVirtualJoystick(zoneEl, baseEl, knobEl, opts = {}) {
  const maxRadius = Number(opts.maxRadius) || 46;
  const onInteract = typeof opts.onInteract === 'function' ? opts.onInteract : null;
  const state = { x: 0, y: 0, magnitude: 0, sprint: false, active: false };

  let activePointerId = null;
  let originX = 0;
  let originY = 0;

  function applyVisual(knobX, knobY, active, sprinting) {
    if (knobEl) {
      knobEl.style.transform = `translate3d(${knobX.toFixed(1)}px, ${knobY.toFixed(1)}px, 0)`;
      knobEl.classList.toggle('active', active);
      knobEl.classList.toggle('sprinting', active && sprinting);
    }
    if (baseEl) {
      baseEl.classList.toggle('active', active);
      baseEl.classList.toggle('sprinting', active && sprinting);
    }
  }

  function reset() {
    activePointerId = null;
    state.x = 0;
    state.y = 0;
    state.magnitude = 0;
    state.sprint = false;
    state.active = false;
    applyVisual(0, 0, false, false);
  }

  function updateFromClient(clientX, clientY) {
    const res = computeJoystickVector(clientX - originX, clientY - originY, maxRadius, opts);
    state.x = res.x;
    state.y = res.y;
    state.magnitude = res.magnitude;
    state.sprint = res.sprint;
    state.active = true;
    applyVisual(res.knobX, res.knobY, true, res.sprint);
  }

  function onPointerDown(e) {
    if (activePointerId !== null) return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (onInteract) onInteract();

    activePointerId = e.pointerId;
    if (typeof zoneEl.setPointerCapture === 'function') {
      try { zoneEl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    }
    // ベースリング中心を基準点にする（リング上のどこを触っても即座にその方向へ倒せる）
    const rect = (baseEl || zoneEl).getBoundingClientRect();
    originX = rect.left + rect.width * 0.5;
    originY = rect.top + rect.height * 0.5;
    updateFromClient(e.clientX, e.clientY);
  }

  function onPointerMove(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    e.preventDefault();
    updateFromClient(e.clientX, e.clientY);
  }

  function onPointerEnd(e) {
    if (activePointerId === null || e.pointerId !== activePointerId) return;
    e.preventDefault();
    if (typeof zoneEl.releasePointerCapture === 'function') {
      try { zoneEl.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    }
    reset();
  }

  zoneEl.addEventListener('pointerdown', onPointerDown, { passive: false });
  zoneEl.addEventListener('pointermove', onPointerMove, { passive: false });
  zoneEl.addEventListener('pointerup', onPointerEnd, { passive: false });
  zoneEl.addEventListener('pointercancel', onPointerEnd, { passive: false });
  window.addEventListener('blur', reset);

  return {
    state,
    reset,
    destroy() {
      zoneEl.removeEventListener('pointerdown', onPointerDown);
      zoneEl.removeEventListener('pointermove', onPointerMove);
      zoneEl.removeEventListener('pointerup', onPointerEnd);
      zoneEl.removeEventListener('pointercancel', onPointerEnd);
      window.removeEventListener('blur', reset);
      reset();
    },
  };
}
