// ローグライク武装進行：木の棒スタート → 近接強化＆銃器を1からクラフトして積み上げる
// Three.js 非依存。

export const MELEE_RECIPES = Object.freeze({
  stick: {
    id: 'stick',
    engineId: 'bat',
    name: '木の棒',
    desc: '拾った木の棒（初期装備）',
    dmgScale: 0.55,
    cost: { scrap: 0, cloth: 0, parts: 0, fuel: 0 },
  },
  bat: {
    id: 'bat',
    engineId: 'bat',
    name: 'くぎバット',
    desc: '出血つき近接武器',
    dmgScale: 1.0,
    cost: { scrap: 2, cloth: 1, parts: 0, fuel: 0 },
  },
  hammer: {
    id: 'hammer',
    engineId: 'hammer',
    name: '鉄ハンマー',
    desc: '地面衝撃波で周囲を吹き飛ばす',
    dmgScale: 1.0,
    cost: { scrap: 4, cloth: 0, parts: 2, fuel: 0 },
  },
  katana: {
    id: 'katana',
    engineId: 'katana',
    name: '日本刀',
    desc: '高速3連撃の近接最終装備',
    dmgScale: 1.0,
    cost: { scrap: 5, cloth: 1, parts: 4, fuel: 0 },
  },
});

export const GUN_RECIPES = Object.freeze({
  pistol: {
    id: 'pistol',
    name: 'ハンドガン',
    cost: { scrap: 3, cloth: 0, parts: 1, fuel: 0 },
  },
  shotgun: {
    id: 'shotgun',
    name: 'ショットガン',
    cost: { scrap: 5, cloth: 0, parts: 3, fuel: 0 },
  },
  rifle: {
    id: 'rifle',
    name: 'ライフル',
    cost: { scrap: 6, cloth: 0, parts: 4, fuel: 0 },
  },
  magnum: {
    id: 'magnum',
    name: 'マグナム',
    cost: { scrap: 6, cloth: 0, parts: 5, fuel: 0 },
  },
  sniper: {
    id: 'sniper',
    name: 'スナイパー',
    cost: { scrap: 7, cloth: 0, parts: 6, fuel: 0 },
  },
  rocket: {
    id: 'rocket',
    name: 'ロケット',
    cost: { scrap: 10, cloth: 0, parts: 8, fuel: 2 },
  },
});

const RES = ['scrap', 'cloth', 'parts', 'fuel'];

function canAfford(stock, cost) {
  return RES.every((k) => (stock?.[k] ?? 0) >= (cost?.[k] ?? 0));
}

function pay(stock, cost) {
  for (const k of RES) {
    const c = cost?.[k] ?? 0;
    if (c > 0) stock[k] = (stock[k] ?? 0) - c;
  }
}

export function createArsenal() {
  return {
    melee: 'stick',
    unlockedMelee: ['stick'],
    unlockedGuns: [],
    equippedGun: null,
  };
}

export function hasGun(arsenal) {
  return Boolean(arsenal?.unlockedGuns?.length);
}

export function activeMeleeDef(arsenal) {
  return MELEE_RECIPES[arsenal?.melee] || MELEE_RECIPES.stick;
}

export function activeLoadout(arsenal) {
  const list = arsenal?.unlockedGuns || [];
  if (!list.length) return [];
  // 最大3枠：装備中の銃を必ず含め、直近に解放した銃を優先
  const eq = arsenal.equippedGun;
  const picked = list.slice(-3);
  if (eq && list.includes(eq) && !picked.includes(eq)) {
    picked[0] = eq;
  }
  return picked;
}

export function craftMelee(arsenal, stock, id) {
  const rec = MELEE_RECIPES[id];
  if (!rec || !arsenal) return false;
  if (arsenal.unlockedMelee.includes(id)) {
    arsenal.melee = id;
    return true;
  }
  if (!canAfford(stock, rec.cost)) return false;
  pay(stock, rec.cost);
  arsenal.unlockedMelee.push(id);
  arsenal.melee = id;
  return true;
}

export function craftGun(arsenal, stock, id) {
  const rec = GUN_RECIPES[id];
  if (!rec || !arsenal) return false;
  if (arsenal.unlockedGuns.includes(id)) {
    arsenal.equippedGun = id;
    return true;
  }
  if (!canAfford(stock, rec.cost)) return false;
  pay(stock, rec.cost);
  arsenal.unlockedGuns.push(id);
  arsenal.equippedGun = id;
  return true;
}
