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
const OFFICE = 'office@-24,-4';
const APARTMENT = 'apartment@56,-2';
const WAREHOUSE = 'warehouse@-68,-6';
const DISPATCHED = [OFFICE, STORE, APARTMENT, WAREHOUSE];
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

// A fully dark ruin: no emissive material, no extra Light, no shadow pass, one draw per material.
function assertDarkFacade(building, maxDraws) {
  assert.ok(building.children.length > 0 && building.children.length <= maxDraws, `${building.name} draws`);
  for (const mesh of building.children) {
    assert.ok(mesh.isMesh && mesh.material.isMeshStandardMaterial && !mesh.castShadow);
    assert.ok(!Array.isArray(mesh.material) && !mesh.geometry.groups.length && mesh.geometry.index.count > 0);
    assert.equal(mesh.material.emissive.getHex(), 0);
    assert.equal(mesh.material.emissiveIntensity ?? 0, 1, 'no additive glow on a black emissive');
    if (mesh.material.transparent) assert.equal(mesh.material.forceSinglePass, true);
  }
  const lights = [];
  building.traverse(o => { if (o.isLight) lights.push(o); });
  assert.deepEqual(lights, [], `${building.name} adds no light source`);
}

// Existing four-ruin map (and its physical box array) is the input, never a destination.
test('office, store, apartment and warehouse dispatch, each dark with a non-emissive material per batch and no change to the 1360-box map', () => {
  assert.equal(typeof createFacadeBatch, 'function');
  assert.equal(typeof makeWeatheredSignAtlas, 'function');
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), words = [];
  const before = structuredClone(map);
  map.boxes.forEach(Object.freeze); Object.freeze(map.boxes);
  const facade = mount(scene, map, undefined, words);
  try {
    assert.deepEqual(map, before);
    assert.equal(map.boxes.length, before.boxes.length);
    assert.ok(map.boxes.length > 900 && map.boxes.length <= 1400);
    assert.deepEqual(facade.root.children.map(o => o.name), DISPATCHED);
    assert.equal(facade.root.parent, scene);
    for (const id of DISPATCHED) assert.equal(facade.includes(id), true);
    for (const r of map.ruins.filter(r => !DISPATCHED.includes(r.id))) assert.equal(facade.includes(r.id), false);
    const [office, store, apartment, warehouse] = facade.root.children;
    assert.deepEqual(store.position.toArray(), [X, 0, Z]);
    assert.deepEqual(office.position.toArray(), [-24, 0, -4]);
    assert.deepEqual(apartment.position.toArray(), [56, 0, -2]);
    assert.deepEqual(warehouse.position.toArray(), [-68, 0, -6]);
    for (const id of DISPATCHED) assert.equal(map.ruins.find(r => r.id === id).porchLight, undefined);
    assertDarkFacade(office, 8);
    assertDarkFacade(store, 10);
    assertDarkFacade(apartment, 8);
    assertDarkFacade(warehouse, 8);
    for (const text of ['境界マート', 'KYOUKAI MART', '24H', '週末特売', 'STAFF ONLY']) assert.ok(words.includes(text), text);
    for (const text of ['境界開発ビル', 'KYOUKAI BLDG', 'フロア案内', '立入禁止', '非常口']) assert.ok(words.includes(text), text);
    for (const text of ['境界ハイツ', 'KYOUKAI HEIGHTS', '集合ポスト', '101', '102', '201', '202', '社宅カレンダー'])
      assert.ok(words.includes(text), text);
    for (const text of ['第2整備倉庫', 'NO.2 DEPOT', 'BAY-2', '整備ピット', '安全第一', 'ヘルメット', '関係者以外'])
      assert.ok(words.includes(text), text);
  } finally { facade.dispose(); }
  assert.equal(scene.children.length, 0);
  const empty = mount(scene, { ruins: [{ kind: 'constructor', id: 'bad' }, { kind: 'ishigaki', id: 'worse' }] });
  assert.equal(empty.root.parent, null);
  empty.dispose();
});

test('legacy glowing lamps, solid glazing and old register are hidden only in the four ruin render indices', () => {
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), texture = new T.Texture();
  const textures = Object.fromEntries([...new Set([...map.boxes.map(b => b.mat), 'grass'])].map(key => [key, texture]));
  const world = buildWorld(scene, map, textures, { shadows: false });
  const storeLamps = map.boxes.filter(b => b.mat === 'light' && b.minX >= 0 && b.maxX <= 12 && b.minZ >= 41.5 && b.maxZ <= 50.5);
  const frontGlass = map.boxes.filter(b => b.mat === 'glass' && b.maxZ === 50.5 && b.minX >= 3 && b.maxX <= 9);
  const counter = map.boxes.find(b => b.mat === 'metal' && b.minX === 7.4 && b.maxX === 9.6 && b.maxY === .95);
  const officeLamps = map.boxes.filter(b => b.mat === 'light' && b.minX >= -31 && b.maxX <= -17 && b.minZ >= -9.5 && b.maxZ < 1.5);
  const officeGlass = map.boxes.filter(b => b.mat === 'glass' && !b.collide && b.minX >= -31 && b.maxX <= -17 && b.minZ >= -9.6 && b.maxZ <= 1.6);
  const apartmentLamps = map.boxes.filter(b => b.mat === 'light' && b.minX >= 48 && b.maxX <= 64 && b.minZ >= -10 && b.maxZ <= 8);
  const apartmentGlass = map.boxes.filter(b => b.mat === 'glass' && !b.collide && b.minX >= 48 && b.maxX <= 64 && b.minZ >= -10 && b.maxZ <= 8);
  const warehouseLamps = map.boxes.filter(b => b.mat === 'light' && b.minX >= -76 && b.maxX <= -60 && b.minZ >= -12 && b.maxZ <= 0);
  const warehouseGlass = map.boxes.filter(b => b.mat === 'glass' && !b.collide && b.minX >= -76 && b.maxX <= -60 && b.minZ >= -12 && b.maxZ <= 0);
  // Untouched control: a map lamp drawn well outside all four ruins (the radio tower beacon).
  const controlLamp = map.boxes.find(b => b.mat === 'light' && b.minX > -60 && b.maxX < -45 && b.minZ > 40 && b.maxZ < 48);
  assert.equal(storeLamps.length, 6); assert.equal(frontGlass.length, 6);
  assert.equal(officeLamps.length, 12); assert.ok(officeGlass.length > 0);
  assert.equal(apartmentLamps.length, 8); assert.ok(apartmentGlass.length > 0);
  assert.equal(warehouseLamps.length, 6); assert.equal(warehouseGlass.length, 12);
  assert.ok(counter?.collide && controlLamp);
  const hidden = [...storeLamps, ...frontGlass, counter, ...officeLamps, ...officeGlass,
    ...apartmentLamps, ...apartmentGlass, ...warehouseLamps, ...warehouseGlass];
  const oldFaces = new Map([...hidden, controlLamp].map(b => [b, facesFor(map, world, b)]));
  const colliders = map.boxes.filter(b => b.collide), before = JSON.stringify(map.boxes, (key, value) => key.startsWith('_') ? undefined : value);
  const facade = mount(scene, map, world);
  try {
    for (const b of hidden) {
      assert.equal(new Set(facesFor(map, world, b)).size, 1, `${b.mat} @ ${b.minX},${b.minZ} is hidden`);
    }
    assert.deepEqual(facesFor(map, world, controlLamp), oldFaces.get(controlLamp));
    assert.deepEqual(map.boxes.filter(b => b.collide), colliders);
    assert.equal(JSON.stringify(map.boxes, (key, value) => key.startsWith('_') ? undefined : value), before);
  } finally { facade.dispose(); }
  for (const [b, indices] of oldFaces) assert.deepEqual(facesFor(map, world, b), indices);
  disposeWorld(scene, world);
  texture.dispose();
});

test('destroy disposes every dispatched building geometry, materials and its own atlas once', () => {
  const scene = new T.Scene(), facade = mount(scene, buildFrontierMap(mapBuilder));
  const buildings = facade.root.children;
  assert.deepEqual(buildings.map(b => b.name), DISPATCHED);
  // One Canvas atlas per building: office, store and apartment must not share or leak a texture.
  const atlases = buildings.map(b => new Set(b.children.flatMap(m => [m.material.map]).filter(Boolean)));
  for (const set of atlases) assert.equal([...set].filter(r => r.isCanvasTexture).length, 1);
  assert.equal(new Set(atlases.flatMap(set => [...set])).size, DISPATCHED.length);
  const meshes = buildings.flatMap(b => b.children);
  const resources = new Set(meshes.flatMap(mesh => [mesh.geometry, mesh.material, mesh.material.map]).filter(Boolean));
  const events = new Map([...resources].map(r => [r, 0]));
  for (const r of resources) r.addEventListener('dispose', () => events.set(r, events.get(r) + 1));
  facade.dispose(); facade.dispose();
  assert.equal(facade.root.parent, null);
  for (const id of DISPATCHED) assert.equal(facade.includes(id), false);
  for (const count of events.values()) assert.equal(count, 1);
});

test('engine walking paths, player clearance and all three loot pickups still work', () => {
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), facade = mount(scene, map);
  scene.updateMatrixWorld(true);
  const storeMeshes = facade.root.children.find(o => o.name === STORE).children;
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
      assert.equal(ray.intersectObjects(storeMeshes, false).length, 0, `storefront has a sightline at ${dx}`);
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
            assert.equal(ray.intersectObjects(storeMeshes, false).length, 0, `facade blocks route ${i} at ${tx}, ${y + h}, ${tz}`);
          }
          ({ x, z } = move); y = groundHeight(x, z, R, y + .001, col);
        }
        assert.ok(Math.abs(y - end.y) < .061, `expected floor ${end.y}, reached ${y}`);
      }
      const f = createField(map), g = { pos: { x, y, z }, kills: 0, hp: 100, maxHp: 100, zombies: [] };
      const stash = f.ruins.find(r => r.id === store.id).loot[i], destination = route.at(-1);
      assert.deepEqual([stash.x, stash.y, stash.z], [destination.x, i === 2 ? H : 0, destination.z]);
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
      const rewards = stash.treasure ? [5, 0, 2, 0] : [2, 3, 1, 2];
      assert.deepEqual(stock(), initial.map((v, j) => v + rewards[j]));
      stepField(f, g, .1, () => .99);
      assert.deepEqual(stock(), initial.map((v, j) => v + rewards[j]), 'no duplicate reward before cooldown');
    }
  } finally { facade.dispose(); }
});

test('apartment fixtures leave both rooms, the stair flight and the 2F aisle walkable', () => {
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), facade = mount(scene, map);
  scene.updateMatrixWorld(true);
  const apartment = map.ruins.find(r => r.id === APARTMENT);
  const meshes = facade.root.children.find(o => o.name === APARTMENT).children;
  const col = makeBoxIndex(map.boxes.filter(b => b.collide && !b.barrier), map.half);
  // ruin_buildings' apartment floors: F = 3.6 (frontier_map does not carry them on the ruin record).
  const F = 3.6, point = (x, z, y = 0) => ({ x: apartment.x + x, y, z: apartment.z + z });
  // Door -> 1F back room through the two partition gaps; door -> east stair up to 2F -> 2F aisle.
  // The stair well is a slab hole, so the 2F aisle is walked north of it and around the west side.
  const routes = [
    [point(0, 6.3), point(0, 4.0), point(0, 1.6), point(-1.9, 1.6), point(-1.9, -1.2), point(-3.2, -2.8, .06)],
    [point(0, 6.3), point(0, 4.0), point(1.6, -3.5), point(4.4, -3.6), point(4.4, 3.9, F), point(1.0, 3.9, F), point(1.6, 2.2, F)],
    [point(1.0, 3.9, F), point(-5.6, 3.9, F), point(-5.6, -2.6, F), point(3.0, -2.6, F)],
  ];
  const ray = new T.Raycaster(), up = new T.Vector3(0, 1, 0);
  try {
    for (const [i, route] of routes.entries()) {
      let { x, y, z } = route[0];
      for (const end of route.slice(1)) {
        const span = Math.hypot(end.x - x, end.z - z);
        const n = Math.ceil(span / .12), dx = (end.x - x) / n, dz = (end.z - z) / n;
        const forward = new T.Vector3(dx, 0, dz).normalize(), sideways = new T.Vector3().crossVectors(forward, up);
        for (let s = 0; s < n; s++) {
          const tx = x + dx, tz = z + dz;
          const move = collideCircle(tx, tz, R, y, col);
          assert.ok(Math.hypot(move.x - tx, move.z - tz) < 1e-6, `apartment physics blocked at ${tx}, ${tz}`);
          for (const h of [.33, .9, 1.55]) for (const offset of [-R, 0, R]) {
            ray.set(new T.Vector3(x, y + h, z).addScaledVector(sideways, offset), forward);
            ray.far = Math.hypot(dx, dz);
            assert.equal(ray.intersectObjects(meshes, false).length, 0, `apartment facade blocks route ${i} at ${tx}, ${y + h}, ${tz}`);
          }
          ({ x, z } = move); y = groundHeight(x, z, R, y + .001, col);
        }
        assert.ok(Math.abs(y - end.y) < .061, `expected apartment floor ${end.y}, reached ${y} on route ${i}`);
      }
    }
    // Both indoor pickups still pay out with the facade attached, and only from their own floor.
    const f = createField(map);
    for (const [id, wrongY] of [['apartment-1f', F], ['apartment-2f', 0]]) {
      const stash = f.ruins.find(r => r.id === apartment.id).loot.find(p => p.id === id);
      const g = { pos: { x: stash.x, y: stash.y, z: stash.z }, kills: 0, hp: 100, maxHp: 100, zombies: [] };
      const before = [f.stock.parts, f.stock.scrap, f.stock.meds];
      assert.equal(stash.ready, 0);
      g.pos.y = wrongY;
      stepField(f, g, .1, () => .99);
      assert.deepEqual([f.stock.parts, f.stock.scrap, f.stock.meds], before, `${id} pays out from the wrong floor`);
      g.pos.y = stash.y;
      stepField(f, g, .1, () => .99);
      assert.match(f.message, new RegExp(stash.label));
      const reward = stash.treasure ? [5, 0, 2] : [2, 3, 1];
      assert.deepEqual([f.stock.parts, f.stock.scrap, f.stock.meds], before.map((v, i) => v + reward[i]));
      assert.ok(stash.ready > f.time);
    }
  } finally { facade.dispose(); }
});

test('warehouse fixtures leave the open floor, the main aisle and the loft stair walkable', () => {
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), facade = mount(scene, map);
  scene.updateMatrixWorld(true);
  const warehouse = map.ruins.find(r => r.id === WAREHOUSE);
  const meshes = facade.root.children.find(o => o.name === WAREHOUSE).children;
  const col = makeBoxIndex(map.boxes.filter(b => b.collide && !b.barrier), map.half);
  // ruin_buildings' warehouse slab heights: LOFT = 2.7, roof top = 7.2.
  const LOFT = 2.7, point = (x, z, y = 0) => ({ x: warehouse.x + x, y, z: warehouse.z + z });
  // Door -> open floor bay past the service pit; door -> east aisle -> up the stair -> loft slab -> loft stash.
  const routes = [
    [point(0, 6.5), point(0, 5.0), point(1.4, 1.4, .06), point(3.4, -2.4, .06)],
    [point(0, 6.5), point(0, 4.8), point(5.4, 4.8), point(6.4, 4.8), point(6.4, -1.9, LOFT),
      point(6.0, -2.5, LOFT), point(-2.6, -2.5, LOFT), point(-2.6, -3.2, LOFT)],
  ];
  const ray = new T.Raycaster(), up = new T.Vector3(0, 1, 0);
  try {
    for (const [i, route] of routes.entries()) {
      let { x, y, z } = route[0];
      for (const end of route.slice(1)) {
        const span = Math.hypot(end.x - x, end.z - z);
        const n = Math.ceil(span / .12), dx = (end.x - x) / n, dz = (end.z - z) / n;
        const forward = new T.Vector3(dx, 0, dz).normalize(), sideways = new T.Vector3().crossVectors(forward, up);
        for (let s = 0; s < n; s++) {
          const tx = x + dx, tz = z + dz;
          const move = collideCircle(tx, tz, R, y, col);
          assert.ok(Math.hypot(move.x - tx, move.z - tz) < 1e-6, `warehouse physics blocked at ${tx}, ${tz}`);
          for (const h of [.33, .9, 1.55]) for (const offset of [-R, 0, R]) {
            ray.set(new T.Vector3(x, y + h, z).addScaledVector(sideways, offset), forward);
            ray.far = Math.hypot(dx, dz);
            assert.equal(ray.intersectObjects(meshes, false).length, 0, `warehouse facade blocks route ${i} at ${tx}, ${y + h}, ${tz}`);
          }
          ({ x, z } = move); y = groundHeight(x, z, R, y + .001, col);
        }
        assert.ok(Math.abs(y - end.y) < .061, `expected warehouse floor ${end.y}, reached ${y} on route ${i}`);
      }
    }
    // Both pickups still pay out with the facade attached, and only from their own floor.
    const f = createField(map);
    for (const [id, wrongY] of [['warehouse-floor', LOFT], ['warehouse-loft', 0]]) {
      const stash = f.ruins.find(r => r.id === warehouse.id).loot.find(p => p.id === id);
      const g = { pos: { x: stash.x, y: stash.y, z: stash.z }, kills: 0, hp: 100, maxHp: 100, zombies: [] };
      const before = [f.stock.parts, f.stock.scrap, f.stock.meds];
      assert.equal(stash.ready, 0);
      g.pos.y = wrongY;
      stepField(f, g, .1, () => .99);
      assert.deepEqual([f.stock.parts, f.stock.scrap, f.stock.meds], before, `${id} pays out from the wrong floor`);
      g.pos.y = stash.y;
      stepField(f, g, .1, () => .99);
      assert.match(f.message, new RegExp(stash.label));
      const reward = stash.treasure ? [5, 0, 2] : [2, 3, 1];
      assert.deepEqual([f.stock.parts, f.stock.scrap, f.stock.meds], before.map((v, i) => v + reward[i]));
      assert.ok(stash.ready > f.time);
    }
  } finally { facade.dispose(); }
});

test('office fixtures leave the lobby, the 2F desks and both stair wells walkable', () => {
  const map = buildFrontierMap(mapBuilder), scene = new T.Scene(), facade = mount(scene, map);
  scene.updateMatrixWorld(true);
  const office = map.ruins.find(r => r.id === OFFICE);
  const meshes = facade.root.children.find(o => o.name === OFFICE).children;
  const col = makeBoxIndex(map.boxes.filter(b => b.collide && !b.barrier), map.half);
  // ruin_buildings' floor heights (frontier_map does not carry them on the ruin record).
  const F = 3.75, TOP = 7.5, point = (x, z, y = 0) => ({ x: office.x + x, y, z: office.z + z });
  // Door -> lobby counter, 1F -> west stair -> 2F west aisle, around the roof stair -> 2F east aisle,
  // then the east stair up to the roof. The two stair wells split the 2F slab, so the aisles are walked apart.
  const routes = [
    [point(0, 6.6), point(0, 3.2), point(-3.4, 2.4, .06)],
    [point(0, 6.6), point(0, .4), point(-2.6, -3.9), point(-5.5, -3.9), point(-5.5, 3.6, F)],
    [point(-4.2, 3.6, F), point(-4.2, 2.4, F), point(-1.2, 2.4, F), point(-1.2, 4.3, F), point(4.0, 4.3, F), point(4.0, 1.4, F)],
    [point(4.0, 1.4, F), point(5.6, 0, F), point(5.6, -4.4, F), point(4.6, -4.4, F), point(4.6, 4.6, F),
      point(.6, 4.6, F), point(.6, 1.0, F)],
    [point(2.5, -3.9, F), point(2.5, 3.7, TOP), point(2.5, 3.95, TOP), point(-2.0, 3.95, TOP), point(-2.0, -2.6, TOP)],
  ];
  const ray = new T.Raycaster(), up = new T.Vector3(0, 1, 0);
  try {
    for (const [i, route] of routes.entries()) {
      let { x, y, z } = route[0];
      for (const end of route.slice(1)) {
        const span = Math.hypot(end.x - x, end.z - z);
        const n = Math.ceil(span / .12), dx = (end.x - x) / n, dz = (end.z - z) / n;
        const forward = new T.Vector3(dx, 0, dz).normalize(), sideways = new T.Vector3().crossVectors(forward, up);
        for (let s = 0; s < n; s++) {
          const tx = x + dx, tz = z + dz;
          const move = collideCircle(tx, tz, R, y, col);
          assert.ok(Math.hypot(move.x - tx, move.z - tz) < 1e-6, `office physics blocked at ${tx}, ${tz}`);
          for (const h of [.33, .9, 1.55]) for (const offset of [-R, 0, R]) {
            ray.set(new T.Vector3(x, y + h, z).addScaledVector(sideways, offset), forward);
            ray.far = Math.hypot(dx, dz);
            assert.equal(ray.intersectObjects(meshes, false).length, 0, `office facade blocks route ${i} at ${tx}, ${y + h}, ${tz}`);
          }
          ({ x, z } = move); y = groundHeight(x, z, R, y + .001, col);
        }
        assert.ok(Math.abs(y - end.y) < .061, `expected office floor ${end.y}, reached ${y} on route ${i}`);
      }
    }
    // Both indoor pickups still pay out with the facade attached.
    const f = createField(map);
    for (const id of ['office-lobby', 'office-2f']) {
      const stash = office.loot.find(p => p.id === id);
      const g = { pos: { x: stash.x, y: stash.y, z: stash.z }, kills: 0, hp: 100, maxHp: 100, zombies: [] };
      const before = [f.stock.parts, f.stock.scrap];
      assert.equal(stash.ready, 0);
      stepField(f, g, .1, () => .99);
      assert.match(f.message, new RegExp(stash.label));
      assert.deepEqual([f.stock.parts, f.stock.scrap], [before[0] + 2, before[1] + 3]);
    }
  } finally { facade.dispose(); }
});
