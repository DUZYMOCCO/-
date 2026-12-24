// Private prototype: small adapter that turns the existing optional biome
// encounter layers into a runtime input for 04_encounters/encounters.js
// (createEncounters({spawns, safeZones, seed})).
//
// Scope:
//   - ONLY active optional encounters in シオの浅瀬 (shallows) and ミナト
//     (old-port) are emitted.
//   - Existing fixed encounters (fieldSpawns, CACHE_SITE, DEEP_SPOT) are
//     listed SEPARATELY for reference and are never merged into the runtime
//     spawn input.
//   - Candidate proposals (normal sampler candidates, superior candidate-only
//     records, blocked superior decisions) are never emitted.
//   - At most MAX_SUPERIOR_PER_HERD (1) superior individual is emitted per
//     herd, and the existing per-region superior caps stay in force.
//   - Seed reproducibility is a pure function of the canonical seed; nothing
//     here reads a clock, global RNG, DOM, save file, network or environment.
//
// This module is NOT imported by startup.js, sw-assets.js, the preview pages,
// the tide-walk model, integration/adventure.js or 04_encounters/encounters.js.
// It does not visualise anything and does not connect to the main game.
//
// Read (never written) existing data connections:
//   - 04_encounters/catalog.js       : CATALOG, fieldSpawns (fixed enemies)
//   - 06_prototype/tidewalk-biome-encounters.js
//                                    : sampleBiomeMap, createSpawnMasks,
//                                      maskCoverage, canonicalSeed,
//                                      BIOMES, FIXED_ENCOUNTER_SITES,
//                                      ROUTE_MARGIN, ACTIVE_CAP_PER_REGION,
//                                      REQUIRED_MASKS, distanceToRoute
//   - 06_prototype/tidewalk-superior-herd.js
//                                    : planSuperiorHerds,
//                                      MAX_SUPERIOR_PER_HERD, MAPPED_BIOMES
//   - 06_prototype/tidewalk-data.js  : ENTRY_ROUTE, RETURN_ROUTE, DEEP_SPOT
//   - 06_prototype/tidewalk-port-cache.js : CACHE_SITE
//   - 03_field/world.js              : isBlocked, terrainAt
//   - 03_field/sea-routes.js         : SEA_ROUTES['wreck-sea'] status stub
//
// Runtime input contract (existing 04_encounters/encounters.js):
//   createEncounters({spawns, safeZones, seed}) requires a unique non-empty
//   string id, a kind present in CATALOG and finite x/z per spawn. Runtime
//   spawn records below carry those fields plus active/provenance metadata;
//   extra fields are ignored by createEncounters. No `candidate` field is
//   emitted on a runtime record.

import {CATALOG, fieldSpawns} from '../04_encounters/catalog.js';
import {isBlocked, terrainAt} from '../03_field/world.js';
import {SEA_ROUTES} from '../03_field/sea-routes.js';
import {
  BIOMES, FIXED_ENCOUNTER_SITES, ROUTE_MARGIN, ACTIVE_CAP_PER_REGION,
  REQUIRED_MASKS, canonicalSeed, createSpawnMasks, distanceToRoute,
  maskCoverage, sampleBiomeMap,
} from './tidewalk-biome-encounters.js';
import {ENTRY_ROUTE, RETURN_ROUTE, DEEP_SPOT} from './tidewalk-data.js';
import {CACHE_SITE} from './tidewalk-port-cache.js';
import {
  MAX_SUPERIOR_PER_HERD, MAPPED_BIOMES, SUPERIOR_REGION_CAPS, planSuperiorHerds,
} from './tidewalk-superior-herd.js';

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

export const RUNTIME_ADAPTER_VERSION = 1;
export const DEFAULT_RUNTIME_SEED = 'tidewalk-biome-v1';
export const RUNTIME_BIOMES = MAPPED_BIOMES;
export const RUNTIME_MAX_SUPERIOR_PER_HERD = MAX_SUPERIOR_PER_HERD;

if (RUNTIME_BIOMES.length !== 2 || RUNTIME_BIOMES[0] !== 'shallows' || RUNTIME_BIOMES[1] !== 'old-port')
  throw new Error('Runtime adapter must cover exactly shallows and old-port');
if (RUNTIME_MAX_SUPERIOR_PER_HERD !== 1)
  throw new Error('Runtime adapter expects the superior per-herd cap to be at most 1');

const cmpText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const BIOME_RANK = new Map(RUNTIME_BIOMES.map((id, i) => [id, i]));
const biomeRank = id => BIOME_RANK.has(id) ? BIOME_RANK.get(id) : RUNTIME_BIOMES.length;
const RANK_ORDER = Object.freeze({normal: 0, superior: 1});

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

// createEncounters() does `seed >>> 0`; map any accepted canonical seed to a
// deterministic uint32 so the runtime state (enemy phase) reproduces too.
export function runtimeSeedNumber(seed) {
  const canonical = canonicalSeed(seed);
  return finalize(hashText(2166136261, `tidewalk-runtime|${canonical}`));
}

function snapshotFixedData() {
  return {
    catalog: JSON.stringify(CATALOG),
    fieldSpawns: JSON.stringify(fieldSpawns()),
    cacheSite: JSON.stringify(CACHE_SITE),
    deepSpot: JSON.stringify(DEEP_SPOT),
  };
}

function fixedDataUnchanged(snapshot) {
  return JSON.stringify(CATALOG) === snapshot.catalog &&
    JSON.stringify(fieldSpawns()) === snapshot.fieldSpawns &&
    JSON.stringify(CACHE_SITE) === snapshot.cacheSite &&
    JSON.stringify(DEEP_SPOT) === snapshot.deepSpot;
}

function fixedSitesSnapshot() {
  return deepFreeze(FIXED_ENCOUNTER_SITES.map(site => ({...site})));
}

function runtimeRecord(record, rank) {
  const out = {
    id: record.id,
    kind: record.kind,
    x: record.x,
    z: record.z,
    biome: record.biome,
    radius: record.radius,
    rank,
    optional: true,
    fixed: false,
    active: true,
    adopted: true,
    status: 'active',
    source: rank === 'superior' ? 'tidewalk-superior-herd' : 'tidewalk-biome-encounters',
  };
  if (rank === 'superior') {
    out.herdId = record.herdId;
    out.model = record.model;
  }
  return out;
}

function separationBlock(spawns, fixedSites) {
  const runtimeIds = spawns.map(spawn => spawn.id);
  const fixedIds = fixedSites.map(site => site.id);
  const fixedIdSet = new Set(fixedIds);
  const overlapIds = runtimeIds.filter(id => fixedIdSet.has(id));
  return {
    optionalOnly: true,
    fixedIncludedInRuntime: false,
    fixedEncounterCount: fixedSites.length,
    fixedIds,
    runtimeIds,
    overlapIds,
  };
}

function fixedBlock(fixedSites) {
  return {
    separate: true,
    includedInRuntime: false,
    source: 'tidewalk-biome-encounters.FIXED_ENCOUNTER_SITES',
    count: fixedSites.length,
    sites: fixedSites,
  };
}

// Unopened areas stay unopened: 瓦礫の海 has no map/spawns and the shallow
// deep spot still rejects entry.
function unopenedAreasPreserved(spawns) {
  const wreck = BIOMES['wreck-sea'];
  const wreckStatus = SEA_ROUTES['wreck-sea']?.futureScale?.status;
  return Boolean(wreck) &&
    wreck.enabled === false && wreck.mapAvailable === false && wreck.region === null &&
    wreckStatus === 'not-implemented' &&
    DEEP_SPOT.open === false && DEEP_SPOT.status === '未開通' &&
    spawns.every(spawn => spawn.biome !== 'wreck-sea') &&
    spawns.every(spawn =>
      Math.hypot(spawn.x - DEEP_SPOT.x, spawn.z - DEEP_SPOT.z) >= DEEP_SPOT.rimRadius + spawn.radius);
}

function emptyPerBiome() {
  const out = {};
  for (const biome of RUNTIME_BIOMES) {
    out[biome] = {normalActive: 0, superiorActive: 0, totalActive: 0, activeCap: ACTIVE_CAP_PER_REGION[biome]};
  }
  return out;
}

const superiorCapsFallback = SUPERIOR_REGION_CAPS;

function emptyResult({canonical, status, reason, coverage, fixedSites, snapshot}) {
  const separation = separationBlock([], fixedSites);
  const emptySpawns = [];
  return deepFreeze({
    version: RUNTIME_ADAPTER_VERSION,
    seed: canonical,
    biomes: [...RUNTIME_BIOMES],
    complete: false,
    status,
    reason,
    maskCoverage: coverage,
    missingMasks: coverage.missing,
    spawns: emptySpawns,
    runtimeInput: {seed: runtimeSeedNumber(canonical), spawns: emptySpawns, safeZones: []},
    fixedEncounters: fixedBlock(fixedSites),
    separation,
    summary: {
      normalActive: 0,
      superiorActive: 0,
      totalActive: 0,
      perBiome: emptyPerBiome(),
      normalCandidatesSeen: 0,
      normalCandidatesNotActive: 0,
      normalProposalRecordsEmitted: 0,
      superiorCandidateOnlyNotEmitted: 0,
      superiorBlockedNotEmitted: 0,
      superiorProposalRecordsEmitted: 0,
      herds: 0,
      maxSuperiorPerHerd: RUNTIME_MAX_SUPERIOR_PER_HERD,
      observedMaxSuperiorPerHerd: 0,
      fixedEncounterCount: fixedSites.length,
      fixedIdsInRuntime: 0,
    },
    superior: {
      seed: canonical,
      herds: 0,
      adopted: 0,
      candidateOnly: 0,
      blocked: 0,
      lotteryHits: 0,
      maxPerHerd: RUNTIME_MAX_SUPERIOR_PER_HERD,
      regionCaps: {...(superiorCapsFallback)},
      perHerd: [],
    },
    preserved: {
      mainRoute: true,
      fixedEncounters: fixedDataUnchanged(snapshot) && separation.overlapIds.length === 0,
      unopenedAreas: unopenedAreasPreserved([]),
      catalog: JSON.stringify(CATALOG) === snapshot.catalog,
      masksApplied: false,
    },
  });
}

// Declared above; kept read-only.

export function buildRuntimeEncounterInput({seed = DEFAULT_RUNTIME_SEED, masks = createSpawnMasks()} = {}) {
  const canonical = canonicalSeed(seed);
  const coverage = maskCoverage(masks);
  const snapshot = snapshotFixedData();
  const fixedSites = fixedSitesSnapshot();
  const fixedIdSet = new Set(fixedSites.map(site => site.id));

  if (!coverage.complete) {
    return emptyResult({
      canonical,
      status: 'masks-missing',
      reason: '除外マスクが欠けているためランタイム入力を出さない（候補・有効とも0件）。',
      coverage, fixedSites, snapshot,
    });
  }

  // Both source layers are read-only. They consume the same canonical seed and
  // the same complete mask object.
  const normalMap = sampleBiomeMap({seed: canonical, biomes: RUNTIME_BIOMES, masks});
  const superiorPlan = planSuperiorHerds({seed: canonical, masks});

  if (!normalMap.complete || !superiorPlan.complete)
    throw new Error('Mapped optional encounter layers reported incomplete with complete masks');
  if (superiorPlan.normalSpawnCount !== normalMap.adopted.length)
    throw new Error('Superior plan normalSpawnCount drifted from the biome sampler active layer');
  if (normalMap.spawns !== normalMap.adopted || normalMap.activeSpawns !== normalMap.adopted)
    throw new Error('Biome sampler active layer identity changed');

  const activeNormal = normalMap.adopted;
  const activeSuperior = superiorPlan.superiors;

  // Only records explicitly marked active/adopted/optional may enter runtime.
  for (const record of activeNormal) {
    if (record.active !== true || record.adopted !== true || record.status !== 'active' ||
        record.optional !== true || record.fixed !== false || !record.id.startsWith('optional:'))
      throw new Error(`Non-active normal record cannot enter runtime: ${record.id}`);
    if (!Object.hasOwn(CATALOG, record.kind))
      throw new Error(`Unknown catalog kind in normal active record: ${record.id}`);
    if (CATALOG[record.kind].size === 'large')
      throw new Error(`Large species cannot enter optional runtime input: ${record.id}`);
    if (!RUNTIME_BIOMES.includes(record.biome))
      throw new Error(`Optional record outside mapped biomes: ${record.id}`);
    if (fixedIdSet.has(record.id))
      throw new Error(`Optional record reuses fixed encounter id: ${record.id}`);
  }

  const herdIds = new Set(superiorPlan.herds.map(herd => herd.id));
  const perHerdCount = new Map();
  const regionSuperiorCount = {shallows: 0, 'old-port': 0};
  const caps = superiorPlan.settings.caps;

  for (const record of activeSuperior) {
    if (record.active !== true || record.adopted !== true || record.status !== 'active' ||
        record.optional !== true || record.fixed !== false || record.rank !== 'superior' ||
        !record.id.startsWith('superior:'))
      throw new Error(`Non-active superior record cannot enter runtime: ${record.id}`);
    if (!Object.hasOwn(CATALOG, record.kind))
      throw new Error(`Unknown catalog kind in superior record: ${record.id}`);
    if (CATALOG[record.kind].size === 'large')
      throw new Error(`Large species cannot enter optional runtime input: ${record.id}`);
    if (!RUNTIME_BIOMES.includes(record.biome))
      throw new Error(`Superior record outside mapped biomes: ${record.id}`);
    if (!herdIds.has(record.herdId))
      throw new Error(`Superior record references unknown herd: ${record.id}`);
    if (fixedIdSet.has(record.id))
      throw new Error(`Superior record reuses fixed encounter id: ${record.id}`);

    const nextHerdCount = (perHerdCount.get(record.herdId) ?? 0) + 1;
    if (nextHerdCount > RUNTIME_MAX_SUPERIOR_PER_HERD)
      throw new Error(`Superior per-herd cap exceeded for ${record.herdId}`);
    perHerdCount.set(record.herdId, nextHerdCount);

    regionSuperiorCount[record.biome]++;
    if (regionSuperiorCount[record.biome] > caps[record.biome])
      throw new Error(`Superior region cap exceeded for ${record.biome}`);
  }

  const spawns = [
    ...activeNormal.map(record => runtimeRecord(record, 'normal')),
    ...activeSuperior.map(record => runtimeRecord(record, 'superior')),
  ].sort((a, b) =>
    biomeRank(a.biome) - biomeRank(b.biome) ||
    RANK_ORDER[a.rank] - RANK_ORDER[b.rank] ||
    a.z - b.z || a.x - b.x || cmpText(a.id, b.id));

  const runtimeIds = spawns.map(spawn => spawn.id);
  if (new Set(runtimeIds).size !== runtimeIds.length)
    throw new Error('Duplicate runtime spawn id');
  if (runtimeIds.some(id => fixedIdSet.has(id)))
    throw new Error('Fixed encounter id leaked into runtime input');

  // Safety checks recomputed against existing real data before returning.
  const inRegion = spawns.every(spawn => {
    const r = BIOMES[spawn.biome].region;
    return spawn.x >= r.x0 && spawn.x < r.x1 && spawn.z >= r.z0 && spawn.z < r.z1;
  });
  const terrainOk = spawns.every(spawn =>
    BIOMES[spawn.biome].terrains.includes(terrainAt(spawn.x, spawn.z).type));
  const obstacleClear = spawns.every(spawn => isBlocked(spawn.x, spawn.z, spawn.radius) === false);
  const masksClear = spawns.every(spawn =>
    REQUIRED_MASKS.every(key => masks[key](spawn.x, spawn.z, spawn.radius) === false));
  const mainPathClear = spawns.every(spawn =>
    distanceToRoute(ENTRY_ROUTE, spawn.x, spawn.z) > ROUTE_MARGIN + spawn.radius &&
    distanceToRoute(RETURN_ROUTE, spawn.x, spawn.z) > ROUTE_MARGIN + spawn.radius);
  const fixedSitesClear = spawns.every(spawn =>
    fixedSites.every(site =>
      Math.hypot(spawn.x - site.x, spawn.z - site.z) + 1e-9 >= site.r + spawn.radius));
  const fixedSnapshotPreserved = fixedDataUnchanged(snapshot);
  const unopenedPreserved = unopenedAreasPreserved(spawns);

  if (!inRegion || !terrainOk || !obstacleClear || !masksClear || !mainPathClear ||
      !fixedSitesClear || !fixedSnapshotPreserved || !unopenedPreserved) {
    throw new Error('Runtime adapter safety check failed; refusing to emit unsafe input');
  }

  const separation = separationBlock(spawns, fixedSites);
  const perBiome = {};
  for (const biome of RUNTIME_BIOMES) {
    const normalActive = spawns.filter(spawn => spawn.biome === biome && spawn.rank === 'normal').length;
    const superiorActive = spawns.filter(spawn => spawn.biome === biome && spawn.rank === 'superior').length;
    perBiome[biome] = {
      normalActive,
      superiorActive,
      totalActive: normalActive + superiorActive,
      activeCap: ACTIVE_CAP_PER_REGION[biome],
    };
  }

  const observedMaxSuperiorPerHerd =
    Math.max(0, ...superiorPlan.herds.map(herd => perHerdCount.get(herd.id) ?? 0));

  const perHerd = superiorPlan.herds.map(herd => {
    const superiorIds = activeSuperior.filter(record => record.herdId === herd.id).map(record => record.id);
    return {
      id: herd.id,
      biome: herd.biome,
      members: herd.members.length,
      superiorCount: superiorIds.length,
      superiorIds,
    };
  });

  const runtimeSeed = runtimeSeedNumber(canonical);
  const frozenSpawns = deepFreeze(spawns);

  return deepFreeze({
    version: RUNTIME_ADAPTER_VERSION,
    seed: canonical,
    biomes: [...RUNTIME_BIOMES],
    complete: true,
    status: 'ready',
    maskCoverage: coverage,
    missingMasks: coverage.missing,
    spawns: frozenSpawns,
    runtimeInput: {seed: runtimeSeed, spawns: frozenSpawns, safeZones: []},
    fixedEncounters: fixedBlock(fixedSites),
    separation,
    summary: {
      normalActive: activeNormal.length,
      superiorActive: activeSuperior.length,
      totalActive: frozenSpawns.length,
      perBiome,
      normalCandidatesSeen: normalMap.candidates.length,
      normalCandidatesNotActive: normalMap.candidates.length - normalMap.adopted.length,
      normalProposalRecordsEmitted: 0,
      superiorCandidateOnlyNotEmitted: superiorPlan.counts.candidateOnly,
      superiorBlockedNotEmitted: superiorPlan.counts.blocked,
      superiorProposalRecordsEmitted: 0,
      herds: superiorPlan.herds.length,
      maxSuperiorPerHerd: RUNTIME_MAX_SUPERIOR_PER_HERD,
      observedMaxSuperiorPerHerd,
      fixedEncounterCount: fixedSites.length,
      fixedIdsInRuntime: separation.overlapIds.length,
    },
    superior: {
      version: superiorPlan.version,
      seed: superiorPlan.seed,
      settings: superiorPlan.settings,
      herds: superiorPlan.counts.herds,
      adopted: superiorPlan.counts.adopted,
      candidateOnly: superiorPlan.counts.candidateOnly,
      blocked: superiorPlan.counts.blocked,
      lotteryHits: superiorPlan.counts.lotteryHits,
      maxPerHerd: RUNTIME_MAX_SUPERIOR_PER_HERD,
      regionCaps: superiorPlan.settings.caps,
      perHerd,
    },
    preserved: {
      mainRoute: mainPathClear,
      fixedEncounters: fixedSitesClear && fixedSnapshotPreserved && separation.overlapIds.length === 0,
      unopenedAreas: unopenedPreserved,
      catalog: JSON.stringify(CATALOG) === snapshot.catalog,
      worldCollision: inRegion && terrainOk && obstacleClear,
      masksApplied: masksClear,
    },
  });
}

// Small convenience for callers that only need the createEncounters options.
export function buildRuntimeEncounterOptions(options = {}) {
  const result = buildRuntimeEncounterInput(options);
  return result.runtimeInput;
}
