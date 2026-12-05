import test from 'node:test';
import assert from 'node:assert/strict';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { collideCircle, groundHeight } from '../../zombie-tps/js/rules.js';
import { biomeAt, BIOMES, BIOME_IDS, OUTER_BIOME_IDS, TOWN_RADIUS } from '../js/world_biomes.mjs';
import { createOpenWorldNav, OPEN_NAV } from '../js/open_world_nav.mjs';
import { FRONTIER, buildFrontierMap, buildFrontierMapAt, outerSupplySites, outerScale } from '../js/frontier_map.mjs';
import { buildAllRuins } from '../js/ruin_buildings.mjs';
import { sites } from '../js/field.mjs';
import { createHousesState } from '../js/houses.mjs';

const build = () => buildFrontierMap(mapBuilder);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const lcg = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

// ── 1) バイオーム関数 ────────────────────────────────
test('biomeAt returns the five biomes of a 640 m world, deterministically', () => {
  assert.deepEqual(BIOME_IDS, ['town', 'wasteland', 'forest', 'wetlands', 'highway']);
  assert.equal(BIOMES.length, 5);
  assert.deepEqual(OUTER_BIOME_IDS, ['wasteland', 'forest', 'wetlands', 'highway']);
  assert.equal(TOWN_RADIUS, 115);

  assert.equal(biomeAt(0, 0).id, 'town');
  assert.equal(biomeAt(6, -4).id, 'town');
  assert.equal(biomeAt(0, 114.9).id, 'town');
  // 北〜北西 = 赤土の荒野
  assert.equal(biomeAt(0, -160).id, 'wasteland');
  assert.equal(biomeAt(-140, -140).id, 'wasteland');
  // 東〜北東 = 深い原生林
  assert.equal(biomeAt(160, 0).id, 'forest');
  assert.equal(biomeAt(120, -80).id, 'forest');
  // 南〜南東 = 大湖・湿地帯
  assert.equal(biomeAt(0, 160).id, 'wetlands');
  assert.equal(biomeAt(100, 120).id, 'wetlands');
  // 西〜南西 = 旧国道・工業廃墟
  assert.equal(biomeAt(-160, 0).id, 'highway');
  assert.equal(biomeAt(-120, 60).id, 'highway');

  // 出現表は仕様どおり
  const spec = {
    wasteland: [0.65, 1, 2],
    forest: [0.30, 1, 2],
    wetlands: [0.35, 0, 2],
    highway: [0.55, 1, 2],
  };
  for (const [id, [humanChance, minCount, maxCount]] of Object.entries(spec)) {
    const b = BIOMES.find((x) => x.id === id);
    assert.equal(b.humanChance, humanChance, id);
    assert.equal(b.minCount, minCount, id);
    assert.equal(b.maxCount, maxCount, id);
    assert.ok(Number.isFinite(b.groundTint) && b.name.length > 0, id);
  }

  // 境界の内外どちらでも同じ答え（決定論）
  const probe = [[0, -320], [640, 640], [-319.5, -0.5], [0, 115], [0, 114.99]];
  for (const [x, z] of probe) assert.deepEqual(biomeAt(x, z), biomeAt(x, z));
  assert.equal(biomeAt(0, 115).id !== 'town', true);
});

test('biomeAt stays stable at extreme coordinates (no NaN, always a known biome)', () => {
  const extremes = [
    [1500, -1500], [-1500, 1500], [1e6, -1e6], [-1e6, 1e6],
    [Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER], [0, 0],
  ];
  for (const [x, z] of extremes) {
    const b = biomeAt(x, z);
    assert.ok(BIOME_IDS.includes(b.id), `${x},${z} -> ${b.id}`);
    assert.ok(Number.isInteger(b.minCount) && Number.isInteger(b.maxCount));
    assert.ok(b.maxCount >= b.minCount);
    assert.ok(b.humanChance >= 0 && b.humanChance <= 1);
  }
  // NaN / undefined も town に落ちる（落ちない座標で破綻しない）
  for (const bad of [NaN, undefined, null, 'x', Infinity, -Infinity]) {
    const b = biomeAt(bad, bad);
    assert.ok(BIOME_IDS.includes(b.id), String(bad));
  }
  // どれだけ遠くても外周4バイオームのどれかへ必ず入る
  const far = [[1e5, 0], [0, 1e5], [-1e5, 0], [0, -1e5]];
  for (const [x, z] of far) assert.ok(OUTER_BIOME_IDS.includes(biomeAt(x, z).id));
});

// ── 2) サイズ非依存ナビ ─────────────────────────────
test('createOpenWorldNav keeps O(1) cost and works at half = 320 and half = 1000', () => {
  const map = build();
  const boxes = map.boxes.filter((b) => b.collide && !b.barrier);
  assert.ok(boxes.length > 200);

  for (const half of [320, 1000]) {
    const t0 = process.hrtime.bigint();
    const nav = createOpenWorldNav(boxes, half);
    const t1 = process.hrtime.bigint();
    assert.equal(nav.layered, false);
    assert.ok(Number(t1 - t0) / 1e6 < 50, `init ${Number(t1 - t0) / 1e6}ms`);

    // 窓は half に依存しない（3,136 セル固定）
    assert.equal(nav.size, Math.round((OPEN_NAV.windowHalf * 2) / OPEN_NAV.cell));

    const t2 = process.hrtime.bigint();
    for (let i = 0; i < 60; i++) {
      nav.update(i * 0.7 - 12, 0, i * 0.5 - 9);
      nav.dir(0, 0, 0);
      nav.free(0, 0, 0);
      nav.lineClear(0, 0, 0, 10, 0, 10);
    }
    const t3 = process.hrtime.bigint();
    assert.ok(Number(t3 - t2) / 1e6 < 50, `60 updates ${Number(t3 - t2) / 1e6}ms`);

    // 中央の開けた地面は通行可能・直線が見通せる
    assert.equal(nav.free(0, 0, 6), true);
    assert.equal(nav.lineClear(0, 0.6, 6, 0, 0.6, -12), true);
    assert.equal(nav.reachable(0, 0, 6), false, 'FlatNav 互換で常に false');

    // 廃墟の壁は通れない（free が false）
    const ruin = buildAllRuins()[0];
    const wallX = ruin.x - ruin.w / 2 + 0.2;
    assert.equal(nav.free(wallX, 0, ruin.z), false, 'solid wall is not free');

    // openCells はプレイヤー周囲の生きたセルを返す
    nav.update(0, 0, 6);
    const cells = nav.openCells(map.half - 3);
    assert.ok(cells.length > 100, `openCells ${cells.length}`);
    for (const [x, z] of cells.slice(0, 50)) {
      const d = Math.hypot(x, z - 6);
      assert.ok(d <= OPEN_NAV.windowHalf * Math.SQRT2 + 4, `cell ${x},${z} out of the window`);
      assert.equal(nav.free(x, 0, z), true);
    }

    // 座標が窓の外でも落ちない（遠方は空間ハッシュ判定だけ）
    for (const [x, z] of [[300, 300], [-999, 999], [1e4, -1e4]]) {
      assert.equal(typeof nav.free(x, 0, z), 'boolean');
      assert.equal(typeof nav.lineClear(0, 0, 0, x, 0, z), 'boolean');
      const d = nav.dir(x, 0, z);
      if (d) assert.ok(Math.abs(Math.hypot(d.x, d.z) - 1) < 1e-6, 'dir is a unit vector or null');
    }
  }
});

test('the local window is the same size for a 640 m and a 2000 m map, and never grows', () => {
  const map = build();
  const boxes = map.boxes.filter((b) => b.collide && !b.barrier);
  const a = createOpenWorldNav(boxes, 320);
  const b = createOpenWorldNav(boxes, 1000);
  assert.equal(a.size, b.size);
  const ma = process.memoryUsage().heapUsed;
  for (let i = 0; i < 40; i++) { b.update(i * 23, 0, i * -17); b.dir(0, 0, 0); }
  assert.ok(process.memoryUsage().heapUsed - ma < 32 * 1024 * 1024, 'windows must not grow with distance travelled');
});

// ── 3) 640m の外周地形を通る ────────────────────────
test('FRONTIER is a 1200 m world with the five-biome landmarks', () => {
  assert.equal(FRONTIER.half, 600);
  assert.equal(FRONTIER.half * 2, 1200);
  const map = build();
  assert.equal(map.half, 600);
  assert.equal(map.coreRadius, TOWN_RADIUS);
  assert.ok(map.boxes.length <= 1400, `boxes ${map.boxes.length}`);
  assert.ok(map.boxes.filter((b) => b.collide).length <= 500);

  // 外周ランドマークは対応バイオームの内側に立つ
  const expected = {
    wasteland_camp: 'wasteland',
    pylon_west: 'wasteland',
    pylon_north: 'wasteland',
    forest_hut: 'forest',
    lake_bridge: 'wetlands',
    gas_station: 'highway',
    outer_warehouse: 'highway',
  };
  for (const [id, biome] of Object.entries(expected)) {
    const m = FRONTIER.landmarks.find((l) => l.id === id);
    assert.ok(m, id);
    assert.equal(biomeAt(m.x, m.z).id, biome, id);
    assert.ok(Math.abs(m.x) + m.radius <= map.half - 2, id);
    assert.ok(Math.abs(m.z) + m.radius <= map.half - 2, id);
  }
  // 外周スポットもバイオームと一致
  const outer = outerSupplySites(map);
  assert.equal(outer.length, 4);
  assert.deepEqual(outer.map((s) => s.biome).sort(), OUTER_BIOME_IDS.slice().sort());
  for (const s of outer) assert.equal(biomeAt(s.x, s.z).id, s.biome, s.id);
});

test('the new outer hills can be climbed to their summit with real host physics', () => {
  const map = build();
  const col = map.boxes.filter((b) => b.collide);
  col.groundAt = map.terrain.heightAt;
  col.terrainCollide = map.terrain.collide;
  const rPlayer = 0.4;
  const outerHills = map.hills.filter((h) => h.biome);
  assert.equal(outerHills.length, 3);
  for (const hill of outerHills) {
    let x = hill.x - hill.rBase - 1.5, z = hill.z, y = map.terrain.heightAt(x, z);
    for (let i = 0; i < 240; i++) {
      const c = collideCircle(x + 0.18, z, rPlayer, y, col, 0.3);
      x = c.x; z = c.z;
      y = groundHeight(x, z, rPlayer, y, col, 0.3);
      if (x >= hill.x - 4.5) break;
    }
    assert.ok(y >= hill.height - 0.26, `${hill.id} reached ${y.toFixed(2)} < ${(hill.height - 0.26).toFixed(2)}`);
    assert.equal(biomeAt(hill.x, hill.z).id, hill.biome, `${hill.id} biome`);
  }
});

test('the 115 m core (houses, four ruins, pond, two hills) is intact', () => {
  const map = build();
  const houses = createHousesState(map, lcg(42)).items;
  assert.equal(houses.length, 5);
  for (const h of houses) assert.ok(Math.hypot(h.x, h.z) < TOWN_RADIUS, h.id);

  assert.equal(map.ruins.length, 4);
  assert.deepEqual(map.ruins.map((r) => r.kind).sort(), ['apartment', 'office', 'store', 'warehouse']);
  for (const r of map.ruins) assert.ok(Math.hypot(r.x, r.z) < TOWN_RADIUS, r.id);

  // 中央の2丘は town のまま（給水塔・無線塔が頂上）
  for (const h of FRONTIER.hills.slice(0, 2)) assert.equal(biomeAt(h.x, h.z).id, 'town', h.id);
  assert.equal(biomeAt(FRONTIER.pond.x, FRONTIER.pond.z).id, 'town');

  // 供給所は従来どおり4つ（home＋3）
  const list = sites(map);
  assert.equal(list.length, 4);
  for (const s of list) assert.ok(Math.abs(s.x) <= map.half && Math.abs(s.z) <= map.half, s.id);
});

test('the outer landmarks sit far enough from the core to read as a new area', () => {
  for (const m of FRONTIER.landmarks) {
    if (['overpass', 'watertower', 'radio'].includes(m.id)) continue;
    assert.ok(dist(m, { x: 0, z: 0 }) > TOWN_RADIUS, `${m.id} should sit outside the town core`);
  }
});

// ── 4) ゾーン抽選がバイオームに追従 ─────────────────
test('zone profiles follow the biomes and keep the start zone safe', async () => {
  const { zoneProfile, zoneCenter } = await import('../js/zone_spawn.mjs');
  assert.deepEqual({ ...zoneProfile(0, 0) }, { kind: 'safe', humanChance: 0, minCount: 0, maxCount: 0 });
  for (const [zx, zz] of [[3, -3], [-4, -4], [4, 0], [0, 4], [-4, 2]]) {
    const c = zoneCenter(zx, zz);
    const p = zoneProfile(zx, zz);
    assert.equal(p.kind, biomeAt(c.x, c.z).id, `${zx},${zz}`);
    assert.equal(p.humanChance, biomeAt(c.x, c.z).humanChance);
  }
});

// ── 5) 拡大余地（600m → 1200m → 2000m へ half だけで広がる）────────
test('half alone scales the world: 600 m and 2000 m both build cleanly', () => {
  const base = build();
  const baseOuter = base.boxes.length;

  for (const half of [600, 1000]) {
    const map = buildFrontierMapAt(mapBuilder, half);
    assert.equal(map.half, half);
    // 中央の核は 115m のまま（家・廃墟・池・2丘・給水塔・無線塔）
    assert.deepEqual(map.ruins.map((r) => r.id).sort(), base.ruins.map((r) => r.id).sort());
    for (const r of map.ruins) assert.ok(Math.hypot(r.x, r.z) < TOWN_RADIUS, `${half}:${r.id}`);

    // 外周ランドマークは half に比例して外へ出る（核の外・境界の内）
    const scale = half / 320;
    for (const m of map.landmarks) {
      assert.ok(Math.abs(m.x) + m.radius <= map.half - 2, `${half}:${m.id} x`);
      assert.ok(Math.abs(m.z) + m.radius <= map.half - 2, `${half}:${m.id} z`);
    }
    const camp = map.landmarks.find((l) => l.id === 'wasteland_camp');
    assert.ok(Math.abs(camp.x - -196 * scale) < 1e-6, `${half} wasteland_camp x`);
    assert.equal(biomeAt(camp.x, camp.z).id, 'wasteland', `${half} camp biome`);

    // 外周の丘も half に比例し、すべて登れる高さを持つ
    assert.equal(map.hills.length, base.hills.length);
    for (const h of map.hills) assert.ok(h.rBase > 0 && h.height > 0 && h.steps > 0, h.id);

    // 箱数は half にほぼ依らず一定（2km でもモバイル予算内）
    assert.ok(map.boxes.length <= 1400, `${half} boxes ${map.boxes.length}`);
    assert.ok(Math.abs(map.boxes.length - baseOuter) < 120, `${half} boxes ${map.boxes.length} vs ${baseOuter}`);

    // ナビは同じ窓サイズで初期化できる
    const nav = createOpenWorldNav(map.boxes.filter((b) => b.collide && !b.barrier), half);
    nav.update(map.playerStart.x, 0, map.playerStart.z);
    assert.equal(nav.size, Math.round((OPEN_NAV.windowHalf * 2) / OPEN_NAV.cell));
    assert.equal(nav.free(map.playerStart.x, 0, map.playerStart.z), true);
  }
  assert.equal(outerScale(320), 1);
  assert.equal(outerScale(1000), 1000 / 320);
  // 既定は 1200m（half=600）。320m へも縮小ビルド可能
  assert.equal(build().half, 600);
  assert.equal(buildFrontierMapAt(mapBuilder, 320).half, 320);
});
