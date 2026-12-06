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
  // 目から放射状に広がる3D視界コーンの高さ定義（敵の目 1.52m → しゃがみ頭頂 0.85m は
  // 高低差 0.67m。水平視野だけでなく仰角／俯角でも判定し、直近の死角を作る）
  eyeHeight: 1.52,            // 敵の目の高さ
  playerHeightNormal: 1.45,   // 立ち時の頭頂
  playerHeightSneak: 0.85,    // しゃがみ時の頭頂
  playerHeightProne: 0.35,    // 伏せ時の頭頂
  visionDownAngle: (22 * Math.PI) / 180, // 目線から下向きの視野角
  visionUpAngle: (26 * Math.PI) / 180,   // 目線から上向きの視野角
  senseDistDarkSneak: 0.35,   // 暗闇＋ライトOFF＋しゃがみ時の極近接察知距離（ほぼ接触）
  senseDistDarkProne: 0.25,   // 暗闇＋ライトOFF＋伏せ時の極近接察知距離
  // 背の高い草むらの隠密ボーナス（ライトOFF時のみ。ライトONでは明かりで丸見え）
  tallGrassVisionMul: 0.28,       // 草むら内しゃがみ／伏せ時の視認距離倍率
  tallGrassStandVisionMul: 0.78,  // 草むら内で立ち姿の軽い遮蔽倍率（頭・肩は草の上に出る）
  senseDistTallGrassSneak: 0.55,  // 昼間・草むら内しゃがみ時の極近接察知距離
  senseDistTallGrassProne: 0.35,  // 昼間・草むら内伏せ時の極近接察知距離
  senseDistTallGrassDark: 0.25,   // 暗闇＋草むら内しゃがみ／伏せ時の極近接察知距離
  loseDelay: 4.5,        // 見えなくなってから警戒解除までの秒数（距離不問。物陰に隠れ切れば解ける）
  killRange: 2.8,        // ステルスキル射程
  killDamage: 9999,
  gunNoiseRadius: 22,
  explosionNoiseRadius: 34,
  vehicleNoiseRadius: 24,
});

// 未警戒の敵の巡回（パトロール）設定。
// 原作 zombie-tps の smokeT 徘徊は毎フレーム sin で激しく蛇行するため、
// こちら側で明確な目標点へ向きを制御して上書きする。
export const PATROL_CFG = Object.freeze({
  minDist: 10,          // 目標点までの最小距離
  maxDist: 22,          // 目標点までの最大距離
  anchorRadius: 28,     // この半径から外れないように巡回する
  arriveDist: 1.8,      // 到着とみなす距離
  pauseMin: 2.2,        // 到着後の立ち止まり時間（最小）
  pauseExtra: 2.6,      // 立ち止まり時間のランダム幅
  turnSpeed: 3.2,       // 最大旋回速度 (rad/s)
  stuckSpeed: 0.25,     // これ未満の移動速度が続くと障害物に引っかかったとみなす
  stuckLimit: 1.2,      // 引っかかり判定までの秒数
  firstSpread: (35 * Math.PI) / 180, // 初回の目標点は現在の向きの前方 ±35° 以内
});

function isAlive(z) {
  return Boolean(z) && z.alive !== false && !z.demo;
}

/** 0..1 を返す乱数関数を安全にラップする（壊れた値は 0.5 に落とす） */
function patrolRng(rng) {
  const fn = typeof rng === 'function' ? rng : Math.random;
  return () => {
    let v;
    try { v = Number(fn()); } catch { v = NaN; }
    return Number.isFinite(v) ? Math.min(0.999999, Math.max(0, v)) : 0.5;
  };
}

/**
 * 巡回の次の目標点を選ぶ。
 * heading を渡すとその向きを中心に ±spread の範囲から選ぶ（初回は前方 ±35°）。
 */
function pickPatrolPoint(z, rand, heading = null, spread = Math.PI) {
  const baseYaw = Number.isFinite(z.yaw) ? z.yaw : 0;
  const hint = Number.isFinite(heading) ? heading : baseYaw;
  const ax = z.patrol && Number.isFinite(z.patrol.anchorX) ? z.patrol.anchorX : z.x;
  const az = z.patrol && Number.isFinite(z.patrol.anchorZ) ? z.patrol.anchorZ : z.z;

  for (let i = 0; i < 8; i++) {
    const dist = PATROL_CFG.minDist + rand() * (PATROL_CFG.maxDist - PATROL_CFG.minDist);
    const h = hint + (rand() - 0.5) * 2 * spread;
    // 前方向 = (-sin(yaw), -cos(yaw))
    let tx = z.x - Math.sin(h) * dist;
    let tz = z.z - Math.cos(h) * dist;
    const ox = tx - ax, oz = tz - az;
    const oa = Math.hypot(ox, oz);
    if (oa > PATROL_CFG.anchorRadius) {
      const k = PATROL_CFG.anchorRadius / oa;
      tx = ax + ox * k;
      tz = az + oz * k;
    }
    if (!Number.isFinite(tx) || !Number.isFinite(tz)) continue;
    if (Math.hypot(tx - z.x, tz - z.z) < 1.5) continue;
    return { x: tx, z: tz };
  }
  // 候補が全部潰れたときの保険：今の向きの 4m 先
  return { x: z.x - Math.sin(baseYaw) * 4, z: z.z - Math.cos(baseYaw) * 4 };
}

/**
 * 未警戒の敵を通り道べったりのふらつきではなく、
 * 目標点（ウェイポイント）へ向かう自然な巡回に動かす。
 * 原作の smokeT による毎フレームの蛇行（yaw += sin(...) * dt * 1.6）を上書きする。
 */
function stepPatrol(z, step, rand) {
  if (!Number.isFinite(z.x) || !Number.isFinite(z.z)) return;
  let p = z.patrol;
  if (!p || typeof p !== 'object' || !Number.isFinite(p.tx) || !Number.isFinite(p.tz)) {
    p = z.patrol = {
      anchorX: z.x, anchorZ: z.z,
      tx: z.x, tz: z.z,
      pauseLen: 0, pauseT: 0, stuckT: 0,
      lastX: z.x, lastZ: z.z,
      holdX: z.x, holdZ: z.z,
      holdYaw: Number.isFinite(z.yaw) ? z.yaw : 0,
    };
    // 初回の目標点は今の向きの前方 ±35° 以内に限定する。
    // （真後ろに目標を置くとその場で 180° 反転して、背後にいるプレイヤーを
    //   正面の視界コーンで発見してしまうため）
    const first = pickPatrolPoint(z, rand, p.holdYaw, PATROL_CFG.firstSpread);
    p.tx = first.x;
    p.tz = first.z;
    p.lastX = z.x;
    p.lastZ = z.z;
  }

  // 追跡や誘引で大きく移動していたら、その場を新しい巡回拠点にする
  if (Math.hypot(z.x - p.anchorX, z.z - p.anchorZ) > PATROL_CFG.anchorRadius) {
    p.anchorX = z.x;
    p.anchorZ = z.z;
  }

  if (p.pauseT > 0) {
    // --- 立ち止まり中：その場で警戒 ---
    p.pauseT = Math.max(0, p.pauseT - step);
    // 原作 smokeT は強制的に前進させるので、位置を hold 点へ戻す
    const hx = z.x - p.holdX;
    const hz = z.z - p.holdZ;
    const off = Math.hypot(hx, hz);
    if (off > 0.45) {
      // 押し出された（プレイヤーや他物体）→ その場を受け入れる
      p.holdX = z.x;
      p.holdZ = z.z;
      p.holdYaw = Number.isFinite(z.yaw) ? z.yaw : p.holdYaw;
    } else if (off > 1e-4) {
      const k = Math.min(1, step * 20);
      z.x = p.holdX + hx * (1 - k);
      z.z = p.holdZ + hz * (1 - k);
    }
    z.state = 'idle';
    if (step > 0) {
      // 激しくは振らず、ごくわずかに周囲を見回すだけ
      z.yaw = p.holdYaw + Math.sin((p.pauseLen - p.pauseT) * 1.1) * 0.09;
    }
    if (p.pauseT > 0) return;

    // --- 立ち止まり終わり：次の目標点へ ---
    const next = pickPatrolPoint(z, rand, z.yaw, Math.PI * 0.75);
    p.tx = next.x;
    p.tz = next.z;
    p.lastX = z.x;
    p.lastZ = z.z;
    p.stuckT = 0;
    return;
  }

  const toX = p.tx - z.x;
  const toZ = p.tz - z.z;
  const distToTarget = Math.hypot(toX, toZ);

  if (distToTarget <= PATROL_CFG.arriveDist) {
    // --- 到着：しばらく立ち止まって周囲を警戒 ---
    p.pauseLen = PATROL_CFG.pauseMin + rand() * PATROL_CFG.pauseExtra;
    p.pauseT = p.pauseLen;
    p.holdX = z.x;
    p.holdZ = z.z;
    p.holdYaw = Number.isFinite(z.yaw) ? z.yaw : 0;
    p.stuckT = 0;
    p.lastX = z.x;
    p.lastZ = z.z;
    z.state = 'idle';
    return;
  }

  // --- 障害物に引っかかっていないか ---
  const moved = Math.hypot(z.x - p.lastX, z.z - p.lastZ);
  p.lastX = z.x;
  p.lastZ = z.z;
  if (step > 0) {
    if (moved / step < PATROL_CFG.stuckSpeed) p.stuckT += step;
    else p.stuckT = 0;
    if (p.stuckT >= PATROL_CFG.stuckLimit) {
      p.stuckT = 0;
      // ぶつかった方向を避け、横方向へ目標点を取り直す
      const side = rand() < 0.5 ? -1 : 1;
      const heading = (Number.isFinite(z.yaw) ? z.yaw : 0) + side * Math.PI * 0.55;
      const next = pickPatrolPoint(z, rand, heading, Math.PI * 0.3);
      p.tx = next.x;
      p.tz = next.z;
      p.lastX = z.x;
      p.lastZ = z.z;
      return;
    }
  }

  // --- 移動中：目標点へ滑らかに、しかし真っすぐ向く ---
  const wantYaw = Math.atan2(-toX, -toZ);
  let dy = wantYaw - (Number.isFinite(z.yaw) ? z.yaw : 0);
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  const maxTurn = PATROL_CFG.turnSpeed * step;
  if (Math.abs(dy) <= maxTurn) z.yaw = wantYaw;
  else z.yaw = (Number.isFinite(z.yaw) ? z.yaw : 0) + Math.sign(dy) * maxTurn;
}

const clamp01Stealth = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const lerpStealth = (a, b, t) => a * (1 - t) + b * t;

/**
 * 背の高い草むらで隠れ切れているか（純関数）。
 * ライトONでは明かりで居場所が丸見えになるため草むらボーナスは消え false。
 * 立ち姿は頭・肩が草の上に出るため隠れ切れとはみなさない。
 */
export function isConcealedInTallGrass(opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  return Boolean(o.inTallGrass) && !o.lightOn && (Boolean(o.sneaking) || Boolean(o.prone));
}

/**
 * 敵がプレイヤーを視認できる最大距離（純関数）。
 * props3d.mjs の3D視界コーン描画長さはこれを使い、描画とゲーム判定を完全一致させる。
 * @param {object} zombie { visionMul?: number }
 * @param {object} opts { sneaking?, prone?, stealthMul?, night?, lightOn?, inTallGrass? }
 *   night 未指定の旧呼び出しでは dark=0（昼扱い）になる。
 *   inTallGrass 未指定の旧呼び出しでは false（既存挙動と同一）になる。
 */
export function effectiveVisionLength(zombie, opts = {}) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const sneaking = Boolean(o.sneaking);
  const prone = Boolean(o.prone);
  const inTallGrass = Boolean(o.inTallGrass);
  const night = clamp01Stealth(o.night);
  const dark = o.lightOn ? 0 : night;
  const vMul = Number.isFinite(zombie?.visionMul) && zombie.visionMul > 0 ? zombie.visionMul : 1;
  const pStealth = Number.isFinite(o.stealthMul) && o.stealthMul > 0 ? o.stealthMul : 1;
  const baseDist = prone ? STEALTH_CFG.visionDistProne : sneaking ? STEALTH_CFG.visionDistSneak : STEALTH_CFG.visionDistNormal;
  const darkPostureMul = (sneaking || prone) ? (1 - 0.55 * dark) : 1;
  // 草むら隠蔽：ライトONでは適用しない。しゃがみ／伏せは大幅に短縮、立ち姿は軽い遮蔽のみ
  const grassMul = (!o.lightOn && inTallGrass)
    ? ((sneaking || prone) ? STEALTH_CFG.tallGrassVisionMul : STEALTH_CFG.tallGrassStandVisionMul)
    : 1;
  return baseDist * vMul * pStealth * darkPostureMul * grassMul;
}

/**
 * 敵がプレイヤーを視認・察知できるか判定する
 * @param {object} zombie { x, z, yaw, y?, visionMul? }
 * @param {object} player { x, z, y?, sneaking?: boolean, prone?: boolean, airborne?: boolean,
 *                          stealthMul?, night?, lightOn?, inTallGrass?: boolean }
 * @param {(ax:number, az:number, bx:number, bz:number) => boolean} [lineClear]
 */
export function canSeePlayer(zombie, player, lineClear = null) {
  if (!isAlive(zombie) || !player) return false;
  const dx = player.x - zombie.x;
  const dz = player.z - zombie.z;
  const dist = Math.hypot(dx, dz);
  const sneaking = Boolean(player.sneaking);
  const prone = Boolean(player.prone);
  const inTallGrass = Boolean(player.inTallGrass);

  // 暗闇度：ライトONなら0、OFFなら夜の濃さ。night 未指定の旧テストでは0＝昼扱い。
  const night = clamp01Stealth(player.night);
  const dark = player.lightOn ? 0 : night;

  // 極近接察知：暗闇ほど、しゃがみ・伏せではほぼ接触まで気づかない
  // 草むら内（ライトOFF・しゃがみ／伏せ）では真横の察知距離もさらに縮む
  const concealedInGrass = isConcealedInTallGrass({ inTallGrass, sneaking, prone, lightOn: player.lightOn });
  const senseDist = concealedInGrass
    ? (prone
        ? lerpStealth(STEALTH_CFG.senseDistTallGrassProne, STEALTH_CFG.senseDistTallGrassDark, dark)
        : lerpStealth(STEALTH_CFG.senseDistTallGrassSneak, STEALTH_CFG.senseDistTallGrassDark, dark))
    : prone
      ? lerpStealth(STEALTH_CFG.senseDistProne, STEALTH_CFG.senseDistDarkProne, dark)
      : sneaking
        ? lerpStealth(STEALTH_CFG.senseDistSneak, STEALTH_CFG.senseDistDarkSneak, dark)
        : STEALTH_CFG.senseDistNormal;
  if (dist <= senseDist) {
    return lineClear ? lineClear(zombie.x, zombie.z, player.x, player.z) : true;
  }

  const maxDist = effectiveVisionLength(zombie, {
    sneaking, prone, stealthMul: player.stealthMul, night: player.night, lightOn: player.lightOn, inTallGrass,
  });
  if (dist > maxDist) return false;

  // zombie-tps の正面ベクトルは (-sin(yaw), -cos(yaw))
  const fx = -Math.sin(zombie.yaw || 0);
  const fz = -Math.cos(zombie.yaw || 0);
  const dot = (dx / dist) * fx + (dz / dist) * fz;
  if (dot < Math.cos(STEALTH_CFG.visionHalfAngle)) return false;

  // 目線からの放射コーン：敵の目(eyeHeight)からプレイヤー頭頂への仰角が
  // 下向き視野角より下（＝目線コーンの下端より下の死角）なら見えない。
  // しゃがみ頭頂 0.85m は目より 0.67m 低いため、直近ではコーンをくぐり抜ける。
  const eyeY = (Number.isFinite(zombie.y) ? zombie.y : 0) + STEALTH_CFG.eyeHeight;
  const targetH = prone ? STEALTH_CFG.playerHeightProne : sneaking ? STEALTH_CFG.playerHeightSneak : STEALTH_CFG.playerHeightNormal;
  const targetY = (Number.isFinite(player.y) ? player.y : 0) + targetH;
  const elev = Math.atan2(targetY - eyeY, dist);
  const downLim = STEALTH_CFG.visionDownAngle * (1 - 0.22 * dark);
  if (elev < -downLim || elev > STEALTH_CFG.visionUpAngle) return false;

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
 * 未発見の敵は smokeT を維持して攻撃させず、こちらで目標点巡回（stepPatrol）を回す。
 * 発見済みは通常追跡へ移行する。
 */
export function stepStealth(zombies, player, dt, options = {}) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const lineClear = options.lineClear ?? null;
  const forceAlert = Boolean(options.forceAlert);
  const attractTarget = options.attractTarget ?? null;
  const rand = patrolRng(options.rng ?? Math.random);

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
        if (z.patrol && typeof z.patrol === 'object') z.patrol.pauseT = 0;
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
      // 見えていない時間だけを数える。距離は問わないので、至近距離で物陰に
      // 隠れ切っても loseDelay 秒で警戒が解ける（旧仕様は 26m 以上離れるまで解けなかった）。
      z.unseenT = (z.unseenT || 0) + step;
      if (z.unseenT >= STEALTH_CFG.loseDelay) {
        z.alerted = false;
        z.aware = 0;
        z.unseenT = 0;
      }
    } else {
      z.aware = Math.max(0, (z.aware || 0) - step * 0.7);
    }

    if (z.alerted) {
      alerted++;
      // 警戒移行時は巡回を中断して即座に通常追跡へ引き渡す
      if (z.patrol && typeof z.patrol === 'object') {
        z.patrol.pauseT = 0;
        z.patrol.stuckT = 0;
      }
    } else {
      unaware++;
      // 原作の smokeT 徘徊ロジックを利用して攻撃させない。
      // ただし原作の激しい左右蛇行（yaw += sin(...) * dt * 1.6）は
      // stepPatrol が目標点の方向で上書きし、真っすぐ歩かせる。
      z.smokeT = Math.max(z.smokeT || 0, 0.25);
      stepPatrol(z, step, rand);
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
    if (!isAlive(z) || z.alerted || (z.ko || 0) > 0 || z.companion) continue;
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
