import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const asset = readFileSync(new URL('../assets/models/interior_props.glb', import.meta.url));
const jsonEnd = 20 + asset.readUInt32LE(12);
const gltf = JSON.parse(asset.toString('utf8', 20, jsonEnd));
const binStart = jsonEnd + 8;

// size = [minWidth, minHeight, minDepth, maxWidth, maxHeight, maxDepth] in metres (glTF x/y/z)
const NODES = {
  FurnOfficeDesk: { size: [1.40, 1.05, 1.05, 1.75, 1.30, 1.45] },
  FurnCabinet: { size: [1.05, 1.60, 0.55, 1.40, 1.95, 0.85] },
  FurnFridgeCase: { size: [2.00, 1.85, 0.60, 2.40, 2.20, 0.90] },
  FurnStoreShelf: { size: [1.75, 1.30, 0.60, 2.15, 1.65, 1.05] },
  FurnBed: { size: [1.85, 0.60, 1.05, 2.25, 0.85, 1.40] },
  FurnTvSet: { size: [0.90, 0.90, 0.45, 1.25, 1.20, 0.70] },
  FurnPalletDrums: { size: [1.50, 1.10, 0.95, 1.90, 1.45, 1.40] },
};

const TRI_BUDGET = [200, 1600];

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

test('interior_props.glb carries the seven furniture nodes as one shared 512 atlas', () => {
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
  assert.ok(asset.length <= 700 * 1024, `GLB is ${(asset.length / 1024).toFixed(0)}KB`);
  const [low, high] = TRI_BUDGET;
  for (const name of Object.keys(NODES)) {
    const { primitive } = primitivesOf(name);
    const accessor = gltf.accessors[primitive.indices];
    assert.equal(accessor.componentType, 5123, `${name} indices should be unsigned short`);
    const tris = accessor.count / 3;
    assert.equal(Number.isInteger(tris), true, `${name} index count is not a triangle list`);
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
