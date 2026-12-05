// 被弾リアクションの状態遷移（純データ）。
// 敵・主人公の見た目クリップ名と、ダウン中のフェーズ進行・追い打ち・無敵時間を一元管理する。
//
// クリップ（survivor.glb / 女山賊の手続きポーズ共通の名前）:
//   HurtLight 0.35s / HurtHeavy 0.55s / Knockdown 0.75s / PainHold 1.2s(loop) / Getup 0.75s
//   近接精密3段（非ダウン専用）: HurtHoriz 0.42s / HurtDiag 0.48s / HurtCrush 0.62s

export const HURT_CLIP = Object.freeze({
  light: 'HurtLight',
  heavy: 'HurtHeavy',
  h: 'HurtHoriz',
  diag: 'HurtDiag',
  v: 'HurtCrush',
});
export const HURT_DURATION = Object.freeze({
  HurtLight: 0.35,
  HurtHeavy: 0.55,
  HurtHoriz: 0.42,
  HurtDiag: 0.48,
  HurtCrush: 0.62,
});
export const PAIN_PHASES = Object.freeze([
  Object.freeze({ phase: 'knockdown', clip: 'Knockdown', duration: 0.65 }),
  Object.freeze({ phase: 'pain', clip: 'PainHold', duration: 0.9 }),
  Object.freeze({ phase: 'getup', clip: 'Getup', duration: 0.65 }),
]);
export const PAIN_TOTAL = PAIN_PHASES.reduce((n, p) => n + p.duration, 0);
export const PAIN_EXTEND_STEP = 0.25;
export const PAIN_EXTEND_MAX = 0.75;
export const DOWNED_DMG_MUL = 1.4;
export const KNOCKDOWN_IMMUNE_SEC = 1.2;
// ダウンさせる条件：押し込み 1.5 以上、かつ体力の 30% 以上のダメージ。
// 小口径の連射・散弾の1粒・軽い打撃ではバタバタ倒れず、のけぞりで踏ん張る。
export const KNOCKDOWN_MIN_KNOCK = 1.5;
export const KNOCKDOWN_DMG_SHARE = 0.3;

// のけぞり・ダウン中の地面摩擦。原作 game.js の slideZombie が exp(-7*dt) で減衰させるのに
// 加えて、こちらでも exp(-12*dt) で落とす。2.0m/s の被弾なら 10cm 前後で止まる＝
// 一歩踏ん張った手応えになり、氷の上を滑るような後退にならない。
export const KNOCK_FRICTION_RATE = 12;

/**
 * 生存敵のノックバック速度（kvx / kvz）を強い地面摩擦で減衰させる。
 * @returns {number} 実際に掛けた減衰係数
 */
export function stepKnockbackFriction(entity, dt, rate = KNOCK_FRICTION_RATE) {
  if (!entity) return 1;
  const step = Math.max(0, num(dt));
  if (step <= 0) return 1;
  const k = Math.exp(-Math.max(0, num(rate, KNOCK_FRICTION_RATE)) * step);
  entity.kvx = num(entity.kvx) * k;
  entity.kvz = num(entity.kvz) * k;
  if (Math.abs(entity.kvx) + Math.abs(entity.kvz) < 0.05) {
    entity.kvx = 0;
    entity.kvz = 0;
  }
  return k;
}

const num = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

/**
 * 1発のヒットの重さを見る。返り値は 'light' | 'heavy' | 'knockdown'。
 * ダウンは「強い一撃」だけに限定する：軽い攻撃や普通の打撃はのけぞり（heavy）で済ませ、
 * フィニッシャー・爆風・強いノックバック＋相応のダメージが揃ったときだけズシンと倒す。
 * @param {{dmg?:number,maxHp?:number,head?:boolean,heavy?:boolean,knock?:number,finisher?:boolean,blast?:boolean,precisionStyle?:string|null}} hit
 */
export function classifyHit({ dmg = 0, maxHp = 100, head = false, heavy = false, knock = 0, finisher = false, blast = false, precisionStyle = null } = {}) {
  if (precisionStyle === 'h' || precisionStyle === 'diag' || precisionStyle === 'v') {
    return precisionStyle === 'v' ? 'heavy' : 'light';
  }
  const damage = Math.max(0, num(dmg));
  const hp = Math.max(1, num(maxHp, 100));
  const knocked = Math.max(0, num(knock));
  const hard = Boolean(head || heavy || finisher || blast) || damage >= hp * 0.22;
  // 押し込みが弱い打撃、または体力バーに対して浅いダメージでは倒さない
  const floorsTarget = knocked >= KNOCKDOWN_MIN_KNOCK && damage >= hp * KNOCKDOWN_DMG_SHARE;
  if (hard && (blast || finisher || floorsTarget)) return 'knockdown';
  return hard ? 'heavy' : 'light';
}

/** ダウン開始。anchor はその場に留めるための位置。 */
export function startPainState(x = 0, z = 0, y = 0) {
  return { phase: 'knockdown', t: 0, x: num(x), z: num(z), y: num(y), extraPain: 0, dustEmitted: false };
}

function phaseDurations(state) {
  const extra = Math.min(PAIN_EXTEND_MAX, Math.max(0, num(state?.extraPain)));
  return [PAIN_PHASES[0].duration, PAIN_PHASES[1].duration + extra, PAIN_PHASES[2].duration];
}

/**
 * ダウン中の pain フェーズを延長する（1回のダウンで最大 +0.75s まで）。
 * knockdown / getup 中は延長しない。返り値は実際に延びた秒数。
 */
export function extendPain(state, add = PAIN_EXTEND_STEP) {
  if (!state || state.phase !== 'pain') return 0;
  const cur = Math.max(0, num(state.extraPain));
  const room = Math.max(0, PAIN_EXTEND_MAX - cur);
  const delta = Math.min(room, Math.max(0, num(add)));
  state.extraPain = cur + delta;
  return delta;
}

/**
 * 追い打ちダメージ倍率。knockdown 後半（進行率 >= 0.5）〜 pain 中のみ 1.4 倍。
 */
export function downedDamageMultiplier(entity) {
  const st = entity?.painState;
  if (!st) return 1;
  if (st.phase === 'pain') return DOWNED_DMG_MUL;
  if (st.phase === 'knockdown') {
    const kdDur = PAIN_PHASES[0].duration;
    if (num(st.t) >= kdDur * 0.5) return DOWNED_DMG_MUL;
  }
  return 1;
}

/**
 * knockdown の着地（進行率 >= 0.8）を1回だけ検知して true を返す（土煙トリガ用）。
 */
export function consumeLandingDust(entity) {
  const st = entity?.painState;
  if (!st || st.dustEmitted) return false;
  const kdDur = PAIN_PHASES[0].duration;
  if (num(st.t) >= kdDur * 0.8) {
    st.dustEmitted = true;
    return true;
  }
  return false;
}

/**
 * ダウン状態を進める。終わったら done=true（呼び出し側で painState を消す）。
 * @returns {{clip:string|null, progress:number, done:boolean, phase:string}}
 */
export function advancePainState(state, dt) {
  if (!state) return { clip: null, progress: 0, done: true, phase: 'none' };
  const step = Math.max(0, num(dt));
  const durs = phaseDurations(state);
  const total = durs[0] + durs[1] + durs[2];
  const rawT = num(state.t) + step;
  let rem = rawT;
  let index = 0;
  while (index < PAIN_PHASES.length && rem >= durs[index]) {
    rem -= durs[index];
    index += 1;
  }
  if (index >= PAIN_PHASES.length) {
    state.t = total;
    state.phase = 'done';
    return { clip: null, progress: 1, done: true, phase: 'done' };
  }
  const phase = PAIN_PHASES[index];
  state.phase = phase.phase;
  state.t = rawT;
  return { clip: phase.clip, progress: Math.min(1, rem / durs[index]), done: false, phase: phase.phase };
}

/**
 * 近接精密3段（h/diag/v）の非ダウン専用リアクションを直接適用する。
 */
export function applyPrecisionHitReaction(entity, style = 'h') {
  if (!entity) return { kind: 'light', extended: 0 };
  if (entity.painState && entity.painState.phase !== 'done') {
    const extended = style === 'v' ? extendPain(entity.painState, PAIN_EXTEND_STEP) : 0;
    return { kind: style === 'v' ? 'heavy' : 'light', extended };
  }
  const clip = HURT_CLIP[style] || HURT_CLIP.h;
  entity.hurtKind = clip;
  entity.hurtT = HURT_DURATION[clip] || 0.42;
  return { kind: style === 'v' ? 'heavy' : 'light', clip, extended: 0 };
}

/**
 * 敵への被弾リアクションを適用する。
 * - 近接精密3段（precisionStyle: 'h' | 'diag' | 'v'）はダウンさせず専用クリップを再生する。
 * - すでにダウン中なら巻き戻さず、pain 中のダウン級ヒットのみ extendPain(+0.25s) する。
 * - 起き上がり後 1.2s 以内のダウン級ヒットは 'heavy' へ格下げする。
 */
export function applyHitReaction(entity, hit = {}) {
  if (!entity) return { kind: 'light', extended: 0 };
  if (hit.precisionStyle === 'h' || hit.precisionStyle === 'diag' || hit.precisionStyle === 'v') {
    return applyPrecisionHitReaction(entity, hit.precisionStyle);
  }
  let kind = classifyHit(hit);
  if (entity.painState && entity.painState.phase !== 'done') {
    const extended = kind === 'knockdown' ? extendPain(entity.painState, PAIN_EXTEND_STEP) : 0;
    return { kind, extended };
  }
  if (kind === 'knockdown' && num(entity.knockdownImmuneT) > 0) {
    kind = 'heavy';
  }
  if (kind === 'knockdown') {
    entity.painState = startPainState(entity.x, entity.z, entity.y || 0);
    entity.hurtT = 0;
  } else {
    entity.hurtKind = kind === 'heavy' ? HURT_CLIP.heavy : HURT_CLIP.light;
    entity.hurtT = kind === 'heavy' ? HURT_DURATION.HurtHeavy : HURT_DURATION.HurtLight;
  }
  return { kind, extended: 0 };
}

/**
 * 敵の今フレームの見た目クリップを決める。
 * @returns {{clip:string, progress:number}|null}
 */
export function reactionClip(entity, dt = 0) {
  if (!entity) return null;
  const step = Math.max(0, num(dt));
  if (num(entity.knockdownImmuneT) > 0) {
    entity.knockdownImmuneT = Math.max(0, num(entity.knockdownImmuneT) - step);
  }
  if (entity.painState) {
    const r = advancePainState(entity.painState, step);
    if (r.done) {
      entity.painState = null;
      entity.knockdownImmuneT = KNOCKDOWN_IMMUNE_SEC;
      return null;
    }
    return r.clip ? { clip: r.clip, progress: r.progress } : null;
  }
  const hurtT = num(entity.hurtT);
  if (hurtT > 0) {
    entity.hurtT = Math.max(0, hurtT - step);
    const clip = HURT_DURATION[entity.hurtKind] ? entity.hurtKind : HURT_CLIP.light;
    const full = HURT_DURATION[clip] || 0.35;
    return { clip, progress: Math.min(1, 1 - entity.hurtT / full) };
  }
  return null;
}

/** 主人公の被弾クリップ（非スイング時のみ使う）。 */
export function playerReactionClip(game, dt = 0) {
  const t = num(game?.playerHurtT);
  if (t <= 0) return null;
  game.playerHurtT = Math.max(0, t - Math.max(0, num(dt)));
  const heavy = game.playerHurtKind === 'HurtHeavy';
  const full = heavy ? 0.36 : 0.24;
  return { clip: heavy ? HURT_CLIP.heavy : HURT_CLIP.light, progress: Math.min(1, 1 - game.playerHurtT / full) };
}
