import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PONCO_ID, OBTAINABLE_CHASSIS, OBTAINABLE_CHASSIS_IDS, NPC_CHASSIS, NPC_RIVAL,
  ROBOT_IDS, createConvoyState, validateConvoy, acquireChassis, discoverRobot,
  assignRobot, unassignRobot, validateSwap, swapRobots, selectParty,
  selectConvoy, convoyPreview, createConvoyPreview,
} from './convoy-preview.js';

const clone = value => JSON.parse(JSON.stringify(value));

test('catalog has ten obtainable chassis and keeps the rookie red rival as an NPC', () => {
  assert.equal(OBTAINABLE_CHASSIS.length, 10);
  assert.deepEqual(OBTAINABLE_CHASSIS.map(chassis => chassis.chassisNo), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(new Set(OBTAINABLE_CHASSIS_IDS).size, 10);
  assert.ok(OBTAINABLE_CHASSIS.every(chassis => chassis.obtainable === true));
  assert.ok(Object.isFrozen(OBTAINABLE_CHASSIS));
  assert.ok(Object.isFrozen(OBTAINABLE_CHASSIS[0]));

  assert.equal(NPC_CHASSIS.length, 1);
  assert.equal(NPC_RIVAL.id, 'rookie-red-rival');
  assert.equal(NPC_RIVAL.role, 'npc');
  assert.equal(NPC_RIVAL.obtainable, false);
  assert.equal(NPC_RIVAL.chassisNo, null);
  assert.ok(!OBTAINABLE_CHASSIS_IDS.includes(NPC_RIVAL.id));
  assert.ok(!Object.values(OBTAINABLE_CHASSIS).some(chassis => chassis.id === NPC_RIVAL.id));
  assert.ok(ROBOT_IDS.includes(PONCO_ID));
  assert.equal(ROBOT_IDS.length, 4);
});

test('default preview state starts with PONCO driving the buggy in the convoy party', () => {
  const state = createConvoyState();
  assert.deepEqual(state, {
    version: 1,
    acquired: ['buggy'],
    discovered: ['ponco'],
    assignments: {buggy: 'ponco'},
    convoy: ['buggy'],
    party: ['ponco'],
  });
  assert.deepEqual(validateConvoy(state), {ok: true, errors: []});

  const view = convoyPreview(state);
  assert.equal(view.valid, true);
  assert.equal(view.chassis.length, 10);
  assert.ok(!view.chassis.some(chassis => chassis.id === NPC_RIVAL.id));
  assert.ok(view.chassis.every(chassis => chassis.obtainable === undefined));
  assert.equal(view.chassis.filter(chassis => chassis.acquired).length, 1);
  const ponco = view.robots.find(robot => robot.id === PONCO_ID);
  assert.equal(ponco.discovered, true);
  assert.equal(ponco.available, true);
  assert.equal(ponco.assignedChassis, 'buggy');
  assert.equal(ponco.inParty, true);
  assert.equal(view.party.length, 1);
  assert.deepEqual(view.npc.map(row => [row.id, row.role, row.obtainable]),
    [['rookie-red-rival', 'npc', false]]);
});

test('state construction rejects malformed or duplicate starting data', () => {
  assert.throws(() => createConvoyState(null), /options must be an object/);
  assert.throws(() => createConvoyState({acquired: ['buggy', 'buggy']}), /duplicate-acquired:buggy/);
  assert.throws(() => createConvoyState({acquired: ['rookie-red-rival']}), /unobtainable-chassis:rookie-red-rival/);
  assert.throws(() => createConvoyState({acquired: ['no-such-chassis']}), /unknown-chassis/);
  assert.throws(() => createConvoyState({
    acquired: ['buggy', 'light-tank'], discovered: ['ponco', 'owl'],
    assignments: {buggy: 'owl', 'light-tank': 'owl'},
  }), /duplicate-assignment:owl/);
  assert.throws(() => createConvoyState({
    acquired: ['buggy'], assignments: {buggy: 'ponco', 'light-tank': 'owl'},
  }), /chassis-not-acquired:light-tank/);
  assert.throws(() => createConvoyState({
    acquired: ['buggy', 'light-tank'], discovered: ['ponco', 'owl'],
    assignments: {buggy: 'pontco'},
  }), /unknown-robot:pontco/);
  assert.throws(() => createConvoyState({
    acquired: ['buggy'], discovered: ['ponco', 'ponco'],
  }), /duplicate-discovered:ponco/);
});

test('PONCO stays a valid companion even when omitted from discovered or an older list', () => {
  const s = createConvoyState({
    acquired: ['buggy', 'light-tank'],
    discovered: [],
    assignments: {buggy: 'ponco'},
    convoy: ['buggy'],
    party: ['ponco'],
  });
  assert.deepEqual(validateConvoy(s), {ok: true, errors: []});
  assert.equal(convoyPreview(s).robots.find(robot => robot.id === PONCO_ID).available, true);
  assert.equal(discoverRobot(s, 'ponco').changed, false);

  const s2 = createConvoyState({
    acquired: ['buggy', 'light-tank'],
    discovered: ['owl'],
    assignments: {'light-tank': 'owl'},
    convoy: ['light-tank'],
    party: ['owl'],
  });
  const assigned = assignRobot(s2, 'buggy', 'ponco');
  assert.equal(assigned.ok, true);
  assert.equal(assigned.state.assignments.buggy, 'ponco');
  assert.equal(validateConvoy(assigned.state).ok, true);
  assert.equal(selectConvoy(assigned.state, ['buggy', 'light-tank']).ok, true);
  const withBoth = selectConvoy(assigned.state, ['buggy', 'light-tank']).state;
  assert.equal(selectParty(withBoth, ['owl', 'ponco']).ok, true);

  const duplicate = assignRobot(assigned.state, 'light-tank', 'ponco');
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.reason, 'duplicate-assignment');
  assert.equal(duplicate.state, assigned.state);
});

test('chassis acquisition and robot discovery are validated, idempotent and immutable', () => {
  const start = createConvoyState();
  const before = clone(start);

  const acquired = acquireChassis(start, 'light-tank');
  assert.equal(acquired.ok, true);
  assert.equal(acquired.changed, true);
  assert.deepEqual(acquired.state.acquired, ['buggy', 'light-tank']);
  assert.deepEqual(acquireChassis(acquired.state, 'light-tank'), {
    ok: true, changed: false, reason: null, errors: [], state: acquired.state,
  });
  assert.deepEqual(acquireChassis(start, 'light-tank'), acquired);

  const rival = acquireChassis(start, 'rookie-red-rival');
  assert.equal(rival.ok, false);
  assert.equal(rival.reason, 'unobtainable-chassis');
  assert.equal(rival.state, start);
  assert.equal(acquireChassis(start, 'flying-car').reason, 'unknown-chassis');

  const found = discoverRobot(start, 'owl');
  assert.equal(found.ok, true);
  assert.equal(found.changed, true);
  assert.deepEqual(found.state.discovered, ['ponco', 'owl']);
  assert.equal(discoverRobot(found.state, 'owl').changed, false);
  assert.equal(discoverRobot(start, 'npc-pet').reason, 'unknown-robot');
  assert.deepEqual(start, before);
});

test('discovered robots can be assigned once; duplicates and invalid targets are rejected', () => {
  const start = createConvoyState({
    acquired: ['buggy', 'light-tank'],
    discovered: ['ponco', 'owl', 'flint'],
    assignments: {buggy: 'ponco'},
    convoy: ['buggy', 'light-tank'],
  });
  const before = clone(start);

  const assigned = assignRobot(start, 'light-tank', 'owl');
  assert.equal(assigned.ok, true);
  assert.equal(assigned.changed, true);
  assert.equal(assigned.state.assignments['light-tank'], 'owl');
  assert.equal(validateConvoy(assigned.state).ok, true);

  const duplicate = assignRobot(assigned.state, 'buggy', 'owl');
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.reason, 'duplicate-assignment');
  assert.deepEqual(duplicate.errors, ['duplicate-assignment:owl']);
  assert.equal(duplicate.state, assigned.state);

  const same = assignRobot(assigned.state, 'light-tank', 'owl');
  assert.equal(same.ok, true);
  assert.equal(same.changed, false);
  assert.equal(same.state, assigned.state);

  assert.equal(assignRobot(start, 'heavy-tank', 'owl').reason, 'chassis-not-acquired');
  assert.equal(assignRobot(start, 'rookie-red-rival', 'owl').reason, 'unobtainable-chassis');
  assert.equal(assignRobot(start, 'nowhere', 'owl').reason, 'unknown-chassis');
  assert.equal(assignRobot(start, 'light-tank', 'ghost').reason, 'unknown-robot');
  assert.equal(assignRobot(start, 'light-tank', 'rivet').reason, 'robot-not-discovered');

  const replaced = assignRobot(start, 'buggy', 'owl');
  assert.equal(replaced.ok, true);
  assert.equal(replaced.state.assignments.buggy, 'owl');
  assert.deepEqual(replaced.state.party, ['owl']);

  const cleared = unassignRobot(replaced.state, 'buggy');
  assert.equal(cleared.ok, true);
  assert.equal(Object.hasOwn(cleared.state.assignments, 'buggy'), false);
  assert.deepEqual(cleared.state.party, []);
  assert.equal(unassignRobot(cleared.state, 'buggy').changed, false);
  assert.equal(unassignRobot(start, 'heavy-tank').reason, 'chassis-not-acquired');
  assert.equal(unassignRobot(start, 'rookie-red-rival').reason, 'unobtainable-chassis');
  assert.deepEqual(start, before);
});

test('state validation catches duplicate assignments and every orphaned selection', () => {
  const valid = createConvoyState({
    acquired: ['buggy', 'light-tank'],
    discovered: ['ponco', 'owl'],
    assignments: {buggy: 'ponco', 'light-tank': 'owl'},
    convoy: ['buggy', 'light-tank'],
    party: ['ponco', 'owl'],
  });
  assert.equal(validateConvoy(valid).ok, true);
  assert.equal(validateConvoy(null).errors[0], 'state-not-object');
  assert.ok(validateConvoy({...valid, version: 2}).errors.includes('bad-version'));
  assert.ok(validateConvoy({...valid, acquired: [...valid.acquired, 'buggy']}).errors.includes('duplicate-acquired:buggy'));
  assert.ok(validateConvoy({...valid, acquired: [...valid.acquired, 'rookie-red-rival']})
    .errors.includes('unobtainable-chassis:rookie-red-rival'));
  assert.ok(validateConvoy({...valid, discovered: ['ponco', 'unknown']}).errors.includes('unknown-robot:unknown'));
  assert.ok(validateConvoy({...valid, assignments: {buggy: 'ponco', 'light-tank': 'ponco'}})
    .errors.includes('duplicate-assignment:ponco'));
  assert.ok(validateConvoy({...valid, assignments: {buggy: 'ponco', 'heavy-tank': 'owl'}})
    .errors.includes('chassis-not-acquired:heavy-tank'));
  assert.ok(validateConvoy({...valid, assignments: {buggy: 'ponco', 'light-tank': 'rivet'}})
    .errors.includes('robot-not-discovered:rivet'));
  assert.ok(validateConvoy({...valid, convoy: ['buggy', 'heavy-tank']})
    .errors.includes('convoy-not-acquired:heavy-tank'));
  assert.ok(validateConvoy({...valid, convoy: ['buggy', 'buggy']}).errors.includes('duplicate-convoy:buggy'));
  assert.ok(validateConvoy({...valid, convoy: ['buggy', 'rookie-red-rival']})
    .errors.includes('unobtainable-chassis:rookie-red-rival'));
  assert.ok(validateConvoy({...valid, party: ['ponco', 'ponco']}).errors.includes('duplicate-party:ponco'));
  assert.ok(validateConvoy({...valid, party: ['ponco', 'rivet']}).errors.includes('robot-not-discovered:rivet'));
  assert.ok(validateConvoy({...valid, discovered: [...valid.discovered, 'rivet'], party: ['rivet']})
    .errors.includes('party-robot-unassigned:rivet'));
  assert.ok(validateConvoy({...valid, convoy: ['buggy'], party: ['owl']})
    .errors.includes('party-outside-convoy:owl'));
  assert.deepEqual(convoyPreview({...valid, party: ['buggy']}).valid, false);
});

test('swapping assignments between acquired chassis is atomic and validated', () => {
  const start = createConvoyState({
    acquired: ['buggy', 'light-tank', 'medium-tank'],
    discovered: ['ponco', 'owl', 'flint'],
    assignments: {buggy: 'ponco', 'light-tank': 'owl', 'medium-tank': 'flint'},
    convoy: ['buggy', 'light-tank'],
    party: ['ponco', 'owl'],
  });
  const before = clone(start);

  assert.deepEqual(validateSwap(start, 'buggy', 'light-tank'),
    {ok: true, changed: true, reason: null, errors: []});
  const swapped = swapRobots(start, 'buggy', 'light-tank');
  assert.equal(swapped.ok, true);
  assert.equal(swapped.changed, true);
  assert.deepEqual(swapped.state.assignments,
    {buggy: 'owl', 'light-tank': 'ponco', 'medium-tank': 'flint'});
  assert.deepEqual(swapped.state.party, ['ponco', 'owl']);
  assert.equal(validateConvoy(swapped.state).ok, true);
  assert.deepEqual(start, before);

  const emptyTarget = createConvoyState({
    acquired: ['buggy', 'light-tank'],
    discovered: ['ponco', 'owl'],
    assignments: {buggy: 'ponco'},
    convoy: ['buggy', 'light-tank'],
    party: ['ponco'],
  });
  const moved = swapRobots(emptyTarget, 'buggy', 'light-tank');
  assert.equal(moved.ok, true);
  assert.deepEqual(moved.state.assignments, {'light-tank': 'ponco'});
  assert.deepEqual(moved.state.party, ['ponco']);
  assert.equal(swapRobots(emptyTarget, 'light-tank', 'buggy').state.assignments.buggy, undefined);

  const empties = createConvoyState({
    acquired: ['buggy', 'light-tank'], assignments: {}, convoy: ['buggy', 'light-tank'],
  });
  const emptySwap = swapRobots(empties, 'buggy', 'light-tank');
  assert.equal(emptySwap.ok, true);
  assert.equal(emptySwap.changed, false);
  assert.equal(emptySwap.state, empties);

  assert.equal(swapRobots(start, 'buggy', 'buggy').reason, 'same-chassis');
  assert.equal(swapRobots(start, 'buggy', 'heavy-tank').reason, 'chassis-not-acquired');
  assert.equal(swapRobots(start, 'buggy', 'rookie-red-rival').reason, 'unobtainable-chassis');
  assert.equal(swapRobots(start, 'nowhere', 'buggy').reason, 'unknown-chassis');

  const blocked = createConvoyState({
    acquired: ['buggy', 'light-tank'],
    discovered: ['ponco', 'owl'],
    assignments: {buggy: 'ponco', 'light-tank': 'owl'},
    convoy: ['buggy'],
    party: ['ponco'],
  });
  const denied = swapRobots(blocked, 'buggy', 'light-tank');
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'party-outside-convoy');
  assert.equal(denied.state, blocked);
  assert.equal(validateSwap(blocked, 'buggy', 'light-tank').ok, false);

  const otherGarage = swapRobots(blocked, 'light-tank', 'buggy');
  assert.equal(otherGarage.ok, false);
  assert.equal(otherGarage.reason, 'party-outside-convoy');

  const invalid = clone(start);
  invalid.assignments['medium-tank'] = 'ponco';
  assert.equal(validateSwap(invalid, 'buggy', 'light-tank').reason, 'state-invalid');
  assert.equal(swapRobots(invalid, 'buggy', 'light-tank').reason, 'state-invalid');

  const crossGarage = createConvoyState({
    acquired: ['buggy', 'light-tank', 'medium-tank'],
    discovered: ['ponco', 'owl', 'flint'],
    assignments: {buggy: 'ponco', 'light-tank': 'owl', 'medium-tank': 'flint'},
    convoy: ['buggy'],
    party: ['ponco'],
  });
  const garageSwap = swapRobots(crossGarage, 'light-tank', 'medium-tank');
  assert.equal(garageSwap.ok, true);
  assert.deepEqual(garageSwap.state.assignments,
    {buggy: 'ponco', 'light-tank': 'flint', 'medium-tank': 'owl'});
  assert.deepEqual(garageSwap.state.party, ['ponco']);
});

test('party and convoy selection validate membership, discovery and duplicates', () => {
  const base = createConvoyState({
    acquired: ['buggy', 'light-tank', 'medium-tank'],
    discovered: ['owl', 'flint'],
    assignments: {buggy: 'ponco', 'light-tank': 'owl', 'medium-tank': 'flint'},
    convoy: ['buggy', 'light-tank', 'medium-tank'],
    party: ['ponco', 'owl'],
  });
  const before = clone(base);

  const party = selectParty(base, ['owl', 'ponco']);
  assert.equal(party.ok, true);
  assert.deepEqual(party.state.party, ['owl', 'ponco']);
  assert.equal(selectParty(party.state, ['owl', 'ponco']).changed, false);
  assert.equal(selectParty(base, ['ponco', 'ponco']).reason, 'duplicate-party');
  assert.equal(selectParty(base, ['ghost']).reason, 'unknown-robot');
  assert.equal(selectParty(base, ['rivet']).reason, 'robot-not-discovered');
  assert.equal(selectParty(base, 'ponco').reason, 'party-not-array');
  assert.equal(selectParty(base, ['ponco', 'flint']).ok, true);

  const found = discoverRobot(base, 'rivet').state;
  assert.equal(selectParty(found, ['rivet']).reason, 'party-robot-unassigned');

  const reduced = selectParty(base, ['ponco']);
  assert.equal(reduced.ok, true);
  const convoy = selectConvoy(reduced.state, ['buggy']);
  assert.equal(convoy.ok, true);
  assert.deepEqual(convoy.state.convoy, ['buggy']);
  assert.equal(selectParty(convoy.state, ['owl']).reason, 'party-outside-convoy');

  assert.equal(selectConvoy(base, ['buggy']).reason, 'party-outside-convoy');
  assert.equal(selectConvoy(reduced.state, ['buggy', 'buggy']).reason, 'duplicate-convoy');
  assert.equal(selectConvoy(reduced.state, ['heavy-tank']).reason, 'convoy-not-acquired');
  assert.equal(selectConvoy(reduced.state, ['nowhere']).reason, 'unknown-chassis');
  assert.equal(selectConvoy(reduced.state, ['rookie-red-rival']).reason, 'unobtainable-chassis');
  assert.equal(selectConvoy(reduced.state, 'buggy').reason, 'convoy-not-array');

  const garageOnly = selectConvoy(reduced.state, ['buggy', 'light-tank']);
  assert.equal(garageOnly.ok, true);
  assert.deepEqual(garageOnly.state.convoy, ['buggy', 'light-tank']);
  assert.deepEqual(base, before);
});

test('preview facade commits only successful actions and exposes detached snapshots', () => {
  const preview = createConvoyPreview();
  assert.equal(preview.validate().ok, true);
  assert.equal(preview.preview().chassis.length, 10);

  const denied = preview.acquire('rookie-red-rival');
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'unobtainable-chassis');
  assert.deepEqual(preview.getState().acquired, ['buggy']);

  assert.equal(preview.acquire('light-tank').ok, true);
  assert.equal(preview.discover('owl').ok, true);
  assert.equal(preview.assign('light-tank', 'owl').ok, true);
  assert.equal(preview.assign('buggy', 'owl').reason, 'duplicate-assignment');
  assert.equal(preview.getState().assignments['light-tank'], 'owl');
  assert.equal(preview.getState().assignments.buggy, 'ponco');

  assert.equal(preview.selectParty(['ponco', 'owl']).ok, true);
  assert.equal(preview.validateSwap('buggy', 'light-tank').ok, true);
  assert.equal(preview.swap('buggy', 'light-tank').ok, true);
  assert.deepEqual(preview.getState().assignments, {buggy: 'owl', 'light-tank': 'ponco'});
  assert.deepEqual(preview.getState().party, ['ponco', 'owl']);

  const blockedConvoy = preview.selectConvoy(['buggy']);
  assert.equal(blockedConvoy.ok, false);
  assert.equal(blockedConvoy.reason, 'party-outside-convoy');
  assert.equal(preview.getState().convoy.length, 2);

  assert.equal(preview.selectParty([]).ok, true);
  assert.equal(preview.selectConvoy(['buggy']).ok, true);
  assert.deepEqual(preview.preview().convoy, ['buggy']);

  const snapshot = preview.getState();
  snapshot.acquired.push('heavy-tank');
  snapshot.assignments.buggy = 'ghost';
  assert.ok(!preview.getState().acquired.includes('heavy-tank'));
  assert.equal(preview.getState().assignments.buggy, 'owl');

  const view = preview.preview();
  view.convoy.push('heavy-tank');
  view.chassis[0].acquired = false;
  assert.deepEqual(preview.preview().convoy, ['buggy']);
  assert.equal(preview.preview().chassis[0].acquired, true);

  const failed = preview.assign('buggy', 'rivet');
  assert.equal(failed.ok, false);
  assert.deepEqual(failed.state, preview.getState());
});

test('a full assignment, selection and swap sequence leaves every input untouched', () => {
  let state = createConvoyState({
    acquired: ['buggy'],
    discovered: ['ponco'],
    assignments: {buggy: 'ponco'},
    convoy: ['buggy'],
    party: ['ponco'],
  });
  const originals = [];
  const step = result => {
    originals.push(clone(state));
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(validateConvoy(result.state).ok, true);
    state = result.state;
  };

  step(acquireChassis(state, 'light-tank'));
  step(acquireChassis(state, 'medium-tank'));
  step(discoverRobot(state, 'owl'));
  step(discoverRobot(state, 'flint'));
  step(assignRobot(state, 'light-tank', 'owl'));
  step(assignRobot(state, 'medium-tank', 'flint'));
  step(selectConvoy(state, ['buggy', 'light-tank']));
  step(selectParty(state, ['ponco', 'owl']));
  step(swapRobots(state, 'buggy', 'light-tank'));
  step(unassignRobot(state, 'medium-tank'));
  step(selectParty(state, ['ponco']));
  step(selectConvoy(state, ['light-tank']));

  assert.deepEqual(state.assignments, {buggy: 'owl', 'light-tank': 'ponco'});
  assert.deepEqual(state.convoy, ['light-tank']);
  assert.deepEqual(state.party, ['ponco']);
  for (const original of originals) assert.equal(typeof original, 'object');
  const earlier = createConvoyState();
  const earlierBefore = clone(earlier);
  acquireChassis(earlier, 'heavy-tank');
  discoverRobot(earlier, 'owl');
  assignRobot(earlier, 'buggy', 'owl');
  selectParty(earlier, []);
  assert.deepEqual(earlier, earlierBefore);
});

test('save and reload keeps a second robot assigned, discovered and in the party', () => {
  const preview = createConvoyPreview();
  assert.equal(preview.acquire('light-tank').ok, true);
  assert.equal(preview.discover('owl').ok, true);
  assert.equal(preview.assign('light-tank', 'owl').ok, true);
  assert.equal(preview.selectParty(['ponco', 'owl']).ok, true);

  const before = preview.getState();
  const saved = JSON.stringify(before);
  const parsed = JSON.parse(saved);
  const reloaded = createConvoyState(parsed);
  assert.deepEqual(reloaded, before);
  assert.deepEqual(validateConvoy(reloaded), {ok: true, errors: []});
  assert.deepEqual(reloaded.acquired, ['buggy', 'light-tank']);
  assert.deepEqual(reloaded.discovered, ['ponco', 'owl']);
  assert.deepEqual(reloaded.assignments, {buggy: 'ponco', 'light-tank': 'owl'});
  assert.deepEqual(reloaded.convoy, ['buggy', 'light-tank']);
  assert.deepEqual(reloaded.party, ['ponco', 'owl']);

  const view = convoyPreview(reloaded);
  assert.equal(view.valid, true);
  const owl = view.robots.find(robot => robot.id === 'owl');
  assert.equal(owl.discovered, true);
  assert.equal(owl.available, true);
  assert.equal(owl.assignedChassis, 'light-tank');
  assert.equal(owl.inParty, true);
  const ponco = view.robots.find(robot => robot.id === PONCO_ID);
  assert.equal(ponco.assignedChassis, 'buggy');
  assert.equal(ponco.inParty, true);

  const reloadedPreview = createConvoyPreview(parsed);
  assert.equal(reloadedPreview.validate().ok, true);
  const swapped = reloadedPreview.swap('buggy', 'light-tank');
  assert.equal(swapped.ok, true);
  assert.deepEqual(reloadedPreview.getState().assignments,
    {buggy: 'owl', 'light-tank': 'ponco'});
  assert.deepEqual(reloadedPreview.getState().party, ['ponco', 'owl']);
});
