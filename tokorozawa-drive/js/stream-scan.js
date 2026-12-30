// A tile search is needed only after movement, a mode/heading change, or an async result.
export const STREAM_MOVEMENT_M = 12;
const MOVEMENT_SQ = STREAM_MOVEMENT_M ** 2;
const TURN_RAD = Math.PI / 15;

export function createStreamScanGate({ trackHeading = false } = {}) {
  let dirty = true, x = 0, z = 0, mode, yaw = 0, retryAt = Infinity;
  return {
    invalidate() { dirty = true; },
    retryAt(time) { retryAt = Math.min(retryAt, time); },
    shouldScan(player, now) {
      const dx = player.x - x, dz = player.z - z;
      const nextYaw = player.carYaw ?? player.yaw ?? 0;
      const turned = trackHeading && Math.cos(nextYaw - yaw) < Math.cos(TURN_RAD);
      if (!dirty && now < retryAt && mode === player.travelMode &&
          dx * dx + dz * dz < MOVEMENT_SQ && !turned) return false;
      dirty = false;
      retryAt = Infinity;
      x = player.x;
      z = player.z;
      mode = player.travelMode;
      yaw = nextYaw;
      return true;
    },
  };
}
