// Private prototype: stable ids across area entry/exit and a read-only
// snapshot that keeps optional individuals and fixed encounters separate.
//
// Scope:
//   - Reads the existing 06_prototype/tidewalk-encounter-runtime-adapter.js
//     result only. Spawn positions, kinds, counts and caps are never edited.
//   - Optional individuals keep their canonical adapter id
//     (optional:<biome>:<cx>:<cz> / superior:<herdId>:<modelId>). This module
//     never renumbers them on area entry, exit or re-entry.
//   - Fixed encounters (FIXED_ENCOUNTER_SITES: fieldSpawns, CACHE_SITE,
//     DEEP_SPOT) are always returned in a separate `fixed` block and never
//     enter the optional pool.
//   - Every snapshot is deep-frozen; reading a snapshot never mutates the
//     adapter result or the tracker state.
//   - No clock, randomness, DOM, save data, network, environment or new
//     dependency is used. Not imported by the main game or any preview page.
//
// Read (never written) existing data connections:
//   - 06_prototype/tidewalk-encounter-runtime-adapter.js
//       : buildRuntimeEncounterInput, DEFAULT_RUNTIME_SEED, RUNTIME_BIOMES
//   - 06_prototype/tidewalk-biome-encounters.js : BIOME_REGIONS

import {
  DEFAULT_RUNTIME_SEED, RUNTIME_BIOMES, buildRuntimeEncounterInput,
} from './tidewalk-encounter-runtime-adapter.js';
import {BIOME_REGIONS} from './tidewalk-biome-encounters.js';

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

export const AREA_STABILITY_VERSION = 1;
export const OUTSIDE_AREA = 'outside';
export const ALL_AREAS = 'all';
export const STABLE_AREAS = Object.freeze([...RUNTIME_BIOMES]);
export const SNAPSHOT_AREAS = Object.freeze([ALL_AREAS, ...STABLE_AREAS, OUTSIDE_AREA]);

if (STABLE_AREAS.length !== 2 || STABLE_AREAS[0] !== 'shallows' || STABLE_AREAS[1] !== 'old-port')
  throw new Error('Area stability must cover exactly shallows and old-port');

const finitePoint = (x, z) => {
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new TypeError('Expected finite x and z');
};

// Same half-open rectangle rule as the runtime adapter's in-region check.
export function areaAtPosition(x, z) {
  finitePoint(x, z);
  for (const area of STABLE_AREAS) {
    const r = BIOME_REGIONS[area];
    if (x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) return area;
  }
  return OUTSIDE_AREA;
}

function assertArea(area) {
  if (!SNAPSHOT_AREAS.includes(area))
    throw new TypeError(`Unknown area: ${String(area)}`);
  return area;
}

function optionalRecord(record, index) {
  if (!record || typeof record !== 'object')
    throw new TypeError(`spawns[${index}] must be an object`);
  const {id, kind, biome, rank, x, z, radius} = record;
  if (typeof id !== 'string' || !id) throw new TypeError(`spawns[${index}] needs a non-empty id`);
  if (typeof kind !== 'string' || !kind) throw new TypeError(`spawns[${index}] needs a kind`);
  if (typeof biome !== 'string' || !biome) throw new TypeError(`spawns[${index}] needs a biome`);
  if (rank !== 'normal' && rank !== 'superior') throw new TypeError(`spawns[${index}] has unknown rank: ${rank}`);
  finitePoint(x, z);
  if (!Number.isFinite(radius) || radius < 0) throw new TypeError(`spawns[${index}] needs a finite radius`);
  if (areaAtPosition(x, z) !== biome)
    throw new Error(`Optional ${id} lies outside its biome region ${biome}`);
  const out = {
    id, kind, biome, area: biome, rank, x, z, radius,
    optional: true, fixed: false,
  };
  if (rank === 'superior') {
    if (typeof record.herdId !== 'string' || !record.herdId) throw new TypeError(`Superior ${id} needs a herdId`);
    if (typeof record.model !== 'string' || !record.model) throw new TypeError(`Superior ${id} needs a model`);
    out.herdId = record.herdId;
    out.model = record.model;
  }
  return out;
}

function fixedRecord(site, index) {
  if (!site || typeof site !== 'object')
    throw new TypeError(`fixedEncounters.sites[${index}] must be an object`);
  const {id, kind, x, z, r, source} = site;
  if (typeof id !== 'string' || !id) throw new TypeError(`fixedEncounters.sites[${index}] needs a non-empty id`);
  if (typeof kind !== 'string' || !kind) throw new TypeError(`fixedEncounters.sites[${index}] needs a kind`);
  finitePoint(x, z);
  if (!Number.isFinite(r) || r < 0) throw new TypeError(`fixedEncounters.sites[${index}] needs a finite radius r`);
  if (typeof source !== 'string' || !source) throw new TypeError(`fixedEncounters.sites[${index}] needs a source`);
  return {
    id, kind, x, z, r, source,
    area: areaAtPosition(x, z),
    optional: false, fixed: true,
  };
}

function emptyByArea() {
  const out = {};
  for (const area of STABLE_AREAS) out[area] = {count: 0, ids: []};
  return out;
}

// Read-only snapshot from an adapter result. `area` filters only the optional
// block; the fixed block is always complete and separate.
export function readAreaSnapshot(result, {area = ALL_AREAS} = {}) {
  assertArea(area);
  if (!result || typeof result !== 'object' ||
      !Array.isArray(result.spawns) ||
      !result.fixedEncounters || !Array.isArray(result.fixedEncounters.sites))
    throw new TypeError('Expected buildRuntimeEncounterInput() result');

  const allOptional = result.spawns.map(optionalRecord);
  const optional = allOptional.filter(record => area === ALL_AREAS || record.area === area);
  const fixed = result.fixedEncounters.sites.map(fixedRecord);

  const optionalIds = optional.map(record => record.id);
  const fixedIds = fixed.map(record => record.id);
  if (new Set(optionalIds).size !== optionalIds.length)
    throw new Error('Duplicate optional id in snapshot');
  if (new Set(fixedIds).size !== fixedIds.length)
    throw new Error('Duplicate fixed id in snapshot');
  const fixedIdSet = new Set(fixedIds);
  const overlapIds = optionalIds.filter(id => fixedIdSet.has(id));
  if (overlapIds.length) throw new Error(`Fixed id leaked into optional snapshot: ${overlapIds[0]}`);

  const byArea = emptyByArea();
  for (const record of optional) {
    byArea[record.area].count++;
    byArea[record.area].ids.push(record.id);
  }

  return deepFreeze({
    version: AREA_STABILITY_VERSION,
    readOnly: true,
    seed: result.seed,
    status: result.status ?? (result.complete ? 'ready' : 'unknown'),
    complete: result.complete === true,
    area,
    optional: {
      only: true,
      count: optional.length,
      ids: optionalIds,
      individuals: optional,
      byArea,
    },
    fixed: {
      separate: true,
      includedInOptional: false,
      count: fixed.length,
      ids: fixedIds,
      individuals: fixed,
    },
    separation: {
      optionalIds,
      fixedIds,
      overlapIds,
      disjoint: overlapIds.length === 0,
    },
  });
}

function indexById(list) {
  return new Map(list.map(record => [record.id, record]));
}

function diffBlock(a, b, fields) {
  const mapA = indexById(a);
  const mapB = indexById(b);
  const addedIds = [...mapB.keys()].filter(id => !mapA.has(id));
  const removedIds = [...mapA.keys()].filter(id => !mapB.has(id));
  const commonIds = [...mapA.keys()].filter(id => mapB.has(id));
  const changedIds = commonIds.filter(id => {
    const ra = mapA.get(id), rb = mapB.get(id);
    return fields.some(field => ra[field] !== rb[field]);
  });
  const movedIds = commonIds.filter(id =>
    mapA.get(id).x !== mapB.get(id).x || mapA.get(id).z !== mapB.get(id).z);
  return {
    countA: mapA.size,
    countB: mapB.size,
    sameIds: addedIds.length === 0 && removedIds.length === 0,
    addedIds,
    removedIds,
    changedIds,
    movedIds,
  };
}

// Compare two read snapshots (same or different areas). Used to confirm that
// entry/exit/re-entry snapshots keep the exact same stable ids and records.
export function compareAreaSnapshots(a, b) {
  if (!a?.optional || !b?.optional || !a?.fixed || !b?.fixed)
    throw new TypeError('Expected two readAreaSnapshot() results');
  const optional = diffBlock(a.optional.individuals, b.optional.individuals,
    ['kind', 'biome', 'area', 'rank', 'radius', 'herdId', 'model']);
  const fixed = diffBlock(a.fixed.individuals, b.fixed.individuals,
    ['kind', 'r', 'source', 'area']);
  return deepFreeze({
    sameArea: a.area === b.area,
    sameSeed: a.seed === b.seed,
    optional,
    fixed,
    identical: a.area === b.area && a.seed === b.seed &&
      optional.sameIds && optional.changedIds.length === 0 && optional.movedIds.length === 0 &&
      fixed.sameIds && fixed.changedIds.length === 0 && fixed.movedIds.length === 0,
  });
}

// Entry / exit tracker for one canonical seed and the existing mask set.
export function createAreaTracker({seed = DEFAULT_RUNTIME_SEED, masks} = {}) {
  const runtime = buildRuntimeEncounterInput({seed, masks});
  const baseline = readAreaSnapshot(runtime, {area: ALL_AREAS});
  const baselineOptionalById = indexById(baseline.optional.individuals);
  const baselineIdSet = new Set(baseline.optional.ids);
  const fixedIdSet = new Set(baseline.fixed.ids);

  let current = OUTSIDE_AREA;
  let seq = 0;
  const events = [];

  function areaSnapshot(area) {
    return readAreaSnapshot(runtime, {area});
  }

  function recordEvent(type, area, from, to, snapshot) {
    seq += 1;
    if (!snapshot.separation.disjoint) throw new Error('Fixed id leaked into optional snapshot');
    for (const record of snapshot.optional.individuals) {
      const known = baselineOptionalById.get(record.id);
      if (!known) throw new Error(`Unknown optional stable id: ${record.id}`);
      if (known.kind !== record.kind || known.rank !== record.rank ||
          known.x !== record.x || known.z !== record.z || known.radius !== record.radius)
        throw new Error(`Optional stable id drifted: ${record.id}`);
    }
    const event = deepFreeze({
      seq,
      type,
      area,
      from,
      to,
      optionalCount: snapshot.optional.count,
      optionalIds: snapshot.optional.ids,
      optionalIndividuals: snapshot.optional.individuals,
      fixedCount: snapshot.fixed.count,
      fixedIds: snapshot.fixed.ids,
      fixedIndividuals: snapshot.fixed.individuals,
      overlapIds: snapshot.separation.overlapIds,
    });
    events.push(event);
    return event;
  }

  function enter(area) {
    if (!STABLE_AREAS.includes(area))
      throw new TypeError(`enter() needs a mapped area, got: ${String(area)}`);
    if (current !== OUTSIDE_AREA)
      throw new Error(`Already inside ${current}; exit first or use moveTo(x, z)`);
    const snapshot = areaSnapshot(area);
    const from = current;
    current = area;
    return deepFreeze({event: recordEvent('enter', area, from, area, snapshot), snapshot});
  }

  function exit() {
    if (current === OUTSIDE_AREA) throw new Error('Not inside a mapped area');
    const from = current;
    const snapshot = areaSnapshot(from);
    current = OUTSIDE_AREA;
    return deepFreeze({event: recordEvent('exit', from, from, OUTSIDE_AREA, snapshot), snapshot});
  }

  // Move the player position; crossing a boundary emits exit then enter.
  function moveTo(x, z) {
    const target = areaAtPosition(x, z);
    const changes = [];
    if (target !== current) {
      if (current !== OUTSIDE_AREA) changes.push(exit());
      if (target !== OUTSIDE_AREA) changes.push(enter(target));
    }
    return deepFreeze(changes);
  }

  function snapshot(area = current) {
    return areaSnapshot(assertArea(area));
  }

  function history() {
    return deepFreeze([...events]);
  }

  function verify() {
    const perArea = {};
    let stable = true;
    for (const area of STABLE_AREAS) {
      const areaEvents = events.filter(event => event.area === area);
      const entries = areaEvents.filter(event => event.type === 'enter').length;
      const exits = areaEvents.filter(event => event.type === 'exit').length;
      const optionalSets = new Set(areaEvents.map(event => JSON.stringify(event.optionalIndividuals)));
      const fixedSets = new Set(areaEvents.map(event => JSON.stringify(event.fixedIndividuals)));
      const idsKnown = areaEvents.every(event =>
        event.overlapIds.length === 0 &&
        event.optionalIds.every(id => baselineIdSet.has(id) && !fixedIdSet.has(id)));
      const balanced = entries === exits + (current === area ? 1 : 0);
      const ok = areaEvents.length === 0
        ? entries === 0 && exits === 0 && balanced
        : optionalSets.size === 1 && fixedSets.size === 1 && idsKnown && balanced;
      perArea[area] = {
        entries,
        exits,
        events: areaEvents.length,
        distinctOptionalSnapshots: optionalSets.size,
        distinctFixedSnapshots: fixedSets.size,
        optionalIds: areaEvents.length ? [...areaEvents[0].optionalIds] : [],
        stableIdsKnown: idsKnown,
        balanced,
        stable: ok,
      };
      stable = stable && ok;
    }
    const allFixedSets = new Set(events.map(event => JSON.stringify(event.fixedIndividuals)));
    const fixedUnchanged = allFixedSets.size <= 1 && events.every(event => event.fixedCount === baseline.fixed.count);
    return deepFreeze({
      stable: stable && fixedUnchanged,
      events: events.length,
      perArea,
      fixedUnchanged,
      fixedCount: baseline.fixed.count,
    });
  }

  return Object.freeze({
    seed: baseline.seed,
    status: baseline.status,
    complete: baseline.complete,
    baseline,
    currentArea: () => current,
    snapshot,
    enter,
    exit,
    moveTo,
    history,
    verify,
  });
}

// Comparison baseline ONLY (not adopted): assign 0-based ordinals in read
// order to each read scope (all / shallows / old-port) and count how many
// individuals would change ordinal between a single-area read and the whole
// read. The stable canonical ids above never change in that comparison.
export function compareWithSequentialIds(result, {scopes = [ALL_AREAS, ...STABLE_AREAS]} = {}) {
  if (!Array.isArray(scopes) || scopes.length < 2)
    throw new TypeError('scopes must list at least two snapshot scopes');
  for (const scope of scopes) assertArea(scope);
  const snaps = scopes.map(area => readAreaSnapshot(result, {area}));
  const stable = new Map();
  for (const snap of snaps) {
    snap.optional.individuals.forEach((record, ordinal) => {
      const prior = stable.get(record.id);
      if (!prior) {
        stable.set(record.id, {
          id: record.id, kind: record.kind, rank: record.rank, x: record.x, z: record.z,
          ordinals: new Set([ordinal]), drifted: false,
        });
        return;
      }
      if (prior.kind !== record.kind || prior.rank !== record.rank ||
          prior.x !== record.x || prior.z !== record.z) prior.drifted = true;
      prior.ordinals.add(ordinal);
    });
  }
  const unstable = [];
  const driftIds = [];
  for (const entry of stable.values()) {
    if (entry.drifted) driftIds.push(entry.id);
    if (entry.ordinals.size > 1)
      unstable.push({id: entry.id, ordinals: [...entry.ordinals].sort((a, b) => a - b)});
  }
  return deepFreeze({
    method: 'read-order sequential ordinal (comparison only, not adopted)',
    scopes: [...scopes],
    optionalIndividuals: stable.size,
    stableIdsSingleRecord: driftIds.length === 0,
    stableIdDriftIds: driftIds,
    sequentialOrdinalUnstableCount: unstable.length,
    sequentialOrdinalStableCount: stable.size - unstable.length,
    sequentialOrdinalUnstable: unstable,
  });
}
