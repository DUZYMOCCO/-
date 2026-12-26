// Private-trial encounter framing for the real cart body (非公開・本編未接続).
// Default combat view only: keeps the existing follow/return plan untouched and
// fits the own-car and limpet envelopes inside the actual 3D viewport's safe
// area (edges + the UI overlays that sit over the canvas).
//
// Pure measurements only: no DOM, clock, random, storage, network or new art.
// The shared .156 cameraPlan module stays untouched; this module derives one
// alternative plan for the default combat camera and never moves objects,
// enemies, lights, routes or collision.

import {heightAt} from '../../03_field/world.js';
import {vehiclePose} from './minato-armor-mount.js';

// Envelope support points measured from the existing implementation (no new
// geometry): visible cart body/armor/wheels (ground shadow decal excluded) and
// the limpet's rest + windup/strike/recover/flinch/recoil/down display poses.
// They are local-space extremal samples, not a new model. The enemy root sits
// at heightAt + ENEMY_ROOT_LIFT and rotates by heading + PI.
export const CAR_ENVELOPE_POINTS = Object.freeze([
  [0.54,2.945,-1.83],[-1.117,2.884,2.527],[0.54,2.945,-2.19],[-0.818,2.807,2.605],
  [-1.134,2.628,-1.367],[0.702,2.892,-2.19],[-1.09,2.874,2.57],[0.378,2.892,-2.19],
  [1.134,2.628,0.428],[-0.813,2.797,2.624],[1.134,2.628,-1.367],[1.105,1.838,2.689],
  [-1.625,0.99,-2.65],[1.646,1.42,2.166],[-1.103,2.865,2.566],[1.15,1.24,-2.742],
  [1.013,1.838,2.781],[-1.625,1.346,-2.392],[1.646,0.997,-2.66],[1.617,0.985,2.573],
  [-1.625,1.27,2.393],[0.793,1.843,2.837],[-1.584,0.961,2.635],[0.868,0.426,-2.83],
  [1.581,0.909,2.63],[-1.704,0.562,-1.728],[-1.137,0.783,2.77],[1.577,0.408,2.548],
  [-1.577,0.408,2.548],[1.279,0.759,-2.775],[1.534,0.174,-2.113],[-1.567,0.408,2.558],
  [-0.896,0.496,-2.816],[-1.534,0,1.731],[0.772,0.445,2.618],[-1.534,0.174,-2.113],
  [1.534,0,1.731],[-1.534,0.006,-1.792],[1.534,0.066,-1.965],[1.534,0.048,1.907],
  [1.534,0.006,-1.792],[-1.507,0.015,1.831],[-1.507,0.022,-1.873],[1.704,0.61,-1.612],
  [-1.704,0.61,-1.612],[-1.271,-0.009,-1.668],[-0.839,1.837,2.837],
].map(p => Object.freeze(p)));

export const ENEMY_ENVELOPE_POINTS = Object.freeze([
  [0.14,2.612,-0.366],[0.161,2.569,0.602],[0.154,2.586,-0.483],[0.181,2.532,0.716],
  [1.084,2.226,-0.549],[1.111,2.17,0.708],[0.114,2.531,0.598],[0.682,2.192,-1.116],
  [0.747,2.096,1.282],[-0.901,1.637,-0.601],[1.513,1.845,-0.466],[0.139,2.509,0.716],
  [1.035,1.856,1.296],[-1.051,1.498,0.485],[0.982,1.967,-1.182],[-0.716,1.308,-1.004],
  [1.687,1.576,0.407],[-1.054,1.439,0.601],[0.78,1.723,-1.356],[1.004,1.807,1.341],
  [-1.159,1.269,-0.485],[1.67,1.609,-0.327],[-0.558,0.524,1.35],[-0.956,0.538,-1.204],
  [1.613,1.422,0.664],[-1.42,0.556,0.062],[0.843,1.596,1.48],[1.742,1.498,0.034],
  [-0.951,0.485,1.178],[0.583,1.267,-1.444],[1.229,1.706,1.185],[-1.412,0.362,0.044],
  [1.395,0.958,-0.924],[-0.312,0.408,1.412],[-1,0.316,1.114],[0.649,0.685,-1.375],
  [0.725,0.529,1.392],[-0.972,0.186,-1.106],[1.393,0.951,-0.924],[-0.491,0.152,-1.293],
  [1.152,0.456,1.127],[-1.293,0.078,-0.086],[1.118,0.503,-1.071],[-0.019,0.041,1.295],
  [1.293,0.078,-0.086],[0.005,0.089,-1.294],[0.575,0.09,1.24],[1.106,0.026,-0.566],
  [-0.509,0.102,1.241],[-0.509,0.102,-1.241],[1.073,0.024,0.577],[-1.125,0.076,0.586],
  [0.577,0.024,-1.073],[-0.024,-0.009,1.24],[1.241,0.026,-0.095],[-0.522,-0.024,0.827],
  [0.103,-0.025,-1.103],[0.108,-0.131,0.827],[-1.42,0.494,0.075],[0.566,1.189,1.481],
].map(p => Object.freeze(p)));

export const ENEMY_ROOT_LIFT = 0.12;

// Default combat framing. Only the combat default is re-framed: the azimuth is
// pulled from the old side-on -2.70 to a rear-left three-quarter -2.60 (0.10
// rad, 5.7 deg) while elevation and fov stay exactly the base values. The
// center (bias along own car -> enemy) and distance are searched in small
// steps and accepted only when both envelopes are in the safe area, do not
// cover the canvas UI overlays, keep a gap between car and enemy, and hold the
// own car at a natural size (<= half the 3D viewport).
export const ENCOUNTER_FRAME = Object.freeze({
  az: -2.60,
  edgePad: 12,
  gapPad: 4,
  uiPad: 4,
  carMaxWidthShare: 0.50,
  carMaxHeightShare: 0.52,
  enemyMinWidthShare: 0.10,
  enemyMinHeightShare: 0.08,
  biasStep: 0.025,
  distStep: 0.25,
  maxDist: 22,
  // UI overlays that sit on the 3D canvas (CSS sizes in index.html).
  cargoSlot: Object.freeze({size: 38, inset: 8}),
  workshopButton: Object.freeze({width: 128, height: 44, inset: 8}),
  workshopGap: 8,
  compactButtonTop: 52, // 8px inset + 44px button (the compact bar spans the view)
});

function transformPoints(points, rotationY, x, y, z) {
  const c = Math.cos(rotationY), s = Math.sin(rotationY);
  return points.map(([lx, ly, lz]) => [
    x + lx * c + lz * s,
    y + ly,
    z - lx * s + lz * c,
  ]);
}

// World-space envelope points for the current snapshot pose. Pure: matches the
// exact placement used by syncVehicle()/art.update() (same ground height, lift
// and yaw convention).
export function carEnvelopePoints(position, groundY) {
  const pose = vehiclePose(position, groundY);
  return transformPoints(CAR_ENVELOPE_POINTS, pose.rotationY, pose.x, pose.y, pose.z);
}

export function enemyEnvelopePoints(enemy) {
  const e = enemy || {};
  const x = Number.isFinite(e.x) ? e.x : 0;
  const z = Number.isFinite(e.z) ? e.z : 0;
  const y = heightAt(x, z) + ENEMY_ROOT_LIFT;
  const rotationY = (Number.isFinite(e.heading) ? e.heading : 0) + Math.PI;
  return transformPoints(ENEMY_ENVELOPE_POINTS, rotationY, x, y, z);
}

export function encounterEnvelopes(snapshot) {
  const s = snapshot || {};
  const p = s.position || {};
  const px = Number.isFinite(p.x) ? p.x : 0;
  const pz = Number.isFinite(p.z) ? p.z : 0;
  return {
    carPoints: carEnvelopePoints(p, heightAt(px, pz)),
    enemyPoints: s.enemy ? enemyEnvelopePoints(s.enemy) : null,
  };
}

function boxToPoints(box) {
  const out = [];
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]])
    for (const z of [box.min[2], box.max[2]]) out.push([x, y, z]);
  return out;
}

function envelopePoints(input) {
  if (Array.isArray(input)) return input;
  if (input && input.min && input.max) return boxToPoints(input);
  return null;
}

// Pixel rectangles of the UI overlays that sit on top of the 3D canvas for
// this layout (scene-local coordinates, origin top-left).
export function uiOverlayRects(layout) {
  const scene = layout && layout.scene;
  if (!scene || !(scene.width > 0) || !(scene.height > 0)) return [];
  const w = scene.width, h = scene.height;
  const F = ENCOUNTER_FRAME;
  const out = [];
  const cargo = F.cargoSlot;
  out.push({id: 'cargoSlot', x0: w - cargo.inset - cargo.size, y0: cargo.inset,
    x1: w - cargo.inset, y1: cargo.inset + cargo.size});
  if (layout.compact) {
    // Short landscape: #workshopOpenBtn is hidden and #workshop3dOpenBtn spans
    // the bottom of the 3D view (left:8px; right:8px; bottom:8px; height:44px).
    out.push({id: 'workshop3dOpenBtn', x0: F.workshopButton.inset,
      y0: h - F.workshopButton.inset - F.workshopButton.height,
      x1: w - F.workshopButton.inset, y1: h - F.workshopButton.inset});
  } else {
    const btn = F.workshopButton;
    out.push({id: 'workshopOpenBtn', x0: btn.inset, y0: h - btn.inset - btn.height,
      x1: btn.inset + btn.width, y1: h - btn.inset});
    const y1 = h - btn.inset - btn.height - F.workshopGap;
    out.push({id: 'workshop3dOpenBtn', x0: btn.inset, y0: y1 - btn.height,
      x1: btn.inset + btn.width, y1});
  }
  return out;
}

export function safeRect(layout, frame = ENCOUNTER_FRAME) {
  if (!layout || layout.mode !== 'side') return null;
  const scene = layout.scene;
  if (!scene || !(scene.width > 0) || !(scene.height > 0)) return null;
  const w = scene.width, h = scene.height;
  const pad = frame.edgePad;
  const bottom = layout.compact ? h - frame.compactButtonTop - pad : h - pad;
  return {x0: pad, y0: pad, x1: w - pad, y1: bottom};
}

function cameraBasis(plan) {
  const az = plan.az, el = plan.el;
  const ce = Math.cos(el), se = Math.sin(el);
  const dir = [Math.sin(az) * ce, se, Math.cos(az) * ce];
  const f = [-dir[0], -dir[1], -dir[2]];
  // right = normalize(cross(forward, worldUp)); up = cross(right, forward)
  let rx = -f[2], rz = f[0];
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const ux = -rz * f[1];
  const uy = rz * f[0] - rx * f[2];
  const uz = rx * f[1];
  return {dir, f, r: [rx, 0, rz], u: [ux, uy, uz]};
}

function projectEnvelope(points, plan, width, height) {
  const camera = cameraBasis(plan);
  const target = plan.target;
  const dist = plan.dist;
  const cx = target.x + camera.dir[0] * dist;
  const cy = target.y + camera.dir[1] * dist;
  const cz = target.z + camera.dir[2] * dist;
  const tanY = Math.tan(plan.fov * Math.PI / 360);
  const tanX = tanY * (width / height);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, near = false;
  for (const [x, y, z] of points) {
    const vx = x - cx, vy = y - cy, vz = z - cz;
    const depth = vx * camera.f[0] + vy * camera.f[1] + vz * camera.f[2];
    if (depth <= 0.05) { near = true; continue; }
    const px = (vx * camera.r[0] + vy * camera.r[1] + vz * camera.r[2]) / (depth * tanX);
    const py = (vx * camera.u[0] + vy * camera.u[1] + vz * camera.u[2]) / (depth * tanY);
    const sx = (px + 1) / 2 * width;
    const sy = (1 - py) / 2 * height;
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
    minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
  }
  return {x0: minX, y0: minY, x1: maxX, y1: maxY, width: maxX - minX, height: maxY - minY, near};
}

function intersects(a, b) {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

function separated(a, b, gap) {
  return a.x1 + gap <= b.x0 || b.x1 + gap <= a.x0 ||
    a.y1 + gap <= b.y0 || b.y1 + gap <= a.y0;
}

function insideRect(r, safe) {
  return !r.near && r.x0 >= safe.x0 && r.x1 <= safe.x1 && r.y0 >= safe.y0 && r.y1 <= safe.y1;
}

function safeMargin(a, b, safe) {
  return Math.min(
    a.x0 - safe.x0, safe.x1 - a.x1, a.y0 - safe.y0, safe.y1 - a.y1,
    b.x0 - safe.x0, safe.x1 - b.x1, b.y0 - safe.y0, safe.y1 - b.y1,
  );
}

function candidatePlan(base, {player, enemy, bias, dist, frame}) {
  const p = player || {};
  const e = enemy || {};
  const px = Number.isFinite(p.x) ? p.x : base.target.x;
  const pz = Number.isFinite(p.z) ? p.z : base.target.z;
  const ex = Number.isFinite(e.x) ? e.x : base.target.x;
  const ez = Number.isFinite(e.z) ? e.z : base.target.z;
  return {
    ...base,
    az: frame.az,
    el: base.el,
    fov: base.fov,
    dist,
    target: {
      x: px + (ex - px) * bias,
      y: base.target.y,
      z: pz + (ez - pz) * bias,
    },
  };
}

function buildContext(base, inputs) {
  const {layout, frame = ENCOUNTER_FRAME} = inputs;
  if (!base || !layout) return null;
  const safe = safeRect(layout, frame);
  const scene = layout.scene;
  if (!safe || !scene || !(scene.width > 0) || !(scene.height > 0)) return null;
  const car = envelopePoints(inputs.carPoints ?? inputs.carBox);
  const foe = envelopePoints(inputs.enemyPoints ?? inputs.enemyBox);
  if (!car || !foe || !car.length || !foe.length) return null;
  const player = inputs.player || base.target;
  const enemy = inputs.enemy || {x: base.target.x, z: base.target.z};
  return {
    layout, frame, safe, player, enemy, w: scene.width, h: scene.height,
    carPoints: car, enemyPoints: foe,
    uis: uiOverlayRects(layout).map(r => ({
      x0: r.x0 - frame.uiPad, y0: r.y0 - frame.uiPad,
      x1: r.x1 + frame.uiPad, y1: r.y1 + frame.uiPad,
    })),
  };
}

function evaluateContext(base, ctx, bias, dist) {
  const {layout, frame} = ctx;
  const plan = candidatePlan(base, {player: ctx.player, enemy: ctx.enemy, bias, dist, frame});
  const car = projectEnvelope(ctx.carPoints, plan, ctx.w, ctx.h);
  const foe = projectEnvelope(ctx.enemyPoints, plan, ctx.w, ctx.h);
  const inside = insideRect(car, ctx.safe) && insideRect(foe, ctx.safe);
  const uiClear = ctx.uis.every(r => !intersects(car, r) && !intersects(foe, r));
  const gapOk = separated(car, foe, frame.gapPad);
  const sizeOk = car.width <= frame.carMaxWidthShare * ctx.w &&
    car.height <= frame.carMaxHeightShare * ctx.h &&
    foe.width >= frame.enemyMinWidthShare * ctx.w &&
    foe.height >= frame.enemyMinHeightShare * ctx.h;
  return {
    plan, car, foe,
    ok: inside && uiClear && sizeOk && gapOk,
    inside, uiClear, gapOk, sizeOk,
    margin: safeMargin(car, foe, ctx.safe),
  };
}

function baseBiasFor(base, player, enemy) {
  const dx = enemy.x - player.x, dz = enemy.z - player.z;
  const len2 = dx * dx + dz * dz;
  if (len2 <= 1e-9) return 0;
  const b = ((base.target.x - player.x) * dx + (base.target.z - player.z) * dz) / len2;
  return Math.max(0, Math.min(1, b));
}

// Diagnostic helper (used by Node projection tests): reports every constraint
// for one candidate center bias / distance without changing the planner.
export function inspectEncounterFrame(base, inputs = {}, bias = null, dist = null) {
  const frame = inputs.frame || ENCOUNTER_FRAME;
  const ctx = buildContext(base, {...inputs, frame});
  if (!ctx) return null;
  const b = bias === null ? baseBiasFor(base, ctx.player, ctx.enemy) : bias;
  const d = dist === null ? base.dist : dist;
  const r = evaluateContext(base, ctx, b, d);
  return {...r, safe: ctx.safe, uis: ctx.uis,
    carSize: {width: r.car.width, height: r.car.height},
    enemySize: {width: r.foe.width, height: r.foe.height}};
}

// Returns a combat plan only when base is the default combat plan; every other
// mode (follow / drive / return) and unsupported layouts come back untouched.
export function encounterFramePlan(base, inputs = {}) {
  const frame = inputs.frame || ENCOUNTER_FRAME;
  if (!base || base.mode !== 'combat') return base;
  const ctx = buildContext(base, {...inputs, frame});
  if (!ctx) return base;
  const {layout} = ctx;
  const baseBias = baseBiasFor(base, ctx.player, ctx.enemy);
  const maxDist = Math.min(base.maxDist, Math.max(base.dist, frame.maxDist));
  let best = null, fallback = null;
  const seen = new Set();
  for (let b = baseBias; b >= -1e-9; b -= frame.biasStep) {
    const bias = Math.max(0, +b.toFixed(6));
    if (seen.has(bias)) continue;
    seen.add(bias);
    for (let d = base.dist; d <= maxDist + 1e-9; d += frame.distStep) {
      const dist = +d.toFixed(6);
      const r = evaluateContext(base, ctx, bias, dist);
      const centerMove = Math.hypot(r.plan.target.x - base.target.x, r.plan.target.z - base.target.z);
      const distMove = dist - base.dist;
      const cost = centerMove + distMove;
      const entry = {plan: r.plan, cost, centerMove, distMove, margin: r.margin,
        car: r.car, foe: r.foe, bias, dist, ok: r.ok};
      if (r.ok && (!best || cost < best.cost - 1e-9)) best = entry;
      if (!fallback || r.margin > fallback.margin) fallback = entry;
    }
  }
  const chosen = best || fallback;
  return {
    ...chosen.plan,
    frame: {
      kind: 'encounter-default-combat',
      bias: chosen.bias,
      dist: chosen.dist,
      centerMove: +chosen.centerMove.toFixed(3),
      distMove: +chosen.distMove.toFixed(3),
      minMargin: +chosen.margin.toFixed(1),
      fitted: Boolean(best),
      carBox: {x0: +chosen.car.x0.toFixed(1), y0: +chosen.car.y0.toFixed(1),
        x1: +chosen.car.x1.toFixed(1), y1: +chosen.car.y1.toFixed(1)},
      enemyBox: {x0: +chosen.foe.x0.toFixed(1), y0: +chosen.foe.y0.toFixed(1),
        x1: +chosen.foe.x1.toFixed(1), y1: +chosen.foe.y1.toFixed(1)},
    },
  };
}
