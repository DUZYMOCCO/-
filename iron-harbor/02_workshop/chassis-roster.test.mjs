import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  CHASSIS_ROSTER, DISCOVERY_PHASES, ADAPTERS, ADAPTER_IDS, ACQUISITION_RULES,
  GARAGE_BAY_COUNT, GARAGE_BAYS, garageBayRoster,
  canDiscoverChassis, discoverChassis, discoverableChassis, adapterStatus
} from './chassis-roster.js';
import {CHASSIS, createWorkshop, validWorkshop, encodeWorkshop, decodeWorkshop} from './workshop.js';

const ids = Object.keys(CHASSIS_ROSTER);
const idAt = n => ids.find(id => CHASSIS_ROSTER[id].rosterNumber === n);
const storyIds = ids
  .filter(id => CHASSIS_ROSTER[id].discovery.phase === 'story')
  .sort((a, b) => CHASSIS_ROSTER[a].discovery.order - CHASSIS_ROSTER[b].discovery.order);
const explorationIds = ids
  .filter(id => CHASSIS_ROSTER[id].discovery.phase === 'exploration')
  .sort((a, b) => CHASSIS_ROSTER[a].rosterNumber - CHASSIS_ROSTER[b].rosterNumber);

function collectInOrder(start, phase, order) {
  let discovered = start;
  for (const id of order) {
    assert.equal(canDiscoverChassis(discovered, id, phase), true, `${id} should be discoverable in ${phase}`);
    const before = discovered;
    const snapshot = [...before];
    const next = discoverChassis(before, id, phase);
    assert.deepEqual(before, snapshot, 'previous discovery list must not mutate');
    assert.notEqual(next, before);
    discovered = next;
  }
  return discovered;
}

function walk(value, fn, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  fn(value);
  for (const child of Object.values(value)) walk(child, fn, seen);
}

test('ten fixed numbered fictional chassis are exposed as frozen pure data', () => {
  assert.equal(ids.length, 10);
  assert.deepEqual(ids.map(id => CHASSIS_ROSTER[id].rosterNumber).sort((a, b) => a - b),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const expected = [
    [1, 'バギー', 'buggy', 'wheels'],
    [2, '砲台付き重車両', 'wheeled-turreted-heavy', 'wheels'],
    [3, '小型軽量戦車', 'small-tracked-tank', 'tracks'],
    [4, '輸送装甲車', 'armored-transport', 'wheels'],
    [5, 'ミサイル車両', 'missile-carrier', 'wheels'],
    [6, 'スナイパー戦車', 'fast-light-stealth-sniper', 'wheels'],
    [7, '中型戦車', 'standard-medium-tank', 'tracks'],
    [8, '水陸両用車', 'amphibious', 'wheels'],
    [9, 'ドリル戦車', 'drill', 'tracks'],
    [10, '大型戦車', 'heavy-finale', 'tracks']
  ];
  for (const [number, label, archetype, drive] of expected) {
    const id = idAt(number);
    const row = CHASSIS_ROSTER[id];
    assert.equal(row.id, id);
    assert.equal(row.label, label);
    assert.equal(row.archetype, archetype);
    assert.equal(row.drive, drive);
  }
  assert.equal(new Set(ids.map(id => CHASSIS_ROSTER[id].label)).size, 10);
  walk(CHASSIS_ROSTER, value => assert.ok(Object.isFrozen(value), 'registry tree must be frozen'));
  walk(ACQUISITION_RULES, value => assert.ok(Object.isFrozen(value), 'rules tree must be frozen'));
  walk(ADAPTERS, value => assert.ok(Object.isFrozen(value), 'adapter table must be frozen'));
});

test('story phase keeps the fixed order buggy, wheeled turret heavy, small tracked tank', () => {
  assert.deepEqual(storyIds.map(id => CHASSIS_ROSTER[id].rosterNumber), [1, 2, 3]);
  for (const [index, id] of storyIds.entries()) {
    const d = CHASSIS_ROSTER[id].discovery;
    assert.equal(d.phase, 'story');
    assert.equal(d.order, index + 1);
    assert.equal(d.anyOrder, false);
    assert.equal(d.optional, false);
    assert.equal(d.mandatory, true);
  }
  const [first, second, third] = storyIds;
  assert.equal(canDiscoverChassis([], first, 'story'), true);
  assert.equal(canDiscoverChassis([], second, 'story'), false);
  assert.equal(canDiscoverChassis([], third, 'story'), false);
  assert.equal(canDiscoverChassis([first], third, 'story'), false);
  assert.equal(canDiscoverChassis([], first, 'exploration'), false);
  assert.equal(canDiscoverChassis([], first, 'finale'), false);
  const done = collectInOrder([], 'story', storyIds);
  assert.deepEqual(done, storyIds);
  assert.equal(canDiscoverChassis(done, first, 'story'), false);
  assert.equal(canDiscoverChassis(done, second, 'story'), false);
});

test('exploration phase offers six optional fixed discoveries in any order', () => {
  assert.deepEqual(explorationIds.map(id => CHASSIS_ROSTER[id].rosterNumber), [4, 5, 6, 7, 8, 9]);
  for (const id of explorationIds) {
    const d = CHASSIS_ROSTER[id].discovery;
    assert.equal(d.phase, 'exploration');
    assert.equal(d.order, null);
    assert.equal(d.anyOrder, true);
    assert.equal(d.optional, true);
    assert.equal(d.mandatory, false);
    assert.equal(canDiscoverChassis([], id, 'story'), false);
  }
  assert.deepEqual(discoverableChassis([], 'exploration'), explorationIds);
  const orders = [
    explorationIds,
    [...explorationIds].reverse(),
    [explorationIds[2], explorationIds[0], explorationIds[5], explorationIds[1], explorationIds[4], explorationIds[3]]
  ];
  for (const order of orders) {
    const done = collectInOrder([], 'exploration', order);
    assert.deepEqual([...done].sort(), [...explorationIds].sort());
    assert.deepEqual(discoverableChassis(done, 'exploration'), []);
  }
  // Any one exploration chassis can be taken alone without gating the others.
  for (const id of explorationIds) {
    const one = discoverChassis([], id, 'exploration');
    assert.deepEqual(discoverableChassis(one, 'exploration'), explorationIds.filter(other => other !== id));
  }
});

test('finale chassis is an optional, fuel-hungry heavy option after the story', () => {
  const finaleId = idAt(10);
  const row = CHASSIS_ROSTER[finaleId];
  assert.equal(row.label, '大型戦車');
  assert.equal(row.drive, 'tracks');
  assert.equal(row.archetype, 'heavy-finale');
  assert.equal(row.discovery.phase, 'finale');
  assert.equal(row.discovery.order, null);
  assert.equal(row.discovery.anyOrder, false);
  assert.equal(row.discovery.optional, true);
  assert.equal(row.discovery.mandatory, false);
  assert.ok(row.fuelDraw > Math.max(...ids.filter(id => id !== finaleId).map(id => CHASSIS_ROSTER[id].fuelDraw)));
  assert.equal(ACQUISITION_RULES.finale.mandatory, false);

  const storyDone = collectInOrder([], 'story', storyIds);
  assert.equal(canDiscoverChassis([], finaleId, 'finale'), false);
  assert.equal(canDiscoverChassis(storyDone, finaleId, 'story'), false);
  assert.equal(canDiscoverChassis(storyDone, finaleId, 'exploration'), false);
  assert.equal(canDiscoverChassis(storyDone, finaleId, 'finale'), true);

  const explorationDone = collectInOrder(storyDone, 'exploration', explorationIds);
  assert.ok(discoverableChassis(explorationDone, 'finale').includes(finaleId));
  assert.deepEqual(discoverChassis(explorationDone, finaleId, 'finale'), [...explorationDone, finaleId]);
  // Exploration is complete without the finale option; it is never a required key.
  assert.equal(explorationDone.includes(finaleId), false);
});

test('no procedural chassis drops; randomness stays on parts and upgrades keep the starter viable', () => {
  assert.equal(ACQUISITION_RULES.chassis.discovery, 'fixed');
  assert.equal(ACQUISITION_RULES.chassis.proceduralDrops, false);
  assert.equal(ACQUISITION_RULES.chassis.dropTable, null);
  assert.equal(ACQUISITION_RULES.parts.discovery, 'random');
  assert.equal(ACQUISITION_RULES.parts.modifiers, 'random');
  assert.equal(ACQUISITION_RULES.upgrades.starterId, 'buggy');
  assert.equal(ACQUISITION_RULES.upgrades.applyToAllChassis, true);
  assert.equal(ACQUISITION_RULES.upgrades.starterViableThroughFinale, true);
  assert.equal(CHASSIS_ROSTER.buggy.discovery.phase, 'story');
  assert.equal(CHASSIS_ROSTER.buggy.discovery.order, 1);
  assert.equal(CHASSIS_ROSTER.buggy.discovery.mandatory, true);
  walk(CHASSIS_ROSTER, value => {
    for (const key of Object.keys(value)) {
      assert.doesNotMatch(key, /dropWeight|dropChance|dropRate/i);
    }
  });
});

test('water and underground adapters fit every chassis while specialists retain advantage', () => {
  for (const id of ids) {
    for (const adapterId of ADAPTER_IDS) {
      const status = adapterStatus(id, adapterId);
      assert.equal(status.fits, true, `${id} must accept ${adapterId}`);
      assert.equal(CHASSIS_ROSTER[id].adapters[adapterId].fits, true);
      assert.equal(status.rating, CHASSIS_ROSTER[id].adapters[adapterId].rating);
      assert.ok(Number.isFinite(status.rating) && status.rating > 0);
    }
  }
  assert.deepEqual(ADAPTER_IDS, ['water', 'underground']);
  assert.equal(ADAPTERS.water.specialist, 'amphibious');
  assert.equal(ADAPTERS.underground.specialist, 'drill');

  for (const adapterId of ['water', 'underground']) {
    const specialist = ADAPTERS[adapterId].specialist;
    const ranking = ids.map(id => [id, adapterStatus(id, adapterId).rating]).sort((a, b) => b[1] - a[1]);
    assert.equal(ranking[0][0], specialist);
    assert.ok(ranking[0][1] > ranking[1][1], `${specialist} must keep its ${adapterId} advantage`);
    for (const id of ids) {
      const status = adapterStatus(id, adapterId);
      assert.equal(status.specialist, id === specialist);
      if (id !== specialist) assert.equal(status.rating, ADAPTERS[adapterId].standardRating);
    }
  }
  // A specialist gains its advantage only in its own domain.
  assert.equal(adapterStatus('amphibious', 'underground').rating, ADAPTERS.underground.standardRating);
  assert.equal(adapterStatus('drill', 'water').rating, ADAPTERS.water.standardRating);
  assert.equal(adapterStatus('unknown', 'water'), null);
  assert.equal(adapterStatus('buggy', 'unknown'), null);
});

test('discovery helpers reject bad input without mutating the input list', () => {
  const original = Object.freeze(['buggy']);
  assert.equal(canDiscoverChassis(original, 'buggy', 'story'), false);
  assert.equal(canDiscoverChassis(original, 'unknown', 'story'), false);
  assert.equal(canDiscoverChassis(original, 'wheeled-turret-heavy', 'unknown-phase'), false);
  assert.equal(canDiscoverChassis('buggy', 'buggy', 'story'), false);
  assert.equal(canDiscoverChassis(['buggy', 'buggy'], 'wheeled-turret-heavy', 'story'), false);
  assert.equal(discoverChassis(original, 'buggy', 'story'), original);
  assert.deepEqual(discoverableChassis(['bad'], 'story'), []);
  assert.deepEqual(discoverableChassis([], 'bad'), []);
  assert.deepEqual(original, ['buggy']);
  assert.equal(DISCOVERY_PHASES.story.fixedOrder, true);
  assert.equal(DISCOVERY_PHASES.exploration.fixedOrder, false);
  assert.equal(DISCOVERY_PHASES.finale.fixedOrder, false);
});

test('registry adds no weapon or physics fields and leaves existing save data untouched', () => {
  walk(CHASSIS_ROSTER, value => {
    if (Array.isArray(value)) return;
    for (const key of Object.keys(value)) {
      assert.doesNotMatch(key, /weapon|projectile|damage|penetration|physics|fireRate|speed|accel/i);
    }
  });
  const state = createWorkshop();
  assert.equal(state.version, 2);
  assert.deepEqual(state.garage, ['cart']);
  assert.equal(validWorkshop(state), true);
  assert.deepEqual(decodeWorkshop(encodeWorkshop(state)), state);
  assert.deepEqual(Object.keys(CHASSIS).sort(), ['cart', 'skiff']);
  for (const id of ids) assert.equal(Object.hasOwn(CHASSIS, id), false);
});

test('ten unique physical garage bays exist from the start and hide empty silhouettes and names', () => {
  assert.equal(GARAGE_BAY_COUNT, 10);
  assert.equal(GARAGE_BAYS.length, 10);
  assert.deepEqual(GARAGE_BAYS.map(bay => bay.slot), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(GARAGE_BAYS.map(bay => bay.bayNumber), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(new Set(GARAGE_BAYS.map(bay => bay.id)).size, 10);
  assert.equal(new Set(GARAGE_BAYS.map(bay => bay.bayNumber)).size, 10);
  walk(GARAGE_BAYS, value => assert.ok(Object.isFrozen(value), 'physical bays must be frozen'));

  const empty = garageBayRoster([]);
  assert.equal(empty.length, 10);
  walk(empty, value => assert.ok(Object.isFrozen(value), 'render-facing empty bays must be frozen'));
  const emptyJson = JSON.stringify(empty);
  for (const [index, bay] of GARAGE_BAYS.entries()) {
    const entry = empty[index];
    assert.deepEqual(
      {id: entry.id, bayNumber: entry.bayNumber, slot: entry.slot},
      bay
    );
    assert.equal(entry.occupied, false);
    assert.equal(entry.chassisId, null);
    assert.equal(entry.label, null);
    assert.equal(entry.silhouette, null);
    assert.deepEqual(Object.keys(entry).sort(),
      ['bayNumber', 'chassisId', 'id', 'label', 'occupied', 'silhouette', 'slot']);
  }
  for (const id of ids) {
    const row = CHASSIS_ROSTER[id];
    assert.equal(emptyJson.includes(row.label), false, `empty bay exposes ${id} label`);
    assert.equal(emptyJson.includes(row.archetype), false, `empty bay exposes ${id} silhouette`);
    assert.equal(emptyJson.includes(id), false, `empty bay exposes ${id} id`);
  }
  // Unknown ids never turn the ten fixed bays into eleven.
  const withUnknown = garageBayRoster(['unknown', 'unknown']);
  assert.equal(withUnknown.length, 10);
  assert.equal(withUnknown.every(entry => entry.occupied === false), true);
});

test('discovered ids occupy only their matching roster-number bay; unknowns and duplicates add no spaces', () => {
  const listed = Object.freeze([
    'heavy-finale', 'unknown', 'buggy', 'heavy-finale', 'sniper', null, 7, 'armored-transport'
  ]);
  const before = [...listed];
  const layout = garageBayRoster(listed);
  assert.deepEqual(listed, before, 'caller list must not mutate');
  assert.equal(layout.length, 10);
  assert.equal(new Set(layout.map(entry => entry.id)).size, 10);
  assert.equal(new Set(layout.map(entry => entry.bayNumber)).size, 10);
  const occupied = layout.filter(entry => entry.occupied);
  assert.deepEqual(
    occupied.map(entry => [entry.bayNumber, entry.chassisId]),
    [[1, 'buggy'], [4, 'armored-transport'], [6, 'sniper'], [10, 'heavy-finale']]
  );
  for (const entry of occupied) {
    const row = CHASSIS_ROSTER[entry.chassisId];
    assert.equal(entry.bayNumber, row.rosterNumber);
    assert.equal(entry.slot, row.rosterNumber - 1);
    assert.equal(entry.label, row.label);
    assert.equal(entry.silhouette, row.archetype);
  }
  for (const entry of layout.filter(entry => !entry.occupied)) {
    assert.equal(entry.chassisId, null);
    assert.equal(entry.label, null);
    assert.equal(entry.silhouette, null);
  }
  // Bays are fixed positions, not a compacted list of acquired vehicles.
  assert.equal(layout[1].occupied, false);
  assert.equal(layout[6].occupied, false);
  assert.equal(layout[5].chassisId, 'sniper');
  walk(layout, value => assert.ok(Object.isFrozen(value), 'layout must be frozen'));
  for (const invalid of [null, undefined, 'buggy', {0: 'buggy', length: 1}]) {
    const empty = garageBayRoster(invalid);
    assert.equal(empty.length, 10);
    assert.equal(empty.every(entry => entry.occupied === false), true);
  }
});

test('all ten acquired vehicles fill all ten bays with their own label and silhouette', () => {
  let discovered = collectInOrder([], 'story', storyIds);
  discovered = collectInOrder(discovered, 'exploration', explorationIds);
  discovered = discoverChassis(discovered, idAt(10), 'finale');
  assert.equal(discovered.length, 10);

  const layout = garageBayRoster([...discovered, 'unknown', discovered[0]]);
  assert.equal(layout.length, 10);
  assert.equal(layout.every(entry => entry.occupied === true), true);
  assert.equal(new Set(layout.map(entry => entry.chassisId)).size, 10);
  assert.deepEqual(
    [...layout.map(entry => entry.chassisId)].sort(),
    [...ids].sort()
  );
  for (const [slot, entry] of layout.entries()) {
    const row = CHASSIS_ROSTER[idAt(slot + 1)];
    assert.equal(entry.slot, slot);
    assert.equal(entry.bayNumber, slot + 1);
    assert.equal(entry.chassisId, row.id);
    assert.equal(entry.label, row.label);
    assert.equal(entry.silhouette, row.archetype);
  }
  walk(layout, value => assert.ok(Object.isFrozen(value), 'full layout must be frozen'));
});
