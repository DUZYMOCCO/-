// ゾーン（チャンク）読み込み連動の敵抽選。Three.js にもゲーム状態にも依存しない純データ。
// マップを ZONE_SIZE 四方のグリッドに切り、ゾーンが読み込み圏内に入った瞬間に一度だけ抽選する。
// 「タイマーで周囲の亜空間から湧く」方式をやめるための土台。
// 第21弾: 外周は world_biomes.mjs の biomeAt() を参照し、half=320→1000 と広げても
// ゾーンの出現傾向がバイオームに追従する（中央 115m の核だけ従来の3区分を維持）。

import { biomeAt } from './world_biomes.mjs?v=1';

export const ZONE_SIZE = 44;
export const ZONE_HALF = ZONE_SIZE / 2;
export const LOAD_RADIUS = 92;
export const UNLOAD_RADIUS = 110;
export const RESPAWN_COOLDOWN_SEC = 240;
export const MIN_PLAYER_DIST = 26;

const EDGE_MARGIN = 8; // マップ端のゾーン中心はこの内側まで
const POINT_MARGIN = 3; // ゾーン内の抽選点は境界から少し内側

export function zoneKey(zx, zz) {
  return `${zx},${zz}`;
}

export function coordToZone(x, z) {
  const px = Number.isFinite(x) ? x : 0;
  const pz = Number.isFinite(z) ? z : 0;
  return {
    zx: Math.floor((px + ZONE_HALF) / ZONE_SIZE),
    zz: Math.floor((pz + ZONE_HALF) / ZONE_SIZE),
  };
}

export function zoneCenter(zx, zz) {
  return { x: zx * ZONE_SIZE, z: zz * ZONE_SIZE };
}

// 中央 115m の核（town）は既存の3区分を維持する。
const CORE_PROFILES = Object.freeze({
  industrial: Object.freeze({ kind: 'industrial', humanChance: 0.65, minCount: 1, maxCount: 2 }),
  settlement: Object.freeze({ kind: 'settlement', humanChance: 0.45, minCount: 0, maxCount: 1 }),
  wild: Object.freeze({ kind: 'wild', humanChance: 0.35, minCount: 0, maxCount: 2 }),
});

/**
 * ゾーンごとの出現傾向。外周は world_biomes.mjs のバイオーム表にそのまま従う
 * （荒野 0.65/1-2・原生林 0.30/1-2・湿地 0.35/0-2・旧国道 0.55/1-2）。
 */
export function zoneProfile(zx, zz) {
  if (zx === 0 && zz === 0) {
    return Object.freeze({ kind: 'safe', humanChance: 0, minCount: 0, maxCount: 0 });
  }
  const { x, z } = zoneCenter(zx, zz);
  const biome = biomeAt(x, z);
  if (biome.id === 'town') {
    if (x < -25) return CORE_PROFILES.industrial;
    if (x > 20 && z > -20) return CORE_PROFILES.settlement;
    return CORE_PROFILES.wild;
  }
  // zone_spawn.test.mjs が厳密比較するため、キーは従来の4つに保つ（バイオーム名は index.js が biomeAt で取得）。
  return Object.freeze({
    kind: biome.id,
    humanChance: biome.humanChance,
    minCount: biome.minCount,
    maxCount: biome.maxCount,
  });
}

export function createZoneSpawnState() {
  return { loaded: new Map(), elapsed: 0 };
}

// ── 夜間の徘徊数ブースト（Wave 3）─────────────────────────────
// night は 0（昼）〜1（深夜）。0.35 以下（昼〜夕方序盤）は完全に中立値で、
// 既存の抽選（乱数消費・結果）を1ビットも変えない。そこから深夜に向けて滑らかに補間する。
export const NIGHT_THRESHOLD = 0.35;
const NEUTRAL_NIGHT_MODIFIERS = Object.freeze({
  extraMonsters: 0,
  humanShareMul: 1,
  activeCapMul: 1,
  respawnCooldownMul: 1,
});

function clampNight(night) {
  const n = Number(night);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

function smoothStep(t) {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * night(0..1) から夜間ブースト係数を返す純関数。
 * 深夜（1.0）で「ゾーンごとにゾンビ／モンスターが +2 体」「人間の割合 0.55 倍」
 * 「同時アクティブ上限 1.45 倍」「徘徊再配置クールダウン 0.70 倍」。
 * ただし敵の視界・ステルス耐性は一切強化しない（夜でもマヌケな徘徊者のまま）。
 */
export function nightSpawnModifiers(night = 0) {
  const n = clampNight(night);
  if (n <= NIGHT_THRESHOLD) return { ...NEUTRAL_NIGHT_MODIFIERS };
  const s = smoothStep((n - NIGHT_THRESHOLD) / (1 - NIGHT_THRESHOLD));
  return {
    extraMonsters: 2 * s,
    humanShareMul: 1 - 0.45 * s,
    activeCapMul: 1 + 0.45 * s,
    respawnCooldownMul: 1 - 0.3 * s,
  };
}

/** 夜間の同時アクティブ敵上限。baseCap が不正なら上限なし相当（0）へフォールバック。 */
export function nightActiveEnemyCap(baseCap, night = 0) {
  const base = Number.isFinite(baseCap) && baseCap > 0 ? baseCap : 0;
  const mods = nightSpawnModifiers(night);
  return Math.round(base * mods.activeCapMul);
}

function roll(rng) {
  const value = Number(rng());
  return Number.isFinite(value) ? Math.min(Math.max(value, 0), 1 - Number.EPSILON) : 0.5;
}

function clampToMap(value, limit) {
  return Math.max(-limit, Math.min(limit, value));
}

function farthestCorner(center, span, limit, player) {
  let best = null;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = clampToMap(center.x + sx * span, limit);
    const z = clampToMap(center.z + sz * span, limit);
    const d = Math.hypot(x - player.x, z - player.z);
    if (!best || d > best.d) best = { x, z, d };
  }
  return best;
}

// ゾーン内のランダム座標。プレイヤーから minPlayerDist 以上離せないゾーンは null（目の前ポップ防止）。
function pickZonePoint(zx, zz, player, mapHalf, minPlayerDist, rng) {
  const center = zoneCenter(zx, zz);
  const span = Math.max(0, ZONE_HALF - POINT_MARGIN);
  const limit = Math.max(0, mapHalf - 4);
  for (let i = 0; i < 24; i++) {
    const x = clampToMap(center.x + (roll(rng) * 2 - 1) * span, limit);
    const z = clampToMap(center.z + (roll(rng) * 2 - 1) * span, limit);
    if (Math.hypot(x - player.x, z - player.z) >= minPlayerDist) return { x, z };
  }
  const corner = farthestCorner(center, span, limit, player);
  if (corner && corner.d >= minPlayerDist) return { x: corner.x, z: corner.z };
  return null;
}

// 夜間ブーストで追加するゾンビ／モンスターの位置。既存の出現点とも minPlayerDist 以上離す。
function pickExtraMonsterPoint(zx, zz, player, mapHalf, minPlayerDist, rng, taken) {
  const center = zoneCenter(zx, zz);
  const span = Math.max(0, ZONE_HALF - POINT_MARGIN);
  const limit = Math.max(0, mapHalf - 4);
  for (let i = 0; i < 24; i++) {
    const x = clampToMap(center.x + (roll(rng) * 2 - 1) * span, limit);
    const z = clampToMap(center.z + (roll(rng) * 2 - 1) * span, limit);
    if (Math.hypot(x - player.x, z - player.z) < minPlayerDist) continue;
    let clash = false;
    for (const t of taken) {
      if (Math.hypot(x - t.x, z - t.z) < minPlayerDist) { clash = true; break; }
    }
    if (!clash) return { x, z };
  }
  const corner = farthestCorner(center, span, limit, player);
  if (corner && corner.d >= minPlayerDist) return { x: corner.x, z: corner.z };
  return null;
}

/**
 * 読み込み圏内に入った未探索ゾーンだけを抽選し、出現予定リストを返す。
 * 既に読み込み済みのゾーンは、プレイヤーが十分遠ざかり冷却時間が過ぎるまで再抽選しない。
 *
 * options.night（既定 0、0=昼〜1=深夜）を渡すと、夜間はゾーンごとにゾンビ／モンスターが
 * 1〜2 体増え、人間の割合が減り、徘徊の再配置クールダウンが少し早まる。
 * night が未指定／0 のときは乱数消費も結果も従来と完全に同一。
 * 敵の視界・ステルス耐性は強化しない（夜でも隠密に弱いマヌケな徘徊者のまま）。
 */
export function pollZoneSpawns(state, playerPos, mapHalf, dt, options = {}) {
  const rng = typeof options.rng === 'function' ? options.rng : Math.random;
  const modifiers = nightSpawnModifiers(options.night);
  const nightBoost = modifiers.humanShareMul !== 1 || modifiers.extraMonsters > 0;
  const loadRadius = Number.isFinite(options.loadRadius) ? options.loadRadius : LOAD_RADIUS;
  const unloadRadius = Number.isFinite(options.unloadRadius) ? options.unloadRadius : UNLOAD_RADIUS;
  const baseCooldown = Number.isFinite(options.respawnCooldownSec) ? options.respawnCooldownSec : RESPAWN_COOLDOWN_SEC;
  const cooldown = baseCooldown * modifiers.respawnCooldownMul;
  const minPlayerDist = Number.isFinite(options.minPlayerDist) ? options.minPlayerDist : MIN_PLAYER_DIST;
  const half = Number.isFinite(mapHalf) ? Math.abs(mapHalf) : ZONE_SIZE;
  const player = {
    x: Number.isFinite(playerPos?.x) ? playerPos.x : 0,
    z: Number.isFinite(playerPos?.z) ? playerPos.z : 0,
  };

  state.elapsed += Math.max(0, Number(dt) || 0);

  // 冷却：遠く（unloadRadius 以上）離れて冷却時間が過ぎたゾーンだけ未探索に戻す。
  // 110m 以内・探索済みのゾーンは絶対に再抽選しない。
  for (const [key, rec] of state.loaded) {
    const [zx, zz] = key.split(',').map(Number);
    const center = zoneCenter(zx, zz);
    const far = Math.hypot(center.x - player.x, center.z - player.z) >= unloadRadius;
    if (far && state.elapsed - (rec?.loadedAt ?? 0) >= cooldown) state.loaded.delete(key);
  }

  const edge = Math.max(0, half - EDGE_MARGIN);
  const minIdx = Math.ceil(-edge / ZONE_SIZE);
  const maxIdx = Math.floor(edge / ZONE_SIZE);
  const spawns = [];

  for (let zx = minIdx; zx <= maxIdx; zx++) {
    for (let zz = minIdx; zz <= maxIdx; zz++) {
      const center = zoneCenter(zx, zz);
      if (Math.hypot(center.x - player.x, center.z - player.z) > loadRadius) continue;
      const key = zoneKey(zx, zz);
      if (state.loaded.has(key)) continue;
      // 圏内に入った瞬間に「読み込み済み」として1回だけ記録する。
      state.loaded.set(key, { loadedAt: state.elapsed, cleared: false });

      const profile = zoneProfile(zx, zz);
      if (profile.maxCount <= 0) continue;
      const span = Math.max(0, profile.maxCount - profile.minCount);
      const count = profile.minCount + Math.floor(roll(rng) * (span + 1));
      const humanChance = nightBoost
        ? Math.min(1, Math.max(0, profile.humanChance * modifiers.humanShareMul))
        : profile.humanChance;
      const placed = [];
      for (let i = 0; i < count; i++) {
        const pt = pickZonePoint(zx, zz, player, half, minPlayerDist, rng);
        if (!pt) continue;
        placed.push(pt);
        spawns.push({
          x: pt.x,
          z: pt.z,
          faction: roll(rng) < humanChance ? 'human' : 'zombie',
          zoneKey: key,
        });
      }
      // 夜間ブースト：抽選したゾーンに非人間（ゾンビ／モンスター）を追加で徘徊させる。
      // 追加は確率込み（例 深夜=+2 体）で、既存の出現点からも 26m 以上離す。
      if (nightBoost && modifiers.extraMonsters > 0) {
        const whole = Math.floor(modifiers.extraMonsters);
        const extra = whole + (roll(rng) < modifiers.extraMonsters - whole ? 1 : 0);
        for (let i = 0; i < extra; i++) {
          const pt = pickExtraMonsterPoint(zx, zz, player, half, minPlayerDist, rng, placed);
          if (!pt) continue;
          placed.push(pt);
          spawns.push({ x: pt.x, z: pt.z, faction: 'zombie', isHuman: false, zoneKey: key });
        }
      }
    }
  }

  return spawns;
}
