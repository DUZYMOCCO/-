// 部位別防具システム：頭・胴・マント・脚の4部位にクラフト＆装備する
// Three.js 非依存。stock（scrap / cloth / parts / fuel）を直接書き換える。
//
// 成長ライン: T0 ボロ布 → T1 廃材 → T2 鎖帷子/隠密 → T3 タクティカル → T4 黒鋼 → T5 強化鎧
// ステルス寄り（隠密マント・フード）と重装寄り（強化鎧・黒鋼）でビルドが分かれる。

export const ARMOR_SLOTS = Object.freeze(['head', 'body', 'cloak', 'legs']);

export const ARMOR_DEFS = Object.freeze({
  // ── 頭 ──────────────────────────────────────────
  cloth_hood: {
    id: 'cloth_hood', slot: 'head', tier: 0, name: 'ボロ布フード',
    color: 0x6b6552, defense: 1, hpBonus: 0, speedMul: 1.0, stealthMul: 0.88, infectResist: 0.05,
    cost: { scrap: 0, cloth: 2, parts: 0, fuel: 0 },
  },
  scrap_helm: {
    id: 'scrap_helm', slot: 'head', tier: 1, reqTech: 'workshop', name: '廃材ヘルメット',
    color: 0x7a7f78, defense: 5, hpBonus: 0, speedMul: 0.99, stealthMul: 1.02, infectResist: 0,
    cost: { scrap: 4, cloth: 1, parts: 1, fuel: 0 },
  },
  gasmask_helm: {
    id: 'gasmask_helm', slot: 'head', tier: 2, reqTech: 'pipe_arms', name: 'ガスマスク兜',
    color: 0x3b4a44, defense: 6, hpBonus: 0, speedMul: 0.98, stealthMul: 1.0, infectResist: 0.45,
    cost: { scrap: 5, cloth: 2, parts: 3, fuel: 0 },
  },
  knight_helm: {
    id: 'knight_helm', slot: 'head', tier: 4, reqTech: 'military', name: '黒鋼フルヘルム',
    color: 0x394049, defense: 14, hpBonus: 0, speedMul: 0.96, stealthMul: 1.06, infectResist: 0,
    cost: { scrap: 10, cloth: 0, parts: 6, fuel: 1 },
  },

  // ── 胴 ──────────────────────────────────────────
  leather_vest: {
    id: 'leather_vest', slot: 'body', tier: 0, name: '革ベスト',
    color: 0x6b4428, defense: 3, hpBonus: 0, speedMul: 1.0, stealthMul: 1.0, infectResist: 0,
    cost: { scrap: 1, cloth: 3, parts: 0, fuel: 0 },
  },
  scrap_plate: {
    id: 'scrap_plate', slot: 'body', tier: 1, reqTech: 'workshop', name: '廃材プレート鎧',
    color: 0x6e736d, defense: 9, hpBonus: 0, speedMul: 0.97, stealthMul: 1.05, infectResist: 0,
    cost: { scrap: 7, cloth: 0, parts: 2, fuel: 0 },
  },
  chainmail: {
    id: 'chainmail', slot: 'body', tier: 2, reqTech: 'pipe_arms', name: '鎖帷子',
    color: 0x8b959e, defense: 12, hpBonus: 0, speedMul: 0.95, stealthMul: 1.05, infectResist: 0,
    cost: { scrap: 9, cloth: 0, parts: 3, fuel: 0 },
  },
  kevlar_vest: {
    id: 'kevlar_vest', slot: 'body', tier: 3, reqTech: 'gunsmith', name: '防弾タクティカルベスト',
    color: 0x2c353a, defense: 20, hpBonus: 25, speedMul: 0.96, stealthMul: 1.03, infectResist: 0.1,
    cost: { scrap: 12, cloth: 4, parts: 6, fuel: 1 },
  },
  exo_armor: {
    id: 'exo_armor', slot: 'body', tier: 5, reqTech: 'ordnance', name: '重装強化鎧',
    color: 0x4a5560, defense: 34, hpBonus: 60, speedMul: 0.70, stealthMul: 1.12, infectResist: 0.15,
    cost: { scrap: 22, cloth: 0, parts: 16, fuel: 5 },
  },

  // ── マント ───────────────────────────────────────
  rag_cloak: {
    id: 'rag_cloak', slot: 'cloak', tier: 0, name: 'ボロマント',
    color: 0x6b6552, defense: 1, hpBonus: 0, speedMul: 1.0, stealthMul: 0.8, infectResist: 0,
    cost: { scrap: 0, cloth: 3, parts: 0, fuel: 0 },
  },
  shadow_cloak: {
    id: 'shadow_cloak', slot: 'cloak', tier: 2, reqTech: 'pipe_arms', name: '夜鴉の隠密マント',
    color: 0x2a2140, defense: 3, hpBonus: 0, speedMul: 1.14, stealthMul: 0.62, infectResist: 0,
    cost: { scrap: 2, cloth: 5, parts: 2, fuel: 0 },
  },
  warlord_cape: {
    id: 'warlord_cape', slot: 'cloak', tier: 3, reqTech: 'gunsmith', name: '真紅の覇王マント',
    color: 0x8e1f28, defense: 7, hpBonus: 20, speedMul: 1.02, stealthMul: 1.06, infectResist: 0,
    cost: { scrap: 4, cloth: 6, parts: 3, fuel: 1 },
  },

  // ── 脚 ──────────────────────────────────────────
  cloth_wraps: {
    id: 'cloth_wraps', slot: 'legs', tier: 0, name: '布レギンス',
    color: 0x8a7f66, defense: 1, hpBonus: 0, speedMul: 1.04, stealthMul: 0.98, infectResist: 0,
    cost: { scrap: 0, cloth: 2, parts: 0, fuel: 0 },
  },
  iron_greaves: {
    id: 'iron_greaves', slot: 'legs', tier: 2, reqTech: 'pipe_arms', name: '鉄のすね当て',
    color: 0x5d666c, defense: 7, hpBonus: 0, speedMul: 0.98, stealthMul: 1.03, infectResist: 0,
    cost: { scrap: 5, cloth: 0, parts: 1, fuel: 0 },
  },
  tac_boots: {
    id: 'tac_boots', slot: 'legs', tier: 4, reqTech: 'military', name: '重装タクティカルブーツ',
    color: 0x232a2e, defense: 11, hpBonus: 0, speedMul: 1.14, stealthMul: 1.02, infectResist: 0,
    cost: { scrap: 8, cloth: 2, parts: 4, fuel: 0 },
  },
});

export const ARMOR_IDS = Object.freeze(Object.keys(ARMOR_DEFS));

const RESOURCES = ['scrap', 'cloth', 'parts', 'fuel'];
const LIMITS = Object.freeze({ stealthMin: 0.55, speedMin: 0.75, speedMax: 1.25, resistMax: 0.8 });

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

export function armorsForSlot(slot) {
  return ARMOR_IDS.filter((id) => ARMOR_DEFS[id].slot === slot);
}

export function createArmorState() {
  return { equipped: { head: null, body: null, cloak: null, legs: null }, unlocked: [] };
}

function canAfford(stock, cost) {
  return RESOURCES.every((res) => (stock?.[res] ?? 0) >= (cost?.[res] ?? 0));
}

export function craftArmor(state, stock, id, unlockedTech = []) {
  const def = ARMOR_DEFS[id];
  if (!def) return false;

  const unlocked = state.unlocked ?? [];
  const known = unlocked.includes(id);
  if (!known) {
    if (def.reqTech && !(unlockedTech ?? []).includes(def.reqTech)) return false;
    if (!canAfford(stock, def.cost)) return false;

    for (const res of RESOURCES) {
      const amount = def.cost?.[res] ?? 0;
      if (amount > 0) stock[res] = (stock[res] ?? 0) - amount;
    }
    state.unlocked = [...unlocked, id];
  }

  state.equipped[def.slot] = def.id;
  return true;
}

export function unequipArmor(state, slot) {
  if (!ARMOR_SLOTS.includes(slot)) return false;
  state.equipped[slot] = null;
  return true;
}

export function armorTotals(state) {
  let defense = 0;
  let hpBonus = 0;
  let speedMul = 1;
  let stealthMul = 1;
  let infectResist = 0;

  for (const slot of ARMOR_SLOTS) {
    const id = state?.equipped?.[slot];
    if (!id) continue;
    const def = ARMOR_DEFS[id];
    if (!def) continue;
    defense += def.defense ?? 0;
    hpBonus += def.hpBonus ?? 0;
    speedMul *= def.speedMul ?? 1;
    stealthMul *= def.stealthMul ?? 1;
    infectResist += def.infectResist ?? 0;
  }

  return {
    defense,
    dmgMul: round(1 / (1 + defense * 0.025)),
    hpBonus,
    speedMul: round(clamp(speedMul, LIMITS.speedMin, LIMITS.speedMax)),
    stealthMul: round(clamp(stealthMul, LIMITS.stealthMin, Infinity)),
    infectResist: round(clamp(infectResist, 0, LIMITS.resistMax)),
  };
}
