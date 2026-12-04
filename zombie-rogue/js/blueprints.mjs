// ローグライク設計図（ブループリント）発見：毎ラン拾った設計図でビルドが変わる
// Three.js 非依存。取得結果だけを返し、実際の解放処理は呼び出し側が行う。

export const BLUEPRINT_DEFS = Object.freeze({
  crossbow: {
    id: 'crossbow',
    name: 'スポーツクロスボウ設計図',
    rarity: 'common',
    weight: 40,
    tier: 1,
  },
  katana: {
    id: 'katana',
    name: '日本刀鍛造図',
    rarity: 'uncommon',
    weight: 26,
    tier: 3,
  },
  gunsmith: {
    id: 'gunsmith',
    name: '旋盤＆火薬製造図',
    rarity: 'rare',
    weight: 16,
    tier: 3,
  },
  bike: {
    id: 'bike',
    name: '武装バイク設計図',
    rarity: 'rare',
    weight: 12,
    tier: 3,
  },
  mine: {
    id: 'mine',
    name: '対人地雷設計図',
    rarity: 'rare',
    weight: 10,
    tier: 4,
  },
  tank: {
    id: 'tank',
    name: '即席戦車設計図',
    rarity: 'epic',
    weight: 5,
    tier: 5,
  },
  heli: {
    id: 'heli',
    name: '戦闘ヘリ整備図',
    rarity: 'epic',
    weight: 4,
    tier: 5,
  },
});

export const BLUEPRINT_IDS = Object.freeze(Object.keys(BLUEPRINT_DEFS));
export const RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'epic']);

// 入手元ごとの「何か見つかる確率」とレア度ブースト
const SOURCE_CFG = Object.freeze({
  loot: { chance: 0.55, rareMul: 1 },
  camp: { chance: 0.9, rareMul: 1.6 },
  boss: { chance: 0.15, rareMul: 0.25 },
  ruinTreasure: { chance: 1, rareMul: 1, rareOnly: true },
});

const DUPLICATE_BONUS = Object.freeze({ parts: 3, scrap: 4 });

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 1 - Number.EPSILON) : 0;
}

export function createBlueprintState() {
  return { owned: [], duplicates: 0 };
}

export function hasBlueprint(state, id) {
  return (state?.owned ?? []).includes(id);
}

export function blueprintProgress(state) {
  const ownedCount = (state?.owned ?? []).length;
  const totalCount = BLUEPRINT_IDS.length;
  return {
    ownedCount,
    totalCount,
    ratio: Math.round((ownedCount / totalCount) * 1000) / 1000,
  };
}

function weightOf(def, rareMul) {
  const boosts = def.rarity === 'rare' || def.rarity === 'epic';
  return def.weight * (boosts ? rareMul : 1);
}

export function rollBlueprintDrop(state, source = 'loot', rng = Math.random) {
  const cfg = SOURCE_CFG[source] ?? SOURCE_CFG.loot;
  const miss = { blueprint: null, duplicate: false, bonusParts: 0, bonusScrap: 0, label: '設計図は見つからなかった' };

  if (num(rng()) >= cfg.chance) return miss;

  const pool = BLUEPRINT_IDS.filter(id => !hasBlueprint(state, id) &&
    (!cfg.rareOnly || ['rare', 'epic'].includes(BLUEPRINT_DEFS[id].rarity)));
  // 入手元の候補を全て所持済みなら重複ボーナス
  if (!pool.length) {
    state.duplicates = (state.duplicates ?? 0) + 1;
    return {
      blueprint: null,
      duplicate: true,
      bonusParts: DUPLICATE_BONUS.parts,
      bonusScrap: DUPLICATE_BONUS.scrap,
      label: `設計図（重複）：機械部品+${DUPLICATE_BONUS.parts}、鉄くず+${DUPLICATE_BONUS.scrap}`,
    };
  }

  const total = pool.reduce((sum, id) => sum + weightOf(BLUEPRINT_DEFS[id], cfg.rareMul), 0);
  let roll = num(rng()) * total;
  let chosen = pool[pool.length - 1];
  for (const id of pool) {
    roll -= weightOf(BLUEPRINT_DEFS[id], cfg.rareMul);
    if (roll < 0) {
      chosen = id;
      break;
    }
  }

  const def = BLUEPRINT_DEFS[chosen];
  state.owned.push(chosen);
  return {
    blueprint: def,
    duplicate: false,
    bonusParts: 0,
    bonusScrap: 0,
    label: `${def.name}を発見！（${def.rarity}）`,
  };
}
