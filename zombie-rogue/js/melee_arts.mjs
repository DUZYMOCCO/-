// 物理近接＆弓・クロスボウ戦術：矢種・ガード／パリィ・武器の研ぎ
// Three.js 非依存。実際のダメージ適用は呼び出し側が行う（このモジュールは数値と状態だけ返す）。

export const ARROW_TYPES = Object.freeze({
  wood: {
    id: 'wood',
    name: '木矢',
    dmgMul: 1.0,
    pierce: false,
    burnDps: 0,
    burnTime: 0,
    stun: 0,
    knockback: 0,
    noiseRadius: 4,   // 静音4m
    cost: {},
    batch: 0,         // クラフト不可（拾うだけ）
  },
  iron: {
    id: 'iron',
    name: '鉄矢',
    dmgMul: 1.45,
    pierce: true,     // 装甲貫通
    burnDps: 0,
    burnTime: 0,
    stun: 0,
    knockback: 0,
    noiseRadius: 6,
    cost: { scrap: 1 },
    batch: 5,
  },
  fire: {
    id: 'fire',
    name: '火矢',
    dmgMul: 1.2,
    pierce: false,
    burnDps: 14,
    burnTime: 4,
    stun: 0,
    knockback: 0,
    noiseRadius: 8,
    cost: { cloth: 1, fuel: 1 },
    batch: 3,
  },
  shock: {
    id: 'shock',
    name: '衝撃ボルト',
    dmgMul: 1.1,
    pierce: false,
    burnDps: 0,
    burnTime: 0,
    stun: 1.2,
    knockback: 6,
    noiseRadius: 6,
    cost: { scrap: 1, parts: 1 },
    batch: 3,
  },
});

export const MELEE_CFG = Object.freeze({
  guardWindow: 0.45,   // パリィ受付秒数
  counterMul: 2.2,     // パリィ後のカウンター倍率
  parryStun: 1.4,
  sharpenTime: 30,     // 切れ味UPの持続
  sharpDmgMul: 1.3,
  maxDurability: 100,
  sharpenCost: { scrap: 1 },
});

function isStocked(state, type) {
  return (state.arrows?.[type] ?? 0) > 0;
}

export function createMeleeArtsState() {
  return {
    arrowType: 'wood',
    arrows: { iron: 0, fire: 0, shock: 0 },
    durability: MELEE_CFG.maxDurability,
    sharpT: 0,
    guardT: 0,
  };
}

export function craftArrows(state, stock, type) {
  const def = ARROW_TYPES[type];
  if (!def || type === 'wood') return false;
  const cost = Object.entries(def.cost);
  if (!cost.every(([res, amount]) => (stock?.[res] ?? 0) >= amount)) return false;

  for (const [res, amount] of cost) stock[res] = (stock[res] ?? 0) - amount;
  state.arrows[type] = (state.arrows[type] ?? 0) + def.batch;
  return true;
}

export function selectArrow(state, type) {
  const def = ARROW_TYPES[type];
  if (!def) return false;
  if (type !== 'wood' && !isStocked(state, type)) return false;
  state.arrowType = type;
  return true;
}

export function consumeArrow(state) {
  let type = state.arrowType;
  if (type !== 'wood' && !isStocked(state, type)) {
    type = 'wood';           // 在庫切れは木矢へフォールバック
    state.arrowType = 'wood';
  } else if (type !== 'wood') {
    state.arrows[type] -= 1;
  }

  const def = ARROW_TYPES[type];
  return {
    type,
    dmgMul: def.dmgMul,
    pierce: def.pierce,
    burnDps: def.burnDps,
    burnTime: def.burnTime,
    stun: def.stun,
    knockback: def.knockback,
  };
}

export function triggerGuard(state) {
  state.guardT = MELEE_CFG.guardWindow;
  return state.guardT;
}

export function resolveParry(state, incomingDamage) {
  const damage = Number.isFinite(incomingDamage) && incomingDamage > 0 ? incomingDamage : 0;
  if ((state.guardT ?? 0) > 0) {
    state.guardT = 0; // パリィは1回で消費
    return {
      parried: true,
      damageTaken: 0,
      counterMul: MELEE_CFG.counterMul,
      stun: MELEE_CFG.parryStun,
    };
  }
  return { parried: false, damageTaken: damage, counterMul: 1, stun: 0 };
}

export function sharpenWeapon(state, stock) {
  const cost = MELEE_CFG.sharpenCost;
  if ((stock?.scrap ?? 0) < cost.scrap) return false;
  stock.scrap -= cost.scrap;
  state.durability = MELEE_CFG.maxDurability;
  state.sharpT = MELEE_CFG.sharpenTime;
  return true;
}

export function stepMeleeArts(state, dt) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.guardT = Math.max(0, (state.guardT ?? 0) - step);
  state.sharpT = Math.max(0, (state.sharpT ?? 0) - step);
  return { meleeDmgMul: (state.sharpT ?? 0) > 0 ? MELEE_CFG.sharpDmgMul : 1 };
}
