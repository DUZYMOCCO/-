// ステルスフィニッシュ（近接暗殺モーション）の状態管理。
// Three.js 非依存の純データ。survivor.glb の完全ペア同期クリップ（60fps 新規3技＋ジャーマン2種）を
// 武器種ごとに選出し、発動 → 予備合図（膝蹴り等）→ ヒット確定 → 完了 までを進行させる。
// 女山賊や段差上などペアクリップ非対応時のみ、例外フォールバック枠へ安全に退避する。

const GERMAN_DURATION = 98 / 24;
const GERMAN_HIT = 64 / 98;
const ALL_WEAPONS = ['stick', 'bat', 'hammer', 'katana'];
const BLUNT_WEAPONS = ['stick', 'bat', 'hammer'];

export const STEALTH_FINISHES = Object.freeze({
  // ── 60fps 完全ペア同期（実戦の標準抽選プール：5本のみ）──────────────
  choke: {
    id: 'choke',
    clip: 'StealthKill_ChokePair',
    victimClip: 'StealthVictim_ChokePair',
    name: '背後絞め落とし',
    duration: 2.20,
    hitAt: 0.72,
    pairedPose: Object.freeze({ x: 0.2300, z: -0.8400 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  skull: {
    id: 'skull',
    clip: 'StealthKill_SkullPair',
    victimClip: 'StealthVictim_SkullPair',
    name: '膝蹴り・後頭部強打',
    duration: 1.55,
    cueAt: 0.24,
    hitAt: 0.58,
    pairedPose: Object.freeze({ x: 0.0300, z: -0.8400 }),
    hideWeapon: false,
    weapons: BLUNT_WEAPONS,
  },
  throat: {
    id: 'throat',
    clip: 'StealthKill_ThroatPair',
    victimClip: 'StealthVictim_ThroatPair',
    name: '肩押さえ・首元一閃',
    duration: 1.45,
    hitAt: 0.44,
    pairedPose: Object.freeze({ x: -0.1800, z: -0.9000 }),
    hideWeapon: false,
    weapons: ['katana'],
  },
  // 移植元のペア軌道から計測した、共通原点に対する最終骨盤位置（glTF X/Z）。
  german: {
    id: 'german',
    clip: 'StealthKill_GermanRelease',
    victimClip: 'StealthVictim_GermanRelease',
    name: '投げっぱなしジャーマン',
    duration: GERMAN_DURATION,
    hitAt: GERMAN_HIT,
    pairedPose: Object.freeze({ x: 0.0196, z: 0.7353 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  german_hold: {
    id: 'german_hold',
    clip: 'StealthKill_GermanHold',
    victimClip: 'StealthVictim_GermanHold',
    name: 'ジャーマンスープレックス・ホールド',
    duration: GERMAN_DURATION,
    hitAt: GERMAN_HIT,
    pairedPose: Object.freeze({ x: 0.1312, z: 0.6916 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  // ── 例外フォールバック（女山賊・大きな段差などペア非対応時のみ選出）──
  fallback_choke: {
    id: 'fallback_choke',
    clip: 'StealthKill_Choke',
    name: '背後絞め落とし',
    duration: 1.05,
    hitAt: 0.55,
    hideWeapon: true,
    fallbackOnly: true,
    weapons: ALL_WEAPONS,
  },
  fallback_skull: {
    id: 'fallback_skull',
    clip: 'StealthKill_Skull',
    name: '後頭部強打',
    duration: 0.95,
    hitAt: 0.48,
    fallbackOnly: true,
    weapons: BLUNT_WEAPONS,
  },
  fallback_throat: {
    id: 'fallback_throat',
    clip: 'StealthKill_Throat',
    name: '首元一閃',
    duration: 0.92,
    hitAt: 0.46,
    fallbackOnly: true,
    weapons: ['katana'],
  },
});

export const STEALTH_FINISH_IDS = Object.freeze(Object.keys(STEALTH_FINISHES));

/**
 * 装備中の近接武器に合う技を 1 つ抽選する（直前と同じ技は候補が複数あるときだけ避ける）。
 * - canUsePairedPose=true : 完全ペア同期の 5 本のみから選出（旧単体モーションは出ない）。
 * - canUsePairedPose=false: ペア非対応の敵（女山賊・段差）用にフォールバック枠から選出。
 */
export function pickStealthFinish(weaponId = 'stick', lastId = null, rng = Math.random, canUsePairedPose = true) {
  const all = STEALTH_FINISH_IDS.map((id) => STEALTH_FINISHES[id])
    .filter((def) => (canUsePairedPose ? Boolean(def.pairedPose) && !def.fallbackOnly : !def.pairedPose));
  let pool = all.filter((def) => def.weapons.includes(weaponId));
  if (!pool.length) pool = all; // 未知の武器IDは対象プール全種から選ぶ
  if (pool.length > 1 && lastId) {
    const rest = pool.filter((def) => def.id !== lastId);
    if (rest.length) pool = rest;
  }
  const raw = Number(rng?.());
  const t = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
  return pool[Math.floor(t * pool.length)];
}

export function createStealthFinishState() {
  return { active: null, lastId: null };
}

/** 暗殺モーションを開始する。進行中・対象なし・対象が死亡済みなら null。 */
export function beginStealthFinish(state, target, weaponId = 'stick', rng = Math.random, canUsePairedPose = true) {
  if (!state || state.active || !target || !target.alive) return null;
  const def = pickStealthFinish(weaponId, state.lastId, rng, canUsePairedPose);
  if (!def) return null;
  state.lastId = def.id;
  state.active = { ...def, target, elapsed: 0, progress: 0, struck: false, cued: false };
  return state.active;
}

/**
 * 進行を 1 フレーム分進める。hitAt をまたいだ瞬間だけ strikeNow が true、
 * cueAt（膝蹴り等の予備ヒット）をまたいだ瞬間だけ cueNow が true。
 * @returns {{active:boolean, strikeNow:boolean, cueNow:boolean, done:boolean, clip:string|null, name:string|null, progress:number,
 *   target:object|null, id:string|null, victimClip:string|null, hideWeapon:boolean, backOffset:number, pairedPose:object|null}}
 */
export function stepStealthFinish(state, dt) {
  const def = state?.active;
  if (!def) {
    return {
      active: false, strikeNow: false, cueNow: false, done: false, clip: null, name: null, progress: 0, target: null,
      id: null, victimClip: null, hideWeapon: false, backOffset: 0, pairedPose: null,
    };
  }
  def.elapsed += Math.max(0, Math.min(0.1, dt || 0));
  const duration = Math.max(1e-4, def.duration || 0);
  const progress = def.elapsed + 1e-9 >= duration ? 1 : def.elapsed / duration;
  def.progress = progress;
  const cueNow = !def.cued && Number.isFinite(def.cueAt) && progress + 1e-9 >= def.cueAt;
  if (cueNow) def.cued = true;
  const strikeNow = !def.struck && progress + 1e-9 >= def.hitAt;
  if (strikeNow) def.struck = true;
  const done = progress >= 1;
  if (done) state.active = null;
  return {
    active: !done, strikeNow, cueNow, done, clip: def.clip, name: def.name, progress, target: def.target,
    id: def.id, victimClip: def.victimClip || null, hideWeapon: Boolean(def.hideWeapon), backOffset: def.backOffset || 0,
    pairedPose: def.pairedPose || null,
  };
}
