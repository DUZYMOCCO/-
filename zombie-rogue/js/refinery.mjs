// 材料精製＆生産ルート：鉄くず・布・部品・燃料から中間素材（開発材料）を作る
// Three.js 非依存。物資は stock オブジェクト（scrap / cloth / parts / fuel と素材キー）を直接書き換える。
//
// 生産ルート: 鉄くず+布 → 黒色火薬 → 成形爆薬
//             鉄くず+燃料 → 強化鋼
//             鉄くず+部品 → 精密バネ

export const MATERIAL_RECIPES = Object.freeze({
  gunpowder: {
    id: 'gunpowder',
    name: '黒色火薬',
    out: 2,                            // 1回の精製で得られる数
    cost: { scrap: 1, cloth: 2 },
    desc: '銃弾・地雷・火薬開発の素材',
  },
  steel: {
    id: 'steel',
    name: '強化鋼',
    out: 2,
    cost: { scrap: 3, fuel: 1 },
    desc: '日本刀・銃身・戦車装甲の素材',
  },
  spring: {
    id: 'spring',
    name: '精密バネ',
    out: 2,
    cost: { scrap: 2, parts: 1 },
    desc: 'スポーツクロスボウ・銃の機構・罠の素材',
  },
  explosive: {
    id: 'explosive',
    name: '成形爆薬',
    out: 1,
    cost: { gunpowder: 2, parts: 2, fuel: 1 },
    desc: '地雷・ロケット弾の素材',
  },
});

export const MATERIAL_IDS = Object.freeze(Object.keys(MATERIAL_RECIPES));

export const PRODUCTION_STAGES = Object.freeze(['原始', '鍛冶', '火薬', '重工業']);

export function createRefineryState() {
  return { queue: [], produced: { gunpowder: 0, steel: 0, spring: 0, explosive: 0 } };
}

export function canRefine(stock, id) {
  const recipe = MATERIAL_RECIPES[id];
  if (!recipe) return false;
  return Object.entries(recipe.cost).every(([res, amount]) => (stock?.[res] ?? 0) >= amount);
}

export function refineMaterial(state, stock, id, count = 1) {
  const recipe = MATERIAL_RECIPES[id];
  if (!recipe) return false;
  if (!Number.isFinite(count) || !Number.isInteger(count) || count < 1) return false;
  if (!Object.entries(recipe.cost).every(([res, amount]) => (stock?.[res] ?? 0) >= amount * count)) {
    return false;
  }

  for (const [res, amount] of Object.entries(recipe.cost)) {
    stock[res] = (stock[res] ?? 0) - amount * count;
  }
  const gained = recipe.out * count;
  stock[id] = (stock[id] ?? 0) + gained;
  state.produced[id] = (state.produced?.[id] ?? 0) + gained;
  return true;
}

/** 生産実績から現在の生産段階を返す（state でも produced でも受け付ける） */
export function productionStage(state) {
  const produced = state?.produced ?? state ?? {};
  if ((produced.explosive ?? 0) > 0) return '重工業';
  if ((produced.gunpowder ?? 0) > 0) return '火薬';
  if ((produced.steel ?? 0) > 0 || (produced.spring ?? 0) > 0) return '鍛冶';
  return '原始';
}
