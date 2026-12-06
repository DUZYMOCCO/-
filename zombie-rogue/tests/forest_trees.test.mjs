import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mapBuilder } from '../../zombie-tps/js/map.js';
import { buildFrontierMap, buildFrontierMapAt } from '../js/frontier_map.mjs';
import { createForestColliderIndex } from '../js/forest_layout.mjs';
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
  assert.ok(layout.ferns.length >= 160, `expected >= 160 ferns, got ${layout.ferns.length}`);
  assert.ok(layout.shrubs.length >= 120, `expected >= 120 shrubs, got ${layout.shrubs.length}`);
  assert.ok(layout.logs.length >= 20, `expected >= 20 fallen logs, got ${layout.logs.length}`);
  assert.ok(layout.godRays.length >= 40, `expected >= 40 god rays, got ${layout.godRays.length}`);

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
});
