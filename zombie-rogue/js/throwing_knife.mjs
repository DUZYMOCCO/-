// 投擲武器の射線・クラフト・飛翔。Three.js 非依存。
export const THROWABLE_IDS = Object.freeze(['knife', 'shuriken', 'kunai']);
export const THROWABLE_DEFS = Object.freeze({
  knife: {
    name: '手製投げナイフ', label: '投げナイフ', dockLabel: 'ナイフ', stockKey: 'knives',
    cost: { scrap: 1 }, yield: 3, range: 18, speed: 36, cooldown: 0.48, hitRadius: 0.85,
    baseDamage: 42, stealthDamage: 999, knock: 1.0, noiseRadius: 1.8, bleed: null,
    desc: '無音・バランス型・射程18m・遠距離暗殺可',
  },
  shuriken: {
    name: '手製手裏剣', label: '手裏剣', dockLabel: '手裏剣', stockKey: 'shurikens',
    cost: { scrap: 1 }, yield: 4, range: 15, speed: 40, cooldown: 0.24, hitRadius: 0.90,
    baseDamage: 30, stealthDamage: 999, knock: 0.6, noiseRadius: 1.5, bleed: { dps: 7, time: 3.5 },
    desc: '無音・連投と出血・射程15m・遠距離暗殺可',
  },
  kunai: {
    name: '手製クナイ', label: 'クナイ', dockLabel: 'クナイ', stockKey: 'kunais',
    cost: { scrap: 1, cloth: 1 }, yield: 3, range: 24, speed: 44, cooldown: 0.58, hitRadius: 0.85,
    baseDamage: 58, stealthDamage: 999, knock: 1.8, noiseRadius: 1.8, bleed: null,
    desc: '無音・高威力と強いよろめき・射程24m・遠距離暗殺可',
  },
});

export function createKnifeState() {
  return { selected: 'knife', cd: 0, flights: [] };
}

export function craftThrowable(stock, id = 'knife') {
  if (!THROWABLE_IDS.includes(id)) return false;
  const def = THROWABLE_DEFS[id], costs = Object.entries(def.cost);
  if (!costs.every(([key, amount]) => (stock[key] ?? 0) >= amount)) return false;
  for (const [key, amount] of costs) stock[key] -= amount;
  stock[def.stockKey] = (stock[def.stockKey] ?? 0) + def.yield;
  return true;
}

export function selectThrowable(state, id) {
  if (!THROWABLE_IDS.includes(id)) return false;
  state.selected = id;
  return true;
}

export function activeThrowableId(state, stock) {
  const stocked = id => (stock[THROWABLE_DEFS[id].stockKey] ?? 0) >= 1;
  return stocked(state.selected) ? state.selected : (THROWABLE_IDS.find(stocked) ?? state.selected);
}

const targetY = (z, fallback, height) => z.y == null ? fallback : z.y + height;

export function findKnifeTarget(origin, dir, zombies, options = {}) {
  const def = THROWABLE_IDS.includes(options.id) ? THROWABLE_DEFS[options.id] : THROWABLE_DEFS.knife;
  const { range = def.range, hitRadius = def.hitRadius, lineClear, targetHeight = 0 } = options;
  const len = Math.hypot(dir.x, dir.z);
  if (!Number.isFinite(len) || len <= 0) return null;
  const fx = dir.x / len, fz = dir.z / len, oy = origin.y ?? 0;
  let target = null, bestDistSq = Infinity;
  for (const z of zombies) {
    if (!z?.alive || z.demo) continue;
    const dx = z.x - origin.x, dz = z.z - origin.z, y = targetY(z, oy, targetHeight);
    const distSq = dx ** 2 + dz ** 2 + (y - oy) ** 2;
    if (distSq > range ** 2 || distSq >= bestDistSq) continue;
    if (dx * fx + dz * fz <= 0 || Math.abs(dx * fz - dz * fx) > hitRadius) continue;
    if (lineClear && !lineClear(origin.x, oy, origin.z, z.x, y, z.z)) continue;
    bestDistSq = distSq;
    target = z;
  }
  return target;
}

function missEndpoint(from, dir, range, lineClear) {
  const pointAt = dist => ({ x: from.x + dir.x * dist, y: from.y, z: from.z + dir.z * dist });
  const end = pointAt(range);
  if (!lineClear || lineClear(from.x, from.y, from.z, end.x, end.y, end.z)) return end;

  // 壁に当たる空振りでは、飛翔演出も遮蔽の手前で止める。
  let near = 0;
  let far = range;
  for (let i = 0; i < 8; i++) {
    const mid = (near + far) * 0.5;
    const p = pointAt(mid);
    if (lineClear(from.x, from.y, from.z, p.x, p.y, p.z)) near = mid;
    else far = mid;
  }
  return pointAt(near);
}

export function throwKnife(state, stock, origin, dir, zombies, options = {}) {
  const id = options.id ?? activeThrowableId(state, stock);
  if (state.cd > 0 || !THROWABLE_IDS.includes(id)) return null;
  const def = THROWABLE_DEFS[id], len = Math.hypot(dir.x, dir.z);
  if ((stock[def.stockKey] ?? 0) < 1 || !Number.isFinite(len) || len <= 0) return null;
  stock[def.stockKey]--;
  state.cd = def.cooldown;

  const from = { x: origin.x, y: origin.y ?? 0, z: origin.z };
  const target = findKnifeTarget(from, dir, zombies, { ...options, id, range: def.range, hitRadius: def.hitRadius });
  const to = target
    ? { x: target.x, y: targetY(target, from.y, options.targetHeight ?? 0), z: target.z }
    : missEndpoint(from, { x: dir.x / len, z: dir.z / len }, def.range, options.lineClear);
  const dist = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const flight = { id, from, to, dist, duration: dist / def.speed, elapsed: 0 };
  state.flights.push(flight);
  const stealthKill = Boolean(target && !target.alerted);
  return {
    ...flight, hit: Boolean(target), target, stealthKill,
    damage: target ? (stealthKill ? def.stealthDamage : def.baseDamage) : 0,
    name: def.name, bleed: def.bleed, knock: def.knock, noiseRadius: def.noiseRadius,
  };
}

export function stepKnives(state, dt) {
  if (dt > 0 && Number.isFinite(dt)) state.cd = Math.max(0, state.cd - dt);
  if (!state.flights.length) return;
  const step = dt > 0 && Number.isFinite(dt) ? dt : 0;
  state.flights = state.flights.filter(flight => {
    flight.elapsed += step;
    return flight.elapsed < flight.duration;
  });
}
