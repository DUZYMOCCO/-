import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { createPipeGunSupport, createPipeGunVisuals, PIPE_RIFLE_GRIP_OFFSET } from '../js/pipe_gun_visuals.mjs';
import { playerClip } from '../js/actor_scene.mjs';

test('standing long guns use dedicated still and moving clips while the revolver keeps GunAim', () => {
  const pick = (id, amount, stance = 'stand') => playerClip(stance, true, null, amount, null, null, id);
  for (const id of ['pipe_shotgun', 'shotgun', 'rifle', 'smg', 'sniper']) {
    assert.equal(pick(id, 0), 'RifleAim', id);
    assert.equal(pick(id, .08), 'RifleAim', id);
    assert.equal(pick(id, .09), 'RifleAimMove', id);
    assert.equal(pick(id, .9, 'crouch'), 'Crouch', id);
    assert.equal(pick(id, .9, 'prone'), 'Prone', id);
  }
  for (const id of ['pipe_pistol', 'pistol', 'magnum', 'crossbow']) {
    assert.equal(pick(id, 0), 'GunAim', id);
    assert.equal(pick(id, .9), 'GunAim', id);
  }
});

const bytes = readFileSync(new URL('../assets/models/pipe_guns.glb', import.meta.url));
const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
const nodes = new Map(doc.nodes.map((node) => [node.name, node]));
const models = [
  ['PipeRevolver', 'Muzzle_Revolver', .078, -.305, 4000],
  ['PipeRifle', 'Muzzle_Rifle', .081, -.756, 6000],
];

async function readScene() {
  const asset = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
  const { scene } = await new GLTFLoader().parseAsync(asset, '');
  return scene;
}

test('the single GLB stays under 300 KB and each prop requires one draw', () => {
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.ok(bytes.length <= 300_000);
  assert.equal(doc.nodes.length, 4);
  assert.equal(doc.scenes[doc.scene].nodes.length, 2);
  assert.equal(doc.meshes.length, 2);
  assert.equal(doc.materials.length, 1);
  assert.equal(doc.images?.length ?? 0, 0);
  for (const [name, , , , limit] of models) {
    const { primitives } = doc.meshes[nodes.get(name).mesh];
    assert.equal(primitives.length, 1, `${name} should require only one draw`);
    const [{ attributes, indices, material }] = primitives;
    assert.equal(material, 0);
    assert.equal(doc.accessors[attributes.NORMAL].normalized, true);
    assert.equal(doc.accessors[attributes.COLOR_0].normalized, true);
    const count = doc.accessors[indices].count;
    assert.ok(count > 0 && count % 3 === 0 && count / 3 <= limit);
  }
});

test('both props seat their painted grip at the origin and place a -Z muzzle on the front face', async () => {
  const scene = await readScene();
  for (const [name, markerName, boreY, tipZ] of models) {
    const model = scene.getObjectByName(name);
    const marker = model.getObjectByName(markerName);
    const minZ = new THREE.Box3().setFromObject(model).min.z;
    assert.deepEqual(model.position.toArray(), [0, 0, 0]);
    assert.deepEqual(model.quaternion.toArray(), [0, 0, 0, 1]);
    assert.deepEqual(model.scale.toArray(), [1, 1, 1]);
    assert.deepEqual(marker.quaternion.toArray(), [0, 0, 0, 1]);
    assert.ok(marker.position.z < 0 && Math.abs(marker.position.z - tipZ) < .001);
    assert.ok(Math.abs(minZ - marker.position.z) < .0001);
    assert.ok(Math.abs(marker.position.x) < .0001 && Math.abs(marker.position.y - boreY) < .0001);
    // Check real grip vertices on both sides of the socket, not just the node transform.
    const positions = model.geometry.attributes.position;
    const range = new THREE.Box3();
    for (let i = 0; i < positions.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(positions, i);
      if (Math.abs(p.y) < .019 && Math.abs(p.z) < .031) range.expandByPoint(p);
    }
    assert.ok(range.min.x < -.018 && range.max.x > .018);
    assert.ok(range.min.z < -.020 && range.max.z > .020);
  }
});

test('only exact Tier 2 IDs replace stock, and switching or disposal restores the host muzzle', async () => {
  const scene = await readScene();
  const rig = new THREE.Group();
  const makeStock = (z) => {
    const group = new THREE.Group(), muzzle = new THREE.Object3D();
    group.add(muzzle); rig.add(group); muzzle.position.set(0, .02, z);
    return { group, muzzle, rest: muzzle.position.clone() };
  };
  const pistol = makeStock(-.16), shotgun = makeStock(-.7);
  const visuals = createPipeGunVisuals(scene);
  rig.add(visuals.root);
  const revolver = scene.getObjectByName('PipeRevolver');
  const rifle = scene.getObjectByName('PipeRifle');
  assert.equal(visuals.sync('pipe_pistol', 'pistol', pistol), true);
  assert.equal(revolver.visible, true);
  assert.equal(rifle.visible, false);
  rig.position.z = .055;
  rig.rotation.x = .16;
  const point = (obj) => obj.getWorldPosition(new THREE.Vector3());
  assert.ok(point(pistol.muzzle).distanceTo(point(revolver.getObjectByName('Muzzle_Revolver'))) < 1e-6);
  assert.equal(visuals.sync('pipe_shotgun', 'shotgun', shotgun), true);
  assert.equal(revolver.visible, false);
  assert.equal(rifle.visible, true);
  assert.ok(pistol.muzzle.position.equals(pistol.rest));
  assert.equal(visuals.sync('shotgun', 'shotgun', shotgun), false);
  assert.equal(rifle.visible, false);
  assert.ok(shotgun.muzzle.position.equals(shotgun.rest));
  assert.equal(visuals.sync('pipe_shotgun', 'pistol', pistol), false);
  assert.equal(visuals.sync(null, 'pistol', pistol), false);
  const counts = [0, 0, 0];
  assert.equal(revolver.material, rifle.material);
  revolver.material.addEventListener('dispose', () => counts[0]++);
  revolver.geometry.addEventListener('dispose', () => counts[1]++);
  rifle.geometry.addEventListener('dispose', () => counts[2]++);
  visuals.sync('pipe_shotgun', 'shotgun', shotgun);
  visuals.dispose();
  visuals.dispose();
  assert.equal(scene.parent, null);
  assert.ok(shotgun.muzzle.position.equals(shotgun.rest));
  assert.deepEqual(counts, [1, 1, 1]);
});

test('PipeRifle stays seated when pitched and keeps both wrists without stretching the rig', async () => {
  const survivor = readFileSync(new URL('../assets/models/survivor.glb', import.meta.url));
  const loader = new GLTFLoader().register(() => ({ name: 'TestTexture', loadTexture: async () => new THREE.Texture() }));
  const { scene, animations } = await loader.parseAsync(
    survivor.buffer.slice(survivor.byteOffset, survivor.byteOffset + survivor.byteLength), '');
  const mixer = new THREE.AnimationMixer(scene);
  scene.rotation.y = .91;
  scene.position.set(3.7, .18, -2.3);
  const rig = new THREE.Group();
  const socket = scene.getObjectByName('GunGrip');
  socket.add(rig);
  const support = createPipeGunSupport(THREE, scene);
  const point = (obj) => obj.getWorldPosition(new THREE.Vector3());
  const basis = (obj) => obj.getWorldQuaternion(new THREE.Quaternion()).normalize();
  const actorBasis = basis(scene);
  const arms = ['L', 'R'].map((side) => ['Arm', 'Elbow', 'Hand'].map((name) => scene.getObjectByName(name + side)));
  const armLengths = () => arms.flatMap(([arm, elbow, hand]) => [
    point(arm).distanceTo(point(elbow)), point(elbow).distanceTo(point(hand)),
  ]);
  const xAxis = new THREE.Vector3(1, 0, 0);
  const chest = scene.getObjectByName('Chest');
  const butt = new THREE.Vector3(0, -.039, .341);
  const muzzle = new THREE.Vector3(...nodes.get('Muzzle_Rifle').translation);
  const mesh = scene.getObjectByName('SurvivorNear');
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const leftHand = mesh.skeleton.bones.indexOf(arms[0][2]);
  const palmVertices = [];
  for (let i = 0; i < skinIndex.count; i++) {
    if ([0, 1, 2, 3].some((k) => skinIndex.getComponent(i, k) === leftHand && skinWeight.getComponent(i, k) > .99)) {
      palmVertices.push(i);
    }
  }
  assert.ok(palmVertices.length > 0);
  const local = new THREE.Vector3();
  const variants = [
    ['pipe_pistol', 'GunAim', [-.058, -.064, .012]],
    ['pipe_shotgun', 'RifleAim', [-.018, -.037, -.230]],
    ['pipe_shotgun', 'RifleAimMove', [-.018, -.037, -.230]],
  ];
  for (const [id, clip, xyz] of variants) {
    support.reset();
    mixer.stopAllAction();
    const animation = animations.find(({ name }) => name === clip);
    mixer.clipAction(animation).play();
    const rifle = id === 'pipe_shotgun';
    for (let i = 0; i < (rifle ? 24 : 1); i++) {
      for (const pitch of rifle ? [-1, -.35, 0, .55, 1.1] : [0]) {
        support.reset();
        mixer.setTime(rifle ? animation.duration * (i + .5) / 24 : .32);
        const before = armLengths();
        const leftBasis = basis(arms[0][2]);
        const pitchQ = new THREE.Quaternion().setFromAxisAngle(xAxis, pitch);
        const expectedAim = actorBasis.clone().multiply(pitchQ);
        const inverse = basis(socket).invert();
        rig.quaternion.copy(inverse).multiply(expectedAim);
        rig.position.set(0, 0, 0);
        const expectedButt = chest.worldToLocal(butt.clone().add(new THREE.Vector3(...PIPE_RIFLE_GRIP_OFFSET))
          .applyQuaternion(actorBasis).add(point(socket)));
        support.update(rig, id, actorBasis);
        const label = `${id}/${clip} sample ${i} pitch ${pitch}`;
        const gap = point(arms[0][2]).distanceTo(rig.localToWorld(new THREE.Vector3(...xyz)));
        assert.ok(gap < 1e-5, `${label}: left wrist gap ${gap}m`);
        assert.ok(armLengths().every((length, n) => Math.abs(length - before[n]) < 1e-5), label);
        const tilt = expectedAim.clone().multiply(actorBasis.clone().invert());
        assert.ok(basis(arms[0][2]).angleTo(leftBasis.premultiply(tilt).normalize()) < 1e-5, label);
        if (rifle) {
          assert.ok(rig.localToWorld(butt.clone()).distanceTo(chest.localToWorld(expectedButt)) < 1e-5, `${label}: butt drift`);
          assert.ok(point(arms[1][2]).distanceTo(point(rig)) < .04, `${label}: right wrist detached`);
          const bore = rig.localToWorld(muzzle.clone()).sub(rig.localToWorld(new THREE.Vector3(0, muzzle.y, 0))).normalize();
          assert.ok(bore.distanceTo(new THREE.Vector3(0, 0, -1).applyQuaternion(expectedAim)) < 1e-5, label);
          scene.updateMatrixWorld(true);
          let woodGap = Infinity;
          for (const vertex of palmVertices) {
            mesh.getVertexPosition(vertex, local);
            const { x, y, z } = rig.worldToLocal(mesh.localToWorld(local));
            if (z < -.097 && z > muzzle.z) {
              assert.ok(Math.hypot(x, y - muzzle.y) > .024, `${label}: left fingers intersect barrel`);
            }
            assert.ok(Math.abs(x) > .027 || y < -.097 || y > .022 || z < -.184 || z > -.104,
              `${label}: left fingers intersect magazine`);
            if (Math.abs(x) <= .027 && z >= -.436 && z <= -.221) woodGap = Math.min(woodGap, Math.abs(y - .002));
          }
          assert.ok(woodGap < .008, `${label}: palm misses wooden fore-end`);
        }
      }
    }
  }
});
