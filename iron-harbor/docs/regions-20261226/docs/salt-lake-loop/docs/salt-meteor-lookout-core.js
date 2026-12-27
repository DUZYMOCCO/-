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
  // 画面下の空きに足す、押している間だけ前進する小ボタン。下向きの矢印と台座の輪郭で
  // 押し込みを示し、初回だけ中に短い「長押し」を出す。車が実際に進んだ（開始位置から
  // 元 .161 と同じ 0.25m 以上動いた）一度だけ、既存語の「前進」へ切り替えて以後も表示を保つ。
  // タップ・見上げ・Esc・blur・減モーション中の未発車では切り替えない（ボタンの位置・大きさ・当たり判定は変えない）。
  driveLabel: '長押し',
  driveLabelMove: 0.25,           // 初回の1行を消す位置変化のしきい値（メートル、元 .161 から維持）。
  driveWidth: 96,                 // 横568/844での幅。狭い画面では空きに合わせて縮める（最小44）。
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

// ---- 本編 driveProfile の非保存受け渡し（既存の葉の海 route と同じ契約） ------------------
// 地上の salt-branch ブリッジが子画面の URL にだけ salt-drive=1 と armor / chassis / front を
// 付ける。子画面はそれを読んで、メモリ上の車の見た目（車体シルエット・装甲・前面）だけを
// 合わせる。保存・通信・既定 URL の車（初号車「鴎」の bare/cart/none）は変えない。
// 値の正規化は docs/leaf-route-20261227/leaf-short-drive.js の normalizeVehicle と同じ。
export const SALT_DRIVE_FLAG = 'salt-drive';
export const SALT_DRIVE_ON_VALUE = '1';
export const SALT_DRIVE_PARAMS = Object.freeze(['armor', 'chassis', 'front']);
export const SALT_ARMOR_IDS = Object.freeze(['bare', 'patch', 'shell']);
export const SALT_CHASSIS_IDS = Object.freeze(['cart', 'skiff']);
export const SALT_FRONT_IDS = Object.freeze(['none', 'ram', 'bumper']);
// 既存の塩湖子画面の carState と同じ既定値（前面なしは空文字）。
export const SALT_VEHICLE_DEFAULT = Object.freeze({armor: 'bare', chassis: 'cart', front: ''});

function saltOneOf(value, allowed) {
  return typeof value === 'string' && allowed.includes(value) ? value : null;
}

export function normalizeSaltVehicle(profile) {
  let armor = profile?.armor;
  if (armor === true) armor = 'patch';
  const chassis = profile?.chassis === 'skiff' ? 'skiff' : 'cart';
  const frontRaw = profile?.front === '' ? 'none' : profile?.front;
  const front = saltOneOf(frontRaw, SALT_FRONT_IDS) ?? 'none';
  return Object.freeze({
    armor: saltOneOf(armor, SALT_ARMOR_IDS) ?? 'bare',
    chassis,
    front,
  });
}

// ?salt-drive=1 のときだけ有効。既定・旧 URL・直接 URL では false のまま。
export function isSaltDriveEnabled(search = '') {
  if (typeof search !== 'string') return false;
  try {
    return new URLSearchParams(search).get(SALT_DRIVE_FLAG) === SALT_DRIVE_ON_VALUE;
  } catch {
    return false;
  }
}

// URL の armor / chassis / front を、子画面の carState がそのまま読める 3 値へ。
// salt-drive=1 が無い URL では既定値（bare/cart/空）を返し、既存の見た目を変えない。
export function saltDriveVehicleFromSearch(search = '') {
  if (!isSaltDriveEnabled(search)) return SALT_VEHICLE_DEFAULT;
  let params;
  try {
    params = new URLSearchParams(search || '');
  } catch {
    return SALT_VEHICLE_DEFAULT;
  }
  const vehicle = normalizeSaltVehicle({
    armor: params.get('armor'),
    chassis: params.get('chassis'),
    front: params.get('front'),
  });
  return Object.freeze({
    armor: vehicle.armor,
    chassis: vehicle.chassis,
    front: vehicle.front === 'none' ? '' : vehicle.front,
  });
}

function hasQueryParam(base, key, value) {
  const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[?&])${escape(key)}=${escape(value)}(?:&|$)`).test(base);
}

// 子画面内の空切替リンクに、salt-drive=1 と車両の 3 値を保ったまま移動できるよう足す。
// 既に同じ値があるものは重ねない。車両が既定なら何も変えない。
export function withSaltDriveChildParams(href, vehicle) {
  if (typeof href !== 'string' || href === '') return href;
  const normalized = normalizeSaltVehicle(vehicle);
  if (normalized.armor === 'bare' && normalized.chassis === 'cart' && normalized.front === 'none') return href;
  const hashAt = href.indexOf('#');
  const base = hashAt >= 0 ? href.slice(0, hashAt) : href;
  const hash = hashAt >= 0 ? href.slice(hashAt) : '';
  const additions = [];
  if (!new RegExp(`(?:^|[?&])${SALT_DRIVE_FLAG}=${SALT_DRIVE_ON_VALUE}(?:&|$)`).test(base)) {
    additions.push(`${SALT_DRIVE_FLAG}=${SALT_DRIVE_ON_VALUE}`);
  }
  for (const key of SALT_DRIVE_PARAMS) {
    if (!hasQueryParam(base, key, normalized[key])) additions.push(`${key}=${normalized[key]}`);
  }
  if (additions.length === 0) return href;
  return `${base}${base.includes('?') ? '&' : '?'}${additions.join('&')}${hash}`;
}

// 既存の空切替ナビ（#salt-meteor-skies）のリンクだけを書き換える。行き先・data-sky・
// 既存のクエリは変えない。車両が既定（salt-drive 無効）なら 0 を返して何もしない。
export function preserveSaltDriveSkyLinks(root, vehicle) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  const normalized = normalizeSaltVehicle(vehicle);
  if (normalized.armor === 'bare' && normalized.chassis === 'cart' && normalized.front === 'none') return 0;
  let changed = 0;
  for (const link of root.querySelectorAll('a[data-sky]')) {
    const href = link?.getAttribute?.('href');
    if (!href) continue;
    const next = withSaltDriveChildParams(href, normalized);
    if (next !== href) {
      link.setAttribute('href', next);
      changed++;
    }
  }
  return changed;
}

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
export function stepMeteorLookout(status, input = {}, dt = 0, {reduced = false, groundY = null, live = false, area = SALT_LOOKOUT.area} = {}) {
  const before = Number(status?.meteor?.time) || 0;
  const result = stepLookout({drive: status.drive, look: status.look}, input, dt, {reduced, groundY, area});
  const meteor = {time: before};
  const active = meteorAdvanceAllowed(live, result);
  const skyStep = advanceMeteorClock(meteor, dt, active);
  const busy = result.busy || meteorWatchBusy(live, result.look);
  return {...result, meteor, active, skyStep, skyMoved: skyStep > 0, busy};
}

// 画面幅ごとの小ボタン・空の丸の配置。.126 の lookoutLayout に、7 個の空の丸の幅を合わせる。
// 前進ボタン（押している間だけ進む）は、下辺の空の丸と見上げボタンの間の空きに収める。
// 横568/844では幅96px、縦320では空きに合わせて70px。どちらも高さは見上げボタンと同じ。
export function meteorLookoutLayout(width, height) {
  const base = lookoutLayout(width, height);
  const B = SALT_LOOKOUT.button;
  const count = SALT_METEOR_LOOKOUT.skies.length;
  const width2 = count * B.dot + (count - 1) * B.dotGap;
  const skyNav = {left: base.margin, top: base.height - base.margin - B.dot, width: width2, height: B.dot, count};
  const gapLeft = skyNav.left + skyNav.width + 8;
  const gapRight = base.button.left - 8;
  const available = gapRight - gapLeft;
  let driveButton;
  if (available >= 44) {
    const driveWidth = Math.max(44, Math.min(SALT_METEOR_LOOKOUT.driveWidth, available));
    driveButton = {
      left: Math.round(gapLeft + (available - driveWidth) / 2),
      top: base.height - base.margin - base.button.size,
      width: driveWidth, height: base.button.size,
    };
  } else {
    // 極端に狭い画面だけ、見上げボタンの上へ逃がして空の丸と重ねない。
    const driveWidth = Math.max(44, Math.min(SALT_METEOR_LOOKOUT.driveWidth, base.width - base.margin * 2));
    driveButton = {
      left: Math.round(base.width - base.margin - driveWidth),
      top: Math.max(base.margin, base.button.top - 8 - base.button.size),
      width: driveWidth, height: base.button.size,
    };
  }
  return {...base, skyNav, driveButton};
}

// 初回だけ出す前進ボタンの短い1行。車が実際に進んだ（開始位置から小さなしきい値以上動いた）一度だけ
// 「長押し」から既存語の「前進」へ切り替え、以後は保持中も離した後も同じ最小表示を保つ。
export function meteorDriveLabel(used) {
  return used ? '前進' : SALT_METEOR_LOOKOUT.driveLabel;
}

// 初回の1行を消してよいか。走行入力の有無ではなく、車が開始位置からしきい値以上動いたかだけを見る。
// 空タップ・見上げ・Esc・blur・動きを減らす設定での未発車は、位置が変わらないので false のまま。
export function meteorDriveHintMoved(origin, drive, distance = SALT_METEOR_LOOKOUT.driveLabelMove) {
  const ox = Number(origin?.x), oz = Number(origin?.z);
  const dx = Number(drive?.x) - ox, dz = Number(drive?.z) - oz;
  const threshold = Number(distance);
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || !Number.isFinite(threshold) || threshold <= 0) return false;
  return Math.hypot(dx, dz) >= threshold;
}

// 前進ボタン（長押し）の押下状態。DOM / WebGL 非依存。
// ポインタは最初の1本だけを受け付け、離す・取り消す・捕獲を失うは同じIDのときだけ解除する。
// 画面外・地図やメニューへ移る・タブ非表示・再表示・blur は release() で押下を全部落とす。
export function createForwardHold() {
  let pointer = null, key = false;
  return {
    get held() { return pointer !== null || key; },
    get pointerId() { return pointer; },
    get keyHeld() { return key; },
    pressPointer(id) {
      if (pointer !== null || id === undefined || id === null) return false;
      pointer = id;
      return true;
    },
    releasePointer(id) {
      if (pointer === null || id !== pointer) return false;
      pointer = null;
      return true;
    },
    pressKey() {
      if (key) return false;
      key = true;
      return true;
    },
    releaseKey() {
      if (!key) return false;
      key = false;
      return true;
    },
    release() {
      const had = pointer !== null || key;
      pointer = null;
      key = false;
      return had;
    },
  };
}

// ポインタが画面（viewport）の外へ出たか。画面幅・高さが取れない環境では判定しない。
export function meteorPointerOutside(clientX, clientY, width, height) {
  const w = Number(width), h = Number(height);
  const x = Number(clientX), y = Number(clientY);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return x < 0 || y < 0 || x > w || y > h;
}
