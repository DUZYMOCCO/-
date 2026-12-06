import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { buildFrontierMapAt } from '../js/frontier_map.mjs';
import { frontierRiver } from '../js/sky_water.mjs';
import { WATER_Y } from '../js/terrain.mjs';
import {
  planWaterfalls,
  nearestWaterSoundSource,
  createWaterfallVisuals,
  WATERFALL_MIN_WIDTH,
  WATERFALL_MAX_WIDTH,
  WATERFALL_MIN_HEIGHT,
  WATERFALL_MAX_HEIGHT,
  WATERFALL_MIN_POOL,
  WATERFALL_MAX_POOL,
} from '../js/waterfall.mjs';

const maps = {
  320: buildFrontierMapAt(mapBuilder, 320),
  600: buildFrontierMapAt(mapBuilder, 600),
  1000: buildFrontierMapAt(mapBuilder, 1000),
};

function planFor(map) {
  const river = frontierRiver(map);
  const plan = planWaterfalls({
    half: map.half,
    terrain: map.terrain,
    pond: map.pond,
    lakes: map.lakes,
    river,
  });
  return { plan, river };
}

for (const half of [320, 600, 1000]) {
  const map = maps[half];
  const { plan } = planFor(map);

  test(`half=${half}: 1-2 waterfalls with sane sizes, grounded, clear of roads and pads`, () => {
    assert.ok(plan.count >= 1 && plan.count <= 2, `half=${half} count=${plan.count}`);
    if (half >= 240) assert.equal(plan.count, 2, `half=${half} should carry both landmarks`);
    assert.equal(plan.waterfalls.length, plan.count);
    assert.equal(plan.half, half);

    const ids = new Set();
    for (const f of plan.waterfalls) {
      assert.ok(typeof f.id === 'string' && f.id.length > 0, 'id string');
      assert.ok(typeof f.name === 'string' && f.name.length > 0, 'name string');
      ids.add(f.id);
      for (const k of ['x', 'y', 'z', 'yaw', 'width', 'height', 'poolRadius']) {
        assert.ok(Number.isFinite(f[k]), `waterfall ${f.id}.${k} finite (${f[k]})`);
      }
      assert.ok(f.width >= WATERFALL_MIN_WIDTH && f.width <= WATERFALL_MAX_WIDTH, `${f.id} width=${f.width}`);
      assert.ok(f.height >= WATERFALL_MIN_HEIGHT && f.height <= WATERFALL_MAX_HEIGHT, `${f.id} height=${f.height}`);
      assert.ok(f.poolRadius >= WATERFALL_MIN_POOL && f.poolRadius <= WATERFALL_MAX_POOL, `${f.id} poolRadius=${f.poolRadius}`);
      assert.ok(Math.abs(f.x) <= half && Math.abs(f.z) <= half, `${f.id} inside world bounds`);
      assert.ok(f.y >= WATER_Y - 1e-9, `${f.id} y=${f.y} must not be below the water plane`);
      assert.ok(f.y >= map.terrain.heightAt(f.x, f.z) - 1e-6, `${f.id} y must be the pool baseline at least`);

      // 地形へ接地: 滝壺の基準高さは実地形の高さ以上。
      assert.ok(
        Number.isFinite(map.terrain.heightAt(f.x, f.z)),
        `${f.id} terrain height is finite`,
      );
      // 道路を厳格に避ける。
      assert.ok(
        map.terrain.roadDistance(f.x, f.z) >= 16,
        `${f.id} on road pavement (roadDistance=${map.terrain.roadDistance(f.x, f.z)})`,
      );
      // 造成パッド（縁 + 3.5m）の内側に入らない。
      for (const pad of map.terrain.pads) {
        if (pad.shape === 'rect') {
          assert.ok(
            Math.abs(f.x - pad.x) >= pad.hw + 3.5 || Math.abs(f.z - pad.z) >= pad.hd + 3.5,
            `${f.id} inside a graded pad at (${f.x}, ${f.z})`,
          );
        } else {
          assert.ok(
            Math.hypot(f.x - pad.x, f.z - pad.z) >= pad.r + 3.5,
            `${f.id} inside a graded circle pad at (${f.x}, ${f.z})`,
          );
        }
      }
      // 池・湖の楕円の内側ではない。
      for (const b of [map.pond, ...map.lakes]) {
        const e = Math.hypot((f.x - b.x) / b.rx, (f.z - b.z) / b.rz);
        assert.ok(e >= 1, `${f.id} sits inside a basin ellipse (e=${e})`);
      }
      // スタート直近を避ける。
      assert.ok(Math.hypot(f.x, f.z) >= 24, `${f.id} too close to the player start`);
    }
    assert.equal(ids.size, plan.waterfalls.length, 'waterfall ids are unique');
  });
}

test('planWaterfalls is deterministic for identical inputs', () => {
  const map = maps[600];
  const a = planFor(map).plan;
  const b = planFor(map).plan;
  assert.deepEqual(a.waterfalls, b.waterfalls, 'same inputs must reproduce every waterfall');
  assert.deepEqual(a.waterfalls, planFor(maps[600]).plan.waterfalls, 'fresh map, same result');

  const c = planWaterfalls({ half: 600, terrain: map.terrain, pond: map.pond, lakes: map.lakes });
  assert.equal(c.count, 1, 'without a river only the forest gorge remains');
  assert.equal(c.waterfalls[0].id, a.waterfalls[0].id);
});

test('waterfalls scale outward with half and stay clear of the map core', () => {
  const forestR = [];
  for (const half of [320, 600, 1000]) {
    const { plan } = planFor(maps[half]);
    const forest = plan.waterfalls.find((f) => f.id === 'forest_gorge');
    assert.ok(forest, `half=${half} has the forest gorge`);
    const r = Math.hypot(forest.x, forest.z);
    assert.ok(r > 120, `half=${half} forest gorge r=${r} should sit in the outer forest`);
    assert.ok(r <= half, `half=${half} forest gorge inside the world`);
    forestR.push(r);
  }
  assert.ok(forestR[1] > forestR[0], `600 (${forestR[1]}) > 320 (${forestR[0]})`);
  assert.ok(forestR[2] > forestR[1], `1000 (${forestR[2]}) > 600 (${forestR[1]})`);
});

test('planWaterfalls is safe and deterministic without a terrain', () => {
  const a = planWaterfalls({ half: 600 });
  const b = planWaterfalls({ half: 600 });
  assert.deepEqual(a.waterfalls, b.waterfalls);
  assert.equal(a.count, 1, 'no terrain/river -> a single forest gorge');
  for (const f of a.waterfalls) {
    assert.ok(Number.isFinite(f.x) && Number.isFinite(f.z));
    assert.equal(f.y, WATER_Y, 'no terrain: pool baseline falls back to the water plane');
  }
  const bogus = planWaterfalls({ half: NaN });
  assert.equal(bogus.half, 600);
  assert.ok(bogus.count >= 1);

  const small = planWaterfalls({ half: 200 });
  assert.equal(small.count, 1, 'under half=240 only one waterfall fits');
});

test('nearestWaterSoundSource reports distance + normalized direction to the nearest water', () => {
  const map = maps[600];
  const { plan, river } = planFor(map);
  const opts = { river, waterfalls: plan.waterfalls, pond: map.pond, lakes: map.lakes };

  // 川の中心線上では距離ほぼ 0。
  const mid = river.sections[Math.floor(river.sections.length / 2)];
  const onRiver = nearestWaterSoundSource(mid.x, mid.z, opts);
  assert.ok(onRiver.riverDist < 0.5, `river center riverDist=${onRiver.riverDist}`);

  // 川から 9m 離れた点では距離がおおよそ 9m。
  const sideX = mid.x + (-mid.flow[1]) * 9;
  const sideZ = mid.z + mid.flow[0] * 9;
  const beside = nearestWaterSoundSource(sideX, sideZ, opts);
  assert.ok(beside.riverDist > 6 && beside.riverDist < 12, `9m away riverDist=${beside.riverDist}`);
  assert.ok(
    Math.abs(Math.hypot(beside.riverDirX, beside.riverDirZ) - 1) < 1e-6,
    'river direction is a unit vector',
  );

  // 川へ近づくほど riverDist は単調に減る。
  let prev = Infinity;
  for (const t of [0.6, 0.4, 0.2, 0.05]) {
    const q = nearestWaterSoundSource(mid.x + 40 * t, mid.z + 12 * t, opts);
    assert.ok(q.riverDist < prev, `riverDist must drop as we approach (${q.riverDist} < ${prev})`);
    prev = q.riverDist;
  }

  // 滝の直近では waterfallDist < 2 で、最も近い滝の id が返る。
  for (const f of plan.waterfalls) {
    const q = nearestWaterSoundSource(f.x + 1, f.z, opts);
    assert.ok(q.waterfallDist < 2, `${f.id} waterfallDist=${q.waterfallDist}`);
    assert.equal(q.waterfallId, f.id);
    assert.ok(
      Math.abs(Math.hypot(q.waterfallDirX, q.waterfallDirZ) - 1) < 1e-6,
      'waterfall direction is a unit vector',
    );
    // 右へ 1m 離れているので方向は概ね -X。
    assert.ok(q.waterfallDirX < -0.5, `${f.id} direction points back at the fall`);
  }

  // 池の岸辺距離は 0 以上で、池の中では 0。
  const atPond = nearestWaterSoundSource(map.pond.x, map.pond.z, opts);
  assert.equal(atPond.riverDist, 0, 'pond centre is on the shoreline distance zero');
});

test('nearestWaterSoundSource returns Infinity for empty or garbage input and never NaNs', () => {
  const empty = nearestWaterSoundSource(0, 0, {});
  assert.equal(empty.riverDist, Infinity);
  assert.equal(empty.waterfallDist, Infinity);
  assert.equal(empty.waterfallId, null);
  assert.equal(empty.riverDirX, 0);
  assert.equal(empty.riverDirZ, 0);
  assert.equal(empty.waterfallDirX, 0);
  assert.equal(empty.waterfallDirZ, 0);

  assert.equal(nearestWaterSoundSource(10, 10, null).riverDist, Infinity);
  assert.equal(nearestWaterSoundSource(NaN, 0, {}).riverDist, Infinity);
  assert.equal(nearestWaterSoundSource(0, undefined, {}).waterfallDist, Infinity);
  assert.equal(nearestWaterSoundSource(0, 0).waterfallDist, Infinity);

  // 壊れた sections / 滝 / 水面は無視して Infinity を保つ。
  const broken = nearestWaterSoundSource(5, 5, {
    river: { sections: [null, { x: NaN, z: 0 }, {}] },
    waterfalls: [null, { id: 'x', x: NaN, z: 0 }],
    pond: { x: NaN, z: 0, rx: 3, rz: 2 },
    lakes: [null, {}],
  });
  assert.equal(broken.riverDist, Infinity);
  assert.equal(broken.waterfallDist, Infinity);
  assert.equal(broken.waterfallId, null);

  // 単一セクションでも安全。
  const single = nearestWaterSoundSource(0, 3, { river: { sections: [{ x: 0, z: 0 }] } });
  assert.ok(Math.abs(single.riverDist - 3) < 1e-9);
  assert.ok(Math.abs(single.riverDirZ + 1) < 1e-9, 'direction points from (0,3) toward the water at z=0');
});

test('createWaterfallVisuals builds at most 3 draw calls and never touches map.boxes', () => {
  const map = maps[600];
  const { plan } = planFor(map);
  const boxesBefore = JSON.stringify(map.boxes);
  const boxesCount = map.boxes.length;
  const scene = new T.Scene();
  const visuals = createWaterfallVisuals(T, scene, plan);
  try {
    assert.equal(JSON.stringify(map.boxes), boxesBefore, 'visuals must not mutate map.boxes');
    assert.equal(map.boxes.length, boxesCount);
    assert.ok(visuals.root, 'root group exists');
    assert.equal(scene.children.length, 1);
    assert.ok(visuals.meshes.length >= 1 && visuals.meshes.length <= 3, `draw calls: ${visuals.meshes.length}`);
    assert.equal(visuals.counts.drawCalls, visuals.meshes.length);
    assert.equal(visuals.counts.waterfalls, plan.count);
    assert.ok(visuals.counts.rocks > 0, 'mossy rocks are instanced');
    assert.equal(visuals.counts.spray, plan.count * 60);

    const kinds = visuals.meshes.map((m) => (m.isInstancedMesh ? 'instanced' : m.isPoints ? 'points' : 'mesh'));
    assert.ok(kinds.includes('instanced'), 'rocks are one InstancedMesh');
    assert.ok(kinds.includes('mesh'), 'water sheet is one Mesh');

    // 苔岩は applyHeightFog 済み（キャッシュキーに zr-height-fog が入る）。
    const rock = visuals.meshes.find((m) => m.isInstancedMesh);
    assert.ok(String(rock.material.customProgramCacheKey()).includes('zr-height-fog'), 'rocks use applyHeightFog');
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <fog_vertex>',
      fragmentShader: '#include <common>\n#include <fog_fragment>',
    };
    rock.material.onBeforeCompile(shader, null);
    assert.ok(shader.vertexShader.includes('zrFogElevation'), 'height-fog varying is injected');

    // 水膜と水しぶきは uTime / uNight を共有する ShaderMaterial。
    for (const m of visuals.meshes.filter((x) => x.material?.isShaderMaterial)) {
      assert.equal(m.material.uniforms.uTime, visuals.uniforms.uTime);
      assert.equal(m.material.uniforms.uNight, visuals.uniforms.uNight);
      assert.equal(m.material.transparent, true);
      assert.ok(
        String(m.material.vertexShader).includes('uTime') || String(m.material.fragmentShader).includes('uTime'),
        `${m.name} animates from uTime`,
      );
    }
    const spray = visuals.meshes.find((m) => m.isPoints);
    if (spray) {
      assert.ok(spray.geometry.attributes.aPhase, 'spray carries per-particle phase');
      assert.ok(spray.geometry.attributes.aDir, 'spray carries per-particle drift');
      assert.ok(spray.geometry.attributes.aSize, 'spray carries per-particle size');
    }

    // update は時刻と昼夜を反映する。
    visuals.update(0.5, { night: 0.4 });
    assert.ok(Math.abs(visuals.uniforms.uTime.value - 0.5) < 1e-9, 'uTime accumulates dt');
    assert.ok(Math.abs(visuals.uniforms.uNight.value - 0.4) < 1e-9, 'uNight follows clock.night');
    visuals.update(0.25, null, { x: 10, z: 20 });
    assert.ok(Math.abs(visuals.uniforms.uTime.value - 0.75) < 1e-9, 'uTime keeps accumulating');
    assert.ok(Math.abs(visuals.uniforms.uNight.value - 0.4) < 1e-9, 'null clock keeps the last night value');
    visuals.update(1 / 60, { darkness: 2 }, null);
    assert.equal(visuals.uniforms.uNight.value, 1, 'uNight is clamped to 0..1');
    visuals.update(NaN, {}, null);
    assert.ok(Number.isFinite(visuals.uniforms.uTime.value));
  } finally {
    visuals.dispose();
  }
  assert.equal(visuals.root.parent, null, 'dispose detaches the root');
  assert.equal(scene.children.length, 0, 'dispose leaves the parent scene clean');
  visuals.dispose(); // 二重 dispose も安全
  visuals.update(1 / 60, null, { x: 0, z: 0 }); // dispose 後の update も安全
});

test('createWaterfallVisuals is safe for empty, null, array and THREE-less input', () => {
  const scene = new T.Scene();
  const empty = createWaterfallVisuals(T, scene, { waterfalls: [] });
  assert.equal(empty.counts.drawCalls, 0);
  assert.equal(empty.meshes.length, 0);
  empty.update(1 / 60, { night: 0.5 }, { x: 0, z: 0 });
  empty.dispose();
  empty.dispose();

  const { plan } = planFor(maps[600]);
  const fromArray = createWaterfallVisuals(T, scene, plan.waterfalls.slice(0, 1));
  assert.equal(fromArray.counts.waterfalls, 1);
  assert.ok(fromArray.meshes.length >= 1 && fromArray.meshes.length <= 3);
  fromArray.dispose();
  assert.equal(scene.children.length, 0);

  const nullPlan = createWaterfallVisuals(T, null, null);
  assert.equal(nullPlan.counts.drawCalls, 0);
  assert.ok(nullPlan.root, 'a root group is still created for a null plan');
  nullPlan.update();
  nullPlan.dispose();

  const noThree = createWaterfallVisuals(null, null, plan);
  assert.equal(noThree.root, null);
  assert.equal(noThree.counts.drawCalls, 0);
  assert.equal(noThree.uniforms, null);
  noThree.update(1, null, null);
  noThree.dispose();
});
