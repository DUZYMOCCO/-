// 非公開・独立試作「塩原・停まって空を見上げる」。
// 既存 docs/salt-open-panorama.js の鏡面・複数空・前景・朝夕の見本をそのまま呼び出し、
// 既存 05_art の初号車「鴎」を既存の浅水帯の上で走らせる。既存本編・既存の運転・
// セーブ・音・公開データには接続しない。新規の美術素材は追加せず、既存の絵だけを使う。
//
// - 車は既存の heightAt と同じ地面に載せ、水鏡メッシュの持ち上げ分（mirror.lift）を
//   共有する。水鏡のシェーダーはカメラ位置と世界座標から反射するので、車やカメラが
//   動いても既存の鏡面と空の対応はそのまま（鏡面の材質・uniform は書き換えない）。
// - 停止中だけ、右下の小さい絵のボタン（または Space / L）で空を見上げる。
//   走行入力・Escape・ボタンの再操作・画面タッチで即座に運転へ戻る。自動発車も
//   目的地の変更も持たない。
// - 描画は要求時だけ。停止して見上げも落ち着いたら rAF を予約しない。
import * as T from '../03_field/vendor/three.module.min.js';
import {heightAt} from '../03_field/world.js';
import {makeMaterials} from '../03_field/material.js';
import {earth} from '../03_field/geometry.js';
import {
  SALT_OPEN_PANORAMA, saltOpenTimeVariant, saltTwilightArtVariant,
  saltOpenSkyVariant, saltOpenNewSkyVariant, saltOpenTimeFieldState,
  openDuskSaltStage, createSaltOpenMirror, createSaltOpenTwilightSky,
  createSaltOpenNewSky, buildSaltOpenDressing,
} from './salt-open-panorama.js';
import {forge, noiseAtlas, surface} from '../05_art/foundry.js';
import {buildCart} from '../05_art/cart.js';
import {
  SALT_LOOKOUT, SALT_LOOKOUT_DRIVE_KEYS, createDriveState, createLookState,
  canLook, lookoutInputFromKeys, lookoutInputFromStick, lookoutLayout,
  lookoutCameraPose, stepLookout, stepLook, toggleLook, cancelLook, createFramePump,
} from './salt-lookout-core.js';

// 車の接地高さ。既存の地形高 + 水鏡メッシュと同じ持ち上げ分。世界の高さは読むだけ。
export {SALT_LOOKOUT, SALT_LOOKOUT_DRIVE_KEYS};
export const SALT_LOOKOUT_GROUND = (x, z) => heightAt(x, z) + SALT_OPEN_PANORAMA.mirror.lift;

// 既存 salt-open-panorama の入口と同じ条件で、朝・夕・四つの空・絵の A/B を決める。
// 昼の既定（?なし）と ?sky=... は既存の固定姿勢・時刻・画角・鏡面をそのまま使う。
export function saltLookoutVariant(search = '', overrides = {}) {
  const requested = overrides.sun ?? saltOpenTimeVariant(search);
  const phase = requested === 'dawn' || requested === 'dusk' ? requested : 'day';
  const requestedPaint = overrides.paint ?? saltTwilightArtVariant(search);
  const art = phase === 'day' ? 'day' : requestedPaint === 'a' ? 'a' : 'b';
  const requestedSky = overrides.sky ?? saltOpenSkyVariant(search);
  const skyKind = phase === 'day' ? saltOpenNewSkyVariant(requestedSky) : 'none';
  const skyPaint = skyKind === 'melon' && requestedPaint === 'a' ? 'a' : 'b';
  const mirrorKind = skyKind !== 'none' ? skyKind : (art === 'a' ? 'a' : 'b');
  const twilightSky = phase !== 'day' && art === 'b';
  const newSky = phase === 'day' && skyKind !== 'none' ? skyKind : null;
  const duskStage = phase === 'dusk' && art === 'b';
  return Object.freeze({
    phase, art, requestedPaint, skyKind, skyPaint, mirrorKind,
    twilightSky, newSky, duskStage,
  });
}

// 既存の鏡面・空・前景を、既存の呼び出し順のままこの試遊シーンへ取り付ける。
// WebGL は使わないので Node でも同じ関数を呼んで取り付け先と材質を検査できる。
export function buildSaltLookoutScene(scene, materials, variant) {
  const plan = variant ?? saltLookoutVariant(globalThis.location?.search ?? '');
  const stage = plan.duskStage ? openDuskSaltStage(scene) : null;
  const mirror = createSaltOpenMirror(scene, materials, plan.mirrorKind, plan.skyPaint);
  const sky = plan.twilightSky ? createSaltOpenTwilightSky(scene, materials) : null;
  const newSky = plan.newSky ? createSaltOpenNewSky(scene, materials, plan.newSky, plan.skyPaint) : null;
  const dressing = buildSaltOpenDressing(scene, materials.paint);
  return {plan, stage, mirror, sky, newSky, dressing};
}

// 既存 05_art の初号車「鴎」。新しい車体は作らず、既存の形・塗り・接地影をそのまま使う。
export function createSaltLookoutCar() {
  const kit = forge(T);
  const env = {uNoise: {value: noiseAtlas(T)}, uDay: {value: 1}, uThermal: {value: 0}};
  const built = buildCart(kit, surface(T, env, 0.27, 0.59), {passenger: false});
  kit.clear();
  const car = built.car;
  function dispose() {
    const geo = new Set(), mat = new Set();
    car.traverse(o => {if (o.geometry) geo.add(o.geometry); if (o.material) mat.add(o.material);});
    for (const g of geo) g.dispose();
    for (const m of mat) m.dispose();
    env.uNoise.value.dispose();
  }
  return {car, update: built.update, env, dispose};
}

const DRIVE_KEY_SET = new Set(SALT_LOOKOUT_DRIVE_KEYS);
const LOOK_KEYS = new Set(['Space', 'KeyL']);

export function startSaltLookout(canvas, options = {}) {
  if (!canvas) throw new Error('表示先の canvas が必要です');
  const button = options.button ?? document.querySelector('#salt-look-eye');
  const note = options.note ?? document.querySelector('#salt-look-note');
  const search = globalThis.location?.search ?? '';
  const plan = saltLookoutVariant(search, options);

  const renderer = new T.WebGLRenderer({
    canvas, antialias: SALT_OPEN_PANORAMA.render.antialias, powerPreference: 'high-performance', alpha: false,
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(SALT_LOOKOUT.look.fov, 16 / 9, 0.2, SALT_OPEN_PANORAMA.render.far);
  const materials = makeMaterials(scene);
  const updateEarth = earth(scene, materials.land);
  const built = buildSaltLookoutScene(scene, materials, plan);
  const carArt = createSaltLookoutCar();
  scene.add(carArt.car);

  const shaderState = {
    ...saltOpenTimeFieldState(plan.phase),
    time: 0, fixedHour: saltOpenTimeFieldState(plan.phase).hour, thermal: false,
    crushedRails: new Set(), crushedProps: new Set(),
  };
  const carState = {time: 0, distance: 0, speed: 0, steering: 0, light: 1, armor: 'bare', chassis: 'cart', front: '', alert: false, thermal: false};

  let drive = createDriveState({...SALT_LOOKOUT.start, groundY: SALT_LOOKOUT_GROUND});
  let look = createLookState();
  const keys = new Set();
  let stick = null, reduced = false, disposed = false;
  let frames = 0, last = null, dirty = true, sizeKey = '';
  let buttonHidden = true;
  const camTarget = new T.Vector3();

  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  reduced = !!motion?.matches;
  const onMotionChange = event => {
    reduced = !!event.matches;
    look = stepLook(look, drive, 0, {reduced, cancel: !canLook(drive)});
    dirty = true;
    pump.request();
  };
  if (motion) {
    if (typeof motion.addEventListener === 'function') motion.addEventListener('change', onMotionChange);
    else if (typeof motion.addListener === 'function') motion.addListener(onMotionChange);
  }

  // ---- 画面サイズ・小ボタン配置 -------------------------------------------------
  function measure() {
    const w = Math.max(1, canvas.clientWidth || globalThis.innerWidth || 1);
    const h = Math.max(1, canvas.clientHeight || globalThis.innerHeight || 1);
    const dpr = Math.min(globalThis.devicePixelRatio || 1, SALT_LOOKOUT.render.pixelRatioCap,
      Math.sqrt(SALT_LOOKOUT.render.maxPixels / (w * h)));
    return {w, h, dpr, layout: lookoutLayout(w, h)};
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
      root.style.setProperty('--look-size', `${layout.button.size}px`);
      root.style.setProperty('--look-margin', `${layout.margin}px`);
    }
    return true;
  }

  // ---- 既存アートと状態の同期 ---------------------------------------------------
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
    options.onRender?.({frames, drive: {...drive}, look: {...look}, stopped: showButton, reduced});
  }

  // ---- 1フレーム。必要な間だけ true を返し、落ち着いたら予約を止める ----------------
  function onFrame(now) {
    if (disposed) return false;
    const stamp = Number.isFinite(now) ? now : (globalThis.performance?.now?.() ?? 0);
    const dt = last === null ? 0 : Math.min(SALT_LOOKOUT.maxStep, Math.max(0, (stamp - last) / 1000));
    last = stamp;
    const resized = resizeIfNeeded();
    const input = currentInput();
    const result = stepLookout({drive, look}, input, dt, {reduced, groundY: SALT_LOOKOUT_GROUND});
    drive = result.drive;
    look = result.look;
    if (dirty || resized || result.driveChanged || result.lookChanged) {
      dirty = false;
      draw();
    }
    return result.busy;
  }

  const pump = createFramePump({
    requestFrame: fn => requestAnimationFrame(fn),
    cancelFrame: fn => cancelAnimationFrame(fn),
    onFrame,
  });

  function requestDraw() { dirty = true; pump.request(); }

  // ---- 入力 ---------------------------------------------------------------------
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
  // 最初の1枚だけ描く。停止・無入力ならこれ以上フレームを予約しない。
  requestDraw();

  const api = {
    plan, scene, camera, renderer, materials, mirror: built.mirror, sky: built.sky, newSky: built.newSky,
    dressing: built.dressing, stage: built.stage, car: carArt,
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
    get reduced() { return reduced; },
    get pending() { return pump.pending; },
    get stopped() { return canLook(drive); },
    snapshot() {
      return {
        frames, pending: pump.pending, stopped: canLook(drive), reduced,
        drive: {...drive}, look: {...look}, plan,
      };
    },
  };
  if (options.expose !== false) globalThis.__saltLookout = api;
  return api;
}
