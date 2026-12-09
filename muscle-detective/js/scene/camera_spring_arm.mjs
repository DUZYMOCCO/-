// muscle-detective/js/scene/camera_spring_arm.mjs
// 通常探索カメラ用の軽量 AABB スラブ法スプリングアーム。
//
// 設計:
// - 毎フレームのメッシュ走査 Raycast は行わず、凍結した少数 AABB 群（14個）と
//   「頭部注視点 → 理想カメラ位置」線分のスラブ法交差判定のみ（最悪 < 0.033ms、ドローコール増 0）。
// - 遮蔽がある場合:
//   1) lookTarget 中心の yaw 回転（前回成立 yaw キャッシュ優先 → ±5°刻み最大 ±80°）で
//      距離を保ったままクリア位置を探す。
//   2) クリア位置が無ければ障害物手前（-margin）へ寄せてわずかに持ち上げる（プルイン）。

const box = (minX, minY, minZ, maxX, maxY, maxZ, id) =>
  Object.freeze({ minX, minY, minZ, maxX, maxY, maxZ, id });

export const OFFICE_SIGN_AABB = box(-0.06, 2.72, -5.96, 4.46, 3.70, -5.80, 'office_sign');

export const CAMERA_OCCLUDERS = Object.freeze([
  OFFICE_SIGN_AABB,
  box(-2.0, 0.16, -6.12, 1.1, 6.96, -5.88, 'detective_facade_left'),
  box(3.3, 0.16, -6.12, 6.4, 6.96, -5.88, 'detective_facade_right'),
  box(1.1, 2.51, -6.12, 3.3, 6.96, -5.88, 'detective_facade_lintel'),
  box(-2.0, 0.16, -6.11, 1.1, 3.56, -5.89, 'office_south_left'),
  box(3.3, 0.16, -6.11, 6.4, 3.56, -5.89, 'office_south_right'),
  box(1.1, 2.51, -6.11, 3.3, 3.56, -5.89, 'office_south_lintel'),
  box(-2.12, 0.16, -13.0, -1.88, 6.96, -5.88, 'detective_west_wall'),
  box(6.28, 0.16, -13.0, 6.52, 6.96, -5.88, 'detective_east_wall'),
  box(-13.0, 0.16, -13.0, -6.2, 6.76, -5.88, 'greengrocer_facade'),
  box(-12.65, 2.57, -6.0, -9.55, 3.11, -4.65, 'greengrocer_awning_w'),
  box(-8.9, 2.57, -6.0, -6.5, 3.11, -4.65, 'greengrocer_awning_e'),
  box(-14.5, 0.16, 11.28, -5.5, 7.66, 18.0, 'south_shops_facade'),
  box(-13.2, 2.57, 10.05, -6.8, 3.06, 11.4, 'south_shops_awning'),
  box(8.8, 0.16, -13.0, 14.0, 6.66, -6.58, 'shutter_shop_facade'),
  box(-3.6, 0.16, 11.22, 10.6, 10.16, 20.0, 'city_hall_facade'),
  // 商店街ネオンサイン裏板（city_life.mjs NEON_SIGNS 準拠）
  box(-6.0, 2.95, -5.95, -3.0, 3.95, -5.70, 'neon_shop_pink'),
  box(0.4, 3.10, -5.95, 2.8, 4.00, -5.70, 'neon_office_amber'),
  box(16.2, 2.95, -5.95, 18.8, 3.85, -5.70, 'neon_park_cyan'),
  box(-12.1, 3.05, -5.95, -9.9, 3.95, -5.70, 'neon_west_violet'),
  box(-9.4, 2.80, 11.10, -6.6, 3.80, 11.35, 'neon_south_coral'),
]);

/** 線分 from → to が AABB（＋任意の安全半径 pad）に入る入口 t（0..1）を返す。交差なしは null。スラブ法。 */
export function segmentAABBEntry(from, to, b, pad = 0) {
  let p = pad > 0 ? pad : 0;
  // 注視点 from 自体がパディング内に含まれる場合はパディングを無効化して自己衝突を防ぐ
  if (
    p > 0 &&
    from.x >= b.minX - p && from.x <= b.maxX + p &&
    from.y >= b.minY - p && from.y <= b.maxY + p &&
    from.z >= b.minZ - p && from.z <= b.maxZ + p
  ) {
    p = 0;
  }
  let tmin = 0;
  let tmax = 1;
  const axes = [
    [from.x, to.x - from.x, b.minX - p, b.maxX + p],
    [from.y, to.y - from.y, b.minY - p, b.maxY + p],
    [from.z, to.z - from.z, b.minZ - p, b.maxZ + p],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-12) {
      if (o < lo || o > hi) return null;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

/** look → desired を最初に遮る occluder を返す（無ければ null）。 */
export function firstOcclusion(look, desired, occluders = CAMERA_OCCLUDERS, pad = 0) {
  const len = Math.hypot(desired.x - look.x, desired.y - look.y, desired.z - look.z);
  let best = null;
  for (const b of occluders) {
    const t = segmentAABBEntry(look, desired, b, pad);
    if (t !== null && t > 1e-4 && (!best || t < best.t)) {
      best = { t, dist: t * len, boxId: b.id };
    }
  }
  return best;
}

/**
 * 通常探索カメラの遮蔽回避。
 * @param {{x:number,y:number,z:number}} lookTarget 頭部注視点（player.y + 1.85 推奨）
 * @param {{x:number,y:number,z:number}} desiredPos 理想カメラ位置
 * @param {Array} occluders AABB 群
 * @param {object} opts {margin, minDist, lift, maxYawDeg, yawStepDeg, preferYawDeg, cameraRadius}
 * @returns {{pos:{x:number,y:number,z:number}, mode:'clear'|'yaw'|'pullin', yawOffsetDeg:number, hitDist:number|null, boxId:string|null}}
 */
export function resolveCameraOcclusion(lookTarget, desiredPos, occluders = CAMERA_OCCLUDERS, opts = {}) {
  const margin = opts.margin ?? 0.3;
  const minDist = opts.minDist ?? 0.9;
  const lift = opts.lift ?? 0.22;
  const maxYawDeg = opts.maxYawDeg ?? 80;
  const yawStepDeg = opts.yawStepDeg ?? 5;
  const preferYawDeg = Number.isFinite(opts.preferYawDeg) ? opts.preferYawDeg : 0;
  const cameraRadius = Number.isFinite(opts.cameraRadius) ? Math.max(0, opts.cameraRadius) : 0.45;

  const hit = firstOcclusion(lookTarget, desiredPos, occluders, cameraRadius);
  if (!hit) {
    return { pos: { ...desiredPos }, mode: 'clear', yawOffsetDeg: 0, hitDist: null, boxId: null };
  }

  const ox = desiredPos.x - lookTarget.x;
  const oy = desiredPos.y - lookTarget.y;
  const oz = desiredPos.z - lookTarget.z;

  const tryYaw = (degSigned) => {
    const a = (degSigned * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const cand = {
      x: lookTarget.x + ox * cos + oz * sin,
      y: desiredPos.y,
      z: lookTarget.z - ox * sin + oz * cos,
    };
    return firstOcclusion(lookTarget, cand, occluders, cameraRadius) ? null : cand;
  };

  // 前回成立した yaw オフセットがあれば最初に試してジッターと計算量を抑制
  if (preferYawDeg !== 0 && Math.abs(preferYawDeg) <= maxYawDeg) {
    const cached = tryYaw(preferYawDeg);
    if (cached) {
      return { pos: cached, mode: 'yaw', yawOffsetDeg: preferYawDeg, hitDist: hit.dist, boxId: hit.boxId };
    }
  }

  // 1) yaw 回転でクリアを探す（距離を保つ）。±交互に小さい角度から。
  for (let deg = yawStepDeg; deg <= maxYawDeg; deg += yawStepDeg) {
    for (const sgn of [1, -1]) {
      const degSigned = deg * sgn;
      const cand = tryYaw(degSigned);
      if (cand) {
        return { pos: cand, mode: 'yaw', yawOffsetDeg: degSigned, hitDist: hit.dist, boxId: hit.boxId };
      }
    }
  }

  // 2) プルイン：障害物の手前（-margin）に寄せ、わずかに持ち上げる。
  const len = Math.hypot(ox, oy, oz) || 1e-6;
  const safe = Math.max(minDist, hit.dist - margin);
  const s = safe / len;
  return {
    pos: {
      x: lookTarget.x + ox * s,
      y: lookTarget.y + oy * s + lift,
      z: lookTarget.z + oz * s,
    },
    mode: 'pullin',
    yawOffsetDeg: 0,
    hitDist: hit.dist,
    boxId: hit.boxId,
  };
}
