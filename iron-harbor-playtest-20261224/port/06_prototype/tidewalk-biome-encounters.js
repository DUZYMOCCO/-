// Private prototype: seeded biome encounter sampler for the eastern tide walk.
//
// Optional encounters ONLY. This module never edits or replaces the fixed
// entries in 04_encounters/catalog.js (fieldSpawns / CATALOG). It only proposes
// NEW optional spawn records with their own ids, and it is not imported by
// startup.js, the service worker, the preview pages, the tide-walk model or any
// live gameplay path. Nothing here reads a clock, a global RNG, the DOM or a
// save file.
//
// Read (never written) inputs:
//   - existing catalog: 04_encounters/catalog.js (CATALOG species, fieldSpawns)
//   - existing routes : 06_prototype/tidewalk-data.js (entry, return, bypass,
//                       deep spur, deep spot, ferry and quay colliders)
//   - fixed side cache : 06_prototype/tidewalk-port-cache.js (CACHE_ROUTE,
//                       CACHE_SITE)
//   - world collision  : 03_field/world.js (isBlocked, terrainAt, bounds)
//   - sea route stub   : 03_field/sea-routes.js (wreck-sea map status)
//
// Design rules (also covered by tidewalk-biome-encounters.test.mjs):
//   1. Shallows and old-port get explicit weights whose keys are CATALOG ids.
//      Only small/medium species are optional; the large species stay out.
//   2. 瓦礫の海 (wreck-sea) has no map, so it is disabled: no region, no
//      weights and no spawns, even when it is explicitly requested.
//   3. Every cell draws its own species and position from
//      hash(seed, biome, cellX, cellZ). Sampling cells in any order therefore
//      yields the same per-cell result; no shared PRNG stream is consumed.
//   4. A cell is rejected when its candidate touches the scenic main route,
//      a fixed corridor, a fixed encounter site, the deep spot, terrain that
//      is not the biome's terrain, or an obstacle (including the prototype
//      ferry / quay colliders).
//   5. Completeness is reported honestly: if any required exclusion mask is
//      missing, the sampler emits NO spawns, marks every cell 'masks-missing'
//      and reports complete:false. worldComplete is always false in this
//      prototype because wreck-sea has no map yet.
//   6. Sampling produces CANDIDATES only. A candidate is never an active
//      spawn. Adoption is a separate, deterministic step (adoptBiomeCandidates)
//      that enforces a low-density per-region active cap and a footprint gap
//      between active encounters, using a seed-derived priority order so the
//      result does not depend on input/sampling order.

import {CATALOG, fieldSpawns} from '../04_encounters/catalog.js';
import {isBlocked, terrainAt} from '../03_field/world.js';
import {SEA_ROUTES} from '../03_field/sea-routes.js';
import {
  TANK, ENTRY_ROUTE, RETURN_ROUTE, BYPASS_ROUTE, DEEP_SPUR_ROUTE, DEEP_SPOT,
} from './tidewalk-data.js';
import {CACHE_ROUTE, CACHE_SITE} from './tidewalk-port-cache.js';
import {landmarkColliders} from './tidewalk-model.js';

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

export const BIOME_SAMPLER_VERSION = 2;
export const BIOME_ADOPTION_VERSION = 1;
export const DEFAULT_SEED = 'tidewalk-biome-v1';

// One cell is 4m x 4m. Region bounds are multiples of CELL_SIZE so every cell
// lies wholly inside its biome and every candidate position lies in the cell.
export const CELL_SIZE = 4;
const JITTER_PAD = 0.9;

// Route corridor radius: the tank clearance used by the prototype routes plus
// a 1.5m breathing margin, plus the sampled species radius. This is stricter
// than "not literally on the polyline" on purpose.
export const ROUTE_MARGIN = TANK.radius + 1.5;
// Extra gap between a candidate and the prototype ferry / quay colliders.
export const OBSTACLE_MARGIN = 0.8;
// Fixed encounters (fieldSpawns and the cache limpet) keep their own ground:
// no optional spawn within this radius (plus the species radius).
export const FIXED_SITE_RADIUS = 12;

// Biome rectangles inside the existing prototype area (~120m x 90m east of シオ).
// Boundary between shallows and old-port is x = 376: the mirror flat / deep
// spot side stays 'shallows', the quay and derelict ferry side is 'old-port'.
export const BIOME_REGIONS = deepFreeze({
  shallows: {x0: 332, x1: 376, z0: -304, z1: -260},
  'old-port': {x0: 376, x1: 452, z0: -308, z1: -240},
});

// Species weights, all keys taken from the existing CATALOG. Weights express
// the two biomes' character (tidal flat vs. rusting harbor); they do not
// change CATALOG, its stats, names, tips or drop tables.
export const BIOME_WEIGHTS = deepFreeze({
  shallows: {
    limpet: 8, dewdrop: 6, reedbell: 5, sleeper: 5,
    flicker: 4, driftseed: 4, burrower: 3, kitefin: 2, choir: 2,
  },
  'old-port': {
    rustling: 6, skipper: 5, anvil: 5, bobbin: 5,
    budlord: 4, kitefin: 4, sleeper: 3, choir: 2,
  },
});

const OPTIONAL_SIZES = Object.freeze(['small', 'medium']);

// Fail early if weights ever drift away from the existing catalog.
for (const [biome, table] of Object.entries(BIOME_WEIGHTS)) {
  if (!Object.hasOwn(BIOME_REGIONS, biome)) throw new Error(`No biome region: ${biome}`);
  for (const [kind, weight] of Object.entries(table)) {
    if (!Object.hasOwn(CATALOG, kind)) throw new Error(`Unknown catalog kind in ${biome}: ${kind}`);
    if (!Number.isFinite(weight) || weight <= 0) throw new Error(`Bad weight for ${biome}.${kind}`);
    if (!OPTIONAL_SIZES.includes(CATALOG[kind].size)) throw new Error(`Optional spawns exclude ${CATALOG[kind].size}: ${kind}`);
  }
}
if (Object.hasOwn(BIOME_WEIGHTS, 'wreck-sea')) throw new Error('wreck-sea must stay unweighted until a map exists');

// Low-density activation limits. Candidates are sampled across every cell, but
// at most this many optional encounters may be active at once in each region.
export const ACTIVE_CAP_PER_REGION = deepFreeze({shallows: 5, 'old-port': 8});
// Two active optional encounters must keep at least this much clear ground
// between their footprints: center distance >= radiusA + radiusB + gap.
export const ACTIVE_ADOPTION_GAP = 4;

for (const biome of ['shallows', 'old-port']) {
  const cap = ACTIVE_CAP_PER_REGION[biome];
  if (!Number.isInteger(cap) || cap <= 0) throw new Error(`Bad active cap for ${biome}`);
}
if (Object.keys(ACTIVE_CAP_PER_REGION).sort().join(',') !== 'old-port,shallows')
  throw new Error('Active caps must cover exactly shallows and old-port');
if (!Number.isFinite(ACTIVE_ADOPTION_GAP) || ACTIVE_ADOPTION_GAP < 0)
  throw new Error('Bad active adoption gap');

const WRECK_SEA = SEA_ROUTES['wreck-sea'];
const WRECK_SEA_STATUS = WRECK_SEA?.futureScale?.status ?? 'unknown';
// No region data exists for 瓦礫の海 yet. Even if someone adds weights, the
// biome stays disabled until both a map region and the 'implemented' status
// exist (the route stub currently says 'not-implemented').
const WRECK_SEA_REGION = BIOME_REGIONS['wreck-sea'] ?? null;

// 瓦礫の海 has no terrain, region or obstacles in this build. It stays
// disabled while the sea route stub says 'not-implemented' (no map exists).
export const BIOMES = deepFreeze({
  shallows: {
    id: 'shallows', name: 'シオの浅瀬', enabled: true, mapAvailable: true,
    region: BIOME_REGIONS.shallows, terrains: ['shallow'],
    note: 'シオの浅瀬。進入路のshoreからquayへ抜ける鏡面の干潟。',
  },
  'old-port': {
    id: 'old-port', name: 'ミナト', enabled: true, mapAvailable: true,
    region: BIOME_REGIONS['old-port'], terrains: ['shallow'],
    note: 'ミナト。途切れた桟橋と浮いたままの旅客船のまわり。',
  },
  'wreck-sea': {
    id: 'wreck-sea', name: '瓦礫の海',
    enabled: WRECK_SEA_STATUS === 'implemented' && Boolean(WRECK_SEA_REGION),
    mapAvailable: Boolean(WRECK_SEA_REGION), region: WRECK_SEA_REGION, terrains: [],
    sourceRouteId: 'wreck-sea', sourceStatus: WRECK_SEA_STATUS,
    note: '海路の入口より先（水没市街）。地図が未実装のため無効。',
  },
});

export const BIOME_ORDER = Object.freeze(['shallows', 'old-port', 'wreck-sea']);

// Returned by health checks / HUDs that only need to know what is usable.
export function biomeStatus(id) {
  if (!Object.hasOwn(BIOMES, id)) return null;
  const b = BIOMES[id];
  return {id: b.id, name: b.name, enabled: b.enabled, mapAvailable: b.mapAvailable, region: b.region};
}

// ---------------------------------------------------------------------------
// Route / fixed-site constants read from the existing prototype data.
// ---------------------------------------------------------------------------

// Scenic main route: the route a visitor follows in and back out.
const SCENIC_ROUTES = Object.freeze([ENTRY_ROUTE, RETURN_ROUTE]);
// Fixed corridors: every other frozen prototype route (tank back route, deep
// spur, and the port-cache side path). Optional spawns stay off all of them.
const CORRIDOR_ROUTES = Object.freeze([BYPASS_ROUTE, DEEP_SPUR_ROUTE, CACHE_ROUTE]);

// Fixed encounter sites. fieldSpawns() and CACHE_SITE are only READ, never
// copied into the sampler's output and never edited.
export const FIXED_ENCOUNTER_SITES = deepFreeze([
  ...fieldSpawns().map(s => ({id: s.id, kind: s.kind, x: s.x, z: s.z, r: FIXED_SITE_RADIUS, source: 'fieldSpawns'})),
  {id: CACHE_SITE.id, kind: CACHE_SITE.kind, x: CACHE_SITE.x, z: CACHE_SITE.z, r: FIXED_SITE_RADIUS, source: 'CACHE_SITE'},
  {id: DEEP_SPOT.id, kind: 'deep-spot', x: DEEP_SPOT.x, z: DEEP_SPOT.z, r: DEEP_SPOT.rimRadius, source: 'DEEP_SPOT'},
]);

function segmentDistance(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - a[0]) * dx + (pz - a[1]) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}

// Minimum distance from a point to a route polyline (route.points).
export function distanceToRoute(route, x, z) {
  if (!route || !Array.isArray(route.points) || route.points.length < 2)
    throw new TypeError('route must have at least two points');
  let min = Infinity;
  for (let i = 1; i < route.points.length; i++)
    min = Math.min(min, segmentDistance(x, z, route.points[i - 1], route.points[i]));
  return min;
}

function routeMask(routes) {
  return (x, z, radius = 0) => {
    const clearance = ROUTE_MARGIN + Math.max(0, Number(radius) || 0);
    for (const route of routes) if (distanceToRoute(route, x, z) <= clearance) return true;
    return false;
  };
}

function fixedSiteMask(x, z, radius = 0) {
  const r = Math.max(0, Number(radius) || 0);
  for (const site of FIXED_ENCOUNTER_SITES)
    if (Math.hypot(x - site.x, z - site.z) < site.r + r) return true;
  return false;
}

function obstacleMask(x, z, radius = 0) {
  const r = Math.max(0, Number(radius) || 0);
  if (isBlocked(x, z, r)) return true;
  for (const c of landmarkColliders())
    if (Math.hypot(x - c.x, z - c.z) < c.r + r + OBSTACLE_MARGIN) return true;
  return false;
}

// The four exclusion masks every complete sample must apply. Each is a pure
// predicate: (x, z, speciesRadius) => true when the point is blocked.
export const REQUIRED_MASKS = Object.freeze(['scenic', 'corridors', 'fixed', 'obstacles']);
export const MASK_DESCRIPTIONS = deepFreeze({
  scenic: '観光の本線（進入路・帰路）と戦車クリアランス+余白',
  corridors: '固定の経路（裏側の経路・深みへの導線・流木置き場の脇道）',
  fixed: '既存の固定遭遇（fieldSpawns・流木置き場のフタヤド・深みの縁）',
  obstacles: 'world.isBlocked の障害物と、試作の旅客船・桟橋コライダー',
});

// Full mask set. Overrides must be predicates with the same signature.
// To test/represent missing masks, pass a partial object directly to the
// sampler instead of using this helper.
export function createSpawnMasks(overrides = null) {
  const base = {
    scenic: routeMask(SCENIC_ROUTES),
    corridors: routeMask(CORRIDOR_ROUTES),
    fixed: fixedSiteMask,
    obstacles: obstacleMask,
  };
  if (overrides == null) return Object.freeze(base);
  if (typeof overrides !== 'object') throw new TypeError('overrides must be an object of predicates');
  const out = {};
  for (const key of REQUIRED_MASKS) {
    const fn = Object.hasOwn(overrides, key) ? overrides[key] : base[key];
    if (typeof fn !== 'function') throw new TypeError(`Mask "${key}" must be a function`);
    out[key] = fn;
  }
  return Object.freeze(out);
}

// Which required masks are actually available? Never reports complete for a
// partial mask object.
export function maskCoverage(masks) {
  const present = [], missing = [];
  for (const key of REQUIRED_MASKS)
    (masks && typeof masks === 'object' && typeof masks[key] === 'function' ? present : missing).push(key);
  return Object.freeze({
    complete: missing.length === 0,
    required: REQUIRED_MASKS,
    present: Object.freeze(present),
    missing: Object.freeze(missing),
  });
}

// ---------------------------------------------------------------------------
// Deterministic per-cell hashing (no shared stream, no global random source).
// ---------------------------------------------------------------------------

export function canonicalSeed(seed) {
  if (typeof seed === 'string' && seed.length > 0) return seed;
  if (typeof seed === 'number' && Number.isFinite(seed)) return String(seed);
  throw new TypeError('seed must be a non-empty string or a finite number');
}

function hashText(h, text) {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function finalize(h) {
  h = (h ^ (h >>> 16)) >>> 0;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// Cell key: integer cell coordinates on a grid anchored at world (0, 0).
// cx = floor(x / CELL_SIZE), cz = floor(z / CELL_SIZE).
export function cellOf(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new TypeError('Expected finite x, z');
  return {cx: Math.floor(x / CELL_SIZE), cz: Math.floor(z / CELL_SIZE), key: `${Math.floor(x / CELL_SIZE)}:${Math.floor(z / CELL_SIZE)}`};
}

// Pure function of seed + biome + cell coordinates. Nothing else feeds it.
export function cellHash(seed, biome, cx, cz) {
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) throw new TypeError('Cell coordinates must be integers');
  const text = `${canonicalSeed(seed)}|${biome}|${cx}|${cz}`;
  return finalize(hashText(2166136261, text));
}

// Separate hash stream for adoption priority. Independent of cellHash so a
// species/position draw never doubles as the activation order.
export function adoptionHash(seed, biome, cx, cz) {
  if (typeof biome !== 'string' || !biome) throw new TypeError('biome must be a non-empty string');
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) throw new TypeError('Cell coordinates must be integers');
  return finalize(hashText(2166136261, `adopt|${canonicalSeed(seed)}|${biome}|${cx}|${cz}`));
}

function unit(h, salt) {
  return finalize((h ^ Math.imul(salt >>> 0, 0x9e3779b1)) >>> 0) / 4294967296;
}

const SALT_KIND = 0x51ed270b;
const SALT_X = 0x2c9277b5;
const SALT_Z = 0x6d2b79f5;

// Weighted species draw. Species are visited in sorted id order so the result
// does not depend on the order the weights were written in.
export function pickBiomeKind(biome, hash) {
  const table = BIOME_WEIGHTS[biome];
  if (!table) return null;
  const kinds = Object.keys(table).sort();
  let total = 0;
  for (const kind of kinds) total += table[kind];
  let roll = unit(hash, SALT_KIND) * total;
  for (const kind of kinds) {
    roll -= table[kind];
    if (roll < 0) return kind;
  }
  return kinds[kinds.length - 1];
}

const round3 = n => Math.round(n * 1000) / 1000;

function regionHasCell(region, cx, cz) {
  if (!region) return false;
  const x0 = cx * CELL_SIZE, z0 = cz * CELL_SIZE;
  return x0 >= region.x0 && x0 + CELL_SIZE <= region.x1 && z0 >= region.z0 && z0 + CELL_SIZE <= region.z1;
}

// ---------------------------------------------------------------------------
// Sampling
// ---------------------------------------------------------------------------

// Sample ONE cell. The result depends only on (seed, biome, cx, cz, masks):
// order of calls, previously sampled cells and a global counter never matter.
export function sampleBiomeCell({seed = DEFAULT_SEED, biome, cx, cz, masks = createSpawnMasks()} = {}) {
  const canonical = canonicalSeed(seed);
  const coverage = maskCoverage(masks);
  const result = {
    version: BIOME_SAMPLER_VERSION,
    seed: canonical,
    biome,
    cell: {cx, cz, key: `${cx}:${cz}`},
    masksComplete: coverage.complete,
    missingMasks: coverage.missing,
  };
  if (typeof biome !== 'string' || !biome) throw new TypeError('biome must be a non-empty string');
  if (!Number.isInteger(cx) || !Number.isInteger(cz)) throw new TypeError('Cell coordinates must be integers');

  if (!Object.hasOwn(BIOMES, biome)) {
    return {...result, status: 'unknown-biome', enabled: false, spawn: null, candidate: null, blockedBy: []};
  }
  const def = BIOMES[biome];
  result.cellRect = {
    x0: cx * CELL_SIZE, x1: (cx + 1) * CELL_SIZE,
    z0: cz * CELL_SIZE, z1: (cz + 1) * CELL_SIZE,
  };

  // 瓦礫の海: no map yet, so no region, no weights, no spawns.
  if (!def.enabled) {
    return {...result, status: 'biome-disabled', enabled: false, spawn: null, candidate: null, blockedBy: [],
      reason: '地図が未実装のため無効（瓦礫の海）'};
  }
  if (!regionHasCell(def.region, cx, cz)) {
    return {...result, status: 'outside-region', enabled: true, spawn: null, candidate: null, blockedBy: []};
  }
  // Missing exclusion data => do not guess. No spawn, and the caller is told
  // the sample (and any map built from it) is NOT complete.
  if (!coverage.complete) {
    return {...result, status: 'masks-missing', enabled: true, spawn: null, candidate: null, blockedBy: [],
      reason: '除外マスクが欠けているため安全判定不能。スポーンを出さない。'};
  }

  const table = BIOME_WEIGHTS[biome];
  if (!table || !Object.keys(table).length) {
    return {...result, status: 'no-weights', enabled: true, spawn: null, candidate: null, blockedBy: []};
  }

  const hash = cellHash(canonical, biome, cx, cz);
  const kind = pickBiomeKind(biome, hash);
  const species = CATALOG[kind];
  const x = round3(cx * CELL_SIZE + CELL_SIZE / 2 + (unit(hash, SALT_X) * 2 - 1) * JITTER_PAD);
  const z = round3(cz * CELL_SIZE + CELL_SIZE / 2 + (unit(hash, SALT_Z) * 2 - 1) * JITTER_PAD);
  const candidate = {kind, name: species.name, size: species.size, radius: species.radius, x, z};

  const blockedBy = [];
  if (!def.terrains.includes(terrainAt(x, z).type)) blockedBy.push('terrain');
  for (const key of REQUIRED_MASKS) if (masks[key](x, z, species.radius) === true) blockedBy.push(key);

  if (blockedBy.length) {
    return {...result, status: 'blocked', enabled: true, spawn: null, candidate, blockedBy};
  }

  const spawn = {
    id: `optional:${biome}:${cx}:${cz}`,
    kind,
    name: species.name,
    size: species.size,
    radius: species.radius,
    x, z,
    weight: table[kind],
    biome,
    cell: `${cx}:${cz}`,
    optional: true,
    fixed: false,
    candidate: true,
    active: false,
    adopted: false,
    status: 'candidate',
    source: 'tidewalk-biome-encounters',
  };
  return {...result, status: 'candidate', enabled: true, spawn: null, candidate: spawn, blockedBy: []};
}

// Sample one cell containing the given world position. Returns the same shape
// as sampleBiomeCell; biome membership is decided by the caller.
export function sampleBiomeAt({x, z, ...rest} = {}) {
  const {cx, cz} = cellOf(x, z);
  return sampleBiomeCell({...rest, cx, cz});
}

// ---------------------------------------------------------------------------
// Adoption: candidates -> active optional encounters
// ---------------------------------------------------------------------------

const BIOME_RANK = new Map(BIOME_ORDER.map((id, i) => [id, i]));
const biomeRank = id => BIOME_RANK.has(id) ? BIOME_RANK.get(id) : BIOME_ORDER.length;
const cmpText = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function normalizeActiveCaps(overrides = null) {
  if (overrides != null && (typeof overrides !== 'object' || Array.isArray(overrides)))
    throw new TypeError('caps must be an object of per-region limits');
  const out = {};
  const keys = overrides == null ? Object.keys(ACTIVE_CAP_PER_REGION) : Object.keys(overrides);
  for (const key of keys) {
    if (!Object.hasOwn(ACTIVE_CAP_PER_REGION, key)) throw new TypeError(`Unknown cap region: ${key}`);
  }
  for (const key of Object.keys(ACTIVE_CAP_PER_REGION)) {
    const cap = overrides == null || !Object.hasOwn(overrides, key) ? ACTIVE_CAP_PER_REGION[key] : overrides[key];
    if (!Number.isInteger(cap) || cap < 0) throw new TypeError(`Bad active cap for ${key}`);
    out[key] = cap;
  }
  return out;
}

// Adopt a subset of candidate records as active optional encounters.
//
// Deterministic and order independent:
//   1. Every candidate gets priority = adoptionHash(seed, biome, cell).
//   2. Candidates are visited in ascending priority (ties: biome order, cz, cx,
//      id), so the input array order never matters.
//   3. A candidate is active only while its region is below its active cap and
//      its center is at least radiusA + radiusB + ACTIVE_ADOPTION_GAP away from
//      every already active optional encounter.
//   4. Active records are returned in canonical map order (biome, cz, cx).
//
// This step only filters candidates. It never creates a new position, edits a
// candidate's species, or bypasses the safety masks already applied upstream.
export function adoptBiomeCandidates({seed = DEFAULT_SEED, candidates, caps = null} = {}) {
  const canonical = canonicalSeed(seed);
  if (!Array.isArray(candidates)) throw new TypeError('candidates must be an array');
  const capTable = normalizeActiveCaps(caps);

  const entries = candidates.map((candidate, index) => {
    if (!candidate || typeof candidate !== 'object')
      throw new TypeError(`candidate[${index}] must be an object`);
    const {id, biome, x, z, radius} = candidate;
    if (typeof id !== 'string' || !id) throw new TypeError(`candidate[${index}] needs a non-empty id`);
    if (typeof biome !== 'string' || !biome) throw new TypeError(`candidate[${index}] needs a biome`);
    if (!Object.hasOwn(capTable, biome)) throw new TypeError(`candidate[${index}] has unknown region: ${biome}`);
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new TypeError(`candidate[${index}] needs finite x, z`);
    if (!Number.isFinite(radius) || radius < 0) throw new TypeError(`candidate[${index}] needs a finite radius >= 0`);
    const {cx, cz} = cellOf(x, z);
    return {candidate, biome, cx, cz, priority: adoptionHash(canonical, biome, cx, cz)};
  });

  entries.sort((a, b) =>
    a.priority - b.priority ||
    biomeRank(a.biome) - biomeRank(b.biome) ||
    a.cz - b.cz ||
    a.cx - b.cx ||
    cmpText(a.candidate.id, b.candidate.id));

  const accepted = [];
  const decisions = [];
  const activeByBiome = {shallows: 0, 'old-port': 0};

  for (const entry of entries) {
    const {candidate, biome, cx, cz, priority} = entry;
    const base = {id: candidate.id, biome, cell: `${cx}:${cz}`, priority};

    if (activeByBiome[biome] >= capTable[biome]) {
      decisions.push({...base, adopted: false, reason: 'region-cap'});
      continue;
    }

    const conflicts = [];
    for (const active of accepted) {
      const other = active.candidate;
      const required = other.radius + candidate.radius + ACTIVE_ADOPTION_GAP;
      const distance = Math.hypot(candidate.x - other.x, candidate.z - other.z);
      // Tiny epsilon only protects exact boundary points from float noise.
      if (distance + 1e-9 < required) conflicts.push({id: other.id, distance: round3(distance), required});
    }
    if (conflicts.length) {
      decisions.push({...base, adopted: false, reason: 'spacing', conflictsWith: conflicts.map(c => c.id)});
      continue;
    }

    const record = {
      ...candidate,
      candidate: true,
      adopted: true,
      active: true,
      status: 'active',
      adoptionPriority: priority,
    };
    accepted.push({...entry, record});
    activeByBiome[biome]++;
    decisions.push({...base, adopted: true, reason: 'adopted'});
  }

  const adopted = accepted
    .map(entry => entry.record)
    .sort((a, b) => {
      const ca = cellOf(a.x, a.z), cb = cellOf(b.x, b.z);
      return biomeRank(a.biome) - biomeRank(b.biome) ||
        ca.cz - cb.cz || ca.cx - cb.cx || cmpText(a.id, b.id);
    });

  return deepFreeze({
    version: BIOME_ADOPTION_VERSION,
    seed: canonical,
    caps: capTable,
    footprintGap: ACTIVE_ADOPTION_GAP,
    order: 'ascending adoptionHash priority; ties biome, cz, cx, id',
    spacingRule: 'center distance >= radiusA + radiusB + footprintGap',
    candidateCount: entries.length,
    adoptedCount: adopted.length,
    adopted,
    decisions,
  });
}

const canonicalBiomeList = biomes => {
  if (biomes == null) return [...BIOME_ORDER];
  if (!Array.isArray(biomes) || biomes.some(id => typeof id !== 'string' || !id))
    throw new TypeError('biomes must be an array of biome ids');
  const unique = [...new Set(biomes)];
  const rank = id => {
    const i = BIOME_ORDER.indexOf(id);
    return i === -1 ? BIOME_ORDER.length : i;
  };
  return unique.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
};

// Sample every cell of the requested biomes (default: all defined biomes,
// including the disabled wreck-sea so its absence is explicit).
// Output order is canonical (biome order, then cz, then cx) and independent of
// the order the cells were produced in.
export function sampleBiomeMap({seed = DEFAULT_SEED, biomes, masks = createSpawnMasks()} = {}) {
  const canonical = canonicalSeed(seed);
  const coverage = maskCoverage(masks);
  const requested = canonicalBiomeList(biomes);
  const cells = [], candidates = [], summary = {}, disabledBiomes = [], missingMaps = [];

  for (const id of requested) {
    const def = Object.hasOwn(BIOMES, id) ? BIOMES[id] : null;
    if (!def) {
      summary[id] = {id, status: 'unknown-biome', enabled: false, cells: 0, spawns: 0, blocked: 0};
      missingMaps.push(id);
      continue;
    }
    if (!def.enabled || !def.region) {
      summary[id] = {id, name: def.name, status: 'biome-disabled', enabled: false, cells: 0, spawns: 0,
        blocked: 0, reason: '地図が未実装のため無効（瓦礫の海）', sourceStatus: def.sourceStatus};
      disabledBiomes.push(id);
      missingMaps.push(id);
      continue;
    }
    if (!coverage.complete) {
      summary[id] = {id, name: def.name, status: 'masks-missing', enabled: true, cells: 0, spawns: 0,
        blocked: 0, reason: '除外マスクが欠けているためスポーンを出さない'};
      missingMaps.push(id);
      continue;
    }
    const r = def.region;
    let cellCount = 0, candidateCount = 0, blockedCount = 0;
    for (let cz = Math.floor(r.z0 / CELL_SIZE); cz < Math.floor(r.z1 / CELL_SIZE); cz++) {
      for (let cx = Math.floor(r.x0 / CELL_SIZE); cx < Math.floor(r.x1 / CELL_SIZE); cx++) {
        const cell = sampleBiomeCell({seed: canonical, biome: id, cx, cz, masks});
        cells.push(cell);
        cellCount++;
        if (cell.status === 'candidate') { candidates.push(cell.candidate); candidateCount++; }
        else if (cell.status === 'blocked') blockedCount++;
      }
    }
    summary[id] = {id, name: def.name, status: 'sampled', enabled: true, cells: cellCount,
      candidates: candidateCount, adopted: 0, spawns: 0, blocked: blockedCount,
      activeCap: ACTIVE_CAP_PER_REGION[id], region: {...r}};
  }

  // Sampling and adoption are separate layers. `candidates` holds every
  // mask-cleared proposal; `adopted` / `spawns` holds only the active subset.
  const adoption = adoptBiomeCandidates({seed: canonical, candidates});
  const adopted = adoption.adopted;
  const adoptedByBiome = {shallows: 0, 'old-port': 0};
  for (const record of adopted) {
    adoptedByBiome[record.biome]++;
    if (summary[record.biome]?.status === 'sampled') summary[record.biome].adopted++;
  }
  for (const id of Object.keys(summary)) {
    if (summary[id].status !== 'sampled') continue;
    const n = adoptedByBiome[id] ?? summary[id].adopted;
    summary[id].spawns = n; // actual active optional spawns only
    summary[id].active = n;
    summary[id].candidateCount = summary[id].candidates;
  }

  const sampledAll = requested.every(id => summary[id]?.status === 'sampled');
  // An empty request is never a complete map either.
  const complete = coverage.complete && requested.length > 0 && sampledAll;
  return {
    version: BIOME_SAMPLER_VERSION,
    seed: canonical,
    cellSize: CELL_SIZE,
    requestedBiomes: Object.freeze(requested),
    maskCoverage: coverage,
    missingMasks: coverage.missing,
    disabledBiomes: Object.freeze(disabledBiomes),
    missingMaps: Object.freeze(missingMaps),
    // complete means: every requested biome had a map AND all four exclusion
    // masks were present. It does NOT mean the world map is complete.
    complete,
    completeScope: 'requested-biomes + applied-masks only',
    // Always false in this prototype: 瓦礫の海 has no map.
    worldComplete: false,
    summary,
    adoption,
    counts: {
      cells: cells.length,
      candidates: candidates.length,
      adopted: adopted.length,
      active: adopted.length,
      spawns: adopted.length, // actual active optional spawns
    },
    cells,
    candidates,
    adopted,
    activeSpawns: adopted,
    spawns: adopted, // candidates are never spawns until adopted
  };
}
