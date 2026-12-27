// 葉の海ルート隔離候補の「同じ車で短距離走行」表示モデル。
// 既存の眺めるだけの要求（leaf-route-core.js の openSceneryRequest）をそのまま使い、
// 到着判定・既存入口・サムネイル・セーブ非接触は変えずに、本編の実状態 driveProfile の
// 車両・装甲を子シーンへ渡す指定だけを足す。DOM / WebGL / 保存には触れない。
import {openSceneryRequest, sceneryLabel} from './leaf-route-core.js';
import {
  SHORT_DRIVE_LIMIT_M,
  LEAF_DRIVE_FLAG,
  LEAF_DRIVE_ON_VALUE,
  LEAF_DRIVE_PARAMS,
  normalizeVehicle,
  vehicleLabel,
  vehicleQueryParams,
} from './leaf-short-drive.js';

export const LEAF_DRIVE_MODE = 'short-drive';
export const LEAF_DRIVE_OWNERSHIP = 'same-as-main';

export const DRIVE_PANEL_NOTE =
  'シオ東の道の先に着くと、本編と同じ車・装甲のまま葉の海を'
  + ` ${SHORT_DRIVE_LIMIT_M} m まで走れます。本編の位置はそのままです。`;

// 独立フラグの判定。options.drive が明示されたらそれを優先する（Node テスト用）。
// ブラウザでは既定の葉の海ルート候補（?leaf-route=1 または隔離候補ページ）で有効、
// ?leaf-drive=0 のときだけ従来の眺めるだけの表示へ戻せる。
export function resolveLeafDriveEnabled(options = {}, location = globalThis.location ?? null) {
  if (options && Object.prototype.hasOwnProperty.call(options, 'drive')) return options.drive === true || options.drive === '1';
  if (!location) return false;
  const search = String(location.search ?? '');
  const params = new URLSearchParams(search);
  const flag = params.get(LEAF_DRIVE_FLAG);
  if (flag === '0' || flag === 'off') return false;
  if (flag === LEAF_DRIVE_ON_VALUE) return true;
  if (params.get('leaf-route') === '1') return true;
  const pathname = String(location.pathname ?? '');
  return /leaf-route-20261227\/index\.html$/.test(pathname);
}

// 本編の実状態から、今の車両・装甲を読む（書き換えない）。
// 通常は state.driveProfile（workshop.rideProfile）。予備として equipped と parts から
// 装甲レシピを引くが、見つからなければ bare へ倒す。
export function vehicleProfileFromState(state) {
  if (!state || typeof state !== 'object') return normalizeVehicle(null);
  if (state.driveProfile && typeof state.driveProfile === 'object') return normalizeVehicle(state.driveProfile);
  const equipped = state.equipped;
  if (!equipped || typeof equipped !== 'object') return normalizeVehicle(null);
  let armor = equipped.armor;
  if (armor !== 'bare' && Array.isArray(state.parts)) {
    const part = state.parts.find(item => item && item.id === armor);
    if (part && typeof part.recipe === 'string') armor = part.recipe;
  }
  return normalizeVehicle({armor, chassis: equipped.chassis, front: equipped.front});
}

export function driveEntrySrc(baseSrc, kind, profile) {
  const vehicle = normalizeVehicle(profile);
  return baseSrc + '?leaf=' + encodeURIComponent(kind)
    + '&' + LEAF_DRIVE_FLAG + '=' + LEAF_DRIVE_ON_VALUE
    + '&' + vehicleQueryParams(vehicle);
}

// 到着済みの既存要求に、同じ車・装甲・短距離上限を載せて返す。
// 未到着・不正な色は既存の fail closed をそのまま返す。
export function openLeafDriveRequest(watch, kind, profile) {
  const base = openSceneryRequest(watch, kind);
  if (!base.ok) return base;
  const vehicle = normalizeVehicle(profile);
  const label = base.label;
  return Object.freeze({
    ...base,
    mode: LEAF_DRIVE_MODE,
    sceneryOnly: false,
    drive: true,
    vehicle,
    driveLimitM: SHORT_DRIVE_LIMIT_M,
    ownership: LEAF_DRIVE_OWNERSHIP,
    // 既存の入口 URL に、独立フラグと車両・装甲の 3 値だけを足す。座標は含めない。
    src: base.src + '&' + LEAF_DRIVE_FLAG + '=' + LEAF_DRIVE_ON_VALUE + '&' + vehicleQueryParams(vehicle),
    title: label + `（葉の海・${SHORT_DRIVE_LIMIT_M} m）`,
    note:
      '本編と同じ車・装甲のまま、葉の海を'
      + ` ${SHORT_DRIVE_LIMIT_M} m まで走れます。本編の位置・積荷はそのままです。`,
    childVehicleNote:
      `本編と同じ車・装甲（${vehicleLabel(vehicle)}）・`
      + `${SHORT_DRIVE_LIMIT_M} m まで。本編はそのままです。`,
  });
}

export function leafDriveModeText(vehicle) {
  return '葉の海を走行中';
}

export function leafDriveStatusText(kind, vehicle) {
  const label = sceneryLabel(kind) || '葉の海';
  return `葉の海（${label}）を走っています。本編はそのままです。`;
}

export function leafDriveSceneryLabel(kind, vehicle) {
  const label = sceneryLabel(kind) || '葉の海';
  return `${label}（葉の海・${SHORT_DRIVE_LIMIT_M} m）`;
}

export function leafDriveButtonLabel(kind, vehicle) {
  return `葉の海を開く：${sceneryLabel(kind)}（${SHORT_DRIVE_LIMIT_M} m・${vehicleLabel(vehicle)}）`;
}

export {LEAF_DRIVE_PARAMS};
