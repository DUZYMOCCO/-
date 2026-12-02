import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ZONE_SIZE, MIN_PLAYER_DIST, LOAD_RADIUS, coordToZone, zoneCenter, zoneKey, zoneProfile,
  createZoneSpawnState, pollZoneSpawns,
} from '../js/zone_spawn.mjs';

const lcg = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const zoneOf = (key) => key.split(',').map(Number);

test('grid math keeps 44 m zones aligned around the origin', () => {
  assert.equal(ZONE_SIZE, 44);
  assert.deepEqual(coordToZone(0, 0), { zx: 0, zz: 0 });
  assert.deepEqual(coordToZone(-21, -21), { zx: 0, zz: 0 });
  assert.deepEqual(coordToZone(21, 21), { zx: 0, zz: 0 });
  assert.deepEqual(coordToZone(-23, 22), { zx: -1, zz: 1 });
  assert.deepEqual(zoneCenter(1, -2), { x: 44, z: -88 });
  assert.equal(zoneKey(1, -2), '1,-2');

  // どの座標も最寄りゾーン中心から 44m セルの半対角以内に収まる。
  for (const [x, z] of [[0, 0], [-37, 51], [88, -88], [104, -3]]) {
    const { zx, zz } = coordToZone(x, z);
    assert.ok(dist({ x, z }, zoneCenter(zx, zz)) <= ZONE_SIZE / Math.SQRT2 + 1e-9, `${x},${z}`);
  }
});

test('zone profiles: safe start, bandit west, quiet south-east, wild elsewhere', () => {
  assert.deepEqual({ ...zoneProfile(0, 0) }, { kind: 'safe', humanChance: 0, minCount: 0, maxCount: 0 });
  assert.deepEqual({ ...zoneProfile(-2, 0) }, { kind: 'industrial', humanChance: 0.65, minCount: 1, maxCount: 2 });
  assert.deepEqual({ ...zoneProfile(1, 0) }, { kind: 'settlement', humanChance: 0.45, minCount: 0, maxCount: 1 });
  assert.deepEqual({ ...zoneProfile(1, 1) }, { kind: 'settlement', humanChance: 0.45, minCount: 0, maxCount: 1 });
  assert.deepEqual({ ...zoneProfile(0, -1) }, { kind: 'wild', humanChance: 0.35, minCount: 0, maxCount: 2 });
  assert.deepEqual({ ...zoneProfile(1, -1) }, { kind: 'wild', humanChance: 0.35, minCount: 0, maxCount: 2 });
});

test('the start zone never spawns; only the surrounding loaded zones do', () => {
  const state = createZoneSpawnState();
  const spawns = pollZoneSpawns(state, { x: 0, z: 0 }, 105, 0, { rng: lcg(7) });

  assert.ok(spawns.length > 0, 'neighbouring zones should roll spawns on first load');
  assert.ok(!spawns.some((s) => s.zoneKey === '0,0'), 'safe start zone must stay empty');
  assert.ok(state.loaded.has('0,0'));
  assert.ok(state.loaded.has('1,0'));

  const counts = new Map();
  for (const s of spawns) {
    assert.ok(['human', 'zombie'].includes(s.faction), s.faction);
    assert.ok(Math.abs(s.x) <= 105 && Math.abs(s.z) <= 105, `${s.x},${s.z}`);
    const [zx, zz] = zoneOf(s.zoneKey);
    const center = zoneCenter(zx, zz);
    assert.ok(Math.abs(s.x - center.x) <= ZONE_SIZE / 2, 'spawn stays inside its zone');
    assert.ok(Math.abs(s.z - center.z) <= ZONE_SIZE / 2, 'spawn stays inside its zone');
    assert.ok(dist({ x: s.x, z: s.z }, { x: 0, z: 0 }) >= MIN_PLAYER_DIST, 'first spawn is never in the player face');
    counts.set(s.zoneKey, (counts.get(s.zoneKey) || 0) + 1);
  }
  for (const [key, n] of counts) {
    const [zx, zz] = zoneOf(key);
    const profile = zoneProfile(zx, zz);
    assert.ok(n >= profile.minCount && n <= profile.maxCount, `${key} -> ${n}`);
  }
  // 25 ゾーン（half 105 の 5x5）のうち読み込み圏内(92m)は 13 ゾーン。
  assert.equal(state.loaded.size, 13);
});

test('standing still for a minute adds no back-room spawns', () => {
  const state = createZoneSpawnState();
  const first = pollZoneSpawns(state, { x: 0, z: 0 }, 105, 0, { rng: lcg(11) });
  const loadedAfterFirst = state.loaded.size;
  assert.ok(first.length > 0);

  let extra = 0;
  for (let i = 0; i < 60; i++) {
    extra += pollZoneSpawns(state, { x: 0, z: 0 }, 105, 1, { rng: lcg(100 + i) }).length;
  }
  assert.equal(extra, 0, 'no timer spawning while the player stays put');
  assert.equal(state.loaded.size, loadedAfterFirst);
});

test('walking into new ground rolls that zone once, when it enters the load radius', () => {
  const state = createZoneSpawnState();
  pollZoneSpawns(state, { x: 0, z: 0 }, 108, 0.1, { rng: lcg(3) });
  const before = new Set(state.loaded.keys());

  const moved = { x: -85, z: 85 };
  const fresh = pollZoneSpawns(state, moved, 108, 0.1, { rng: lcg(4) });
  assert.ok(fresh.length > 0, 'newly loaded zones roll enemies');
  for (const s of fresh) {
    assert.ok(!before.has(s.zoneKey), `${s.zoneKey} was already loaded`);
    const [zx, zz] = zoneOf(s.zoneKey);
    assert.ok(dist(zoneCenter(zx, zz), moved) <= LOAD_RADIUS, 'only zones inside the load radius');
    assert.ok(dist({ x: s.x, z: s.z }, moved) >= MIN_PLAYER_DIST);
  }
  const newKeys = new Set(fresh.map((s) => s.zoneKey));
  assert.ok(newKeys.has('-2,2'), 'the north-west industrial corner is new ground');

  // 圏内に入ったゾーンは1度きり。同じ場所に留まれば追加はない。
  assert.equal(pollZoneSpawns(state, moved, 108, 5, { rng: lcg(5) }).length, 0);
});

test('every spawn keeps at least 26 m between the player and itself', () => {
  const halves = [44, 105, 108, 216];
  const starts = [{ x: 0, z: 0 }, { x: 85, z: -85 }, { x: -90, z: 90 }, { x: 40, z: 10 }, { x: 0, z: 4 }];
  for (const half of halves) {
    for (const start of starts) {
      for (let seed = 0; seed < 12; seed++) {
        const state = createZoneSpawnState();
        const spawns = pollZoneSpawns(state, start, half, 0, { rng: lcg(seed) });
        for (const s of spawns) {
          const d = dist({ x: s.x, z: s.z }, start);
          assert.ok(d >= MIN_PLAYER_DIST, `${half}/${seed}: ${d.toFixed(2)}m from ${JSON.stringify(start)}`);
          assert.ok(Math.abs(s.x) <= half && Math.abs(s.z) <= half, `${s.x},${s.z} outside ${half}`);
        }
      }
    }
  }
});

test('only zones left 110 m behind for 240 s become explorable again', () => {
  const state = createZoneSpawnState();
  pollZoneSpawns(state, { x: 0, z: 0 }, 220, 0, { rng: lcg(21) });
  assert.ok(state.loaded.has('-2,0'));

  // 308m 離れても冷却（240s）前は再抽選しない。
  const far = { x: 220, z: 0 };
  pollZoneSpawns(state, far, 220, 60, { rng: lcg(22) });
  assert.ok(state.loaded.has('-2,0'), 'cooldown still running');

  // 冷却後、遠ざかったゾーンだけ未探索に戻る。
  pollZoneSpawns(state, far, 220, 200, { rng: lcg(23) });
  assert.ok(!state.loaded.has('-2,0'), 'far zone resets after the cooldown');

  // 戻ってくると再抽選される（西の工業ゾーンなので最低1体）。
  const again = pollZoneSpawns(state, { x: 0, z: 0 }, 220, 0.1, { rng: lcg(24) });
  assert.ok(again.some((s) => s.zoneKey === '-2,0'));
});

test('zones near the player never re-roll, however long the session runs', () => {
  const state = createZoneSpawnState();
  pollZoneSpawns(state, { x: 0, z: 0 }, 105, 0, { rng: lcg(31) });
  const kept = new Set(state.loaded.keys());

  const later = pollZoneSpawns(state, { x: 0, z: 0 }, 105, 300, { rng: lcg(32) });
  assert.equal(later.length, 0);
  for (const key of kept) assert.ok(state.loaded.has(key), `${key} must stay loaded`);
  assert.equal(state.loaded.size, kept.size);
});

test('seeded rolls are deterministic and different seeds differ', () => {
  const run = (seed) => pollZoneSpawns(createZoneSpawnState(), { x: 0, z: 0 }, 105, 0, { rng: lcg(seed) });
  assert.deepEqual(run(9), run(9));
  assert.notDeepEqual(run(9), run(10));
});
