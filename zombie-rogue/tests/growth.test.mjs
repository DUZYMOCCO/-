import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LEVEL,
  MAX_MOVE_SPEED_MUL,
  MAX_SNEAK_SPEED_MUL,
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
  awardMoveGrowth,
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

test('athletics starts at Lv.1 with neutral move/sneak multipliers', () => {
  const g = createGrowthState();
  assert.deepEqual(g.stats.athletics, { lv: 1, xp: 0 });
  const gb = growthBonuses(g);
  assert.equal(gb.moveSpeedMul, 1);
  assert.equal(gb.sneakSpeedMul, 1);
});

test('walking raises athletics and move speed, capped at MAX_MOVE_SPEED_MUL', () => {
  const g = createGrowthState();
  // 2m ずつ歩き続けて、カンストするまで繰り返す
  const mid = createGrowthState();
  awardMoveGrowth(mid, 2, false);
  const b1 = growthBonuses(mid);
  for (let i = 0; i < 400; i++) awardMoveGrowth(mid, 2, false);
  const b2 = growthBonuses(mid);
  assert.ok(mid.stats.athletics.lv > 1);
  assert.ok(b2.moveSpeedMul > b1.moveSpeedMul, 'walking must raise move speed');
  assert.ok(b2.moveSpeedMul <= MAX_MOVE_SPEED_MUL);

  let guard = 0;
  while (g.stats.athletics.lv < MAX_LEVEL && guard++ < 300000) awardMoveGrowth(g, 2, false);
  assert.equal(g.stats.athletics.lv, MAX_LEVEL);
  const gb = growthBonuses(g);
  assert.equal(MAX_MOVE_SPEED_MUL, 1.55);
  assert.equal(gb.moveSpeedMul, MAX_MOVE_SPEED_MUL);
  assert.ok(gb.moveSpeedMul <= MAX_MOVE_SPEED_MUL);
});

test('sneaking raises both stealth and athletics, and sneak speed caps at MAX_SNEAK_SPEED_MUL', () => {
  // 給与量：スニークは stealth に多め、athletics には控えめ
  const one = createGrowthState();
  const res = awardMoveGrowth(one, 4, true);
  assert.ok(one.stats.stealth.xp > one.stats.athletics.xp);
  assert.ok(Array.isArray(res.leveled));
  assert.equal(res.stealthRes.oldLv, 1);

  const g = createGrowthState();
  const sneak1 = growthBonuses(g).sneakSpeedMul;
  let guard = 0;
  while ((g.stats.athletics.lv < MAX_LEVEL || g.stats.stealth.lv < MAX_LEVEL) && guard++ < 400000) {
    awardMoveGrowth(g, 2, true);
  }
  assert.equal(g.stats.athletics.lv, MAX_LEVEL);
  assert.equal(g.stats.stealth.lv, MAX_LEVEL);
  const gb = growthBonuses(g);
  assert.ok(gb.sneakSpeedMul > sneak1);
  assert.equal(MAX_SNEAK_SPEED_MUL, 1.65);
  assert.equal(gb.sneakSpeedMul, MAX_SNEAK_SPEED_MUL);
  assert.ok(gb.sneakSpeedMul <= MAX_SNEAK_SPEED_MUL);
});

test('awardMoveGrowth ignores invalid distances and reports level-up labels', () => {
  const g = createGrowthState();
  for (const bad of [0, -1, 5, 12, NaN, Infinity, 'x', null, undefined]) {
    const res = awardMoveGrowth(g, bad, false);
    assert.deepEqual(res.leveled, []);
    assert.equal(g.stats.athletics.lv, 1);
    assert.equal(g.stats.athletics.xp, 0);
  }
  // 歩き続けるとレベルアップし、脚力の label が leveled に載る
  let res = null;
  for (let i = 0; i < 100 && !res?.athRes.leveledUp; i++) res = awardMoveGrowth(g, 2, false);
  assert.equal(res.athRes.leveledUp, true);
  assert.ok(res.leveled.some(l => /脚力 Lv\./.test(l)), `labels: ${JSON.stringify(res.leveled)}`);
  assert.ok(g.stats.athletics.lv >= 2);
});

test('old save data without athletics is safely filled in at Lv.1', () => {
  const legacy = { stats: { str: { lv: 12, xp: 3 }, tough: { lv: 7, xp: 0 }, stealth: { lv: 4, xp: 9 } }, masteries: {} };
  const g = createGrowthState(legacy);
  assert.deepEqual(g.stats.athletics, { lv: 1, xp: 0 });
  assert.equal(g.stats.str.lv, 12);
  assert.equal(g.stats.str.xp, 3);
  assert.equal(g.stats.stealth.lv, 4);
  assert.equal(growthBonuses(g).moveSpeedMul, 1);

  // athletics が壊れた値でも Lv.1 に補正される
  const broken = createGrowthState({ stats: { athletics: { lv: 'abc', xp: -5 } } });
  assert.deepEqual(broken.stats.athletics, { lv: 1, xp: 0 });
});
