// Minato-loop prototype (private playtest): landscape layout + camera framing.
// Pure measurements so the 844x390 reference viewport can be regression-tested.
// No new art: the existing limpet model, crate and debris are framed by moving
// the default camera, never by changing encounter coordinates or collision.

import {heightAt} from '../../../03_field/world.js';

export const REFERENCE_VIEWPORT = Object.freeze({width: 844, height: 390});

export const LAYOUT = Object.freeze({
  padding: 8,
  gap: 8,
  sideMinWidth: 720,
  sideMaxHeight: 520,
  minSceneWidth: 300,
  minPanelWidth: 220,
  sceneShare: 0.6,
});

export const CAMERA = Object.freeze({
  fov: 46,
  follow: Object.freeze({
    az: -1.25, el: 0.36, dist: 38, lift: 1.6, zoomMin: 0.45, zoomMax: 3.5,
  }),
  // The normal combat camera itself is close (no manual zoom needed): it looks
  // over the player toward the limpet so the whole body, the shell windup, the
  // short lunge, the opening/flinch and the ground debris/crate are in frame.
  combat: Object.freeze({
    az: -2.70, el: 0.42, dist: 10.5, bias: 0.75, lift: 1.1, zoomMin: 0.55, zoomMax: 2.2,
  }),
});

// Landscape phone/short window: 3D on the left, controls/HUD in a side column.
// Portrait/tall windows keep the original vertical flow.
export function computeLayout(width, height) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const side = w >= LAYOUT.sideMinWidth && h <= LAYOUT.sideMaxHeight && w > h;
  const pad = side ? LAYOUT.padding : Math.min(16, Math.max(8, Math.round(w * 0.03)));
  if (!side) {
    return {
      mode: 'stack',
      padding: pad,
      gap: 0,
      scene: {x: 0, y: 0, width: Math.max(0, w - pad * 2), height: 0},
      panel: {x: 0, y: 0, width: Math.max(0, w - pad * 2), height: 0},
    };
  }
  const innerW = Math.max(0, w - pad * 2);
  const innerH = Math.max(0, h - pad * 2);
  const maxSceneW = Math.max(LAYOUT.minSceneWidth, innerW - LAYOUT.minPanelWidth - LAYOUT.gap);
  const sceneW = Math.max(LAYOUT.minSceneWidth, Math.min(maxSceneW, Math.round(innerW * LAYOUT.sceneShare)));
  const panelW = Math.max(0, innerW - sceneW - LAYOUT.gap);
  const sceneH = Math.max(0, innerH);
  return {
    mode: 'side',
    padding: pad,
    gap: LAYOUT.gap,
    scene: {x: pad, y: pad, width: sceneW, height: sceneH},
    panel: {x: pad + sceneW + LAYOUT.gap, y: pad, width: panelW, height: sceneH},
  };
}

// Camera parameters for the current snapshot. Follow mode is the route view;
// combat mode switches the default view close for the whole encounter state
// (windup, strike, recover, dazed/flinch, down + debris + crate).
export function cameraPlan(snapshot, {layout = null} = {}) {
  void layout;
  const s = snapshot;
  const p = s.position;
  const follow = CAMERA.follow, combat = CAMERA.combat;
  if (s.onBranch && s.phase === 'encounter' && s.enemy) {
    const e = s.enemy;
    const tx = p.x + (e.x - p.x) * combat.bias;
    const tz = p.z + (e.z - p.z) * combat.bias;
    const ground = Math.max(heightAt(p.x, p.z), heightAt(e.x, e.z));
    return {
      mode: 'combat',
      fov: CAMERA.fov,
      az: combat.az, el: combat.el, dist: combat.dist,
      minDist: combat.dist * combat.zoomMin, maxDist: combat.dist * combat.zoomMax,
      target: {x: tx, y: ground + combat.lift, z: tz},
    };
  }
  return {
    mode: 'follow',
    fov: CAMERA.fov,
    az: follow.az, el: follow.el, dist: follow.dist,
    minDist: follow.dist * follow.zoomMin, maxDist: follow.dist * follow.zoomMax,
    target: {x: p.x, y: heightAt(p.x, p.z) + follow.lift, z: p.z},
  };
}

export function cameraPosition(plan) {
  const cosEl = Math.cos(plan.el);
  return {
    x: plan.target.x + Math.sin(plan.az) * cosEl * plan.dist,
    y: plan.target.y + Math.sin(plan.el) * plan.dist,
    z: plan.target.z + Math.cos(plan.az) * cosEl * plan.dist,
  };
}
