// muscle-detective/js/scene/town_nav.mjs
// パンプアップ・シティ第1街区 自由探索ナビゲーション＆コリジョン（純JS・Node テスト可能）。
//
// 機能:
// - 建物・壁の AABB 衝突押し戻し（探偵事務所の南口ドア x: 1.1..3.3, z=-6.0 はシームレス通行可）
// - 裏路地ループ（青果と探偵の間・裏路地・東公園・車道・向かい歩道）の完全周回
// - 2階テラス階段（x: 6.95..8.25, z: -6.1..-2.0）の滑らかな昇降（y: 0.16m -> 3.36m）
// - 2階テラスデッキ（y = 3.36m）からの飛び降り・ジャンプ・重力落下
// - ロープ境界のソフトバウンス（ファイトサークル前 x: -1.8..6.2, z=-1.45 は迂回またはジャンプ越え可）

import { queryGroundSurface } from './town_district.mjs?v=32';
import { OFFICE_CFG, isInsideOffice } from './office_sunset.mjs?v=1';
import { RIVER_CFG, BRIDGE_CFG, sampleRiverBridgeHeight } from './river_bridge.mjs?v=32';
import { LAKE_CFG, resolveParkLakeCollision } from './lake_layout.mjs?v=32';

import { WEST_MIN_X, WEST_COLLIDERS, sampleWestSurface } from './west_block.mjs?v=24';
let westEnabled=false;
let collisionSet=null;
export function setWestBlockEnabled(v) { westEnabled=v===true; collisionSet=westEnabled?TOWN_COLLIDERS.concat(WEST_COLLIDERS):TOWN_COLLIDERS; }

export const WORLD_BOUNDS = Object.freeze({
  minX: -24.5,
  maxX: LAKE_CFG.landLimit,
  minZ: -17.0,
  maxZ: 11.1,
});

export const PLAYER_RADIUS = 0.42;

// 建物の水平 AABB コライダー一覧（minY/maxY 付きなので2階テラスの上は歩ける）
export const TOWN_COLLIDERS = Object.freeze([
  // 西隣：青果店
  { id: 'greengrocer', x0: -13.0, x1: -6.2, z0: -13.0, z1: -6.0, y0: 0, y1: 6.6 },
  // 探偵事務所：北壁・東壁・西壁・南壁（ドア x: 1.1..3.3 を空ける）
  { id: 'office_north', x0: -2.0, x1: 6.4, z0: -13.2, z1: -12.85, y0: 0, y1: 6.8 },
  { id: 'office_west', x0: -2.15, x1: -1.85, z0: -13.0, z1: -6.0, y0: 0, y1: 6.8 },
  { id: 'office_east', x0: 6.25, x1: 6.55, z0: -13.0, z1: -6.0, y0: 0, y1: 6.8 },
  { id: 'office_south_l', x0: -2.0, x1: 1.1, z0: -6.15, z1: -5.85, y0: 0, y1: 6.8 },
  { id: 'office_south_r', x0: 3.3, x1: 6.4, z0: -6.15, z1: -5.85, y0: 0, y1: 6.8 },
  // 東隣：シャッター店舗（テラスデッキ下・東側本体）
  { id: 'shutter_shop', x0: 8.8, x1: 14.0, z0: -12.9, z1: -6.7, y0: 0, y1: 6.5 },
  // 向かいの商店街
  { id: 'south_shop', x0: -14.5, x1: -5.5, z0: 11.4, z1: 17.8, y0: 0, y1: 7.5 },
  // 市役所ファサード
  { id: 'city_hall', x0: -3.5, x1: 10.5, z0: 11.4, z1: 19.6, y0: 0, y1: 10.0 },
]);

// 2階テラス階段＆デッキ領域
export const TERRACE_STAIRS = Object.freeze({
  x0: 6.95,
  x1: 8.25,
  zBottom: -2.0,
  zTop: -6.1,
  yBottom: 0.16,
  yTop: 3.36,
});

export const TERRACE_DECK = Object.freeze({
  x0: 6.4,
  x1: 9.8,
  z0: -8.8,
  z1: -6.0,
  y: 3.36,
});

/**
 * 座標 (x, z) と現在高さ currentY における歩行可能な地面高さ y を返す純関数。
 */
export function sampleWalkableHeight(x, z, currentY = 0.16) {
  if (isInsideOffice(x, z, 0.05)) {
    return 0.16;
  }

  // 人道橋・東西アプローチスロープ上（橋床 0.31m／スロープ 0.12..0.31m）
  const bridgeY = sampleRiverBridgeHeight(x, z);
  if (bridgeY !== null) {
    return bridgeY;
  }

  // テラス階段の上（上り下り可能）
  if (
    x >= TERRACE_STAIRS.x0 &&
    x <= TERRACE_STAIRS.x1 &&
    z <= TERRACE_STAIRS.zBottom &&
    z >= TERRACE_STAIRS.zTop
  ) {
    const t = (TERRACE_STAIRS.zBottom - z) / (TERRACE_STAIRS.zBottom - TERRACE_STAIRS.zTop);
    const stairY = TERRACE_STAIRS.yBottom + Math.max(0, Math.min(1, t)) * (TERRACE_STAIRS.yTop - TERRACE_STAIRS.yBottom);
    if (currentY >= stairY - 0.85) {
      return stairY;
    }
  }

  // 2階テラスデッキ（十分高い位置にいるときだけ上面に乗れる）
  if (
    x >= TERRACE_DECK.x0 &&
    x <= TERRACE_DECK.x1 &&
    z >= TERRACE_DECK.z0 &&
    z <= TERRACE_DECK.z1 &&
    currentY >= TERRACE_DECK.y - 0.9
  ) {
    return TERRACE_DECK.y;
  }

  return (westEnabled ? sampleWestSurface(x,z) : null)?.y ?? queryGroundSurface(x, z).y;
}

/**
 * 円柱プレイヤー (x, z, radius) を建物の AABB コライダーから押し戻す純関数。
 */
export function resolveTownCollisions(x, z, y = 0.16, radius = PLAYER_RADIUS, extraColliders = [], previous = null) {
  let px = Math.max(westEnabled?WEST_MIN_X:WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, x));
  let pz = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, z));

  for (let pass = 0; pass < 2; pass++) {
    const fixed = collisionSet ?? TOWN_COLLIDERS;
    for (let n=0;n<fixed.length+extraColliders.length;n++) {
      const c = n<fixed.length ? fixed[n] : extraColliders[n-fixed.length];
      if(c.row?.broken)continue;
      if (y >= c.y1 || y + 1.7 <= c.y0) continue;
      const cx = Math.max(c.x0, Math.min(c.x1, px));
      const cz = Math.max(c.z0, Math.min(c.z1, pz));
      const dx = px - cx;
      const dz = pz - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // 中心がボックス内部にある場合は一番近い辺へ押し出す
          const dl = Math.abs(px - c.x0);
          const dr = Math.abs(c.x1 - px);
          const dt = Math.abs(pz - c.z0);
          const db = Math.abs(c.z1 - pz);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) px = c.x0 - radius;
          else if (m === dr) px = c.x1 + radius;
          else if (m === dt) pz = c.z0 - radius;
          else pz = c.z1 + radius;
        }
      }
    }
  }

  // Align movement with the existing visible rails without teleporting players
  // onto the bank if they walk sideways into the footbridge's parapet.
  const west=RIVER_CFG.x0-RIVER_CFG.fenceSetback-radius;
  const east=RIVER_CFG.x1+RIVER_CFG.fenceSetback+radius;
  const low=BRIDGE_CFG.z0+.09+radius, high=BRIDGE_CFG.z1-.09-radius;
  if(px>west && px<east && pz>=RIVER_CFG.z0 && pz<=RIVER_CFG.z1) {
    const wasOnBridge=previous && previous.x>RIVER_CFG.x0 && previous.x<RIVER_CFG.x1 &&
      previous.z>=BRIDGE_CFG.z0 && previous.z<=BRIDGE_CFG.z1;
    if(wasOnBridge) pz=Math.max(low,Math.min(high,pz));
    else if(pz<low || pz>high) px=px < (RIVER_CFG.x0+RIVER_CFG.x1)/2 ? west : east;
  }

  return resolveParkLakeCollision(px,pz,radius);
}

/**
 * 自由探索キャラの1フレーム物理ステップ（カメラ基準移動・ダッシュ・ジャンプ・階段昇降・重力落下・旋回内傾）。
 */
export function stepFreeRoamCharacter(actor, dt, input = {}) {
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
  const camYaw = Number.isFinite(input.camYaw) ? input.camYaw : 0;
  const moveRight = Number(input.moveX) || 0;
  const moveForward = Number(input.moveY) || 0; // +1 = 前進（画面奥）
  const sprint = Boolean(input.sprint);
  const jumpPressed = Boolean(input.jump);

  // カメラの向きに合わせたワールド XZ 移動ベクトル
  const sinY = Math.sin(camYaw);
  const cosY = Math.cos(camYaw);
  // カメラ前方 = (-sinY, -cosY)、カメラ右 = (cosY, -sinY)
  let wx = -sinY * moveForward + cosY * moveRight;
  let wz = -cosY * moveForward - sinY * moveRight;
  const mag = Math.hypot(wx, wz);

  const prevYaw = actor.yaw || 0;
  let speed = 0;

  if (mag > 0.05) {
    const inputMag = Math.min(1, mag);
    wx /= mag;
    wz /= mag;
    // アナログレバーの倒し量に応じて歩き速度（1.6〜4.2m/s）を連続補間、深い倒し/ダッシュで 6.4m/s
    speed = sprint ? 6.4 : (1.6 + 2.6 * inputMag);
    const targetYaw = Math.atan2(wx, wz);
    let diff = targetYaw - prevYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    actor.yaw = prevYaw + diff * Math.min(1, step * 14);
    actor.turnLean = Math.max(-0.22, Math.min(0.22, diff * 0.45));
  } else {
    actor.turnLean = (actor.turnLean || 0) * Math.max(0, 1 - step * 10);
  }

  const nextPos = resolveTownCollisions(
    actor.x + wx * speed * step,
    actor.z + wz * speed * step,
    actor.y, PLAYER_RADIUS, input.extraColliders, actor,
  );
  actor.x = nextPos.x;
  actor.z = nextPos.z;
  actor.speed = speed;

  // ジャンプ＆重力＆階段昇降
  // 歩道縁石（0.12m）や階段1段を下りるときは落下扱いにせず滑らかに接地追従（UE5 MaxStepHeight 準拠）
  const STEP_DOWN_MAX_M = 0.28;
  const groundY = sampleWalkableHeight(actor.x, actor.z, actor.y);
  if (jumpPressed && actor.onGround) {
    actor.vy = 6.2;
    actor.onGround = false;
  }

  if (!actor.onGround || actor.y > groundY + STEP_DOWN_MAX_M) {
    actor.vy = (actor.vy || 0) - 18.0 * step;
    actor.y += actor.vy * step;
    if (actor.y <= groundY) {
      actor.y = groundY;
      actor.vy = 0;
      actor.onGround = true;
    } else {
      actor.onGround = false;
    }
  } else {
    // 縁石・階段の上り下りは滑らかに接地追従
    actor.y += (groundY - actor.y) * Math.min(1, step * 18);
    if (Math.abs(groundY - actor.y) < 0.02) actor.y = groundY;
    actor.vy = 0;
    actor.onGround = true;
  }

  // エリア名ラベル（探索HUD用）
  let areaName = 'パンプアップ・シティ';
  if (isInsideOffice(actor.x, actor.z, 0.05)) areaName = 'タンク私立探偵事務所（室内）';
  else if (sampleRiverBridgeHeight(actor.x, actor.z) !== null) areaName = '東の川・人道橋';
  else if (actor.x >= LAKE_CFG.west) areaName = '東の湖公園・湖畔遊歩道';
  else if (actor.x >= RIVER_CFG.x1) areaName = '東岸の遊歩道';
  else if (actor.y >= 2.5) areaName = '2階テラス（落ち口 3.2m）';
  else if (actor.z < -12.5) areaName = '裏路地ループ';
  else if (actor.x > 13.8 && actor.z < -1.5) areaName = '東の公園（芝生・soft）';
  else if (actor.z > -1.3 && actor.z < 7.7) areaName = '東西大通り（車道）';
  else if (actor.z >= 7.7) areaName = '向かいの商店街・市役所前';
  else if (actor.x >= -1.8 && actor.x <= 6.2 && actor.z >= -6.0 && actor.z <= 0.5) areaName = '店先ファイトサークル';
  else areaName = '商店街の歩道';

  return { groundY, areaName, speed };
}
