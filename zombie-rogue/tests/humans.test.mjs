import test from 'node:test';
import assert from 'node:assert/strict';
import { HUMAN_DEFS, HUMAN_IDS, isHumanEnemy, shouldSpawnHuman, rollHumanKind, rollHumanLoot } from '../js/humans.mjs';
import { canSeePlayer, stepStealth, tryStealthKill } from '../js/stealth.mjs';

test('HUMAN_DEFS defines bandit, thief, and robber with sharper vision and rich loot', () => {
  assert.deepEqual(HUMAN_IDS, ['bandit', 'thief', 'robber']);
  for (const id of HUMAN_IDS) {
    const d = HUMAN_DEFS[id];
    assert.equal(d.faction, 'human');
    assert.ok(d.visionMul > 1, `${id} should have sharper vision than basic zombies`);
    assert.equal(isHumanEnemy(id), true);
  }
  assert.equal(isHumanEnemy('walker'), false);
  assert.ok(HUMAN_DEFS.robber.drops.parts >= 4 && HUMAN_DEFS.robber.drops.fuel >= 2);
});

test('rollHumanKind and rollHumanLoot sample validly', () => {
  assert.equal(rollHumanKind(() => 0.0), 'bandit');
  assert.equal(rollHumanKind(() => 0.46), 'thief');
  assert.equal(rollHumanKind(() => 0.9), 'robber');
  assert.equal(shouldSpawnHuman(() => 0.2), true);
  assert.equal(shouldSpawnHuman(() => 0.5), false);

  const loot = rollHumanLoot('robber', () => 0.9);
  assert.equal(loot.parts, 6);
  assert.equal(loot.fuel, 4);
  assert.equal(loot.meds, 3);
  assert.match(loot.label, /武装強盗/);
  assert.equal(rollHumanLoot('unknown'), null);
});

test('human enemies participate in stealth vision (wider range) and can be stealth-killed from behind', () => {
  const thief = {
    x: 0, z: 0, yaw: 0, alive: true, alerted: false, aware: 0, smokeT: 0,
    faction: 'human', variant: 'thief', visionMul: HUMAN_DEFS.thief.visionMul,
  };
  // Normal zombie cannot see sneaking player at 8.5m (>7m), but thief (visionMul 1.35 -> 9.45m) spots them!
  assert.equal(canSeePlayer(thief, { x: 0, z: -8.5, sneaking: true }), true);
  // Behind the thief while sneaking stays hidden and eligible for stealth kill
  assert.equal(canSeePlayer(thief, { x: 0, z: 2.0, sneaking: true }), false);
  stepStealth([thief], { x: 0, z: 2.0, sneaking: true }, 0.3);
  assert.equal(thief.alerted, false);

  const kill = tryStealthKill([thief], { x: 0, z: 2.0, sneaking: true });
  assert.ok(kill);
  assert.equal(kill.target, thief);
});
