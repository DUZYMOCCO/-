// 工房・立体ライティング試作の UI。既存 Three.js（WebGL）路線のレンダラーで、
// 需要時だけ描く（停止中の常時描画なし）。保存・通信・音声・外部サービスは使わない。

import * as T from '../../03_field/vendor/three.module.min.js';
import {
  STAGE,
  createState,
  setAxis as changeAxis,
  resolveLook,
  computeStageLayout,
  createRenderScheduler,
} from './workshop-3d-model.js';
import { createWorkshopStage } from './workshop-3d-scene.js';

const root = document.getElementById('stage');
const pictureEl = document.getElementById('picture');
const canvas = document.getElementById('workshop3d');
const controlsEl = document.getElementById('controls');
const statusEl = document.getElementById('status');
const axisButtons = [...controlsEl.querySelectorAll('button[data-axis]')];

let state = createState();
let renderer = null;
let stage = null;
let layout = computeStageLayout(
  root.clientWidth || window.innerWidth || STAGE.referenceWidths[0],
  root.clientHeight || window.innerHeight || STAGE.referenceWidths[0]);

function setPressed() {
  for (const button of axisButtons) {
    button.setAttribute('aria-pressed', String(state[button.dataset.axis] === button.dataset.value));
  }
  statusEl.textContent = `灯り${state.lights}・装甲${state.armor}`;
}

function applyLook() {
  if (!stage) return;
  stage.applyLook(resolveLook(state));
}

function applyLayout(force = false) {
  const w = root.clientWidth || window.innerWidth || STAGE.referenceWidths[0];
  const h = root.clientHeight || window.innerHeight || STAGE.referenceWidths[0];
  const next = computeStageLayout(w, h);
  const changed = force ||
    next.picture.width !== layout.picture.width ||
    next.picture.height !== layout.picture.height ||
    next.controls.width !== layout.controls.width ||
    next.controls.height !== layout.controls.height;
  layout = next;
  pictureEl.style.width = `${layout.picture.width}px`;
  pictureEl.style.height = `${layout.picture.height}px`;
  controlsEl.style.width = `${layout.controls.width}px`;
  controlsEl.style.marginTop = `${STAGE.controlsGap}px`;
  root.dataset.centered = String(layout.centered);
  root.dataset.heightLimited = String(layout.heightLimited);
  if (renderer) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, STAGE.pixelRatioCap));
    renderer.setSize(layout.picture.width, layout.picture.height, false);
  }
  return changed;
}

function draw() {
  if (!stage || !renderer) return;
  // 影は灯り/装甲の切替か resize のときだけ作り直す（毎フレームではない）。
  renderer.shadowMap.needsUpdate = true;
  stage.render(renderer);
}

const scheduler = createRenderScheduler({
  requestFrame: callback => window.requestAnimationFrame(callback),
  cancelFrame: id => window.cancelAnimationFrame(id),
  draw,
  isHidden: () => document.visibilityState === 'hidden',
});

function commit(next) {
  if (next === state) return false; // 同値・不正値は再描画しない
  state = next;
  applyLook();
  setPressed();
  scheduler.schedule();
  return true;
}

controlsEl.addEventListener('click', event => {
  const target = event.target;
  const button = target && typeof target.closest === 'function' ? target.closest('button[data-axis]') : null;
  if (!button || !button.dataset) return;
  commit(changeAxis(state, button.dataset.axis, button.dataset.value));
});

function onResize() {
  if (applyLayout()) scheduler.schedule();
}
window.addEventListener('resize', onResize, { passive: true });
if (typeof ResizeObserver === 'function') {
  const observer = new ResizeObserver(() => onResize());
  observer.observe(root);
}
document.addEventListener('visibilitychange', () => {
  scheduler.wake();
});
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
});
canvas.addEventListener('webglcontextrestored', () => {
  scheduler.schedule();
});

function boot() {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'default' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NoToneMapping; // 露出・トーンの一律変更はしない
  renderer.toneMappingExposure = STAGE.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // 需要時（needsUpdate）だけ
  stage = createWorkshopStage();
  applyLook();
  applyLayout(true);
  root.dataset.ready = 'true';
}

setPressed();
applyLayout(true);
try {
  boot();
  setPressed();
  scheduler.schedule();
} catch (error) {
  root.dataset.ready = 'error';
  statusEl.textContent = 'WebGL を開始できませんでした';
}

// 検証用の読み取り専用ハンドル（状態はこの画面のメモリだけ）。
window.__workshop3d = Object.freeze({
  getState: () => state,
  getLayout: () => layout,
  getStage: () => stage,
  stats: () => scheduler.stats(),
  setAxis(axis, value) {
    const ok = commit(changeAxis(state, axis, value));
    if (ok && applyLayout()) scheduler.schedule();
    return ok;
  },
  snapshot: () => Object.freeze({
    state,
    layout,
    ready: root.dataset.ready,
    stats: scheduler.stats(),
  }),
});
