// ローグライク多段階 Tier 武装＆技術開発進行（Tier 0〜5 の6段階）
// Tier 0 原始（木の棒・くぎバット・手作り弓・スパイク）
// → Tier 1 工作・鍛冶（鉄ハンマー・スポーツクロスボウ・誘引スピーカー）
// → Tier 2 黒色火薬＆パイプ銃（パイプピストル・パイプ散弾銃・電撃コイル）
// → Tier 3 旋盤・精密銃器（日本刀・ハンドガン・ショットガン・ライフル・武装バイク）
// → Tier 4 軍用火器（マグナム・スナイパー・地雷）
// → Tier 5 重火器・重機（ロケット・戦車・戦闘ヘリ）

export const TECH_RECIPES = Object.freeze({
  workshop: {
    id: 'workshop',
    tier: 1,
    name: 'T1 工作・鍛冶',
    desc: '鉄ハンマー・スポーツクロスボウ・誘引スピーカーを解放',
    cost: { scrap: 3, cloth: 2, parts: 0, fuel: 0 },
  },
  pipe_arms: {
    id: 'pipe_arms',
    tier: 2,
    name: 'T2 パイプ銃開発',
    desc: '黒色火薬と鉄パイプで手作り銃（パイプピストル／散弾銃）・電撃コイルを解放',
    reqTech: 'workshop',
    cost: { scrap: 5, cloth: 2, parts: 2, fuel: 0 },
  },
  gunsmith: {
    id: 'gunsmith',
    tier: 3,
    name: 'T3 旋盤・精密銃器',
    desc: '日本刀・正式銃器（ハンドガン／ショットガン／ライフル）・武装バイクを解放',
    reqTech: 'pipe_arms',
    cost: { scrap: 8, cloth: 2, parts: 5, fuel: 0 },
  },
  military: {
    id: 'military',
    tier: 4,
    name: 'T4 軍用火器・地雷',
    desc: 'マグナム・スナイパー・対人地雷を解放',
    reqTech: 'gunsmith',
    cost: { scrap: 11, cloth: 0, parts: 8, fuel: 2 },
  },
  ordnance: {
    id: 'ordnance',
    tier: 5,
    name: 'T5 重火器・戦車ヘリ',
    desc: 'ロケットランチャー・戦車・戦闘ヘリを解放',
    reqTech: 'military',
    cost: { scrap: 14, cloth: 0, parts: 12, fuel: 5 },
  },
});

export const MELEE_RECIPES = Object.freeze({
  stick: {
    id: 'stick',
    tier: 0,
    engineId: 'bat',
    name: '木の棒',
    desc: '拾った木の棒（初期装備）',
    dmgScale: 0.55,
    cost: { scrap: 0, cloth: 0, parts: 0, fuel: 0 },
  },
  bat: {
    id: 'bat',
    tier: 0,
    engineId: 'bat',
    name: 'くぎバット',
    desc: '打撃＋出血',
    dmgScale: 1.0,
    cost: { scrap: 2, cloth: 1, parts: 0, fuel: 0 },
  },
  hammer: {
    id: 'hammer',
    tier: 1,
    engineId: 'hammer',
    name: '鉄ハンマー',
    desc: '地面衝撃波で周囲を吹き飛ばす',
    reqTech: 'workshop',
    dmgScale: 1.0,
    cost: { scrap: 4, cloth: 0, parts: 1, fuel: 0 },
  },
  katana: {
    id: 'katana',
    tier: 3,
    engineId: 'katana',
    name: '日本刀',
    desc: '高速3連撃の斬撃装備',
    reqTech: 'gunsmith',
    dmgScale: 1.0,
    cost: { scrap: 5, cloth: 1, parts: 4, fuel: 0 },
  },
});

export const GUN_RECIPES = Object.freeze({
  // Tier 0: 原始飛び道具
  bow: {
    id: 'bow',
    tier: 0,
    engineId: 'pistol',
    name: '手作り弓',
    category: 'primitive',
    silentNoise: 4,
    dmgScale: 0.85,
    cost: { scrap: 1, cloth: 2, parts: 0, fuel: 0 },
  },
  // Tier 1: スポーツ用クロスボウ
  crossbow: {
    id: 'crossbow',
    tier: 1,
    engineId: 'sniper',
    name: 'スポーツクロスボウ',
    category: 'primitive',
    reqTech: 'workshop',
    silentNoise: 4.5,
    dmgScale: 0.85,
    cost: { scrap: 3, cloth: 2, parts: 1, fuel: 0 },
  },
  // Tier 2: 手作りパイプ銃（最初の火薬銃）
  pipe_pistol: {
    id: 'pipe_pistol',
    tier: 2,
    engineId: 'pistol',
    name: 'パイプピストル',
    category: 'pipe',
    reqTech: 'pipe_arms',
    dmgScale: 0.72,
    cost: { scrap: 3, cloth: 1, parts: 1, fuel: 0 },
  },
  pipe_shotgun: {
    id: 'pipe_shotgun',
    tier: 2,
    engineId: 'shotgun',
    name: 'パイプ散弾銃',
    category: 'pipe',
    reqTech: 'pipe_arms',
    dmgScale: 0.7,
    cost: { scrap: 4, cloth: 1, parts: 2, fuel: 0 },
  },
  // Tier 3: 精密銃器
  pistol: {
    id: 'pistol',
    tier: 3,
    engineId: 'pistol',
    name: 'ハンドガン',
    category: 'firearm',
    reqTech: 'gunsmith',
    dmgScale: 1.0,
    cost: { scrap: 5, cloth: 0, parts: 3, fuel: 0 },
  },
  shotgun: {
    id: 'shotgun',
    tier: 3,
    engineId: 'shotgun',
    name: 'ショットガン',
    category: 'firearm',
    reqTech: 'gunsmith',
    dmgScale: 1.0,
    cost: { scrap: 7, cloth: 0, parts: 5, fuel: 0 },
  },
  rifle: {
    id: 'rifle',
    tier: 3,
    engineId: 'rifle',
    name: 'ライフル',
    category: 'firearm',
    reqTech: 'gunsmith',
    dmgScale: 1.0,
    cost: { scrap: 8, cloth: 0, parts: 6, fuel: 0 },
  },
  // Tier 4: 軍用火器
  magnum: {
    id: 'magnum',
    tier: 4,
    engineId: 'magnum',
    name: 'マグナム',
    category: 'military',
    reqTech: 'military',
    dmgScale: 1.0,
    cost: { scrap: 8, cloth: 0, parts: 6, fuel: 0 },
  },
  sniper: {
    id: 'sniper',
    tier: 4,
    engineId: 'sniper',
    name: 'スナイパー',
    category: 'military',
    reqTech: 'military',
    dmgScale: 1.0,
    cost: { scrap: 9, cloth: 0, parts: 7, fuel: 0 },
  },
  // Tier 5: 重火器
  rocket: {
    id: 'rocket',
    tier: 5,
    engineId: 'rocket',
    name: 'ロケット',
    category: 'explosive',
    reqTech: 'ordnance',
    dmgScale: 1.0,
    cost: { scrap: 12, cloth: 0, parts: 10, fuel: 3 },
  },
});

export const TRAP_TECH_REQ = Object.freeze({
  spike: null,
  decoy: 'workshop',
  shock: 'pipe_arms',
  mine: 'military',
});

export const VEHICLE_TECH_REQ = Object.freeze({
  bike: 'gunsmith',
  tank: 'ordnance',
  heli: 'ordnance',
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

export const MAX_WEAPON_UPGRADE = 10;

export function createArsenal() {
  return {
    melee: 'stick',
    unlockedMelee: ['stick'],
    unlockedGuns: [],
    equippedGun: null,
    unlockedTech: [],
    upgrades: {},
    quality: {},
  };
}

function weaponRecipe(id) {
  return MELEE_RECIPES[id] || GUN_RECIPES[id] || null;
}

export function weaponLevel(arsenal, id) {
  return Math.max(0, Math.min(MAX_WEAPON_UPGRADE, arsenal?.upgrades?.[id] ?? 0));
}

export function weaponQualityBonus(arsenal, id) {
  return Math.max(0, Math.min(0.5, arsenal?.quality?.[id] ?? 0));
}

export function weaponUpgradeMul(arsenal, id) {
  const lv = weaponLevel(arsenal, id);
  const q = weaponQualityBonus(arsenal, id);
  if (lv <= 0 && q <= 0) return 1;
  const tier = weaponRecipe(id)?.tier ?? 0;
  // 初期装備(T0)ほど伸び幅が大きく、+10まで鍛えれば上位武器とも張り合える
  const perLv = tier === 0 ? 0.16 : tier <= 2 ? 0.11 : 0.07;
  return Number((1 + lv * perLv + q).toFixed(3));
}

export function weaponUpgradeCost(arsenal, id) {
  const rec = weaponRecipe(id);
  const lv = weaponLevel(arsenal, id);
  if (!rec || lv >= MAX_WEAPON_UPGRADE) return null;
  const next = lv + 1;
  const tier = rec.tier ?? 0;
  return {
    scrap: Math.max(1, Math.ceil(next * (tier <= 1 ? 1.2 : 1.6))),
    cloth: tier === 0 && next <= 4 ? 1 : 0,
    parts: next >= 3 ? Math.floor((next - 1) / 2) + Math.floor(tier / 2) : 0,
    fuel: 0,
  };
}

export function canUpgradeWeapon(arsenal, stock, id) {
  if (!arsenal || !stock) return false;
  const owned = arsenal.unlockedMelee?.includes(id) || arsenal.unlockedGuns?.includes(id);
  if (!owned) return false;
  const cost = weaponUpgradeCost(arsenal, id);
  if (!cost) return false;
  return canAfford(stock, cost);
}

export function upgradeWeapon(arsenal, stock, id, bonus = null) {
  if (!canUpgradeWeapon(arsenal, stock, id)) return false;
  const cost = weaponUpgradeCost(arsenal, id);
  pay(stock, cost);
  if (!arsenal.upgrades) arsenal.upgrades = {};
  if (!arsenal.quality) arsenal.quality = {};
  const gain = 1 + Math.max(0, Math.floor(bonus?.extraUpgrade ?? 0));
  arsenal.upgrades[id] = Math.min(MAX_WEAPON_UPGRADE, weaponLevel(arsenal, id) + gain);
  const qPlus = Number(bonus?.qualityPlus ?? 0);
  if (qPlus > 0) {
    arsenal.quality[id] = Number(Math.min(0.5, weaponQualityBonus(arsenal, id) + qPlus).toFixed(3));
  }
  return true;
}

export function currentTier(arsenal) {
  let max = 0;
  for (const id of arsenal?.unlockedTech || []) {
    const t = TECH_RECIPES[id]?.tier ?? 0;
    if (t > max) max = t;
  }
  return max;
}

export function hasTech(arsenal, techId) {
  if (!techId) return true;
  return Boolean(arsenal?.unlockedTech?.includes(techId));
}

export function unlockTech(arsenal, stock, techId) {
  const rec = TECH_RECIPES[techId];
  if (!rec || !arsenal) return false;
  if (hasTech(arsenal, techId)) return true;
  if (rec.reqTech && !hasTech(arsenal, rec.reqTech)) return false;
  if (!canAfford(stock, rec.cost)) return false;
  pay(stock, rec.cost);
  arsenal.unlockedTech.push(techId);
  return true;
}

export function canCraftTrap(arsenal, trapId) {
  return hasTech(arsenal, TRAP_TECH_REQ[trapId] ?? null);
}

export function canCraftVehicle(arsenal, vehicleId) {
  return hasTech(arsenal, VEHICLE_TECH_REQ[vehicleId] ?? null);
}

export function hasGun(arsenal) {
  return Boolean(arsenal?.unlockedGuns?.length);
}

export function activeMeleeDef(arsenal) {
  return MELEE_RECIPES[arsenal?.melee] || MELEE_RECIPES.stick;
}

export function activeRangedDef(arsenal) {
  return arsenal?.equippedGun ? (GUN_RECIPES[arsenal.equippedGun] || null) : null;
}

export function activeLoadout(arsenal) {
  const list = arsenal?.unlockedGuns || [];
  if (!list.length) return [];
  const engineIds = [];
  const eq = arsenal.equippedGun;
  const ordered = list.slice(-3);
  if (eq && list.includes(eq) && !ordered.includes(eq)) ordered[0] = eq;
  for (const id of ordered) {
    const eid = GUN_RECIPES[id]?.engineId || id;
    if (!engineIds.includes(eid)) engineIds.push(eid);
  }
  return engineIds;
}

export function craftMelee(arsenal, stock, id) {
  const rec = MELEE_RECIPES[id];
  if (!rec || !arsenal) return false;
  if (arsenal.unlockedMelee.includes(id)) {
    arsenal.melee = id;
    return true;
  }
  if (rec.reqTech && !hasTech(arsenal, rec.reqTech)) return false;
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
  if (rec.reqTech && !hasTech(arsenal, rec.reqTech)) return false;
  if (!canAfford(stock, rec.cost)) return false;
  pay(stock, rec.cost);
  arsenal.unlockedGuns.push(id);
  arsenal.equippedGun = id;
  return true;
}
