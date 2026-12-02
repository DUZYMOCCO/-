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

export const GIRL_STATES = Object.freeze(['idle', 'walk', 'run', 'attack']);

const TAU = Math.PI * 2;
const ARM_DOWN = -1.45;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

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
export function banditGirlPose({ state = 'idle', t = 0, attack = 0 } = {}) {
  const time = Number.isFinite(t) ? t : 0;
  const s = GIRL_STATES.includes(state) ? state : 'idle';
  const u = clamp(Number.isFinite(attack) ? attack : 0, 0, 1);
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
  }

  set('Hips', 0, 0, 0);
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
