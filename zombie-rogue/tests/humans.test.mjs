import test from 'node:test';
import assert from 'node:assert/strict';
import { HUMAN_DEFS, HUMAN_IDS, isHumanEnemy, shouldSpawnHuman, rollHumanKind, rollHumanLoot, pickHumanWeapon, HUMAN_WEAPONS } from '../js/humans.mjs';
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

test('every human enemy is melee-based (no weird acid projectiles at any point)', () => {
  // 序盤から銃器はほぼ存在しないチャンバラの世界。人間敵は近接ゾンビをベースにする。
  for (const id of HUMAN_IDS) {
    const def = HUMAN_DEFS[id];
    assert.notEqual(def.baseKind, 'spitter', `${id} must not be spitter-based`);
    assert.ok(
      def.baseKind === 'walker' || def.baseKind === 'runner' || def.baseKind === 'brute',
      `${id}.baseKind should be a melee zombie kind, got ${def.baseKind}`,
    );
  }
  assert.equal(HUMAN_DEFS.bandit.baseKind, 'walker');
});

test('pickHumanWeapon deterministically picks a valid melee weapon per human type', () => {
  const valid = new Set(['stick', 'bat', 'hammer', 'katana']);
  for (const id of HUMAN_IDS) {
    const allowed = new Set(HUMAN_WEAPONS[id]);
    assert.ok(allowed.size >= 2, `${id} should offer at least two weapon choices`);
    for (const weapon of allowed) assert.ok(valid.has(weapon), `${id} weapon ${weapon} must be a melee weapon`);
    // シードごとの決定論性：同じ入力は常に同じ武器、範囲外・非数も壊れない
    for (const seed of [1, 2, 3, 7, 42, 1234]) {
      const a = pickHumanWeapon(id, seed);
      const b = pickHumanWeapon(id, seed);
      assert.equal(a, b, `${id} seed ${seed} must be deterministic`);
      assert.ok(allowed.has(a), `${id} seed ${seed} returned ${a} outside its table`);
    }
    for (const seed of [0, -5, 3.7, NaN, undefined, null, 'x']) {
      assert.ok(allowed.has(pickHumanWeapon(id, seed)), `${id} must survive odd seed ${String(seed)}`);
    }
    // 山賊は stick/bat、盗賊は katana/stick、強盗は hammer/bat の両方が出うる
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) seen.add(pickHumanWeapon(id, seed));
    assert.deepEqual([...seen].sort(), [...allowed].sort(), `${id} should use both of its weapons`);
  }
  // 未知の variant は山賊の武器表へフォールバックする
  assert.ok(valid.has(pickHumanWeapon('unknown-kind', 5)));
});
