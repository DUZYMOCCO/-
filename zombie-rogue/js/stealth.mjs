// ステルスシステム：スニーク移動・敵の視界コーン・音による警戒・ステルスキル
// Three.js 非依存。zombie-tps の座標系に準拠（前方向 = (-sin(yaw), -cos(yaw))）。

export const STEALTH_CFG = Object.freeze({
  sneakSpeedMul: 0.55,
  proneSpeedMul: 0.30,
  visionDistNormal: 15,
  visionDistSneak: 7,
  visionDistProne: 4.2,
  visionHalfAngle: (55 * Math.PI) / 180, // 片側55度（視野角110度）
  senseDistNormal: 3.4,  // 背後でも走ると気付かれる距離
  senseDistSneak: 1.25,  // スニーク時の極近接察知距離
  senseDistProne: 0.85,  // 伏せ時の極近接察知距離
  loseDist: 26,          // この距離以上で視界外なら警戒解除へ
  loseDelay: 4.5,        // 警戒解除までの秒数
  killRange: 2.8,        // ステルスキル射程
  killDamage: 9999,
  gunNoiseRadius: 22,
  explosionNoiseRadius: 34,
  vehicleNoiseRadius: 24,
});

function isAlive(z) {
  return Boolean(z) && z.alive !== false && !z.demo;
}

/**
 * 敵がプレイヤーを視認・察知できるか判定する
 * @param {object} zombie { x, z, yaw }
 * @param {object} player { x, z, sneaking?: boolean, airborne?: boolean }
 * @param {(ax:number, az:number, bx:number, bz:number) => boolean} [lineClear]
 */
export function canSeePlayer(zombie, player, lineClear = null) {
  if (!isAlive(zombie) || !player) return false;
  const dx = player.x - zombie.x;
  const dz = player.z - zombie.z;
  const dist = Math.hypot(dx, dz);
  const sneaking = Boolean(player.sneaking);
  const prone = Boolean(player.prone);

  const senseDist = prone ? STEALTH_CFG.senseDistProne : sneaking ? STEALTH_CFG.senseDistSneak : STEALTH_CFG.senseDistNormal;
  if (dist <= senseDist) {
    return lineClear ? lineClear(zombie.x, zombie.z, player.x, player.z) : true;
  }

  const vMul = Number.isFinite(zombie.visionMul) && zombie.visionMul > 0 ? zombie.visionMul : 1;
  const pStealth = Number.isFinite(player.stealthMul) && player.stealthMul > 0 ? player.stealthMul : 1;
  const baseDist = prone ? STEALTH_CFG.visionDistProne : sneaking ? STEALTH_CFG.visionDistSneak : STEALTH_CFG.visionDistNormal;
  const maxDist = baseDist * vMul * pStealth;
  if (dist > maxDist) return false;

  // zombie-tps の正面ベクトルは (-sin(yaw), -cos(yaw))
  const fx = -Math.sin(zombie.yaw || 0);
  const fz = -Math.cos(zombie.yaw || 0);
  const dot = (dx / dist) * fx + (dz / dist) * fz;
  if (dot < Math.cos(STEALTH_CFG.visionHalfAngle)) return false;

  return lineClear ? lineClear(zombie.x, zombie.z, player.x, player.z) : true;
}

/**
 * 銃声・爆発・乗り物走行音などで範囲内の敵を警戒状態にする
 */
export function alertNoise(zombies, origin, radius) {
  if (!origin || !(radius > 0)) return 0;
  const r2 = radius * radius;
  let alertedCount = 0;
  for (const z of zombies ?? []) {
    if (!isAlive(z)) continue;
    const dx = z.x - origin.x;
    const dz = z.z - origin.z;
    if (dx * dx + dz * dz <= r2) {
      if (!z.alerted) alertedCount++;
      z.alerted = true;
      z.aware = 1;
      z.unseenT = 0;
    }
  }
  return alertedCount;
}

/**
 * 毎フレームのステルス状態更新
 * 未発見の敵は smokeT を維持して徘徊させ、発見済みは通常追跡へ移行する。
 */
export function stepStealth(zombies, player, dt, options = {}) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const lineClear = options.lineClear ?? null;
  const forceAlert = Boolean(options.forceAlert);
  const attractTarget = options.attractTarget ?? null;

  let alerted = 0;
  let unaware = 0;
  const newlyAlerted = [];

  for (const z of zombies ?? []) {
    if (!isAlive(z)) continue;

    // 誘引デコイが近くにあればそちらを向かせて移動させる（警戒解除扱い）
    if (attractTarget) {
      const adx = attractTarget.x - z.x;
      const adz = attractTarget.z - z.z;
      const ad = Math.hypot(adx, adz);
      if (ad <= attractTarget.radius) {
        z.alerted = false;
        z.aware = 0;
        z.smokeT = Math.max(z.smokeT || 0, 0.25);
        if (ad > 0.6) z.yaw = Math.atan2(-adx, -adz);
        unaware++;
        continue;
      }
    }

    if (forceAlert || z.damagedAlert) {
      if (!z.alerted) newlyAlerted.push(z);
      z.alerted = true;
      z.aware = 1;
      z.unseenT = 0;
      z.damagedAlert = false;
    }

    const sees = canSeePlayer(z, player, lineClear);
    if (sees) {
      const gainRate = player?.sneaking ? 1.4 : 3.2;
      z.aware = Math.min(1, (z.aware || 0) + step * gainRate);
      z.unseenT = 0;
      if (z.aware >= 1 && !z.alerted) {
        z.alerted = true;
        newlyAlerted.push(z);
      }
    } else if (z.alerted) {
      const d = Math.hypot((player?.x ?? 0) - z.x, (player?.z ?? 0) - z.z);
      if (d >= STEALTH_CFG.loseDist) {
        z.unseenT = (z.unseenT || 0) + step;
        if (z.unseenT >= STEALTH_CFG.loseDelay) {
          z.alerted = false;
          z.aware = 0;
          z.unseenT = 0;
        }
      } else {
        z.unseenT = 0;
      }
    } else {
      z.aware = Math.max(0, (z.aware || 0) - step * 0.7);
    }

    if (z.alerted) {
      alerted++;
    } else {
      unaware++;
      // 原作の smokeT 徘徊ロジックを利用して、未発見時は攻撃せず街を巡回させる
      z.smokeT = Math.max(z.smokeT || 0, 0.25);
    }
  }

  return { alerted, unaware, newlyAlerted };
}

/**
 * プレイヤーの近くにいるステルスキル可能な未発見ゾンビを1体返す
 */
export function findStealthTarget(zombies, player, maxRange = STEALTH_CFG.killRange) {
  if (!player) return null;
  let best = null;
  let bestDist = Infinity;

  for (const z of zombies ?? []) {
    if (!isAlive(z) || z.alerted) continue;
    const dx = player.x - z.x;
    const dz = player.z - z.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange || dist >= bestDist) continue;

    // 敵の正面真正面に立っている場合は不可（ただしスニーク中かつ極至近なら横・背後から可）
    const fx = -Math.sin(z.yaw || 0);
    const fz = -Math.cos(z.yaw || 0);
    const dot = dist > 1e-5 ? (dx / dist) * fx + (dz / dist) * fz : -1;
    const behindOrFlank = dot < 0.35;
    if (!behindOrFlank && !player.sneaking) continue;

    best = z;
    bestDist = dist;
  }

  return best;
}

/**
 * ステルスキルを実行し、対象とダメージ情報を返す（実ダメージ適用は呼び出し元）
 */
export function tryStealthKill(zombies, player, maxRange = STEALTH_CFG.killRange) {
  const target = findStealthTarget(zombies, player, maxRange);
  if (!target) return null;
  return {
    target,
    damage: STEALTH_CFG.killDamage,
    quiet: true,
    bonusScrap: 2,
    bonusParts: 1,
  };
}
