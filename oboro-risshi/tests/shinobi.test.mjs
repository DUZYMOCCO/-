import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { STAGES, ROSTER_SIZE } from '../js/data.js?v=7';
import {
  createInitialSave, normalizeSave, createRecruitPeer, createInitialRoster,
  resolveRosterAfterBattle,
} from '../js/rules.js?v=17';
import { assignRosterPortraits, recruitPortrait } from '../js/recruit-portrait.js?v=13';
import { BattleWorld } from '../js/world.js?v=29';
import { BattleReplay, captureBattleView, replaySceneAt } from '../js/battle-replay.js?v=29';
import { SHINOBI_ART } from '../js/shinobi-art.js?v=1';
import {
  NINJA_WEAPONS, NINJA_TOOLS, ALLY_HEAL, MASTERY, SHINOBI_WEAPONS,
  isShinobiWeapon, shinobiRoleForGender, normalizeMastery, masteryLevel,
  addMastery, creditMastery, pickHealTarget, healAmountFor, enemySlowFactorFrom,
  masteryHealBonus, masteryTrapBonus,
} from '../js/shinobi.js?v=1';
import { ALLY_MOTIONS, allyMotionKey, allyMotionCell, throwReleaseOffset, throwHeldWeaponOffset } from '../js/ally-motion.js?v=12';
import { GAIT_ACTORS, GAIT_ATLAS, createGait, gaitPose, gaitDrawOps, rigOf, gaitActorFor, stepGait, legReach } from '../js/gait.js?v=10';

const DT = 0.05;

function makeAlly(overrides = {}) {
  return {
    id: 'ally_test', peerId: 'peer_test', name: 'テスト', displayName: 'テスト',
    role: '忍', weapon: 'kunai', gender: 'male', appearance: { role: 'shinobi', tile: 0, variant: 0 },
    x: 400, y: 800, vx: 0, vy: 0, radius: 14,
    hp: 60, maxHp: 60, atk: 7, speed: 100, range: 150, cooldown: 1.28,
    atkTimer: 999, skillTimer: 999, swingAnim: 0, hurtFlash: 0,
    fearTimer: 0, inspiredTimer: 0, battleKills: 0,
    healCooldown: 999, smokeCooldown: 999, powderCooldown: 999, caltrapCooldown: 999, smokeTimer: 0,
    mastery: normalizeMastery(null), masteryEarned: { heal: 0, trap: 0 },
    isStoryNpc: false, isOfficer: false, isPeer: true, isRecruit: false,
    fainted: false, facingX: 1, facingAngle: 0, walkPhase: 0,
    attackMotion: null, targetId: null, retargetTimer: 0,
    alive: true, needsRescue: false, rescueNotified: false,
    ...overrides,
  };
}

function makeEnemy(overrides = {}) {
  return {
    id: 'enemy_test', typeId: 'ashigaru', name: '敵', weapon: 'katana',
    x: 700, y: 800, vx: 0, vy: 0, radius: 15,
    hp: 40, maxHp: 40, atk: 15, speed: 78, atkRange: 30, atkCooldown: 1.05, atkTimer: 0,
    ward: 0, maxWard: 0, brokenTimer: 0, merit: 10,
    isYokai: false, isBoss: false, alive: true,
    facingX: -1, facingAngle: Math.PI, walkPhase: 0, swingAnim: 0, hurtFlash: 0,
    kbX: 0, kbY: 0, slowTimer: 0, slowFactor: 1, disruptedTimer: 0,
    targetId: null, retargetTimer: 0,
    ...overrides,
  };
}

function makeWorld() {
  const world = new BattleWorld(STAGES[0], normalizeSave(createInitialSave()));
  world.state = 'playing';
  world.enemies = [];
  world.spawnQueue = [];
  world.allies = [];
  world.rifts = [];
  world.pillars = [];
  world.projectiles = [];
  world.smokeClouds = [];
  world.caltrops = [];
  world.loot = [];
  world.popups = [];
  world.particles = [];
  world.player.x = 400;
  world.player.y = 800;
  world.player.hp = world.player.maxHp;
  world.player.invuln = 0;
  return world;
}

// ---------- recruitment & identity ----------

test('ordinary recruitment reaches both genders with both kunai and shuriken and keeps identity', () => {
  const combos = new Set();
  for (let seed = 1; seed <= 48; seed++) {
    const peer = createRecruitPeer(new Set(), seed);
    if (!isShinobiWeapon(peer.weapon)) continue;
    combos.add(`${peer.gender}:${peer.weapon}`);
    assert.equal(peer.mastery.heal, 0);
    assert.equal(peer.mastery.trap, 0);
    assert.ok(peer.maxHp < 76 && peer.atk < 8, 'ninja base stats are weaker than the archer');
    const [withAppearance] = assignRosterPortraits([peer]);
    assert.equal(withAppearance.appearance.role, shinobiRoleForGender(peer.gender));
    assert.equal(recruitPortrait({ ...peer, appearance: withAppearance.appearance }).role, shinobiRoleForGender(peer.gender));
  }
  for (const key of ['male:kunai', 'male:shuriken', 'female:kunai', 'female:shuriken']) {
    assert.ok(combos.has(key), `ordinary pool includes ${key}`);
  }

  // Persistent per-person identity across save / reload, including mastery.
  for (const [weapon, gender] of [['kunai', 'male'], ['shuriken', 'male'], ['kunai', 'female'], ['shuriken', 'female']]) {
    const seed = gender === 'male' ? 11 : 12;
    const peer = createRecruitPeer(new Set(), seed, { weapon, gender, id: `peer_id_${weapon}_${gender}`, name: gender === 'male' ? '忍太' : 'お忍' });
    const roster = assignRosterPortraits([peer]);
    const saved = normalizeSave({ ...createInitialSave(), roster });
    const restored = normalizeSave(JSON.parse(JSON.stringify(saved)));
    const a = saved.roster.find(p => p.id === peer.id);
    const b = restored.roster.find(p => p.id === peer.id);
    assert.ok(a && b);
    assert.equal(b.weapon, weapon);
    assert.equal(b.gender, gender);
    assert.deepEqual(b.appearance, a.appearance);
    assert.equal(b.appearance.role, shinobiRoleForGender(gender));
    assert.ok(b.appearance.tile >= 0 && b.appearance.tile <= (gender==='female'?4:0));
  }

  // Fresh roster: ten classical teammates kept, one shinobi and one kunoichi; unique faces.
  const fresh = createInitialSave();
  assert.equal(fresh.roster.length, ROSTER_SIZE);
  assert.equal(fresh.roster.filter(p => isShinobiWeapon(p.weapon)).length, 2);
  assert.equal(fresh.roster.filter(p => p.gender === 'male' && p.weapon === 'kunai').length, 1);
  assert.equal(fresh.roster.filter(p => p.gender === 'female' && p.weapon === 'shuriken').length, 1);
  assert.ok(fresh.roster.filter(p => ['katana', 'spear', 'bow'].includes(p.weapon)).length >= 8);
  assert.equal(new Set(fresh.roster.map(p => JSON.stringify(p.appearance))).size, ROSTER_SIZE);
});

test('old saves migrate without roster swaps or deletions and keep per-person mastery', () => {
  const legacyNames = ['吉蔵', '勘八', 'お菊', '千太', '権六', '虎松', 'お梅', '彦六'];
  const legacy = {
    version: 4, merit: 420, battlesSurvived: 9,
    roster: Array.from({ length: 8 }, (_, i) => ({
      id: `peer_${i+1}_${legacyNames[i]}`, name: legacyNames[i],
      weapon: ['spear', 'bow', 'katana', 'spear', 'bow', 'katana', 'spear', 'bow'][i],
      survived: i + 1, kills: i, maxHp: 120, atk: 12, toughness: 40,
    })),
  };
  const migrated = normalizeSave(legacy);
  // Old partial rosters keep their people; vacancies persist and get 3-choice shortlists.
  assert.equal(migrated.roster.length, 8);
  assert.equal(migrated.recruitOffers.length, ROSTER_SIZE - 8);
  for (const offer of migrated.recruitOffers) assert.equal(offer.candidates.length, 3);
  for (const old of legacy.roster) {
    const p = migrated.roster.find(x => x.id === old.id);
    assert.ok(p, `existing teammate ${old.id} kept`);
    assert.equal(p.name, old.name);
    assert.equal(p.weapon, old.weapon);
    assert.equal(p.gender, old.name.includes('お') ? 'female' : 'male');
    assert.deepEqual(p.mastery, { heal: 0, trap: 0 });
  }
  const roundTrip = normalizeSave(JSON.parse(JSON.stringify(migrated)));
  assert.deepEqual(roundTrip.roster.map(p => [p.id, p.name, p.weapon, p.mastery]), migrated.roster.map(p => [p.id, p.name, p.weapon, p.mastery]));

  // A legacy ninja-ish entry without mastery/gender becomes a valid stable recruit.
  const oldNinja = normalizeSave({
    roster: [{ id: 'peer_17_お凛', name: 'お凛', weapon: 'shuriken', survived: 2, kills: 3, maxHp: 72, atk: 8 }],
  });
  const nin = oldNinja.roster.find(p => p.id === 'peer_17_お凛');
  assert.equal(nin.weapon, 'shuriken');
  assert.equal(nin.gender, 'female');
  assert.equal(nin.appearance.role, 'kunoichi');
  assert.deepEqual(nin.mastery, { heal: 0, trap: 0 });
  const kept = normalizeSave({ roster: [{ ...nin, mastery: { heal: 4, trap: 2 } }] });
  assert.deepEqual(kept.roster.find(p => p.id === 'peer_17_お凛').mastery, { heal: 4, trap: 2 });

  // Casualties leave vacancies with candidate shortlists including shinobi/kunoichi; survivors are untouched.
  const save = normalizeSave(createInitialSave());
  const survivor = save.roster[0];
  const outcomes = Object.fromEntries(save.roster.map(p=>[p.id,{alive:false}]));
  outcomes[survivor.id] = { alive: true, battleKills: 2, masteryEarned: { heal: 1, trap: 0 } };
  const res = resolveRosterAfterBattle(save.roster, outcomes, 96);
  assert.equal(res.roster.length, 1);
  assert.equal(res.recruited.length, 0);
  assert.equal(res.recruitOffers.length, ROSTER_SIZE - 1);
  const keptSurvivor = res.roster.find(p => p.id === survivor.id);
  assert.equal(keptSurvivor.name, survivor.name);
  assert.equal(keptSurvivor.weapon, survivor.weapon);
  assert.equal(keptSurvivor.gender, survivor.gender);
  assert.equal(keptSurvivor.survived, survivor.survived + 1);
  assert.equal(keptSurvivor.mastery.heal, 1);
  // One deterministic shortlist batch need not contain every archetype.
  const recruitKeys = new Set();
  for (let start=92; start<=108; start++) {
    const batch=resolveRosterAfterBattle(save.roster,outcomes,start);
    const candidates = batch.recruitOffers.flatMap(o => o.candidates);
    for (const p of candidates.filter(p=>isShinobiWeapon(p.weapon))) recruitKeys.add(`${p.gender}:${p.weapon}`);
  }
  for (const key of ['male:kunai', 'male:shuriken', 'female:kunai', 'female:shuriken']) {
    assert.ok(recruitKeys.has(key), `shortlists reach ${key}`);
  }
});

// ---------- existing archer-only rescue ----------

test('separately named existing archers still rescue; shinobi and kunoichi never become rescue helpers', () => {
  const world = makeWorld();
  const sayo = makeAlly({ id: 'sayo', peerId: null, name: '小夜', weapon: 'bow', isStoryNpc: true, isPeer: false, hp: 90, maxHp: 100, x: 148, y: 100 });
  const namedArcher = makeAlly({ id: 'peer_bow_named', peerId: 'peer_bow_named', name: 'お鈴', weapon: 'bow', gender: 'female', appearance: { role: 'archer', tile: 11, variant: 0 }, hp: 90, maxHp: 100, x: 157, y: 100 });
  const shinobi = makeAlly({ id: 'peer_nin_m', weapon: 'kunai', gender: 'male', hp: 90, maxHp: 100, x: 108, y: 100 });
  const kunoichi = makeAlly({ id: 'peer_nin_f', weapon: 'shuriken', gender: 'female', appearance: { role: 'kunoichi', tile: 0, variant: 0 }, hp: 90, maxHp: 100, x: 106, y: 100 });
  world.allies = [sayo, namedArcher, shinobi, kunoichi];
  world.enemies = [];
  assert.equal(world.safePeerHelper(sayo), true, 'named story archer rescue kept');
  assert.equal(world.safePeerHelper(namedArcher), true, 'named peer archer rescue kept');
  assert.equal(world.safePeerHelper(shinobi), false, 'shinobi never auto-rescue');
  assert.equal(world.safePeerHelper(kunoichi), false, 'kunoichi never auto-rescue');

  const downed = makeAlly({ id: 'peer_down', peerId: 'peer_down', weapon: 'katana', alive: false, hp: 0, x: 100, y: 100 });
  const effect = { x: 100, y: 100, life: 4.2, maxLife: 4.2, pending: true, permanentPeer: true };
  downed.downed = { effect, remaining: 4, checkIn: 0 };
  world.downedPeers = new Set([downed]);
  world.resolveDownedPeers(0.5);
  assert.equal(downed.downed?.helper?.id, 'sayo', 'existing archer is chosen over closer ninja');
  assert.equal(world.peerHelper, sayo);
});

// ---------- throw & projectile ----------

test('shinobi throw timing is readable and both weapons are weaker and shorter-range than archers', () => {
  const world = makeWorld();
  for (const [weapon, gender] of [['kunai', 'male'], ['shuriken', 'male'], ['kunai', 'female'], ['shuriken', 'female']]) {
    const actor = shinobiRoleForGender(gender);
    const ally = makeAlly({ id: `t_${weapon}_${gender}`, weapon, gender, appearance: { role: actor, tile: 0, variant: 0 }, x: 400, y: 800, facingX: 1 });
    const key = allyMotionKey(ally);
    assert.equal(key, `${actor}_${weapon}`);
    const motion = ALLY_MOTIONS[key];
    assert.ok(motion && motion.handDraw.length === 4);
    assert.ok(motion.cellW * 4 > motion.cellH);
    const target = makeEnemy({ id: `e_${weapon}_${gender}`, x: 520, y: 800 });
    world.enemies = [target];
    world.projectiles = [];
    world.resolveAllyBasicAttack(ally, target, 10, 0);
    const pr = world.projectiles.at(-1);
    assert.ok(pr);
    assert.equal(pr.kind, weapon);
    assert.equal(pr.team, 'ally');
    assert.ok(pr.life * pr.speed <= NINJA_WEAPONS[weapon].range + 1e-6, 'flight lifetime capped to weapon range');
    assert.ok(pr.life * pr.speed < 235, 'shorter range than the core archer');
    assert.ok(pr.dmg < 10 * 0.9, 'weaker than a full attack');
    assert.ok(NINJA_WEAPONS[weapon].dmgMult < 1);
    // windup has held weapon, release hand has launch anchor
    assert.ok(throwHeldWeaponOffset(ally));
    const off = throwReleaseOffset(ally);
    assert.ok(Math.abs(off.x) > 20 && Math.abs(off.y) > 30);
    // motion cells advance 0 windup -> 1 release -> 2 follow -> 3 recover -> -1
    assert.equal(allyMotionCell({ key, elapsed: 0 }), 0);
    assert.equal(allyMotionCell({ key, elapsed: motion.windup + 0.01 }), 1);
    assert.equal(allyMotionCell({ key, elapsed: motion.windup + motion.contact + 0.01 }), 2);
    assert.equal(allyMotionCell({ key, elapsed: motion.windup + motion.contact + motion.follow + 0.01 }), 3);
    assert.equal(allyMotionCell({ key, elapsed: motion.windup + motion.contact + motion.follow + motion.recover + 0.01 }), -1);
  }
  assert.ok(NINJA_WEAPONS.kunai.range < 235 && NINJA_WEAPONS.shuriken.range < NINJA_WEAPONS.kunai.range);

  // AI actually enters the throw motion and releases one projectile at contact.
  const ninja = makeAlly({ id: 'peer_ai_nin', weapon: 'kunai', gender: 'male', x: 400, y: 800, atkTimer: 0, cooldown: 1.28, range: 150, facingX: 1 });
  const foe = makeEnemy({ id: 'enemy_ai_nin', x: 500, y: 800, atkTimer: 999 });
  world.allies = [ninja];
  world.enemies = [foe];
  world.projectiles = [];
  world.updateAllies(1 / 60, new Map());
  assert.equal(ninja.attackMotion?.key, 'shinobi_kunai');
  world.advanceAllyAttack(ninja, ALLY_MOTIONS.shinobi_kunai.windup + 0.002);
  assert.equal(world.projectiles.length, 1);
  assert.equal(world.projectiles[0].kind, 'kunai');
});

// ---------- smoke escape ----------

test('smoke escape is a brief visual attention diversion, capped, and never invulnerability', () => {
  const world = makeWorld();
  const ninja = makeAlly({ id: 'peer_smoke', weapon: 'shuriken', gender: 'female', appearance: { role: 'kunoichi', tile: 0, variant: 0 }, x: 500, y: 800, hp: 40, maxHp: 60, smokeCooldown: 0 });
  const other = makeAlly({ id: 'peer_other', weapon: 'katana', gender: 'male', appearance: { role: 'soldier', tile: 1, variant: 0 }, x: 600, y: 800, hp: 90, maxHp: 90 });
  world.allies = [ninja, other];
  world.enemies = [];
  world.state = 'playing';
  assert.equal(world.triggerSmokeEscape(ninja), true);
  assert.equal(world.smokeClouds.length, 1);
  const cloud = world.smokeClouds[0];
  assert.equal(ninja.smokeTimer, NINJA_TOOLS.smoke.duration);
  assert.equal(ninja.smokeCooldown, NINJA_TOOLS.smoke.cooldown);
  assert.equal(cloud.life, NINJA_TOOLS.smoke.duration);
  assert.equal(cloud.x, ninja.x);
  assert.equal('invuln' in ninja, false, 'smoke never grants an invulnerability field');
  assert.equal(ninja.invulnerable, undefined);
  assert.equal(world.triggerSmokeEscape(ninja), false, 'cooldown/active blocks re-trigger');

  // Cap of active clouds.
  while (world.smokeClouds.length < NINJA_TOOLS.smoke.maxActive) {
    world.smokeClouds.push({ id: 'fake', ownerId: 'x', x: 0, y: 0, radius: 34, life: 1, maxLife: 1 });
  }
  const late = makeAlly({ id: 'peer_late', weapon: 'kunai', gender: 'male', x: 700, y: 800, hp: 20, maxHp: 60, smokeCooldown: 0 });
  world.allies.push(late);
  assert.equal(world.triggerSmokeEscape(late), false, 'cloud cap holds');

  // Enemy attention diverts away from the smoked ally while another target exists.
  const enemy = makeEnemy({ id: 'enemy_smoke', x: 510, y: 800, atkRange: 30, atkTimer: 0.5, targetId: ninja.id, retargetTimer: 0.3 });
  world.enemies = [enemy];
  world.player.x = 400; world.player.y = 800;
  world.updateEnemies(DT, new Map());
  assert.notEqual(enemy.targetId, ninja.id, 'enemy retargets away from smoke');
  assert.ok(enemy.targetId === 'player' || enemy.targetId === other.id);

  // Not invulnerable: an enemy projectile still hurts the smoked ally.
  const hpBefore = ninja.hp;
  world.projectiles = [{ team: 'enemy', kind: 'enemy_arrow', x: ninja.x, y: ninja.y, vx: 0, vy: 0, speed: 0, dmg: 10, life: 0.5, radius: 6 }];
  world.updateProjectiles(0.01);
  assert.ok(ninja.hp < hpBefore, 'smoke does not block damage');

  // Expiry restores targeting and removes the visual cloud.
  for (let i = 0; i < 60; i++) world.updateTraps(DT);
  assert.equal(world.smokeClouds.length, 0);
  assert.equal(ninja.smokeTimer, 0);
  assert.ok(ninja.smokeCooldown > 0, 'cooldown still grounded after expiry');
  assert.equal(world.triggerSmokeEscape(ninja), false, 'cooldown still blocks');
  ninja.smokeCooldown = 0;
  enemy.targetId = null; enemy.retargetTimer = 0; enemy.atkTimer = 999;
  enemy.x = ninja.x - 10; enemy.y = ninja.y;
  world.enemies = [enemy];
  world.updateEnemies(DT, new Map());
  assert.equal(enemy.targetId, ninja.id, 'after smoke the ally is targetable again');
  assert.equal(world.triggerSmokeEscape(ninja), true, 'usable again after cooldown');
});

// ---------- powder ball ----------

test('powder ball interrupts an enemy attack with modest damage, ordering and caps', () => {
  const world = makeWorld();
  const ninja = makeAlly({ id: 'peer_powder', weapon: 'kunai', gender: 'male', atk: 8, x: 400, y: 800, facingX: 1 });
  const enemy = makeEnemy({ id: 'enemy_powder', x: 460, y: 800, hp: 40, maxHp: 40, atkTimer: 0.1, atkCooldown: 1.05 });
  world.allies = [ninja];
  world.enemies = [enemy];
  world.player.x = 410; world.player.y = 800;
  const hpBefore = enemy.hp;
  assert.equal(world.throwPowderBall(ninja, enemy) !== null, true);
  for (let i=0; i<8 && world.projectiles.length; i++) world.updateProjectiles(0.05);
  assert.ok(enemy.hp < hpBefore, 'powder ball deals damage');
  assert.ok(hpBefore - enemy.hp <= Math.ceil(ninja.atk * NINJA_TOOLS.powder.dmgMult) + 1, 'damage stays modest');
  assert.ok(enemy.disruptedTimer > 0, 'interrupt applied on hit');
  assert.ok(enemy.atkTimer >= enemy.atkCooldown * NINJA_TOOLS.powder.delayScale - 1e-6, 'attack timer pushed back');
  assert.equal(ninja.masteryEarned.trap, 1, 'meaningful interrupt earns one trap credit');

  // A second powder on an already disrupted enemy does not double-award.
  world.interruptEnemy(enemy, ninja);
  assert.equal(ninja.masteryEarned.trap, 1);

  // Interrupted enemy cannot land its melee attack while disrupted, then can.
  world.enemies = [makeEnemy({ id: 'enemy_stunned', x: 430, y: 800, atkRange: 60, atkTimer: 0, disruptedTimer: 0.6 })];
  world.player.invuln = 0;
  const playerHp = world.player.hp;
  world.updateEnemies(DT, new Map());
  assert.equal(world.player.hp, playerHp, 'no attack while disrupted');
  world.enemies[0].disruptedTimer = 0;
  world.enemies[0].atkTimer = 0;
  world.updateEnemies(DT, new Map());
  assert.ok(world.player.hp < playerHp, 'attack resumes after disruption ends');

  // Per-battle trap mastery cap.
  const capNinja = makeAlly({ id: 'peer_cap', x: 400, y: 800 });
  for (let i = 0; i < 5; i++) world.interruptEnemy(makeEnemy({ id: `e${i}`, atkTimer: 0.1 }), capNinja);
  assert.equal(capNinja.masteryEarned.trap, MASTERY.perBattleCap);

  // Active powder projectile cap blocks another throw.
  ninja.powderCooldown = 0; ninja.caltrapCooldown = 999; ninja.smokeCooldown = 999; ninja.healCooldown = 999;
  ninja.masteryEarned = { heal: 0, trap: 0 };
  const near = makeEnemy({ id: 'enemy_near', x: 480, y: 800, atkTimer: 0.1 });
  world.allies = [ninja];
  world.enemies = [near];
  world.projectiles = Array.from({ length: NINJA_TOOLS.powder.maxActiveProjectiles }, (_, i) => ({ team: 'ally', kind: 'powder_ball', x: 900 + i, y: 900, vx: 0, vy: 0, life: 5, dmg: 1, targetId: near.id, radius: 8 }));
  assert.equal(world.tryAllySupport(ninja, DT), false, 'powder cap prevents extra projectile');
  world.projectiles = [];
  assert.equal(world.tryAllySupport(ninja, DT), true);
  assert.equal(ninja.powderCooldown, NINJA_TOOLS.powder.cooldown);
});

// ---------- caltrops ----------

test('caltrops slow hostile enemies only, step in order, expire, and are capped', () => {
  const world = makeWorld();
  const ninja = makeAlly({ id: 'peer_trap', weapon: 'shuriken', gender: 'female', appearance: { role: 'kunoichi', tile: 0, variant: 0 }, x: 400, y: 800 });
  const ally = makeAlly({ id: 'peer_walker', weapon: 'katana', gender: 'male', x: 1000, y: 800 });
  world.allies = [ninja, ally];
  const trap = world.placeCaltrops(ninja, 1000, 800);
  assert.ok(trap);
  assert.equal(trap.life, NINJA_TOOLS.caltrops.duration);
  assert.ok(trap.maxLife >= trap.life);

  // Hostile enemy inside is slowed; ally standing there is untouched.
  const enemy = makeEnemy({ id: 'enemy_trap', x: 1000, y: 800, speed: 100, atkRange: 20, atkTimer: 999 });
  const normal = makeEnemy({ id: 'enemy_normal', x: 1000, y: 1000, speed: 100, atkRange: 20, atkTimer: 999 });
  world.enemies = [enemy, normal];
  world.player.x = 1700; world.player.y = 900;
  world.updateTraps(DT);
  assert.ok(enemy.slowTimer > 0);
  assert.ok(Math.abs(enemy.slowFactor - NINJA_TOOLS.caltrops.slowFactor) < 1e-9);
  assert.equal(ally.slowTimer, undefined, 'allies are never slowed by their own caltrops');
  assert.equal(ninja.masteryEarned.trap, 1, 'first actual target earns one trap credit');
  world.updateTraps(DT);
  assert.equal(ninja.masteryEarned.trap, 1, 'same trap never farms mastery on more ticks/enemies');

  // Slow reduces actual movement distance on the next enemy step.
  const slowedStart = [enemy.x,enemy.y];
  const normalStart = [normal.x,normal.y];
  // Use the same target, beyond both ranges, or a friendly unit standing in
  // the trap can make the slowed enemy stop to attack for a different reason.
  world.allies = [];
  world.projectiles = [];
  world.updateEnemies(DT, new Map());
  const slowedMove = Math.hypot(enemy.x-slowedStart[0],enemy.y-slowedStart[1]);
  const normalMove = Math.hypot(normal.x-normalStart[0],normal.y-normalStart[1]);
  assert.ok(normalMove > 0);
  assert.ok(slowedMove < normalMove * 0.8, `slowed ${slowedMove} < normal ${normalMove}`);

  // Slow expires back to full speed.
  enemy.slowTimer = 0.01;
  world.updateEnemies(DT, new Map());
  assert.equal(enemy.slowTimer, 0);
  assert.equal(enemy.slowFactor, 1);

  // Caltrop expires and is removed; global cap holds.
  const w2 = makeWorld();
  const owner = makeAlly({ id: 'owner2' });
  w2.allies = [owner];
  for (let i = 0; i < NINJA_TOOLS.caltrops.maxActive; i++) {
    assert.ok(w2.placeCaltrops(owner, 800 + i * 20, 800));
  }
  assert.equal(w2.placeCaltrops(owner, 1200, 800), null, 'max active caltrops capped');
  assert.equal(w2.caltrops.length, NINJA_TOOLS.caltrops.maxActive);
  for (let i = 0; i < 260; i++) w2.updateTraps(DT);
  assert.equal(w2.caltrops.length, 0, 'caltrops expire on bounded lifetime');
  assert.equal(enemySlowFactorFrom({ x: 800, y: 800, radius: 14 }, [{ x: 800, y: 800, radius: 34, life: 0 }]), 1);
});

test('trap steps are captured in replay frames without re-awarding mastery', () => {
  const world = makeWorld();
  const ninja = makeAlly({ id: 'peer_replay', weapon: 'kunai', gender: 'male', x: 500, y: 800 });
  world.allies = [ninja];
  world.caltrops = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, x: 600 + i, y: 800, radius: 34, life: 5, maxLife: 12, credited: false, owner: ninja }));
  world.smokeClouds = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, ownerId: 'x', x: 600 + i, y: 800, radius: 34, life: 1, maxLife: 1.8 }));
  const view = captureBattleView(world);
  assert.equal(view.caltrops.length, 8, 'replay snapshot bounds caltrops');
  assert.equal(view.smokeClouds.length, 8, 'replay snapshot bounds smoke clouds');
  assert.equal(ninja.masteryEarned.trap, 0, 'capture does not run trap effects');
  const frames = [{ at: 0, view }];
  const scene = replaySceneAt(frames, 0.2, 'peer_replay');
  assert.equal(scene.caltrops.length, 8);
  assert.equal(scene.smokeClouds.length, 8);
  assert.equal(ninja.masteryEarned.trap, 0, 'scrubbing replay never awards mastery');
  const replay = new BattleReplay();
  replay.record(world, DT);
  assert.equal(replay.frames().length, 1);
  assert.equal(ninja.masteryEarned.trap, 0);

  // Step ordering: a caltrop placed on an enemy slows it on the same tick updateTraps runs.
  const w = makeWorld();
  const owner = makeAlly({ id: 'owner_order', isPeer: true });
  const foe = makeEnemy({ id: 'foe_order', x: 750, y: 800, atkTimer: 999 });
  w.allies = [owner];
  w.enemies = [foe];
  w.placeCaltrops(owner, 750, 800);
  w.updateTraps(DT);
  assert.ok(foe.slowTimer > 0);
  assert.equal(owner.masteryEarned.trap, 1);
  w.updateTraps(DT);
  assert.equal(owner.masteryEarned.trap, 1);
});

// ---------- heal ----------

test('archers and shinobi heal one weak living wounded ally only: never revive, AoE or overheal stock', () => {
  for (const [weapon, gender] of [['bow', 'female'], ['kunai', 'male'], ['shuriken', 'female']]) {
    const world = makeWorld();
    const role = isShinobiWeapon(weapon) ? shinobiRoleForGender(gender) : 'archer';
    const healer = makeAlly({
      id: `heal_${weapon}_${gender}`, weapon, gender, atk: 8,
      appearance: { role, tile: weapon === 'bow' ? 11 : 0, variant: 0 },
      x: 500, y: 800, healCooldown: 0, hp: 60, maxHp: 60,
    });
    const woundedA = makeAlly({ id: 'a', peerId: null, isPeer: false, hp: 10, maxHp: 80, x: 520, y: 800 });
    const woundedB = makeAlly({ id: 'b', peerId: null, isPeer: false, hp: 20, maxHp: 80, x: 530, y: 800 });
    const dead = makeAlly({ id: 'dead', peerId: null, isPeer: false, alive: false, hp: 0, maxHp: 80, x: 510, y: 800 });
    const downed = makeAlly({ id: 'downed', peerId: null, isPeer: false, alive: false, hp: 0, maxHp: 80, downed: { remaining: 3 }, needsRescue: true, x: 512, y: 800 });
    const fainted = makeAlly({ id: 'fainted', peerId: null, isPeer: false, alive: false, fainted: true, hp: 0, maxHp: 80, x: 514, y: 800 });
    const full = makeAlly({ id: 'full', peerId: null, isPeer: false, hp: 80, maxHp: 80, x: 516, y: 800 });
    world.allies = [healer, woundedA, woundedB, dead, downed, fainted, full];
    const amount = healAmountFor(healer);
    assert.ok(amount >= 1 && amount <= ALLY_HEAL.maxAmount, 'weak bounded heal');
    const bBefore = woundedB.hp;
    assert.equal(world.tryAllySupport(healer, DT), true);
    assert.equal(woundedA.hp, 10 + Math.min(70, amount), 'only the most wounded living ally healed');
    assert.equal(woundedB.hp, bBefore, 'single-target: second wounded ally untouched (no AoE)');
    assert.equal(dead.hp, 0, 'dead not healed or revived');
    assert.equal(dead.alive, false);
    assert.equal(downed.hp, 0);
    assert.equal(fainted.hp, 0);
    assert.equal(full.hp, 80);
    assert.equal(healer.healCooldown, weapon === 'bow' ? ALLY_HEAL.archerCooldown : ALLY_HEAL.shinobiCooldown);
    assert.equal(healer.masteryEarned.heal, 1, 'effective heal is credited once');
    assert.equal(world.tryAllySupport(healer, DT), false, 'cooldown blocks immediate repeat');

    // Only full-HP or dead allies => no heal, no cooldown, no credit.
    healer.healCooldown = 0;
    world.allies = [healer, dead, downed, fainted, full];
    assert.equal(pickHealTarget(healer, world.allies), null);
    assert.equal(world.tryAllySupport(healer, DT), false);
    assert.equal(healer.healCooldown, 0);

    // Overheal farming: 1 missing HP heals 1, capped at maxHp, earns no credit.
    healer.masteryEarned.heal = 0;
    healer.healCooldown = 0;
    const almostFull = makeAlly({ id: 'almost', peerId: null, isPeer: false, hp: 79, maxHp: 80, x: 520, y: 800 });
    world.allies = [healer, almostFull];
    assert.equal(world.tryAllySupport(healer, DT), true);
    assert.equal(almostFull.hp, 80, 'never overheals past max');
    assert.equal(healer.masteryEarned.heal, 0, 'trivial overheal earns no mastery credit');
    // Self is never a heal target.
    const hurtHealer = makeAlly({ id: 'self', hp: 5, maxHp: 60 });
    assert.equal(pickHealTarget(hurtHealer, [hurtHealer]), null);
  }
});

// ---------- mastery ----------

test('mastery levels early, caps per battle, persists per person, and never double-awards', () => {
  assert.equal(masteryLevel(0), 0);
  assert.equal(masteryLevel(MASTERY.thresholds[0] - 1), 0);
  assert.equal(masteryLevel(MASTERY.thresholds[0]), 1);
  assert.equal(masteryLevel(MASTERY.thresholds[1]), 2);
  assert.equal(masteryLevel(MASTERY.thresholds[2]), 3);
  assert.deepEqual(normalizeMastery({ heal: -5, trap: 'oops' }), { heal: 0, trap: 0 });
  assert.deepEqual(normalizeMastery({ heal: 3.9, trap: 1e9 }), { heal: 3, trap: MASTERY.maxPoints });
  assert.deepEqual(addMastery({ heal: 1, trap: 0 }, { heal: 99, trap: 99 }), { heal: 3, trap: 2 });
  assert.equal(masteryHealBonus({ heal: 2, trap: 0 }), 1);
  assert.equal(masteryTrapBonus({ heal: 0, trap: 12 }), 2);

  const world = makeWorld();
  const shinobi = makeAlly({ id: 'peer_mastery', weapon: 'kunai', gender: 'male', x: 500, y: 800, mastery: { heal: 1, trap: 0 } });
  world.allies = [shinobi];
  for (let i = 0; i < 6; i++) creditMastery(shinobi, 'heal');
  for (let i = 0; i < 6; i++) creditMastery(shinobi, 'trap');
  assert.deepEqual(shinobi.masteryEarned, { heal: 2, trap: 2 }, 'capped per battle');
  assert.equal(creditMastery(makeAlly({ id: 'nonpeer', isPeer: false }), 'heal'), 0, 'generic soldiers have no saved mastery');

  // Battle end applies credits once to the matching person only.
  const save = normalizeSave(createInitialSave());
  const focusIdx = save.roster.findIndex(p => p.weapon === 'kunai');
  const focus = save.roster[focusIdx];
  const otherBefore = save.roster.filter((_, i) => i !== focusIdx).map(p => normalizeMastery(p.mastery));
  const results = [];
  const battle = new BattleWorld(STAGES[0], save, { onFinish: r => results.push(r) });
  battle.state = 'playing';
  const battlePeer = battle.allies.find(a => a.peerId === focus.id);
  assert.ok(battlePeer);
  battlePeer.masteryEarned = { heal: 2, trap: 1 };
  battle.finishBattle(true);
  battle.finishBattle(true);
  assert.equal(results.length, 1, 'finish is guarded once');
  const next = results[0].nextSave;
  const focusAfter = next.roster.find(p => p.id === focus.id);
  assert.equal(focusAfter.mastery.heal, normalizeMastery(focus.mastery).heal + 2);
  assert.equal(focusAfter.mastery.trap, normalizeMastery(focus.mastery).trap + 1);
  // Other people's mastery did not change.
  for (let i = 0; i < next.roster.length; i++) {
    if (next.roster[i].id === focus.id) continue;
    const old = save.roster.find(p => p.id === next.roster[i].id);
    if (old) assert.deepEqual(next.roster[i].mastery, normalizeMastery(old.mastery));
  }
  // Round-trip save is stable.
  const reloaded = normalizeSave(JSON.parse(JSON.stringify(next)));
  assert.deepEqual(reloaded.roster.find(p => p.id === focus.id).mastery, focusAfter.mastery);

  // Inflated outcome from anywhere is clamped by resolveRosterAfterBattle.
  const base = normalizeSave(createInitialSave());
  const outcomes = { [focus.id]: { alive: true, battleKills: 0, masteryEarned: { heal: 500, trap: 500 } } };
  const once = resolveRosterAfterBattle(base.roster, outcomes, base.nextPeerSeed);
  const twice = resolveRosterAfterBattle(base.roster, outcomes, base.nextPeerSeed);
  const p1 = once.roster.find(p => p.id === focus.id);
  const p2 = twice.roster.find(p => p.id === focus.id);
  assert.deepEqual(p1.mastery, p2.mastery, 'pure deterministic from same base (no double award)');
  const oldFocus = base.roster.find(p => p.id === focus.id);
  assert.equal(p1.mastery.heal, normalizeMastery(oldFocus.mastery).heal + MASTERY.perBattleCap);
  assert.equal(p1.mastery.trap, normalizeMastery(oldFocus.mastery).trap + MASTERY.perBattleCap);

  // Replay capture never contains live award state or mutates the save.
  const view = captureBattleView({ ...battle, state: 'victory', player: battle.player, stats: battle.stats, stage: battle.stage, pillars: [], time: 1, camX: 0, camY: 0, allies: battle.allies, enemies: [], projectiles: [], smokeClouds: [], caltrops: [] });
  assert.equal('masteryEarned' in view.allies[0], false);
  assert.deepEqual(normalizeSave(save).roster.find(p => p.id === focus.id).mastery, normalizeMastery(focus.mastery));
});

// ---------- gait & art assets ----------

test('new gait actors rest exactly in the painted stance and walk grounded without whole-sprite bob', () => {
  assert.equal(gaitActorFor({ id: 'x', weapon: 'kunai', gender: 'male' }, false), 'shinobi');
  assert.equal(gaitActorFor({ id: 'y', weapon: 'shuriken', gender: 'female' }, false), 'kunoichi');
  assert.equal(gaitActorFor({ id: 'z', weapon: 'spear', gender: 'male' }, false), 'spear');
  for (const actor of ['shinobi', 'kunoichi']) {
    assert.ok(GAIT_ATLAS[actor] && GAIT_ACTORS[actor]);
    const rig = rigOf(actor);
    const g = createGait(actor);
    const pose = gaitPose(actor, g, {});
    const ops = gaitDrawOps(actor, pose, []);
    for (const op of ops) assert.ok(Math.abs(op.rot) < 1e-9, `${actor} ${op.part} rest rotation`);
    const nearFoot = ops.find(o => o.part === 'nearFoot');
    assert.ok(Math.abs(nearFoot.x - rig.ankle.near[0]) < 1e-6);
    assert.ok(Math.abs(nearFoot.y - rig.ankle.near[1]) < 1e-6);
    for (let i = 0; i < 120; i++) stepGait(g, 1 / 60, 0, { dirX: 1 });
    assert.equal(g.phase, 0);
    assert.equal(g.mode, 'idle');
    for (let i = 0; i < 90; i++) stepGait(g, 1 / 60, 100 / 60, { dirX: 1 });
    const reach = legReach(actor, gaitPose(actor, g, {}));
    assert.ok(reach.near < 1 && reach.far < 1, 'IK reach stays grounded');
  }
});

test('compact art metadata, throw strips, portraits and sw-assets stay in sync', async () => {
  const meta = JSON.parse(await readFile(new URL('../art/shinobi/atlas.json', import.meta.url), 'utf8'));
  assert.deepEqual(SHINOBI_ART, meta);
  assert.deepEqual(SHINOBI_ART.shinobi.origin, [118.0, 344.0]);
  assert.deepEqual(SHINOBI_ART.kunoichi.origin, [82.0, 345.0]);
  assert.notDeepEqual(SHINOBI_ART.shinobi.throw.handDraw, SHINOBI_ART.kunoichi.throw.handDraw);
  assert.ok(SHINOBI_ART.shinobi.throw.handDraw[0][1] < -40 && SHINOBI_ART.kunoichi.throw.handDraw[0][1] < -40);
  assert.ok(SHINOBI_ART.shinobi.shuriken && SHINOBI_ART.shinobi.shuriken.w > 10 && SHINOBI_ART.shinobi.shuriken.h > 10);
  const gaitJson = JSON.parse(await readFile(new URL('../art/gait/atlas.json', import.meta.url), 'utf8'));
  for (const actor of ['shinobi', 'kunoichi']) {
    assert.equal(GAIT_ATLAS[actor].image, gaitJson[actor].image);
    assert.deepEqual(GAIT_ATLAS[actor].parts, gaitJson[actor].parts);
    assert.deepEqual(GAIT_ATLAS[actor].joints, gaitJson[actor].joints);
    assert.equal(GAIT_ATLAS[actor].image, `gait-${actor}.webp`);
    assert.ok(!GAIT_ATLAS[actor].image.includes('bow'), 'no bow art reused');
    assert.ok(gaitJson[actor].parts.torso && gaitJson[actor].parts.nearThigh && gaitJson[actor].parts.farFoot);
    const gaitFile = await stat(new URL(`../assets/sprites/gait-${actor}.webp`, import.meta.url));
    assert.ok(gaitFile.size > 8000 && gaitFile.size < 90000, `gait-${actor} compact (${gaitFile.size} B)`);
    const throwFile = await stat(new URL(`../assets/sprites/${SHINOBI_ART[actor].throw.file}`, import.meta.url));
    assert.ok(throwFile.size > 20000 && throwFile.size < 260000, `throw strip compact (${throwFile.size} B)`);
    const header = (await readFile(new URL(`../assets/sprites/${SHINOBI_ART[actor].throw.file}`, import.meta.url))).subarray(0, 16).toString('latin1');
    assert.ok(header.startsWith('RIFF') && header.includes('WEBP'), 'WebP container');
    const still = await readFile(new URL(`../assets/sprites/ally_${actor}.webp`, import.meta.url));
    assert.ok(still.length > 8000 && still.toString('latin1', 0, 4) === 'RIFF');
    assert.equal(SHINOBI_ART[actor].throw.cellW * 4 > SHINOBI_ART[actor].throw.cellH, true);
  }
  assert.equal(ALLY_MOTIONS.shinobi_kunai.file, 'shinobi-throw.webp');
  assert.equal(ALLY_MOTIONS.kunoichi_shuriken.file, 'kunoichi-throw.webp');
  for (const key of ['shinobi_kunai', 'shinobi_shuriken', 'kunoichi_kunai', 'kunoichi_shuriken']) {
    assert.ok(ALLY_MOTIONS[key].handDraw.length === 4 && ALLY_MOTIONS[key].anchorPx.length === 2);
  }
  for (const role of ['shinobi', 'kunoichi']) {
    const sheet = await stat(new URL(`../assets/portraits/recruits-${role}.webp`, import.meta.url));
    assert.ok(sheet.size > 5000);
  }
  const assets = await readFile(new URL('../sw-assets.js', import.meta.url), 'utf8');
  for (const file of [
    'js/shinobi.js', 'js/shinobi-art.js',
    'assets/sprites/gait-shinobi.webp', 'assets/sprites/gait-kunoichi.webp',
    'assets/sprites/shinobi-throw.webp', 'assets/sprites/kunoichi-throw.webp',
    'assets/sprites/shinobi-shuriken.webp', 'assets/sprites/ally_shinobi.webp',
    'assets/sprites/ally_kunoichi.webp',
    'assets/portraits/recruits-shinobi.webp', 'assets/portraits/recruits-kunoichi.webp',
  ]) assert.ok(assets.includes(`'${file}'`), `sw-assets lists ${file}`);
  const [renderer, world, allyMotion] = await Promise.all([
    readFile(new URL('../js/renderer.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/world.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/ally-motion.js', import.meta.url), 'utf8'),
  ]);
  assert.match(renderer, /drawCaltrops\(/);
  assert.match(renderer, /drawSmokeClouds\(/);
  assert.match(renderer, /drawKunai\(/);
  assert.match(renderer, /drawShuriken\(/);
  assert.match(world, /triggerSmokeEscape\(/);
  assert.match(world, /interruptEnemy\(/);
  assert.match(world, /placeCaltrops\(/);
  assert.match(allyMotion, /shinobiActorFor/);
  assert.ok(SHINOBI_WEAPONS.includes('kunai') && SHINOBI_WEAPONS.includes('shuriken'));
});


test('a distant critical ally cannot shadow a nearer living heal, even after mastery', () => {
  const world=makeWorld();
  const healer=makeAlly({x:500,y:800,weapon:'bow',healCooldown:0,atk:1000,mastery:{heal:20,trap:0}});
  const distant=makeAlly({x:500+ALLY_HEAL.range+1,y:800,hp:1,maxHp:100});
  const near=makeAlly({x:510,y:800,hp:50,maxHp:100});
  world.allies=[healer,distant,near];
  assert.equal(pickHealTarget(healer,world.allies),near);
  assert.ok(world.tryAllySupport(healer,DT));
  assert.equal(distant.hp,1);
  assert.equal(near.hp,50+ALLY_HEAL.maxAmount);
});

test('powder and ordinary throws launch from the hand on the rendered facing side', () => {
  for(const side of [-1,1]) for(const kind of ['kunai','shuriken']){
    const world=makeWorld();
    const a=makeAlly({x:500,y:800,facingX:-side,weapon:kind});
    const target=makeEnemy({x:a.x+side*90,y:820});
    const hand=throwReleaseOffset(a);
    const powder=world.throwPowderBall(a,target);
    assert.equal(powder.x,a.x+side*hand.x);
    assert.equal(a.facingX,side);
    a.facingX=-side;
    world.resolveAllyBasicAttack(a,target,10,0);
    assert.equal(world.projectiles.at(-1).x,a.x+side*hand.x);
    assert.equal(a.facingX,side);
  }
});
