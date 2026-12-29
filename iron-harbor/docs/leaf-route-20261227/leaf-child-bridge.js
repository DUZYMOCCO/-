// 既存の葉の海の子画面（朱の落ち葉の海／黄金の落ち葉の海）へ、
// 本編と同じ車・装甲を「あとから」重ねるための小さな橋渡し。
//
// 既存の子画面・美術・走行試作のファイルは 1 バイトも変えない。
// 子シーンが公開している host（__leafOceanHost）のうち、
// - host.car.update（既存の buildCart が返す更新関数）を包み、carState の装甲・車台・前面を
//   本編の driveProfile と同じ値に固定する（見た目の絵は既存の装甲板・浅瀬艇・ラムのまま）。
// - host.drive.odometer を短距離上限（SHORT_DRIVE_LIMIT_M）まで数え、上限に近づいたら
//   制動距離を先読みして進行方向と逆のキーを押し、上限付近で止める。
// 子シーンの位置・セーブ・本編の状態には触れない。DOM / WebGL に依存しない部分は Node で検査できる。

import {
  SHORT_DRIVE_LIMIT_M,
  LEAF_DRIVE_KEYS,
  normalizeVehicle,
  createShortDrive,
  observeShortDrive,
  shortDriveBrakeDistance,
} from './leaf-short-drive.js';

export {SHORT_DRIVE_LIMIT_M};

export function readLeafDrive(host) {
  const drive = host?.drive ?? host?.loop?.drive ?? null;
  if (!drive || typeof drive !== 'object') return null;
  return drive;
}

function appendListener(list, target, type, fn, capture) {
  if (!target || typeof target.addEventListener !== 'function') return;
  target.addEventListener(type, fn, capture === true);
  list.push([target, type, fn, capture === true]);
}

function dispatchKeyUp(win, code) {
  const Ctor = win?.KeyboardEvent ?? globalThis.KeyboardEvent;
  if (!Ctor || typeof win?.dispatchEvent !== 'function') return false;
  try {
    win.dispatchEvent(new Ctor('keyup', {code, bubbles: true}));
    return true;
  } catch {
    return false;
  }
}

// 子シーンの host を取り付ける。返る handle は車両値・短距離状態・後始末を持つ。
export function attachLeafDrive(host, options = {}) {
  if (!host || typeof host !== 'object') return null;
  const vehicle = normalizeVehicle(options.vehicle);
  const limit = Number(options.limit) > 0 ? Number(options.limit) : SHORT_DRIVE_LIMIT_M;
  const win = options.win ?? globalThis;
  const doc = options.doc ?? win?.document ?? null;
  const car = host.car;
  const initialDrive = readLeafDrive(host);
  let shortDrive = createShortDrive(limit, Number(initialDrive?.odometer) || 0);

  // ---- 1) 既存の車体更新へ、本編と同じ装甲・車台・前面を渡す ----------------------
  let restoreCar = null;
  if (car && typeof car.update === 'function') {
    const originalUpdate = car.update;
    car.update = function updateWithMainVehicle(state) {
      return originalUpdate.call(car, {
        ...(state && typeof state === 'object' ? state : {}),
        armor: vehicle.armor,
        chassis: vehicle.chassis,
        front: vehicle.front === 'none' ? '' : vehicle.front,
      });
    };
    restoreCar = () => { car.update = originalUpdate; };
  }

  // Full routes already enforce their own physical road end, independently of odometer.
  if(options.vehicleOnly===true){
    return {vehicle:Object.freeze({...vehicle}),limit:null,host,shortDrive:null,
      sample:()=>null,dispose(){restoreCar?.();restoreCar=null;}};
  }

  // ---- 2) 短距離上限に達したら、子画面の手動入力と自動走行を止める -----------------
  const listeners = [];
  let released = false;
  let braking = false;
  let brakeCode = null;
  let dispatchingBrake = false;
  let dispatchingPointer = false;
  let lastPointerId = null;
  const canvas = typeof doc?.querySelector === 'function'
    ? (doc.querySelector('#maple-view') ?? doc.querySelector('#ginkgo-view'))
    : null;
  // 制動距離は赤（紅楓）と金（銀杏）で減速度が違う。呼び出し側の指定を優先し、
  // 無ければ子画面の id か host の drive 形から判定する（既定は紅楓）。
  let kind = options.kind === 'maple' || options.kind === 'ginkgo' ? options.kind : null;
  if (!kind && typeof doc?.querySelector === 'function') {
    if (doc.querySelector('#ginkgo-view')) kind = 'ginkgo';
    else if (doc.querySelector('#maple-view')) kind = 'maple';
  }
  if (!kind) {
    const initial = readLeafDrive(host);
    kind = initial && Object.hasOwn(initial, 'x') && !Object.hasOwn(initial, 't') ? 'ginkgo' : 'maple';
  }

  function blockKey(event) {
    if (dispatchingBrake) return;
    if (!shortDrive.reached && !braking) return;
    if (!LEAF_DRIVE_KEYS.includes(event?.code)) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    else if (typeof event.stopPropagation === 'function') event.stopPropagation();
  }

  // 上限付近で止めるための制動（既存の子画面の S / W キーへ合成 keydown を送る）。
  // 進行方向の逆キーを使う。既存ファイルの走行ロジックは変えず、通常のブレーキ入力として扱わせる。
  function dispatchBrake(type, code = 'KeyS') {
    const Ctor = win?.KeyboardEvent ?? globalThis.KeyboardEvent;
    if (!Ctor || typeof win?.dispatchEvent !== 'function') return false;
    dispatchingBrake = true;
    try {
      win.dispatchEvent(new Ctor(type, {code, bubbles: true}));
      return true;
    } catch {
      return false;
    } finally {
      dispatchingBrake = false;
    }
  }
  function rememberPointer(event) {
    if (event && event.pointerId !== undefined) lastPointerId = event.pointerId;
  }
  function cancelPointer(pointerId) {
    if (pointerId === null || pointerId === undefined) return false;
    if (dispatchingPointer) return false;
    const PointerCtor = win?.PointerEvent ?? globalThis.PointerEvent;
    if (!canvas || !PointerCtor || typeof canvas.dispatchEvent !== 'function') return false;
    dispatchingPointer = true;
    try {
      canvas.dispatchEvent(new PointerCtor('pointercancel', {pointerId, bubbles: true}));
      return true;
    } catch {
      return false;
    } finally {
      dispatchingPointer = false;
    }
  }
  // 指がキャンバス外（案内文・ボタン・親画面）で離れた場合も、子画面の
  // ドラッグ入力（stick）が残らないよう、子キャンバスへ pointercancel を届ける。
  function endPointer(event) {
    if (dispatchingPointer) return;
    const id = event?.pointerId !== undefined ? event.pointerId : lastPointerId;
    if (id === null || id === undefined) return;
    cancelPointer(id);
    if (lastPointerId === id) lastPointerId = null;
  }
  function blockPointer(event) {
    if (!shortDrive.reached && !braking) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    else if (typeof event.stopPropagation === 'function') event.stopPropagation();
  }
  function releaseAllInputs() {
    releaseInputs();
  }
  function onVisibilityChange() {
    let hidden = false;
    try { hidden = !!(doc?.hidden ?? win?.document?.hidden); } catch {}
    if (hidden) releaseAllInputs();
  }
  appendListener(listeners, win, 'keydown', blockKey, true);
  if (doc && doc !== win) appendListener(listeners, doc, 'keydown', blockKey, true);
  // フォーカス喪失・ページ離脱・非表示では keyup/pointerup が届かないことがあるため、
  // 押しっぱなしのキー・ドラッグ・自動走行をここで明示的に解放する。
  appendListener(listeners, win, 'blur', releaseAllInputs, true);
  appendListener(listeners, win, 'pagehide', releaseAllInputs, true);
  if (doc) appendListener(listeners, doc, 'visibilitychange', onVisibilityChange, true);
  const pointerTarget = doc ?? win;
  appendListener(listeners, pointerTarget, 'pointerdown', rememberPointer, true);
  appendListener(listeners, pointerTarget, 'pointermove', rememberPointer, true);
  appendListener(listeners, pointerTarget, 'pointermove', blockPointer, true);
  appendListener(listeners, pointerTarget, 'pointerdown', blockPointer, true);
  appendListener(listeners, pointerTarget, 'pointerup', endPointer, true);
  appendListener(listeners, pointerTarget, 'pointercancel', endPointer, true);
  appendListener(listeners, pointerTarget, 'lostpointercapture', endPointer, true);
  // 入口 iframe の外（親ページのボタン等）で指が離れても子画面の入力を解放する。
  const parentDocs = [];
  const rawParentDocs = Array.isArray(options.parentDocs)
    ? options.parentDocs
    : (options.parentDoc ? [options.parentDoc] : []);
  for (const targetDoc of rawParentDocs) {
    if (targetDoc && targetDoc !== pointerTarget && !parentDocs.includes(targetDoc)) parentDocs.push(targetDoc);
  }
  for (const targetDoc of parentDocs) {
    appendListener(listeners, targetDoc, 'pointerup', endPointer, true);
    appendListener(listeners, targetDoc, 'pointercancel', endPointer, true);
    appendListener(listeners, targetDoc, 'lostpointercapture', endPointer, true);
  }

  // ginkgo の「少し走る」ボタンは loop.pressRun を直接呼ぶので、上限後は false を返す。
  const loop = host.loop;
  let restoreLoop = null;
  if (loop && typeof loop.pressRun === 'function') {
    const originalPressRun = loop.pressRun;
    loop.pressRun = function pressRunWithinShortDrive() {
      if (shortDrive.reached) return false;
      return originalPressRun.call(loop);
    };
    restoreLoop = () => { loop.pressRun = originalPressRun; };
  }

  function releaseInputs() {
    for (const code of LEAF_DRIVE_KEYS) dispatchKeyUp(win, code);
    cancelPointer(lastPointerId);
    lastPointerId = null;
    // 合成ブレーキも含めて keyup を送ったので、こちらの保持状態も降ろす。
    braking = false;
    brakeCode = null;
    // 自動走行（ginkgo）が残っていれば、既存 loop の reduced 切替で auto だけ降ろす。
    const drive = readLeafDrive(host);
    if (drive?.auto && loop && typeof loop.setReduced === 'function') {
      try {
        loop.setReduced(true);
        loop.setReduced(false);
      } catch {}
    }
  }

  // 進行方向と逆のキー（前進中は S、後退中は W）で既存の子画面を制動する。
  function engageBrake(speed, release) {
    if (braking) return;
    const code = Number(speed) < 0 ? 'KeyW' : 'KeyS';
    if (release) releaseInputs();
    if (dispatchBrake('keydown', code)) {
      braking = true;
      brakeCode = code;
    }
  }
  function releaseBrake() {
    if (!braking) return;
    dispatchBrake('keyup', brakeCode ?? 'KeyS');
    braking = false;
    brakeCode = null;
  }

  function sample() {
    const drive = readLeafDrive(host);
    if (drive && Number.isFinite(Number(drive.odometer))) {
      shortDrive = observeShortDrive(shortDrive, Number(drive.odometer));
    }
    const speed = Number(drive?.speed);
    if (shortDrive.reached) {
      if (!released) {
        released = true;
        releaseInputs();
      }
      if (Number.isFinite(speed) && Math.abs(speed) > 0.05) {
        if (!braking) engageBrake(speed, false);
      } else {
        releaseBrake();
      }
    } else if (!braking && Number.isFinite(speed) && Math.abs(speed) > 0.05) {
      // 上限に達する前でも、残り距離が制動距離以内なら先に制動を始め、
      // 惰性で上限を大きく越えないようにする。停止位置は上限付近に収まる。
      if (shortDrive.remaining <= shortDriveBrakeDistance(speed, kind)) {
        engageBrake(speed, true);
      }
    } else if (braking && (!Number.isFinite(speed) || Math.abs(speed) <= 0.05)) {
      releaseBrake();
    }
    options.onState?.(shortDrive);
    return shortDrive;
  }

  // ---- 3) 子画面の更新に合わせて上限を数える（要求時だけ動く） ----------------------
  let disposed = false;
  let rafId = null;
  let timerId = null;
  const requestFrame = options.requestFrame
    ?? (typeof win?.requestAnimationFrame === 'function' ? fn => win.requestAnimationFrame(fn) : null);
  const cancelFrame = options.cancelFrame
    ?? (typeof win?.cancelAnimationFrame === 'function' ? id => win.cancelAnimationFrame(id) : null);
  const scheduleTimer = options.setTimeout ?? globalThis.setTimeout;
  const cancelTimer = options.clearTimeout ?? globalThis.clearTimeout;

  function tick() {
    if (disposed) return;
    sample();
    schedule();
  }
  function schedule() {
    if (disposed) return;
    if (requestFrame) rafId = requestFrame(tick);
    else if (typeof scheduleTimer === 'function') timerId = scheduleTimer(tick, 16);
  }

  sample();
  if (options.autoTick !== false) schedule();

  return {
    vehicle: Object.freeze({...vehicle}),
    limit,
    get shortDrive() { return shortDrive; },
    get host() { return host; },
    sample,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (braking) { dispatchBrake('keyup', brakeCode ?? 'KeyS'); braking = false; brakeCode = null; }
      if (rafId !== null && cancelFrame) { try { cancelFrame(rafId); } catch {} }
      if (timerId !== null && cancelTimer) { try { cancelTimer(timerId); } catch {} }
      for (const [target, type, fn, capture] of listeners) {
        try { target.removeEventListener(type, fn, capture); } catch {}
      }
      listeners.length = 0;
      restoreLoop?.();
      restoreLoop = null;
      restoreCar?.();
      restoreCar = null;
    },
  };
}

// 候補ページの iframe（leaf-ocean-entry.html）から、内側の 1 色の子画面 host を探す。
export function findLeafChildHost(frame) {
  try {
    const outerWin = frame?.contentWindow ?? null;
    const outerDoc = frame?.contentDocument ?? outerWin?.document ?? null;
    if (outerWin?.__leafOceanHost) {
      return {
        host: outerWin.__leafOceanHost,
        win: outerWin,
        doc: outerWin.document ?? outerDoc ?? null,
        parentDocs: [frame?.ownerDocument ?? null],
      };
    }
    const nested = outerDoc?.querySelector?.('#leaf-ocean-stage iframe');
    const innerWin = nested?.contentWindow ?? null;
    if (innerWin?.__leafOceanHost) {
      // 入口ページ側と、その外側の親ページ側の両方で指が離れた場合を拾う。
      return {
        host: innerWin.__leafOceanHost,
        win: innerWin,
        doc: innerWin.document ?? nested.contentDocument ?? null,
        parentDocs: [outerDoc, frame?.ownerDocument ?? null],
      };
    }
  } catch {}
  return null;
}

// iframe の読み込み後、内側の子画面 host が現れるまで少数回だけ見て取り付ける。
// 見つからない・時間切れのときは何もしない（fail closed）。タイマーは dispose で必ず止める。
export function createLeafFrameAttachment(frame, options = {}) {
  let bridge = null;
  let timer = null;
  let disposed = false;
  const pollMs = Number(options.pollMs) > 0 ? Number(options.pollMs) : 80;
  const maxAttempts = Number(options.maxAttempts) > 0 ? Math.floor(Number(options.maxAttempts)) : 180;
  const setT = options.setTimeout ?? globalThis.setTimeout;
  const clearT = options.clearTimeout ?? globalThis.clearTimeout;
  let attempts = 0;

  function tryAttach() {
    if (disposed || bridge) return bridge;
    const found = findLeafChildHost(frame);
    if (!found) return null;
    // 入口 iframe に付いた色（data-leaf-route-kind）を、制動距離の判定へそのまま渡す。
    const frameKind = typeof frame?.getAttribute === 'function' ? frame.getAttribute('data-leaf-route-kind') : null;
    bridge = attachLeafDrive(found.host, {
      ...options,
      kind: options.kind ?? (frameKind === 'maple' || frameKind === 'ginkgo' ? frameKind : undefined),
      win: found.win,
      doc: found.doc,
      parentDocs: [...(options.parentDocs ?? []), ...(found.parentDocs ?? [])],
    });
    if (found.win?.focus) { try { found.win.focus(); } catch {} }
    const view = found.doc?.querySelector?.('#maple-view') ?? found.doc?.querySelector?.('#ginkgo-view');
    if (view?.focus) { try { view.focus({preventScroll: true}); } catch {} }
    options.onAttach?.(bridge);
    return bridge;
  }

  function schedule() {
    if (disposed || bridge || timer !== null || attempts >= maxAttempts) return;
    if (typeof setT !== 'function') return;
    timer = setT(() => {
      timer = null;
      attempts += 1;
      if (disposed || bridge) return;
      if (!tryAttach() && attempts < maxAttempts) schedule();
    }, pollMs);
  }

  tryAttach();
  if (!bridge) schedule();

  return {
    get bridge() { return bridge; },
    get shortDrive() { return bridge?.shortDrive ?? null; },
    get attached() { return !!bridge; },
    sample() { return bridge?.sample?.() ?? null; },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (timer !== null && typeof clearT === 'function') {
        try { clearT(timer); } catch {}
      }
      timer = null;
      bridge?.dispose?.();
      bridge = null;
    },
  };
}
