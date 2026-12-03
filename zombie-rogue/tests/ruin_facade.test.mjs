import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { buildWorld, disposeWorld } from '../../zombie-tps/js/world.js';
import { collideCircle, groundHeight, makeBoxIndex } from '../../zombie-tps/js/rules.js';
import { createField, stepField } from '../js/field.mjs';
import { buildFrontierMap } from '../js/frontier_map.mjs';
import { attachRuinFacades, createFacadeBatch, makeWeatheredSignAtlas } from '../js/ruin_facade.mjs';

const STORE = 'store@6,46';
const X = 6, Z = 46, H = 3.9, R = .35;
// Tests exercise real Three geometry/materials. Only the native Canvas paint target
// is substituted here; actual rasterization and lighting are checked in WebGL.
function fakeCanvas(words = []) {
  const noop = () => {};
  const ctx = Object.fromEntries('save restore translate beginPath rect clip fillRect moveTo lineTo fill'.split(' ').map(k => [k, noop]));
  ctx.createLinearGradient = () => ({ addColorStop: noop });
  ctx.fillText = value => words.push(value);
  return { getContext: () => ctx };
}
function mount(scene, map, world, words) {
  const before = globalThis.document;
  globalThis.document = { createElement: () => fakeCanvas(words) };
  try { return attachRuinFacades(T, { scene, world, map }); }
  finally { if (before === undefined) delete globalThis.document; else globalThis.document = before; }
}

const geometryLayer = (world, key) => world.meshes.find(mesh => mesh.material === world.mats[key]).geometry;
function facesFor(map, world, box) {
  const offset = map.boxes.filter(b => b.mat === box.mat).indexOf(box) * 36;
  assert.ok(offset >= 0);
  return geometryLayer(world, box.mat).index.array.slice(offset, offset + 36);
}

// Existing four-ruin map (and its physical box array) is the input, never a destination.
test('only store dispatches, with a non-emissive material per batch and no change to the 1360-box map', () => {
  assert.equal(typeof createFacadeBatch, 'function');
  assert.equal(typeof makeWeatheredSignAtlas, 'function');
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), words = [];
  const before = structuredClone(map);
  map.boxes.forEach(Object.freeze); Object.freeze(map.boxes);
  const facade = mount(scene, map, undefined, words);
  try {
    assert.deepEqual(map, before);
    assert.equal(map.boxes.length, 1360);
    assert.deepEqual(facade.root.children.map(o => o.name), [STORE]);
    assert.equal(facade.root.parent, scene);
    assert.equal(facade.includes(STORE), true);
    for (const r of map.ruins.filter(r => r.kind !== 'store')) assert.equal(facade.includes(r.id), false);
    const [store] = facade.root.children;
    assert.deepEqual(store.position.toArray(), [X, 0, Z]);
    assert.equal(map.ruins.find(r => r.id === STORE).porchLight, undefined);
    assert.ok(store.children.length > 0 && store.children.length <= 10);
    for (const mesh of store.children) {
      assert.ok(mesh.isMesh && mesh.material.isMeshStandardMaterial && !mesh.castShadow);
      assert.ok(!Array.isArray(mesh.material) && !mesh.geometry.groups.length && mesh.geometry.index.count > 0);
      assert.equal(mesh.material.emissive.getHex(), 0);
      if (mesh.material.transparent) assert.equal(mesh.material.forceSinglePass, true);
    }
    for (const text of ['境界マート', 'KYOUKAI MART', '24H', '週末特売', 'STAFF ONLY']) assert.ok(words.includes(text), text);
  } finally { facade.dispose(); }
  assert.equal(scene.children.length, 0);
  const empty = mount(scene, { ruins: [{ kind: 'warehouse', id: 'other' }, { kind: 'constructor', id: 'bad' }] });
  assert.equal(empty.root.parent, null);
  empty.dispose();
});

test('legacy glowing lamps, solid glazing and old register are hidden only in the store render indices', () => {
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), texture = new T.Texture();
  const textures = Object.fromEntries([...new Set([...map.boxes.map(b => b.mat), 'grass'])].map(key => [key, texture]));
  const world = buildWorld(scene, map, textures, { shadows: false });
  const storeLamps = map.boxes.filter(b => b.mat === 'light' && b.minX >= 0 && b.maxX <= 12 && b.minZ >= 41.5 && b.maxZ <= 50.5);
  const frontGlass = map.boxes.filter(b => b.mat === 'glass' && b.maxZ === 50.5 && b.minX >= 3 && b.maxX <= 9);
  const counter = map.boxes.find(b => b.mat === 'metal' && b.minX === 7.4 && b.maxX === 9.6 && b.maxY === .95);
  const officeLamp = map.boxes.find(b => b.mat === 'light' && b.minX < -20 && b.minZ > -9 && b.maxZ < 1);
  assert.equal(storeLamps.length, 6); assert.equal(frontGlass.length, 6);
  assert.ok(counter?.collide && officeLamp);
  const oldFaces = new Map([...storeLamps, ...frontGlass, counter, officeLamp].map(b => [b, facesFor(map, world, b)]));
  const colliders = map.boxes.filter(b => b.collide), before = JSON.stringify(map.boxes, (key, value) => key.startsWith('_') ? undefined : value);
  const facade = mount(scene, map, world);
  try {
    for (const b of [...storeLamps, ...frontGlass, counter]) assert.equal(new Set(facesFor(map, world, b)).size, 1);
    assert.deepEqual(facesFor(map, world, officeLamp), oldFaces.get(officeLamp));
    assert.deepEqual(map.boxes.filter(b => b.collide), colliders);
    assert.equal(JSON.stringify(map.boxes, (key, value) => key.startsWith('_') ? undefined : value), before);
  } finally { facade.dispose(); }
  for (const [b, indices] of oldFaces) assert.deepEqual(facesFor(map, world, b), indices);
  disposeWorld(scene, world);
  texture.dispose();
});

test('destroy disposes the store geometry, materials and shared atlas once', () => {
  const scene = new T.Scene(), facade = mount(scene, buildFrontierMap(mapBuilder));
  const meshes = facade.root.children[0].children;
  const resources = new Set(meshes.flatMap(mesh => [mesh.geometry, mesh.material, mesh.material.map]).filter(Boolean));
  assert.equal([...resources].filter(r => r.isCanvasTexture).length, 1);
  const events = new Map([...resources].map(r => [r, 0]));
  for (const r of resources) r.addEventListener('dispose', () => events.set(r, events.get(r) + 1));
  facade.dispose(); facade.dispose();
  assert.equal(facade.root.parent, null);
  assert.equal(facade.includes(STORE), false);
  for (const count of events.values()) assert.equal(count, 1);
});

test('engine walking paths, player clearance and all three loot pickups still work', () => {
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), facade = mount(scene, map);
  scene.updateMatrixWorld(true);
  const meshes = facade.root.children[0].children;
  const col = makeBoxIndex(map.boxes.filter(b => b.collide && !b.barrier), map.half);
  const store = map.ruins.find(r => r.id === STORE);
  const point = (x, z, y = 0) => ({ x: X + x, y, z: Z + z });
  const routes = [
    [point(0, 6.4), point(0, 2.3), point(-2.6, .5, .06)],
    [point(0, 6.4), point(0, -1.28), point(4.2, -1.28), point(4.2, -2.6, .06)],
    [point(6.84, -5.0), point(6.84, 3.55, H), point(4.85, 3.55, H), point(4.85, 1.3, H), point(1, -2.2, H)],
  ];
  const ray = new T.Raycaster();
  const up = new T.Vector3(0, 1, 0);
  try {
    // The 2.8m+ entry gap is not just a painted pane, and both glass wings have a real open area.
    for (const dx of [-2.66, -1.92, 0, 1.91, 2.67]) {
      ray.set(new T.Vector3(X + dx, 1.77, Z + 5.1), new T.Vector3(0, 0, -1)); ray.far = .85;
      assert.equal(ray.intersectObjects(meshes, false).length, 0, `storefront has a sightline at ${dx}`);
    }
    for (const [i, route] of routes.entries()) {
      let { x, y, z } = route[0];
      for (const end of route.slice(1)) {
        const span = Math.hypot(end.x - x, end.z - z);
        const n = Math.ceil(span / .12), dx = (end.x - x) / n, dz = (end.z - z) / n;
        const forward = new T.Vector3(dx, 0, dz).normalize(), sideways = new T.Vector3().crossVectors(forward, up);
        for (let s = 0; s < n; s++) {
          const tx = x + dx, tz = z + dz;
          const move = collideCircle(tx, tz, R, y, col);
          assert.ok(Math.hypot(move.x - tx, move.z - tz) < 1e-6, `physics blocked at ${tx}, ${tz}`);
          for (const h of [.33, .9, 1.55]) for (const offset of [-R, 0, R]) {
            ray.set(new T.Vector3(x, y + h, z).addScaledVector(sideways, offset), forward);
            ray.far = Math.hypot(dx, dz);
            assert.equal(ray.intersectObjects(meshes, false).length, 0, `facade blocks route ${i} at ${tx}, ${y + h}, ${tz}`);
          }
          ({ x, z } = move); y = groundHeight(x, z, R, y + .001, col);
        }
        assert.ok(Math.abs(y - end.y) < .061, `expected floor ${end.y}, reached ${y}`);
      }
      const stash = store.loot[i], destination = route.at(-1);
      assert.deepEqual([stash.x, stash.y, stash.z], [destination.x, i === 2 ? H : 0, destination.z]);
      const f = createField(map), g = { pos: { x, y, z }, kills: 0, hp: 100, maxHp: 100, zombies: [] };
      const stock = () => [f.stock.parts, f.stock.scrap, f.stock.meds ?? 0, f.stock.food ?? 0];
      const initial = stock();
      assert.equal(stash.ready, 0, 'attachment does not start any cooldown');
      if (i === 2) {
        g.pos.y = .06;
        stepField(f, g, .1, () => .99);
        assert.deepEqual(stock(), initial, 'no roof pickup from the lower floor');
        g.pos.y = y;
      }
      stepField(f, g, .1, () => .99);
      assert.match(f.message, new RegExp(stash.label));
      assert.ok(stash.ready > f.time, 'existing pickup starts its cooldown');
      assert.deepEqual(stock(), initial.map((v, j) => v + [2, 3, 1, 2][j]));
      stepField(f, g, .1, () => .99);
      assert.deepEqual(stock(), initial.map((v, j) => v + [2, 3, 1, 2][j]), 'no duplicate reward before cooldown');
    }
  } finally { facade.dispose(); }
});
