import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, ENEMY_TYPES, BU_SKILLS, HOU_SKILLS, RANKS } from '../js/data.js';
import {
  createInitialSave,
  normalizeSave,
  computeHarmony,
  computePlayerStats,
  computeDamage,
  rankForMerit,
  nextRankForMerit,
  skillUpgradeCost,
  upgradeSkill,
  isStageUnlocked,
  computeStageReward,
} from '../js/rules.js';

test('harmony modes reward balanced Bu and Hou builds', () => {
  const unified = computeHarmony(3, 3);
  assert.equal(unified.mode, 'unified');
  assert.equal(unified.label, '武法合一');
  assert.ok(unified.flameFollowUp > 0);
  assert.ok(unified.wardBreakMult > 1.2);

  const balanced = computeHarmony(4, 2);
  assert.equal(balanced.mode, 'balanced');

  const buFocus = computeHarmony(5, 1);
  assert.equal(buFocus.mode, 'bu_focus');
  assert.ok(buFocus.humanMult > 1.15);

  const houFocus = computeHarmony(1, 5);
  assert.equal(houFocus.mode, 'hou_focus');
  assert.ok(houFocus.spiritMult > 1.15);
});

test('yokai spirit ward resists physical slashes and breaks under spirit attacks', () => {
  const harmony = computeHarmony(3, 3);
  const physOnWard = computeDamage({
    baseDamage: 40,
    kind: 'physical',
    targetIsYokai: true,
    targetWard: 80,
    targetBroken: false,
    harmony,
  });
  assert.equal(physOnWard.resisted, true);
  assert.equal(physOnWard.hpDamage, 10);
  assert.ok(physOnWard.flameDamage > 0, 'unified harmony adds spirit flame follow-up');

  const spiritBreak = computeDamage({
    baseDamage: 30,
    kind: 'spirit',
    targetIsYokai: true,
    targetWard: 60,
    targetBroken: false,
    harmony,
  });
  assert.equal(spiritBreak.brokeWard, true);
  assert.ok(spiritBreak.wardDamage >= 60);

  const physOnBroken = computeDamage({
    baseDamage: 40,
    kind: 'physical',
    targetIsYokai: true,
    targetWard: 0,
    targetBroken: true,
    harmony,
  });
  assert.equal(physOnBroken.resisted, false);
  assert.equal(physOnBroken.hpDamage, 72);
});

test('skill upgrades spend points and raise derived player stats', () => {
  let save = createInitialSave();
  assert.equal(save.points, 2);
  const before = computePlayerStats(save);

  const r1 = upgradeSkill(save, 'bu_blade');
  assert.equal(r1.upgraded, true);
  const r2 = upgradeSkill(r1.save, 'hou_talisman');
  assert.equal(r2.upgraded, true);
  save = r2.save;

  assert.equal(save.points, 0);
  const after = computePlayerStats(save);
  assert.equal(after.harmony.mode, 'unified');
  assert.ok(after.slashDmg > before.slashDmg);
  assert.ok(after.talismanDmg > before.talismanDmg);
  assert.equal(skillUpgradeCost(0), 1);
  assert.equal(skillUpgradeCost(2), 2);
});

test('ranks and stage rewards handle promotion and stage unlocking', () => {
  assert.equal(rankForMerit(0).id, 'recruit');
  assert.equal(nextRankForMerit(0).id, 'gocho');
  assert.equal(rankForMerit(RANKS[3].reqMerit).id, 'taisho');
  assert.equal(nextRankForMerit(RANKS[3].reqMerit), null);

  const save = createInitialSave();
  assert.equal(isStageUnlocked(save, 1), true);
  assert.equal(isStageUnlocked(save, 2), false);

  const reward = computeStageReward({
    save,
    stage: STAGES[0],
    won: true,
    battleMerit: 120,
    kills: 20,
    yokaiKills: 0,
    rescued: 1,
    maxCombo: 15,
  });
  assert.equal(reward.firstClear, true);
  assert.equal(reward.promoted, true);
  assert.equal(reward.nextRank.id, 'gocho');
  assert.equal(isStageUnlocked(reward.nextSave, 2), true);
  assert.ok(reward.earnedPoints > STAGES[0].clearPoints);
});

test('all 5 stages reference valid enemy types and build swarm counts', () => {
  assert.equal(STAGES.length, 5);
  assert.equal(BU_SKILLS.length, 4);
  assert.equal(HOU_SKILLS.length, 4);

  for (const st of STAGES) {
    assert.ok(st.alliesExtra >= 10, `stage ${st.id} should have swarming allies`);
    let totalEnemies = 0;
    for (const wave of st.waves) {
      for (const sp of wave.spawns) {
        assert.ok(ENEMY_TYPES[sp.type], `unknown enemy type ${sp.type}`);
        totalEnemies += sp.count;
      }
    }
    assert.ok(totalEnemies >= 45, `stage ${st.id} should have swarming enemies, got ${totalEnemies}`);
  }

  // Stage 1 is purely human warfare
  const stage1HasYokai = STAGES[0].waves.some(w => w.spawns.some(s => ENEMY_TYPES[s.type].isYokai));
  assert.equal(stage1HasYokai, false);

  // Stage 5 includes final yokai boss
  const stage5HasBoss = STAGES[4].waves.some(w => w.spawns.some(s => s.type === 'boss_yokai'));
  assert.equal(stage5HasBoss, true);

  // Normalize protects corrupted save
  const norm = normalizeSave({ merit: -50, clearedStages: [1, 1, 99, 2], skills: { bu_blade: 99 } });
  assert.equal(norm.merit, 0);
  assert.deepEqual(norm.clearedStages, [1, 2]);
  assert.equal(norm.skills.bu_blade, 6);
});
