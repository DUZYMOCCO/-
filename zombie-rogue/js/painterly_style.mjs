// 厚塗り油彩（ディスコ・エリジウム / アートブック風）アートディレクション。
// three.js に依存しない純関数と、DOM / シェーダーの薄いヘルパーだけを持つ。
// 統合側が OIL_PALETTE をライトへ、applyOilToneGrading をマテリアルへ、
// createOilCanvasOverlay を canvas の親へ差し込む想定。

const clamp01 = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
};

const lerp = (a, b, t) => a * (1 - t) + b * t;

// 24bit hex 同士の絵具混合。sRGB 空間のまま混ぜる（既存 day_night.mjs と同じ扱い）。
function mixHex(a, b, t) {
  const ch = (shift) => Math.round(lerp((a >> shift) & 255, (b >> shift) & 255, t));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export function oilColorToRgb(hex) {
  const n = Number(hex);
  const c = Number.isFinite(n) ? n : 0;
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

// 油彩アートブックの色彩設計：
// 温色の斜光ハイライト × 寒色プルシアン／スレート影 × 彩度を抑えた重厚な大気霞。
// 蛍光緑や泥黒は使わない。
export const OIL_PALETTE = Object.freeze({
  day: Object.freeze({
    sunColor: 0xffe0b2, // 温かく乾いた黄土アイボリー
    hemiSky: 0x8fa3b0, // くすんだ青灰の空
    hemiGround: 0x273546, // 深いスレートプルシアンの照り返し
    fogColor: 0x96a1a8, // 絵画的な青灰〜温灰霞
    sunIntensity: 2.35,
    hemiIntensity: 0.86,
    envIntensity: 0.62,
    shadowTint: 0x1f2c3d,
    rimColor: 0xfff3dc,
  }),
  sunset: Object.freeze({
    sunColor: 0xff8844, // 燃えるバーントシェンナ／朱金
    hemiSky: 0x7d7290, // くすんだ紫煙の空
    hemiGround: 0x261c34, // 深い紫紺の影
    fogColor: 0xb67658, // くすんだ琥珀〜スレート紫の霞
    sunIntensity: 1.92,
    hemiIntensity: 0.72,
    envIntensity: 0.5,
    shadowTint: 0x261c34,
    rimColor: 0xffc487,
  }),
  night: Object.freeze({
    sunColor: 0x7ba0c4, // 冷たい青銀の月光
    hemiSky: 0x31465f,
    hemiGround: 0x0b1220, // 深いプルシアン藍
    fogColor: 0x0c1422,
    sunIntensity: 0.42,
    hemiIntensity: 0.34,
    envIntensity: 0.16,
    shadowTint: 0x0b1220,
    rimColor: 0x9dc0e2,
  }),
});

const OIL_COLOR_KEYS = ['sunColor', 'hemiSky', 'hemiGround', 'fogColor', 'shadowTint', 'rimColor'];
const OIL_SCALAR_KEYS = ['sunIntensity', 'hemiIntensity', 'envIntensity'];

/**
 * 時刻（night 0..1 / sunset 0..1）から油彩ライティング・パレットを評価する純関数。
 * sunset を混ぜたあと night で締めるので、夜は sunset の値に関係なく必ず夜色になる。
 * NaN・範囲外はクランプして安全に落とす。
 */
export function evaluateOilPalette(night = 0, sunset = 0) {
  const n = clamp01(night);
  const s = clamp01(sunset);
  const { day, sunset: dusk, night: dark } = OIL_PALETTE;
  const out = {};
  for (const key of OIL_COLOR_KEYS) {
    out[key] = mixHex(mixHex(day[key], dusk[key], s), dark[key], n);
  }
  for (const key of OIL_SCALAR_KEYS) {
    const v = lerp(lerp(day[key], dusk[key], s), dark[key], n);
    out[key] = Math.round(v * 1000) / 1000;
  }
  return out;
}

// ---------------------------------------------------------------------------
// 油彩画布オーバーレイ（DOM/CSS のみ。WebGL ポストプロセスは使わない）
// ---------------------------------------------------------------------------

export const OIL_WEAVE_SIZE = 128;
const OVERLAY_STYLE_ID = 'zr-oil-canvas-overlay-style';

const OVERLAY_STYLE = `
.zr-oil-overlay{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:6}
.zr-oil-overlay__weave{position:absolute;inset:-6%;background-repeat:repeat;background-size:192px 192px;mix-blend-mode:soft-light;opacity:.11}
.zr-oil-overlay__tone{position:absolute;inset:0;mix-blend-mode:overlay;opacity:.06;background:linear-gradient(160deg,#ffd9a8 0%,rgba(0,0,0,0) 42%,rgba(20,40,70,0) 60%,#1b2b46 100%)}
.zr-oil-overlay__vignette{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 46%,rgba(0,0,0,0) 42%,rgba(28,18,10,.16) 74%,rgba(18,12,8,.36) 100%)}
`;

// 決定的な PRNG（テストで同じ絵具目を再現できるように）。
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * リネン画布の織り目ピクセル（RGBA）。DOM 無しでも動く純関数。
 * 横糸・縦糸の緩い起伏＋微細ノイズを、soft-light 用のほぼ中間グレーに載せる。
 */
export function oilWeavePixels(size = OIL_WEAVE_SIZE) {
  const n = Math.max(8, Math.min(512, Math.floor(Number(size) || OIL_WEAVE_SIZE)));
  const pixels = new Uint8ClampedArray(n * n * 4);
  const rnd = mulberry32(0x9e3779b9);
  const px = Math.max(2, Math.round(n / 32)); // 1 本の糸の太さ（seam しないよう約数で割る）
  const py = px * 2;
  for (let y = 0; y < n; y++) {
    const weft = Math.cos((2 * Math.PI * y) / py);
    for (let x = 0; x < n; x++) {
      const warp = Math.cos((2 * Math.PI * x) / px);
      let lum = 126 + warp * 9 + weft * 7 + (rnd() - 0.5) * 24;
      if (warp > 0.72 && weft > 0.72) lum += 6; // 糸の交差はわずかに明るい
      lum = lum < 96 ? 96 : lum > 164 ? 164 : lum;
      const i = (y * n + x) * 4;
      // 亜麻はわずかに温かい（R を上げ、B を下げる）
      pixels[i] = lum + 5;
      pixels[i + 1] = lum;
      pixels[i + 2] = lum - 5;
      pixels[i + 3] = 255;
    }
  }
  return { size: n, pixels };
}

function oilWeaveDataUrl(doc) {
  try {
    const canvas = doc.createElement('canvas');
    canvas.width = OIL_WEAVE_SIZE;
    canvas.height = OIL_WEAVE_SIZE;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!ctx) return '';
    const { pixels } = oilWeavePixels(OIL_WEAVE_SIZE);
    const image = ctx.createImageData(OIL_WEAVE_SIZE, OIL_WEAVE_SIZE);
    image.data.set(pixels);
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

function ensureOverlayStyle(doc) {
  try {
    if (!doc || !doc.head || typeof doc.getElementById !== 'function') return;
    if (doc.getElementById(OVERLAY_STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = OVERLAY_STYLE_ID;
    style.textContent = OVERLAY_STYLE;
    doc.head.appendChild(style);
  } catch {
    // スタイル注入に失敗してもレイヤ自体は DOM 既定値で動く。
  }
}

/**
 * 画面全体に油彩画布の織り目・絵画ビネット・落ち着いた色調コントラストを重ねる。
 * WebGL パスを増やさないのでフレーム負荷はほぼゼロ。Node（DOM 無し）でも安全。
 *
 * @returns {{ setEnabled(on:boolean):boolean, isEnabled():boolean, dispose():void, readonly element:Element|null }}
 */
export function createOilCanvasOverlay(container, opts = {}) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const state = { enabled: options.enabled !== false, disposed: false };
  let root = null;
  let tap = null; // 位置指定を書き換えたときの巻き戻し情報

  const doc = typeof document !== 'undefined' ? document : null;

  const sync = () => {
    if (!root) return;
    root.style.display = state.enabled ? '' : 'none';
  };

  const build = () => {
    if (!container || typeof container.appendChild !== 'function') return null;
    if (!doc || typeof doc.createElement !== 'function') return null;
    ensureOverlayStyle(doc);

    const el = doc.createElement('div');
    el.className = 'zr-oil-overlay';
    if (typeof el.setAttribute === 'function') el.setAttribute('aria-hidden', 'true');
    const z = Number(options.zIndex);
    el.style.zIndex = String(Number.isFinite(z) ? z : 6);

    const weave = doc.createElement('div');
    weave.className = 'zr-oil-overlay__weave';
    const url = oilWeaveDataUrl(doc);
    if (url) weave.style.backgroundImage = `url("${url}")`;
    const textureOpacity = Number(options.textureOpacity);
    weave.style.opacity = String(Number.isFinite(textureOpacity) ? textureOpacity : 0.11);
    const tile = Number(options.textureTile);
    if (Number.isFinite(tile) && tile > 0) weave.style.backgroundSize = `${tile}px ${tile}px`;

    const tone = doc.createElement('div');
    tone.className = 'zr-oil-overlay__tone';
    const toneOpacity = Number(options.toneOpacity);
    tone.style.opacity = String(Number.isFinite(toneOpacity) ? toneOpacity : 0.06);

    const vignette = doc.createElement('div');
    vignette.className = 'zr-oil-overlay__vignette';

    el.appendChild(weave);
    el.appendChild(tone);
    el.appendChild(vignette);

    try {
      const cs = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle(container)
        : null;
      if (cs && cs.position === 'static' && container.style) {
        tap = { host: container, previous: container.style.position || '' };
        container.style.position = 'relative';
      }
    } catch {
      // 位置の巻き戻しは best-effort。失敗しても描画は続く。
    }

    container.appendChild(el);
    return el;
  };

  const handle = {
    setEnabled(on) {
      if (state.disposed) return false;
      state.enabled = Boolean(on);
      sync();
      return state.enabled;
    },
    isEnabled() {
      return state.enabled && !state.disposed;
    },
    dispose() {
      if (state.disposed) return;
      state.disposed = true;
      state.enabled = false;
      try {
        if (root && root.parentNode) root.parentNode.removeChild(root);
      } catch {
        // 既に外れていても問題ない。
      }
      root = null;
      if (tap) {
        try {
          if (tap.host.style) tap.host.style.position = tap.previous;
        } catch {
          // noop
        }
        tap = null;
      }
    },
    get element() {
      return root;
    },
  };

  root = build();
  if (root) sync();
  return handle;
}

// ---------------------------------------------------------------------------
// シェーダー用トーン補正（MeshStandardMaterial の onBeforeCompile に連結）
// ---------------------------------------------------------------------------

const DEFAULT_SHADOW_TINT = [0.055, 0.085, 0.15]; // プルシアン寄りの影
const DEFAULT_LIGHT_TINT = [1.0, 0.88, 0.7]; // 黄土／クリーム寄りのハイライト

/**
 * 油彩トーン補正の GLSL。`#include <common>` の直後に差し込む前提で、
 * uniform 宣言と関数定義をまとめて持つ。
 */
export const OIL_SHADER_SNIPPET = `
uniform float uOilEnabled;
uniform vec3 uOilShadowTint;
uniform vec3 uOilLightTint;
uniform float uOilSaturation;
uniform float uOilContrast;

vec3 zrOilToneGrade(vec3 paint) {
  float luma = dot(paint, vec3(0.2126, 0.7152, 0.0722));
  float inShadow = 1.0 - smoothstep(0.02, 0.52, luma);
  float inLight = smoothstep(0.42, 1.05, luma);

  vec3 graded = paint;
  // 黒つぶれを避け、影は黒ではなくプルシアンの絵具へ寄せる。
  graded = mix(graded, graded * 0.82 + uOilShadowTint * 0.18, inShadow * 0.60);
  graded += uOilShadowTint * 0.10 * inShadow;
  // ハイライトは温色の黄土／クリームへ。
  graded = mix(graded, graded * 0.88 + uOilLightTint * 0.12, inLight * 0.55);
  // 過飽和を抑えて重厚な絵画トーンへ統一する。
  float gradedLuma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
  graded = mix(vec3(gradedLuma), graded, uOilSaturation);
  graded = max((graded - 0.5) * uOilContrast + 0.5, vec3(0.0));
  return graded;
}
`;

const OIL_FRAGMENT_ANCHOR = '#include <common>';
const OIL_APPLY_ANCHOR = '#include <opaque_fragment>';
const OIL_APPLY_BLOCK = `${OIL_APPLY_ANCHOR}\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, zrOilToneGrade(gl_FragColor.rgb), uOilEnabled);`;

function toRgbArray(value, fallback) {
  if (Array.isArray(value) && value.length >= 3) {
    const rgb = value.slice(0, 3).map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
    // 255 スケールで渡された場合は 0..1 に正規化する。
    const scale = rgb.some((v) => v > 1.001) ? 255 : 1;
    return rgb.map((v) => Math.min(1, Math.max(0, v / scale)));
  }
  const n = Number(value);
  if (Number.isFinite(n)) return oilColorToRgb(n).map((v) => v / 255);
  return fallback.slice();
}

const finiteOr = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

/**
 * MeshStandardMaterial に油彩トーングレーディングを後付けする。
 * 既存の onBeforeCompile / customProgramCacheKey は保持したままチェインする。
 *
 * 返り値の `uOilEnabled.value`（1.0 / 0.0）でランタイム即 ON/OFF。
 * 併せて `setEnabled(on)` / `isEnabled()` も提供する。
 */
export function applyOilToneGrading(material, opts = {}) {
  if (!material || typeof material !== 'object') return null;
  const options = opts && typeof opts === 'object' ? opts : {};
  const enabled = options.enabled !== false;

  const uniforms = {
    uOilEnabled: { value: enabled ? 1 : 0 },
    uOilShadowTint: { value: toRgbArray(options.shadowTint, DEFAULT_SHADOW_TINT) },
    uOilLightTint: { value: toRgbArray(options.lightTint, DEFAULT_LIGHT_TINT) },
    uOilSaturation: { value: finiteOr(options.saturation, 0.88) },
    uOilContrast: { value: finiteOr(options.contrast, 1.05) },
  };

  const previousCompile = material.onBeforeCompile;
  const previousKey = typeof material.customProgramCacheKey === 'function'
    ? material.customProgramCacheKey.bind(material)
    : null;

  const handle = {
    uniforms,
    uOilEnabled: uniforms.uOilEnabled,
    applied: false,
    setEnabled(on) {
      const next = Boolean(on);
      uniforms.uOilEnabled.value = next ? 1 : 0;
      return next;
    },
    isEnabled() {
      return uniforms.uOilEnabled.value > 0.5;
    },
  };

  material.onBeforeCompile = function oilToneCompile(shader, renderer) {
    if (typeof previousCompile === 'function') previousCompile.call(this ?? material, shader, renderer);
    if (!shader || typeof shader !== 'object') return;
    if (!shader.uniforms || typeof shader.uniforms !== 'object') shader.uniforms = {};
    for (const [name, uniform] of Object.entries(uniforms)) shader.uniforms[name] = uniform;

    const fragment = shader.fragmentShader;
    if (typeof fragment !== 'string' || !fragment.includes(OIL_FRAGMENT_ANCHOR)) {
      handle.applied = false;
      return;
    }

    let next = fragment;
    if (!next.includes('zrOilToneGrade')) {
      next = next.replace(OIL_FRAGMENT_ANCHOR, `${OIL_FRAGMENT_ANCHOR}${OIL_SHADER_SNIPPET}`);
    }
    if (next.includes('zrOilToneGrade(gl_FragColor.rgb)')) {
      // 既に別ハンドルが補正を差し込んでいる。二重グレーディングは避ける。
      handle.applied = true;
    } else if (next.includes(OIL_APPLY_ANCHOR)) {
      next = next.replace(OIL_APPLY_ANCHOR, OIL_APPLY_BLOCK);
      handle.applied = true;
    } else {
      handle.applied = false;
    }
    shader.fragmentShader = next;
  };

  material.customProgramCacheKey = () => `${previousKey ? previousKey() : ''}:zr-oil-tone-v1`;
  material.needsUpdate = true;
  if (material.userData && typeof material.userData === 'object') {
    material.userData.oilToneGrading = handle;
  }
  return handle;
}
