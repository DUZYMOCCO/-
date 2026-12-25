// 非公開・独立試作「塩原・流星を見上げる」の DOM / WebGL 非依存コア。
// .126 の純粋コア（./salt-lookout-core.js の走行・停止・見上げ・カメラ・配置・ポンプ）を
// 読み取り専用で読み、この別ページだけの「夜の流星の選択」と「流星の時計を進めてよい条件」
// を足す。Three.js も DOM も読み込まないので Node でそのまま検証できる。
//
// - 夜の既定は .93 の流星の特別な夜（meteor）。?night=band は静かな夜、
//   ?night=before は旧基準（共有空と水鏡のまま）。?t= / ?sec= は固定秒、?still=1 は既定秒で静止。
// - 既存の昼・朝夕・四空（?sky=blue|red|pink|melon|day、?sun=dawn|dusk、?paint=a|b）は
//   .126 と同じ規則のまま .126 の salt-lookout.js 側へ渡す。夜の指定があるときだけ夜が優先。
// - 流星の時計は「流星の夜（meteor）・固定秒なし・動きを減らす設定でない」ときだけ進み、
//   さらに運転中（速度あり）か見上げ中（見上げている／戻っている）の間に限る。
//   停車して見上げを閉じた間は時計を止め、入力ごとに静止1枚だけを描く。保存・音・通信は持たない。

import {
  SALT_LOOKOUT, SALT_LOOKOUT_DRIVE_KEYS, lookoutLayout, lookoutCameraPose,
  createDriveState, createLookState, canLook, toggleLook, cancelLook, stepLook, stepLookout, stepDrive,
  driveInputActive, lookoutInputFromKeys, lookoutInputFromStick, createFramePump,
} from './salt-lookout-core.js';

export {
  SALT_LOOKOUT, SALT_LOOKOUT_DRIVE_KEYS, lookoutLayout, lookoutCameraPose,
  createDriveState, createLookState, canLook, toggleLook, cancelLook, stepLook, stepLookout, stepDrive,
  driveInputActive, lookoutInputFromKeys, lookoutInputFromStick, createFramePump,
};

export const SALT_METEOR_LOOKOUT = Object.freeze({
  id: 'salt-meteor-lookout',
  entry: 'docs/salt-meteor-lookout.html',
  hour: 23,                       // 既存の夜（deepNight=1、day=0、twilight=0）。.93 の流星の夜と同じ。
  nightDefault: 'meteor',         // 無指定は流星の特別な夜。
  nightVariants: Object.freeze(['meteor', 'band', 'before']),
  maxSeconds: 3600,               // .93 の saltMeteorSeconds と同じ上限。
  clockStep: 0.1,                 // 流星の時計の1フレーム上限（.93 の saltMeteorAdvance と同じ）。
  paintWaitMs: 4000,              // 既存 nightPaint の到着待ちの上限（起動時だけ）。
  // 画面下の小さい空の丸（左から）。流星・静かな夜・既存の四空・昼。
  skies: Object.freeze([
    Object.freeze({key: 'meteor', href: './salt-meteor-lookout.html', label: '流星の夜'}),
    Object.freeze({key: 'night', href: '?night=band', label: '静かな夜'}),
    Object.freeze({key: 'blue', href: '?sky=blue', label: '群青の空'}),
    Object.freeze({key: 'red', href: '?sky=red', label: '朱赤の空'}),
    Object.freeze({key: 'pink', href: '?sky=pink', label: '薄桃の空'}),
    Object.freeze({key: 'melon', href: '?sky=melon', label: '網雲の空'}),
    Object.freeze({key: 'day', href: '?sky=day', label: '昼の空'}),
  ]),
});

const NIGHT_VALUE_RE = /(?:^|[?&])night=([^&]*)/i;
const PARAM_RE = key => new RegExp(`(?:^|[?&])${key}=([^&]*)`, 'i');
const SKY_RE = PARAM_RE('sky');
const SUN_RE = PARAM_RE('sun');
const PAINT_RE = PARAM_RE('paint');
const NIGHT_ALIASES = Object.freeze({
  meteor: Object.freeze(['meteor', 'shower']),
  band: Object.freeze(['band', 'normal', 'after', 'b']),
  before: Object.freeze(['before', 'old', 'a']),
});

// ?night=...。.93 の saltMeteorVariant と同じ別名を認める。知らない値は「指定なし」として扱う。
export function nightVariantOf(value) {
  const v = String(value ?? '').toLowerCase();
  for (const key of SALT_METEOR_LOOKOUT.nightVariants) {
    if (NIGHT_ALIASES[key].includes(v)) return key;
  }
  return null;
}

// ?t=2.5 または ?sec=2.5 で固定秒、?still=1 で既定秒に静止。数値なしは既定秒（.93 と同じ規則）。
export function meteorLookoutSeconds(search = '', fallback = 0) {
  const s = String(search ?? '');
  const m = /(?:^|[?&])(?:t|sec|second)=(-?\d+(?:\.\d+)?)(?:&|$)/.exec(s);
  const still = /(?:^|[?&])still=1(?:&|$)/.test(s);
  if (m) {
    const n = Number(m[1]);
    if (Number.isFinite(n)) {
      return {seconds: Math.min(Math.max(n, 0), SALT_METEOR_LOOKOUT.maxSeconds), fixed: true};
    }
  }
  return {seconds: fallback, fixed: still};
}

// URL の選択を読む。夜の指定（?night=...）があれば夜が勝つ。
// 夜の指定がなく、?sun=dawn|dusk・?sky=...・?paint=...・?sun=... のいずれかがあれば既存の昼・朝夕。
// どれも無ければ流星の夜（meteor）。
export function meteorLookoutQuery(search = '') {
  const s = String(search ?? '');
  const nightMatch = NIGHT_VALUE_RE.exec(s);
  const explicitVariant = nightMatch ? nightVariantOf(nightMatch[1]) : null;
  const explicitNight = explicitVariant !== null;
  const skyMatch = SKY_RE.exec(s);
  const sunMatch = SUN_RE.exec(s);
  const paintMatch = PAINT_RE.exec(s);
  const dayExplicit = !explicitNight && (skyMatch !== null || sunMatch !== null || paintMatch !== null);
  const night = explicitNight || !dayExplicit;
  const timing = meteorLookoutSeconds(s);
  return Object.freeze({
    night,
    nightVariant: night ? (explicitVariant ?? SALT_METEOR_LOOKOUT.nightDefault) : null,
    nightExplicit: explicitNight,
    dayExplicit,
    sky: skyMatch ? skyMatch[1] : null,
    sun: sunMatch ? sunMatch[1].toLowerCase() : null,
    paint: paintMatch ? paintMatch[1].toLowerCase() : null,
    seconds: timing.seconds,
    fixed: timing.fixed,
  });
}

// 流星の時計を進めてよいモードか。夜の流星（meteor）・固定秒なし・動きを減らす設定でない、のすべて。
export function meteorMotionOn(query, {reduced = false} = {}) {
  return !!(query && query.night && query.nightVariant === 'meteor' && !query.fixed && !reduced);
}

// 時計を進めてよい瞬間か。運転中（速度あり）か、見上げ中（見上げている／戻っている）だけ。
// 停車して見上げを閉じている間（オフ）は進めない。
export function meteorAdvanceAllowed(live, {drive = null, look = null} = {}) {
  if (!live) return false;
  const moving = !!drive && Math.abs(Number(drive.speed) || 0) > 0;
  const looking = !!look && (!!look.on || Number(look.progress) > 0);
  return moving || looking;
}

// 見上げを保持している間（look.on）は、見上げを「流星を見る」能動状態として次フレームも予約する。
export function meteorWatchBusy(live, look) {
  return !!live && !!look && !!look.on;
}

// 時計の1ステップ。off の間は何も進めない。上限は .93 の saltMeteorAdvance と同じ 0.1 秒。
export function advanceMeteorClock(state, dt, live) {
  if (!live || !state) return 0;
  const step = Math.max(0, Math.min(Number(dt) || 0, SALT_METEOR_LOOKOUT.clockStep));
  state.time = (Number(state.time) || 0) + step;
  return step;
}

// 既存 nightPaint の到着待ち。夜で、まだ届いておらず、起動からの待ち時間が上限未満のときだけ待つ。
export function meteorPaintPending(night, ready, waitedMs, limitMs = SALT_METEOR_LOOKOUT.paintWaitMs) {
  return !!night && !ready && !(Number(waitedMs) >= Number(limitMs));
}

// 1フレーム分。.126 の stepLookout（走行・見上げ・停止判定）に、流星の時計を足す。
// busy が false のフレームでフレームポンプは止まる（Idle では rAF を予約しない）。
export function stepMeteorLookout(status, input = {}, dt = 0, {reduced = false, groundY = null, live = false} = {}) {
  const before = Number(status?.meteor?.time) || 0;
  const result = stepLookout({drive: status.drive, look: status.look}, input, dt, {reduced, groundY});
  const meteor = {time: before};
  const active = meteorAdvanceAllowed(live, result);
  const skyStep = advanceMeteorClock(meteor, dt, active);
  const busy = result.busy || meteorWatchBusy(live, result.look);
  return {...result, meteor, active, skyStep, skyMoved: skyStep > 0, busy};
}

// 画面幅ごとの小ボタン・空の丸の配置。.126 の lookoutLayout に、7 個の空の丸の幅を合わせる。
export function meteorLookoutLayout(width, height) {
  const base = lookoutLayout(width, height);
  const B = SALT_LOOKOUT.button;
  const count = SALT_METEOR_LOOKOUT.skies.length;
  const width2 = count * B.dot + (count - 1) * B.dotGap;
  const skyNav = {left: base.margin, top: base.height - base.margin - B.dot, width: width2, height: B.dot, count};
  return {...base, skyNav};
}
