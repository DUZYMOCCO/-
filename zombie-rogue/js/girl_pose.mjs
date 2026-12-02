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
// 仰向けの腰の下げ量。girl_bandit の Hips は「local z が上下」なので、
// 呼び出し側（anime_girl / actor_scene）がこの量を下向きの軸へ足す。
const DOWN_DROP = 0.68;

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

  // 基本の立ち姿：腕を下ろして肘を軽く曲げ、呼吸で体幹と肩がわずかに揺らぐ。
  const breath = Math.sin(time * 1.45);
  let armLX = ARM_DOWN, armRX = ARM_DOWN, armLY = 0, armRY = 0, armLZ = 0, armRZ = 0;
  let elbL = -0.45 - 0.03 * breath, elbR = -0.45 - 0.03 * breath;
  let shL = 0.02 * breath, shR = -0.02 * breath;
  let spineX = 0.02 + 0.015 * breath, spineY = Math.sin(time * 0.55) * 0.03;
  let legL = 0, legR = 0, kneeL = 0.05, kneeR = 0.05;
  let footL = 0, footR = 0;
  let headY = Math.sin(time * 0.7) * 0.07, hipsY = breath * 0.006;
  let hipX = 0, hipY = 0, hipZ = Math.sin(time * 0.6) * 0.015;

  if (s === 'walk' || s === 'run') {
    const run = s === 'run';
    const amp = run ? 0.64 : 0.40;
    const kneeAmp = run ? 1.02 : 0.64;
    const p = phase; // 周期は呼び出し側の時間で調整する（歩きと走りで位相の反転を保つ）
    const s1 = Math.sin(p), c1 = Math.cos(p);
    const s2 = Math.sin(2 * p), c2 = Math.cos(2 * p);
    // 接地期（後ろ押し）と遊脚期（前振り出し）の非対称カーブ＋着地クッションの膝曲げ
    legL = -amp * (s1 + 0.10 * s2);
    legR = amp * (s1 - 0.10 * s2);
    const swingKneeL = Math.pow(Math.max(0, c1), 1.35) * kneeAmp;
    const swingKneeR = Math.pow(Math.max(0, -c1), 1.35) * kneeAmp;
    const stanceCushionL = Math.max(0, -s1) * (run ? 0.22 : 0.10);
    const stanceCushionR = Math.max(0, s1) * (run ? 0.22 : 0.10);
    kneeL = swingKneeL + stanceCushionL + 0.06;
    kneeR = swingKneeR + stanceCushionR + 0.06;
    // 踵着地（背屈）→足裏フラット→爪先蹴り出し（底屈）
    footL = -legL * 0.35 + c1 * (run ? 0.22 : 0.14);
    footR = -legR * 0.35 - c1 * (run ? 0.22 : 0.14);
    const swingAmp = run ? 0.56 : 0.32;
    // 脚が前の側の腕は後ろへ（逆向き）。腕の前後は Y 回転。
    armLY = swingAmp * s1;
    armRY = -swingAmp * s1;
    // 前振り時に肘が少し深く曲がり、後ろ振り時にやや伸びる自然な連動
    elbL = (run ? -0.96 : -0.58) - Math.max(0, s1) * (run ? 0.24 : 0.14);
    elbR = (run ? -0.96 : -0.58) - Math.max(0, -s1) * (run ? 0.24 : 0.14);
    // 骨盤のヨー回旋＋遊脚側へのトレンデレンブルグ傾き＋滑らかな倍周期バウンス
    hipX = run ? 0.08 : 0.02;
    hipY = -s1 * (run ? 0.14 : 0.08);
    hipZ = s1 * (run ? 0.06 : 0.045);
    spineX = run ? 0.16 + 0.03 * c2 : 0.05 + 0.015 * c2;
    spineY = s1 * (run ? 0.18 : 0.11);
    shL = -s1 * (run ? 0.08 : 0.04);
    shR = -s1 * (run ? 0.08 : 0.04);
    headY = -spineY * 0.65;
    hipsY = -c2 * (run ? 0.024 : 0.014) - (run ? 0.018 : 0.008);
  } else if (s === 'attack') {
    const arm = attackArm(u);
    armRX = arm.x;
    armRY = arm.y;
    elbR = u < 0.3 ? lerp(-0.45, -0.78, smooth(u / 0.3))
      : u < 0.55 ? lerp(-0.78, -0.14, smooth((u - 0.3) / 0.25))
        : lerp(-0.14, -0.45, smooth((u - 0.55) / 0.45));
    const counter = Math.sin(Math.min(1, u * 1.5) * Math.PI);
    armLX = ARM_DOWN + 0.18 * counter;
    armLY = -0.26 * counter;
    elbL = -0.45 - 0.32 * counter;
    // 腰が先行して回旋し、胸と肩がわずかに遅れて追従する運動連鎖
    const hipTurn = u < 0.26 ? 0.22 * smooth(u / 0.26)
      : u < 0.50 ? lerp(0.22, -0.26, smooth((u - 0.26) / 0.24))
        : lerp(-0.26, 0, smooth((u - 0.50) / 0.50));
    hipY = hipTurn;
    spineY = u < 0.3 ? 0.32 * smooth(u / 0.3)
      : u < 0.55 ? lerp(0.32, -0.26, smooth((u - 0.3) / 0.25))
        : lerp(-0.26, 0, smooth((u - 0.55) / 0.45));
    spineX = u < 0.3 ? lerp(0.02, -0.07, smooth(u / 0.3))
      : u < 0.55 ? lerp(-0.07, 0.16, smooth((u - 0.3) / 0.25))
        : lerp(0.16, 0.02, smooth((u - 0.55) / 0.45));
    shR = u < 0.3 ? -0.12 * smooth(u / 0.3) : lerp(-0.12, 0.14, smooth(clamp((u - 0.3) / 0.25, 0, 1)));
    // 踏み込みに合わせて重心を落とす
    const lunge = u < 0.28 ? 0 : u < 0.55 ? smooth((u - 0.28) / 0.27) : 1 - smooth((u - 0.55) / 0.45);
    legL = lerp(-0.04, -0.22, lunge);
    legR = lerp(0.02, 0.16, lunge);
    kneeL = lerp(0.08, 0.28, lunge);
    kneeR = lerp(0.10, 0.18, lunge);
    hipsY = lerp(0.01, -0.045, lunge);
    headY = -spineY * 0.45;
  } else if (s === 'hurt_light' || s === 'hurt_heavy') {
    // のけぞり：体幹が後ろへ、両腕で顔をかばう。左右で肘の曲がる向きが逆なので符号を分ける。
    const heavy = s === 'hurt_heavy';
    // 0.18 まで一気に当たり、0.55 まで保持してから戻る（progress=0.4 が実質のピーク）。
    const e = p < 0.18 ? smooth(p / 0.18) : p < 0.55 ? 1 : 1 - smooth((p - 0.55) / 0.45);
    spineX = 0.02 - (heavy ? 0.40 : 0.24) * e;
    spineY = (heavy ? -0.10 : -0.06) * e;
    hipX = (heavy ? -0.06 : -0.04) * e;
    headY = (heavy ? 0.28 : 0.26) * e;
    // 右前腕を顔の前へ。上腕を前へ振り、肘を深く曲げて手首を頭の高さへ寄せる。
    armRX = lerp(ARM_DOWN, heavy ? 0.10 : -0.10, e);
    armRY = lerp(0, heavy ? 0.20 : 0.30, e);
    armRZ = lerp(0, heavy ? 1.30 : 1.10, e);
    elbR = lerp(-0.45, heavy ? 1.60 : 1.70, e);
    if (heavy) {
      // 左も鏡像で顔の前へ。両前腕を交差させる。
      armLX = lerp(ARM_DOWN, 0.10, e);
      armLY = lerp(0, -0.20, e);
      armLZ = lerp(0, -1.20, e);
      elbL = lerp(-0.45, -1.60, e);
      legL = -0.16 * e;
      legR = 0.10 * e;
      kneeL = 0.04 + 0.42 * e;
      kneeR = 0.04 + 0.16 * e;
      hipsY = -0.07 * e;
    } else {
      // 左は胸の前で肘を曲げて構える。
      armLX = lerp(ARM_DOWN, 0.70, e);
      armLY = lerp(0, -0.20, e);
      armLZ = lerp(0, -1.20, e);
      elbL = lerp(-0.45, -2.10, e);
      legL = -0.12 * e;
      legR = 0.08 * e;
      kneeL = 0.04 + 0.25 * e;
      kneeR = 0.04 + 0.14 * e;
      hipsY = -0.04 * e;
    }
  } else if (s === 'knockdown') {
    // 後ろへ崩れ落ちる。腰を落として仰向けに。手足は地面へ伸ばす（浮かせない）。
    const e = ease(p);
    hipX = DOWN_HIP_X * e;
    hipsY = -DOWN_DROP * e;
    spineX = 0.02 - 0.10 * e;
    headY = -0.30 * e;
    armLX = lerp(ARM_DOWN, -0.55, e);
    armLY = lerp(0, -0.55, e);
    armRX = lerp(ARM_DOWN, -0.35, e);
    armRY = lerp(0, 0.5, e);
    elbL = lerp(-0.45, -1.2, e);
    elbR = lerp(-0.45, -0.9, e);
    legL = lerp(0, -0.12, e);
    legR = lerp(0, -0.07, e);
    kneeL = lerp(0.04, 0.08, e);
    kneeR = lerp(0.04, 0.10, e);
  } else if (s === 'pain') {
    // 仰向けで両手を頭へ当て、もがく。p はループ用の 0..1。
    const e = Math.sin(Math.PI * clamp(p, 0, 1));
    hipX = DOWN_HIP_X;
    hipsY = -DOWN_DROP;
    spineX = -0.06 + 0.05 * e;
    spineY = 0.06 * e;
    headY = 0.22 + 0.10 * e;
    armLX = -1.05;
    armLY = 0.95;
    armRX = -1.0;
    armRY = -0.98;
    elbL = -1.75 - 0.1 * e;
    elbR = -1.7 - 0.12 * e;
    legL = -0.10 + 0.04 * e;
    legR = -0.06 - 0.03 * e;
    kneeL = 0.08 - 0.03 * e;
    kneeR = 0.10 + 0.03 * e;
  } else if (s === 'getup') {
    // 2段階起き上がり：0..0.55 で手をついて上体と膝を起こし、0.55..1.0 で腰を持ち上げて立ち姿へ戻る。
    if (p < 0.55) {
      const e = ease(p / 0.55);
      hipX = lerp(DOWN_HIP_X, -0.42, e);
      hipsY = lerp(-DOWN_DROP, -0.34, e);
      spineX = lerp(-0.05, 0.34, e);
      headY = lerp(0.2, 0.04, e);
      armLX = lerp(-1.05, -0.78, e);
      armLY = lerp(0.95, 0.28, e);
      armRX = lerp(-1.0, -0.72, e);
      armRY = lerp(-0.98, -0.24, e);
      elbL = lerp(-1.75, -0.85, e);
      elbR = lerp(-1.7, -0.80, e);
      legL = lerp(-0.10, -0.52, e);
      legR = lerp(-0.06, -0.28, e);
      kneeL = lerp(0.08, 0.95, e);
      kneeR = lerp(0.10, 0.62, e);
    } else {
      const e = ease((p - 0.55) / 0.45);
      hipX = lerp(-0.42, 0, e);
      hipsY = lerp(-0.34, 0, e);
      spineX = lerp(0.34, 0.02, e);
      headY = lerp(0.04, 0, e);
      armLX = lerp(-0.78, ARM_DOWN, e);
      armLY = lerp(0.28, 0, e);
      armRX = lerp(-0.72, ARM_DOWN, e);
      armRY = lerp(-0.24, 0, e);
      elbL = lerp(-0.85, -0.45, e);
      elbR = lerp(-0.80, -0.45, e);
      legL = lerp(-0.52, 0, e);
      legR = lerp(-0.28, 0, e);
      kneeL = lerp(0.95, 0.05, e);
      kneeR = lerp(0.62, 0.05, e);
    }
  }

  set('Hips', hipX, hipY, hipZ);
  set('Spine', spineX, spineY, -hipZ * 0.6);
  set('Neck', -spineX * 0.4, headY * 0.4, 0);
  set('Head', 0.02, headY, 0);
  set('Shoulder_L', 0, shL, 0);
  set('Shoulder_R', 0, shR, 0);
  // 腕は「Y で前後 → X で下ろす」順（YXZ）にしないと軌道が崩れる。
  set('UpperArm_L', armLX, armLY, armLZ, 'YXZ');
  set('UpperArm_R', armRX, armRY, armRZ, 'YXZ');
  set('LowerArm_L', 0, 0, elbL);
  set('LowerArm_R', 0, 0, elbR);
  set('Hand_L');
  set('Hand_R');
  set('UpperLeg_L', legL, 0, 0.02);
  set('UpperLeg_R', legR, 0, -0.02);
  set('LowerLeg_L', kneeL, 0, 0);
  set('LowerLeg_R', kneeR, 0, 0);
  set('Foot_L', footL || -legL * 0.35, 0, 0);
  set('Foot_R', footR || -legR * 0.35, 0, 0);

  return { bones, hipsY };
}
