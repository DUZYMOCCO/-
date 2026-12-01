import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../zombie-tps/vendor/three.module.min.js';
import { buildMap } from '../../zombie-tps/js/map.js';
import { buildWorld, disposeWorld, wreckVehicleBoxes } from '../../zombie-tps/js/world.js';
import { createEnvironmentSurfaces } from '../js/environment_surfaces.mjs';
import { ATLAS_SIZE, TILE_BORDER, TILE_CONTENT, TILE_PIXELS, buildSurfaceAtlas } from '../js/surface_atlas.mjs';

test('procedural city atlases are deterministic, with periodic texels across every tile apron', () => {
  const first = buildSurfaceAtlas(), second = buildSurfaceAtlas();
  for (const mode of ['albedo', 'relief']) {
    const RGBA = first[mode];
    assert.equal(RGBA.length, ATLAS_SIZE * ATLAS_SIZE * 4);
    assert.deepEqual(RGBA, second[mode]);
    const pixel = (x, y) => RGBA.slice(4 * (y * ATLAS_SIZE + x), 4 * (y * ATLAS_SIZE + x + 1));
    for (let tile = 0; tile < 16; tile++) {
      const x = tile % 4 * TILE_PIXELS, y = Math.floor(tile / 4) * TILE_PIXELS;
      assert.deepEqual(pixel(x, y + TILE_BORDER), pixel(x + TILE_CONTENT, y + TILE_BORDER));
      assert.deepEqual(pixel(x + TILE_BORDER, y), pixel(x + TILE_BORDER, y + TILE_CONTENT));
    }
  }
});

test('every house is two shared atlas draws and its resident shadow follows the house geometry', () => {
  const surfaces = createEnvironmentSurfaces(T);
  const scene = new T.Scene();
  let atlas;
  for (const kind of ['ordinary', 'friendly', 'trader', 'bandit']) {
    const house = surfaces.buildHouse(kind, 13);
    assert.equal(house.children.length, 2);
    for (const mesh of house.children) {
      atlas ??= mesh.material.map;
      assert.equal(mesh.material.map, atlas);
      assert.ok(mesh.material.isMeshStandardMaterial);
      assert.ok(mesh.geometry.index.count / 3 < 5000);
      mesh.geometry.dispose();
    }
  }
  const houses = [{ x: -5, z: 0, id: 'h1', kind: 'friendly', yaw: 0 }];
  surfaces.syncHouses(scene, houses);
  const shadow = scene.children[0];
  surfaces.syncHouses(scene, houses);
  assert.equal(scene.children[0], shadow);
  let disposed = false;
  shadow.geometry.addEventListener('dispose', () => { disposed = true; });
  houses[0].x += 10;
  surfaces.syncHouses(scene, houses);
  assert.equal(scene.children.length, 1);
  assert.ok(disposed);
  assert.notEqual(scene.children[0], shadow);
  surfaces.dispose();
  assert.equal(scene.children.length, 0);
});

test('new host car geometry preserves native vehicle wreck, reset and world disposal', () => {
  const scene = new T.Scene(), map = buildMap('city');
  const texture = new T.Texture();
  const textureMap = Object.fromEntries([...new Set([...map.boxes.map(b => b.mat), 'grass'])].map(k => [k, texture]));
  const world = buildWorld(scene, map, textureMap, { shadows: false });
  const surfaces = createEnvironmentSurfaces(T);
  const car = map.boxes.find(b => b.veh != null && b.mat === 'metal');
  const lookout = world.meshes.find(mesh => mesh.material === world.mats.log);
  const before = car._geo, originalRange = car._vr;
  const restore = surfaces.applyWorld(world, map);
  lookout.geometry.computeBoundingBox();
  assert.ok(lookout.visible && lookout.geometry.boundingBox.min.y >= 4, 'terrain dressing retains lookout posts');
  assert.notEqual(car._geo, before);
  assert.ok(car._vr[1] > originalRange[1]);
  const color = car._geo.getAttribute('color').array;
  const cursor = car._vr[0] * 3;
  const beforeWreck = color.slice(cursor, cursor + car._vr[1] * 3);
  assert.ok(wreckVehicleBoxes(map.boxes, car.veh) > 0);
  assert.notDeepEqual(color.slice(cursor, cursor + car._vr[1] * 3), beforeWreck);
  wreckVehicleBoxes(map.boxes, car.veh, false);
  assert.deepEqual(color.slice(cursor, cursor + car._vr[1] * 3), beforeWreck);
  assert.equal(surfaces.surfaceHeightAt(4.15, 9), 0.12);
  restore();
  assert.equal(car._geo, before);
  assert.equal(car._vr, originalRange);
  assert.equal(before.getAttribute('surfaceTile'), undefined);
  assert.equal(scene.getObjectByName('Static soft contact shadows'), undefined);
  surfaces.dispose();
  disposeWorld(scene, world);
  texture.dispose();
  assert.equal(scene.children.length, 0);
});
