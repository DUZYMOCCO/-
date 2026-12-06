import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { buildFrontierMap, buildFrontierMapAt } from '../js/frontier_map.mjs';
import { planBiomeProps, createBiomePropsVisuals } from '../js/biome_props.mjs';
import { frontierRiver, waterwayExclusion } from '../js/sky_water.mjs';
import { WATER_Y } from '../js/terrain.mjs';
import { biomeAt } from '../js/world_biomes.mjs';

const BUCKETS = ['rocks', 'debris', 'dryShrubs', 'reeds', 'mistPatches'];
const TARGET_BIOMES = ['wasteland', 'wetlands', 'highway'];

function planFor(map, seed) {
  const waterwayTest = waterwayExclusion(map.pond, map.lakes, frontierRiver(map));
  const plan = planBiomeProps({
    half: map.half,
    terrain: map.terrain,
    pond: map.pond,
    lakes: map.lakes,
    waterwayTest,
    ...(seed === undefined ? {} : { seed }),
  });
  return { plan, waterwayTest };
}

function allItems(plan) {
  return BUCKETS.flatMap((b) => plan[b].map((item) => ({ ...item, bucket: b })));
}

function countByBiome(plan) {
  const by = { wasteland: 0, wetlands: 0, highway: 0, others: 0 };
  for (const item of allItems(plan)) {
    if (TARGET_BIOMES.includes(item.biome)) by[item.biome]++;
    else by.others++;
  }
  return by;
}

/** 道路・造成パッド（+4m）・水面下・急崖・中央核（r<105m）・水路への誤配置が 0 件であること。 */
function assertNoExclusionViolations(map, plan, waterwayTest) {
  const terrain = map.terrain;
  for (const item of allItems(plan)) {
    const { x, y, z, bucket } = item;
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${bucket} finite position`);
    assert.ok(Number.isFinite(item.yaw), `${bucket} finite yaw`);
    assert.ok(item.scale > 0, `${bucket} positive scale`);
    assert.ok(
      Number.isInteger(item.color) && item.color >= 0 && item.color <= 0xffffff,
      `${bucket} color is a valid 24-bit hex (${item.color})`,
    );
    assert.ok(TARGET_BIOMES.includes(item.biome), `${bucket} targets only the three outer biomes (got ${item.biome})`);
    assert.equal(biomeAt(x, z).id, item.biome, `${bucket} item biome matches biomeAt(${x}, ${z})`);
    assert.ok(Math.abs(x) <= map.half && Math.abs(z) <= map.half, `${bucket} within world bounds`);
    assert.ok(Math.hypot(x, z) >= 105, `${bucket} outside central core at (${x}, ${z})`);

    assert.ok(
      terrain.roadDistance(x, z) >= 10.5,
      `${bucket} too close to a road at (${x}, ${z}): ${terrain.roadDistance(x, z)}`,
    );
    for (const p of terrain.pads) {
      if (p.shape === 'rect') {
        assert.ok(
          Math.abs(x - p.x) >= p.hw + 4 || Math.abs(z - p.z) >= p.hd + 4,
          `${bucket} inside graded pad +4m at (${x}, ${z})`,
        );
      } else {
        assert.ok(
          Math.hypot(x - p.x, z - p.z) >= p.r + 4,
          `${bucket} inside graded pad +4m at (${x}, ${z})`,
        );
      }
    }
    assert.ok(
      terrain.heightAt(x, z) >= WATER_Y,
      `${bucket} underwater at (${x}, ${z}): height=${terrain.heightAt(x, z)}`,
    );
    assert.ok(
      terrain.normalAt(x, z, 0.5).slope <= 0.72,
      `${bucket} on a steep cliff at (${x}, ${z}): slope=${terrain.normalAt(x, z, 0.5).slope}`,
    );
    assert.equal(waterwayTest(x, z, 0), false, `${bucket} inside a waterway at (${x}, ${z})`);
  }
}

const map600 = buildFrontierMap(mapBuilder);
const { plan: plan600, waterwayTest: waterway600 } = planFor(map600);

test('all three outer biomes receive rich prop coverage without touching map.boxes', () => {
  const boxesBefore = JSON.stringify(map600.boxes);
  const scene = new T.Scene();
  const visuals = createBiomePropsVisuals(T, scene, plan600);
  try {
    assert.equal(JSON.stringify(map600.boxes), boxesBefore, 'planning + visuals must not mutate map.boxes');
    assert.ok(map600.boxes.length <= 1400, `map.boxes=${map600.boxes.length} must stay <= 1400`);
  } finally {
    visuals.dispose();
  }

  const by = countByBiome(plan600);
  assert.equal(by.others, 0, `no props may land in town/forest (got ${by.others})`);
  assert.ok(by.wasteland >= 200, `wasteland props: ${by.wasteland}`);
  assert.ok(by.wetlands >= 220, `wetlands props: ${by.wetlands}`);
  assert.ok(by.highway >= 230, `highway props: ${by.highway}`);

  // バイオーム×バケットの内訳が仕様どおり埋まっていること。
  const inBiome = (biome, bucket) => plan600[bucket].filter((i) => i.biome === biome);
  assert.ok(inBiome('wasteland', 'rocks').length >= 70, `wasteland rocks ${inBiome('wasteland', 'rocks').length}`);
  assert.ok(inBiome('wasteland', 'debris').length >= 40, `wasteland debris ${inBiome('wasteland', 'debris').length}`);
  assert.ok(inBiome('wasteland', 'dryShrubs').length >= 90, `wasteland dryShrubs ${inBiome('wasteland', 'dryShrubs').length}`);
  assert.ok(inBiome('wetlands', 'reeds').length >= 120, `wetlands reeds ${inBiome('wetlands', 'reeds').length}`);
  assert.ok(inBiome('wetlands', 'rocks').length >= 40, `wetlands rocks ${inBiome('wetlands', 'rocks').length}`);
  assert.ok(inBiome('wetlands', 'debris').length >= 35, `wetlands debris ${inBiome('wetlands', 'debris').length}`);
  assert.ok(inBiome('wetlands', 'mistPatches').length >= 15, `wetlands mist ${inBiome('wetlands', 'mistPatches').length}`);
  assert.ok(inBiome('highway', 'rocks').length >= 60, `highway rocks ${inBiome('highway', 'rocks').length}`);
  assert.ok(inBiome('highway', 'debris').length >= 80, `highway debris ${inBiome('highway', 'debris').length}`);
  assert.ok(inBiome('highway', 'dryShrubs').length >= 90, `highway dryShrubs ${inBiome('highway', 'dryShrubs').length}`);

  // 種別（kind）がバイオームの世界観に沿っていること。
  const kindsOf = (biome, bucket) => new Set(inBiome(biome, bucket).map((i) => i.kind));
  assert.deepEqual([...kindsOf('wasteland', 'rocks')], ['redRock']);
  assert.deepEqual([...kindsOf('wetlands', 'rocks')], ['mossRock']);
  assert.deepEqual([...kindsOf('highway', 'rocks')], ['concreteChunk']);
  assert.deepEqual([...kindsOf('wetlands', 'reeds')], ['reed']);
  assert.deepEqual([...kindsOf('wetlands', 'debris')], ['rotStake']);
  assert.deepEqual([...kindsOf('wetlands', 'mistPatches')], ['mist']);
  assert.ok(kindsOf('wasteland', 'debris').has('rustDrum'), 'wasteland debris includes rust drums');
  assert.ok(kindsOf('wasteland', 'debris').has('steelBeam'), 'wasteland debris includes steel beams');
  assert.ok(kindsOf('highway', 'debris').has('rustDrum'), 'highway debris includes rust drums');
  assert.ok(kindsOf('highway', 'debris').has('wasteTire'), 'highway debris includes waste tires');
  assert.deepEqual([...kindsOf('wasteland', 'dryShrubs')], ['dryShrub']);
  assert.deepEqual([...kindsOf('highway', 'dryShrubs')], ['dryGrass']);
});

test('no prop lands on roads, graded pads, underwater, on cliffs, in the central core, or in waterways', () => {
  assertNoExclusionViolations(map600, plan600, waterway600);
});

test('planBiomeProps is deterministic for the same seed and differs for another seed', () => {
  const a = planFor(map600, 0x5eed).plan;
  const b = planFor(map600, 0x5eed).plan;
  for (const bucket of BUCKETS) assert.deepEqual(a[bucket], b[bucket], `${bucket} must be reproducible`);
  assert.deepEqual(a.counts, b.counts);

  const c = planFor(map600, 0x5eed + 1).plan;
  assert.notDeepEqual(
    a.rocks.map((i) => [i.x, i.z]),
    c.rocks.map((i) => [i.x, i.z]),
    'a different seed must scatter elsewhere',
  );

  // デフォルトシードでも再現する（plan600 と同一条件の再生成）。
  const d = planFor(map600).plan;
  for (const bucket of BUCKETS) assert.deepEqual(d[bucket], plan600[bucket], `${bucket} default-seed reproducibility`);
});

test('scaling stays clean at half=320/600/1000 and prop totals grow monotonically', () => {
  const totals = new Map();
  for (const half of [320, 600, 1000]) {
    const map = half === 600 ? map600 : buildFrontierMapAt(mapBuilder, half);
    assert.ok(map.boxes.length <= 1400, `half=${half} boxes=${map.boxes.length} must stay <= 1400`);
    const { plan, waterwayTest } = half === 600 ? { plan: plan600, waterwayTest: waterway600 } : planFor(map);
    assertNoExclusionViolations(map, plan, waterwayTest);

    const by = countByBiome(plan);
    assert.equal(by.others, 0, `half=${half}: no town/forest props`);
    for (const biome of TARGET_BIOMES) {
      assert.ok(by[biome] >= 60, `half=${half} ${biome} props: ${by[biome]}`);
    }
    assert.ok(
      plan.mistPatches.length >= 5,
      `half=${half} wetlands mist anchors: ${plan.mistPatches.length}`,
    );
    totals.set(half, plan.counts.total);
  }
  assert.ok(totals.get(600) > totals.get(320), `600 (${totals.get(600)}) > 320 (${totals.get(320)})`);
  assert.ok(totals.get(1000) > totals.get(600), `1000 (${totals.get(1000)}) > 600 (${totals.get(600)})`);
});

test('visuals bake into at most 4 InstancedMeshes with fog, day-dependent mist drift, and safe disposal', () => {
  const scene = new T.Scene();
  const visuals = createBiomePropsVisuals(T, scene, plan600);
  try {
    assert.equal(visuals.root.parent, scene);
    const instanced = [];
    visuals.root.traverse((o) => { if (o.isInstancedMesh) instanced.push(o); });
    assert.ok(instanced.length >= 1 && instanced.length <= 4, `draw calls (InstancedMesh): ${instanced.length}`);
    assert.equal(instanced.length, 4, 'rocks/debris/flora/mist should each bake one InstancedMesh');

    assert.equal(visuals.counts.rocks, plan600.rocks.length);
    assert.equal(visuals.counts.debris, plan600.debris.length);
    assert.equal(visuals.counts.flora, plan600.dryShrubs.length + plan600.reeds.length);
    assert.equal(visuals.counts.mist, plan600.mistPatches.length);

    const byName = new Map(instanced.map((m) => [m.name, m]));
    assert.equal(byName.get('Boundary biome rocks').count, plan600.rocks.length);
    assert.equal(byName.get('Boundary biome debris').count, plan600.debris.length);
    assert.equal(byName.get('Boundary biome flora').count, plan600.dryShrubs.length + plan600.reeds.length);
    assert.equal(byName.get('Boundary wetlands mist').count, plan600.mistPatches.length);

    // rocks/debris/flora は applyHeightFog のフックが入っていること。
    for (const name of ['Boundary biome rocks', 'Boundary biome debris', 'Boundary biome flora']) {
      const key = byName.get(name).material.customProgramCacheKey();
      assert.ok(String(key).includes('zr-height-fog'), `${name} must use applyHeightFog (key=${key})`);
      assert.ok(byName.get(name).geometry.attributes.color, `${name} carries vertex-color shading`);
      assert.ok(byName.get(name).instanceColor, `${name} carries per-instance color`);
    }

    const mist = byName.get('Boundary wetlands mist');
    assert.ok(mist.material.uniforms.uOpacity, 'mist is a custom shader with an opacity uniform');
    assert.ok(mist.geometry.attributes.aPhase, 'mist cards carry a per-instance phase attribute');

    const player = { x: 0, y: 0, z: 0 };
    visuals.update(0, { night: 0, sunset: 0, sunDir: [0, 1, 0] }, player);
    const noonOpacity = mist.material.uniforms.uOpacity.value;
    visuals.update(0, { night: 0, dawn: 1, sunDir: [0, 0.12, 0] }, player);
    const dawnOpacity = mist.material.uniforms.uOpacity.value;
    visuals.update(0, { night: 0.55, sunset: 0.9, sunDir: [0, 0.08, 0] }, player);
    const duskOpacity = mist.material.uniforms.uOpacity.value;
    assert.ok(dawnOpacity > noonOpacity, `dawn mist denser than noon (${dawnOpacity} > ${noonOpacity})`);
    assert.ok(duskOpacity > noonOpacity, `dusk mist denser than noon (${duskOpacity} > ${noonOpacity})`);

    const before = Float32Array.from(mist.instanceMatrix.array);
    for (let i = 0; i < 90; i++) visuals.update(1 / 60, { night: 0.3, sunset: 0.2 }, player);
    let changed = 0;
    for (let i = 0; i < before.length; i++) if (before[i] !== mist.instanceMatrix.array[i]) changed++;
    assert.ok(changed > 0, 'mist anchors must drift over time');
  } finally {
    visuals.dispose();
  }
  assert.equal(visuals.root.parent, null, 'dispose detaches the root');
  assert.equal(scene.children.length, 0, 'dispose leaves the parent scene clean');
  visuals.dispose(); // 二重 dispose も安全
  visuals.update(1 / 60, { night: 1 }, { x: 0, z: 0 }); // dispose 後の update も安全
});

test('visuals are safe for empty plans, null plans, null parents, and missing THREE', () => {
  const scene = new T.Scene();
  const empty = createBiomePropsVisuals(T, scene, {
    rocks: [], debris: [], dryShrubs: [], reeds: [], mistPatches: [],
  });
  assert.equal(empty.counts.total, 0);
  assert.equal(empty.meshes.length, 0);
  empty.update(1 / 60, { night: 0.5 }, { x: 0, z: 0 });
  empty.dispose();
  empty.dispose();

  const nullPlan = createBiomePropsVisuals(T, null, null);
  assert.equal(nullPlan.counts.total, 0);
  assert.ok(nullPlan.root, 'a root group is still created for a null plan');
  nullPlan.update();
  nullPlan.dispose();

  const noThree = createBiomePropsVisuals(null, null, null);
  assert.equal(noThree.root, null);
  assert.equal(noThree.counts.total, 0);
  noThree.update(1, null, null);
  noThree.dispose();
});
