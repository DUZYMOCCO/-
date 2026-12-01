import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MELEE_RECIPES,
  GUN_RECIPES,
  createArsenal,
  hasGun,
  activeMeleeDef,
  activeLoadout,
  craftMelee,
  craftGun,
} from '../js/arsenal.mjs';

test('run starts unarmed of guns with only a wooden stick', () => {
  const a = createArsenal();
  assert.equal(a.melee, 'stick');
  assert.deepEqual(a.unlockedMelee, ['stick']);
  assert.deepEqual(a.unlockedGuns, []);
  assert.equal(hasGun(a), false);
  assert.deepEqual(activeLoadout(a), []);
  assert.ok(activeMeleeDef(a).dmgScale < 1);
});

test('crafting melee and guns spends supplies, unlocks progression, and allows free re-equip', () => {
  const a = createArsenal();
  const stock = { scrap: 30, cloth: 5, parts: 20, fuel: 2 };

  // Craft nailed bat
  assert.equal(craftMelee(a, stock, 'bat'), true);
  assert.equal(a.melee, 'bat');
  assert.equal(stock.scrap, 30 - MELEE_RECIPES.bat.cost.scrap);

  // Re-equipping stick is free
  const scrapBefore = stock.scrap;
  assert.equal(craftMelee(a, stock, 'stick'), true);
  assert.equal(a.melee, 'stick');
  assert.equal(stock.scrap, scrapBefore);

  // Craft first gun (pistol)
  assert.equal(craftGun(a, stock, 'pistol'), true);
  assert.equal(hasGun(a), true);
  assert.equal(a.equippedGun, 'pistol');
  assert.deepEqual(activeLoadout(a), ['pistol']);

  // Craft 3 more guns -> loadout caps at 3 slots including equipped
  assert.equal(craftGun(a, stock, 'shotgun'), true);
  assert.equal(craftGun(a, stock, 'rifle'), true);
  assert.equal(craftGun(a, stock, 'magnum'), true);
  assert.equal(activeLoadout(a).length, 3);
  assert.ok(activeLoadout(a).includes('magnum'));

  // Re-equipping pistol brings it into the active 3-slot loadout
  assert.equal(craftGun(a, stock, 'pistol'), true);
  assert.ok(activeLoadout(a).includes('pistol'));
});

test('insufficient supplies or unknown weapon ids fail without mutating stock', () => {
  const a = createArsenal();
  const stock = { scrap: 1, cloth: 0, parts: 0, fuel: 0 };
  assert.equal(craftGun(a, stock, 'pistol'), false);
  assert.equal(craftMelee(a, stock, 'katana'), false);
  assert.equal(craftGun(a, stock, 'laser_cannon'), false);
  assert.deepEqual(stock, { scrap: 1, cloth: 0, parts: 0, fuel: 0 });
  assert.equal(hasGun(a), false);
});
