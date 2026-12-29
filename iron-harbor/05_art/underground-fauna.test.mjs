import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../03_field/vendor/three.module.min.js';
import {forge} from './foundry.js';
import {
  buildRingbore, moveRingbore,
  RINGBORE_PALETTE, RINGBORE_FOOTPRINT, RINGBORE_WEIGHT_SEAT, RINGBORE_WEIGHT_REST
} from './underground-fauna.js';

function build() {
  const kit = forge(T);
  const material = new T.MeshStandardMaterial({vertexColors:true});
  const model = buildRingbore(kit, material);
  return {kit, material, model};
}

function close(a, b, eps = 1e-6) {
  assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
}

test('ringbore: finite compact cave creature with two open ring joints in front', () => {
  const {kit, material, model} = build();
  assert.equal(model.name, '環掘り / ground -Z');
  for (const name of [
    'ringbore.core', 'ringbore.body', 'ringbore.joint.L', 'ringbore.joint.R',
    'ringbore.ring.L', 'ringbore.ring.R', 'ringbore.arm.L', 'ringbore.arm.R',
    'ringbore.tail', 'ringbore.tail.mount', 'ringbore.tailWeight', 'ringbore.tailWeight.mesh'
  ]) assert.ok(model.getObjectByName(name), name);

  let meshes = 0, tris = 0;
  model.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    for (const attribute of Object.values(o.geometry.attributes)) {
      assert.ok(attribute.array.every(Number.isFinite), o.name + ' finite');
    }
    const box = o.geometry.boundingBox;
    assert.ok(box && box.max.distanceTo(box.min) > .02, o.name + ' non-degenerate');
  });
  assert.equal(meshes, 7, 'one batch for the body, each ring, each arm, the tail mount and the loose weight');
  assert.ok(tris > 6000 && tris < 10000, 'triangles ' + tris);

  model.updateWorldMatrix(true, true);
  const box = new T.Box3().setFromObject(model);
  const size = box.getSize(new T.Vector3());
  assert.ok(Math.abs(size.x - RINGBORE_FOOTPRINT.width) < .12, 'width ' + size.x);
  assert.ok(Math.abs(size.z - RINGBORE_FOOTPRINT.depth) < .12, 'depth ' + size.z);
  assert.ok(Math.abs(size.y - RINGBORE_FOOTPRINT.height) < .12, 'height ' + size.y);
  assert.ok(box.min.y >= -.02 && box.min.y < .05, 'feet sit on the ground');

  const body = new T.Box3().setFromObject(model.getObjectByName('ringbore.body'));
  for (const key of ['L', 'R']) {
    const ring = model.getObjectByName('ringbore.ring.' + key);
    assert.equal(ring.userData.ringJoint, true);
    const rs = ring.geometry.boundingBox.getSize(new T.Vector3());
    // A large circular open joint, not a solid ball or a second body.
    assert.ok(rs.x > .72 && rs.y > .72, key + ' ring diameter ' + rs.x + 'x' + rs.y);
    assert.ok(Math.abs(rs.x - rs.y) < .08, key + ' ring stays round');
    assert.ok(rs.z < rs.x * .5, key + ' ring is shallow ' + rs.z);
    const ringBox = new T.Box3().setFromObject(ring);
    assert.ok((key==='L' ? ringBox.min.x < body.min.x-.15 : ringBox.max.x > body.max.x+.15), key + ' ring breaks past the trunk side');
    assert.ok(ringBox.max.y > body.max.y + .02, key + ' ring rises above the roof scutes');
    const armBox = new T.Box3().setFromObject(model.getObjectByName('ringbore.arm.' + key));
    assert.ok(armBox.max.y > ringBox.max.y + .2, key + ' elbow folds high above the ring');
  }

  kit.clear();
  model.traverse(o => o.geometry?.dispose());
  material.dispose();
});

test('ringbore: bright wear, oxidised enamel and matte pits reach independent finish channels',()=>{
  const {kit,material,model}=build();
  const f=model.getObjectByName('ringbore.body').geometry.attributes.finish;
  assert.ok([...f.array].every(Number.isFinite));
  const has=(pred)=>Array.from({length:f.count},(_,i)=>i).some(i=>pred(f.getX(i),f.getY(i),f.getZ(i)));
  assert.ok(has((r,m,c)=>r<.4&&m>.7&&c<.4));
  assert.ok(has((r,m,c)=>r>.85&&m<.12&&c<.2));
  assert.ok(has((r,m,c)=>r>.7&&c>.7));
  kit.clear();
  model.traverse(o => o.geometry?.dispose());
  material.dispose();
});

test('ringbore: the tail weight is a visible loose cradle part that lifts away cleanly', () => {
  const {kit, material, model} = build();
  const tail = model.getObjectByName('ringbore.tail');
  const weight = model.getObjectByName('ringbore.tailWeight');
  const weightMesh = model.getObjectByName('ringbore.tailWeight.mesh');
  assert.equal(weight.parent, tail);
  assert.equal(weight.userData.separable, true);
  assert.equal(weightMesh.userData.separable, true);
  assert.equal(weightMesh.userData.breakPart, 'tail-weight');
  assert.equal(weight.children.length, 1, 'the weight is its own single mesh group');

  moveRingbore(model, {detached:false}, 0);
  model.updateWorldMatrix(true, true);
  const attached = new T.Vector3().setFromMatrixPosition(weight.matrixWorld);
  const attachedBox = new T.Box3().setFromObject(weight);
  assert.ok(attached.y > .9, 'weight rides high in the tail cradle ' + attached.y);
  assert.ok(attachedBox.min.y > .45, 'weight clears the ground when seated');

  moveRingbore(model, {detached:true}, .4);
  model.updateWorldMatrix(true, true);
  const loose = new T.Vector3().setFromMatrixPosition(weight.matrixWorld);
  const looseBox = new T.Box3().setFromObject(weight);
  assert.ok(loose.y < attached.y - .45, 'weight drops ' + (attached.y - loose.y));
  assert.ok(Math.hypot(loose.x - attached.x, loose.z - attached.z) > 1.0, 'weight moves to the side');
  assert.ok(looseBox.min.y > 0 && looseBox.min.y < .12, 'loose weight rests on the floor ' + looseBox.min.y);
  close(tail.rotation.x, 0);
  close(tail.rotation.y, 0);

  moveRingbore(model, {separation:.5}, 0);
  assert.ok(weight.position.y > (RINGBORE_WEIGHT_SEAT[1]+RINGBORE_WEIGHT_REST[1])*.5+.18,'lifts clear before dropping');
  moveRingbore(model,{detached:true,dig:true},2.7);
  close(weight.getWorldPosition(new T.Vector3()).distanceTo(loose),0,1e-5);
  kit.clear();
  model.traverse(o => o.geometry?.dispose());
  material.dispose();
});

test('ringbore: digging swings both arms while the idle beat stays quieter', () => {
  const {kit, material, model} = build();
  const arm = model.getObjectByName('ringbore.arm.L');
  const core = model.getObjectByName('ringbore.core');
  let idleMin = 9, idleMax = -9, digMin = 9, digMax = -9;
  for (let i = 0; i < 28; i++) {
    moveRingbore(model, {dig:false}, i * .1);
    idleMin = Math.min(idleMin, arm.rotation.x);
    idleMax = Math.max(idleMax, arm.rotation.x);
    moveRingbore(model, {dig:true}, i * .1);
    digMin = Math.min(digMin, arm.rotation.x);
    digMax = Math.max(digMax, arm.rotation.x);
  }
  assert.ok(digMax - digMin > .4, 'dig swing ' + (digMax - digMin));
  assert.ok(idleMax - idleMin < .15, 'idle swing ' + (idleMax - idleMin));
  moveRingbore(model, {dig:false}, .3);
  const idleY = core.position.y;
  moveRingbore(model, {dig:true}, .3);
  assert.ok(core.position.y < idleY - .012, 'dig beat lowers the core');
  kit.clear();
  model.traverse(o => o.geometry?.dispose());
  material.dispose();
});

test('ringbore preview: standalone local-only page wires the creature and its loose part', () => {
  const html = readFileSync(new URL('../underground-creature-preview.html', import.meta.url), 'utf8');
  const imports = [...html.matchAll(/^\s*import[^;]+from\s+['"]([^'"]+)['"]/gm)].map(m => m[1]);
  assert.deepEqual(imports, [
    './03_field/vendor/three.module.min.js',
    './05_art/foundry.js',
    './05_art/underground-fauna.js'
  ]);
  assert.doesNotMatch(html, /https?:\/\//i, 'no external URLs');
  assert.doesNotMatch(html, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|importScripts)\b/, 'no network APIs');
  assert.match(html, /id="dig"/);
  assert.match(html, /id="detach"/);
  assert.match(html, /尾錘を外す/);
  assert.match(html, /moveRingbore\(creature/);
  assert.match(html, /buildRingbore\(kit/);
});
