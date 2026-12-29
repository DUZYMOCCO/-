/**
 * 僕、アルバイトォォ！3D — コンビニ空間レイアウト・都会の街並み当たり判定・スポット定義（DOM/Three非依存）
 * store-builder.js / exterior-scenery.js（3D建築）と engine.js（移動・AI・当たり判定）の単一データ源。
 */

export const STORE_BOUNDS = {
  minX: -5.8,
  maxX: 5.8,
  minZ: -4.8,
  maxZ: 4.8,
  ceilingY: 3.3,
  doorMinX: -1.35,
  doorMaxX: 1.35,
  doorZ: 5.0,
  exteriorMinX: -480,
  exteriorMaxX: 480,
  exteriorMinZ: -480,
  exteriorMaxZ: 480,
};

// レジカウンター上の商品配置スロット（POS・ホットスナック間の開放天板）
export const COUNTER_SLOTS = [
  { x: -2.96, y: 0.96, z: -2.84 },
  { x: -2.66, y: 0.96, z: -2.82 },
  { x: -3.26, y: 0.96, z: -2.81 },
];

// 店内什器の AABB（3D描画と当たり判定で完全一致）
export const COLLIDERS = [
  // レジカウンター本体（正面・左壁に付けて裏通路を確保）
  { id: 'counter_main', minX: -5.75, maxX: -1.65, minZ: -3.20, maxZ: -2.55, height: 0.96 },
  // レジカウンターL字リターン（右側・奥壁との間に1.45mのスタッフ出入口を確保）
  { id: 'counter_side', minX: -1.95, maxX: -1.55, minZ: -3.35, maxZ: -2.55, height: 0.96 },
  // 中央ゴンドラ棚（左列）
  { id: 'gondola_left', minX: -2.05, maxX: -1.15, minZ: -0.7, maxZ: 2.9, height: 1.65 },
  // 中央ゴンドラ棚（右列）
  { id: 'gondola_right', minX: 1.35, maxX: 2.25, minZ: -0.7, maxZ: 2.9, height: 1.65 },
  // 右壁ドリンクショーケース（冷蔵庫）
  { id: 'drink_cooler', minX: 4.95, maxX: 5.85, minZ: -3.5, maxZ: 2.5, height: 2.15 },
  // 奥壁お弁当・おにぎりオープンケース
  { id: 'bento_case', minX: 0.5, maxX: 4.8, minZ: -4.85, maxZ: -4.05, height: 1.85 },
  // 前左マガジンラック
  { id: 'magazine_rack', minX: -5.15, maxX: -2.05, minZ: 4.28, maxZ: 4.88, height: 1.25 },
  // 前右ATM・コピー機
  { id: 'atm_corner', minX: 3.15, maxX: 5.7, minZ: 3.65, maxZ: 4.85, height: 1.45 },
];

// 正面ガラス壁コライダー（自動ドア開口 x ∈ [-1.35, 1.35] を開放して内外を往来可能）
export const FRONT_WALL_COLLIDERS = [
  { id: 'front_wall_left', minX: -6.2, maxX: -1.35, minZ: 4.82, maxZ: 5.18 },
  { id: 'front_wall_right', minX: 1.35, maxX: 6.2, minZ: 4.82, maxZ: 5.18 },
];

// 屋外の街並み・駐車場・店舗外壁コライダー（exterior-scenery.js と一致）
export const SHOP_VERGE_X = 8.4;
export const SHOP_POLES = [
  [-12.2,12.72],[-8.8,12.84],[5.8,13.1],[14.8,13.1],
  [-8.5,22.9],[8.5,23.2],
];
export const EXTERIOR_COLLIDERS = [
  { id: 'store_ext_left', minX: -6.25, maxX: -5.8, minZ: -5.2, maxZ: 5.18 },
  { id: 'store_ext_right', minX: 5.8, maxX: 6.25, minZ: -5.2, maxZ: 5.18 },
  { id: 'store_ext_back', minX: -6.25, maxX: 6.25, minZ: -5.25, maxZ: -4.82 },
  { id: 'ext_vending', minX: 4.58, maxX: 5.72, minZ: 5.16, maxZ: 5.92 },
  { id: 'ext_trash_bins', minX: -5.32, maxX: -3.98, minZ: 5.18, maxZ: 5.86 },
  { id: 'ext_car_1', minX: -4.15, maxX: -2.25, minZ: 7.85, maxZ: 12.25 },
  { id: 'ext_car_2', minX: 4.65, maxX: 6.55, minZ: 7.95, maxZ: 12.35 },
  { id: 'ext_pylon_sign', minX: -7.95, maxX: -7.25, minZ: 12.25, maxZ: 12.95 },
  { id: 'ext_hedge_left', minX: -9.8, maxX: -8.6, minZ: 6.5, maxZ: 11.1 },
  { id: 'ext_hedge_right', minX: SHOP_VERGE_X-.6, maxX: SHOP_VERGE_X+.6, minZ: 6.5, maxZ: 11.1 },
  ...SHOP_POLES.map(([x,z],i)=>({ id:'ext_pole_'+i,minX:x-.16,maxX:x+.16,minZ:z-.16,maxZ:z+.16 })),
];

// 1km×1km 美原町実在建物用の軽量空間ハッシュグリッド（O(1)衝突判定・整数キー・差分削除＆動的瓦礫分離）
const GRID_CELL = 24;
const cellKey = (gx, gz) => ((gx + 32768) << 16) | ((gz + 32768) & 0xffff);
let townGrid = new Map();
let bldIndex = new Map();
let rubbleGrid = new Map();
let townColliderCount = 0;

export function setTownColliders(aabbs) {
  townGrid = new Map();
  bldIndex = new Map();
  townColliderCount = 0;
  if (!Array.isArray(aabbs)) return;
  for (let i = 0; i < aabbs.length; i++) {
    const c = aabbs[i];
    const gx0 = Math.floor(c.minX / GRID_CELL);
    const gx1 = Math.floor(c.maxX / GRID_CELL);
    const gz0 = Math.floor(c.minZ / GRID_CELL);
    const gz1 = Math.floor(c.maxZ / GRID_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = cellKey(gx, gz);
        let list = townGrid.get(key);
        if (!list) {
          list = [];
          townGrid.set(key, list);
        }
        list.push(c);
      }
    }
    if (c.bldId) {
      let own = bldIndex.get(c.bldId);
      if (!own) {
        own = [];
        bldIndex.set(c.bldId, own);
      }
      own.push(c);
    }
    townColliderCount++;
  }
}

export function removeTownCollidersByBldId(bldId) {
  if (!bldId) return 0;
  const own = bldIndex.get(bldId);
  if (!own || own.length === 0) return 0;
  let removed = 0;
  for (let i = 0; i < own.length; i++) {
    const c = own[i];
    const gx0 = Math.floor(c.minX / GRID_CELL);
    const gx1 = Math.floor(c.maxX / GRID_CELL);
    const gz0 = Math.floor(c.minZ / GRID_CELL);
    const gz1 = Math.floor(c.maxZ / GRID_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = cellKey(gx, gz);
        const list = townGrid.get(key);
        if (!list) continue;
        const idx = list.indexOf(c);
        if (idx >= 0) {
          list[idx] = list[list.length - 1];
          list.pop();
          if (list.length === 0) townGrid.delete(key);
        }
      }
    }
    removed++;
  }
  bldIndex.delete(bldId);
  townColliderCount = Math.max(0, townColliderCount - removed);
  return removed;
}

export function setDynamicRubbleColliders(aabbs) {
  rubbleGrid.clear();
  if (!Array.isArray(aabbs) || aabbs.length === 0) return;
  for (let i = 0; i < aabbs.length; i++) {
    const c = aabbs[i];
    const gx0 = Math.floor(c.minX / GRID_CELL);
    const gx1 = Math.floor(c.maxX / GRID_CELL);
    const gz0 = Math.floor(c.minZ / GRID_CELL);
    const gz1 = Math.floor(c.maxZ / GRID_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = cellKey(gx, gz);
        let list = rubbleGrid.get(key);
        if (!list) {
          list = [];
          rubbleGrid.set(key, list);
        }
        list.push(c);
      }
    }
  }
}

export function clearTownColliders() {
  townGrid = new Map();
  bldIndex = new Map();
  rubbleGrid = new Map();
  townColliderCount = 0;
}

export function getTownColliderCount() {
  return townColliderCount;
}

export function isInsideStore(x, z) {
  return (
    x >= STORE_BOUNDS.minX &&
    x <= STORE_BOUNDS.maxX &&
    z >= STORE_BOUNDS.minZ &&
    z <= STORE_BOUNDS.doorZ
  );
}

export function queryTownColliders(x, z, radius) {
  if (townGrid.size === 0 && rubbleGrid.size === 0) return [];
  const gx0 = Math.floor((x - radius) / GRID_CELL);
  const gx1 = Math.floor((x + radius) / GRID_CELL);
  const gz0 = Math.floor((z - radius) / GRID_CELL);
  const gz1 = Math.floor((z + radius) / GRID_CELL);
  const seen = new Set();
  const out = [];
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const key = cellKey(gx, gz);
      const list = townGrid.get(key);
      if (list) {
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (!seen.has(c)) { seen.add(c); out.push(c); }
        }
      }
      if (rubbleGrid.size > 0) {
        const rlist = rubbleGrid.get(key);
        if (rlist) {
          for (let i = 0; i < rlist.length; i++) {
            const c = rlist[i];
            if (!seen.has(c)) { seen.add(c); out.push(c); }
          }
        }
      }
    }
  }
  return out;
}

export const SHELF_ZONES = [
  {
    id: 'gondola_left',
    label: 'カップ麺・食品棚',
    shortLabel: '食品棚',
    x: -1.6,
    z: 1.1,
    markerY: 1.88,
    restockSpots: [{ x: -2.65, z: 1.1 }, { x: -0.55, z: 1.1 }],
    interactHalfX: 1.55,
    interactHalfZ: 2.35,
  },
  {
    id: 'gondola_right',
    label: 'お菓子・スナック棚',
    shortLabel: 'お菓子棚',
    x: 1.8,
    z: 1.1,
    markerY: 1.88,
    restockSpots: [{ x: 0.75, z: 1.1 }, { x: 2.85, z: 1.1 }],
    interactHalfX: 1.55,
    interactHalfZ: 2.35,
  },
  {
    id: 'drink_cooler',
    label: 'ドリンク冷蔵庫',
    shortLabel: 'ドリンク',
    x: 4.94,
    z: -0.5,
    markerY: 2.08,
    restockSpots: [{ x: 4.15, z: -0.5 }],
    interactHalfX: 1.45,
    interactHalfZ: 3.35,
  },
  {
    id: 'bento_case',
    label: '弁当・おにぎり棚',
    shortLabel: '弁当棚',
    x: 2.65,
    z: -4.16,
    markerY: 1.94,
    restockSpots: [{ x: 2.65, z: -3.35 }],
    interactHalfX: 2.45,
    interactHalfZ: 1.45,
  },
];

export const SPOTS = {
  playerStart: { x: -3.1, z: -3.95, yaw: 0.32 },
  registerWork: { x: -3.1, z: -3.75 },
  registerQueue: { x: -2.9, z: -1.95 },
  restockSupply: { x: -5.25, z: -3.95 },
  coworkerRegister: { x: -4.25, z: -3.85 },
  coworkerFloor: { x: 0.0, z: 3.15 },
  coworkerAisle: { x: 0.1, z: -1.45 },
  doorway: { x: 0.0, z: 5.0 },
  spawnOutside: { x: 0.0, z: 9.2 },
  browseSpots: [
    { x: -2.75, z: 0.9, faceX: -1.6, faceZ: 0.9, shelfId: 'gondola_left' },
    { x: -0.45, z: 1.2, faceX: -1.6, faceZ: 1.2, shelfId: 'gondola_left' },
    { x: 0.55, z: 0.6, faceX: 1.8, faceZ: 0.6, shelfId: 'gondola_right' },
    { x: 3.25, z: 1.0, faceX: 1.8, faceZ: 1.0, shelfId: 'gondola_right' },
    { x: 3.85, z: -1.8, faceX: 5.2, faceZ: -1.8, shelfId: 'drink_cooler' },
    { x: 2.65, z: -3.4, faceX: 2.65, faceZ: -4.4, shelfId: 'bento_case' },
  ],
  fridgeSpot: { x: 4.45, z: -0.4, faceX: 5.6, faceZ: -0.4 },
  smokeSpot: { x: 0.05, z: 1.2, faceX: 0.05, faceZ: -1.0 },
  graffitiSpot: { x: -5.05, z: 1.5, faceX: -5.8, faceZ: 1.5 },
  wreckSpot: { x: -0.65, z: 0.75, faceX: -1.6, faceZ: 0.75 },
  shopliftSpot: { x: 2.75, z: -3.45, faceX: 2.75, faceZ: -4.5 },
  // ぶち抜き乱入スポット（レジから視認できる中央通路＆左壁）
  ceilingDropSpot: { x: 0.0, z: 0.6, faceX: -2.9, faceZ: -2.5 },
  wallBreachSpot: { x: -4.1, z: 0.4, faceX: 0.0, faceZ: 0.4 },
  // 屋外の迷惑客スポット（EXTERIOR_COLLIDERS 非干渉で徒歩で殴りに行ける位置）
  fireworksSpot: { x: 0.5, z: 9.8, faceX: 0.0, faceZ: 5.0 },
  drunkSpot: { x: -2.4, z: 6.7, faceX: 0.0, faceZ: 5.0 },
  boomboxSpot: { x: 2.8, z: 8.6, faceX: 0.0, faceZ: 5.0 },
  littererSpot: { x: -4.8, z: 6.8, faceX: -4.65, faceZ: 5.52 },
  squatterSpot: { x: 2.1, z: 6.5, faceX: 0.0, faceZ: 6.5 },
  carKickerSpot: { x: -1.65, z: 10.1, faceX: -3.2, faceZ: 10.05 },
  jaywalkerSpot: { x: 0.0, z: 15.8, faceX: 0.0, faceZ: 21.0 },
};

function pushOutOfAABB(px, pz, c, radius) {
  const closestX = Math.max(c.minX, Math.min(px, c.maxX));
  const closestZ = Math.max(c.minZ, Math.min(pz, c.maxZ));
  const dx = px - closestX;
  const dz = pz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq < radius * radius) {
    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const push = radius - dist;
      return { x: px + (dx / dist) * push, z: pz + (dz / dist) * push };
    }
    const dl = Math.abs(px - c.minX);
    const dr = Math.abs(c.maxX - px);
    const dt = Math.abs(pz - c.minZ);
    const db = Math.abs(c.maxZ - pz);
    const m = Math.min(dl, dr, dt, db);
    if (m === dl) return { x: c.minX - radius, z: pz };
    if (m === dr) return { x: c.maxX + radius, z: pz };
    if (m === dt) return { x: px, z: c.minZ - radius };
    return { x: px, z: c.maxZ + radius };
  }
  return { x: px, z: pz };
}

export const WORLD_BOUNDS = {
  minX: -5800,
  maxX: 4100,
  minZ: -7100,
  maxZ: 7700,
};

/**
 * プレイヤー（およびラグドール本体）の円と壁・什器・屋外街並み・美原町1km〜所沢市全域の衝突解消
 */
export function resolvePlayerCollision(x, z, radius = 0.42, prevInside = null, worldLimit = null) {
  let px = x;
  let pz = z;

  const bounds = (worldLimit && typeof worldLimit === 'object')
    ? worldLimit
    : (() => {
        const lim = worldLimit !== null && worldLimit > 0 ? worldLimit : STORE_BOUNDS.exteriorMaxX;
        return { minX: -lim, maxX: lim, minZ: -lim, maxZ: lim };
      })();
  const inside = prevInside === null ? (pz <= STORE_BOUNDS.doorZ) : prevInside;

  if (inside) {
    // 自動ドア開口から外へ抜ける動きを許可
    const exitingDoor =
      pz > STORE_BOUNDS.doorZ &&
      px >= STORE_BOUNDS.doorMinX + 0.1 &&
      px <= STORE_BOUNDS.doorMaxX - 0.1;

    if (!exitingDoor) {
      px = Math.max(STORE_BOUNDS.minX + radius, Math.min(STORE_BOUNDS.maxX - radius, px));
      pz = Math.max(STORE_BOUNDS.minZ + radius, pz);
    }

    for (let pass = 0; pass < 2; pass++) {
      for (const c of COLLIDERS) {
        const next = pushOutOfAABB(px, pz, c, radius);
        px = next.x;
        pz = next.z;
      }
      for (const c of FRONT_WALL_COLLIDERS) {
        const next = pushOutOfAABB(px, pz, c, radius);
        px = next.x;
        pz = next.z;
      }
      if (!exitingDoor) {
        px = Math.max(STORE_BOUNDS.minX + radius, Math.min(STORE_BOUNDS.maxX - radius, px));
        pz = Math.max(STORE_BOUNDS.minZ + radius, pz);
      }
    }
    return { x: px, z: pz };
  }

  // 屋外（1km〜所沢市全域）：店舗外壁・駐車場プロップ・実在建物AABBを解消
  px = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, px));
  pz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, pz));

  for (let pass = 0; pass < 2; pass++) {
    // 自動ドア開口付近（z ∈ [doorZ-1.2, doorZ]）から店舗内へ戻る動きのみ許可
    const enteringDoor =
      pz <= STORE_BOUNDS.doorZ &&
      pz >= STORE_BOUNDS.doorZ - 1.2 &&
      px >= STORE_BOUNDS.doorMinX &&
      px <= STORE_BOUNDS.doorMaxX;

    if (!enteringDoor) {
      for (const c of EXTERIOR_COLLIDERS) {
        const next = pushOutOfAABB(px, pz, c, radius);
        px = next.x;
        pz = next.z;
      }
    } else {
      for (const c of COLLIDERS) {
        const next = pushOutOfAABB(px, pz, c, radius);
        px = next.x;
        pz = next.z;
      }
    }
    for (const c of FRONT_WALL_COLLIDERS) {
      const next = pushOutOfAABB(px, pz, c, radius);
      px = next.x;
      pz = next.z;
    }
    // 店舗周辺外の美原町実在建物
    if (!enteringDoor && townColliderCount > 0) {
      const nearby = queryTownColliders(px, pz, radius + 0.5);
      for (const c of nearby) {
        const next = pushOutOfAABB(px, pz, c, radius);
        px = next.x;
        pz = next.z;
      }
    }

    px = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, px));
    pz = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, pz));
  }

  return { x: px, z: pz };
}
