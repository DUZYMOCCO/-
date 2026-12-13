// muscle-detective/js/world_v2/sky_mood.mjs
//
// パンプアップ・シティ 空ムードモジュール（水彩雲・月夜＆星空スカイドーム）。
//
// iPhone Safari WebGL 60fps 厳守設計:
//  - 全画面透過＋多段 sin/atan/pow＋discard の重いフラグメントシェーダーは書かない。
//  - 水彩雲バンドは起動時に 512×128 RGBA DataTexture へ CPU 事前ベイクし、
//    実行時は MeshBasicMaterial の UV オフセットを流すだけ（重い per-fragment 計算ゼロ）。
//  - 月＆星空（太陽ディスク含む）は 192×64 のアトラス DataTexture ＋
//    ポイント専用の軽量シェーダー 1 枚。全画面ではなく点のみ、discard/pow なし。
//  - 総ドローコール = 3（スカイドーム 1＋水彩雲リング 1＋天体ポイント 1）<= 4。
//  - リニア空間フックへ sRGB 値を直接書かない。プリセットは sRGB hex を持ち、
//    各色は評価時に srgb→linear 変換して頂点色/属性へ書き込む（夜霧・夜空の白飛び防止）。
//
// 依存: なし（three は呼び出し側から T として注入）。純データ/純関数は Node で検証可能。

import {createSkyArt} from './sky_art.mjs?v=32';

const TAU = Math.PI * 2;
const DEG2RAD = Math.PI / 180;

export const SKY_MOOD_MAX_DRAW_CALLS = 4;

// 水彩雲バンドのベイク解像度（<= 512×128）
export const SKY_CLOUD_TEX_W = 512;
export const SKY_CLOUD_TEX_H = 128;
// 天体アトラス（星 / 月 / 太陽 の 3 セル横並び）
export const SKY_CELESTIAL_CELL = 64;
export const SKY_CELESTIAL_TEX_W = SKY_CELESTIAL_CELL * 3;
export const SKY_CELESTIAL_TEX_H = SKY_CELESTIAL_CELL;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (v) => v - Math.floor(v);
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// sRGB (0..1) → linear (0..1)
function srgbToLinear(c) {
  const x = clamp01(c);
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}
const hexToSrgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const hexToLinear = (hex) => hexToSrgb(hex).map(srgbToLinear);

function wrapHour(h) {
  const x = h % 24;
  return x < 0 ? x + 24 : x;
}
function wrapDeg(d) {
  let x = d % 360;
  if (x < 0) x += 360;
  return x;
}
function angleLerp(a, b, t) {
  const d = ((b - a + 540) % 360) - 180;
  return wrapDeg(a + d * t);
}
function dirFrom(elevDeg, azimDeg, radius) {
  const el = elevDeg * DEG2RAD;
  const az = azimDeg * DEG2RAD;
  const cy = Math.sin(el);
  const cr = Math.cos(el);
  return [Math.cos(az) * cr * radius, cy * radius, Math.sin(az) * cr * radius];
}

// ---------------------------------------------------------------------------
// 1. ムードプリセット（純データ。色は sRGB hex）
// ---------------------------------------------------------------------------
// elevation / azimuth は度（azimuth は +z 基準の yaw）。diskSize はピクセル径。
// night は 0..1（星空フェードや霧色連動に使う）。coverage は雲量の目安（0..1）。

export const SKY_MOOD_PRESETS = Object.freeze({
  morning: Object.freeze({
    id: 'morning',
    label: '朝',
    anchorHour: 7.0,
    night: 0.0,
    exposure: 1.08,
    colors: Object.freeze({
      skyTop: 0x6fb2ea,
      skyMid: 0xa9d3f1,
      skyHorizon: 0xf7ecd6,
      groundHaze: 0xd6e5f0,
      sunColor: 0xfff3d2,
      moonColor: 0xd6e2ff,
      starColor: 0xffffff,
      cloudTint: 0xfdfaf4,
    }),
    sun: Object.freeze({ elevation: 24, azimuth: 252, diskSize: 46, visible: 1 }),
    moon: Object.freeze({ elevation: -26, azimuth: 288, diskSize: 30, visible: 0 }),
    stars: Object.freeze({ intensity: 0.0, twinkle: 0.15 }),
    clouds: Object.freeze({ opacity: 0.72, coverage: 0.55, speed: 0.006, height: 0.5 }),
  }),
  afternoon: Object.freeze({
    id: 'afternoon',
    label: '昼',
    anchorHour: 13.0,
    night: 0.0,
    exposure: 1.06,
    colors: Object.freeze({
      skyTop: 0x5aa4ea,
      skyMid: 0x9ccaf3,
      skyHorizon: 0xe6f2fa,
      groundHaze: 0xcdddea,
      sunColor: 0xfffaea,
      moonColor: 0xd6e2ff,
      starColor: 0xffffff,
      cloudTint: 0xffffff,
    }),
    sun: Object.freeze({ elevation: 60, azimuth: 258, diskSize: 44, visible: 1 }),
    moon: Object.freeze({ elevation: -34, azimuth: 300, diskSize: 30, visible: 0 }),
    stars: Object.freeze({ intensity: 0.0, twinkle: 0.12 }),
    clouds: Object.freeze({ opacity: 0.6, coverage: 0.48, speed: 0.007, height: 0.52 }),
  }),
  evening: Object.freeze({
    id: 'evening',
    label: '夕陽',
    anchorHour: 17.8,
    night: 0.22,
    exposure: 1.04,
    colors: Object.freeze({
      skyTop: 0x4f5a98,
      skyMid: 0x9a7fb0,
      skyHorizon: 0xf6b57e,
      groundHaze: 0xd8a488,
      sunColor: 0xffc078,
      moonColor: 0xd6ddf0,
      starColor: 0xf4f0ff,
      cloudTint: 0xffd9b8,
    }),
    sun: Object.freeze({ elevation: 8, azimuth: 268, diskSize: 62, visible: 1 }),
    moon: Object.freeze({ elevation: 34, azimuth: 300, diskSize: 30, visible: 0.22 }),
    stars: Object.freeze({ intensity: 0.16, twinkle: 0.4 }),
    clouds: Object.freeze({ opacity: 0.82, coverage: 0.6, speed: 0.008, height: 0.5 }),
  }),
  night: Object.freeze({
    id: 'night',
    label: '月夜',
    anchorHour: 23.0,
    night: 1.0,
    exposure: 0.95,
    colors: Object.freeze({
      skyTop: 0x0a1236,
      skyMid: 0x14224a,
      skyHorizon: 0x1e2f56,
      groundHaze: 0x27384f,
      sunColor: 0x8090b0,
      moonColor: 0xe7eeff,
      starColor: 0xdce8ff,
      cloudTint: 0x6d7ea6,
    }),
    sun: Object.freeze({ elevation: -38, azimuth: 268, diskSize: 40, visible: 0 }),
    moon: Object.freeze({ elevation: 33, azimuth: 302, diskSize: 60, visible: 1 }),
    stars: Object.freeze({ intensity: 1.0, twinkle: 0.9 }),
    clouds: Object.freeze({ opacity: 0.4, coverage: 0.4, speed: 0.005, height: 0.5 }),
  }),
  noir_dusk: Object.freeze({
    id: 'noir_dusk',
    label: 'ノワール黄昏',
    anchorHour: 19.6,
    night: 0.62,
    exposure: 0.9,
    colors: Object.freeze({
      skyTop: 0x16232e,
      skyMid: 0x2d3f4a,
      skyHorizon: 0x8f7151,
      groundHaze: 0x564a3d,
      sunColor: 0xbf8f5a,
      moonColor: 0xaeb7c4,
      starColor: 0xc8d2e2,
      cloudTint: 0xb7c0c4,
    }),
    sun: Object.freeze({ elevation: 2, azimuth: 262, diskSize: 52, visible: 0.55 }),
    moon: Object.freeze({ elevation: 24, azimuth: 300, diskSize: 34, visible: 0.3 }),
    stars: Object.freeze({ intensity: 0.35, twinkle: 0.5 }),
    clouds: Object.freeze({ opacity: 0.58, coverage: 0.55, speed: 0.004, height: 0.5 }),
  }),
});

export const SKY_MOOD_IDS = Object.freeze(Object.keys(SKY_MOOD_PRESETS));

// 24h 補間のアンカー（noir_dusk は時間補間には参加せず、override 専用）
const TIME_ANCHORS = Object.freeze(['morning', 'afternoon', 'evening', 'night']);

function resolvePreset(preset, hour) {
  const c = preset.colors;
  return {
    hour,
    moodId: preset.id,
    night: clamp01(preset.night),
    exposure: preset.exposure,
    skyTop: hexToLinear(c.skyTop),
    skyMid: hexToLinear(c.skyMid),
    skyHorizon: hexToLinear(c.skyHorizon),
    groundHaze: hexToLinear(c.groundHaze),
    sunColor: hexToLinear(c.sunColor),
    sunElevation: clamp(preset.sun.elevation, -90, 90),
    sunAzimuth: wrapDeg(preset.sun.azimuth),
    sunDiskSize: Math.max(1, preset.sun.diskSize),
    sunVisible: clamp01(preset.sun.visible),
    moonColor: hexToLinear(c.moonColor),
    moonElevation: clamp(preset.moon.elevation, -90, 90),
    moonAzimuth: wrapDeg(preset.moon.azimuth),
    moonDiskSize: Math.max(1, preset.moon.diskSize),
    moonVisible: clamp01(preset.moon.visible),
    starColor: hexToLinear(c.starColor),
    starIntensity: clamp01(preset.stars.intensity),
    starTwinkle: clamp01(preset.stars.twinkle),
    cloudTint: hexToLinear(c.cloudTint),
    cloudOpacity: clamp01(preset.clouds.opacity),
    cloudCoverage: clamp01(preset.clouds.coverage),
    cloudSpeed: preset.clouds.speed,
    cloudHeight: clamp01(preset.clouds.height),
  };
}

const lerpColor = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function blendSnapshots(a, b, t) {
  const e = smoothstep(0, 1, clamp01(t));
  const L = (x, y) => lerp(x, y, e);
  return {
    hour: L(a.hour, b.hour),
    moodId: e < 0.5 ? a.moodId : b.moodId,
    night: clamp01(L(a.night, b.night)),
    exposure: L(a.exposure, b.exposure),
    skyTop: lerpColor(a.skyTop, b.skyTop, e),
    skyMid: lerpColor(a.skyMid, b.skyMid, e),
    skyHorizon: lerpColor(a.skyHorizon, b.skyHorizon, e),
    groundHaze: lerpColor(a.groundHaze, b.groundHaze, e),
    sunColor: lerpColor(a.sunColor, b.sunColor, e),
    sunElevation: clamp(L(a.sunElevation, b.sunElevation), -90, 90),
    sunAzimuth: angleLerp(a.sunAzimuth, b.sunAzimuth, e),
    sunDiskSize: Math.max(1, L(a.sunDiskSize, b.sunDiskSize)),
    sunVisible: clamp01(L(a.sunVisible, b.sunVisible)),
    moonColor: lerpColor(a.moonColor, b.moonColor, e),
    moonElevation: clamp(L(a.moonElevation, b.moonElevation), -90, 90),
    moonAzimuth: angleLerp(a.moonAzimuth, b.moonAzimuth, e),
    moonDiskSize: Math.max(1, L(a.moonDiskSize, b.moonDiskSize)),
    moonVisible: clamp01(L(a.moonVisible, b.moonVisible)),
    starColor: lerpColor(a.starColor, b.starColor, e),
    starIntensity: clamp01(L(a.starIntensity, b.starIntensity)),
    starTwinkle: clamp01(L(a.starTwinkle, b.starTwinkle)),
    cloudTint: lerpColor(a.cloudTint, b.cloudTint, e),
    cloudOpacity: clamp01(L(a.cloudOpacity, b.cloudOpacity)),
    cloudCoverage: clamp01(L(a.cloudCoverage, b.cloudCoverage)),
    cloudSpeed: L(a.cloudSpeed, b.cloudSpeed),
    cloudHeight: clamp01(L(a.cloudHeight, b.cloudHeight)),
  };
}

function pickSegment(h) {
  // 7 → 13 → 17.8 → 23 → (翌 7) の周期的セグメント。noir_dusk は含めない。
  if (h < 7) {
    return { a: SKY_MOOD_PRESETS.night, b: SKY_MOOD_PRESETS.morning, t: (h + 1) / 8 };
  }
  if (h < 13) {
    return { a: SKY_MOOD_PRESETS.morning, b: SKY_MOOD_PRESETS.afternoon, t: (h - 7) / 6 };
  }
  if (h < 17.8) {
    return { a: SKY_MOOD_PRESETS.afternoon, b: SKY_MOOD_PRESETS.evening, t: (h - 13) / 4.8 };
  }
  if (h < 23) {
    return { a: SKY_MOOD_PRESETS.evening, b: SKY_MOOD_PRESETS.night, t: (h - 17.8) / 5.2 };
  }
  return { a: SKY_MOOD_PRESETS.night, b: SKY_MOOD_PRESETS.morning, t: (h - 23) / 8 };
}

/**
 * 与えた時刻（0..24 時）の空ムードを評価する純関数。
 * moodOverride が 5 プリセットのいずれかなら、そのムードへ即座に固定する。
 * hour が非有限・範囲外でも安全にクランプし、常に有限・範囲内の数値を返す。
 *
 * 返り値の色（skyTop/skyMid/skyHorizon/groundHaze/sunColor/moonColor/cloudTint/starColor）は
 * すべて LINEAR の [r,g,b]（0..1）。
 */
export function evaluateSkyMood(hour, moodOverride) {
  const raw = Number.isFinite(hour) ? hour : 12;
  const h = wrapHour(raw);
  if (typeof moodOverride === 'string' && SKY_MOOD_PRESETS[moodOverride]) {
    return resolvePreset(SKY_MOOD_PRESETS[moodOverride], h);
  }
  const seg = pickSegment(h);
  return blendSnapshots(resolvePreset(seg.a, h), resolvePreset(seg.b, h), seg.t);
}

// ---------------------------------------------------------------------------
// 2. 水彩雲バンド（512×128 RGBA）の CPU 事前ベイク
// ---------------------------------------------------------------------------

function hash2(ix, iy) {
  return fract(Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123);
}

// 横方向に px 周期でタイルする値ノイズ（u 方向の継ぎ目を消す）
function vnoise(x, y, px) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const p = Math.max(1, Math.round(px));
  const w0 = ((xi % p) + p) % p;
  const w1 = ((xi + 1) % p + p) % p;
  const h00 = hash2(w0, yi);
  const h10 = hash2(w1, yi);
  const h01 = hash2(w0, yi + 1);
  const h11 = hash2(w1, yi + 1);
  return lerp(lerp(h00, h10, u), lerp(h01, h11, u), v);
}

/**
 * 手描き水彩風の雲バンドを 512×128 RGBA(Uint8) へベイクする。
 * 実行時はこのテクスチャを UV スクロールするだけで per-fragment のノイズ計算をしない。
 */
export function bakeWatercolorCloudPixels() {
  const W = SKY_CLOUD_TEX_W;
  const H = SKY_CLOUD_TEX_H;
  const data = new Uint8Array(W * H * 4);
  const PERIOD = 8;
  const THR = 0.46;

  for (let iy = 0; iy < H; iy++) {
    const v = (iy + 0.5) / H;
    // 上下端を柔らかくフェード（円柱バンドの切れ目を隠す）
    const env = Math.min(smoothstep(0.04, 0.22, v), smoothstep(0.96, 0.76, v));
    const y = v * 6.0;
    for (let ix = 0; ix < W; ix++) {
      const u = (ix + 0.5) / W;
      const x = u * PERIOD;

      let n = 0;
      let amp = 0.5;
      let f = 1;
      for (let o = 0; o < 5; o++) {
        n += amp * vnoise(x * f, y * f + o * 3.1, PERIOD * f);
        amp *= 0.5;
        f *= 2;
      }
      // 横に伸びる水彩の筋（走査線状のざらつき）
      const streak = vnoise(x * 2, y * 12, PERIOD * 2) * 0.5;
      const dens = clamp01(n * 0.86 + streak * 0.14);

      let a = smoothstep(THR, THR + 0.16, dens) * env * 0.92;
      const idx = (iy * W + ix) * 4;
      if (a <= 0.004) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }
      // 白っぽい水彩。下側（濃い部分）をわずかに明るくして立体感を出す
      const shade = 0.82 + 0.18 * smoothstep(0.4, 0.82, dens);
      const g = Math.round(255 * shade);
      data[idx] = g;
      data[idx + 1] = g;
      data[idx + 2] = Math.min(255, g + 2);
      data[idx + 3] = Math.round(a * 255);
    }
  }
  return data;
}

// ---------------------------------------------------------------------------
// 3. 天体アトラス（星 / 月 / 太陽 の 3 セル）の CPU 事前ベイク
// ---------------------------------------------------------------------------

function craterSpot(nx, ny, cx, cy, r) {
  const d = Math.hypot(nx - cx, ny - cy);
  return 1 - smoothstep(r * 0.4, r, d);
}

/**
 * 192×64 RGBA(Uint8) の天体アトラスを返す。セル 0=星, 1=月, 2=太陽。
 */
export function bakeCelestialAtlas() {
  const C = SKY_CELESTIAL_CELL;
  const W = SKY_CELESTIAL_TEX_W;
  const H = SKY_CELESTIAL_TEX_H;
  const data = new Uint8Array(W * H * 4);

  const put = (cx, cy, r, g, b, a) => {
    const idx = (cy * W + cx) * 4;
    data[idx] = clamp(Math.round(r), 0, 255);
    data[idx + 1] = clamp(Math.round(g), 0, 255);
    data[idx + 2] = clamp(Math.round(b), 0, 255);
    data[idx + 3] = clamp(Math.round(a), 0, 255);
  };

  for (let cy = 0; cy < H; cy++) {
    for (let cx = 0; cx < C; cx++) {
      const nx = ((cx + 0.5) / C) * 2 - 1;
      const ny = ((cy + 0.5) / H) * 2 - 1;
      const d = Math.hypot(nx, ny);

      // --- 星（中心が熱い点。周囲に淡いハロー） ---
      let starA = 0;
      if (d < 0.9) {
        starA = Math.pow(clamp01(1 - d / 0.9), 2.4);
        starA = Math.max(starA, 1 - smoothstep(0.12, 0.2, d)) * 1.2;
      }
      put(cx, cy, 255, 255, 255, clamp01(starA) * 255);

      // --- 月（円盤＋縁の減光＋クレーター） ---
      let moonA = 0;
      let moonL = 0;
      if (d < 0.62) {
        moonA = smoothstep(0.62, 0.5, d);
        const limb = 0.72 + 0.28 * smoothstep(0.62, 0.18, d);
        let crater = 0;
        crater += craterSpot(nx, ny, -0.16, -0.1, 0.13);
        crater += craterSpot(nx, ny, 0.18, 0.13, 0.1);
        crater += craterSpot(nx, ny, 0.05, -0.28, 0.075);
        crater += craterSpot(nx, ny, -0.26, 0.2, 0.06);
        moonL = clamp01(limb * (1 - 0.34 * crater));
      }
      put(cx + C, cy, 255 * moonL, 252 * moonL, 240 * moonL, moonA * 255);

      // --- 太陽（白熱コア＋暖色コロナ） ---
      let sunA = 0;
      let sunL = 0;
      if (d < 0.9) {
        sunA = Math.pow(clamp01(1 - d / 0.9), 2.0);
        sunL = 0.86 + 0.14 * smoothstep(0.5, 0.0, d);
      }
      const core = 1 - smoothstep(0.12, 0.26, d);
      put(
        cx + C * 2,
        cy,
        (255 * sunL + 0) * (1 - core) + 255 * core,
        (238 * sunL) * (1 - core) + 250 * core,
        (196 * sunL) * (1 - core) + 232 * core,
        sunA * 255,
      );
    }
  }
  return data;
}

// ---------------------------------------------------------------------------
// 4. ポイント専用シェーダー（全画面ではない。discard/pow/atan/多重ループなし）
// ---------------------------------------------------------------------------

const CELESTIAL_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aCell;
  attribute float aTwinkle;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uStarOpacity;
  uniform float uMoonOpacity;
  uniform float uSunOpacity;

  varying vec3 vColor;
  varying float vCell;
  varying float vOpacity;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio;

    float isStar = aCell < 0.5 ? 1.0 : 0.0;
    float isMoon = (aCell > 0.5 && aCell < 1.5) ? 1.0 : 0.0;
    float isSun = aCell > 1.5 ? 1.0 : 0.0;

    float op = isStar * uStarOpacity + isMoon * uMoonOpacity + isSun * uSunOpacity;
    float tw = isStar > 0.5 ? (0.55 + 0.45 * sin(uTime * 2.3 + aTwinkle)) : 1.0;

    vColor = aColor;
    vCell = aCell / 3.0;
    vOpacity = op * tw;
  }
`;

const CELESTIAL_FRAG = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec3 vColor;
  varying float vCell;
  varying float vOpacity;

  void main() {
    vec2 uv = vec2(vCell + gl_PointCoord.x * (1.0 / 3.0), gl_PointCoord.y);
    vec4 tex = texture2D(uAtlas, uv);
    gl_FragColor = vec4(vColor * tex.rgb, tex.a * vOpacity);
  }
`;

// ---------------------------------------------------------------------------
// 5. 生成
// ---------------------------------------------------------------------------

const STAR_COUNT_DEFAULT = 420;

/**
 * 空ムード一式を生成して scene へ追加する。
 * @returns { group, skyMesh, cloudMesh, celestialPoints, drawCallCount, mood, update, dispose } | null
 */
export function createPumpUpSkyMood(T, scene, opts = {}) {
  if (!T || !scene) return null;

  const radius = Number.isFinite(opts.radius) ? opts.radius : 156;
  const celestialRadius = radius - 6;
  const starCount = Number.isFinite(opts.starCount) ? Math.max(0, opts.starCount | 0) : STAR_COUNT_DEFAULT;
  const pixelRatio = clamp(Number.isFinite(opts.pixelRatio) ? opts.pixelRatio : (globalThis.devicePixelRatio || 1), 1, 2);

  const group = new T.Group();
  group.name = 'PumpUpCity Sky Mood';
  const disposables = [];

  // --- 5.1 頂点カラースカイドーム（1 ドローコール） ---
  const skyGeo = new T.SphereGeometry(radius, 32, 20);
  const posAttr = skyGeo.attributes.position;
  const vertCount = posAttr.count;
  const colArr = new Float32Array(vertCount * 3);
  const colAttr = new T.BufferAttribute(colArr, 3);
  skyGeo.setAttribute('color', colAttr);
  const skyMat = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyArt = opts.expressive && typeof document !== 'undefined' ? createSkyArt(T) : null;
  const skyMesh = new T.Mesh(skyGeo, skyMat);
  skyMesh.name = 'PumpUpCity Sky Dome';
  skyMesh.renderOrder = -960;
  skyMesh.frustumCulled = false;
  group.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // --- 5.2 水彩雲リング（1 ドローコール・UV スクロールのみ） ---
  const cloudTex = new T.DataTexture(
    bakeWatercolorCloudPixels(),
    SKY_CLOUD_TEX_W,
    SKY_CLOUD_TEX_H,
    T.RGBAFormat,
  );
  cloudTex.wrapS = T.RepeatWrapping;
  cloudTex.wrapT = T.ClampToEdgeWrapping;
  cloudTex.magFilter = T.LinearFilter;
  cloudTex.minFilter = T.LinearFilter;
  cloudTex.generateMipmaps = false;
  cloudTex.colorSpace = T.SRGBColorSpace;
  cloudTex.needsUpdate = true;

  const cloudGeo = new T.CylinderGeometry(radius - 10, radius - 10, 74, 48, 1, true);
  const cloudMat = new T.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    side: T.BackSide,
    fog: false,
  });
  const cloudMesh = new T.Mesh(cloudGeo, cloudMat);
  cloudMesh.name = 'PumpUpCity Watercolor Clouds';
  cloudMesh.position.y = 36;
  cloudMesh.renderOrder = -955;
  cloudMesh.frustumCulled = false;
  group.add(cloudMesh);
  disposables.push(cloudGeo, cloudTex, cloudMat);

  // --- 5.3 天体ポイント（太陽・月・星空をまとめて 1 ドローコール） ---
  const atlasTex = new T.DataTexture(
    bakeCelestialAtlas(),
    SKY_CELESTIAL_TEX_W,
    SKY_CELESTIAL_TEX_H,
    T.RGBAFormat,
  );
  atlasTex.wrapS = T.ClampToEdgeWrapping;
  atlasTex.wrapT = T.ClampToEdgeWrapping;
  atlasTex.magFilter = T.LinearFilter;
  atlasTex.minFilter = T.LinearFilter;
  atlasTex.generateMipmaps = false;
  atlasTex.colorSpace = T.SRGBColorSpace;
  atlasTex.needsUpdate = true;

  const total = starCount + 2; // [0]=太陽, [1]=月, [2..]=星
  const positions = new Float32Array(total * 3);
  const sizes = new Float32Array(total);
  const colors = new Float32Array(total * 3);
  const cells = new Float32Array(total);
  const twinkles = new Float32Array(total);

  cells[0] = 2; // sun
  cells[1] = 1; // moon
  sizes[0] = 46;
  sizes[1] = 40;
  // 星は上半球へ決定的に配置（seed 固定で毎回同じ星空）
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < starCount; i++) {
    const idx = i + 2;
    const el = (5 + rnd() * 80) * DEG2RAD; // 高度 5..85°
    const az = rnd() * TAU;
    const cr = Math.cos(el);
    positions[idx * 3] = Math.cos(az) * cr * celestialRadius;
    positions[idx * 3 + 1] = Math.sin(el) * celestialRadius;
    positions[idx * 3 + 2] = Math.sin(az) * cr * celestialRadius;
    sizes[idx] = 1.4 + rnd() * 2.2;
    cells[idx] = 0;
    twinkles[idx] = rnd() * TAU;
    const tint = 0.72 + rnd() * 0.28;
    colors[idx * 3] = tint;
    colors[idx * 3 + 1] = tint;
    colors[idx * 3 + 2] = Math.min(1, tint * 1.06);
  }

  const celGeo = new T.BufferGeometry();
  const posBuf = new T.BufferAttribute(positions, 3);
  const sizeBuf = new T.BufferAttribute(sizes, 1);
  const colorBuf = new T.BufferAttribute(colors, 3);
  const cellBuf = new T.BufferAttribute(cells, 1);
  const twinkleBuf = new T.BufferAttribute(twinkles, 1);
  celGeo.setAttribute('position', posBuf);
  celGeo.setAttribute('aSize', sizeBuf);
  celGeo.setAttribute('aColor', colorBuf);
  celGeo.setAttribute('aCell', cellBuf);
  celGeo.setAttribute('aTwinkle', twinkleBuf);

  const celUniforms = {
    uAtlas: { value: atlasTex },
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
    uStarOpacity: { value: 0 },
    uMoonOpacity: { value: 0 },
    uSunOpacity: { value: 1 },
  };
  const celMat = new T.ShaderMaterial({
    uniforms: celUniforms,
    vertexShader: CELESTIAL_VERT,
    fragmentShader: CELESTIAL_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: T.AdditiveBlending,
    fog: false,
  });
  const celestial = new T.Points(celGeo, celMat);
  celestial.name = 'PumpUpCity Celestial Points';
  celestial.renderOrder = -940;
  celestial.frustumCulled = false;
  group.add(celestial);
  disposables.push(celGeo, atlasTex, celMat);

  scene.add(group);

  // --- 状態 ---
  const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  const paintSky = (m) => {
    for (let i = 0; i < vertCount; i++) {
      const ny = posAttr.getY(i) / radius;
      let c;
      if (ny >= 0) {
        const t = clamp01(ny);
        if (t < 0.5) {
          c = lerp3(m.skyHorizon, m.skyMid, smoothstep(0, 0.5, t));
        } else {
          c = lerp3(m.skyMid, m.skyTop, smoothstep(0.5, 1, t));
        }
      } else {
        const b = clamp01(-ny * 2.5);
        c = lerp3(m.skyHorizon, m.groundHaze, smoothstep(0, 1, b));
      }
      colArr[i * 3] = c[0];
      colArr[i * 3 + 1] = c[1];
      colArr[i * 3 + 2] = c[2];
    }
    colAttr.needsUpdate = true;
  };

  // 太陽(idx0)/月(idx1)の位置と色を書き込む
  const placeBody = (idx, elevation, azimuth, color) => {
    const p = dirFrom(elevation, azimuth, celestialRadius);
    positions[idx * 3] = p[0];
    positions[idx * 3 + 1] = p[1];
    positions[idx * 3 + 2] = p[2];
    colors[idx * 3] = color[0];
    colors[idx * 3 + 1] = color[1];
    colors[idx * 3 + 2] = color[2];
  };

  let disposed = false;
  let lastSig = '';

  return {
    group,
    skyMesh,
    cloudMesh,
    celestialPoints: celestial,
    drawCallCount: 3,
    mood: null,
    artMode: 0,
    get artReady(){return Boolean(skyArt?.ready);},
    get reflectionUniforms(){return skyArt?.reflectionUniforms??null;},

    update(dt = 0, clock = null, camera = null) {
      if (disposed) return;
      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      const hour = Number.isFinite(clock?.hour) ? clock.hour : 17.0;
      const override = clock?.moodOverride ?? opts.moodOverride;
      const m = evaluateSkyMood(hour, override);
      this.mood = m;
      const mode = skyArt?.update(step,clock,opts.frozenTime) ?? 0;
      if(mode!==this.artMode){
        this.artMode=mode;
        skyMesh.material=mode?skyArt.mat:skyMat;
        cloudMesh.visible=!mode;
        celestial.visible=!mode;
      }

      // カメラに追従（遠景ドーム。地平線を安定させるため y は据え置き）
      const cx = Number.isFinite(camera?.position?.x) ? camera.position.x : (opts.origin?.x ?? 0);
      const cz = Number.isFinite(camera?.position?.z) ? camera.position.z : (opts.origin?.z ?? 0);
      group.position.set(cx, 0, cz);

      // 空グラデーションはムード変化時のみ再塗装（毎フレームの無駄を避ける）
      const sig = `${m.moodId}|${toFixedSafe(hour)}`;
      if (sig !== lastSig) {
        paintSky(m);
        lastSig = sig;
      }

      // 水彩雲: 色・不透明度をムードへ、UV をゆっくり流す
      if (typeof cloudMat.color?.setRGB === 'function') {
        cloudMat.color.setRGB(m.cloudTint[0], m.cloudTint[1], m.cloudTint[2]);
      } else if (cloudMat.color && typeof cloudMat.color.setHex === 'function') {
        cloudMat.color.setHex(0xffffff);
      }
      cloudMat.opacity = m.cloudOpacity;
      if (cloudTex.offset) {
        cloudTex.offset.x -= m.cloudSpeed * step;
        if (cloudTex.offset.x < -1000 || cloudTex.offset.x > 1000) cloudTex.offset.x = 0;
      }

      // 天体: 太陽・月の位置と色、星空フェード、瞬き
      placeBody(0, m.sunElevation, m.sunAzimuth, m.sunColor);
      placeBody(1, m.moonElevation, m.moonAzimuth, m.moonColor);
      sizes[0] = m.sunDiskSize;
      sizes[1] = m.moonDiskSize;
      posBuf.needsUpdate = true;
      sizeBuf.needsUpdate = true;
      colorBuf.needsUpdate = true;

      celUniforms.uTime.value += step;
      celUniforms.uStarOpacity.value = m.starIntensity * smoothstep(0.05, 0.6, m.night);
      celUniforms.uMoonOpacity.value = m.moonVisible * (0.35 + 0.65 * m.night);
      celUniforms.uSunOpacity.value = m.sunVisible;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      skyArt?.dispose();
      for (const d of disposables) d?.dispose?.();
    },
  };
}

// 署名用の安全な hour フォーマッタ
function toFixedSafe(hour) {
  return Number.isFinite(hour) ? Math.round(hour * 60) : -1;
}
