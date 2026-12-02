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
const ramp = (p, start, end) => smooth(clamp((p - start) / (end - start), 0, 1));

function groundKey(hipsY, hips, spine, neck, head, armL, armR, legL, legR) {
  const rot = ([x = 0, y = 0, z = 0], order) => order ? { x, y, z, order } : { x, y, z };
  const bones = { Hips: rot(hips), Spine: rot(spine), Neck: rot(neck), Head: rot(head) };
  for (const [side, arm, leg] of [['L', armL, legL], ['R', armR, legR]]) {
    const [shoulder, ax, ay, az, elbow, ...hand] = arm;
    const [lx, ly, lz, knee, foot] = leg;
    bones[`Shoulder_${side}`] = rot([shoulder]);
    bones[`UpperArm_${side}`] = rot([ax, ay, az], 'YXZ');
    bones[`LowerArm_${side}`] = rot([0, 0, elbow]);
    bones[`Hand_${side}`] = rot(hand);
    bones[`UpperLeg_${side}`] = rot([lx, ly, lz]);
    bones[`LowerLeg_${side}`] = rot([knee]);
    bones[`Foot_${side}`] = rot([foot]);
  }
  return { bones, hipsY };
}

// girl_bandit 実骨格の接地キー。腰の変位、腰/胸/首/頭、左腕/右腕、左脚/右脚。
// 腕: 鎖骨X, 上腕XYZ, 肘Z, 手XYZ。脚: 大腿XYZ, 膝X, 足首X。
const DOWN = groundKey(-0.8, [-1.49, -0.065, 0.06], [-0.16, 0.07, -0.035], [0.1, 0.04], [0.1, 0.1],
  [0, -0.427, 0.995, -1.20, -1.54], [0.03, -0.373, -1.43, 1.513, -2.046, 0.079, -0.014, -0.023],
  [-0.524, -0.2, -0.225, 0.701, 0.298], [-0.448, 0.126, 0.292, 0.517, 0.326]);

const FALL = [
  [0, null], // null は同じ時刻の Idle
  // 膝折れ → 尻もち → 右手が床を受ける → 背中が落ちて止まる。
  [0.18, groundKey(-0.16, [-0.14, -0.05, 0.035], [-0.08, 0.05, -0.05], [0.06], [0.1, -0.06],
    [0.12, -1.649, 0.052, -0.5, -0.243], [0.06, -1.417, -0.296, 0.062, -0.135],
    [-0.614, -0.027, -0.14, 1.132, -0.387], [-0.25, -0.018, 0.237, 1.043, -0.649])],
  [0.26, groundKey(-0.32, [-0.245, -0.053, 0.052], [-0.059, 0.068, -0.062], [0.073], [0.107, -0.068],
    [0.102, -1.443, 0.156, -0.793, -0.292], [0.075, -1.412, -0.385, 0.084, -0.141],
    [-1.188, 0.056, -0.119, 1.578, -0.094], [-0.877, -0.252, 0.156, 1.764, -0.637])],
  [0.34, groundKey(-0.539, [-0.383, -0.055, 0.07], [-0.014, 0.085, -0.072], [0.082], [0.111, -0.075],
    [0.065, -1.003, 0.348, -1.123, -0.414], [0.089, -1.408, -0.461, 0.103, -0.158],
    [-1.57, -0.023, -0.128, 1.429, 0.227], [-1.626, -0.111, 0.046, 1.522, 0.052])],
  [0.42, groundKey(-0.723, [-0.545, -0.058, 0.087], [0.028, 0.097, -0.078], [0.091], [0.115, -0.079],
    [0.03, -0.597, 0.572, -1.375, -0.572], [0.098, -1.404, -0.537, 0.13, -0.186],
    [-1.515, -0.258, -0.174, 0.91, 0.787], [-1.488, 0.098, 0.087, 0.866, 0.666])],
  [0.48, groundKey(-0.78, [-0.68, -0.06, 0.1], [0.04, 0.1, -0.08], [0.1], [0.12, -0.08],
    [0.02, -0.475, 0.726, -1.445, -0.691], [0.1, -1.398, -0.604, 0.161, -0.214, 0.584, -0.357, -0.342],
    [-1.308, -0.407, -0.178, 0.606, 0.783], [-1.227, 0.324, 0.14, 0.413, 0.775])],
  [0.56, groundKey(-0.786, [-0.936, -0.071, 0.119], [-0.045, 0.1, -0.065], [0.123, 0.013], [0.142, -0.064],
    [0.025, -0.476, 0.964, -1.336, -0.884], [0.094, -1.258, -0.704, 0.501, -0.941, 0.668, -0.249, -0.495],
    [-1.039, -0.443, -0.191, 0.575, 0.673], [-1.053, 0.163, 0.19, 0.575, 0.593])],
  [0.64, groundKey(-0.79, [-1.2, -0.08, 0.13], [-0.14, 0.1, -0.045], [0.14, 0.03], [0.16, -0.03],
    [0.03, -0.477, 1.109, -1.207, -1.099], [0.08, -0.995, -0.844, 0.989, -1.776, 0.553, -0.154, -0.338],
    [-0.775, -0.37, -0.161, 0.619, 0.539], [-0.876, 0.029, 0.237, 0.76, 0.446])],
  [0.78, DOWN],
];

const GETUP = [
  [0, DOWN],
  // 右前腕へ体重を移して手をつき、左足を引き寄せる。
  [0.12, groundKey(-0.8, [-1.41, -0.31, 0.18], [-0.13, -0.23, -0.09], [0.12, -0.05, 0.01], [0.19, -0.1],
    [0.02, -1.086, 1.024, -0.654, -1.731], [0.05, 0.302, -1.224, 1.6, -2.055, -0.011, -0.014, -0.004],
    [-0.737, -0.324, -0.254, 0.999, 0.285], [-0.651, -0.261, 0.217, 0.78, 0.534])],
  [0.25, groundKey(-0.78, [-0.98, -0.35, 0.3], [-0.02, -0.24, -0.16], [0.14, -0.04], [0.24, -0.12],
    [0.06, -1.076, 0.508, -0.787, -0.448], [0.09, -0.749, -0.56, 1.126, -1.509, 0.751, -0.27, -0.451],
    [-1.336, -0.333, -0.43, 1.307, 0.418], [-1.256, -0.166, 0.11, 1.004, 0.792])],
  [0.36, groundKey(-0.78, [-0.57, -0.39, 0.31], [0.27, -0.26, -0.18], [0.12, -0.02], [0.25, -0.12],
    [0.1, -0.981, -0.04, -0.425, -0.486], [0.07, -1.014, -0.465, 0.516, -0.226, 0.61, -0.375, -0.361],
    [-1.937, 0.124, -0.43, 1.936, 0.439], [-2.418, -0.372, -0.16, 1.745, 0.468])],
  // 右足を外から引き込み、右膝/左足で支える。
  [0.4, groundKey(-0.757, [-0.358, -0.378, 0.29], [0.363, -0.234, -0.173], [0.07, -0.004], [0.25, -0.099],
    [0.1, -0.95, -0.05, -0.303, -0.693], [0.059, -1.167, -0.308, 0.518, -0.144, 0.529, -0.401, -0.467],
    [-2.063, 0.134, -0.43, 1.923, 0.274], [-2.608, -1.252, -0.45, 1.636, -0.463])],
  [0.44, groundKey(-0.702, [-0.111, -0.347, 0.243], [0.456, -0.177, -0.155], [-0.02, 0.017], [0.25, -0.054],
    [0.1, -0.919, -0.058, -0.18, -1.104], [0.046, -1.352, -0.045, 0.523, -0.083],
    [-2.174, 0.142, -0.43, 1.888, 0.109], [-2.278, -1.68, -0.45, 2.073, -0.282])],
  [0.48, groundKey(-0.636, [0.109, -0.308, 0.191], [0.522, -0.118, -0.134], [-0.103, 0.035], [0.25, -0.012],
    [0.1, -0.896, -0.062, -0.091, -1.477], [0.035, -1.501, 0.193, 0.527, -0.047],
    [-2.25, 0.146, -0.43, 1.839, 0.021], [-0.627, -1.176, 0.72, 2.81, -1.245])],
  [0.51, groundKey(-0.59, [0.22, -0.28, 0.16], [0.54, -0.09, -0.12], [-0.13, 0.04], [0.25],
    [0.1, -0.89, -0.063, -0.067, -1.588], [0.03, -1.549, 0.274, 0.528, -0.038],
    [-2.269, 0.147, -0.43, 1.798, 0.005], [-0.866, -0.75, 0.27, 2.728, -0.338])],
  // 左手を立てた膝へ。頭を低く残し、重心を左足へ戻して腰から立つ。
  [0.65, groundKey(-0.39, [0.46, -0.13, 0.07], [0.17, -0.04, -0.06], [-0.14, 0.04], [0.14],
    [0.08, -1.351, 0.15, -0.906, -0.571], [0.02, -1.572, 0.319, 0.388, -0.064],
    [-2.04, -0.071, -0.32, 1.383, -0.008], [-0.742, -0.292, 0.203, 1.502, 0.698])],
  [0.72, groundKey(-0.259, [0.368, -0.103, 0.05], [0.116, -0.009, -0.044], [-0.123, 0.032], [0.108],
    [0.061, -1.505, 0.021, -0.726, -0.218], [0.02, -1.54, 0.245, 0.327, -0.072],
    [-1.603, -0.202, -0.293, 1.191, -0.10], [-0.682, -0.09, 0.187, 1.396, 0.024])],
  [0.79, groundKey(-0.14, [0.22, -0.08, 0.035], [0.08, 0.01, -0.03], [-0.09, 0.02], [0.08],
    [0.04, -1.582, -0.109, -0.437, -0.04], [0.02, -1.495, 0.134, 0.257, -0.083],
    [-1.013, -0.28, -0.261, 0.962, -0.299], [-0.598, 0.02, 0.167, 0.871, -0.578])],
  [0.94, null],
];

function sampleGround(track, p, idle) {
  const hi = track.findIndex(([time]) => time > p);
  const lo = hi < 0 ? track.length - 1 : hi - 1;
  const get = (i) => track[i][1] ?? idle;
  const a = get(lo);
  if (hi < 0 || p === track[lo][0]) return copyGround(a);

  const b = get(hi);
  const dt = track[hi][0] - track[lo][0];
  const u = (p - track[lo][0]) / dt;
  const before = lo > 0 ? get(lo - 1) : null;
  const after = hi < track.length - 1 ? get(hi + 1) : null;
  // 単調なエルミート補間。中間キーを通過しても停止せず、値の折り返しで跳ねない。
  const slope = (left, right) => left * right > 0 ? (2 * left * right) / (left + right) : 0;
  const mix = (value) => {
    const x = value(a), y = value(b), d = (y - x) / dt;
    const v0 = before ? slope((x - value(before)) / (track[lo][0] - track[lo - 1][0]), d) : 0;
    const v1 = after ? slope(d, (value(after) - y) / (track[hi + 1][0] - track[hi][0])) : 0;
    return lerp(x, y, smooth(u)) + dt * u * (1 - u) * ((1 - u) * v0 - u * v1);
  };
  const result = copyGround(a);
  result.hipsY = mix((key) => key.hipsY);
  for (const name of GIRL_JOINTS) for (const axis of ['x', 'y', 'z']) {
    result.bones[name][axis] = mix((key) => key.bones[name][axis]);
  }
  return result;
}

function copyGround({ bones, hipsY }) {
  return { bones: Object.fromEntries(GIRL_JOINTS.map((name) => [name, { ...bones[name] }])), hipsY };
}

function painPose(p) {
  const pose = copyGround(DOWN);
  // 息を浅く詰め、左手で腹をかばう。右手は床から離さず、頭と膝はわずかに引く。
  const inhale = ramp(p, 0.03, 0.37) * (1 - ramp(p, 0.37, 0.94));
  const tension = ramp(p, 0.15, 0.48) * (1 - ramp(p, 0.49, 0.89));
  const { bones } = pose;
  bones.Spine.x += 0.028 * inhale;
  bones.Spine.y -= 0.010 * inhale;
  bones.Neck.x += 0.025 * tension;
  bones.Head.x += 0.035 * tension;
  bones.UpperArm_L.z -= 0.025 * inhale;
  bones.LowerArm_L.z -= 0.070 * tension;
  bones.UpperArm_R.x += 0.046 * inhale;
  bones.LowerArm_R.z -= 0.035 * inhale;
  bones.UpperLeg_L.x -= 0.038 * tension;
  bones.LowerLeg_L.x += 0.057 * tension;
  return pose;
}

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
 * @param {{state?:string, t?:number, attack?:number, progress?:number}} [pose]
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
  let shL = 0.02 * breath, shR = -0.02 * breath, shrugL = 0, shrugR = 0;
  let spineX = 0.02 + 0.015 * breath, spineY = Math.sin(time * 0.55) * 0.03;
  let legL = 0, legR = 0, kneeL = 0.05, kneeR = 0.05, legSpread = 0;
  let footL = 0, footR = 0;
  let headY = Math.sin(time * 0.7) * 0.07, hipsY = breath * 0.006;
  let hipX = 0, hipY = 0, hipZ = Math.sin(time * 0.6) * 0.015;
  let spineRoll = 0, chin = 0;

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
  } else if ((s === 'hurt_light' || s === 'hurt_heavy') && p > 0 && p < 1) {
    const heavy = s === 'hurt_heavy';
    // 体幹→頭・腕→膝の順に衝撃が伝わり、踏ん張った側は遅れて伸びる。
    const recoil = ramp(p, 0, 0.14) * (1 - ramp(p, 0.26, heavy ? 0.62 : 0.49));
    const brace = ramp(p, 0.05, 0.29) * (1 - ramp(p, 0.46, heavy ? 0.93 : 0.78));
    const leadGuard = ramp(p, 0.015, 0.18) * (1 - ramp(p, 0.47, heavy ? 0.81 : 0.70));
    const trailGuard = ramp(p, 0.04, 0.25) * (1 - ramp(p, heavy ? 0.59 : 0.39, heavy ? 0.95 : 0.63));
    const neckLag = ramp(p, 0.04, 0.21) * (1 - ramp(p, 0.31, 0.68));
    const recover = ramp(p, heavy ? 0.37 : 0.34, 0.60) * (1 - ramp(p, 0.63, 0.94));
    spineX += -(heavy ? 0.34 : 0.21) * recoil + (heavy ? 0.21 : 0.07) * recover;
    spineY += -(heavy ? 0.13 : 0.09) * recoil + 0.045 * recover;
    spineRoll = -(heavy ? 0.06 : 0.043) * brace;
    hipX = -(heavy ? 0.085 : 0.045) * brace;
    hipY = (heavy ? 0.10 : 0.06) * brace;
    hipZ += (heavy ? 0.09 : 0.052) * brace;
    headY += (heavy ? 0.24 : 0.20) * neckLag;
    chin = (heavy ? 0.20 : 0.14) * neckLag;
    // Shoulder の local X は鎖骨を持ち上げる。右が先にすくみ、重い被弾では左が長く残る。
    shrugR = (heavy ? 0.21 : 0.16) * leadGuard;
    shrugL = (heavy ? 0.15 : 0.08) * trailGuard;
    armRX = lerp(armRX, heavy ? 0.10 : -0.10, leadGuard);
    armRY = (heavy ? 0.20 : 0.30) * leadGuard;
    armRZ = (heavy ? 1.30 : 1.10) * leadGuard;
    elbR = lerp(elbR, heavy ? 1.60 : 1.70, leadGuard);
    armLX = lerp(armLX, heavy ? 0.10 : 0.70, trailGuard);
    armLY = -0.20 * trailGuard;
    armLZ = -1.20 * trailGuard;
    elbL = lerp(elbL, heavy ? -1.60 : -2.10, trailGuard);
    legL = -(heavy ? 0.27 : 0.16) * brace;
    legR = (heavy ? 0.16 : 0.10) * brace;
    kneeL += (heavy ? 0.65 : 0.38) * brace;
    kneeR += (heavy ? 0.34 : 0.22) * brace;
    legSpread = (heavy ? 0.18 : 0.12) * brace;
    footL = -(heavy ? 0.58 : 0.45) * brace;
    footR = -(heavy ? 0.64 : 0.50) * brace;
    hipsY -= (heavy ? 0.106 : 0.07) * brace;
  }

  set('Hips', hipX, hipY, hipZ);
  set('Spine', spineX, spineY, -hipZ * 0.6 + spineRoll);
  set('Neck', -spineX * 0.4, headY * 0.4, 0);
  set('Head', 0.02 + chin, headY, 0);
  set('Shoulder_L', shrugL, shL, 0);
  set('Shoulder_R', shrugR, shR, 0);
  // 腕は「Y で前後 → X で下ろす」順（YXZ）にしないと軌道が崩れる。
  set('UpperArm_L', armLX, armLY, armLZ, 'YXZ');
  set('UpperArm_R', armRX, armRY, armRZ, 'YXZ');
  set('LowerArm_L', 0, 0, elbL);
  set('LowerArm_R', 0, 0, elbR);
  set('Hand_L');
  set('Hand_R');
  set('UpperLeg_L', legL, 0, 0.02 - legSpread);
  set('UpperLeg_R', legR, 0, -0.02 + legSpread);
  set('LowerLeg_L', kneeL, 0, 0);
  set('LowerLeg_R', kneeR, 0, 0);
  set('Foot_L', footL || -legL * 0.35, 0, 0);
  set('Foot_R', footR || -legR * 0.35, 0, 0);

  const pose = { bones, hipsY };
  if (s === 'knockdown') return sampleGround(FALL, p, pose);
  if (s === 'pain') return painPose(p);
  if (s === 'getup') return sampleGround(GETUP, p, pose);
  return pose;
}
