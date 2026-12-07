import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MANNY25_BONES,
  OUTFIT_PRESETS,
  OUTFIT_IDS,
  OUTFIT_ACCESSORY_BUDGET,
  CITIZEN_CASUAL_PALETTE,
  getOutfitSpec,
  pickCitizenOutfit,
  outfitZoneForBone,
  applyOutfitToWrestler,
} from '../js/actors/outfit_variants.mjs';

// Manny-25 の 25 骨（wrestler_m25_manifest.json の joints と一致すべき正解リスト）
const EXPECTED_MANNY25 = [
  'root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l',
  'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'ball_leaf_l',
  'thigh_r', 'calf_r', 'foot_r', 'ball_r', 'ball_leaf_r',
];

function isHex(v) {
  return Number.isInteger(v) && v >= 0 && v <= 0xffffff;
}

test('衣装プリセットは仕様通り 8 種が定義順で揃っている', () => {
  assert.deepEqual([...OUTFIT_IDS], [
    'tank_detective',
    'tank_ring',
    'watson_mentor',
    'watson_referee',
    'lion_mayor',
    'bobby_punk',
    'cobra_suit',
    'citizen_casual',
  ]);
  assert.equal(Object.keys(OUTFIT_PRESETS).length, 8);
  for (const id of OUTFIT_IDS) {
    const spec = OUTFIT_PRESETS[id];
    assert.equal(spec.id, id);
    assert.ok(typeof spec.label === 'string' && spec.label.length > 0, `${id} label`);
    assert.ok(typeof spec.description === 'string' && spec.description.length > 0, `${id} description`);
  }
});

test('MANNY25_BONES は Manny-25 の 25 骨一覧と完全一致する', () => {
  assert.equal(MANNY25_BONES.length, 25);
  assert.deepEqual([...MANNY25_BONES], EXPECTED_MANNY25);
});

test('全プリセットのアタッチ先ボーンが Manny-25 の 25 骨に含まれる', () => {
  const allowed = new Set(EXPECTED_MANNY25);
  for (const id of OUTFIT_IDS) {
    const spec = OUTFIT_PRESETS[id];
    assert.ok(Array.isArray(spec.accessories), `${id} accessories`);
    for (const acc of spec.accessories) {
      assert.ok(allowed.has(acc.bone), `${id}: bone=${acc.bone} が 25 骨に無い`);
      assert.ok(typeof acc.kind === 'string' && acc.kind.length > 0, `${id} kind`);
      assert.ok(isHex(acc.color), `${id} ${acc.kind} color=${acc.color}`);
      for (const v of [...acc.position, ...acc.rotation]) {
        assert.ok(Number.isFinite(v), `${id} ${acc.kind} transform 有限値`);
      }
      assert.equal(acc.position.length, 3);
      assert.equal(acc.rotation.length, 3);
    }
  }
});

test('1 キャラあたりの追加アクセサリは予算 6 メッシュ以内', () => {
  assert.equal(OUTFIT_ACCESSORY_BUDGET, 6);
  for (const id of OUTFIT_IDS) {
    const n = OUTFIT_PRESETS[id].accessories.length;
    assert.ok(n >= 1, `${id} は最低 1 個の見た目フックがある`);
    assert.ok(n <= OUTFIT_ACCESSORY_BUDGET, `${id}: ${n} 個 > 予算`);
  }
});

test('全プリセットの配色スロットが有効（arms のみ null 可）', () => {
  for (const id of OUTFIT_IDS) {
    const c = OUTFIT_PRESETS[id].colors;
    for (const slot of ['skin', 'torso', 'legs', 'feet']) {
      assert.ok(isHex(c[slot]), `${id}.${slot}=${c[slot]}`);
    }
    assert.ok(c.arms === null || isHex(c.arms), `${id}.arms=${c.arms}`);
  }
});

test('各プリセットの要点（配色・アクセサリ）が仕様通り', () => {
  const kinds = (id) => OUTFIT_PRESETS[id].accessories.map((a) => a.kind);

  // 1. タンク探偵: 紺パンツ＋白胴＋赤ネクタイ＋茶ベルト＋リストテープ×2
  assert.equal(OUTFIT_PRESETS.tank_detective.colors.legs, 0x1e2a4a);
  assert.equal(OUTFIT_PRESETS.tank_detective.colors.torso, 0xf5f1e6);
  assert.equal(OUTFIT_PRESETS.tank_detective.colors.arms, null);
  assert.deepEqual(kinds('tank_detective'), ['tie', 'belt', 'wrist_tape', 'wrist_tape']);
  assert.equal(OUTFIT_PRESETS.tank_detective.accessories[0].color, 0xb01e24);
  assert.equal(OUTFIT_PRESETS.tank_detective.accessories[1].color, 0x54331a);

  // 2. タンク・リング: 青タイツ＋チャンピオンベルト＋ブーツ×2
  assert.equal(OUTFIT_PRESETS.tank_ring.colors.torso, 0x1d4ed8);
  assert.equal(OUTFIT_PRESETS.tank_ring.colors.legs, 0x1d4ed8);
  assert.deepEqual(kinds('tank_ring'), ['champion_belt', 'belt_buckle', 'boots', 'boots']);

  // 3. ワトソン刑事: ベージュトレンチ＋フェドラ
  assert.equal(OUTFIT_PRESETS.watson_mentor.colors.torso, 0xbfa075);
  assert.ok(kinds('watson_mentor').includes('fedora'));
  assert.equal(OUTFIT_PRESETS.watson_mentor.accessories.find((a) => a.kind === 'fedora').bone, 'Head');

  // 4. ワトソン・レフェリー: 白黒縦縞＋黒パンツ
  assert.equal(OUTFIT_PRESETS.watson_referee.stripes, true);
  assert.equal(OUTFIT_PRESETS.watson_referee.colors.torsoAccent, 0x111827);
  assert.equal(OUTFIT_PRESETS.watson_referee.colors.legs, 0x111827);

  // 5. ライオン市長: 濃紺スーツ＋赤ネクタイ＋黄金たてがみ襟
  assert.equal(OUTFIT_PRESETS.lion_mayor.colors.torso, 0x1b2a52);
  assert.ok(kinds('lion_mayor').includes('mane_collar'));
  assert.equal(OUTFIT_PRESETS.lion_mayor.accessories.find((a) => a.kind === 'mane_collar').color, 0xd9a441);
  assert.ok(OUTFIT_PRESETS.lion_mayor.accessories.some((a) => a.kind === 'tie' && a.color === 0xb01e24));

  // 6. ナックル・ボビー: 赤スカジャン＋白バンダナ＋白リストバンド
  assert.equal(OUTFIT_PRESETS.bobby_punk.colors.torso, 0xc1272d);
  assert.ok(kinds('bobby_punk').includes('bandana'));
  assert.equal(OUTFIT_PRESETS.bobby_punk.accessories.find((a) => a.kind === 'bandana').bone, 'Head');

  // 7. コブラ会: ダークパープル＋金ネクタイ＋サングラス
  assert.equal(OUTFIT_PRESETS.cobra_suit.colors.torso, 0x3b1d5e);
  assert.ok(kinds('cobra_suit').includes('sunglasses'));
  assert.equal(OUTFIT_PRESETS.cobra_suit.accessories.find((a) => a.kind === 'tie').color, 0xd9a520);

  // 8. 市民: キャップ付き
  assert.ok(kinds('citizen_casual').includes('cap'));
});

test('getOutfitSpec は未知 ID・非文字列で null を返す', () => {
  assert.equal(getOutfitSpec('tank_detective'), OUTFIT_PRESETS.tank_detective);
  assert.equal(getOutfitSpec('citizen_casual'), OUTFIT_PRESETS.citizen_casual);
  assert.equal(getOutfitSpec('no_such_outfit'), null);
  assert.equal(getOutfitSpec(''), null);
  assert.equal(getOutfitSpec(null), null);
  assert.equal(getOutfitSpec(undefined), null);
  assert.equal(getOutfitSpec(42), null);
});

test('pickCitizenOutfit は決定的で 8 色パレットを一巡する', () => {
  assert.equal(CITIZEN_CASUAL_PALETTE.length, 8);
  assert.equal(new Set(CITIZEN_CASUAL_PALETTE.map((p) => p.torso)).size, 8, '8 色すべて相違');

  // 同じ seed は常に同じ
  const a = pickCitizenOutfit(12345);
  const b = pickCitizenOutfit(12345);
  assert.deepEqual(a.colors, b.colors);
  assert.equal(a.citizenIndex, b.citizenIndex);
  assert.equal(a.citizenName, b.citizenName);
  assert.deepEqual(pickCitizenOutfit('seed-x').colors, pickCitizenOutfit('seed-x').colors);

  // seeds 0..63 で 8 色すべて出現する
  const seen = new Set();
  for (let s = 0; s < 64; s++) seen.add(pickCitizenOutfit(s).citizenIndex);
  assert.deepEqual([...seen].sort((x, y) => x - y), [0, 1, 2, 3, 4, 5, 6, 7]);

  // 返値はパレットと一致し、元プリセットを汚染しない
  for (let s = 0; s < 16; s++) {
    const spec = pickCitizenOutfit(s);
    const entry = CITIZEN_CASUAL_PALETTE[spec.citizenIndex];
    assert.ok(entry, `seed=${s} index 範囲内`);
    assert.equal(spec.colors.torso, entry.torso);
    assert.equal(spec.colors.legs, entry.legs);
    assert.equal(spec.colors.feet, entry.feet);
    assert.equal(spec.accessories[0].color, entry.cap);
    assert.equal(spec.id, 'citizen_casual');
  }
  assert.equal(OUTFIT_PRESETS.citizen_casual.colors.torso, CITIZEN_CASUAL_PALETTE[0].torso);
  assert.equal(pickCitizenOutfit(null).citizenIndex, pickCitizenOutfit(0).citizenIndex);
  assert.equal(pickCitizenOutfit(undefined).citizenIndex, pickCitizenOutfit(0).citizenIndex);
});

test('outfitZoneForBone のゾーン判定（半袖は素肌・長袖は袖色）', () => {
  const tank = OUTFIT_PRESETS.tank_detective;
  const suit = OUTFIT_PRESETS.lion_mayor;
  assert.equal(outfitZoneForBone('Head', tank), 'skin');
  assert.equal(outfitZoneForBone('neck_01', tank), 'skin');
  assert.equal(outfitZoneForBone('hand_l', tank), 'skin');
  assert.equal(outfitZoneForBone('spine_03', tank), 'torso');
  assert.equal(outfitZoneForBone('clavicle_r', tank), 'torso');
  assert.equal(outfitZoneForBone('pelvis', tank), 'legs');
  assert.equal(outfitZoneForBone('thigh_l', tank), 'legs');
  assert.equal(outfitZoneForBone('calf_r', tank), 'legs');
  assert.equal(outfitZoneForBone('foot_l', tank), 'feet');
  assert.equal(outfitZoneForBone('ball_leaf_r', tank), 'feet');
  assert.equal(outfitZoneForBone('upperarm_l', tank), 'skin');
  assert.equal(outfitZoneForBone('lowerarm_r', tank), 'skin');
  assert.equal(outfitZoneForBone('upperarm_l', suit), 'arms');
  assert.equal(outfitZoneForBone('lowerarm_l', suit), 'arms');
  assert.equal(outfitZoneForBone('no_such_bone', tank), 'torso');
});

// ---------------------------------------------------------------------------
// 偽 THREE スタブによる applyOutfitToWrestler 検証
// ---------------------------------------------------------------------------

class FakeColor {
  constructor(hex = 0xffffff) { this.setHex(hex); }
  setHex(h) {
    this.r = ((h >> 16) & 0xff) / 255;
    this.g = ((h >> 8) & 0xff) / 255;
    this.b = (h & 0xff) / 255;
    return this;
  }
}

class FakeBufferAttribute {
  constructor(array, itemSize) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = Math.floor(array.length / itemSize);
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
  getW(i) { return this.array[i * this.itemSize + 3]; }
}

class FakeGeometry {
  constructor(kind, params) {
    this.kind = kind;
    this.params = params;
    this.attributes = {};
    this.disposed = false;
  }
  translate() { return this; }
  clone() {
    const g = new FakeGeometry(this.kind, this.params);
    for (const [k, attr] of Object.entries(this.attributes)) {
      g.attributes[k] = new FakeBufferAttribute(Array.from(attr.array), attr.itemSize);
    }
    return g;
  }
  setAttribute(name, attr) { this.attributes[name] = attr; }
  dispose() { this.disposed = true; }
}

class FakeVector2 { constructor(x, y) { this.x = x; this.y = y; } }
class FakeVector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class FakeEuler {
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class FakeMaterial {
  constructor(opts = {}) { Object.assign(this, opts); }
}
class FakeNode {
  constructor(name = '') {
    this.name = name;
    this.children = [];
    this.parent = null;
    this.isBone = false;
    this.isMesh = false;
    this.position = new FakeVector3();
    this.rotation = new FakeEuler();
    this.scale = new FakeVector3(1, 1, 1);
  }
  add(child) { child.parent = this; this.children.push(child); return this; }
  remove(child) {
    this.children = this.children.filter((c) => c !== child);
    if (child.parent === this) child.parent = null;
  }
  removeFromParent() { if (this.parent) this.parent.remove(this); }
  traverse(cb) {
    cb(this);
    for (const c of [...this.children]) {
      if (typeof c.traverse === 'function') c.traverse(cb);
      else cb(c);
    }
  }
  getObjectByName(name) {
    let found = null;
    this.traverse((o) => { if (!found && o.name === name) found = o; });
    return found;
  }
}
class FakeMesh extends FakeNode {
  constructor(geometry, material, name = '') {
    super(name);
    this.isMesh = true;
    this.geometry = geometry;
    this.material = material;
  }
}

function geoClass(kind) {
  return class extends FakeGeometry {
    constructor(...params) { super(kind, params); }
  };
}

const FakeTHREE = {
  Color: FakeColor,
  Vector2: FakeVector2,
  Vector3: FakeVector3,
  BufferAttribute: FakeBufferAttribute,
  BoxGeometry: geoClass('BoxGeometry'),
  CylinderGeometry: geoClass('CylinderGeometry'),
  TorusGeometry: geoClass('TorusGeometry'),
  ConeGeometry: geoClass('ConeGeometry'),
  SphereGeometry: geoClass('SphereGeometry'),
  LatheGeometry: geoClass('LatheGeometry'),
  MeshStandardMaterial: FakeMaterial,
  Mesh: FakeMesh,
  DoubleSide: 2,
};

const JOINT = Object.fromEntries(MANNY25_BONES.map((n, i) => [n, i]));

function makeFakeWrestler() {
  const root = new FakeNode('WrestlerM25');
  const bones = new Map();
  for (const name of MANNY25_BONES.slice(1)) {
    const b = new FakeNode(name);
    b.isBone = true;
    bones.set(name, b);
    root.add(b);
  }
  // 本体: 頂点0=spine_03(x=-0.45) 頂点1=spine_03(x=0.45) 頂点2=thigh_l 頂点3=foot_l 頂点4=Head
  const bodyGeo = new FakeGeometry('body', []);
  bodyGeo.attributes.position = new FakeBufferAttribute(
    [-0.45, 1.2, 0, 0.36, 1.2, 0, 0, 0.6, 0, 0, 0.05, 0, 0, 1.7, 0], 3);
  bodyGeo.attributes.skinIndex = new FakeBufferAttribute([
    JOINT.spine_03, 0, 0, 0,
    JOINT.spine_03, 0, 0, 0,
    JOINT.thigh_l, 0, 0, 0,
    JOINT.foot_l, 0, 0, 0,
    JOINT.Head, 0, 0, 0,
  ], 4);
  bodyGeo.attributes.skinWeight = new FakeBufferAttribute([
    1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
  ], 4);
  const bodyMesh = new FakeMesh(bodyGeo, new FakeMaterial({ color: 0x0000ff }), 'SuperHero_Male');
  bodyMesh.skeleton = { bones: MANNY25_BONES.map((name) => ({ name })) };
  root.add(bodyMesh);

  const eyesGeo = new FakeGeometry('eyes', []);
  eyesGeo.attributes.position = new FakeBufferAttribute([0, 1.7, 0], 3);
  eyesGeo.attributes.skinIndex = new FakeBufferAttribute([JOINT.Head, 0, 0, 0], 4);
  eyesGeo.attributes.skinWeight = new FakeBufferAttribute([1, 0, 0, 0], 4);
  const eyesMesh = new FakeMesh(eyesGeo, new FakeMaterial({ color: 0xff0000 }), 'Eyes');
  eyesMesh.skeleton = { bones: MANNY25_BONES.map((name) => ({ name })) };
  root.add(eyesMesh);

  return { root, bones, bodyMesh, eyesMesh, bodyGeo, eyesGeo };
}

function rgbOf(hex) {
  return [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
}
function assertVertColor(geo, i, hex) {
  const expected = rgbOf(hex);
  const arr = geo.attributes.color.array;
  for (let k = 0; k < 3; k++) {
    assert.ok(Math.abs(arr[i * 3 + k] - expected[k]) < 1e-6,
      `vert${i} ch${k}: got ${arr[i * 3 + k]} expected ${expected[k]} (hex=${hex.toString(16)})`);
  }
}

test('applyOutfitToWrestler: 配色ゾーンとボーン親付けが正しく働く', () => {
  const { root, bones, bodyMesh, eyesMesh, bodyGeo } = makeFakeWrestler();
  const uniforms = { dummy: true };
  const dispose = applyOutfitToWrestler(FakeTHREE, root, 'tank_detective', uniforms);
  assert.equal(typeof dispose, 'function');

  // 本体はクローンジオメトリ＋頂点カラーへ差し替わる
  assert.notEqual(bodyMesh.geometry, bodyGeo);
  assert.ok(bodyMesh.geometry.attributes.color, 'color 属性がある');
  assert.equal(bodyMesh.geometry.attributes.color.array.length, 5 * 3);
  assertVertColor(bodyMesh.geometry, 0, 0xf5f1e6); // spine_03 → 白シャツ胴
  assertVertColor(bodyMesh.geometry, 2, 0x1e2a4a); // thigh_l → 紺パンツ
  assertVertColor(bodyMesh.geometry, 3, 0x3a2517); // foot_l → 茶靴
  assertVertColor(bodyMesh.geometry, 4, 0xe8b898); // Head → 素肌
  // Eyes メッシュは目の色へ
  assertVertColor(eyesMesh.geometry, 0, 0x2a1a12);

  // アクセサリは指定ボーンの子として付く
  const byBone = (name) => bones.get(name).children.map((c) => c.name);
  assert.ok(byBone('spine_03').some((n) => n.includes('tie')), byBone('spine_03').join(','));
  assert.ok(byBone('pelvis').some((n) => n.includes('belt')));
  assert.ok(byBone('lowerarm_l').some((n) => n.includes('wrist_tape')));
  assert.ok(byBone('lowerarm_r').some((n) => n.includes('wrist_tape')));
  assert.equal(dispose.accessoryMeshes.length, 4);
  for (const m of dispose.accessoryMeshes) {
    assert.ok(m.name.startsWith('outfit-tank_detective-'), m.name);
    assert.ok(m.parent && m.parent.isBone, '親がボーン');
  }
  dispose();
});

test('applyOutfitToWrestler: レフェリー縦縞が頂点位置で交替する', () => {
  const { root, bodyMesh } = makeFakeWrestler();
  const dispose = applyOutfitToWrestler(FakeTHREE, root, 'watson_referee', {});
  // x=-0.45 は偶数バンド（白）、x=+0.45 は奇数バンド（黒）の期待
  assertVertColor(bodyMesh.geometry, 0, 0xf8fafc);
  assertVertColor(bodyMesh.geometry, 1, 0x111827);
  dispose();
});

test('applyOutfitToWrestler: 共有ジオメトリ／マテリアルが再利用され dispose で復元する', () => {
  const uniforms = { dummy: true };
  const w1 = makeFakeWrestler();
  const w2 = makeFakeWrestler();
  const d1 = applyOutfitToWrestler(FakeTHREE, w1.root, 'tank_detective', uniforms);
  const d2 = applyOutfitToWrestler(FakeTHREE, w2.root, 'tank_detective', uniforms);
  const tie1 = d1.accessoryMeshes.find((m) => m.name.includes('tie'));
  const tie2 = d2.accessoryMeshes.find((m) => m.name.includes('tie'));
  assert.equal(tie1.geometry, tie2.geometry, 'tie ジオメトリ共有');
  assert.equal(tie1.material, tie2.material, 'tie マテリアル共有');
  assert.equal(w1.bodyMesh.material, w2.bodyMesh.material, '本体マテリアル共有');

  const origGeo1 = w1.bodyGeo;
  const origMat1 = w1.bodyMesh.material === w2.bodyMesh.material ? null : null;
  d1();
  // 本体ジオメトリは元へ戻り、クローンは破棄される
  assert.equal(w1.bodyMesh.geometry, origGeo1);
  // アクセサリはボーンから外れる
  assert.equal(tie1.parent, null);
  // 冪等
  assert.doesNotThrow(() => d1());
  d2();
});

test('applyOutfitToWrestler: pickCitizenOutfit の仕様オブジェクトを直接渡せる', () => {
  const { root, bones } = makeFakeWrestler();
  const spec = pickCitizenOutfit(7);
  const dispose = applyOutfitToWrestler(FakeTHREE, root, spec, {});
  assert.equal(dispose.accessoryMeshes.length, 1);
  assert.ok(dispose.accessoryMeshes[0].name.includes('cap'));
  assert.equal(dispose.accessoryMeshes[0].parent, bones.get('Head'));
  assert.equal(dispose.accessoryMeshes[0].material.color, CITIZEN_CASUAL_PALETTE[spec.citizenIndex].cap);
  dispose();
});

test('applyOutfitToWrestler: 引数ガード（null/未知 ID でも例外なし）', () => {
  const { root } = makeFakeWrestler();
  assert.doesNotThrow(() => applyOutfitToWrestler(null, root, 'tank_detective', {})());
  assert.doesNotThrow(() => applyOutfitToWrestler(FakeTHREE, null, 'tank_detective', {})());
  const d = applyOutfitToWrestler(FakeTHREE, root, 'no_such_outfit', {});
  assert.equal(d.accessoryMeshes.length, 0);
  assert.doesNotThrow(() => d());
  assert.doesNotThrow(() => applyOutfitToWrestler(FakeTHREE, root, undefined, {})());
  // uniforms 省略でも動作する
  const w2 = makeFakeWrestler();
  const d2 = applyOutfitToWrestler(FakeTHREE, w2.root, 'cobra_suit');
  assert.equal(d2.accessoryMeshes.length, 2);
  d2();
});
