import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SKY_MOOD_PRESETS,
  SKY_MOOD_IDS,
  SKY_MOOD_MAX_DRAW_CALLS,
  SKY_CLOUD_TEX_W,
  SKY_CLOUD_TEX_H,
  SKY_CELESTIAL_TEX_W,
  SKY_CELESTIAL_TEX_H,
  evaluateSkyMood,
  bakeWatercolorCloudPixels,
  bakeCelestialAtlas,
  createPumpUpSkyMood,
} from '../js/world_v2/sky_mood.mjs';

const EPS = 1e-9;
const COLOR_KEYS = ['skyTop', 'skyMid', 'skyHorizon', 'groundHaze', 'sunColor', 'moonColor', 'starColor', 'cloudTint'];

function assertFiniteColor(c, label) {
  assert.ok(Array.isArray(c), `${label} is array`);
  assert.equal(c.length, 3, `${label} length 3`);
  for (let i = 0; i < 3; i++) {
    assert.ok(Number.isFinite(c[i]), `${label}[${i}] finite (${c[i]})`);
    assert.ok(c[i] >= 0 - EPS && c[i] <= 1 + EPS, `${label}[${i}] in [0,1] (${c[i]})`);
  }
}

function assertSnapshotFinite(m, label) {
  assert.ok(Number.isFinite(m.night), `${label} night finite`);
  assert.ok(m.night >= 0 - EPS && m.night <= 1 + EPS, `${label} night clamped (${m.night})`);
  assert.ok(Number.isFinite(m.exposure) && m.exposure > 0, `${label} exposure finite positive`);
  for (const k of COLOR_KEYS) assertFiniteColor(m[k], `${label}.${k}`);

  assert.ok(Number.isFinite(m.sunElevation) && m.sunElevation >= -90 && m.sunElevation <= 90, `${label} sunElevation`);
  assert.ok(Number.isFinite(m.sunAzimuth) && m.sunAzimuth >= 0 && m.sunAzimuth < 360, `${label} sunAzimuth`);
  assert.ok(Number.isFinite(m.sunDiskSize) && m.sunDiskSize >= 1, `${label} sunDiskSize`);
  assert.ok(Number.isFinite(m.sunVisible) && m.sunVisible >= 0 && m.sunVisible <= 1, `${label} sunVisible`);

  assert.ok(Number.isFinite(m.moonElevation) && m.moonElevation >= -90 && m.moonElevation <= 90, `${label} moonElevation`);
  assert.ok(Number.isFinite(m.moonAzimuth) && m.moonAzimuth >= 0 && m.moonAzimuth < 360, `${label} moonAzimuth`);
  assert.ok(Number.isFinite(m.moonDiskSize) && m.moonDiskSize >= 1, `${label} moonDiskSize`);
  assert.ok(Number.isFinite(m.moonVisible) && m.moonVisible >= 0 && m.moonVisible <= 1, `${label} moonVisible`);

  assert.ok(Number.isFinite(m.starIntensity) && m.starIntensity >= 0 && m.starIntensity <= 1, `${label} starIntensity`);
  assert.ok(Number.isFinite(m.starTwinkle) && m.starTwinkle >= 0 && m.starTwinkle <= 1, `${label} starTwinkle`);

  assert.ok(Number.isFinite(m.cloudOpacity) && m.cloudOpacity >= 0 && m.cloudOpacity <= 1, `${label} cloudOpacity`);
  assert.ok(Number.isFinite(m.cloudCoverage) && m.cloudCoverage >= 0 && m.cloudCoverage <= 1, `${label} cloudCoverage`);
  assert.ok(Number.isFinite(m.cloudSpeed) && m.cloudSpeed >= 0, `${label} cloudSpeed`);
  assert.ok(Number.isFinite(m.cloudHeight) && m.cloudHeight >= 0 && m.cloudHeight <= 1, `${label} cloudHeight`);
}

// ---------------------------------------------------------------------------
// 純データ / 純関数
// ---------------------------------------------------------------------------

test('プリセット: 5 ムードが揃い、必須フィールドを持つ', () => {
  assert.deepEqual(
    [...SKY_MOOD_IDS].sort(),
    ['afternoon', 'evening', 'morning', 'night', 'noir_dusk'],
  );
  for (const id of SKY_MOOD_IDS) {
    const p = SKY_MOOD_PRESETS[id];
    assert.equal(p.id, id);
    assert.ok(typeof p.label === 'string' && p.label.length > 0);
    assert.ok(Number.isFinite(p.anchorHour));
    assert.ok(Number.isFinite(p.exposure) && p.exposure > 0);
    for (const k of ['skyTop', 'skyMid', 'skyHorizon', 'groundHaze', 'sunColor', 'moonColor', 'starColor', 'cloudTint']) {
      assert.ok(Number.isInteger(p.colors[k]), `${id}.colors.${k} is hex int`);
    }
    assert.ok(Number.isFinite(p.sun.elevation) && Number.isFinite(p.sun.azimuth));
    assert.ok(Number.isFinite(p.sun.diskSize) && p.sun.diskSize > 0);
    assert.ok(Number.isFinite(p.moon.elevation) && Number.isFinite(p.moon.azimuth));
    assert.ok(Number.isFinite(p.stars.intensity) && p.stars.intensity >= 0 && p.stars.intensity <= 1);
    assert.ok(Number.isFinite(p.clouds.opacity) && p.clouds.opacity >= 0 && p.clouds.opacity <= 1);
    assert.ok(Number.isFinite(p.clouds.speed) && p.clouds.speed >= 0);
  }
  // 夜だけが星を満点にする
  assert.equal(SKY_MOOD_PRESETS.night.stars.intensity, 1.0);
  assert.equal(SKY_MOOD_PRESETS.morning.stars.intensity, 0.0);
  assert.equal(SKY_MOOD_PRESETS.night.moon.visible, 1.0);
});

test('各ムード override: 評価値は有限・クランプ済み（5 ムード全部）', () => {
  for (const id of SKY_MOOD_IDS) {
    const m = evaluateSkyMood(12, id);
    assert.equal(m.moodId, id);
    assertSnapshotFinite(m, `override:${id}`);
  }
  // night は星空が点灯し、昼は消えている
  assert.ok(evaluateSkyMood(23, 'night').starIntensity > 0.9);
  assert.equal(evaluateSkyMood(13, 'afternoon').starIntensity, 0);
});

test('24 時間連続: 全時刻で有限・クランプ済み', () => {
  for (let h = 0; h < 24; h += 0.05) {
    const m = evaluateSkyMood(h);
    assert.ok(Number.isFinite(m.hour));
    assertSnapshotFinite(m, `h=${h.toFixed(2)}`);
  }
});

test('24 時間連続: 隣接ステップで不連続ジャンプが無い', () => {
  const step = 0.05;
  let prev = evaluateSkyMood(0);
  const colorKeys = ['skyTop', 'skyMid', 'skyHorizon', 'sunColor', 'moonColor', 'cloudTint'];
  for (let h = step; h <= 24 + EPS; h += step) {
    const cur = evaluateSkyMood(h);
    for (const k of colorKeys) {
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(cur[k][c] - prev[k][c]);
        assert.ok(d < 0.25, `jump ${k}[${c}] at h=${h.toFixed(2)}: ${prev[k][c]} -> ${cur[k][c]}`);
      }
    }
    assert.ok(Math.abs(cur.night - prev.night) < 0.08, `night jump at h=${h.toFixed(2)}`);
    assert.ok(Math.abs(cur.cloudOpacity - prev.cloudOpacity) < 0.1, `cloudOpacity jump at h=${h.toFixed(2)}`);
    assert.ok(Math.abs(cur.starIntensity - prev.starIntensity) < 0.12, `starIntensity jump at h=${h.toFixed(2)}`);
    prev = cur;
  }
});

test('正午は明るく（night=0）、深夜は暗い（night=1）', () => {
  assert.equal(evaluateSkyMood(13).night, 0);
  assert.ok(evaluateSkyMood(23).night > 0.99);
});

test('境界時刻 7 / 13 / 17.8 / 23 / 0 / 24 で例外なし・有限', () => {
  for (const h of [0, 7, 13, 17.8, 23, 24, -0.0001, 23.9999]) {
    assertSnapshotFinite(evaluateSkyMood(h), `boundary h=${h}`);
  }
});

test('クランプ安全性: 異常 hour / 不正 override でも安全', () => {
  for (const h of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -100, 100, 48, -1, null, undefined, 'x']) {
    const m = evaluateSkyMood(h);
    assertSnapshotFinite(m, `bad hour=${String(h)}`);
  }
  // 不正な override は時間補間へフォールバック（noir_dusk を除く時間プリセットになる）
  const fb = evaluateSkyMood(12, 'does_not_exist');
  assert.ok(['morning', 'afternoon', 'evening', 'night'].includes(fb.moodId));
  assertSnapshotFinite(fb, 'fallback override');
});

test('ベイク: 水彩雲は 512×128 以下・セル天体アトラスも 512×128 以下', () => {
  assert.ok(SKY_CLOUD_TEX_W <= 512 && SKY_CLOUD_TEX_H <= 128);
  assert.ok(SKY_CELESTIAL_TEX_W <= 512 && SKY_CELESTIAL_TEX_H <= 128);

  const cloud = bakeWatercolorCloudPixels();
  assert.equal(cloud.length, SKY_CLOUD_TEX_W * SKY_CLOUD_TEX_H * 4);
  let opaque = 0;
  let clear = 0;
  for (let i = 3; i < cloud.length; i += 4) {
    if (cloud[i] > 200) opaque++;
    if (cloud[i] === 0) clear++;
  }
  // 雲がそれなりに在り、かつ所々抜けている（バンドとしての濃淡）
  assert.ok(opaque > 2000, `opaque px=${opaque}`);
  assert.ok(clear > 2000, `clear px=${clear}`);

  const atlas = bakeCelestialAtlas();
  assert.equal(atlas.length, SKY_CELESTIAL_TEX_W * SKY_CELESTIAL_TEX_H * 4);
  // 各セルに不透明画素が存在する（星・月・太陽）
  const cellW = SKY_CELESTIAL_TEX_W / 3;
  for (let cell = 0; cell < 3; cell++) {
    let hit = 0;
    for (let y = 0; y < SKY_CELESTIAL_TEX_H; y++) {
      for (let x = cell * cellW; x < (cell + 1) * cellW; x++) {
        if (atlas[(y * SKY_CELESTIAL_TEX_W + x) * 4 + 3] > 20) hit++;
      }
    }
    assert.ok(hit > 50, `cell ${cell} opaque px=${hit}`);
  }
});

// ---------------------------------------------------------------------------
// 偽 THREE で生成・update・dispose を Node 上で検証
// ---------------------------------------------------------------------------

class FakeVec2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
}
class FakeVec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class FakeColor {
  constructor(hex = 0xffffff) { this.hex = hex; this.r = 1; this.g = 1; this.b = 1; }
  setHex(hex) { this.hex = hex; return this; }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
}
class FakeBufferAttribute {
  constructor(array, itemSize) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = array.length / itemSize;
    this.needsUpdate = false;
  }
}
class FakeGeometry {
  constructor(kind, radius = 0) {
    this.kind = kind;
    this.radius = radius;
    this.disposed = false;
    this.attributes = {};
  }
  setAttribute(name, attr) { this.attributes[name] = attr; return this; }
  dispose() { this.disposed = true; }
}
class FakeSphereGeometry extends FakeGeometry {
  constructor(radius, w = 32, h = 20) {
    super('sphere', radius);
    const count = (w + 1) * (h + 1);
    const ys = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      ys[i] = Math.cos(t * Math.PI) * radius; // -r .. r
    }
    this.attributes.position = {
      count,
      getY: (i) => ys[i],
    };
  }
}
class FakeMaterial {
  constructor(params = {}) {
    Object.assign(this, params);
    if (params.color === undefined) this.color = new FakeColor(0xffffff);
    this.disposed = false;
  }
  dispose() { this.disposed = true; }
}
class FakeTexture {
  constructor(data, w, h, format) {
    this.image = { data, width: w, height: h };
    this.data = data;
    this.width = w;
    this.height = h;
    this.format = format;
    this.offset = new FakeVec2(0, 0);
    this.repeat = new FakeVec2(1, 1);
    this.disposed = false;
  }
  dispose() { this.disposed = true; }
}
class FakeObject3D {
  constructor() {
    this.children = [];
    this.position = new FakeVec3();
    this.renderOrder = 0;
    this.frustumCulled = true;
    this.name = '';
    this.removed = false;
  }
  add(child) { this.children.push(child); return this; }
  removeFromParent() { this.removed = true; }
}
class FakeMesh extends FakeObject3D {
  constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; }
}
class FakePoints extends FakeMesh {}

const FAKE_T = {
  Group: FakeObject3D,
  Mesh: FakeMesh,
  Points: FakePoints,
  SphereGeometry: FakeSphereGeometry,
  CylinderGeometry: class extends FakeGeometry { constructor(...a) { super('cylinder'); this.args = a; } },
  BufferGeometry: class extends FakeGeometry { constructor() { super('buffer'); } },
  BufferAttribute: FakeBufferAttribute,
  MeshBasicMaterial: FakeMaterial,
  ShaderMaterial: class extends FakeMaterial {
    constructor(params = {}) { super(params); this.uniforms = params.uniforms || {}; }
  },
  DataTexture: FakeTexture,
  Color: FakeColor,
  Vector2: FakeVec2,
  Vector3: FakeVec3,
  BackSide: 'BackSide',
  RepeatWrapping: 'RepeatWrapping',
  ClampToEdgeWrapping: 'ClampToEdgeWrapping',
  LinearFilter: 'LinearFilter',
  RGBAFormat: 'RGBAFormat',
  SRGBColorSpace: 'SRGBColorSpace',
  AdditiveBlending: 'AdditiveBlending',
};

test('生成: ドローコール = 3（<= 4）、スカイドーム/雲/天体の 3 子を持つ', () => {
  const scene = new FakeObject3D();
  const built = createPumpUpSkyMood(FAKE_T, scene);
  assert.ok(built);
  assert.equal(scene.children.length, 1);
  assert.equal(built.group, scene.children[0]);

  assert.ok(built.drawCallCount <= SKY_MOOD_MAX_DRAW_CALLS, `drawCallCount=${built.drawCallCount}`);
  assert.equal(built.drawCallCount, 3);
  assert.equal(built.group.children.length, 3);
  assert.equal(built.group.children.length, built.drawCallCount);

  // 3 つの子はそれぞれ Mesh(空), Mesh(雲), Points(天体)
  assert.equal(built.skyMesh, built.group.children[0]);
  assert.equal(built.cloudMesh, built.group.children[1]);
  assert.equal(built.celestialPoints, built.group.children[2]);

  // 天体は Points + ShaderMaterial、追加ドローコールは発生しない
  assert.ok(built.celestialPoints.material);
  assert.ok(built.celestialPoints.material.uniforms.uAtlas);

  // 雲テクスチャは <= 512×128
  const cloudTex = built.cloudMesh.material.map;
  assert.ok(cloudTex.width <= 512 && cloudTex.height <= 128);
});

test('生成: 頂点色がシェーダへ渡り、雲マテリアルは透過・深度書き込みなし', () => {
  const scene = new FakeObject3D();
  const built = createPumpUpSkyMood(FAKE_T, scene);
  assert.ok(built.skyMesh.geometry.attributes.color);
  assert.equal(built.skyMesh.material.vertexColors, true);
  assert.equal(built.skyMesh.material.depthWrite, false);
  assert.equal(built.cloudMesh.material.transparent, true);
  assert.equal(built.cloudMesh.material.depthWrite, false);
  assert.equal(built.celestialPoints.material.transparent, true);
  assert.equal(built.celestialPoints.material.depthWrite, false);
});

test('update: 昼→夜で星/月の不透明度と雲の色・UV が変化し例外なし', () => {
  const scene = new FakeObject3D();
  const built = createPumpUpSkyMood(FAKE_T, scene);
  const uniforms = built.celestialPoints.material.uniforms;

  built.update(0.016, { hour: 13 });
  const dayStar = uniforms.uStarOpacity.value;
  const dayCloudR = built.cloudMesh.material.color.r;
  const offsetBefore = built.cloudMesh.material.map.offset.x;

  built.update(0.25, { hour: 23 });
  const nightStar = uniforms.uStarOpacity.value;
  const nightCloudR = built.cloudMesh.material.color.r;

  assert.ok(dayStar < 0.001, `dayStar=${dayStar}`);
  assert.ok(nightStar > 0.9, `nightStar=${nightStar}`);
  assert.ok(uniforms.uMoonOpacity.value > 0.5, `moonOpacity=${uniforms.uMoonOpacity.value}`);
  assert.notEqual(dayCloudR, nightCloudR);
  assert.ok(built.cloudMesh.material.map.offset.x !== offsetBefore, 'cloud UV scrolled');

  // 異常入力でも落ちない
  assert.doesNotThrow(() => built.update(0, {}));
  assert.doesNotThrow(() => built.update(Number.NaN));
  assert.doesNotThrow(() => built.update(0.016, { hour: 'oops', moodOverride: 'nope' }));

  // 追従: カメラ位置へグループが移動
  built.update(0.016, { hour: 13 }, { position: { x: 5, y: 1, z: -9 } });
  assert.equal(built.group.position.x, 5);
  assert.equal(built.group.position.z, -9);
});

test('update: mood override が照明一連へ反映される（noir_dusk）', () => {
  const scene = new FakeObject3D();
  const built = createPumpUpSkyMood(FAKE_T, scene);
  built.update(0.016, { hour: 12, moodOverride: 'noir_dusk' });
  assert.equal(built.mood.moodId, 'noir_dusk');
  assert.ok(built.celestialPoints.material.uniforms.uSunOpacity.value > 0.3);
});

test('dispose: グループを外して資源を破棄、二重 dispose も安全', () => {
  const scene = new FakeObject3D();
  const built = createPumpUpSkyMood(FAKE_T, scene);
  built.dispose();
  assert.equal(built.group.removed, true);
  assert.equal(built.skyMesh.geometry.disposed, true);
  assert.equal(built.cloudMesh.material.map.disposed, true);
  assert.equal(built.celestialPoints.material.disposed, true);
  assert.doesNotThrow(() => built.dispose());
});

test('生成ガード: T や scene が無ければ null', () => {
  assert.equal(createPumpUpSkyMood(null, new FakeObject3D()), null);
  assert.equal(createPumpUpSkyMood(FAKE_T, null), null);
});
