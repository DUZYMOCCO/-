// 人間の敵勢力（山賊・盗賊・武装強盗）：定義・出現抽選・ドロップ
// ゾンビ同様にステルス（視界・スニーク・背後ステルスキル）、罠、乗り物の対象になる。

export const HUMAN_DEFS = Object.freeze({
  bandit: {
    id: 'bandit',
    faction: 'human',
    baseKind: 'walker',
    name: '山賊',
    hpMul: 1.15,
    speedMul: 1.05,
    scaleMul: 1.0,
    visionMul: 1.25,
    skinTint: 0xe6bfa0,
    coatTint: 0x7c482b,
    weight: 45,
    drops: { scrap: 2, cloth: 2, parts: 1, fuel: 0, meds: 1 },
  },
  thief: {
    id: 'thief',
    faction: 'human',
    baseKind: 'runner',
    name: '盗賊',
    hpMul: 0.85,
    speedMul: 1.35,
    scaleMul: 0.96,
    visionMul: 1.35,
    skinTint: 0xe2ba9a,
    coatTint: 0x2b303a,
    weight: 35,
    drops: { scrap: 2, cloth: 3, parts: 2, fuel: 0, meds: 0 },
  },
  robber: {
    id: 'robber',
    faction: 'human',
    baseKind: 'brute',
    name: '武装強盗',
    hpMul: 2.2,
    speedMul: 0.92,
    scaleMul: 1.12,
    visionMul: 1.2,
    skinTint: 0xdcb494,
    coatTint: 0x1d242c,
    weight: 20,
    drops: { scrap: 4, cloth: 2, parts: 4, fuel: 2, meds: 1 },
  },
});

export const HUMAN_IDS = Object.freeze(Object.keys(HUMAN_DEFS));
const TOTAL_WEIGHT = HUMAN_IDS.reduce((sum, id) => sum + HUMAN_DEFS[id].weight, 0);

// 人間敵が携行する近接武器（チャンバラの世界観。銃器は持たない）
export const HUMAN_WEAPONS = Object.freeze({
  bandit: Object.freeze(['stick', 'bat']),
  thief: Object.freeze(['katana', 'stick']),
  robber: Object.freeze(['hammer', 'bat']),
});

/**
 * 人間敵の近接武器IDを決定論的に選ぶ。同じ (variant, seed) は常に同じ武器を返す。
 * 未知の variant は山賊の武器表へフォールバックし、必ず有効な ID を返す。
 */
export function pickHumanWeapon(variant, seed = 1) {
  const table = HUMAN_WEAPONS[variant] || HUMAN_WEAPONS.bandit;
  const n = Number(seed);
  const s = Number.isFinite(n) ? Math.floor(Math.abs(n)) : 1;
  const h = Math.imul(s, 2654435761) >>> 0;
  return table[h % table.length];
}

export function isHumanEnemy(id) {
  return Object.prototype.hasOwnProperty.call(HUMAN_DEFS, id);
}

export function shouldSpawnHuman(rng = Math.random, rate = 0.3) {
  const r = Number(rng());
  return Number.isFinite(r) && r < rate;
}

export function rollHumanKind(rng = Math.random) {
  let roll = Number(rng());
  if (!Number.isFinite(roll)) roll = 0;
  roll = Math.min(Math.max(roll, 0), 1 - Number.EPSILON) * TOTAL_WEIGHT;
  let cursor = 0;
  for (const id of HUMAN_IDS) {
    cursor += HUMAN_DEFS[id].weight;
    if (roll < cursor) return id;
  }
  return HUMAN_IDS[HUMAN_IDS.length - 1];
}

const LABELS = {
  scrap: '鉄くず',
  cloth: '布',
  parts: '機械部品',
  fuel: '燃料',
  meds: '薬品',
  food: '食料',
};

export function rollHumanLoot(id, rng = Math.random) {
  const def = HUMAN_DEFS[id];
  if (!def) return null;

  let luck = Number(rng());
  if (!Number.isFinite(luck)) luck = 0;
  const bonus = luck >= 0.85 ? 2 : luck >= 0.5 ? 1 : 0;

  const loot = { scrap: 0, cloth: 0, parts: 0, fuel: 0, meds: 0, food: 0, label: '' };
  const texts = [];
  for (const res of Object.keys(LABELS)) {
    const base = def.drops[res] ?? 0;
    const amount = base > 0 ? base + bonus : 0;
    loot[res] = amount;
    if (amount > 0) texts.push(`${LABELS[res]}+${amount}`);
  }
  // 人間の敵は約35%で非常食（缶詰・携帯食）を落とす
  const foodRoll = Number(rng());
  if (Number.isFinite(foodRoll) && foodRoll < 0.35) {
    loot.food = 1;
    texts.push(`${LABELS.food}+1`);
  }
  loot.label = texts.length ? `${def.name}：${texts.join('、')}` : `${def.name}：ドロップなし`;
  return loot;
}
