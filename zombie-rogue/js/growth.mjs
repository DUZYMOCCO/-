// キャラクター成長＆武器種別熟練システム（5時間ぶっ通しで最高ランク Lv.100 到達想定）
// 殴るほど筋力(STR)UP、殴られるほど防御・最大HP(TOUGH)UP、武器種ごとに熟練度UP。
// Three.js 非依存。

export const MAX_LEVEL = 100;

// 移動速度の上限（脚力の成長でどこまで速くなるか）
export const MAX_MOVE_SPEED_MUL = 1.55; // 通常移動の上限：+55%
export const MAX_SNEAK_SPEED_MUL = 1.65; // スニーク移動の上限：+65%

export const STAT_DEFS = Object.freeze({
  str: { id: 'str', name: '筋力', desc: '殴るほど上昇（近接威力・吹き飛ばしUP）' },
  tough: { id: 'tough', name: '頑丈さ', desc: '殴られるほど上昇（防御・最大HP UP）' },
  stealth: { id: 'stealth', name: '隠密', desc: 'スニーク・暗殺で上昇（見つかりにくさUP）' },
  athletics: { id: 'athletics', name: '脚力', desc: '歩く・走るほど上昇（移動速度＆スニーク速度UP）' },
});

export const MASTERY_DEFS = Object.freeze({
  blunt: { id: 'blunt', name: '打撃', desc: '木の棒・くぎバット・鉄ハンマー' },
  blade: { id: 'blade', name: '斬撃', desc: '日本刀' },
  archery: { id: 'archery', name: '弓術', desc: '手作り弓・スポーツクロスボウ' },
  handgun: { id: 'handgun', name: '拳銃', desc: 'パイプピストル・ハンドガン・マグナム' },
  shotgun: { id: 'shotgun', name: '散弾', desc: 'パイプ散弾銃・ショットガン' },
  rifle: { id: 'rifle', name: '小銃', desc: 'ライフル・スナイパー' },
  heavy: { id: 'heavy', name: '重火器', desc: 'ロケット・爆発物・戦車・ヘリ' },
});

export const STAT_IDS = Object.freeze(Object.keys(STAT_DEFS));
export const MASTERY_IDS = Object.freeze(Object.keys(MASTERY_DEFS));

/**
 * Lv -> Lv+1 に必要な経験値（Lv.1->2 は 23 XP と軽快、Lv.100 累計約 341,000 XP ≒ 5時間ぶっ通し）
 */
export function xpNeeded(lv) {
  const n = Math.max(1, Math.min(MAX_LEVEL, Math.floor(lv || 1)));
  return Math.round(14 + 8 * n + 0.9 * n * n);
}

export function rankOf(lv) {
  const n = Math.max(1, Math.floor(lv || 1));
  if (n >= 100) return 'S+ 伝説';
  if (n >= 85) return 'S 無双';
  if (n >= 65) return 'A 師範';
  if (n >= 45) return 'B 達人';
  if (n >= 25) return 'C 熟練';
  if (n >= 10) return 'D 見習い';
  return 'E 素人';
}

export function weaponMasteryKey(weaponId, isMelee = false) {
  if (isMelee) return weaponId === 'katana' ? 'blade' : 'blunt';
  if (weaponId === 'bow' || weaponId === 'crossbow') return 'archery';
  if (weaponId === 'pipe_pistol' || weaponId === 'pistol' || weaponId === 'magnum') return 'handgun';
  if (weaponId === 'pipe_shotgun' || weaponId === 'shotgun') return 'shotgun';
  if (weaponId === 'rifle' || weaponId === 'sniper') return 'rifle';
  if (weaponId === 'rocket' || weaponId === 'blast' || weaponId === 'vehicle' || weaponId === 'trap') return 'heavy';
  return 'blunt';
}

function makeNode(raw) {
  const rawLv = Math.floor(Number(raw?.lv ?? 1));
  const lv = Number.isFinite(rawLv) ? Math.max(1, Math.min(MAX_LEVEL, rawLv)) : 1;
  const xp = lv >= MAX_LEVEL ? 0 : Math.max(0, Number(raw?.xp ?? 0) || 0);
  return { lv, xp };
}

export function createGrowthState(saved = null) {
  const stats = {};
  for (const k of STAT_IDS) stats[k] = makeNode(saved?.stats?.[k]);
  const masteries = {};
  for (const k of MASTERY_IDS) masteries[k] = makeNode(saved?.masteries?.[k]);
  return { stats, masteries };
}

export function serializeGrowth(state) {
  return createGrowthState(state);
}

export function levelProgress(node) {
  if (!node || node.lv >= MAX_LEVEL) return 1;
  const need = xpNeeded(node.lv);
  return Math.max(0, Math.min(1, (node.xp || 0) / need));
}

/**
 * 経験値を加算し、レベルアップを処理する
 * @param {object} state createGrowthState() の戻り値
 * @param {'stats'|'masteries'} bucket
 * @param {string} key
 * @param {number} amount
 */
export function gainXp(state, bucket, key, amount) {
  const group = state?.[bucket];
  const node = group?.[key];
  if (!node || !Number.isFinite(amount) || amount <= 0) {
    return { leveledUp: false, oldLv: node?.lv ?? 1, newLv: node?.lv ?? 1, label: '' };
  }
  const oldLv = node.lv;
  if (node.lv < MAX_LEVEL) {
    node.xp += amount;
    while (node.lv < MAX_LEVEL) {
      const need = xpNeeded(node.lv);
      if (node.xp < need) break;
      node.xp -= need;
      node.lv += 1;
    }
    if (node.lv >= MAX_LEVEL) node.xp = 0;
  }
  const leveledUp = node.lv > oldLv;
  const def = bucket === 'stats' ? STAT_DEFS[key] : MASTERY_DEFS[key];
  const label = leveledUp ? `${def?.name || key} Lv.${node.lv}（${rankOf(node.lv)}）` : '';
  return { leveledUp, oldLv, newLv: node.lv, label };
}

/**
 * 現在の成長値から各種戦闘補正を算出する
 */
export function growthBonuses(state, masteryKey = null) {
  const strLv = state?.stats?.str?.lv ?? 1;
  const toughLv = state?.stats?.tough?.lv ?? 1;
  const stealthLv = state?.stats?.stealth?.lv ?? 1;
  const athLv = state?.stats?.athletics?.lv ?? 1;
  const mLv = masteryKey ? (state?.masteries?.[masteryKey]?.lv ?? 1) : 1;

  return {
    maxHpBonus: (toughLv - 1) * 3,                       // Lv.100 で +297 HP
    defMul: 1 / (1 + (toughLv - 1) * 0.012),             // Lv.100 で被ダメ約 45%
    meleeDmgMul: 1 + (strLv - 1) * 0.015,                // Lv.100 で近接 2.49倍
    weaponDmgMul: 1 + (mLv - 1) * 0.014,                 // Lv.100 で熟練武器 2.39倍
    stealthVisionMul: Math.max(0.55, 1 - (stealthLv - 1) * 0.0045), // 隠密が育つとさらに見つかりにくい
    moveSpeedMul: Math.min(MAX_MOVE_SPEED_MUL, 1 + (athLv - 1) * 0.0056), // Lv.1 で 1.0、Lv.100 で 1.55
    sneakSpeedMul: Math.min(MAX_SNEAK_SPEED_MUL, 1 + (athLv - 1) * 0.003 + (stealthLv - 1) * 0.0036), // 脚力＆隠密カンストで 1.65
  };
}

/**
 * 実移動距離から脚力（athletics）と隠密（stealth）の経験値を付与する純粋関数
 * 1フレームの移動距離が極端に小さい（停止中）・大きい（テレポート・乗物）場合は無視する
 * @param {object} state createGrowthState() の戻り値
 * @param {number} distMeters 直近に歩いた距離(m)
 * @param {boolean} sneaking スニーク移動かどうか
 */
export function awardMoveGrowth(state, distMeters, sneaking = false) {
  const none = { leveledUp: false, oldLv: 1, newLv: 1, label: '' };
  const d = Number(distMeters);
  if (!Number.isFinite(d) || d <= 0 || d >= 5) {
    return { athRes: none, stealthRes: none, leveled: [] };
  }
  const athRes = gainXp(state, 'stats', 'athletics', sneaking ? d * 0.9 : d * 1.6);
  const stealthRes = sneaking ? gainXp(state, 'stats', 'stealth', d * 2.4) : none;
  const leveled = [];
  if (athRes.leveledUp) leveled.push(athRes.label);
  if (stealthRes.leveledUp) leveled.push(stealthRes.label);
  return { athRes, stealthRes, leveled };
}
