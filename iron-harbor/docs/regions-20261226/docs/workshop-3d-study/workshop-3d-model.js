// 工房・立体ライティング試作の純粋モデル。
// ここには DOM・時計・乱数・保存・通信・外部依存を置かない。
// Node テストが画面と同じ数値（カメラ・灯り・A/B の軸・配置）を検証する。

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

// 単一カメラ・固定車体。灯り B は「片側の暖かい吊り灯＋入口側の冷たい縁光」、
// 灯り A は比較用の均一寄りの中立キー（露出は同じ、環境光は A の方が強い）。
export const STAGE = deepFreeze({
  referenceWidths: Object.freeze([568, 844]),
  pictureAspect: 1.6,
  pad: 8,
  maxWidth: 844,
  controlsHeight: 52,
  controlsGap: 8,
  buttonSize: 44,
  pixelRatioCap: 2,
  exposure: 1,
  camera: {
    fov: 35,
    aspect: 1.6,
    near: 0.1,
    far: 80,
    position: [8.2, 2.62, -4.8],
    target: [-0.1, 1.3, 0.3],
    up: [0, 1, 0],
  },
  vehicle: {
    position: [0, 0, 0.1],
    rotationY: 0,
    chassis: 'cart',
    passenger: false,
    dayUniform: 0.18,
  },
  reflection: { width: 512, height: 320 },
  edge: { warmGain: 1.35, coolGain: 1.2, keyGain: 0.55 },
  hall: {
    floor: { minX: -7.6, maxX: 7.2, minZ: -9.2, maxZ: 10.6 },
    wall: { leftX: -6.6, backZ: 9.2, ceilingY: 4.8 },
    door: { x0: -4.9, x1: -2.3, height: 3.3, glowZ: 9.55 },
    lamp: {
      x: -3.4,
      z: 0.7,
      shadeBottomY: 3.94,
      shadeTopY: 4.36,
      bulbY: 3.9,
      shadeTopR: 0.12,
      shadeBottomR: 0.5,
      shadeH: 0.42,
      ceilingMountY: 4.78,
      chainR: 0.02,
    },
    warm: {
      color: 0xffb168,
      intensity: 150,
      distance: 15,
      angle: 1.08,
      penumbra: 0.55,
      decay: 2,
      position: [-3.36, 3.9, 0.7],
      target: [-0.1, 1.05, 0.2],
    },
    cool: {
      color: 0x8dbbe4,
      intensity: 1.55,
      position: [-3.2, 3.0, 10.4],
      target: [0.3, 1.2, 0.1],
    },
    wheels: { x: 1.29, z: Object.freeze([-1.68, 0, 1.66]), radius: 0.578 },
  },
  lights: {
    A: {
      hemisphere: { sky: 0x9aa6ab, ground: 0x4b443c, intensity: 0.62 },
      key: {
        color: 0xdfe6e8,
        intensity: 1.05,
        position: [2.8, 6.2, 2.4],
        target: [0, 1.1, 0.2],
      },
      warmOn: false,
      coolOn: false,
      wet: 0,
      contact: 0,
      bulbEmissive: 0.02,
    },
    B: {
      hemisphere: { sky: 0x24323d, ground: 0x231a13, intensity: 0.38 },
      key: null,
      warmOn: true,
      coolOn: true,
      wet: 1,
      contact: 1,
      bulbEmissive: 6.5,
    },
    // 任意の暖色案 C（既定にはしない）。B の同じ灯り・同じ素材・同じ露出のまま、
    // 床へ届く暖色、車体と背景の分離、装甲の縁の分離だけを小幅に強める。
    // 光源・材質・発光量は増やさず、白飛びを避けるため bulbEmissive は B と同値。
    C: {
      hemisphere: { sky: 0x2e3d48, ground: 0x3a2a1d, intensity: 0.46 },
      key: null,
      warmOn: true,
      coolOn: true,
      warm: { intensity: 190, angle: 1.2 },
      cool: { intensity: 1.95 },
      edge: { warmGain: 1.5, coolGain: 1.45 },
      wet: 1,
      contact: 1,
      bulbEmissive: 6.5,
    },
  },
  armor: { A: 'bare', B: 'shell' },
  defaults: { lights: 'B', armor: 'B' },
});

// A/B は 2 本の独立した軸。灯り差と装甲差を混ぜない。
// 灯りだけは比較用に A/B へ任意の暖色案 C を加える（既定は B のまま）。
export const AXES = Object.freeze(['lights', 'armor']);
export const AXIS_VALUES = Object.freeze({
  lights: Object.freeze(['A', 'B', 'C']),
  armor: Object.freeze(['A', 'B']),
});

const CAMERA_KEY = JSON.stringify(STAGE.camera);
const VEHICLE_KEY = JSON.stringify(STAGE.vehicle);

function validAxisValue(axis, value) {
  return AXES.includes(axis) && AXIS_VALUES[axis].includes(value);
}

export function createState(overrides = {}) {
  const next = {
    lights: validAxisValue('lights', overrides.lights) ? overrides.lights : STAGE.defaults.lights,
    armor: validAxisValue('armor', overrides.armor) ? overrides.armor : STAGE.defaults.armor,
  };
  return Object.freeze(next);
}

// 同値・不正値は同じオブジェクトを返す（再描画を起こさないための前提）。
export function setAxis(state, axis, value) {
  const base = state && AXIS_VALUES.lights.includes(state.lights) && AXIS_VALUES.armor.includes(state.armor)
    ? state : createState();
  if (!validAxisValue(axis, value) || base[axis] === value) return base;
  return createState({ lights: base.lights, armor: base.armor, [axis]: value });
}

export function toggleAxis(state, axis) {
  if (!AXES.includes(axis)) return state && AXIS_VALUES.lights.includes(state.lights) && AXIS_VALUES.armor.includes(state.armor) ? state : createState();
  const base = state && AXIS_VALUES.lights.includes(state.lights) && AXIS_VALUES.armor.includes(state.armor) ? state : createState();
  return setAxis(base, axis, base[axis] === 'A' ? 'B' : 'A');
}

// 状態から「見え方」を解く。カメラと車体の姿勢は状態に関係なく常に同じキーを返す。
export function resolveLook(state) {
  const s = state && AXIS_VALUES.lights.includes(state.lights) && AXIS_VALUES.armor.includes(state.armor)
    ? state : createState();
  const light = STAGE.lights[s.lights];
  const warm = light.warmOn
    ? (light.warm ? Object.freeze({ ...STAGE.hall.warm, ...light.warm }) : STAGE.hall.warm)
    : null;
  const cool = light.coolOn
    ? (light.cool ? Object.freeze({ ...STAGE.hall.cool, ...light.cool }) : STAGE.hall.cool)
    : null;
  const edgeWarmGain = light.edge ? light.edge.warmGain : STAGE.edge.warmGain;
  const edgeCoolGain = light.edge ? light.edge.coolGain : STAGE.edge.coolGain;
  return Object.freeze({
    signature: `lights=${s.lights}|armor=${s.armor}`,
    lights: s.lights,
    armor: s.armor,
    cameraKey: CAMERA_KEY,
    vehicleKey: VEHICLE_KEY,
    hemisphere: light.hemisphere,
    key: light.key,
    warmOn: light.warmOn,
    coolOn: light.coolOn,
    warm,
    cool,
    edgeWarmGain,
    edgeCoolGain,
    wet: light.wet,
    contact: light.contact,
    bulbEmissive: light.bulbEmissive,
    armorMesh: STAGE.armor[s.armor],
    armorEdge: STAGE.armor[s.armor] === 'shell' ? 1 : 0,
    reflection: light.wet > 0 && light.warmOn,
  });
}

export function lookSignature(state) {
  return resolveLook(state).signature;
}

// 絵を常に画面の左右中央に置く。幅 568 / 844 でも、縦長でも同じ規則。
// 高さが足りないときだけ絵を縮め（アスペクト維持）、操作列を下に残す。
export function computeStageLayout(width, height) {
  const W = Math.max(0, Number(width) || 0);
  const H = Math.max(0, Number(height) || 0);
  const pad = STAGE.pad;
  const gap = STAGE.controlsGap;
  const controlsH = STAGE.controlsHeight;
  const innerW = Math.max(0, W - pad * 2);
  const availH = Math.max(0, H - pad * 2 - controlsH - gap);
  const wByWidth = Math.min(innerW, STAGE.maxWidth);
  const wByHeight = availH * STAGE.pictureAspect;
  const heightLimited = wByHeight < wByWidth;
  const pictureW = Math.max(0, Math.min(wByWidth, wByHeight));
  const pictureH = pictureW / STAGE.pictureAspect;
  const x = (W - pictureW) / 2;
  const picture = Object.freeze({
    x,
    y: pad,
    width: pictureW,
    height: pictureH,
    centerX: x + pictureW / 2,
    centerY: pad + pictureH / 2,
  });
  const controls = Object.freeze({
    x,
    y: pad + pictureH + gap,
    width: pictureW,
    height: controlsH,
  });
  const bottom = controls.y + controlsH + pad;
  return Object.freeze({
    width: W,
    height: H,
    pad,
    gap,
    aspect: STAGE.pictureAspect,
    picture,
    controls,
    bottom,
    heightLimited,
    centered: Math.abs(picture.centerX - W / 2) <= 1e-9 &&
      Math.abs(controls.x + controls.width / 2 - W / 2) <= 1e-9,
    fitted: pictureW <= wByWidth + 1e-9 && pictureW <= wByHeight + 1e-9 &&
      bottom <= H + 1e-9 && pictureW >= 0,
    scrollNeeded: bottom > H + 1e-9,
  });
}

// 停止時は 1 フレームも予約しない需要描画（オンデマンド）の合流器。
// requestFrame / cancelFrame は呼び出し側が注入する（タイマーやループを持たない）。
export function createRenderScheduler({ requestFrame, cancelFrame, draw, isHidden = () => false } = {}) {
  if (typeof requestFrame !== 'function' || typeof draw !== 'function') {
    throw new TypeError('requestFrame と draw が必要です');
  }
  const cancel = typeof cancelFrame === 'function' ? cancelFrame : () => {};
  let pending = null;
  let dirty = false;
  let disposed = false;
  let requested = 0;
  let cancelled = 0;
  let frames = 0;

  function schedule() {
    if (disposed) return false;
    dirty = true;
    if (pending) return false;
    const token = { id: null, done: false };
    pending = token;
    requested += 1;
    const id = requestFrame(() => {
      if (disposed || pending !== token) return;
      pending = null;
      token.done = true;
      if (!dirty || isHidden()) return; // 非表示中は dirty を残し、再表示で wake() が拾う
      dirty = false;
      frames += 1;
      draw();
    });
    token.id = id;
    if (id === null || id === undefined) {
      // 予約できなかった場合は dirty を残す（次のきっかけで再予約）。
      if (pending === token) pending = null;
      requested -= 1;
      return false;
    }
    return true;
  }

  function wake() {
    if (disposed || !dirty || pending || isHidden()) return false;
    return schedule();
  }

  function flush() {
    if (pending) {
      cancel(pending.id);
      cancelled += 1;
      pending = null;
    }
    if (disposed || !dirty || isHidden()) return false;
    dirty = false;
    frames += 1;
    draw();
    return true;
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    dirty = false;
    if (pending) {
      cancel(pending.id);
      cancelled += 1;
      pending = null;
    }
    return true;
  }

  return Object.freeze({
    schedule,
    wake,
    flush,
    dispose,
    isPending: () => pending !== null,
    isDirty: () => dirty,
    stats: () => Object.freeze({ requested, cancelled, frames, pending: pending !== null, dirty, disposed }),
  });
}
