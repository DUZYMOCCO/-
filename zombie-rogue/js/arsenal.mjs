// ローグライク武装＆技術開発進行
// 序盤は物理的打撃・斬撃（木の棒→くぎバット→鉄ハンマー→日本刀）と静音飛び道具（手作り弓→スポーツクロスボウ）。
// 生産ルート・材料開発（火薬・銃器開発 → 重火器・爆発物開発）を進めて初めて銃・地雷・戦車・ヘリが作れる。

export const TECH_RECIPES = Object.freeze({
  gunsmith: {
    id: 'gunsmith',
    name: '火薬・銃器開発',
    desc: '銃器・電撃コイル・武装バイクの生産ルートを解放',
    cost: { scrap: 8, cloth: 2, parts: 5, fuel: 0 },
  },
  ordnance: {
    id: 'ordnance',
    name: '重火器・爆発物開発',
    desc: '地雷・ロケット・戦車・戦闘ヘリの生産ルートを解放',
    reqTech: 'gunsmith',
    cost: { scrap: 14, cloth: 0, parts: 10, fuel: 4 },
  },
});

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
    desc: '打撃＋出血',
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
    desc: '高速3連撃の斬撃装備',
    dmgScale: 1.0,
    cost: { scrap: 5, cloth: 1, parts: 4, fuel: 0 },
  },
});

export const GUN_RECIPES = Object.freeze({
  // 序盤の物理・静音飛び道具（技術開発不要）
  bow: {
    id: 'bow',
    engineId: 'pistol',
    name: '手作り弓',
    category: 'primitive',
    silentNoise: 4,
    cost: { scrap: 1, cloth: 2, parts: 0, fuel: 0 },
  },
  crossbow: {
    id: 'crossbow',
    engineId: 'sniper',
    name: 'スポーツクロスボウ',
    category: 'primitive',
    silentNoise: 4.5,
    cost: { scrap: 3, cloth: 2, parts: 1, fuel: 0 },
  },
  // Tier 1：火薬・銃器開発後に解放される貴重品
  pistol: {
    id: 'pistol',
    engineId: 'pistol',
    name: 'ハンドガン',
    category: 'firearm',
    reqTech: 'gunsmith',
    cost: { scrap: 5, cloth: 0, parts: 3, fuel: 0 },
  },
  shotgun: {
    id: 'shotgun',
    engineId: 'shotgun',
    name: 'ショットガン',
    category: 'firearm',
    reqTech: 'gunsmith',
    cost: { scrap: 7, cloth: 0, parts: 5, fuel: 0 },
  },
  rifle: {
    id: 'rifle',
    engineId: 'rifle',
    name: 'ライフル',
    category: 'firearm',
    reqTech: 'gunsmith',
    cost: { scrap: 8, cloth: 0, parts: 6, fuel: 0 },
  },
  magnum: {
    id: 'magnum',
    engineId: 'magnum',
    name: 'マグナム',
    category: 'firearm',
    reqTech: 'gunsmith',
    cost: { scrap: 8, cloth: 0, parts: 6, fuel: 0 },
  },
  sniper: {
    id: 'sniper',
    engineId: 'sniper',
    name: 'スナイパー',
    category: 'firearm',
    reqTech: 'gunsmith',
    cost: { scrap: 9, cloth: 0, parts: 7, fuel: 0 },
  },
  // Tier 2：重火器・爆発物開発後に解放
  rocket: {
    id: 'rocket',
    engineId: 'rocket',
    name: 'ロケット',
    category: 'explosive',
    reqTech: 'ordnance',
    cost: { scrap: 12, cloth: 0, parts: 10, fuel: 3 },
  },
});

export const TRAP_TECH_REQ = Object.freeze({
  spike: null,
  decoy: null,
  shock: 'gunsmith',
  mine: 'ordnance',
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

export function createArsenal() {
  return {
    melee: 'stick',
    unlockedMelee: ['stick'],
    unlockedGuns: [],
    equippedGun: null,
    unlockedTech: [],
  };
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
