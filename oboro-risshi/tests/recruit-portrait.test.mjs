import test from 'node:test';
import assert from 'node:assert/strict';
import { assignRosterPortraits, recruitPortrait } from '../js/recruit-portrait.js?v=12';
import { createInitialSave, normalizeSave, resolveRosterAfterBattle } from '../js/rules.js?v=42';
import { isShinobiRole } from '../js/shinobi.js?v=1';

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

test('casualty and shortlist preserve survivors face and assign free candidate looks', () => {
  const save = createInitialSave();
  const replaced = resolveRosterAfterBattle(save.roster, { [save.roster[1].id]: {alive: false} }, 100);
  assert.equal(replaced.roster.length, 11);
  for (const survivor of replaced.survivors) {
    assert.deepEqual(survivor.appearance, save.roster.find(p => p.id === survivor.id).appearance);
  }
  const candidates = replaced.recruitOffers.flatMap(o => o.candidates);
  assert.equal(candidates.length, 3);
  const combined = [...replaced.roster, ...candidates];
  assert.equal(new Set(combined.map(p => p.id)).size, combined.length);
  // Roster faces stay put; candidate faces come from the same roster pools without reusing a non-ninja look.
  const looks = combined.filter(p => !isShinobiRole(p.appearance.role))
    .map(p => `${p.appearance.role}:${p.appearance.tile}:${p.appearance.variant}`);
  assert.equal(new Set(looks).size, looks.length);
  for (const p of candidates) assert.deepEqual(recruitPortrait(p), p.appearance);
});

test('stock fictional identities use their authored gender, preserving explicit custom metadata', () => {
  const fresh = createInitialSave();
  for (const name of ['お菊', 'お梅', 'お松']) {
    const peer = fresh.roster.find(p => p.name === name);
    assert.equal(peer.gender, 'female');
    assert.ok([1, 5, 8, 9, 10, 11].includes(peer.appearance.tile));
  }
  const a = fresh.roster.find(p => p.name === 'お菊');
  const custom = fresh.roster.find(p => p.name === 'お梅');
  const explicit = fresh.roster.find(p => p.name === 'お松');
  const legacy = JSON.parse(JSON.stringify(fresh));
  Object.assign(legacy.roster.find(p => p.id === a.id), {gender: undefined, appearance: {...a.appearance, tile:0}});
  Object.assign(legacy.roster.find(p => p.id === custom.id), {id: 'custom_1', gender: undefined});
  const variant = [0,1,2,3].find(v => !fresh.roster.some(p => p.appearance.role === explicit.appearance.role && p.appearance.tile === 0 && p.appearance.variant === v));
  const maleFace = {...explicit.appearance, tile: 0, variant};
  Object.assign(legacy.roster.find(p => p.id === explicit.id), {gender: 'male', appearance: maleFace});
  const result = normalizeSave(legacy);
  const byId = id => result.roster.find(p => p.id === id);
  assert.equal(byId(a.id).gender, 'female');
  assert.ok([1, 5, 8, 9, 10, 11].includes(byId(a.id).appearance.tile));
  assert.equal(byId('custom_1').gender, undefined);
  assert.deepEqual(byId('custom_1').appearance, custom.appearance);
  assert.equal(byId(explicit.id).gender, 'male');
  assert.deepEqual(byId(explicit.id).appearance, maleFace);
});
