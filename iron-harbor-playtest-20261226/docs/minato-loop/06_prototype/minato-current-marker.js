// Private trial helper: placement of the existing white '現在地' world marker
// when the real 3D cart body shares the same ground point. It changes only the
// marker's local pose (dx/dy/dz, pin height) and whether it is shown. It never
// edits the route/snapshot, the HUD text, the camera, the car or the armor mesh.
// Pure math: no DOM, clock, random, storage, network or three.js import.
//
// Rules:
//  - On foot (no car): legacy free pose (the original walker marker).
//  - Driving (car present, in frame or not): the tall pin is never shown at the
//    car. The marker uses the same true ground point as the car's feet and is
//    shrunk to a very small foot cone/ring. If even that tiny marker would
//    overlap the car in frame, the world marker is hidden while the car is in
//    frame (the real car and the unchanged HUD/map already show the current
//    location), so no fake separate target is drawn and nothing is moved
//    sideways.

export const CURRENT_MARKER = Object.freeze({
  lift: .05,
  pin: Object.freeze({y: 1.6, height: 2.4, radius: .85}),
  base: Object.freeze({y: .12, radii: Object.freeze([1.15, 1.6])}),
  // So a driving marker is only ever a very small foot marker. Uniform scale
  // 0.125 makes the existing 2.4m cone 0.30m tall and 0.106m in radius; the
  // ground ring shrinks with it to roughly 0.3-0.4m radius, so it cannot hide
  // the ground or the car.
  floor: Object.freeze({y: .15, height: .30, baseScale: .28}),
  // Existing cart armor shell local envelope (05_art/cart.js 甲殻装甲).
  // Covers the roof/body area that must stay visible; wheels/undercarriage
  // and flags are outside this box on purpose.
  carEnvelope: Object.freeze({
    min: Object.freeze([-1.452, .921, -2.152]),
    max: Object.freeze([1.452, 2.629, 2.838]),
  }),
  pad: .006,
  viewportPad: .02,
  samples: 12,
});

const RAD = Math.PI / 180;

function finite(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

export function cameraBasis(camera) {
  const c = camera || {};
  const p = c.position || {}, t = c.target || {};
  const px = finite(p.x), py = finite(p.y), pz = finite(p.z);
  let fx = finite(t.x, px) - px, fy = finite(t.y, py) - py, fz = finite(t.z, pz) - pz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  // right = normalize(cross(forward, worldUp)); horizontal fallback when looking straight down.
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz);
  if (rl < 1e-8) { rx = 1; rz = 0; } else { rx /= rl; rz /= rl; }
  // up' = cross(right, forward)
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const fov = finite(c.fov, 46);
  const aspect = finite(c.aspect, 1.6) || 1.6;
  return {
    position: {x: px, y: py, z: pz},
    forward: {x: fx, y: fy, z: fz},
    right: {x: rx, y: 0, z: rz},
    up: {x: ux, y: uy, z: uz},
    tanHalf: Math.tan(fov * RAD / 2),
    aspect,
  };
}

export function projectPoint(point, basis) {
  const x = finite(point?.[0]), y = finite(point?.[1]), z = finite(point?.[2]);
  const dx = x - basis.position.x, dy = y - basis.position.y, dz = z - basis.position.z;
  const depth = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
  if (depth <= 1e-6) return {x: NaN, y: NaN, depth};
  const cx = dx * basis.right.x + dz * basis.right.z;
  const cy = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
  return {
    x: cx / (depth * basis.tanHalf * basis.aspect),
    y: cy / (depth * basis.tanHalf),
    depth,
  };
}

function projectPoints(points, basis) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, count = 0;
  for (const p of points) {
    const q = projectPoint(p, basis);
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) continue;
    minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x);
    minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y);
    count++;
  }
  return {minX, maxX, minY, maxY, count};
}

function overlaps(a, b, pad) {
  return a.count > 0 && b.count > 0 &&
    a.minX - pad < b.maxX && a.maxX + pad > b.minX &&
    a.minY - pad < b.maxY && a.maxY + pad > b.minY;
}

function insideViewport(box, pad) {
  return box.count > 0 && box.minX >= -1 + pad && box.maxX <= 1 - pad &&
    box.minY >= -1 + pad && box.maxY <= 1 - pad;
}

// True when any part of the projected box lies inside the normalized frame.
function touchesViewport(box) {
  return box.count > 0 && box.maxX > -1 && box.minX < 1 && box.maxY > -1 && box.minY < 1;
}

function hasCarPosition(car) {
  return Boolean(car) && Number.isFinite(car.x) && Number.isFinite(car.z);
}

function yawCosSin(rotationY) {
  const r = finite(rotationY);
  return [Math.cos(r), Math.sin(r)];
}

export function carEnvelopePoints(car, spec = CURRENT_MARKER) {
  const c = car || {};
  const cx = finite(c.x), cy = finite(c.y), cz = finite(c.z);
  const [co, si] = yawCosSin(c.rotationY);
  const min = spec.carEnvelope.min, max = spec.carEnvelope.max;
  const out = [];
  for (const lx of [min[0], max[0]])
    for (const ly of [min[1], max[1]])
      for (const lz of [min[2], max[2]]) {
        // Same three.js rotation.y convention as the mounted cart: x' = x*c + z*s, z' = -x*s + z*c.
        out.push([cx + lx * co + lz * si, cy + ly, cz - lx * si + lz * co]);
      }
  return out;
}

function markerModel(state, spec, size = {}) {
  const {origX, origZ, dx, dz, pinY, pinHeight, baseY, walkerY} = state;
  const pinRadius = size.pinRadius ?? spec.pin.radius;
  const baseScale = size.baseScale ?? 1;
  const mx = origX + dx, mz = origZ + dz;
  const pinBottomY = walkerY + pinY - pinHeight / 2;
  const pinTopY = walkerY + pinY + pinHeight / 2;
  const baseWorldY = walkerY + baseY;
  const points = [];
  const n = spec.samples;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    points.push([mx + pinRadius * Math.cos(a), pinBottomY + .01, mz + pinRadius * Math.sin(a)]);
  }
  points.push([mx, pinTopY, mz]);
  for (const r0 of spec.base.radii) {
    const r = r0 * baseScale;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      points.push([mx + r * Math.cos(a), baseWorldY + .07, mz + r * Math.sin(a)]);
    }
  }
  return {mx, mz, pinCenterY: walkerY + pinY, pinBottomY, pinTopY, baseWorldY, points};
}

// marker: {x, z} (snapshot position, unchanged), car: {x, z, y, rotationY},
// camera: {position, target, fov, aspect}, groundAt(x, z) -> terrain height.
// Without a car (on foot) the helper keeps the legacy free pose.
export function placeCurrentMarker(input, spec = CURRENT_MARKER) {
  const inp = input || {};
  const marker = inp.marker || {};
  const car = inp.car || null;
  const hasCar = hasCarPosition(car);
  const groundAt = typeof inp.groundAt === 'function' ? inp.groundAt : () => 0;
  const origX = finite(marker.x), origZ = finite(marker.z);
  const origGround = finite(groundAt(origX, origZ));
  const lift = spec.lift;
  const walkerY = origGround + lift;
  const basis = cameraBasis(inp.camera);
  const carBox = hasCar
    ? projectPoints(carEnvelopePoints(car, spec), basis)
    : {minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, count: 0};
  const baseYDefault = spec.base.y;

  const evaluate = ({mode, dx = 0, dz = 0, pinY, pinHeight, baseY = baseYDefault,
    pinRadius = spec.pin.radius, baseScale = 1}) => {
    const mx = origX + dx, mz = origZ + dz;
    const state = {origX, origZ, dx, dz, pinY, pinHeight, baseY, walkerY};
    const m = markerModel(state, spec, {pinRadius, baseScale});
    const markerBox = projectPoints(m.points, basis);
    const overlap = overlaps(markerBox, carBox, spec.pad);
    const inside = insideViewport(markerBox, spec.viewportPad);
    const scale = pinHeight / spec.pin.height;
    return {
      mode, x: origX, z: origZ, y: walkerY, dx, dz,
      pin: {
        dx, dz, y: pinY, height: pinHeight,
        scale, scaleY: scale,
        worldX: mx, worldY: m.pinCenterY, worldZ: mz,
      },
      base: {
        dx, dz, y: baseY, scale: baseScale,
        worldX: mx, worldY: m.baseWorldY, worldZ: mz,
      },
      markerBox, carBox, overlap, inside,
      points: m.points,
    };
  };

  // 1. Default marker pose, exact legacy numbers (on foot only).
  const free = evaluate({mode: 'free', pinY: spec.pin.y, pinHeight: spec.pin.height});
  const floorEval = () => {
    const s = spec.floor;
    const pinHeight = s.height;
    // Uniformly scaled cone: the same 2.4m/0.85m cone shrunk to a small foot mark.
    const scale = pinHeight / spec.pin.height;
    return evaluate({
      mode: 'floor', pinY: s.y, pinHeight,
      pinRadius: spec.pin.radius * scale,
      baseScale: s.baseScale ?? 1,
    });
  };
  // On foot (no car): keep the existing walker marker state.
  if (!hasCar) {
    return {...free, overlapBefore: false, carInFrame: false, visible: true, hiddenBy: null};
  }
  const carInFrame = touchesViewport(carBox);
  // Driving: never show the tall pin. Off frame or a non-overlapping view uses
  // only the very small true-foot marker at the same ground point.
  const floor = floorEval();
  if (!carInFrame || !floor.overlap) {
    return {...floor, overlapBefore: free.overlap, carInFrame, visible: true, hiddenBy: null};
  }

  // Still overlapping the car while the car is in frame: hide the world marker
  // (never move sideways to another spot; HUD/real car keep the location).
  return {
    ...floor, mode: 'hidden', overlapBefore: free.overlap, overlap: true,
    floorOverlap: floor.overlap, carInFrame: true, visible: false,
    hiddenBy: 'car-in-frame',
  };
}
