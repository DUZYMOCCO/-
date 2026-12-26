// Integrated harness for the copied workshop B 3D scene (same scene/model,
// same camera, warm/cool lights, wet floor, contact shadows and renderer
// settings as the study). It is an on-demand renderer: no continuous loop.
// On close the scheduler, scene and WebGL renderer are disposed so the road
// and the workshop are never continuously drawing at the same time.
//
// Dependency injection keeps this testable in Node without a DOM or WebGL.
import * as T from '../../03_field/vendor/three.module.min.js';
import {
  STAGE,
  computeStageLayout,
  createRenderScheduler,
} from '../workshop-3d-study/workshop-3d-model.js';
import {createWorkshopStage} from '../workshop-3d-study/workshop-3d-scene.js';
import {
  workshop3dLookForTrial,
  workshop3dStatusText,
} from './minato-workshop-3d.js';

function defaultSize(root) {
  const w = (root && root.clientWidth) ||
    (typeof window !== 'undefined' && window.innerWidth) ||
    STAGE.referenceWidths[0];
  const h = (root && root.clientHeight) ||
    (typeof window !== 'undefined' && window.innerHeight) ||
    STAGE.referenceWidths[0];
  return {width: w, height: h};
}

function dockKey(snapshot) {
  const s = snapshot || null;
  if (!s) return '';
  const o = s.offset || {};
  const n = v => (Number.isFinite(Number(v)) ? Number(v) : 0).toFixed(5);
  return `${s.phase || 'idle'}|${s.material || 'bare'}|${n(o.x)}|${n(o.y)}|${n(o.z)}`;
}

export function createWorkshop3dView({
  root = null,
  picture = null,
  canvas = null,
  status = null,
  createRenderer = null,
  createStage = null,
  requestFrame = null,
  cancelFrame = null,
  getSize = null,
  isHidden = null,
  dockMotion = null,
  createDockPresenter = null,
  now = null,
} = {}) {
  let active = false;
  let renderer = null;
  let stage = null;
  let scheduler = null;
  let layout = null;
  let currentLook = null;
  let dockPresenter = null;
  let appliedDockKey = '';
  let lastTick = null;
  let disposals = 0;
  let opens = 0;
  const clock = typeof now === 'function' ? now : () => performance.now();

  const sizeOf = typeof getSize === 'function' ? getSize : () => defaultSize(root);
  const hiddenNow = typeof isHidden === 'function'
    ? isHidden
    : () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  const request = typeof requestFrame === 'function'
    ? requestFrame
    : callback => window.requestAnimationFrame(callback);
  const cancel = typeof cancelFrame === 'function'
    ? cancelFrame
    : id => window.cancelAnimationFrame(id);
  const makeRenderer = options => typeof createRenderer === 'function'
    ? createRenderer(options)
    : new T.WebGLRenderer({canvas, ...options});
  const makeStage = () => typeof createStage === 'function'
    ? createStage()
    : createWorkshopStage();

  function dockSnapshot() {
    if (!dockMotion || typeof dockMotion.snapshot !== 'function') return null;
    return dockMotion.snapshot();
  }

  function applyDock(dock, force = false) {
    const key = dockKey(dock);
    if (!force && key === appliedDockKey) return false;
    if (dockPresenter && typeof dockPresenter.apply === 'function') dockPresenter.apply(dock);
    appliedDockKey = key;
    return true;
  }

  function applyLayout(force = false) {
    if (!picture) return false;
    const size = sizeOf() || {};
    const next = computeStageLayout(size.width, size.height);
    const changed = force || !layout ||
      next.picture.width !== layout.picture.width ||
      next.picture.height !== layout.picture.height;
    layout = next;
    if (picture.style) {
      picture.style.width = `${layout.picture.width}px`;
      picture.style.height = `${layout.picture.height}px`;
    }
    if (root && root.dataset) {
      root.dataset.centered = String(layout.centered);
      root.dataset.heightLimited = String(layout.heightLimited);
    }
    if (renderer) {
      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      renderer.setPixelRatio(Math.min(dpr, STAGE.pixelRatioCap));
      renderer.setSize(layout.picture.width, layout.picture.height, false);
    }
    return changed;
  }

  function draw() {
    if (!active || !stage || !renderer) return;
    renderer.shadowMap.needsUpdate = true;
    stage.render(renderer);
  }

  // ライトの shadow.map は renderer.dispose() では解放されない（Three r170 の
  // WebGLShadowMap は renderer の dispose 対象外）。同じ canvas を次に開くと
  // 同じ WebGL context が再利用されるため、古い shadow render target を閉じる
  // 時点で明示的に手放し、次の開場を初回と同じ素の状態にする。
  function releaseShadowMaps() {
    const scene = stage && stage.scene;
    if (!scene || typeof scene.traverse !== 'function') return 0;
    let released = 0;
    scene.traverse(object => {
      if (!object || object.isLight !== true || !object.shadow) return;
      if (typeof object.shadow.dispose === 'function') {
        try { object.shadow.dispose(); } catch (_) { /* keep close safe */ }
        released += 1;
      }
    });
    return released;
  }

  // 再入場の一回だけ。renderer.dispose() は canvas の WebGL context を失わせず、
  // 新しい WebGLRenderer はその既存 context を引き継ぐ。初回は素の context で
  // 影が生成されるが、再入場では直前の renderer が残した描画状態の上に載る。
  // 初回と同じ基準へ戻すため、既存 context を引き継ぐ時だけ Three の状態
  // リセットを一度呼ぶ。追加フレームは予約しない（次の1回の需要描画に乗る）。
  function resetReusedContext() {
    if (typeof renderer.resetState !== 'function') return false;
    renderer.resetState();
    if (typeof renderer.setRenderTarget === 'function') renderer.setRenderTarget(null);
    return true;
  }

  function close() {
    const had = Boolean(scheduler || stage || renderer || active);
    if (!had) return {ok: false, reason: 'not-open', disposed: false};
    active = false;
    // 短い収まり動作の途中で閉じても確定済みとして最終位置へ。再開時に再演出しない。
    if (dockMotion && typeof dockMotion.settle === 'function') {
      try { dockMotion.settle(); } catch (_) { /* pure model; keep close safe */ }
    }
    let didDispose = false;
    if (scheduler) {
      if (scheduler.dispose()) didDispose = true;
      scheduler = null;
    }
    if (dockPresenter) {
      if (typeof dockPresenter.dispose === 'function') {
        try { dockPresenter.dispose(); } catch (_) { /* guide material only */ }
      }
      dockPresenter = null;
    }
    appliedDockKey = '';
    lastTick = null;
    if (renderer && typeof renderer.setRenderTarget === 'function') {
      try { renderer.setRenderTarget(null); } catch (_) { /* keep close safe */ }
    }
    releaseShadowMaps();
    if (stage) {
      if (typeof stage.dispose !== 'function' || stage.dispose() !== false) didDispose = true;
      stage = null;
    }
    if (renderer) {
      if (typeof renderer.dispose === 'function') renderer.dispose();
      didDispose = true;
      renderer = null;
    }
    layout = null;
    currentLook = null;
    if (didDispose) disposals += 1;
    if (root && root.dataset) root.dataset.ready = 'false';
    if (status) status.textContent = '';
    return {ok: true, disposed: didDispose};
  }

  function sync(trialSnapshot) {
    if (!active || !stage) return false;
    // 試遊スナップショットの実確定だけを動作モデルへ渡す。仮置き→ガイド、
    // 取消→待機、確定→短い収まり1回。同期内で動作を直接進めない。
    if (dockMotion && typeof dockMotion.observe === 'function') {
      dockMotion.observe(trialSnapshot);
    }
    const next = workshop3dLookForTrial(trialSnapshot);
    if (status) status.textContent = workshop3dStatusText(trialSnapshot);
    const lookChanged = !currentLook || next.signature !== currentLook.signature;
    if (lookChanged) {
      currentLook = next;
      stage.applyLook(next);
    }
    const dock = dockSnapshot();
    const dockChanged = dock ? applyDock(dock, lookChanged) : false;
    if (!lookChanged && !dockChanged) return false;
    if (scheduler) scheduler.schedule();
    return true;
  }

  function open(trialSnapshot) {
    if (active) {
      const changed = sync(trialSnapshot);
      return {ok: true, alreadyOpen: true, changed, look: currentLook?.signature ?? null};
    }
    // 既に確定済みの状態で開いた場合は、確定の瞬間ではないので再演出せず
    // 最終位置のまま見せる。仮置きならガイドを出す。
    if (dockMotion && typeof dockMotion.observe === 'function') {
      dockMotion.observe(trialSnapshot, {animate: false});
    }
    const look = workshop3dLookForTrial(trialSnapshot);
    active = true;
    lastTick = null;
    appliedDockKey = '';
    try {
      renderer = makeRenderer({canvas, antialias: true, alpha: false, powerPreference: 'default'});
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.NoToneMapping;
      renderer.toneMappingExposure = STAGE.exposure;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false;
      if (opens > 0) resetReusedContext();
      stage = makeStage();
      if (typeof createDockPresenter === 'function') {
        dockPresenter = createDockPresenter(stage);
      }
      stage.applyLook(look);
      currentLook = look;
      applyDock(dockSnapshot(), true);
      scheduler = createRenderScheduler({
        requestFrame: request,
        cancelFrame: cancel,
        draw,
        isHidden: hiddenNow,
      });
      opens += 1;
      if (root && root.dataset) root.dataset.ready = 'true';
      if (status) status.textContent = workshop3dStatusText(trialSnapshot);
      applyLayout(true);
      scheduler.schedule();
      return {ok: true, alreadyOpen: false, changed: true, look: look.signature};
    } catch (error) {
      close();
      if (root && root.dataset) root.dataset.ready = 'error';
      if (status) status.textContent = 'WebGL を開始できませんでした';
      return {ok: false, alreadyOpen: false, reason: 'renderer-failed', error};
    }
  }

  function resize() {
    if (!active) return false;
    const changed = applyLayout();
    if (changed && scheduler) scheduler.schedule();
    return changed;
  }

  function wake() {
    if (!active || !scheduler) return false;
    return scheduler.wake();
  }

  // 短い収まり動作だけを、ページ既存の rAF から渡される時刻で進める。
  // 動作中以外は何も予約しない（需要描画のまま）。
  function tick(frameNow) {
    if (!active || !stage || !dockMotion || typeof dockMotion.advance !== 'function') return false;
    const t = Number.isFinite(Number(frameNow)) ? Number(frameNow) : clock();
    const before = dockSnapshot();
    if (lastTick === null) {
      lastTick = t;
      return false;
    }
    const dt = Math.max(0, Math.min(1000, t - lastTick));
    lastTick = t;
    if (!before || before.phase !== 'docking') return false;
    dockMotion.advance(dt);
    const after = dockSnapshot();
    const changed = applyDock(after);
    if (changed && scheduler) scheduler.schedule();
    return changed;
  }

  function bindCanvas() {
    if (!canvas || typeof canvas.addEventListener !== 'function') return;
    canvas.addEventListener('webglcontextlost', event => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if (scheduler) scheduler.schedule();
    });
  }
  bindCanvas();

  function snapshot() {
    return Object.freeze({
      active,
      ready: root && root.dataset ? root.dataset.ready : null,
      look: currentLook ? currentLook.signature : null,
      armorMesh: currentLook ? currentLook.armorMesh : null,
      layout: layout || null,
      scheduler: scheduler ? scheduler.stats() : null,
      hasStage: Boolean(stage),
      hasRenderer: Boolean(renderer),
      dock: dockSnapshot(),
      presenter: dockPresenter && typeof dockPresenter.snapshot === 'function' ? dockPresenter.snapshot() : null,
      opens,
      disposals,
    });
  }

  return Object.freeze({
    open,
    close,
    sync,
    resize,
    wake,
    tick,
    snapshot,
    isOpen: () => active,
    getStage: () => stage,
    getRenderer: () => renderer,
    getScheduler: () => scheduler,
  });
}
