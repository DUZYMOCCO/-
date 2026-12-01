// 近接コンボ：武器種ごとの多段スイングと、その姿勢カーブ。
// Three.js 非依存。回転角（ラジアン）と前進量だけを返し、適用は呼び出し側が行う。
//
// 姿勢の軸の約束（ゲーム側の腕／胴グループにそのまま入れる想定）:
//   rx = 前後の振り（+で前方へ倒す）
//   ry = 左右のひねり（+で左へ）
//   rz = 左右の傾き（+で右へ傾ける）
// lunge は踏み込み量（m）。負は体重を後ろへ預ける予備動作。

const EPS = 1e-9;

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function round5(value) {
  const rounded = Math.round(value * 1e5) / 1e5;
  return Object.is(rounded, -0) ? 0 : rounded;
}

// キーフレーム列を区間ごとのイージングで結ぶ。
// 並びは「中立 → 予備動作 → 打撃 → フォロースルー → 中立」を想定し、
// 予備動作はゆっくり溜め、打撃区間だけ加速、直後の区間で減速させる。
function buildTrack(frames) {
  const points = [];
  for (const frame of Array.isArray(frames) ? frames : []) {
    if (!Array.isArray(frame) || frame.length < 2) continue;
    const t = Number(frame[0]);
    const value = Number(frame[1]);
    if (!Number.isFinite(t) || !Number.isFinite(value)) continue;
    points.push([clamp01(t), value]);
  }
  points.sort((a, b) => a[0] - b[0]);

  const merged = [];
  for (const point of points) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(last[0] - point[0]) < EPS) merged[merged.length - 1] = point;
    else merged.push(point);
  }
  if (!merged.length) merged.push([0, 0], [1, 0]);
  if (merged[0][0] > EPS) merged.unshift([0, merged[0][1]]);
  const tail = merged[merged.length - 1];
  if (tail[0] < 1 - EPS) merged.push([1, tail[1]]);

  const count = merged.length;
  if (count === 1) {
    const only = merged[0][1];
    return () => only;
  }

  return (t) => {
    const u = clamp01(t);
    let index = 0;
    while (index < count - 2 && u > merged[index + 1][0]) index++;

    const t0 = merged[index][0];
    const t1 = merged[index + 1][0];
    const span = t1 - t0;
    if (span <= EPS) return merged[index][1];

    const s = (u - t0) / span;
    let eased;
    if (index === 1) {
      eased = s * s * s;                              // 打撃：静止から一気に加速
    } else if (index === 2) {
      const rest = 1 - s;
      eased = 1 - rest * rest * rest;                 // フォロー：勢いを殺しながら流す
    } else {
      eased = s * s * (3 - 2 * s);                    // 溜め／戻り：滑らかに発着
    }

    return merged[index][1] + (merged[index + 1][1] - merged[index][1]) * eased;
  };
}

function rotationTrack(frames) {
  const channels = [[], [], []];
  const axes = ['rx', 'ry', 'rz'];
  for (const frame of Array.isArray(frames) ? frames : []) {
    if (!Array.isArray(frame) || frame.length < 2) continue;
    const t = frame[0];
    const value = frame[1] && typeof frame[1] === 'object' ? frame[1] : {};
    axes.forEach((axis, index) => {
      const angle = Number(value[axis] ?? 0);
      channels[index].push([t, Number.isFinite(angle) ? angle : 0]);
    });
  }
  const [rx, ry, rz] = channels.map(buildTrack);
  return (t) => ({ rx: round5(rx(t)), ry: round5(ry(t)), rz: round5(rz(t)) });
}

function createPose(keys) {
  const armR = rotationTrack(keys?.armR);
  const armL = rotationTrack(keys?.armL);
  const torso = rotationTrack(keys?.torso);
  const weapon = rotationTrack(keys?.weapon);
  const lunge = buildTrack(keys?.lunge);

  return (t) => {
    const u = clamp01(t);
    return {
      armR: armR(u),
      armL: armL(u),
      torso: torso(u),
      weapon: weapon(u),
      lunge: round5(lunge(u)),
    };
  };
}

function neutralPose() {
  return {
    armR: { rx: 0, ry: 0, rz: 0 },
    armL: { rx: 0, ry: 0, rz: 0 },
    torso: { rx: 0, ry: 0, rz: 0 },
    weapon: { rx: 0, ry: 0, rz: 0 },
    lunge: 0,
  };
}

function step(def) {
  return Object.freeze({
    name: def.name,
    dmgMul: def.dmgMul,
    knockMul: def.knockMul,
    rangeMul: def.rangeMul,
    arcDeg: def.arcDeg,
    duration: def.duration,
    comboWindow: def.comboWindow,
    pose: createPose(def.keys),
  });
}

// 木の棒：横薙ぎ → 逆袈裟 → 叩きつけ
const STICK_STEPS = [
  step({
    name: '横薙ぎ',
    dmgMul: 1,
    knockMul: 1,
    rangeMul: 1,
    arcDeg: 150,
    duration: 0.34,
    comboWindow: 0.9,
    keys: {
      armR: [[0, {}], [0.25, { rx: -0.25, ry: -1.35, rz: 0.35 }],
        [0.52, { rx: 0.15, ry: 1.15, rz: -0.2 }], [0.8, { ry: 0.75 }], [1, {}]],
      armL: [[0, {}], [0.25, { rx: 0.2, ry: -0.75 }], [0.52, { rx: -0.1, ry: 0.55 }], [1, {}]],
      torso: [[0, {}], [0.25, { ry: -0.55, rz: 0.18 }], [0.55, { ry: 0.62, rz: -0.12 }],
        [0.8, { ry: 0.42 }], [1, {}]],
      weapon: [[0, {}], [0.25, { ry: -0.3, rz: -0.35 }], [0.52, { ry: 0.2, rz: 0.45 }], [1, {}]],
      lunge: [[0, 0], [0.2, -0.09], [0.45, 0.24], [0.65, 0.18], [1, 0]],
    },
  }),
  step({
    name: '逆袈裟',
    dmgMul: 1.15,
    knockMul: 1.25,
    rangeMul: 1,
    arcDeg: 120,
    duration: 0.36,
    comboWindow: 0.88,
    keys: {
      armR: [[0, {}], [0.3, { rx: 0.55, ry: 0.5, rz: -0.6 }],
        [0.58, { rx: -1.25, ry: -0.35, rz: 0.5 }], [0.85, { rx: -0.8, ry: -0.2 }], [1, {}]],
      armL: [[0, {}], [0.3, { rx: 0.35, ry: 0.25 }], [0.58, { rx: -0.7, ry: -0.2 }], [1, {}]],
      torso: [[0, {}], [0.3, { rx: 0.22, ry: 0.3 }], [0.6, { rx: -0.3, ry: -0.35 }],
        [0.82, { rx: -0.22, ry: -0.25 }], [1, {}]],
      weapon: [[0, {}], [0.3, { rx: 0.4, rz: -0.5 }], [0.58, { rx: -0.8, rz: 0.6 }], [1, {}]],
      lunge: [[0, 0], [0.24, -0.07], [0.5, 0.28], [0.72, 0.16], [1, 0]],
    },
  }),
  step({
    name: '叩きつけ',
    dmgMul: 1.6,
    knockMul: 2.2,
    rangeMul: 0.95,
    arcDeg: 80,
    duration: 0.46,
    comboWindow: 0.86,
    keys: {
      armR: [[0, {}], [0.32, { rx: -1.9, rz: 0.15 }], [0.58, { rx: 1.35, rz: -0.1 }],
        [0.82, { rx: 1.1 }], [1, {}]],
      armL: [[0, {}], [0.32, { rx: -1.5 }], [0.58, { rx: 1.1 }], [1, {}]],
      torso: [[0, {}], [0.32, { rx: -0.4 }], [0.6, { rx: 0.55 }], [0.85, { rx: 0.4 }], [1, {}]],
      weapon: [[0, {}], [0.32, { rx: -0.6 }], [0.6, { rx: 0.5 }], [1, {}]],
      lunge: [[0, 0], [0.3, -0.12], [0.58, 0.34], [0.8, 0.2], [1, 0]],
    },
  }),
];

// くぎバット：胴薙ぎ → 兜割り → 回転打ち
const BAT_STEPS = [
  step({
    name: '胴薙ぎ',
    dmgMul: 1,
    knockMul: 1.1,
    rangeMul: 1.1,
    arcDeg: 170,
    duration: 0.42,
    comboWindow: 0.92,
    keys: {
      armR: [[0, {}], [0.3, { rx: 0.1, ry: -1.1, rz: 0.3 }],
        [0.58, { rx: -0.05, ry: 1.25, rz: -0.25 }], [0.84, { ry: 0.9 }], [1, {}]],
      armL: [[0, {}], [0.3, { rx: 0.15, ry: -0.6 }], [0.58, { ry: 0.65 }], [1, {}]],
      torso: [[0, {}], [0.3, { ry: -0.45, rz: 0.14 }], [0.62, { ry: 0.72, rz: -0.16 }],
        [0.86, { ry: 0.5 }], [1, {}]],
      weapon: [[0, {}], [0.3, { ry: -0.4, rz: -0.35 }], [0.6, { ry: 0.5, rz: 0.4 }], [1, {}]],
      lunge: [[0, 0], [0.26, -0.1], [0.52, 0.3], [0.76, 0.22], [1, 0]],
    },
  }),
  step({
    name: '兜割り',
    dmgMul: 1.15,
    knockMul: 1.3,
    rangeMul: 1,
    arcDeg: 85,
    duration: 0.44,
    comboWindow: 0.9,
    keys: {
      armR: [[0, {}], [0.34, { rx: -1.65, rz: 0.2 }], [0.62, { rx: 1.2, rz: -0.15 }],
        [0.86, { rx: 0.95 }], [1, {}]],
      armL: [[0, {}], [0.34, { rx: -1.35 }], [0.62, { rx: 0.95 }], [1, {}]],
      torso: [[0, {}], [0.34, { rx: -0.34, ry: -0.1 }], [0.64, { rx: 0.5, ry: 0.08 }],
        [0.86, { rx: 0.36 }], [1, {}]],
      weapon: [[0, {}], [0.34, { rx: -0.5 }], [0.64, { rx: 0.6 }], [1, {}]],
      lunge: [[0, 0], [0.32, -0.1], [0.6, 0.3], [0.82, 0.18], [1, 0]],
    },
  }),
  step({
    name: '回転打ち',
    dmgMul: 1.5,
    knockMul: 2.4,
    rangeMul: 1.15,
    arcDeg: 300,
    duration: 0.56,
    comboWindow: 0.88,
    keys: {
      armR: [[0, {}], [0.3, { rx: -0.15, ry: -1.3 }], [0.62, { rx: 0.2, ry: 1.4 }],
        [0.84, { ry: 0.7 }], [1, {}]],
      armL: [[0, {}], [0.3, { ry: -0.9, rz: 0.3 }], [0.62, { ry: 0.8, rz: -0.3 }],
        [0.84, { ry: 0.6 }], [1, {}]],
      torso: [[0, {}], [0.3, { ry: -0.7, rz: 0.15 }], [0.6, { ry: 1.85, rz: -0.2 }],
        [0.85, { ry: 1.05 }], [1, {}]],
      weapon: [[0, {}], [0.3, { ry: -0.5, rz: -0.2 }], [0.62, { ry: 0.6, rz: 0.35 }], [1, {}]],
      lunge: [[0, 0], [0.3, -0.14], [0.6, 0.32], [0.84, 0.24], [1, 0]],
    },
  }),
];

// 鉄ハンマー：大振り → 頭上粉砕 → 地砕き
const HAMMER_STEPS = [
  step({
    name: '大振り',
    dmgMul: 1,
    knockMul: 1.2,
    rangeMul: 1.05,
    arcDeg: 160,
    duration: 0.6,
    comboWindow: 1,
    keys: {
      armR: [[0, {}], [0.36, { rx: -0.35, ry: -0.9, rz: 0.4 }],
        [0.64, { rx: 0.25, ry: 0.95, rz: -0.3 }], [0.82, { ry: 0.55 }], [1, {}]],
      armL: [[0, {}], [0.36, { rx: -0.2, ry: -0.55 }], [0.64, { rx: 0.15, ry: 0.6 }],
        [0.82, { ry: 0.5 }], [1, {}]],
      torso: [[0, {}], [0.36, { ry: -0.5, rz: 0.22 }], [0.68, { ry: 0.6, rz: -0.18 }],
        [0.9, { ry: 0.45 }], [1, {}]],
      weapon: [[0, {}], [0.36, { ry: -0.35, rz: -0.45 }], [0.66, { ry: 0.25, rz: 0.5 }], [1, {}]],
      lunge: [[0, 0], [0.3, -0.15], [0.62, 0.26], [0.84, 0.2], [1, 0]],
    },
  }),
  step({
    name: '頭上粉砕',
    dmgMul: 1.15,
    knockMul: 1.4,
    rangeMul: 0.95,
    arcDeg: 70,
    duration: 0.62,
    comboWindow: 0.98,
    keys: {
      armR: [[0, {}], [0.38, { rx: -2, rz: 0.1 }], [0.68, { rx: 1.45 }],
        [0.86, { rx: 0.85 }], [1, {}]],
      armL: [[0, {}], [0.38, { rx: -1.7 }], [0.68, { rx: 1.2 }], [0.86, { rx: 0.8 }], [1, {}]],
      torso: [[0, {}], [0.38, { rx: -0.45 }], [0.7, { rx: 0.6 }], [0.86, { rx: 0.32 }], [1, {}]],
      weapon: [[0, {}], [0.38, { rx: -0.7 }], [0.7, { rx: 0.55 }], [0.86, { rx: 0.4 }], [1, {}]],
      lunge: [[0, 0], [0.36, -0.13], [0.66, 0.3], [0.88, 0.18], [1, 0]],
    },
  }),
  step({
    name: '地砕き',
    dmgMul: 1.65,
    knockMul: 2.6,
    rangeMul: 1.1,
    arcDeg: 120,
    duration: 0.78,
    comboWindow: 0.96,
    keys: {
      armR: [[0, {}], [0.4, { rx: -1.6, ry: 0.4, rz: 0.3 }], [0.7, { rx: 1.55, ry: -0.15 }],
        [0.85, { rx: 0.85 }], [1, {}]],
      armL: [[0, {}], [0.4, { rx: -1.4, ry: -0.3 }], [0.7, { rx: 1.15 }], [0.85, { rx: 0.8 }], [1, {}]],
      torso: [[0, {}], [0.4, { rx: -0.5, ry: -0.2, rz: 0.15 }], [0.72, { rx: 0.7, ry: 0.2 }],
        [0.86, { rx: 0.4 }], [1, {}]],
      weapon: [[0, {}], [0.4, { rx: -0.65, rz: 0.2 }], [0.72, { rx: 0.7, rz: -0.1 }],
        [0.86, { rx: 0.45 }], [1, {}]],
      lunge: [[0, 0], [0.36, -0.18], [0.68, 0.38], [0.9, 0.26], [1, 0]],
    },
  }),
];

// 日本刀：抜き胴 → 逆袈裟 → 踏み込み突き → 居合回転斬り
const KATANA_STEPS = [
  step({
    name: '抜き胴',
    dmgMul: 1,
    knockMul: 0.95,
    rangeMul: 1.05,
    arcDeg: 150,
    duration: 0.3,
    comboWindow: 0.86,
    keys: {
      armR: [[0, {}], [0.24, { rx: -0.2, ry: -1.5 }], [0.5, { rx: 0.1, ry: 1.35 }],
        [0.8, { ry: 0.9 }], [1, {}]],
      armL: [[0, {}], [0.24, { ry: -0.8 }], [0.5, { ry: 0.7 }], [1, {}]],
      torso: [[0, {}], [0.24, { ry: -0.6, rz: 0.12 }], [0.54, { ry: 0.75, rz: -0.1 }],
        [0.8, { ry: 0.5 }], [1, {}]],
      weapon: [[0, {}], [0.24, { rz: -0.5 }], [0.52, { ry: 0.2, rz: 0.55 }], [1, {}]],
      lunge: [[0, 0], [0.18, -0.07], [0.44, 0.26], [0.68, 0.15], [1, 0]],
    },
  }),
  step({
    name: '逆袈裟',
    dmgMul: 1.12,
    knockMul: 1.15,
    rangeMul: 1,
    arcDeg: 110,
    duration: 0.32,
    comboWindow: 0.84,
    keys: {
      armR: [[0, {}], [0.26, { rx: 0.5, ry: 0.55, rz: -0.5 }],
        [0.54, { rx: -1.3, ry: -0.4, rz: 0.45 }], [0.82, { rx: -0.85 }], [1, {}]],
      armL: [[0, {}], [0.26, { rx: 0.35, ry: 0.3 }], [0.54, { rx: -0.75 }], [1, {}]],
      torso: [[0, {}], [0.26, { rx: 0.2, ry: 0.35 }], [0.58, { rx: -0.32, ry: -0.4 }],
        [0.84, { rx: -0.24, ry: -0.3 }], [1, {}]],
      weapon: [[0, {}], [0.26, { rx: 0.45, rz: -0.55 }], [0.56, { rx: -0.85, rz: 0.5 }], [1, {}]],
      lunge: [[0, 0], [0.2, -0.06], [0.48, 0.3], [0.7, 0.18], [1, 0]],
    },
  }),
  step({
    name: '踏み込み突き',
    dmgMul: 1.28,
    knockMul: 1.1,
    rangeMul: 1.45,
    arcDeg: 30,
    duration: 0.34,
    comboWindow: 0.82,
    keys: {
      armR: [[0, {}], [0.28, { rx: -0.55, ry: 0.35, rz: -0.2 }],
        [0.55, { rx: 0.1, ry: -0.15 }], [0.7, { rx: 0.05 }], [1, {}]],
      armL: [[0, {}], [0.28, { rx: -0.4 }], [0.6, { rx: 0.1 }], [1, {}]],
      torso: [[0, {}], [0.28, { rx: -0.12, ry: 0.3 }], [0.55, { rx: 0.2, ry: -0.3 }],
        [0.75, { rx: 0.12, ry: -0.22 }], [1, {}]],
      weapon: [[0, {}], [0.28, { rx: -0.3 }], [0.55, { rx: 0.15 }], [1, {}]],
      lunge: [[0, 0], [0.26, -0.1], [0.5, 0.42], [0.72, 0.28], [1, 0]],
    },
  }),
  step({
    name: '居合回転斬り',
    dmgMul: 1.62,
    knockMul: 2.5,
    rangeMul: 1.2,
    arcDeg: 360,
    duration: 0.52,
    comboWindow: 0.9,
    keys: {
      armR: [[0, {}], [0.28, { rx: -0.2, ry: -1.5 }], [0.58, { rx: 0.25, ry: 1.6 }],
        [0.85, { ry: 1.1 }], [1, {}]],
      armL: [[0, {}], [0.28, { ry: -1, rz: 0.35 }], [0.58, { ry: 0.9, rz: -0.35 }], [1, {}]],
      torso: [[0, {}], [0.28, { ry: -0.85, rz: 0.2 }], [0.58, { ry: 2, rz: -0.2 }],
        [0.85, { ry: 1.5 }], [1, {}]],
      weapon: [[0, {}], [0.28, { ry: -0.3, rz: -0.6 }], [0.58, { ry: 0.3, rz: 0.7 }], [1, {}]],
      lunge: [[0, 0], [0.26, -0.16], [0.56, 0.34], [0.82, 0.22], [1, 0]],
    },
  }),
];

export const MELEE_COMBOS = Object.freeze({
  stick: Object.freeze({ id: 'stick', name: '木の棒', steps: Object.freeze(STICK_STEPS) }),
  bat: Object.freeze({ id: 'bat', name: 'くぎバット', steps: Object.freeze(BAT_STEPS) }),
  hammer: Object.freeze({ id: 'hammer', name: '鉄ハンマー', steps: Object.freeze(HAMMER_STEPS) }),
  katana: Object.freeze({ id: 'katana', name: '日本刀', steps: Object.freeze(KATANA_STEPS) }),
});

export function createMeleeComboState() {
  return {
    step: 0,
    weaponId: 'stick',
    windowT: 0,
    swingT: 0,
    swingDur: 0,
    activeMove: null,
  };
}

function isComboState(state) {
  return Boolean(state) && typeof state === 'object';
}

function validWeaponId(weaponId, fallback) {
  if (typeof weaponId === 'string' && Object.hasOwn(MELEE_COMBOS, weaponId)) return weaponId;
  if (typeof fallback === 'string' && Object.hasOwn(MELEE_COMBOS, fallback)) return fallback;
  return 'stick';
}

function activeMoveOf(state, weaponId) {
  const move = state.activeMove;
  const steps = MELEE_COMBOS[weaponId].steps;
  if (!move || typeof move.pose !== 'function') return null;
  return steps.includes(move) ? move : null;
}

export function triggerMeleeSwing(state, weaponId) {
  if (!isComboState(state)) {
    return { step: 0, totalSteps: 0, move: null, isFinisher: false };
  }

  const id = validWeaponId(weaponId, state.weaponId);
  const steps = MELEE_COMBOS[id].steps;
  const totalSteps = steps.length;

  // 続行できるのは「同じ武器・猶予内・正当な段」のときだけ。
  // 猶予内の入力は振り終わりを待たずに次段へバッファできる。
  const sameWeapon = state.weaponId === id;
  const index = Number.isInteger(state.step) ? state.step : -1;
  const inRange = index >= 0 && index < totalSteps;
  const move = inRange ? activeMoveOf(state, id) : null;
  const canContinue = sameWeapon && inRange && move !== null
    && Number.isFinite(state.windowT) && state.windowT > 0;

  const nextStep = canContinue ? (index + 1) % totalSteps : 0;
  const nextMove = steps[nextStep];

  state.step = nextStep;
  state.weaponId = id;
  state.windowT = nextMove.comboWindow;
  state.swingT = 0;
  state.swingDur = nextMove.duration;
  state.activeMove = nextMove;

  return {
    step: nextStep,
    totalSteps,
    move: nextMove,
    isFinisher: nextStep === totalSteps - 1,
  };
}

export function stepMeleeCombo(state, dt) {
  if (!isComboState(state)) {
    return { swinging: false, progress: 0, pose: neutralPose() };
  }

  const id = validWeaponId(state.weaponId, 'stick');
  if (state.weaponId !== id) state.weaponId = id;

  const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const move = activeMoveOf(state, id);

  if (!move) {
    // 壊れた activeMove は捨てて中立へ戻す。
    state.activeMove = null;
    state.step = 0;
    state.swingT = 0;
    state.swingDur = 0;
    state.windowT = Number.isFinite(state.windowT) && state.windowT > 0 ? state.windowT : 0;
    return { swinging: false, progress: 0, pose: neutralPose() };
  }

  const duration = Number.isFinite(state.swingDur) && state.swingDur > 0
    ? state.swingDur
    : move.duration;
  state.swingDur = duration;

  const swingT = Number.isFinite(state.swingT) && state.swingT > 0 ? state.swingT : 0;
  state.swingT = Math.min(duration, swingT + delta);
  const windowT = Number.isFinite(state.windowT) && state.windowT > 0 ? state.windowT : 0;
  state.windowT = Math.max(0, windowT - delta);

  const progress = clamp01(state.swingT / duration);
  const swinging = state.swingT < duration;

  if (!swinging && delta > 0 && state.windowT <= 0) {
    // 振り終えて猶予も切れたら段を0へ戻す（次の一振りは初段から）。
    state.activeMove = null;
    state.step = 0;
    state.swingT = 0;
    state.swingDur = 0;
  }

  return {
    swinging,
    progress,
    pose: swinging || progress < 1 ? move.pose(progress) : neutralPose(),
  };
}
