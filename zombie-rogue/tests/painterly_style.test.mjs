import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../zombie-tps/vendor/three.module.min.js';
import {
  OIL_PALETTE,
  OIL_SHADER_SNIPPET,
  OIL_WEAVE_SIZE,
  applyOilToneGrading,
  createOilCanvasOverlay,
  evaluateOilPalette,
  oilColorToRgb,
  oilWeavePixels,
} from '../js/painterly_style.mjs';

const luma = (hex) => {
  const [r, g, b] = oilColorToRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// 暖色 = R が B より強い。寒色 = B が R より強い。
const warmth = (hex) => {
  const [r, , b] = oilColorToRgb(hex);
  return r - b;
};
const isHex24 = (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffff;
const COLOR_KEYS = ['sunColor', 'hemiSky', 'hemiGround', 'fogColor', 'shadowTint', 'rimColor'];
const SCALAR_KEYS = ['sunIntensity', 'hemiIntensity', 'envIntensity'];

test('day / sunset / night palettes are warm-keyed with cold Prussian shadows', () => {
  const day = evaluateOilPalette(0, 0);
  const dusk = evaluateOilPalette(0, 1);
  const night = evaluateOilPalette(1, 0);

  assert.deepEqual(day, { ...OIL_PALETTE.day });
  assert.deepEqual(dusk, { ...OIL_PALETTE.sunset });
  assert.deepEqual(night, { ...OIL_PALETTE.night });

  for (const [name, p] of [['day', day], ['sunset', dusk], ['night', night]]) {
    for (const key of COLOR_KEYS) assert.ok(isHex24(p[key]), `${name}.${key} is a 24bit hex (${p[key]})`);
    for (const key of SCALAR_KEYS) {
      assert.ok(Number.isFinite(p[key]) && p[key] >= 0, `${name}.${key} is finite (${p[key]})`);
    }
    // 影は常に寒色寄り（ディスコ・エリジウムの色彩設計）。
    assert.ok(warmth(p.shadowTint) < 0, `${name}: shadow tint is cool`);
    assert.ok(warmth(p.hemiGround) < 0, `${name}: ground bounce is cool`);
  }
  // 昼と夕景のキーライト／リムは温色（深夜だけ青銀の月光に置き換わる）。
  for (const [name, p] of [['day', day], ['sunset', dusk]]) {
    assert.ok(warmth(p.sunColor) > 0, `${name}: key light is warm`);
    assert.ok(warmth(p.rimColor) > 0, `${name}: rim light is warm`);
  }
  assert.ok(oilColorToRgb(night.sunColor)[2] > oilColorToRgb(night.sunColor)[0], 'night key light is blue-silver');
  assert.ok(luma(night.sunColor) > luma(night.shadowTint) * 5, 'moonlight reads far above its shadow');

  assert.equal(day.sunIntensity, 2.35);
  assert.ok(day.fogColor !== 0x00ff00, 'no fluorescent green fog');
  assert.ok(day.shadowTint > 0x080808, 'shadows are painted, not crushed to black');
  assert.ok(luma(night.shadowTint) < 20, 'night shadow stays deep');
  assert.ok(night.sunIntensity < day.sunIntensity * 0.25, 'moonlight is far dimmer than the sun');
  assert.ok(luma(night.fogColor) < luma(day.fogColor), 'night haze is darker than day haze');
});

test('palette interpolates smoothly between phases and clamps junk input', () => {
  for (let i = 1; i < 32; i++) {
    const t = i / 32;
    const mid = evaluateOilPalette(t, 0);
    const day = OIL_PALETTE.day;
    const night = OIL_PALETTE.night;
    for (const key of COLOR_KEYS) assert.ok(isHex24(mid[key]), `mid.${key} valid hex at t=${t}`);
    assert.ok(mid.sunIntensity <= day.sunIntensity && mid.sunIntensity >= night.sunIntensity);
    assert.ok(mid.envIntensity >= night.envIntensity && mid.envIntensity <= day.envIntensity);
    assert.ok(luma(mid.fogColor) <= luma(day.fogColor) && luma(mid.fogColor) >= luma(night.fogColor));
    // 日→夜でキーライトの明るさが単調に落ちる（青チャンネルは月光で上がるので luma で見る）。
    assert.ok(luma(mid.sunColor) <= luma(day.sunColor) && luma(mid.sunColor) >= luma(night.sunColor));
  }

  // 夕景は昼より彩度高めの朱金で、半ばでも壊れない。
  const half = evaluateOilPalette(0.5, 0.5);
  for (const key of COLOR_KEYS) assert.ok(isHex24(half[key]));
  for (const key of SCALAR_KEYS) assert.ok(Number.isFinite(half[key]) && half[key] >= 0);

  // NaN / ±∞ / 範囲外はクランプされ、常に有限の有効値になる。
  const junk = [
    [NaN, NaN], [undefined, null], [-5, 9], [Infinity, -Infinity], ['x', {}], [3, -3], [0.5, undefined],
  ];
  for (const [n, s] of junk) {
    const p = evaluateOilPalette(n, s);
    for (const key of COLOR_KEYS) assert.ok(isHex24(p[key]), `junk(${String(n)},${String(s)}) ${key}=${p[key]}`);
    for (const key of SCALAR_KEYS) assert.ok(Number.isFinite(p[key]) && p[key] >= 0);
  }
  assert.deepEqual(evaluateOilPalette(NaN, NaN), evaluateOilPalette(0, 0));
  assert.deepEqual(evaluateOilPalette(-5, 9), evaluateOilPalette(0, 1));
});

test('night dominates the sunset mix so the palette never stays warm at night', () => {
  const duskNight = evaluateOilPalette(1, 1);
  assert.deepEqual(duskNight, evaluateOilPalette(1, 0));
  assert.ok(warmth(duskNight.sunColor) < 0, 'moonlight overrides the burnt-sienna sunset');
  const lateDusk = evaluateOilPalette(0.85, 1);
  assert.ok(luma(lateDusk.sunColor) < luma(evaluateOilPalette(0, 1).sunColor), 'dusk fades toward night');
});

test('linen weave texture is deterministic, seamless in size and mid-grey toned', () => {
  const a = oilWeavePixels(OIL_WEAVE_SIZE);
  const b = oilWeavePixels(OIL_WEAVE_SIZE);
  assert.equal(a.size, OIL_WEAVE_SIZE);
  assert.equal(a.pixels.length, OIL_WEAVE_SIZE * OIL_WEAVE_SIZE * 4);
  assert.deepEqual(Array.from(a.pixels), Array.from(b.pixels), 'same seed -> same weave');
  let min = 255, max = 0, sum = 0;
  for (let i = 0; i < a.pixels.length; i += 4) {
    const l = (a.pixels[i] + a.pixels[i + 1] + a.pixels[i + 2]) / 3;
    min = Math.min(min, l); max = Math.max(max, l); sum += l;
    assert.equal(a.pixels[i + 3], 255, 'opaque canvas');
    assert.ok(a.pixels[i] > a.pixels[i + 2], 'linen leans warm');
  }
  const avg = sum / (a.pixels.length / 4);
  assert.ok(avg > 100 && avg < 150, `soft-light weave hugs mid grey (avg=${avg.toFixed(1)})`);
  assert.ok(max - min > 10 && max - min < 90, `visible but subtle weave (range=${(max - min).toFixed(1)})`);
});

test('oil canvas overlay is safe with no DOM (Node) and toggles instantly', () => {
  for (const container of [undefined, null, 42, {}]) {
    const overlay = createOilCanvasOverlay(container);
    assert.equal(overlay.isEnabled(), true, 'enabled by default');
    assert.equal(overlay.element, null, 'no element without a DOM host');
    assert.equal(overlay.setEnabled(false), false);
    assert.equal(overlay.isEnabled(), false);
    assert.equal(overlay.setEnabled(true), true);
    assert.equal(overlay.isEnabled(), true);
    overlay.dispose();
    assert.equal(overlay.isEnabled(), false, 'dispose disables');
    overlay.dispose(); // 二重 dispose も安全
    assert.equal(overlay.setEnabled(true), false, 'no resurrection after dispose');
  }
});

// --- 最小の DOM フェイク（three の vendor には触らない） -------------------
function fakeDom() {
  const make = (tag) => {
    const el = {
      tagName: tag, style: {}, children: [], parentNode: null, className: '',
      setAttribute() {}, getAttribute() { return null; },
      appendChild(child) { child.parentNode = el; el.children.push(child); return child; },
      removeChild(child) {
        const i = el.children.indexOf(child);
        if (i >= 0) el.children.splice(i, 1);
        child.parentNode = null;
        return child;
      },
      getContext() { return null; }, // canvas 無しでも data URL は空文字に落ちる
    };
    return el;
  };
  const head = make('head');
  const body = make('body');
  const document = {
    head, body,
    createElement: (tag) => make(tag),
    getElementById: (id) => {
      const walk = (n) => {
        for (const c of n.children) {
          if (c.id === id) return c;
          const hit = walk(c);
          if (hit) return hit;
        }
        return null;
      };
      return walk(head) || walk(body);
    },
  };
  return { document, head, body };
}

test('oil canvas overlay mounts one pointer-transparent layer and restores the host', () => {
  const dom = fakeDom();
  const host = dom.document.createElement('div');
  dom.body.appendChild(host);
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  globalThis.document = dom.document;
  globalThis.window = { getComputedStyle: () => ({ position: 'static' }) };
  try {
    const overlay = createOilCanvasOverlay(host);
    const el = overlay.element;
    assert.ok(el, 'layer is mounted into the host');
    assert.equal(host.children.length, 1);
    assert.equal(el.parentNode, host);
    assert.equal(el.className, 'zr-oil-overlay');
    assert.equal(el.style.zIndex, '6');
    assert.equal(el.children.length, 3, 'weave + tone + vignette');
    const [weave, tone, vignette] = el.children;
    assert.equal(weave.className, 'zr-oil-overlay__weave');
    assert.equal(weave.style.opacity, '0.11', 'subtle weave opacity');
    assert.equal(tone.style.opacity, '0.06');
    assert.equal(vignette.className, 'zr-oil-overlay__vignette');
    // CSS 側で pointer-events: none と soft-light を担保する。
    assert.ok(dom.document.getElementById('zr-oil-canvas-overlay-style'), 'style sheet injected once');
    assert.ok(host.style.position, 'static host is promoted so the layer anchors');

    overlay.setEnabled(false);
    assert.equal(el.style.display, 'none', 'OFF hides immediately');
    assert.equal(overlay.isEnabled(), false);
    overlay.setEnabled(true);
    assert.equal(el.style.display, '', 'ON shows immediately');
    assert.equal(overlay.isEnabled(), true);

    overlay.dispose();
    assert.equal(host.children.length, 0, 'dispose detaches the layer');
    assert.equal(host.style.position, '', 'host layout is restored');
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});

test('oil tone grading chains onto an existing onBeforeCompile and keeps the cache key', () => {
  const material = { onBeforeCompile: undefined, userData: {} };
  const calls = [];
  let cacheKeyCalls = 0;
  material.customProgramCacheKey = () => { cacheKeyCalls++; return 'host:standard'; };
  material.onBeforeCompile = function existing(shader) {
    calls.push('host');
    shader.uniforms.uHostTime = { value: 1 };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHostTime;');
  };
  const baseFragment = '#include <common>\nvoid main() {\n#include <opaque_fragment>\n}';

  const handle = applyOilToneGrading(material, { shadowTint: [14, 22, 38], saturation: 0.9 });
  assert.ok(handle && handle.uniforms, 'handle exposes uniforms');
  assert.equal(cacheKeyCalls, 0, 'applying the hook must not invoke the host cache key eagerly');
  assert.ok(String(material.customProgramCacheKey()).includes('host:standard'), 'host cache key preserved');
  assert.ok(String(material.customProgramCacheKey()).includes('zr-oil-tone-v1'), 'oil variant appended');
  assert.equal(material.needsUpdate, true);
  assert.equal(material.userData.oilToneGrading, handle);

  const shader = { uniforms: {}, vertexShader: '', fragmentShader: baseFragment };
  material.onBeforeCompile(shader, null);
  assert.deepEqual(calls, ['host'], 'existing hook still runs');
  assert.ok(shader.fragmentShader.includes('uHostTime'), 'host injection survived');
  assert.ok(shader.fragmentShader.includes('zrOilToneGrade'), 'oil snippet injected');
  assert.ok(shader.fragmentShader.includes('uOilEnabled'), 'snippet declares the toggle');
  assert.ok(shader.fragmentShader.includes('gl_FragColor.rgb = mix('), 'grading applied post-lighting');
  assert.equal(handle.applied, true);
  for (const name of ['uOilEnabled', 'uOilShadowTint', 'uOilLightTint', 'uOilSaturation', 'uOilContrast']) {
    assert.ok(shader.uniforms[name], `uniform ${name} wired`);
  }
  assert.equal(shader.uniforms.uOilEnabled.value, 1, 'on by default');
  const shadow = shader.uniforms.uOilShadowTint.value;
  assert.ok(shadow[2] > shadow[0], 'shadow tint leans Prussian blue');
  assert.ok(shadow.every((v) => v >= 0 && v <= 1), '255-scale input normalised to 0..1');

  // ランタイム ON/OFF: uniform を書き換えるだけで安全。
  assert.equal(handle.setEnabled(false), false);
  assert.equal(handle.uOilEnabled.value, 0);
  assert.equal(handle.isEnabled(), false);
  material.onBeforeCompile({ uniforms: {}, fragmentShader: baseFragment }, null);
  assert.equal(handle.setEnabled(true), true);
  assert.equal(handle.uOilEnabled.value, 1);
  assert.equal(handle.isEnabled(), true);

  // 二重適用しても関数定義は壊れず、後段の uniform も共有される。
  const again = applyOilToneGrading(material);
  const shader2 = { uniforms: {}, fragmentShader: baseFragment };
  material.onBeforeCompile(shader2, null);
  assert.equal((shader2.fragmentShader.match(/vec3 zrOilToneGrade\(/g) || []).length, 1, 'no duplicate GLSL function');
  assert.equal((shader2.fragmentShader.match(/zrOilToneGrade\(gl_FragColor\.rgb\)/g) || []).length, 1, 'graded exactly once');
  assert.deepEqual(calls, ['host', 'host', 'host']);
  assert.ok(again.uniforms.uOilEnabled);
});

test('oil grading is a no-op for junk materials and tolerates missing anchors', () => {
  assert.equal(applyOilToneGrading(null), null);
  assert.equal(applyOilToneGrading(32), null);

  const shaderMaterial = { isMeshStandardMaterial: true, fragmentShader: '#include <opaque_fragment>' };
  const handle = applyOilToneGrading(shaderMaterial, { enabled: false, saturation: 'x', contrast: NaN });
  assert.equal(handle.uOilEnabled.value, 0);
  assert.ok(Number.isFinite(handle.uniforms.uOilSaturation.value));
  assert.ok(Number.isFinite(handle.uniforms.uOilContrast.value));

  // common が無いシェーダーでも例外を投げず、ソースを壊さない。
  const plain = { onBeforeCompile: undefined };
  const h2 = applyOilToneGrading(plain);
  const shader = { uniforms: {}, fragmentShader: 'void main() {}' };
  plain.onBeforeCompile(shader, null);
  assert.equal(shader.fragmentShader, 'void main() {}');
  assert.equal(h2.applied, false);
});

test('grading injects into a real three.js MeshStandardMaterial shader', () => {
  const material = new T.MeshStandardMaterial({ color: 0x7a6a52, roughness: 0.9 });
  const handle = applyOilToneGrading(material);
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib.physical.vertexShader,
    fragmentShader: T.ShaderLib.physical.fragmentShader,
  };
  material.onBeforeCompile(shader, null);
  assert.equal(handle.applied, true, 'anchors exist in three r170 physical shader');
  assert.ok(shader.fragmentShader.includes('zrOilToneGrade(gl_FragColor.rgb)'));
  assert.ok(shader.fragmentShader.includes('#include <opaque_fragment>'), 'opaque pass runs before grading');
  assert.ok(
    shader.fragmentShader.indexOf('#include <opaque_fragment>') < shader.fragmentShader.indexOf('zrOilToneGrade(gl_FragColor.rgb)'),
    'grading is inserted after the opaque pass',
  );
  assert.equal(shader.uniforms.uOilEnabled, handle.uniforms.uOilEnabled, 'uniform object is shared');
  assert.ok(OIL_SHADER_SNIPPET.includes('smoothstep'), 'snippet is self-contained GLSL');
  material.dispose();
});

test('grading preserves a shader that already replaced the opaque_fragment include', () => {
  const material = {
    customProgramCacheKey: () => 'custom:1',
    onBeforeCompile(shader) {
      shader.fragmentShader = 'vec3 vFakeColor;\n#include <common>\nvoid main(){ gl_FragColor = vec4(vFakeColor,1.0); }';
    },
  };
  const handle = applyOilToneGrading(material);
  const shader = { uniforms: {}, fragmentShader: '' };
  material.onBeforeCompile(shader, null);
  assert.equal(handle.applied, false, 'missing anchor is reported, not faked');
  assert.ok(shader.fragmentShader.includes('zrOilToneGrade'), 'snippet still installed for later chains');
  assert.ok(shader.fragmentShader.includes('gl_FragColor = vec4(vFakeColor,1.0)'), 'host shader untouched');
});
