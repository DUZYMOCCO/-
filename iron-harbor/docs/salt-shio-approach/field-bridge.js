// 非公開・独立試作「シオ道路→塩湖入口B：約57mの見える支道」を、実ゲームの
// 地上描画（03_field/field.js の host）へつなぐローカルオプトインのブリッジ。
//
// - 既定では無効。installSaltEntranceBridge(host) を素で呼んでも何もしない。
//   createSaltEntrancePlugin({enabled:true}) / installSaltEntranceBridge(host,{enabled:true})
//   の明示時だけ、既存 paint マテリアルで 1 メッシュ（見える支道）を host.scene に足す。
// - 「入る」ボタンは、実ゲームの現在座標 host.state.x/z/speed を既存の停車条件
//   canStopAtEntrance（salt-lookout-core の canLook: |速度|<=0.04、入口Bから半径 2.3m）
//   と照合して一致したときだけ出す。座標や速度を書き換えることはしない。
// - 明示クリック（decision=true）のときだけ、既存の遠征セッション
//   createDistrictSession で塩湖子シーン（DISTRICTS.salt）を開く。到着は
//   子画面の実 DOM が prepared / painted になってから（到着の偽装はしない）。
// - 閉じたら host.setPaused(false) に戻し、場所は現在の実座標から
//   fieldPlaceName / returnNotice で出す。入口Bから動かさない・子シーン開始地点
//   (515,-250) へは戻さない。通常の遠征入口（districts の UI/リスト）には触れない。
// - 新しい画像・テクスチャ・マテリアル・シェーダは作らない（新規美術は Astra）。
import {
  POLICY, canStopAtEntrance, enterSaltScene, inspectApproach, returnedPlace, selectEntrance,
} from './approach-model.js';
import {installApproachRibbon} from './approach-ribbon.js';
import {installApproachLandmark} from './approach-landmark.js';
import {
  ARRIVAL_BEAT_MS, DISTRICTS, ENTER_LABEL, LOADING_LABEL, READY_POLL_MS, READY_TIMEOUT_MS,
  createDistrictSession, districtScenePrepared, returnNotice,
} from '../../integration/districts.js';
import {fieldPlaceName} from '../../03_field/controls.js';
import {
  claimGroundEntrance, releaseGroundEntrance, publishGroundEntrance, groundEntranceAllowed,
} from '../../03_field/ground-entrance-priority.js';
// 既存の葉の海ルートと同じ非保存の受け渡し（装甲・車台・前面の正規化と URL クエリ）。
// 保存・DOM・WebGL には触れない純モデルだけを読み取り専用で使う。
import {normalizeVehicle, LEAF_DRIVE_PARAMS} from '../leaf-route-20261227/leaf-short-drive.js';
import {vehicleProfileFromState} from '../leaf-route-20261227/leaf-route-drive.js';

// ローカルオプトインの URL クエリ。既定は無効（値が '1' のときだけ有効）。
export const OPT_IN_PARAM = 'salt-branch';
export const OPT_IN_VALUE = '1';
export const GROUND_ENTRANCE_ID = 'salt-branch';

// 本編 driveProfile を塩湖子画面へ渡すための非保存クエリ。既存の葉の海
// （leaf-drive=1&armor=...&chassis=...&front=...）と同じく、URL にだけ載せて
// セーブや本編の状態には書き込まない。salt-branch 経由のときだけ付く暫定扱い。
export const SALT_DRIVE_FLAG = 'salt-drive';
export const SALT_DRIVE_ON_VALUE = '1';
export const SALT_DRIVE_PARAMS = Object.freeze([...LEAF_DRIVE_PARAMS]);

// 本編の実状態から読んだ車両が既定（装甲なし・初号車・前面なし）か。
export function isDefaultVehicle(profile) {
  const vehicle = normalizeVehicle(profile);
  return vehicle.armor === 'bare' && vehicle.chassis === 'cart' && vehicle.front === 'none';
}

// 塩湖子画面の src（URL）へ、本編と同じ車体・装甲の 3 値だけを足す。
// 既定の車両（bare/cart/none）では何も足さない（既定・旧 URL の src を変えない）。
export function withSaltDriveChildParams(url, profile) {
  if (!url || typeof url.searchParams?.set !== 'function') return url;
  const vehicle = normalizeVehicle(profile);
  if (vehicle.armor === 'bare' && vehicle.chassis === 'cart' && vehicle.front === 'none') return url;
  url.searchParams.set(SALT_DRIVE_FLAG, SALT_DRIVE_ON_VALUE);
  for (const key of SALT_DRIVE_PARAMS) url.searchParams.set(key, vehicle[key]);
  return url;
}

export function isSaltBranchOptIn(search) {
  if (typeof search !== 'string') return false;
  try {
    return new URLSearchParams(search).get(OPT_IN_PARAM) === OPT_IN_VALUE;
  } catch {
    return false;
  }
}

// 地上の opt-in ページで同じ URL に salt-wide=1 が付いているときだけ、地上から開いた
// 塩湖子画面へ 4500m 四方バイオームの目印を渡す。地図の遠征先・直接 URL では付かない。
export const WIDE_OPT_IN_PARAM = 'salt-wide';
export const WIDE_SOURCE_PARAM = 'salt-from';
export const WIDE_SOURCE_VALUE = 'ground';
// B（salt-wide=1）だけに重ねる水平線の手がかりのローカル比較。既定は無効。
export const HORIZON_OPT_IN_PARAM = 'salt-horizon';
export const HORIZON_OPT_IN_VALUE = '1';

export function isSaltWideBranchOptIn(search) {
  if (typeof search !== 'string') return false;
  try {
    return new URLSearchParams(search).get(WIDE_OPT_IN_PARAM) === '1';
  } catch {
    return false;
  }
}

export function isSaltHorizonBranchOptIn(search) {
  if (typeof search !== 'string') return false;
  try {
    return new URLSearchParams(search).get(HORIZON_OPT_IN_PARAM) === HORIZON_OPT_IN_VALUE;
  } catch {
    return false;
  }
}

// 子画面の src にだけ足すクエリ。呼び出し元の地上座標・入口・戻り先は変えない。
// horizon は B（enabled）のときだけ、salt-horizon=1 を知っているときだけ足す。
export function withSaltWideChildParams(url, enabled, horizon = false) {
  if (!enabled) return url;
  url.searchParams.set(WIDE_OPT_IN_PARAM, '1');
  url.searchParams.set(WIDE_SOURCE_PARAM, WIDE_SOURCE_VALUE);
  if (horizon === true) url.searchParams.set(HORIZON_OPT_IN_PARAM, HORIZON_OPT_IN_VALUE);
  return url;
}

// 既存 districts.js と同じく、子シーンの src はこのルート基準で解決する。
// field-bridge.js は docs/salt-shio-approach/ にあるので ../regions-20261226/。
const SCENE_ROOT = new URL('../regions-20261226/', import.meta.url);

const fixed = (value, digits = 1) => Number.isFinite(value) ? value.toFixed(digits) : '—';

// host.install に渡すプラグイン関数を作る。enabled:true の明示がなければ null。
export function createSaltEntrancePlugin(options = {}) {
  if (options?.enabled !== true) return null;
  return host => installSaltEntranceBridge(host, options);
}

// An arrival is a driven crossing, not a queued action, proximity alone, or a load.
export function saltApproachGate(inspection){
  const a=inspection?.route?.[0],b=inspection?.entrance;
  if(!a||!b)return ()=>false;
  const length=Math.hypot(b.x-a.x,b.z-a.z);
  if(!length)return ()=>false;
  const dx=(b.x-a.x)/length,dz=(b.z-a.z)/length;
  let last=null,armed=false,high=0;
  return (state,dt,allowed=true)=>{
    if(!allowed||!Number.isFinite(state?.x)||!Number.isFinite(state?.z)){
      armed=false;last=null;return false;
    }
    const along=(state.x-a.x)*dx+(state.z-a.z)*dz;
    const side=Math.abs((state.x-a.x)*dz-(state.z-a.z)*dx);
    const step=last?Math.hypot(state.x-last.x,state.z-last.z):0;
    const forward=last?along-last.along:0;
    const upper=Math.max(.62,26*(dt||1/60));
    const within=side<=3.25&&along>=-5&&along<=length+2.3;
    last={x:state.x,z:state.z,along};
    if(!within||step>upper){armed=false;return false;}
    if(along<=7){armed=true;high=along;}
    if(!armed)return false;
    if(along<high-5){armed=false;return false;}
    high=Math.max(high,along);
    if(Math.hypot(state.x-b.x,state.z-b.z)>2.3||!(forward>.003&&state.speed>0))return false;
    armed=false;last=null;
    return true;
  };
}

export function installSaltEntranceBridge(host, options = {}) {
  if (options?.enabled !== true) return null;
  if (!host || !host.scene || typeof host.on !== 'function' || !host.state
    || typeof host.setPaused !== 'function') return null;
  const doc = options.doc ?? globalThis.document ?? null;
  if (!doc || typeof doc.createElement !== 'function' || !doc.body) return null;

  // 既存モデルの実判定（既存地形・道路・障害物・境界は読み取り専用）。
  const inspection = options.inspection ?? inspectApproach();
  if (inspection?.connected !== true || inspection?.status !== 'available'
    || !inspection.stop || !inspection.transition) return null;

  // 地上の場所名（既存 fieldPlaceName）に合わせた戻り先の短いプレイヤー語。
  const driveThrough=options.driveThrough===true;
  const crossed=saltApproachGate(inspection);
  const placeName = returnedPlace(inspection, inspection.entrance)?.placeName
    || fieldPlaceName(inspection.entrance);
  const returnLabel = `${placeName}へ戻る`;
  const entranceLabel = `${placeName}の入口`;
  // 既定は無効。ブラウザのローカル opt-in が salt-wide=1 のときだけ有効になる。
  // テスト等で options.wide を明示した場合はそれを優先する。
  const wideOptIn = options.wide === true
    || (options.wide !== false && isSaltWideBranchOptIn(globalThis.location?.search ?? ''));
  // 水平線の比較は B のときだけ外側 URL から子画面へ渡す。既定は無効。
  const horizonOptIn = wideOptIn && (options.horizon === true
    || (options.horizon !== false && isSaltHorizonBranchOptIn(globalThis.location?.search ?? '')));

  // 実ゲームの scene に、既存 paint マテリアルの 1 メッシュだけを足す。
  // 既存 Batch / 既存路床色。マテリアルや画像は新しく作らない。
  const ribbon = installApproachRibbon(host, {
    enabled: true, ribbon: options.ribbon ?? null, paint: options.paint ?? null,
  });
  if (!ribbon) return null;

  // 入口手前の目印。既存 scene の道路標と門灯が見つかり、安全な地上座標を
  // 確認できたときだけ足す。見つからない場合は null（新規美術は作らない）。
  const landmark = installApproachLandmark(host, {
    enabled: true, inspection, paint: options.paint ?? null,
  });

  const button = doc.createElement('button');
  button.id = 'salt-b-entrance';
  button.type = 'button';
  button.textContent = ENTER_LABEL;
  button.hidden = true;
  button.disabled = true;
  button.dataset.eligible = 'false';
  button.title = `${entranceLabel} (${fixed(inspection.entrance.x)}, ${fixed(inspection.entrance.z)}) で停車し、`
    + `明示的に「${ENTER_LABEL}」を選ぶと${DISTRICTS.salt.name}を開きます。`;
  doc.body.appendChild(button);

  let open = false;
  let disposed = false;
  let dialog = null;
  let frame = null;
  let curtain = null;
  let session = null;

  function vehicleFromState() {
    const s = host.state;
    if (!s) return null;
    return {x: s.x, z: s.z, speed: s.speed};
  }

  // 実座標と既存の停車条件（canLook + 入口Bからの半径）を毎回照合する。
  // メニュー中・切り返し中・徒歩退避中などは対象外。state は読むだけ。
  function eligibleNow() {
    // 実座標と既存の停車条件（canLook + 入口Bからの半径）を毎回照合する。
    // メニュー中・切り返し中・徒歩退避中などは対象外。state は読むだけ。
    let base = false;
    if (!disposed && !open && host.paused !== true) {
      const s = host.state;
      const turnTarget = s?.turnTarget;
      if (s && !s.townSeat && turnTarget === null
        && (s.evacuationMode ?? 'vehicle') === 'vehicle') {
        base = canStopAtEntrance(inspection, vehicleFromState());
      }
    }
    publishGroundEntrance(host, GROUND_ENTRANCE_ID, { eligible: base });
    return base && groundEntranceAllowed(host, GROUND_ENTRANCE_ID);
  }

  function sync() {
    if (disposed) return;
    if(driveThrough)return;
    const eligible = eligibleNow();
    if (button.hidden !== !eligible) button.hidden = !eligible;
    if (button.disabled !== !eligible) button.disabled = !eligible;
    button.dataset.eligible = eligible ? 'true' : 'false';
  }

  function finish() {
    if (!open) return;
    open = false;
    session?.end();
    session = null;
    releaseGroundEntrance(host, GROUND_ENTRANCE_ID);
    try {
      if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    } catch {}
    frame?.remove?.();
    dialog?.remove?.();
    frame = null;
    dialog = null;
    curtain = null;
    host.setPaused(false);
    // 戻りの場所は現在の実座標から求める。入口Bの停車半径の外なら推測しない。
    const back = returnedPlace(inspection, {x: host.state?.x, z: host.state?.z});
    const notice = back?.notice ?? returnNotice(fieldPlaceName(host.state));
    if(!driveThrough)host.toast?.(notice);
    else doc.querySelector?.("#field-view")?.focus?.({preventScroll:true});
    sync();
    if (!disposed && !button.hidden && !button.disabled) button.focus?.({preventScroll: true});
  }

  function openScene(transition) {
    if (open || disposed) return;
    let src;
    try {
      src = new URL(transition.entry, SCENE_ROOT);
      const origin = globalThis.location?.origin;
      if (origin && src.origin !== origin) return;
      // 地上から開いたとき（ローカル opt-in が有効なとき）だけ、子画面へ
      // 4500m 四方バイオームのクエリを渡す。iframe の行き先以外は変えない。
      withSaltWideChildParams(src, wideOptIn, horizonOptIn);
      // 本編の実状態 driveProfile の車体・装甲・前面も、既存の葉の海と同じ
      // 非保存の URL 受け渡しで子画面へ渡す（本編の状態は読むだけ）。
      withSaltDriveChildParams(src, vehicleProfileFromState(host.state));
      src.searchParams.set('v','20270101.07');
    } catch {
      return;
    }
    // 同じ地上の他の入口が開いている間は第2の入口として反応しない。
    if (host.paused === true || !claimGroundEntrance(host, GROUND_ENTRANCE_ID)) {
      sync();
      return;
    }
    open = true;
    if(driveThrough){host.state.speed=0;host.state.steering=0;host.state.drift=0;}
    publishGroundEntrance(host, GROUND_ENTRANCE_ID, { eligible: false });
    const reduceMotion = options.reduceMotion
      ?? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

    const nextDialog = doc.createElement('dialog');
    nextDialog.id = 'salt-b-dialog';
    const head = doc.createElement('header');
    head.className = 'district-head';
    const closeBtn = doc.createElement('button');
    closeBtn.id = 'salt-b-close';
    closeBtn.type = 'button';
    closeBtn.textContent = returnLabel;
    const title = doc.createElement('strong');
    title.id = 'salt-b-title';
    title.textContent = DISTRICTS.salt.name;
    head.append(closeBtn, title);

    const sceneBox = doc.createElement('div');
    sceneBox.className = 'district-scene';
    const nextFrame = doc.createElement('iframe');
    nextFrame.title = DISTRICTS.salt.name;
    nextFrame.allow = 'fullscreen';
    const nextCurtain = doc.createElement('div');
    nextCurtain.className = 'district-curtain';
    nextCurtain.dataset.phase = 'loading';
    nextCurtain.setAttribute('role', 'status');
    nextCurtain.setAttribute('aria-live', 'polite');
    const nameEl = doc.createElement('strong');
    nameEl.className = 'district-curtain-name';
    nameEl.textContent = DISTRICTS.salt.name;
    const statusEl = doc.createElement('b');
    statusEl.className = 'district-curtain-status';
    statusEl.textContent = LOADING_LABEL;
    nextCurtain.append(nameEl, statusEl);
    sceneBox.append(nextFrame, nextCurtain);
    nextDialog.append(head, sceneBox);
    dialog = nextDialog;
    frame = nextFrame;
    curtain = nextCurtain;

    session = createDistrictSession({
      schedule: options.schedule,
      cancel: options.cancel,
      interval: options.interval,
      clearInterval: options.clearInterval,
      beatMs: options.beatMs ?? (reduceMotion ? 350 : ARRIVAL_BEAT_MS),
      pollMs: options.pollMs ?? READY_POLL_MS,
      timeoutMs: options.timeoutMs ?? READY_TIMEOUT_MS,
      prepared: () => {
        try {
          return !!frame && districtScenePrepared(session.entry.id, frame.contentDocument);
        } catch {
          return false;
        }
      },
      painted: (target, done) => {
        let childWin = null;
        try {
          childWin = frame?.contentWindow || null;
        } catch {}
        let left = 2;
        const step = () => {
          if (--left <= 0) {
            done();
            return;
          }
          try {
            childWin.requestAnimationFrame(step);
          } catch {
            done();
          }
        };
        try {
          if (childWin && typeof childWin.requestAnimationFrame === 'function') childWin.requestAnimationFrame(step);
          else done();
        } catch {
          done();
        }
      },
      onCurtain: (entry, phase) => {
        if (!curtain) return;
        curtain.dataset.phase = phase;
        if (phase === 'arrived') {
          statusEl.remove?.();
        } else if (phase === 'open' || phase === 'timeout') {
          curtain.remove?.();
          curtain = null;
        }
      },
      onTimeout: entry => {
        host.toast?.(`${entry.name}の描画を確認できませんでした。表示は続けます。`, 4500);
      },
    });

    nextFrame.addEventListener('load', () => {
      if (frame !== nextFrame) return;
      try {
        const child = nextFrame.contentDocument;
        if (child) {
          const back = child.querySelector?.('#backToGuide');
          if (back) {
            back.textContent = returnLabel;
            back.addEventListener?.('click', e => {
              e?.preventDefault?.();
              nextDialog.close?.();
            });
          }
          // 支道経由の埋込みだけでは、子画面の「ミナト」リンクを別場所への
          // 遷移に使わない。既存塩湖HTMLは変えず、押したら地上の入口へ戻す。
          const minatoLink = child.querySelector?.('#minatoReturnLink');
          if(driveThrough){
            minatoLink?.remove?.();
            child.querySelector?.('#salt-meteor-skies')?.remove?.();
          }
          if (minatoLink) {
            minatoLink.setAttribute?.('aria-label', returnLabel);
            minatoLink.setAttribute?.('title', returnLabel);
            const caption = minatoLink.querySelector?.('span');
            if (caption) caption.textContent = placeName;
            else if (!minatoLink.querySelector?.('img')) minatoLink.textContent = returnLabel;
            minatoLink.addEventListener?.('click', e => {
              e?.preventDefault?.();
              nextDialog.close?.();
            });
          }
          child.addEventListener?.('keydown', e => {
            if (e.key === 'Escape' && (e.shiftKey || e.ctrlKey)) {
              e.preventDefault?.();
              nextDialog.close?.();
            }
          });
        }
      } catch {}
      session?.loaded();
    });
    nextFrame.src = src.href;
    closeBtn.addEventListener('click', () => {
      if (typeof nextDialog.close === 'function') nextDialog.close();
    });
    nextDialog.addEventListener('close', finish);

    doc.body.appendChild(nextDialog);
    host.setPaused(true);
    session.begin(Object.freeze({
      id: transition.districtId,
      name: transition.districtName,
      src: transition.entry,
      candidate: inspection.id,
      from: transition.from,
      returnTo: transition.returnTo,
      warp: true,
      isGroundRoute: false,
    }));
    if (typeof nextDialog.showModal === 'function') nextDialog.showModal();
    else nextDialog.open = true;
    closeBtn.focus?.({preventScroll: true});
    sync();
  }

  function onClick() {
    // クリック時点の実座標・停車条件を再照合する。明示決定は true。
    if (driveThrough||!eligibleNow()) {
      sync();
      return;
    }
    const vehicle = vehicleFromState();
    const selection = selectEntrance(inspection, vehicle);
    const transition = selection ? enterSaltScene(inspection, vehicle, selection, true) : null;
    if (!transition) return;
    openScene(transition);
  }

  const offStep=driveThrough?host.on('step',({state,dt})=>{
    const allowed=!open&&!disposed&&!host.paused&&!host.autoDriving&&!state.disabled
      && !state.townSeat&&!state.tier&&!state.thermal&&(state.turnTarget??null)===null
      && (state.evacuationMode??'vehicle')==='vehicle';
    if(!crossed(state,dt,allowed)||!groundEntranceAllowed(host,GROUND_ENTRANCE_ID))return;
    openScene({...inspection.transition.destination,from:inspection.entrance,returnTo:inspection.transition.returnTo});
  }):null;
  const offRender = host.on('render', sync);
  button.addEventListener('click', onClick);
  sync();

  function dispose() {
    if (disposed) return;
    if (open) finish();
    disposed = true;
    releaseGroundEntrance(host, GROUND_ENTRANCE_ID);
    publishGroundEntrance(host, GROUND_ENTRANCE_ID, { eligible: false });
    if (typeof offRender === 'function') offRender();
    if (typeof offStep === 'function') offStep();
    button.removeEventListener?.('click', onClick);
    button.remove?.();
    ribbon.remove?.();
    landmark?.remove?.();
    if (dialog) {
      dialog.remove?.();
      dialog = null;
      frame = null;
      curtain = null;
    }
  }

  return Object.freeze({
    get installed() { return ribbon.installed; },
    get eligible() { return !disposed && !button.hidden && !button.disabled; },
    get open() { return open; },
    get phase() { return session?.phase ?? 'idle'; },
    get button() { return button; },
    get dialog() { return dialog; },
    get mesh() { return ribbon.mesh; },
    get landmark() { return landmark; },
    get inspection() { return inspection; },
    get wideOptIn() { return wideOptIn; },
    get horizonOptIn() { return horizonOptIn; },
    // 本編の実状態から読んだ現在の車両（書き換えはしない）。
    get vehicle() { return Object.freeze({...vehicleProfileFromState(host.state)}); },
    dispose,
  });
}

export const BRIDGE_POLICY = Object.freeze({
  enabledByDefault: POLICY.enabledByDefault,
  optInParam: OPT_IN_PARAM,
  optInValue: OPT_IN_VALUE,
  label: ENTER_LABEL,
  stopSpeed: POLICY.stopSpeed,
  stopRadius: POLICY.stopRadius,
  rewritesFieldCoordinates: false,
  addsPublicDistrict: false,
  createsNewMaterial: false,
  createsNewTexture: false,
  createsNewImage: false,
  reusesExistingSign: true,
  reusesExistingLamps: true,
  addsLandmarkCollider: false,
  wideOptInParam: WIDE_OPT_IN_PARAM,
  wideSourceParam: WIDE_SOURCE_PARAM,
  wideSourceValue: WIDE_SOURCE_VALUE,
  wideEnabledByDefault: false,
  horizonOptInParam: HORIZON_OPT_IN_PARAM,
  horizonOptInValue: HORIZON_OPT_IN_VALUE,
  horizonEnabledByDefault: false,
  // 既存の葉の海と同じ非保存の車両受け渡し（本編の状態・セーブは書き換えない）。
  driveParam: SALT_DRIVE_FLAG,
  driveParams: SALT_DRIVE_PARAMS,
  driveOwnership: 'same-as-main',
  rewritesSave: false,
  createsNewArt: false,
});
