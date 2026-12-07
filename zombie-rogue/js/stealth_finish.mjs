// ステルスフィニッシュ（近接暗殺モーション）の状態管理。
// Three.js 非依存の純データ。survivor.glb の完全ペア同期クリップ（60fps 新規3技＋ジャーマン2種）の
// 5本のみを武器種ごとに選出し、発動 → 予備合図（膝蹴り等）→ ヒット確定 → 完了 までを進行させる。
// 旧単体フォールバックモーションは廃止済み。

const GERMAN_DURATION = 98 / 24;
const GERMAN_HIT = 64 / 98;
const CHOKESLAM_DURATION = 88 / 24;
const CHOKESLAM_HIT = 56 / 88;
const POWERBOMB_DURATION = 88 / 24;
const POWERBOMB_HIT = 52 / 88;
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
    playerFreeAt: 76 / 98,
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
  chokeslam: {
    id: 'chokeslam',
    clip: 'StealthKill_Chokeslam',
    victimClip: 'StealthVictim_Chokeslam',
    name: 'チョークスラム',
    duration: CHOKESLAM_DURATION,
    hitAt: CHOKESLAM_HIT,
    playerFreeAt: 70 / 88,
    pairedPose: Object.freeze({ x: 0.4358, z: -0.4596 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  powerbomb_slam: {
    id: 'powerbomb_slam',
    clip: 'StealthKill_PowerbombSlam',
    victimClip: 'StealthVictim_PowerbombSlam',
    name: '叩きつけパワーボム',
    duration: POWERBOMB_DURATION,
    hitAt: POWERBOMB_HIT,
    playerFreeAt: 70 / 88,
    pairedPose: Object.freeze({ x: 0.0000, z: -1.0891 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  powerbomb_release: {
    id: 'powerbomb_release',
    clip: 'StealthKill_PowerbombRelease',
    victimClip: 'StealthVictim_PowerbombRelease',
    name: '投げっぱなしパワーボム',
    duration: POWERBOMB_DURATION,
    hitAt: POWERBOMB_HIT,
    playerFreeAt: 64 / 88,
    pairedPose: Object.freeze({ x: -0.0269, z: -1.4536 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  piledriver_prone: {
    id: 'piledriver_prone',
    clip: 'StealthKill_PiledriverProne',
    victimClip: 'StealthVictim_PiledriverProne',
    name: 'パイルドライバー（うつ伏せ）',
    duration: 100 / 24,
    hitAt: 56 / 100,
    playerFreeAt: 70 / 100,
    pairedPose: Object.freeze({ x: 0.0000, z: -1.1783 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  piledriver_supine: {
    id: 'piledriver_supine',
    clip: 'StealthKill_PiledriverSupine',
    victimClip: 'StealthVictim_PiledriverSupine',
    name: 'パイルドライバー（仰向け転がり）',
    duration: 110 / 24,
    hitAt: 56 / 110,
    playerFreeAt: 70 / 110,
    pairedPose: Object.freeze({ x: 0.0000, z: -1.4878 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  piledriver_prone_pain: {
    id: 'piledriver_prone_pain',
    clip: 'StealthKill_PiledriverPronePain',
    victimClip: 'StealthVictim_PiledriverPronePain',
    name: 'パイルドライバー（うつ伏せ悶絶）',
    duration: 148 / 24,
    hitAt: 56 / 148,
    playerFreeAt: 70 / 148,
    pairedPose: Object.freeze({ x: 0.0000, z: -1.1785 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
  piledriver_supine_pain: {
    id: 'piledriver_supine_pain',
    clip: 'StealthKill_PiledriverSupinePain',
    victimClip: 'StealthVictim_PiledriverSupinePain',
    name: 'パイルドライバー（仰向け悶絶）',
    duration: 158 / 24,
    hitAt: 56 / 158,
    playerFreeAt: 70 / 158,
    pairedPose: Object.freeze({ x: 0.0000, z: -1.4879 }),
    hideWeapon: true,
    weapons: ALL_WEAPONS,
  },
});

export const STEALTH_FINISH_IDS = Object.freeze(Object.keys(STEALTH_FINISHES));

/**
 * 装備中の近接武器に合う技を 1 つ抽選する（直前と同じ技は候補が複数あるときだけ避ける）。
 * 完全ペア同期の 5 本のみから選出する（旧単体モーションは廃止済み）。
 */
export function pickStealthFinish(weaponId = 'stick', lastId = null, rng = Math.random) {
  const all = STEALTH_FINISH_IDS.map((id) => STEALTH_FINISHES[id]);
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
export function beginStealthFinish(state, target, weaponId = 'stick', rng = Math.random) {
  if (!state || state.active || !target || !target.alive) return null;
  const def = pickStealthFinish(weaponId, state.lastId, rng);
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
      active: false, strikeNow: false, cueNow: false, done: false, playerFree: false, clip: null, name: null, progress: 0, target: null,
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
  // 投げ終わり後、相手が転がり／悶絶している間は主人公だけ先に移動・戦闘可能にする
  const playerFree = done || (Number.isFinite(def.playerFreeAt) && progress + 1e-9 >= def.playerFreeAt);
  if (done) state.active = null;
  return {
    active: !done, strikeNow, cueNow, done, playerFree, clip: def.clip, name: def.name, progress, target: def.target,
    id: def.id, victimClip: def.victimClip || null, hideWeapon: Boolean(def.hideWeapon), backOffset: def.backOffset || 0,
    pairedPose: def.pairedPose || null,
  };
}
