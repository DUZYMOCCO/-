// 罠システム：設置・誘引・一網打尽ロジック
// Three.js 非依存。state を直接書き換える純粋ロジック寄りの設計。
//
// 罠の種類:
//   spike  … 踏んだ敵に継続ダメージ＋移動減速（低コスト・複数設置向き）
//   shock  … 一定間隔で周囲の敵に感電ダメージ＋スタン（周囲へ連鎖感電）
//   mine   … 敵が踏むと大爆発＋吹き飛ばし（1回使い切り・高火力）
//   decoy  … 一定時間、周囲のゾンビを自分の座標へ引き寄せる誘引スピーカー

const RESOURCES = ['scrap', 'cloth', 'parts'];

export const TRAP_DEFS = Object.freeze({
  spike: {
    id: 'spike',
    name: 'スパイク床',
    cost: { scrap: 2, cloth: 0, parts: 0 },
    radius: 1.8,
    damage: 9,          // 毎秒ダメージ
    duration: 120,      // 秒
    maxCharges: 999,    // 事実上無制限（設置数で縛る）
    knockback: 0,
    slow: 0.45,         // 踏んだ敵の移動速度倍率
  },
  shock: {
    id: 'shock',
    name: '電撃コイル',
    cost: { scrap: 3, cloth: 0, parts: 2 },
    radius: 3.2,
    damage: 26,         // 1放電あたり
    duration: 45,
    maxCharges: 6,      // 6回放電したら消滅
    knockback: 0,
    interval: 1.1,      // 放電間隔（秒）
    chainRadius: 2.4,   // 感電した敵から連鎖する距離
    chainBonus: 0.7,    // 連鎖ダメージ倍率
    stun: 0.9,          // スタン秒数
  },
  mine: {
    id: 'mine',
    name: '地雷',
    cost: { scrap: 2, cloth: 0, parts: 3 },
    radius: 1.4,        // 起爆センサー半径
    damage: 120,
    duration: 180,
    maxCharges: 1,
    knockback: 9,
    blastRadius: 4.5,   // 爆風半径
  },
  decoy: {
    id: 'decoy',
    name: '誘引スピーカー',
    cost: { scrap: 1, cloth: 2, parts: 1 },
    radius: 1.2,        // 設置物の当たり判定
    damage: 0,
    duration: 12,       // 誘引持続
    maxCharges: 1,
    knockback: 0,
    attractRadius: 12,  // 誘引が届く距離
  },
});

function isAlive(zombie) {
  return Boolean(zombie) && zombie.alive !== false;
}

function dist2(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

function canAfford(stock, cost) {
  return RESOURCES.every((res) => (stock?.[res] ?? 0) >= (cost?.[res] ?? 0));
}

function pay(stock, cost) {
  for (const res of RESOURCES) {
    const amount = cost?.[res] ?? 0;
    if (amount > 0) stock[res] = (stock[res] ?? 0) - amount;
  }
}

// from（爆心）から to（対象）へ向かう吹き飛ばしベクトル
function knockbackFrom(fromX, fromZ, toX, toZ, magnitude) {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6 || magnitude === 0) return { knockbackX: 0, knockbackZ: 0 };
  return { knockbackX: (dx / len) * magnitude, knockbackZ: (dz / len) * magnitude };
}

export function createTrapState() {
  return { traps: [], time: 0, nextId: 1 };
}

export function placeTrap(state, stock, id, x, z, maxTraps = 12) {
  const def = TRAP_DEFS[id];
  if (!def) return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (!Number.isFinite(maxTraps) || (state.traps?.length ?? 0) >= maxTraps) return false;
  if (!canAfford(stock, def.cost)) return false;

  pay(stock, def.cost);
  const trap = {
    id: state.nextId ?? (state.traps.length + 1),
    trapId: def.id,
    x,
    z,
    age: 0,
    charges: def.maxCharges,
    cooldown: 0,
    alive: true,
  };
  state.nextId = trap.id + 1;
  state.traps.push(trap);
  return trap;
}

export function stepTraps(state, zombies, dt) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const live = (zombies ?? []).filter(isAlive);
  const hits = [];
  const detonated = [];
  let attractTarget = null;
  let bestAttractCount = -1;

  state.time = (state.time ?? 0) + step;

  for (const trap of state.traps ?? []) {
    const def = TRAP_DEFS[trap.trapId];
    if (!def || trap.alive === false) continue;

    trap.age = (trap.age ?? 0) + step;
    trap.cooldown = Math.max(0, (trap.cooldown ?? 0) - step);
    if (trap.age >= def.duration) continue; // 寿命切れ（このフレームはもう働かない）

    if (def.id === 'spike') {
      const r2 = def.radius * def.radius;
      for (const zombie of live) {
        if (dist2(zombie.x, zombie.z, trap.x, trap.z) > r2) continue;
        hits.push({
          zombie,
          damage: def.damage * step,
          stun: 0,
          knockbackX: 0,
          knockbackZ: 0,
          trapId: def.id,
          slow: def.slow,
        });
      }
      continue;
    }

    if (def.id === 'shock') {
      if (trap.cooldown > 0 || (trap.charges ?? 0) <= 0) continue;
      const inRange = live.filter((z) => dist2(z.x, z.z, trap.x, trap.z) <= def.radius * def.radius);
      if (!inRange.length) continue;

      trap.charges -= 1;
      trap.cooldown = def.interval;
      const zapped = new Set();

      for (const zombie of inRange) {
        zapped.add(zombie);
        const kb = knockbackFrom(trap.x, trap.z, zombie.x, zombie.z, def.knockback);
        hits.push({ zombie, damage: def.damage, stun: def.stun, ...kb, trapId: def.id, chain: 0 });
      }

      // 感電した敵から周囲へ連鎖（同じ敵は1回まで）
      const chained = [];
      for (const source of inRange) {
        for (const zombie of live) {
          if (zapped.has(zombie)) continue;
          if (dist2(zombie.x, zombie.z, source.x, source.z) > def.chainRadius * def.chainRadius) continue;
          zapped.add(zombie);
          chained.push(zombie);
        }
      }
      for (const zombie of chained) {
        hits.push({
          zombie,
          damage: def.damage * def.chainBonus,
          stun: def.stun * 0.6,
          knockbackX: 0,
          knockbackZ: 0,
          trapId: def.id,
          chain: 1,
        });
      }
      continue;
    }

    if (def.id === 'mine') {
      const trigger = live.some((z) => dist2(z.x, z.z, trap.x, trap.z) <= def.radius * def.radius);
      if (!trigger) continue;

      trap.charges = 0;
      trap.alive = false;
      detonated.push({ id: trap.id, x: trap.x, z: trap.z, radius: def.blastRadius });

      const blast2 = def.blastRadius * def.blastRadius;
      for (const zombie of live) {
        const d2 = dist2(zombie.x, zombie.z, trap.x, trap.z);
        if (d2 > blast2) continue;
        const falloff = 1 - 0.5 * Math.sqrt(d2) / def.blastRadius;
        const kb = knockbackFrom(trap.x, trap.z, zombie.x, zombie.z, def.knockback * falloff);
        hits.push({
          zombie,
          damage: def.damage * falloff,
          stun: 0.4,
          ...kb,
          trapId: def.id,
        });
      }
      continue;
    }

    if (def.id === 'decoy') {
      if ((trap.charges ?? 0) <= 0) continue;
      const count = live.filter(
        (z) => dist2(z.x, z.z, trap.x, trap.z) <= def.attractRadius * def.attractRadius,
      ).length;
      if (count > bestAttractCount) {
        bestAttractCount = count;
        attractTarget = { x: trap.x, z: trap.z, radius: def.attractRadius };
      }
    }
  }

  state.traps = (state.traps ?? []).filter((trap) => {
    const def = TRAP_DEFS[trap.trapId];
    if (!def || trap.alive === false) return false;
    if ((trap.age ?? 0) >= def.duration) return false;
    return (trap.charges ?? 0) > 0;
  });

  return { hits, attractTarget, detonated };
}
