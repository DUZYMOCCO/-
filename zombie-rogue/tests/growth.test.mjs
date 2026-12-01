import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LEVEL,
  STAT_IDS,
  MASTERY_IDS,
  xpNeeded,
  rankOf,
  weaponMasteryKey,
  createGrowthState,
  serializeGrowth,
  levelProgress,
  gainXp,
  growthBonuses,
} from '../js/growth.mjs';

test('growth starts at Lv.1 across all stats and weapon masteries and scales smoothly over ~5 hours', () => {
  const g = createGrowthState();
  for (const k of STAT_IDS) assert.deepEqual(g.stats[k], { lv: 1, xp: 0 });
  for (const k of MASTERY_IDS) assert.deepEqual(g.masteries[k], { lv: 1, xp: 0 });

  // Early level-up is fast, total XP to Lv.100 is large (~340k XP for ~5h play)
  assert.ok(xpNeeded(1) <= 30);
  let total = 0;
  for (let lv = 1; lv < MAX_LEVEL; lv++) total += xpNeeded(lv);
  assert.ok(total >= 250000 && total <= 500000, `expected 5h-scale total XP, got ${total}`);
});

test('punching raises STR & melee mastery, taking hits raises TOUGH (DEF & maxHP), and caps cleanly at Lv.100', () => {
  const g = createGrowthState();
  const r1 = gainXp(g, 'stats', 'str', 30);
  assert.equal(r1.leveledUp, true);
  assert.equal(r1.newLv, 2);
  assert.match(r1.label, /筋力 Lv\.2/);

  const bBefore = growthBonuses(g, 'blunt');
  gainXp(g, 'stats', 'tough', 5000);
  gainXp(g, 'masteries', 'blunt', 5000);
  const bAfter = growthBonuses(g, 'blunt');

  assert.ok(bAfter.maxHpBonus > bBefore.maxHpBonus);
  assert.ok(bAfter.defMul < bBefore.defMul);
  assert.ok(bAfter.weaponDmgMul > bBefore.weaponDmgMul);

  // Max level cap
  gainXp(g, 'stats', 'str', 10_000_000);
  assert.equal(g.stats.str.lv, MAX_LEVEL);
  assert.equal(g.stats.str.xp, 0);
  assert.equal(rankOf(MAX_LEVEL), 'S+ 伝説');
  assert.equal(levelProgress(g.stats.str), 1);
});

test('weaponMasteryKey maps all weapon categories and serialization round-trips safely', () => {
  assert.equal(weaponMasteryKey('stick', true), 'blunt');
  assert.equal(weaponMasteryKey('katana', true), 'blade');
  assert.equal(weaponMasteryKey('bow', false), 'archery');
  assert.equal(weaponMasteryKey('crossbow', false), 'archery');
  assert.equal(weaponMasteryKey('pipe_pistol', false), 'handgun');
  assert.equal(weaponMasteryKey('pipe_shotgun', false), 'shotgun');
  assert.equal(weaponMasteryKey('rifle', false), 'rifle');
  assert.equal(weaponMasteryKey('rocket', false), 'heavy');

  const g = createGrowthState();
  gainXp(g, 'masteries', 'archery', 100);
  const copy = createGrowthState(serializeGrowth(g));
  assert.deepEqual(copy.masteries.archery, g.masteries.archery);
});
