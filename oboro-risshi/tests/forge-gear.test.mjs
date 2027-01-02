import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, ROSTER_SIZE } from '../js/data.js';
import {
  createInitialSave,
  normalizeSave,
  computePlayerStats,
  resolveRosterAfterBattle,
  computeStageReward,
  selectRecruitCandidate,
  drawRecruitCandidates,
  peerPhysicalHit,
  peerToughnessStats,
  SAVE_VERSION,
} from '../js/rules.js?v=43';
import { BattleWorld } from '../js/world.js?v=32';
import { OboroApp } from '../js/ui.js?v=32';
import { storage } from '../../common/js/storage.js';
import {
  GEAR_SLOTS,
  GEAR_SLOT_IDS,
  GEAR_ITEMS,
  GEAR_RECIPE_IDS,
  QUALITY_LABELS,
  QUALITY_MAX,
  peerGearSummary,
  forgeTimingGrade,
  qualityForGrade,
  forgeGear,
  assignGear,
  commitCampTransaction,
  canEquipGear,
  canAffordForge,
  playerGearTotals,
  peerGearTotals,
  gearItemStats,
  gearEffectText,
  gearRestrictionText,
  emptyEquipment,
  heroClassOf,
} from '../js/gear.js?v=5';

const DT = 0.05;

test('six slots head/torso/hand/foot/waist/charm exist with useful obtainable recipes', () => {
  assert.deepEqual(GEAR_SLOT_IDS, ['head', 'torso', 'hand', 'foot', 'waist', 'charm']);
  assert.deepEqual(GEAR_SLOTS.map(s => s.label), ['頭', '胴', '手', '足', '腰', 'お守り']);
  assert.equal(QUALITY_LABELS.length, QUALITY_MAX + 1);
  for (const slot of GEAR_SLOT_IDS) {
    const recipes = GEAR_RECIPE_IDS.map(id => GEAR_ITEMS[id]).filter(def => def.slot === slot);
    assert.ok(recipes.length >= 1, `${slot} has a recipe`);
    const shared = recipes.find(def => def.classReq === null);
    assert.ok(shared, `${slot} has a shared basic item`);
    assert.ok(shared.cost > 0 && Number.isFinite(shared.cost));
    assert.ok(Object.keys(shared.effects).length > 0);
    assert.ok(gearEffectText(shared.id, 1).length > 0);
    assert.equal(gearRestrictionText(shared.id), '共有');
    // Even the lowest quality has real, positive numbers.
    for (const [key, value] of Object.entries(gearItemStats({ itemId: shared.id, quality: 0 }))) {
      assert.ok(value > 0, `${shared.id} ${key} stays useful at coarse quality`);
    }
    if (slot !== 'charm') {
      const heavy = recipes.find(def => def.classReq === 'soldier');
      assert.ok(heavy, `${slot} has heavy soldier armor`);
      assert.ok(heavy.cost > shared.cost);
      assert.equal(gearRestrictionText(heavy.id), '兵士専用');
      assert.equal(canEquipGear(heavy.id, { classId: 'soldier' }), true);
      assert.equal(canEquipGear(heavy.id, { classId: 'archer' }), false);
      assert.equal(canEquipGear(heavy.id, { weapon: 'katana' }), true);
      assert.equal(canEquipGear(heavy.id, { weapon: 'bow' }), false);
    }
    assert.equal(canEquipGear(shared.id, { classId: 'archer' }), true);
    assert.equal(canEquipGear(shared.id, { classId: 'caster' }), true);
    assert.equal(canEquipGear(shared.id, { weapon: 'shuriken' }), true);
  }
  // Each slot's basic item has its own distinct useful effect mix.
  const signatures = GEAR_SLOT_IDS.map(slot => {
    const def = GEAR_RECIPE_IDS.map(id => GEAR_ITEMS[id]).find(d => d.slot === slot && !d.classReq);
    return Object.keys(def.effects).sort().join(',');
  });
  assert.equal(new Set(signatures).size, GEAR_SLOT_IDS.length);
});

test('timing minigame grades map to quality even on a miss, and quality scales real effects', () => {
  assert.equal(forgeTimingGrade(550, 1100), 3);
  assert.equal(forgeTimingGrade(1100 * 0.42, 1100), 2);
  assert.equal(forgeTimingGrade(1100 * 0.30, 1100), 1);
  assert.equal(forgeTimingGrade(1100 * 0.20, 1100), 0);
  assert.equal(forgeTimingGrade(Number.NaN), 0);
  assert.equal(forgeTimingGrade(-1), 0);
  assert.equal(forgeTimingGrade(1100), 0, 'a full pass ends on the edge and misses');
  assert.equal(forgeTimingGrade(1650), 0, 'a late keypress does not wrap into a second perfect pass');
  assert.equal(qualityForGrade(forgeTimingGrade(-1)), 0);
  assert.equal(qualityForGrade(99), QUALITY_MAX);

  for (const slot of GEAR_SLOT_IDS) {
    const def = GEAR_RECIPE_IDS.map(id => GEAR_ITEMS[id]).find(d => d.slot === slot && !d.classReq);
    const low = Object.values(gearItemStats({ itemId: def.id, quality: 0 })).reduce((a, b) => a + b, 0);
    const high = Object.values(gearItemStats({ itemId: def.id, quality: 3 })).reduce((a, b) => a + b, 0);
    assert.ok(low > 0 && high > low, `${slot} quality changes the effect`);
    assert.ok(gearEffectText(def.id, 3) !== gearEffectText(def.id, 0));
  }
});

test('forge spends scrap atomically, always yields an item, and fails cleanly when unaffordable', () => {
  const save = normalizeSave({ ...createInitialSave(), materials: { forgeScrap: 2 } });
  assert.equal(canAffordForge(save, 'head_linen_band'), true);
  assert.equal(canAffordForge(save, 'torso_light_robe'), true);
  assert.equal(canAffordForge(save, 'charm_ward_omamori'), false);

  const forged = forgeGear(save, 'head_linen_band', 2);
  assert.equal(forged.ok, true);
  assert.equal(forged.item.quality, 2);
  assert.equal(forged.save.materials.forgeScrap, 0);
  assert.equal(forged.save.gearBag.length, 1);
  assert.equal(save.materials.forgeScrap, 2, 'input save is not mutated');
  assert.equal(save.gearBag.length, 0);

  // The same starting save produces the same result (no hidden double spend).
  const again = forgeGear(save, 'head_linen_band', 2);
  assert.deepEqual(again.save, forged.save);

  // A miss still crafts a coarse item and spends the cost.
  const miss = forgeGear(save, 'foot_straw_sandals', qualityForGrade(forgeTimingGrade(-1)));
  assert.equal(miss.ok, true);
  assert.equal(miss.item.quality, 0);
  assert.equal(miss.save.materials.forgeScrap, 0);
  assert.equal(miss.save.gearBag[0].quality, 0);

  // No scrap left: no spend, no item, same object.
  const denied = forgeGear(forged.save, 'torso_light_robe', 3);
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'materials');
  assert.equal(denied.save, forged.save);
  assert.equal(forged.save.gearBag.length, 1);
  assert.equal(forgeGear(save, 'not_a_recipe', 3).ok, false);
});

test('camp transaction writes once via boolean success; failure keeps state and retry succeeds once', () => {
  const save = normalizeSave({ ...createInitialSave(), materials: { forgeScrap: 5 } });
  const next = forgeGear(save, 'torso_light_robe', 3).save;

  let calls = 0;
  const failingWriter = () => { calls++; return false; };
  const failed = commitCampTransaction(save, next, failingWriter);
  assert.equal(calls, 1);
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'write_failed');
  assert.equal(failed.save, save);
  assert.equal(save.materials.forgeScrap, 5, 'write failure never spends scrap');
  assert.equal(save.gearBag.length, 0, 'write failure never adds an item');

  // Retrying the same pending transaction writes exactly once and commits.
  let retryCalls = 0;
  const written = [];
  const retry = commitCampTransaction(save, next, (s) => { retryCalls++; written.push(s); return true; });
  assert.equal(retryCalls, 1);
  assert.equal(retry.ok, true);
  assert.equal(retry.save.materials.forgeScrap, 3);
  assert.equal(retry.save.gearBag.length, 1);
  assert.equal(written.length, 1);

  // Only true counts as success; noop/throwing writers also leave state untouched.
  assert.equal(commitCampTransaction(save, next, () => 'yes').ok, false);
  assert.equal(commitCampTransaction(save, next, () => { throw new Error('quota'); }).ok, false);
  assert.equal(commitCampTransaction(save, save, () => true).ok, false);
});

test('hero gear upgrades all six slots with quality-scaled stats and real combat guard', () => {
  const base = createInitialSave();
  const baseline = computePlayerStats(base);
  assert.equal(baseline.guard, 0);

  let working = normalizeSave({ ...base, materials: { forgeScrap: 100 } });
  for (const slot of GEAR_SLOT_IDS) {
    const def = GEAR_RECIPE_IDS.map(id => GEAR_ITEMS[id]).find(d => d.slot === slot && !d.classReq);
    const forged = forgeGear(working, def.id, 3);
    assert.equal(forged.ok, true);
    working = forged.save;
    const bagIndex = working.gearBag.length - 1;
    const assigned = assignGear(working, { bagIndex, target: { type: 'hero' } });
    assert.equal(assigned.ok, true);
    assert.equal(assigned.save.equipment[slot].itemId, def.id);
    assert.equal(assigned.save.equipment[slot].quality, 3);
    working = assigned.save;
  }
  assert.equal(Object.values(working.equipment).filter(Boolean).length, 6, 'all five armor slots + charm equipped');

  const boosted = computePlayerStats(working);
  assert.ok(boosted.maxHp > baseline.maxHp);
  assert.ok(boosted.slashDmg > baseline.slashDmg);
  assert.ok(boosted.maxSpirit > baseline.maxSpirit);
  assert.ok(boosted.spiritGainPerHit > baseline.spiritGainPerHit);
  assert.ok(boosted.moveSpeed > baseline.moveSpeed);
  assert.ok(boosted.talismanDmg > baseline.talismanDmg);
  assert.ok(boosted.mistResist > baseline.mistResist);
  for (const key of ['maxHp', 'slashDmg', 'maxSpirit', 'spiritGainPerHit', 'talismanDmg', 'barrierHeal', 'moveSpeed']) {
    assert.ok(boosted[key] <= 1000, `${key} stays capped at 1000`);
  }

  // Different quality gives different actual player stats.
  const lowSave = normalizeSave({ ...base, equipment: { ...emptyEquipment(), torso: { itemId: 'torso_light_robe', quality: 0 } } });
  const highSave = normalizeSave({ ...base, equipment: { ...emptyEquipment(), torso: { itemId: 'torso_light_robe', quality: 3 } } });
  assert.ok(computePlayerStats(highSave).maxHp > computePlayerStats(lowSave).maxHp);

  // Guard is an actual battle effect through damagePlayer, not a display number.
  const guarded = Object.create(BattleWorld.prototype);
  const events = [];
  Object.assign(guarded, {
    state: 'playing',
    stats: { ...boosted, guard: 0.5 },
    player: { x: 0, y: 0, hp: 100, maxHp: 100, invuln: 0, dashTimer: 0, hurtFlash: 0 },
    shake: 0,
    addPopup(_x, _y, text) { events.push(text); },
  });
  guarded.damagePlayer(100);
  assert.equal(guarded.player.hp, 50, '50% guard halves actual damage');
  const unguarded = Object.create(BattleWorld.prototype);
  Object.assign(unguarded, {
    state: 'playing', stats: { ...baseline, guard: 0 },
    player: { x: 0, y: 0, hp: 100, maxHp: 100, invuln: 0, dashTimer: 0, hurtFlash: 0 },
    shake: 0, addPopup() {},
  });
  unguarded.damagePlayer(50);
  assert.equal(unguarded.player.hp, 50, 'unguarded damage is unchanged');

  // Real BattleWorld creation uses equipment stats (including guard).
  const world = new BattleWorld(STAGES[0], working);
  assert.equal(world.player.maxHp, boosted.maxHp);
  assert.equal(world.stats.guard, boosted.guard);
  assert.ok(world.player.maxSpirit >= boosted.maxSpirit);
});

test('recruited allies can receive gear by stable id, persist on reload, and defend in battle', () => {
  const base = normalizeSave({ ...createInitialSave(), materials: { forgeScrap: 20 } });
  const peer = base.roster.find(p => p.weapon === 'katana');
  const bowPeer = base.roster.find(p => p.weapon === 'bow');
  const baselinePlayer = computePlayerStats(base);

  const forged = forgeGear(base, 'torso_iron_do', 3);
  assert.equal(forged.ok, true);
  const before = forged.save;
  const compatible = assignGear(before, { bagIndex: 0, target: { type: 'peer', peerId: peer.id } });
  assert.equal(compatible.ok, true);
  assert.equal(compatible.save.roster.find(p => p.id === peer.id).equipment.torso.itemId, 'torso_iron_do');
  assert.equal(before.roster.find(p => p.id === peer.id).equipment.torso, null, 'assignment is immutable');
  assert.equal(compatible.save.gearBag.length, 0);
  assert.deepEqual(computePlayerStats(compatible.save).maxHp, baselinePlayer.maxHp, 'ally gear does not buff the hero');

  // Class restrictions: heavy armor rejected for archers, shared accepted.
  const heavyForBow = assignGear(before, { bagIndex: 0, target: { type: 'peer', peerId: bowPeer.id } });
  assert.equal(heavyForBow.ok, false);
  assert.equal(heavyForBow.reason, 'incompatible');
  assert.equal(heavyForBow.save, before);
  assert.equal(before.roster.find(p => p.id === bowPeer.id).equipment.torso, null);
  const shared = normalizeSave({ ...base, gearBag: [{ itemId: 'hand_leather_tekko', quality: 2 }], materials: { forgeScrap: 2 } });
  assert.equal(assignGear(shared, { bagIndex: 0, target: { type: 'peer', peerId: bowPeer.id } }).ok, true);

  // Reload roundtrip keeps the ally's gear and the same peer identity/face.
  const reloaded = normalizeSave(JSON.parse(JSON.stringify(compatible.save)));
  const reloadedPeer = reloaded.roster.find(p => p.id === peer.id);
  assert.ok(reloadedPeer);
  assert.deepEqual(reloadedPeer.equipment, compatible.save.roster.find(p => p.id === peer.id).equipment);
  assert.deepEqual(reloadedPeer.appearance, peer.appearance);
  assert.equal(reloaded.roster.length, ROSTER_SIZE);

  // World battle: gear raises ally HP/atk/guard, and guard reduces actual physical damage.
  const geared = new BattleWorld(STAGES[0], reloaded);
  const plain = new BattleWorld(STAGES[0], base);
  const gearedAlly = geared.allies.find(a => a.peerId === peer.id);
  const plainAlly = plain.allies.find(a => a.peerId === peer.id);
  assert.ok(gearedAlly && plainAlly);
  const gearTotals = peerGearTotals(reloadedPeer);
  assert.ok(gearTotals.guard > 0 && gearTotals.maxHp > 0);
  assert.ok(gearedAlly.gearGuard > 0);
  assert.ok(gearedAlly.maxHp > plainAlly.maxHp);
  assert.ok(gearedAlly.atk >= plainAlly.atk);
  const baselineHp = peerToughnessStats(peer.maxHp, peer.toughness);
  assert.equal(plainAlly.maxHp, baselineHp.maxHp + Math.round(peer.maxHp * .25));

  gearedAlly.hp = 100;
  plainAlly.hp = 100;
  const takenGeared = peerPhysicalHit(gearedAlly, 100);
  const takenPlain = peerPhysicalHit(plainAlly, 100);
  assert.ok(takenGeared < takenPlain, 'equipped guard reduces real damage to the ally');
  assert.equal(takenGeared, Math.round(100 * (1 - (gearedAlly.toughnessGuard + gearedAlly.gearGuard))));

  // Old default class is soldier; unknown/future class is preserved, never silently reclassified.
  assert.equal(heroClassOf(createInitialSave()), 'soldier');
  const future = normalizeSave({ ...createInitialSave(), heroClass: 'future_class' });
  assert.equal(future.heroClass, 'future_class');
  assert.equal(canEquipGear('torso_iron_do', { classId: future.heroClass }), false);
  assert.equal(assignGear({ ...base, heroClass: 'archer', gearBag: [{ itemId: 'torso_iron_do', quality: 1 }] }, { bagIndex: 0, target: { type: 'hero' } }).ok, false);
});

test('every recipe fits the hero and leaves no placeholder slot', () => {
  const save = normalizeSave({ ...createInitialSave(), materials: { forgeScrap: 200 } });
  let working = save;
  for (const itemId of GEAR_RECIPE_IDS) {
    const def = GEAR_ITEMS[itemId];
    assert.ok(def && def.name && def.slot && def.cost > 0);
    const forged = forgeGear(working, itemId, 2);
    assert.equal(forged.ok, true, `${itemId} can be forged`);
    working = forged.save;
    const res = assignGear(working, { bagIndex: working.gearBag.length - 1, target: { type: 'hero' } });
    assert.equal(res.ok, true, `${itemId} fits default soldier hero`);
    assert.equal(res.save.equipment[def.slot].itemId, itemId);
    working = res.save;
  }
  assert.equal(working.gearBag.length, 5, 'replaced pieces return to the bag instead of vanishing');
  const stats = computePlayerStats(working);
  assert.ok(stats.maxHp > 98 && stats.guard > 0 && stats.slashDmg > 17);
});

test('casualty never transfers a fallen ally gear to the replacement', () => {
  const save = normalizeSave({
    ...createInitialSave(),
    materials: { forgeScrap: 3 },
    equipment: { ...emptyEquipment(), head: { itemId: 'head_linen_band', quality: 2 } },
  });
  const victim = save.roster.find(p => p.weapon === 'spear');
  const survivor = save.roster.find(p => p.id !== victim.id);
  const withGear = assignGear({ ...save, gearBag: [{ itemId: 'torso_iron_do', quality: 3 }] }, {
    bagIndex: 0,
    target: { type: 'peer', peerId: victim.id },
  }).save;
  assert.equal(withGear.gearBag.length, 0);

  const outcomes = Object.fromEntries(withGear.roster.map(p => [p.id, { alive: p.id !== victim.id, battleKills: 0 }]));
  const resolved = resolveRosterAfterBattle(withGear.roster, outcomes, withGear.nextPeerSeed);
  assert.equal(resolved.deadList.length, 1);
  assert.equal(resolved.deadList[0].name, victim.name);
  // Vacancies persist now: the fallen slot stays open with a 3-person shortlist (no auto lottery).
  assert.equal(resolved.roster.length, ROSTER_SIZE - 1);
  assert.equal(resolved.roster.some(p => p.id === victim.id), false);
  assert.equal(resolved.roster.some(p => p.equipment?.torso?.itemId === 'torso_iron_do'), false, 'gear did not follow the slot to a new recruit');
  assert.equal(resolved.recruited.length, 0);
  assert.equal(resolved.recruitOffers.length, 1);
  assert.equal(resolved.recruitOffers[0].candidates.length, 3);
  const replacement = resolved.recruitOffers[0].candidates[0];
  assert.ok(replacement && replacement.id !== victim.id);
  assert.deepEqual(replacement.equipment, emptyEquipment());
  assert.equal(resolved.roster.find(p => p.id === survivor.id).equipment.torso, null);

  // Full battle reward path preserves gear on survivors/hero; the fallen gear is gone for good.
  const reward = computeStageReward({
    save: withGear,
    stage: STAGES[0],
    won: true,
    battleMerit: 50,
    kills: 3,
    yokaiKills: 0,
    rescued: 0,
    maxCombo: 2,
    peerOutcomes: outcomes,
  });
  assert.equal(reward.nextSave.roster.some(p => p.id === victim.id), false);
  assert.equal(reward.nextSave.roster.some(p => p.equipment?.torso?.itemId === 'torso_iron_do'), false);
  assert.equal(reward.nextSave.equipment.head.itemId, 'head_linen_band');
  assert.equal(reward.nextSave.gearBag.length, 0);
  assert.equal(reward.nextSave.roster.length, ROSTER_SIZE - 1);
  assert.equal(reward.nextSave.recruitOffers.length, 1);
  assert.equal(reward.recruitedPeers.length, 0, 'nobody is recruited without the player choosing');
  // Choosing a candidate fills the slot bare: the dead ally's armor never moves onto the new member.
  const picked = selectRecruitCandidate(drawRecruitCandidates(normalizeSave(reward.nextSave), reward.nextSave.recruitOffers[0].id, 0).save, reward.nextSave.recruitOffers[0].candidates[1].id);
  assert.equal(picked.ok, true);
  assert.equal(picked.save.roster.length, ROSTER_SIZE);
  assert.equal(picked.save.recruitOffers.length, 0);
  assert.deepEqual(picked.peer.equipment, emptyEquipment());
  assert.equal(picked.save.roster.some(p => p.equipment?.torso?.itemId === 'torso_iron_do'), false);
});

test('previous saves migrate without loss and gear roundtrips through JSON reload', () => {
  assert.equal(SAVE_VERSION, 5);
  const old = {
    version: 4,
    merit: 420,
    battlesSurvived: 9,
    points: 4,
    clearedStages: [1, 2],
    materials: { forgeScrap: 7 },
    skills: { bu_blade: 2, hou_spirit: 1 },
    roster: [
      {
        id: 'peer_1_吉蔵', name: '吉蔵', weapon: 'spear', survived: 5, kills: 8,
        maxHp: 140, atk: 13, toughness: 220, gender: 'male',
        appearance: { role: 'soldier', tile: 4, variant: 1 },
        mastery: { heal: 2, trap: 1 },
      },
      {
        id: 'peer_2_お菊', name: 'お菊', weapon: 'bow', survived: 3, kills: 4,
        maxHp: 100, atk: 10, toughness: 80, gender: 'female',
        appearance: { role: 'archer', tile: 5, variant: 0 },
        mastery: { heal: 1, trap: 0 },
      },
    ],
  };
  const migrated = normalizeSave(old);
  assert.equal(migrated.heroClass, 'soldier');
  assert.deepEqual(migrated.equipment, emptyEquipment());
  assert.deepEqual(migrated.gearBag, []);
  assert.deepEqual(migrated.materials, { forgeScrap: 7 });
  assert.equal(migrated.roster.length, 2);
  assert.equal(migrated.recruitOffers.length, ROSTER_SIZE - 2);
  for (const offer of migrated.recruitOffers) assert.equal(offer.candidates.length, 3);
  for (const entry of old.roster) {
    const peer = migrated.roster.find(p => p.id === entry.id);
    assert.ok(peer, `kept ${entry.id}`);
    assert.equal(peer.name, entry.name);
    assert.equal(peer.weapon, entry.weapon);
    assert.equal(peer.toughness, entry.toughness);
    assert.deepEqual(peer.mastery, entry.mastery);
    assert.deepEqual(peer.appearance, entry.appearance);
    assert.deepEqual(peer.equipment, emptyEquipment());
  }
  assert.equal(migrated.skills.bu_blade, 2);
  assert.deepEqual(migrated.clearedStages, [1, 2]);

  // Full forge -> equip -> reload roundtrip.
  const forged = forgeGear(migrated, 'charm_ward_omamori', 3).save;
  const equipped = assignGear(forged, { bagIndex: 0, target: { type: 'hero' } }).save;
  const reloaded = normalizeSave(JSON.parse(JSON.stringify(equipped)));
  assert.equal(reloaded.gearBag.length, 0);
  assert.deepEqual(reloaded.equipment.charm, { itemId: 'charm_ward_omamori', quality: 3 });
  assert.deepEqual(reloaded.equipment.head, null);
  assert.equal(reloaded.materials.forgeScrap, 4);
  assert.equal(reloaded.heroClass, 'soldier');
  assert.ok(computePlayerStats(reloaded).talismanDmg > computePlayerStats(migrated).talismanDmg);
  assert.deepEqual(reloaded.roster.map(p => [p.id, p.appearance, p.equipment]), migrated.roster.map(p => [p.id, p.appearance, p.equipment]));

  // Equipped item swap returns the previous piece to the bag, never deletes it.
  const swapBase = normalizeSave({
    ...baseForSwap(),
    equipment: { ...emptyEquipment(), head: { itemId: 'head_linen_band', quality: 0 } },
    gearBag: [{ itemId: 'head_iron_kabuto', quality: 2 }],
  });
  const swapped = assignGear(swapBase, { bagIndex: 0, target: { type: 'hero' } });
  assert.equal(swapped.ok, true);
  assert.deepEqual(swapped.save.equipment.head, { itemId: 'head_iron_kabuto', quality: 2 });
  assert.deepEqual(swapped.save.gearBag, [{ itemId: 'head_linen_band', quality: 0 }]);
  // Assigning the same already-used bag entry cannot duplicate or resurrect an item.
  const single = normalizeSave({ ...createInitialSave(), gearBag: [{ itemId: 'head_linen_band', quality: 1 }] });
  const once = assignGear(single, { bagIndex: 0, target: { type: 'hero' } });
  assert.equal(once.ok, true);
  assert.equal(once.save.gearBag.length, 0);
  const again = assignGear(once.save, { bagIndex: 0, target: { type: 'hero' } });
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'missing_item');
  assert.equal(again.save, once.save);
});

function baseForSwap() {
  return createInitialSave();
}

test('legacy reward path and shinobi/retreat behavior stay intact with gear present', () => {
  const save = normalizeSave({
    ...createInitialSave(),
    materials: { forgeScrap: 1 },
    equipment: { ...emptyEquipment(), waist: { itemId: 'waist_cloth_obi', quality: 1 } },
  });
  const outcomes = Object.fromEntries(save.roster.map(p => [p.id, { alive: true, battleKills: 0 }]));
  const res = computeStageReward({
    save, stage: STAGES[0], won: false, retreated: true,
    battleMerit: 20, kills: 1, yokaiKills: 0, rescued: 0, maxCombo: 1,
    peerOutcomes: outcomes, pickedLoot: { forgeScrap: 1 },
  });
  assert.equal(res.retreated, true);
  assert.deepEqual(res.nextSave.materials, { forgeScrap: 2 });
  assert.deepEqual(res.nextSave.equipment.waist, { itemId: 'waist_cloth_obi', quality: 1 });
  assert.ok(computePlayerStats(res.nextSave).spiritGainPerHit > computePlayerStats(createInitialSave()).spiritGainPerHit);

  // Ninja weapons still classify as shinobi and cannot wear heavy soldier armor.
  const ninja = save.roster.find(p => p.weapon === 'kunai' || p.weapon === 'shuriken');
  assert.ok(ninja);
  assert.equal(canEquipGear('torso_iron_do', ninja), false);
  assert.equal(canEquipGear('torso_light_robe', ninja), true);
  const world = new BattleWorld(STAGES[0], save);
  assert.equal(world.stats.guard, 0);
  assert.ok(world.allies.some(a => a.peerId === ninja.id));
  // Save normalization keeps retreat/loot ledger fields untouched.
  assert.deepEqual(normalizeSave(JSON.parse(JSON.stringify(save))).materials, { forgeScrap: 1 });
});

function fakeButton() {
  const classes = new Set();
  return {
    disabled: false,
    innerHTML: '',
    textContent: '',
    style: {},
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) {
        if (force === undefined) { if (classes.has(name)) classes.delete(name); else classes.add(name); }
        else if (force) classes.add(name); else classes.delete(name);
      },
      contains(name) { return classes.has(name); },
    },
  };
}

test('UI forge/equip uses one storage.set write with boolean success, retries after failure', () => {
  const originalSet = storage.set;
  try {
    const app = Object.create(OboroApp.prototype);
    app.save = normalizeSave({ ...createInitialSave(), materials: { forgeScrap: 2 } });
    app.forgeNotice = '';
    app.world = null;
    app.renderCamp = () => {};
    app.el = { modalForge: fakeButton() };
    const writes = [];
    let allow = false;
    storage.set = (key, value) => {
      writes.push({ key, value });
      return allow;
    };

    // Write failure: no scrap spent, no item, UI shows failure notice.
    app.forgeRun = { itemId: 'head_linen_band', startedAt: 0, resolved: false, rafId: 0 };
    app.finishForgeRun(3, false);
    assert.equal(writes.length, 1, 'exactly one storage.set attempt');
    assert.equal(app.save.materials.forgeScrap, 2, 'failed write leaves scrap untouched');
    assert.equal(app.save.gearBag.length, 0, 'failed write leaves no forged item');
    assert.match(app.forgeNotice, /保存に失敗/);

    // Retry after the storage failure succeeds exactly once and crafts quality 3.
    writes.length = 0;
    allow = true;
    app.forgeRun = { itemId: 'head_linen_band', startedAt: 0, resolved: false, rafId: 0 };
    app.finishForgeRun(3, false);
    assert.equal(writes.length, 1, 'retry writes exactly once');
    assert.equal(writes[0].key, 'oboro_risshi_save_v1');
    assert.equal(app.save.materials.forgeScrap, 0);
    assert.equal(app.save.gearBag.length, 1);
    assert.equal(app.save.gearBag[0].quality, 3);
    assert.equal(app.el.modalForge.classList.contains('oboro-hidden'), true);

    // Equip through the camp UI writes once and persists the hero equipment.
    writes.length = 0;
    assert.equal(app.assignForgedGear(0, { type: 'hero' }), true);
    assert.equal(writes.length, 1);
    assert.deepEqual(app.save.equipment.head, { itemId: 'head_linen_band', quality: 3 });
    assert.equal(app.save.gearBag.length, 0);
    assert.equal(writes[0].value.equipment.head.itemId, 'head_linen_band');

    // Incompatible or missing-bag assignment does not write at all.
    writes.length = 0;
    assert.equal(app.assignForgedGear(0, { type: 'hero' }), false);
    assert.equal(writes.length, 0);
    assert.equal(app.save.gearBag.length, 0);

    // A non-boolean storage result from storage.set is not treated as success.
    app.save = normalizeSave({ ...createInitialSave(), materials: { forgeScrap: 2 } });
    app.forgeRun = { itemId: 'head_linen_band', startedAt: 0, resolved: false, rafId: 0 };
    storage.set = () => 'truthy-string-not-boolean';
    writes.length = 0;
    app.finishForgeRun(1, false);
    assert.equal(app.save.materials.forgeScrap, 2);
    assert.equal(app.save.gearBag.length, 0);
  } finally {
    storage.set = originalSet;
  }
});


test('recipient descriptions match the actual useful peer charm, not the hero spell bonuses', () => {
  const charm={itemId:'charm_ward_omamori',quality:3};
  assert.match(gearEffectText(charm.itemId,3),/妖霧軽減/);
  const peer={weapon:'bow',equipment:{charm}};
  assert.match(gearEffectText(charm.itemId,3,'peer'),/^攻撃\+3$/);
  assert.equal(peerGearSummary(peer),gearEffectText(charm.itemId,3,'peer'));
  assert.equal(canEquipGear('torso_iron_do',{weapon:'talisman'}),false);
});

test('a stale gift click cannot consume the next item now at the same bag index', () => {
  const original=storage.set;
  try {
    const app=Object.create(OboroApp.prototype);
    app.save=normalizeSave({...createInitialSave(),gearBag:[
      {itemId:'head_linen_band',quality:1},{itemId:'torso_light_robe',quality:2},
    ]});
    app.renderCamp=()=>{};
    const stale=app.save.gearBag[0];
    let writes=0;storage.set=()=>{writes++;return true;};
    assert.ok(app.assignForgedGear(0,{type:'hero'},stale));
    assert.equal(app.assignForgedGear(0,{type:'hero'},stale),false);
    assert.equal(writes,1);
    assert.equal(app.save.gearBag[0].itemId,'torso_light_robe');
    assert.equal(app.save.equipment.torso,null);
  } finally {storage.set=original;}
});
