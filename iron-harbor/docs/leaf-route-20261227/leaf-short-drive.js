// 葉の海の短距離走行（既存の葉海シーンへ本編と同じ車・装甲を渡すための純モデル）。
// DOM / WebGL / Three.js / 保存 / 時計 / 乱数 / 通信に触れない。
//
// 既存の葉の海（朱の落ち葉の海・黄金の落ち葉の海）は、もともと初号車「鴎」で走る
// 独立した走行試作を持つ。ここではその美術・走行をそのまま使い、
// - 本編の実状態 driveProfile（装甲・車台・前面）を同じ車として子シーンへ渡す
// - 子シーンで走れる距離を短距離（SHORT_DRIVE_LIMIT_M）に区切る
// ための値の正規化・URL の受け渡し・上限の判定だけを持つ。
// 位置・向き・積荷・セーブの書き換えはしない。

// 文字を読まなくても見分けられる既存アイコン（開く▶／戻る↩）を使う。
import {ACTION_ICONS} from './leaf-route-core.js';

export const LEAF_DRIVE_FLAG = 'leaf-drive';
export const LEAF_DRIVE_ON_VALUE = '1';
export const SHORT_DRIVE_LIMIT_M = 40;
export const LEAF_DRIVE_PARAMS = Object.freeze(['armor', 'chassis', 'front']);

export const LEAF_ARMOR_IDS = Object.freeze(['bare', 'patch', 'shell']);
export const LEAF_CHASSIS_IDS = Object.freeze(['cart', 'skiff']);
export const LEAF_FRONT_IDS = Object.freeze(['none', 'ram', 'bumper']);

export const LEAF_ARMOR_LABELS = Object.freeze({
  bare: '装甲なし',
  patch: '継ぎ板の装甲',
  shell: '鉄殻の装甲',
});
export const LEAF_CHASSIS_LABELS = Object.freeze({
  cart: '初号車 鴎',
  skiff: '浅瀬艇',
});
export const LEAF_FRONT_LABELS = Object.freeze({
  none: '前面なし',
  ram: 'ラム',
  bumper: '補強バンパー',
});

// 子シーンのキー操作（WASD / 矢印 / Space / R）。上限に達したらこの集合を止める。
export const LEAF_DRIVE_KEYS = Object.freeze([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'KeyR',
]);

function oneOf(value, allowed) {
  return typeof value === 'string' && allowed.includes(value) ? value : null;
}

// 本編の driveProfile（workshop.rideProfile）や URL の値を、子シーンの buildCart が
// そのまま読める 3 つの値へ寄せる。知らない値は safety 側（bare/cart/none）へ倒す。
export function normalizeVehicle(profile) {
  let armor = profile?.armor;
  if (armor === true) armor = 'patch';
  const chassis = profile?.chassis === 'skiff' ? 'skiff' : 'cart';
  const frontRaw = profile?.front === '' ? 'none' : profile?.front;
  const front = oneOf(frontRaw, LEAF_FRONT_IDS) ?? 'none';
  return Object.freeze({
    armor: oneOf(armor, LEAF_ARMOR_IDS) ?? 'bare',
    chassis,
    front,
  });
}

export function vehicleLabel(profile) {
  const vehicle = normalizeVehicle(profile);
  const armor = LEAF_ARMOR_LABELS[vehicle.armor];
  const chassis = LEAF_CHASSIS_LABELS[vehicle.chassis];
  const front = vehicle.front === 'none' ? '' : '・' + LEAF_FRONT_LABELS[vehicle.front];
  return armor + '／' + chassis + front;
}

// 車両の 3 値を URL の query 文字列へ（armor=...&chassis=...&front=...）。
export function vehicleQueryParams(profile) {
  const vehicle = normalizeVehicle(profile);
  const params = new URLSearchParams();
  for (const key of LEAF_DRIVE_PARAMS) params.set(key, vehicle[key]);
  return params.toString();
}

export function vehicleFromSearch(search = '') {
  const params = new URLSearchParams(search || '');
  return normalizeVehicle({
    armor: params.get('armor'),
    chassis: params.get('chassis'),
    front: params.get('front'),
  });
}

// ?leaf-drive=1 のときだけ同じ車・短距離走行モードを有効にする。
// 既定は無効（既存の眺めるだけの入口はそのまま残す）。
export function leafDriveEnabled(search = '') {
  const params = new URLSearchParams(search || '');
  return params.get(LEAF_DRIVE_FLAG) === LEAF_DRIVE_ON_VALUE;
}

// 入口（leaf-ocean-entry.html）から子ルート（maple/ginkgo）へ、?baseline=1 と
// 同じ車・短距離走行の指定だけを引き継ぐ。?leaf= は入口側が選ぶので渡さない。
export function leafDriveChildSrc(routeSrc, search = '') {
  const params = new URLSearchParams(search || '');
  const forward = new URLSearchParams();
  if (params.get('baseline') === '1') forward.set('baseline', '1');
  if (leafDriveEnabled(search)) {
    forward.set(LEAF_DRIVE_FLAG, LEAF_DRIVE_ON_VALUE);
    const vehicle = vehicleFromSearch(search);
    for (const key of LEAF_DRIVE_PARAMS) forward.set(key, vehicle[key]);
  }
  const query = forward.toString();
  return query ? routeSrc + '?' + query : routeSrc;
}

// ---- 短距離走行の上限（子シーンの走行距離に掛ける） --------------------------------
// odometer の絶対値の増分を累積し、上限に達したら入力を 0 にする。
// 往復・前後どちらに動いても「走った距離」で数える（見た目だけの背景拡張にしない）。
export function createShortDrive(limit = SHORT_DRIVE_LIMIT_M, odometer = 0) {
  const max = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Number(limit) : SHORT_DRIVE_LIMIT_M;
  const start = Number.isFinite(Number(odometer)) ? Number(odometer) : 0;
  return Object.freeze({
    limit: max,
    lastOdometer: start,
    travelled: 0,
    remaining: max,
    reached: false,
  });
}

export function observeShortDrive(state, odometer) {
  if (!state || typeof state !== 'object') return state;
  const next = Number(odometer);
  if (!Number.isFinite(next)) return state;
  const delta = Math.abs(next - state.lastOdometer);
  const travelled = Math.min(state.limit, state.travelled + delta);
  const reached = travelled >= state.limit - 1e-9;
  return Object.freeze({
    limit: state.limit,
    lastOdometer: next,
    travelled,
    remaining: Math.max(0, state.limit - travelled),
    reached,
  });
}

export function clampShortDriveInput(state, input = {}) {
  const throttle = Number.isFinite(Number(input?.throttle)) ? Number(input.throttle) : 0;
  const steer = Number.isFinite(Number(input?.steer)) ? Number(input.steer) : 0;
  if (!state?.reached) return {throttle, steer};
  return {throttle: 0, steer: 0};
}

export function shortDriveExceeded(state, drive) {
  return !!(state?.reached && Number(drive?.speed) > 0);
}

// 赤（紅楓）と金（銀杏）で共通に使う制動距離。減速度は既存子シーンの走行コアの値。
// 既存コアは書き換えず、この表とテストで一致を確かめる。
export const SHORT_DRIVE_BRAKE_DECEL = Object.freeze({maple: 12, ginkgo: 9.5});
// 子シーンの走行は 1 step ごとに減速してから進むため、連続式 v^2/(2a) より
// わずかに手前で止まる。上限ちょうど手前で止まって reached にならないのを避けるため、
// 0.1 m だけ遅らせて停止位置が上限をわずかに越えるようにする。
export const SHORT_DRIVE_STOP_OVERSHOOT_M = 0.1;

export function shortDriveBrakeDistance(speed, kind = 'maple') {
  const v = Math.abs(Number(speed));
  const decel = SHORT_DRIVE_BRAKE_DECEL[kind] ?? SHORT_DRIVE_BRAKE_DECEL.maple;
  if (!Number.isFinite(v) || v <= 0) return 0;
  const distance = (v * v) / (2 * decel);
  return Math.max(0, distance - SHORT_DRIVE_STOP_OVERSHOOT_M);
}

export function shortDriveText(state) {
  if (!state) return '';
  if (state.reached) {
    return `走る距離の上限（${state.limit} m）に達しました。${ACTION_ICONS.back} 本編にもどると元の位置のままです。`;
  }
  return `走った距離 ${Math.floor(state.travelled)} / ${state.limit} m（残り ${Math.ceil(state.remaining)} m）`;
}
