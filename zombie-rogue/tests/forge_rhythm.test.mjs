import test from 'node:test';
import assert from 'node:assert/strict';
import { createForgeSession, stepForgeSession, strikeForge, FORGE_RESULTS } from '../js/forge_rhythm.mjs';
import { createArsenal, upgradeWeapon, weaponLevel, weaponQualityBonus, weaponUpgradeMul } from '../js/arsenal.mjs';

test('forge rhythm session bounces cursor and awards great_success on perfect strikes', () => {
  const s = createForgeSession('upgrade:stick', '木の棒', 'stick');
  stepForgeSession(s, 0.04);
  assert.ok(s.pos > 0.05);

  // 3回とも中央(0.5)で叩く → 大成功（補正PLUS）
  for (let i = 0; i < 3; i++) {
    s.pos = 0.5;
    const r = strikeForge(s);
    assert.equal(r.judge, 'perfect');
  }
  assert.equal(s.done, true);
  assert.equal(s.result.grade, FORGE_RESULTS.great_success.grade);
  assert.equal(s.result.extraUpgrade, 1);
  assert.ok(s.result.qualityPlus > 0);
  assert.equal(s.result.yieldBonus, 2);
});

test('forge great_success bonus grants +2 weapon upgrade and extra quality multiplier', () => {
  const a = createArsenal();
  const stock = { scrap: 10, cloth: 5, parts: 5, fuel: 0 };
  assert.equal(upgradeWeapon(a, stock, 'stick', FORGE_RESULTS.great_success), true);
  assert.equal(weaponLevel(a, 'stick'), 2);
  assert.equal(weaponQualityBonus(a, 'stick'), 0.06);
  // 素1 + 2*0.16 + 0.06 = 1.38
  assert.equal(weaponUpgradeMul(a, 'stick'), 1.38);
});
