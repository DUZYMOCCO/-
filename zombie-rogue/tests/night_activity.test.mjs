import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MIN_PLAYER_DIST, nightSpawnModifiers, nightActiveEnemyCap,
  createZoneSpawnState, pollZoneSpawns,
} from '../js/zone_spawn.mjs';

const lcg = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const isHuman = (s) => s.isHuman === undefined ? s.faction === 'human' : s.isHuman;

const NEUTRAL = { extraMonsters: 0, humanShareMul: 1, activeCapMul: 1, respawnCooldownMul: 1 };

test('night modifiers are neutral by day and maxed in the dead of night', () => {
  for (const n of [0, 0.1, 0.35, -3, NaN, undefined]) {
    assert.deepEqual(nightSpawnModifiers(n), NEUTRAL, `night=${n}`);
  }
  assert.deepEqual(nightSpawnModifiers(), NEUTRAL);

  const dark = nightSpawnModifiers(1);
  assert.ok(dark.extraMonsters >= 1 && dark.extraMonsters <= 2, `extra=${dark.extraMonsters}`);
  assert.ok(Math.abs(dark.humanShareMul - 0.55) < 1e-9, 'human share drops');
  assert.ok(Math.abs(dark.activeCapMul - 1.45) < 1e-9, 'active cap grows');
  assert.ok(Math.abs(dark.respawnCooldownMul - 0.7) < 1e-9, 'respawn cools down faster');

  // 0.35..1 は滑らかに補間される（単調）
  let prev = nightSpawnModifiers(0.35).extraMonsters;
  for (let n = 0.4; n <= 1.0001; n += 0.1) {
    const m = nightSpawnModifiers(n);
    assert.ok(m.extraMonsters >= prev, `monotonic at ${n}`);
    assert.ok(m.humanShareMul <= 1 && m.humanShareMul >= 0.55, `human mul at ${n}`);
    assert.ok(m.activeCapMul >= 1 && m.activeCapMul <= 1.45, `cap mul at ${n}`);
    prev = m.extraMonsters;
  }
  // >1 は 1 にクランプ
  assert.deepEqual(nightSpawnModifiers(5), nightSpawnModifiers(1));
});

test('nightActiveEnemyCap scales the cap and survives bad input', () => {
  assert.equal(nightActiveEnemyCap(14, 0), 14);
  assert.equal(nightActiveEnemyCap(14), 14);
  assert.ok(nightActiveEnemyCap(14, 1) >= 20, `night cap ${nightActiveEnemyCap(14, 1)}`);
  assert.equal(nightActiveEnemyCap(14, 1), Math.round(14 * 1.45));

  for (const bad of [NaN, -10, undefined, 'x', null]) {
    const cap = nightActiveEnemyCap(bad, 1);
    assert.ok(Number.isFinite(cap) && cap >= 0, `bad baseCap ${bad} -> ${cap}`);
  }
  assert.ok(Number.isFinite(nightActiveEnemyCap(14, NaN)));
});

test('night = 0 / omitted keeps the original rolls byte for byte', () => {
  const run = (extra) => pollZoneSpawns(
    createZoneSpawnState(), { x: 0, z: 0 }, 105, 0, { rng: lcg(7), ...extra },
  );
  assert.deepEqual(run({}), run({ night: 0 }));
  assert.deepEqual(run({}), run({ night: 0.2 }));
  assert.deepEqual(run({}), run({ night: 0.35 }));

  // 決定論性：同シードは同結果、違うシードは違う結果
  const a = pollZoneSpawns(createZoneSpawnState(), { x: 0, z: 0 }, 105, 0, { rng: lcg(9), night: 1 });
  const b = pollZoneSpawns(createZoneSpawnState(), { x: 0, z: 0 }, 105, 0, { rng: lcg(9), night: 1 });
  const c = pollZoneSpawns(createZoneSpawnState(), { x: 0, z: 0 }, 105, 0, { rng: lcg(10), night: 1 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('the night brings more zombies and fewer humans into the same zones', () => {
  const half = 220;
  const avg = (night) => {
    let total = 0, monsters = 0, humans = 0, runs = 0;
    for (let seed = 0; seed < 20; seed++) {
      const spawns = pollZoneSpawns(createZoneSpawnState(), { x: 0, z: 0 }, half, 0, { rng: lcg(seed), night });
      total += spawns.length;
      monsters += spawns.filter((s) => !isHuman(s)).length;
      humans += spawns.filter(isHuman).length;
      runs++;
    }
    return { perRun: total / runs, monsters: monsters / runs, humans: humans / runs };
  };

  const day = avg(0);
  const night = avg(1);
  assert.ok(day.perRun > 0 && night.perRun > 0, 'both phases spawn');
  assert.ok(night.monsters > day.monsters, `zombies ${day.monsters} -> ${night.monsters}`);
  assert.ok(night.perRun > day.perRun, `total ${day.perRun} -> ${night.perRun}`);
  if (day.humans > 0) {
    assert.ok(night.humans < day.humans, `humans ${day.humans} -> ${night.humans}`);
    assert.ok(night.humans / night.perRun < day.humans / day.perRun, 'human share falls');
  }
});

test('even at midnight the start zone stays empty and nothing pops in your face', () => {
  for (const half of [105, 220]) {
    for (const start of [{ x: 0, z: 0 }, { x: 40, z: 10 }, { x: -85, z: 85 }]) {
      for (let seed = 0; seed < 12; seed++) {
        const spawns = pollZoneSpawns(createZoneSpawnState(), start, half, 0, { rng: lcg(seed), night: 1 });
        assert.ok(spawns.length > 0, `night should spawn at ${half}/${seed}`);
        for (const s of spawns) {
          assert.ok(s.zoneKey !== '0,0', 'safe start zone never spawns');
          const d = dist({ x: s.x, z: s.z }, start);
          assert.ok(d >= MIN_PLAYER_DIST, `${d.toFixed(2)}m from ${JSON.stringify(start)}`);
          assert.ok(Math.abs(s.x) <= half && Math.abs(s.z) <= half, `${s.x},${s.z} outside ${half}`);
          if (s.isHuman === false) assert.equal(s.faction, 'zombie');
        }
      }
    }
  }
});

test('night respawn cooldown shortens but still respects an explicit value', () => {
  const state = createZoneSpawnState();
  pollZoneSpawns(state, { x: 0, z: 0 }, 220, 0, { rng: lcg(21), night: 1 });
  assert.ok(state.loaded.has('-2,0'));

  // 明示 cooldown 100s × 0.70 = 70s。60s ではまだ冷却中。
  const far = { x: 220, z: 0 };
  pollZoneSpawns(state, far, 220, 60, { rng: lcg(22), night: 1, respawnCooldownSec: 100 });
  assert.ok(state.loaded.has('-2,0'), 'cooldown still running at 60s');

  // さらに 20s（計 80s > 70s）で夜は解放される。昼（100s）ならまだ残る。
  pollZoneSpawns(state, far, 220, 20, { rng: lcg(23), night: 1, respawnCooldownSec: 100 });
  assert.ok(!state.loaded.has('-2,0'), 'night cooldown freed the far zone');

  const dayState = createZoneSpawnState();
  pollZoneSpawns(dayState, { x: 0, z: 0 }, 220, 0, { rng: lcg(21), night: 0 });
  pollZoneSpawns(dayState, far, 220, 80, { rng: lcg(22), night: 0, respawnCooldownSec: 100 });
  assert.ok(dayState.loaded.has('-2,0'), 'day cooldown still running at 80s');
});
