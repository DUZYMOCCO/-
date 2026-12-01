// 建築段階進行：根無し草 → 野営テント → 小屋（ここまではキャンプ・拠点扱いなし）→ 前哨基地（ここから拠点認定）→ 要塞ベース
// Three.js 非依存。

export const SHELTER_TIERS = Object.freeze([
  {
    level: 0,
    id: 'none',
    name: '根無し草',
    isBase: false,
    restHeal: 0,
    baseHpBonus: 0,
    cost: { scrap: 0, cloth: 0, parts: 0, fuel: 0 },
  },
  {
    level: 1,
    id: 'tent',
    name: '野営テント',
    isBase: false, // キャンプレベル：拠点扱いなし
    restHeal: 25,
    baseHpBonus: 0,
    cost: { scrap: 1, cloth: 2, parts: 0, fuel: 0 },
  },
  {
    level: 2,
    id: 'shack',
    name: '木造の小屋',
    isBase: false, // まだ小屋レベル：拠点扱いなし
    restHeal: 50,
    baseHpBonus: 0,
    cost: { scrap: 4, cloth: 2, parts: 1, fuel: 0 },
  },
  {
    level: 3,
    id: 'outpost',
    name: '武装前哨基地',
    isBase: true, // ここから「拠点」として認定！
    restHeal: 75,
    baseHpBonus: 0,
    cost: { scrap: 8, cloth: 2, parts: 4, fuel: 0 },
  },
  {
    level: 4,
    id: 'fortress',
    name: '要塞ベース',
    isBase: true,
    restHeal: 100,
    baseHpBonus: 100,
    cost: { scrap: 14, cloth: 2, parts: 8, fuel: 2 },
  },
]);

const RES = ['scrap', 'cloth', 'parts', 'fuel'];

export function createShelterState() {
  return { level: 0, x: null, z: null, restCd: 0 };
}

export function currentShelterDef(state) {
  const lv = Math.max(0, Math.min(SHELTER_TIERS.length - 1, state?.level ?? 0));
  return SHELTER_TIERS[lv];
}

export function nextShelterDef(state) {
  const lv = (state?.level ?? 0) + 1;
  return lv < SHELTER_TIERS.length ? SHELTER_TIERS[lv] : null;
}

export function isOfficialBase(state) {
  return currentShelterDef(state).isBase;
}

export function canUpgradeShelter(state, stock) {
  const next = nextShelterDef(state);
  if (!next || !stock) return false;
  return RES.every((k) => (stock[k] ?? 0) >= (next.cost[k] ?? 0));
}

export function upgradeShelter(state, stock, x, z) {
  const next = nextShelterDef(state);
  if (!next || !canUpgradeShelter(state, stock)) return false;
  if (state.level === 0) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    state.x = x;
    state.z = z;
  }
  for (const k of RES) {
    const c = next.cost[k] ?? 0;
    if (c > 0) stock[k] = (stock[k] ?? 0) - c;
  }
  state.level = next.level;
  return next;
}

export function restAtShelter(state) {
  const def = currentShelterDef(state);
  if (def.level <= 0 || (state.restCd ?? 0) > 0) return { rested: false, heal: 0, infectReduce: 0 };
  state.restCd = 25;
  return { rested: true, heal: def.restHeal, infectReduce: def.level * 6 };
}

export function stepShelter(state, dt) {
  if (!state) return;
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.restCd = Math.max(0, (state.restCd ?? 0) - step);
}
