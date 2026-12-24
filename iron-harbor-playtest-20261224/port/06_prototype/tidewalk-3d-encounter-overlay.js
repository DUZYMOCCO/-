// Private, display-only encounter overlay for the isolated 3D tide-walk
// prototype (非公開・本編未接続).
//
// Connects the EXISTING read-only snapshot (tidewalk-area-stability.js:
// readAreaSnapshot) to an optional THREE.Group that is hidden by default.
// It is a placement diagnostic only:
//   - Optional individuals drawn here are exactly the records the runtime
//     adapter already adopted as active appearances (same seed, same ids,
//     same x/z/radius). Candidate cells and candidate-only superions are not
//     emitted by the snapshot and are never invented here.
//   - Fixed encounters (fieldSpawns, CACHE_SITE, DEEP_SPOT) are drawn from the
//     snapshot's separate `fixed` block with a different marker style. Their
//     ids, positions and radii are not changed.
//   - No spawn is created, no encounter runtime is started, no route, terrain,
//     fixed enemy, save, setting or game behaviour is touched.
//   - 本道無遭遇 (all optional points keep the existing route margin) and
//     瓦礫の海 / 浅瀬の深み 未開通 are re-checked before the overlay is built.
//   - Unlit, texture-free geometry only (MeshBasic/LineBasic/LineDashed).
//     Species art / models are not created here; that is left to Astra.
//
// Nothing here reads a clock, randomness, DOM, network, save file or
// environment, and nothing in startup / published build imports it.

import * as T from '../03_field/vendor/three.module.min.js';
import {heightAt} from '../03_field/world.js';
import {SEA_ROUTES} from '../03_field/sea-routes.js';
import {readAreaSnapshot, ALL_AREAS} from './tidewalk-area-stability.js';
import {
  DEFAULT_RUNTIME_SEED, buildRuntimeEncounterInput,
} from './tidewalk-encounter-runtime-adapter.js';
import {BIOMES, REQUIRED_MASKS, createSpawnMasks, distanceToRoute, ROUTE_MARGIN} from './tidewalk-biome-encounters.js';
import {DEEP_SPOT, ENTRY_ROUTE, RETURN_ROUTE} from './tidewalk-data.js';

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

export const ENCOUNTER_OVERLAY_VERSION = 1;
export const ENCOUNTER_OVERLAY_NAME = '遭遇オーバーレイ（診断・任意）';
export const ENCOUNTER_OVERLAY_SEED = DEFAULT_RUNTIME_SEED;

// Distinct from every route / port colour already in the 3D scene.
export const ENCOUNTER_OVERLAY_STYLE = deepFreeze({
  optional: {
    normal: 0xe4572e, superior: 0xffd166,
    shape: 'ring + solid centre dot', lift: .34, dot: .55,
  },
  fixed: {
    color: 0xbfe9ff,
    shape: 'diamond + dashed ring', lift: .42, diamond: 2.4,
  },
});

const inWindow = (w, x, z) => !w || (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1);

function flatRing(x, y, z, r, color, {dash = null, opacity = .9, n = 32} = {}){
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2;
    pts.push(new T.Vector3(x + r * Math.cos(a), y, z + r * Math.sin(a)));
  }
  const mat = dash
    ? new T.LineDashedMaterial({color, dashSize: dash[0], gapSize: dash[1], transparent: true, opacity, depthWrite: false})
    : new T.LineBasicMaterial({color, transparent: true, opacity, depthWrite: false});
  const line = new T.Line(new T.BufferGeometry().setFromPoints(pts), mat);
  line.computeLineDistances();
  line.renderOrder = 5;
  return line;
}

function flatDot(x, y, z, r, color, opacity){
  const mesh = new T.Mesh(new T.CircleGeometry(r, 16),
    new T.MeshBasicMaterial({color, transparent: opacity < 1, opacity, depthWrite: false, side: T.DoubleSide}));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.renderOrder = 6;
  return mesh;
}

function flatDiamondOutline(x, y, z, half, color){
  const pts = [
    new T.Vector3(x, y, z - half), new T.Vector3(x + half, y, z),
    new T.Vector3(x, y, z + half), new T.Vector3(x - half, y, z),
    new T.Vector3(x, y, z - half),
  ];
  const line = new T.Line(new T.BufferGeometry().setFromPoints(pts),
    new T.LineBasicMaterial({color, transparent: true, opacity: .95, depthWrite: false}));
  line.renderOrder = 5;
  return line;
}

// Re-check the invariants the overlay relies on. Throws instead of drawing a
// misleading placement if the existing snapshot no longer satisfies them.
function verifyContract(snapshot, optionalRecords, fixedRecords, masks){
  if (!snapshot.readOnly || !snapshot.complete || snapshot.status !== 'ready')
    throw new Error('Encounter overlay needs a complete read-only snapshot');
  if (snapshot.seed !== optionalRecords.seed)
    throw new Error('Overlay optional block came from another seed');
  const optionalIds = optionalRecords.runtime.map(s => s.id);
  if (optionalIds.length !== snapshot.optional.count ||
      optionalIds.some((id, i) => id !== snapshot.optional.ids[i]))
    throw new Error('Overlay optional ids drifted from the read-only snapshot');
  for (const [i, record] of snapshot.optional.individuals.entries()) {
    const source = optionalRecords.runtime[i];
    if (record.id !== source.id || record.kind !== source.kind || record.biome !== source.biome ||
        record.rank !== source.rank || record.x !== source.x || record.z !== source.z ||
        record.radius !== source.radius)
      throw new Error(`Overlay optional record drifted: ${record.id}`);
    if (record.biome === 'wreck-sea')
      throw new Error('瓦礫の海 is unopened; no optional record may appear there');
    if (distanceToRoute(ENTRY_ROUTE, record.x, record.z) <= ROUTE_MARGIN + record.radius ||
        distanceToRoute(RETURN_ROUTE, record.x, record.z) <= ROUTE_MARGIN + record.radius)
      throw new Error(`本道無遭遇 violated by optional record: ${record.id}`);
    if (record.optional !== true || record.fixed !== false)
      throw new Error(`Optional/fixed separation broken: ${record.id}`);
  }
  if (snapshot.fixed.count !== fixedRecords.sites.length)
    throw new Error('Overlay fixed block drifted from the snapshot');
  for (const [i, record] of snapshot.fixed.individuals.entries()) {
    const source = fixedRecords.sites[i];
    if (record.id !== source.id || record.kind !== source.kind ||
        record.x !== source.x || record.z !== source.z || record.r !== source.r ||
        record.source !== source.source)
      throw new Error(`Overlay fixed record drifted: ${record.id}`);
    if (record.fixed !== true || record.optional !== false)
      throw new Error(`Fixed record entered optional space: ${record.id}`);
  }
  if (!snapshot.separation.disjoint || snapshot.separation.overlapIds.length)
    throw new Error('Optional and fixed ids overlap');
  const wreck = BIOMES['wreck-sea'];
  const wreckStatus = SEA_ROUTES['wreck-sea']?.futureScale?.status;
  if (!(wreck && wreck.enabled === false && wreck.mapAvailable === false && wreck.region === null &&
        wreckStatus === 'not-implemented'))
    throw new Error('瓦礫の海 is no longer in the expected unopened state');
  if (!(DEEP_SPOT.open === false && DEEP_SPOT.status === '未開通'))
    throw new Error('浅瀬の深み is no longer in the expected unopened state');
  if (!masks || REQUIRED_MASKS.some(key => typeof masks[key] !== 'function'))
    throw new Error('Existing spawn masks are incomplete');
  return {
    wreckSeaUnopened: true,
    deepSpotUnopened: true,
    mainRouteNoEncounters: true,
    fixedPositionsUnchanged: true,
  };
}

export function createEncounterOverlay({
  seed = DEFAULT_RUNTIME_SEED,
  window = null,
} = {}) {
  if (window && !['x0', 'x1', 'z0', 'z1'].every(k => Number.isFinite(window[k])))
    throw new TypeError('window must provide finite x0/x1/z0/z1');
  const masks = createSpawnMasks();
  const runtime = buildRuntimeEncounterInput({seed, masks});
  const snapshot = readAreaSnapshot(runtime, {area: ALL_AREAS});
  const preserved = verifyContract(snapshot, {seed: runtime.seed, runtime: runtime.spawns},
    runtime.fixedEncounters, masks);
  if (snapshot.seed !== runtime.seed) throw new Error('Snapshot seed drifted from runtime seed');

  const group = new T.Group();
  group.name = ENCOUNTER_OVERLAY_NAME;
  group.visible = false; // 既定はOFF
  group.userData = {
    diagnosticOnly: true, readOnly: true, defaultVisible: false,
    seed: snapshot.seed, version: ENCOUNTER_OVERLAY_VERSION,
  };

  // Optional individuals: only the records already adopted as actual
  // appearances by the runtime adapter (snapshot.optional).
  const optionalRecords = [];
  const optionalDrawn = [];
  for (const record of snapshot.optional.individuals) {
    if (!inWindow(window, record.x, record.z)) continue;
    const y = heightAt(record.x, record.z) + ENCOUNTER_OVERLAY_STYLE.optional.lift;
    const color = record.rank === 'superior'
      ? ENCOUNTER_OVERLAY_STYLE.optional.superior
      : ENCOUNTER_OVERLAY_STYLE.optional.normal;
    const marker = new T.Group();
    marker.name = `任意実出現:${record.rank}:${record.id}`;
    const ring = flatRing(record.x, y, record.z, record.radius, color, {opacity: .92});
    const dot = flatDot(record.x, y, record.z,
      Math.min(ENCOUNTER_OVERLAY_STYLE.optional.dot, record.radius * .35), color, .9);
    marker.add(ring, dot);
    marker.userData = {
      category: 'optional', adopted: true, rank: record.rank, recordId: record.id,
      x: record.x, z: record.z, radius: record.radius,
    };
    group.add(marker);
    const item = deepFreeze({
      id: record.id, category: 'optional', rank: record.rank, kind: record.kind,
      biome: record.biome, x: record.x, z: record.z, y, radius: record.radius,
      style: record.rank === 'superior' ? 'superior-ring+dot' : 'normal-ring+dot',
      color, markerName: marker.name,
    });
    optionalRecords.push(item);
    optionalDrawn.push(marker.name);
  }

  // Fixed encounters: drawn from the separate snapshot.fixed block with their
  // own style (diamond + dashed ring). Sites outside the 3D scene window are
  // kept in the model exactly as read, never moved, and simply not drawn.
  const fixedRecords = [];
  const fixedDrawn = [];
  const fixedOutside = [];
  for (const record of snapshot.fixed.individuals) {
    const visible = inWindow(window, record.x, record.z);
    const y = heightAt(record.x, record.z) + ENCOUNTER_OVERLAY_STYLE.fixed.lift;
    let markerName = null;
    if (visible) {
      const marker = new T.Group();
      markerName = `固定遭遇:${record.source}:${record.id}`;
      marker.name = markerName;
      const ring = flatRing(record.x, y, record.z, record.r,
        ENCOUNTER_OVERLAY_STYLE.fixed.color, {dash: [1.1, .8], opacity: .75});
      const diamond = flatDiamondOutline(record.x, y, record.z,
        ENCOUNTER_OVERLAY_STYLE.fixed.diamond, ENCOUNTER_OVERLAY_STYLE.fixed.color);
      marker.add(ring, diamond);
      marker.userData = {
        category: 'fixed', fixed: true, recordId: record.id,
        x: record.x, z: record.z, r: record.r, source: record.source,
      };
      group.add(marker);
      fixedDrawn.push(markerName);
    } else {
      fixedOutside.push(record.id);
    }
    fixedRecords.push(deepFreeze({
      id: record.id, category: 'fixed', kind: record.kind, x: record.x, z: record.z,
      y, r: record.r, source: record.source, area: record.area, drawn: visible,
      color: ENCOUNTER_OVERLAY_STYLE.fixed.color, markerName,
    }));
  }

  const model = deepFreeze({
    version: ENCOUNTER_OVERLAY_VERSION,
    diagnosticOnly: true,
    readOnly: true,
    defaultVisible: false,
    seed: snapshot.seed,
    runtimeSeed: runtime.runtimeInput.seed,
    snapshotStatus: snapshot.status,
    optional: {
      count: optionalRecords.length,
      snapshotCount: snapshot.optional.count,
      drawn: optionalDrawn.length,
      normal: optionalRecords.filter(r => r.rank === 'normal').length,
      superior: optionalRecords.filter(r => r.rank === 'superior').length,
      candidatesDrawn: 0,
      records: optionalRecords,
    },
    fixed: {
      count: fixedRecords.length,
      snapshotCount: snapshot.fixed.count,
      drawn: fixedDrawn.length,
      outOfViewIds: fixedOutside,
      separate: true,
      records: fixedRecords,
    },
    byArea: {
      shallows: optionalRecords.filter(r => r.biome === 'shallows').length,
      oldPort: optionalRecords.filter(r => r.biome === 'old-port').length,
      wreckSea: optionalRecords.filter(r => r.biome === 'wreck-sea').length,
    },
    preserved: {
      ...preserved,
      unopenedAreas: true,
      fixedEnemies: true,
      spawnsChanged: false,
      gameplayChanged: false,
    },
  });

  function setVisible(visible) {
    group.visible = !!visible;
    return group.visible;
  }

  return Object.freeze({
    version: ENCOUNTER_OVERLAY_VERSION,
    name: ENCOUNTER_OVERLAY_NAME,
    seed: snapshot.seed,
    group,
    model,
    snapshot,
    style: ENCOUNTER_OVERLAY_STYLE,
    setVisible,
    isVisible: () => group.visible,
    state: () => ({visible: group.visible, seed: snapshot.seed}),
  });
}
