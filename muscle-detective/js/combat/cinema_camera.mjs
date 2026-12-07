// muscle-detective/js/combat/cinema_camera.mjs
// 俯瞰シネマカメラ（zombie-rogue v3.6.2 実証仕様準拠）。
//
// 厳守ルール:
// - 全6アングルを草やロープ・障害物に遮られない俯瞰・高め（height >= 1.05m, minHeight = 1.45m）へ統一。
// - playerFree 到達で即座に通常カメラへ復帰する。

export const CINEMA_CAMERA_MIN_HEIGHT = 1.45;

export const CINEMA_ANGLES = Object.freeze({
  side_high: Object.freeze({ dist: 3.6, height: 2.05, yawOffset: Math.PI * 0.48, lookY: 0.95 }),
  diag_high: Object.freeze({ dist: 3.8, height: 2.25, yawOffset: Math.PI * 0.28, lookY: 0.90 }),
  rear_diag: Object.freeze({ dist: 3.7, height: 2.15, yawOffset: Math.PI * 0.78, lookY: 0.95 }),
  front_high: Object.freeze({ dist: 3.5, height: 2.10, yawOffset: 0.18, lookY: 0.95 }),
  close_high: Object.freeze({ dist: 2.9, height: 1.85, yawOffset: Math.PI * 0.35, lookY: 0.65 }),
  top_down: Object.freeze({ dist: 2.8, height: 2.65, yawOffset: Math.PI * 0.22, lookY: 0.45 }),
});

/**
 * ペア技中の俯瞰シネマカメラ位置＆注視点を計算する純関数。
 * playerFree === true の場合は null を返し、呼び出し側で即通常カメラへ戻す。
 */
export function computeCinemaCameraPose(grappleState) {
  if (!grappleState || !grappleState.active || grappleState.playerFree || !grappleState.move) {
    return null;
  }
  const spec = CINEMA_ANGLES[grappleState.move.cameraAngle] || CINEMA_ANGLES.diag_high;
  const yaw = (grappleState.pairYaw || 0) + spec.yawOffset;
  const ox = grappleState.pairOrigin?.x || 0;
  const oy = grappleState.pairOrigin?.y || 0;
  const oz = grappleState.pairOrigin?.z || 0;

  // 技の進行に合わせてゆっくり回り込む（酔わない範囲 ±0.22rad）
  const progress = Math.min(1, grappleState.elapsed / Math.max(0.1, grappleState.move.playerFreeAt));
  const orbitYaw = yaw + (progress - 0.5) * 0.36;

  const camY = Math.max(oy + CINEMA_CAMERA_MIN_HEIGHT, oy + spec.height);
  return {
    pos: {
      x: ox + Math.sin(orbitYaw) * spec.dist,
      y: camY,
      z: oz + Math.cos(orbitYaw) * spec.dist,
    },
    look: {
      x: ox,
      y: oy + spec.lookY,
      z: oz,
    },
  };
}
