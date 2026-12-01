import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MELEE_RECIPES,
  GUN_RECIPES,
  createArsenal,
  currentTier,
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
  MAX_WEAPON_UPGRADE,
  weaponLevel,
  weaponUpgradeMul,
  weaponUpgradeCost,
  upgradeWeapon,
} from '../js/arsenal.mjs';

test('Tier 0 starts with wooden stick, nailed bat, handmade bow, and spikes only', () => {
  const a = createArsenal();
  assert.equal(currentTier(a), 0);
  assert.equal(a.melee, 'stick');
  assert.equal(hasGun(a), false);
  assert.equal(canCraftTrap(a, 'spike'), true);
  assert.equal(canCraftTrap(a, 'decoy'), false);
  assert.equal(canCraftTrap(a, 'shock'), false);
  assert.equal(canCraftTrap(a, 'mine'), false);
  assert.equal(canCraftVehicle(a, 'bike'), false);

  const rich = { scrap: 100, cloth: 50, parts: 100, fuel: 50 };
  // Tier 1+ locked
  assert.equal(craftGun(a, rich, 'crossbow'), false);
  assert.equal(craftGun(a, rich, 'pipe_pistol'), false);
  assert.equal(craftMelee(a, rich, 'hammer'), false);
  // Tier 0 allowed
  assert.equal(craftMelee(a, rich, 'bat'), true);
  assert.equal(craftGun(a, rich, 'bow'), true);
  assert.equal(activeRangedDef(a).silentNoise, 4);
});

test('six-tier ladder enforces sequential unlocks from workshop -> pipe guns -> gunsmith -> military -> ordnance', () => {
  const a = createArsenal();
  const stock = { scrap: 200, cloth: 50, parts: 200, fuel: 50 };

  // Cannot skip tiers
  assert.equal(unlockTech(a, stock, 'pipe_arms'), false);
  assert.equal(unlockTech(a, stock, 'gunsmith'), false);
  assert.equal(unlockTech(a, stock, 'military'), false);
  assert.equal(unlockTech(a, stock, 'ordnance'), false);

  // Tier 1: workshop -> crossbow, hammer, decoy
  assert.equal(unlockTech(a, stock, 'workshop'), true);
  assert.equal(currentTier(a), 1);
  assert.equal(craftGun(a, stock, 'crossbow'), true);
  assert.equal(craftMelee(a, stock, 'hammer'), true);
  assert.equal(canCraftTrap(a, 'decoy'), true);
  assert.equal(craftGun(a, stock, 'pipe_pistol'), false);

  // Tier 2: pipe_arms -> pipe_pistol, pipe_shotgun, shock coil
  assert.equal(unlockTech(a, stock, 'pipe_arms'), true);
  assert.equal(currentTier(a), 2);
  assert.equal(craftGun(a, stock, 'pipe_pistol'), true);
  assert.equal(craftGun(a, stock, 'pipe_shotgun'), true);
  assert.equal(canCraftTrap(a, 'shock'), true);
  assert.ok(GUN_RECIPES.pipe_pistol.dmgScale < 1);
  assert.equal(craftGun(a, stock, 'pistol'), false);

  // Tier 3: gunsmith -> katana, pistol, shotgun, rifle, bike
  assert.equal(unlockTech(a, stock, 'gunsmith'), true);
  assert.equal(currentTier(a), 3);
  assert.equal(craftMelee(a, stock, 'katana'), true);
  assert.equal(craftGun(a, stock, 'pistol'), true);
  assert.equal(craftGun(a, stock, 'rifle'), true);
  assert.equal(canCraftVehicle(a, 'bike'), true);
  assert.equal(craftGun(a, stock, 'sniper'), false);
  assert.equal(canCraftTrap(a, 'mine'), false);

  // Tier 4: military -> magnum, sniper, mine
  assert.equal(unlockTech(a, stock, 'military'), true);
  assert.equal(currentTier(a), 4);
  assert.equal(craftGun(a, stock, 'magnum'), true);
  assert.equal(craftGun(a, stock, 'sniper'), true);
  assert.equal(canCraftTrap(a, 'mine'), true);
  assert.equal(canCraftVehicle(a, 'tank'), false);

  // Tier 5: ordnance -> rocket, tank, heli
  assert.equal(unlockTech(a, stock, 'ordnance'), true);
  assert.equal(currentTier(a), 5);
  assert.equal(craftGun(a, stock, 'rocket'), true);
  assert.equal(canCraftVehicle(a, 'tank'), true);
  assert.equal(canCraftVehicle(a, 'heli'), true);
  assert.equal(hasTech(a, 'ordnance'), true);
  assert.ok(activeLoadout(a).includes('rocket'));
});

test('free re-equip works and unaffordable or unknown recipes leave stock untouched', () => {
  const a = createArsenal();
  const stock = { scrap: 2, cloth: 1, parts: 0, fuel: 0 };
  assert.equal(craftMelee(a, stock, 'bat'), true);
  assert.equal(activeMeleeDef(a).id, 'bat');
  assert.equal(stock.scrap, 0);
  assert.equal(craftMelee(a, stock, 'stick'), true);
  assert.equal(craftMelee(a, stock, 'bat'), true);
  assert.equal(craftGun(a, stock, 'unknown_gun'), false);
});

test('starter weapons can be upgraded up to +10 and scale strongly enough to stay viable', () => {
  const a = createArsenal();
  const stock = { scrap: 200, cloth: 50, parts: 100, fuel: 0 };
  assert.equal(weaponLevel(a, 'stick'), 0);
  assert.equal(weaponUpgradeMul(a, 'stick'), 1);

  // 未所持武器は強化不可
  assert.equal(upgradeWeapon(a, stock, 'katana'), false);

  for (let i = 1; i <= MAX_WEAPON_UPGRADE; i++) {
    assert.ok(weaponUpgradeCost(a, 'stick'));
    assert.equal(upgradeWeapon(a, stock, 'stick'), true);
    assert.equal(weaponLevel(a, 'stick'), i);
  }
  // +10 木の棒は素の0.55 × 2.6 = 1.43倍（上位武器並みに育つ）
  assert.ok(MELEE_RECIPES.stick.dmgScale * weaponUpgradeMul(a, 'stick') > 1.4);
  // +10以上は強化不可
  assert.equal(weaponUpgradeCost(a, 'stick'), null);
  assert.equal(upgradeWeapon(a, stock, 'stick'), false);
});
