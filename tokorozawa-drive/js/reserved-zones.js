/**
 * 所沢ドライブシミュレータ 3D — 再現予定区画・ノータッチ保護ゾーン定義
 * 所沢温泉 湯楽の里（埼玉県所沢市下富604、広域計画 0570-072）を含む保護区画を
 * お祭り・田園・森林・沿道プロップ等の全自動生成処理から完全に除外する。
 * DOM / WebGL 非依存の純粋JSモジュール。
 */

export const YURAKU_NO_SATO_ZONE = {
  id: 'tokorozawa_yuraku_no_sato',
  name: '所沢温泉 湯楽の里（再現予定区画）',
  address: '埼玉県所沢市下富604',
  center: [2079.7, 598.3],
  latLon: [35.826361, 139.470269],
  planBlocks: ['0570-072'],
  // 0570-072 (x=[2015..2439], z=[197..910]) + 前面県道6号沿い・周辺バッファを完全包含
  bounds: { minX: 1945, maxX: 2510, minZ: 127, maxZ: 980 },
};

export const RESERVED_ZONES = [YURAKU_NO_SATO_ZONE];

/**
 * 指定座標 (x, z) がノータッチ保護ゾーン内（extraMargin 拡張含む）かどうか判定する
 */
export function isInReservedZone(x, z, extraMargin = 0) {
  const m = Number.isFinite(extraMargin) ? extraMargin : 0;
  for (let i = 0; i < RESERVED_ZONES.length; i++) {
    const b = RESERVED_ZONES[i].bounds;
    if (x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m) {
      return true;
    }
  }
  return false;
}

/**
 * 軸平行バウンディングボックスが保護ゾーンと重なるかどうか判定する
 */
export function intersectsReservedZone(minX, maxX, minZ, maxZ, extraMargin = 0) {
  const m = Number.isFinite(extraMargin) ? extraMargin : 0;
  for (let i = 0; i < RESERVED_ZONES.length; i++) {
    const b = RESERVED_ZONES[i].bounds;
    if (maxX >= b.minX - m && minX <= b.maxX + m && maxZ >= b.minZ - m && minZ <= b.maxZ + m) {
      return true;
    }
  }
  return false;
}

/**
 * 線分 (ax, az) -> (bx, bz) が保護ゾーン内を通過または侵入するか判定する
 */
export function segmentHitsReservedZone(ax, az, bx, bz, extraMargin = 0) {
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minZ = Math.min(az, bz);
  const maxZ = Math.max(az, bz);
  if (!intersectsReservedZone(minX, maxX, minZ, maxZ, extraMargin)) return false;
  const len = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(len / 15));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    if (isInReservedZone(ax + (bx - ax) * t, az + (bz - az) * t, extraMargin)) {
      return true;
    }
  }
  return false;
}
