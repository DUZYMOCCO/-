import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STAGES, ROSTER_SIZE } from '../js/data.js';
import {
  createInitialSave, normalizeSave, computeStageReward, retreatLooksLikely,
  resolveRosterAfterBattle, isStageUnlocked, normalizeMaterials, addMaterials,
  RETREAT_SECONDS, SAVE_VERSION,
} from '../js/rules.js?v=44';
import { BattleWorld } from '../js/world.js?v=32';
import { OboroApp } from '../js/ui.js?v=32';

const DT = 0.05;
const STAGE = STAGES[0];

function fakeButton() {
  const classes = new Set();
  return {
    disabled: false,
    innerHTML: '',
    textContent: '',
    attrs: {},
    classList: {
      toggle(name, force) {
        if (force === undefined) { if (classes.has(name)) classes.delete(name); else classes.add(name); }
        else if (force) classes.add(name); else classes.delete(name);
      },
      contains(name) { return classes.has(name); },
      remove(name) { classes.delete(name); },
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
  };
}

function dummyEnemy() {
  return {
    id: 'dummy_enemy', typeId: 'ashigaru', name: 'dummy', x: 2200, y: 200, radius: 15,
    alive: true, hp: 50, maxHp: 50, vx: 0, vy: 0, ward: 0, maxWard: 0, brokenTimer: 0,
    facingX: -1, facingAngle: Math.PI, attackMotion: null, swingAnim: 0, hurtFlash: 0,
    atkTimer: 999, kbX: 0, kbY: 0, weapon: 'katana', isYokai: false, isBoss: false,
  };
}

// Real BattleWorld on stage 1 with AI stubbed out so time, input and the retreat
// clock are fully deterministic. One idle far-away enemy keeps the wave open.
function makeWorld({ save = createInitialSave(), enemyStub = null } = {}) {
  const initial = normalizeSave(save);
  const results = [];
  const w = new BattleWorld(STAGE, initial, { onFinish: r => results.push(r) });
  w.startPlaying();
  w.enemies = [dummyEnemy()];
  w.spawnQueue = [];
  w.updateAllies = () => {};
  w.updateEnemies = enemyStub || (() => {});
  w.updateProjectiles = () => {};
  w.updateTelegraphs = () => {};
  w.player.x = 500;
  w.player.y = 800;
  w.player.invuln = 0;
  return { w, results, initial };
}

function offerRetreat(w) {
  w.player.hp = Math.max(1, Math.floor(w.player.maxHp * 0.3));
  assert.equal(w.updateRetreatAvailability(), true);
}

function finishByRetreat(w) {
  offerRetreat(w);
  assert.equal(w.requestRetreat(), true);
  w.retreatTimer = 0.1; // jump near departure instead of stepping the whole 10 seconds
  w.update(DT);
  w.update(DT);
}

// ---------- pure rules ----------

test('retreat offer: low HP or a badly thinned line, latched in the world', () => {
  assert.equal(RETREAT_SECONDS, 10);
  assert.equal(retreatLooksLikely({ hp: 35, maxHp: 100, standingAllies: 30, initialAllies: 30 }), true);
  assert.equal(retreatLooksLikely({ hp: 36, maxHp: 100, standingAllies: 30, initialAllies: 30 }), false);
  assert.equal(retreatLooksLikely({ hp: 100, maxHp: 100, standingAllies: 14, initialAllies: 30 }), true);
  assert.equal(retreatLooksLikely({ hp: 100, maxHp: 100, standingAllies: 15, initialAllies: 30 }), false);
  assert.equal(retreatLooksLikely({ hp: 0, maxHp: 100, standingAllies: 0, initialAllies: 30 }), false, 'dead is defeat, not retreat');

  const { w } = makeWorld();
  assert.equal(w.retreatAvailable, false, 'not offered on a healthy opening');
  assert.equal(w.updateRetreatAvailability(), false);
  assert.equal(w.requestRetreat(), false, 'cannot choose before it is offered');
  offerRetreat(w);
  // Healing back up or rally does not take the offer away again.
  w.player.hp = w.player.maxHp;
  w.update(DT);
  assert.equal(w.retreatAvailable, true);

  const thin = makeWorld();
  for (const a of thin.w.allies) a.alive = false;
  thin.w.allies[0].alive = true;
  assert.equal(thin.w.updateRetreatAvailability(), true, 'most allies fallen also offers retreat');
});

test('retreat reward: combat merit kept, no clear/concession/first-clear/unlock', () => {
  const base = normalizeSave({ ...createInitialSave(), merit: 40, points: 2, materials: { forgeScrap: 2 } });
  const peerOutcomes = Object.fromEntries(base.roster.map(p => [p.id, { alive: true, battleKills: 0 }]));
  const pickedLoot = { forgeScrap: 1, bogus: 99 };
  const retreat = computeStageReward({
    save: base, stage: STAGE, won: false, retreated: true,
    battleMerit: 60, kills: 3, yokaiKills: 0, rescued: 1, maxCombo: 5, peerOutcomes, pickedLoot,
  });
  assert.equal(retreat.retreated, true);
  assert.equal(retreat.earnedMerit, 80, '60 earned in combat + 1 rescue x20, no stage bonus at all');
  assert.equal(retreat.nextSave.merit, 120);
  assert.equal(retreat.firstClear, false);
  assert.deepEqual(retreat.nextSave.clearedStages, []);
  assert.equal(retreat.nextSave.bestStage, 0);
  assert.equal(isStageUnlocked(retreat.nextSave, 2), false);
  assert.equal(retreat.nextSave.battlesSurvived, 1);
  assert.equal(retreat.nextSave.battlesTotal, 1);
  // Only the merit milestone (100) yields a point; no clearPoints from a retreat.
  assert.equal(retreat.earnedPoints, 1);
  assert.equal(retreat.nextSave.points, 3);
  // Ledger: existing 2 + the 1 physically picked item; unknown keys are dropped.
  assert.deepEqual(retreat.nextSave.materials, { forgeScrap: 3 });
  assert.deepEqual(retreat.lootPicked, { forgeScrap: 1 });
  assert.equal('bogus' in retreat.nextSave.materials, false);

  // Ordinary defeat creates no post-battle save; victory retains clear and first-clear.
  const defeat = computeStageReward({
    save: base, stage: STAGE, won: false,
    battleMerit: 60, kills: 3, yokaiKills: 0, rescued: 1, maxCombo: 5, peerOutcomes, pickedLoot: {},
  });
  assert.equal(defeat.retreated, false);
  assert.equal(defeat.earnedMerit, 0);
  assert.equal(defeat.nextSave, null);
  assert.deepEqual(base.materials, { forgeScrap: 2 });

  const win = computeStageReward({
    save: base, stage: STAGE, won: true,
    battleMerit: 60, kills: 3, yokaiKills: 0, rescued: 1, maxCombo: 5, peerOutcomes,
  });
  assert.equal(win.firstClear, true);
  assert.ok(win.earnedPoints >= STAGE.clearPoints);
  assert.equal(isStageUnlocked(win.nextSave, 2), true);
  assert.equal(win.nextSave.battlesSurvived, 1);
});

test('retreat roster rule: missing or fallen outcomes do not survive, standers grow once', () => {
  const save = normalizeSave(createInitialSave());
  const [a, b, c] = save.roster;
  const outcomes = Object.fromEntries(save.roster.map(p => [p.id, { alive: true, battleKills: 0 }]));
  outcomes[a.id] = { alive: true, battleKills: 4, toughnessCredit: 40 };
  outcomes[b.id] = { alive: false, battleKills: 0, toughnessCredit: 0 };
  delete outcomes[c.id]; // treated as left behind on retreat
  const res = resolveRosterAfterBattle(save.roster, outcomes, save.nextPeerSeed, { treatMissingAsFallen: true });
  assert.equal(res.roster.length, ROSTER_SIZE - 2);
  assert.equal(res.recruitOffers.length, 2);
  assert.equal(res.roster.some(p => p.id === b.id || p.id === c.id), false);
  assert.deepEqual(res.deadList.map(d => d.name).sort(), [b.name, c.name].sort());
  const surv = res.roster.find(p => p.id === a.id);
  assert.equal(surv.survived, a.survived + 1);
  assert.equal(surv.kills, a.kills + 4);
  assert.equal(surv.toughness, 40);
  // Default (win/defeat) behaviour is unchanged: missing outcomes are not treated as fallen.
  const legacy = resolveRosterAfterBattle(save.roster, { [a.id]: { alive: true } }, save.nextPeerSeed);
  assert.equal(legacy.deadList.length, 0);
  assert.equal(legacy.roster.find(p => p.id === a.id).survived, a.survived + 1);
});

test('materials ledger: save migration is backwards compatible and bounded', () => {
  assert.equal(SAVE_VERSION, 5);
  const old = createInitialSave();
  delete old.materials;
  old.version = 3;
  const migrated = normalizeSave(old);
  assert.deepEqual(migrated.materials, { forgeScrap: 0 });
  const kept = normalizeSave({ ...old, materials: { forgeScrap: 7, junk: 3, negative: -4 } });
  assert.deepEqual(kept.materials, { forgeScrap: 7 });
  assert.deepEqual(normalizeMaterials({ forgeScrap: 2.9, other: 5 }), { forgeScrap: 2 });
  assert.deepEqual(addMaterials({ forgeScrap: 2 }, { forgeScrap: 3, other: 9 }), { forgeScrap: 5 });
  const roundTrip = normalizeSave(JSON.parse(JSON.stringify(kept)));
  assert.deepEqual(roundTrip.materials, { forgeScrap: 7 });
  assert.equal(normalizeSave(null).materials.forgeScrap, 0);
});

// ---------- world clock & controls ----------

test('10 seconds of active play: counts only while playing and visible, then departs', () => {
  const { w, results } = makeWorld();
  offerRetreat(w);
  assert.equal(w.requestRetreat(), true);
  assert.equal(w.retreatTimer, RETREAT_SECONDS);
  assert.equal(w.requestRetreat(), false, 'choosing twice cannot reset or shorten the countdown');
  assert.equal(w.retreatTimer, 10);

  // Paused time does not count, and the offer stays available.
  w.togglePause();
  assert.equal(w.state, 'paused');
  for (let i = 0; i < 40; i++) w.update(DT);
  assert.equal(w.retreatTimer, 10);
  assert.equal(w.retreatAvailable, true);
  w.togglePause();
  assert.equal(w.state, 'playing');

  // Hidden time does not count either.
  w.visible = false;
  for (let i = 0; i < 60; i++) w.update(DT);
  assert.equal(w.retreatTimer, 10);
  w.visible = true;

  // Active play keeps normal actions: moving and slashing still work during the countdown.
  const x0 = w.player.x;
  w.input.mx = 1;
  assert.equal(w.triggerSlash(), true);
  for (let i = 0; i < 199; i++) w.update(DT);
  assert.ok(w.player.x > x0 + 100, 'player keeps moving during the countdown');
  assert.equal(w.state, 'playing', 'still fighting at 9.95s');
  assert.ok(w.retreatTimer > 0 && w.retreatTimer <= 0.0500001, `remaining ${w.retreatTimer}`);
  w.update(DT); // 200th active tick = 10.0s
  assert.equal(w.state, 'retreat');
  assert.equal(results.length, 1);
  assert.equal(results[0].outcome, 'retreat');
  assert.equal(results[0].won, false);
  assert.equal(results[0].retreated, true);
  assert.equal(results[0].firstClear, false);
  assert.equal(results[0].earnedMerit, 0, 'no fighting, no merit, and no concession');
  assert.deepEqual(results[0].nextSave.clearedStages, []);
  // Once departed, further updates or finish calls change nothing.
  const snapshot = JSON.stringify(results[0].nextSave);
  w.update(DT);
  w.finishBattle(true);
  w.finishBattle('retreat');
  assert.equal(results.length, 1);
  assert.equal(JSON.stringify(results[0].nextSave), snapshot);
});

test('rescuing still works during the countdown', () => {
  const { w, results } = makeWorld();
  const peer = w.allies.find(a => a.isPeer);
  for (const a of w.allies) { if (a !== peer) { a.x = 100; a.y = 1500; } }
  peer.x = w.player.x + 70;
  peer.y = w.player.y;
  w.handleAllyDeath(peer);
  w.player.x += 45;
  assert.ok(peer.downed);
  offerRetreat(w);
  w.requestRetreat();
  for (let i = 0; i < 6; i++) w.update(DT); // remaining 4 -> 3.7, rescue window opens
  assert.equal(peer.alive, true);
  assert.equal(w.rescued, 1);
  assert.equal(w.battleMerit, 18);
  assert.equal(w.retreatTimer < 10, true);
  w.retreatTimer = 0.05;
  w.update(DT);
  const res = results[0];
  assert.equal(res.outcome, 'retreat');
  assert.equal(res.earnedMerit, 38, '18 combat merit + 20 rescue bonus earned during the countdown are kept');
  assert.equal(res.deadPeers.length, 0);
  assert.equal(res.nextSave.roster.find(p => p.id === peer.peerId).survived, peer.survived + 1);
});

test('precedence: victory on the departure tick is a normal win', () => {
  const { w, results } = makeWorld();
  offerRetreat(w);
  w.requestRetreat();
  w.retreatTimer = 0.05;
  w.waveIndex = STAGE.waves.length - 1; // last wave
  w.spawnQueue = [];
  w.enemies = [];
  w.waveClearDelay = 0.75;
  w.battleMerit = 6; // the player already contributed before the deciding tick
  w.update(DT);
  assert.equal(w.state, 'victory');
  const res = results[0];
  assert.equal(res.outcome, 'victory');
  assert.equal(res.won, true);
  assert.equal(res.retreated, false);
  assert.equal(res.firstClear, true);
  assert.equal(res.earnedMerit, STAGE.clearMerit + 6);
  assert.deepEqual(res.nextSave.clearedStages, [1]);
  assert.equal(isStageUnlocked(res.nextSave, 2), true);
  assert.equal(res.nextSave.battlesSurvived, 1);
});

test('precedence: true player defeat on the departure tick stays an ordinary defeat', () => {
  const { w, results } = makeWorld({
    enemyStub() { w.damagePlayer(9999); },
  });
  offerRetreat(w);
  w.player.hp = 5; // the low HP that made retreat available; the blow still lands
  w.requestRetreat();
  w.retreatTimer = 0.05;
  w.battleMerit = 60;
  w.rescued = 1;
  w.update(DT);
  assert.equal(w.state, 'defeat');
  const res = results[0];
  assert.equal(res.outcome, 'defeat');
  assert.equal(res.retreated, false);
  assert.equal(res.won, false);
  assert.equal(res.earnedMerit, 0);
  assert.equal(res.firstClear, false);
  assert.equal(res.retreatFailed, true);
  assert.equal(res.nextSave, null);
});

// ---------- survivors at departure ----------

test('departure evacuates standing and still-rescuable peers; confirmed dead stay behind', () => {
  const save = normalizeSave({ ...createInitialSave(), materials: { forgeScrap: 2 } });
  const { w, results } = makeWorld({ save });
  const peers = w.allies.filter(a => a.isPeer && a.peerId);
  const [withdraw, downed, dead, ...rest] = peers;
  for (const a of w.allies) { a.x = 100; a.y = 1500; }
  const before = Object.fromEntries(w.save.roster.map(p => [p.id, { survived: p.survived, kills: p.kills, maxHp: p.maxHp }]));

  // Withdrawing peer: standing, contributed kills and took real damage.
  withdraw.x = 900; withdraw.y = 900; withdraw.alive = true; withdraw.battleKills = 3;
  withdraw.toughnessDamage = 40;
  // Downed peer: waiting for rescue far from everyone.
  downed.x = 2000; downed.y = 1400;
  w.handleAllyDeath(downed);
  assert.ok(downed.downed, 'peer starts downed and unrescued');
  // Confirmed death earlier in the battle.
  dead.x = 2000; dead.y = 400;
  dead.rescueUsed = true;
  w.handleAllyDeath(dead);
  assert.equal(dead.alive, false);
  assert.equal(dead.downed, undefined);
  const deadCountBefore = w.deadPeerCount;

  // Story NPC and generic troops never join the roster ledger.
  const npc = w.allies.find(a => a.isStoryNpc);
  const extra = w.allies.find(a => !a.isPeer && !a.isStoryNpc);
  assert.ok(npc && extra);
  npc.x = 1200; npc.y = 800; extra.x = 1220; extra.y = 820;

  // Pick one scrap; leave another on the ground.
  w.player.x = 500; w.player.y = 800;
  w.spawnLootDrop(508, 800, 'forgeScrap');
  w.spawnLootDrop(300, 300, 'forgeScrap');
  w.pickedLoot = {};
  offerRetreat(w);
  w.requestRetreat();
  w.retreatTimer = 0.1;
  w.input.mx = 1;
  w.update(DT);
  assert.equal(w.pickedLoot.forgeScrap, 1);
  w.input.mx = 0;
  w.update(DT);

  assert.equal(w.state, 'retreat');
  const res = results[0];
  assert.equal(res.outcome, 'retreat');
  assert.equal(res.won, false);
  assert.equal(res.retreated, true);
  assert.equal(res.kills, 0);
  assert.equal(res.earnedMerit, 0);

  assert.equal(downed.alive, true);
  assert.equal(downed.downed, null);
  assert.equal(res.retreatRecoveredPeers,1);
  assert.equal(res.rescued,0,'evacuation is not an in-battle rescue bonus');
  assert.equal(dead.alive, false);
  assert.equal(w.deadPeerCount, deadCountBefore);

  const nextRoster = res.nextSave.roster;
  assert.equal(nextRoster.length, ROSTER_SIZE - 1);
  assert.equal(res.nextSave.recruitOffers.length, 1);
  assert.equal(res.recruitedPeers.length, 0);
  const wAfter = nextRoster.find(p => p.id === withdraw.peerId);
  assert.ok(wAfter, 'standing peer withdrew');
  assert.equal(wAfter.survived, before[withdraw.peerId].survived + 1);
  assert.equal(wAfter.kills, before[withdraw.peerId].kills + 3);
  assert.ok(wAfter.maxHp > before[withdraw.peerId].maxHp);
  assert.ok(wAfter.toughness > 0, 'measured toughness growth kept');
  for (const gone of [dead]) {
    assert.equal(nextRoster.some(p => p.id === gone.peerId), false, 'left behind peer is not in the roster');
    assert.ok(res.deadPeers.some(d => d.name === gone.name));
  }
  assert.equal(res.deadPeers.length, 1);
  assert.equal(res.nextSave.fallenCount, 1);
  assert.equal(res.survivedPeers.length, ROSTER_SIZE - 1);
  for (const survivor of res.survivedPeers) {
    const beforeP = before[survivor.id];
    assert.equal(survivor.survived, beforeP.survived + 1);
  }
  assert.equal(res.survivedPeers.some(p => p.id === npc.id || p.id === extra.id), false, 'no generic army extraction');
  assert.equal(nextRoster.some(p => p.id === npc.id || p.id === extra.id), false);

  // Materials: 2 carried in + 1 picked = 3; the uncollected scrap is lost.
  assert.deepEqual(res.nextSave.materials, { forgeScrap: 3 });
  assert.deepEqual(res.lootPicked, { forgeScrap: 1 });
  assert.equal(w.loot.length, 1, 'uncollected drop remains on the field');

  // Persisted save reloads identically (reload / retry base).
  const reloaded = normalizeSave(JSON.parse(JSON.stringify(res.nextSave)));
  assert.deepEqual(reloaded.materials, { forgeScrap: 3 });
  assert.equal(reloaded.merit, res.nextSave.merit);
  assert.equal(reloaded.fallenCount, 1);
  assert.equal(reloaded.roster.length, ROSTER_SIZE - 1);
  assert.equal(reloaded.recruitOffers.length, 1);
});

// ---------- loot pickup ----------

test('forge scrap drops deterministically on every 5th defeat and is clearly a forgeScrap item', () => {
  const { w } = makeWorld();
  const res = { totalHpDamage: 50, wardDamage: 0, flameDamage: 0, brokeWard: false, resisted: false, spiritIneffective: false };
  for (let i = 1; i <= 11; i++) {
    const e = { ...dummyEnemy(), id: `e${i}`, x: 800 + i * 12, y: 900, hp: 10, merit: 5 };
    w.applyEnemyDamage(e, res, 0, 80, null);
    assert.equal(e.alive, false);
    assert.equal(w.loot.length, Math.floor(i / 5), `drop count after ${i} kills`);
    if (i === 5) {
      assert.equal(w.loot[0].kind, 'forgeScrap');
      assert.equal(w.loot[0].x, 800 + 5 * 12);
      assert.equal(w.loot[0].y, 900);
    }
  }
  assert.equal(w.kills, 11);
  assert.equal(w.battleMerit, 0, 'unit kills still drop scrap but only player kills award personal merit');
  assert.equal(w.pickedLoot.forgeScrap, undefined, 'drops are not collected until the player walks over them');
});

test('pickup requires proximity and active play; duplicates do not double-count', () => {
  const { w, results } = makeWorld();
  const drop = w.spawnLootDrop(900, 800, 'forgeScrap');
  assert.ok(drop);
  w.update(DT); // player at (500,800): too far
  assert.equal(w.pickedLoot.forgeScrap, undefined);
  assert.equal(w.loot.length, 1);

  // Standing on the drop while paused or hidden collects nothing.
  w.player.x = 900; w.player.y = 800;
  w.togglePause();
  w.update(DT); w.update(DT);
  assert.equal(w.pickedLoot.forgeScrap, undefined);
  w.togglePause();
  w.visible = false;
  w.update(DT);
  assert.equal(w.pickedLoot.forgeScrap, undefined);
  w.visible = true;
  assert.equal(w.loot.length, 1);

  // Active proximity collects exactly once.
  w.update(DT);
  assert.equal(w.pickedLoot.forgeScrap, 1);
  assert.equal(w.loot.length, 0);
  w.updateLootPickups();
  w.update(DT); w.update(DT);
  assert.equal(w.pickedLoot.forgeScrap, 1, 'same pickup cannot be collected twice');

  // A second scrap that is never reached stays out of the ledger.
  w.spawnLootDrop(1800, 200, 'forgeScrap');
  finishByRetreat(w);
  const res = results[0];
  assert.equal(res.outcome, 'retreat');
  assert.equal(res.lootPicked.forgeScrap, 1);
  assert.deepEqual(res.nextSave.materials, { forgeScrap: 1 });
});

test('replay / retry / reload: settled rewards and ledger are applied exactly once', () => {
  const { w, results } = makeWorld();
  w.battleMerit = 40;
  w.player.x = 500; w.player.y = 800;
  w.spawnLootDrop(500, 800);
  offerRetreat(w);
  w.requestRetreat();
  w.update(DT); // picks up the scrap (player stands on it)
  assert.equal(w.pickedLoot.forgeScrap, 1);
  w.retreatTimer = 0.05;
  w.update(DT);
  assert.equal(results.length, 1);
  const first = results[0];
  assert.equal(first.earnedMerit, 40);
  assert.deepEqual(first.nextSave.materials, { forgeScrap: 1 });
  const firstSave = JSON.parse(JSON.stringify(first.nextSave));

  // Duplicate finish calls (e.g. a replay/close path) do not re-award.
  w.finishBattle('retreat');
  w.finishBattle(true);
  w.finishBattle(false);
  assert.equal(results.length, 1);

  // Retry from the settled save: a fresh world with no new fighting or pickups
  // adds nothing except another battle count; loot and merit only carry over.
  const { w: retry, results: retryResults } = makeWorld({ save: firstSave });
  finishByRetreat(retry);
  const second = retryResults[0];
  assert.equal(second.outcome, 'retreat');
  assert.equal(second.earnedMerit, 0);
  assert.deepEqual(second.nextSave.materials, { forgeScrap: 1 });
  assert.equal(second.nextSave.merit, firstSave.merit);
  assert.equal(second.nextSave.battlesTotal, firstSave.battlesTotal + 1);
  assert.equal(second.nextSave.clearedStages.length, 0);
  assert.equal(second.firstClear, false);

  // Reload keeps the same ledger and progression.
  const reloaded = normalizeSave(JSON.parse(JSON.stringify(second.nextSave)));
  assert.deepEqual(reloaded.materials, { forgeScrap: 1 });
  assert.equal(reloaded.merit, firstSave.merit);
  assert.equal(reloaded.roster.length, ROSTER_SIZE);
});

// ---------- UI control object (real OboroApp prototype methods, fake button) ----------

test('UI control: offers quietly, click starts the countdown, label ticks, ignores re-click, hides when ended', () => {
  const { w } = makeWorld();
  const app = Object.create(OboroApp.prototype);
  app.world = w;
  app._retreatShown = null;
  app.el = {
    btnRetreat: fakeButton(),
    btnTalisman: fakeButton(),
    btnBarrier: fakeButton(),
    btnDash: fakeButton(),
  };
  const btn = app.el.btnRetreat;

  app.updateRetreatControl();
  assert.equal(btn.classList.contains('oboro-hidden'), true, 'hidden on a healthy opening');
  app.onRetreatClick();
  assert.equal(w.retreatTimer, null, 'click before the offer does nothing');

  offerRetreat(w);
  app.updateRetreatControl();
  assert.equal(btn.classList.contains('oboro-hidden'), false);
  assert.equal(btn.classList.contains('counting'), false);
  assert.equal(btn.disabled, false);
  assert.equal(btn.textContent, '撤退');

  app.onRetreatClick();
  assert.equal(w.retreatTimer, 10);
  app.updateRetreatControl();
  assert.equal(btn.classList.contains('counting'), true);
  assert.equal(btn.disabled, true);
  assert.match(btn.innerHTML, /10\.0/);

  // Countdown label follows the active clock; a second press cannot restart it.
  w.retreatTimer = 6.2;
  app.onRetreatClick();
  assert.equal(w.retreatTimer, 6.2);
  app.updateRetreatControl();
  assert.match(btn.innerHTML, /6\.2/);

  // Paused: the control stays shown (under the pause dialog) with a frozen value.
  w.togglePause();
  for (let i = 0; i < 20; i++) w.update(DT);
  app.updateRetreatControl();
  assert.equal(btn.classList.contains('oboro-hidden'), false);
  assert.match(btn.innerHTML, /6\.2/);
  w.togglePause();

  // Ended battle hides the control.
  w.retreatTimer = 0.05;
  w.update(DT);
  assert.equal(w.state, 'retreat');
  app.updateRetreatControl();
  assert.equal(btn.classList.contains('oboro-hidden'), true);
});

// ---------- UI wiring (static checks; the real UI is exercised in the browser) ----------

test('edge control wiring: quiet left-edge button, countdown, pause/hidden gating, distinct result', async () => {
  const [ui, css, sw, index] = await Promise.all([
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../css/oboro-risshi.css', import.meta.url), 'utf8'),
    readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/index.js', import.meta.url), 'utf8'),
  ]);
  assert.match(ui, /<button class="ob-retreat-edge oboro-hidden" id="ob-retreat-edge"/);
  assert.match(ui, /onRetreatClick\(\)[\s\S]*?w\.requestRetreat\(\)/);
  assert.match(ui, /updateRetreatControl\(\)[\s\S]*?w\.retreatTimer\.toFixed\(1\)|updateRetreatControl\(\)[\s\S]*?sec\.toFixed\(1\)/);
  assert.match(ui, /updateHUD[\s\S]*?this\.updateRetreatControl\(\)/);
  assert.match(ui, /document\.hidden[\s\S]*?world\.visible = !hidden/);
  assert.match(ui, /if \(this\.world && !document\.hidden\)/);
  assert.match(ui, /state === 'retreat'/);
  assert.match(ui, /retreat \? '撤退成功' : result\.retreatFailed \? '討死・撤退失敗' : '討死'/);
  assert.match(css, /\.ob-retreat-edge \{[\s\S]*?left: 0;[\s\S]*?z-index: 18;/);
  assert.match(css, /\.ob-retreat-edge\.counting \{/);
  assert.match(css, /\.ob-result-title\.retreat \{/);
  // z-index 18 sits under the pause/result modals (30) so pause covers the countdown.
  assert.match(css, /\.ob-modal-backdrop \{[\s\S]*?z-index: 30;/);
  assert.ok(Number(sw.match(/\bversion: 'v(\d+)'/)?.[1]) >= 22, 'cache is no older than the retreat release');
  const gameVersion = sw.match(/\bgameVersion: '(\d+)\.(\d+)\.(\d+)'/);
  assert.ok(gameVersion && (Number(gameVersion[1]) > 0 || Number(gameVersion[2]) >= 7));
  assert.ok(Number(index.match(/css\/oboro-risshi\.css\?v=(\d+)/)?.[1]) >= 21);
});

test('ordinary defeat blocks post-finish wave spawning and forfeits carried scrap', () => {
  const {w, results} = makeWorld();
  offerRetreat(w);
  w.requestRetreat();
  w.retreatTimer = .05;
  w.pickedLoot.forgeScrap = 1;
  w.waveIndex = 0;
  w.waveClearDelay = .75;
  w.spawnQueue = [];
  w.enemies = [];
  w.updateEnemies = () => w.damagePlayer(10000);
  w.prepareWave = () => assert.fail('wave prepared after defeat');
  w.update(DT);
  assert.equal(results.length, 1);
  assert.equal(results[0].outcome, 'defeat');
  assert.equal(results[0].nextSave, null);
  assert.equal(w.save.materials.forgeScrap, 0);
});

test('wounded standing peer withdraws with gear-independent growth and victory banks scrap', () => {
  const {w, results} = makeWorld();
  const a=w.allies.find(a=>a.isPeer);
  a.hp=1; a.needsRescue=true;
  finishByRetreat(w);
  assert.ok(results[0].nextSave.roster.some(p=>p.id===a.peerId && p.survived===a.survived+1));
  const fresh = makeWorld();
  fresh.w.pickedLoot.forgeScrap = 1;
  fresh.w.finishBattle(true);
  assert.equal(fresh.results[0].nextSave.materials.forgeScrap, 1);
});

test('successful 10s retreat transports peers still rescuable at the order and newly downed during the countdown', () => {
  const {w,results} = makeWorld();
  const [dead, first, during] = w.allies.filter(a => a.isPeer);
  for (const [i,a] of [dead,first,during].entries()) { a.x = 2100; a.y = 1100 + i * 120; }
  w.handleAllyDeath(dead);
  dead.downed.remaining = DT;
  w.update(DT);
  assert.equal(dead.downed,null);
  assert.equal(dead.alive,false);

  w.handleAllyDeath(first);
  first.downed.remaining = .01;
  offerRetreat(w);
  assert.equal(w.requestRetreat(),true);
  for (let i=0;i<60;i++) w.update(DT);
  assert.equal(first.downed.remaining,0);
  assert.ok(first.downed.effect.pending && first.downed.effect.life > 0);
  w.handleAllyDeath(during);
  assert.equal(during.downed.evacuationWaiting,true);
  for (let i=60;i<200;i++) w.update(DT);
  const [res] = results;
  assert.equal(res.outcome,'retreat');
  assert.equal(res.rescued,0,'transport does not add the active rescue bonus');
  assert.equal(res.retreatRecoveredPeers,2);
  assert.deepEqual(res.retreatRecoveredNames.sort(),[first.displayName,during.displayName].sort());
  assert.ok(!res.nextSave.roster.some(p=>p.id===dead.id));
  for (const peer of [first,during]) {
    assert.ok(res.nextSave.roster.some(p=>p.id===peer.id));
    assert.equal(peer.downed,null);
  }
});

test('a failed withdrawal never saves anyone waiting for transport', () => {
  const {w,results} = makeWorld();
  const peer = w.allies.find(a=>a.isPeer);
  peer.x = 2180; peer.y = 1450;
  w.handleAllyDeath(peer);
  offerRetreat(w);
  w.requestRetreat();
  for (let i=0;i<90;i++) w.update(DT);
  assert.ok(peer.downed?.evacuationWaiting);
  w.damagePlayer(5000);
  assert.equal(results[0].outcome,'defeat');
  assert.equal(results[0].retreatRecoveredPeers,0);
  assert.equal(results[0].nextSave,null);
});

test('three successful withdrawals can earn the first promotion without clearing a stage', () => {
  let save = createInitialSave();
  for (let i = 1; i <= 3; i++) {
    const peers = Object.fromEntries(save.roster.map(p => [p.id, { alive: true }]));
    const reward = computeStageReward({ save, stage: STAGE, won: false, retreated: true,
      battleMerit: 90, kills: 0, peerOutcomes: peers });
    assert.equal(reward.promoted, i === 3);
    assert.equal(reward.nextSave.battlesSurvived, i);
    assert.deepEqual(reward.nextSave.clearedStages, []);
    save = normalizeSave(JSON.parse(JSON.stringify(reward.nextSave)));
  }
  assert.equal(save.merit, 270);
});
