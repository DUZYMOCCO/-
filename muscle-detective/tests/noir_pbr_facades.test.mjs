import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { NOIR_PBR_TEXTURES, NOIR_FACADE_SPECS } from '../js/scene/noir_pbr_facades.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

test('ノワール PBR テクスチャ全 10 枚（カラー5＋法線5）が実在しモバイル容量予算内に収まる', () => {
  assert.equal(NOIR_PBR_TEXTURES.length, 10);
  let totalBytes = 0;
  for (const rel of NOIR_PBR_TEXTURES) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `missing texture: ${rel}`);
    const sz = fs.statSync(abs).size;
    assert.ok(sz > 10_000 && sz < 350_000, `unexpected texture size for ${rel}: ${sz}`);
    totalBytes += sz;
  }
  assert.ok(totalBytes < 2_200_000, `total PBR textures should stay under 2.2MB, got ${totalBytes}`);
});

test('探偵事務所のノワール PBR ファサードは 1F ドア開口（y < 3.35m）を塞がない', () => {
  const office = NOIR_FACADE_SPECS.find((s) => s.id === 'office_2f');
  assert.ok(office, 'office_2f spec must exist');
  const bottomY = office.y - office.h / 2;
  assert.ok(bottomY >= 3.35, `office_2f bottomY (${bottomY}) must stay above 1F doorway`);
});
