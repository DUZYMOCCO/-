// ロカ正規工房の「任意の立体表示候補」。
// 既存 docs/workshop-3d-study の照明付き固定カメラ車体をそのまま使い、
// 工房状態の実装備（装甲の継ぎ板/鉄殻/素体、灯り A/B）だけを見え方へ結ぶ。
// DOM・保存・時計・乱数・通信は持たない。WebGL は呼び出し側が注入できる。
import * as T from '../../03_field/vendor/three.module.min.js';
import {STAGE, createState, resolveLook, createRenderScheduler} from './workshop-3d-model.js';
import {createWorkshopStage} from './workshop-3d-scene.js';

export const ROKA_ARMOR_MESHES = Object.freeze(['bare', 'patch', 'shell']);
// A/B の既存比較はそのまま。C は任意の暖色案で、既定（B）にはしない。
export const ROKA_LIGHT_AXES = Object.freeze(['A', 'B', 'C']);
export const ROKA_DEFAULT_LIGHTS = 'B';

// 実装備のレシピだけを既存 buildCart の装甲メッシュ名へ写す。
// 'bare' は装甲なし。知らない/旧セーブの欠損は素体へ倒す（別車体や飾り絵は作らない）。
export function armorMeshForPart(part) {
  if (!part || typeof part !== 'object') return 'bare';
  return part.recipe === 'shell' ? 'shell' : part.recipe === 'patch' ? 'patch' : 'bare';
}

export function armorMeshForWorkshopState(state, {chosen = null, preview = false} = {}) {
  const armorId = preview && typeof chosen === 'string' ? chosen : state?.equipped?.armor;
  if (!armorId || armorId === 'bare') return 'bare';
  const part = Array.isArray(state?.parts) ? state.parts.find(p => p.id === armorId) : null;
  return armorMeshForPart(part);
}

// 既存の固定カメラ（fov/aspect/位置）は一切変えず、灯り軸と実装甲メッシュだけを解く。
// lights A/B/C は同じカメラ・同じ車体位置のまま比較できる（C は任意の暖色案）。
export function rokaLookForEquipment({armorMesh = 'bare', lights = ROKA_DEFAULT_LIGHTS} = {}) {
  const mesh = ROKA_ARMOR_MESHES.includes(armorMesh) ? armorMesh : 'bare';
  const axis = ROKA_LIGHT_AXES.includes(lights) ? lights : ROKA_DEFAULT_LIGHTS;
  const base = resolveLook(createState({lights: axis, armor: mesh === 'shell' ? 'B' : 'A'}));
  return Object.freeze({
    ...base,
    signature: `lights=${axis}|armor=${mesh}`,
    armorMesh: mesh,
    armorEdge: mesh === 'shell' ? 1 : 0,
    equipmentArmor: mesh,
  });
}

// 既存の 1.6 固定カメラ映像を、その比率のまま与えられた箱へ収める。
export function fitRokaPicture(width, height, aspect = STAGE.pictureAspect) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const a = Number(aspect) > 0 ? Number(aspect) : STAGE.pictureAspect;
  const pictureWidth = Math.max(0, Math.min(w, h * a));
  const pictureHeight = pictureWidth / a;
  return Object.freeze({
    width: pictureWidth,
    height: pictureHeight,
    x: (w - pictureWidth) / 2,
    y: (h - pictureHeight) / 2,
    aspect: a,
  });
}

// 既存の Three.js シーン＋需要描画スケジューラだけを包む。
// 初回表示・読込失敗・WebGL 失敗は呼び出し側が既存 SVG のままにするため、
// ここでは成功した時だけ active にする。停止中は 1 フレームも予約しない。
export function createRokaWorkshop3dView({
  canvas = null,
  host = null,
  createRenderer = null,
  createStage = null,
  requestFrame = null,
  cancelFrame = null,
  isHidden = null,
  getSize = null,
  now = null,
  onFailure = null,
} = {}) {
  let active = false;
  let renderer = null;
  let stage = null;
  let scheduler = null;
  let hostEl = host;
  let look = null;
  let disposals = 0;
  let failedReason = null;
  let opening = false;
  let contextCanvas = null;
  let contextHandler = null;
  let opens = 0;

  const request = typeof requestFrame === 'function'
    ? requestFrame
    : callback => window.requestAnimationFrame(callback);
  const cancel = typeof cancelFrame === 'function'
    ? cancelFrame
    : id => window.cancelAnimationFrame(id);
  const hiddenNow = typeof isHidden === 'function'
    ? isHidden
    : () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  const sizeOf = typeof getSize === 'function'
    ? getSize
    : () => {
        const el = hostEl;
        if (el && typeof el.getBoundingClientRect === 'function') {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) return {width: r.width, height: r.height};
        }
        return {width: el?.clientWidth || 480, height: el?.clientHeight || 300};
      };
  const makeRenderer = options => typeof createRenderer === 'function'
    ? createRenderer(options)
    : new T.WebGLRenderer({canvas, ...options});
  const makeStage = () => typeof createStage === 'function'
    ? createStage()
    : createWorkshopStage();

  function applyLayout(force = false) {
    if (!canvas) return false;
    const size = sizeOf() || {};
    const fit = fitRokaPicture(size.width, size.height);
    if (canvas.style) {
      canvas.style.width = `${fit.width}px`;
      canvas.style.height = `${fit.height}px`;
    }
    if (renderer) {
      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      renderer.setPixelRatio(Math.min(dpr, STAGE.pixelRatioCap));
      renderer.setSize(fit.width, fit.height, false);
    }
    return Boolean(force) || fit.width > 0;
  }

  function draw() {
    if (!active || !stage || !renderer) return;
    try {
      if (renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
      stage.render(renderer);
    } catch (error) {
      // 展開直後の初回描画でも、その場で止めて呼び出し側を既存SVGへ戻す。
      // ここで例外を外へ漏らすと rAF ループが失敗した立体を再起動し続ける。
      fail('draw', error);
    }
  }

  function fail(reason, error) {
    if (failedReason) return false;
    if (!active && !scheduler && !stage && !renderer) return false;
    failedReason = reason || 'draw';
    try { close(); } catch (_) { /* keep fallback safe */ }
    if (!opening && typeof onFailure === 'function') {
      try { onFailure({reason: failedReason, error: error || null}); } catch (_) { /* keep fallback safe */ }
    }
    return true;
  }

  function bindContext() {
    if (!canvas || typeof canvas.addEventListener !== 'function') return;
    if (contextCanvas === canvas && contextHandler) return;
    contextHandler = () => fail('context-lost');
    try { canvas.addEventListener('webglcontextlost', contextHandler); } catch (_) {
      contextHandler = null;
      return;
    }
    contextCanvas = canvas;
  }

  function unbindContext() {
    if (contextCanvas && contextHandler && typeof contextCanvas.removeEventListener === 'function') {
      try { contextCanvas.removeEventListener('webglcontextlost', contextHandler); } catch (_) { /* already gone */ }
    }
    contextCanvas = null;
    contextHandler = null;
  }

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

  // renderer.dispose() leaves the WebGL context on the canvas; a reopened view
  // gets that reused context. Reset Three's state once so a previous armor
  // frame / shadow pass cannot stay behind on the next open.
  function resetReusedContext() {
    if (!renderer || typeof renderer.resetState !== 'function') return false;
    renderer.resetState();
    if (typeof renderer.setRenderTarget === 'function') renderer.setRenderTarget(null);
    return true;
  }

  function open(options = {}) {
    if (active) {
      const changed = sync(options);
      return {ok: true, alreadyOpen: true, changed, look: look?.signature ?? null};
    }
    if (!canvas) throw new TypeError('立体表示の canvas が必要です');
    active = true;
    failedReason = null;
    opening = true;
    try {
      bindContext();
      renderer = makeRenderer({canvas, antialias: true, alpha: false, powerPreference: 'default'});
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.NoToneMapping;
      renderer.toneMappingExposure = STAGE.exposure;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false;
      if (opens > 0) resetReusedContext();
      stage = makeStage();
      look = rokaLookForEquipment(options);
      stage.applyLook(look);
      scheduler = createRenderScheduler({
        requestFrame: request,
        cancelFrame: cancel,
        draw,
        isHidden: hiddenNow,
      });
      opens += 1;
      applyLayout(true);
      if (failedReason) throw new Error('立体表示の描画を続けられません');
      scheduler.schedule();
      return {ok: true, alreadyOpen: false, changed: true, look: look.signature};
    } catch (error) {
      close();
      throw error;
    } finally {
      opening = false;
    }
  }

  function sync(options = {}) {
    if (!active || !stage) return false;
    const next = rokaLookForEquipment(options);
    const changed = !look || next.signature !== look.signature;
    if (changed) {
      look = next;
      stage.applyLook(look);
    }
    applyLayout(false);
    if (changed && scheduler) scheduler.schedule();
    return changed;
  }

  function resize() {
    const applied = applyLayout(true);
    // サイズ変更でcanvasの描画内容が消えても、立体表示中なら次の需要描画で塗り直す。
    if (active && scheduler) scheduler.schedule();
    return applied;
  }

  function setHost(nextHost) {
    hostEl = nextHost || null;
    return hostEl;
  }

  function tick() {
    if (scheduler) return scheduler.wake();
    return false;
  }

  function close() {
    const had = Boolean(scheduler || stage || renderer || active);
    if (!had) return {ok: false, reason: 'not-open', disposed: false};
    active = false;
    unbindContext();
    let didDispose = false;
    if (scheduler) {
      if (scheduler.dispose()) didDispose = true;
      scheduler = null;
    }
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
    look = null;
    if (didDispose) disposals += 1;
    return {ok: true, disposed: didDispose, disposals};
  }

  function snapshot() {
    return Object.freeze({
      active,
      look: look?.signature ?? null,
      armorMesh: look?.armorMesh ?? null,
      lights: look?.lights ?? null,
      stage: stage ? stage.snapshot() : null,
      disposals,
      failure: failedReason,
    });
  }

  return {
    open,
    sync,
    resize,
    setHost,
    tick,
    close,
    snapshot,
    getStage: () => stage,
    get canvas() { return canvas; },
    get active() { return active; },
  };
}

// 既存の呼び出し名にも合わせる。
export const createWorkshop3dView = createRokaWorkshop3dView;
