// 多彩な撃破モーション＆疑似ラグドール物理
// Three.js 非依存。姿勢（pos / yaw / innerRot / innerOffsetY / limbs）を数値で返すだけなので、
// 統合側は返ってきた値をそのままボーンへ流し込めばよい。
//
// 座標系は zombie-rogue 共通（前方向 = (-sin(yaw), -cos(yaw))）。

export const GRAVITY = 22;
export const SETTLE_TIME = 1.4;
export const MAX_STEP = 0.1; // 1フレームで進める上限（極端な dt でも破綻しない）
// 1秒あたりの回転角の上限（rad/s）。空中大回転・独楽回転を物理的に封じる。
export const MAX_TUMBLE = 3.6;

const ALL_CAUSES = ['melee', 'stealth', 'arrow', 'gun', 'shotgun', 'blast', 'vehicle', 'shock', 'fire'];

export const DEATH_STYLES = Object.freeze({
  // 通常戦闘は「重力で崩れ落ちる」系が主役。マンガ的な大吹っ飛びは出現率を極小にする。
  kneel_collapse: {
    id: 'kneel_collapse',
    name: '膝から崩れ落ち',
    category: 'collapse',
    causes: ['melee', 'stealth', 'gun', 'arrow'],
    ragdoll: false,
    duration: 1.0,
    weight: 2.4,
  },
  faceplant: {
    id: 'faceplant',
    name: '前のめりバタン',
    category: 'collapse',
    causes: ['melee', 'stealth', 'shotgun'],
    ragdoll: false,
    duration: 1.0,
    weight: 2.4,
  },
  back_sprawl: {
    id: 'back_sprawl',
    name: '仰向け大の字',
    category: 'collapse',
    causes: ['gun', 'arrow', 'shotgun'],
    ragdoll: false,
    duration: 1.2,
    weight: 2.2,
  },
  headshot_whip: {
    id: 'headshot_whip',
    name: 'ヘッドショットのけぞり',
    category: 'headshot',
    causes: ALL_CAUSES,
    headshotOnly: true,
    ragdoll: false,
    duration: 1.1,
    weight: 2.5,
  },
  spin_drop: {
    id: 'spin_drop',
    name: '一回転ドサッ',
    category: 'spin',
    causes: ['melee', 'gun', 'arrow'],
    ragdoll: false,
    duration: 1.1,
    weight: 0.3,
  },
  side_roll: {
    id: 'side_roll',
    name: '横転ゴロゴロ',
    category: 'ragdoll',
    causes: ['melee', 'shotgun', 'blast'],
    ragdoll: true,
    duration: 1.5,
    weight: 0.5,
  },
  stagger_fall: {
    id: 'stagger_fall',
    name: 'よろめき崩れ',
    category: 'collapse',
    causes: ['arrow', 'gun'],
    ragdoll: false,
    duration: 1.6,
    weight: 2.0,
  },
  homerun_ragdoll: {
    id: 'homerun_ragdoll',
    name: 'ホームラン吹っ飛び',
    category: 'ragdoll',
    causes: ['melee', 'vehicle'],
    ragdoll: true,
    duration: 1.6,
    weight: 0.05,
  },
  blast_ragdoll: {
    id: 'blast_ragdoll',
    name: '爆風舞い上がり',
    category: 'ragdoll',
    causes: ['blast'],
    ragdoll: true,
    duration: 1.8,
    weight: 0.6,
  },
  roadkill_ragdoll: {
    id: 'roadkill_ragdoll',
    name: '轢き飛ばしスキップ',
    category: 'ragdoll',
    causes: ['vehicle'],
    ragdoll: true,
    duration: 1.6,
    weight: 1.2,
  },
  shock_convulse: {
    id: 'shock_convulse',
    name: '感電痙攣',
    category: 'status',
    causes: ['shock'],
    ragdoll: false,
    duration: 1.7,
    weight: 1,
  },
  burn_writhe: {
    id: 'burn_writhe',
    name: '炎上もがき',
    category: 'status',
    causes: ['fire'],
    ragdoll: false,
    duration: 2.0,
    weight: 1,
  },
  cartwheel_ragdoll: {
    id: 'cartwheel_ragdoll',
    name: '側転ラグドール',
    category: 'ragdoll',
    causes: ['shotgun', 'blast'],
    ragdoll: true,
    duration: 1.4,
    weight: 0.1,
  },
  dramatic_dramatic: {
    id: 'dramatic_dramatic',
    name: '大げさ仰け反り',
    category: 'dramatic',
    causes: ['stealth', 'melee', 'blast', 'fire'],
    ragdoll: false,
    duration: 2.0,
    weight: 0.15,
  },
  sniper_flip: {
    id: 'sniper_flip',
    name: '狙撃バク転',
    category: 'ragdoll',
    causes: ['gun'],
    ragdoll: true,
    duration: 1.4,
    weight: 0.08,
  },
  stumble_twist: {
    id: 'stumble_twist',
    name: 'よろけて一回転',
    category: 'spin',
    causes: ['arrow', 'melee', 'shotgun'],
    ragdoll: false,
    duration: 1.4,
    weight: 0.3,
  },
});

export const DEATH_STYLE_IDS = Object.freeze(Object.keys(DEATH_STYLES));
export const FALLBACK_STYLE = 'faceplant';

// スタイルごとの運動プロフィール（未指定は既定値）
// 脱コミカル化：空中大回転・大跳躍は廃し、低い軌道で「ドサッ」と地面に落ちる重さを優先する。
const MOTION = {
  kneel_collapse: { push: 0.6, tiltX: 1.3, sinkY: -0.55, limbFlail: 0.22, spread: 0.18 },
  faceplant: { push: 1.3, tiltX: 1.55, sinkY: -1.05, limbFlail: 0.3, spread: 0.2 },
  back_sprawl: { push: -0.9, tiltX: -1.5, sinkY: -1.0, limbFlail: 0.35, spread: 0.75 },
  headshot_whip: { push: -1.7, tiltX: -1.45, sinkY: -1.0, headPitch: -1.1, limbFlail: 0.5, spread: 0.55 },
  spin_drop: { push: 0.8, spinY: 2.2, tiltX: 1.35, sinkY: -0.95, limbFlail: 0.4, spread: 0.45 },
  side_roll: { lift: 0.9, push: 2.6, tiltVelZ: 2.1, spinY: 1.6, restitution: 0.16, friction: 0.8,
    limbFlail: 0.5, spread: 0.35, sinkY: -0.3 },
  stagger_fall: { push: 0.5, tiltX: 1.4, sinkY: -0.95, wobble: 0.16, wobbleTime: 0.8, limbFlail: 0.45 },
  homerun_ragdoll: { lift: 1.6, push: 3.2, tiltVelX: 3.2, spinY: 2.0, restitution: 0.18, friction: 0.8,
    limbFlail: 0.7, spread: 0.6 },
  blast_ragdoll: { lift: 3.2, push: 5.5, tiltVelX: 3.2, spinY: 3.2, restitution: 0.18, friction: 0.8,
    limbFlail: 0.9, spread: 0.8 },
  roadkill_ragdoll: { lift: 3.2, push: 5.5, tiltVelX: 3.0, spinY: 3.2, restitution: 0.15, friction: 0.45,
    drag: 1.2, limbFlail: 0.7, spread: 0.4 },
  shock_convulse: { push: 0.3, tiltZ: 1.45, sinkY: -0.9, shakeTime: 0.45, shakeHz: 14, shakeAmp: 0.32,
    limbFlail: 0.3, spread: 0.3 },
  burn_writhe: { push: 0.4, tiltZ: 1.4, sinkY: -0.85, wobble: 0.22, wobbleTime: 1.3, limbFlail: 0.55 },
  cartwheel_ragdoll: { lift: 1.2, push: 3.0, tiltVelX: 3.2, spinY: 2.4, restitution: 0.16, friction: 0.8,
    limbFlail: 0.8, spread: 0.7 },
  dramatic_dramatic: { push: -1.2, tiltX: -1.25, sinkY: -0.9, headPitch: -0.5, limbFlail: 0.25, spread: 1.1 },
  sniper_flip: { lift: 1.4, push: -2.6, tiltVelX: -3.2, spinY: 1.8, restitution: 0.16, friction: 0.8,
    limbFlail: 0.7, spread: 0.6 },
  stumble_twist: { push: 1.0, spinY: 2.2, tiltX: 1.25, sinkY: -0.85, wobble: 0.2, wobbleTime: 0.7,
    limbFlail: 0.5 },
};

function finite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function zeroLimb() {
  return { x: 0, y: 0, z: 0 };
}

function zeroLimbs() {
  return {
    head: zeroLimb(), body: zeroLimb(),
    armL: zeroLimb(), armR: zeroLimb(),
    legL: zeroLimb(), legR: zeroLimb(),
  };
}

function motionOf(styleId) {
  const style = DEATH_STYLES[styleId];
  const m = MOTION[styleId] ?? {};
  return {
    lift: m.lift ?? 0,
    push: m.push ?? 1,
    restitution: m.restitution ?? 0.18,
    friction: m.friction ?? 0.7,
    drag: m.drag ?? 0.5,
    spinY: m.spinY ?? 0,
    tiltX: m.tiltX ?? 1.3,
    tiltZ: m.tiltZ ?? 0,
    tiltVelX: m.tiltVelX ?? 0,
    tiltVelZ: m.tiltVelZ ?? 0,
    sinkY: m.sinkY ?? -0.8,
    limbFlail: m.limbFlail ?? 0.35,
    headPitch: m.headPitch ?? 0,
    spread: m.spread ?? 0.25,
    wobble: m.wobble ?? 0,
    wobbleTime: m.wobbleTime ?? 0,
    shakeTime: m.shakeTime ?? 0,
    shakeHz: m.shakeHz ?? 12,
    shakeAmp: m.shakeAmp ?? 0,
    ragdoll: Boolean(style.ragdoll),
    duration: style.duration,
  };
}

export function pickDeathStyle(options = {}, rng = Math.random) {
  const cause = options.cause ?? 'gun';
  const head = Boolean(options.head);
  const knock = finite(options.knock, 4);

  const pool = DEATH_STYLE_IDS.filter((id) => {
    const style = DEATH_STYLES[id];
    if (head) return Boolean(style.headshotOnly);
    if (style.headshotOnly) return false;
    return style.causes.includes(cause);
  });
  const ids = pool.length ? pool : [FALLBACK_STYLE];

  const weights = ids.map((id) => {
    const style = DEATH_STYLES[id];
    let w = style.weight ?? 1;
    // 強い一撃ほど「低く転がって重く落ちる」ラグドール系へ寄せる。弱い一撃では崩れ落ち系を優先。
    if (knock >= 7) w *= style.ragdoll ? 8 : 0.7;
    else if (knock <= 2) w *= style.ragdoll ? 0.35 : 1.6;
    return w;
  });
  const total = weights.reduce((sum, w) => sum + w, 0);

  let roll = finite(rng(), 0);
  roll = clamp(roll, 0, 1 - Number.EPSILON) * total;
  for (let i = 0; i < ids.length; i++) {
    roll -= weights[i];
    if (roll < 0) return ids[i];
  }
  return ids[ids.length - 1];
}

export function createDeathAnim(options = {}, rng = Math.random) {
  const styleId = DEATH_STYLES[options.styleId] ? options.styleId : pickDeathStyle(options, rng);
  const style = DEATH_STYLES[styleId];
  const motion = motionOf(styleId);

  const yaw = finite(options.yaw, 0);
  const groundY = finite(options.groundY, 0);
  const y = Math.max(finite(options.y, 0), groundY);
  const knock = clamp(finite(options.knock, 4), 0, 24);
  const knockMul = clamp(knock / 5, 0.4, 2.2);

  let dirX = finite(options.dirX, 0);
  let dirZ = finite(options.dirZ, 0);
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-6) {
    // 方向未指定ならキャラクターの前方向へ
    dirX = -Math.sin(yaw);
    dirZ = -Math.cos(yaw);
  } else {
    dirX /= len;
    dirZ /= len;
  }

  return {
    styleId,
    style,
    motion,
    groundY,
    knock,
    dirX,
    dirZ,
    pos: { x: finite(options.x, 0), y, z: finite(options.z, 0) },
    vel: {
      x: dirX * motion.push * knockMul,
      y: motion.lift * clamp(knockMul, 0.6, 1.8),
      z: dirZ * motion.push * knockMul,
    },
    yaw,
    // 回転は「勢いよく転がる」範囲に頭打ちする（高 knock でも独楽のように回らない）
    spinY: clamp(motion.spinY * (motion.ragdoll ? clamp(knockMul, 0.7, 1.6) : 1), -MAX_TUMBLE, MAX_TUMBLE),
    innerRot: { x: 0, y: 0, z: 0 },
    tiltVel: {
      x: clamp(motion.tiltVelX * knockMul, -MAX_TUMBLE, MAX_TUMBLE),
      z: clamp(motion.tiltVelZ * clamp(knockMul, 0.7, 1.6), -MAX_TUMBLE, MAX_TUMBLE),
    },
    innerOffsetY: 0,
    limbs: zeroLimbs(),
    limbKick: 0,
    age: 0,
    bounces: 0,
    settledT: 0,
    done: false,
    alpha: 1,
    maxTime: style.duration + 3,
  };
}

function poseOf(anim) {
  return {
    pos: { x: anim.pos.x, y: anim.pos.y, z: anim.pos.z },
    yaw: anim.yaw,
    innerRot: { x: anim.innerRot.x, y: anim.innerRot.y, z: anim.innerRot.z },
    innerOffsetY: anim.innerOffsetY,
    limbs: {
      head: { ...anim.limbs.head },
      body: { ...anim.limbs.body },
      armL: { ...anim.limbs.armL },
      armR: { ...anim.limbs.armR },
      legL: { ...anim.limbs.legL },
      legR: { ...anim.limbs.legR },
    },
    bounces: anim.bounces,
    done: anim.done,
    alpha: anim.alpha,
  };
}

function easeLimbs(anim, step) {
  const m = anim.motion;
  const t = anim.age;
  const shaking = m.shakeTime > 0 && t < m.shakeTime;
  const jitter = shaking ? Math.sin(t * Math.PI * 2 * m.shakeHz) * m.shakeAmp : 0;
  const amp = m.limbFlail * Math.exp(-0.55 * t) + anim.limbKick * 0.8;
  const spread = m.spread;

  const targets = {
    head: {
      x: m.headPitch + Math.sin(t * 8.4) * amp * 0.5 + jitter * 0.6,
      y: Math.sin(t * 3.3) * amp * 0.3,
      z: Math.sin(t * 5.7) * amp * 0.4 + jitter,
    },
    body: { x: 0, y: 0, z: Math.sin(t * 4.1) * amp * 0.15 },
    armL: {
      x: spread + Math.sin(t * 7.1) * amp,
      y: spread * 0.5,
      z: -spread * 1.1 - Math.sin(t * 6.3) * amp * 0.6 + jitter * 0.8,
    },
    armR: {
      x: spread + Math.sin(t * 6.7 + 1.7) * amp,
      y: -spread * 0.5,
      z: spread * 1.1 + Math.sin(t * 7.9) * amp * 0.6 - jitter * 0.8,
    },
    legL: {
      x: -Math.sin(t * 6.1) * amp * 0.8,
      y: 0,
      z: 0.12 + Math.sin(t * 5.2) * amp * 0.4,
    },
    legR: {
      x: Math.sin(t * 5.6 + 0.9) * amp * 0.8,
      y: 0,
      z: -0.12 - Math.sin(t * 6.6) * amp * 0.4,
    },
  };

  const k = Math.min(1, (shaking ? 40 : 16) * step);
  for (const key of Object.keys(targets)) {
    const cur = anim.limbs[key];
    const goal = targets[key];
    cur.x += (goal.x - cur.x) * k;
    cur.y += (goal.y - cur.y) * k;
    cur.z += (goal.z - cur.z) * k;
  }
}

export function stepDeathAnim(anim, dt) {
  if (!anim || !anim.motion) return null;
  if (anim.done) {
    anim.alpha = 0;
    return poseOf(anim);
  }

  const step = clamp(finite(dt, 0), 0, MAX_STEP);
  if (step === 0) return poseOf(anim);

  const m = anim.motion;
  anim.age += step;

  // ── 重力・空気抵抗・移動 ──────────────────────────
  const airborne = anim.pos.y > anim.groundY + 1e-6 || anim.vel.y > 0;
  if (airborne) anim.vel.y -= GRAVITY * step;
  const drag = Math.max(0, 1 - m.drag * step);
  anim.vel.x *= drag;
  anim.vel.z *= drag;

  anim.pos.x += anim.vel.x * step;
  anim.pos.z += anim.vel.z * step;
  anim.pos.y += anim.vel.y * step;

  const grounded = anim.pos.y <= anim.groundY + 1e-6;
  if (grounded) {
    anim.pos.y = anim.groundY;
    if (anim.vel.y < -1.4) {
      // 着地バウンド（水平は摩擦で減速、回転も減衰）
      anim.vel.y = -anim.vel.y * m.restitution;
      anim.vel.x *= m.friction;
      anim.vel.z *= m.friction;
      anim.spinY *= 0.55;
      anim.tiltVel.x *= 0.5;
      anim.tiltVel.z *= 0.5;
      anim.limbKick = Math.min(1, anim.limbKick + 0.8);
      anim.bounces += 1;
    } else {
      anim.vel.y = 0;
      const decay = Math.max(0, 1 - m.friction * step * 6);
      anim.vel.x *= decay;
      anim.vel.z *= decay;
      const spinDecay = Math.max(0, 1 - 8 * step);
      anim.spinY *= spinDecay;
      anim.tiltVel.x *= spinDecay;
      anim.tiltVel.z *= spinDecay;
    }
  }
  anim.limbKick *= Math.max(0, 1 - 6 * step);

  // ── 姿勢（体の傾き） ──────────────────────────────
  if (m.ragdoll) {
    anim.yaw += anim.spinY * step;
    anim.innerRot.x += anim.tiltVel.x * step;
    anim.innerRot.z += anim.tiltVel.z * step;

    // 地面に寝た体はそれ以上は回らない（バレリーナ回転を防ぐ重い接地）
    const lyingLimit = Math.PI / 2;
    if (Math.abs(anim.innerRot.x) > lyingLimit) {
      anim.innerRot.x = Math.sign(anim.innerRot.x) * lyingLimit;
      anim.tiltVel.x = 0;
    }
    if (Math.abs(anim.innerRot.z) > lyingLimit) {
      anim.innerRot.z = Math.sign(anim.innerRot.z) * lyingLimit;
      anim.tiltVel.z = 0;
    }

    // 接地して勢いが落ちたら、回った軸のまま横たわり姿勢へ寄せる
    if (grounded && Math.hypot(anim.vel.x, anim.vel.z) < 2) {
      const k = Math.min(1, 5 * step);
      if (Math.abs(anim.innerRot.x) >= Math.abs(anim.innerRot.z)) {
        const targetX = (anim.innerRot.x >= 0 ? 1 : -1) * lyingLimit;
        anim.innerRot.x += (targetX - anim.innerRot.x) * k;
        anim.innerRot.z += (0 - anim.innerRot.z) * k;
      } else {
        const targetZ = (anim.innerRot.z >= 0 ? 1 : -1) * lyingLimit;
        anim.innerRot.z += (targetZ - anim.innerRot.z) * k;
        anim.innerRot.x += (0 - anim.innerRot.x) * k;
      }
    }
  } else {
    const progress = clamp(anim.age / Math.max(0.001, m.duration), 0, 1);
    const e = 1 - (1 - progress) ** 3;
    let wobble = 0;
    if (m.wobble > 0 && anim.age < m.wobbleTime) {
      wobble = Math.sin(anim.age * 24) * m.wobble * (1 - anim.age / m.wobbleTime);
    }
    anim.innerRot.x = m.tiltX * e + wobble * 0.6;
    anim.innerRot.z = m.tiltZ * e + wobble;
    anim.innerOffsetY = m.sinkY * e;
    if (anim.age < m.duration) anim.yaw += anim.spinY * step;

    // 感電の痙攣（前半だけ高周波でブルブル）
    if (m.shakeTime > 0 && anim.age < m.shakeTime) {
      anim.innerRot.z += Math.sin(anim.age * Math.PI * 2 * m.shakeHz) * m.shakeAmp;
    }
  }

  easeLimbs(anim, step);

  // ── 静止判定・フェードアウト ──────────────────────
  const speed = Math.hypot(anim.vel.x, anim.vel.z) + Math.abs(anim.vel.y)
    + Math.abs(anim.spinY) + Math.abs(anim.tiltVel.x) + Math.abs(anim.tiltVel.z);
  const poseDone = m.ragdoll ? speed < 0.3 : anim.age >= m.duration;

  if (grounded && poseDone) anim.settledT += step;
  else anim.settledT = 0;

  anim.alpha = clamp(1 - anim.settledT / SETTLE_TIME, 0, 1);
  if (anim.settledT >= SETTLE_TIME || anim.age >= anim.maxTime) {
    anim.done = true;
    anim.alpha = 0;
  }

  return poseOf(anim);
}
