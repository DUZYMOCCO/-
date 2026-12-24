// Private prototype: "superior individual mixed into a normal herd" settings
// and lottery contract for the eastern tide walk.
//
// This module only proposes optional placement + identification records. It
// never edits the existing fixed encounters (04_encounters/catalog.js
// fieldSpawns/CATALOG), the tide-walk data, the quiet main path or any live
// gameplay path. Nothing here is imported by startup.js, sw-assets.js, the
// preview pages, the tide-walk model or the biome sampler's adoption layer.
//
// Read (never written) inputs:
//   - existing catalog : 04_encounters/catalog.js (CATALOG, fieldSpawns)
//   - biome sampler    : 06_prototype/tidewalk-biome-encounters.js
//                        (sampleBiomeMap, createSpawnMasks, maskCoverage,
//                         REQUIRED_MASKS, FIXED_ENCOUNTER_SITES, ROUTE_MARGIN,
//                         distanceToRoute, canonicalSeed)
//   - prototype routes : 06_prototype/tidewalk-data.js (ENTRY_ROUTE, RETURN_ROUTE)
//   - terrain check    : 03_field/world.js (terrainAt)
//
// Contract (covered by tidewalk-superior-herd.test.mjs):
//   1. Normal herds are built from the EXISTING sampler's active optional
//      encounters only. Their records are read, never rewritten or replaced.
//   2. The superior lottery is a pure function of (seed, herd id) with its own
//      hash stream. Per herd: at most MAX_SUPERIOR_PER_HERD (1) superior is
//      mixed in, and only when the herd roll is below SUPERIOR_HERD_CHANCE
//      ("ときどき"). Per mapped region: at most the configured cap (default 1)
//      is active.
//   3. A superior is an individual of an EXISTING catalog model, identified by
//      a `rank: 'superior'` tag. No new design, stats, behavior, combat
//      mechanic or art is created; only placement (x, z, radius) and
//      identification (kind/name/size/motif/rank) are emitted.
//   4. A model id that is NOT registered in CATALOG is kept as a candidate
//      record only: no coordinates, no name, no radius, no placeholder spawn
//      (`placeholder: false`, `x/z/name/radius: null`, `adopted: false`).
//   5. A chosen placement is accepted only if it stays inside its biome region
//      on the biome terrain, clears the quiet main path (ENTRY_ROUTE /
//      RETURN_ROUTE), every fixed encounter site, every existing sampler
//      exclusion mask, and keeps the footprint gap from every normal spawn and
//      every already accepted superior. Otherwise it is reported as blocked
//      with no spawn and no placeholder.
//   6. Existing fixed encounters and the quiet main path are never emitted as
//      optional records; the module only reads them as exclusion data.

import {CATALOG, fieldSpawns} from '../04_encounters/catalog.js';
import {terrainAt} from '../03_field/world.js';
import {
  BIOMES, FIXED_ENCOUNTER_SITES, REQUIRED_MASKS, ROUTE_MARGIN,
  canonicalSeed, createSpawnMasks, distanceToRoute, maskCoverage,
  sampleBiomeMap,
} from './tidewalk-biome-encounters.js';
import {ENTRY_ROUTE, RETURN_ROUTE} from './tidewalk-data.js';

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

export const SUPERIOR_HERD_VERSION = 1;
export const DEFAULT_SUPERIOR_SEED = 'tidewalk-biome-v2';
export const MAPPED_BIOMES = Object.freeze(['shallows', 'old-port']);

// Settings. Chance is per herd and deliberately low ("ときどき").
export const SUPERIOR_HERD_CHANCE = 1 / 8;
export const MAX_SUPERIOR_PER_HERD = 1;
export const SUPERIOR_REGION_CAPS = deepFreeze({shallows: 1, 'old-port': 1});
export const SUPERIOR_MIN_GAP = 2;
export const HERD_CLUSTER_RADIUS = 12;

// Superior models are existing medium catalog species. Large species
// (cloudray / tideback) stay out so the fixed "giant" encounter is untouched
// and no large footprint is squeezed into a herd. No new model is invented.
export const SUPERIOR_MODEL_IDS = Object.freeze([
  'anvil', 'choir', 'broadback', 'budlord', 'bobbin',
]);

// The quiet main path routes. Positions within ROUTE_MARGIN + radius of these
// are always rejected, independently of caller-supplied mask overrides.
export const QUIET_MAIN_PATH_ROUTES = deepFreeze([ENTRY_ROUTE, RETURN_ROUTE]);

// Fail early if the default roster drifts away from the existing catalog or
// if a large fixed model sneaks in.
for (const kind of SUPERIOR_MODEL_IDS) {
  if (!Object.hasOwn(CATALOG, kind)) throw new Error(`Unknown superior catalog model: ${kind}`);
  if (CATALOG[kind].size === 'large') throw new Error(`Large fixed model must stay out: ${kind}`);
}
if (!Number.isFinite(SUPERIOR_HERD_CHANCE) || SUPERIOR_HERD_CHANCE <= 0 || SUPERIOR_HERD_CHANCE > 1)
  throw new Error('Bad superior herd chance');
if (MAX_SUPERIOR_PER_HERD !== 1) throw new Error('Superior cap per herd must stay at most 1');
if (!Number.isFinite(SUPERIOR_MIN_GAP) || SUPERIOR_MIN_GAP < 0) throw new Error('Bad superior gap');
if (!Number.isFinite(HERD_CLUSTER_RADIUS) || HERD_CLUSTER_RADIUS <= 0) throw new Error('Bad herd cluster radius');
for (const biome of MAPPED_BIOMES) {
  if (!Number.isInteger(SUPERIOR_REGION_CAPS[biome]) || SUPERIOR_REGION_CAPS[biome] < 0)
    throw new Error(`Bad superior region cap: ${biome}`);
}
if (Object.keys(SUPERIOR_REGION_CAPS).sort().join(',') !== [...MAPPED_BIOMES].sort().join(','))
  throw new Error('Superior caps must cover exactly shallows and old-port');

export const SUPERIOR_HERD_SETTINGS = deepFreeze({
  chance: SUPERIOR_HERD_CHANCE,
  maxPerHerd: MAX_SUPERIOR_PER_HERD,
  regionCaps: SUPERIOR_REGION_CAPS,
  gap: SUPERIOR_MIN_GAP,
  clusterRadius: HERD_CLUSTER_RADIUS,
  models: SUPERIOR_MODEL_IDS,
  quietMainPath: QUIET_MAIN_PATH_ROUTES.map(route => route.id),
  fixedEncounterCount: FIXED_ENCOUNTER_SITES.length,
  note: '上位個体は既存カタログの中型モデルの識別タグのみ。新デザイン・戦闘機構・新規美術は追加しない。未登録モデルは候補用に留める。',
});

// ---------------------------------------------------------------------------
// Pure hash helpers (separate streams from the biome sampler).
// ---------------------------------------------------------------------------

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

function unit(hash, salt) {
  return finalize((hash ^ Math.imul(salt >>> 0, 0x9e3779b1)) >>> 0) / 4294967296;
}

const SALT_ROLL = 0x1b873593;
const SALT_MODEL = 0xcc9e2d51;
const SALT_DIR = 0x85ebca6b;

// Pure function of (seed, herd id). Herd id includes biome + anchor cell.
export function herdLotteryHash(seed, herdId) {
  if (typeof herdId !== 'string' || !herdId) throw new TypeError('herdId must be a non-empty string');
  return finalize(hashText(2166136261, `herd-lottery|${canonicalSeed(seed)}|${herdId}`));
}

// Roll in [0, 1). A herd is selected when roll < chance.
export function herdLotteryRoll(seed, herdId) {
  return unit(herdLotteryHash(seed, herdId), SALT_ROLL);
}

const cmpText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const round3 = n => Math.round(n * 1000) / 1000;
const BIOME_RANK = new Map(MAPPED_BIOMES.map((id, i) => [id, i]));
const biomeRank = id => BIOME_RANK.has(id) ? BIOME_RANK.get(id) : MAPPED_BIOMES.length;

function normalizeModels(models) {
  if (!Array.isArray(models) || models.length === 0)
    throw new TypeError('models must be a non-empty array of model ids');
  for (const id of models) {
    if (typeof id !== 'string' || !id) throw new TypeError('model ids must be non-empty strings');
  }
  return [...new Set(models)].sort(cmpText);
}

function normalizeCaps(caps) {
  if (caps != null && (typeof caps !== 'object' || Array.isArray(caps)))
    throw new TypeError('caps must be an object of per-region limits');
  if (caps != null) {
    for (const key of Object.keys(caps)) {
      if (!Object.hasOwn(SUPERIOR_REGION_CAPS, key)) throw new TypeError(`Unknown superior cap region: ${key}`);
    }
  }
  const out = {};
  for (const biome of MAPPED_BIOMES) {
    const value = caps != null && Object.hasOwn(caps, biome) ? caps[biome] : SUPERIOR_REGION_CAPS[biome];
    if (!Number.isInteger(value) || value < 0) throw new TypeError(`Bad superior cap for ${biome}`);
    out[biome] = value;
  }
  return out;
}

function normalizePositiveFinite(value, name, {allowZero = false} = {}) {
  if (!Number.isFinite(value) || (allowZero ? value < 0 : value <= 0))
    throw new TypeError(`${name} must be a ${allowZero ? 'non-negative' : 'positive'} finite number`);
  return value;
}

// ---------------------------------------------------------------------------
// Herd grouping from the existing active optional encounters.
// ---------------------------------------------------------------------------

// Single-linkage clusters of same-biome active encounters within clusterRadius.
// Output order is canonical (biome order, anchor cell, anchor id), and never
// depends on input array order.
export function buildNormalHerds(activeSpawns, {clusterRadius = HERD_CLUSTER_RADIUS} = {}) {
  normalizePositiveFinite(clusterRadius, 'clusterRadius');
  if (!Array.isArray(activeSpawns)) throw new TypeError('activeSpawns must be an array');
  const herds = [];

  for (const biome of MAPPED_BIOMES) {
    const list = activeSpawns
      .filter(spawn => spawn && spawn.biome === biome)
      .map((spawn, index) => {
        if (typeof spawn.id !== 'string' || !spawn.id) throw new TypeError('normal spawn needs an id');
        if (!Number.isFinite(spawn.x) || !Number.isFinite(spawn.z))
          throw new TypeError(`normal spawn ${spawn.id} needs finite x, z`);
        if (!Number.isFinite(spawn.radius) || spawn.radius < 0)
          throw new TypeError(`normal spawn ${spawn.id} needs a finite radius >= 0`);
        return {spawn, index};
      })
      .sort((a, b) => a.spawn.z - b.spawn.z || a.spawn.x - b.spawn.x || cmpText(a.spawn.id, b.spawn.id));
    const n = list.length;
    if (!n) continue;

    const parent = Array.from({length: n}, (_, i) => i);
    const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    const union = (a, b) => {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
    };
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = Math.hypot(list[i].spawn.x - list[j].spawn.x, list[i].spawn.z - list[j].spawn.z);
        if (d <= clusterRadius + 1e-9) union(i, j);
      }
    }

    const groups = new Map();
    for (let i = 0; i < n; i++) {
      const root = find(i);
      if (!groups.has(root)) groups.set(root, []);
      groups.get(root).push(list[i].spawn);
    }
    const components = [...groups.values()].map(members => {
      const anchor = [...members].sort((a, b) =>
        a.z - b.z || a.x - b.x || cmpText(a.id, b.id))[0];
      const x = round3(members.reduce((sum, m) => sum + m.x, 0) / members.length);
      const z = round3(members.reduce((sum, m) => sum + m.z, 0) / members.length);
      const maxMemberRadius = Math.max(...members.map(m => m.radius));
      return {
        id: `herd:${biome}:${anchor.cell ?? `${Math.floor(anchor.x / 4)}:${Math.floor(anchor.z / 4)}`}:${anchor.id}`, // 4m grid
        biome,
        anchorId: anchor.id,
        x, z,
        maxMemberRadius,
        members: members
          .map(m => ({id: m.id, kind: m.kind, x: m.x, z: m.z, radius: m.radius}))
          .sort((a, b) => a.z - b.z || a.x - b.x || cmpText(a.id, b.id)),
      };
    });
    components.sort((a, b) => a.z - b.z || a.x - b.x || cmpText(a.id, b.id));
    for (const component of components) herds.push(component);
  }
  return deepFreeze(herds);
}

// Deterministic model draw from the configured roster. Unregistered ids are
// still returned here; the planner decides to keep them candidate-only.
export function pickSuperiorModel(models, hash) {
  const list = normalizeModels(models);
  const roll = unit(hash, SALT_MODEL) * list.length;
  const index = Math.min(list.length - 1, Math.floor(roll));
  return list[index];
}

// ---------------------------------------------------------------------------
// Placement checks (all read-only against existing data).
// ---------------------------------------------------------------------------

function onQuietMainPath(x, z, radius) {
  for (const route of QUIET_MAIN_PATH_ROUTES) {
    if (distanceToRoute(route, x, z) <= ROUTE_MARGIN + radius) return true;
  }
  return false;
}

function inFixedSiteRing(x, z, radius) {
  for (const site of FIXED_ENCOUNTER_SITES) {
    if (Math.hypot(x - site.x, z - site.z) < site.r + radius) return true;
  }
  return false;
}

function checkPosition({x, z, radius, biome, masks, normalSpawns, acceptedSuperiors, gap}) {
  const blockedBy = [];
  const def = BIOMES[biome];
  const region = def.region;
  if (x - radius < region.x0 || x + radius > region.x1 || z - radius < region.z0 || z + radius > region.z1)
    blockedBy.push('region');
  if (!def.terrains.includes(terrainAt(x, z).type)) blockedBy.push('terrain');
  if (onQuietMainPath(x, z, radius)) blockedBy.push('quiet-main-path');
  if (inFixedSiteRing(x, z, radius)) blockedBy.push('fixed');
  for (const key of ['scenic', 'corridors', 'fixed', 'obstacles']) {
    if (masks[key](x, z, radius) === true && !blockedBy.includes(key)) blockedBy.push(key);
  }
  for (const other of normalSpawns) {
    const d = Math.hypot(x - other.x, z - other.z);
    if (d + 1e-9 < radius + other.radius + gap) {
      blockedBy.push('normal-spacing');
      break;
    }
  }
  for (const other of acceptedSuperiors) {
    const d = Math.hypot(x - other.x, z - other.z);
    if (d + 1e-9 < radius + other.radius + gap) {
      blockedBy.push('superior-spacing');
      break;
    }
  }
  return [...new Set(blockedBy)];
}

function candidatePositions(herd, modelRadius, gap, hash) {
  const rotation = Math.floor(unit(hash, SALT_DIR) * 16);
  const baseDistance = herd.maxMemberRadius + modelRadius + gap;
  const points = [];
  for (let ring = 0; ring < 3; ring++) {
    const distance = baseDistance + ring * 2;
    for (let j = 0; j < 16; j++) {
      const direction = (rotation + j) % 16;
      const angle = (Math.PI * 2 * direction) / 16;
      points.push({
        x: round3(herd.x + Math.cos(angle) * distance),
        z: round3(herd.z + Math.sin(angle) * distance),
        ring, direction,
      });
    }
  }
  return points;
}

// ---------------------------------------------------------------------------
// Main planning entry point.
// ---------------------------------------------------------------------------

export function planSuperiorHerds({
  seed = DEFAULT_SUPERIOR_SEED,
  chance = SUPERIOR_HERD_CHANCE,
  caps = null,
  models = SUPERIOR_MODEL_IDS,
  maxPerHerd = MAX_SUPERIOR_PER_HERD,
  gap = SUPERIOR_MIN_GAP,
  clusterRadius = HERD_CLUSTER_RADIUS,
  masks = createSpawnMasks(),
} = {}) {
  const canonical = canonicalSeed(seed);
  if (!Number.isFinite(chance) || chance < 0 || chance > 1)
    throw new TypeError('chance must be a finite number between 0 and 1');
  if (maxPerHerd !== MAX_SUPERIOR_PER_HERD)
    throw new TypeError('maxPerHerd must be at most 1');
  normalizePositiveFinite(gap, 'gap', {allowZero: true});
  normalizePositiveFinite(clusterRadius, 'clusterRadius');
  const capTable = normalizeCaps(caps);
  const modelList = normalizeModels(models);
  const coverage = maskCoverage(masks);
  if (typeof masks !== 'object' || masks == null) throw new TypeError('masks must be an object');

  // Sampling of the normal optional encounters stays exactly the existing
  // sampler. We only read its active (adopted) records.
  const normalMap = sampleBiomeMap({seed: canonical, biomes: MAPPED_BIOMES, masks});
  const normalSpawns = normalMap.adopted;

  const base = {
    version: SUPERIOR_HERD_VERSION,
    seed: canonical,
    settings: deepFreeze({
      chance, maxPerHerd, caps: capTable, gap, clusterRadius,
      models: modelList,
      quietMainPath: QUIET_MAIN_PATH_ROUTES.map(route => route.id),
    }),
    maskCoverage: coverage,
    missingMasks: coverage.missing,
    normalSpawnCount: normalSpawns.length,
    fixedSiteSnapshot: FIXED_ENCOUNTER_SITES.map(site => ({
      id: site.id, kind: site.kind, x: site.x, z: site.z, r: site.r,
    })),
    catalogSnapshotIds: Object.keys(CATALOG).sort(cmpText),
    quietMainPathRoutes: QUIET_MAIN_PATH_ROUTES.map(route => ({
      id: route.id, pointCount: route.points.length,
    })),
  };

  if (!coverage.complete) {
    return deepFreeze({
      ...base,
      complete: false,
      status: 'masks-missing',
      reason: '除外マスクが欠けているため上位個体の配置を判定しない。',
      herds: [],
      decisions: [],
      superiors: [],
      candidates: [],
      blocked: [],
      counts: {herds: 0, lotteryHits: 0, adopted: 0, candidateOnly: 0, blocked: 0, misses: 0, regionCapped: 0},
      preserved: {fixedEncounters: true, quietMainPath: true, normalSpawns: true},
    });
  }

  const herds = buildNormalHerds(normalSpawns, {clusterRadius});

  // Lottery evaluation is pure per herd, independent of input order.
  const evaluations = herds.map(herd => {
    const hash = herdLotteryHash(canonical, herd.id);
    const roll = unit(hash, SALT_ROLL);
    return {herd, hash, roll, hit: roll < chance, priority: hash};
  });

  // Hits are considered by ascending priority (ties by herd id), so only the
  // per-region cap and placement decide the active subset.
  const hits = evaluations
    .filter(entry => entry.hit)
    .sort((a, b) => a.priority - b.priority || cmpText(a.herd.id, b.herd.id));

  const accepted = [];
  const superiors = [];
  const candidates = [];
  const blocked = [];
  const decisionsById = new Map();
  for (const entry of evaluations) {
    decisionsById.set(entry.herd.id, {
      herdId: entry.herd.id,
      biome: entry.herd.biome,
      lotteryRoll: round3(entry.roll),
      lotteryHit: entry.hit,
      adopted: false,
      candidateOnly: false,
      status: entry.hit ? 'pending' : 'lottery-miss',
      reason: entry.hit ? 'pending' : 'lottery-miss',
    });
  }
  const regionCount = {shallows: 0, 'old-port': 0};

  for (const entry of hits) {
    const {herd, hash} = entry;
    const decision = decisionsById.get(herd.id);
    if (regionCount[herd.biome] >= capTable[herd.biome]) {
      decision.status = 'region-cap';
      decision.reason = 'region-cap';
      continue;
    }

    const modelId = pickSuperiorModel(modelList, hash);
    if (!Object.hasOwn(CATALOG, modelId)) {
      // Unregistered model: keep a candidate record only. No placeholder
      // coordinates, name, size or radius are emitted.
      const candidate = {
        id: `superior-candidate:${herd.id}`,
        herdId: herd.id,
        biome: herd.biome,
        modelId,
        rank: 'superior-candidate',
        superior: true,
        candidate: true,
        adopted: false,
        active: false,
        status: 'candidate-only',
        reason: 'model-not-in-catalog',
        catalogRegistered: false,
        placeholder: false,
        newArt: false,
        newDesign: false,
        combatMechanicsAdded: false,
        x: null, z: null, kind: null, name: null, size: null, motif: null, radius: null,
      };
      candidates.push(candidate);
      decision.status = 'candidate-only';
      decision.reason = 'model-not-in-catalog';
      decision.candidateOnly = true;
      decision.modelId = modelId;
      continue;
    }

    const species = CATALOG[modelId];
    const radius = species.radius;
    const points = candidatePositions(herd, radius, gap, hash);
    let chosen = null;
    let lastBlockedBy = [];
    for (const point of points) {
      const blockedBy = checkPosition({
        x: point.x, z: point.z, radius, biome: herd.biome, masks,
        normalSpawns, acceptedSuperiors: accepted, gap,
      });
      if (!blockedBy.length) { chosen = point; break; }
      lastBlockedBy = blockedBy;
    }

    if (!chosen) {
      const record = {
        id: `superior-blocked:${herd.id}`,
        herdId: herd.id,
        biome: herd.biome,
        modelId,
        status: 'blocked',
        reason: 'no-clear-position',
        blockedBy: lastBlockedBy,
        attempted: points.length,
        adopted: false,
        active: false,
        placeholder: false,
      };
      blocked.push(record);
      decision.status = 'blocked';
      decision.reason = 'no-clear-position';
      decision.blockedBy = lastBlockedBy;
      decision.modelId = modelId;
      continue;
    }

    // Identification + placement only. No stats/behavior/combat fields.
    const record = {
      id: `superior:${herd.id}:${modelId}`,
      herdId: herd.id,
      biome: herd.biome,
      kind: modelId,
      model: modelId,
      name: species.name,
      size: species.size,
      motif: species.motif,
      radius,
      x: chosen.x,
      z: chosen.z,
      rank: 'superior',
      superior: true,
      normal: false,
      optional: true,
      fixed: false,
      candidate: true,
      adopted: true,
      active: true,
      status: 'active',
      catalogRegistered: true,
      placeholder: false,
      newArt: false,
      newDesign: false,
      statsOverridden: false,
      combatMechanicsAdded: false,
      source: 'tidewalk-superior-herd',
    };
    accepted.push(record);
    superiors.push(record);
    regionCount[herd.biome]++;
    decision.adopted = true;
    decision.status = 'adopted';
    decision.reason = 'adopted';
    decision.modelId = modelId;
    decision.superiorId = record.id;
  }

  const canonicalSpawnOrder = (a, b) =>
    biomeRank(a.biome) - biomeRank(b.biome) ||
    a.z - b.z || a.x - b.x || cmpText(a.id, b.id);
  superiors.sort(canonicalSpawnOrder);
  candidates.sort((a, b) => biomeRank(a.biome) - biomeRank(b.biome) || cmpText(a.herdId, b.herdId));
  blocked.sort((a, b) => biomeRank(a.biome) - biomeRank(b.biome) || cmpText(a.herdId, b.herdId));
  const decisions = herds.map(herd => decisionsById.get(herd.id));

  const counts = {
    herds: herds.length,
    lotteryHits: hits.length,
    adopted: superiors.length,
    candidateOnly: candidates.length,
    blocked: blocked.length,
    misses: decisions.filter(d => d.reason === 'lottery-miss').length,
    regionCapped: decisions.filter(d => d.reason === 'region-cap').length,
  };

  // Honest checks included in the result (tests recompute them independently).
  const fixedRingClear = superiors.every(s => !inFixedSiteRing(s.x, s.z, s.radius));
  const quietMainPathClear = superiors.every(s => !onQuietMainPath(s.x, s.z, s.radius));
  const normalSpawnsUnchanged = normalMap.spawns === normalMap.adopted &&
    normalSpawns.length === normalMap.counts.spawns;

  return deepFreeze({
    ...base,
    complete: true,
    status: 'planned',
    herds,
    decisions,
    superiors,
    candidates,
    blocked,
    counts,
    preserved: {
      fixedEncounters: fixedRingClear,
      quietMainPath: quietMainPathClear,
      normalSpawns: normalSpawnsUnchanged,
    },
  });
}
