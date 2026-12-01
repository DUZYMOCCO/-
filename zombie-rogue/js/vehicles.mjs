// 乗り物クラフト＆挙動：バイク・戦車・ヘリで群れを薙ぎ倒すロジック
// Three.js 非依存。座標系は x/z 平面、yaw は +z 方向を 0 としたラジアン。
// 前方向 = (sin(yaw), cos(yaw))。

const RESOURCES = ['scrap', 'parts', 'fuel'];

export const VEHICLE_DEFS = Object.freeze({
  bike: {
    id: 'bike',
    name: '武装バイク',
    cost: { scrap: 6, parts: 2, fuel: 1 },
    maxHp: 90,
    maxSpeed: 16,
    accel: 14,
    turnRate: 4.2,
    ramDamage: 55,
    ramKnockback: 9,
    flyHeight: 0,
    weapon: { name: 'ツイン機関銃', kind: 'gun', cooldown: 0.35, damage: 9, blastRadius: 0, range: 24 },
  },
  tank: {
    id: 'tank',
    name: '戦車',
    cost: { scrap: 14, parts: 8, fuel: 3 },
    maxHp: 420,
    maxSpeed: 7.5,
    accel: 4.5,
    turnRate: 1.6,
    ramDamage: 220,
    ramKnockback: 14,
    flyHeight: 0,
    weapon: { name: '主砲', kind: 'cannon', cooldown: 2.2, damage: 190, blastRadius: 5.2, range: 40 },
  },
  heli: {
    id: 'heli',
    name: '戦闘ヘリ',
    cost: { scrap: 18, parts: 12, fuel: 5 },
    maxHp: 260,
    maxSpeed: 14,
    accel: 8,
    turnRate: 2.8,
    ramDamage: 0,
    ramKnockback: 0,
    flyHeight: 9,
    weapon: { name: '機銃＆ロケット', kind: 'rocket', cooldown: 0.22, damage: 24, blastRadius: 2.6, range: 34 },
  },
});

const RAM_RADIUS = 1.9;
const RAM_COOLDOWN = 0.45;
const AIRBORNE_Y = 1.2;

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function wrapAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function moveToward(value, target, maxDelta) {
  if (value === target) return target;
  const delta = target - value;
  if (Math.abs(delta) <= maxDelta) return target;
  return value + Math.sign(delta) * maxDelta;
}

function knockbackFrom(fromX, fromZ, toX, toZ, magnitude) {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6 || magnitude === 0) return { knockbackX: 0, knockbackZ: 0 };
  return { knockbackX: (dx / len) * magnitude, knockbackZ: (dz / len) * magnitude };
}

export function createVehicleState() {
  return { vehicles: [], mountedId: null, nextId: 1, shotCooldown: 0, hitTimers: {} };
}

export function craftVehicle(state, stock, id, x, z) {
  const def = VEHICLE_DEFS[id];
  if (!def) return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (!RESOURCES.every((res) => (stock?.[res] ?? 0) >= (def.cost[res] ?? 0))) return false;

  for (const res of RESOURCES) {
    const amount = def.cost[res] ?? 0;
    if (amount > 0) stock[res] = (stock[res] ?? 0) - amount;
  }

  const vehicle = {
    id: `v${state.nextId ?? 1}`,
    vehicleId: def.id,
    x,
    z,
    y: 0,
    yaw: 0,
    speed: 0,
    hp: def.maxHp,
  };
  state.nextId = (state.nextId ?? 1) + 1;
  state.vehicles.push(vehicle);
  return vehicle;
}

export function toggleMount(state, playerPos, maxDist = 4) {
  const vehicles = state.vehicles ?? [];
  const here = playerPos ?? { x: 0, z: 0 };

  if (state.mountedId != null) {
    const mounted = vehicles.find((v) => v.id === state.mountedId) ?? null;
    state.mountedId = null;
    return { action: 'dismounted', vehicle: mounted };
  }

  let best = null;
  let bestDist = Infinity;
  for (const vehicle of vehicles) {
    if ((vehicle.hp ?? 0) <= 0) continue;
    const d = Math.hypot(vehicle.x - (here.x ?? 0), vehicle.z - (here.z ?? 0));
    if (d <= maxDist && d < bestDist) {
      bestDist = d;
      best = vehicle;
    }
  }
  if (!best) return { action: 'none', vehicle: null };

  state.mountedId = best.id;
  best.speed = 0;
  return { action: 'mounted', vehicle: best };
}

export function stepVehicle(state, input = {}, dt = 0, zombies = [], boundsHalf = Infinity) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const idle = { active: false, vehicle: null, pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, ramHits: [], shot: null };

  const vehicle = (state.vehicles ?? []).find((v) => v.id === state.mountedId);
  if (!vehicle) return idle;

  const def = VEHICLE_DEFS[vehicle.vehicleId];
  if (!def) return idle;

  // ── 操舵 ──────────────────────────────────────────
  const mx = Number.isFinite(input.mx) ? clamp(input.mx, -1, 1) : 0;
  const my = Number.isFinite(input.my) ? clamp(input.my, -1, 1) : 0;
  const stick = Math.min(1, Math.hypot(mx, my));
  const wantReverse = my < -0.2 && Math.abs(mx) < 0.3;

  const targetYaw = Number.isFinite(input.yaw)
    ? input.yaw
    : stick > 0.05
      ? Math.atan2(mx, my)
      : vehicle.yaw;
  // 高速域では舵が重くなる（ヘリは空中でも小回り可）
  const turnScale = def.flyHeight > 0 ? 1 : clamp(1 - vehicle.speed / (def.maxSpeed * 2.2), 0.35, 1);
  const maxTurn = def.turnRate * step * turnScale;
  vehicle.yaw = wrapAngle(vehicle.yaw + clamp(wrapAngle(targetYaw - vehicle.yaw), -maxTurn, maxTurn));

  // ── 加減速と移動 ──────────────────────────────────
  const targetSpeed = def.maxSpeed * stick * (wantReverse ? -0.45 : 1);
  const speeding = Math.abs(targetSpeed) > Math.abs(vehicle.speed);
  const accel = def.accel * step * (speeding ? 1 : 1.6);
  vehicle.speed = moveToward(vehicle.speed, targetSpeed, accel);
  if (Math.abs(vehicle.speed) < 0.02) vehicle.speed = 0;

  if (step > 0) {
    vehicle.x += Math.sin(vehicle.yaw) * vehicle.speed * step;
    vehicle.z += Math.cos(vehicle.yaw) * vehicle.speed * step;
  }
  if (Number.isFinite(boundsHalf)) {
    vehicle.x = clamp(vehicle.x, -boundsHalf, boundsHalf);
    vehicle.z = clamp(vehicle.z, -boundsHalf, boundsHalf);
  }

  // ── 高度（ヘリのみ） ──────────────────────────────
  if (def.flyHeight > 0) {
    let targetY = vehicle.y ?? 0;
    if (input.ascend) targetY = def.flyHeight;
    else if (input.descend) targetY = 0;
    vehicle.y = moveToward(vehicle.y ?? 0, targetY, def.maxSpeed * 0.75 * step);
    vehicle.y = clamp(vehicle.y, 0, def.flyHeight);
  } else {
    vehicle.y = 0;
  }

  // ── 轢き潰し／体当たり ────────────────────────────
  const ramHits = [];
  const timers = state.hitTimers ?? (state.hitTimers = {});
  for (const key of Object.keys(timers)) {
    timers[key] -= step;
    if (timers[key] <= 0) delete timers[key];
  }

  const airborne = (vehicle.y ?? 0) > AIRBORNE_Y;
  const canRam = def.ramDamage > 0 && !airborne && Math.abs(vehicle.speed) > def.maxSpeed * 0.3;
  if (canRam) {
    const ratio = Math.min(1, Math.abs(vehicle.speed) / def.maxSpeed);
    const fx = Math.sin(vehicle.yaw) * Math.sign(vehicle.speed);
    const fz = Math.cos(vehicle.yaw) * Math.sign(vehicle.speed);
    for (let i = 0; i < (zombies ?? []).length; i++) {
      const zombie = zombies[i];
      if (!zombie || zombie.alive === false) continue;
      const key = String(zombie.id ?? `idx${i}`);
      if (timers[key] !== undefined) continue;
      const dx = zombie.x - vehicle.x;
      const dz = zombie.z - vehicle.z;
      if (Math.hypot(dx, dz) > RAM_RADIUS) continue;
      if (dx * fx + dz * fz < -0.3) continue; // 真後ろの敵は轢かない
      const kb = knockbackFrom(vehicle.x, vehicle.z, zombie.x, zombie.z, def.ramKnockback * ratio);
      ramHits.push({
        zombie,
        damage: def.ramDamage * ratio,
        knockbackX: kb.knockbackX,
        knockbackZ: kb.knockbackZ,
        kind: def.id,
      });
      timers[key] = RAM_COOLDOWN;
    }
  }

  // ── 射撃 ──────────────────────────────────────────
  state.shotCooldown = Math.max(0, (state.shotCooldown ?? 0) - step);
  let shot = null;
  const weapon = def.weapon;
  if (input.fire && weapon && weapon.range > 0 && state.shotCooldown <= 0) {
    shot = {
      kind: weapon.kind,
      x: vehicle.x + Math.sin(vehicle.yaw) * 1.6,
      y: (vehicle.y ?? 0) + 1.1,
      z: vehicle.z + Math.cos(vehicle.yaw) * 1.6,
      yaw: vehicle.yaw,
      damage: weapon.damage,
      blastRadius: weapon.blastRadius,
      range: weapon.range,
    };
    state.shotCooldown = weapon.cooldown;
  }

  return {
    active: true,
    vehicle: vehicle.id,
    pos: { x: vehicle.x, y: vehicle.y ?? 0, z: vehicle.z },
    yaw: vehicle.yaw,
    speed: vehicle.speed,
    ramHits,
    shot,
  };
}
