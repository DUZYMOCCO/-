/**
 * 僕、アルバイトォォ！3D — 屋外ダイナミック空（朝・昼・夕・夜）・3D雲海・街並み・駐車場・外観プロップ
 */
import { GLTFLoader } from '../vendor/r188/GLTFLoader.js';

export const TIME_ORDER = ['morning', 'noon', 'evening', 'night'];

export const TIME_PRESETS = {
  morning: {
    id: 'morning',
    icon: '🌅',
    label: '朝の所沢',
    isDay: true,
    bg: '#b9d6ea',
    fogScale: 0.80,
    zenith: '#3b82c4',
    mid: '#87bfe8',
    horizon: '#e6edf4',
    sunDir: [0.76, 0.28, -0.58],
    sunColor: '#fff0d6',
    sunPower: 0.78,
    starAlpha: 0.0,
    moonAlpha: 0.0,
    hemiSky: '#dceeff',
    hemiGround: '#9e9b94',
    hemiInt: 1.25,
    dirColor: '#fff4e0',
    dirInt: 1.35,
    dirPos: [140, 62, -120],
    lampScale: 0.0,
    winScale: 0.0,
    orthoColor: '#aba598',
    orthoEmissive: '#000000',
    orthoEmissiveInt: 0.0,
    skirtColor: '#8ea08d',
    skirtEmissive: '#3e4c3f',
    cloudColor: '#fff8f0',
    cloudEmissive: '#a8bed4',
    cloudEmissiveInt: 0.14,
  },
  noon: {
    id: 'noon',
    icon: '☀️',
    label: '昼の所沢',
    isDay: true,
    bg: '#b9daf4',
    fogScale: 0.56,
    zenith: '#2170cb',
    mid: '#67aee9',
    horizon: '#d8ecfc',
    sunDir: [0.22, 0.84, 0.49],
    sunColor: '#fffde8',
    sunPower: 1.00,
    starAlpha: 0.0,
    moonAlpha: 0.0,
    hemiSky: '#ebf5ff',
    hemiGround: '#a8a296',
    hemiInt: 1.48,
    dirColor: '#fffdf5',
    dirInt: 1.65,
    dirPos: [45, 190, 90],
    lampScale: 0.0,
    winScale: 0.0,
    orthoColor: '#a6a092',
    orthoEmissive: '#000000',
    orthoEmissiveInt: 0.0,
    skirtColor: '#8da28a',
    skirtEmissive: '#3a4a3c',
    cloudColor: '#ffffff',
    cloudEmissive: '#b8cde6',
    cloudEmissiveInt: 0.16,
  },
  evening: {
    id: 'evening',
    icon: '🌇',
    label: '夕暮れの所沢',
    isDay: false,
    bg: '#232c44',
    fogScale: 1.0,
    zenith: '#0f1c40',
    mid: '#2e457a',
    horizon: '#e68c57',
    sunDir: [-0.35, 0.10, 0.92],
    sunColor: '#ff964f',
    sunPower: 0.55,
    starAlpha: 0.55,
    moonAlpha: 0.75,
    hemiSky: '#9ec4ff',
    hemiGround: '#584b40',
    hemiInt: 0.68,
    dirColor: '#9ab8eb',
    dirInt: 0.52,
    dirPos: [4, 9, 16],
    lampScale: 1.0,
    winScale: 1.0,
    orthoColor: '#5c6684',
    orthoEmissive: '#283654',
    orthoEmissiveInt: 0.22,
    skirtColor: '#25302e',
    skirtEmissive: '#0c1215',
    cloudColor: '#b7adc4',
    cloudEmissive: '#6e525c',
    cloudEmissiveInt: 0.32,
  },
  night: {
    id: 'night',
    icon: '🌙',
    label: '夜の所沢',
    isDay: false,
    bg: '#060a14',
    fogScale: 1.35,
    zenith: '#02040a',
    mid: '#060c1a',
    horizon: '#101b33',
    sunDir: [-0.35, -0.35, 0.87],
    sunColor: '#1e293b',
    sunPower: 0.0,
    starAlpha: 1.0,
    moonAlpha: 1.0,
    hemiSky: '#3b5685',
    hemiGround: '#1a1e28',
    hemiInt: 0.32,
    dirColor: '#5a7cb5',
    dirInt: 0.24,
    dirPos: [45, 70, 85],
    lampScale: 1.25,
    winScale: 1.38,
    orthoColor: '#242e44',
    orthoEmissive: '#0d1424',
    orthoEmissiveInt: 0.16,
    skirtColor: '#0e151d',
    skirtEmissive: '#05080d',
    cloudColor: '#1e283b',
    cloudEmissive: '#0d1424',
    cloudEmissiveInt: 0.25,
  },
};

/**
 * 店舗周り＆美原町共通の有機的ケヤキ・縦長カシ/イチョウ街路樹ジオメトリ（頂点カラー陰影付き）
 * 球体や箱型を排除し、街全体で統一された2種の自然シルエットを InstancedMesh で描画する。
 */
export function createOrganicTreeGeos(THREE) {
  const mergeGeo = (parts, withColor = true) => {
    const pos = [];
    const nor = [];
    const col = [];
    const idx = [];
    for (const part of parts) {
      const start = pos.length / 3;
      const pA = part.attributes.position;
      const nA = part.attributes.normal;
      const cA = part.attributes.color;
      for (let i = 0; i < pA.count; i++) {
        pos.push(pA.getX(i), pA.getY(i), pA.getZ(i));
        nor.push(nA.getX(i), nA.getY(i), nA.getZ(i));
        if (withColor && cA) col.push(cA.getX(i), cA.getY(i), cA.getZ(i));
        else if (withColor) col.push(1, 1, 1);
      }
      if (part.index) {
        for (let i = 0; i < part.index.count; i++) idx.push(start + part.index.getX(i));
      } else {
        for (let i = 0; i < pA.count; i++) idx.push(start + i);
      }
      part.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (withColor) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    out.setIndex(idx);
    return out;
  };

  const applyTrunkAO = (g) => {
    const pA = g.attributes.position;
    const cols = new Float32Array(pA.count * 3);
    for (let i = 0; i < pA.count; i++) {
      const vy = pA.getY(i);
      const t = Math.max(0, Math.min(1, vy / 3.2));
      const shade = 0.62 + 0.38 * t;
      cols[i * 3] = shade;
      cols[i * 3 + 1] = shade * 0.96;
      cols[i * 3 + 2] = shade * 0.90;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  };

  // 根張りのある幹＋上部の3本分岐枝
  const trunk = new THREE.CylinderGeometry(0.14, 0.25, 2.75, 7);
  trunk.translate(0, 1.375, 0);
  const br1 = new THREE.CylinderGeometry(0.06, 0.11, 1.45, 5);
  br1.rotateZ(0.55); br1.rotateY(0.2); br1.translate(-0.34, 2.95, 0.08);
  const br2 = new THREE.CylinderGeometry(0.06, 0.11, 1.42, 5);
  br2.rotateZ(-0.52); br2.rotateY(2.2); br2.translate(0.32, 2.92, -0.14);
  const br3 = new THREE.CylinderGeometry(0.05, 0.10, 1.38, 5);
  br3.rotateX(0.48); br3.translate(0.04, 2.90, 0.36);
  const trunkGeo = mergeGeo([applyTrunkAO(trunk), applyTrunkAO(br1), applyTrunkAO(br2), applyTrunkAO(br3)], true);

  const buildCanopy = (lobes, minY, maxY, seedOff) => {
    const parts = lobes.map((lb, li) => {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const pA = g.attributes.position;
      const cols = new Float32Array(pA.count * 3);
      for (let i = 0; i < pA.count; i++) {
        const vx = pA.getX(i), vy = pA.getY(i), vz = pA.getZ(i);
        const bump = 0.85 + 0.24 * Math.abs(Math.sin(vx * 3.3 + vz * 2.9 + (li + seedOff) * 1.47));
        const px = vx * lb.sx * bump + lb.x;
        const py = vy * lb.sy * bump + lb.y;
        const pz = vz * lb.sz * bump + lb.z;
        pA.setXYZ(i, px, py, pz);
        // 太陽が当たる上部を明るく、内側・下側を暗く陰影付け（ローポリ塊感を解消）
        const hT = Math.max(0, Math.min(1, (py - minY) / Math.max(0.1, maxY - minY)));
        const rOut = Math.min(1, Math.hypot(px, pz) / 2.2);
        const lobeTop = Math.max(0, Math.min(1, (vy + 0.7) * 0.65));
        const shade = 0.58 + 0.34 * hT + 0.14 * lobeTop + 0.06 * rOut;
        cols[i * 3] = Math.min(1.14, shade * (0.97 + 0.05 * hT));
        cols[i * 3 + 1] = Math.min(1.14, shade * (1.00 + 0.03 * hT));
        cols[i * 3 + 2] = Math.min(1.06, shade * (0.92 - 0.03 * hT));
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.computeVertexNormals();
      return g;
    });
    return mergeGeo(parts, true);
  };

  // バリアント1: 広がりのあるケヤキ樹冠（8塊非対称ローブ）
  const wideLobes = [
    { x: 0.0, y: 3.95, z: 0.0, sx: 1.48, sy: 1.12, sz: 1.38 },
    { x: -1.16, y: 3.55, z: 0.42, sx: 1.08, sy: 0.86, sz: 1.02 },
    { x: 1.18, y: 3.62, z: -0.34, sx: 1.05, sy: 0.84, sz: 0.98 },
    { x: -0.22, y: 3.52, z: -1.08, sx: 1.02, sy: 0.82, sz: 1.04 },
    { x: 0.28, y: 3.58, z: 1.06, sx: 0.98, sy: 0.80, sz: 0.94 },
    { x: -0.46, y: 4.58, z: -0.38, sx: 0.96, sy: 0.84, sz: 0.94 },
    { x: 0.56, y: 4.48, z: 0.44, sx: 0.92, sy: 0.80, sz: 0.88 },
    { x: 0.08, y: 5.02, z: 0.06, sx: 1.02, sy: 0.86, sz: 0.96 },
  ];
  const canopyGeo = buildCanopy(wideLobes, 2.7, 5.9, 0.0);

  // バリアント2: 縦長で端正なカシ・イチョウ樹冠（7塊上向きシルエット）
  const tallLobes = [
    { x: 0.0, y: 3.65, z: 0.0, sx: 1.16, sy: 1.05, sz: 1.12 },
    { x: -0.68, y: 3.85, z: 0.34, sx: 0.86, sy: 0.92, sz: 0.82 },
    { x: 0.66, y: 3.92, z: -0.30, sx: 0.84, sy: 0.90, sz: 0.82 },
    { x: -0.18, y: 4.65, z: -0.42, sx: 0.90, sy: 0.96, sz: 0.88 },
    { x: 0.22, y: 4.78, z: 0.38, sx: 0.86, sy: 0.94, sz: 0.84 },
    { x: 0.04, y: 5.55, z: -0.05, sx: 0.82, sy: 0.98, sz: 0.80 },
    { x: -0.04, y: 6.28, z: 0.04, sx: 0.56, sy: 0.72, sz: 0.54 },
  ];
  const canopyGeoTall = buildCanopy(tallLobes, 2.8, 7.0, 5.3);

  return { trunkGeo, canopyGeo, canopyGeoTall };
}

function createTwilightSky(THREE) {
  const initP = TIME_PRESETS.evening;
  const uniforms = {
    uBg: { value: new THREE.Color(initP.bg) },
    uZenith: { value: new THREE.Color(initP.zenith) },
    uMid: { value: new THREE.Color(initP.mid) },
    uHorizon: { value: new THREE.Color(initP.horizon) },
    uSunDir: { value: new THREE.Vector3(...initP.sunDir).normalize() },
    uSunColor: { value: new THREE.Color(initP.sunColor) },
    uSunPower: { value: initP.sunPower },
    uStarAlpha: { value: initP.starAlpha },
    uMoonAlpha: { value: initP.moonAlpha },
    uCloudTop: { value: new THREE.Color(initP.cloudColor) },
    uCloudBot: { value: new THREE.Color(initP.cloudEmissive) },
    uTime: { value: 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBg;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunPower;
      uniform float uStarAlpha;
      uniform float uMoonAlpha;
      uniform vec3 uCloudTop;
      uniform vec3 uCloudBot;
      uniform float uTime;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.1, 1.0);

        // ダイナミック空グラデーション（朝・昼・夕・夜）
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uZenith, smoothstep(0.22, 0.85, h));

        // 太陽ディスク＆ミー散乱ハロー
        vec3 sDir = normalize(uSunDir);
        float sd = max(0.0, dot(d, sDir));
        float sunGlow = pow(sd, 7.0) * 0.45 * uSunPower;
        float sunCore = smoothstep(0.9982, 0.9994, dot(d, sDir)) * 1.6 * uSunPower;
        float sunHalo = pow(sd, 36.0) * 0.55 * uSunPower;
        col += uSunColor * (sunGlow * (1.0 - smoothstep(0.25, 0.95, h)) + sunHalo + sunCore);

        // 流れる高層の薄雲
        if (h > 0.01) {
          vec2 cuv = d.xz / (h + 0.18) * 1.65 + vec2(uTime * 0.008, uTime * 0.003);
          float c = noise(cuv) * 0.6 + noise(cuv * 2.3 + 4.1) * 0.4;
          float cloudMask = smoothstep(0.50, 0.80, c) * smoothstep(0.01, 0.14, h) * (1.0 - smoothstep(0.58, 0.96, h));
          vec3 cloudCol = mix(uCloudBot, uCloudTop, smoothstep(0.0, 0.5, h) * 0.75 + sunGlow * 0.4);
          col = mix(col, cloudCol, cloudMask * 0.48);
        }

        // 高い空の繊細な星
        if (uStarAlpha > 0.01) {
          vec2 starGrid = vec2(atan(d.z, d.x) * 185.0, d.y * 195.0);
          vec2 starCell = floor(starGrid);
          vec2 starLocal = fract(starGrid) - 0.5;
          float starRnd = hash21(starCell);
          float starDot = smoothstep(0.18, 0.04, length(starLocal)) * step(0.985, starRnd);
          float st = starDot * smoothstep(0.14, 0.56, h);
          col += vec3(0.92, 0.96, 1.0) * st * uStarAlpha;
        }

        // 月と月暈
        if (uMoonAlpha > 0.01) {
          vec3 moonDir = normalize(vec3(0.46, 0.34, 0.82));
          float md = dot(d, moonDir);
          float moonHalo = pow(max(0.0, md), 28.0) * 0.25;
          float moonDisc = smoothstep(0.9986, 0.9992, md);
          col += vec3(0.92, 0.95, 1.0) * (moonHalo + moonDisc * 0.95) * uMoonAlpha;
        }

        // 地平線フォグ色（uBg）へ滑らかに溶け込ませて硬い色帯境界を解消
        col = mix(uBg, col, smoothstep(-0.02, 0.11, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat);
  mesh.scale.setScalar(765);
  mesh.frustumCulled = false;
  return { mesh, uniforms, mat };
}

/**
 * 雲の上まで抜けられる3D立体雲海（InstancedMesh 1コール・不透明でチラつきゼロ！）
 */
function buildCloudSea(THREE, root) {
  // 多層の積雲タワー（広い平坦ベース＋盛り上がる上段ドーム、計11塊・頂点カラー陰影付き）
  const puffs = [
    // ベース層
    { x: 0.0, y: 0.06, z: 0.0, sx: 0.96, sy: 0.48, sz: 0.82 },
    { x: -0.78, y: 0.02, z: 0.16, sx: 0.72, sy: 0.42, sz: 0.64 },
    { x: 0.80, y: 0.04, z: -0.14, sx: 0.74, sy: 0.44, sz: 0.66 },
    { x: -0.26, y: 0.0, z: -0.52, sx: 0.66, sy: 0.40, sz: 0.56 },
    { x: 0.30, y: 0.02, z: 0.48, sx: 0.64, sy: 0.40, sz: 0.54 },
    // 中段のもくもく層
    { x: -0.38, y: 0.34, z: 0.10, sx: 0.60, sy: 0.52, sz: 0.56 },
    { x: 0.40, y: 0.30, z: -0.12, sx: 0.58, sy: 0.48, sz: 0.52 },
    { x: 0.04, y: 0.42, z: -0.20, sx: 0.54, sy: 0.50, sz: 0.50 },
    // 積雲タワー頂部
    { x: -0.14, y: 0.64, z: 0.04, sx: 0.46, sy: 0.48, sz: 0.44 },
    { x: 0.22, y: 0.58, z: 0.08, sx: 0.38, sy: 0.42, sz: 0.36 },
    { x: -0.02, y: 0.86, z: -0.02, sx: 0.32, sy: 0.38, sz: 0.32 },
  ];
  const baseGeo = new THREE.IcosahedronGeometry(1, 2);
  const bPos = baseGeo.attributes.position;
  const bIdx = baseGeo.index;
  const pos = [];
  const col = [];
  const idx = [];
  for (const p of puffs) {
    const start = pos.length / 3;
    for (let i = 0; i < bPos.count; i++) {
      let vx = bPos.getX(i) * p.sx + p.x;
      let vy = bPos.getY(i) * p.sy + p.y;
      let vz = bPos.getZ(i) * p.sz + p.z;
      if (vy < -0.14) vy = -0.14 + (vy + 0.14) * 0.18;
      pos.push(vx, vy, vz);
      // 太陽光の当たる頂部は純白、雲底はクールなブルーグレー影
      const t = Math.max(0, Math.min(1, (vy + 0.14) / 1.05));
      const cR = 0.66 + 0.34 * t;
      const cG = 0.74 + 0.26 * t;
      const cB = 0.85 + 0.15 * t;
      col.push(cR, cG, cB);
    }
    if (bIdx) {
      for (let i = 0; i < bIdx.count; i++) idx.push(start + bIdx.getX(i));
    } else {
      for (let i = 0; i < bPos.count; i++) idx.push(start + i);
    }
  }
  baseGeo.dispose();

  const cloudGeo = new THREE.BufferGeometry();
  cloudGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cloudGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  cloudGeo.setIndex(idx);
  cloudGeo.computeVertexNormals();

  const initP = TIME_PRESETS.evening;
  const cloudMat = new THREE.MeshStandardMaterial({
    color: initP.cloudColor,
    emissive: initP.cloudEmissive,
    emissiveIntensity: initP.cloudEmissiveInt,
    roughness: 0.96,
    metalness: 0.0,
    vertexColors: true,
  });

  const CLOUD_COUNT = 68;
  const mesh = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_COUNT);
  mesh.name = 'sky_clouds_main';
  mesh.frustumCulled = false;

  let seed = 773123;
  const rnd = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const clouds = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < CLOUD_COUNT; i++) {
    let x = (rnd() - 0.5) * 4600;
    let z = (rnd() - 0.5) * 4600;
    const r = Math.hypot(x, z);
    if (r < 260) {
      const ang = Math.atan2(z, x || 1);
      x = Math.cos(ang) * (270 + rnd() * 240);
      z = Math.sin(ang) * (270 + rnd() * 240);
    }
    const y = 182 + rnd() * 54;
    const sx = 52 + rnd() * 56;
    const sy = 54 + rnd() * 34;
    const sz = 44 + rnd() * 48;
    const rotY = rnd() * Math.PI * 2;
    const speed = 2.6 + rnd() * 2.2;
    clouds.push({ x, y, z, sx, sy, sz, rotY, speed });
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  root.add(mesh);

  return {
    mesh,
    mat: cloudMat,
    geo: cloudGeo,
    update(dt) {
      const d = Math.max(0, Math.min(0.15, dt || 0));
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.x += c.speed * d;
        if (c.x > 2400) c.x = -2400;
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.rotY, 0);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    setPreset(preset) {
      cloudMat.color.set(preset.cloudColor);
      cloudMat.emissive.set(preset.cloudEmissive);
      cloudMat.emissiveIntensity = preset.cloudEmissiveInt;
    },
    dispose() {
      cloudGeo.dispose();
      cloudMat.dispose();
    },
  };
}

function makeLampHaloTex(THREE, registry) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 240, 195, 0.95)');
  g.addColorStop(0.35, 'rgba(255, 198, 115, 0.45)');
  g.addColorStop(1.0, 'rgba(255, 160, 60, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  registry.push(tex);
  return tex;
}

/**
 * GLTFモデルを非同期読込して Box3 で正確に接地配置するヘルパー
 */
function loadPlacedGLTF(THREE, loader, url, opts, parent, state, onError) {
  loader.load(
    url,
    (gltf) => {
      if (state.disposed) return;
      const obj = gltf.scene;
      if (opts.scale) obj.scale.setScalar(opts.scale);
      if (opts.rotY) obj.rotation.y = opts.rotY;
      if (opts.rotX) obj.rotation.x = opts.rotX;
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const center = new THREE.Vector3();
      box.getCenter(center);

      if (opts.groundY !== undefined) {
        obj.position.set(opts.x, opts.groundY - box.min.y, opts.z);
      } else {
        obj.position.set(opts.x, opts.y ?? 0, opts.z);
      }

      obj.traverse((child) => {
        if (child.isMesh && child.material) {
          if (opts.onMaterial) opts.onMaterial(child.material, child);
        }
      });

      parent.add(obj);
      state.loadedRoots.push(obj);
      if (opts.onLoaded) opts.onLoaded(obj, box);
    },
    undefined,
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function buildExteriorScenery(THREE, root, pbr, atlases, registry, batch) {
  const sky = createTwilightSky(THREE);
  root.add(sky.mesh);
  const cloudSea = buildCloudSea(THREE, root);

  const state = {
    disposed: false,
    loadedRoots: [],
    noboriFlags: [],
    aviationLights: [],
    commuteCar: null,
  };
  const gltfLoader = new GLTFLoader();

  // ---- PBR マテリアル ----
  const asphaltMat = pbr.makeMat('asphalt', { color: '#b4b8c0', normalScale: 0.72, metalness: 0.0, roughness: 0.76 });
  asphaltMat.envMapIntensity = 0.55;
  const concreteMat = pbr.makeMat('concrete', { color: '#c4c0b8', normalScale: 0.62, metalness: 0.0 });
  const facadeTileMat = pbr.makeMat('facade_tiles', { color: '#d0cdc4', normalScale: 0.6, metalness: 0.05 });
  const alumMat = pbr.makeMat('ms_aluminium', { color: '#b0b8c4', normalScale: 0.45, metalness: 0.68 });
  const steelDarkMat = pbr.makeMat('ms_mill_steel', { color: '#9aa4b2', normalScale: 0.5, metalness: 0.58 });
  const msConcreteMat = pbr.makeMat('ms_concrete', { color: '#aba8a0', normalScale: 0.55, metalness: 0.0 });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: atlases.contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.75,
  });

  // ---- 駐車場・店舗前アプローチ（Poly Haven asphalt_04 PBR・連続並木歩道と干渉しない幅26m！） ----
  const roadPlane = new THREE.Mesh(new THREE.PlaneGeometry(25.6, 10.6), asphaltMat);
  roadPlane.rotation.x = -Math.PI * 0.5;
  roadPlane.position.set(0, -0.015, 10.4);
  root.add(roadPlane);

  // ---- 店舗前コンクリート歩道エプロン＆スロープ（Poly Haven cracked_concrete PBR） ----
  const apron = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.10, 2.35), concreteMat);
  apron.position.set(0, 0.03, 6.12);
  root.add(apron);

  const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.55), concreteMat);
  ramp.position.set(0, 0.0, 7.52);
  ramp.rotation.x = 0.15;
  root.add(ramp);

  // 縁石ブロック
  batch.addBox('ext_conc', 0, 0.08, 7.31, 15.2, 0.12, 0.14);

  // ---- 道路白線・駐車枠・横断歩道（バッチ化で1ドローコール） ----
  const lineMatKey = 'road_paint';
  batch.registerMaterial(lineMatKey, new THREE.MeshBasicMaterial({ color: '#dde2e8' }));
  // 駐車枠線 6台分（中央通路を確保）
  for (const lx of [-6.8, -4.4, -2.0, 2.0, 4.4, 6.8]) {
    batch.addBox(lineMatKey, lx, -0.008, 9.8, 0.12, 0.01, 4.7);
  }
  batch.addBox(lineMatKey, -4.4, -0.008, 12.15, 4.9, 0.01, 0.12);
  batch.addBox(lineMatKey, 4.4, -0.008, 12.15, 4.9, 0.01, 0.12);
  // 道路中央破線（z = 16.9・横断歩道 |x| < 3.6 を避けて描画）
  for (let rx = -24; rx <= 24; rx += 4.2) {
    if (Math.abs(rx) < 3.6) continue;
    batch.addBox(lineMatKey, rx, -0.008, 16.9, 2.2, 0.01, 0.14);
  }
  // 道路路側帯
  batch.addBox(lineMatKey, 0, -0.008, 13.7, 56, 0.01, 0.14);
  batch.addBox(lineMatKey, 0, -0.008, 20.4, 56, 0.01, 0.14);
  // 横断歩道（正面から真っすぐ見える）
  for (let zx = -1.6; zx <= 1.61; zx += 0.64) {
    batch.addBox(lineMatKey, zx, -0.007, 17.0, 0.36, 0.01, 5.4);
  }

  // 車止め（InstancedMesh 1ドローコール）
  const stopPositions = [
    [-5.6, 8.25], [-3.2, 8.25], [3.2, 8.25], [5.6, 8.25],
  ];
  const stopMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.11, 0.18), concreteMat, stopPositions.length * 2);
  const dm = new THREE.Object3D();
  stopPositions.forEach(([sx, sz], i) => {
    for (let k = 0; k < 2; k++) {
      dm.position.set(sx + (k === 0 ? -0.52 : 0.52), 0.04, sz);
      dm.rotation.set(0, 0, 0);
      dm.scale.set(1, 1, 1);
      dm.updateMatrix();
      stopMesh.setMatrixAt(i * 2 + k, dm.matrix);
    }
  });
  stopMesh.instanceMatrix.needsUpdate = true;
  root.add(stopMesh);

  // ---- 店舗外壁クラッディング＆庇キャノピー＆3色看板（正面専用面で引き伸ばしゼロ！） ----
  // 屋根スラブ＋パラペット
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.25, 10.6), msConcreteMat);
  roof.position.set(0, 3.44, 0.0);
  root.add(roof);
  batch.addBox('ext_steel', 0, 3.68, -5.22, 12.6, 0.32, 0.18);
  batch.addBox('ext_steel', -6.22, 3.68, 0, 0.18, 0.32, 10.6);
  batch.addBox('ext_steel', 6.22, 3.68, 0, 0.18, 0.32, 10.6);

  // 左右外壁タイル張り（Poly Haven rectangular_facade_tiles_02）
  const leftExt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 10.2), facadeTileMat);
  leftExt.position.set(-6.06, 1.7, 0.0);
  root.add(leftExt);
  const rightExt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 10.2), facadeTileMat);
  rightExt.position.set(6.06, 1.7, 0.0);
  root.add(rightExt);
  // 正面左右のタイル袖壁ピラー
  batch.addBox('ext_tile', -5.92, 1.65, 5.04, 0.44, 3.3, 0.24);
  batch.addBox('ext_tile', 5.92, 1.65, 5.04, 0.44, 3.3, 0.24);

  // 庇キャノピー本体（MatSynth ms_aluminium・下面スッキリ無地）
  const canopyBox = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.06, 1.48), alumMat);
  canopyBox.position.set(0, 3.68, 5.72);
  root.add(canopyBox);
  // 看板本体（正面+Z面だけ glowing 一撃マート 24H テクスチャ！）
  const signFrontMat = new THREE.MeshStandardMaterial({
    map: atlases.fasciaSignTex,
    emissiveMap: atlases.fasciaSignTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.62,
    roughness: 0.32,
    metalness: 0.05,
  });
  const signFront = new THREE.Mesh(new THREE.PlaneGeometry(12.35, 1.00), signFrontMat);
  signFront.position.set(0, 3.68, 6.475);
  root.add(signFront);

  // 軒下ダウンライト5灯
  const soffitLightMat = new THREE.MeshBasicMaterial({ color: '#fff8e1' });
  batch.registerMaterial('soffit_glow', soffitLightMat);
  for (const dx of [-4.6, -2.3, 0.0, 2.3, 4.6]) {
    batch.addBox('soffit_glow', dx, 3.14, 5.82, 0.38, 0.03, 0.18);
  }

  // 屋外室外機2基（屋根・脇）
  for (const ax of [-3.8, -2.3]) {
    batch.addBox('ext_steel', ax, 3.92, -3.5, 0.95, 0.72, 0.42);
  }

  // ---- 軒先プロップ（自販機・3分別ゴミ箱・傘立て・のぼり旗） ----
  const vendBody = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.84, 0.68), steelDarkMat);
  vendBody.position.set(5.15, 1.0, 5.52);
  root.add(vendBody);
  const vendFront = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 1.78),
    new THREE.MeshStandardMaterial({
      map: atlases.vendingTex,
      emissiveMap: atlases.vendingTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.48,
      roughness: 0.25,
    })
  );
  vendFront.position.set(5.15, 1.0, 5.87);
  root.add(vendFront);

  const binBody = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.94, 0.56), steelDarkMat);
  binBody.position.set(-4.65, 0.55, 5.52);
  root.add(binBody);
  const binFront = new THREE.Mesh(
    new THREE.PlaneGeometry(1.22, 0.88),
    new THREE.MeshStandardMaterial({ map: atlases.trashBinTex, roughness: 0.5 })
  );
  binFront.position.set(-4.65, 0.55, 5.81);
  root.add(binFront);

  // 傘立て
  batch.addBox('ext_alum', -1.85, 0.34, 5.38, 0.48, 0.52, 0.26);

  // 軒先プロップ接地シャドウ
  for (const [sx, sz, sw, sd] of [
    [5.15, 5.55, 1.4, 1.0],
    [-4.65, 5.55, 1.6, 0.9],
  ]) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), shadowMat);
    sh.rotation.x = -Math.PI * 0.5;
    sh.position.set(sx, 0.086, sz);
    root.add(sh);
  }

  // のぼり旗 3本（風揺れアニメーション付き）
  const noboriMat = new THREE.MeshStandardMaterial({
    map: atlases.noboriTex,
    side: THREE.DoubleSide,
    roughness: 0.72,
    emissive: '#7f1d1d',
    emissiveIntensity: 0.14,
  });
  const poleWhiteMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4, metalness: 0.4 });
  for (const [idx, nx] of [-6.4, -2.15, 6.4].entries()) {
    const g = new THREE.Group();
    g.position.set(nx, 0.08, 6.95);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.34), msConcreteMat);
    base.position.y = 0.08;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.35, 6), poleWhiteMat);
    pole.position.y = 1.25;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.56, 6), poleWhiteMat);
    arm.rotation.z = Math.PI * 0.5;
    arm.position.set(0.28, 2.38, 0);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 1.48), noboriMat);
    cloth.position.set(0.30, 1.62, 0);
    g.add(base, pole, arm, cloth);
    root.add(g);
    state.noboriFlags.push({ cloth, phase: idx * 1.9 });
  }

  // ---- ロードサイド大型ポール看板 ----
  const pylonPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.6, 10), steelDarkMat);
  pylonPole.position.set(-7.6, 3.3, 12.6);
  root.add(pylonPole);
  const pylonBoxMat = new THREE.MeshStandardMaterial({
    map: atlases.pylonSignTex,
    emissiveMap: atlases.pylonSignTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.58,
    roughness: 0.28,
  });
  const pylonFaceMats = [steelDarkMat, steelDarkMat, steelDarkMat, steelDarkMat, pylonBoxMat, pylonBoxMat];
  const pylonSign = new THREE.Mesh(new THREE.BoxGeometry(1.55, 3.1, 0.36), pylonFaceMats);
  pylonSign.position.set(-7.6, 5.4, 12.6);
  root.add(pylonSign);

  // ---- 電柱・街灯・電線（カテナリー垂れ下がり） ----
  const haloTex = makeLampHaloTex(THREE, registry);
  const lampHaloMat = new THREE.SpriteMaterial({
    map: haloTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.72,
  });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: '#ffefc2' });
  batch.registerMaterial('street_lamp_bulb', lampBulbMat);

  const poleCoords = [
    [-12.2, 13.1],
    [-4.2, 13.1],
    [5.8, 13.1],
    [13.6, 13.1],
    [-8.5, 21.6],
    [8.5, 21.6],
  ];
  for (const [px, pz] of poleCoords) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 7.6, 8), msConcreteMat);
    pole.position.set(px, 3.78, pz);
    root.add(pole);
    // 腕金
    batch.addBox('ext_steel', px, 6.85, pz, 1.55, 0.08, 0.08);
    // トランス（一部電柱のみ）
    if (Math.abs(px) < 9) {
      batch.addBox('ext_steel', px + 0.22, 5.9, pz, 0.32, 0.56, 0.32);
    }
    // 街灯アーム＋暖かい電球＋ハロー
    const towardRoad = pz < 16 ? 1 : -1;
    batch.addBox('ext_steel', px, 5.65, pz + towardRoad * 0.52, 0.07, 0.07, 1.05);
    batch.addBox('street_lamp_bulb', px, 5.56, pz + towardRoad * 0.96, 0.32, 0.09, 0.22);
    const halo = new THREE.Sprite(lampHaloMat);
    halo.position.set(px, 5.52, pz + towardRoad * 0.96);
    halo.scale.set(1.5, 1.5, 1);
    root.add(halo);
  }

  // 電線（放物線垂れ下がり）
  const wireMat = new THREE.LineBasicMaterial({ color: '#1e2430', transparent: true, opacity: 0.78 });
  const addWire = (x1, y1, z1, x2, y2, z2, sag = 0.55) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = x1 + (x2 - x1) * t;
      const z = z1 + (z2 - z1) * t;
      const y = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * sag;
      pts.push(new THREE.Vector3(x, y, z));
    }
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  };
  for (let i = 0; i < 3; i++) {
    const [x1, z1] = poleCoords[i];
    const [x2, z2] = poleCoords[i + 1];
    addWire(x1 - 0.55, 6.86, z1, x2 - 0.55, 6.86, z2, 0.48);
    addWire(x1 + 0.55, 6.86, z1, x2 + 0.55, 6.86, z2, 0.52);
  }
  addWire(-8.5, 6.86, 21.6, 8.5, 6.86, 21.6, 0.65);

  // 駐車場を柔らかく照らす街灯ポイントライト（1灯のみ）
  const streetLight = new THREE.PointLight('#ffd294', 12.0, 22, 1.55);
  streetLight.position.set(-4.2, 5.4, 12.2);
  root.add(streetLight);

  const bColor = new THREE.Color();
  const bd = new THREE.Object3D();

  // ---- 路面の光だまり（半透明コーンを廃止し、自然な暖かい路面反射光のみを描画！） ----
  const poolMat = new THREE.MeshBasicMaterial({
    map: atlases.lightPoolTex,
    transparent: true,
    opacity: 0.66,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, poleCoords.length + 1);
  let pIdx = 0;
  for (const [px, pz] of poleCoords) {
    const towardRoad = pz < 16 ? 1 : -1;
    bd.position.set(px, 0.008, pz + towardRoad * 1.15);
    bd.rotation.set(-Math.PI * 0.5, 0, 0);
    bd.scale.set(8.8, 8.8, 1);
    bd.updateMatrix();
    poolMesh.setMatrixAt(pIdx, bd.matrix);
    bColor.set('#ffd28e');
    poolMesh.setColorAt(pIdx, bColor);
    pIdx++;
  }
  // 自動ドア前の暖かい漏れ光
  bd.position.set(0, 0.089, 6.2);
  bd.rotation.set(-Math.PI * 0.5, 0, 0);
  bd.scale.set(5.6, 3.0, 1);
  bd.updateMatrix();
  poolMesh.setMatrixAt(pIdx, bd.matrix);
  bColor.set('#fff5de');
  poolMesh.setColorAt(pIdx, bColor);
  poolMesh.instanceMatrix.needsUpdate = true;
  if (poolMesh.instanceColor) poolMesh.instanceColor.needsUpdate = true;
  root.add(poolMesh);

  // ---- 向かい側のガードレール・信号機 ----
  for (let gx = -18; gx <= 18; gx += 4.5) {
    if (Math.abs(gx) < 2.2) continue;
    batch.addBox('ext_alum', gx, 0.62, 21.1, 3.8, 0.24, 0.06);
    batch.addBox('ext_alum', gx - 1.5, 0.36, 21.1, 0.08, 0.72, 0.08);
    batch.addBox('ext_alum', gx + 1.5, 0.36, 21.1, 0.08, 0.72, 0.08);
  }
  // 信号機（右奥交差点）
  batch.addBox('ext_steel', 9.2, 2.7, 20.9, 0.16, 5.4, 0.16);
  batch.addBox('ext_steel', 8.0, 4.9, 20.9, 2.4, 0.12, 0.12);
  batch.addBox('ext_steel', 7.2, 4.65, 20.78, 0.96, 0.34, 0.22);
  const sigGreen = new THREE.Mesh(new THREE.CircleGeometry(0.09, 10), new THREE.MeshBasicMaterial({ color: '#34d399' }));
  sigGreen.position.set(6.92, 4.65, 20.66);
  sigGreen.rotation.y = Math.PI;
  root.add(sigGreen);

  // 歩行者用信号機（横断歩道の両端）
  for (const [psx, psz, rotY] of [[2.25, 20.9, Math.PI], [-2.25, 13.4, 0]]) {
    batch.addBox('ext_steel', psx, 1.85, psz, 0.10, 3.7, 0.10);
    batch.addBox('ext_steel', psx, 3.05, psz, 0.28, 0.56, 0.22);
    const walkLamp = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.20),
      new THREE.MeshBasicMaterial({ color: '#34d399' })
    );
    walkLamp.position.set(psx, 2.94, psz + (rotY === 0 ? 0.115 : -0.115));
    walkLamp.rotation.y = rotY;
    root.add(walkLamp);
  }

  // ---- 横断歩道・店舗フロントを照らす暖色ライト（周辺の建物・道路・美原小学校は mihara-town.js が描画！） ----
  const avenueLight = new THREE.PointLight('#ffc88a', 9.0, 26, 1.5);
  avenueLight.position.set(0.5, 5.2, 19.5);
  root.add(avenueLight);

  // ---- 店舗周りの街路樹（美原町と完全統一した有機的ケヤキ＆縦長型＋頂点カラー陰影＋接地影！）＆生け垣 ----
  const foliageMat = new THREE.MeshStandardMaterial({ color: '#3b6442', roughness: 0.88 });
  const treeLeafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, vertexColors: true });
  const treeTrunkMat = new THREE.MeshStandardMaterial({ color: '#5d4938', roughness: 0.92, vertexColors: true });
  batch.registerMaterial('ext_foliage', foliageMat);
  batch.registerMaterial('ext_trunk', new THREE.MeshStandardMaterial({ color: '#594636', roughness: 0.92 }));
  const treeSpots = [
    [-10.2, 6.2, 0.94, false], [-10.2, 11.5, 1.06, true], [10.2, 6.2, 0.98, true], [10.2, 11.5, 0.88, false],
  ];
  const { trunkGeo: extTrunkGeo, canopyGeo: extCanopyGeo, canopyGeoTall: extCanopyTallGeo } = createOrganicTreeGeos(THREE);
  const extWideSpots = treeSpots.filter((s) => !s[3]);
  const extTallSpots = treeSpots.filter((s) => s[3]);
  const extTrunks = new THREE.InstancedMesh(extTrunkGeo, treeTrunkMat, treeSpots.length);
  const extCanopies = new THREE.InstancedMesh(extCanopyGeo, treeLeafMat, extWideSpots.length);
  const extCanopiesTall = new THREE.InstancedMesh(extCanopyTallGeo, treeLeafMat, extTallSpots.length);
  const extTreeShad = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), shadowMat, treeSpots.length);
  extTrunks.name = 'ext_tree_trunks';
  extCanopies.name = 'ext_tree_canopies';
  extCanopiesTall.name = 'ext_tree_canopies_tall';
  extTreeShad.name = 'ext_tree_shadows';
  const tDummy = new THREE.Object3D();
  const tCol = new THREE.Color();
  const extLeafCols = ['#3a6340', '#477248', '#315438', '#527c4d'];
  let wIdx = 0;
  let tlIdx = 0;
  treeSpots.forEach(([tx, tz, sc, isTall], i) => {
    tDummy.position.set(tx, 0.0, tz);
    tDummy.rotation.set(0, i * 1.45, 0);
    tDummy.scale.set(sc, sc, sc);
    tDummy.updateMatrix();
    extTrunks.setMatrixAt(i, tDummy.matrix);
    tCol.set(extLeafCols[i % extLeafCols.length]);
    if (isTall) {
      extCanopiesTall.setMatrixAt(tlIdx, tDummy.matrix);
      extCanopiesTall.setColorAt(tlIdx, tCol);
      tlIdx++;
    } else {
      extCanopies.setMatrixAt(wIdx, tDummy.matrix);
      extCanopies.setColorAt(wIdx, tCol);
      wIdx++;
    }

    tDummy.position.set(tx, 0.012, tz);
    tDummy.rotation.set(-Math.PI * 0.5, 0, 0);
    tDummy.scale.set(4.1 * sc, 4.1 * sc, 1);
    tDummy.updateMatrix();
    extTreeShad.setMatrixAt(i, tDummy.matrix);
  });
  extTrunks.instanceMatrix.needsUpdate = true;
  extCanopies.instanceMatrix.needsUpdate = true;
  extCanopiesTall.instanceMatrix.needsUpdate = true;
  if (extCanopies.instanceColor) extCanopies.instanceColor.needsUpdate = true;
  if (extCanopiesTall.instanceColor) extCanopiesTall.instanceColor.needsUpdate = true;
  extTreeShad.instanceMatrix.needsUpdate = true;
  root.add(extTrunks, extCanopies, extCanopiesTall, extTreeShad);
  // 駐車場端の低い生け垣
  for (const [hx, hz, hw, hd] of [
    [-9.2, 8.8, 1.1, 4.6],
    [9.2, 8.8, 1.1, 4.6],
  ]) {
    batch.addBox('ext_foliage', hx, 0.42, hz, hw, 0.85, hd);
  }

  // ---- 非同期 Poly Haven GLTF 屋外プロップ ----
  const phModUrl = (slug, file) => new URL(`../assets/models/polyhaven/${slug}/${file}`, import.meta.url).href;
  loadPlacedGLTF(THREE, gltfLoader, phModUrl('utility_box_01', 'utility_box_01_1k.gltf'),
    { x: -6.28, groundY: 0.08, z: 3.15, rotY: -Math.PI * 0.5, scale: 1.05 }, root, state);
  loadPlacedGLTF(THREE, gltfLoader, phModUrl('security_light', 'security_light_1k.gltf'),
    { x: -5.25, y: 2.95, z: 5.10, rotY: 0, scale: 0.95 }, root, state);
  loadPlacedGLTF(THREE, gltfLoader, phModUrl('security_light', 'security_light_1k.gltf'),
    { x: 5.25, y: 2.95, z: 5.10, rotY: 0, scale: 0.95 }, root, state);
  loadPlacedGLTF(THREE, gltfLoader, phModUrl('trashbag', 'trashbag_1k.gltf'),
    { x: -5.65, groundY: 0.08, z: 5.58, rotY: 0.45, scale: 0.92 }, root, state);

  // ---- 非同期 CC0 駐車セダン 2台（sedan_cc0.glb） ----
  const carUrl = new URL('../assets/models/sedan_cc0.glb', import.meta.url).href;
  const carSpecs = [
    { x: -3.2, z: 10.05, rotY: Math.PI, color: '#dde3ea' },
    { x: 5.6,  z: 10.15, rotY: Math.PI - 0.05, color: '#3b4d66' },
  ];
  gltfLoader.load(
    carUrl,
    (gltf) => {
      if (state.disposed) return;
      carSpecs.forEach((spec, idx) => {
        const car = gltf.scene.clone(true);
        let headMat = null;
        car.rotation.y = spec.rotY;
        car.traverse((child) => {
          if (!child.isMesh || !child.material) return;
          const m = child.material.clone();
          if (m.name === 'Blue') {
            m.color.set(spec.color);
            m.roughness = 0.18;
            m.metalness = 0.64;
            m.envMapIntensity = 1.45;
          } else if (m.name === 'Windows') {
            m.color.set('#142233');
            m.roughness = 0.06;
            m.metalness = 0.90;
            m.envMapIntensity = 1.55;
          } else if (m.name === 'TailLights') {
            m.emissive.set('#ef4444');
            m.emissiveIntensity = 0.42;
          } else if (m.name === 'Headlights') {
            m.emissive.set('#fef3c7');
            m.emissiveIntensity = 0.22;
            headMat = m;
          }
          child.material = m;
        });
        car.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(car);
        const baseY = -0.02 - box.min.y;
        car.position.set(spec.x, baseY, spec.z);
        root.add(car);
        state.loadedRoots.push(car);

        const cShad = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 4.9), shadowMat);
        cShad.rotation.x = -Math.PI * 0.5;
        cShad.position.set(spec.x, -0.012, spec.z);
        root.add(cShad);

        if (idx === 0) {
          state.commuteCar = {
            car,
            shadow: cShad,
            headMat,
            baseX: spec.x,
            baseY,
            baseZ: spec.z,
            baseRotY: spec.rotY,
          };
        }
      });
    },
    undefined,
    () => {}
  );

  // マテリアル登録（外装用）
  batch.registerMaterial('ext_conc', concreteMat);
  batch.registerMaterial('ext_steel', steelDarkMat);
  batch.registerMaterial('ext_alum', alumMat);
  batch.registerMaterial('ext_tile', facadeTileMat);

  return {
    setCommuteCarProgress(p) {
      const cc = state.commuteCar;
      if (!cc) return null;
      if (p === null || p === undefined) {
        cc.car.position.set(cc.baseX, cc.baseY, cc.baseZ);
        cc.car.rotation.y = cc.baseRotY;
        cc.shadow.position.set(cc.baseX, -0.012, cc.baseZ);
        cc.shadow.rotation.z = 0;
        if (cc.headMat) cc.headMat.emissiveIntensity = 0.22;
        return { x: cc.baseX, y: cc.baseY, z: cc.baseZ, rotY: cc.baseRotY };
      }
      const k = Math.max(0, Math.min(1, p));
      let x = cc.baseX;
      let z = cc.baseZ;
      let rotY = cc.baseRotY;
      if (k < 0.28) {
        // 停車中でヘッドライト点灯・暖機
        if (cc.headMat) cc.headMat.emissiveIntensity = k < 0.08 ? 0.22 : 1.6;
      } else if (k < 0.58) {
        // 駐車場からバックで道路(z=16.9)へ出て右折体勢
        const t = (k - 0.28) / 0.30;
        const e = t * t * (3 - 2 * t);
        x = cc.baseX + e * 3.8;
        z = cc.baseZ + e * 6.85;
        rotY = Math.PI - e * Math.PI * 0.5;
        if (cc.headMat) cc.headMat.emissiveIntensity = 1.65;
      } else {
        // 美原小学校前の幹線道路（+X方向）へ加速して帰宅！
        const t = (k - 0.58) / 0.42;
        const e = t * (0.45 + 0.55 * t);
        x = cc.baseX + 3.8 + e * 62.0;
        z = 16.9;
        rotY = Math.PI * 0.5;
        if (cc.headMat) cc.headMat.emissiveIntensity = 1.65;
      }
      cc.car.position.set(x, cc.baseY, z);
      cc.car.rotation.y = rotY;
      cc.shadow.position.set(x, -0.012, z);
      cc.shadow.rotation.z = rotY - cc.baseRotY;
      return { x, y: cc.baseY, z, rotY };
    },
    setSkyCenter(x, z, radius) {
      sky.mesh.position.set(x, 0, z);
      if (radius && radius > 0) sky.mesh.scale.setScalar(radius);
    },
    setTimeOfDay(presetId) {
      const p = TIME_PRESETS[presetId] || TIME_PRESETS.evening;
      sky.uniforms.uBg.value.set(p.bg);
      sky.uniforms.uZenith.value.set(p.zenith);
      sky.uniforms.uMid.value.set(p.mid);
      sky.uniforms.uHorizon.value.set(p.horizon);
      sky.uniforms.uSunDir.value.set(...p.sunDir).normalize();
      sky.uniforms.uSunColor.value.set(p.sunColor);
      sky.uniforms.uSunPower.value = p.sunPower;
      sky.uniforms.uStarAlpha.value = p.starAlpha;
      sky.uniforms.uMoonAlpha.value = p.moonAlpha;
      sky.uniforms.uCloudTop.value.set(p.cloudColor);
      sky.uniforms.uCloudBot.value.set(p.cloudEmissive);
      cloudSea.setPreset(p);

      const ls = p.lampScale;
      signFrontMat.emissiveIntensity = 0.14 + 0.60 * ls;
      pylonBoxMat.emissiveIntensity = 0.12 + 0.58 * ls;
      streetLight.intensity = 12.0 * ls;
      avenueLight.intensity = 11.0 * ls;
      poolMat.opacity = 0.66 * ls;
      lampHaloMat.opacity = 0.62 * ls;
      return p;
    },
    setNight(night01) {
      this.setTimeOfDay(night01 > 0.5 ? 'night' : 'evening');
    },
    update(dt, elapsed) {
      sky.uniforms.uTime.value = elapsed || 0;
      cloudSea.update(dt);
      for (const f of state.noboriFlags) {
        f.cloth.rotation.y = Math.sin((elapsed || 0) * 2.2 + f.phase) * 0.14;
      }
      for (const al of state.aviationLights) {
        const blink = Math.sin((elapsed || 0) * 3.1 + al.phase) > 0.2;
        al.mesh.visible = blink;
      }
    },
    dispose() {
      state.disposed = true;
      sky.mat.dispose();
      cloudSea.dispose();
    },
  };
}
