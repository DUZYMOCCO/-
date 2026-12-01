import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/encounters.mjs';

const RESOURCES = ['scrap', 'cloth', 'parts', 'fuel', 'meds'];
const zed = (id, x, z, extra = {}) => ({ id, x, z, alive: true, ...extra });

test('ENCOUNTER_DEFS covers the three encounters with loot, guards and time limits', () => {
  assert.deepEqual(Object.keys(api.ENCOUNTER_DEFS), ['bandit_camp', 'supply_drop', 'skirmish']);
  for (const [key, def] of Object.entries(api.ENCOUNTER_DEFS)) {
    assert.equal(def.id, key);
    assert.equal(typeof def.name, 'string');
    for (const field of ['radius', 'timeLeft', 'claimRadius']) {
      assert.ok(def[field] > 0, `${key}.${field}`);
    }
    for (const res of RESOURCES) assert.ok(def.loot[res] > 0, `${key}.loot.${res}`);
  }

  assert.equal(api.ENCOUNTER_DEFS.supply_drop.timeLeft, 60);
  assert.equal(api.ENCOUNTER_DEFS.supply_drop.noiseRadius, 28);
  assert.equal(api.ENCOUNTER_DEFS.bandit_camp.guards.length, 3);
  assert.deepEqual(api.ENCOUNTER_DEFS.bandit_camp.guards.map((g) => g.kind), ['bandit', 'thief', 'robber']);
  const clans = new Set(api.ENCOUNTER_DEFS.bandit_camp.guards.map((g) => g.clan));
  assert.equal(clans.size, 3, '見張りは別クラン');
  assert.equal(api.ENCOUNTER_DEFS.skirmish.guards.filter((g) => g.faction === 'zombie').length, 4);
  assert.ok(api.ENCOUNTER_DEFS.bandit_camp.loot.parts > 0);
});

test('createEncounterState starts empty and spawnEncounter lays out guards around the site', () => {
  assert.deepEqual(api.createEncounterState(), { active: [], completed: 0, cooldown: 0, nextId: 1 });

  const state = api.createEncounterState();
  const camp = api.spawnEncounter(state, 'bandit_camp', 40, -12);
  assert.ok(camp);
  assert.equal(camp.id, 1);
  assert.equal(camp.kind, 'bandit_camp');
  assert.equal(camp.name, '山賊の物資キャンプ');
  assert.equal(camp.timeLeft, api.ENCOUNTER_DEFS.bandit_camp.timeLeft);
  assert.equal(camp.claimed, false);
  assert.equal(camp.done, false);
  assert.deepEqual(camp.loot, api.ENCOUNTER_DEFS.bandit_camp.loot);

  assert.equal(camp.guards.length, 3);
  for (const guard of camp.guards) {
    assert.equal(guard.faction, 'human');
    assert.ok(Number.isFinite(guard.x) && Number.isFinite(guard.z));
    assert.ok(Math.hypot(guard.x - 40, guard.z + 12) <= camp.radius, '見張りは敷地内');
    assert.ok(Number.isFinite(guard.yaw));
  }

  const drop = api.spawnEncounter(state, 'supply_drop', 0, 0);
  assert.equal(drop.id, 2);
  assert.deepEqual(drop.guards, []);
  assert.equal(state.active.length, 2);
  assert.equal(state.nextId, 3);
});

test('spawnEncounter rejects unknown kinds and non-finite coordinates', () => {
  const state = api.createEncounterState();
  assert.equal(api.spawnEncounter(state, 'treasure', 0, 0), false);
  assert.equal(api.spawnEncounter(state, 'bandit_camp', NaN, 0), false);
  assert.equal(api.spawnEncounter(state, 'bandit_camp', 0, Infinity), false);
  assert.equal(state.active.length, 0);
  assert.equal(state.nextId, 1);
});

test('supply drop opens instantly, pays rare loot and raises noise', () => {
  const state = api.createEncounterState();
  api.spawnEncounter(state, 'supply_drop', 0, 0);

  const far = api.stepEncounters(state, { x: 10, z: 0 }, [], 0.1, () => 0.1);
  assert.deepEqual(far, { claimed: [], expired: [], activeCount: 1 });

  const near = api.stepEncounters(state, { x: 2, z: 1 }, [], 0.1, () => 0.1);
  assert.equal(near.claimed.length, 1);
  const claim = near.claimed[0];
  assert.equal(claim.kind, 'supply_drop');
  assert.equal(claim.name, '投下物資クレート');
  assert.equal(claim.noiseRadius, 28);
  assert.deepEqual(claim.loot, {
    scrap: 10, cloth: 6, parts: 8, fuel: 4, meds: 5,
    label: '投下物資クレートの戦利品：鉄くず+10、布+6、機械部品+8、燃料+4、薬品+5',
  });
  assert.equal(near.activeCount, 0);
  assert.equal(state.completed, 1);
  assert.equal(state.cooldown, api.ENCOUNTER_DEFS.supply_drop.cooldown);

  // 幸運ロールで上乗せ
  const state2 = api.createEncounterState();
  api.spawnEncounter(state2, 'supply_drop', 0, 0);
  const lucky = api.stepEncounters(state2, { x: 0, z: 0 }, [], 0.1, () => 0.9).claimed[0].loot;
  assert.equal(lucky.scrap, 12);
  assert.equal(lucky.meds, 7);
});

test('bandit camp needs the guards cleared or a sneaking approach', () => {
  const state = api.createEncounterState();
  api.spawnEncounter(state, 'bandit_camp', 0, 0);
  const guards = [zed('g1', 4, 0), zed('g2', -4, 0)];

  const blocked = api.stepEncounters(state, { x: 1, z: 0 }, guards, 0.1);
  assert.equal(blocked.claimed.length, 0);
  assert.equal(blocked.activeCount, 1);

  const sneaked = api.stepEncounters(state, { x: 1, z: 0, sneaking: true }, guards, 0.1);
  assert.equal(sneaked.claimed.length, 1);
  assert.equal(sneaked.claimed[0].noiseRadius, 0);
  assert.ok(sneaked.claimed[0].loot.parts >= api.ENCOUNTER_DEFS.bandit_camp.loot.parts);

  // 見張りが片付いていれば通常移動でも強奪できる
  const cleared = api.createEncounterState();
  api.spawnEncounter(cleared, 'bandit_camp', 0, 0);
  const free = api.stepEncounters(cleared, { x: 0, z: 2 }, [zed('dead', 4, 0, { alive: false })], 0.1);
  assert.equal(free.claimed.length, 1);
});

test('skirmish pays out only after the fight thins out to one survivor', () => {
  const state = api.createEncounterState();
  api.spawnEncounter(state, 'skirmish', 0, 0);

  const crowd = [zed('a', 3, 0), zed('b', -3, 0), zed('c', 0, 5)];
  assert.equal(api.stepEncounters(state, { x: 0, z: 0 }, crowd, 0.1).claimed.length, 0);

  const almostDone = [zed('a', 3, 0), zed('far', 40, 40)];
  const result = api.stepEncounters(state, { x: 0, z: 0 }, almostDone, 0.1);
  assert.equal(result.claimed.length, 1);
  assert.equal(result.claimed[0].kind, 'skirmish');
  assert.equal(result.activeCount, 0);

  // スニーク中なら混戦のままでも漁夫の利
  const sneaky = api.createEncounterState();
  api.spawnEncounter(sneaky, 'skirmish', 0, 0);
  assert.equal(api.stepEncounters(sneaky, { x: 0, z: 0, sneaking: true }, crowd, 0.1).claimed.length, 1);
});

test('unclaimed encounters expire on their timer and cooldown drains', () => {
  const state = api.createEncounterState();
  api.spawnEncounter(state, 'supply_drop', 30, 30);
  assert.equal(state.cooldown, api.ENCOUNTER_DEFS.supply_drop.cooldown);

  const midway = api.stepEncounters(state, { x: 0, z: 0 }, [], 59);
  assert.deepEqual(midway.expired, []);
  assert.equal(midway.activeCount, 1);
  assert.equal(state.cooldown, api.ENCOUNTER_DEFS.supply_drop.cooldown - 59);

  const done = api.stepEncounters(state, { x: 0, z: 0 }, [], 2);
  assert.deepEqual(done.expired, [1]);
  assert.equal(done.activeCount, 0);
  assert.equal(state.active.length, 0);
  assert.equal(state.completed, 0);
  assert.equal(state.cooldown, api.ENCOUNTER_DEFS.supply_drop.cooldown - 61);
});
