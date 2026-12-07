import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACE_EXPRESSIONS,
  FACE_PLATE_CFG,
  FACE_PRESETS,
  FACE_PRESET_IDS,
  FACE_TEXTURE_SIZE,
  attachFacePlate,
  clearFaceTextureCache,
  createFacePlate,
  drawFaceCanvas,
  getFaceSpec,
  getFaceTexture,
  getFaceTextureCacheSize,
} from '../js/actors/face_atlas.mjs';

const EXPECTED_IDS = [
  'tank', 'watson', 'lion_mask', 'bobby', 'thug_b',
  'mafia', 'cobra_agent', 'cobra_quincy', 'cat_mask', 'citizen',
];
const HEX = /^#[0-9a-f]{6}$/i;

test('プリセット定義: 10 キャラが仕様順で揃い、全 30 パターンが解決できる', () => {
  assert.deepEqual([...FACE_PRESET_IDS], EXPECTED_IDS);
  assert.equal(Object.keys(FACE_PRESETS).length, 10);
  assert.deepEqual([...FACE_EXPRESSIONS], ['normal', 'fierce', 'pain']);
  assert.equal(FACE_TEXTURE_SIZE, 256);

  let combos = 0;
  for (const id of EXPECTED_IDS) {
    const preset = FACE_PRESETS[id];
    assert.ok(preset, `preset ${id} exists`);
    assert.equal(preset.id, id);
    assert.ok(typeof preset.labelJa === 'string' && preset.labelJa.length > 0, `${id} labelJa`);
    for (const field of ['skin', 'skinShadow', 'skinHighlight', 'lip', 'hairColor', 'browColor', 'eyeColor']) {
      assert.match(preset[field], HEX, `${id}.${field} = ${preset[field]}`);
    }
    assert.ok(preset.faceWidth >= 120 && preset.faceWidth <= 200, `${id} faceWidth`);
    assert.ok(preset.browThickness > 0, `${id} browThickness`);
    assert.ok(['none', 'sunglasses', 'goggles'].includes(preset.glassesStyle), `${id} glassesStyle`);
    assert.ok(['none', 'lion', 'cat', 'half'].includes(preset.maskStyle), `${id} maskStyle`);
    assert.ok(Object.isFrozen(preset), `${id} preset is frozen`);

    for (const expr of FACE_EXPRESSIONS) {
      const spec = getFaceSpec(id, expr);
      combos++;
      assert.equal(spec.presetId, id);
      assert.equal(spec.expression, expr);
      assert.equal(spec.fallbackPreset, false);
      assert.equal(spec.fallbackExpression, false);
      assert.ok(typeof spec.mouthType === 'string' && spec.mouthType.length > 0, `${id}/${expr} mouthType`);
      assert.ok(Number.isFinite(spec.browSlantDeg), `${id}/${expr} browSlantDeg`);
      assert.ok(spec.mouthWidthPx > 0, `${id}/${expr} mouthWidthPx`);
      assert.equal(typeof spec.sweat, 'boolean');
      assert.equal(typeof spec.eyeClosed, 'boolean');
    }
  }
  assert.equal(combos, 30);
});

test('キャラ別特徴が仕様どおり定義されている', () => {
  assert.equal(FACE_PRESETS.tank.browThickness >= 10, true); // 太眉
  assert.equal(FACE_PRESETS.watson.beardStyle, 'fullWhite'); // 白ヒゲ
  assert.equal(FACE_PRESETS.watson.hairStyle, 'baldSides');
  assert.equal(FACE_PRESETS.lion_mask.maskStyle, 'lion'); // 黄金＆赤マスク
  assert.equal(FACE_PRESETS.lion_mask.maskBase, '#e8a91c');
  assert.equal(FACE_PRESETS.lion_mask.maskAccent, '#c1271b');
  assert.equal(FACE_PRESETS.bobby.noseBandage, true); // 鼻絆創膏
  assert.equal(FACE_PRESETS.bobby.eyeShape, 'sharp'); // 鋭い目つき
  assert.equal(getFaceSpec('bobby', 'normal').mouthType, 'smirk'); // ニヤリ口
  assert.equal(FACE_PRESETS.thug_b.glassesStyle, 'sunglasses');
  assert.equal(FACE_PRESETS.thug_b.beardStyle, 'stubbleDark'); // 無精ヒゲ
  assert.equal(FACE_PRESETS.mafia.glassesStyle, 'sunglasses');
  assert.equal(FACE_PRESETS.mafia.scar, 'cheek'); // 傷跡
  assert.equal(FACE_PRESETS.cobra_agent.glassesStyle, 'goggles'); // 紫ゴーグル
  assert.equal(FACE_PRESETS.cobra_agent.maskStyle, 'half'); // マスク風
  assert.equal(FACE_PRESETS.cobra_quincy.hairStyle, 'slickback'); // オールバック
  assert.equal(FACE_PRESETS.cat_mask.maskStyle, 'cat'); // 猫マスク
  assert.equal(FACE_PRESETS.citizen.blush > 0.3, true); // 親しみやすさ
});

test('表情の差分: fierce は眉が内側に下がり目が細まり、pain は目が閉じて汗が出る', () => {
  for (const id of EXPECTED_IDS) {
    const normal = getFaceSpec(id, 'normal');
    const fierce = getFaceSpec(id, 'fierce');
    const pain = getFaceSpec(id, 'pain');
    assert.ok(fierce.browSlantDeg > normal.browSlantDeg, `${id} fierce brow down`);
    assert.ok(pain.browSlantDeg < normal.browSlantDeg, `${id} pain brow up (inner)`);
    assert.notEqual(pain.mouthType, normal.mouthType, `${id} pain mouth differs`);
    // グラス系以外は pain で目が閉じる
    if (FACE_PRESETS[id].glassesStyle === 'none' && FACE_PRESETS[id].maskStyle === 'none') {
      assert.equal(pain.eyeClosed, true, `${id} pain eyes closed`);
      assert.equal(normal.eyeClosed, false, `${id} normal eyes open`);
      assert.ok(fierce.eyeOpenFactor < normal.eyeOpenFactor, `${id} fierce squint`);
    }
    if (FACE_PRESETS[id].maskStyle === 'lion' || FACE_PRESETS[id].maskStyle === 'cat') {
      assert.equal(pain.eyeMode, 'maskHoles');
      assert.equal(pain.sweat, false, `${id} mask face has no sweat`);
    }
    if (FACE_PRESETS[id].sweatProne) {
      assert.equal(pain.sweat, true, `${id} pain sweat`);
      assert.equal(normal.sweat, false, `${id} normal no sweat`);
    }
  }
  // 目モードの割り当て
  assert.equal(getFaceSpec('thug_b', 'pain').eyeMode, 'glasses');
  assert.equal(getFaceSpec('mafia', 'fierce').eyeMode, 'glasses');
  assert.equal(getFaceSpec('cobra_agent', 'normal').eyeMode, 'goggles');
  assert.equal(getFaceSpec('lion_mask', 'pain').eyeMode, 'maskHoles');
  assert.equal(getFaceSpec('cat_mask', 'fierce').eyeMode, 'maskHoles');
  assert.equal(getFaceSpec('tank', 'normal').eyeMode, 'open');
});

test('フォールバック安全性: 未知 ID/表情/変な型でも例外なく市民・通常へ寄せる', () => {
  const citizen = getFaceSpec('citizen', 'normal');
  const unknownPreset = getFaceSpec('does_not_exist', 'fierce');
  assert.equal(unknownPreset.presetId, 'citizen');
  assert.equal(unknownPreset.fallbackPreset, true);
  assert.equal(unknownPreset.expression, 'fierce');
  assert.equal(unknownPreset.labelJa, citizen.labelJa);

  const unknownExpr = getFaceSpec('tank', 'happy');
  assert.equal(unknownExpr.presetId, 'tank');
  assert.equal(unknownExpr.expression, 'normal');
  assert.equal(unknownExpr.fallbackExpression, true);

  for (const bad of [undefined, null, 42, {}, [], '']) {
    assert.doesNotThrow(() => getFaceSpec(bad, bad));
    const spec = getFaceSpec(bad, bad);
    assert.equal(spec.presetId, 'citizen');
    assert.equal(spec.expression, 'normal');
  }
  assert.doesNotThrow(() => getFaceSpec());
  // 解決後の描画内容は citizen/normal と一致する（請求値・フォールバック印だけが異なる）
  const stripMeta = ({ requestedPresetId, requestedExpression, fallbackPreset, fallbackExpression, ...rest }) => rest;
  assert.deepEqual(stripMeta(getFaceSpec('nope', 'nope')), stripMeta(getFaceSpec('citizen', 'normal')));
});

test('純関数性: 同一入力で同一結果、戻り値を変えてもプリセットは汚れない', () => {
  const a = getFaceSpec('mafia', 'pain');
  const b = getFaceSpec('mafia', 'pain');
  assert.deepEqual(a, b);
  assert.notEqual(a, b);
  a.skin = '#000000';
  a.mouthType = 'broken';
  assert.equal(FACE_PRESETS.mafia.skin, '#e5b088');
  assert.equal(getFaceSpec('mafia', 'pain').mouthType, 'grimaceWavy');

  // 全 30 パターンが決定的（描画の種がぶれない前提）
  for (const id of EXPECTED_IDS) {
    for (const expr of FACE_EXPRESSIONS) {
      assert.deepEqual(getFaceSpec(id, expr), getFaceSpec(id, expr), `${id}/${expr} deterministic`);
    }
  }
});

// --- 偽 CanvasRenderingContext2D で描画経路を Node 上で検証する ----------------
class FakeCtx {
  constructor() {
    this.ops = [];
    this.fillStyle = '';
    this.strokeStyle = '';
    this.lineWidth = 1;
    this.lineCap = '';
    this.lineJoin = '';
    this.globalAlpha = 1;
    this.transforms = [];
    this.fillCount = 0;
    this.strokeCount = 0;
  }
  save() { this.ops.push('save'); }
  restore() { this.ops.push('restore'); }
  setTransform(a, b, c, d, e, f) { this.transforms.push([a, b, c, d, e, f]); }
  beginPath() { this.ops.push('beginPath'); }
  moveTo() { this.ops.push('moveTo'); }
  lineTo() { this.ops.push('lineTo'); }
  quadraticCurveTo() { this.ops.push('quadraticCurveTo'); }
  bezierCurveTo() { this.ops.push('bezierCurveTo'); }
  arc() { this.ops.push('arc'); }
  ellipse() { this.ops.push('ellipse'); }
  closePath() { this.ops.push('closePath'); }
  fill() { this.ops.push('fill'); this.fillCount++; }
  stroke() { this.ops.push('stroke'); this.strokeCount++; }
  fillRect() { this.ops.push('fillRect'); this.fillCount++; }
  strokeRect() { this.ops.push('strokeRect'); this.strokeCount++; }
  clip() { this.ops.push('clip'); }
  translate() { this.ops.push('translate'); }
  rotate() { this.ops.push('rotate'); }
  scale() { this.ops.push('scale'); }
  setLineDash() { this.ops.push('setLineDash'); }
}

test('drawFaceCanvas: 全 30 パターンが描画され、size スケールが効く', () => {
  for (const id of EXPECTED_IDS) {
    for (const expr of FACE_EXPRESSIONS) {
      const ctx = new FakeCtx();
      const spec = drawFaceCanvas(ctx, id, expr);
      assert.ok(spec, `${id}/${expr} returns spec`);
      assert.equal(spec.presetId, id);
      assert.equal(spec.expression, expr);
      assert.ok(ctx.fillCount >= 8, `${id}/${expr} fill ops = ${ctx.fillCount}`);
      assert.ok(ctx.strokeCount >= 3, `${id}/${expr} stroke ops = ${ctx.strokeCount}`);
      assert.ok(ctx.ops.includes('save') && ctx.ops.includes('restore'), `${id}/${expr} save/restore`);
      // 256 基準なので size 既定では単位行列
      assert.deepEqual(ctx.transforms[0], [1, 0, 0, 1, 0, 0], `${id}/${expr} identity transform`);
    }
  }
  const half = new FakeCtx();
  drawFaceCanvas(half, 'tank', 'normal', 128);
  assert.deepEqual(half.transforms[0], [0.5, 0, 0, 0.5, 0, 0]);
  const dbl = new FakeCtx();
  drawFaceCanvas(dbl, 'tank', 'normal', 512);
  assert.deepEqual(dbl.transforms[0], [2, 0, 0, 2, 0, 0]);
});

test('drawFaceCanvas: フォールバックと無効 ctx でも安全', () => {
  const ctx = new FakeCtx();
  const spec = drawFaceCanvas(ctx, 'unknown_hero', 'rage');
  assert.equal(spec.presetId, 'citizen');
  assert.equal(spec.expression, 'normal');
  assert.ok(ctx.fillCount >= 8);
  assert.doesNotThrow(() => drawFaceCanvas(new FakeCtx(), null, undefined));
  assert.equal(drawFaceCanvas(null, 'tank', 'normal'), null);
  assert.equal(drawFaceCanvas(undefined, 'tank', 'normal'), null);
  assert.equal(drawFaceCanvas({}, 'tank', 'normal'), null);
});

// --- 偽 document / 偽 THREE でテクスチャキャッシュとプレートを検証する ---------
class FakeVec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class FakeCanvas {
  constructor() { this.width = 0; this.height = 0; this.ctx = new FakeCtx(); }
  getContext(kind) { return kind === '2d' ? this.ctx : null; }
}
class FakeCanvasTexture {
  constructor(canvas) {
    this.canvas = canvas;
    this.colorSpace = null;
    this.needsUpdate = false;
    this.disposed = false;
  }
  dispose() { this.disposed = true; }
}
class FakeGeometry {
  constructor(...args) { this.args = args; this.disposed = false; }
  dispose() { this.disposed = true; }
}
class FakeMaterial {
  constructor(params = {}) { Object.assign(this, params); this.disposed = false; }
  dispose() { this.disposed = true; }
}
class FakeMesh {
  constructor(geo, mat) {
    this.geometry = geo;
    this.material = mat;
    this.position = new FakeVec3();
    this.rotation = { x: 0, y: 0, z: 0 };
    this.scale = new FakeVec3(1, 1, 1);
    this.name = '';
    this.userData = {};
    this.castShadow = true;
    this.receiveShadow = true;
  }
}
class FakeBone {
  constructor() { this.children = []; }
  add(child) { this.children.push(child); return this; }
}
const FAKE_T = {
  CanvasTexture: FakeCanvasTexture,
  SphereGeometry: FakeGeometry,
  MeshStandardMaterial: FakeMaterial,
  MeshBasicMaterial: FakeMaterial,
  Mesh: FakeMesh,
  SRGBColorSpace: 'SRGBColorSpace',
  FrontSide: 'FrontSide',
};

test('getFaceTexture: 256×256 で生成され、同一組み合わせはキャッシュ再利用される', () => {
  clearFaceTextureCache();
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => new FakeCanvas() };
  try {
    assert.equal(getFaceTextureCacheSize(), 0);
    const t1 = getFaceTexture(FAKE_T, 'tank', 'normal');
    assert.ok(t1 instanceof FakeCanvasTexture);
    assert.equal(t1.canvas.width, FACE_TEXTURE_SIZE);
    assert.equal(t1.canvas.height, FACE_TEXTURE_SIZE);
    assert.equal(t1.colorSpace, 'SRGBColorSpace');
    assert.equal(t1.needsUpdate, true);
    assert.ok(t1.canvas.ctx.fillCount >= 8);

    const t1again = getFaceTexture(FAKE_T, 'tank', 'normal');
    assert.equal(t1again, t1, 'same combo returns cached instance');
    assert.equal(getFaceTextureCacheSize(), 1);

    const t2 = getFaceTexture(FAKE_T, 'tank', 'pain');
    assert.notEqual(t2, t1);
    assert.equal(getFaceTextureCacheSize(), 2);

    // フォールバック（未知ID→citizen / 未知表情→normal）も同じキャッシュ枠に寄る
    const tCitizen = getFaceTexture(FAKE_T, 'citizen', 'normal');
    const tFallback = getFaceTexture(FAKE_T, 'nobody', 'normal');
    assert.equal(tFallback, tCitizen);
    const tBadExpr = getFaceSpec('tank', 'normal');
    assert.equal(getFaceTexture(FAKE_T, 'tank', 'rage'), getFaceTexture(FAKE_T, tBadExpr.presetId, 'normal'));

    // 全 30 パターン揃えるとキャッシュは 30 枚（上限固定）
    for (const id of EXPECTED_IDS) for (const expr of FACE_EXPRESSIONS) getFaceTexture(FAKE_T, id, expr);
    assert.equal(getFaceTextureCacheSize(), 30);

    clearFaceTextureCache();
    assert.equal(getFaceTextureCacheSize(), 0);
    assert.equal(t1.disposed, true);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('getFaceTexture: DOM が無い環境や T 不備では null を返す', () => {
  clearFaceTextureCache();
  assert.equal(typeof document, 'undefined');
  assert.equal(getFaceTexture(FAKE_T, 'tank', 'normal'), null);
  assert.equal(getFaceTexture(null, 'tank', 'normal'), null);
  assert.equal(getFaceTexture({}, 'tank', 'normal'), null);
  assert.equal(getFaceTextureCacheSize(), 0);
});

test('createFacePlate: 球面パッチ＋共有テクスチャのプレートを生成し、親へ付けられる', () => {
  clearFaceTextureCache();
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => new FakeCanvas() };
  try {
    const plate = createFacePlate(FAKE_T, 'lion_mask', 'fierce');
    assert.ok(plate instanceof FakeMesh);
    assert.equal(plate.name, 'FacePlate_lion_mask_fierce');
    // SphereGeometry(radius, wSeg, hSeg, phiStart, phiLength, thetaStart, thetaLength)
    const [radius, wSeg, hSeg, phiStart, phiLength, thetaStart, thetaLength] = plate.geometry.args;
    assert.equal(radius, FACE_PLATE_CFG.radius);
    assert.equal(wSeg, FACE_PLATE_CFG.widthSegments);
    assert.equal(hSeg, FACE_PLATE_CFG.heightSegments);
    assert.ok(Math.abs(phiStart - (Math.PI / 2 - FACE_PLATE_CFG.phiLength / 2)) < 1e-12);
    assert.equal(phiLength, FACE_PLATE_CFG.phiLength);
    assert.equal(thetaStart, FACE_PLATE_CFG.thetaStart);
    assert.equal(thetaLength, FACE_PLATE_CFG.thetaLength);
    // 前方(+Z)に寄せ、上にオフセット
    assert.equal(plate.position.y, FACE_PLATE_CFG.offsetUp);
    assert.equal(plate.position.z, FACE_PLATE_CFG.offsetForward);
    assert.deepEqual([plate.scale.x, plate.scale.y, plate.scale.z], [...FACE_PLATE_CFG.scale]);
    assert.equal(plate.castShadow, false);
    assert.equal(plate.userData.isFacePlate, true);
    assert.equal(plate.userData.presetId, 'lion_mask');
    assert.equal(plate.userData.expression, 'fierce');
    assert.ok(plate.userData.texture instanceof FakeCanvasTexture);
    assert.equal(plate.material.map, plate.userData.texture);
    assert.equal(plate.material.side, 'FrontSide');

    // テクスチャはキャッシュ共有、プレート破棄でテクスチャは消えない
    const plate2 = createFacePlate(FAKE_T, 'lion_mask', 'fierce');
    assert.equal(plate2.material.map, plate.material.map);
    assert.equal(getFaceTextureCacheSize(), 1);
    plate.userData.disposePlate();
    assert.equal(plate.geometry.disposed, true);
    assert.equal(plate.material.disposed, true);
    assert.equal(plate.userData.texture.disposed, false);
    assert.equal(getFaceTextureCacheSize(), 1);

    // parent オプションで直接追加
    const bone = new FakeBone();
    const plate3 = createFacePlate(FAKE_T, 'bobby', 'normal', { parent: bone });
    assert.equal(bone.children.length, 1);
    assert.equal(bone.children[0], plate3);

    // attachFacePlate は Head ボーン前提の薄いラッパー
    const bone2 = new FakeBone();
    const attached = attachFacePlate(FAKE_T, bone2, 'tank', 'pain');
    assert.ok(attached);
    assert.equal(bone2.children[0], attached);
    assert.equal(attached.userData.expression, 'pain');

    // フォールバックも安全
    const fb = createFacePlate(FAKE_T, 'ghost', 'rage');
    assert.equal(fb.userData.presetId, 'citizen');
    assert.equal(fb.userData.expression, 'normal');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
  assert.equal(createFacePlate(null, 'tank', 'normal'), null);
  assert.equal(createFacePlate({}, 'tank', 'normal'), null);
  assert.equal(attachFacePlate(FAKE_T, null, 'tank', 'normal'), null);
  assert.equal(attachFacePlate(FAKE_T, {}, 'tank', 'normal'), null);
});
