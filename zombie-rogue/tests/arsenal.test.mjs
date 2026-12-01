import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MELEE_RECIPES,
  GUN_RECIPES,
  createArsenal,
  hasGun,
  hasTech,
  unlockTech,
  canCraftTrap,
  canCraftVehicle,
  activeMeleeDef,
  activeRangedDef,
  activeLoadout,
  craftMelee,
  craftGun,
} from '../js/arsenal.mjs';

test('run starts in physical era with only a wooden stick; firearms and explosives are locked', () => {
  const a = createArsenal();
  assert.equal(a.melee, 'stick');
  assert.equal(hasGun(a), false);
  assert.equal(hasTech(a, 'gunsmith'), false);
  assert.equal(hasTech(a, 'ordnance'), false);
  assert.equal(canCraftTrap(a, 'spike'), true);
  assert.equal(canCraftTrap(a, 'mine'), false);
  assert.equal(canCraftVehicle(a, 'bike'), false);
  assert.equal(canCraftVehicle(a, 'tank'), false);

  const rich = { scrap: 50, cloth: 20, parts: 50, fuel: 20 };
  // Cannot craft firearms before gunsmith tech
  assert.equal(craftGun(a, rich, 'pistol'), false);
  assert.equal(craftGun(a, rich, 'rocket'), false);
  // Can craft bow and sport crossbow in early physical era
  assert.equal(craftGun(a, rich, 'bow'), true);
  assert.equal(activeRangedDef(a).silentNoise, 4);
  assert.equal(craftGun(a, rich, 'crossbow'), true);
  assert.equal(activeRangedDef(a).name, 'スポーツクロスボウ');
  assert.deepEqual(activeLoadout(a), ['pistol', 'sniper']);
});

test('unlocking gunsmith then ordnance tech progressively opens firearms, mines, and vehicles', () => {
  const a = createArsenal();
  const stock = { scrap: 80, cloth: 20, parts: 80, fuel: 20 };

  // Cannot skip straight to ordnance without gunsmith
  assert.equal(unlockTech(a, stock, 'ordnance'), false);
  assert.equal(unlockTech(a, stock, 'gunsmith'), true);
  assert.equal(canCraftTrap(a, 'shock'), true);
  assert.equal(canCraftTrap(a, 'mine'), false);
  assert.equal(canCraftVehicle(a, 'bike'), true);
  assert.equal(canCraftVehicle(a, 'tank'), false);

  // Now pistol & rifle can be crafted, rocket still locked
  assert.equal(craftGun(a, stock, 'pistol'), true);
  assert.equal(craftGun(a, stock, 'rifle'), true);
  assert.equal(craftGun(a, stock, 'rocket'), false);

  // Unlock ordnance -> mine, rocket, tank, heli unlocked
  assert.equal(unlockTech(a, stock, 'ordnance'), true);
  assert.equal(canCraftTrap(a, 'mine'), true);
  assert.equal(canCraftVehicle(a, 'tank'), true);
  assert.equal(canCraftVehicle(a, 'heli'), true);
  assert.equal(craftGun(a, stock, 'rocket'), true);
});

test('crafting melee spends supplies, allows free re-equip, and rejects unknown or unaffordable items', () => {
  const a = createArsenal();
  const stock = { scrap: 2, cloth: 1, parts: 0, fuel: 0 };

  assert.equal(craftMelee(a, stock, 'bat'), true);
  assert.equal(activeMeleeDef(a).id, 'bat');
  assert.equal(stock.scrap, 0);
  // Free re-equip
  assert.equal(craftMelee(a, stock, 'stick'), true);
  assert.equal(craftMelee(a, stock, 'bat'), true);
  // Cannot afford katana or unknown
  assert.equal(craftMelee(a, stock, 'katana'), false);
  assert.equal(craftGun(a, stock, 'laser_cannon'), false);
});
