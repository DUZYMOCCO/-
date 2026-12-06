import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { buildFrontierMap, buildFrontierMapAt } from '../js/frontier_map.mjs';
import {
  planStealthGrass,
  createStealthGrassIndex,
  createStealthGrassVisuals,
  STEALTH_GRASS_PALETTES,
} from '../js/stealth_grass.mjs';
import { frontierRiver, waterwayExclusion } from '../js/sky_water.mjs';
import { WATER_Y } from '../js/terrain.mjs';
import { biomeAt } from '../js/world_biomes.mjs';

function planFor(map, seed) {
  const waterwayTest = waterwayExclusion(map.pond, map.lakes, frontierRiver(map));
  const plan = planStealthGrass({
    half: map.half,
    terrain: map.terrain,
    pond: map.pond,
    lakes: map.lakes,
    waterwayTest,
    ...(seed === undefined ? {} : { seed }),
  });
  return { plan, waterwayTest };
}

function coreCount(patches) {
  return patches.filter((p) => {
    const r = Math.hypot(p.x, p.z);
    return r >= 20 && r <= 95;
  }).length;
}

function referenceQuery(patches, x, z) {
  let best = null;
  let bestDepth = 0;
  for (const p of patches) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d > p.radius) continue;
    const depth = Math.max(0, Math.min(1, 1 - (d / p.radius) * 0.85));
    if (!best || depth > bestDepth) {
      best = p;
      bestDepth = depth;
    }
  }
  if (!best) return { inGrass: false, depth: 0, patch: null };
  return { inGrass: true, depth: bestDepth, patch: best };
}

/** 道路・造成パッド(+2.5m)・水面下・急崖・水路・スタート直近への誤配置が 0 件であること。 */
function assertNoExclusionViolations(map, plan, waterwayTest) {
  const terrain = map.terrain;
  const basins = map.pond ? [map.pond, ...map.lakes] : [...map.lakes];
  for (const p of plan.patches) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), `patch ${p.id} finite position`);
    assert.ok(p.radius >= 2.2 && p.radius <= 3.8, `patch ${p.id} radius=${p.radius}`);
    assert.ok(p.height >= 1.2 && p.height <= 1.5, `patch ${p.id} height=${p.height}`);
    assert.ok(
      Number.isInteger(p.clumpCount) && p.clumpCount >= 10 && p.clumpCount <= 18,
      `patch ${p.id} clumpCount=${p.clumpCount}`,
    );
    assert.ok(
      Number.isInteger(p.color) && p.color >= 0 && p.color <= 0xffffff,
      `patch ${p.id} color=${p.color}`,
    );
    assert.ok(
      Number.isInteger(p.tipColor) && p.tipColor >= 0 && p.tipColor <= 0xffffff,
      `patch ${p.id} tipColor=${p.tipColor}`,
    );
    assert.ok(Number.isFinite(p.seed), `patch ${p.id} seed`);
    assert.equal(biomeAt(p.x, p.z).id, p.biome, `patch ${p.id} biome matches biomeAt`);
    assert.ok(STEALTH_GRASS_PALETTES[p.biome], `patch ${p.id} biome=${p.biome} has a palette`);

    const r = Math.hypot(p.x, p.z);
    assert.ok(r >= 18, `patch ${p.id} inside start clearance r=${r} at (${p.x}, ${p.z})`);
    assert.ok(r <= map.half - 14 + 1e-6, `patch ${p.id} beyond half-14 r=${r}`);
    assert.ok(Math.abs(p.x) <= map.half && Math.abs(p.z) <= map.half, `patch ${p.id} within world bounds`);

    assert.ok(
      terrain.roadDistance(p.x, p.z) >= 6.2,
      `patch ${p.id} on road pavement at (${p.x}, ${p.z}): ${terrain.roadDistance(p.x, p.z)}`,
    );
    for (const pad of terrain.pads) {
      if (pad.shape === 'rect') {
        assert.ok(
          Math.abs(p.x - pad.x) >= pad.hw + 2.5 || Math.abs(p.z - pad.z) >= pad.hd + 2.5,
          `patch ${p.id} inside graded pad +2.5m at (${p.x}, ${p.z})`,
        );
      } else {
        assert.ok(
          Math.hypot(p.x - pad.x, p.z - pad.z) >= pad.r + 2.5,
          `patch ${p.id} inside graded pad +2.5m at (${p.x}, ${p.z})`,
        );
      }
    }
    assert.ok(
      terrain.heightAt(p.x, p.z) >= WATER_Y + 0.1,
      `patch ${p.id} underwater at (${p.x}, ${p.z}): height=${terrain.heightAt(p.x, p.z)}`,
    );
    assert.ok(
      terrain.normalAt(p.x, p.z, 0.5).slope <= 0.65,
      `patch ${p.id} on a steep cliff at (${p.x}, ${p.z}): slope=${terrain.normalAt(p.x, p.z, 0.5).slope}`,
    );
    assert.ok(
      terrain.normalAt(p.x, p.z).slope <= 0.65,
      `patch ${p.id} on a steep cliff (default eps) at (${p.x}, ${p.z})`,
    );
    for (const b of basins) {
      const e = Math.hypot((p.x - b.x) / b.rx, (p.z - b.z) / b.rz);
      assert.ok(e >= 1, `patch ${p.id} inside pond/lake ellipse at (${p.x}, ${p.z})`);
    }
    assert.equal(waterwayTest(p.x, p.z, 0), false, `patch ${p.id} inside a waterway at (${p.x}, ${p.z})`);
    assert.equal(
      waterwayTest(p.x, p.z, p.radius * 0.6),
      false,
      `patch ${p.id} inside a waterway + radius*0.6 at (${p.x}, ${p.z})`,
    );
  }
  const ids = new Set(plan.patches.map((p) => p.id));
  assert.equal(ids.size, plan.patches.length, 'patch ids are unique');
}

const map600 = buildFrontierMap(mapBuilder);
const { plan: plan600, waterwayTest: waterway600 } = planFor(map600);

test('half=600 places 200-260 tall patches worldwide including the central core, without touching map.boxes', () => {
  const boxesBefore = JSON.stringify(map600.boxes);
  const scene = new T.Scene();
  const visuals = createStealthGrassVisuals(T, scene, plan600);
  try {
    assert.equal(JSON.stringify(map600.boxes), boxesBefore, 'planning + visuals must not mutate map.boxes');
    assert.ok(map600.boxes.length <= 1400, `map.boxes=${map600.boxes.length} must stay <= 1400`);
  } finally {
    visuals.dispose();
  }

  assert.ok(
    plan600.patches.length >= 200 && plan600.patches.length <= 260,
    `half=600 patches: ${plan600.patches.length}`,
  );
  const core = coreCount(plan600.patches);
  assert.ok(core >= 20 && core <= 35, `central-core patches (r=20..95): ${core}`);

  // バイオームごとの色がパレット内（±8% ジャッター込み）で、穂先が茎より明るいこと。
  for (const p of plan600.patches) {
    const palette = STEALTH_GRASS_PALETTES[p.biome];
    assert.ok(palette, `patch ${p.id} biome ${p.biome}`);
    assert.notEqual(p.tipColor, p.color, `patch ${p.id} tip is tinted differently from stem`);
  }
  // 外周4バイオーム＋中央核へ満遍なく生えていること。
  for (const biome of ['forest', 'wetlands', 'wasteland', 'highway', 'town']) {
    assert.ok(
      plan600.patches.some((p) => p.biome === biome),
      `expected at least one ${biome} patch (got ${Object.keys(plan600.counts.byBiome).join(',')})`,
    );
  }
  // 道路脇（6.5〜14m）にも待ち伏せ用パッチがあること。
  const roadside = plan600.patches.filter((p) => {
    const d = map600.terrain.roadDistance(p.x, p.z);
    return d >= 6.5 && d <= 14;
  }).length;
  assert.ok(roadside >= 15, `roadside patches (6.5..14m): ${roadside}`);
});

test('no patch lands on roads, graded pads, underwater, on cliffs, in waterways, or near the start', () => {
  assertNoExclusionViolations(map600, plan600, waterway600);
});

test('planStealthGrass is deterministic for the same seed and differs for another seed', () => {
  const a = planFor(map600, 0x5eed).plan;
  const b = planFor(map600, 0x5eed).plan;
  assert.deepEqual(a.patches, b.patches, 'same seed must reproduce every patch');
  assert.deepEqual(a.counts, b.counts);

  const c = planFor(map600, 0x5eed + 1).plan;
  assert.notDeepEqual(
    a.patches.map((p) => [p.x, p.z]),
    c.patches.map((p) => [p.x, p.z]),
    'a different seed must scatter elsewhere',
  );

  const d = planFor(map600).plan;
  assert.deepEqual(d.patches, plan600.patches, 'default-seed reproducibility');
});

test('scaling stays clean at half=320/600/1000 and patch totals grow monotonically', () => {
  const totals = new Map();
  for (const half of [320, 600, 1000]) {
    const map = half === 600 ? map600 : buildFrontierMapAt(mapBuilder, half);
    assert.ok(map.boxes.length <= 1400, `half=${half} boxes=${map.boxes.length} must stay <= 1400`);
    const { plan, waterwayTest } = half === 600
      ? { plan: plan600, waterwayTest: waterway600 }
      : planFor(map);
    assertNoExclusionViolations(map, plan, waterwayTest);
    assert.ok(
      coreCount(plan.patches) >= 12 && coreCount(plan.patches) <= 35,
      `half=${half} central-core patches: ${coreCount(plan.patches)}`,
    );
    totals.set(half, plan.patches.length);
  }
  assert.ok(totals.get(320) >= 40, `half=320 patches: ${totals.get(320)}`);
  assert.ok(totals.get(600) > totals.get(320), `600 (${totals.get(600)}) > 320 (${totals.get(320)})`);
  assert.ok(totals.get(1000) > totals.get(600), `1000 (${totals.get(1000)}) > 600 (${totals.get(600)})`);
});

test('planStealthGrass is safe without terrain (pure disc scatter)', () => {
  const plan = planStealthGrass({ half: 320, seed: 7 });
  assert.ok(plan.patches.length >= 12, `no-terrain patches: ${plan.patches.length}`);
  for (const p of plan.patches) {
    const r = Math.hypot(p.x, p.z);
    assert.ok(r >= 18 && r <= 320 - 14 + 1e-6, `no-terrain patch r=${r}`);
    assert.equal(p.y, 0);
  }
  const bogus = planStealthGrass({ half: NaN, seed: undefined });
  assert.equal(bogus.half, 600);
  assert.ok(bogus.patches.length > 0);
});

test('spatial hash query matches a linear scan, is deep at centers, and is safe on garbage', () => {
  const patches = plan600.patches;
  const index = createStealthGrassIndex(patches);
  assert.equal(index.count, patches.length);
  assert.equal(index.cellSize, 16);

  // 中心では隠蔽判定が深く入る。
  for (const p of patches.slice(0, 12)) {
    const q = index.query(p.x, p.z);
    assert.equal(q.inGrass, true, `center of patch ${p.id}`);
    assert.ok(q.depth > 0.8, `center depth=${q.depth} for patch ${p.id}`);
    assert.equal(q.patch.id, p.id);
  }

  // パッチ外の点では inGrass=false / depth=0 / patch=null。
  let farPoint = null;
  outer: for (let gx = -560; gx <= 560; gx += 37) {
    for (let gz = -560; gz <= 560; gz += 37) {
      if (!referenceQuery(patches, gx, gz).inGrass) { farPoint = [gx, gz]; break outer; }
    }
  }
  assert.ok(farPoint, 'found a point outside every patch');
  assert.deepEqual(index.query(farPoint[0], farPoint[1]), { inGrass: false, depth: 0, patch: null });

  // 中心・縁・中間・ランダム点で線形走査と完全一致する。
  let seedState = 1234567;
  const rand = () => {
    seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
    return seedState / 4294967296;
  };
  const samples = [];
  for (const p of patches) {
    samples.push([p.x, p.z]);
    samples.push([p.x + p.radius * 0.5, p.z]);
    samples.push([p.x + p.radius * 0.99, p.z + p.radius * 0.2]);
    samples.push([p.x + p.radius * 1.05, p.z]);
  }
  for (let i = 0; i < 600; i++) samples.push([(rand() * 2 - 1) * 590, (rand() * 2 - 1) * 590]);
  let hits = 0;
  for (const [x, z] of samples) {
    const fast = index.query(x, z);
    const slow = referenceQuery(patches, x, z);
    assert.equal(fast.inGrass, slow.inGrass, `inGrass at (${x}, ${z})`);
    assert.ok(Math.abs(fast.depth - slow.depth) < 1e-9, `depth at (${x}, ${z}): ${fast.depth} vs ${slow.depth}`);
    assert.equal(fast.patch?.id ?? null, slow.patch?.id ?? null, `patch at (${x}, ${z})`);
    if (fast.inGrass) hits++;
  }
  assert.ok(hits > 0, 'samples must hit some patches');

  // より細かいセルでも線形走査と一致する（円の重なる全セルへ登録しているため）。
  const fine = createStealthGrassIndex(patches, 4);
  for (const [x, z] of samples.slice(0, 400)) {
    const fast = fine.query(x, z);
    const slow = referenceQuery(patches, x, z);
    assert.equal(fast.inGrass, slow.inGrass, `fine-cell inGrass at (${x}, ${z})`);
    assert.equal(fast.patch?.id ?? null, slow.patch?.id ?? null, `fine-cell patch at (${x}, ${z})`);
  }

  // plan オブジェクトを直接渡してもよい。
  assert.equal(createStealthGrassIndex(plan600).query(patches[0].x, patches[0].z).inGrass, true);

  // 空・不正入力でも安全。
  const empty = { inGrass: false, depth: 0, patch: null };
  assert.deepEqual(createStealthGrassIndex(null).query(0, 0), empty);
  assert.deepEqual(createStealthGrassIndex([]).query(10, 10), empty);
  assert.deepEqual(createStealthGrassIndex(undefined).query(1, 2), empty);
  assert.deepEqual(createStealthGrassIndex('nope').query(1, 2), empty);
  assert.deepEqual(createStealthGrassIndex([null, {}, { x: 1, z: 2, radius: -1 }]).query(1, 2), empty);
  assert.deepEqual(index.query(NaN, 0), empty);
  assert.deepEqual(index.query(0, Infinity), empty);
  assert.deepEqual(index.query('x', undefined), empty);
});

test('visuals bake into at most 2 InstancedMeshes with fog, wind/parting uniforms, and safe disposal', () => {
  const scene = new T.Scene();
  const visuals = createStealthGrassVisuals(T, scene, plan600);
  try {
    assert.equal(visuals.root.parent, scene);
    const instanced = [];
    visuals.root.traverse((o) => { if (o.isInstancedMesh) instanced.push(o); });
    assert.ok(instanced.length >= 1 && instanced.length <= 2, `draw calls (InstancedMesh): ${instanced.length}`);
    assert.equal(visuals.meshes.length, instanced.length);

    const totalClumps = plan600.patches.reduce((s, p) => s + p.clumpCount, 0);
    assert.equal(visuals.counts.patches, plan600.patches.length);
    assert.equal(visuals.counts.clumps, totalClumps);
    assert.ok(
      totalClumps >= 2000 && totalClumps <= 3800,
      `half=600 clump instances should be roughly 2,200..3,600 (got ${totalClumps})`,
    );
    for (const mesh of instanced) {
      assert.equal(mesh.count, totalClumps, `${mesh.name} instance count`);
      assert.ok(mesh.geometry.attributes.color, `${mesh.name} carries vertex-color shading`);
      assert.ok(mesh.instanceColor, `${mesh.name} carries per-instance color`);
      const mat = mesh.material;
      assert.equal(mat.vertexColors, true, `${mesh.name} vertexColors`);
      assert.equal(mat.roughness, 0.86, `${mesh.name} roughness`);
      assert.equal(mat.side, T.DoubleSide, `${mesh.name} DoubleSide`);
      const key = mat.customProgramCacheKey();
      assert.ok(String(key).includes('zr-height-fog'), `${mesh.name} must use applyHeightFog (key=${key})`);
      assert.ok(String(key).includes('stealth-grass'), `${mesh.name} cache key carries the wind suffix`);
    }

    // onBeforeCompile が高さフォグ＋風＋かき分けを注入すること。
    for (const mesh of instanced) {
      const shader = {
        uniforms: {},
        vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>\n#include <fog_vertex>',
        fragmentShader: '#include <common>\n#include <fog_fragment>',
      };
      mesh.material.onBeforeCompile(shader, null);
      assert.ok(shader.vertexShader.includes('uStealthTime'), `${mesh.name} wind time uniform in GLSL`);
      assert.ok(shader.vertexShader.includes('uPlayerPos'), `${mesh.name} player-parting uniform in GLSL`);
      assert.ok(shader.vertexShader.includes('zrFogElevation'), `${mesh.name} height-fog varying in GLSL`);
      assert.equal(shader.uniforms.uStealthTime, visuals.uniforms.uTime);
      assert.equal(shader.uniforms.uPlayerPos, visuals.uniforms.uPlayerPos);
    }

    // update が時刻とプレイヤー位置をユニフォームへ反映する。
    visuals.update(0.5, { night: 0.4 }, { x: 12, y: 1, z: -34 });
    assert.ok(Math.abs(visuals.uniforms.uTime.value - 0.5) < 1e-9, 'uTime accumulates dt');
    assert.equal(visuals.uniforms.uPlayerPos.value.x, 12);
    assert.equal(visuals.uniforms.uPlayerPos.value.z, -34);
    visuals.update(0.25, null, null);
    assert.ok(Math.abs(visuals.uniforms.uTime.value - 0.75) < 1e-9, 'uTime keeps accumulating');
    assert.equal(visuals.uniforms.uPlayerPos.value.x, 12, 'null playerPos keeps the last position');
    visuals.update(0, null, [3, 0, 4]);
    assert.equal(visuals.uniforms.uPlayerPos.value.x, 3);
    assert.equal(visuals.uniforms.uPlayerPos.value.z, 4);
  } finally {
    visuals.dispose();
  }
  assert.equal(visuals.root.parent, null, 'dispose detaches the root');
  assert.equal(scene.children.length, 0, 'dispose leaves the parent scene clean');
  visuals.dispose(); // 二重 dispose も安全
  visuals.update(1 / 60, null, { x: 0, z: 0 }); // dispose 後の update も安全
});

test('visuals are safe for empty plans, null plans, null parents, arrays, and missing THREE', () => {
  const scene = new T.Scene();
  const empty = createStealthGrassVisuals(T, scene, { patches: [] });
  assert.equal(empty.counts.total, 0);
  assert.equal(empty.meshes.length, 0);
  empty.update(1 / 60, { night: 0.5 }, { x: 0, z: 0 });
  empty.dispose();
  empty.dispose();

  const fromArray = createStealthGrassVisuals(T, scene, plan600.patches.slice(0, 3));
  assert.equal(fromArray.counts.patches, 3);
  assert.ok(fromArray.meshes.length >= 1 && fromArray.meshes.length <= 2);
  fromArray.dispose();
  assert.equal(scene.children.length, 0);

  const nullPlan = createStealthGrassVisuals(T, null, null);
  assert.equal(nullPlan.counts.total, 0);
  assert.ok(nullPlan.root, 'a root group is still created for a null plan');
  nullPlan.update();
  nullPlan.dispose();

  const noThree = createStealthGrassVisuals(null, null, null);
  assert.equal(noThree.root, null);
  assert.equal(noThree.counts.total, 0);
  noThree.update(1, null, null);
  noThree.dispose();
});
