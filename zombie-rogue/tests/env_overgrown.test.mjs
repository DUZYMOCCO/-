import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/env_overgrown.mjs';

const FULL_MAP = {
  half: 40,
  playerStart: { x: 0, z: 0 },
  boxes: [
    { minX: 10, maxX: 20, minZ: -8, maxZ: -2, minY: 0, maxY: 9, mat: 'brick', collide: true },
    { minX: -18, maxX: -10, minZ: 6, maxZ: 14, minY: 0, maxY: 6, mat: 'brick', collide: true },
    { minX: 24, maxX: 28, minZ: 20, maxZ: 26, minY: 0, maxY: 0.4, mat: 'curb', collide: true },
    { minX: -30, maxX: -24, minZ: -30, maxZ: -24, minY: 0, maxY: 12, mat: 'concrete', collide: true },
  ],
  lamps: [{ x: 5.5, z: -6, h: 5 }],
};

const MINIMAL_MAP = { half: 18, playerStart: { x: 0, z: 0 }, boxes: [] };

const PALETTE_COLORS = new Set(Object.values(api.ENV_PALETTE).flatMap((list) => list));
const SHAPES = new Set(['box', 'leaf', 'peak', 'tank']);

const partsOf = (result, layer) => result.parts.filter((p) => p.layer === layer);

function assertFiniteTree(value, path = 'root') {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} is not finite: ${value}`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => assertFiniteTree(v, `${path}[${i}]`));
  } else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) assertFiniteTree(v, `${path}.${key}`);
  }
}

test('the same seed and map produce an identical city', () => {
  const a = api.generateOvergrownCity(FULL_MAP, 1234);
  const b = api.generateOvergrownCity(FULL_MAP, 1234);
  assert.deepStrictEqual(a, b);

  const c = api.generateOvergrownCity(FULL_MAP, 1235);
  assert.notDeepStrictEqual(a.parts, c.parts, 'シードが違えば街も変わる');
  assert.notDeepStrictEqual(a.spores, c.spores);

  // 既定シードでも決定的
  assert.deepStrictEqual(api.generateOvergrownCity(MINIMAL_MAP), api.generateOvergrownCity(MINIMAL_MAP));
});

test('mobile draw budget is respected', () => {
  for (const map of [FULL_MAP, MINIMAL_MAP, {}]) {
    for (const seed of [1, 7, 0x5e71a9, 424242]) {
      const { parts, spores, stats } = api.generateOvergrownCity(map, seed);
      assert.ok(parts.length <= api.ENV_BUDGET.maxTotalParts, `parts ${parts.length}`);
      assert.ok(spores.length <= api.ENV_BUDGET.maxSpores, `spores ${spores.length}`);
      assert.ok(spores.length >= 80, '胞子は80個以上');
      assert.equal(stats.totalParts, parts.length);
      assert.equal(stats.sporeCount, spores.length);
    }
  }
});

test('all seven overgrowth layers appear, even on empty and minimal maps', () => {
  for (const map of [FULL_MAP, {}, MINIMAL_MAP]) {
    const result = api.generateOvergrownCity(map, 99);
    for (const layer of ['moss', 'flowers', 'vines', 'rooftopTrees', 'cars', 'relics', 'puddles']) {
      assert.ok(result.stats.byLayer[layer] > 0, `${layer} missing on ${JSON.stringify(map).slice(0, 20)}`);
      assert.ok(partsOf(result, layer).length > 0);
    }
    const sum = Object.values(result.stats.byLayer).reduce((a, b) => a + b, 0);
    assert.equal(sum, result.stats.totalParts, 'レイヤー集計と総数が一致');
  }

  // 空 map でもクラッシュせず、外縁ツタで植生層を出す
  const empty = api.generateOvergrownCity({}, 5);
  const vines = partsOf(empty, 'vines');
  assert.ok(vines.every((p) => Math.abs(p.x) > 10), '建物が無ければ外縁に垂れる');
});

test('every colour comes from the official palette', () => {
  const result = api.generateOvergrownCity(FULL_MAP, 2026);
  for (const part of result.parts) {
    assert.ok(PALETTE_COLORS.has(part.color), `part colour 0x${part.color.toString(16)} (${part.layer})`);
  }
  const sporeColors = new Set(api.ENV_PALETTE.spore);
  for (const spore of result.spores) assert.ok(sporeColors.has(spore.color));
  assert.equal(api.isPaletteColor(0x78a65a), true);
  assert.equal(api.isPaletteColor(0x123456), false);
});

test('cars and relics keep clear of the spawn point and of existing collision boxes', () => {
  for (const seed of [3, 17, 512]) {
    const result = api.generateOvergrownCity(FULL_MAP, seed);
    const start = FULL_MAP.playerStart;

    for (const layer of ['cars', 'relics']) {
      for (const part of partsOf(result, layer)) {
        const d = Math.hypot(part.x - start.x, part.z - start.z);
        assert.ok(d >= api.ENV_BUDGET.safeStartRadius, `${layer} part ${d.toFixed(2)}m from spawn`);
        assert.equal(api.overlapsBox(part.x, part.z, 0.02, FULL_MAP.boxes), false,
          `${layer} part intersects a building at ${part.x.toFixed(1)},${part.z.toFixed(1)}`);
      }
    }
  }
});

test('cars are six to nine parts each and spawn 6-10 times', () => {
  const result = api.generateOvergrownCity(FULL_MAP, 77);
  const cars = partsOf(result, 'cars');
  const carsPlaced = cars.filter((p) => p.shape === 'leaf' && p.h === 0.16).length; // 苔1個 = 1台
  assert.ok(carsPlaced >= 6 && carsPlaced <= 10, `cars ${carsPlaced}`);
  assert.equal(cars.length, carsPlaced * 8, '1台あたり8パーツ');
});

test('numeric safety: finite values everywhere, positive sizes, allowed shapes', () => {
  for (const map of [FULL_MAP, MINIMAL_MAP, {}]) {
    const result = api.generateOvergrownCity(map, 8);
    assertFiniteTree(result.stats, 'stats');

    for (const part of result.parts) {
      assertFiniteTree(part, `part.${part.layer}`);
      assert.ok(SHAPES.has(part.shape), `shape ${part.shape}`);
      assert.ok(part.w > 0 && part.h > 0 && part.d > 0, `size ${part.w}/${part.h}/${part.d}`);
      assert.ok(api.ENV_LAYERS.includes(part.layer));
      assert.ok(part.y >= 0, `y ${part.y}`);
    }
    for (const spore of result.spores) {
      assertFiniteTree(spore, 'spore');
      assert.ok(spore.y >= 0.6 && spore.y <= 6.5, `spore y ${spore.y}`);
      assert.ok(spore.speed >= 0.25 && spore.speed <= 0.7);
      assert.ok(spore.ampY >= 0.2 && spore.ampY <= 0.6);
      assert.ok(spore.phase >= 0 && spore.phase <= Math.PI * 2);
    }
  }
});

test('moss stays low so it never blocks the view or the feet', () => {
  const result = api.generateOvergrownCity(FULL_MAP, 4);
  const clusters = partsOf(result, 'moss').filter((p) => p.shape === 'box');
  assert.ok(clusters.length >= 40 && clusters.length <= 76, `clusters ${clusters.length}`);
  for (const patch of clusters) {
    assert.ok(patch.y >= 0.02 && patch.y <= 0.08);
    assert.ok(patch.h <= 0.06);
  }
  for (const part of partsOf(result, 'moss')) assert.ok(part.y <= 0.26, `moss y ${part.y}`);

  const flowers = partsOf(result, 'flowers');
  assert.ok(flowers.length > 0);
  for (const flower of flowers) {
    assert.ok(flower.y >= 0.14 && flower.y <= 0.26);
    assert.ok(flower.w >= 0.1 && flower.w <= 0.18);
  }
});

test('vines hang down the walls of tall buildings', () => {
  const result = api.generateOvergrownCity(FULL_MAP, 12);
  const vines = partsOf(result, 'vines');
  assert.ok(vines.length >= 3);

  const tall = FULL_MAP.boxes.filter((b) => b.maxY >= 2.2);
  const tallest = Math.max(...tall.map((b) => b.maxY));
  for (const leaf of vines) {
    const onWall = tall.some((b) => leaf.x >= b.minX - 0.2 && leaf.x <= b.maxX + 0.2
      && leaf.z >= b.minZ - 0.2 && leaf.z <= b.maxZ + 0.2);
    assert.ok(onWall, `vine at ${leaf.x.toFixed(1)},${leaf.z.toFixed(1)} is not on a wall`);
    assert.ok(leaf.y <= tallest && leaf.y >= 0.35, `vine y ${leaf.y}`);
  }
});

test('spores drift smoothly and safely through any time value', () => {
  const { spores } = api.generateOvergrownCity(FULL_MAP, 21);
  const at0 = api.stepSpores(spores, 0);
  const at001 = api.stepSpores(spores, 0.01);
  const at2 = api.stepSpores(spores, 2);

  assert.equal(at0.length, spores.length);
  assertFiniteTree(at0, 'at0');
  assertFiniteTree(at2, 'at2');

  // 連続性（0.01秒で大きく飛ばない）
  for (let i = 0; i < spores.length; i++) {
    assert.ok(Math.abs(at001[i].y - at0[i].y) < 0.05, 'y は滑らか');
    assert.ok(Math.abs(at001[i].x - at0[i].x) < 0.05);
  }

  // 2秒で上下している胞子がいる
  const moved = spores.filter((_, i) => Math.abs(at2[i].y - at0[i].y) > 0.05);
  assert.ok(moved.length > spores.length * 0.5, `moved ${moved.length}`);

  // 極端な時刻でも有限
  for (const time of [Number.NaN, Number.POSITIVE_INFINITY, -1e6, 1e9]) {
    assertFiniteTree(api.stepSpores(spores, time), `t=${time}`);
  }
  assert.deepEqual(api.stepSpores([], 3), []);
});

test('overlapsBox handles circles, boxes and zero radius points', () => {
  const boxes = [
    { minX: 0, maxX: 4, minZ: 0, maxZ: 4, collide: true },
    { minX: 10, maxX: 14, minZ: 0, maxZ: 4, collide: false },
  ];
  assert.equal(api.overlapsBox(2, 2, 0, boxes), true, '箱の中の点');
  assert.equal(api.overlapsBox(5.5, 2, 2, boxes), true, '円が当たる');
  assert.equal(api.overlapsBox(8, 2, 2, boxes), false, 'collide:false は無視');
  assert.equal(api.overlapsBox(0, 0, 0, boxes), true, '角の点');
  assert.equal(api.overlapsBox(-1, -1, 0.5, boxes), false);
  assert.equal(api.overlapsBox(Number.NaN, 1, 1, boxes), false, 'NaN安全');
});

test('map entrance is deduplicated into a clean primitive list', () => {
  const result = api.generateOvergrownCity(FULL_MAP, 33);
  const keys = ['shape', 'x', 'y', 'z', 'w', 'h', 'd', 'color', 'rx', 'ry', 'rz', 'layer'];
  for (const part of result.parts) {
    assert.deepEqual(Object.keys(part).sort(), [...keys].sort());
  }
  assert.ok(result.parts.length > 200, '十分な緑量');
});
