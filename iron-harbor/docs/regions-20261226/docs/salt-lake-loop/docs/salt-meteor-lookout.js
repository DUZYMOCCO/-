import {installFieldView,installDistrictDrive} from '../../../../../integration/field-view.js?v=20270101.07';
// 非公開・独立試作「塩原・流星を見上げる」。.126 の「停まって空を見上げる」の別ページ。
// 既存 docs/salt-lookout.js のシーン組み立て（既存の水鏡・四空・朝夕・前景・初号車「鴎」）と、
// このコピーに置いた元 .93 素材（docs/salt-night-panorama.js / docs/salt-meteor-night-panorama.js）を
// 読み取り専用で呼び、夜は .93 の流星の特別な夜（静かな帯＋流星の一枚）をそのまま重ねる。
//
// - 既定は流星の夜（?night=meteor と同じ）。?night=band は静かな夜、?night=before は旧基準。
//   ?t= / ?sec= は固定秒、?still=1 は既定秒で静止（.93 と同じ規則）。
// - ?sky=blue|red|pink|melon|day、?sun=dawn|dusk、?paint=a|b は .126 と同じ既存の昼・朝夕・四空。
//   夜の指定（?night=...）があるときだけ夜が優先。
// - 操作は .126 と同じ。WASD / 矢印と画面ドラッグで運転し、停止中だけ右下の小さい絵の
//   ボタン（Space / L も同じ）で空を見上げる。走行入力・Escape・ボタン再操作・画面タッチで
//   即座に運転へ戻る。自動発車・目的地・保存・音・通信は持たない。
// - 流れ星は見上げている間（と運転中）だけ既存 clock を進める。停車して見上げを閉じている間と
//   動きを減らす設定、固定秒（?t=・?still=1）、静かな夜・旧基準では時計を止め、入力ごとに
//   静止1枚だけを描く。Idle では rAF を予約しない（常時描画なし）。
// - 新しい uniform・sampler・テクスチャ・描画パスは足さない。新規美術素材も無し。
import * as T from '../03_field/vendor/three.module.min.js';
import {heightAt} from '../03_field/world.js';
import {makeMaterials} from '../03_field/material.js';
import {earth} from '../03_field/geometry.js';
import {SALT_OPEN_PANORAMA, saltOpenTimeFieldState} from './salt-open-panorama.js';
import {
  SALT_LOOKOUT, SALT_LOOKOUT_GROUND, saltLookoutVariant, buildSaltLookoutScene, createSaltLookoutCar,
} from './salt-lookout.js';
import {
  saltMeteorFieldState, applySaltMeteorVariant,
} from './salt-meteor-night-panorama.js';
import {
  SALT_METEOR_LOOKOUT, SALT_LOOKOUT_DRIVE_KEYS, meteorLookoutQuery, meteorLookoutLayout,
  stepMeteorLookout, meteorWatchBusy, meteorPaintPending, meteorDriveLabel, meteorDriveHintMoved,
  meteorPointerOutside, createForwardHold,
  createDriveState, createLookState, canLook, lookoutCameraPose, lookoutInputFromKeys,
  lookoutInputFromStick, stepLook, toggleLook, cancelLook, createFramePump,
  saltDriveVehicleFromSearch, preserveSaltDriveSkyLinks,
} from './salt-meteor-lookout-core.js';
import {
  SALT_WIDE_BIOME, isSaltWideGroundChildOptIn, createSaltWideWorld, preserveSaltWideSkyLinks,
} from './salt-wide-biome.js';
import {
  SALT_HORIZON, resolveSaltHorizon, applySaltHorizonToMirror, preserveSaltHorizonSkyLinks,
} from './salt-horizon.js';

export {SALT_METEOR_LOOKOUT, SALT_LOOKOUT_DRIVE_KEYS, SALT_LOOKOUT_GROUND};
// 車の接地高さは .126 と同じ（既存の heightAt + 水鏡メッシュの持ち上げ分）。
export const SALT_METEOR_LOOKOUT_GROUND = SALT_LOOKOUT_GROUND;

// URL と上書きから、この試遊の選択を作る。
// 夜: {kind:'night', hour:23, nightVariant, seconds, fixed, liveDefault, lookout}。
// 昼・朝夕・四空: {kind:'day', hour, nightVariant:null, seconds:0, fixed:true, liveDefault:false, lookout}。
export function saltMeteorLookoutPlan(search = '', overrides = {}) {
  const query = overrides.query ?? meteorLookoutQuery(search);
  const night = overrides.night ?? query.night;
  if (night) {
    const nightVariant = overrides.nightVariant ?? query.nightVariant ?? SALT_METEOR_LOOKOUT.nightDefault;
    const timing = overrides.seconds != null
      ? {seconds: Math.min(Math.max(Number(overrides.seconds) || 0, 0), SALT_METEOR_LOOKOUT.maxSeconds), fixed: overrides.fixed !== false}
      : {seconds: query.seconds, fixed: query.fixed};
    // 既存の昼の土台（既定の鏡 b・空ドームは共有のまま）に、夜と流星の一枚を後から重ねる。
    const lookout = saltLookoutVariant('', {sun: 'day'});
    return Object.freeze({
      kind: 'night', hour: SALT_METEOR_LOOKOUT.hour, nightVariant,
      seconds: timing.seconds, fixed: timing.fixed,
      liveDefault: nightVariant === 'meteor' && !timing.fixed,
      lookout,
    });
  }
  const lookout = saltLookoutVariant(search, overrides.lookout);
  const field = saltOpenTimeFieldState(lookout.phase);
  return Object.freeze({
    kind: 'day', hour: field.hour, nightVariant: null, seconds: 0, fixed: true, liveDefault: false, lookout,
  });
}

// 既存の鏡面・空・前景を、既存の呼び出し順のまま取り付け、夜だけ .93 の夜／流星の一枚を重ねる。
// WebGL は使わないので Node でも同じ関数を呼んで取り付け先と材質を検査できる。
export function buildSaltMeteorLookoutScene(scene, materials, plan) {
  const base = plan ?? saltMeteorLookoutPlan(globalThis.location?.search ?? '');
  const built = buildSaltLookoutScene(scene, materials, base.lookout);
  if (base.kind === 'night') {
    const night = applySaltMeteorVariant(materials, built.mirror, base.nightVariant);
    return {...built, night, nightVariant: base.nightVariant};
  }
  return {...built, night: null, nightVariant: null};
}

// 子画面の既存 carState（初号車「鴎」の見た目）へ、salt-branch ブリッジが URL に載せた
// armor / chassis / front を重ねる。salt-drive=1 が無い既定・旧 URL では従来の
// bare / cart / 空のまま。保存・セーブ・通信・反射美術には触れない。
export function saltMeteorCarState(search = '') {
  const vehicle = saltDriveVehicleFromSearch(search);
  return {
    time: 0, distance: 0, speed: 0, steering: 0, light: 1,
    armor: vehicle.armor, chassis: vehicle.chassis, front: vehicle.front,
    alert: false, thermal: false,
  };
}

const DRIVE_KEY_SET = new Set(SALT_LOOKOUT_DRIVE_KEYS);
const LOOK_KEYS = new Set(['Space', 'KeyL']);

export function startSaltMeteorLookout(canvas, options = {}) {
  if (!canvas) throw new Error('表示先の canvas が必要です');
  const button = options.button ?? document.querySelector('#salt-meteor-eye');
  const driveButton = options.driveButton ?? document.querySelector('#salt-meteor-drive');
  const driveLabel = driveButton?.querySelector('span') ?? null;
  const skyNav = options.skyNav ?? document.querySelector('#salt-meteor-skies');
  const returnLink = options.returnLink ?? document.querySelector('#minatoReturnLink');
  const note = options.note ?? document.querySelector('#salt-meteor-note');
  const search = globalThis.location?.search ?? '';
  const plan = saltMeteorLookoutPlan(search, options);
  // 地上の入口ブリッジが開いた子画面だけ（salt-wide=1 かつ salt-from=ground）を
  // 4500m 四方のバイオームにする。直接 URL・地図の遠征先では false（既存のまま）。
  const wide = isSaltWideGroundChildOptIn(search);
  // ?salt-horizon=1 は B（wide）の夜だけ。スイッチなし・B 以外・昼・night=before は無効。
  const horizonGate = resolveSaltHorizon(search, wide, plan);
  const groundY = wide ? SALT_WIDE_BIOME.groundY : SALT_LOOKOUT_GROUND;
  const area = wide ? SALT_WIDE_BIOME.area : undefined;
  if (wide) preserveSaltWideSkyLinks(skyNav);
  if (horizonGate.requested) preserveSaltHorizonSkyLinks(skyNav);
  // 本編と同じ車・装甲で開いたときだけ、空の切替リンクにも同じ 3 値を保たせる。
  const driveVehicle = saltDriveVehicleFromSearch(search);
  preserveSaltDriveSkyLinks(skyNav, driveVehicle);

  const renderer = new T.WebGLRenderer({
    canvas, antialias: SALT_OPEN_PANORAMA.render.antialias, powerPreference: 'high-performance', alpha: false,
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(SALT_LOOKOUT.look.fov, 16 / 9,
    wide ? SALT_WIDE_BIOME.render.cameraNear : 0.2,
    wide ? SALT_WIDE_BIOME.render.cameraFar : SALT_OPEN_PANORAMA.render.far);
  const materials = makeMaterials(scene);
  // 広域 opt-in では既存の地形メッシュ（中心の旧ワールドだけ）を置かず、
  // 4500m 四方の平らな水鏡を地面として使う。既存版は従来どおり earth() をそのまま使う。
  const updateEarth = wide ? null : earth(scene, materials.land);
  const built = buildSaltMeteorLookoutScene(scene, materials, plan);
  // 近景は既存 mirror メッシュを追従させ、遠景は同じマテリアルの 4 頂点平面。
  const wideWorld = wide ? createSaltWideWorld(built.mirror, {scene}) : null;
  // B の夜（静かな帯・流星の夜）だけ、既存 mirror.material.fragmentShader に
  // 水平線の手がかりを 1 関数・1 呼び出し足す。空・星・流星・車体・走行はそのまま。
  const horizon = horizonGate.active ? applySaltHorizonToMirror(built.mirror, {variant: plan.nightVariant}) : null;
  const carArt = createSaltLookoutCar();
  scene.add(carArt.car);
  // 既存の初号車アートが持つ昼夜の値（uDay）を、夜は 0・昼は 1 に合わせるだけ。絵は変えない。
  carArt.env.uDay.value = plan.kind === 'night' ? 0 : 1;

  const field = plan.kind === 'night' ? saltMeteorFieldState(plan.seconds) : saltOpenTimeFieldState(plan.lookout.phase);
  const shaderState = {...field, time: plan.kind === 'night' ? plan.seconds : 0, thermal: false, crushedRails: new Set(), crushedProps: new Set()};
  const carState = saltMeteorCarState(search);

  let drive = createDriveState({...SALT_LOOKOUT.start, groundY});
  let look = createLookState();
  let meteor = {time: plan.kind === 'night' ? plan.seconds : 0};
  const keys = new Set();
  const forward = createForwardHold();
  let stick = null, reduced = false, disposed = false;
  // 画面下中央の前進ボタンは、押している間だけ前進する。離す・取り消す・画面外・画面が隠れる・
  // 再表示・地図やメニューへ移るで必ず解除し、click では状態を持たない（誤発車させない）。
  // 初回の案内は車が実際に進んだら既存語の「前進」へ切り替え、以後は離しても表示を保つ。
  let hintUsed = false;
  const hintOrigin = {x: drive.x, z: drive.z};
  let live = false;
  let frames = 0, last = null, dirty = true, sizeKey = '';
  // 既存 nightPaint（星の帯）は非同期で届く。夜だけ、起動から上限付きで到着を待ち、届いたら1回だけ描き直す。
  let paintReady = plan.kind !== 'night' ? true : materials.uniforms.nightPaintReady.value > 0.5;
  let paintWaitFrom = null;
  const camTarget = new T.Vector3();

  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  reduced = !!motion?.matches;
  live = plan.liveDefault && !reduced;
  const onMotionChange = event => {
    reduced = !!event.matches;
    live = plan.liveDefault && !reduced;
    look = stepLook(look, drive, 0, {reduced, cancel: !canLook(drive)});
    dirty = true;
    pump.request();
  };
  if (motion) {
    if (typeof motion.addEventListener === 'function') motion.addEventListener('change', onMotionChange);
    else if (typeof motion.addListener === 'function') motion.addListener(onMotionChange);
  }

  // ---- 画面サイズ・小ボタン配置（.126 と同じ考え方。空の丸だけ 7 個ぶん）-----------------
  function measure() {
    const w = Math.max(1, canvas.clientWidth || globalThis.innerWidth || 1);
    const h = Math.max(1, canvas.clientHeight || globalThis.innerHeight || 1);
    const dpr = Math.min(globalThis.devicePixelRatio || 1, SALT_LOOKOUT.render.pixelRatioCap,
      Math.sqrt(SALT_LOOKOUT.render.maxPixels / (w * h)));
    return {w, h, dpr, layout: meteorLookoutLayout(w, h)};
  }
  function resizeIfNeeded() {
    const {w, h, dpr, layout} = measure();
    const key = `${w}x${h}@${dpr}|${layout.fov}`;
    if (key === sizeKey) return false;
    sizeKey = key;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = layout.aspect;
    camera.fov = layout.fov;
    camera.updateProjectionMatrix();
    const root = globalThis.document?.documentElement;
    if (root) {
      root.style.setProperty('--meteor-look-size', `${layout.button.size}px`);
      root.style.setProperty('--meteor-look-margin', `${layout.margin}px`);
      // 前進ボタンの位置と幅も同じ layout から配る（CSS と実行時で同じ値）。
      root.style.setProperty('--meteor-drive-left', `${layout.driveButton.left}px`);
      root.style.setProperty('--meteor-drive-width', `${layout.driveButton.width}px`);
    }
    return true;
  }

  // ---- 既存アートと状態の同期（.126 と同じ）--------------------------------------------------
  function syncCar() {
    const {x, z, y, heading, speed, odometer} = drive;
    const fx = Math.sin(heading), fz = -Math.cos(heading);
    carArt.car.position.set(x, y, z);
    // 広域 opt-in は平らな水鏡なので傾き 0。既存版は従来の heightAt のまま。
    const tilt = wide ? SALT_WIDE_BIOME.groundY : heightAt;
    const roll = Math.atan2(tilt(x - fz * 1.22, z + fx * 1.22) - tilt(x + fz * 1.22, z - fx * 1.22), 2.44);
    const pitch = Math.atan2(tilt(x + fx * 1.7, z + fz * 1.7) - tilt(x - fx * 1.7, z - fz * 1.7), 3.4);
    carArt.car.rotation.set(pitch, -heading, roll, 'YXZ');
    carState.distance = odometer;
    carState.speed = speed;
    carState.steering = drive.steer;
    carArt.update(carState);
  }

  function currentInput() {
    if(fieldView.blocked)return {throttle:0,steer:0};
    const fromKeys = lookoutInputFromKeys(keys);
    if(districtDrive){const t=districtDrive.input();return {throttle:fromKeys.throttle||t.throttle,steer:fromKeys.steer||t.steer};}
    // 前進ボタンを押している間だけ +1。キー/ドラッグが優先し、押していなければ 0。
    const hold = forward.held ? 1 : 0;
    if (!stick) return {throttle: fromKeys.throttle || hold, steer: fromKeys.steer};
    const fromStick = lookoutInputFromStick(stick.dx, stick.dy);
    return {
      throttle: fromStick.throttle !== 0 ? fromStick.throttle : fromKeys.throttle || hold,
      steer: fromStick.steer !== 0 ? fromStick.steer : fromKeys.steer,
    };
  }

  function draw() {
    const pose = lookoutCameraPose(drive, look.progress, camera.aspect);
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camTarget.set(pose.target[0], pose.target[1], pose.target[2]);
    camera.lookAt(camTarget);
    fieldView.apply(camera,drive);
    camera.updateMatrixWorld();
    syncCar();
    wideWorld?.follow(drive.x, drive.z);
    shaderState.x = drive.x;
    shaderState.z = drive.z;
    shaderState.heading = drive.heading;
    shaderState.speed = drive.speed;
    shaderState.steering = drive.steer;
    if (plan.kind === 'night') shaderState.time = meteor.time;
    materials.update(shaderState, camera);
    if (updateEarth) updateEarth(camera);
    renderer.render(scene, camera);
    districtDrive?.speed(drive.speed);
    frames++;
    const showButton = canLook(drive);
    if(button)button.hidden=true;
    if (button) button.setAttribute('aria-pressed', look.on ? 'true' : 'false');
    // 前進ボタンは見上げ中（入り・保持・戻り）は隠して星空を邪魔しない。運転へ戻れば再表示。
    // 隠す瞬間に押しっぱなしが残っていれば解除し、見上げモードへ運転を持ち越さない。
    if (driveButton) {
      const hideDrive = look.on || look.progress > 0;
      if (hideDrive) releaseForward();
      if (driveButton.hidden !== hideDrive) driveButton.hidden = hideDrive;
    }
    options.onRender?.({
      frames, drive: {...drive}, look: {...look}, meteor: {...meteor}, stopped: showButton, reduced, live, time: meteor.time,
      wide: wideWorld ? wideWorld.stats() : null,
      horizon: {gate: horizonGate, applied: horizon ? horizon.applied : false},
      drawCalls: renderer.info.render.calls, drawTriangles: renderer.info.render.triangles,
    });
  }

  // ---- 1フレーム。必要な間だけ true を返し、落ち着いたら予約を止める ----------------+
  // 継続して true を返すのは、走行・惰性・見上げ／戻りの遷移・見上げの保持（流星を見ている間）・
  // 起動時の nightPaint 到着待ち（上限あり）だけ。停車して見上げを閉じたら false で止まる。
  function onFrame(now) {
    if (disposed) return false;
    const stamp = Number.isFinite(now) ? now : (globalThis.performance?.now?.() ?? 0);
    const dt = last === null ? 0 : Math.min(SALT_LOOKOUT.maxStep, Math.max(0, (stamp - last) / 1000));
    last = stamp;
    const resized = resizeIfNeeded();
    const input = currentInput();
    // Looking above the horizon advances the existing meteor clock, not a separate button.
    if(fieldView.seated&&fieldView.pitch>.22&&!look.on&&canLook(drive))look=toggleLook(look,drive,{reduced});
    if(fieldView.seated&&fieldView.pitch<=.22&&look.on)look=createLookState();
    const result = stepMeteorLookout({drive, look, meteor}, input, dt, {reduced, groundY, live, area});
    drive = result.drive;
    look = result.look;
    meteor = result.meteor;
    // 初回の案内は、開始位置から車が実際に動いたと確認できた一度だけ「前進」へ切り替える。
    // 入力を受けただけ（タップ・見上げ・Esc・blur・減モーションの未発車）では切り替えない。
    if (!hintUsed && meteorDriveHintMoved(hintOrigin, drive)) useDriveHint();
    if (!paintReady && materials.uniforms.nightPaintReady.value > 0.5) {
      paintReady = true;
      dirty = true;
    }
    if (paintWaitFrom === null) paintWaitFrom = stamp;
    const waitingPaint = meteorPaintPending(plan.kind === 'night', paintReady, stamp - paintWaitFrom);
    if (dirty || resized || result.driveChanged || result.lookChanged || result.skyMoved) {
      dirty = false;
      draw();
    }
    return result.busy || meteorWatchBusy(live, look) || waitingPaint;
  }

  const pump = createFramePump({
    requestFrame: fn => requestAnimationFrame(fn),
    cancelFrame: fn => cancelAnimationFrame(fn),
    onFrame,
  });

  function requestDraw() { dirty = true; pump.request(); }

  // ---- 入力（.126 と同じ）-----------------------------------------------------------------
  function returnToDrive() {
    if (look.on || look.progress > 0) look = cancelLook(look, {reduced});
  }

  // 前進ボタンの押しっぱなしを解除する。位置・速度・見上げには触れない。
  function releaseForward() {
    forward.release();
    driveButton?.classList.remove('held');
  }
  // 押下・キー・ドラッグをまとめて落とす（非表示・再表示・blur・地図やメニューへの移動）。
  function clearHeldInput() {
    keys.clear();districtDrive?.clear();
    stick = null;
    releaseForward();
  }
  // 初回だけの短い案内。車が実際に進んだことを一度確認できたら、既存語の「前進」へ
  // 切り替えて以後は出し直さない。表示は押下・離す・フォーカス喪失では消さない。
  function useDriveHint() {
    if (hintUsed) return;
    hintUsed = true;
    const label = meteorDriveLabel(hintUsed);
    if (driveLabel && driveLabel.textContent !== label) driveLabel.textContent = label;
    driveButton?.classList.add('used');
  }
  function holdForward() {
    returnToDrive();
    driveButton?.classList.add('held');
    requestDraw();
  }
  function onDrivePointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    if (!forward.pressPointer(event.pointerId)) return;
    holdForward();
    try {driveButton?.setPointerCapture(event.pointerId);} catch {}
  }
  function onDrivePointerEnd(event) {
    if (!forward.releasePointer(event.pointerId)) return;
    if (!forward.held) driveButton?.classList.remove('held');
    requestDraw();
  }
  function onDriveClick(event) {
    // click 単独では前進状態を作らない（長押しの pointer/key の間だけ動く）。
    event.preventDefault();
    if (!forward.held) driveButton?.classList.remove('held');
  }

  function onKeyDown(event) {
    if (event.repeat||fieldView.blocked) return;
    // 前進ボタンにフォーカスがあるときの Space / Enter は、そのボタンの長押しと同じく
    // 押している間だけ前進し、離すと惰性で止まる。見上げボタンの Space は従来どおり click。
    if (driveButton && event.target === driveButton && (event.code === 'Space' || event.code === 'Enter')) {
      event.preventDefault();
      forward.pressKey();
      holdForward();
      return;
    }
    // ボタンにフォーカスがあるときの Space / Enter はブラウザ標準の click に任せる。
    if (button && event.target === button && (event.code === 'Space' || event.code === 'Enter')) return;
    if (!districtDrive && LOOK_KEYS.has(event.code)) {
      if (!canLook(drive)) return; // 走行中は見上げない
      event.preventDefault();
      if (!look.on) releaseForward(); // 見上げへ運転の押しっぱなしを持ち越さない
      look = toggleLook(look, drive, {reduced});
      requestDraw();
      return;
    }
    if (event.code === 'Escape') {
      if (look.on || look.progress > 0) {event.preventDefault(); returnToDrive(); requestDraw();}
      return;
    }
    if (!DRIVE_KEY_SET.has(event.code)) return;
    event.preventDefault();
    returnToDrive();
    keys.add(event.code);
    requestDraw();
  }
  function onKeyUp(event) {
    if ((event.code === 'Space' || event.code === 'Enter') && forward.keyHeld) {
      forward.releaseKey();
      if (!forward.held) driveButton?.classList.remove('held');
      requestDraw();
      return;
    }
    if (!DRIVE_KEY_SET.has(event.code)) return;
    keys.delete(event.code);
    requestDraw();
  }

  function onPointerDown(event) {
    if(districtDrive)return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    returnToDrive(); // 画面への入力は即座に運転へ戻る（動かさず離せば停止のまま）
    stick = {id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0};
    try {canvas.setPointerCapture(event.pointerId);} catch {}
    requestDraw();
  }
  function onPointerMove(event) {
    if (!stick || event.pointerId !== stick.id) return;
    stick.dx = event.clientX - stick.x;
    stick.dy = event.clientY - stick.y;
    requestDraw();
  }
  function onPointerEnd(event) {
    if (!stick || event.pointerId !== stick.id) return;
    stick = null;
    requestDraw();
  }

  function onButtonClick(event) {
    event.preventDefault();
    if (!canLook(drive)) return;
    if (!look.on) releaseForward();
    look = toggleLook(look, drive, {reduced});
    requestDraw();
  }

  // ボタン外・画面外・capture 失敗などで取りこぼした pointerup / pointercancel / lostpointercapture を拾い、
  // 同じ押下IDなら前進の押しっぱなしとドラッグを解除する（押下を持ち越さない）。
  function onWindowPointerEnd(event) {
    let changed = false;
    if (forward.releasePointer(event.pointerId)) {
      if (!forward.held) driveButton?.classList.remove('held');
      changed = true;
    }
    if (stick && event.pointerId === stick.id) {
      stick = null;
      changed = true;
    }
    if (changed) requestDraw();
  }
  // 画面（viewport）の外へ出たポインタは、そのまま押しっぱなしにしない。
  function onWindowPointerMove(event) {
    if (!meteorPointerOutside(event.clientX, event.clientY, globalThis.innerWidth, globalThis.innerHeight)) return;
    onWindowPointerEnd(event);
  }
  // ポインタがページそのものから外へ出た場合（指・カーソルが画面外）も解除する。
  function onPagePointerLeave(event) { onWindowPointerEnd(event); }
  // 地図（ミナトへ戻る）や空のメニューへ移るときは、長押し・キー・ドラッグを残さない。
  function onNavActivate() {
    clearHeldInput();
    requestDraw();
  }

  function onVisibility() {
    if (globalThis.document?.hidden) {
      clearHeldInput();
    } else {
      // 再表示でも、非表示前の押下・キー・ドラッグを持ち越さない。
      clearHeldInput();
      last = null;
      requestDraw();
    }
  }
  function onPageHide() { clearHeldInput(); }
  function onPageShow() {
    // bfcache 復帰などの再表示でも押下を持ち越さず、必ず描き直す。
    clearHeldInput();
    last = null;
    requestDraw();
  }
  function onBlur() {
    // フォーカスが外れたら押しっぱなしを持ち越さない（見上げ中でも運転を再開しない）。
    clearHeldInput();
  }
  function onResize() { requestDraw(); }
  function onContextLost(event) { event.preventDefault(); clearHeldInput(); }
  function onContextRestored() { clearHeldInput(); last = null; requestDraw(); }
  const onContextMenu = event => event.preventDefault();

  let districtDrive=null;
  const fieldView=installFieldView(canvas,{
    request:requestDraw,onChange:()=>{clearHeldInput();look=createLookState();requestDraw();}
  });
  globalThis.addEventListener('resize', onResize);
  districtDrive=installDistrictDrive(canvas,{blocked:()=>fieldView.blocked,change:requestDraw});
  globalThis.addEventListener('keydown', onKeyDown);
  globalThis.addEventListener('keyup', onKeyUp);
  globalThis.addEventListener('blur', onBlur);
  globalThis.addEventListener('pagehide', onPageHide);
  globalThis.addEventListener('pageshow', onPageShow);
  globalThis.addEventListener('pointerup', onWindowPointerEnd);
  globalThis.addEventListener('pointercancel', onWindowPointerEnd);
  globalThis.addEventListener('lostpointercapture', onWindowPointerEnd);
  globalThis.addEventListener('pointermove', onWindowPointerMove);
  document.addEventListener('visibilitychange', onVisibility);
  document.documentElement?.addEventListener('pointerleave', onPagePointerLeave, true);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('lostpointercapture', onPointerEnd);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  button?.addEventListener('click', onButtonClick);
  button?.addEventListener('contextmenu', onContextMenu);
  driveButton?.addEventListener('pointerdown', onDrivePointerDown);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    driveButton?.addEventListener(type, onDrivePointerEnd);
  }
  driveButton?.addEventListener('click', onDriveClick);
  driveButton?.addEventListener('contextmenu', onContextMenu);
  skyNav?.addEventListener('pointerdown', onNavActivate);
  skyNav?.addEventListener('click', onNavActivate);
  returnLink?.addEventListener('pointerdown', onNavActivate);
  returnLink?.addEventListener('click', onNavActivate);

  resizeIfNeeded();
  // 最初の1枚だけ描く。停止・無入力ならこれ以上フレームを予約しない（夜は nightPaint 到着待ちの間だけ）。
  requestDraw();

  const api = {
    plan, scene, camera, renderer, materials, mirror: built.mirror, sky: built.sky, newSky: built.newSky,
    dressing: built.dressing, stage: built.stage, night: built.night, car: carArt,
    draw: () => { dirty = true; pump.request(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      districtDrive?.dispose();fieldView.dispose();
      pump.dispose();
      globalThis.removeEventListener('resize', onResize);
      globalThis.removeEventListener('keydown', onKeyDown);
      globalThis.removeEventListener('keyup', onKeyUp);
      globalThis.removeEventListener('blur', onBlur);
      globalThis.removeEventListener('pagehide', onPageHide);
      globalThis.removeEventListener('pageshow', onPageShow);
      globalThis.removeEventListener('pointerup', onWindowPointerEnd);
      globalThis.removeEventListener('pointercancel', onWindowPointerEnd);
      globalThis.removeEventListener('lostpointercapture', onWindowPointerEnd);
      globalThis.removeEventListener('pointermove', onWindowPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
      document.documentElement?.removeEventListener('pointerleave', onPagePointerLeave, true);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('lostpointercapture', onPointerEnd);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      button?.removeEventListener('click', onButtonClick);
      button?.removeEventListener('contextmenu', onContextMenu);
      driveButton?.removeEventListener('pointerdown', onDrivePointerDown);
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        driveButton?.removeEventListener(type, onDrivePointerEnd);
      }
      driveButton?.removeEventListener('click', onDriveClick);
      driveButton?.removeEventListener('contextmenu', onContextMenu);
      skyNav?.removeEventListener('pointerdown', onNavActivate);
      skyNav?.removeEventListener('click', onNavActivate);
      returnLink?.removeEventListener('pointerdown', onNavActivate);
      returnLink?.removeEventListener('click', onNavActivate);
      if (motion) {
        if (typeof motion.removeEventListener === 'function') motion.removeEventListener('change', onMotionChange);
        else if (typeof motion.removeListener === 'function') motion.removeListener(onMotionChange);
      }
      wideWorld?.dispose();
      carArt.dispose();
      renderer.dispose();
    },
    get frames() { return frames; },
    get drive() { return {...drive}; },
    get look() { return {...look}; },
    get meteor() { return {...meteor}; },
    get reduced() { return reduced; },
    get live() { return live; },
    get pending() { return pump.pending; },
    get stopped() { return canLook(drive); },
    get forwardHeld() { return forward.held; },
    get hintUsed() { return hintUsed; },
    get wide() { return wideWorld; },
    get vehicle() { return {...driveVehicle}; },
    get biome() { return wide ? SALT_WIDE_BIOME : null; },
    get horizon() { return horizon; },
    get horizonGate() { return horizonGate; },
    snapshot() {
      return {
        frames, pending: pump.pending, stopped: canLook(drive), reduced, live, time: meteor.time,
        nightVariant: plan.nightVariant, kind: plan.kind, paintReady, drive: {...drive}, look: {...look}, plan,
        forwardHeld: forward.held, hintUsed, vehicle: {...driveVehicle},
        biome: wide ? SALT_WIDE_BIOME : null,
        wide: wideWorld ? wideWorld.stats() : null,
        horizon: {meta: SALT_HORIZON, gate: horizonGate, applied: horizon ? {...horizon} : null},
        draw: {calls: renderer.info.render.calls, triangles: renderer.info.render.triangles},
      };
    },
  };
  if (options.expose !== false) globalThis.__saltMeteorLookout = api;
  return api;
}
