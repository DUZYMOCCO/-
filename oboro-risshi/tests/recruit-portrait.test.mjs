import test from 'node:test';
import assert from 'node:assert/strict';
import { assignRosterPortraits, recruitPortrait } from '../js/recruit-portrait.js?v=11';
import { createInitialSave, normalizeSave, resolveRosterAfterBattle } from '../js/rules.js?v=6';

test('peer role and face tile survive save/reload and changes to name or rank', () => {
  const saved = createInitialSave();
  const restored = normalizeSave(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(restored.roster.map(recruitPortrait), saved.roster.map(recruitPortrait));
  for (const role of ['archer', 'soldier']) {
    assert.ok(new Set(saved.roster.map(recruitPortrait).filter(p => p.role === role).map(p => p.tile)).size > 1);
  }
  const a = { id: 'example_20', weapon: 'talisman', name: 'First' };
  assert.equal(recruitPortrait(a).role, 'onmyoji');
  assert.deepEqual(recruitPortrait(a), recruitPortrait({ ...a, name: 'Other', survived: 4 }));
});

test('all three twelve-face pools are reachable and story portraits are not replaced', () => {
  for (const weapon of ['bow', 'talisman', 'katana']) {
    const tiles = new Set(Array.from({length: 256}, (_, i) => recruitPortrait({id: 'peer_' + i, weapon}).tile));
    assert.equal(tiles.size, 12);
  }
  for (const id of ['genta', 'sayo', 'toudou', 'mio']) assert.equal(recruitPortrait({id, weapon: 'talisman'}), null);
  assert.equal(recruitPortrait({ id: 'custom', portraitId: 'mio', weapon: 'talisman'}), null);
});

test('all twelve same-role/gender soldiers are visually unique and exhaust base eyes first', () => {
  for (const gender of ['female', 'male']) for (const weapon of ['bow', 'katana', 'talisman']) {
    const source = Array.from({ length: 12 }, (_, i) => ({ id: 'soldier_' + i, weapon, gender }));
    const roster = assignRosterPortraits(source);
    const appearance = roster.map(u => u.appearance);
    assert.equal(new Set(appearance.map(p => [p.tile, p.variant].join(':'))).size, 12);
    const femaleCapacity = weapon === 'talisman' ? 7 : 6;
    const capacity = gender === 'female' ? femaleCapacity : 12 - femaleCapacity;
    const first = assignRosterPortraits(source.slice(0, capacity)).map(u => u.appearance);
    assert.equal(new Set(first.map(p => p.tile)).size, capacity);
    assert.ok(first.every(p => p.variant === 0));
    assert.equal(new Set(appearance.map(p => p.tile)).size, capacity);
    assert.deepEqual(assignRosterPortraits(JSON.parse(JSON.stringify(roster)).reverse()).reverse(), roster);
  }
});

test('casualty and replenishment preserve survivors face and assign a free look', () => {
  const save = createInitialSave();
  const replaced = resolveRosterAfterBattle(save.roster, { [save.roster[1].id]: {alive: false} }, 100);
  assert.equal(replaced.roster.length, 12);
  for (const survivor of replaced.survivors) {
    assert.deepEqual(survivor.appearance, save.roster.find(p => p.id === survivor.id).appearance);
  }
  assert.equal(new Set(replaced.roster.map(p => JSON.stringify(p.appearance))).size, 12);
});
