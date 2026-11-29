/**
 * ABYSS DIVE — 3D フローティング・オリジン基盤（40,000 マイル対応 / 純粋ロジック）
 *
 * 地球 3,960 マイル＋木星内部海 36,000 マイル＝総計 40,000 マイル（約 6,437 万 m）の
 * 広大な 3D 空間では、WebGL の 32bit 浮動小数点（Float32）座標が遠方でジッターを起こす。
 * 本モジュールは自艇のレンダリング座標を常に原点付近（±threshold）へ留め、
 * 絶対座標のオフセットを 64bit 倍精度（worldOffset）で累積管理する。
 */

/**
 * フローティング・オリジン管理インスタンスを生成する。
 * @param {object} [opts] { threshold?: number }
 */
export function createFloatingOrigin(opts = {}) {
  const threshold = Number.isFinite(opts.threshold) && opts.threshold > 0 ? opts.threshold : 64;
  const worldOffset = { x: 0, y: 0, z: 0 };
  let shiftCount = 0;

  /** ローカル座標から 64bit 絶対ワールド座標へ変換する。 */
  function toWorld(localPos, out = { x: 0, y: 0, z: 0 }) {
    out.x = localPos.x + worldOffset.x;
    out.y = localPos.y + worldOffset.y;
    out.z = localPos.z + worldOffset.z;
    return out;
  }

  /** 64bit 絶対ワールド座標から現在のローカルレンダリング座標へ変換する。 */
  function toLocal(worldPos, out = { x: 0, y: 0, z: 0 }) {
    out.x = worldPos.x - worldOffset.x;
    out.y = worldPos.y - worldOffset.y;
    out.z = worldPos.z - worldOffset.z;
    return out;
  }

  /**
   * プレイヤーのローカル座標が閾値を超えた場合、原点付近へ引き戻すシフト量 delta を返す。
   * 呼び出し側は `worldRoot.position -= delta`、`camera.position -= delta` などを適用する。
   */
  function recenterIfNeeded(localPos) {
    const dx = Math.abs(localPos.x) >= threshold ? Math.trunc(localPos.x / threshold) * threshold : 0;
    const dy = Math.abs(localPos.y) >= threshold ? Math.trunc(localPos.y / threshold) * threshold : 0;
    const dz = Math.abs(localPos.z) >= threshold ? Math.trunc(localPos.z / threshold) * threshold : 0;
    if (dx === 0 && dy === 0 && dz === 0) {
      return { shifted: false, delta: { x: 0, y: 0, z: 0 } };
    }
    worldOffset.x += dx;
    worldOffset.y += dy;
    worldOffset.z += dz;
    localPos.x -= dx;
    localPos.y -= dy;
    localPos.z -= dz;
    shiftCount++;
    return { shifted: true, delta: { x: dx, y: dy, z: dz } };
  }

  /** ワープ時などに指定の絶対ワールド座標を基準として worldOffset を即座に再設定する。 */
  function snapToWorld(worldPos) {
    const ox = Math.trunc(worldPos.x / threshold) * threshold;
    const oy = Math.trunc(worldPos.y / threshold) * threshold;
    const oz = Math.trunc(worldPos.z / threshold) * threshold;
    const delta = {
      x: ox - worldOffset.x,
      y: oy - worldOffset.y,
      z: oz - worldOffset.z,
    };
    worldOffset.x = ox;
    worldOffset.y = oy;
    worldOffset.z = oz;
    if (delta.x !== 0 || delta.y !== 0 || delta.z !== 0) shiftCount++;
    return {
      delta,
      localPos: {
        x: worldPos.x - ox,
        y: worldPos.y - oy,
        z: worldPos.z - oz,
      },
    };
  }

  function getStats() {
    return {
      threshold,
      shiftCount,
      worldOffset: { x: worldOffset.x, y: worldOffset.y, z: worldOffset.z },
    };
  }

  return {
    threshold,
    worldOffset,
    toWorld,
    toLocal,
    recenterIfNeeded,
    snapToWorld,
    getStats,
  };
}

/**
 * Three.js の Object3D（または配列）をフローティング・オリジンの delta 分だけシフトする。
 */
export function shiftObjectPosition(obj, delta) {
  if (!obj || !obj.position) return;
  obj.position.x -= delta.x;
  obj.position.y -= delta.y;
  obj.position.z -= delta.z;
}
