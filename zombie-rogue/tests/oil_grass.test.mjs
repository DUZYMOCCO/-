// 水彩・ガッシュ背景美術調の草カーペット／ステルス草むら仕上げの検証。
//
// - UV が 0..1 のカードマッピングになっていること
// - 法線が上向き (0,1,0) へ大きくブレンドされていること
// - alphaTest 0.42 / transparent false / DoubleSide（アルファ抜き・オーバードロー無し）
// - 風の波シェーダー: 傾き（ワールド空間の2層うねり）＋葉先の明暗波
// - Node（document 無し）でも安全に動くこと
// - dispose() が幾何・材質・テクスチャを後始末すること
import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../zombie-tps/vendor/three.module.min.js';
import {
  createGrassCarpet,
  makeGrassTuftGeometry,
  paintGrassCard,
  GRASS_CARD_TEX_SIZE,
} from '../js/grass_carpet.mjs';
import {
  createStealthGrassVisuals,
  planStealthGrass,
  paintReedCard,
  STEALTH_CARD_TEX_SIZE,
} from '../js/stealth_grass.mjs';

// ── ブラウザ Canvas 2D の最小モック（描画呼び出しを数えるだけ） ────────
function makeMockCanvas(size) {
  const calls = { stroke: 0, fill: 0, ellipse: 0, arc: 0, fillRect: 0, gradients: 0 };
  const noop = () => {};
  const gradient = { addColorStop: noop };
  const ctx = {
    canvas: null,
    lineCap: 'round', lineJoin: 'round', lineWidth: 1, strokeStyle: '#000', fillStyle: '#000',
    clearRect: noop,
    fillRect: () => { calls.fillRect++; },
    beginPath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop,
    stroke: () => { calls.stroke++; },
    fill: () => { calls.fill++; },
    ellipse: () => { calls.ellipse++; },
    arc: () => { calls.arc++; },
    createLinearGradient: () => { calls.gradients++; return gradient; },
  };
  const canvas = {
    width: size,
    height: size,
    getContext: (kind) => (kind === '2d' ? ctx : null),
  };
  return { canvas, calls };
}

function withFakeDocument(fn) {
  const prev = globalThis.document;
  const created = [];
  const mock = makeMockCanvas(GRASS_CARD_TEX_SIZE);
  globalThis.document = {
    createElement: (tag) => {
      assert.equal(tag, 'canvas', 'only canvas elements are created');
      const c = { width: 0, height: 0, getContext: mock.canvas.getContext };
      created.push(c);
      return c;
    },
  };
  try {
    return fn(created);
  } finally {
    if (prev === undefined) delete globalThis.document;
    else globalThis.document = prev;
  }
}

const flatTerrain = (overrides = {}) => ({
  heightAt: () => 0.5,
  normalAt: () => ({ slope: 0.1 }),
  roadDistance: () => 1e9,
  pads: [],
  ...overrides,
});

// ── grass_carpet ──────────────────────────────────────────────────────

test('grass tuft geometry: UV 0..1 cards and up-facing blended normals', () => {
  const geo = makeGrassTuftGeometry(T);
  try {
    const uv = geo.attributes.uv;
    assert.ok(uv, 'uv attribute exists');
    assert.equal(uv.itemSize, 2, 'uv is vec2');
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (let i = 0; i < uv.count; i++) {
      uMin = Math.min(uMin, uv.getX(i)); uMax = Math.max(uMax, uv.getX(i));
      vMin = Math.min(vMin, uv.getY(i)); vMax = Math.max(vMax, uv.getY(i));
    }
    assert.ok(uMin >= 0 && uMax <= 1, `u in 0..1 (${uMin}..${uMax})`);
    assert.ok(vMin >= 0 && vMax <= 1, `v in 0..1 (${vMin}..${vMax})`);
    assert.ok(uMax - uMin > 0.9, 'card spans nearly the full texture width');
    assert.ok(vMax - vMin > 0.9, 'card spans root to tip');

    // 法線は上向き (0,1,0) へ 85% ブレンド → y 成分が支配的。
    const nor = geo.attributes.normal;
    for (let i = 0; i < nor.count; i++) {
      const ny = nor.getY(i);
      const len = Math.hypot(nor.getX(i), ny, nor.getZ(i));
      assert.ok(Math.abs(len - 1) < 1e-4, `normal ${i} is unit length`);
      assert.ok(ny > 0.88, `normal ${i} points up (ny=${ny})`);
    }
  } finally {
    geo.dispose();
  }
});

test('grass carpet material: alphaTest 0.42, opaque, double-sided, watercolor wave shader', () => {
  withFakeDocument(() => {
    const scene = new T.Scene();
    const carpet = createGrassCarpet(T, scene, {
      terrain: flatTerrain(), radius: 20, cellSize: 1.65, maxInstances: 800,
    });
    try {
      const material = carpet.mesh.material;
      assert.ok(material.map, 'alpha-cut card texture is attached');
      assert.equal(material.alphaTest, 0.42, 'alphaTest 0.42 (no soft overdraw)');
      assert.equal(material.transparent, false, 'transparent false keeps the depth sort sane');
      assert.equal(material.depthWrite, true, 'depthWrite stays on');
      assert.equal(material.side, T.DoubleSide, 'DoubleSide cards');
      assert.ok(String(material.customProgramCacheKey()).includes('grass-carpet'),
        'grass shader hook is keyed');

      const shader = {
        uniforms: {},
        vertexShader: '#include <common>\n#include <begin_vertex>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <fog_vertex>',
        fragmentShader: '#include <common>\n#include <fog_fragment>\n#include <opaque_fragment>',
      };
      material.onBeforeCompile(shader, null);

      // 風の波: 2 層のワールド空間うねり（傾き）と、葉先の明暗波 varying。
      assert.ok(shader.vertexShader.includes('wavePhase1'), 'first world-space wave layer');
      assert.ok(shader.vertexShader.includes('wavePhase2'), 'second world-space wave layer');
      assert.ok(shader.vertexShader.includes('instPosW.x * 0.11'), '0.11 wave frequency (wave over the field)');
      assert.ok(shader.vertexShader.includes('instPosW.z * 0.08'), '0.08 wave frequency');
      assert.ok(shader.vertexShader.includes('uTime * 1.45'), 'waves travel at 1.45 speed');
      assert.ok(shader.vertexShader.includes('varying float vGrassWave'), 'wave varying declared');
      assert.ok(shader.vertexShader.includes('windDir'), 'waves push along a wind direction');
      assert.ok(shader.vertexShader.includes('uPlayerPos'), 'player parting retained');
      assert.ok(!shader.vertexShader.includes('#include <project_vertex>'), 'project_vertex replaced');

      // 波の背の葉先発光（明暗波）と逆光透過、寒色の接地AO。
      assert.ok(shader.fragmentShader.includes('varying float vGrassWave'), 'fragment receives wave crest');
      assert.ok(shader.fragmentShader.includes('vGrassWave * tipMask'), 'crest brightens the tips');
      assert.ok(shader.fragmentShader.includes('backLit'), 'backlit translucency retained');
      assert.ok(shader.fragmentShader.includes('groundAO'), 'grounded blue-violet AO at the base');
      assert.ok(shader.fragmentShader.includes('#include <opaque_fragment>'), 'opaque fragment include kept');
    } finally {
      carpet.dispose();
    }
    assert.equal(scene.children.length, 0, 'dispose clears the scene');
  });
});

test('grass card painting draws fine blades, flower accents, and is Node-safe', () => {
  const { canvas, calls } = makeMockCanvas(GRASS_CARD_TEX_SIZE);
  const out = paintGrassCard(canvas);
  assert.ok(out && out.blades >= 28 && out.blades <= 40, `blade count ${out?.blades}`);
  assert.ok(calls.stroke > 100, `blade strokes painted (${calls.stroke})`);
  assert.ok(calls.ellipse > 0, 'flower petals / seed dots painted');
  assert.ok(calls.arc > 0, 'flower centers painted');
  assert.equal(calls.fillRect, 0, 'no opaque horizontal bottom slab on alpha-test grass card');

  // document が無い環境ではテクスチャ生成が null に倒れ、例外を投げない。
  assert.equal(typeof globalThis.document, 'undefined', 'no document in plain Node');
  const scene = new T.Scene();
  const carpet = createGrassCarpet(T, scene, { terrain: flatTerrain(), radius: 16, maxInstances: 400 });
  try {
    assert.ok(carpet.mesh.material.map == null, 'no texture without document');
    assert.ok(carpet.mesh.count > 50, 'vertex-color fallback still grows tufts');
  } finally {
    carpet.dispose();
  }
  assert.equal(scene.children.length, 0, 'null-texture carpet disposes cleanly');
});

test('grass carpet disposal releases geometry, material and the card texture', () => {
  withFakeDocument(() => {
    const scene = new T.Scene();
    const carpet = createGrassCarpet(T, scene, { terrain: flatTerrain(), radius: 16, maxInstances: 400 });
    const geo = carpet.mesh.geometry;
    const mat = carpet.mesh.material;
    const tex = mat.map;
    let geoCalled = 0, matCalled = 0, texCalled = 0;
    const wrap = (obj, mine, bump) => {
      const orig = obj.dispose;
      obj.dispose = function disposed(...args) { bump(); obj.dispose = orig; return orig.apply(this, args); };
      return mine;
    };
    wrap(geo, null, () => { geoCalled++; });
    wrap(mat, null, () => { matCalled++; });
    wrap(tex, null, () => { texCalled++; });
    carpet.dispose();
    assert.equal(geoCalled, 1, 'geometry disposed');
    assert.equal(matCalled, 1, 'material disposed');
    assert.equal(texCalled, 1, 'card texture disposed');
    carpet.dispose();
    assert.equal(geoCalled, 1, 'double dispose is a no-op');
    assert.equal(scene.children.length, 0, 'root detached');
  });
});

// ── stealth_grass ─────────────────────────────────────────────────────

test('stealth reed card: watercolor palette, translucent plumes, Node-safe', () => {
  const { canvas, calls } = makeMockCanvas(STEALTH_CARD_TEX_SIZE);
  const out = paintReedCard(canvas);
  assert.ok(out && out.blades >= 24 && out.blades <= 36, `reed blade count ${out?.blades}`);
  assert.ok(calls.stroke > 100, `reed strokes painted (${calls.stroke})`);
  assert.equal(calls.fillRect, 0, 'no opaque horizontal bottom slab on alpha-test reed card');

  const scene = new T.Scene();
  const visuals = createStealthGrassVisuals(T, scene, planStealthGrass({ half: 320, seed: 3 }));
  try {
    assert.ok(visuals.meshes.length >= 1, 'visuals built without a document');
    assert.ok(visuals.meshes[0].material.map == null, 'no texture without document');
  } finally {
    visuals.dispose();
  }
  assert.equal(scene.children.length, 0, 'null-texture stealth visuals dispose cleanly');
});

test('stealth visuals: alphaTest 0.42, opaque, up-facing normals, watercolor translucency', () => {
  withFakeDocument(() => {
    const scene = new T.Scene();
    const visuals = createStealthGrassVisuals(T, scene, planStealthGrass({ half: 600, seed: 0x5eed }));
    try {
      const instanced = [];
      visuals.root.traverse((o) => { if (o.isInstancedMesh) instanced.push(o); });
      assert.ok(instanced.length >= 1 && instanced.length <= 2, `1-2 draw calls (${instanced.length})`);
      for (const mesh of instanced) {
        const mat = mesh.material;
        assert.ok(mat.map, `${mesh.name} uses the alpha-cut card`);
        assert.equal(mat.alphaTest, 0.42, `${mesh.name} alphaTest 0.42`);
        assert.equal(mat.transparent, false, `${mesh.name} is opaque (no overdraw)`);
        assert.equal(mat.side, T.DoubleSide, `${mesh.name} DoubleSide`);
        const nor = mesh.geometry.attributes.normal;
        for (let i = 0; i < nor.count; i++) {
          assert.ok(nor.getY(i) > 0.88, `${mesh.name} normal ${i} blended upward`);
        }
        const shader = {
          uniforms: {},
          vertexShader: '#include <common>\n#include <begin_vertex>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <fog_vertex>',
          fragmentShader: '#include <common>\n#include <fog_fragment>\n#include <opaque_fragment>',
        };
        mat.onBeforeCompile(shader, null);
        assert.ok(shader.vertexShader.includes('uStealthTime'), `${mesh.name} wind time`);
        assert.ok(shader.vertexShader.includes('uPlayerPos'), `${mesh.name} player parting`);
        assert.ok(shader.vertexShader.includes('mix( _sgUpN, _sgBaseN, 0.05 )'),
          `${mesh.name} normals blended 95% up`);
        assert.ok(shader.fragmentShader.includes('_sgTip'), `${mesh.name} tip translucency`);
        assert.ok(shader.fragmentShader.includes('_sgAO'), `${mesh.name} grounded AO`);
        assert.ok(shader.fragmentShader.includes('#include <opaque_fragment>'), `${mesh.name} opaque include kept`);
      }
    } finally {
      visuals.dispose();
    }
    assert.equal(scene.children.length, 0, 'dispose clears the scene');
  });
});

test('stealth visuals dispose releases geometry, both materials and the shared texture', () => {
  withFakeDocument(() => {
    const scene = new T.Scene();
    const visuals = createStealthGrassVisuals(T, scene, planStealthGrass({ half: 600, seed: 7 }));
    assert.ok(visuals.meshes.length >= 1, 'meshes exist');
    const counters = new Map();
    const track = (obj, label) => {
      const orig = obj.dispose;
      counters.set(label, 0);
      obj.dispose = function disposed(...args) {
        counters.set(label, counters.get(label) + 1);
        obj.dispose = orig;
        return orig.apply(this, args);
      };
    };
    for (const mesh of visuals.meshes) {
      track(mesh.geometry, `geo:${mesh.name}`);
      track(mesh.material, `mat:${mesh.name}`);
    }
    const tex = visuals.meshes[0].material.map;
    assert.ok(tex, 'shared card texture exists');
    track(tex, 'tex');
    visuals.dispose();
    for (const [label, n] of counters) assert.equal(n, 1, `${label} disposed exactly once`);
    assert.equal(scene.children.length, 0, 'root detached from the scene');
  });
});

// ── 黒潰れ（草が黒い塊になる）完全解消の回帰ガード ─────────────────────
// 草カードの頂点 AO・絵具パレット・インスタンス色・シェーダーの昼アンリット
// 底上げが「明るい水彩」の範囲に留まっていることを守る。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const grassSrc = () => fs.readFileSync(path.resolve(HERE, '../js/grass_carpet.mjs'), 'utf8');
const reedSrc = () => fs.readFileSync(path.resolve(HERE, '../js/stealth_grass.mjs'), 'utf8');

test('grass tuft vertex AO keeps every row bright (no black-clump multiply)', () => {
  const geo = makeGrassTuftGeometry(T);
  try {
    const col = geo.attributes.color;
    // 1 カード = 7 段 × 2 頂点。段ごとに最小チャンネルを取って明度を調べる。
    const ROWS = 7;
    const rowMin = new Array(ROWS).fill(1);
    for (let i = 0; i < col.count; i++) {
      const row = Math.floor(i / 2) % ROWS;
      rowMin[row] = Math.min(rowMin[row], col.getX(i), col.getY(i), col.getZ(i));
    }
    assert.ok(Math.min(...rowMin) >= 0.44, `root AO must not crush the card (min=${Math.min(...rowMin)})`);
    assert.ok(Math.max(...rowMin) <= 1.0 + 1e-6, 'tip shade stays at or below white');
    // 中腹以上はほぼ白に近い＝絵具の明度を保つ（旧 0.34..0.64 の黒帯を廃止）。
    const upper = rowMin.slice(1);
    assert.ok(Math.min(...upper) >= 0.8, `mid+ rows stay bright (min=${Math.min(...upper)})`);
  } finally {
    geo.dispose();
  }
});

test('grass carpet and reed cards paint in bright yellow-green / ivory-gold paint', () => {
  for (const [src, label] of [[grassSrc(), 'grass'], [reedSrc(), 'reed']]) {
    // 絵具色はすべて 80 以上の明度（真っ黒な芯の筆致を作らない）。
    const triples = [...src.matchAll(/\[\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\]/g)]
      .map((m) => [Number(m[1]), Number(m[2]), Number(m[3])])
      .filter(([r, g, b]) => r <= 255 && g <= 255 && b <= 255);
    const darkest = triples.reduce((min, c) => Math.min(min, Math.max(...c)), 255);
    assert.ok(darkest >= 90, `${label} paint stack must stay luminous (darkest=${darkest})`);
  }
  assert.ok(/GRASS_PAINT_TIP = \[\[246, 242, 176\]/.test(grassSrc()), 'sunlit ivory-gold tips');
  assert.ok(/REED_STEM_COLS = \[\[138, 166, 96\]/.test(reedSrc()), 'sunlit yellow-green stems');
  assert.ok(/PLUME_COLS = \[\[246, 240, 200\]/.test(reedSrc()), 'bright ivory-gold plumes');
});

test('both grass shaders lift ambient light by day and dim it only at night', () => {
  withFakeDocument(() => {
    const scene = new T.Scene();
    const carpet = createGrassCarpet(T, scene, { terrain: flatTerrain(), radius: 16, maxInstances: 400 });
    const visuals = createStealthGrassVisuals(T, scene, planStealthGrass({ half: 320, seed: 5 }));
    try {
      assert.ok(Math.abs(carpet.uniforms.uNight.value) < 1e-9, 'grass starts in daylight');
      assert.ok(Math.abs(visuals.uniforms.uNight.value) < 1e-9, 'reeds start in daylight');

      carpet.update(0.016, { elapsedTime: 1, night: 0.75 }, { x: 0, y: 0, z: 0 });
      assert.ok(Math.abs(carpet.uniforms.uNight.value - 0.75) < 1e-9, 'grass tracks clock.night');
      visuals.update(0.016, { night: 1.4 }, null);
      assert.equal(visuals.uniforms.uNight.value, 1, 'night is clamped to 1');
      visuals.update(0.016, null, null);
      assert.equal(visuals.uniforms.uNight.value, 1, 'missing clock keeps the last night value');

      const shaderOf = (mat) => {
        const shader = {
          uniforms: {},
          vertexShader: '#include <common>\n#include <begin_vertex>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <fog_vertex>',
          fragmentShader: '#include <common>\n#include <fog_fragment>\n#include <opaque_fragment>',
        };
        mat.onBeforeCompile(shader, null);
        return shader;
      };
      const grass = shaderOf(carpet.mesh.material);
      assert.ok(grass.fragmentShader.includes('outgoingLight = max( outgoingLight, diffuseColor.rgb * dayLift )'),
        'grass adds a day-time ambient floor so it never reads black');
      assert.ok(grass.fragmentShader.includes('0.46 * ( 1.0 - night * 0.88 )'),
        'day floor fades out at night');
      assert.ok(grass.fragmentShader.includes('backLit * tipMask * 0.42'),
        'strong warm backlit transmission');
      assert.equal(grass.uniforms.uNight, carpet.uniforms.uNight, 'night uniform shared by reference');
      assert.ok(!grass.fragmentShader.includes('vec3( 0.48, 0.56, 0.66 )'),
        'the old dark grounded AO multiply is gone');

      const reed = shaderOf(visuals.meshes[0].material);
      assert.ok(reed.fragmentShader.includes('outgoingLight = max( outgoingLight, diffuseColor.rgb * _sgLift )'),
        'reeds add a day-time ambient floor too');
      assert.ok(reed.fragmentShader.includes('_sgBack * _sgTip * 0.46'), 'golden backlit plume glow');
      assert.equal(reed.uniforms.uNight, visuals.uniforms.uNight, 'reed night uniform shared');
    } finally {
      carpet.dispose();
      visuals.dispose();
    }
  });
});

test('instance colour tints lift the dark green instead of multiplying it down', () => {
  const lift = (v) => 0.68 + 0.32 * v;
  assert.ok(lift(0) === 0.68, 'a black source colour still tints at 0.68');
  assert.ok(Math.abs(lift(1) - 1) < 1e-9, 'a white source colour tints at 1');
  for (const src of [grassSrc(), reedSrc()]) {
    assert.ok(src.includes('0.68 + 0.32 *'), 'shader-side tint lift is applied to instance colours');
  }
});
