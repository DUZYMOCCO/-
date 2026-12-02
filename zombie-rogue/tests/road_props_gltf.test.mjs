import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const asset = readFileSync(new URL('../assets/models/road_props.glb', import.meta.url));
const jsonEnd = 20 + asset.readUInt32LE(12);
const gltf = JSON.parse(asset.toString('utf8', 20, jsonEnd));
const binStart = jsonEnd + 8;

const NODES = {
  CarSedan: { size: [1.7, 1.3, 4.0, 2.1, 1.6, 4.75], tris: [500, 2200] },
  CarKeiTruck: { size: [1.4, 1.45, 3.2, 1.9, 1.9, 3.85], tris: [500, 2200] },
  CarVan: { size: [1.7, 1.75, 4.1, 2.1, 2.1, 4.7], tris: [500, 2200] },
  CarPolice: { size: [1.7, 1.4, 4.1, 2.1, 1.75, 4.7], tris: [500, 2200] },
  PropVending: { size: [1.0, 1.7, 0.65, 1.35, 2.05, 0.95], tris: [120, 900] },
  PropGuardrail: { size: [3.3, 0.6, 0.2, 3.9, 1.0, 0.55], tris: [120, 900] },
  PropPoleSign: { size: [1.35, 3.4, 0.3, 1.8, 4.2, 0.7], tris: [120, 900] },
};

const byName = new Map(gltf.nodes.map((node) => [node.name, node]));

function primitivesOf(name) {
  const node = byName.get(name);
  assert.ok(node, `missing node ${name}`);
  const mesh = gltf.meshes[node.mesh];
  return { node, mesh, primitive: mesh.primitives[0], primitives: mesh.primitives };
}

function bounds(accessor) {
  const [minX, minY, minZ] = accessor.min;
  const [maxX, maxY, maxZ] = accessor.max;
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
  };
}

test('road_props.glb carries the seven wreck/prop nodes as one shared 512 atlas', () => {
  assert.equal(gltf.nodes.length, 7);
  assert.deepEqual([...byName.keys()].sort(), Object.keys(NODES).sort());
  assert.equal(gltf.meshes.length, 7);
  assert.equal(gltf.materials.length, 1);
  assert.equal(gltf.images.length, 1);
  assert.equal(gltf.textures.length, 1);

  for (const name of Object.keys(NODES)) {
    const { node, primitives, primitive } = primitivesOf(name);
    assert.equal(primitives.length, 1, `${name} must stay one primitive`);
    assert.equal(primitive.material, 0, `${name} must share the single material`);
    assert.ok(primitive.attributes.POSITION !== undefined, `${name} has no POSITION`);
    assert.ok(primitive.attributes.NORMAL !== undefined, `${name} has no NORMAL`);
    assert.ok(primitive.attributes.TEXCOORD_0 !== undefined, `${name} has no TEXCOORD_0`);
    assert.equal(node.translation, undefined, `${name} must bake translation into vertices`);
    assert.equal(node.rotation, undefined, `${name} must bake rotation into vertices`);
    assert.equal(node.scale, undefined, `${name} must bake scale into vertices`);
    assert.equal(node.matrix, undefined, `${name} must carry no matrix`);
  }

  const { bufferView } = gltf.images[0];
  const image = binStart + gltf.bufferViews[bufferView].byteOffset;
  assert.equal(asset.toString('ascii', image + 1, image + 4), 'PNG');
  assert.equal(asset.toString('ascii', image + 12, image + 16), 'IHDR');
  assert.equal(asset.readUInt32BE(image + 16), 512);
  assert.equal(asset.readUInt32BE(image + 20), 512);
  assert.equal(gltf.samplers.length, 1);
});

test('every asset sits on y = 0, is centred horizontally and keeps sensible dimensions', () => {
  for (const [name, spec] of Object.entries(NODES)) {
    const { primitive } = primitivesOf(name);
    const box = bounds(gltf.accessors[primitive.attributes.POSITION]);
    const [minWidth, minHeight, minDepth, maxWidth, maxHeight, maxDepth] = spec.size;
    assert.ok(box.min[1] >= -0.03 && box.min[1] <= 0.03,
      `${name} minY ${box.min[1].toFixed(3)} must touch the ground`);
    assert.ok(Math.abs(box.center[0]) <= 0.15, `${name} x centre ${box.center[0].toFixed(3)}`);
    assert.ok(Math.abs(box.center[2]) <= 0.15, `${name} z centre ${box.center[2].toFixed(3)}`);
    assert.ok(box.size[0] >= minWidth && box.size[0] <= maxWidth,
      `${name} width ${box.size[0].toFixed(2)} outside ${minWidth}..${maxWidth}`);
    assert.ok(box.size[1] >= minHeight && box.size[1] <= maxHeight,
      `${name} height ${box.size[1].toFixed(2)} outside ${minHeight}..${maxHeight}`);
    assert.ok(box.size[2] >= minDepth && box.size[2] <= maxDepth,
      `${name} depth ${box.size[2].toFixed(2)} outside ${minDepth}..${maxDepth}`);
  }
});

test('triangle budgets and GLB size stay inside the shipping envelope', () => {
  assert.ok(asset.length <= 800 * 1024, `GLB is ${(asset.length / 1024).toFixed(0)}KB`);
  for (const [name, spec] of Object.entries(NODES)) {
    const { primitive } = primitivesOf(name);
    const accessor = gltf.accessors[primitive.indices];
    assert.equal(accessor.componentType, 5123, `${name} indices should be unsigned short`);
    const tris = accessor.count / 3;
    assert.equal(Number.isInteger(tris), true, `${name} index count is not a triangle list`);
    const [low, high] = spec.tris;
    assert.ok(tris >= low && tris <= high, `${name} has ${tris} tris, expected ${low}..${high}`);
  }
});

test('the shared material samples the atlas and is single sided', () => {
  const [material] = gltf.materials;
  const pbr = material.pbrMetallicRoughness;
  assert.equal(pbr.baseColorTexture.index, 0);
  assert.notEqual(material.doubleSided, true, 'back faces should be culled in the runtime');
  assert.ok(pbr.roughnessFactor === undefined || pbr.roughnessFactor >= 0.6);
});
