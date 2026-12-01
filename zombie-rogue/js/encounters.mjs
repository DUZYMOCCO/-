// オープンワールド動的エンカウンター：山賊キャンプ・投下物資・三つ巴の小競り合い
// Three.js 非依存。スポーン座標と進行状態だけを扱い、実体の生成は呼び出し側が行う。
//
// 座標系は zombie-rogue 共通（前方向 = (-sin(yaw), -cos(yaw))）。

const RESOURCES = ['scrap', 'cloth', 'parts', 'fuel', 'meds'];

const LABELS = {
  scrap: '鉄くず',
  cloth: '布',
  parts: '機械部品',
  fuel: '燃料',
  meds: '薬品',
};

// 見張り配置（中心からの極座標オフセット）
function ringGuards(centerX, centerZ, specs) {
  const n = specs.length;
  return specs.map((spec, i) => {
    const angle = (i / n) * Math.PI * 2 + 0.4;
    const dist = 3.4 + (i % 2) * 1.6;
    const x = centerX + Math.cos(angle) * dist;
    const z = centerZ + Math.sin(angle) * dist;
    return {
      kind: spec.kind,
      faction: spec.faction ?? 'human',
      clan: spec.clan ?? null,
      x,
      z,
      yaw: Math.atan2(-(centerX - x), -(centerZ - z)), // 中心の宝箱の方を向く
    };
  });
}

export const ENCOUNTER_DEFS = Object.freeze({
  bandit_camp: {
    id: 'bandit_camp',
    name: '山賊の物資キャンプ',
    radius: 9,
    timeLeft: 300,
    cooldown: 120,
    claimRule: 'guards_clear', // 見張りを片付けるか、スニークで近づけば強奪
    claimRadius: 3,
    noiseRadius: 0,
    guards: [
      { kind: 'bandit', faction: 'human', clan: 'iron_fang' },
      { kind: 'thief', faction: 'human', clan: 'night_crow' },
      { kind: 'robber', faction: 'human', clan: 'scrap_dogs' },
    ],
    loot: { scrap: 8, cloth: 4, parts: 6, fuel: 3, meds: 3 },
  },
  supply_drop: {
    id: 'supply_drop',
    name: '投下物資クレート',
    radius: 6,
    timeLeft: 60,
    cooldown: 90,
    claimRule: 'immediate', // 近づけばすぐ開封できるが、大きな音が出る
    claimRadius: 3,
    noiseRadius: 28,
    guards: [],
    loot: { scrap: 10, cloth: 6, parts: 8, fuel: 4, meds: 5 },
  },
  skirmish: {
    id: 'skirmish',
    name: '三つ巴の小競り合い',
    radius: 14,
    timeLeft: 180,
    cooldown: 100,
    claimRule: 'thin_out', // 漁夫の利：残り1体以下で戦利品を回収できる
    claimRadius: 3,
    noiseRadius: 0,
    guards: [
      { kind: 'bandit', faction: 'human', clan: 'iron_fang' },
      { kind: 'thief', faction: 'human', clan: 'night_crow' },
      { kind: 'robber', faction: 'human', clan: 'scrap_dogs' },
      { kind: 'walker', faction: 'zombie', clan: null },
      { kind: 'runner', faction: 'zombie', clan: null },
      { kind: 'bomber', faction: 'zombie', clan: null },
      { kind: 'spitter', faction: 'zombie', clan: null },
    ],
    loot: { scrap: 6, cloth: 3, parts: 5, fuel: 2, meds: 2 },
  },
});

export const ENCOUNTER_IDS = Object.freeze(Object.keys(ENCOUNTER_DEFS));

function isAlive(entity) {
  return Boolean(entity) && entity.alive !== false && !entity.demo;
}

function dist2(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

// 山賊キャンプは宝箱の周りに、小競り合いは両陣営に分かれて配置する
function buildGuards(def, x, z) {
  if (def.id !== 'skirmish') return ringGuards(x, z, def.guards);

  const spread = def.radius * 0.45;
  return def.guards.map((spec, i) => {
    const side = spec.faction === 'zombie' ? 1 : -1;
    const jitter = ((i % 3) - 1) * 1.8;
    return {
      kind: spec.kind,
      faction: spec.faction ?? 'human',
      clan: spec.clan ?? null,
      x: x + side * spread + jitter * 0.35,
      z: z + jitter,
      yaw: Math.atan2(-side, 0), // 相手陣営の方を向く
    };
  });
}

function rollLoot(def, rng) {
  let luck = Number(rng());
  if (!Number.isFinite(luck)) luck = 0;
  const bonus = luck >= 0.85 ? 2 : luck >= 0.5 ? 1 : 0;

  const loot = {};
  const texts = [];
  for (const res of RESOURCES) {
    const base = def.loot[res] ?? 0;
    const amount = base > 0 ? base + bonus : 0;
    loot[res] = amount;
    if (amount > 0) texts.push(`${LABELS[res]}+${amount}`);
  }
  loot.label = `${def.name}の戦利品：${texts.join('、')}`;
  return loot;
}

export function createEncounterState() {
  return { active: [], completed: 0, cooldown: 0, nextId: 1 };
}

export function spawnEncounter(state, kind, x, z) {
  const def = ENCOUNTER_DEFS[kind];
  if (!def) return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;

  const encounter = {
    id: state.nextId ?? 1,
    kind: def.id,
    name: def.name,
    x,
    z,
    radius: def.radius,
    timeLeft: def.timeLeft,
    guards: buildGuards(def, x, z),
    loot: { ...def.loot },
    claimed: false,
    done: false,
  };
  state.nextId = encounter.id + 1;
  state.active.push(encounter);
  // 呼び出し側のスポーン間隔管理用（自動で拒否はしない）
  state.cooldown = def.cooldown;
  return encounter;
}

function canClaim(def, nearEnemies, playerPos) {
  if (playerPos.sneaking) return true;
  if (def.claimRule === 'immediate') return true;
  if (def.claimRule === 'thin_out') return nearEnemies.length <= 1;
  return nearEnemies.length === 0; // guards_clear
}

export function stepEncounters(state, playerPos, enemies, dt, rng = Math.random) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const claimed = [];
  const expired = [];
  state.cooldown = Math.max(0, (state.cooldown ?? 0) - step);

  const here = { x: playerPos?.x ?? NaN, z: playerPos?.z ?? NaN, sneaking: Boolean(playerPos?.sneaking) };
  const live = (enemies ?? []).filter(isAlive);

  const remaining = [];
  for (const enc of state.active ?? []) {
    const def = ENCOUNTER_DEFS[enc.kind];
    if (!def) continue;

    // クリア判定（距離 3m 以内）
    const reachable = Number.isFinite(here.x) && Number.isFinite(here.z)
      && dist2(here.x, here.z, enc.x, enc.z) <= def.claimRadius * def.claimRadius;
    const nearEnemies = live.filter((e) => dist2(e.x, e.z, enc.x, enc.z) <= enc.radius * enc.radius);

    if (reachable && canClaim(def, nearEnemies, here)) {
      enc.claimed = true;
      enc.done = true;
      const loot = rollLoot(def, rng);
      claimed.push({ id: enc.id, kind: enc.kind, name: enc.name, loot, noiseRadius: def.noiseRadius });
      state.completed = (state.completed ?? 0) + 1;
      state.cooldown = def.cooldown;
      continue;
    }

    enc.timeLeft = Math.max(0, (enc.timeLeft ?? 0) - step);
    if (enc.timeLeft <= 0) {
      enc.done = true;
      expired.push(enc.id);
      continue;
    }
    remaining.push(enc);
  }

  state.active = remaining;
  return { claimed, expired, activeCount: state.active.length };
}
