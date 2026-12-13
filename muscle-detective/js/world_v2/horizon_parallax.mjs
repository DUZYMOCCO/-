import { DUSK_SUN_GLSL } from './sky_art.mjs?v=32';
/**
 * muscle-detective/js/world_v2/horizon_parallax.mjs
 *
 * パンプアップ・シティ 360° 3重パララックス都市遠景
 * （最遠：山並み＆高層ビル群／中遠：ダウンタウン＆給水塔／近遠：商店街屋根＆街路樹）。
 *
 * iPhone Safari WebGL 厳守設計:
 *  - 起動時に 512×64 RGBA DataTexture × 3（計 384KB）へ CPU 事前ベイク。
 *  - フラグメントシェーダーから sin/pow/atan/discard を完全排除（数行の mediump 参照のみ）。
 *  - わずか 3 ドローコール（48分割オープンシリンダー × 3、depthWrite: false）。
 */

export const HORIZON_PARALLAX_LAYERS = Object.freeze([
  {
    id: 'far_skyline',
    name: 'PumpUpCity Horizon Far Skyline',
    radius: 148,
    height: 82,
    baseY: -16,
    renderOrder: -900,
    parallax: 0.0014,
    layerIndex: 0,
  },
  {
    id: 'mid_downtown',
    name: 'PumpUpCity Horizon Mid Downtown',
    radius: 142,
    height: 58,
    baseY: -14,
    renderOrder: -899,
    parallax: 0.0036,
    layerIndex: 1,
  },
  {
    id: 'near_rooftops',
    name: 'PumpUpCity Horizon Near Rooftops',
    radius: 136,
    height: 38,
    baseY: -12,
    renderOrder: -898,
    parallax: 0.0072,
    layerIndex: 2,
  },
]);

export const HORIZON_TEX_W = 512;
export const HORIZON_TEX_H = 64;
const TAU = Math.PI * 2;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const fract = (v) => v - Math.floor(v);

function hash1(n) {
  return fract(Math.sin(n * 127.1 + 311.7) * 43758.5453123);
}

// 最遠層：緩やかな山並み＋中心街の高層タワー群（コブラ会ビル風の尖塔を含む）
function farSkylineProfile(th) {
  const hills = 0.28
    + Math.sin(th * 2 + 0.5) * 0.08
    + Math.sin(th * 5 - 1.1) * 0.05
    + Math.sin(th * 9 + 2.3) * 0.025;
  const slot = Math.floor((th / TAU) * 44);
  const local = fract((th / TAU) * 44);
  const hRand = hash1(slot * 1.37 + 7.1);
  // 2方向にダウンタウン高層クラスタを配置
  const cluster = Math.max(
    Math.exp(-Math.pow(Math.sin((th - 0.8) * 0.5), 2) * 7.5),
    Math.exp(-Math.pow(Math.sin((th - 3.9) * 0.5), 2) * 9.0),
  );
  let tower = 0;
  if (local > 0.14 && local < 0.86 && hRand > 0.34) {
    tower = (0.18 + hRand * 0.42) * (0.28 + cluster * 0.92);
    // ランドマーク尖塔（コブラ会ビル）
    if (slot === 6 && Math.abs(local - 0.5) < 0.09) {
      tower += 0.18;
    }
  }
  return Math.min(0.92, Math.max(hills, 0.22 + tower));
}

// 中遠層：現代アメリカ風の中層レンガビル群＋給水塔
function midDowntownProfile(th) {
  const slot = Math.floor((th / TAU) * 56);
  const local = fract((th / TAU) * 56);
  const hRand = hash1(slot * 2.91 + 19.3);
  const base = 0.22 + Math.sin(th * 3 - 0.4) * 0.04;
  let bldg = base;
  if (local > 0.08 && local < 0.92) {
    bldg = 0.24 + hRand * 0.28;
    // 屋上の給水塔やペントハウス
    if (hRand > 0.72 && local > 0.35 && local < 0.62) {
      bldg += 0.07;
    }
  }
  return Math.min(0.76, bldg);
}

// 近遠層：商店街の低層屋根・街路樹・電柱シルエット
function nearRooftopsProfile(th) {
  const slot = Math.floor((th / TAU) * 72);
  const local = fract((th / TAU) * 72);
  const hRand = hash1(slot * 4.13 + 31.7);
  const trees = 0.20
    + Math.sin(th * 19 + 0.7) * 0.035
    + Math.abs(Math.sin(th * 43)) * 0.03;
  let roof = trees;
  if (local > 0.12 && local < 0.88 && hRand > 0.30) {
    roof = Math.max(roof, 0.22 + hRand * 0.16);
  }
  // 電柱の細いシルエット
  if (slot % 7 === 0 && Math.abs(local - 0.5) < 0.045) {
    roof = Math.max(roof, 0.44);
  }
  return Math.min(0.62, roof);
}

/**
 * 1層分の 360° パララックス都市遠景テクスチャ（512×64 RGBA）を CPU で事前ベイクする。
 */
export function bakeCityLayerPixels(layerIndex) {
  const data = new Uint8Array(HORIZON_TEX_W * HORIZON_TEX_H * 4);
  const baseCol = layerIndex === 0 ? [0.49, 0.54, 0.72]
    : layerIndex === 1 ? [0.32, 0.39, 0.55]
      : [0.22, 0.29, 0.40];
  const sunCol = layerIndex === 0 ? [0.78, 0.72, 0.78]
    : layerIndex === 1 ? [0.58, 0.55, 0.62]
      : [0.42, 0.45, 0.48];
  const mistStrength = layerIndex === 0 ? 0.52 : layerIndex === 1 ? 0.32 : 0.18;
  const mistBase = [0.90, 0.82, 0.76];

  for (let ix = 0; ix < HORIZON_TEX_W; ix++) {
    const th = (ix / HORIZON_TEX_W) * TAU;
    const profile = layerIndex === 0
      ? farSkylineProfile(th)
      : layerIndex === 1
        ? midDowntownProfile(th)
        : nearRooftopsProfile(th);
    const sunSide = clamp01(Math.cos(th + 0.9) * 0.45 + 0.5);

    for (let iy = 0; iy < HORIZON_TEX_H; iy++) {
      const y = (iy + 0.5) / HORIZON_TEX_H;
      const mask = 1 - smoothstep(profile - 0.012, profile + 0.010, y);
      const bottomFade = smoothstep(0.0, 0.06, y);
      const alpha = mask * bottomFade;
      const idx = (iy * HORIZON_TEX_W + ix) * 4;
      if (alpha <= 0.002) {
        data[idx] = data[idx + 1] = data[idx + 2] = data[idx + 3] = 0;
        continue;
      }
      const rim = smoothstep(profile - 0.055, profile, y);
      const wash = 0.95 + 0.09 * (Math.sin(th * 13 + y * 8 + layerIndex * 1.9) * 0.5 + 0.5);
      const valleyMist = smoothstep(profile * 0.82, 0.05, y);
      const mistK = clamp01(valleyMist * (mistStrength + 0.22) + (1 - layerIndex * 0.34) * 0.12);

      // ビル窓のほのかな夕陽反射ドット（中遠・近遠層のみ）
      let winGlow = 0;
      if (layerIndex >= 1 && y > 0.14 && y < profile - 0.04) {
        const wx = ix % 6;
        const wy = iy % 5;
        if (wx === 2 && wy === 2 && hash1(ix * 3.1 + iy * 7.7) > 0.62) {
          winGlow = 0.18;
        }
      }

      for (let c = 0; c < 3; c++) {
        let v = baseCol[c] + (sunCol[c] - baseCol[c]) * (sunSide * 0.65);
        v = v + (0.95 - v) * rim * 0.20;
        v *= wash;
        v = v + (mistBase[c] - v) * mistK;
        if (winGlow > 0) {
          v += winGlow * (c === 0 ? 1.0 : c === 1 ? 0.82 : 0.50);
        }
        data[idx + c] = Math.max(0, Math.min(255, Math.round(v * 255)));
      }
      data[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    }
  }
  return data;
}

function bakeLayerTexture(T, layerIndex) {
  const data = bakeCityLayerPixels(layerIndex);
  const tex = new T.DataTexture(data, HORIZON_TEX_W, HORIZON_TEX_H, T.RGBAFormat);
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
  varying vec2 vHorizonDir;
  uniform float uParallax;
  uniform vec2 uPlayerXZ;
  void main() {
    vUv = uv;
    vec2 dirXZ = normalize(position.xz);
    vHorizonDir=dirXZ;
    vec2 tangent = vec2(-dirXZ.y, dirXZ.x);
    vParallaxShift = dot(uPlayerXZ, tangent) * uParallax * 0.15915494;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  varying float vParallaxShift;
  varying vec2 vHorizonDir;
  uniform sampler2D uMap;
  uniform float uNight;
  uniform float uSunset;
  uniform float uLayer,uDuskArt;
  ${DUSK_SUN_GLSL}
  void main() {
    vec4 tex = texture2D(uMap, vec2(vUv.x - vParallaxShift, vUv.y));
    vec3 col = tex.rgb;
    vec3 sunsetTint = vec3(0.84, 0.50, 0.38);
    vec3 nightCol = mix(vec3(0.03, 0.05, 0.11), vec3(0.07, 0.10, 0.18), (2.0 - uLayer) * 0.4);
    col = mix(col, col * vec3(1.08, 0.78, 0.66) + sunsetTint * 0.18, uSunset * (0.48 - uLayer * 0.08));
    // The far layers look through more warm air than the near silhouette.
    if(uDuskArt>.01){
      float hz=mdDuskForward(normalize(vec3(vHorizonDir.x,.12+vUv.y*.23,vHorizonDir.y)));
      float lobe=smoothstep(.52,.995,hz);
      float depth=(2.0-uLayer)*.12;
      float rise=smoothstep(.08,.56,vUv.y);
      vec3 coolDry=col*vec3(.72,.74,.83);
      float variation=sin(vUv.x*351.86+.36)*.032+sin(vUv.x*697.43-.45)*.017;
      vec3 warmDry=col*vec3(.77,.60,.49)+vec3(.105,.043,.014)+variation;
      vec3 warmMist=mix(vec3(.75,.58,.50),vec3(.96,.75,.55),lobe);
      vec3 through=mix(mix(coolDry,warmDry,lobe),warmMist,lobe*(.11+depth+rise*.093));
      col=mix(col,through,uDuskArt);
    }
    col = mix(col, nightCol, uNight * 0.90);
    gl_FragColor = vec4(col, tex.a);
  }
`;

export function createWorldV2HorizonParallax(T, parent) {
  if (!T || !parent) return null;
  const group = new T.Group();
  group.name = 'PumpUpCity Horizon Parallax';
  const meshes = [];
  const disposables = [];
  const shared = {
    uPlayerXZ: { value: new T.Vector2(0, 0) },
    uNight: { value: 0 },
    uSunset: { value: 0.75 },
    uDuskArt: {value:0},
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
        uDuskArt:shared.uDuskArt,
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
    drawCalls: HORIZON_PARALLAX_LAYERS.length,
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
      const hour = clock?.hour ?? 17.0;
      const dusk = Math.max(0, 1 - Math.abs(hour - 17.5) / 1.6);
      const dawn = Math.max(0, 1 - Math.abs(hour - 6.3) / 1.2) * 0.7;
      shared.uSunset.value = Math.max(dusk, dawn) * (1 - night * 0.7);
      shared.uDuskArt.value=Math.max(0,Math.min(1,clock?.duskArt??0));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const d of disposables) d.dispose?.();
    },
  };
}
