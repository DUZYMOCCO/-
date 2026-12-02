import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from '../../zombie-tps/vendor/three.module.min.js';

const asset = readFileSync(new URL('../assets/models/survivor.glb', import.meta.url));
const jsonEnd = 20 + asset.readUInt32LE(12);
const gltf = JSON.parse(asset.toString('utf8', 20, jsonEnd));
const binStart = jsonEnd + 8;
const byName = new Map(gltf.nodes.map((node, index) => [node.name, index]));
const parent = new Map(gltf.nodes.flatMap((node, index) => (node.children ?? []).map((child) => [child, index])));

function floats(index, components) {
  const { count, bufferView, componentType, byteOffset = 0 } = gltf.accessors[index];
  assert.equal(componentType, 5126);
  const { byteOffset: viewOffset = 0, byteStride = components * 4 } = gltf.bufferViews[bufferView];
  return Array.from({ length: count * components }, (_, i) => asset.readFloatLE(
    binStart + viewOffset + byteOffset + Math.floor(i / components) * byteStride + i % components * 4,
  ));
}

function nodeWorldMatrix(clip, time, name) {
  let index = byName.get(name);
  const result = new Matrix4();
  while (index !== undefined) {
    const node = gltf.nodes[index];
    const transform = {
      translation: new Vector3(...node.translation ?? [0, 0, 0]),
      rotation: new Quaternion(...node.rotation ?? [0, 0, 0, 1]),
      scale: new Vector3(...node.scale ?? [1, 1, 1]),
    };
    for (const { sampler, target } of clip.channels) {
      if (target.node !== index) continue;
      const { input, output } = clip.samplers[sampler];
      const rotation = target.path === 'rotation';
      const Track = rotation ? QuaternionKeyframeTrack : VectorKeyframeTrack;
      const track = new Track(target.path, floats(input, 1), floats(output, rotation ? 4 : 3));
      transform[target.path].fromArray(track.createInterpolant().evaluate(time));
    }
    result.premultiply(new Matrix4().compose(transform.translation, transform.rotation, transform.scale));
    index = parent.get(index);
  }
  return result;
}

test('survivor, distant survivor and armor share a single 512-pixel atlas and skeleton', () => {
  assert.equal(gltf.materials.length, 1);
  assert.equal(gltf.skins.length, 1);
  assert.equal(gltf.images.length, 1);
  const { bufferView } = gltf.images[0];
  const image = binStart + gltf.bufferViews[bufferView].byteOffset;
  assert.equal(asset.toString('ascii', image + 12, image + 16), 'IHDR');
  assert.equal(asset.readUInt32BE(image + 16), 512);
  assert.equal(asset.readUInt32BE(image + 20), 512);

  const vertices = {};
  for (const name of ['SurvivorNear', 'SurvivorFar', 'SurvivorArmor']) {
    const node = gltf.nodes[byName.get(name)];
    assert.equal(node.skin, 0, name);
    const { primitives } = gltf.meshes[node.mesh];
    assert.equal(primitives.length, 1, name);
    const [{ material, attributes: { POSITION } }] = primitives;
    assert.equal(material, 0, name);
    vertices[name] = gltf.accessors[POSITION].count;
  }
  assert.ok(vertices.SurvivorNear >= 3500 && vertices.SurvivorNear <= 6000);
  assert.ok(vertices.SurvivorFar < vertices.SurvivorNear * .45);
  assert.ok(vertices.SurvivorArmor < 1600);
});

test('the baked hand sockets inherit right-hand motion with no weapon-specific animated offset', () => {
  const names = ['MeleeGrip', 'GunGrip'];
  const indices = names.map((name) => byName.get(name));
  for (const index of indices) {
    assert.equal(parent.get(index), byName.get('HandR'));
    const joint = gltf.nodes[index];
    assert.ok(Math.hypot(...joint.translation) < .08);
    assert.equal(joint.rotation, undefined);
  }
  for (const clip of gltf.animations) {
    assert.ok(clip.channels.every(({ target }) => !indices.includes(target.node)), clip.name);
  }

  const swing = gltf.animations.find(({ name }) => name === 'Melee_stick_0');
  const duration = Math.max(...swing.samplers.map(({ input }) => gltf.accessors[input].max[0]));
  const windup = nodeWorldMatrix(swing, duration * .27, 'MeleeGrip');
  const contact = nodeWorldMatrix(swing, duration * .51, 'MeleeGrip');
  const center = (matrix) => new Vector3().setFromMatrixPosition(matrix);
  const tip = (matrix) => new Vector3(0, 0, -.65).applyMatrix4(matrix);
  assert.ok(center(windup).distanceTo(center(contact)) > .24);
  assert.ok(tip(windup).distanceTo(tip(contact)) > .55);
});

test('a stationary stance keeps lower hips and head even at the first animation key', () => {
  const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
  const position = (clip, name, time = 0) => new Vector3().setFromMatrixPosition(nodeWorldMatrix(clips.get(clip), time, name));
  const stand = position('Idle', 'Head');
  const crouch = position('Crouch', 'Head');
  const prone = position('Prone', 'Head');
  assert.ok(stand.y - crouch.y > .2);
  assert.ok(prone.y > .15 && prone.y < .45);
  assert.ok(Math.abs(position('Prone', 'Pelvis').z) < .15);
  assert.ok(position('Prone', 'AnkleL').z - prone.z > 1.15);
  assert.ok(position('GunAimMove', 'AnkleL', .25).distanceTo(position('GunAimMove', 'AnkleL', .75)) > .2);
});

test('lying poses (PainHold and end of Knockdown) stay grounded without floating or sinking', () => {
  const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
  const joints = ['Pelvis', 'Chest', 'Head', 'HandL', 'HandR', 'AnkleL', 'AnkleR'].filter((n) => byName.has(n));
  const checkPose = (clipName, time, maxMinY = 0.16) => {
    const clip = clips.get(clipName);
    assert.ok(clip, `missing clip ${clipName}`);
    const ys = joints.map((n) => new Vector3().setFromMatrixPosition(nodeWorldMatrix(clip, time, n)).y);
    const minY = Math.min(...ys);
    const hipsY = new Vector3().setFromMatrixPosition(nodeWorldMatrix(clip, time, 'Pelvis')).y;
    assert.ok(minY >= -0.03 && minY <= maxMinY, `${clipName}@${time}: minY=${minY.toFixed(3)} out of [-0.03, ${maxMinY}]`);
    assert.ok(hipsY <= 0.30, `${clipName}@${time}: Pelvis y=${hipsY.toFixed(3)} > 0.30`);
  };
  checkPose('PainHold', 0, 0.12);
  for (const t of [0.3, 0.6, 0.9]) checkPose('PainHold', t, 0.16);
  const kd = clips.get('Knockdown');
  const kdDur = Math.max(...kd.samplers.map(({ input }) => gltf.accessors[input].max[0]));
  checkPose('Knockdown', kdDur, 0.12);
});
