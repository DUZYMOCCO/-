import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import { createAnimeGirlMesh } from '../js/anime_girl.mjs';

test('createAnimeGirlMesh builds an animated toon anime girl with head, waving arm and ponytail', () => {
  const girl = createAnimeGirlMesh(THREE);
  assert.equal(girl.name, 'zr-anime-girl');
  assert.ok(girl.userData.head);
  assert.ok(girl.userData.armR);
  assert.ok(girl.userData.tail);
  // Tポーズではなく右腕を上げて挨拶、左腕は下げている
  assert.ok(girl.userData.armR.rotation.z > 2.0);
  girl.userData.disposeMats();
});
