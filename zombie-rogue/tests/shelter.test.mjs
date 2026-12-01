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

test('nomad starts at level 0; tent and shack are camps (not bases); outpost and fortress count as bases', () => {
  const s = createShelterState();
  const stock = { scrap: 50, cloth: 20, parts: 30, fuel: 10 };

  assert.equal(currentShelterDef(s).id, 'none');
  assert.equal(isOfficialBase(s), false);
  assert.equal(restAtShelter(s).rested, false);

  // Lv.1 Tent (camp, not base)
  const lv1 = upgradeShelter(s, stock, 10, -8);
  assert.equal(lv1.id, 'tent');
  assert.equal(s.x, 10);
  assert.equal(s.z, -8);
  assert.equal(isOfficialBase(s), false);

  // Can rest at tent with cooldown
  const r1 = restAtShelter(s);
  assert.equal(r1.rested, true);
  assert.equal(r1.heal, 25);
  assert.equal(restAtShelter(s).rested, false);
  stepShelter(s, 30);
  assert.equal(restAtShelter(s).rested, true);

  // Lv.2 Shack (still camp, not base)
  const lv2 = upgradeShelter(s, stock, 99, 99);
  assert.equal(lv2.id, 'shack');
  assert.equal(s.x, 10); // keeps established coordinates
  assert.equal(isOfficialBase(s), false);

  // Lv.3 Outpost (becomes official base!)
  const lv3 = upgradeShelter(s, stock, 0, 0);
  assert.equal(lv3.id, 'outpost');
  assert.equal(isOfficialBase(s), true);

  // Lv.4 Fortress (max)
  const lv4 = upgradeShelter(s, stock, 0, 0);
  assert.equal(lv4.id, 'fortress');
  assert.equal(isOfficialBase(s), true);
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
  assert.equal(ok.scrap, 5);
  assert.equal(SHELTER_TIERS.length, 5);
});
