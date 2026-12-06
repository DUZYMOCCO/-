import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mapBuilder } from '../../zombie-tps/js/map.js';
import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { buildFrontierMap, buildFrontierMapAt } from '../js/frontier_map.mjs';
import { createForestColliderIndex } from '../js/forest_layout.mjs';
import { createForestVisuals } from '../js/forest_visuals.mjs';
import { createTerrainVisuals } from '../js/terrain_mesh.mjs';
import { WATER_Y } from '../js/terrain.mjs';
import { biomeAt } from '../js/world_biomes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GLB_PATH = path.resolve(__dirname, '../assets/models/forest_trees.glb');

test('forest_trees.glb exists and stays within the 6MB WebP mobile budget', () => {
  assert.equal(fs.existsSync(GLB_PATH), true, 'forest_trees.glb must exist');
  const size = fs.statSync(GLB_PATH).size;
  assert.ok(size > 500_000 && size <= 6_500_000, `GLB size ${size} should be between 0.5MB and 6.5MB`);
});

test('frontier map integrates high-density forest layout without increasing map.boxes above 1400', () => {
  const map = buildFrontierMap(mapBuilder);
  assert.ok(map.boxes.length <= 1400, `map.boxes=${map.boxes.length} must stay <= 1400`);
  const layout = map.forestLayout;
  assert.ok(layout, 'map.forestLayout should be attached');
  assert.ok(layout.trees.length >= 380, `expected >= 380 trees, got ${layout.trees.length}`);
  // Track C 増強後（half=600 既定）の林床密度：シダ440・低木300・倒木64・ゴッドレイ88 が上限
  assert.ok(layout.ferns.length >= 400 && layout.ferns.length <= 440, `expected 400-440 ferns, got ${layout.ferns.length}`);
  assert.ok(layout.shrubs.length >= 270 && layout.shrubs.length <= 300, `expected 270-300 shrubs, got ${layout.shrubs.length}`);
  assert.ok(layout.logs.length >= 56 && layout.logs.length <= 64, `expected 56-64 fallen logs, got ${layout.logs.length}`);
  assert.ok(layout.godRays.length >= 80 && layout.godRays.length <= 88, `expected 80-88 god rays, got ${layout.godRays.length}`);

  // 東の原生林に 220 本以上が集中配置されていること
  const eastForestTrees = layout.trees.filter((t) => biomeAt(t.x, t.z).id === 'forest');
  assert.ok(eastForestTrees.length >= 220, `expected >= 220 east forest trees, got ${eastForestTrees.length}`);

  // 幹線道路・水没・急崖が完全除外されていること
  const terrain = map.terrain;
  for (const t of layout.trees) {
    assert.ok(terrain.roadDistance(t.x, t.z) >= 11.5, `tree too close to road at (${t.x}, ${t.z})`);
    assert.ok(terrain.heightAt(t.x, t.z) >= WATER_Y + 0.15, `tree underwater at (${t.x}, ${t.z})`);
    assert.ok(terrain.normalAt(t.x, t.z, 0.5).slope <= 0.72, `tree on steep cliff at (${t.x}, ${t.z})`);
  }
});

test('16m spatial hash trunk colliders block movement, rays, and stealth sightlines', () => {
  const map = buildFrontierMap(mapBuilder);
  const terrain = map.terrain;
  const sampleTree = map.forestLayout.trees.find((t) => t.trunkR >= 0.4);
  assert.ok(sampleTree, 'expected at least one large trunk');

  // 幹の中心近くに入ろうとすると外へ押し戻される
  const pushed = terrain.collide(sampleTree.x + 0.1, sampleTree.z, 0.35, sampleTree.y + 0.2);
  const distAfter = Math.hypot(pushed.x - sampleTree.x, pushed.z - sampleTree.z);
  assert.ok(distAfter >= sampleTree.trunkR + 0.34, `expected pushout >= ${sampleTree.trunkR + 0.34}, got ${distAfter}`);

  // 幹を挟んだ2点間のステルス視線切りが成立する
  const eyeY = sampleTree.y + 1.4;
  assert.equal(
    terrain.lineClear(sampleTree.x - 4, eyeY, sampleTree.z, sampleTree.x + 4, eyeY, sampleTree.z),
    false,
    'trunk should block stealth line of sight',
  );

  // 幹に向けた弾道レイがヒットする
  const hitT = terrain.rayHit(sampleTree.x - 6, eyeY, sampleTree.z, 1, 0, 0, 12);
  assert.ok(hitT > 4.5 && hitT < 6.0, `expected ray hit near trunk front (~${6 - sampleTree.trunkR}), got ${hitT}`);
});

test('forest layout is deterministic and scales cleanly across half=320/600/1000', () => {
  const a = buildFrontierMapAt(mapBuilder, 320);
  const b = buildFrontierMapAt(mapBuilder, 320);
  assert.equal(a.forestLayout.trees.length, b.forestLayout.trees.length);
  assert.deepEqual(a.forestLayout.trees[0], b.forestLayout.trees[0]);
  assert.ok(a.boxes.length <= 1400);

  const idx = createForestColliderIndex(a.forestLayout.trees);
  assert.equal(idx.count, a.forestLayout.trees.length);
  assert.equal(idx.cellSize, 16);
  // 林床密度・木漏れ日アンカーも決定論的に再現される
  assert.equal(a.forestLayout.ferns.length, b.forestLayout.ferns.length);
  assert.equal(a.forestLayout.shrubs.length, b.forestLayout.shrubs.length);
  assert.deepEqual(a.forestLayout.moteAnchors, b.forestLayout.moteAnchors);
  assert.deepEqual(a.forestLayout.forestCore, b.forestLayout.forestCore);
});

test('understory, god rays and mote anchors keep road/water/cliff exclusions and log clusters', () => {
  const map = buildFrontierMap(mapBuilder);
  const terrain = map.terrain;
  const layout = map.forestLayout;

  const checkClear = (items, label, { roadMin, waterMin, slopeMax }) => {
    assert.ok(items.length > 0, `${label} should not be empty`);
    for (const it of items) {
      assert.ok(terrain.roadDistance(it.x, it.z) >= roadMin, `${label} too close to road at (${it.x}, ${it.z})`);
      assert.ok(terrain.heightAt(it.x, it.z) >= WATER_Y + waterMin, `${label} underwater at (${it.x}, ${it.z})`);
      assert.ok(terrain.normalAt(it.x, it.z, 0.5).slope <= slopeMax, `${label} on steep cliff at (${it.x}, ${it.z})`);
    }
  };
  checkClear(layout.ferns, 'fern', { roadMin: 9.4, waterMin: 0.06, slopeMax: 0.78 });
  checkClear(layout.shrubs, 'shrub', { roadMin: 10.0, waterMin: 0.12, slopeMax: 0.74 });
  checkClear(layout.logs, 'fallen log', { roadMin: 11.8, waterMin: 0.16, slopeMax: 0.50 });
  checkClear(layout.godRays, 'god ray', { roadMin: 9.8, waterMin: 0.10, slopeMax: 0.67 });

  // 倒木まわりにシダが群生している（苔倒木と林床がつながっている）
  let nearLog = 0;
  for (const f of layout.ferns) {
    for (const lg of layout.logs) {
      if ((f.x - lg.x) ** 2 + (f.z - lg.z) ** 2 < 3.5 * 3.5) { nearLog++; break; }
    }
  }
  assert.ok(nearLog >= 16, `expected fern clusters around fallen logs, got ${nearLog}`);

  // ゴッドレイ同士は最低 12m 離れている（光の帯が重なりすぎない）
  for (let i = 0; i < layout.godRays.length; i++) {
    for (let j = i + 1; j < layout.godRays.length; j++) {
      const a = layout.godRays[i], b = layout.godRays[j];
      assert.ok((a.x - b.x) ** 2 + (a.z - b.z) ** 2 >= 12 * 12 - 1e-6, `god rays ${i}/${j} too close`);
    }
  }

  // 舞う木漏れ日粒子のアンカーはゴッドレイの根元と一致し、原生林コア領域が東にある
  assert.equal(layout.moteAnchors.length, layout.godRays.length);
  for (let i = 0; i < layout.moteAnchors.length; i++) {
    assert.equal(layout.moteAnchors[i].x, layout.godRays[i].x);
    assert.equal(layout.moteAnchors[i].z, layout.godRays[i].z);
  }
  assert.ok(layout.forestCore.x > 150, `forestCore should sit in the east forest, got x=${layout.forestCore.x}`);
  assert.ok(layout.forestCore.r >= 120 && layout.forestCore.r <= 470, `forestCore.r out of range: ${layout.forestCore.r}`);
  assert.ok(Number.isFinite(layout.forestCore.z));
});

test('ForestMotes is a single additive Points draw call that blooms by day and decays at night', () => {
  const map = buildFrontierMap(mapBuilder);
  const scene = new T.Scene();
  const vis = createForestVisuals(T, scene, map.forestLayout);

  const motes = scene.getObjectByName('Boundary Forest motes (ForestMotes)');
  assert.ok(motes?.isPoints, 'ForestMotes THREE.Points should exist');
  let pointsCount = 0;
  vis.root.traverse((o) => { if (o.isPoints) pointsCount++; });
  assert.equal(pointsCount, 1, 'ForestMotes must be exactly one Points draw call');
  const count = motes.geometry.getAttribute('position').count;
  assert.ok(count >= 180 && count <= 240, `expected 180-240 motes, got ${count}`);
  assert.equal(vis.motes.count, count);
  assert.ok(motes.material.isShaderMaterial, 'ForestMotes should use a custom ShaderMaterial');
  assert.equal(motes.material.blending, T.AdditiveBlending);
  assert.equal(motes.material.transparent, true);
  assert.equal(motes.material.depthWrite, false);

  const rays = scene.getObjectByName('Boundary Forest sunbeams');
  assert.ok(rays?.isInstancedMesh, 'god ray InstancedMesh should exist');
  assert.equal(rays.count, map.forestLayout.godRays.length);

  // 昼：粒子とゴッドレイが満ちる
  vis.update(0.016, { sunDir: [0.45, 0.65, 0.60], night: 0, sunset: 0 }, { x: 200, z: 0 });
  assert.ok(vis.uniforms.uMoteOpacity.value > 0.5, `day mote opacity ${vis.uniforms.uMoteOpacity.value}`);
  assert.ok(vis.uniforms.uRayOpacity.value > 0.1, `day ray opacity ${vis.uniforms.uRayOpacity.value}`);
  assert.equal(motes.visible, true);

  // 夕方：色温度が琥珀へ寄る
  vis.update(0.016, { sunDir: [0.70, 0.25, 0.40], night: 0, sunset: 1 }, { x: 200, z: 0 });
  assert.ok(vis.uniforms.uRayColor.value.b < 0.45, `sunset ray color b=${vis.uniforms.uRayColor.value.b}`);
  assert.ok(vis.uniforms.uMoteColor.value.b < vis.uniforms.uMoteColor.value.g, 'sunset motes should stay warm');

  // 夜：粒子もゴッドレイも静かに減衰する
  vis.update(0.016, { sunDir: [0.45, 0.65, 0.60], night: 1, sunset: 0 }, { x: 200, z: 0 });
  assert.ok(vis.uniforms.uMoteOpacity.value < 0.12, `night mote opacity ${vis.uniforms.uMoteOpacity.value}`);
  assert.ok(vis.uniforms.uRayOpacity.value < 0.02, `night ray opacity ${vis.uniforms.uRayOpacity.value}`);

  vis.dispose();
  vis.dispose();
  assert.ok(!scene.getObjectByName('Boundary Forest motes (ForestMotes)'));
});

test('forest GLSL keeps the USE_COLOR attribute guard for foliage and bark', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../js/forest_visuals.mjs'), 'utf8');
  const guards = src.split('#if !defined(USE_COLOR)').length - 1;
  assert.ok(guards >= 2, `expected >= 2 USE_COLOR guards (foliage+bark), got ${guards}`);
  assert.ok(src.includes('new T.Points('), 'ForestMotes Points construction should exist');
});

test('terrain dapple is a 3-layer shader projection with no extra draw calls', () => {
  const map = buildFrontierMap(mapBuilder);
  const vis = createTerrainVisuals(T, map, map.terrain);
  assert.ok(vis.meshes.length >= 1 && vis.meshes.length <= 2, `terrain meshes=${vis.meshes.length} (terrain + optional ribbon only)`);
  vis.update(200, 0, 0.016, { sunDir: [0.45, 0.65, 0.60], night: 0, sunset: 0.5 });
  assert.ok(vis.dappleUniforms.uDappleTime.value > 0);
  assert.ok(vis.dappleUniforms.uDappleSunset.value > 0.4);
  vis.dispose();

  const src = fs.readFileSync(path.resolve(__dirname, '../js/terrain_mesh.mjs'), 'utf8');
  assert.ok(src.includes('vec2(0.115, 0.165)'), 'large canopy dapple layer should exist');
  assert.ok(src.includes('vec2(0.30, 0.54)'), 'mid branch dapple layer should exist');
  assert.ok(src.includes('vec2(0.85, 1.55)'), 'fine leaf dapple layer should exist');
  assert.ok(!src.includes('new T.Points'), 'dapple must not add a draw call');
});
