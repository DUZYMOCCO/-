/**
 * 僕、アルバイトォォ！3D — コンビニ空間レイアウト・当たり判定・スポット定義（DOM/Three非依存）
 * store-builder.js（3D建築）と engine.js（移動・AI・当たり判定）の単一データ源。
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
  exteriorMinX: -10.5,
  exteriorMaxX: 10.5,
  exteriorMaxZ: 14.0,
};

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

export const SPOTS = {
  playerStart: { x: -3.1, z: -3.95, yaw: 0.32 },
  registerWork: { x: -3.1, z: -3.75 },
  registerQueue: { x: -2.9, z: -1.95 },
  doorway: { x: 0.0, z: 5.0 },
  spawnOutside: { x: 0.0, z: 9.2 },
  browseSpots: [
    { x: -2.75, z: 0.9, faceX: -1.6, faceZ: 0.9 },
    { x: -0.45, z: 1.2, faceX: -1.6, faceZ: 1.2 },
    { x: 0.55, z: 0.6, faceX: 1.8, faceZ: 0.6 },
    { x: 3.25, z: 1.0, faceX: 1.8, faceZ: 1.0 },
    { x: 3.85, z: -1.8, faceX: 5.2, faceZ: -1.8 },
  ],
  fridgeSpot: { x: 4.45, z: -0.4, faceX: 5.6, faceZ: -0.4 },
  smokeSpot: { x: 0.05, z: 1.2, faceX: 0.05, faceZ: -1.0 },
  graffitiSpot: { x: -5.05, z: 1.5, faceX: -5.8, faceZ: 1.5 },
  wreckSpot: { x: -0.65, z: 0.75, faceX: -1.6, faceZ: 0.75 },
  shopliftSpot: { x: 2.75, z: -3.45, faceX: 2.75, faceZ: -4.5 },
};

/**
 * プレイヤーの円と壁・什器AABBの衝突解消（押し戻して滑らかに歩かせる）
 */
export function resolvePlayerCollision(x, z, radius = 0.42) {
  let px = x;
  let pz = z;

  // 外壁クランプ（自動ドア付近は外まで少し出られるが店外に出すぎないように制限）
  px = Math.max(STORE_BOUNDS.minX + radius, Math.min(STORE_BOUNDS.maxX - radius, px));
  pz = Math.max(STORE_BOUNDS.minZ + radius, pz);

  const nearDoor = px > STORE_BOUNDS.doorMinX + radius * 0.5 && px < STORE_BOUNDS.doorMaxX - radius * 0.5;
  if (!nearDoor && pz > STORE_BOUNDS.maxZ - radius) {
    pz = STORE_BOUNDS.maxZ - radius;
  } else if (nearDoor && pz > STORE_BOUNDS.doorZ + 2.8) {
    pz = STORE_BOUNDS.doorZ + 2.8;
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const c of COLLIDERS) {
      const closestX = Math.max(c.minX, Math.min(px, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pz, c.maxZ));
      const dx = px - closestX;
      const dz = pz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // 完全に内側にめり込んだ場合は一番近い辺へ押し出す
          const dl = Math.abs(px - c.minX);
          const dr = Math.abs(c.maxX - px);
          const dt = Math.abs(pz - c.minZ);
          const db = Math.abs(c.maxZ - pz);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) px = c.minX - radius;
          else if (m === dr) px = c.maxX + radius;
          else if (m === dt) pz = c.minZ - radius;
          else pz = c.maxZ + radius;
        }
      }
    }
  }

  return { x: px, z: pz };
}
