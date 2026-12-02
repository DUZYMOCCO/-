// Open-world spacing in metres: no renderer, navigation or live state dependencies.
export const WORLD_SCALE = Object.freeze({
  half: 105,
  spawn: Object.freeze({
    minDist: 28, maxDist: 82, despawnDist: 115,
    initialCount: 3, targetAlive: 4, defenseTargetAlive: 5,
    worldAnchorCount: 14, anchorSpacing: 24,
    respawnInterval: 6.3, defenseRespawnInterval: 3.5,
  }),
  landmarks: Object.freeze({
    fromStart: 32, housesSpacing: 42, sitesSpacing: 55, crossSpacing: 24, edgeMargin: 10,
    houseCount: 5, siteCount: 3, encounterCount: 1,
  }),
});

const SITE_DEFS = [
  { id: 'north', name: '北通りの倉庫', x: -0.17, z: -0.76 },
  { id: 'west', name: '西の資材置場', x: -0.69, z: 0.24 },
  { id: 'east', name: '東の配送所', x: 0.72, z: 0.62 },
];
const { landmarks } = WORLD_SCALE;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const point = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const originOf = (p) => point(p) ? { x: p.x, z: p.z } : { x: 0, z: 0 };

function roll(rng) {
  const value = rng();
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5;
}

// One jittered candidate per cell gives even coverage without pathological RNG retries.
// A failed navigation check never falls back to an unchecked location.
function candidates(origin, half, rng, options, fromStart = landmarks.fromStart) {
  const edge = half - landmarks.edgeMargin;
  if (!Number.isFinite(edge) || edge <= 0) return [];
  const avoid = Array.isArray(options?.avoid) ? options.avoid.filter(point) : [];
  const isOpen = typeof options?.isOpen === 'function' ? options.isOpen : () => true;
  const n = 15;
  const cell = 2 * edge / n;
  const points = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const p = { x: -edge + cell * (i + 0.15 + 0.70 * roll(rng)), z: -edge + cell * (j + 0.15 + 0.70 * roll(rng)) };
    if (distance(p, origin) >= fromStart && avoid.every((o) => distance(p, o) >= landmarks.crossSpacing) && isOpen(p)) {
      points.push(p);
    }
  }
  return points;
}

function nearest(point, others) {
  return others.reduce((best, p) => Math.min(best, distance(point, p)), Infinity);
}

function bestPoint(points, placed, minSpacing, score) {
  let best = null;
  let top = -Infinity;
  for (const p of points) {
    const spacing = nearest(p, placed);
    if (spacing < minSpacing) continue;
    const weight = score(p, spacing);
    if (weight > top) { best = p; top = weight; }
  }
  return best;
}

/** Home is first, followed by up to three supply sites. `options.isOpen(p)` can enforce host map clearance. */
export function planWideSites(start, half = WORLD_SCALE.half, rng = Math.random, options = {}) {
  const origin = originOf(start);
  const points = candidates(origin, half, rng, options);
  const sites = [];
  for (const def of SITE_DEFS) {
    const aim = { x: def.x * half, z: def.z * half };
    const p = bestPoint(points, sites, landmarks.sitesSpacing, (p) => -distance(p, aim));
    if (p) sites.push({ id: def.id, name: def.name, ...p });
  }
  return [{ id: 'home', name: '無線拠点', ...origin }, ...sites];
}

/** Returns house placement records only. `yaw` points the +Z entrance towards the base. */
export function planWideHouses(start, half = WORLD_SCALE.half, rng = Math.random, options = {}) {
  const origin = originOf(start);
  const points = candidates(origin, half, rng, options);
  const houses = [];
  const kinds = ['ordinary', 'friendly', 'trader', 'bandit', roll(rng) < 0.5 ? 'trader' : 'bandit'];
  for (const [i, kind] of kinds.entries()) {
    // First shelter is a reachable first trip, remaining homes occupy distinct districts.
    const p = bestPoint(points, houses, landmarks.housesSpacing, (p, spacing) => i === 0
      ? -Math.abs(distance(p, origin) - Math.max(40, half * 0.47))
      : Math.min(spacing, 90) - 0.18 * Math.abs(distance(p, origin) - half * 0.83));
    if (!p) break;
    houses.push({ id: `hs${i + 1}`, kind, ...p, yaw: Math.atan2(origin.x - p.x, origin.z - p.z) });
  }
  return houses;
}

/** One encounter anchor (or none); pass current player position as start for a replacement event. */
export function planWideEncounters(start, half = WORLD_SCALE.half, rng = Math.random, options = {}) {
  const origin = originOf(start);
  const points = candidates(origin, half, rng, options);
  const idealDistance = Math.max(landmarks.fromStart + 6, half * (0.48 + 0.23 * roll(rng)));
  const p = bestPoint(points, [], 0, (p) => -Math.abs(distance(p, origin) - idealDistance));
  return p ? [{ id: 'encounter1', ...p }] : [];
}

/** Coarse enemy reservations, not active agents. The host activates a subset near the player. */
export function planWideEnemyAnchors(start, half = WORLD_SCALE.half, rng = Math.random, options = {}) {
  const { spawn } = WORLD_SCALE;
  const origin = originOf(start);
  const points = candidates(origin, half, rng, options, spawn.minDist);
  const anchors = [];
  for (let i = 0; i < spawn.worldAnchorCount; i++) {
    const p = bestPoint(points, anchors, spawn.anchorSpacing, (p, spacing) => i === 0
      ? -Math.abs(distance(p, origin) - (spawn.minDist + spawn.maxDist) / 2)
      : spacing);
    if (!p) break;
    anchors.push({ id: `enemy${i + 1}`, ...p });
  }
  return anchors;
}

/** Small deterministic PRNG for map-level layouts (same map → same landmarks). */
export function mulberry32(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Supply sites for the wide map. Deterministic for a given half so restarts agree. */
export function planMapSites(map) {
  const start = map?.playerStart ?? { x: 0, z: 0 };
  const half = map?.half ?? 44;
  return planWideSites(start, half, mulberry32((Math.round(half) * 2654435761) >>> 0));
}
