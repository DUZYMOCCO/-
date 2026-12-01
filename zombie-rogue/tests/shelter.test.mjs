import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHELTER_TIERS,
  createShelterState,
  currentShelterDef,
  nextShelterDef,
  isOfficialBase,
  upgradeShelter,
  restAtShelter,
  stepShelter,
} from '../js/shelter.mjs';

test('8-stage shelter ladder keeps Lv.0-4 as camps and promotes Lv.5-7 to official bases', () => {
  const s = createShelterState();
  const stock = { scrap: 100, cloth: 30, parts: 50, fuel: 20 };

  assert.equal(SHELTER_TIERS.length, 8);
  assert.equal(currentShelterDef(s).id, 'none');
  assert.equal(isOfficialBase(s), false);
  assert.equal(restAtShelter(s).rested, false);

  // Lv.1..4: campfire -> tent -> lean_to -> shack (all non-base camps)
  const campIds = ['campfire', 'tent', 'lean_to', 'shack'];
  for (let i = 0; i < campIds.length; i++) {
    const res = upgradeShelter(s, stock, 10, -8);
    assert.equal(res.id, campIds[i]);
    assert.equal(s.x, 10);
    assert.equal(s.z, -8);
    assert.equal(isOfficialBase(s), false);
  }

  // Rest works at camp and respects cooldown
  const r1 = restAtShelter(s);
  assert.equal(r1.rested, true);
  assert.equal(r1.heal, 55);
  assert.equal(restAtShelter(s).rested, false);
  stepShelter(s, 30);
  assert.equal(restAtShelter(s).rested, true);

  // Lv.5..7: outpost -> bastion -> fortress (official bases!)
  const baseIds = ['outpost', 'bastion', 'fortress'];
  for (const id of baseIds) {
    const res = upgradeShelter(s, stock, 0, 0);
    assert.equal(res.id, id);
    assert.equal(isOfficialBase(s), true);
  }

  assert.equal(nextShelterDef(s), null);
  assert.equal(upgradeShelter(s, stock, 0, 0), false);
});

test('upgradeShelter refuses short supplies or invalid coords without mutating state', () => {
  const s = createShelterState();
  const poor = { scrap: 0, cloth: 0, parts: 0, fuel: 0 };
  assert.equal(upgradeShelter(s, poor, 1, 1), false);
  assert.equal(s.level, 0);

  const ok = { scrap: 5, cloth: 5, parts: 0, fuel: 0 };
  assert.equal(upgradeShelter(s, ok, Number.NaN, 0), false);
  assert.equal(s.level, 0);
  assert.equal(ok.cloth, 5);
});
