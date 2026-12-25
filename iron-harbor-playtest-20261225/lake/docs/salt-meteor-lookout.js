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
  stepMeteorLookout, meteorWatchBusy, meteorPaintPending,
  createDriveState, createLookState, canLook, lookoutCameraPose, lookoutInputFromKeys,
  lookoutInputFromStick, stepLook, toggleLook, cancelLook, createFramePump,
} from './salt-meteor-lookout-core.js';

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

const DRIVE_KEY_SET = new Set(SALT_LOOKOUT_DRIVE_KEYS);
const LOOK_KEYS = new Set(['Space', 'KeyL']);

export function startSaltMeteorLookout(canvas, options = {}) {
  if (!canvas) throw new Error('表示先の canvas が必要です');
  const button = options.button ?? document.querySelector('#salt-meteor-eye');
  const note = options.note ?? document.querySelector('#salt-meteor-note');
  const search = globalThis.location?.search ?? '';
  const plan = saltMeteorLookoutPlan(search, options);

  const renderer = new T.WebGLRenderer({
    canvas, antialias: SALT_OPEN_PANORAMA.render.antialias, powerPreference: 'high-performance', alpha: false,
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(SALT_LOOKOUT.look.fov, 16 / 9, 0.2, SALT_OPEN_PANORAMA.render.far);
  const materials = makeMaterials(scene);
  const updateEarth = earth(scene, materials.land);
  const built = buildSaltMeteorLookoutScene(scene, materials, plan);
  const carArt = createSaltLookoutCar();
  scene.add(carArt.car);
  // 既存の初号車アートが持つ昼夜の値（uDay）を、夜は 0・昼は 1 に合わせるだけ。絵は変えない。
  carArt.env.uDay.value = plan.kind === 'night' ? 0 : 1;

  const field = plan.kind === 'night' ? saltMeteorFieldState(plan.seconds) : saltOpenTimeFieldState(plan.lookout.phase);
  const shaderState = {...field, time: plan.kind === 'night' ? plan.seconds : 0, thermal: false, crushedRails: new Set(), crushedProps: new Set()};
  const carState = {time: 0, distance: 0, speed: 0, steering: 0, light: 1, armor: 'bare', chassis: 'cart', front: '', alert: false, thermal: false};

  let drive = createDriveState({...SALT_LOOKOUT.start, groundY: SALT_LOOKOUT_GROUND});
  let look = createLookState();
  let meteor = {time: plan.kind === 'night' ? plan.seconds : 0};
  const keys = new Set();
  let stick = null, reduced = false, disposed = false;
  let live = false;
  let frames = 0, last = null, dirty = true, sizeKey = '';
  let buttonHidden = true;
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
    }
    return true;
  }

  // ---- 既存アートと状態の同期（.126 と同じ）--------------------------------------------------
  function syncCar() {
    const {x, z, y, heading, speed, odometer} = drive;
    const fx = Math.sin(heading), fz = -Math.cos(heading);
    carArt.car.position.set(x, y, z);
    const roll = Math.atan2(heightAt(x - fz * 1.22, z + fx * 1.22) - heightAt(x + fz * 1.22, z - fx * 1.22), 2.44);
    const pitch = Math.atan2(heightAt(x + fx * 1.7, z + fz * 1.7) - heightAt(x - fx * 1.7, z - fz * 1.7), 3.4);
    carArt.car.rotation.set(pitch, -heading, roll, 'YXZ');
    carState.distance = odometer;
    carState.speed = speed;
    carState.steering = drive.steer;
    carArt.update(carState);
  }

  function currentInput() {
    const fromKeys = lookoutInputFromKeys(keys);
    if (!stick) return fromKeys;
    const fromStick = lookoutInputFromStick(stick.dx, stick.dy);
    return {
      throttle: fromStick.throttle !== 0 ? fromStick.throttle : fromKeys.throttle,
      steer: fromStick.steer !== 0 ? fromStick.steer : fromKeys.steer,
    };
  }

  function draw() {
    const pose = lookoutCameraPose(drive, look.progress, camera.aspect);
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camTarget.set(pose.target[0], pose.target[1], pose.target[2]);
    camera.lookAt(camTarget);
    camera.updateMatrixWorld();
    syncCar();
    shaderState.x = drive.x;
    shaderState.z = drive.z;
    shaderState.heading = drive.heading;
    shaderState.speed = drive.speed;
    shaderState.steering = drive.steer;
    if (plan.kind === 'night') shaderState.time = meteor.time;
    materials.update(shaderState, camera);
    updateEarth(camera);
    renderer.render(scene, camera);
    frames++;
    const showButton = canLook(drive);
    if (button && buttonHidden === showButton) {
      buttonHidden = !showButton;
      button.hidden = buttonHidden;
    }
    if (button) button.setAttribute('aria-pressed', look.on ? 'true' : 'false');
    options.onRender?.({
      frames, drive: {...drive}, look: {...look}, meteor: {...meteor}, stopped: showButton, reduced, live, time: meteor.time,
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
    const result = stepMeteorLookout({drive, look, meteor}, input, dt, {reduced, groundY: SALT_LOOKOUT_GROUND, live});
    drive = result.drive;
    look = result.look;
    meteor = result.meteor;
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

  function onKeyDown(event) {
    if (event.repeat) return;
    // ボタンにフォーカスがあるときの Space / Enter はブラウザ標準の click に任せる。
    if (button && event.target === button && (event.code === 'Space' || event.code === 'Enter')) return;
    if (LOOK_KEYS.has(event.code)) {
      if (!canLook(drive)) return; // 走行中は見上げない
      event.preventDefault();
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
    if (!DRIVE_KEY_SET.has(event.code)) return;
    keys.delete(event.code);
    requestDraw();
  }

  function onPointerDown(event) {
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
    look = toggleLook(look, drive, {reduced});
    requestDraw();
  }

  function onVisibility() {
    if (globalThis.document?.hidden) {
      keys.clear();
      stick = null;
    } else {
      last = null;
      requestDraw();
    }
  }
  function onResize() { requestDraw(); }
  function onContextLost(event) { event.preventDefault(); }
  function onContextRestored() { last = null; requestDraw(); }
  const onContextMenu = event => event.preventDefault();

  globalThis.addEventListener('resize', onResize);
  globalThis.addEventListener('keydown', onKeyDown);
  globalThis.addEventListener('keyup', onKeyUp);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('lostpointercapture', onPointerEnd);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  button?.addEventListener('click', onButtonClick);
  button?.addEventListener('contextmenu', onContextMenu);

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
      pump.dispose();
      globalThis.removeEventListener('resize', onResize);
      globalThis.removeEventListener('keydown', onKeyDown);
      globalThis.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('lostpointercapture', onPointerEnd);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      button?.removeEventListener('click', onButtonClick);
      button?.removeEventListener('contextmenu', onContextMenu);
      if (motion) {
        if (typeof motion.removeEventListener === 'function') motion.removeEventListener('change', onMotionChange);
        else if (typeof motion.removeListener === 'function') motion.removeListener(onMotionChange);
      }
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
    snapshot() {
      return {
        frames, pending: pump.pending, stopped: canLook(drive), reduced, live, time: meteor.time,
        nightVariant: plan.nightVariant, kind: plan.kind, paintReady, drive: {...drive}, look: {...look}, plan,
      };
    },
  };
  if (options.expose !== false) globalThis.__saltMeteorLookout = api;
  return api;
}
