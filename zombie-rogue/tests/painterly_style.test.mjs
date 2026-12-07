import test from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../../zombie-tps/vendor/three.module.min.js';
import {
  OIL_PALETTE,
  OIL_SHADER_SNIPPET,
  OIL_WEAVE_SIZE,
  WATERCOLOR_GRAIN_SIZE,
  WATERCOLOR_PALETTE,
  applyOilToneGrading,
  createOilCanvasOverlay,
  evaluateOilPalette,
  evaluateOutdoorPreset,
  TIME_PRESETS,
  evaluateWatercolorPalette,
  oilColorToRgb,
  oilWeavePixels,
  watercolorGrainPixels,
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
const SCALAR_KEYS = ['sunIntensity', 'hemiIntensity', 'envIntensity', 'fogNearMul', 'fogFarMul', 'exposure'];

test('watercolor palette: clear blue-violet shadow, warm golden light, bright sky haze', () => {
  const day = evaluateWatercolorPalette(0, 0);
  const dusk = evaluateWatercolorPalette(0, 1);
  const night = evaluateWatercolorPalette(1, 0);

  assert.deepEqual(day, { ...WATERCOLOR_PALETTE.day });
  assert.deepEqual(dusk, { ...WATERCOLOR_PALETTE.sunset });
  assert.deepEqual(night, { ...WATERCOLOR_PALETTE.night });

  for (const [name, p] of [['day', day], ['sunset', dusk], ['night', night]]) {
    for (const key of COLOR_KEYS) assert.ok(isHex24(p[key]), `${name}.${key} is a 24bit hex (${p[key]})`);
    for (const key of SCALAR_KEYS) {
      assert.ok(Number.isFinite(p[key]) && p[key] >= 0, `${name}.${key} is finite (${p[key]})`);
    }
    // 影は常に澄んだ青紫寄り（黒へ沈めない）。
    assert.ok(warmth(p.shadowTint) < 0, `${name}: shadow tint is cool blue-violet`);
    assert.ok(warmth(p.hemiGround) < 0, `${name}: ground bounce is cool blue-violet`);
  }

  // 昼：リファレンス（明るく澄んだ朝の光）の設計値。
  assert.equal(day.sunColor, 0xfff4d4, 'warm pale-gold sunlight');
  assert.equal(day.sunIntensity, 2.85);
  assert.equal(day.hemiSky, 0xd2e4f6, 'clear watercolor sky blue');
  assert.equal(day.hemiGround, 0x7886b8, 'bright blue-violet ambient bounce');
  assert.equal(day.shadowTint, 0x566494, 'clear blue-violet shadow');
  assert.equal(day.rimColor, 0xfff3cc, 'pale golden rim');
  assert.equal(day.fogColor, 0xdce4ee, 'bright airy cream/blue-violet haze');
  assert.equal(day.fogNearMul, 0.54, 'fog starts softly nearer (~40m)');
  assert.equal(day.fogFarMul, 0.72);
  assert.equal(day.exposure, 1.30, 'bright clear morning exposure');
  assert.ok(luma(day.fogColor) > luma(day.shadowTint) * 1.6, 'haze reads luminous, not muddy');
  // 明るさは前世代より確実に上がっている（黒潰れ解消の方向性）。
  assert.ok(luma(day.hemiGround) > 100, `bright ambient bounce (${luma(day.hemiGround)})`);
  assert.ok(day.sunIntensity > 2.6 && day.hemiIntensity > 1.2, 'strong sky fill');

  // 夕景・朝焼け：柔らかい茜黄金と藤紫の影。
  assert.equal(dusk.sunColor, 0xffad66);
  assert.equal(dusk.hemiSky, 0xf0b8a0);
  assert.equal(dusk.hemiGround, 0x483c6b);
  assert.equal(dusk.shadowTint, 0x483c6b);
  assert.equal(dusk.fogColor, 0xdca08c);
  assert.equal(dusk.exposure, 1.24);

  // 深夜：澄んだ青銀の月光と深い藍紫。
  assert.equal(night.sunColor, 0x8eb4dc);
  assert.equal(night.shadowTint, 0x141d34);
  assert.equal(night.fogColor, 0x121d32);
  assert.equal(night.exposure, 1.14);

  // 昼と夕景のキーライト／リムは温色（深夜だけ青銀の月光に置き換わる）。
  for (const [name, p] of [['day', day], ['sunset', dusk]]) {
    assert.ok(warmth(p.sunColor) > 0, `${name}: key light is warm`);
    assert.ok(warmth(p.rimColor) > 0, `${name}: rim light is warm`);
  }
  assert.ok(oilColorToRgb(night.sunColor)[2] > oilColorToRgb(night.sunColor)[0], 'night key light is blue-silver');
  assert.ok(luma(night.sunColor) > luma(night.shadowTint) * 5, 'moonlight reads far above its shadow');
  assert.ok(luma(night.fogColor) < luma(day.fogColor), 'night haze is darker than day haze');
  assert.ok(night.sunIntensity < day.sunIntensity * 0.25, 'moonlight is far dimmer than the sun');
  assert.ok(day.fogColor !== 0x00ff00, 'no fluorescent green fog');

  // 旧名は互換エイリアスとして同じ値を返す。
  assert.equal(OIL_PALETTE, WATERCOLOR_PALETTE);
  assert.deepEqual(evaluateOilPalette(0.3, 0.4), evaluateWatercolorPalette(0.3, 0.4));
});

test('TIME_PRESETS (Golden Reference) matches the reference numbers exactly', () => {
  const { morning, afternoon, evening } = TIME_PRESETS;
  assert.deepEqual({ ...morning }, {
    sunColor: 0xfff1cc, sunIntensity: 2.45, hemiSky: 0xa9d4f7, hemiGround: 0x5869a6,
    hemiIntensity: 1.38, shadowTint: 0x4c62a6, fogWarm: 0xfbf0d6, fogCool: 0xb7cce8,
    rimStrength: 0.78, exposure: 1.08,
  });
  assert.deepEqual({ ...afternoon }, {
    sunColor: 0xfff9e6, sunIntensity: 2.65, hemiSky: 0x8bc8ff, hemiGround: 0x5d7ab3,
    hemiIntensity: 1.48, shadowTint: 0x486cb2, fogWarm: 0xeef7fa, fogCool: 0xadcbf0,
    rimStrength: 0.55, exposure: 1.06,
  });
  assert.deepEqual({ ...evening }, {
    sunColor: 0xffbe73, sunIntensity: 2.35, hemiSky: 0x9a8bc4, hemiGround: 0x3d417a,
    hemiIntensity: 1.25, shadowTint: 0x363a7d, fogWarm: 0xf2c191, fogCool: 0x8e88be,
    rimStrength: 1.22, exposure: 1.02,
  });

  // 08:22 は morning そのもの。正午前後は afternoon へ寄る。夕方は evening へ。
  const at0822 = evaluateOutdoorPreset(0, 0, 8 + 22 / 60);
  assert.equal(at0822.sunColor, 0xfff1cc);
  assert.equal(at0822.fogWarm, 0xfbf0d6);
  assert.equal(at0822.fogCool, 0xb7cce8);
  assert.equal(at0822.rimStrength, 0.78);
  assert.equal(at0822.nightMix, 0);
  const atNoon = evaluateOutdoorPreset(0, 0, 13.5);
  assert.equal(atNoon.sunColor, 0xfff9e6);
  assert.equal(atNoon.fogCool, 0xadcbf0);
  const atDusk = evaluateOutdoorPreset(0, 1, 18);
  assert.equal(atDusk.sunColor, 0xffbe73);
  assert.equal(atDusk.fogWarm, 0xf2c191);
  assert.equal(atDusk.rimStrength, 1.22);

  // 霞色は昼が最も明るく、夜霧は暗い（暗闇ステルスを壊さない）。
  assert.ok(luma(at0822.fogCool) > luma(TIME_PRESETS.evening.fogCool));
  const deepNight = evaluateOutdoorPreset(1, 0, 0);
  assert.equal(deepNight.nightMix, 1, 'night fully takes over');
  assert.equal(deepNight.fogWarm, deepNight.fogCool, 'night haze is a single dark blue');
  assert.ok(luma(deepNight.fogWarm) < 40, `night haze stays dark (${luma(deepNight.fogWarm)})`);

  // night > 0.35 では完全に既存の夜深色（星空・暗闇ステルス雰囲気を維持）。
  const lateNight = evaluateOutdoorPreset(0.4, 0.2, 22);
  assert.equal(lateNight.nightMix, 1);
  assert.equal(lateNight.hemiSky, WATERCOLOR_PALETTE.night.hemiSky);

  // 不正入力でも常に有効な 24bit hex / 有限値へ落ちる。
  for (const [n, s, h] of [[NaN, NaN, NaN], [undefined, null, null], [-5, 9, 99], ['x', {}, 'y']]) {
    const p2 = evaluateOutdoorPreset(n, s, h);
    for (const key of ['sunColor', 'hemiSky', 'hemiGround', 'shadowTint', 'fogWarm', 'fogCool']) {
      assert.ok(isHex24(p2[key]), `junk preset ${key}=${p2[key]}`);
    }
    for (const key of ['sunIntensity', 'hemiIntensity', 'rimStrength', 'exposure', 'nightMix']) {
      assert.ok(Number.isFinite(p2[key]) && p2[key] >= 0, `junk preset ${key}`);
    }
  }
});

test('palette interpolates smoothly between phases and clamps junk input', () => {

  for (let i = 1; i < 32; i++) {
    const t = i / 32;
    const mid = evaluateWatercolorPalette(t, 0);
    const day = WATERCOLOR_PALETTE.day;
    const night = WATERCOLOR_PALETTE.night;
    for (const key of COLOR_KEYS) assert.ok(isHex24(mid[key]), `mid.${key} valid hex at t=${t}`);
    assert.ok(mid.sunIntensity <= day.sunIntensity && mid.sunIntensity >= night.sunIntensity);
    assert.ok(mid.envIntensity >= night.envIntensity && mid.envIntensity <= day.envIntensity);
    assert.ok(luma(mid.fogColor) <= luma(day.fogColor) && luma(mid.fogColor) >= luma(night.fogColor));
    assert.ok(luma(mid.sunColor) <= luma(day.sunColor) && luma(mid.sunColor) >= luma(night.sunColor));
    // 霞のかかりは day(0.54/0.72) → night(1/1) へ単調に広がる。
    assert.ok(mid.fogNearMul >= day.fogNearMul && mid.fogNearMul <= night.fogNearMul);
    assert.ok(mid.fogFarMul >= day.fogFarMul && mid.fogFarMul <= night.fogFarMul);
  }

  const half = evaluateWatercolorPalette(0.5, 0.5);
  for (const key of COLOR_KEYS) assert.ok(isHex24(half[key]));
  for (const key of SCALAR_KEYS) assert.ok(Number.isFinite(half[key]) && half[key] >= 0);

  // NaN / ±∞ / 範囲外はクランプされ、常に有限の有効値になる。
  const junk = [
    [NaN, NaN], [undefined, null], [-5, 9], [Infinity, -Infinity], ['x', {}], [3, -3], [0.5, undefined],
  ];
  for (const [n, s] of junk) {
    const p = evaluateWatercolorPalette(n, s);
    for (const key of COLOR_KEYS) assert.ok(isHex24(p[key]), `junk(${String(n)},${String(s)}) ${key}=${p[key]}`);
    for (const key of SCALAR_KEYS) assert.ok(Number.isFinite(p[key]) && p[key] >= 0);
  }
  assert.deepEqual(evaluateWatercolorPalette(NaN, NaN), evaluateWatercolorPalette(0, 0));
  assert.deepEqual(evaluateWatercolorPalette(-5, 9), evaluateWatercolorPalette(0, 1));
});

test('night dominates the sunset mix so the palette never stays warm at night', () => {
  const duskNight = evaluateWatercolorPalette(1, 1);
  assert.deepEqual(duskNight, evaluateWatercolorPalette(1, 0));
  assert.ok(warmth(duskNight.sunColor) < 0, 'moonlight overrides the aliased sunset');
  const lateDusk = evaluateWatercolorPalette(0.85, 1);
  assert.ok(luma(lateDusk.sunColor) < luma(evaluateWatercolorPalette(0, 1).sunColor), 'dusk fades toward night');
});

test('watercolor paper grain is deterministic, subtle and never muddy', () => {
  const a = watercolorGrainPixels(WATERCOLOR_GRAIN_SIZE);
  const b = watercolorGrainPixels(WATERCOLOR_GRAIN_SIZE);
  assert.equal(a.size, WATERCOLOR_GRAIN_SIZE);
  assert.equal(a.pixels.length, WATERCOLOR_GRAIN_SIZE * WATERCOLOR_GRAIN_SIZE * 4);
  assert.deepEqual(Array.from(a.pixels), Array.from(b.pixels), 'same seed -> same grain');
  let min = 255, max = 0, sum = 0;
  for (let i = 0; i < a.pixels.length; i += 4) {
    const l = (a.pixels[i] + a.pixels[i + 1] + a.pixels[i + 2]) / 3;
    min = Math.min(min, l); max = Math.max(max, l); sum += l;
    assert.equal(a.pixels[i + 3], 255, 'opaque paper');
  }
  const avg = sum / (a.pixels.length / 4);
  // 麻地のような強い織り目ではなく、ほぼ中間グレーに寄り添う澄んだ紙の粒子。
  assert.ok(avg > 120 && avg < 136, `fine grain hugs mid grey (avg=${avg.toFixed(1)})`);
  assert.ok(max - min < 32, `grain stays subtle, no linen weave (range=${(max - min).toFixed(1)})`);
  assert.equal(OIL_WEAVE_SIZE, WATERCOLOR_GRAIN_SIZE, 'legacy size alias');
  assert.deepEqual(Array.from(oilWeavePixels(16).pixels), Array.from(watercolorGrainPixels(16).pixels));
});

test('overlay is OFF by default (clear air) and safe with no DOM (Node)', () => {
  for (const container of [undefined, null, 42, {}]) {
    const overlay = createOilCanvasOverlay(container);
    assert.equal(overlay.isEnabled(), false, 'disabled by default: no noisy overlay');
    assert.equal(overlay.element, null, 'no element without a DOM host');
    assert.equal(overlay.setEnabled(true), true, 'opt-in is still possible');
    assert.equal(overlay.isEnabled(), true);
    assert.equal(overlay.setEnabled(false), false);
    assert.equal(overlay.isEnabled(), false);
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

test('opt-in overlay mounts one faint grain layer and restores the host', () => {
  const dom = fakeDom();
  const host = dom.document.createElement('div');
  dom.body.appendChild(host);
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  globalThis.document = dom.document;
  globalThis.window = { getComputedStyle: () => ({ position: 'static' }) };
  try {
    const overlay = createOilCanvasOverlay(host, { enabled: true });
    const el = overlay.element;
    assert.ok(el, 'layer is mounted into the host');
    assert.equal(host.children.length, 1);
    assert.equal(el.parentNode, host);
    assert.equal(el.className, 'zr-wc-overlay');
    assert.equal(el.style.zIndex, '6');
    assert.equal(el.children.length, 1, 'only the fine paper grain');
    const [grain] = el.children;
    assert.equal(grain.className, 'zr-wc-overlay__grain');
    assert.equal(grain.style.opacity, '0.04', 'very subtle grain opacity');
    assert.ok(dom.document.getElementById('zr-watercolor-overlay-style'), 'style sheet injected once');
    assert.ok(host.style.position, 'static host is promoted so the layer anchors');

    overlay.setEnabled(false);
    assert.equal(el.style.display, 'none', 'OFF hides immediately');
    overlay.setEnabled(true);
    assert.equal(el.style.display, '', 'ON shows immediately');

    overlay.dispose();
    assert.equal(host.children.length, 0, 'dispose detaches the layer');
    assert.equal(host.style.position, '', 'host layout is restored');
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});

test('soft watercolor tone grading chains onto onBeforeCompile and keeps the cache key', () => {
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

  const handle = applyOilToneGrading(material);
  assert.ok(handle && handle.uniforms, 'handle exposes uniforms');
  assert.equal(cacheKeyCalls, 0, 'applying the hook must not invoke the host cache key eagerly');
  assert.ok(String(material.customProgramCacheKey()).includes('host:standard'), 'host cache key preserved');
  assert.ok(String(material.customProgramCacheKey()).includes('zr-watercolor-tone-v1'), 'watercolor variant appended');
  assert.equal(material.needsUpdate, true);
  assert.equal(material.userData.oilToneGrading, handle);

  const shader = { uniforms: {}, vertexShader: '', fragmentShader: baseFragment };
  material.onBeforeCompile(shader, null);
  assert.deepEqual(calls, ['host'], 'existing hook still runs');
  assert.ok(shader.fragmentShader.includes('uHostTime'), 'host injection survived');
  assert.ok(shader.fragmentShader.includes('zrOilToneGrade'), 'grading snippet injected');
  assert.ok(shader.fragmentShader.includes('uOilEnabled'), 'snippet declares the toggle');
  assert.ok(shader.fragmentShader.includes('gl_FragColor.rgb = mix('), 'grading applied post-lighting');
  assert.equal(handle.applied, true);
  for (const name of ['uOilEnabled', 'uOilShadowTint', 'uOilLightTint', 'uOilSaturation', 'uOilContrast']) {
    assert.ok(shader.uniforms[name], `uniform ${name} wired`);
  }
  assert.equal(shader.uniforms.uOilEnabled.value, 1, 'on by default');

  // 影は澄んだ青紫へ、ハイライトは淡い薄黄へ。彩度は落とさず鮮やかさを保つ。
  const shadow = shader.uniforms.uOilShadowTint.value;
  assert.deepEqual(shadow.map((v) => Math.round(v * 100) / 100), [0.32, 0.38, 0.58], 'clear blue-violet shadow');
  assert.ok(shadow[2] > shadow[0] && shadow[2] > shadow[1], 'shadow leans violet/blue');
  const light = shader.uniforms.uOilLightTint.value;
  assert.ok(light[0] >= light[2], 'highlight leans pale warm yellow');
  assert.equal(shader.uniforms.uOilSaturation.value, 1.03, 'saturation kept vivid');
  assert.equal(shader.uniforms.uOilContrast.value, 1.02, 'gentle clear contrast');
  assert.ok(OIL_SHADER_SNIPPET.includes('smoothstep'), 'snippet is self-contained GLSL');

  // 255 スケールの影指定も 0..1 に正規化される。
  const m2 = { userData: {} };
  const h2 = applyOilToneGrading(m2, { shadowTint: [82, 97, 148] });
  assert.ok(h2.uniforms.uOilShadowTint.value.every((v) => v >= 0 && v <= 1));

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

test('watercolor grading is a no-op for junk materials and tolerates missing anchors', () => {
  assert.equal(applyOilToneGrading(null), null);
  assert.equal(applyOilToneGrading(32), null);

  const shaderMaterial = { isMeshStandardMaterial: true, fragmentShader: '#include <opaque_fragment>' };
  const handle = applyOilToneGrading(shaderMaterial, { enabled: false, saturation: 'x', contrast: NaN });
  assert.equal(handle.uOilEnabled.value, 0);
  assert.ok(Number.isFinite(handle.uniforms.uOilSaturation.value));
  assert.ok(Number.isFinite(handle.uniforms.uOilContrast.value));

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
