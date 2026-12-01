import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import { FRIENDLY_GIRL_GLB, createAnimeGirlMesh, loadFriendlyGirlGlb } from '../js/anime_girl.mjs';

test('friendly_girl.glb exists on disk and loadFriendlyGirlGlb resolves cleanly in Node', async () => {
  assert.ok(existsSync(new URL(FRIENDLY_GIRL_GLB, new URL('../js/anime_girl.mjs', import.meta.url))));
  const res = await loadFriendlyGirlGlb(THREE);
  assert.equal(res, null);
});

test('createAnimeGirlMesh builds an animated toon anime girl fallback', () => {
  const girl = createAnimeGirlMesh(THREE);
  assert.equal(girl.name, 'zr-anime-girl');
  assert.ok(girl.userData.head);
  assert.ok(girl.userData.armR);
  assert.ok(girl.userData.tail);
  assert.ok(girl.userData.armR.rotation.z > 2.0);
  girl.userData.disposeMats();
});
