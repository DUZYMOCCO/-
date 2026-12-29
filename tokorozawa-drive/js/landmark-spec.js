/**
 * 僕、アルバイトォォ！3D — ランドマーク＆暫定オブジェクト差し替え規格（v1）
 * 暫定住宅を後から本物のランドマークへ安全に差し替えるための純粋JSヘルパー。
 * DOM / Three.js 非依存で単体テスト可能。
 */

export const LANDMARK_SCHEMA_VERSION = 1;

export const VALID_CATEGORIES = new Set([
  'konbini',
  'house',
  'school',
  'hospital',
  'station',
  'commercial',
  'park',
]);

/**
 * ランドマーク記述オブジェクト（spec）の検証
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateLandmarkSpec(spec) {
  const errors = [];
  if (!spec || typeof spec !== 'object') {
    return { ok: false, errors: ['spec must be an object'] };
  }
  if (spec.schema !== LANDMARK_SCHEMA_VERSION) {
    errors.push(`schema must be ${LANDMARK_SCHEMA_VERSION}`);
  }
  if (typeof spec.id !== 'string' || !spec.id.trim()) {
    errors.push('id must be a non-empty string');
  }
  if (typeof spec.name !== 'string' || !spec.name.trim()) {
    errors.push('name must be a non-empty string');
  }
  if (!VALID_CATEGORIES.has(spec.category)) {
    errors.push(`category must be one of: ${[...VALID_CATEGORIES].join(', ')}`);
  }
  if (spec.status !== undefined && spec.status !== 'placeholder' && spec.status !== 'custom') {
    errors.push('status must be "placeholder" or "custom"');
  }
  if (
    !Array.isArray(spec.center) ||
    spec.center.length !== 2 ||
    !Number.isFinite(spec.center[0]) ||
    !Number.isFinite(spec.center[1])
  ) {
    errors.push('center must be [x, z] finite numbers');
  }
  const fp = spec.footprint;
  if (
    !fp ||
    typeof fp !== 'object' ||
    !Number.isFinite(fp.minX) ||
    !Number.isFinite(fp.maxX) ||
    !Number.isFinite(fp.minZ) ||
    !Number.isFinite(fp.maxZ) ||
    fp.minX >= fp.maxX ||
    fp.minZ >= fp.maxZ
  ) {
    errors.push('footprint must have finite minX < maxX and minZ < maxZ');
  }
  if (!spec.replaces || typeof spec.replaces !== 'object') {
    errors.push('replaces must be an object');
  } else {
    for (const key of ['gsiLots', 'planBlocks', 'houseIds']) {
      if (spec.replaces[key] !== undefined && !Array.isArray(spec.replaces[key])) {
        errors.push(`replaces.${key} must be an array when provided`);
      }
    }
  }
  if (spec.apron !== undefined) {
    const a = spec.apron;
    if (
      !a ||
      !Number.isFinite(a.cx) ||
      !Number.isFinite(a.cz) ||
      !Number.isFinite(a.halfX) ||
      !Number.isFinite(a.halfZ) ||
      a.halfX <= 0 ||
      a.halfZ <= 0
    ) {
      errors.push('apron must have finite cx, cz, halfX > 0, halfZ > 0');
    }
  }
  if (spec.driveway !== undefined) {
    const d = spec.driveway;
    if (
      !d ||
      !Number.isFinite(d.xMin) ||
      !Number.isFinite(d.xMax) ||
      !Number.isFinite(d.zMin) ||
      !Number.isFinite(d.zMax) ||
      d.xMin >= d.xMax ||
      d.zMin >= d.zMax
    ) {
      errors.push('driveway must have finite xMin < xMax and zMin < zMax');
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * 登録済みランドマークが置き換える1kmコア内GSI建物インデックスの集合
 */
export function collectReplacedGsiLots(specs) {
  const lots = new Set();
  for (const spec of specs || []) {
    for (const lot of spec?.replaces?.gsiLots || []) {
      if (Number.isInteger(lot)) lots.add(lot);
    }
  }
  return lots;
}

/**
 * 暫定住宅1棟がいずれかのランドマークspecに占有・置換対象となっているか判定
 */
export function isPlaceholderClaimed(house, specs, pad = 2.0) {
  if (!house || !specs || specs.length === 0) return false;
  const r = Math.hypot(house.w || 0, house.d || 0) * 0.5;
  for (const spec of specs) {
    if (!spec) continue;
    const rep = spec.replaces;
    if (rep?.houseIds && rep.houseIds.includes(house.id)) return true;
    if (rep?.planBlocks && house.blockKey && rep.planBlocks.includes(house.blockKey)) return true;
    const fp = spec.footprint;
    if (fp) {
      const loX = fp.minX - pad;
      const hiX = fp.maxX + pad;
      const loZ = fp.minZ - pad;
      const hiZ = fp.maxZ + pad;
      const dx = Math.max(loX - house.x, 0, house.x - hiX);
      const dz = Math.max(loZ - house.z, 0, house.z - hiZ);
      if (dx * dx + dz * dz <= r * r) return true;
    }
  }
  return false;
}

/**
 * 登録済みランドマークと重ならない有効な暫定住宅だけを返す
 */
export function filterActivePlaceholders(houses, specs, pad = 2.0) {
  if (!Array.isArray(houses)) return [];
  if (!Array.isArray(specs) || specs.length === 0) return houses.slice();
  return houses.filter((h) => !isPlaceholderClaimed(h, specs, pad));
}

/**
 * 指定座標 (x, z) がいずれかのランドマークの車両乗入部（縁石カット）に含まれるか
 */
export function matchesAnyDriveway(x, z, specs) {
  if (!Array.isArray(specs)) return false;
  for (const spec of specs) {
    const d = spec?.driveway;
    if (!d) continue;
    if (x >= d.xMin && x <= d.xMax && z >= d.zMin && z <= d.zMax) return true;
  }
  return false;
}
