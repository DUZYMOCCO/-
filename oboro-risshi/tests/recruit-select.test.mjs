import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STAGES, STORY_NPCS, ROSTER_SIZE } from '../js/data.js';
import {
  createInitialSave,
  normalizeSave,
  upgradeSkill,
  peerDetailInfo,
  selectRecruitCandidate,
  drawRecruitCandidates,
  peerCombatStats,
  computeStageReward,
  storyNpcStatsFor,
} from '../js/rules.js?v=44';
import { BattleWorld } from '../js/world.js?v=50';
import { OboroApp } from '../js/ui.js?v=61';
import { recruitPortrait } from '../js/recruit-portrait.js?v=14';
import {
  isShinobiWeapon,
  isShinobiRole,
  MASTERY,
  NINJA_TOOLS,
  healAmountFor,
  healCooldownFor,
} from '../js/shinobi.js?v=1';
import {
  GEAR_ITEMS,
  QUALITY_LABELS,
  emptyEquipment,
  assignGear,
  forgeGear,
  peerGearTotals,
  peerClassOf,
  heroClassLabel,
} from '../js/gear.js?v=6';
import { storage } from '../../common/js/storage.js';

const keep = (value) => JSON.parse(JSON.stringify(value));

function fakeEl(tag = 'div') {
  const classes = new Set();
  return {
    tagName: tag,
    children: [],
    className: '',
    textContent: '',
    innerHTML: '',
    hidden: false,
    disabled: false,
    dataset: {},
    style: { setProperty() {} },
    classList: {
      add: (...names) => names.forEach(n => classes.add(n)),
      remove: (...names) => names.forEach(n => classes.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name); else classes.add(name);
        } else if (force) classes.add(name); else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
    setAttribute() {},
    replaceChildren(...kids) { this.children = kids; },
    append(...kids) { this.children.push(...kids); },
    appendChild(kid) { this.children.push(kid); return kid; },
    addEventListener(type, fn) { (this.listeners ||= {})[type] = fn; },
    click() { this.listeners?.click?.({ target: this }); },
    focus() { this.focused = true; },
    isConnected: true,
  };
}

function rewardWithCasualties(save, deadIds, { won = true, retreated = false } = {}) {
  const outcomes = Object.fromEntries((save.roster || []).map(p => [p.id, { alive: !deadIds.includes(p.id), battleKills: 1 }]));
  return computeStageReward({
    save, stage: STAGES[0], won, retreated, battleMerit: 30, kills: 2, yokaiKills: 0, rescued: 0, maxCombo: 2,
    peerOutcomes: outcomes, pickedLoot: {},
  });
}

const reveal = (save, i=0) => {
  const o=save.recruitOffers[i];
  if(o?.revealed!==false)return save;
  const drawn=drawRecruitCandidates(save,o.id,o.draw);
  assert.ok(drawn.ok);
  return drawn.save;
};

test('one to three casualties persist as vacancies with a three-person shortlist and unchanged survivors', () => {
  for (const casualties of [1, 2, 3]) {
    const save = createInitialSave();
    const deadIds = save.roster.slice(0, casualties).map(p => p.id);
    const reward = rewardWithCasualties(save, deadIds);
    const next = reward.nextSave;
    assert.equal(next.roster.length, ROSTER_SIZE - casualties);
    assert.equal(reward.recruitedPeers.length, 0, 'no automatic lottery members');
    assert.equal(reward.deadPeers.length, casualties);
    assert.equal(reward.vacancies, casualties);
    assert.equal(next.recruitOffers.length, casualties);
    for (const offer of next.recruitOffers) assert.equal(offer.candidates.length, 3);
    for (const peer of save.roster.filter(p => !deadIds.includes(p.id))) {
      const after = next.roster.find(p => p.id === peer.id);
      assert.ok(after, `living ${peer.id} kept`);
      assert.equal(after.name, peer.name);
      assert.equal(after.weapon, peer.weapon);
      assert.deepEqual(after.appearance, peer.appearance);
      assert.equal(after.survived, peer.survived + 1);
      assert.equal(after.kills, peer.kills + 1);
    }
    assert.equal(next.roster.some(p => deadIds.includes(p.id)), false);
    const all = [...next.roster, ...next.recruitOffers.flatMap(o => o.candidates)];
    assert.equal(new Set(all.map(p => p.id)).size, all.length, 'unique ids');
    assert.equal(new Set(all.map(p => p.name)).size, all.length, 'no repeated names within roster+candidates');
    const looks = all.filter(p => !isShinobiRole(p.appearance.role))
      .map(p => `${p.appearance.role}:${p.appearance.tile}:${p.appearance.variant}`);
    assert.equal(new Set(looks).size, looks.length, 'no repeated non-ninja face within roster+candidates');
    for (const offer of next.recruitOffers) {
      for (const cand of offer.candidates) {
        assert.deepEqual(recruitPortrait(cand), cand.appearance, 'candidate face comes from roster assets');
        assert.ok(['soldier', 'archer', 'shinobi', 'kunoichi'].includes(cand.appearance.role));
        assert.deepEqual(cand.equipment, emptyEquipment());
        assert.equal(cand.survived, 0);
        assert.equal(cand.toughness, 0);
      }
    }
    // Several reloads reproduce the exact same shortlist and roster.
    let reloaded = next;
    for (let i = 0; i < 4; i++) reloaded = normalizeSave(keep(reloaded));
    assert.deepEqual(reloaded.recruitOffers, next.recruitOffers);
    assert.deepEqual(reloaded.roster, next.roster);
    assert.equal(reloaded.nextPeerSeed, next.nextPeerSeed);
  }
});

test('shortlists stay identical across reloads while workshop forging, gear gifts and skill upgrades are saved', () => {
  const base = createInitialSave();
  const deadId = base.roster[0].id;
  const reward = rewardWithCasualties(base, [deadId]);
  let save = normalizeSave(keep(reward.nextSave));
  const offers0 = keep(save.recruitOffers);
  const roster0 = keep(save.roster);
  save.materials = { forgeScrap: 10 };
  const forged = forgeGear(save, 'charm_ward_omamori', 2);
  assert.equal(forged.ok, true);
  const bowPeer = save.roster.find(p => p.weapon === 'bow');
  const gifted = assignGear(forged.save, { bagIndex: 0, target: { type: 'peer', peerId: bowPeer.id } });
  assert.equal(gifted.ok, true);
  const skilled = upgradeSkill({ ...gifted.save, points: 3 }, 'bu_blade');
  assert.equal(skilled.upgraded, true);
  assert.deepEqual(skilled.save.recruitOffers, offers0);
  for (let i = 0; i < 3; i++) {
    save = normalizeSave(keep(save));
    assert.deepEqual(save.recruitOffers, offers0);
    assert.deepEqual(save.roster, roster0);
  }
  const afterWork = normalizeSave(keep(skilled.save));
  assert.deepEqual(afterWork.recruitOffers, offers0);
  assert.equal(afterWork.skills.bu_blade, 1);
  assert.equal(afterWork.roster.find(p => p.id === bowPeer.id).equipment.charm.itemId, 'charm_ward_omamori');
  assert.equal(afterWork.roster.length, ROSTER_SIZE - 1);
});

test('a soldier-depleted party gets a viable soldier in every shortlist, and the refill fights in the next battle', () => {
  const base = createInitialSave();
  // Ten archers, zero soldiers: the party that caused the replacement request.
  const roster = base.roster.slice(0, 10).map(p => ({
    ...p, weapon: 'bow', gender: 'male', appearance: undefined, equipment: emptyEquipment(),
    survived: 2, kills: 3, maxHp: 80, atk: 8, mastery: { heal: 0, trap: 0 },
  }));
  const save = normalizeSave({ ...base, roster, recruitOffers: [] });
  assert.equal(save.roster.length, 10);
  assert.equal(save.roster.some(p => ['katana', 'spear'].includes(p.weapon)), false);
  assert.equal(save.recruitOffers.length, 2);
  for (const offer of save.recruitOffers) {
    assert.equal(offer.candidates.length, 3);
    assert.ok(offer.candidates.some(c => ['katana', 'spear'].includes(c.weapon)), 'soldier candidate guaranteed per vacancy');
  }
  // Choosing the soldier fills a real slot under the ordinary class rules.
  const firstOffer = save.recruitOffers[0];
  const soldierCand = firstOffer.candidates.find(c => ['katana', 'spear'].includes(c.weapon));
  assert.equal(peerClassOf(soldierCand), 'soldier');
  assert.equal(heroClassLabel(peerClassOf(soldierCand)), '兵士');
  const pick1 = selectRecruitCandidate(reveal(save), soldierCand.id);
  assert.equal(pick1.ok, true);
  assert.equal(pick1.save.roster.length, 11);
  assert.equal(pick1.save.recruitOffers.length, 1);
  assert.equal(pick1.peer.weapon, soldierCand.weapon);
  assert.equal(pick1.peer.name, soldierCand.name);
  assert.deepEqual(pick1.peer.appearance, soldierCand.appearance);
  assert.deepEqual(pick1.peer.equipment, emptyEquipment());
  const reloaded = normalizeSave(keep(pick1.save));
  assert.equal(reloaded.roster.length, 11);
  assert.ok(reloaded.roster.some(p => p.id === pick1.peer.id && p.weapon === soldierCand.weapon));
  // Second vacancy also offers a soldier; fill to 12.
  const secondOffer = reloaded.recruitOffers[0];
  const soldierCand2 = secondOffer.candidates.find(c => ['katana', 'spear'].includes(c.weapon));
  assert.ok(soldierCand2);
  const pick2 = selectRecruitCandidate(reveal(reloaded), soldierCand2.id);
  assert.equal(pick2.ok, true);
  assert.equal(pick2.save.roster.length, 12);
  assert.equal(pick2.save.recruitOffers.length, 0);
  const full = normalizeSave(keep(pick2.save));
  assert.equal(full.roster.length, 12);
  assert.equal(full.roster.filter(p => ['katana', 'spear'].includes(p.weapon)).length, 2);
  // Both new soldiers deploy in the melee line of the next battle (not in the archer line).
  const battle = new BattleWorld(STAGES[0], full);
  for (const soldier of [pick1.peer, pick2.peer]) {
    const ally = battle.allies.find(a => a.peerId === soldier.id);
    assert.ok(ally, 'refilled soldier is deployed in the next battle');
    assert.equal(ally.weapon, soldier.weapon);
    assert.equal(ally.role, soldier.weapon === 'spear' ? '槍' : '太刀');
    assert.ok(ally.x > 400, 'placed in the melee group line');
  }
  const bowAlly = battle.allies.find(a => a.isPeer && a.weapon === 'bow');
  assert.ok(bowAlly && bowAlly.x < 400, 'archers keep the rear line');
  // The next battle result counts the new soldier as a survivor who grows.
  const results = [];
  const w = new BattleWorld(STAGES[0], full, { onFinish: (r) => results.push(r) });
  w.finishBattle(true);
  assert.equal(results.length, 1);
  assert.equal(results[0].recruitedPeers.length, 0);
  assert.equal(results[0].nextSave.roster.length, 12);
  for (const soldier of [pick1.peer, pick2.peer]) {
    assert.equal(results[0].nextSave.roster.find(p => p.id === soldier.id).survived, 1);
  }
});

test('all legally implemented ordinary roles are reachable as candidates for the player to choose', () => {
  const base = normalizeSave(createInitialSave());
  const weapons = new Set();
  const candidateKeys = new Set();
  const classes = new Set();
  for (let seed = 90; seed <= 130; seed++) {
    const deadId = base.roster[0].id;
    const outcomes = Object.fromEntries(base.roster.map(p => [p.id, { alive: p.id !== deadId }]));
    const board = normalizeSave({ ...base, nextPeerSeed: seed, recruitOffers: [] });
    const res = computeStageReward({ save: board, stage: STAGES[0], won: true, battleMerit: 1, kills: 0, peerOutcomes: outcomes });
    assert.equal(res.nextSave.recruitOffers.length, 1);
    for (const cand of res.nextSave.recruitOffers[0].candidates) {
      weapons.add(cand.weapon);
      candidateKeys.add(`${cand.weapon}:${cand.gender || 'any'}`);
      const cls = peerClassOf(cand);
      classes.add(cls);
      assert.ok(['soldier', 'archer', 'shinobi'].includes(cls), 'candidates only use implemented ordinary classes');
      assert.ok(['katana', 'spear', 'bow', 'kunai', 'shuriken'].includes(cand.weapon));
    }
  }
  for (const weapon of ['katana', 'spear', 'bow']) assert.ok(weapons.has(weapon), `candidate shortlists reach ${weapon}`);
  for (const key of ['kunai:male', 'kunai:female', 'shuriken:male', 'shuriken:female']) {
    assert.ok(candidateKeys.has(key), `candidate shortlists reach ${key}`);
  }
  assert.deepEqual([...classes].sort(), ['archer', 'shinobi', 'soldier']);
  // Choosing a ninja candidate is legal and lands in the roster with its own weapon/gender/face.
  const deadId = base.roster[0].id;
  let pickedNinja = null;
  for (let seed = 90; seed <= 130 && !pickedNinja; seed++) {
    const board = normalizeSave({ ...base, nextPeerSeed: seed, recruitOffers: [], roster: base.roster.filter(p => p.id !== deadId) });
    const ninjaCand = board.recruitOffers[0]?.candidates.find(c => isShinobiWeapon(c.weapon));
    if (!ninjaCand) continue;
    const res = selectRecruitCandidate(reveal(board), ninjaCand.id);
    assert.equal(res.ok, true);
    assert.equal(res.save.roster.length, ROSTER_SIZE);
    assert.equal(res.peer.weapon, ninjaCand.weapon);
    assert.equal(res.peer.gender, ninjaCand.gender);
    assert.equal(res.peer.appearance.role, ninjaCand.gender === 'female' ? 'kunoichi' : 'shinobi');
    pickedNinja = res.peer;
  }
  assert.ok(pickedNinja, 'a ninja candidate can be selected through the ordinary rules');
});

test('selecting a candidate fills exactly one vacancy and leaves living peers and the other shortlist untouched', () => {
  const base = createInitialSave();
  const keepPeer = base.roster.find(p => p.weapon === 'katana');
  const withGear = assignGear({ ...base, gearBag: [{ itemId: 'torso_light_robe', quality: 2 }] }, {
    bagIndex: 0, target: { type: 'peer', peerId: keepPeer.id },
  }).save;
  const deadIds = withGear.roster.slice(1, 3).map(p => p.id);
  const reward = rewardWithCasualties(withGear, deadIds);
  const save = normalizeSave(keep(reward.nextSave));
  assert.equal(save.roster.length, 10);
  assert.equal(save.recruitOffers.length, 2);
  const snapshot = keep(save);
  const [offerA, offerB] = save.recruitOffers;
  const pick = offerA.candidates[1];
  const res = selectRecruitCandidate(reveal(save), pick.id);
  assert.equal(res.ok, true);
  assert.equal(res.vacancyId, offerA.id);
  assert.equal(save.roster.length, 10, 'input save is not mutated');
  assert.deepEqual(save.recruitOffers, snapshot.recruitOffers);
  assert.equal(res.save.roster.length, 11);
  assert.equal(res.save.recruitOffers.length, 1);
  assert.deepEqual(res.save.recruitOffers[0], offerB, 'other vacancy shortlist untouched');
  for (const peer of save.roster) assert.deepEqual(res.save.roster.find(p => p.id === peer.id), peer);
  const recruited = res.save.roster.at(-1);
  assert.equal(recruited.id, pick.id);
  assert.equal(recruited.name, pick.name);
  assert.equal(recruited.weapon, pick.weapon);
  assert.deepEqual(recruited.appearance, pick.appearance);
  assert.deepEqual(recruited.equipment, emptyEquipment());
  assert.equal(res.save.roster.find(p => p.id === keepPeer.id).equipment.torso.itemId, 'torso_light_robe');
  // Same candidate or a sibling from the consumed vacancy can no longer be selected.
  for (const gone of offerA.candidates) {
    const dup = selectRecruitCandidate(res.save, gone.id);
    assert.equal(dup.ok, false);
    assert.equal(dup.reason, 'missing_candidate');
    assert.equal(dup.save, res.save);
  }
  const reloaded = normalizeSave(keep(res.save));
  assert.deepEqual(reloaded.roster, res.save.roster);
  assert.deepEqual(reloaded.recruitOffers, res.save.recruitOffers);
  const secondPick = res.save.recruitOffers[0].candidates[2];
  const res2 = selectRecruitCandidate(reveal(res.save), secondPick.id);
  assert.equal(res2.ok, true);
  assert.equal(res2.save.roster.length, 12);
  assert.deepEqual(res2.save.recruitOffers, []);
  assert.equal(selectRecruitCandidate(res2.save, secondPick.id).ok, false);
});

test('reward, defeat, retreat and repeat resolutions never add ghost recruits and cap the roster at 12', () => {
  const base = createInitialSave();
  const deadIds = base.roster.slice(0, 3).map(p => p.id);
  const loss = rewardWithCasualties(base, deadIds, { won: false, retreated: false });
  assert.equal(loss.nextSave, null);
  assert.equal(base.roster.length, 12);
  assert.equal(loss.recruitedPeers.length, 0);
  // Recomputing from the same pre-battle save is deterministic: no hidden lottery or drift.
  const lossAgain = rewardWithCasualties(base, deadIds, { won: false, retreated: false });
  assert.deepEqual(lossAgain, loss);
  // Retreat leaves missing peers behind and still only offers shortlists.
  const outcomes = { [base.roster[0].id]: { alive: true } };
  const retreat = computeStageReward({
    save: base, stage: STAGES[0], won: false, retreated: true, battleMerit: 0, kills: 0, peerOutcomes: outcomes,
  });
  assert.equal(retreat.nextSave.roster.length, 1);
  assert.equal(retreat.nextSave.recruitOffers.length, 11);
  assert.equal(retreat.recruitedPeers.length, 0);
  assert.equal(retreat.nextSave.recruitOffers.every(o => o.candidates.length === 3), true);
  // A following battle with no new casualties keeps the same vacancies and the same shortlists.
  const victory = rewardWithCasualties(base, deadIds);
  const after = normalizeSave(keep(victory.nextSave));
  const allAlive = Object.fromEntries(after.roster.map(p => [p.id, { alive: true }]));
  const second = computeStageReward({ save: after, stage: STAGES[0], won: true, battleMerit: 5, kills: 0, peerOutcomes: allAlive });
  assert.equal(second.nextSave.roster.length, 9);
  assert.deepEqual(second.nextSave.recruitOffers, after.recruitOffers);
  assert.equal(second.nextSave.nextPeerSeed, after.nextPeerSeed);
  // A second battle that also has no casualties on a full roster never overflows it.
  const fullBase = normalizeSave(keep(createInitialSave()));
  const fullAlive = Object.fromEntries(fullBase.roster.map(p => [p.id, { alive: true }]));
  const fullRes = computeStageReward({ save: fullBase, stage: STAGES[0], won: true, battleMerit: 5, kills: 0, peerOutcomes: fullAlive });
  assert.equal(fullRes.nextSave.roster.length, 12);
  assert.deepEqual(fullRes.nextSave.recruitOffers, []);
  // Fill every vacancy: exactly 12 unique members, empty board, no more selections.
  let filled = after;
  const closedIds = [];
  while (filled.recruitOffers.length) {
    const id = filled.recruitOffers[0].candidates[0].id;
    closedIds.push(id);
    const res = selectRecruitCandidate(reveal(filled), id);
    assert.equal(res.ok, true);
    filled = res.save;
    assert.ok(filled.roster.length <= ROSTER_SIZE);
  }
  assert.equal(filled.roster.length, 12);
  assert.equal(new Set(filled.roster.map(p => p.id)).size, 12);
  assert.equal(new Set(filled.roster.map(p => p.name)).size, 12);
  for (const id of closedIds) assert.equal(selectRecruitCandidate(filled, id).ok, false);
  const fullReload = normalizeSave(keep(filled));
  assert.equal(fullReload.roster.length, 12);
  assert.deepEqual(fullReload.recruitOffers, []);
  assert.equal(fullReload.nextPeerSeed, filled.nextPeerSeed);
  // Old full saves without recruitOffers: untouched members, no forced abandon, no auto shortlist.
  const legacyFull = createInitialSave();
  delete legacyFull.recruitOffers;
  const migrated = normalizeSave(keep(legacyFull));
  assert.equal(migrated.roster.length, 12);
  assert.deepEqual(
    migrated.roster.map(p => [p.id, p.name, p.weapon, p.appearance, p.equipment, p.survived, p.kills]),
    legacyFull.roster.map(p => [p.id, p.name, p.weapon, p.appearance, p.equipment, p.survived, p.kills]),
  );
  assert.deepEqual(migrated.recruitOffers, []);
  // Stale offers on a full roster can neither be selected nor kept after normalize.
  const stale = { ...migrated, recruitOffers: keep(victory.nextSave.recruitOffers) };
  const stalePick = selectRecruitCandidate(stale, stale.recruitOffers[0].candidates[0].id);
  assert.equal(stalePick.ok, false);
  assert.equal(stalePick.reason, 'roster_full');
  assert.equal(stalePick.save, stale);
  assert.deepEqual(normalizeSave(keep(stale)).recruitOffers, []);
  // Tampered stored shortlists are trimmed to three, duplicates dropped, invalid weapons ignored.
  const tampered = normalizeSave({
    ...after,
    recruitOffers: [{
      id: 'tampered',
      candidates: [
        ...keep(after.recruitOffers[0].candidates),
        { id: 'extra_one', name: '余分', weapon: 'katana', maxHp: 92, atk: 9 },
        after.roster[0] ? keep(after.roster[0]) : null,
        { id: 'bad_weapon', name: '異常', weapon: 'laser', maxHp: 92, atk: 9 },
      ].filter(Boolean),
    }],
  });
  assert.equal(tampered.recruitOffers[0].candidates.length, 3);
  assert.equal(tampered.recruitOffers.length, 3);
  assert.equal(tampered.roster.length, 9);
});

test('detail info reports real effective HP/attack with gear, marks base fallback, and lists only actual skills', () => {
  const base = createInitialSave();
  const soldier = base.roster.find(p => p.weapon === 'spear' && p.soldierWeapon === 'spear');
  const archer = base.roster.find(p => p.weapon === 'bow');
  const ninja = base.roster.find(p => isShinobiWeapon(p.weapon));
  const withGear = {
    ...base,
    materials: { forgeScrap: 10 },
    gearBag: [{ itemId: 'torso_iron_do', quality: 3 }, { itemId: 'hand_leather_tekko', quality: 2 }],
  };
  const g1 = assignGear(withGear, { bagIndex: 0, target: { type: 'peer', peerId: soldier.id } });
  assert.equal(g1.ok, true);
  const g2 = assignGear(g1.save, { bagIndex: 0, target: { type: 'peer', peerId: soldier.id } });
  assert.equal(g2.ok, true);
  const save = normalizeSave(keep(g2.save));
  const geared = save.roster.find(p => p.id === soldier.id);
  const info = peerDetailInfo(geared);
  const gear = peerGearTotals(geared);
  assert.ok(gear.maxHp > 0 && gear.atk > 0 && gear.guard > 0);
  assert.equal(info.hp.kind, 'effective');
  assert.equal(info.hp.effective, geared.maxHp + gear.maxHp + Math.round(geared.maxHp * .25));
  assert.equal(info.hp.base, geared.maxHp);
  assert.equal(info.hp.gearBonus, gear.maxHp);
  assert.equal(info.atk.kind, 'effective');
  assert.equal(info.atk.effective, geared.atk + gear.atk);
  assert.equal(info.atk.base, geared.atk);
  assert.equal(info.atk.gearBonus, gear.atk);
  assert.equal(info.gear.length, 2);
  assert.ok(info.gear.some(g => g.name === GEAR_ITEMS.torso_iron_do.name && g.qualityLabel === QUALITY_LABELS[3] && g.effect.length > 0));
  assert.ok(info.guard > 0 && info.guardPercent > 0);
  assert.equal(info.roleLabel, heroClassLabel(peerClassOf(geared)));
  assert.equal(info.roleLabel, '兵士');
  assert.equal(info.weaponLabel, '槍');
  // BattleWorld uses the same real effective HP/attack that the detail view shows.
  const battle = new BattleWorld(STAGES[0], save);
  const ally = battle.allies.find(a => a.peerId === geared.id);
  assert.ok(ally);
  assert.equal(ally.maxHp, info.hp.effective);
  assert.equal(ally.atk, info.atk.effective);
  // Named ultimate skills are only shown once actually unlocked (survived >= 3), using real numbers.
  const fresh = { ...geared, survived: 2 };
  assert.equal(peerDetailInfo(fresh).skill, null);
  assert.match(peerDetailInfo(fresh).skillNote, /生存3戦/);
  const vet3 = peerDetailInfo({ ...geared, survived: 3 });
  assert.equal(vet3.skill.name, '突!');
  assert.match(vet3.skill.detail, /威力×1\.45/);
  assert.match(vet3.skill.detail, /再使用10\.5秒/);
  const vet8 = peerDetailInfo({ ...geared, survived: 8 });
  assert.equal(vet8.skill.name, '突!');
  assert.match(vet8.skill.detail, /威力×1\.65/);
  assert.match(vet8.skill.detail, /再使用8\.5秒/);
  assert.equal(peerDetailInfo({ ...save.roster.find(p => p.weapon === 'katana' && p.soldierWeapon === 'sword'), survived: 3 }).skill.name, '薙!');
  assert.equal(peerDetailInfo({ ...archer, survived: 3 }).skill.name, '連射!');
  // Ninja have no weapon ultimate; they show their real tools and healing trait instead.
  const ninjaInfo = peerDetailInfo({ ...ninja, survived: 10 });
  assert.equal(ninjaInfo.skill, null);
  assert.match(ninjaInfo.skillNote, /忍具/);
  const abilityIds = ninjaInfo.abilities.map(a => a.id);
  for (const id of ['ally_heal', 'smoke', 'powder', 'caltrops']) assert.ok(abilityIds.includes(id), `ninja ability ${id}`);
  assert.match(
    ninjaInfo.abilities.find(a => a.id === 'caltrops').detail,
    new RegExp(`${Math.round((1 - NINJA_TOOLS.caltrops.slowFactor) * 100)}%`),
  );
  const archerInfo = peerDetailInfo({ ...archer, survived: 0 });
  const healLine = archerInfo.abilities.find(a => a.id === 'ally_heal').detail;
  assert.match(healLine, new RegExp(`最大${healAmountFor({ atk: archer.atk, mastery: archer.mastery })}回復`));
  assert.match(healLine, new RegExp(`再使用${healCooldownFor('bow')}秒`));
  // Mastery rows appear only when real points exist and use the existing labels (癒/罠).
  assert.deepEqual(peerDetailInfo({ ...archer, mastery: { heal: 0, trap: 0 } }).mastery.map(m => m.id), ['recovery']);
  const mastered = peerDetailInfo({ ...ninja, mastery: { heal: 6, trap: 3 } });
  assert.deepEqual(mastered.mastery.slice(1).map(m => [m.label, m.level]), [[MASTERY.labels.heal, 2], [MASTERY.labels.trap, 1]]);
  assert.match(mastered.mastery.find(m => m.id === "heal").detail, /回復量 \+2/);
  assert.match(mastered.mastery.find(m => m.id === "trap").detail, /撒菱の持続 \+0\.25秒/);
  // Profiles only report actual starting values; no fake skill or rarity.
  const deadIds = save.roster.slice(0, 2).map(p => p.id);
  const reward = rewardWithCasualties(save, deadIds);
  const candidates = reward.nextSave.recruitOffers.flatMap(o => o.candidates);
  const baseStats = { katana: [92, 9], spear: [98, 10], bow: [76, 8], kunai: [68, 7], shuriken: [66, 6] };
  assert.ok(candidates.length >= 6);
  for (const cand of candidates) {
    const ci = peerDetailInfo(cand);
    assert.equal(ci.growth, 'roster');
    assert.match(ci.growthNote, /生還/);
    assert.equal(ci.hp.kind, 'effective');
    assert.equal(ci.hp.effective, ci.hp.base + (ci.hp.soldierBonus || 0), 'includes any innate soldier bonus');
    assert.equal(ci.atk.effective, ci.atk.base);
    assert.equal(ci.hp.gearBonus, 0);
    assert.equal(ci.hp.toughnessBonus, 0);
    assert.equal(ci.atk.gearBonus, 0);
    assert.deepEqual(ci.gear, []);
    assert.deepEqual(ci.mastery.map(m => [m.id, m.level]), ['katana', 'spear'].includes(cand.weapon) ? [['guard', 0], ['recovery', 0]] : [['recovery', 0]]);
    const [hp, atk] = baseStats[cand.weapon];
    const style = {attack:[-.10,2],guard:[.16,-1],balanced:[0,0]}[cand.recruitStyle];
    assert.ok(style);
    assert.ok(Math.abs(cand.maxHp - Math.max(60,Math.round(hp*(1+style[0])))) <= 2);
    assert.equal(cand.atk,Math.max(6,atk+style[1]));
    assert.equal(ci.hp.base, cand.maxHp);
    assert.equal(ci.atk.base, cand.atk);
    assert.equal(ci.skill, null, 'fresh recruits have no named ultimate yet');
    assert.deepEqual(ci.aptitude, cand.aptitude);
    assert.equal('rarity' in ci, false);
    assert.doesNotMatch(JSON.stringify(ci), /適性|レア|★|prodigy/i);
  }
  // Authored story NPCs keep separate story-progress growth, base-only stats and their own skills.
  const genta = STORY_NPCS.find(n => n.id === 'genta');
  const early = peerDetailInfo(genta, { storyNpc: true, storyProgress: 0 });
  const late = peerDetailInfo(genta, { storyNpc: true, storyProgress: 4 });
  assert.equal(early.growth, 'story');
  assert.notEqual(early.growth, info.growth);
  assert.match(early.growthNote, /物語/);
  assert.equal(early.hp.kind, 'base');
  assert.equal(early.hp.effective, storyNpcStatsFor(genta, 0).maxHp);
  assert.equal(late.hp.effective, storyNpcStatsFor(genta, 4).maxHp);
  assert.ok(late.hp.effective > early.hp.effective);
  assert.equal(early.skill.name, '突貫!');
  assert.deepEqual(early.gear, []);
  assert.deepEqual(early.mastery, []);
  assert.equal(reward.nextSave.roster.some(p => ['genta', 'sayo', 'toudou', 'mio'].includes(p.id)), false);
});

test('camp selection commits through one storage.set; write failure or double click cannot mutate or reroll', () => {
  const originalSet = storage.set;
  try {
    const base = createInitialSave();
    const deadIds = base.roster.slice(0, 2).map(p => p.id);
    const start = reveal(reveal(normalizeSave(keep(rewardWithCasualties(base, deadIds).nextSave))),1);
    const app = Object.create(OboroApp.prototype);
    app.save = start;
    app.world = null;
    app.peerDetail = { type: 'candidate', id: start.recruitOffers[0].candidates[0].id };
    app.peerDetailNotice = '';
    app.recruitNotice = '';
    app.renderCamp = () => {};
    const candidateId = app.peerDetail.id;
    const before = keep(app.save);
    const writes = [];
    let allow = false;
    storage.set = (key, value) => {
      writes.push({ key, value: keep(value) });
      return allow;
    };

    assert.equal(app.confirmRecruit(candidateId), false);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].key, 'oboro_risshi_save_v1');
    assert.equal(app.save, start, 'failed write keeps the same save object');
    assert.deepEqual(app.save, before, 'no mutation on failed write');
    assert.match(app.peerDetailNotice, /保存に失敗/);
    // Retrying while writes still fail produces the same payload: no reroll, no new candidates.
    assert.equal(app.confirmRecruit(candidateId), false);
    assert.equal(writes.length, 2);
    assert.deepEqual(writes[1].value, writes[0].value);
    assert.deepEqual(app.save, before);

    allow = true;
    assert.equal(app.confirmRecruit(candidateId), true);
    assert.equal(writes.length, 3);
    assert.equal(app.save.roster.length, before.roster.length + 1);
    assert.equal(app.save.roster.at(-1).id, candidateId);
    assert.equal(app.save.recruitOffers.length, before.recruitOffers.length - 1);
    assert.deepEqual(app.save.recruitOffers[0], before.recruitOffers[1]);
    assert.deepEqual(writes[2].value, app.save);
    assert.match(app.recruitNotice, /採用しました/);

    // Double click on the same candidate: no second write, no duplicate member.
    assert.equal(app.confirmRecruit(candidateId), false);
    assert.equal(writes.length, 3);
    assert.equal(app.save.roster.length, before.roster.length + 1);
    assert.equal(new Set(app.save.roster.map(p => p.id)).size, app.save.roster.length);

    // A non-boolean storage result is a failure: nothing changes and the shortlist is not rerolled.
    allow = 'true';
    const rosterBefore = keep(app.save.roster);
    const offersBefore = keep(app.save.recruitOffers);
    const nextId = app.save.recruitOffers[0].candidates[0].id;
    assert.equal(app.confirmRecruit(nextId), false);
    assert.deepEqual(app.save.roster, rosterBefore);
    assert.deepEqual(app.save.recruitOffers, offersBefore);
  } finally {
    storage.set = originalSet;
  }
});

test('the shared detail view shows candidate compare, real numbers and a one-write recruit action', () => {
  const originalSet = storage.set;
  const previousDocument = globalThis.document;
  try {
    globalThis.document = { createElement: (tag) => fakeEl(tag) };
    const base = createInitialSave();
    const deadIds = base.roster.slice(0, 2).map(p => p.id);
    const save = reveal(normalizeSave(keep(rewardWithCasualties(base, deadIds).nextSave)));
    const offer = save.recruitOffers[0];
    const soldierCand = offer.candidates.find(c => ['katana', 'spear'].includes(c.weapon));
    assert.ok(soldierCand);
    const nodes = Object.fromEntries(
      ['#ob-peer-title', '#ob-peer-sub', '#ob-peer-portrait', '#ob-peer-stats', '#ob-peer-skills',
        '#ob-peer-extra', '#ob-peer-compare', '#ob-peer-msg', '#ob-peer-recruit', '#ob-peer-close', '#ob-peer-scroll']
        .map(id => [id, fakeEl()]),
    );
    const app = Object.create(OboroApp.prototype);
    app.save = save;
    app.world = null;
    app.el = { modalPeer: fakeEl() };
    app.container = { querySelector: (sel) => nodes[sel] || null, querySelectorAll: () => [] };
    app.renderCamp = () => {};
    app.peerDetail = null;
    app.peerDetailNotice = '';
    app.peerDetailTrigger = null;
    app.recruitNotice = '';
    const trigger = fakeEl('button');

    assert.equal(app.openPeerDetail({ type: 'candidate', id: soldierCand.id }, trigger), true);
    assert.equal(app.el.modalPeer.classList.contains('oboro-hidden'), false);
    assert.equal(nodes['#ob-peer-scroll'].focused, true);
    const info = peerDetailInfo(soldierCand);
    assert.match(nodes['#ob-peer-title'].textContent, /補充候補/);
    assert.ok(nodes['#ob-peer-title'].textContent.includes(soldierCand.name));
    assert.ok(nodes['#ob-peer-sub'].textContent.includes(info.roleLabel));
    assert.ok(nodes['#ob-peer-sub'].textContent.includes(info.weaponLabel));
    assert.ok(nodes['#ob-peer-sub'].textContent.includes(`生存${info.survived}戦`));
    const statText = nodes['#ob-peer-stats'].children.map(r => r.children.map(c => c.textContent).join(' ')).join(' | ');
    assert.ok(statText.includes('HP（実効）'));
    assert.ok(statText.includes(String(info.hp.effective)));
    assert.ok(statText.includes(`基礎 ${info.hp.base}`));
    assert.ok(statText.includes('攻撃（実効）'));
    assert.equal(nodes['#ob-peer-portrait'].hidden, false);
    assert.equal(nodes['#ob-peer-portrait'].dataset.portraitVariant, String(info.portrait.variant));
    const skillText = nodes['#ob-peer-skills'].children.map(c => c.textContent).join(' | ');
    assert.ok(skillText.includes('固有技'));
    assert.ok(skillText.includes(info.skill ? info.skill.name : '固有技なし'));

    // Compare strip: all three candidates of the vacancy, current marked, others switch the same view.
    const compareList = nodes['#ob-peer-compare'].children.at(-1);
    assert.equal(compareList.children.length, 3);
    const current = compareList.children.find(b => b.disabled === true);
    assert.ok(current && current.textContent.startsWith('表示中:'));
    const sibling = offer.candidates.find(c => c.id !== soldierCand.id);
    compareList.children[offer.candidates.indexOf(sibling)].click();
    assert.equal(app.peerDetail.id, sibling.id);
    assert.ok(nodes['#ob-peer-title'].textContent.includes(sibling.name));
    const compareAgain = nodes['#ob-peer-compare'].children.at(-1);
    compareAgain.children[offer.candidates.indexOf(soldierCand)].click();
    assert.equal(app.peerDetail.id, soldierCand.id);

    // Recruit action: failed write keeps the view and state; success switches to the roster peer view.
    const recruitBtn = nodes['#ob-peer-recruit'];
    recruitBtn.addEventListener('click', () => app.onPeerRecruitClick());
    assert.equal(recruitBtn.classList.contains('oboro-hidden'), false);
    assert.ok(recruitBtn.textContent.includes('兵士'));
    const writes = [];
    let allow = false;
    storage.set = (key, value) => {
      writes.push({ key, value: keep(value) });
      return allow;
    };
    const before = keep(app.save);
    recruitBtn.click();
    assert.equal(writes.length, 1);
    assert.deepEqual(app.save, before);
    assert.match(nodes['#ob-peer-msg'].textContent, /保存に失敗/);
    assert.ok(nodes['#ob-peer-title'].textContent.includes('補充候補'), 'candidate view stays after a failed write');
    allow = true;
    recruitBtn.click();
    assert.equal(writes.length, 2);
    assert.equal(app.save.roster.length, before.roster.length + 1);
    assert.equal(nodes['#ob-peer-title'].textContent.includes('補充候補'), false, 'now shown as a roster peer');
    assert.equal(recruitBtn.classList.contains('oboro-hidden'), true);
    recruitBtn.click();
    assert.equal(writes.length, 2, 'double click after success writes nothing');
    assert.equal(new Set(app.save.roster.map(p => p.id)).size, app.save.roster.length);
    app.closePeerDetail();
    assert.equal(app.peerDetail, null);
    assert.equal(app.el.modalPeer.classList.contains('oboro-hidden'), true);
    assert.equal(trigger.focused, true, 'focus returns to the trigger');
  } finally {
    storage.set = originalSet;
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
  }
});

test('battle result: failed write shows no vacancies or recruits; one successful write reports vacancies, not ghost recruits', () => {
  const originalSet = storage.set;
  const originalGet = storage.get;
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: fakeEl };
  try {
    storage.get = () => 0;
    const base = createInitialSave();
    const deadIds = base.roster.slice(0, 2).map(p => p.id);
    base.roster[0].name = '字<小>';
    const reward = computeStageReward({
      save: base, stage: STAGES[0], won: true, battleMerit: 30, kills: 2, yokaiKills: 0, rescued: 0, maxCombo: 2,
      peerOutcomes: Object.fromEntries(base.roster.map(p => [p.id, { alive: !deadIds.includes(p.id) }])),
      pickedLoot: { forgeScrap: 3 },
    });
    const ids = ['#ob-res-title', '#ob-res-promote', '#ob-res-kills', '#ob-res-merit', '#ob-res-combo', '#ob-res-pts',
      '#ob-res-casualties', '#ob-res-loot', '#ob-res-outro', '#ob-res-replay', '#ob-result-scroll', '#ob-res-save', '#ob-res-retry', '#ob-res-camp'];
    const nodes = Object.fromEntries(ids.map(id => [id, fakeEl()]));
    const casualtyText = () => nodes['#ob-res-casualties'].children.map(row => row.textContent).join(' ');
    const app = Object.create(OboroApp.prototype);
    app.save = base;
    app.world = null;
    app.keys = new Set();
    app.el = { modalResult: fakeEl() };
    app.container = { querySelector: (sel) => nodes[sel] || null, querySelectorAll: () => [] };
    app.replayBuffer = { total: 0 };
    app.renderCamp = () => {};
    app.appliedBattleResult = null;
    const writes = [];
    const saveWrites = () => writes.filter(w => w.key === 'oboro_risshi_save_v1');
    let allow = false;
    storage.set = (key, value) => {
      writes.push({ key, value: keep(value) });
      return allow;
    };

    app.onBattleFinish(reward);
    assert.equal(saveWrites().length, 1);
    assert.equal(app.save, base, 'failed write leaves the pre-battle save');
    assert.equal(app.save.roster.length, 12);
    assert.deepEqual(app.save.recruitOffers, []);
    assert.equal(app.save.materials.forgeScrap, 0);
    assert.match(casualtyText(), /字<小>/);
    assert.match(casualtyText(), /保存に失敗/);
    assert.doesNotMatch(casualtyText(), /欠員/);
    assert.equal(app.appliedBattleResult, null);
    assert.ok(nodes['#ob-res-save'].focused);
    assert.ok(nodes['#ob-res-camp'].disabled && nodes['#ob-res-retry'].disabled);
    assert.equal(app.pendingBattleResult, reward);
    app.onBattleFinish({ ...reward });
    app.leaveBattleToCamp();
    app.startStage(1);
    assert.equal(saveWrites().length, 1, 'an unsaved result cannot be overwritten or abandoned by internal navigation');

    allow = true;
    app.retryBattleSave();
    app.retryBattleSave();
    assert.equal(app.pendingBattleResult, null);
    assert.ok(!nodes['#ob-res-camp'].disabled && !nodes['#ob-res-retry'].disabled);
    assert.equal(saveWrites().length, 2);
    assert.equal(app.save, reward.nextSave);
    assert.equal(app.save.roster.length, 10);
    assert.equal(app.save.materials.forgeScrap, 3);
    assert.equal(app.save.recruitOffers.length, 2);
    assert.equal(app.appliedBattleResult, reward);
    assert.match(casualtyText(), /欠員 2名・軍議で補充を選択/);
    assert.doesNotMatch(casualtyText(), /補充 2名/);
    // The same result object cannot be applied (or rewarded) twice.
    app.onBattleFinish(reward);
    assert.equal(saveWrites().length, 2);
    assert.equal(app.save.roster.length, 10);
  } finally {
    storage.set = originalSet;
    storage.get = originalGet;
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
  }
});

test('military council wiring, detail modal CSS, version bumps and result reporting stay in sync', async () => {
  const [ui, css, sw, index, world] = await Promise.all([
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../css/oboro-risshi.css', import.meta.url), 'utf8'),
    readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/index.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/world.js', import.meta.url), 'utf8'),
  ]);
  assert.match(sw, /version: 'v76'/);
  assert.match(sw, /gameVersion: '0\.13\.10'/);
  assert.match(index, /ui\.js\?v=76/);
  assert.match(index, /oboro-risshi\.css\?v=76/);
  assert.match(ui, /from '\.\/rules\.js\?v=76'/);
  assert.match(ui, /from '\.\/world\.js\?v=76'/);
  assert.match(world, /from '\.\/rules\.js\?v=76'/);
  assert.doesNotMatch(ui, /rules\.js\?v=31|world\.js\?v=31/);
  assert.doesNotMatch(world, /rules\.js\?v=31/);
  // Peer cards are real buttons that open the shared detail dialog.
  assert.match(ui, /const card = document\.createElement\('button'\);[\s\S]{0,160}card\.type = 'button';[\s\S]{0,160}ob-peer-chip/);
  assert.match(ui, /card\.setAttribute\('aria-haspopup', 'dialog'\)/);
  assert.match(ui, /this\.openPeerDetail\(\{ type: 'peer', id: p\.id \}, card\)/);
  assert.match(ui, /this\.renderRecruitComparison\(cand\)/);
  // Detail dialog: semantics, scrollable region, close + recruit actions, Escape and backdrop close, focus return.
  assert.match(ui, /id="ob-modal-peer" role="dialog" aria-modal="true" aria-labelledby="ob-peer-title"/);
  assert.match(ui, /id="ob-peer-scroll" tabindex="0" role="region" aria-label="人物の詳細"/);
  assert.match(ui, /id="ob-peer-close" type="button">閉じる/);
  assert.match(ui, /id="ob-peer-recruit" type="button">採用する/);
  assert.match(ui, /e\.code === 'Escape' && this\.peerDetail/);
  assert.match(ui, /e\.target === this\.el\.modalPeer/);
  assert.match(ui, /this\.renderPeerDetail\(\{ focus: true \}\)/);
  assert.match(ui, /back\.focus\(\{ preventScroll: true \}\)/);
  // Same view compares the other candidates of the vacancy and marks effective vs base stats.
  assert.match(ui, /'同じ欠員の候補と比較'/);
  assert.match(ui, /HP（\$\{info\.hp\.kind === 'base' \? '基礎' : '実効'\}）/);
  assert.match(ui, /攻撃（\$\{info\.atk\.kind === 'base' \? '基礎' : '実効'\}）/);
  // Council card area + one-write transactions; result reports vacancies, never auto-recruited names.
  assert.match(ui, /id="ob-recruit-box"/);
  assert.match(ui, /this\.renderRecruitBoard\(\);/);
  assert.match(ui, /commitCampTransaction\(this\.save, (?:nextBattleSave|result\.nextSave)/);
  assert.match(ui, /commitCampTransaction\(this\.save, res\.save/);
  assert.match(ui, /欠員 \$\{vacancies\}名・軍議で補充を選択/);
  assert.doesNotMatch(ui, /補充 \$\{dead\.length\}名/);
  assert.match(ui, /保存に失敗しました（戦果はまだ保存されていません）/);
  assert.match(ui, /if \(!result \|\| this\.pendingBattleResult \|\| this\.appliedBattleResult === result\) return;/);
  // CSS: safe-area modal padding, touch-scroll card, 44px candidate tap targets, button-styled peer chips.
  assert.match(css, /\.ob-modal-backdrop \{[\s\S]*?env\(safe-area-inset-top\)[\s\S]*?env\(safe-area-inset-bottom\)/);
  assert.match(css, /\.oboro-root:has\(#ob-modal-peer:not\(\.oboro-hidden\)\) \{\s*touch-action: pan-y;/);
  assert.match(css, /\.ob-peer-card \{[\s\S]*?max-height: 100%;[\s\S]*?display: flex;[\s\S]*?flex-direction: column;/);
  assert.match(css, /\.ob-peer-scroll \{[\s\S]*?overflow-y: auto;[\s\S]*?touch-action: pan-y;/);
  assert.match(css, /\.ob-recruit-cand \{[\s\S]*?min-height: 44px;/);
  assert.match(css, /\.ob-peer-chip \{[\s\S]*?appearance: none;[\s\S]*?width: 100%;/);
  // No real-money, payment or gambling UI was introduced in the council card.
  assert.doesNotMatch(ui, /ガチャ|課金|有料|購入|決済|PayPal|クレジット/i);
});

test('free draw stays hidden until explicitly revealed, redraws only its vacancy with stable identities and no resource spend', () => {
 const base=createInitialSave();
 const roster=base.roster.slice(0,10).map(p=>({...p,weapon:'bow',appearance:undefined}));
 let save=normalizeSave({...base,roster,points:45,materials:{forgeScrap:9}});
 const vacant=save.recruitOffers[0],other=save.recruitOffers[1],live=keep(save.roster);
 assert.equal(vacant.revealed,false);
 assert.equal(selectRecruitCandidate(save,vacant.candidates[0].id).reason,'unrevealed');
 const first=drawRecruitCandidates(save,vacant.id,0);
 assert.equal(first.ok,true);assert.equal(first.offer.draw,1);
 assert.deepEqual(first.offer.candidates,vacant.candidates);
 assert.equal(first.save.nextPeerSeed,save.nextPeerSeed);
 save=first.save;
 const peers=new Set();
 for(let i=1;i<=36;i++){
  const before=save, old=before.recruitOffers[0], redraw=drawRecruitCandidates(before,old.id,i);
  assert.equal(redraw.ok,true);assert.equal(redraw.offer.draw,i+1);assert.equal(redraw.offer.id,vacant.id);
  assert.equal(redraw.offer.candidates.length,3);
  assert.deepEqual(new Set(redraw.offer.candidates.map(p=>p.recruitStyle)),new Set(['attack','guard','balanced']));
  assert.ok(redraw.offer.candidates.some(p=>['katana','spear'].includes(p.weapon)));
  for(const p of redraw.offer.candidates){
   assert.ok(!peers.has(p.id));assert.ok(!old.candidates.find(c=>c.id===p.id||c.name===p.name));
   peers.add(p.id);
  }
  assert.equal(redraw.save.nextPeerSeed,before.nextPeerSeed+3);
  assert.deepEqual(redraw.save.roster,live);assert.deepEqual(redraw.save.recruitOffers[1],other);
  assert.deepEqual(redraw.save.materials,before.materials);assert.equal(redraw.save.points,45);
  assert.equal(drawRecruitCandidates(redraw.save,old.id,i).reason,'stale_draw');
  assert.equal(selectRecruitCandidate(redraw.save,old.candidates[0].id).reason,'missing_candidate');
  save=normalizeSave(keep(redraw.save));assert.deepEqual(save.recruitOffers,redraw.save.recruitOffers);
 }
 const o=save.recruitOffers[0],sel=o.candidates[1];
 const hired=selectRecruitCandidate(save,sel.id);assert.ok(hired.ok);
 assert.deepEqual(hired.save.roster.slice(0,10),live);
 assert.equal(drawRecruitCandidates(hired.save,o.id,o.draw).reason,'stale_draw');
 const w=new BattleWorld(STAGES[0],hired.save);
 const unit=w.allies.find(a=>a.id===sel.id),d=peerCombatStats(sel);
 assert.equal(unit.maxHp,d.effectiveHp);assert.equal(unit.atk,d.effectiveAtk);
});

test('pre-feature offer remains revealed and a failed redraw keeps the previous persisted board', ()=>{
 const base=createInitialSave();
 let save=normalizeSave({...base,roster:base.roster.slice(1)});
 const old=save.recruitOffers[0];
 const offers=[{id:old.id,candidates:old.candidates.map(({recruitStyle,...p})=>p)}];
 save=normalizeSave({...save,recruitOffers:offers});
 assert.equal(save.recruitOffers[0].revealed,true);
 assert.equal(save.recruitOffers[0].draw,0);
 assert.ok(selectRecruitCandidate(save,old.candidates[0].id).ok);
 const app=Object.create(OboroApp.prototype);
 let writes=0;let allow=false;
 Object.assign(app,{save,renderRecruitBoard(){},saveToActiveSlot(){writes++;return allow;},saveFailureNotice(text){return text;}});
 assert.equal(app.drawRecruitOffer(old.id,0),false);assert.equal(app.save,save);assert.equal(writes,1);
 assert.match(app.recruitNotice,/候補は変わっていません/);
 allow=true;
 assert.equal(app.drawRecruitOffer(old.id,0),true);assert.equal(writes,2);
 assert.equal(app.drawRecruitOffer(old.id,0),false);assert.equal(writes,2);
});
