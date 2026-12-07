// 原生林のハイブリッドLOD描画＆4層ライティング（Three.js）。
// - 近景3D（0〜68m）↔ 遠景インポスタークロスカード（56〜620m）を InstancedMesh で切替
// - 葉の逆光透過（Subsurface Translucency）＋ 微風揺れ（COLOR_0.b）＋ 樹冠AO（COLOR_0.r）
// - 幹・倒木の根元苔ブレンド（COLOR_0.g）
// - 木間から斜めに差し込むボリューメトリック風ゴッドレイ光の筋（1 InstancedMesh）
// - 舞う木漏れ日粒子 ForestMotes（1 THREE.Points・カスタムシェーダ：黄金〜エメラルドの胞子が漂う）
// - 林床（シダ・濃緑低木・苔倒木）の 95m 空間カリング

import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { applyHeightFog } from './render_profile.mjs?v=124';

export const FOREST_TREES_GLB = '../assets/models/forest_trees.glb?v=1';

const NEAR_DIST = 68;
const FAR_MIN_DIST = 56;
const UNDERSTORY_DIST = 96;
const LOD_REBUILD_STEP = 6.0;

function patchFoliageMaterial(mat, uniforms, T) {
  mat.side = T.DoubleSide;
  mat.transparent = false;
  mat.alphaTest = 0.38;
  mat.vertexColors = false; // COLOR_0 はカスタムシェーダーで AO / 苔 / 風揺れとして読む
  mat.needsUpdate = true;
  applyHeightFog(mat);

  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uForestTime = uniforms.uTime;
    shader.uniforms.uForestSunDir = uniforms.uSunDir;
    shader.uniforms.uForestSunColor = uniforms.uSunColor;
    shader.uniforms.uForestNight = uniforms.uNight;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uForestTime;
        varying vec3 vForestColorAttr;
        varying vec3 vForestWorldPos;
        varying vec3 vForestNormal;
        #if !defined(USE_COLOR) && !defined(USE_COLOR_ALPHA)
          attribute vec3 color;
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vForestColorAttr = color.rgb;
        vec4 _fw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _fw = instanceMatrix * _fw;
        #endif
        _fw = modelMatrix * _fw;
        float _sway = color.b;
        float _ph = _fw.x * 0.27 + _fw.z * 0.31 + uForestTime * 1.45;
        float _gust = sin(_ph) * 0.65 + sin(_ph * 2.13 + 1.4) * 0.35;
        transformed.x += _gust * 0.14 * _sway;
        transformed.z += cos(_ph * 0.85) * 0.10 * _sway;
        transformed.y += sin(_ph * 1.3) * 0.04 * _sway;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 _fw2 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _fw2 = instanceMatrix * _fw2;
        #endif
        vForestWorldPos = (modelMatrix * _fw2).xyz;
        vForestNormal = normalize(mat3(modelMatrix) * transformedNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uForestSunDir;
        uniform vec3 uForestSunColor;
        uniform float uForestNight;
        varying vec3 vForestColorAttr;
        varying vec3 vForestWorldPos;
        varying vec3 vForestNormal;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `// 樹冠内側AO（R）＋ 太陽の逆光透過（Subsurface Translucency：広角＋芯の2ローブ＋縁の透過光）
        float _ao = mix(0.62, 1.06, clamp(vForestColorAttr.r, 0.0, 1.0));
        gl_FragColor.rgb *= _ao;
        vec3 _viewDir = normalize(cameraPosition - vForestWorldPos);
        vec3 _sunDir = normalize(uForestSunDir);
        float _backDot = clamp(dot(-_viewDir, _sunDir), 0.0, 1.0);
        float _backLight = pow(_backDot, 1.7) * 0.42 + pow(_backDot, 5.0) * 0.58;
        float _rim = pow(1.0 - abs(dot(normalize(vForestNormal), _viewDir)), 2.4);
        float _sunElev = smoothstep(0.02, 0.32, _sunDir.y) * (1.0 - uForestNight * 0.92);
        float _sssAmt = clamp((_backLight * 0.85 + _rim * 0.30 + 0.14) * _sunElev * (0.42 + 0.58 * vForestColorAttr.r), 0.0, 1.15);
        // 透過色：昼はエメラルド、朝夕は太陽色に寄って黄金〜琥珀へ（白飛び防止に輝度でソフトキャップ）
        vec3 _warmK = vec3(clamp(1.0 - uForestSunColor.b * 1.25, 0.0, 1.0));
        vec3 _transTint = mix(vec3(0.34, 0.64, 0.15), vec3(0.78, 0.60, 0.22), _warmK.x) * uForestSunColor;
        float _lum = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        float _softCap = clamp(1.15 - _lum, 0.42, 1.0);
        gl_FragColor.rgb += gl_FragColor.rgb * _transTint * _sssAmt * 1.45 * _softCap;
        // Concept Art ①準拠：葉群の影側を泥茶や真っ青にせず「深い青緑〜スレート藍」、
        // 日向側の縁を「温かな黄緑〜黄金」へ寄せる。
        float _fDay = 1.0 - clamp(uForestNight, 0.0, 1.0) * 0.88;
        float _fNdl = dot(normalize(vForestNormal), _sunDir);
        float _fShad = clamp((1.0 - smoothstep(0.08, 0.36, _lum)) * 0.45 + (1.0 - smoothstep(-0.20, 0.25, _fNdl)) * 0.45, 0.0, 1.0);
        vec3 _fTealIndigo = vec3(0.11, 0.24, 0.34);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, max(gl_FragColor.rgb * 0.82, _fTealIndigo) + _fTealIndigo * 0.14, _fShad * 0.46 * _fDay);
        float _fSunEdge = smoothstep(0.18, 0.82, _fNdl) * (0.45 + 0.55 * vForestColorAttr.r);
        gl_FragColor.rgb += vec3(0.32, 0.38, 0.08) * _fSunEdge * 0.42 * _fDay;
        // 陰部にもわずかな緑の反照を持たせ、暗部のディテールを潰さない
        gl_FragColor.rgb += vec3(0.010, 0.024, 0.007) * (1.0 - _sunElev) * (0.5 + 0.5 * vForestColorAttr.r);
        #include <dithering_fragment>`,
      );
  };
}

function patchBarkMaterial(mat) {
  mat.vertexColors = false;
  mat.needsUpdate = true;
  applyHeightFog(mat);

  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBarkColorAttr;
        #if !defined(USE_COLOR) && !defined(USE_COLOR_ALPHA)
          attribute vec3 color;
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBarkColorAttr = color.rgb;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBarkColorAttr;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _moss = smoothstep(0.20, 0.88, vBarkColorAttr.g);
        float _ao = mix(0.68, 1.04, clamp(vBarkColorAttr.r, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.21, 0.055), _moss * 0.58) * _ao;`,
      );
  };
}

function patchImpostorMaterial(mat, T) {
  mat.side = T.DoubleSide;
  mat.transparent = false;
  mat.alphaTest = 0.34;
  mat.vertexColors = false;
  mat.needsUpdate = true;
  applyHeightFog(mat);
}

// 木間から斜めに差し込むボリューメトリック風ゴッドレイ（2枚交差ソフト光柱）
function buildGodRayGeometry(T) {
  const pos = [], nor = [], uv = [], idx = [];
  const planes = [0, Math.PI * 0.5];
  for (let p = 0; p < planes.length; p++) {
    const a = planes[p];
    const ca = Math.cos(a), sa = Math.sin(a);
    const nx = -sa, nz = ca;
    const base = pos.length / 3;
    // 下端(y=0)は広く、上端(y=1)はやや絞る台形光柱
    const wBot = 0.58, wTop = 0.36;
    pos.push(
      -ca * wBot, 0, -sa * wBot,
       ca * wBot, 0,  sa * wBot,
       ca * wTop, 1,  sa * wTop,
      -ca * wTop, 1, -sa * wTop,
    );
    for (let k = 0; k < 4; k++) nor.push(nx, 0, nz);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function buildGodRayMesh(T, godRays, uniforms) {
  if (!godRays?.length) return null;
  const geo = buildGodRayGeometry(T);
  const phases = new Float32Array(godRays.length);
  const strengths = new Float32Array(godRays.length);
  for (let i = 0; i < godRays.length; i++) {
    phases[i] = godRays[i].phase ?? 0;
    strengths[i] = godRays[i].strength ?? 1;
  }
  geo.setAttribute('aPhase', new T.InstancedBufferAttribute(phases, 1));
  geo.setAttribute('aStrength', new T.InstancedBufferAttribute(strengths, 1));

  const mat = new T.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uRayColor: uniforms.uRayColor,
      uRayOpacity: uniforms.uRayOpacity,
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aStrength;
      varying vec2 vUv;
      varying float vPhase;
      varying float vStrength;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vStrength = aStrength;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        mat3 nMat = mat3(modelMatrix) * mat3(instanceMatrix);
        vWorldNormal = normalize(nMat * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uRayColor;
      uniform float uRayOpacity;
      varying vec2 vUv;
      varying float vPhase;
      varying float vStrength;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        // 横端と上下を柔らかくフェード（板の輪郭を完全消去）、上部まで光の帯を伸ばす
        float across = pow(sin(vUv.x * 3.14159265), 2.2);
        float vertical = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        // 葉の揺れによる光の筋の細やかな縞ゆらぎ（粗＋細の2層、ゆるやかな呼吸）
        float streaks = 0.66 + 0.24 * sin(vUv.x * 14.0 + vPhase + uTime * 0.75)
                             * cos(vUv.y * 4.0 - uTime * 0.35 + vPhase)
                             + 0.14 * sin(vUv.x * 31.0 - vPhase * 1.7 + uTime * 1.15)
                             * cos(vUv.y * 7.0 + uTime * 0.5 + vPhase);
        float breathe = 0.84 + 0.16 * sin(uTime * 0.21 + vPhase * 3.3);
        // 視線が板に対して浅すぎる時はフェードアウト
        vec3 vDir = normalize(cameraPosition - vWorldPos);
        float edgeFade = smoothstep(0.08, 0.45, abs(dot(normalize(vWorldNormal), vDir)));
        // カメラ近接と超遠景を自然にフェード（奥の光の帯まで連続して見せる）
        float camDist = length(cameraPosition - vWorldPos);
        float distFade = smoothstep(3.5, 12.0, camDist) * (1.0 - smoothstep(115.0, 210.0, camDist));
        // 2枚交差の加算で白飛びしないよう最終アルファに上限キャップ
        float alpha = min(across * vertical * streaks * breathe * edgeFade * distFade * vStrength * uRayOpacity * 1.35, 0.40);
        if (alpha < 0.003) discard;
        // 色温度：根元は太陽色、上へいくほどわずかに暖かく（朝夕の琥珀〜昼の黄金）
        vec3 col = mix(uRayColor, uRayColor * vec3(1.05, 0.96, 0.80), vUv.y * 0.6);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  });

  const mesh = new T.InstancedMesh(geo, mat, godRays.length);
  mesh.name = 'Boundary Forest sunbeams';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, geo, mat };
}

// 舞う木漏れ日粒子 ForestMotes（1 THREE.Points ドローコールのみ・カスタム ShaderMaterial）
// ゴッドレイのアンカー周辺に黄金〜エメラルドの光の胞子を約212粒散らし、シェーダ内で
// ゆっくり漂い・静かに沈降して循環させる。CPU 更新は一切なし。夜間は uMoteOpacity で静かに減衰。
function buildForestMotes(T, anchors, uniforms) {
  if (!anchors?.length) return null;
  let s = 0x51ab3f9d;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const TARGET = 212;
  const exact = TARGET / anchors.length;
  const base = Math.floor(exact);
  const counts = anchors.map(() => Math.max(1, base + (rnd() < exact - base ? 1 : 0)));
  const total = counts.reduce((a, b) => a + b, 0);
  const positions = new Float32Array(total * 3);
  const offsets = new Float32Array(total * 3);
  const seeds = new Float32Array(total * 4);
  let ptr = 0;
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    for (let k = 0; k < counts[i]; k++) {
      positions[ptr * 3] = a.x;
      positions[ptr * 3 + 1] = a.y ?? 0;
      positions[ptr * 3 + 2] = a.z;
      offsets[ptr * 3] = (rnd() - 0.5) * 17.0;
      offsets[ptr * 3 + 1] = rnd() * 7.0;
      offsets[ptr * 3 + 2] = (rnd() - 0.5) * 17.0;
      seeds[ptr * 4] = rnd();
      seeds[ptr * 4 + 1] = rnd();
      seeds[ptr * 4 + 2] = rnd();
      seeds[ptr * 4 + 3] = rnd();
      ptr++;
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setAttribute('aOffset', new T.BufferAttribute(offsets, 3));
  geo.setAttribute('aSeed', new T.BufferAttribute(seeds, 4));

  const mat = new T.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uMoteColor: uniforms.uMoteColor,
      uMoteOpacity: uniforms.uMoteOpacity,
      uMoteScale: uniforms.uMoteScale,
    },
    vertexShader: `
      attribute vec3 aOffset;
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uMoteScale;
      varying float vFade;
      varying float vTint;
      varying float vTwinkle;
      void main() {
        float ph = aSeed.x * 6.28318;
        float sp = 0.55 + aSeed.y * 0.75;
        vec3 p = position + aOffset;
        // ふわりと漂う：速い小さな揺れ＋遅い大きなドリフトの重ね合わせ
        p.x += sin(uTime * 0.21 * sp + ph) * 1.25 + sin(uTime * 0.073 * sp + ph * 2.1) * 1.9;
        p.z += cos(uTime * 0.18 * sp + ph * 1.31) * 1.25 + cos(uTime * 0.061 * sp + ph) * 1.7;
        // 静かに沈降して下層で循環（落ち葉・胞子の舞い降り）
        float cyc = fract(aOffset.y / 7.0 - uTime * (0.012 + aSeed.y * 0.010));
        p.y = position.y + 0.25 + cyc * 6.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(-mv.z, 0.001);
        vFade = (1.0 - smoothstep(26.0, 58.0, dist)) * smoothstep(1.6, 5.0, dist);
        vTint = aSeed.w;
        vTwinkle = 0.55 + 0.45 * sin(uTime * (0.5 + aSeed.y * 1.1) + ph * 7.0);
        gl_PointSize = clamp(uMoteScale * (0.05 + aSeed.z * 0.09) / dist, 1.0, 36.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uMoteColor;
      uniform float uMoteOpacity;
      varying float vFade;
      varying float vTint;
      varying float vTwinkle;
      void main() {
        float fade = vFade * uMoteOpacity * vTwinkle;
        if (fade < 0.004) discard;
        vec2 pc = gl_PointCoord - 0.5;
        float d2 = dot(pc, pc) * 4.0;
        // ソフトな丸ボケ＋芯の明るい粒
        float halo = exp(-d2 * 3.2);
        float core = exp(-d2 * 9.0);
        vec3 emerald = vec3(0.36, 0.95, 0.52);
        vec3 col = mix(uMoteColor, emerald, clamp(vTint, 0.0, 1.0) * 0.5);
        float alpha = (halo * 0.55 + core * 0.75) * fade;
        gl_FragColor = vec4(col * (0.75 + core * 0.9), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: T.AdditiveBlending,
  });

  const points = new T.Points(geo, mat);
  points.name = 'Boundary Forest motes (ForestMotes)';
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, geo, mat, count: total };
}

/**
 * 原生林のハイブリッドLOD＋4層ライティング描画インスタンスを生成する。
 * @param {object} T Three.js 名前空間
 * @param {object} parent 追加先 THREE.Group / Scene
 * @param {object} layout planForestLayout() の戻り値
 */
export function createForestVisuals(T, parent, layout) {
  const root = new T.Group();
  root.name = 'Boundary Forest visuals';
  if (parent) parent.add(root);

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new T.Vector3(0.45, 0.65, 0.60).normalize() },
    uSunColor: { value: new T.Color(0xfff0cc) },
    uNight: { value: 0 },
    uRayColor: { value: new T.Color(0xffe6a8) },
    uRayOpacity: { value: 0.18 },
    uMoteColor: { value: new T.Color(0xffeeb8) },
    uMoteOpacity: { value: 0.8 },
    uMoteScale: { value: 340 },
  };

  const trees = layout?.trees ?? [];
  const ferns = layout?.ferns ?? [];
  const shrubs = layout?.shrubs ?? [];
  const logs = layout?.logs ?? [];
  const godRays = layout?.godRays ?? [];

  // 樹種別にインデックスを事前分類
  const byKind = { cedar: [], broadleaf: [], birch: [], dead: [] };
  for (let i = 0; i < trees.length; i++) {
    const k = trees[i].kind;
    if (byKind[k]) byKind[k].push(trees[i]);
  }

  const godRayObj = buildGodRayMesh(T, godRays, uniforms);
  if (godRayObj) root.add(godRayObj.mesh);

  // 舞う木漏れ日粒子：moteAnchors（無ければゴッドレイ位置から流用）に光の胞子を散らす
  const moteAnchors = layout?.moteAnchors ?? (godRays.length ? godRays : null);
  const moteObj = buildForestMotes(T, moteAnchors, uniforms);
  if (moteObj) root.add(moteObj.points);

  let alive = true;
  let loaded = false;
  let lastLodX = NaN, lastLodZ = NaN;
  let lastSunKey = '';
  const meshes = [];
  const disposables = [];
  const tmpObj = new T.Object3D();
  const upVec = new T.Vector3(0, 1, 0);
  const rayDir = new T.Vector3();
  const rayQuat = new T.Quaternion();

  // 各樹種の InstancedMesh 参照
  const nearBuckets = {}; // kind -> { trunk, leaves }
  const farBuckets = {};  // kind -> lodMesh
  let fernMesh = null, shrubMesh = null, logMesh = null;

  function updateGodRayMatrices(sunDirArr) {
    if (!godRayObj || !godRays.length) return;
    const sx = sunDirArr?.[0] ?? 0.45;
    const sy = Math.max(0.22, sunDirArr?.[1] ?? 0.65);
    const sz = sunDirArr?.[2] ?? 0.60;
    const key = `${Math.round(sx * 40)},${Math.round(sy * 40)},${Math.round(sz * 40)}`;
    if (key === lastSunKey) return;
    lastSunKey = key;

    // 光柱の上向き軸を太陽方向へ傾ける
    rayDir.set(sx, sy, sz).normalize();
    rayQuat.setFromUnitVectors(upVec, rayDir);
    for (let i = 0; i < godRays.length; i++) {
      const g = godRays[i];
      tmpObj.position.set(g.x, g.y - 0.3, g.z);
      tmpObj.quaternion.copy(rayQuat);
      tmpObj.scale.set(g.width, g.height, g.width);
      tmpObj.updateMatrix();
      godRayObj.mesh.setMatrixAt(i, tmpObj.matrix);
    }
    godRayObj.mesh.instanceMatrix.needsUpdate = true;
  }

  function rebuildLod(px, pz) {
    if (!loaded) return;
    lastLodX = px;
    lastLodZ = pz;
    const near2 = NEAR_DIST * NEAR_DIST;
    const farMin2 = FAR_MIN_DIST * FAR_MIN_DIST;
    const under2 = UNDERSTORY_DIST * UNDERSTORY_DIST;

    for (const kind of Object.keys(byKind)) {
      const list = byKind[kind];
      const nb = nearBuckets[kind];
      const fb = farBuckets[kind];
      let nCount = 0, fCount = 0;

      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const dx = t.x - px, dz = t.z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 <= near2 && nb) {
          tmpObj.position.set(t.x, t.y, t.z);
          tmpObj.rotation.set(t.tiltX || 0, t.yaw || 0, t.tiltZ || 0);
          tmpObj.scale.setScalar(t.scale || 1);
          tmpObj.updateMatrix();
          if (nb.trunk) nb.trunk.setMatrixAt(nCount, tmpObj.matrix);
          if (nb.leaves) nb.leaves.setMatrixAt(nCount, tmpObj.matrix);
          nCount++;
        }
        if (d2 >= farMin2 && fb) {
          tmpObj.position.set(t.x, t.y, t.z);
          tmpObj.rotation.set(0, t.yaw || 0, 0);
          tmpObj.scale.setScalar(t.scale || 1);
          tmpObj.updateMatrix();
          fb.setMatrixAt(fCount, tmpObj.matrix);
          fCount++;
        }
      }
      if (nb?.trunk) { nb.trunk.count = nCount; nb.trunk.instanceMatrix.needsUpdate = true; }
      if (nb?.leaves) { nb.leaves.count = nCount; nb.leaves.instanceMatrix.needsUpdate = true; }
      if (fb) { fb.count = fCount; fb.instanceMatrix.needsUpdate = true; }
    }

    // 林床（96m 以内のみ描画）
    const packUnderstory = (mesh, list) => {
      if (!mesh) return;
      let cnt = 0;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        const dx = it.x - px, dz = it.z - pz;
        if (dx * dx + dz * dz > under2) continue;
        tmpObj.position.set(it.x, it.y, it.z);
        tmpObj.rotation.set(0, it.yaw || 0, 0);
        tmpObj.scale.setScalar(it.scale || 1);
        tmpObj.updateMatrix();
        mesh.setMatrixAt(cnt++, tmpObj.matrix);
      }
      mesh.count = cnt;
      mesh.instanceMatrix.needsUpdate = true;
    };
    packUnderstory(fernMesh, ferns);
    packUnderstory(shrubMesh, shrubs);
    packUnderstory(logMesh, logs);
  }

  // GLB 非同期ロード（ブラウザ環境のみ。Node テスト環境では静かにスキップ）
  const canLoadGlb = typeof window !== 'undefined' && typeof fetch !== 'undefined';
  if (canLoadGlb && trees.length > 0) {
    const loader = new GLTFLoader();
    const glbUrl = new URL(FOREST_TREES_GLB, import.meta.url).href;
    loader.load(
      glbUrl,
      (gltf) => {
        if (!alive) return;
        const found = new Map();
        const patchedMats = new Set();
        gltf.scene.traverse((obj) => {
          if (!obj.isMesh || !obj.geometry) return;
          found.set(obj.name, obj);
          const mat = obj.material;
          if (mat && !patchedMats.has(mat)) {
            patchedMats.add(mat);
            const mName = mat.name || '';
            if (mName.includes('Foliage') || mName.includes('Fern')) {
              patchFoliageMaterial(mat, uniforms, T);
            } else if (mName.includes('Impostor')) {
              patchImpostorMaterial(mat, T);
            } else {
              patchBarkMaterial(mat);
            }
            disposables.push(mat);
          }
          disposables.push(obj.geometry);
        });

        const makeBatch = (nodeName, maxCount) => {
          const src = found.get(nodeName);
          if (!src || maxCount <= 0) return null;
          const im = new T.InstancedMesh(src.geometry, src.material, maxCount);
          im.name = `Forest_${nodeName}`;
          im.frustumCulled = false;
          im.count = 0;
          root.add(im);
          meshes.push(im);
          return im;
        };

        const mapNames = {
          cedar:     ['TreeCedar_Trunk',     'TreeCedar_Leaves',     'TreeCedar_LOD'],
          broadleaf: ['TreeBroadleaf_Trunk', 'TreeBroadleaf_Leaves', 'TreeBroadleaf_LOD'],
          birch:     ['TreeBirch_Trunk',     'TreeBirch_Leaves',     'TreeBirch_LOD'],
          dead:      ['TreeDead_Trunk',      null,                   'TreeDead_LOD'],
        };
        for (const [kind, [tName, lName, lodName]] of Object.entries(mapNames)) {
          const maxN = byKind[kind].length;
          if (maxN <= 0) continue;
          nearBuckets[kind] = {
            trunk: makeBatch(tName, maxN),
            leaves: lName ? makeBatch(lName, maxN) : null,
          };
          farBuckets[kind] = makeBatch(lodName, maxN);
        }

        fernMesh = makeBatch('UnderstoryFern', ferns.length);
        shrubMesh = makeBatch('UnderstoryShrub', shrubs.length);
        logMesh = makeBatch('FallenLog', logs.length);

        loaded = true;
        rebuildLod(Number.isFinite(lastLodX) ? lastLodX : 0, Number.isFinite(lastLodZ) ? lastLodZ : 0);
      },
      undefined,
      (err) => {
        if (typeof console !== 'undefined') console.warn('[ForestVisuals] GLB load failed:', err);
      },
    );
  }

  updateGodRayMatrices([0.45, 0.65, 0.60]);

  function update(dt = 0, clock = null, playerPos = null) {
    if (!alive) return;
    if (dt > 0) uniforms.uTime.value += dt;

    const sunDir = clock?.sunDir ?? [0.45, 0.65, 0.60];
    const night = clock?.night ?? 0;
    const sunset = clock?.sunset ?? 0;
    uniforms.uSunDir.value.set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    uniforms.uNight.value = night;

    // 時間帯に応じた太陽光透過色・ゴッドレイ色温度＆強度
    if (sunset > 0.05) {
      uniforms.uSunColor.value.setRGB(1.0, 0.78 - sunset * 0.22, 0.48 - sunset * 0.18);
      uniforms.uRayColor.value.setRGB(1.0, 0.76 - sunset * 0.20, 0.42 - sunset * 0.14);
    } else {
      uniforms.uSunColor.value.setRGB(1.0, 0.96, 0.84);
      uniforms.uRayColor.value.setRGB(1.0, 0.93, 0.72);
    }
    const sunElev = Math.max(0, Math.min(1, (sunDir[1] - 0.04) / 0.35));
    // 朝〜夕方にかけて木漏れ日ゴッドレイが最も美しく差し込み、夜は静かに消える
    uniforms.uRayOpacity.value = (0.17 + sunset * 0.10) * sunElev * (1 - night * 0.95);
    if (godRayObj) {
      godRayObj.mesh.visible = uniforms.uRayOpacity.value > 0.008;
      if (godRayObj.mesh.visible) updateGodRayMatrices(sunDir);
    }

    // 舞う木漏れ日粒子：昼は黄金、夕方は琥珀、夜は月明かり色に静かに減衰
    {
      let mr = 1.0, mg = 0.93, mb = 0.70;
      if (sunset > 0.05) { mg = 0.93 - sunset * 0.21; mb = 0.70 - sunset * 0.30; }
      mr += (0.45 - mr) * night * 0.55;
      mg += (0.68 - mg) * night * 0.55;
      mb += (0.66 - mb) * night * 0.55;
      uniforms.uMoteColor.value.setRGB(mr, mg, mb);
      uniforms.uMoteOpacity.value = 0.80 * (0.06 + 0.94 * sunElev * (1 - night * 0.95)) * (1 + sunset * 0.22);
      if (moteObj) moteObj.points.visible = uniforms.uMoteOpacity.value > 0.012;
    }

    if (playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.z)) {
      if (!Number.isFinite(lastLodX) || Math.hypot(playerPos.x - lastLodX, playerPos.z - lastLodZ) >= LOD_REBUILD_STEP) {
        if (loaded) rebuildLod(playerPos.x, playerPos.z);
        else { lastLodX = playerPos.x; lastLodZ = playerPos.z; }
      }
    }
  }

  return {
    root,
    uniforms,
    motes: moteObj ? { points: moteObj.points, count: moteObj.count } : null,
    update,
    dispose() {
      if (!alive) return;
      alive = false;
      root.removeFromParent();
      for (const m of meshes) m.dispose();
      for (const d of disposables) d.dispose?.();
      if (godRayObj) {
        godRayObj.mesh.dispose();
        godRayObj.geo.dispose();
        godRayObj.mat.dispose();
      }
      if (moteObj) {
        moteObj.geo.dispose();
        moteObj.mat.dispose();
      }
    },
  };
}
