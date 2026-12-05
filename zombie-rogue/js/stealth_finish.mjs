// ステルスフィニッシュ（近接暗殺モーション）の状態管理。
// Three.js 非依存の純データ。survivor.glb の StealthKill_* クリップを武器種ごとに
// 選出し、発動 → ヒット確定 → 完了 までを elapsed で滑らかに進行させる。

const GERMAN_DURATION = 98 / 24;
const GERMAN_HIT = 64 / 98;
const GERMAN_WEAPONS = ['stick', 'bat', 'hammer', 'katana'];

export const STEALTH_FINISHES = Object.freeze({
  backstab: { id: 'backstab', clip: 'StealthKill_Backstab', name: '背後急所突き', duration: 0.90, hitAt: 0.45, weapons: ['stick', 'bat', 'katana'] },
  throat: { id: 'throat', clip: 'StealthKill_Throat', name: '首元一閃', duration: 0.92, hitAt: 0.46, weapons: ['katana', 'stick', 'bat'] },
  choke: { id: 'choke', clip: 'StealthKill_Choke', name: '背後絞め落とし', duration: 1.05, hitAt: 0.55, weapons: ['stick', 'bat', 'hammer', 'katana'] },
  sweep: { id: 'sweep', clip: 'StealthKill_Sweep', name: '足払い追撃', duration: 0.95, hitAt: 0.54, weapons: ['stick', 'bat', 'hammer', 'katana'] },
  skull: { id: 'skull', clip: 'StealthKill_Skull', name: '後頭部強打', duration: 0.95, hitAt: 0.48, weapons: ['hammer', 'bat', 'stick'] },
  iai: { id: 'iai', clip: 'StealthKill_Iai', name: '居合抜き', duration: 0.88, hitAt: 0.42, weapons: ['katana', 'stick'] },
  // 頭を押さえて痛がらせたまま投げ落とす（引用元 chokeslam_v2c。投げ手が受け手の頭を掴む）
  headlock: {
    id: 'headlock',
    clip: 'StealthKill_Headlock',
    victimClip: 'StealthVictim_Headlock',
    name: '頭固め投げ',
    duration: 40 / 24,
    hitAt: 0.625,
    backOffset: 1.02,
    hideWeapon: true,
    weapons: ['stick', 'bat', 'hammer', 'katana'],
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
    weapons: GERMAN_WEAPONS,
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
    weapons: GERMAN_WEAPONS,
  },
});

export const STEALTH_FINISH_IDS = Object.freeze(Object.keys(STEALTH_FINISHES));

/** 装備中の近接武器に合う技を 1 つ抽選する（直前と同じ技は候補が複数あるときだけ避ける）。 */
export function pickStealthFinish(weaponId = 'stick', lastId = null, rng = Math.random, canUsePairedPose = true) {
  const all = STEALTH_FINISH_IDS.map((id) => STEALTH_FINISHES[id]).filter((def) => canUsePairedPose || !def.pairedPose);
  let pool = all.filter((def) => def.weapons.includes(weaponId));
  if (!pool.length) pool = all; // 未知の武器IDは全種から選ぶ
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
  state.active = { ...def, target, elapsed: 0, progress: 0, struck: false };
  return state.active;
}

/**
 * 進行を 1 フレーム分進める。hitAt をまたいだ瞬間だけ strikeNow が true。
 * @returns {{active:boolean, strikeNow:boolean, done:boolean, clip:string|null, name:string|null, progress:number,
 *   target:object|null, id:string|null, victimClip:string|null, hideWeapon:boolean, backOffset:number, pairedPose:object|null}}
 */
export function stepStealthFinish(state, dt) {
  const def = state?.active;
  if (!def) {
    return {
      active: false, strikeNow: false, done: false, clip: null, name: null, progress: 0, target: null,
      id: null, victimClip: null, hideWeapon: false, backOffset: 0, pairedPose: null,
    };
  }
  def.elapsed += Math.max(0, Math.min(0.1, dt || 0));
  const duration = Math.max(1e-4, def.duration || 0);
  const progress = def.elapsed + 1e-9 >= duration ? 1 : def.elapsed / duration;
  def.progress = progress;
  const strikeNow = !def.struck && progress + 1e-9 >= def.hitAt;
  if (strikeNow) def.struck = true;
  const done = progress >= 1;
  if (done) state.active = null;
  return {
    active: !done, strikeNow, done, clip: def.clip, name: def.name, progress, target: def.target,
    id: def.id, victimClip: def.victimClip || null, hideWeapon: Boolean(def.hideWeapon), backOffset: def.backOffset || 0,
    pairedPose: def.pairedPose || null,
  };
}
