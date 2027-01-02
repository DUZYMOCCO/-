import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, ENEMY_TYPES, BU_SKILLS, HOU_SKILLS, RANKS, ROSTER_SIZE, STORY_NPCS } from '../js/data.js?v=13';
import {
  createInitialSave,
  normalizeSave,
  computeHarmony,
  computePlayerStats,
  computeDamage,
  canDeflectProjectile,
  storyNpcStatsFor,
  allySkillProfile,
  rankForProgress,
  nextRankForProgress,
  skillUpgradeCost,
  upgradeSkill,
  isStageUnlocked,
  resolveRosterAfterBattle,
  computeStageReward,
} from '../js/rules.js?v=6';

test('harmony modes reward balanced Bu and Hou builds', () => {
  const unified = computeHarmony(3, 3);
  assert.equal(unified.mode, 'unified');
  assert.equal(unified.label, '武法合一');
  assert.ok(unified.flameFollowUp > 0);

  const balanced = computeHarmony(4, 2);
  assert.equal(balanced.mode, 'balanced');

  const buFocus = computeHarmony(5, 1);
  assert.equal(buFocus.mode, 'bu_focus');

  const houFocus = computeHarmony(1, 5);
  assert.equal(houFocus.mode, 'hou_focus');
});

test('spirit attacks are weak against humans and break yokai spirit wards', () => {
  const harmony = computeHarmony(2, 2);

  // Spirit vs human -> heavily nerfed (18%)
  const spiritOnHuman = computeDamage({
    baseDamage: 40,
    kind: 'spirit',
    targetIsYokai: false,
    targetWard: 0,
    targetBroken: false,
    harmony,
  });
  assert.equal(spiritOnHuman.spiritIneffective, true);
  assert.equal(spiritOnHuman.hpDamage, 7);

  // Physical vs warded yokai -> heavily resisted (20%)
  const physOnWard = computeDamage({
    baseDamage: 40,
    kind: 'physical',
    targetIsYokai: true,
    targetWard: 80,
    targetBroken: false,
    harmony,
  });
  assert.equal(physOnWard.resisted, true);
  assert.equal(physOnWard.hpDamage, 8);

  // Spirit vs warded yokai -> breaks ward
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

  // Physical vs broken yokai -> 1.9x massive punish
  const physOnBroken = computeDamage({
    baseDamage: 40,
    kind: 'physical',
    targetIsYokai: true,
    targetWard: 0,
    targetBroken: true,
    harmony,
  });
  assert.equal(physOnBroken.resisted, false);
  assert.equal(physOnBroken.hpDamage, 76);
});

test('starting recruit is fragile and long-term ranks require 100 survived battles for gocho', () => {
  const save = createInitialSave();
  const stats = computePlayerStats(save);
  assert.equal(stats.rank.id, 'recruit');
  assert.equal(stats.harmony.label, '均衡');
  assert.ok(stats.maxHp <= 110, `early recruit should be fragile, got HP ${stats.maxHp}`);
  assert.equal(save.roster.length, ROSTER_SIZE);

  // High merit alone without battles cannot promote to gocho
  assert.equal(rankForProgress(4, 25000).id, 'zohyo');
  assert.equal(rankForProgress(99, 25000).id, 'jucho_app');
  assert.equal(rankForProgress(100, 18000).id, 'gocho');
  assert.equal(nextRankForProgress(0, 0).id, 'zohyo');
  assert.equal(RANKS.find(r => r.id === 'gocho').reqBattles, 100);
});

test('peer permadeath removes fallen comrades, grows survivors, and offers a shortlist instead of auto recruits', () => {
  const save = createInitialSave();
  const deadId = save.roster[0].id;
  const survivorId = save.roster[1].id;
  const outcomes = {
    [deadId]: { alive: false, battleKills: 1 },
    [survivorId]: { alive: true, battleKills: 5 },
  };
  const res = resolveRosterAfterBattle(save.roster, outcomes, 200);
  assert.equal(res.deadList.length, 1);
  assert.equal(res.deadList[0].name, save.roster[0].name);
  assert.equal(res.roster.length, ROSTER_SIZE - 1);
  assert.equal(res.roster.some(p => p.id === deadId), false);
  assert.equal(res.recruited.length, 0);
  assert.equal(res.recruitOffers.length, 1);
  assert.equal(res.recruitOffers[0].candidates.length, 3);
  const surv = res.roster.find(p => p.id === survivorId);
  assert.ok(surv);
  assert.equal(surv.survived, 1);
  assert.equal(surv.kills, 5);
  assert.ok(surv.maxHp > save.roster[1].maxHp);
});

test('skill upgrades and stage reward milestones work cleanly', () => {
  let save = createInitialSave();
  const r1 = upgradeSkill(save, 'bu_blade');
  const r2 = upgradeSkill(r1.save, 'hou_talisman');
  save = r2.save;
  assert.equal(save.points, 0);
  assert.equal(skillUpgradeCost(0), 1);
  assert.equal(isStageUnlocked(save, 1), true);
  assert.equal(isStageUnlocked(save, 2), false);

  const reward = computeStageReward({
    save,
    stage: STAGES[0],
    won: true,
    battleMerit: 180,
    kills: 24,
    yokaiKills: 0,
    rescued: 1,
    maxCombo: 18,
    peerOutcomes: { [save.roster[0].id]: { alive: false, battleKills: 0 } },
  });
  assert.equal(reward.firstClear, true);
  assert.equal(reward.promoted, false, 'first battle should never jump to officer rank');
  assert.equal(reward.nextRank.id, 'recruit');
  assert.equal(reward.nextSave.battlesSurvived, 1);
  assert.equal(reward.nextSave.fallenCount, 1);
  assert.ok(reward.earnedPoints > STAGES[0].clearPoints, 'includes merit milestone points');
  assert.equal(isStageUnlocked(reward.nextSave, 2), true);
});

test('all 5 stages deploy large enemy armies and finite small ally contingents', () => {
  assert.equal(STAGES.length, 5);
  assert.equal(BU_SKILLS.length, 4);
  assert.equal(HOU_SKILLS.length, 4);

  assert.equal(ROSTER_SIZE, 12);
  for (const st of STAGES) {
    assert.ok(st.alliesExtra >= 10 && st.alliesExtra <= 22, `stage ${st.id} should deploy sizable finite ally army`);
    let totalEnemies = 0;
    for (const wave of st.waves) {
      for (const sp of wave.spawns) {
        assert.ok(ENEMY_TYPES[sp.type], `unknown enemy type ${sp.type}`);
        totalEnemies += sp.count;
      }
    }
    assert.ok(totalEnemies >= 150, `stage ${st.id} should have grand enemy armies, got ${totalEnemies}`);
  }

  const stage1HasYokai = STAGES[0].waves.some(w => w.spawns.some(s => ENEMY_TYPES[s.type].isYokai));
  assert.equal(stage1HasYokai, false);

  // Save migration protects corrupted / legacy v1-v2 saves and strips story NPCs from roster
  const norm = normalizeSave({
    merit: 300,
    clearedStages: [1, 1, 99],
    skills: { bu_blade: 99 },
    roster: [
      { id: 'peer_genta', name: '源太', portraitId: 'genta', weapon: 'spear', survived: 2 },
      { id: 'peer_sayo', name: '小夜', portraitId: 'sayo', weapon: 'bow', survived: 2 },
      { id: 'peer_x', name: '勘八', weapon: 'katana', survived: 3 },
    ],
  });
  assert.equal(norm.merit, 300);
  assert.deepEqual(norm.clearedStages, [1]);
  assert.equal(norm.roster.length, 1);
  assert.equal(norm.roster.some(p => p.id === 'peer_genta' || p.id === 'peer_sayo'), false);
  assert.equal(norm.roster.some(p => p.name === '勘八'), true);
  assert.equal(norm.recruitOffers.length, ROSTER_SIZE - 1);
  for (const offer of norm.recruitOffers) assert.equal(offer.candidates.length, 3);
  assert.equal(norm.skills.bu_blade, 12);
});

test('katana slash deflects incoming enemy arrows inside arc but not foxfire or ally arrows', () => {
  const base = { playerX: 100, playerY: 100, facingAngle: 0, slashRange: 58, slashArc: 1.55 };
  // Enemy arrow directly in front -> deflect!
  assert.equal(canDeflectProjectile({ ...base, projX: 150, projY: 104, projKind: 'enemy_arrow', projTeam: 'enemy' }), true);
  // Enemy arrow right behind at point-blank -> deflect!
  assert.equal(canDeflectProjectile({ ...base, projX: 82, projY: 100, projKind: 'enemy_arrow', projTeam: 'enemy' }), true);
  // Enemy arrow far behind -> miss
  assert.equal(canDeflectProjectile({ ...base, projX: 40, projY: 100, projKind: 'enemy_arrow', projTeam: 'enemy' }), false);
  // Enemy arrow out of range -> miss
  assert.equal(canDeflectProjectile({ ...base, projX: 220, projY: 100, projKind: 'enemy_arrow', projTeam: 'enemy' }), false);
  // Yokai foxfire -> cannot deflect
  assert.equal(canDeflectProjectile({ ...base, projX: 140, projY: 100, projKind: 'foxfire', projTeam: 'enemy' }), false);
  // Ally arrow -> cannot deflect
  assert.equal(canDeflectProjectile({ ...base, projX: 140, projY: 100, projKind: 'arrow', projTeam: 'ally' }), false);
});

test('story NPCs are separate from recruit roster and grow automatically with story progress', () => {
  assert.equal(STORY_NPCS.length, 4);
  const ids = STORY_NPCS.map(n => n.id);
  assert.deepEqual(ids, ['genta', 'sayo', 'toudou', 'mio']);

  const save = createInitialSave();
  assert.equal(save.roster.length, ROSTER_SIZE);
  assert.equal(save.roster.some(p => p.name === '源太' || p.name === '小夜'), false);

  const genta = STORY_NPCS.find(n => n.id === 'genta');
  const early = storyNpcStatsFor(genta, 0);
  const late = storyNpcStatsFor(genta, 4);
  assert.ok(late.maxHp > early.maxHp);
  assert.ok(late.atk > early.atk);
});

test('story NPCs and surviving veteran peers unlock weapon skills while raw recruits do not', () => {
  assert.equal(allySkillProfile({ isStoryNpc: true, id: 'toudou' }).id, 'toudou_cleave');
  assert.equal(allySkillProfile({ isStoryNpc: true, id: 'mio' }).id, 'mio_barrier');
  assert.equal(allySkillProfile({ isStoryNpc: true, id: 'genta' }).id, 'genta_thrust');
  assert.equal(allySkillProfile({ isStoryNpc: true, id: 'sayo' }).id, 'sayo_volley');

  // Fresh recruit & generic extra troops have no skills
  assert.equal(allySkillProfile({ isPeer: true, survived: 0, weapon: 'katana' }), null);
  assert.equal(allySkillProfile({ isPeer: true, survived: 2, weapon: 'spear' }), null);
  assert.equal(allySkillProfile({ isRecruit: true, survived: 10, weapon: 'bow' }), null);

  // Veteran 3-battle peers unlock skills
  const vetK = allySkillProfile({ isPeer: true, survived: 3, weapon: 'katana' });
  const vetS = allySkillProfile({ isPeer: true, survived: 3, weapon: 'spear' });
  const vetB = allySkillProfile({ isPeer: true, survived: 3, weapon: 'bow' });
  assert.equal(vetK.shortTag, '薙');
  assert.equal(vetS.shortTag, '突');
  assert.equal(vetB.shortTag, '連');

  // 8-battle survivor gets shorter cooldown & stronger multiplier
  const eliteS = allySkillProfile({ isPeer: true, survived: 8, weapon: 'spear' });
  assert.ok(eliteS.cooldown < vetS.cooldown);
  assert.ok(eliteS.mult > vetS.mult);
});
