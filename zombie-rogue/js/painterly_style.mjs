// 水彩・ガッシュ背景美術（ジブリ／アニメ背景・ブレワイ風）アートディレクション。
// three.js に依存しない純関数と、DOM / シェーダーの薄いヘルパーだけを持つ。
// 統合側が WATERCOLOR_PALETTE をライトへ、applyOilToneGrading をマテリアルへ、
// createOilCanvasOverlay を canvas の親へ差し込む想定。
// 旧・油彩版のエクスポート名（OIL_* / evaluateOilPalette 等）は互換エイリアスとして残す。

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

// 水彩・ガッシュの色彩設計：
// 澄んだ空の光 × 淡い色面 × 黒く沈まない青紫の影 × 明るく透明な空気遠近霞。
// 油彩のような重い暗部・泥っぽさ・蛍光緑は使わない。
export const WATERCOLOR_PALETTE = Object.freeze({
  day: Object.freeze({
    sunColor: 0xfff4d4, // リファレンスの明るく澄んだ朝の陽だまり（温かな薄黄金）
    hemiSky: 0xd2e4f6, // 明るく澄んだ水彩スカイブルー
    hemiGround: 0x7886b8, // 明るい青紫の照り返し（高架橋や給水塔の影も沈まない）
    fogColor: 0xdce4ee, // 淡いクリーム〜青紫の水平線ミスト
    fogNearMul: 0.54, // 霞の入りを柔らかく手前へ（40m 付近から溶ける）
    fogFarMul: 0.72,
    sunIntensity: 2.85,
    hemiIntensity: 1.45,
    envIntensity: 0.90,
    shadowTint: 0x566494, // 澄んだ青紫の影
    rimColor: 0xfff3cc, // 淡い黄金のリム
    exposure: 1.30, // 明るく澄んだ朝の露出
  }),
  sunset: Object.freeze({
    sunColor: 0xffad66, // 柔らかい茜黄金
    hemiSky: 0xf0b8a0, // 薄桃〜茜の空
    hemiGround: 0x483c6b, // 淡い藤紫・青紫の影
    fogColor: 0xdca08c, // 温かな薄桃〜茜霞
    fogNearMul: 0.78,
    fogFarMul: 0.9,
    sunIntensity: 1.98,
    hemiIntensity: 0.78,
    envIntensity: 0.52,
    shadowTint: 0x483c6b,
    rimColor: 0xffc99a,
    exposure: 1.24,
  }),
  night: Object.freeze({
    sunColor: 0x8eb4dc, // 澄んだ青銀の月光
    hemiSky: 0x2b3b5c,
    hemiGround: 0x141d34, // 深い藍紫
    fogColor: 0x121d32,
    fogNearMul: 1,
    fogFarMul: 1,
    sunIntensity: 0.46,
    hemiIntensity: 0.36,
    envIntensity: 0.18,
    shadowTint: 0x141d34,
    rimColor: 0x9dc0e2,
    exposure: 1.14,
  }),
});

// 旧名の互換エイリアス（油彩時代の呼び出し元を壊さない）。
export const OIL_PALETTE = WATERCOLOR_PALETTE;

const PALETTE_COLOR_KEYS = ['sunColor', 'hemiSky', 'hemiGround', 'fogColor', 'shadowTint', 'rimColor'];
const PALETTE_SCALAR_KEYS = [
  'sunIntensity',
  'hemiIntensity',
  'envIntensity',
  'fogNearMul',
  'fogFarMul',
  'exposure',
];

/**
 * 時刻（night 0..1 / sunset 0..1）から水彩ライティング・パレットを評価する純関数。
 * sunset を混ぜたあと night で締めるので、夜は sunset の値に関係なく必ず夜色になる。
 * NaN・範囲外はクランプして安全に落とす。
 */
export function evaluateWatercolorPalette(night = 0, sunset = 0) {
  const n = clamp01(night);
  const s = clamp01(sunset);
  const { day, sunset: dusk, night: dark } = WATERCOLOR_PALETTE;
  const out = {};
  for (const key of PALETTE_COLOR_KEYS) {
    out[key] = mixHex(mixHex(day[key], dusk[key], s), dark[key], n);
  }
  for (const key of PALETTE_SCALAR_KEYS) {
    const v = lerp(lerp(day[key], dusk[key], s), dark[key], n);
    out[key] = Math.round(v * 1000) / 1000;
  }
  return out;
}

// 旧名の互換エイリアス。
export function evaluateOilPalette(night = 0, sunset = 0) {
  return evaluateWatercolorPalette(night, sunset);
}
// ---------------------------------------------------------------------------
// Golden Reference（watercolor_meadow_sim.html）の TIME_PRESETS。
// 屋外の地面・ライティング・方向性空気遠近フォグの基準値（リニア前の sRGB hex）。
// 既存の昼夜サイクル基準パレット（WATERCOLOR_PALETTE）を壊さず、その上に重ねる。
// ---------------------------------------------------------------------------
export const TIME_PRESETS = Object.freeze({
  // 08:22 基準の朝。柔らかな朝光と青紫の影。
  morning: Object.freeze({
    sunColor: 0xfff1cc,
    sunIntensity: 2.45,
    hemiSky: 0xa9d4f7,
    hemiGround: 0x5869a6,
    hemiIntensity: 1.38,
    shadowTint: 0x4c62a6,
    fogWarm: 0xfbf0d6,
    fogCool: 0xb7cce8,
    rimStrength: 0.78,
    exposure: 1.08,
  }),
  // 昼下がり。最も明るく澄んだ空と日差し。
  afternoon: Object.freeze({
    sunColor: 0xfff9e6,
    sunIntensity: 2.65,
    hemiSky: 0x8bc8ff,
    hemiGround: 0x5d7ab3,
    hemiIntensity: 1.48,
    shadowTint: 0x486cb2,
    fogWarm: 0xeef7fa,
    fogCool: 0xadcbf0,
    rimStrength: 0.55,
    exposure: 1.06,
  }),
  // 屋外・視認性優先の抑えめ夕焼け。強い茜にはせず、リムだけ立てる。
  evening: Object.freeze({
    sunColor: 0xffbe73,
    sunIntensity: 2.35,
    hemiSky: 0x9a8bc4,
    hemiGround: 0x3d417a,
    hemiIntensity: 1.25,
    shadowTint: 0x363a7d,
    fogWarm: 0xf2c191,
    fogCool: 0x8e88be,
    rimStrength: 1.22,
    exposure: 1.02,
  }),
});

// 夜霧（暗闇ステルスを壊さない暗藍色）。
export const TIME_PRESET_NIGHT_FOG = 0x121d32;

const PRESET_COLOR_KEYS = ['sunColor', 'hemiSky', 'hemiGround', 'shadowTint', 'fogWarm', 'fogCool'];
const PRESET_SCALAR_KEYS = ['sunIntensity', 'hemiIntensity', 'rimStrength', 'exposure'];

const smooth01 = (t) => t * t * (3 - 2 * t);
const ramp01 = (a, b, x) => smooth01(clamp01((x - a) / (b - a)));

/**
 * 時刻（hour / night / sunset）から屋外ライティングと方向性フォグの色を評価する純関数。
 * - 08:22 前後は morning、11〜13 時にかけて afternoon へ連続ブレンド。
 * - sunset で evening（視認性優先の抑えめ夕焼け）へ寄せる。
 * - night が 0.35 を超えたら完全に既存の夜深色へ落とす（暗闇ステルス維持）。
 *
 * 返り値の fogWarm / fogCool は「昼〜夕方」の霞色（夜は nightMix で夜霧へ落とす）。
 * nightFog / nightMix はシェーダー側の夜霧ミックスにそのまま使う。
 */
export function evaluateOutdoorPreset(night = 0, sunset = 0, hour = 12) {
  const n = clamp01(night);
  const s = clamp01(sunset);
  const h = Number.isFinite(Number(hour)) && hour !== '' && hour !== null ? Number(hour) : 12;
  const { morning, afternoon, evening } = TIME_PRESETS;
  // 朝 → 昼下がりの連続ブレンド（9.6 時までは morning、13.2 時以降は afternoon）
  const morningW = 1 - ramp01(9.6, 13.2, h);
  const day = {};
  for (const key of PRESET_COLOR_KEYS) {
    day[key] = mixHex(morning[key], afternoon[key], 1 - morningW);
  }
  for (const key of PRESET_SCALAR_KEYS) {
    day[key] = lerp(morning[key], afternoon[key], 1 - morningW);
  }
  // 夕方（視認性優先の抑えめ夕焼け）へ
  const out = {};
  for (const key of PRESET_COLOR_KEYS) out[key] = mixHex(day[key], evening[key], s);
  for (const key of PRESET_SCALAR_KEYS) out[key] = lerp(day[key], evening[key], s);

  // 夜は既存の水深色へ完全に落とす（0.35 で saturation）。
  const nightMix = ramp01(0.08, 0.35, n);
  const dark = WATERCOLOR_PALETTE.night;
  const nightColors = {
    sunColor: dark.sunColor,
    hemiSky: dark.hemiSky,
    hemiGround: dark.hemiGround,
    shadowTint: dark.shadowTint,
    fogWarm: TIME_PRESET_NIGHT_FOG,
    fogCool: TIME_PRESET_NIGHT_FOG,
  };
  for (const key of PRESET_COLOR_KEYS) out[key] = mixHex(out[key], nightColors[key], nightMix);
  const nightScalars = {
    sunIntensity: dark.sunIntensity,
    hemiIntensity: dark.hemiIntensity,
    rimStrength: 0.30,
    exposure: dark.exposure,
  };
  for (const key of PRESET_SCALAR_KEYS) {
    out[key] = lerp(out[key], nightScalars[key], nightMix);
    out[key] = Math.round(out[key] * 1000) / 1000;
  }
  out.nightMix = Math.round(nightMix * 1000) / 1000;
  out.nightFog = TIME_PRESET_NIGHT_FOG;
  return out;
}


// ---------------------------------------------------------------------------
// 水彩紙のごく微細な粒子オーバーレイ（DOM/CSS のみ。WebGL ポストプロセスは使わない）
// 既定は OFF。澄んだ空気感を保つため、通常は何も重ねない。
// ---------------------------------------------------------------------------

export const WATERCOLOR_GRAIN_SIZE = 128;
// 旧名の互換エイリアス。
export const OIL_WEAVE_SIZE = WATERCOLOR_GRAIN_SIZE;

const OVERLAY_STYLE_ID = 'zr-watercolor-overlay-style';

const OVERLAY_STYLE = `
.zr-wc-overlay{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:6}
.zr-wc-overlay__grain{position:absolute;inset:-4%;background-repeat:repeat;background-size:160px 160px;mix-blend-mode:soft-light;opacity:.04}
`;

// 決定的な PRNG（テストで同じ粒子を再現できるように）。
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
 * 水彩紙の微細なざらつきピクセル（RGBA）。DOM 無しでも動く純関数。
 * 麻地のような目立つ織り目は廃し、soft-light でほぼ中間グレーに近い淡い粒子だけを載せる。
 */
export function watercolorGrainPixels(size = WATERCOLOR_GRAIN_SIZE) {
  const n = Math.max(8, Math.min(512, Math.floor(Number(size) || WATERCOLOR_GRAIN_SIZE)));
  const pixels = new Uint8ClampedArray(n * n * 4);
  const rnd = mulberry32(0x9e3779b9);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      // 大づかみのムラ＋細かな粒子。振幅は控えめ（澄んだ紙の質感）。
      const blot = Math.sin((2 * Math.PI * x) / 37) * Math.cos((2 * Math.PI * y) / 43) * 4;
      const speck = (rnd() - 0.5) * 10;
      let lum = 128 + blot + speck;
      lum = lum < 116 ? 116 : lum > 140 ? 140 : lum;
      const i = (y * n + x) * 4;
      // 紙はほんのわずかに温かい。
      pixels[i] = lum + 2;
      pixels[i + 1] = lum;
      pixels[i + 2] = lum - 2;
      pixels[i + 3] = 255;
    }
  }
  return { size: n, pixels };
}

// 旧名の互換エイリアス。
export function oilWeavePixels(size = OIL_WEAVE_SIZE) {
  return watercolorGrainPixels(size);
}

function grainDataUrl(doc) {
  try {
    const canvas = doc.createElement('canvas');
    canvas.width = WATERCOLOR_GRAIN_SIZE;
    canvas.height = WATERCOLOR_GRAIN_SIZE;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!ctx) return '';
    const { pixels } = watercolorGrainPixels(WATERCOLOR_GRAIN_SIZE);
    const image = ctx.createImageData(WATERCOLOR_GRAIN_SIZE, WATERCOLOR_GRAIN_SIZE);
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

// 既定の紙粒子の強さ。任意で ON にしたときだけこの控えめな値を使う。
const DEFAULT_GRAIN_OPACITY = 0.04;

/**
 * 任意の水彩紙粒子を画面へ重ねる。**既定は OFF**（澄んだ空気感のため何も重ねない）。
 * 明示的に enabled: true にしたときだけ、ごく微細な粒子を 0.04 で載せる。
 * WebGL パスを増やさないのでフレーム負荷はほぼゼロ。Node（DOM 無し）でも安全。
 *
 * @returns {{ setEnabled(on:boolean):boolean, isEnabled():boolean, dispose():void, readonly element:Element|null }}
 */
export function createOilCanvasOverlay(container, opts = {}) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const state = { enabled: options.enabled === true, disposed: false };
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
    el.className = 'zr-wc-overlay';
    if (typeof el.setAttribute === 'function') el.setAttribute('aria-hidden', 'true');
    const z = Number(options.zIndex);
    el.style.zIndex = String(Number.isFinite(z) ? z : 6);

    const grain = doc.createElement('div');
    grain.className = 'zr-wc-overlay__grain';
    const url = grainDataUrl(doc);
    if (url) grain.style.backgroundImage = `url("${url}")`;
    const grainOpacity = Number(options.textureOpacity);
    grain.style.opacity = String(
      Number.isFinite(grainOpacity) ? grainOpacity : DEFAULT_GRAIN_OPACITY,
    );
    const tile = Number(options.textureTile);
    if (Number.isFinite(tile) && tile > 0) grain.style.backgroundSize = `${tile}px ${tile}px`;

    el.appendChild(grain);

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
// シェーダー用ソフト水彩カラーグレーディング
// （MeshStandardMaterial の onBeforeCompile に連結）
// ---------------------------------------------------------------------------

const DEFAULT_SHADOW_TINT = [0.32, 0.38, 0.58]; // 澄んだ青紫の影（黒つぶれ防止）
const DEFAULT_LIGHT_TINT = [1.0, 0.95, 0.82]; // 淡い薄黄のハイライト

/**
 * 水彩トーン補正の GLSL。`#include <common>` の直後に差し込む前提で、
 * uniform 宣言と関数定義をまとめて持つ。関数名は既存チェーンとの互換のため据え置き。
 */
export const OIL_SHADER_SNIPPET = `
uniform float uOilEnabled;
uniform vec3 uOilShadowTint;
uniform vec3 uOilLightTint;
uniform float uOilSaturation;
uniform float uOilContrast;

vec3 zrOilToneGrade(vec3 paint) {
  float luma = dot(paint, vec3(0.2126, 0.7152, 0.0722));
  float inShadow = 1.0 - smoothstep(0.03, 0.56, luma);
  float inLight = smoothstep(0.44, 1.05, luma);

  vec3 graded = paint;
  // 暗部を黒へ沈めず、澄んだ青紫の光へ柔らかく持ち上げる（水彩の抜け）。
  graded = mix(graded, graded * 0.72 + uOilShadowTint * 0.30, inShadow * 0.72);
  graded = max(graded, uOilShadowTint * 0.22 * inShadow);
  // ハイライトは淡い薄黄の光をひと刷毛。
  graded = mix(graded, graded * 0.86 + uOilLightTint * 0.14, inLight * 0.50);
  // 彩度は落とさず、色面の鮮やかさを保つ。
  float gradedLuma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
  graded = mix(vec3(gradedLuma), graded, uOilSaturation);
  graded = max((graded - 0.5) * uOilContrast + 0.5, vec3(0.0));
  return graded;
}
`;

// 旧名の互換エイリアス。
export const WATERCOLOR_SHADER_SNIPPET = OIL_SHADER_SNIPPET;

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
 * MeshStandardMaterial に水彩トーングレーディングを後付けする。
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
    // 澄んだ水彩調：彩度はむしろ微増、コントラストはごく控えめ。
    uOilSaturation: { value: finiteOr(options.saturation, 1.03) },
    uOilContrast: { value: finiteOr(options.contrast, 1.02) },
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

  material.onBeforeCompile = function watercolorToneCompile(shader, renderer) {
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

  material.customProgramCacheKey = () => `${previousKey ? previousKey() : ''}:zr-watercolor-tone-v1`;
  material.needsUpdate = true;
  if (material.userData && typeof material.userData === 'object') {
    material.userData.oilToneGrading = handle;
  }
  return handle;
}
