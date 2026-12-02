// 被弾リアクションの状態遷移（純データ）。
// 敵・主人公の見た目クリップ名と、ダウン中のフェーズ進行をここで一元管理する。
//
// クリップ（survivor.glb / 女山賊の手続きポーズ共通の名前）:
//   HurtLight 0.35s / HurtHeavy 0.55s / Knockdown 0.75s / PainHold 1.2s(loop) / Getup 0.75s

export const HURT_CLIP = Object.freeze({ light: 'HurtLight', heavy: 'HurtHeavy' });
export const PAIN_PHASES = Object.freeze([
  Object.freeze({ phase: 'knockdown', clip: 'Knockdown', duration: 0.65 }),
  Object.freeze({ phase: 'pain', clip: 'PainHold', duration: 0.9 }),
  Object.freeze({ phase: 'getup', clip: 'Getup', duration: 0.65 }),
]);
export const PAIN_TOTAL = PAIN_PHASES.reduce((n, p) => n + p.duration, 0);

const num = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

/**
 * 1発のヒットの重さを見る。返り値は 'light' | 'heavy' | 'knockdown'。
 * @param {{dmg?:number,maxHp?:number,head?:boolean,heavy?:boolean,knock?:number,finisher?:boolean,blast?:boolean}} hit
 */
export function classifyHit({ dmg = 0, maxHp = 100, head = false, heavy = false, knock = 0, finisher = false, blast = false } = {}) {
  const damage = Math.max(0, num(dmg));
  const hp = Math.max(1, num(maxHp, 100));
  const knocked = Math.max(0, num(knock));
  const hard = Boolean(head || heavy || finisher || blast) || damage >= hp * 0.22;
  if (hard && (knocked >= 1.5 || blast || finisher)) return 'knockdown';
  return hard ? 'heavy' : 'light';
}

/** ダウン開始。anchor はその場に留めるための位置。 */
export function startPainState(x = 0, z = 0, y = 0) {
  return { phase: 'knockdown', t: 0, x: num(x), z: num(z), y: num(y) };
}

/**
 * ダウン状態を進める。終わったら done=true（呼び出し側で painState を消す）。
 * @returns {{clip:string|null, progress:number, done:boolean, phase:string}}
 */
export function advancePainState(state, dt) {
  if (!state) return { clip: null, progress: 0, done: true, phase: 'none' };
  const step = Math.max(0, num(dt));
  let t = num(state.t) + step;
  let index = 0;
  while (index < PAIN_PHASES.length && t >= PAIN_PHASES[index].duration) {
    t -= PAIN_PHASES[index].duration;
    index += 1;
  }
  if (index >= PAIN_PHASES.length) {
    state.t = PAIN_TOTAL;
    state.phase = 'done';
    return { clip: null, progress: 1, done: true, phase: 'done' };
  }
  const phase = PAIN_PHASES[index];
  state.phase = phase.phase;
  state.t = PAIN_TOTAL - PAIN_PHASES.slice(index).reduce((n, p) => n + p.duration, 0) + t;
  return { clip: phase.clip, progress: Math.min(1, t / phase.duration), done: false, phase: phase.phase };
}

/**
 * 敵の今フレームの見た目クリップを決める。
 * @returns {{clip:string, progress:number}|null}
 */
export function reactionClip(entity, dt = 0) {
  if (!entity) return null;
  if (entity.painState) {
    const r = advancePainState(entity.painState, dt);
    return r.clip ? { clip: r.clip, progress: r.progress } : null;
  }
  const hurtT = num(entity.hurtT);
  if (hurtT > 0) {
    entity.hurtT = Math.max(0, hurtT - Math.max(0, num(dt)));
    const clip = entity.hurtKind === 'HurtHeavy' ? HURT_CLIP.heavy : HURT_CLIP.light;
    const full = clip === 'HurtHeavy' ? 0.55 : 0.35;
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
