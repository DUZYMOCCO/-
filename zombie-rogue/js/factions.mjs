// クラン派閥＆勢力間抗争：人間クラン同士・人間 vs ゾンビが鉢合わせると勝手に喧嘩する
// Three.js 非依存。ダメージはイベントとして返し、HP の減算は呼び出し側が行う。

export const CLAN_DEFS = Object.freeze({
  iron_fang: {
    id: 'iron_fang',
    name: '鉄牙団',
    color: 0xd94b38,
    baseKind: 'bandit',
    damageMul: 1.2,   // 好戦的
    speedMul: 1,
    aggro: 1.15,
  },
  night_crow: {
    id: 'night_crow',
    name: '夜鴉組',
    color: 0x5c4b8a,
    baseKind: 'thief',
    damageMul: 0.85,  // 一撃は軽いが素早い
    speedMul: 1.3,
    aggro: 1,
  },
  scrap_dogs: {
    id: 'scrap_dogs',
    name: '廃鉄犬',
    color: 0xd4a438,
    baseKind: 'robber',
    damageMul: 1.35,  // 重装備
    speedMul: 0.85,
    aggro: 1.05,
  },
});

export const CLAN_IDS = Object.freeze(Object.keys(CLAN_DEFS));

export function rollClan(rng = Math.random) {
  let roll = Number(rng());
  if (!Number.isFinite(roll)) roll = 0;
  roll = Math.min(Math.max(roll, 0), 1 - Number.EPSILON);
  return CLAN_IDS[Math.floor(roll * CLAN_IDS.length)];
}

/**
 * 2体が敵対関係か判定する
 * - 同じクラン同士・ゾンビ同士は false
 * - 異なる人間クラン同士は true（鉢合わせで喧嘩）
 * - 人間 vs ゾンビも true
 */
export function areHostile(a, b) {
  if (!a || !b) return false;
  if (a === b) return false;
  if (a.alive === false || b.alive === false) return false;

  const fa = a.faction;
  const fb = b.faction;
  if (fa === fb) {
    if (fa !== 'human') return false;
    return Boolean(a.clan) && Boolean(b.clan) && a.clan !== b.clan;
  }
  return (fa === 'human' && fb === 'zombie') || (fa === 'zombie' && fb === 'human');
}

function isAlive(entity) {
  return Boolean(entity) && entity.alive !== false && !entity.demo;
}

function damageOf(entity, baseDamage) {
  const clan = entity.clan ? CLAN_DEFS[entity.clan] : null;
  const mul = clan?.damageMul ?? 1;
  return Math.round(baseDamage * mul * 10) / 10;
}

export function stepFactionFights(entities, dt, options = {}) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const aggroRadius = options.aggroRadius ?? 14;
  const attackRange = options.attackRange ?? 2.4;
  const attackCooldown = options.attackCooldown ?? 1.1;
  const baseDamage = options.baseDamage ?? 14;

  const engagements = [];
  const attacks = [];
  const pairs = new Map();

  // クールダウンを先に進める（死亡・警戒中でも時間は経つ）
  for (const entity of entities ?? []) {
    if (!entity) continue;
    entity.fightCd = Math.max(0, (entity.fightCd ?? 0) - step);
  }

  for (const attacker of entities ?? []) {
    if (!isAlive(attacker)) continue;
    if (attacker.alerted) continue;           // プレイヤーを追跡中は抗争しない
    if (attacker.faction !== 'human' && attacker.faction !== 'zombie') continue;

    let target = null;
    let bestDist = Infinity;
    for (const other of entities ?? []) {
      if (other === attacker || !isAlive(other)) continue;
      if (other.alerted) continue; // プレイヤーを追跡中の相手とは抗争しない
      if (!areHostile(attacker, other)) continue;
      const dist = Math.hypot(other.x - attacker.x, other.z - attacker.z);
      if (dist > aggroRadius * (CLAN_DEFS[attacker.clan]?.aggro ?? 1)) continue;
      if (dist < bestDist) {
        bestDist = dist;
        target = other;
      }
    }

    if (!target) {
      attacker.fightTargetId = null;
      continue;
    }

    attacker.fightTargetId = target.id ?? null;
    engagements.push({
      attacker,
      target,
      dx: target.x - attacker.x,
      dz: target.z - attacker.z,
      dist: bestDist,
    });

    const [idA, idB] = [String(attacker.id), String(target.id)].sort();
    const key = `${idA}|${idB}`;
    if (!pairs.has(key)) pairs.set(key, { a: attacker, b: target, dist: bestDist });

    if (bestDist <= attackRange && (attacker.fightCd ?? 0) <= 0) {
      attacks.push({
        attacker,
        target,
        damage: damageOf(attacker, baseDamage),
        clanA: attacker.clan ?? null,
        clanB: target.clan ?? null,
      });
      attacker.fightCd = attackCooldown;
    }
  }

  const skirmishes = [...pairs.values()].map((pair) => ({
    a: pair.a,
    b: pair.b,
    dist: pair.dist,
    x: (pair.a.x + pair.b.x) / 2,
    z: (pair.a.z + pair.b.z) / 2,
  }));

  return { engagements, attacks, skirmishCount: skirmishes.length, skirmishes };
}
