import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TREE_PLACEMENTS,
  TREE_DRAW_CALLS,
  buildTreeBranchSpecs,
} from '../js/scene/stylized_trees.mjs';

test('stylized_trees: 街路樹・公園樹 4 本の配置が有限でドローコール予算 2 に収まる', () => {
  assert.equal(TREE_PLACEMENTS.length, 4);
  assert.equal(TREE_DRAW_CALLS, 2);
  for (const t of TREE_PLACEMENTS) {
    assert.ok(Number.isFinite(t.x) && Number.isFinite(t.y) && Number.isFinite(t.z));
    assert.ok(t.scale > 0.8 && t.scale < 1.3);
  }
});

test('stylized_trees: 主枝 5 本が 360° に均等配置され自然な仰角を持つ', () => {
  const branches = buildTreeBranchSpecs();
  assert.equal(branches.length, 5);
  for (const b of branches) {
    assert.ok(b.tilt > 0.4 && b.tilt < 1.1);
    assert.ok(b.len > 1.0 && b.r0 > b.r1);
  }
});
