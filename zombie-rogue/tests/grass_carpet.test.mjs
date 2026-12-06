import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../zombie-tps/vendor/three.module.min.js';
import {
  sampleGrassRing,
  createGrassCarpet,
  makeGrassTuftGeometry,
  GRASS_BIOME_SPECS,
  GRASS_DEFAULT_RADIUS,
  GRASS_DEFAULT_CELL_SIZE,
  GRASS_DEFAULT_MAX_INSTANCES,
} from '../js/grass_carpet.mjs';
import { createFrontierTerrain, WATER_Y } from '../js/terrain.mjs';

const flatTerrain = (overrides = {}) => ({
  heightAt: () => 0.5,
  normalAt: () => ({ slope: 0.1 }),
  roadDistance: () => 1e9,
  pads: [],
  ...overrides,
});

const biomeOverride = (id) => () => ({ id });

function assertFiniteGrass(result, context) {
  assert.ok(result.count > 0, `${context}: grass generated (count=${result.count})`);
  assert.equal(result.xs.length, result.count, `${context}: xs length`);
  assert.equal(result.ys.length, result.count, `${context}: ys length`);
  assert.equal(result.zs.length, result.count, `${context}: zs length`);
  assert.equal(result.yaws.length, result.count, `${context}: yaws length`);
  assert.equal(result.scaleX.length, result.count, `${context}: scaleX length`);
  assert.equal(result.scaleY.length, result.count, `${context}: scaleY length`);
  assert.equal(result.colors.length, result.count * 3, `${context}: colors length`);
  assert.equal(result.items.length, result.count, `${context}: items length`);
  for (let i = 0; i < result.count; i++) {
    assert.ok(Number.isFinite(result.xs[i]), `${context}: xs[${i}] finite`);
    assert.ok(Number.isFinite(result.ys[i]), `${context}: ys[${i}] finite`);
    assert.ok(Number.isFinite(result.zs[i]), `${context}: zs[${i}] finite`);
    assert.ok(Number.isFinite(result.yaws[i]), `${context}: yaws[${i}] finite`);
    assert.ok(result.scaleY[i] > 0, `${context}: scaleY[${i}] positive`);
    for (let c = 0; c < 3; c++) {
      const v = result.colors[i * 3 + c];
      assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `${context}: colors[${i}][${c}] in 0..1 (got ${v})`);
    }
    const item = result.items[i];
    assert.equal(item.x, result.xs[i], `${context}: items[${i}].x matches xs`);
    assert.equal(item.scaleY, result.scaleY[i], `${context}: items[${i}].scaleY matches`);
    assert.ok(
      Number.isInteger(item.color) && item.color >= 0 && item.color <= 0xffffff,
      `${context}: items[${i}].color is 24-bit hex`,
    );
  }
}

test('five biomes: density / height / palette follow the spec, town maps to core', () => {
  // 仕様値そのものを固定する（スペック表が勝手にズレたら落とす）。
  const expected = {
    core: { density: 0.65, heightMin: 0.26, heightMax: 0.58 },
    forest: { density: 0.92, heightMin: 0.38, heightMax: 0.78 },
    wetlands: { density: 0.88, heightMin: 0.45, heightMax: 0.88 },
    wasteland: { density: 0.72, heightMin: 0.28, heightMax: 0.62 },
    highway: { density: 0.68, heightMin: 0.3, heightMax: 0.68 },
  };
  for (const [id, spec] of Object.entries(expected)) {
    const actual = GRASS_BIOME_SPECS[id];
    assert.ok(actual, `${id} spec exists`);
    assert.equal(actual.density, spec.density, `${id} density`);
    assert.equal(actual.heightMin, spec.heightMin, `${id} heightMin`);
    assert.equal(actual.heightMax, spec.heightMax, `${id} heightMax`);
    assert.ok(actual.palette.length >= 3, `${id} palette`);
  }
  assert.equal(GRASS_BIOME_SPECS.town, GRASS_BIOME_SPECS.core, 'town is an alias of core');
  assert.equal(GRASS_DEFAULT_RADIUS, 44);
  assert.equal(GRASS_DEFAULT_CELL_SIZE, 1.65);
  assert.equal(GRASS_DEFAULT_MAX_INSTANCES, 2600);

  const counts = {};
  for (const id of ['core', 'forest', 'wetlands', 'wasteland', 'highway']) {
    // core は world_biomes の実 id 'town' を渡して正規化も検証する。
    const result = sampleGrassRing({
      centerX: 0,
      centerZ: 0,
      radius: 24,
      cellSize: 1.65,
      terrain: flatTerrain(),
      biomeAt: biomeOverride(id === 'core' ? 'town' : id),
    });
    assertFiniteGrass(result, id);
    assert.ok(result.count >= 300, `${id}: dense carpet within r=24 (got ${result.count})`);
    const spec = expected[id];
    for (const item of result.items) {
      assert.equal(item.biome, id, `${id}: all items tagged ${id}`);
      assert.ok(
        item.scaleY >= spec.heightMin - 1e-9 && item.scaleY <= spec.heightMax + 1e-9,
        `${id}: height ${item.scaleY} within ${spec.heightMin}..${spec.heightMax}`,
      );
      assert.ok(Math.hypot(item.x, item.z) <= 24 + 1e-6, `${id}: inside ring radius`);
    }
    counts[id] = result.count;
  }

  // 同じセル集合・同じハッシュ列なので、密度順は株数順として厳密に成り立つ。
  assert.ok(counts.forest > counts.wetlands, `forest denser than wetlands (${counts.forest} > ${counts.wetlands})`);
  assert.ok(counts.wetlands > counts.wasteland, `wetlands denser than wasteland (${counts.wetlands} > ${counts.wasteland})`);
  assert.ok(counts.wasteland > counts.highway, `wasteland denser than highway (${counts.wasteland} > ${counts.highway})`);
  assert.ok(counts.highway > counts.core, `highway denser than core (${counts.highway} > ${counts.core})`);
});

test('streaming stability: same world cell keeps identical position, height, color and yaw', () => {
  const opts = (centerX, centerZ) => ({
    centerX,
    centerZ,
    radius: 30,
    cellSize: 1.65,
    terrain: flatTerrain(),
    biomeAt: biomeOverride('forest'),
  });
  const a = sampleGrassRing(opts(0, 0));
  const b = sampleGrassRing(opts(9, 4));
  const a2 = sampleGrassRing(opts(0, 0));

  // 同一中心では完全一致。
  assert.deepEqual(Array.from(a2.xs), Array.from(a.xs), 'same centre: xs reproducible');
  assert.deepEqual(Array.from(a2.colors), Array.from(a.colors), 'same centre: colors reproducible');
  assert.deepEqual(a2.items, a.items, 'same centre: items reproducible');

  const keyOf = (item) => `${item.x.toFixed(3)},${item.z.toFixed(3)}`;
  const byKeyB = new Map(b.items.map((item) => [keyOf(item), item]));
  let overlap = 0;
  for (const item of a.items) {
    const other = byKeyB.get(keyOf(item));
    if (!other) continue;
    overlap++;
    assert.equal(other.y, item.y, `stable y at ${keyOf(item)}`);
    assert.equal(other.yaw, item.yaw, `stable yaw at ${keyOf(item)}`);
    assert.equal(other.scaleX, item.scaleX, `stable scaleX at ${keyOf(item)}`);
    assert.equal(other.scaleY, item.scaleY, `stable scaleY at ${keyOf(item)}`);
    assert.equal(other.scaleZ, item.scaleZ, `stable scaleZ at ${keyOf(item)}`);
    assert.equal(other.color, item.color, `stable color at ${keyOf(item)}`);
    assert.equal(other.r, item.r, `stable r at ${keyOf(item)}`);
    assert.equal(other.g, item.g, `stable g at ${keyOf(item)}`);
    assert.equal(other.b, item.b, `stable b at ${keyOf(item)}`);
    assert.equal(other.biome, item.biome, `stable biome at ${keyOf(item)}`);
  }
  assert.ok(overlap >= 100, `overlap region actually compared (${overlap} shared tufts)`);
});

test('exclusions: underwater, steep cliff, building pads, pond/lake ellipses, waterway', () => {
  // 水面下: WATER_Y + 0.08 未満は全滅、その直上は生える。
  const submerged = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 16,
    terrain: flatTerrain({ heightAt: () => WATER_Y + 0.02 }),
  });
  assert.equal(submerged.count, 0, 'underwater tufts excluded');
  const justDry = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 16,
    terrain: flatTerrain({ heightAt: () => WATER_Y + 0.09 }),
  });
  assert.ok(justDry.count > 0, 'just above the water margin grows');

  // 地形高さが混在する場合は、採用株すべてが閾値以上。
  const mixedDry = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 20,
    terrain: flatTerrain({ heightAt: (x) => (x < 0 ? -1 : 0.5) }),
  });
  for (const item of mixedDry.items) {
    assert.ok(item.y >= WATER_Y + 0.08, `dry item y ${item.y}`);
  }

  // 急崖: slope > 0.72 は全滅。
  const cliff = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 16,
    terrain: flatTerrain({ normalAt: () => ({ slope: 0.9 }) }),
  });
  assert.equal(cliff.count, 0, 'steep cliff tufts excluded');
  const gentle = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 16,
    terrain: flatTerrain({ normalAt: () => ({ slope: 0.5 }) }),
  });
  assert.ok(gentle.count > 0, 'gentle slope grows');

  // 造成パッド: 正規化済み形式（circle / rect）と生形式（w, d）の両方で
  // フットプリント内は除外され、外側には生える。
  const padded = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 30,
    terrain: flatTerrain({
      pads: [
        { shape: 'circle', x: 0, z: 0, r: 6, fade: 4.5, minX: -10.5, maxX: 10.5, minZ: -10.5, maxZ: 10.5 },
        { shape: 'rect', x: 20, z: 0, hw: 5, hd: 4, fade: 4.5, minX: 10.5, maxX: 29.5, minZ: -8.5, maxZ: 8.5 },
        { shape: 'rect', x: -25, z: 0, w: 10, d: 8 },
      ],
    }),
  });
  assert.ok(padded.count > 100, `grass grows outside pads (${padded.count})`);
  for (const item of padded.items) {
    assert.ok(Math.hypot(item.x, item.z) >= 6, `outside circle pad at (${item.x}, ${item.z})`);
    assert.ok(!(Math.abs(item.x - 20) < 5 && Math.abs(item.z) < 4), `outside rect pad at (${item.x}, ${item.z})`);
    assert.ok(!(Math.abs(item.x + 25) < 5 && Math.abs(item.z) < 4), `outside raw rect pad at (${item.x}, ${item.z})`);
  }

  // 池・湖の楕円内は除外（margin 拡張込みで厳しめ）。
  const pond = { x: 0, z: 0, rx: 10, rz: 8 };
  const lakes = [{ x: 30, z: 0, rx: 8, rz: 8 }];
  const wet = sampleGrassRing({
    centerX: 6, centerZ: 0, radius: 34,
    terrain: flatTerrain(), pond, lakes,
  });
  assert.ok(wet.count > 50, `grass grows outside basins (${wet.count})`);
  for (const item of wet.items) {
    for (const basin of [pond, ...lakes]) {
      const u = ((item.x - basin.x) / basin.rx) ** 2 + ((item.z - basin.z) / basin.rz) ** 2;
      assert.ok(u >= 1, `outside basin ellipse (u=${u}) at (${item.x}, ${item.z})`);
    }
  }

  // waterwayTest は margin 0.9 で呼ばれ、true の側には生えない。
  const margins = [];
  const waterway = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 24,
    terrain: flatTerrain(),
    waterwayTest: (x, z, margin) => { margins.push(margin); return x > 10; },
  });
  assert.ok(waterway.count > 0, 'grass outside waterway');
  for (const item of waterway.items) assert.ok(item.x <= 10, `outside waterway at x=${item.x}`);
  assert.ok(margins.length > 0, 'waterwayTest was consulted');
  assert.ok(margins.every((m) => m === 0.9), 'waterway margin is 0.9');

  const flooded = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 16,
    terrain: flatTerrain(),
    waterwayTest: () => true,
  });
  assert.equal(flooded.count, 0, 'full waterway exclusion');
});

test('roads: centre stays bare, shoulders sprout sparse low crack weeds', () => {
  // 道路は x=0 を通る南北線として模す。
  const roadTerrain = flatTerrain({ roadDistance: (x) => Math.abs(x) });
  const result = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 24,
    terrain: roadTerrain,
    biomeAt: biomeOverride('forest'),
  });
  assertFiniteGrass(result, 'road');
  let cracks = 0;
  for (const item of result.items) {
    const rd = Math.abs(item.x);
    assert.ok(rd >= 3.8, `nothing on road centre (rd=${rd})`);
    assert.ok(rd >= 3.5, 'requirement: nothing with roadDistance < 3.5');
    if (rd < 5.0) {
      cracks++;
      assert.ok(item.roadCrack, `shoulder tuft is a crack weed (rd=${rd})`);
      assert.ok(item.scaleY < 0.55, `crack weed stays low (scaleY=${item.scaleY})`);
    } else {
      assert.equal(item.roadCrack, false, `ordinary tuft off-road (rd=${rd})`);
    }
  }
  assert.ok(cracks > 0, `crack weeds sprouted (${cracks})`);
  assert.ok(cracks < 30, `crack weeds stay sparse (${cracks})`);

  const onRoad = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 16,
    terrain: flatTerrain({ roadDistance: () => 0 }),
  });
  assert.equal(onRoad.count, 0, 'road centre is bare');

  const shoulderOnly = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 20,
    terrain: flatTerrain({ roadDistance: () => 4.9 }),
  });
  assert.ok(shoulderOnly.count > 0, 'shoulder-only terrain still sprouts crack weeds');
  assert.ok(shoulderOnly.items.every((i) => i.roadCrack), 'every shoulder tuft is flagged as crack weed');
});

test('real terrain: every biome grows grass with no water/cliff/basin violations', () => {
  const pond = { x: 38, z: 58, rx: 13, rz: 9.5 };
  const lakes = [{ x: 125, z: 195, rx: 38, rz: 28 }];
  const terrain = createFrontierTerrain({ half: 600, pond, lakes, highways: [] });
  const centres = [
    ['core', 40, 20],
    ['forest', 200, 0],
    ['wetlands', 200, 315],
    ['wasteland', 0, -200],
    ['highway', -200, 0],
  ];
  for (const [expected, cx, cz] of centres) {
    const result = sampleGrassRing({
      centerX: cx, centerZ: cz, radius: 24, cellSize: 1.65,
      half: 600, terrain, pond, lakes,
    });
    assert.ok(result.count > 100, `${expected} at (${cx}, ${cz}): count=${result.count}`);
    for (const item of result.items) {
      assert.equal(item.biome, expected, `${expected}: item biome matches biomeAt(${item.x}, ${item.z})`);
      assert.ok(item.y >= WATER_Y + 0.08, `${expected}: dry at (${item.x}, ${item.z})`);
      assert.ok(
        terrain.normalAt(item.x, item.z, 0.45).slope <= 0.72,
        `${expected}: not on a cliff at (${item.x}, ${item.z})`,
      );
      assert.ok(Math.hypot(item.x - cx, item.z - cz) <= 24 + 1e-6, `${expected}: inside ring`);
      for (const basin of [pond, ...lakes]) {
        const u = ((item.x - basin.x) / basin.rx) ** 2 + ((item.z - basin.z) / basin.rz) ** 2;
        assert.ok(u >= 1, `${expected}: outside basin at (${item.x}, ${item.z})`);
      }
    }
  }
});

test('reuse buffer, instance cap, and empty/null inputs are safe', () => {
  const cap = 2600;
  const out = {
    xs: new Float32Array(cap), ys: new Float32Array(cap), zs: new Float32Array(cap),
    yaws: new Float32Array(cap), scaleX: new Float32Array(cap),
    scaleY: new Float32Array(cap), scaleZ: new Float32Array(cap),
    colors: new Float32Array(cap * 3),
  };
  const baseOpts = {
    centerX: 0, centerZ: 0, radius: 24, terrain: flatTerrain(), biomeAt: biomeOverride('forest'),
  };
  const reused = sampleGrassRing({ ...baseOpts, out });
  const plain = sampleGrassRing(baseOpts);
  assert.equal(reused.count, plain.count, 'reuse buffer yields same count');
  assert.equal(reused.xs.buffer, out.xs.buffer, 'reuse buffer writes into the supplied arrays');
  assert.deepEqual(Array.from(reused.xs), Array.from(plain.xs), 'reuse buffer positions match');
  assert.deepEqual(Array.from(reused.colors), Array.from(plain.colors), 'reuse buffer colors match');
  assert.deepEqual(reused.items, plain.items, 'reuse buffer items match');

  // 同じバッファを別中心で再利用しても、重なるセルの値は壊れない。
  const beforeMove = reused.items.map((i) => ({ ...i }));
  const moved = sampleGrassRing({ ...baseOpts, centerX: 7, centerZ: 3, out });
  const keyOf = (i) => `${i.x.toFixed(3)},${i.z.toFixed(3)}`;
  const movedByKey = new Map(moved.items.map((i) => [keyOf(i), i]));
  let shared = 0;
  for (const item of beforeMove) {
    const other = movedByKey.get(keyOf(item));
    if (!other) continue;
    shared++;
    assert.equal(other.scaleY, item.scaleY, 'reused buffer keeps stable heights');
    assert.equal(other.color, item.color, 'reused buffer keeps stable colors');
  }
  assert.ok(shared >= 50, `reused-buffer overlap compared (${shared})`);

  // 不完全な out は無視され、通常確保に倒れる（部分書き込みで壊れない）。
  const partial = sampleGrassRing({ ...baseOpts, out: { xs: new Float32Array(10) } });
  assert.equal(partial.count, plain.count, 'incomplete out falls back to normal allocation');
  assert.deepEqual(Array.from(partial.xs), Array.from(plain.xs), 'incomplete out still produces correct data');

  const capped = sampleGrassRing({
    centerX: 0, centerZ: 0, radius: 30, maxInstances: 10, terrain: flatTerrain(),
  });
  assert.equal(capped.count, 10, 'maxInstances caps the count');
  assertFiniteGrass(capped, 'capped');

  // バッファ容量を超える場合の等間隔間引きでも、通常確保と同一結果になる。
  const smallCap = 50;
  const smallOut = {
    xs: new Float32Array(smallCap), ys: new Float32Array(smallCap), zs: new Float32Array(smallCap),
    yaws: new Float32Array(smallCap), scaleX: new Float32Array(smallCap),
    scaleY: new Float32Array(smallCap), scaleZ: new Float32Array(smallCap),
    colors: new Float32Array(smallCap * 3),
  };
  const thinnedPlain = sampleGrassRing({ ...baseOpts, maxInstances: smallCap });
  const thinnedReused = sampleGrassRing({ ...baseOpts, maxInstances: smallCap, out: smallOut });
  assert.equal(thinnedReused.count, smallCap, 'overflow thinning honours the buffer capacity');
  assert.deepEqual(Array.from(thinnedReused.xs), Array.from(thinnedPlain.xs), 'thinned reuse matches plain thinning');
  assert.deepEqual(thinnedReused.items, thinnedPlain.items, 'thinned reuse items match plain thinning');

  assert.equal(sampleGrassRing({ radius: 0, terrain: flatTerrain() }).count, 0, 'radius 0 is empty');
  assert.equal(sampleGrassRing({ radius: 20, maxInstances: 0, terrain: flatTerrain() }).count, 0, 'max 0 is empty');
  const empty = sampleGrassRing({ radius: 0, terrain: flatTerrain() });
  assert.equal(empty.xs.length, 0, 'empty xs');
  assert.equal(empty.colors.length, 0, 'empty colors');

  // terrain 無しでも安全（地面 y=0 のフォールバックで生える）。
  assert.ok(sampleGrassRing().count > 0, 'no-arg call still samples');
  assert.ok(sampleGrassRing(null).count > 0, 'null opts still samples');
  assert.ok(
    sampleGrassRing({ centerX: NaN, centerZ: NaN, radius: 10 }).count > 0,
    'NaN centre falls back to origin',
  );
});

test('createGrassCarpet builds exactly one InstancedMesh with fog, wind hook and vertex AO', () => {
  const scene = new T.Scene();
  const carpet = createGrassCarpet(T, scene, {
    terrain: flatTerrain(), radius: 20, maxInstances: 800,
  });
  try {
    assert.equal(carpet.root.parent, scene, 'root added to parent');
    const instanced = [];
    carpet.root.traverse((o) => { if (o.isInstancedMesh) instanced.push(o); });
    assert.equal(instanced.length, 1, 'exactly one draw call (InstancedMesh)');
    assert.equal(carpet.meshes.length, 1, 'meshes reports the single mesh');
    assert.equal(carpet.meshes[0], instanced[0], 'meshes[0] is the tuft mesh');
    assert.ok(carpet.mesh.count > 100, `tufts baked (count=${carpet.mesh.count})`);
    assert.ok(carpet.mesh.count <= 800, 'within maxInstances capacity');
    assert.equal(carpet.count, carpet.mesh.count, 'api.count tracks mesh count');
    assert.equal(carpet.counts.total, carpet.mesh.count, 'counts.total tracks mesh count');

    const material = carpet.mesh.material;
    assert.equal(material.roughness, 0.9, 'roughness 0.9');
    assert.equal(material.metalness, 0, 'metalness 0');
    assert.equal(material.vertexColors, true, 'vertexColors on');
    assert.equal(material.side, T.DoubleSide, 'DoubleSide');
    const key = material.customProgramCacheKey();
    assert.ok(String(key).includes('zr-height-fog'), `applyHeightFog applied (key=${key})`);
    assert.ok(String(key).includes('grass-carpet'), `grass shader hook applied (key=${key})`);
    assert.ok(carpet.mesh.instanceColor, 'per-instance color buffer exists');

    // ジオメトリ: 6 ブレード × 7 頂点、根元 y=0 〜 穂先 y=1、頂点カラー AO。
    const geo = carpet.mesh.geometry;
    assert.equal(geo.attributes.position.count, 42, '6 blades x 7 vertices');
    assert.equal(geo.attributes.color.count, 42, 'vertex colors per vertex');
    const ys = [];
    for (let i = 0; i < geo.attributes.position.count; i++) ys.push(geo.attributes.position.getY(i));
    assert.equal(Math.min(...ys), 0, 'blades rooted at y=0');
    assert.ok(Math.max(...ys) > 0.99 && Math.max(...ys) <= 1.0 + 1e-9, `blade tips at unit height (max=${Math.max(...ys)})`);
    const baseShade = geo.attributes.color.getY(0);
    const tipShade = geo.attributes.color.getY(carpet.mesh.geometry.attributes.color.count - 1);
    assert.ok(baseShade < 0.5, `root vertices are darkened AO (shade=${baseShade})`);

    const tuft = makeGrassTuftGeometry(T);
    assert.equal(tuft.attributes.position.count, 42, 'standalone tuft geometry matches');
    tuft.dispose();

    // シェーダーフック: fog と草フックの両方が合成され、uniform 参照を共有する。
    const shader = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>\n#include <project_vertex>\n#include <fog_vertex>',
      fragmentShader: '#include <fog_fragment>',
    };
    material.onBeforeCompile(shader, null);
    for (const name of ['uTime', 'uPlayerPos', 'uRingCenter', 'uRingRadius']) {
      assert.ok(shader.vertexShader.includes(name), `vertex shader declares ${name}`);
      assert.equal(shader.uniforms[name], carpet.uniforms[name], `uniform ${name} is shared by reference`);
    }
    assert.ok(shader.vertexShader.includes('instPosW'), 'world-anchored wind displacement present');
    assert.ok(shader.vertexShader.includes('uRingRadius * 0.78'), 'outer fade band present');
    assert.ok(!shader.vertexShader.includes('#include <project_vertex>'), 'project_vertex replaced by grass block');
    assert.ok(shader.fragmentShader.includes('zrFogElevation'), 'height fog fragment hook retained');
  } finally {
    carpet.dispose();
  }
  assert.equal(carpet.root.parent, null, 'dispose detaches root');
  assert.equal(scene.children.length, 0, 'dispose leaves parent clean');
});

test('update() only rebuilds matrices after >= 2.0m travel; uniforms update every frame', () => {
  const scene = new T.Scene();
  const carpet = createGrassCarpet(T, scene, {
    terrain: flatTerrain(), radius: 20, maxInstances: 800,
  });
  try {
    assert.equal(carpet.stats.rebuilds, 1, 'initial build happens once');
    const matrixBefore = Float32Array.from(carpet.mesh.instanceMatrix.array);

    carpet.update(0.016, 1.0, { x: 1.0, y: 0.5, z: 0 });
    assert.equal(carpet.stats.rebuilds, 1, 'no rebuild at 1.0m travel');
    assert.equal(carpet.uniforms.uTime.value, 1.0, 'uTime updates every frame');
    assert.deepEqual(carpet.uniforms.uPlayerPos.value.toArray(), [1.0, 0.5, 0], 'uPlayerPos updates every frame');
    assert.deepEqual(
      Array.from(carpet.mesh.instanceMatrix.array), Array.from(matrixBefore),
      'instance matrices untouched while standing',
    );

    carpet.update(0.016, 2.0, { x: 1.9, y: 0.5, z: 0 });
    assert.equal(carpet.stats.rebuilds, 1, 'no rebuild at 1.9m travel');

    carpet.update(0.016, 3.0, { x: 2.0, y: 0.5, z: 0 });
    assert.equal(carpet.stats.rebuilds, 2, 'rebuild exactly at 2.0m travel');
    assert.equal(carpet.uniforms.uRingCenter.value.x, 2.0, 'ring centre follows rebuild position');
    let changed = 0;
    for (let i = 0; i < matrixBefore.length; i++) {
      if (matrixBefore[i] !== carpet.mesh.instanceMatrix.array[i]) changed++;
    }
    assert.ok(changed > 0, 'matrices rewritten after rebuild');

    carpet.update(0.016, { elapsedTime: 5 }, { x: 2.1, y: 0.5, z: 0 });
    assert.equal(carpet.uniforms.uTime.value, 5, 'clock.elapsedTime drives uTime');
    assert.equal(carpet.stats.rebuilds, 2, 'small step does not rebuild');

    carpet.update(0.5, null, { x: 2.2, y: 0.5, z: 0 });
    assert.equal(carpet.uniforms.uTime.value, 5.5, 'dt accumulates when no clock time is supplied');

    carpet.update();
    carpet.update(1, null, null);
    assert.equal(carpet.stats.rebuilds, 2, 'null player keeps the last ring without rebuilding');
  } finally {
    carpet.dispose();
  }
  const rebuildsAfterDispose = carpet.stats.rebuilds;
  carpet.update(1, 99, { x: 100, y: 0, z: 100 });
  assert.equal(carpet.stats.rebuilds, rebuildsAfterDispose, 'update after dispose is a no-op');
  carpet.dispose(); // 二重 dispose も安全
});

test('createGrassCarpet is safe with null THREE, null parent, null opts and zero capacity', () => {
  const noThree = createGrassCarpet(null, null, null);
  assert.equal(noThree.root, null, 'missing THREE: no root');
  assert.equal(noThree.mesh, null, 'missing THREE: no mesh');
  assert.equal(noThree.meshes.length, 0, 'missing THREE: no meshes');
  assert.equal(noThree.count, 0, 'missing THREE: count 0');
  noThree.update(1, null, null);
  noThree.dispose();
  noThree.dispose();

  const noParent = createGrassCarpet(T, null, null);
  assert.ok(noParent.root, 'root is still created without a parent');
  assert.ok(noParent.mesh.count > 0, 'default terrain-less carpet still grows tufts');
  noParent.update({ x: 5, z: 0 }); // update(playerPos) 形式でも安全
  assert.ok(noParent.stats.rebuilds >= 1, 'single-argument update handled');
  noParent.dispose();
  noParent.dispose();

  const zeroCap = createGrassCarpet(T, null, {
    terrain: flatTerrain(), radius: 20, maxInstances: 0,
  });
  assert.equal(zeroCap.mesh.count, 0, 'zero capacity renders nothing');
  assert.equal(zeroCap.count, 0, 'zero capacity counts nothing');
  zeroCap.update(0.016, 1, { x: 10, z: 0 });
  assert.equal(zeroCap.mesh.count, 0, 'zero capacity rebuild stays empty');
  zeroCap.dispose();
  zeroCap.dispose();
});
