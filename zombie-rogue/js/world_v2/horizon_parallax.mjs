/**
 * world_v2/horizon_parallax.mjs
 *
 * 360° 3重パララックス水彩遠景（最遠連峰・中遠尾根＆森・近遠樹冠＆廃墟シルエット）。
 *
 * モバイル超軽量設計（iOS Safari 60fps / Jetsam 回避）:
 *  - 起動時に各層のシルエット＆水彩陰影を軽量 DataTexture（512×64 RGBA × 3 = 計 384KB）へ
 *    事前ベイクし、毎フレームのフラグメントシェーダーから sin/pow/atan/discard を完全撤去。
 *  - わずか 3 ドローコール（48分割オープンシリンダー × 3、`depthWrite: false`、`depthTest: true`）。
 *  - 半径 148m / 142m / 136m（`camera.far = 160` の内側に確実に収まる）。
 *  - プレイヤー移動量 `uPlayerXZ` に応じて UV.x を層別スクロール係数で 360° シームレスに視差移動。
 */

export const HORIZON_PARALLAX_LAYERS = Object.freeze([
  {
    id: 'far_peaks',
    name: 'WorldV2 Horizon Far Peaks',
    radius: 148,
    height: 80,
    baseY: -16,
    renderOrder: -900,
    parallax: 0.0014,
    zoomParallax: 0.0005,
    layerIndex: 0,
  },
  {
    id: 'mid_ridges',
    name: 'WorldV2 Horizon Mid Ridges',
    radius: 142,
    height: 58,
    baseY: -14,
    renderOrder: -899,
    parallax: 0.0036,
    zoomParallax: 0.0011,
    layerIndex: 1,
  },
  {
    id: 'near_treeline',
    name: 'WorldV2 Horizon Near Treeline',
    radius: 136,
    height: 40,
    baseY: -12,
    renderOrder: -898,
    parallax: 0.0072,
    zoomParallax: 0.0019,
    layerIndex: 2,
  },
]);

const TEX_W = 512;
const TEX_H = 64;
const TAU = Math.PI * 2;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const fract = (v) => v - Math.floor(v);

function ridgeSum(th, seed) {
  let h = 0;
  h += Math.sin(th * 3 + seed * 1.1) * 0.34;
  h += Math.sin(th * 5 - seed * 2.3) * 0.24;
  h += Math.sin(th * 9 + seed * 3.7) * 0.16;
  h += Math.sin(th * 15 - seed * 5.1) * 0.10;
  h += Math.sin(th * 23 + seed * 7.3) * 0.06;
  const peak = 1 - Math.abs(Math.sin(th * 4 + seed * 1.7));
  const peak2 = 1 - Math.abs(Math.sin(th * 7 - seed * 4.1));
  return 0.42 + h * 0.36 + peak * peak * 0.24 + peak2 * peak2 * 0.12;
}

function treelineCanopy(th) {
  const base = 0.26
    + Math.sin(th * 4 + 0.9) * 0.09
    + Math.sin(th * 11 - 1.4) * 0.055
    + Math.sin(th * 27 + 2.2) * 0.028;
  const conifers = Math.pow(Math.abs(Math.sin(th * 53 + Math.sin(th * 13) * 0.6)), 1.6) * 0.065
    + Math.pow(Math.abs(Math.sin(th * 89 - 0.5)), 2.0) * 0.035;
  return { base, canopy: base + conifers };
}

function ruinMask(th, y, base) {
  const a = fract(th / TAU + 0.125);
  const cell = Math.floor(a * 4);
  const local = fract(a * 4) - 0.5;
  const w = Math.abs(local);
  if (cell === 0 || cell === 2) {
    // 廃給水塔シルエット
    if (w <= 0.011 && y >= base + 0.14 && y <= base + 0.23) return 1;
    const roofW = Math.max(0, 0.014 * (1 - (y - (base + 0.23)) / 0.05));
    if (w <= roofW && y >= base + 0.23 && y <= base + 0.28) return 1;
    if (Math.abs(w - 0.006) <= 0.0022 && y <= base + 0.15) return 1;
    return 0;
  }
  // 送電鉄塔シルエット
  if (w <= 0.0028 && y <= base + 0.26) return 1;
  if (w <= 0.014 && Math.abs(y - (base + 0.22)) <= 0.004) return 1;
  if (w <= 0.010 && Math.abs(y - (base + 0.17)) <= 0.0035) return 1;
  return 0;
}

/**
 * 1層分の 360° パララックス遠景テクスチャ（512×64 RGBA）を CPU で事前ベイクする。
 * R/G/B = 水彩昼色ベース＋斜面陰影＋谷霧グラデーション、A = シルエットマスク。
 */
function bakeLayerTexture(T, layerIndex) {
  const data = new Uint8Array(TEX_W * TEX_H * 4);
  const eps = 0.018;
  const baseCol = layerIndex === 0 ? [0.56, 0.61, 0.77]
    : layerIndex === 1 ? [0.33, 0.43, 0.56]
      : [0.21, 0.32, 0.39];
  const sunCol = layerIndex === 0 ? [0.76, 0.78, 0.87]
    : layerIndex === 1 ? [0.50, 0.59, 0.64]
      : [0.38, 0.49, 0.42];
  const mistStrength = layerIndex === 0 ? 0.56 : layerIndex === 1 ? 0.34 : 0.20;
  const mistBase = [0.87, 0.84, 0.80];

  for (let ix = 0; ix < TEX_W; ix++) {
    const th = (ix / TEX_W) * TAU;
    let profile = 0;
    let dProfile = 0;
    let treeBase = 0.26;
    if (layerIndex === 0) {
      profile = ridgeSum(th, 1.3) * 0.84;
      dProfile = (ridgeSum(th + eps, 1.3) - ridgeSum(th - eps, 1.3)) * 0.84;
    } else if (layerIndex === 1) {
      profile = ridgeSum(th, 4.7) * 0.58 + Math.pow(Math.abs(Math.sin(th * 37)), 1.8) * 0.03;
      dProfile = (ridgeSum(th + eps, 4.7) - ridgeSum(th - eps, 4.7)) * 0.58;
    } else {
      const tc = treelineCanopy(th);
      treeBase = tc.base;
      profile = tc.canopy;
    }
    const slopeNorm = Math.max(-1, Math.min(1, dProfile * 14));
    const sunSide = clamp01(slopeNorm * 0.45 + 0.5);

    for (let iy = 0; iy < TEX_H; iy++) {
      const y = (iy + 0.5) / TEX_H;
      let mask = 1 - smoothstep(profile - 0.014, profile + 0.012, y);
      if (layerIndex === 2 && mask < 1 && ruinMask(th, y, treeBase) > 0.5) {
        mask = 1;
      }
      const bottomFade = smoothstep(0.0, 0.06, y);
      const alpha = mask * bottomFade;
      const idx = (iy * TEX_W + ix) * 4;
      if (alpha <= 0.002) {
        data[idx] = data[idx + 1] = data[idx + 2] = data[idx + 3] = 0;
        continue;
      }
      const ridgeRim = smoothstep(profile - 0.07, profile, y);
      const wash = 0.94 + 0.11 * (Math.sin(th * 11 + y * 9 + layerIndex * 2.1) * 0.5 + 0.5);
      const valleyMist = smoothstep(profile * 0.85, 0.04, y);
      const mistK = clamp01(valleyMist * (mistStrength + 0.24) + (1 - layerIndex * 0.35) * 0.14);

      for (let c = 0; c < 3; c++) {
        let v = baseCol[c] + (sunCol[c] - baseCol[c]) * (sunSide * 0.65);
        v = v + (0.94 - v) * ridgeRim * 0.18;
        v *= wash;
        v = v + (mistBase[c] - v) * mistK;
        data[idx + c] = Math.max(0, Math.min(255, Math.round(v * 255)));
      }
      data[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    }
  }

  const tex = new T.DataTexture(data, TEX_W, TEX_H, T.RGBAFormat);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.ClampToEdgeWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying float vParallaxShift;
  uniform float uParallax;
  uniform vec2 uPlayerXZ;
  void main() {
    vUv = uv;
    // 視差スクロールは頂点シェーダーで計算（48頂点だけなので負荷ゼロ）
    vec2 dirXZ = normalize(position.xz);
    vec2 tangent = vec2(-dirXZ.y, dirXZ.x);
    vParallaxShift = dot(uPlayerXZ, tangent) * uParallax * 0.15915494;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  varying float vParallaxShift;
  uniform sampler2D uMap;
  uniform float uNight;
  uniform float uSunset;
  uniform float uLayer;
  void main() {
    vec4 tex = texture2D(uMap, vec2(vUv.x - vParallaxShift, vUv.y));
    vec3 col = tex.rgb;
    // 夕方（茜色）と夜（深い月夜藍）へ軽量ミックス（sin/pow/atan/discard ゼロ）
    vec3 sunsetTint = vec3(0.76, 0.48, 0.42);
    vec3 nightCol = mix(vec3(0.03, 0.05, 0.10), vec3(0.06, 0.09, 0.16), (2.0 - uLayer) * 0.4);
    col = mix(col, col * vec3(1.05, 0.78, 0.68) + sunsetTint * 0.16, uSunset * (0.45 - uLayer * 0.08));
    col = mix(col, nightCol, uNight * 0.92);
    gl_FragColor = vec4(col, tex.a);
  }
`;

/**
 * 3重パララックス水彩遠景を生成して parent に追加する。
 * @param {object} T Three.js モジュール
 * @param {object} parent 追加先 Group / Scene
 * @param {object} [worldV2Uniforms] 共有 world_v2 ユニフォーム
 */
export function createWorldV2HorizonParallax(T, parent, worldV2Uniforms = null) {
  if (!T || !parent) return null;
  const group = new T.Group();
  group.name = 'WorldV2 Horizon Parallax';
  const meshes = [];
  const disposables = [];
  const shared = {
    uPlayerXZ: { value: new T.Vector2(0, 0) },
    uNight: { value: 0 },
    uSunset: { value: 0 },
  };

  for (const spec of HORIZON_PARALLAX_LAYERS) {
    const geo = new T.CylinderGeometry(spec.radius, spec.radius, spec.height, 48, 1, true);
    const tex = bakeLayerTexture(T, spec.layerIndex);
    const mat = new T.ShaderMaterial({
      uniforms: {
        uMap: { value: tex },
        uLayer: { value: spec.layerIndex },
        uParallax: { value: spec.parallax },
        uPlayerXZ: shared.uPlayerXZ,
        uNight: shared.uNight,
        uSunset: shared.uSunset,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.name = spec.name;
    mesh.position.y = spec.baseY + spec.height * 0.5;
    mesh.renderOrder = spec.renderOrder;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.push({ mesh, spec });
    disposables.push(geo, tex, mat);
  }
  parent.add(group);

  let disposed = false;
  return {
    group,
    meshes,
    layers: HORIZON_PARALLAX_LAYERS,
    update(dt = 0, clock = null, playerPos = null, camera = null) {
      if (disposed) return;
      const px = playerPos?.x ?? camera?.position?.x ?? 0;
      const pz = playerPos?.z ?? camera?.position?.z ?? 0;
      const cx = camera?.position?.x ?? px;
      const cz = camera?.position?.z ?? pz;
      const cy = camera?.position?.y ?? playerPos?.y ?? 0;
      group.position.set(cx, cy * 0.35, cz);
      shared.uPlayerXZ.value.set(px, pz);

      const night = Math.max(0, Math.min(1, clock?.night ?? 0));
      shared.uNight.value = night;
      const hour = clock?.hour ?? 8.37;
      const dusk = Math.max(0, 1 - Math.abs(hour - 17.5) / 1.4);
      const dawn = Math.max(0, 1 - Math.abs(hour - 6.3) / 1.2) * 0.7;
      shared.uSunset.value = Math.max(dusk, dawn) * (1 - night * 0.7);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const d of disposables) d.dispose?.();
    },
  };
}
