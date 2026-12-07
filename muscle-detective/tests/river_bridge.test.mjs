import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RIVER_CFG,
  BRIDGE_CFG,
  createRiverAndBridge,
  isInRiverWater,
  riverWaterTintHex,
  sampleRiverBridgeHeight,
} from '../js/scene/river_bridge.mjs';

const EPS = 1e-9;

test('寸法: 川幅6.2m・橋幅3.5m・欄干0.78m・水面/天端/橋床の高さ', () => {
  assert.ok(Math.abs(RIVER_CFG.x1 - RIVER_CFG.x0 - 6.2) < EPS);
  assert.equal(RIVER_CFG.width, 6.2);
  assert.equal(RIVER_CFG.x0, 25.5);
  assert.equal(RIVER_CFG.x1, 31.7);
  assert.equal(RIVER_CFG.z0, -32);
  assert.equal(RIVER_CFG.z1, 32);
  assert.equal(RIVER_CFG.length, 64);
  assert.equal(RIVER_CFG.waterY, -1.25);
  assert.equal(RIVER_CFG.bankTopY, 0.12);

  assert.equal(BRIDGE_CFG.width, 3.5);
  assert.ok(Math.abs(BRIDGE_CFG.z1 - BRIDGE_CFG.z0 - 3.5) < EPS);
  assert.equal(BRIDGE_CFG.z0, -7.5);
  assert.equal(BRIDGE_CFG.z1, -4.0);
  assert.equal(BRIDGE_CFG.deckY, 0.31);
  assert.equal(BRIDGE_CFG.railingHeight, 0.78);
  // 橋床は川幅ちょうどを跨ぐ
  assert.equal(BRIDGE_CFG.deckX0, RIVER_CFG.x0);
  assert.equal(BRIDGE_CFG.deckX1, RIVER_CFG.x1);
});

test('橋上歩行高さ: 橋床上は一面 0.31m（幅端含む）', () => {
  assert.equal(sampleRiverBridgeHeight(28.6, -5.75), 0.31);
  assert.equal(sampleRiverBridgeHeight(25.5, -5.75), 0.31);
  assert.equal(sampleRiverBridgeHeight(31.7, -5.75), 0.31);
  assert.equal(sampleRiverBridgeHeight(28.6, -7.5), 0.31);
  assert.equal(sampleRiverBridgeHeight(28.6, -4.0), 0.31);
});

test('アプローチスロープ: 両端0.12m〜橋床0.31mを線形に接続する', () => {
  assert.equal(sampleRiverBridgeHeight(22.5, -5.75), 0.12);
  assert.ok(Math.abs(sampleRiverBridgeHeight(24.0, -5.75) - 0.215) < EPS);
  assert.equal(sampleRiverBridgeHeight(34.7, -5.75), 0.12);
  assert.ok(Math.abs(sampleRiverBridgeHeight(33.2, -5.75) - 0.215) < EPS);

  // スロープ上で単調増加（西）／単調減少（東）、橋上で平坦
  let prev = -Infinity;
  for (let x = 22.5; x <= 25.5 + EPS; x += 0.1) {
    const y = sampleRiverBridgeHeight(Math.min(x, 25.5), -5.75);
    assert.ok(y !== null && y >= prev - EPS, `west approach monotonic at x=${x}: ${y} < ${prev}`);
    assert.ok(y >= 0.12 - EPS && y <= 0.31 + EPS);
    prev = y;
  }
  prev = Infinity;
  for (let x = 31.7; x <= 34.7 + EPS; x += 0.1) {
    const y = sampleRiverBridgeHeight(Math.min(x, 34.7), -5.75);
    assert.ok(y !== null && y <= prev + EPS, `east approach monotonic at x=${x}: ${y} > ${prev}`);
    assert.ok(y >= 0.12 - EPS && y <= 0.31 + EPS);
    prev = y;
  }
});

test('スロープ連続性: 1cm進んでも高さ変化はスロープ勾配分（0.19/3*0.01）以下', () => {
  const maxStep = (0.19 / 3.0) * 0.01 + 1e-9;
  for (let x = 22.5; x < 34.7 - EPS; x += 0.05) {
    const a = sampleRiverBridgeHeight(x, -5.75);
    const b = sampleRiverBridgeHeight(x + 0.01, -5.75);
    assert.ok(a !== null && b !== null, `null inside footprint at x=${x}`);
    assert.ok(Math.abs(b - a) <= maxStep + 1e-9, `discontinuity at x=${x}: ${a} -> ${b}`);
  }
  // 橋床とスロープの継ぎ目でも段差がない
  assert.ok(Math.abs(sampleRiverBridgeHeight(25.499, -5.75) - 0.31) < 0.001);
  assert.ok(Math.abs(sampleRiverBridgeHeight(31.701, -5.75) - 0.31) < 0.001);
});

test('川の中（橋の領域外）は null、橋の範囲外の陸も null', () => {
  assert.equal(sampleRiverBridgeHeight(28.6, 0), null);
  assert.equal(sampleRiverBridgeHeight(28.6, -20), null);
  assert.equal(sampleRiverBridgeHeight(25.5, 10), null);
  assert.equal(sampleRiverBridgeHeight(31.7, -32), null);
  assert.equal(sampleRiverBridgeHeight(20, -5.75), null); // 西の陸（橋の西）
  assert.equal(sampleRiverBridgeHeight(40, -5.75), null); // 東の陸（橋の東）
  assert.equal(sampleRiverBridgeHeight(28.6, 40), null); // 川の南北範囲外
  assert.equal(sampleRiverBridgeHeight(28.6, -7.6), null); // 橋幅の外は川
  assert.equal(sampleRiverBridgeHeight(Number.NaN, -5.75), null);
});

test('川水面判定: 橋の領域外かつ川幅内のみ true', () => {
  assert.equal(isInRiverWater(28.6, 0), true);
  assert.equal(isInRiverWater(25.5, 0), true);
  assert.equal(isInRiverWater(31.7, 31.9), true);
  assert.equal(isInRiverWater(28.6, -32), true);
  assert.equal(isInRiverWater(28.6, -7.6), true); // 橋のすぐ南側は水面
  assert.equal(isInRiverWater(28.6, -3.9), true); // 橋のすぐ北側は水面

  assert.equal(isInRiverWater(28.6, -5.75), false); // 橋上
  assert.equal(isInRiverWater(28.6, -7.5), false); // 橋の南端
  assert.equal(isInRiverWater(28.6, -4.0), false); // 橋の北端
  assert.equal(isInRiverWater(24.0, -5.75), false); // アプローチ上
  assert.equal(isInRiverWater(25.49, 0), false); // 西岸
  assert.equal(isInRiverWater(31.71, 0), false); // 東岸
  assert.equal(isInRiverWater(28.6, 32.1), false); // 南北範囲外
  assert.equal(isInRiverWater(28.6, -32.1), false);
  assert.equal(isInRiverWater(Number.NaN, 0), false);
});

// --- 偽 THREE で生成・update・dispose を Node 上で検証する -------------------
class FakeVec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class FakeEuler {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
}
class FakeQuaternion {
  setFromEuler(e) { this.euler = e; return this; }
}
class FakeMatrix4 {
  compose(p, q, s) { this.p = p; this.q = q; this.s = s; return this; }
}
class FakeColor {
  constructor(hex = 0xffffff) { this.hex = hex; }
  setHex(hex) { this.hex = hex; return this; }
}
class FakeMaterial {
  constructor(params = {}) {
    Object.assign(this, params);
    this.color = new FakeColor(typeof params.color === 'number' ? params.color : 0xffffff);
    this.disposed = false;
  }
  dispose() { this.disposed = true; }
}
class FakeGeometry {
  constructor(...args) { this.args = args; this.disposed = false; }
  dispose() { this.disposed = true; }
}
class FakeMesh {
  constructor(geo, mat) {
    this.geometry = geo;
    this.material = mat;
    this.position = new FakeVec3();
    this.rotation = { x: 0, y: 0, z: 0 };
    this.castShadow = false;
    this.receiveShadow = false;
    this.removed = false;
  }
  dispose() { this.disposed = true; }
}
class FakeInstancedMesh extends FakeMesh {
  constructor(geo, mat, count) {
    super(geo, mat);
    this.count = count;
    this.instanceMatrix = { needsUpdate: false };
    this.matrices = [];
  }
  setMatrixAt(i, m) { this.matrices[i] = m; }
}
class FakeGroup {
  constructor() { this.children = []; this.removed = false; }
  add(child) { this.children.push(child); }
  removeFromParent() { this.removed = true; }
}
const FAKE_T = {
  Group: FakeGroup,
  Mesh: FakeMesh,
  InstancedMesh: FakeInstancedMesh,
  BoxGeometry: FakeGeometry,
  PlaneGeometry: FakeGeometry,
  MeshStandardMaterial: FakeMaterial,
  CanvasTexture: class { constructor(c) { this.canvas = c; } dispose() {} },
  RepeatWrapping: 'RepeatWrapping',
  SRGBColorSpace: 'SRGBColorSpace',
  Vector3: FakeVec3,
  Euler: FakeEuler,
  Quaternion: FakeQuaternion,
  Matrix4: FakeMatrix4,
  Color: FakeColor,
};

test('生成: ドローコール見積もり<=16、水面/護岸/橋部品とランタン4基が揃う', () => {
  assert.equal(typeof document, 'undefined'); // CanvasTexture を作らない Node 経路
  const parent = new FakeGroup();
  const built = createRiverAndBridge(FAKE_T, parent, null);
  assert.ok(built);
  assert.equal(parent.children.length, 1);
  assert.equal(built.group, parent.children[0]);

  assert.ok(built.drawCallEstimate <= 16, `drawCallEstimate=${built.drawCallEstimate}`);
  assert.equal(built.drawCallEstimate, 9);
  assert.equal(built.group.children.length, built.drawCallEstimate);

  // コンクリート部品: 橋床1＋アプローチ2＋橋台2＋遊歩道2
  assert.equal(built.instanceCounts.concreteBody, 7);
  // 親柱: 台座・柱身・笠×4隅 = 12、ランタンガラス 4
  assert.equal(built.instanceCounts.parentPosts, 12);
  assert.equal(built.instanceCounts.lanternGlass, 4);
  // 金属部品: 柵柱＋柵レール＋アーチ＋ハンガー＋欄干柱＋欄干レールで100超
  assert.ok(built.instanceCounts.metalwork > 100, `metalwork=${built.instanceCounts.metalwork}`);

  const instanced = built.group.children.filter((c) => c instanceof FakeInstancedMesh);
  assert.equal(instanced.length, 4);
  for (const m of instanced) {
    assert.equal(m.matrices.length, m.count);
    assert.ok(m.matrices.every((mm) => mm && mm.p && mm.s));
  }

  // update: 夜間に向けて水面ティントとランタン発光が変化しても例外なく通る
  const dayTint = riverWaterTintHex({ hour: 13 });
  const eveningTint = riverWaterTintHex({ hour: 18, sunset: 1 });
  assert.notEqual(dayTint, eveningTint);
  const waterMat = built.group.children.find((c) => c.material && c.material.tag === undefined && c.geometry instanceof FakeGeometry && c.geometry.args.length === 2)?.material;
  assert.ok(waterMat, 'water material found');
  built.update(0.016, { hour: 13 });
  assert.equal(waterMat.color.hex, dayTint);
  built.update(0.016, { hour: 18, sunset: 1, night: 0.5 });
  assert.equal(waterMat.color.hex, riverWaterTintHex({ hour: 18, sunset: 1, night: 0.5 }));
  const lanternMat = built.group.children.find((c) => c instanceof FakeInstancedMesh && typeof c.material.emissiveIntensity === 'number')?.material;
  assert.ok(lanternMat.emissiveIntensity > 1.6);

  assert.doesNotThrow(() => built.update(0, {}));
  assert.doesNotThrow(() => built.update(Number.NaN));

  built.dispose();
  assert.equal(built.group.removed, true);
  assert.doesNotThrow(() => built.dispose());
});

test('生成ガード: T や parent が無ければ null', () => {
  assert.equal(createRiverAndBridge(null, new FakeGroup(), null), null);
  assert.equal(createRiverAndBridge(FAKE_T, null, null), null);
});
