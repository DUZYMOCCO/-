// 女山賊（girl_bandit.glb）の手続きポーズ。
// 同梱クリップの Idle が T ポーズのまま／Attack が数本の骨しか動かないため、
// 骨の局所回転を毎フレーム与えて歩行・攻撃を成立させる。Three.js 非依存の純データ。

export const GIRL_JOINTS = Object.freeze([
  'Hips', 'Spine', 'Neck', 'Head',
  'Shoulder_L', 'UpperArm_L', 'LowerArm_L', 'Hand_L',
  'Shoulder_R', 'UpperArm_R', 'LowerArm_R', 'Hand_R',
  'UpperLeg_L', 'LowerLeg_L', 'Foot_L',
  'UpperLeg_R', 'LowerLeg_R', 'Foot_R',
]);

export const GIRL_STATES = Object.freeze(['idle', 'walk', 'run', 'attack', 'hurt_light', 'hurt_heavy', 'knockdown', 'pain', 'getup']);

const TAU = Math.PI * 2;
const ARM_DOWN = -1.45;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const ease = (t) => t * t * (3 - 2 * t);
// 倒れた姿勢の基本値（腰を後ろへ倒し、骨盤を下げる）
const DOWN_HIP_X = -1.42;
const DOWN_HIP_Y = -0.70;

function attackArm(u) {
  // 0-0.3 振りかぶり（頭上へ）、0.3-0.55 打ち下ろし、0.55-1 戻り。
  if (u < 0.3) return { x: lerp(ARM_DOWN, 1.0, smooth(u / 0.3)), y: 0.35 * smooth(u / 0.3) };
  if (u < 0.55) {
    const k = smooth((u - 0.3) / 0.25);
    return { x: lerp(1.0, -1.55, k), y: lerp(0.35, -0.55, k) };
  }
  const k = smooth((u - 0.55) / 0.45);
  return { x: lerp(-1.55, ARM_DOWN, k), y: lerp(-0.55, 0, k) };
}

/**
 * @param {{state?:string, t?:number, attack?:number}} [pose]
 * @returns {{bones:Record<string,{x:number,y:number,z:number}>, hipsY:number}}
 */
export function banditGirlPose({ state = 'idle', t = 0, attack = 0, progress } = {}) {
  const time = Number.isFinite(t) ? t : 0;
  const s = GIRL_STATES.includes(state) ? state : 'idle';
  const u = clamp(Number.isFinite(attack) ? attack : 0, 0, 1);
  const p = clamp(Number.isFinite(progress) ? progress : u, 0, 1);
  const phase = (time % TAU + TAU) % TAU;
  const swing = Math.sin(phase);
  const bones = {};
  const set = (name, x = 0, y = 0, z = 0, order) => { bones[name] = order ? { x, y, z, order } : { x, y, z }; };

  // 基本の立ち姿：腕を下ろして肘を軽く曲げる。
  let armLX = ARM_DOWN, armRX = ARM_DOWN, armLY = 0, armRY = 0;
  let elbL = -0.45, elbR = -0.45;
  let spineX = 0.02, spineY = 0;
  let legL = 0, legR = 0, kneeL = 0.04, kneeR = 0.04;
  let headY = Math.sin(time * 0.7) * 0.07, hipsY = Math.sin(time * 1.6) * 0.006;
  let hipX = 0, hipY = 0;

  if (s === 'walk' || s === 'run') {
    const run = s === 'run';
    const amp = run ? 0.62 : 0.38;
    const kneeAmp = run ? 0.95 : 0.6;
    const p = phase; // 周期は呼び出し側の時間で調整する（歩きと走りで位相の反転を保つ）
    legL = -amp * Math.sin(p);
    legR = amp * Math.sin(p);
    kneeL = Math.max(0, Math.cos(p)) * kneeAmp + 0.08;
    kneeR = Math.max(0, -Math.cos(p)) * kneeAmp + 0.08;
    const swingAmp = run ? 0.5 : 0.28;
    // 脚が前の側の腕は後ろへ（逆向き）。腕の前後は Y 回転。
    armLY = swingAmp * Math.sin(p);
    armRY = -swingAmp * Math.sin(p);
    elbL = run ? -0.95 : -0.6;
    elbR = run ? -0.95 : -0.6;
    spineX = run ? 0.16 : 0.05;
    spineY = Math.sin(p) * (run ? 0.12 : 0.07);
    headY = -spineY * 0.6;
    hipsY = Math.abs(Math.cos(p)) * (run ? 0.03 : 0.018) - (run ? 0.02 : 0.008);
  } else if (s === 'attack') {
    const arm = attackArm(u);
    armRX = arm.x;
    armRY = arm.y;
    elbR = u < 0.3 ? -0.7 : u < 0.55 ? -0.12 : -0.45;
    armLX = ARM_DOWN + 0.12 * Math.sin(Math.min(1, u * 1.6) * Math.PI);
    armLY = -0.18 * Math.sin(Math.min(1, u * 1.6) * Math.PI);
    // 振りかぶりで右肩を引き、打撃で腰ごと踏み込む。
    spineY = u < 0.3 ? 0.3 * smooth(u / 0.3) : lerp(0.3, -0.24, smooth(clamp((u - 0.3) / 0.25, 0, 1)));
    spineX = u < 0.3 ? -0.05 : 0.12;
    // 足は大きく蹴らず、前足をわずかに出して体重を乗せる。
    legL = u < 0.55 ? -0.04 : -0.15;
    legR = u < 0.55 ? 0.02 : 0.09;
    kneeL = u < 0.55 ? 0.1 : 0.2;
    kneeR = 0.14;
    hipsY = u < 0.55 ? 0.012 : -0.02;
    headY = spineY * 0.5;
  } else if (s === 'hurt_light' || s === 'hurt_heavy') {
    // のけぞり：体幹が後ろへ、顔をかばって片腕が上がる。
    const heavy = s === 'hurt_heavy';
    const k = heavy ? 1.85 : 1;
    const e = p < 0.18 ? p / 0.18 : Math.pow(Math.max(0, 1 - (p - 0.18) / 0.82), 1.4);
    spineX = 0.02 - 0.34 * k * e;
    spineY = -0.10 * k * e;
    hipX = -0.06 * k * e;
    headY = -0.24 * k * e;
    armRX = ARM_DOWN + 0.95 * k * e;
    armRY = 0.30 * e;
    elbR = -0.45 - 0.8 * e;
    armLX = ARM_DOWN + 0.35 * k * e;
    armLY = -0.34 * e;
    elbL = -0.45 - 0.55 * e;
    legL = -0.18 * k * e;
    legR = 0.12 * k * e;
    kneeL = 0.04 + 0.30 * e;
    kneeR = 0.04 + 0.18 * e;
    hipsY = -0.05 * k * e;
  } else if (s === 'knockdown') {
    // 後ろへ崩れ落ちる。腰を落として仰向けに。
    const e = ease(p);
    hipX = DOWN_HIP_X * e;
    hipsY = DOWN_HIP_Y * e;
    spineX = 0.02 - 0.10 * e;
    headY = -0.30 * e;
    armLX = lerp(ARM_DOWN, -0.55, e);
    armLY = lerp(0, -0.55, e);
    armRX = lerp(ARM_DOWN, -0.35, e);
    armRY = lerp(0, 0.5, e);
    elbL = lerp(-0.45, -1.2, e);
    elbR = lerp(-0.45, -0.9, e);
    legL = lerp(0, 1.34, e);
    legR = lerp(0, 1.22, e);
    kneeL = lerp(0.04, 0.42, e);
    kneeR = lerp(0.04, 0.30, e);
  } else if (s === 'pain') {
    // 仰向けで両手を頭へ当て、もがく。p はループ用の 0..1。
    const e = Math.sin(Math.PI * clamp(p, 0, 1));
    hipX = DOWN_HIP_X;
    hipsY = DOWN_HIP_Y;
    spineX = -0.06 + 0.05 * e;
    spineY = 0.06 * e;
    headY = 0.22 + 0.10 * e;
    armLX = -1.05;
    armLY = 0.95;
    armRX = -1.0;
    armRY = -0.98;
    elbL = -1.75 - 0.1 * e;
    elbR = -1.7 - 0.12 * e;
    legL = 1.30 + 0.10 * e;
    legR = 1.16 - 0.08 * e;
    kneeL = 0.55 - 0.12 * e;
    kneeR = 0.34 + 0.10 * e;
  } else if (s === 'getup') {
    // 地面に手をついて立ち上がる。終端は立ち姿に戻す。
    const e = ease(p);
    hipX = DOWN_HIP_X * (1 - e);
    hipsY = DOWN_HIP_Y * (1 - e);
    spineX = lerp(-0.05, 0.28, e);
    headY = lerp(0.2, 0, e);
    armLX = lerp(-1.05, ARM_DOWN, e);
    armLY = lerp(0.95, 0, e);
    armRX = lerp(-1.0, ARM_DOWN, e);
    armRY = lerp(-0.98, 0, e);
    elbL = lerp(-1.75, -0.45, e);
    elbR = lerp(-1.7, -0.45, e);
    legL = lerp(1.30, 0, e);
    legR = lerp(1.16, 0, e);
    kneeL = lerp(0.55, 0.04, e);
    kneeR = lerp(0.34, 0.04, e);
    // 立ち上がり中は前傾して重心を前へ
    spineX += 0.12 * Math.sin(Math.PI * e);
  }

  set('Hips', hipX, hipY, 0);
  set('Spine', spineX, spineY, 0);
  set('Neck', -spineX * 0.4, headY * 0.4, 0);
  set('Head', 0.02, headY, 0);
  set('Shoulder_L');
  set('Shoulder_R');
  // 腕は「Y で前後 → X で下ろす」順（YXZ）にしないと軌道が崩れる。
  set('UpperArm_L', armLX, armLY, 0, 'YXZ');
  set('UpperArm_R', armRX, armRY, 0, 'YXZ');
  set('LowerArm_L', 0, 0, elbL);
  set('LowerArm_R', 0, 0, elbR);
  set('Hand_L');
  set('Hand_R');
  set('UpperLeg_L', legL, 0, 0.02);
  set('UpperLeg_R', legR, 0, -0.02);
  set('LowerLeg_L', kneeL, 0, 0);
  set('LowerLeg_R', kneeR, 0, 0);
  set('Foot_L', -legL * 0.35, 0, 0);
  set('Foot_R', -legR * 0.35, 0, 0);

  return { bones, hipsY };
}
