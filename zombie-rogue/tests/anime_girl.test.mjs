import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { FRIENDLY_GIRL_GLB, createAnimeGirlMesh, loadFriendlyGirlGlb, playFriendlyIdle } from '../js/anime_girl.mjs';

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

test('the actual friendly rig lowers both arms and keeps moving through its idle loop', async () => {
  const bytes = readFileSync(new URL('../assets/models/friendly_girl.glb', import.meta.url));
  const gltf = await new GLTFLoader()
    .register(() => ({ name: 'NodeTestTexture', loadTexture: async () => new THREE.Texture() }))
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  const { scene, animations: [idle] } = gltf;
  const position = (name) => scene.getObjectByName(name).getWorldPosition(new THREE.Vector3());
  const source = new THREE.AnimationMixer(scene);
  source.clipAction(idle).play();
  source.update(0);
  const originalSpread = position('hand_l').distanceTo(position('hand_r'));
  source.stopAllAction();
  source.uncacheRoot(scene);
  const mixer = playFriendlyIdle(THREE, scene, idle);
  const first = position('head'), hand = position('hand_l');
  let headTravel = 0, handTravel = 0;
  for (let frame = 0; frame < 24; frame++) {
    for (const side of ['l', 'r']) {
      const arm = position(`hand_${side}`).sub(position(`upperarm_${side}`));
      assert.ok(arm.y < -.48, `${side} hand stays below the shoulder`);
      assert.ok(Math.abs(arm.x) < .083, `${side} arm stays close to the torso`);
    }
    assert.ok(position('hand_l').distanceTo(position('hand_r')) < originalSpread * .65);
    headTravel = Math.max(headTravel, first.distanceTo(position('head')));
    handTravel = Math.max(handTravel, hand.distanceTo(position('hand_l')));
    mixer.update(idle.duration / 24);
  }
  assert.ok(headTravel > .005 && handTravel > .005, 'breathing and hand motion stay active');
  assert.ok(first.distanceTo(position('head')) < .001 && hand.distanceTo(position('hand_l')) < .001, 'loop returns to its first pose');
});
