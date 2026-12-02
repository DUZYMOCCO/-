// 誰かの家（普通の人・フレンドリー・行商人・山賊の住処）の生成・交流・取引・襲撃
// Three.js 非依存。
import { planMapSites, planWideHouses } from './world_scale.mjs?v=34';

export const HOUSE_TYPES = Object.freeze({
  ordinary: {
    id: 'ordinary',
    name: '民家',
    resident: '住人',
    hostile: false,
    lines: [
      'あ、どうも。ゾンビじゃないですよね？',
      'お隣さん、昨日からうめき声うるさいんですよ…',
      '鉄柵とUVライトで何とか防いでますよ',
      '回覧板ですか？ 今はゾンビ出没マップ回してます',
    ],
  },
  friendly: {
    id: 'friendly',
    name: '親切な家',
    resident: '隣人',
    hostile: false,
    lines: [
      'お疲れさま！ UVライトの中なら安全だよ！',
      '怪我してない？ バリケードの中で少し休んでいきなよ',
      'よくここまで生きてきたね、少し分けてあげるよ！',
      '困ったときはお互いさまだよ！',
    ],
  },
  trader: {
    id: 'trader',
    name: '行商人の家',
    resident: '行商人',
    hostile: false,
    lines: [
      'いらっしゃい！ 柵の中なら安全に取引できるよ！',
      '鉄でも布でも歓迎！ なんでも交換するよ',
      '終末世界でも商売繁盛、いい部品入ってるよ！',
      'おっ、いい目をしてるね。取引してく？',
    ],
  },
  bandit: {
    id: 'bandit',
    name: '怪しい家',
    resident: '山賊',
    hostile: true,
    lines: [
      '誰だテメェ！ 俺らのアジトだぞ！',
      'カモが自分から玄関に来たぜ！',
      '合言葉は？ …嘘だ、身ぐるみ置いてけ！',
    ],
  },
});

export const TRADE_OFFERS = Object.freeze([
  { id: 't_parts', name: '部品×2', icon: 'parts', give: { scrap: 3 }, get: { parts: 2 } },
  { id: 't_meds', name: '薬×2', icon: 'meds', give: { cloth: 2 }, get: { meds: 2 } },
  { id: 't_fuel', name: '燃料×2', icon: 'fuel', give: { scrap: 4 }, get: { fuel: 2 } },
  { id: 't_steel', name: '鋼鉄×2', icon: 'steel', give: { scrap: 3, cloth: 1 }, get: { steel: 2 } },
  { id: 't_smoke', name: '煙幕×2', icon: 'smoke', give: { cloth: 2, scrap: 1 }, get: { smokes: 2 } },
  { id: 't_explosive', name: '爆薬×1', icon: 'explosive', give: { parts: 2, fuel: 1 }, get: { explosive: 1 } },
  { id: 't_food', name: '非常食×2', icon: 'food', give: { scrap: 1, cloth: 1 }, get: { food: 2 } },
]);

function isClearOfObstacles(x, z, radius, boxes) {
  if (!boxes?.length) return true;
  for (const b of boxes) {
    if (!b || b.barrier || (b.h ?? 1) <= 0.2) continue;
    const hw = (b.w ?? 1) * 0.5 + radius;
    const hd = (b.d ?? 1) * 0.5 + radius;
    if (Math.abs(x - b.x) < hw && Math.abs(z - b.z) < hd) return false;
  }
  return true;
}

export function createHousesState(map, rng = Math.random) {
  const half = Math.max(26, (map?.half ?? 48) - 10);
  const start = map?.playerStart ?? { x: 0, z: 0 };
  const boxes = map?.boxes ?? [];
  // 脈絡ある集落配置がマップに定義されている場合（frontier 4エリア構成）はそれを使う
  if (Array.isArray(map?.villageHouses) && map.villageHouses.length) {
    return {
      items: map.villageHouses.map((h) => ({
        id: h.id, kind: h.kind, name: HOUSE_TYPES[h.kind].name, x: h.x, z: h.z, yaw: h.yaw,
        gifted: false, triggered: false, looted: false, restCd: 0,
        bubbleText: '', bubbleTtl: 0, bubbleCd: 1 + rng() * 3,
      })),
    };
  }
  // 広大マップ：40m以上離して「旅して見つける」配置。地形と供給所を避ける。
  if ((map?.half ?? 48) >= 90) {
    const anchors = planMapSites(map).slice(1);
    const plan = planWideHouses(start, map.half, rng, {
      avoid: anchors,
      isOpen: (p) => isClearOfObstacles(p.x, p.z, 4.2, boxes),
    });
    return {
      items: plan.map((h) => {
        let yaw = h.yaw;
        for (const dy of [0, Math.PI * 0.5, -Math.PI * 0.5, Math.PI]) {
          const ty = h.yaw + dy;
          if (isClearOfObstacles(h.x + Math.sin(ty) * 3.2, h.z + Math.cos(ty) * 3.2, 1.8, boxes)) { yaw = ty; break; }
        }
        return {
          id: h.id, kind: h.kind, name: HOUSE_TYPES[h.kind].name, x: h.x, z: h.z, yaw,
          gifted: false, triggered: false, looted: false, restCd: 0,
          bubbleText: '', bubbleTtl: 0, bubbleCd: 1 + rng() * 3,
        };
      }),
    };
  }
  const kinds = ['ordinary', 'friendly', 'trader', 'bandit', rng() < 0.5 ? 'trader' : 'bandit'];
  const items = [];

  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[i];
    const baseAngle = (i / kinds.length) * Math.PI * 2 + (rng() - 0.5) * 0.6;
    const baseDist = 16 + rng() * Math.max(8, half - 18);
    let x = Math.max(-half, Math.min(half, start.x + Math.cos(baseAngle) * baseDist));
    let z = Math.max(-half, Math.min(half, start.z + Math.sin(baseAngle) * baseDist));
    let yaw = Math.atan2(start.x - x, start.z - z);

    // 建物・車・障害物・他の家と重ならない安全な空き地を探索（玄関前のクリアランスも含む）
    let placed = false;
    for (let attempt = 0; attempt < 48; attempt++) {
      const ang = attempt === 0 ? baseAngle : baseAngle + (attempt * 0.57) + (rng() - 0.5) * 0.35;
      const dist = attempt === 0 ? baseDist : 14 + rng() * Math.max(10, half - 16);
      const cx = Math.max(-half, Math.min(half, start.x + Math.cos(ang) * dist));
      const cz = Math.max(-half, Math.min(half, start.z + Math.sin(ang) * dist));
      if (Math.hypot(cx - start.x, cz - start.z) < 11) continue;
      if (items.some((o) => Math.hypot(cx - o.x, cz - o.z) < 12)) continue;
      const clearR = attempt < 28 ? 3.8 : 2.8;
      if (!isClearOfObstacles(cx, cz, clearR, boxes)) continue;
      // 玄関前（正面方向3.2m先）にも車や壁がない向きを選ぶ
      const baseYaw = Math.atan2(start.x - cx, start.z - cz);
      let chosenYaw = null;
      for (const dy of [0, Math.PI * 0.5, -Math.PI * 0.5, Math.PI]) {
        const ty = baseYaw + dy;
        const fx = cx + Math.sin(ty) * 3.2;
        const fz = cz + Math.cos(ty) * 3.2;
        if (isClearOfObstacles(fx, fz, 1.8, boxes)) {
          chosenYaw = ty;
          break;
        }
      }
      if (chosenYaw === null && attempt < 36) continue;
      x = cx;
      z = cz;
      yaw = chosenYaw ?? baseYaw;
      placed = true;
      break;
    }
    if (!placed && boxes.length) {
      // フォールバックでも最低限の非重複位置を確保
      for (let gx = -half + 6; gx <= half - 6 && !placed; gx += 6) {
        for (let gz = -half + 6; gz <= half - 6 && !placed; gz += 6) {
          if (Math.hypot(gx - start.x, gz - start.z) < 10) continue;
          if (items.some((o) => Math.hypot(gx - o.x, gz - o.z) < 10)) continue;
          if (isClearOfObstacles(gx, gz, 2.8, boxes)) {
            x = gx;
            z = gz;
            yaw = Math.atan2(start.x - x, start.z - z);
            placed = true;
          }
        }
      }
    }

    const def = HOUSE_TYPES[kind];
    items.push({
      id: `hs${i + 1}`,
      kind,
      name: def.name,
      x,
      z,
      yaw,
      gifted: false,
      triggered: false,
      looted: false,
      restCd: 0,
      bubbleText: '',
      bubbleTtl: 0,
      bubbleCd: 1 + rng() * 3,
    });
  }
  return { items };
}

export function findNearbyHouse(state, pos, radius = 5.4) {
  if (!state?.items || !pos) return null;
  let best = null;
  let bestD = radius;
  for (const h of state.items) {
    const d = Math.hypot(h.x - pos.x, h.z - pos.z);
    if (d <= bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}

export function stepHouses(state, playerPos, dt, rng = Math.random, zombies = null) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const ambushes = [];
  const bubbles = [];
  const SAFE_RADIUS = 5.2;

  for (const h of state?.items ?? []) {
    h.restCd = Math.max(0, (h.restCd ?? 0) - step);
    h.bubbleTtl = Math.max(0, (h.bubbleTtl ?? 0) - step);
    h.bubbleCd = Math.max(0, (h.bubbleCd ?? 0) - step);

    // ダイイングライト風セーフゾーン：非敵対の家のUVライト＆バリケード圏内へ敵を侵入させない
    if (h.kind !== 'bandit' && zombies?.length) {
      for (const z of zombies) {
        if (!z || !z.alive || z.demo) continue;
        const dx = z.x - h.x;
        const dz = z.z - h.z;
        const dist = Math.hypot(dx, dz);
        if (dist < SAFE_RADIUS) {
          const nx = dist > 0.01 ? dx / dist : Math.sin(h.yaw || 0);
          const nz = dist > 0.01 ? dz / dist : Math.cos(h.yaw || 0);
          z.x = h.x + nx * SAFE_RADIUS;
          z.z = h.z + nz * SAFE_RADIUS;
          z.stagger = Math.max(z.stagger || 0, 0.25);
        }
      }
    }

    if (!playerPos) continue;
    const d = Math.hypot(h.x - playerPos.x, h.z - playerPos.z);

    // 山賊の住処に近づくと待ち伏せ発動
    if (h.kind === 'bandit' && !h.triggered && d <= 11.5) {
      h.triggered = true;
      const def = HOUSE_TYPES.bandit;
      h.bubbleText = def.lines[Math.floor(rng() * def.lines.length)];
      h.bubbleTtl = 4.0;
      const guards = [];
      const count = 2 + (rng() < 0.45 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const ang = h.yaw + (i - (count - 1) / 2) * 0.7;
        guards.push({
          x: h.x + Math.sin(ang) * 3.4,
          z: h.z + Math.cos(ang) * 3.4,
          yaw: ang,
          kind: i === 0 ? 'robber' : 'bandit',
        });
      }
      ambushes.push({ house: h, guards });
    }

    // 非敵対の家の住人が近づいたプレイヤーに吹き出しで話しかける
    if (h.kind !== 'bandit' && d <= 14 && h.bubbleTtl <= 0 && h.bubbleCd <= 0) {
      const lines = HOUSE_TYPES[h.kind].lines;
      h.bubbleText = lines[Math.floor(rng() * lines.length)];
      h.bubbleTtl = 3.8;
      h.bubbleCd = 7 + rng() * 5;
    }

    if (h.bubbleTtl > 0 && h.bubbleText) {
      bubbles.push({
        id: h.id,
        x: h.x,
        y: 2.45,
        z: h.z,
        text: h.bubbleText,
        ttl: h.bubbleTtl,
      });
    }
  }

  return { ambushes, bubbles };
}

export function interactHouse(state, stock, houseId, nearbyEnemies = 0) {
  const h = state?.items?.find((it) => it.id === houseId);
  if (!h || !stock) return { ok: false, message: '' };

  if (h.kind === 'trader') {
    return { ok: true, openTrade: true, heal: 0, infectReduce: 0, message: '行商人と取引' };
  }

  if (h.kind === 'ordinary') {
    if (!h.gifted) {
      h.gifted = true;
      stock.cloth = (stock.cloth ?? 0) + 1;
      stock.meds = (stock.meds ?? 0) + 1;
      return { ok: true, heal: 25, infectReduce: 10, message: 'おすそ分けをもらった（布+1 薬+1 HP+25）' };
    }
    if (h.restCd > 0) return { ok: false, message: `あと${Math.ceil(h.restCd)}秒` };
    h.restCd = 25;
    return { ok: true, heal: 25, infectReduce: 10, message: 'お茶を飲んでひと休み（HP+25）' };
  }

  if (h.kind === 'friendly') {
    let bonus = '';
    if (!h.gifted) {
      h.gifted = true;
      stock.scrap = (stock.scrap ?? 0) + 2;
      stock.meds = (stock.meds ?? 0) + 2;
      stock.food = (stock.food ?? 0) + 1;
      stock.hunger = Math.min(100, (stock.hunger ?? 100) + 25);
      bonus = '・鉄+2 薬+2 食料+1 満腹+25%';
    } else if (h.restCd > 0) {
      return { ok: false, message: `あと${Math.ceil(h.restCd)}秒` };
    }
    h.restCd = 25;
    return { ok: true, heal: 60, infectReduce: 25, message: `温かいスープで回復！（HP+60 感染-25%${bonus}）` };
  }

  if (h.kind === 'bandit') {
    if (h.looted) return { ok: false, message: 'もう空っぽだ' };
    if (nearbyEnemies > 0) return { ok: false, message: '先に家の山賊を片付けよう' };
    h.looted = true;
    stock.scrap = (stock.scrap ?? 0) + 5;
    stock.parts = (stock.parts ?? 0) + 3;
    stock.fuel = (stock.fuel ?? 0) + 2;
    return { ok: true, heal: 0, infectReduce: 0, lootedBandit: true, message: '山賊の隠し物資を回収！（鉄+5 部+3 燃+2）' };
  }

  return { ok: false, message: '' };
}

export function canTrade(stock, offerId) {
  const offer = TRADE_OFFERS.find((o) => o.id === offerId);
  if (!offer || !stock) return false;
  return Object.entries(offer.give).every(([k, v]) => (stock[k] ?? 0) >= v);
}

export function executeTrade(stock, offerId) {
  const offer = TRADE_OFFERS.find((o) => o.id === offerId);
  if (!offer || !canTrade(stock, offerId)) return false;
  for (const [k, v] of Object.entries(offer.give)) {
    stock[k] = (stock[k] ?? 0) - v;
  }
  for (const [k, v] of Object.entries(offer.get)) {
    stock[k] = (stock[k] ?? 0) + v;
  }
  return offer;
}
