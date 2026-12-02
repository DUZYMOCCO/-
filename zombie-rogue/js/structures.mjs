// 防御用建築（フェンス・バリケード・鉄壁・監視塔）＆生活クラフト設備（暖炉・調理台・作業台・雨水タンク・簡易ベッド）
// Three.js 非依存。

export const STRUCTURE_DEFS = Object.freeze({
  // ── 防御用建築 ─────────────────────────────────────
  wood_fence: {
    id: 'wood_fence',
    category: 'defense',
    name: '木の柵',
    maxHp: 60,
    radius: 1.4,
    thornsDps: 0,
    cost: { scrap: 1, cloth: 1, parts: 0, fuel: 0 },
  },
  barbed_fence: {
    id: 'barbed_fence',
    category: 'defense',
    name: '有刺鉄線フェンス',
    maxHp: 110,
    radius: 1.5,
    thornsDps: 10,
    slow: true,
    cost: { scrap: 2, cloth: 0, parts: 1, fuel: 0 },
  },
  sandbag: {
    id: 'sandbag',
    category: 'defense',
    name: '土嚢バリケード',
    maxHp: 150,
    radius: 1.45,
    thornsDps: 0,
    cost: { scrap: 1, cloth: 2, parts: 0, fuel: 0 },
  },
  steel_wall: {
    id: 'steel_wall',
    category: 'defense',
    name: '鉄の防壁',
    maxHp: 280,
    radius: 1.6,
    thornsDps: 0,
    cost: { scrap: 4, cloth: 0, parts: 2, fuel: 0 },
  },
  watchtower: {
    id: 'watchtower',
    category: 'defense',
    name: '見張りやぐら',
    maxHp: 220,
    radius: 1.5,
    thornsDps: 0,
    turretRange: 14,
    turretDps: 12,
    cost: { scrap: 5, cloth: 0, parts: 3, fuel: 1 },
  },

  // ── 生活クラフト設備 ───────────────────────────────
  fireplace: {
    id: 'fireplace',
    category: 'living',
    name: '石の暖炉',
    maxHp: 120,
    radius: 1.0,
    auraRadius: 5,
    healPerSec: 4,
    infectCleanPerSec: 2,
    cost: { scrap: 2, cloth: 1, parts: 0, fuel: 0 },
  },
  cooking_table: {
    id: 'cooking_table',
    category: 'living',
    name: '調理台',
    maxHp: 90,
    radius: 1.0,
    useRadius: 5,
    cost: { scrap: 2, cloth: 1, parts: 1, fuel: 0 },
  },
  workbench: {
    id: 'workbench',
    category: 'living',
    name: '作業台',
    maxHp: 120,
    radius: 1.0,
    useRadius: 5,
    cost: { scrap: 3, cloth: 0, parts: 2, fuel: 0 },
  },
  water_tank: {
    id: 'water_tank',
    category: 'living',
    name: '雨水タンク',
    maxHp: 100,
    radius: 1.0,
    useRadius: 5,
    cost: { scrap: 2, cloth: 2, parts: 0, fuel: 0 },
  },
  bed: {
    id: 'bed',
    category: 'living',
    name: '簡易ベッド',
    maxHp: 80,
    radius: 1.0,
    useRadius: 5,
    cost: { scrap: 1, cloth: 3, parts: 0, fuel: 0 },
  },
});

export const STRUCTURE_IDS = Object.freeze(Object.keys(STRUCTURE_DEFS));
const RES = ['scrap', 'cloth', 'parts', 'fuel'];

export function createStructureState() {
  return { items: [], nextId: 1, drinkCd: 0, sleepCd: 0, mealBuffT: 0 };
}

export function canPlaceStructure(state, stock, id, maxItems = 24) {
  const def = STRUCTURE_DEFS[id];
  if (!def || !state || !stock) return false;
  if ((state.items?.length ?? 0) >= maxItems) return false;
  return RES.every((k) => (stock[k] ?? 0) >= (def.cost[k] ?? 0));
}

export function placeStructure(state, stock, id, x, z, yaw = 0, maxItems = 24) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (!canPlaceStructure(state, stock, id, maxItems)) return false;
  const def = STRUCTURE_DEFS[id];
  for (const k of RES) {
    const c = def.cost[k] ?? 0;
    if (c > 0) stock[k] = (stock[k] ?? 0) - c;
  }
  const item = {
    id: `st${state.nextId++}`,
    kind: def.id,
    category: def.category,
    x,
    z,
    yaw: Number.isFinite(yaw) ? yaw : 0,
    hp: def.maxHp,
    maxHp: def.maxHp,
  };
  state.items.push(item);
  return item;
}

export function hasNearbyStructure(state, pos, kind, radius = 5) {
  if (!state?.items || !pos) return false;
  return state.items.some((it) => it.kind === kind && it.hp > 0 && Math.hypot(it.x - pos.x, it.z - pos.z) <= radius);
}

/**
 * 調理台・雨水タンク・簡易ベッドなどの生活アクションを実行する
 */
export function useLivingStation(state, stock, playerPos, action) {
  if (!state || !stock || !playerPos) return { ok: false, message: '' };
  if (action === 'cook_meal') {
    if (!hasNearbyStructure(state, playerPos, 'cooking_table', 5)) return { ok: false, message: '調理台の5m以内で使えます' };
    // 食料（food）を持っているなら食料ベースの手料理。未定義stockは従来の布＋薬にフォールバック
    if (stock.food !== undefined) {
      if ((stock.food ?? 0) < 1) return { ok: false, message: '非常食（食料1）が足りない' };
      stock.food -= 1;
      state.mealBuffT = 60;
      return { ok: true, heal: 60, infectReduce: 15, hungerRestore: 85, message: '手料理を食べた！ HP+60・感染-15%・満腹+85%' };
    }
    if ((stock.cloth ?? 0) < 1 || (stock.meds ?? 0) < 1) return { ok: false, message: '材料（布1 薬1）が足りない' };
    stock.cloth -= 1;
    stock.meds -= 1;
    state.mealBuffT = 60;
    return { ok: true, heal: 60, infectReduce: 15, message: '温かい手料理を食べた！ HP+60＆60秒間元気UP！' };
  }
  if (action === 'drink_water') {
    if (!hasNearbyStructure(state, playerPos, 'water_tank', 5)) return { ok: false, message: '雨水タンクの5m以内で使えます' };
    if ((state.drinkCd ?? 0) > 0) return { ok: false, message: `あと${Math.ceil(state.drinkCd)}秒待ってね` };
    state.drinkCd = 20;
    return { ok: true, heal: 20, infectReduce: 30, message: 'きれいな水を飲んだ！ HP+20・感染-30%' };
  }
  if (action === 'sleep_bed') {
    if (!hasNearbyStructure(state, playerPos, 'bed', 5)) return { ok: false, message: '簡易ベッドの5m以内で使えます' };
    if ((state.sleepCd ?? 0) > 0) return { ok: false, message: `あと${Math.ceil(state.sleepCd)}秒待ってね` };
    state.sleepCd = 35;
    return { ok: true, heal: 999, infectReduce: 25, message: '簡易ベッドでぐっすり休んだ！ HP全回復・感染-25%' };
  }
  return { ok: false, message: '' };
}

/**
 * 毎フレームの建築・生活設備処理
 * - 防御建築：敵を押し戻し、有刺鉄線や見張りやぐらはダメージイベントを返す。接触した敵が壁を削る。
 * - 生活設備：暖炉の周囲なら自然回復＆感染浄化。
 */
export function stepStructures(state, playerPos, zombies, dt) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.drinkCd = Math.max(0, (state.drinkCd ?? 0) - step);
  state.sleepCd = Math.max(0, (state.sleepCd ?? 0) - step);
  state.mealBuffT = Math.max(0, (state.mealBuffT ?? 0) - step);

  let warmHeal = 0;
  let warmClean = 0;
  let nearWarmth = false;
  const enemyHits = [];

  for (const it of state.items ?? []) {
    const def = STRUCTURE_DEFS[it.kind];
    if (!def || it.hp <= 0) continue;

    // 暖炉のポカポカ回復オーラ
    if (def.auraRadius && playerPos) {
      const dp = Math.hypot(it.x - playerPos.x, it.z - playerPos.z);
      if (dp <= def.auraRadius) {
        nearWarmth = true;
        warmHeal += (def.healPerSec || 0) * step;
        warmClean += (def.infectCleanPerSec || 0) * step;
      }
    }

    // 防御建築の敵押し戻し＆反撃
    if (def.category === 'defense') {
      const r = def.radius + 0.45;
      for (const z of zombies ?? []) {
        if (!z || z.alive === false || z.demo) continue;
        const dx = z.x - it.x;
        const dz = z.z - it.z;
        const d = Math.hypot(dx, dz);
        if (d < r) {
          // 押し戻し
          const nx = d > 1e-4 ? dx / d : 1;
          const nz = d > 1e-4 ? dz / d : 0;
          z.x = it.x + nx * r;
          z.z = it.z + nz * r;
          // 敵が壁を叩く
          it.hp = Math.max(0, it.hp - 7 * step);
          if (def.thornsDps > 0) {
            enemyHits.push({ zombie: z, damage: def.thornsDps * step, slow: Boolean(def.slow), cause: 'trap' });
          }
        }
      }
      // 見張りやぐらの自動牽制
      if (def.turretRange && def.turretDps) {
        let closest = null;
        let bestD = def.turretRange;
        for (const z of zombies ?? []) {
          if (!z || z.alive === false || z.demo) continue;
          const d = Math.hypot(z.x - it.x, z.z - it.z);
          if (d < bestD) { bestD = d; closest = z; }
        }
        if (closest) {
          enemyHits.push({ zombie: closest, damage: def.turretDps * step, slow: false, cause: 'trap' });
        }
      }
    }
  }

  state.items = (state.items ?? []).filter((it) => it.hp > 0);
  return {
    nearWarmth,
    warmHeal,
    warmClean,
    enemyHits,
    mealSpeedMul: state.mealBuffT > 0 ? 1.12 : 1,
  };
}
