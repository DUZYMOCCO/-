// ゾンビ亜種モンスター：定義・出現抽選・ドロップ・連鎖爆発
// Three.js 非依存。tint / emissive は 0xRRGGBB の数値（描画側で THREE.Color に渡す）。

export const MONSTER_DEFS = Object.freeze({
  walker: {
    id: 'walker',
    baseKind: 'walker',
    name: '徘徊ゾンビ',
    hpMul: 1,
    speedMul: 1,
    scaleMul: 1,
    tint: 0x86a06b,
    weight: 40,
    drops: { scrap: 1, cloth: 0, parts: 0, fuel: 0 },
  },
  runner: {
    id: 'runner',
    baseKind: 'runner',
    name: '高速ランナー',
    hpMul: 0.7,
    speedMul: 1.8,
    scaleMul: 0.9,
    tint: 0xb9c46a,
    weight: 22,
    drops: { scrap: 1, cloth: 1, parts: 0, fuel: 0 },
  },
  bomber: {
    id: 'bomber',
    baseKind: 'walker',
    name: '自爆ボマー',
    hpMul: 1.4,
    speedMul: 1.1,
    scaleMul: 1.15,
    tint: 0xd8433a,
    emissive: 0xff3b2f,
    explodeRadius: 4.5,
    explodeDamage: 90,
    weight: 12,
    drops: { scrap: 2, cloth: 1, parts: 1, fuel: 0 },
  },
  juggernaut: {
    id: 'juggernaut',
    baseKind: 'brute',
    name: '装甲ジャガーノート',
    hpMul: 4.2,
    speedMul: 0.75,
    scaleMul: 1.9,
    tint: 0x6a7a8c,
    emissive: 0x101820,
    weight: 6,
    drops: { scrap: 6, cloth: 2, parts: 9, fuel: 2 },
  },
  stalker: {
    id: 'stalker',
    baseKind: 'runner',
    name: '跳躍ストーカー',
    hpMul: 0.9,
    speedMul: 2.2,
    scaleMul: 1.05,
    tint: 0x3d2f52,
    emissive: 0x1a0f26,
    weight: 12,
    drops: { scrap: 1, cloth: 3, parts: 1, fuel: 0 },
  },
  spitter: {
    id: 'spitter',
    baseKind: 'spitter',
    name: '酸スピッター',
    hpMul: 1.2,
    speedMul: 0.9,
    scaleMul: 1.1,
    tint: 0x9ad14a,
    emissive: 0x2d4a12,
    weight: 8,
    drops: { scrap: 0, cloth: 2, parts: 1, fuel: 1 },
  },
});

export const MONSTER_IDS = Object.freeze(Object.keys(MONSTER_DEFS));

const TOTAL_WEIGHT = MONSTER_IDS.reduce((sum, id) => sum + MONSTER_DEFS[id].weight, 0);

export function rollMonsterKind(rng = Math.random) {
  let roll = Number(rng());
  if (!Number.isFinite(roll)) roll = 0;
  roll = Math.min(Math.max(roll, 0), 1 - Number.EPSILON) * TOTAL_WEIGHT;
  let cursor = 0;
  for (const id of MONSTER_IDS) {
    cursor += MONSTER_DEFS[id].weight;
    if (roll < cursor) return id;
  }
  return MONSTER_IDS[MONSTER_IDS.length - 1];
}

const RESOURCE_LABELS = {
  scrap: '鉄くず',
  cloth: '布',
  parts: '機械部品',
  fuel: '燃料',
};

export function rollLoot(monsterId, rng = Math.random) {
  const def = MONSTER_DEFS[monsterId];
  if (!def) return null;

  // 1回の抽選で +0 / +1 / +2 の追加分（0個の資源は増えない）
  let luck = Number(rng());
  if (!Number.isFinite(luck)) luck = 0;
  const bonus = luck >= 0.85 ? 2 : luck >= 0.5 ? 1 : 0;

  const loot = { scrap: 0, cloth: 0, parts: 0, fuel: 0, label: '' };
  const parts = [];
  for (const res of Object.keys(RESOURCE_LABELS)) {
    const base = def.drops[res] ?? 0;
    const amount = base > 0 ? base + bonus : 0;
    loot[res] = amount;
    if (amount > 0) parts.push(`${RESOURCE_LABELS[res]}+${amount}`);
  }

  loot.label = parts.length ? `${def.name}：${parts.join('、')}` : `${def.name}：ドロップなし`;
  return loot;
}

export function chainExplosion(origin, zombies, radius = 4.5, damage = 90) {
  const hits = [];
  const ox = origin?.x ?? 0;
  const oz = origin?.z ?? 0;
  const r = Number.isFinite(radius) && radius > 0 ? radius : 0;
  const power = Number.isFinite(damage) && damage > 0 ? damage : 0;
  if (r === 0 || power === 0) return hits;

  for (const zombie of zombies ?? []) {
    if (!zombie || zombie.alive === false) continue;
    const dx = zombie.x - ox;
    const dz = zombie.z - oz;
    const dist = Math.hypot(dx, dz);
    if (dist > r) continue;

    // 爆心から遠いほどダメージと吹き飛ばしが減衰（縁で 40%）
    const falloff = 1 - 0.6 * (dist / r);
    const push = 6 * (1 - 0.5 * (dist / r));
    const dirX = dist > 1e-6 ? dx / dist : 0;
    const dirZ = dist > 1e-6 ? dz / dist : 0;

    hits.push({
      zombie,
      damage: power * falloff,
      knockbackX: dirX * push,
      knockbackZ: dirZ * push,
      distance: dist,
    });
  }

  return hits;
}
