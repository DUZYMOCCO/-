import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import { meleeVisualProgress, playerClip } from '../js/actor_scene.mjs';
import { MELEE_COMBOS } from '../js/melee_combos.mjs';
import { buildMeleeVisuals } from '../js/melee_visuals.mjs';

function readGlb(name) {
  const asset = readFileSync(new URL(`../assets/models/${name}.glb`, import.meta.url));
  assert.equal(asset.toString('ascii', 0, 4), 'glTF');
  assert.equal(asset.readUInt32LE(4), 2);
  assert.equal(asset.readUInt32LE(8), asset.length);
  assert.equal(asset.toString('ascii', 16, 20), 'JSON');
  return { bytes: asset.length, json: JSON.parse(asset.subarray(20, 20 + asset.readUInt32LE(12)).toString('utf8')) };
}

test('the actor selects every baked melee action on the existing combo timeline', () => {
  const { json } = readGlb('survivor');
  const clips = new Set(json.animations.map(({ name }) => name));
  for (const name of ['Idle', 'Walk', 'Run', 'Crouch', 'Prone', 'GunAim', 'HumanAttack', 'ZombieWalk', 'ZombieAttack']) {
    assert.ok(clips.has(name), name);
  }
  for (const [weaponId, { steps }] of Object.entries(MELEE_COMBOS)) {
    for (let step = 0; step < steps.length; step++) {
      const clip = playerClip('stand', false, { swinging: true, progress: .51, weaponId, step }, 0);
      const family = ['bat','katana'].includes(weaponId) && step<3 ? 'Melee_Precision' : ['stick','hammer'].includes(weaponId) ? 'Melee_Weighted' : 'Melee';
      assert.equal(clip, `${family}_${weaponId}_${step}`);
      assert.ok(clips.has(clip), clip);
    }
  }
  assert.equal(playerClip('stand', true, null, 1), 'GunAim');
  assert.equal(playerClip('crouch', false, null, .2), 'Crouch');
  assert.equal(playerClip('prone', false, null, 0), 'Prone');
  assert.equal(playerClip('stand', false, null, 0), 'Idle');
  assert.equal(playerClip('stand', false, null, .4), 'Walk');
  assert.equal(playerClip('stand', false, null, 1), 'Run');
});

test('melee reaches baked contact at the host hit phase and runs through recovery', () => {
  for (const hitAt of [.4, .45, .6]) {
    assert.equal(meleeVisualProgress(-.1, hitAt), 0);
    assert.equal(meleeVisualProgress(hitAt / 2, hitAt), .25);
    assert.equal(meleeVisualProgress(hitAt, hitAt), .5);
    assert.ok(Math.abs(meleeVisualProgress((hitAt + 1) / 2, hitAt) - .75) < 1e-9);
    assert.equal(meleeVisualProgress(1.1, hitAt), 1);
  }
});

test('offline survivor data is a self-contained indexed four-weight GLB within the asset budget', () => {
  const { bytes, json } = readGlb('survivor');
  assert.ok(bytes < 5_000_000);
  assert.equal(json.buffers.length, 1);
  assert.equal(json.buffers[0].uri, undefined);
  assert.ok(json.images.length > 0);
  assert.ok(json.images.every((image) => Number.isInteger(image.bufferView)));
  assert.ok(json.skins.every((skin) => skin.joints.length <= 64));
  const primitives = json.meshes.flatMap((mesh) => mesh.primitives);
  const skinned = primitives.filter((primitive) => 'JOINTS_0' in primitive.attributes);
  assert.ok(skinned.length > 0);
  for (const primitive of skinned) {
    const attributes = primitive.attributes;
    assert.ok(Number.isInteger(primitive.indices));
    assert.equal(json.accessors[attributes.JOINTS_0].type, 'VEC4');
    assert.equal(json.accessors[attributes.WEIGHTS_0].type, 'VEC4');
    assert.equal(attributes.JOINTS_1, undefined);
    assert.ok(Number.isInteger(attributes.NORMAL));
  }
  const self = {};
  vm.runInNewContext(readFileSync(new URL('../sw-assets.js', import.meta.url), 'utf8'), { self });
  const { files } = self.GAME_ASSETS['zombie-rogue'];
  for (const path of ['assets/models/survivor.glb', 'js/survivor_visuals.mjs', 'js/render_profile.mjs',
    'js/melee_visuals.mjs', 'js/actor_scene.mjs', 'js/environment_surfaces.mjs', 'js/surface_atlas.mjs']) {
    assert.ok(files.includes(path), path);
  }
});

test('each weapon is one merged draw with its handle centred on the hand socket', () => {
  const weapons = buildMeleeVisuals(THREE);
  try {
    assert.deepEqual(Object.keys(weapons.meshes), Object.keys(MELEE_COMBOS));
    for (const mesh of Object.values(weapons.meshes)) {
      assert.deepEqual(mesh.position.toArray(), [0, 0, 0]);
      assert.equal(mesh.geometry.groups.length, 0);
      mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox;
      assert.ok(min.z < -.55 && max.z > .06 && max.z < .18, mesh.name);
    }
  } finally { weapons.dispose(); }
});
