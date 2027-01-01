// 本編の走行画面へ差し込む隔離オプトインの表示係。
// - 本編の車両が既存の地上道路を走って終点へ着いたかだけを見る。
// - 到着した時に、既存の葉の海シーンを「別場面」として開く入口を出す。
// - 葉の海へ位置を与えず、ワープもさせない。開いている間は本編を一時停止し、
//   本編の HUD と補助ツールを inert にして入力を届かなくする。
// - 子シーンの車は既存の葉の海試作の車で、本編の自車ではないと明示する。
// - 閉じると位置・向きは書き換えず、入退場前と同じ実状態のまま再開する。
//   開いている間に実状態が動いていたら、同じ地点へは戻さず実際の状態を知らせる。
// - 表示は文章だけに頼らない: 「地面の葉の海が見える場所」の意味は既存の地点サムネイル
//   （遠征先「葉の海」と同じ絵）と地点ピンで示し、開く（▶）と戻る（↩）は形・色を
//   変えて見分ける。現在の規模は入口検証（4〜5km化は塩湖検証の後）と明記する。
import {
  ACTION_ICONS,
  CHILD_VEHICLE_NOTE,
  GATE_RADIUS,
  MODE_LABELS,
  LEAF_ROUTE_KINDS,
  PLACE_MEANING,
  SCALE_LABEL,
  SCALE_NOTE,
  createLeafRoutePlan,
  createRouteWatch,
  leafThumbnail,
  observe,
  openSceneryRequest,
  poseSnapshot,
  returnCheckFor,
  returnStatusText,
  routeSnapshot,
  sceneryLabel,
  sceneryStatusText,
  statusText,
} from './leaf-route-core.js';
// 同じ地上画面に塩湖入口B・瓦礫の路上入口があるローカル統合向けの共有コーディネータ。
// ここでは「葉の海」も同じ地上入口として成立・所有権・優先順位を共有する。
import {
  claimGroundEntrance,
  releaseGroundEntrance,
  publishGroundEntrance,
  groundEntranceAllowed,
} from '../../03_field/ground-entrance-priority.js';
import {
  DRIVE_PANEL_NOTE,
  LEAF_DRIVE_OWNERSHIP,
  leafDriveModeText,
  leafDriveSceneryLabel,
  leafDriveStatusText,
  openLeafDriveRequest,
  resolveLeafDriveEnabled,
  vehicleProfileFromState,
} from './leaf-route-drive.js';
import {SHORT_DRIVE_LIMIT_M, shortDriveText, vehicleLabel} from './leaf-short-drive.js';
import {createLeafFrameAttachment} from './leaf-child-bridge.js';
import {addWildernessTrack,createWildernessPlan,mayEnterWilderness,observeWilderness} from './leaf-wilderness.js';

export const LEAF_GROUND_ENTRANCE_ID = 'leaf-route';

// プレイヤーに見える文字は、既存の地名（葉の海・朱／黄金の落ち葉の海・シオ東）と
// 既存アイコン（▶ 開く／↩ 戻る）を中心に短くする。規模や検証の説明は画面に出さず、
// 内部の data 属性・snapshot・定数（SCALE_LABEL など）だけに残す。
const PANEL_TITLE = '葉の海';
const PANEL_NOTE = '葉の海を開けます。この画面の車は本編とは別で、本編の車・位置・積荷はそのままです。';
const SCENERY_LABEL = '葉の海';
// 開くボタンの読み上げ用。図（▶）と既存サムネイルで見分け、文章は補助に留める。
const OPEN_ICON_LABEL = '開く';
const BACK_ICON_LABEL = '戻る';
// 他ルートが本編の前面に開いているかを見るための、既存の入口が作る要素の一覧。
// 新しい要素・判定は足さず、既存の hidden / open の状態だけを読む（読み取り専用）。
const OTHER_ROUTE_SCREENS = Object.freeze([
  Object.freeze(['#open-basin-layer', 'hidden']),      // 開いた旧峠（03_field/open-basin-link.js）
  Object.freeze(['#underground-gallery', 'hidden']),   // 旧導水坑（03_field/underground-gallery.js）
  Object.freeze(['.refuge-visit', 'hidden']),          // 避難所・地下街（integration/refuge-visit.js）
  Object.freeze(['.sector-tour', 'hidden']),           // 町の見回り（integration/hearth-town-tour.js）
  Object.freeze(['.lake-drive', 'hidden']),            // 地底湖 車両路（integration/hearth-lake-drive-ui.js）
  Object.freeze(['.guild-board', 'hidden']),           // 賞金掲示板（integration/guild-board.js）
  Object.freeze(['.adventure-workbench', 'hidden']),   // 工房・車上作業（integration/adventure.js）
  Object.freeze(['#district-view', 'open']),           // 遠征先ダイアログ（integration/districts.js）
  Object.freeze(['#salt-b-dialog', 'open']),           // 塩湖入口Bの地上ダイアログ（docs/salt-shio-approach/field-bridge.js）
  Object.freeze(['#field-menu', 'hidden']),            // 地図メニュー（03_field/controls.js）
]);

function otherRouteScreen(doc) {
  try {
    if (typeof doc?.querySelector !== 'function') return null;
    for (const [selector, mode] of OTHER_ROUTE_SCREENS) {
      const el = doc.querySelector(selector);
      if (!el) continue;
      if (mode === 'open') {
        if (el.open === true || (typeof el.getAttribute === 'function' && el.getAttribute('open') !== null)) return selector;
        continue;
      }
      if (el.hidden === true) continue;
      return selector;
    }
  } catch {}
  return null;
}

// 子シーンを開いている間、背面の本編 UI にクリック・フォーカス・キー操作を届かせない。
const BACKDROP_SELECTORS = Object.freeze([
  '#field-hud',
  '#field-menu',
  '.adventure-tools',
  '.adventure-workbench',
  '.town-watch-ui',
  '.outlaw-salvage',
]);

function make(doc, tag, options = {}) {
  const node = doc.createElement(tag);
  if (options.id) node.id = options.id;
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  if (options.type) node.setAttribute('type', options.type);
  return node;
}

function buildUi(doc, watch, driveEnabled = false) {
  const panel = make(doc, 'aside', {id: 'leaf-route-panel'});
  panel.setAttribute('aria-label', PANEL_TITLE);
  panel.setAttribute('data-route-mode', 'main-field');
  panel.setAttribute('data-leaf-route-scale', SCALE_LABEL);

  // 地点の目印（既存の地図ピンと同じ雫形を CSS で描く。画像・新規美術は足さない）。
  const head = make(doc, 'div', {className: 'leaf-route-head'});
  const pin = make(doc, 'span', {className: 'leaf-route-pin'});
  pin.setAttribute('aria-hidden', 'true');
  const heading = make(doc, 'h2', {text: PANEL_TITLE});
  heading.id = 'leaf-route-title';
  // 規模の表示（入口検証）はプレイヤー向けの説明ではないので画面には出さない。
  // 値・data 属性は互換のため残し、hidden で見えなくする。
  const scale = make(doc, 'span', {id: 'leaf-route-scale', className: 'leaf-route-scale', text: SCALE_LABEL});
  scale.setAttribute('title', SCALE_NOTE);
  scale.hidden = true;
  head.append(pin, heading, scale);

  const mode = make(doc, 'span', {className: 'leaf-route-mode', text: MODE_LABELS.main.text});
  mode.id = 'leaf-route-mode';
  const status = make(doc, 'p', {id: 'leaf-route-status', text: statusText(watch)});
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  // 現在の規模は入口検証のまま（4〜5km化はしない）。説明文も画面には出さず hidden に保つ。
  const scaleNote = make(doc, 'p', {id: 'leaf-route-scale-note', className: 'leaf-route-scale-note', text: SCALE_NOTE});
  scaleNote.hidden = true;
  const note = make(doc, 'p', {id: 'leaf-route-note', className: 'leaf-route-note', text: driveEnabled ? DRIVE_PANEL_NOTE : PANEL_NOTE});
  const actions = make(doc, 'div', {className: 'leaf-route-actions'});
  actions.setAttribute('data-leaf-route-action', 'open');

  const buttons = {};
  for (const kind of LEAF_ROUTE_KINDS) {
    const thumb = leafThumbnail(kind);
    const button = make(doc, 'button', {
      id: 'leaf-route-open-' + kind,
      className: 'leaf-route-open',
      type: 'button',
    });
    button.setAttribute('data-leaf-route-kind', kind);
    button.setAttribute('data-leaf-route-action', 'open');
    button.setAttribute('data-leaf-route-icon', 'open');
    button.setAttribute('aria-label', driveEnabled
      ? OPEN_ICON_LABEL + '：' + sceneryLabel(kind) + '（葉の海・' + SHORT_DRIVE_LIMIT_M + ' m）'
      : OPEN_ICON_LABEL + '：' + sceneryLabel(kind));
    button.setAttribute('title', OPEN_ICON_LABEL + '：' + sceneryLabel(kind));
    // 既存の地点サムネイル（遠征先「葉の海」と同じ leaf-ocean-material の絵）を再利用。
    // 地面を覆う落ち葉の絵そのものが「地面の葉の海が見える場所」の目印になる。
    const img = doc.createElement('img');
    img.className = 'leaf-route-thumb';
    img.alt = thumb.alt;
    img.src = new URL(thumb.src, import.meta.url).href;
    img.setAttribute('width', '56');
    img.setAttribute('height', '44');
    img.setAttribute('draggable', 'false');
    img.setAttribute('data-leaf-route-thumb', kind);
    // 開くは「▶」（丸い地色に三角）。戻るの「↩」とは形も色も別。
    const openIcon = make(doc, 'span', {className: 'leaf-route-open-icon', text: ACTION_ICONS.open});
    openIcon.setAttribute('aria-hidden', 'true');
    openIcon.setAttribute('data-leaf-route-icon', 'open');
    const text = make(doc, 'span', {className: 'leaf-route-open-label', text: sceneryLabel(kind)});
    button.append(img, openIcon, text);
    button.disabled = true;
    button.setAttribute('aria-disabled', 'true');
    button.setAttribute('aria-describedby', 'leaf-route-note');
    actions.append(button);
    buttons[kind] = button;
  }
  panel.append(head, mode, status, scaleNote, note, actions);

  const overlay = make(doc, 'div', {id: 'leaf-route-scenery'});
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'leaf-route-scenery-label');
  overlay.setAttribute('aria-describedby', 'leaf-route-scenery-vehicle-note');
  overlay.hidden = true;
  const head2 = make(doc, 'div', {id: 'leaf-route-scenery-head'});
  const titles = make(doc, 'div', {className: 'leaf-route-scenery-titles'});
  const placeRow = make(doc, 'div', {className: 'leaf-route-scenery-row'});
  // 開いた場面でも同じ既存地点サムネイルを出し、何が見える場所かを絵で示す。
  const sceneryThumb = make(doc, 'img', {className: 'leaf-route-scenery-thumb'});
  sceneryThumb.setAttribute('alt', PLACE_MEANING);
  sceneryThumb.setAttribute('width', '44');
  sceneryThumb.setAttribute('height', '32');
  sceneryThumb.setAttribute('draggable', 'false');
  sceneryThumb.setAttribute('data-leaf-route-thumb', 'scenery');
  const label = make(doc, 'strong', {id: 'leaf-route-scenery-label', text: SCENERY_LABEL});
  placeRow.append(sceneryThumb, label);
  // 既存の葉の海の美術には触れず、親側の枠に「この車は自車ではない」を常時出す。
  const vehicleNote = make(doc, 'p', {
    id: 'leaf-route-scenery-vehicle-note',
    className: 'leaf-route-vehicle-note',
    text: CHILD_VEHICLE_NOTE,
  });
  titles.append(placeRow, vehicleNote);
  // 戻るは「↩」（四角い枠の矢印）。開くの丸い「▶」とは形も色も別。
  const back = make(doc, 'button', {id: 'leaf-route-scenery-close', className: 'leaf-route-scenery-close', type: 'button'});
  back.setAttribute('data-leaf-route-action', 'back');
  back.setAttribute('data-leaf-route-icon', 'back');
  back.setAttribute('aria-label', '本編にもどる（' + BACK_ICON_LABEL + '）');
  back.setAttribute('title', BACK_ICON_LABEL + '：本編にもどる');
  const backIcon = make(doc, 'span', {className: 'leaf-route-back-icon', text: ACTION_ICONS.back});
  backIcon.setAttribute('aria-hidden', 'true');
  backIcon.setAttribute('data-leaf-route-icon', 'back');
  const backText = make(doc, 'span', {className: 'leaf-route-back-label', text: '本編にもどる'});
  back.append(backIcon, backText);
  const stage = make(doc, 'div', {id: 'leaf-route-scenery-stage'});
  head2.append(titles, back);
  overlay.append(head2, stage);

  return {panel, mode, status, scaleNote, note, buttons, overlay, label, vehicleNote, back, stage, sceneryThumb};
}

export function installLeafRoute(host, options = {}) {
  const doc = options.doc ?? globalThis.document;
  const wilderness = options.wilderness === true && resolveLeafDriveEnabled(options);
  const plan = options.plan !== undefined ? options.plan
    : wilderness ? createWildernessPlan() : createLeafRoutePlan();
  const watch = createRouteWatch(plan);
  if (!doc || typeof doc.createElement !== 'function' || !doc.body) {
    throw new TypeError('installLeafRoute には表示先の document が必要です');
  }
  const driveEnabled = resolveLeafDriveEnabled(options);
  const ui = buildUi(doc, watch, driveEnabled);
  doc.body.append(ui.panel, ui.overlay);
  const disposeTrack = wilderness && plan?.wilderness ? addWildernessTrack(host?.scene,plan) : () => {};
  let wildernessEntered = false;

  let sceneryOpen = false;
  let disposed = false;
  let activeKind = null;
  let activeFrame = null;
  let activeVehicle = null;
  // 子画面の host へ車両・装甲と短距離上限を掛ける橋渡し（既存ファイルは書き換えない）。
  let activeAttachment = null;
  let activeDriveState = null;
  let lastKind = null;
  // 開く直前の実状態（位置・向き）の写し。書き戻しには決して使わない。
  let entryPose = null;
  // 閉じた時の照合結果（同じ開始地点を保てたか）。
  let returnCheck = null;
  // 閉じた直後に一度だけ見せる復帰の案内。次の step か次の表示で消える。
  let resumeNotice = null;
  // step で最後に観測した実状態の写し（host.state が無い場合の予備）。
  let lastSeenPose = null;
  // 開いている間に inert にした背面要素と、その元の値。
  let backdrop = [];
  // 本編の一時停止をこの表示係が掛けたか（他ルートや地図メニューが既に掛けていたら触らない）。
  let pauseHeld = false;

  function readPose() {
    const state = host?.state;
    if (state) {
      const pose = poseSnapshot(state);
      if (pose) return pose;
    }
    return lastSeenPose;
  }

  function readVehicle() {
    return vehicleProfileFromState(host?.state);
  }

  function blockBackdrop() {
    backdrop = [];
    for (const selector of BACKDROP_SELECTORS) {
      let el = null;
      try {
        el = typeof doc.querySelector === 'function' ? doc.querySelector(selector) : null;
      } catch {
        el = null;
      }
      if (!el) continue;
      backdrop.push({selector, el, was: !!el.inert});
      el.inert = true;
    }
  }

  function restoreBackdrop() {
    for (const entry of backdrop) entry.el.inert = entry.was;
    backdrop = [];
  }

  // 景色を開いている間、背面の本編に届くキー操作のうち地図メニューの開閉（M）だけを止める。
  // 他の走行キーは既存 controls.js が host.paused で止めており、ここでは触れない。
  function swallowBackdropMenuKey(event) {
    if (!sceneryOpen || event?.code !== 'KeyM') return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    else if (typeof event.stopPropagation === 'function') event.stopPropagation();
  }
  if (typeof doc.addEventListener === 'function') doc.addEventListener('keydown', swallowBackdropMenuKey, true);

  // 閉じた後に手動入力を受けるのは走行画面（キャンバス）側。
  // 景色ボタンへフォーカスを戻すと、Enter／Space が景色の再表示になってしまう。
  function focusDriveSurface() {
    let canvas = null;
    try {
      canvas = typeof doc.querySelector === 'function' ? doc.querySelector('#field-view') : null;
      if (!canvas) return false;
      if (typeof canvas.getAttribute === 'function' && canvas.getAttribute('tabindex') === null && typeof canvas.setAttribute === 'function') {
        canvas.setAttribute('tabindex', '-1');
      }
      if (typeof canvas.focus === 'function') canvas.focus({preventScroll: true});
      return doc.activeElement === canvas;
    } catch {
      return false;
    }
  }

  // 直近の観測が到着済みでも、実座標がゲートの外なら入口として見せない
  // （高速移動・復帰直後など、step 観測が追いつく前の古い到着表示を残さない）。
  function atGateNow(snap) {
    if (!plan?.gate) return false;
    const gate = plan.gate;
    const radius = gate.r ?? GATE_RADIUS;
    const state = host?.state;
    if (state && Number.isFinite(state.x) && Number.isFinite(state.z)) {
      return Math.hypot(state.x - gate.x, state.z - gate.z) <= radius;
    }
    return snap.distanceToGate !== null && snap.distanceToGate <= radius;
  }

  function refresh() {
    const snap = routeSnapshot(watch);
    // 同じ地上の入口コーディネータへ、今この入口が成立しているかを共有する。
    // 開いている間は成立を引っ込める（所有権は claim 側が持つ）。
    // 実座標は既存 plan のゲート（既存道路の終点と半径）をそのまま渡す。新しい地点は作らない。
    const present = Boolean(snap.arrived) && atGateNow(snap);
    const gate = plan?.gate;
    const gateSpot = gate && Number.isFinite(gate.x) && Number.isFinite(gate.z)
      ? {x: gate.x, z: gate.z, r: gate.r ?? GATE_RADIUS}
      : null;
    publishGroundEntrance(host, LEAF_GROUND_ENTRANCE_ID, { eligible: present && !sceneryOpen, spot: gateSpot });
    const groundAllowed = groundEntranceAllowed(host, LEAF_GROUND_ENTRANCE_ID);
    // 入口の表示は、現地にいて他に優先されず、他の画面（地図・遠征先など）も
    // 開いていないときだけ。遠くにいる間は入口ボタンも距離案内も出さない。
    const panelHidden = wilderness || !present || !groundAllowed || sceneryOpen
      || host?.paused === true || !!otherRouteScreen(doc);
    if (ui.panel.hidden !== panelHidden) ui.panel.hidden = panelHidden;
    const modeText = sceneryOpen
      ? (driveEnabled ? leafDriveModeText(activeVehicle) : MODE_LABELS.scenery.text)
      : snap.arrived ? MODE_LABELS.arrived.text : MODE_LABELS.main.text;
    if (ui.mode.textContent !== modeText) ui.mode.textContent = modeText;
    ui.panel.setAttribute('data-route-mode', sceneryOpen ? (driveEnabled ? 'short-drive' : 'scenery-only') : snap.mode);
    // 戻り先のずれは閉じた瞬間の記録ではなく実状態で見る（手動で元の地点へ戻れば解消する）。
    const live = returnCheckFor(entryPose, readPose());
    const blockedByGround = !sceneryOpen && snap.arrived && !groundAllowed;
    const driveProgress = driveEnabled && sceneryOpen ? shortDriveText(activeDriveState ?? activeAttachment?.shortDrive ?? null) : '';
    const text = sceneryOpen
      ? (driveEnabled
        ? leafDriveStatusText(activeKind, activeVehicle) + (driveProgress ? ' ' + driveProgress : '')
        : sceneryStatusText(activeKind))
      : live.known && !live.samePlace
        ? returnStatusText(live)
        : blockedByGround
          ? '同じ場所の別の入口が優先されている間は、葉の海を開けません。'
          : resumeNotice ?? statusText(watch);
    if (ui.status.textContent !== text) ui.status.textContent = text;
    for (const kind of LEAF_ROUTE_KINDS) {
      const button = ui.buttons[kind];
      const disabled = !snap.arrived || sceneryOpen || !groundAllowed;
      if (button.disabled !== disabled) button.disabled = disabled;
      const aria = disabled ? 'true' : 'false';
      if (button.getAttribute('aria-disabled') !== aria) button.setAttribute('aria-disabled', aria);
    }
  }

  function disposeFrame(frame) {
    try {
      const childHost = frame?.contentWindow?.__leafOceanHost;
      if (childHost && typeof childHost.dispose === 'function') childHost.dispose();
    } catch {}
    if (frame?.parentNode && typeof frame.parentNode.removeChild === 'function') frame.parentNode.removeChild(frame);
    else if (typeof frame?.remove === 'function') frame.remove();
  }

  function closeScenery(refocus = true) {
    if (!sceneryOpen) return false;
    const frame = activeFrame;
    activeAttachment?.dispose?.();
    activeAttachment = null;
    activeDriveState = null;
    activeFrame = null;
    activeKind = null;
    activeVehicle = null;
    sceneryOpen = false;
    disposeFrame(frame);
    ui.overlay.hidden = true;
    ui.overlay.classList?.remove('scenic-frame-clean');
    // この入口が取っていた所有権だけを外す（他入口の所有権には触れない）。
    releaseGroundEntrance(host, LEAF_GROUND_ENTRANCE_ID);
    // 他ルートが前面に開いていれば、その hidden / inert と一時停止はこの表示係の物として戻さない。
    const takenOver = !!otherRouteScreen(doc);
    if (takenOver) backdrop = [];
    else restoreBackdrop();
    // 一時停止はこの表示係が掛けた時だけ外す。他ルート（開いた旧峠・旧導水坑・
    // 遠征先・地図メニューなど）が掛けた一時停止は、閉じても解除しない。
    // 開いた後に他ルートが同じ本編を一時停止して前面に居る場合も、その停止を残す。
    const held = pauseHeld;
    pauseHeld = false;
    if (held && !takenOver && typeof host?.setPaused === 'function') host.setPaused(false);
    // 同じ開始地点に戻せるかは、実状態をそのまま読んで照合するだけ。
    // 違っていても書き戻さず、実際の位置・向きのまま知らせる。
    returnCheck = returnCheckFor(entryPose, readPose());
    resumeNotice = returnCheck.known && returnCheck.samePlace ? returnStatusText(returnCheck) : null;
    refresh();
    // 別の理由（地図メニュー・他ルートなど）で本編がまだ一時停止中なら、
    // その画面のフォーカスを奪わない。
    if (refocus && !host?.paused && !takenOver && !otherRouteScreen(doc)) focusDriveSurface();
    return true;
  }

  function openScenery(kind) {
    const vehicle = readVehicle();
    const request = driveEnabled ? openLeafDriveRequest(watch, kind, vehicle) : openSceneryRequest(watch, kind);
    if (!request.ok) {
      // 不入力での到着を装わない：状態は変えず、理由だけを表示する。
      if (ui.status.textContent !== request.reason) ui.status.textContent = request.reason;
      return request;
    }
    if (!sceneryOpen && host?.paused) {
      // 他ルート（地図メニュー・遠征先・開いた旧峠・旧導水坑など）が本編を一時停止して
      // 開いている間は、その上へ景色を重ねない（fail closed）。状態・一時停止・フォーカスは
      // 一切触らず、理由だけを表示する。
      const reason = 'ほかの画面が開いている間は、葉の海を開けません。先に閉じてください。';
      if (ui.status.textContent !== reason) ui.status.textContent = reason;
      return Object.freeze({ok: false, reason});
    }
    if (request.ok) resumeNotice = null;
    if (sceneryOpen) {
      // 同じ場面を開いたまま色だけ切り替える。基準位置は取り直さない。
      activeAttachment?.dispose?.();
      activeAttachment = null;
      activeDriveState = null;
      disposeFrame(activeFrame);
      activeFrame = null;
      activeKind = null;
      // 開いている間に他から一時停止が解かれていたら、この表示係で掛け直す。
      if (!host?.paused && typeof host?.setPaused === 'function') {
        host.setPaused(true);
        pauseHeld = true;
      }
    } else {
      // 同じ地上の入口コーディネータで所有権を取る。他入口が開いている、
      // または同じ場所で優先順位の高い入口（塩湖・瓦礫）が成立している間は
      // 開かず、状態・一時停止・フォーカスを一切触らない（fail closed）。
      if (!claimGroundEntrance(host, LEAF_GROUND_ENTRANCE_ID)) {
        const reason = '別の入口が開いている間は、葉の海を開けません。';
        if (ui.status.textContent !== reason) ui.status.textContent = reason;
        return Object.freeze({ok: false, reason});
      }
      publishGroundEntrance(host, LEAF_GROUND_ENTRANCE_ID, { eligible: false });
      entryPose = readPose();
      returnCheck = null;
      blockBackdrop();
      pauseHeld = typeof host?.setPaused === 'function';
      if (pauseHeld) host.setPaused(true);
      sceneryOpen = true;
      ui.overlay.hidden = false;
    }
    activeVehicle = request.vehicle ?? null;
    ui.label.textContent = driveEnabled
      ? (wilderness?'黄金の落ち葉の海':leafDriveSceneryLabel(request.kind, activeVehicle))
      : request.label + '（葉の海）';
    ui.vehicleNote.textContent = wilderness?'':(request.childVehicleNote ?? CHILD_VEHICLE_NOTE);
    // 開いた場面の見出しにも同じ既存地点サムネイルを出し、何が見える場所かを絵で示す。
    if (request.thumb) ui.sceneryThumb.src = new URL(request.thumb, import.meta.url).href;
    if (request.thumbAlt) ui.sceneryThumb.alt = request.thumbAlt;
    // 入口の相対パスはこの候補モジュールの位置を基準に解決する。
    // 隔離候補ページ（docs/leaf-route-20261227/）と通常の統合 index（ルート）の
    // どちらから開いても、既存の葉の海入口を同じ実ファイルとして指す。
    const destination = new URL(request.src, import.meta.url);
    if(wilderness){
      destination.searchParams.set('gold-route','1');
      destination.searchParams.set('maple-route','1');
      destination.searchParams.set('v','20270101.07');
    }
    const frameSrc = destination.href;
    const frame = make(doc, 'iframe', {className: 'leaf-route-frame'});
    frame.setAttribute('title', driveEnabled
      ? (wilderness?'黄金の落ち葉の海':request.title + '｜本編と同じ車・装甲')
      : request.title + '｜本編とは別の車');
    frame.setAttribute('data-leaf-route-kind', request.kind);
    frame.setAttribute('data-route-mode', request.mode);
    frame.setAttribute('data-vehicle-ownership', driveEnabled ? LEAF_DRIVE_OWNERSHIP : 'child-scene-own');
    if (driveEnabled) {
      // 同じ車・装甲で走る指定を、デバッグ・テストでも読めるよう属性に残す。
      frame.setAttribute('data-leaf-drive', '1');
      frame.setAttribute('data-vehicle-armor', activeVehicle.armor);
      frame.setAttribute('data-vehicle-chassis', activeVehicle.chassis);
      frame.setAttribute('data-vehicle-front', activeVehicle.front);
      frame.setAttribute('data-drive-limit-m', String(wilderness?4400:SHORT_DRIVE_LIMIT_M));
    }
    frame.setAttribute('src', frameSrc);
    frame.src = frameSrc;
    // 読み込めたら子シーンへフォーカスを渡し、その場面を手で運転できるようにする。
    // 同じ車・装甲と短距離上限は、既存の子シーンを書き換えず橋渡しで重ねる。
    if (typeof frame.addEventListener === 'function') {
      frame.addEventListener('load', () => {
        try { frame.contentWindow?.focus?.(); } catch {}
        if (!driveEnabled || disposed || activeFrame !== frame) return;
        activeAttachment?.dispose?.();
        activeDriveState = null;
        activeAttachment = createLeafFrameAttachment(frame, {
          vehicle: activeVehicle,
          limit: SHORT_DRIVE_LIMIT_M,vehicleOnly:wilderness,
          onAttach: () => { if (!disposed) refresh(); },
          onState: state => {
            activeDriveState = state;
            if (state?.reached && !disposed) refresh();
          },
        });
      }, {once: true});
    }
    ui.stage.append(frame);
    activeFrame = frame;
    activeKind = request.kind;
    lastKind = request.kind;
    sceneryOpen = true;
    refresh();
    if (ui.back?.focus) ui.back.focus({preventScroll: true});
    return request;
  }

  for (const kind of LEAF_ROUTE_KINDS) {
    ui.buttons[kind].addEventListener('click', () => { openScenery(kind); });
  }
  ui.back.addEventListener('click', () => { closeScenery(true); });
  ui.overlay.addEventListener('keydown', event => {
    if (event?.key === 'Escape') closeScenery(true);
  });

  const unsubscribe = typeof host?.on === 'function'
    ? host.on('step', payload => {
      const state = payload?.state;
      if (!state) return;
      const pose = poseSnapshot(state);
      if (pose) lastSeenPose = pose;
      resumeNotice = null;
      if (wilderness && plan?.wilderness) {
        observeWilderness(watch, {x:state.x,z:state.z,dt:payload.dt,speed:state.speed},plan);
      } else {
        observe(watch, {x:state.x,z:state.z,dt:payload.dt},plan);
      }
      refresh();
      if (wilderness && plan?.wilderness) {
        if (!watch.inZone) wildernessEntered = false;
        if (!wildernessEntered && !sceneryOpen && groundEntranceAllowed(host, LEAF_GROUND_ENTRANCE_ID)
          && mayEnterWilderness(watch,state,{
            paused:host?.paused,otherScreen:!!otherRouteScreen(doc),autoDriving:host?.autoDriving,
          })) {
          const opened = openScenery('ginkgo');
          wildernessEntered = opened.ok;
          if(opened.ok){state.speed=0;state.steering=0;state.drift=0;}
        }
      }
    })
    : () => {};
  // 地図メニューなどで step が止まっても、render が来る間に入口表示を引き下げる。
  const offRender = typeof host?.on === 'function'
    ? host.on('render', () => { if (!disposed) refresh(); })
    : () => {};
  refresh();

  const handle = {
    get plan() { return plan; },
    get sceneryOpen() { return sceneryOpen; },
    get activeKind() { return activeKind; },
    snapshot() {
      const snap = routeSnapshot(watch);
      const pose = readPose();
      const liveCheck = returnCheckFor(entryPose, pose);
      const check = returnCheck ?? (sceneryOpen ? liveCheck : null);
      return Object.freeze({
        ...snap,
        mode: sceneryOpen ? (driveEnabled ? 'short-drive' : 'scenery-only') : 'main-field',
        mainMode: snap.mode,
        scale: SCALE_LABEL,
        placeMeaning: PLACE_MEANING,
        driveEnabled,
        driveMode: driveEnabled,
        vehicle: activeVehicle,
        vehicleLabel: activeVehicle ? vehicleLabel(activeVehicle) : null,
        driveLimitM: driveEnabled ? (wilderness?4400:SHORT_DRIVE_LIMIT_M) : null,
        sameVehicleAsMain: driveEnabled,
        shortDrive: activeDriveState ?? activeAttachment?.shortDrive ?? null,
        sceneryOpen,
        activeKind,
        paused: !!host?.paused,
        panelTitle: PANEL_TITLE,
        entryPose,
        pose,
        samePlace: liveCheck.known ? liveCheck.samePlace : null,
        returnCheck: check,
        returnNote: check ? returnStatusText(check) : null,
        mainFieldBlocked: backdrop.some(entry => entry.el.inert === true),
        blockedTargets: Object.freeze(backdrop.map(entry => entry.selector)),
        pauseHeld,
        childVehicleIsOwn: false,
      });
    },
    openScenery,
    closeScenery() { return closeScenery(true); },
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      try { unsubscribe?.(); } catch {}
      try { offRender?.(); } catch {}
      disposeTrack();
      if (typeof doc.removeEventListener === 'function') doc.removeEventListener('keydown', swallowBackdropMenuKey, true);
      closeScenery(false);
      releaseGroundEntrance(host, LEAF_GROUND_ENTRANCE_ID);
      publishGroundEntrance(host, LEAF_GROUND_ENTRANCE_ID, { eligible: false });
      for (const node of [ui.panel, ui.overlay]) {
        if (node?.parentNode && typeof node.parentNode.removeChild === 'function') node.parentNode.removeChild(node);
        else if (typeof node?.remove === 'function') node.remove();
      }
    },
  };
  return Object.freeze(handle);
}
