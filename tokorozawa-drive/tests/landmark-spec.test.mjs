import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  LANDMARK_SCHEMA_VERSION,
  validateLandmarkSpec,
  collectReplacedGsiLots,
  isPlaceholderClaimed,
  filterActivePlaceholders,
  matchesAnyDriveway,
} from '../js/landmark-spec.js';
import { SEVEN_SPEC, SEVEN_LOTS, sevenBounds } from '../js/seven-eleven.js';

function hitsAny(x, z, bounds) {
  return bounds.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
}

test('SEVEN_SPEC passes validateLandmarkSpec cleanly', () => {
  const res = validateLandmarkSpec(SEVEN_SPEC);
  assert.equal(res.ok, true, res.errors.join('; '));
  assert.equal(SEVEN_SPEC.schema, LANDMARK_SCHEMA_VERSION);
  assert.ok(SEVEN_LOTS.has(1639));
  assert.ok(SEVEN_LOTS.has(1646));
  const lots = collectReplacedGsiLots([SEVEN_SPEC]);
  assert.equal(lots.has(1639), true);
  assert.equal(lots.has(1646), true);
});

test('validateLandmarkSpec rejects malformed specs', () => {
  assert.equal(validateLandmarkSpec(null).ok, false);
  const bad = {
    schema: 99,
    id: '',
    name: '',
    category: 'unknown',
    center: [NaN, 0],
    footprint: { minX: 10, maxX: 5, minZ: 0, maxZ: 10 },
    replaces: { gsiLots: 'nope' },
  };
  const res = validateLandmarkSpec(bad);
  assert.equal(res.ok, false);
  assert.ok(res.errors.length >= 6);
});

test('placeholder claiming supports houseIds, planBlocks, and spatial footprint overlap', () => {
  const houses = [
    { id: 'ph_10-001_00', blockKey: '10-001', x: 600, z: 100, w: 8, d: 7 },
    { id: 'ph_10-002_00', blockKey: '10-002', x: 650, z: 100, w: 8, d: 7 },
    { id: 'ph_10-003_00', blockKey: '10-003', x: 700, z: 100, w: 8, d: 7 },
    { id: 'ph_10-004_00', blockKey: '10-004', x: 900, z: 300, w: 8, d: 7 },
  ];
  const specs = [
    {
      schema: 1,
      id: 'swap_test',
      name: 'Test Swap',
      category: 'commercial',
      center: [700, 100],
      footprint: { minX: 690, maxX: 710, minZ: 90, maxZ: 110 },
      replaces: {
        gsiLots: [],
        planBlocks: ['10-002'],
        houseIds: ['ph_10-001_00'],
      },
    },
  ];
  assert.equal(isPlaceholderClaimed(houses[0], specs), true);
  assert.equal(isPlaceholderClaimed(houses[1], specs), true);
  assert.equal(isPlaceholderClaimed(houses[2], specs), true);
  assert.equal(isPlaceholderClaimed(houses[3], specs), false);
  const active = filterActivePlaceholders(houses, specs);
  assert.deepEqual(active.map((h) => h.id), ['ph_10-004_00']);
});

test('matchesAnyDriveway detects registered landmark curb-cut openings', () => {
  assert.equal(matchesAnyDriveway(232, 12, [SEVEN_SPEC]), true);
  assert.equal(matchesAnyDriveway(224, 15, [SEVEN_SPEC]), true);
  assert.equal(matchesAnyDriveway(100, 12, [SEVEN_SPEC]), false);
});

test('sevenBounds blocks building and pylon while keeping parking lot and driveway drivable', () => {
  const b = sevenBounds();
  // Solid building and pylon must block
  assert.equal(hitsAny(227, -9, b), true);
  assert.equal(hitsAny(221.2, 11.2, b), true);
  // Open parking lot bays and driveway must remain clear
  assert.equal(hitsAny(227, 4, b), false);
  assert.equal(hitsAny(232, 6, b), false);
  assert.equal(hitsAny(227, 11, b), false);
  assert.equal(hitsAny(232, 14, b), false);
  // Verify GSI lots 1639 and 1646 exist in mihara_1km.json
  const mihara = JSON.parse(fs.readFileSync(new URL('../assets/map/mihara_1km.json', import.meta.url), 'utf8'));
  assert.ok(mihara.b[1639]);
  assert.ok(mihara.b[1646]);
});
