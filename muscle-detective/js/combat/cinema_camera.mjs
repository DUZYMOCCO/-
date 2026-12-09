// muscle-detective/js/combat/cinema_camera.mjs
// 俯瞰シネマカメラ（zombie-rogue v3.6.2 実証仕様＋ロープ回避＆横/縦2人収容フィッティング）。
//
// 厳守ルール:
// - 全6アングルを草やロープ・障害物に遮られない俯瞰・高め（height >= 1.05m, minHeight = 1.45m）へ統一。
// - playerFree 到達で即座に通常カメラへ復帰する（null 返し）。
// - 店先リングロープ帯（z=-1.45, y∈[0.90,1.72]）を横切る場合は鏡像・反対側・高俯瞰から
//   ロープを跨がない候補を自動選択し、さらに2人占有サンプルが画面内安全マージン（|NDC|<=0.85）へ
//   収まるよう距離を自動フィットする（横画面・縦画面両対応）。

export const CINEMA_CAMERA_MIN_HEIGHT = 1.45;

export const CINEMA_ANGLES = Object.freeze({
  side_high: Object.freeze({ dist: 3.6, height: 2.05, yawOffset: Math.PI * 0.48, lookY: 0.95 }),
  diag_high: Object.freeze({ dist: 3.8, height: 2.25, yawOffset: Math.PI * 0.28, lookY: 0.90 }),
  rear_diag: Object.freeze({ dist: 3.7, height: 2.15, yawOffset: Math.PI * 0.78, lookY: 0.95 }),
  front_high: Object.freeze({ dist: 3.5, height: 2.10, yawOffset: 0.18, lookY: 0.95 }),
  close_high: Object.freeze({ dist: 2.9, height: 1.85, yawOffset: Math.PI * 0.35, lookY: 0.65 }),
  top_down: Object.freeze({ dist: 2.8, height: 2.65, yawOffset: Math.PI * 0.22, lookY: 0.45 }),
});

export const ROPE_BOX = Object.freeze({ minX: -1.8, minY: 0.90, minZ: -1.50, maxX: 6.2, maxY: 1.72, maxZ: -1.40 });
const ROPE_CFG_LOCAL = Object.freeze({ x0: -1.8, x1: 6.2, z: -1.45, heights: Object.freeze([0.96, 1.31, 1.66]) });

const NDC_MARGIN = 0.85;
const MAX_CAM_DIST = 9.0;
export const PAIR_EXTENT = Object.freeze({ along: 1.55, lateral: 0.75, yLo: 0.05, yHi: 2.70 });

function segmentHitsBox(from, to, b) {
  let tmin = 0;
  let tmax = 1;
  const axes = [
    [from.x, to.x - from.x, b.minX, b.maxX],
    [from.y, to.y - from.y, b.minY, b.maxY],
    [from.z, to.z - from.z, b.minZ, b.maxZ],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-12) {
      if (o < lo || o > hi) return false;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return false;
    }
  }
  return tmax >= 0 && tmin <= 1;
}

/** ロープ平面 z=-1.45 を線分が横切る点（無ければ null）。診断用。 */
export function ropeCrossingPoint(from, to) {
  const dz = to.z - from.z;
  if (Math.abs(dz) < 1e-12) return null;
  const t = (ROPE_CFG_LOCAL.z - from.z) / dz;
  if (t < 0 || t > 1) return null;
  const x = from.x + (to.x - from.x) * t;
  const y = from.y + (to.y - from.y) * t;
  if (x < ROPE_CFG_LOCAL.x0 || x > ROPE_CFG_LOCAL.x1) return null;
  return { x, y, z: ROPE_CFG_LOCAL.z, t };
}

export function pairSamplePoints(origin, pairYaw) {
  const dirX = Math.sin(pairYaw);
  const dirZ = Math.cos(pairYaw);
  const latX = dirZ;
  const latZ = -dirX;
  const pts = [];
  for (const a of [-PAIR_EXTENT.along, PAIR_EXTENT.along]) {
    for (const l of [-PAIR_EXTENT.lateral, PAIR_EXTENT.lateral]) {
      for (const y of [origin.y + PAIR_EXTENT.yLo, origin.y + PAIR_EXTENT.yHi]) {
        pts.push({
          x: origin.x + dirX * a + latX * l,
          y,
          z: origin.z + dirZ * a + latZ * l,
        });
      }
    }
  }
  pts.push({ x: origin.x, y: origin.y + 1.35, z: origin.z });
  return pts;
}

/** ワールド点をカメラ姿勢（pos→look、up=+Y）で NDC へ投影する。 */
export function projectToNDC(point, camPos, look, fovDeg = 54, aspect = 16 / 9) {
  let fx = look.x - camPos.x;
  let fy = look.y - camPos.y;
  let fz = look.z - camPos.z;
  const fl = Math.hypot(fx, fy, fz) || 1e-9;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rl = Math.hypot(rx, ry, rz) || 1e-9;
  rx /= rl; ry /= rl; rz /= rl;
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  const vx = point.x - camPos.x;
  const vy = point.y - camPos.y;
  const vz = point.z - camPos.z;
  const cx = vx * rx + vy * ry + vz * rz;
  const cy = vx * ux + vy * uy + vz * uz;
  const cz = vx * fx + vy * fy + vz * fz;
  if (cz <= 1e-6) return { x: Infinity, y: Infinity, behind: true };
  const tanHalf = Math.tan((fovDeg * Math.PI) / 180 / 2);
  return { x: (cx / cz) / (tanHalf * aspect), y: (cy / cz) / tanHalf, behind: false };
}

function resolveAspect(opts) {
  if (Number.isFinite(opts.aspect) && opts.aspect > 0) return opts.aspect;
  if (Number.isFinite(opts.viewportW) && Number.isFinite(opts.viewportH) && opts.viewportH > 0) {
    return opts.viewportW / opts.viewportH;
  }
  if (typeof globalThis !== 'undefined' && globalThis.window?.innerWidth) {
    return globalThis.window.innerWidth / Math.max(1, globalThis.window.innerHeight);
  }
  return 16 / 9;
}

function buildPose(origin, pairYaw, spec, yawOffsetCand, heightOverride, drift) {
  const yaw = pairYaw + yawOffsetCand + drift;
  const camY = Math.max(origin.y + CINEMA_CAMERA_MIN_HEIGHT, origin.y + (heightOverride ?? spec.height));
  return {
    pos: {
      x: origin.x + Math.sin(yaw) * spec.dist,
      y: camY,
      z: origin.z + Math.cos(yaw) * spec.dist,
    },
    look: { x: origin.x, y: origin.y + spec.lookY, z: origin.z },
    yaw,
  };
}

function crossesRope(pose, origin) {
  const lowCenter = { x: origin.x, y: origin.y + 0.40, z: origin.z };
  if (segmentHitsBox(pose.pos, pose.look, ROPE_BOX)) return true;
  if (segmentHitsBox(pose.pos, lowCenter, ROPE_BOX)) return true;
  return false;
}

/**
 * ペア技中の俯瞰シネマカメラ位置＆注視点を計算する純関数。
 * playerFree === true の場合は null を返し、呼び出し側で即通常カメラへ戻す。
 */
export function computeCinemaCameraPose(grappleState, opts = {}) {
  if (!grappleState || !grappleState.active || grappleState.playerFree || !grappleState.move) {
    return null;
  }
  const spec = CINEMA_ANGLES[grappleState.move.cameraAngle] || CINEMA_ANGLES.diag_high;
  const origin = {
    x: grappleState.pairOrigin?.x || 0,
    y: grappleState.pairOrigin?.y || 0,
    z: grappleState.pairOrigin?.z || 0,
  };
  const pairYaw = grappleState.pairYaw || 0;
  const progress = Math.min(1, grappleState.elapsed / Math.max(0.1, grappleState.move.playerFreeAt));
  const drift = (progress - 0.5) * 0.36;

  const yawCands = [
    spec.yawOffset,
    -spec.yawOffset,
    spec.yawOffset + Math.PI,
    -spec.yawOffset + Math.PI,
  ];
  let pose = null;
  for (const h of [null, 3.0]) {
    for (const yc of yawCands) {
      const cand = buildPose(origin, pairYaw, spec, yc, h, drift);
      if (!crossesRope(cand, origin)) { pose = cand; break; }
    }
    if (pose) break;
  }
  if (!pose) {
    pose = buildPose(origin, pairYaw, spec, yawCands[0], 3.4, drift);
  }

  const aspect = resolveAspect(opts);
  const fovDeg = Number.isFinite(opts.fovDeg) ? opts.fovDeg : 54;
  const samples = pairSamplePoints(origin, pairYaw);
  for (let iter = 0; iter < 16; iter++) {
    let maxAbs = 0;
    for (const pt of samples) {
      const ndc = projectToNDC(pt, pose.pos, pose.look, fovDeg, aspect);
      maxAbs = Math.max(maxAbs, Math.abs(ndc.x), Math.abs(ndc.y));
    }
    if (maxAbs <= NDC_MARGIN) break;
    const distNow = Math.hypot(pose.pos.x - pose.look.x, pose.pos.y - pose.look.y, pose.pos.z - pose.look.z);
    if (distNow >= MAX_CAM_DIST) break;
    const scale = Math.min(1.18, MAX_CAM_DIST / distNow);
    pose = {
      ...pose,
      pos: {
        x: pose.look.x + (pose.pos.x - pose.look.x) * scale,
        y: pose.look.y + (pose.pos.y - pose.look.y) * scale,
        z: pose.look.z + (pose.pos.z - pose.look.z) * scale,
      },
    };
    if (scale <= 1.0001) break;
  }

  return { pos: pose.pos, look: pose.look };
}
