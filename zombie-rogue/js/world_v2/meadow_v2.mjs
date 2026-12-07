// world_v2/meadow_v2.mjs — Golden Reference (watercolor_meadow_sim.html) 100% 忠実移植の
// 3層高密度ストリーミング草原（水彩草タフト＋腰〜胸高の黄金アイボリーススキ穂＋白い野花）。
//
// - 合計 3 ドローコール（meadow / pampas / wildflower 各 1 InstancedMesh）
// - 純粋な THREE.ShaderMaterial（Alpha Test 0.42 厳守・上向き法線 85% ブレンド・
//   広域風の波＋葉先シマー・太陽逆光透過・青紫接地 AO・プレイヤー押し分け・方向性フォグ）
// - 512x512 プロシージャル水彩テクスチャ＋12パスカラーブリード（白フチ・黒ハローゼロ）
// - ワールド座標グリッド決定論ストリーミング（歩いても既存株が一切ズレない）

import { WATER_Y } from '../terrain.mjs?v=96';
import { GLSL_V2_NOISE_AND_FOG } from './palette.mjs?v=114';

const TAU = Math.PI * 2;

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashCell(gx, gz, salt) {
  let n = (Math.imul(gx | 0, 374761393)
    + Math.imul(gz | 0, 668265263)
    + Math.imul((salt | 0) + 1, 974634281)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function valueNoise2D(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hashCell(ix, iz, 71);
  const b = hashCell(ix + 1, iz, 71);
  const c = hashCell(ix, iz + 1, 71);
  const d = hashCell(ix + 1, iz + 1, 71);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// ── エッジカラーブリード（ミップマップ時の白フチ・黒ハローを完全消滅） ──
export function applyColorBleed(canvas, passes = 12) {
  const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx || typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') return;
  const w = canvas.width | 0, h = canvas.height | 0;
  if (w < 3 || h < 3) return;
  let img;
  try { img = ctx.getImageData(0, 0, w, h); } catch { return; }
  const data = img.data;
  const n = w * h;
  const alphaCopy = new Uint8ClampedArray(n);
  const valid = new Uint8Array(n);
  const tempR = new Uint8ClampedArray(n);
  const tempG = new Uint8ClampedArray(n);
  const tempB = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) {
    tempR[i] = data[i * 4];
    tempG[i] = data[i * 4 + 1];
    tempB[i] = data[i * 4 + 2];
    alphaCopy[i] = data[i * 4 + 3];
    if (alphaCopy[i] > 16) valid[i] = 1;
  }
  const nextValid = new Uint8Array(valid);
  const offsets = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (valid[idx]) continue;
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let k = 0; k < 8; k++) {
          const nb = idx + offsets[k];
          if (valid[nb]) { sr += tempR[nb]; sg += tempG[nb]; sb += tempB[nb]; cnt++; }
        }
        if (cnt > 0) {
          tempR[idx] = (sr / cnt) | 0;
          tempG[idx] = (sg / cnt) | 0;
          tempB[idx] = (sb / cnt) | 0;
          nextValid[idx] = 1;
        }
      }
    }
    valid.set(nextValid);
  }
  for (let i = 0; i < n; i++) {
    data[i * 4] = tempR[i];
    data[i * 4 + 1] = tempG[i];
    data[i * 4 + 2] = tempB[i];
    data[i * 4 + 3] = alphaCopy[i];
  }
  ctx.putImageData(img, 0, 0);
}

function makeCanvas(T, painter) {
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  if (!T || typeof T.CanvasTexture !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext && c.getContext('2d');
  if (!ctx) return null;
  painter(ctx);
  applyColorBleed(c, 12);
  const tex = new T.CanvasTexture(c);
  if (typeof T.SRGBColorSpace !== 'undefined') tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// (a) 水彩草原タフト（Golden Reference そのまま）
export function createWatercolorGrassTexture(T) {
  return makeCanvas(T, (ctx) => {
    ctx.clearRect(0, 0, 512, 512);
    const rng = createRng(1042);
    for (let i = 0; i < 46; i++) {
      const baseX = 72 + rng() * 368;
      const baseY = 512;
      const h = 230 + rng() * 245;
      const lean = (rng() - 0.5) * 145 + (baseX - 256) * 0.25;
      const width = 10 + rng() * 14;
      const grad = ctx.createLinearGradient(baseX, baseY, baseX + lean, baseY - h);
      const warmShift = rng();
      grad.addColorStop(0.0, warmShift > 0.5 ? '#4c756c' : '#567c64');
      grad.addColorStop(0.45, warmShift > 0.4 ? '#8eb359' : '#7ba65b');
      grad.addColorStop(0.85, warmShift > 0.35 ? '#d0d972' : '#bccf69');
      grad.addColorStop(1.0, '#efe7a1');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(baseX - width * 0.5, baseY);
      ctx.quadraticCurveTo(baseX + lean * 0.35 - width * 0.28, baseY - h * 0.55, baseX + lean, baseY - h);
      ctx.quadraticCurveTo(baseX + lean * 0.42 + width * 0.32, baseY - h * 0.52, baseX + width * 0.5, baseY);
      ctx.closePath();
      ctx.fill();
    }
  });
}

// (b) 風になびく黄金・アイボリーのススキ穂（Golden Reference そのまま）
export function createPampasReedTexture(T) {
  return makeCanvas(T, (ctx) => {
    ctx.clearRect(0, 0, 512, 512);
    const rng = createRng(2088);
    for (let i = 0; i < 24; i++) {
      const bx = 95 + rng() * 320;
      const h = 210 + rng() * 210;
      const lean = (rng() - 0.4) * 165;
      const w = 6 + rng() * 8;
      const grad = ctx.createLinearGradient(bx, 512, bx + lean, 512 - h);
      grad.addColorStop(0.0, '#5a7865');
      grad.addColorStop(0.55, '#a7b064');
      grad.addColorStop(1.0, '#e6d395');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx - w * 0.5, 512);
      ctx.quadraticCurveTo(bx + lean * 0.4 - w * 0.2, 512 - h * 0.5, bx + lean, 512 - h);
      ctx.quadraticCurveTo(bx + lean * 0.45 + w * 0.25, 512 - h * 0.48, bx + w * 0.5, 512);
      ctx.closePath();
      ctx.fill();
    }
    const plumes = [
      { bx: 155, topX: 115, topY: 95, len: 165 },
      { bx: 215, topX: 200, topY: 42, len: 195 },
      { bx: 270, topX: 295, topY: 34, len: 205 },
      { bx: 330, topX: 382, topY: 78, len: 175 },
      { bx: 245, topX: 252, topY: 115, len: 150 },
    ];
    for (const pl of plumes) {
      ctx.strokeStyle = '#9aa060';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(pl.bx, 512);
      ctx.quadraticCurveTo((pl.bx + pl.topX) * 0.5, 310, pl.topX, pl.topY + pl.len * 0.75);
      ctx.stroke();
      const steps = 38;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const px = pl.topX + (pl.bx - pl.topX) * (t * 0.22);
        const py = pl.topY + t * pl.len;
        const spread = Math.sin(t * Math.PI) * 34 + 6;
        for (let side = -1; side <= 1; side += 2) {
          const ang = (side * (0.35 + rng() * 0.45)) - Math.PI * 0.5;
          const fl = spread * (0.7 + rng() * 0.55);
          ctx.strokeStyle = t < 0.45 ? '#fff8df' : (t < 0.78 ? '#f3dfa5' : '#d8b775');
          ctx.lineWidth = 4.2 + rng() * 3.0;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.quadraticCurveTo(
            px + Math.cos(ang) * fl * 0.6,
            py + Math.sin(ang) * fl * 0.5 - 6,
            px + Math.cos(ang) * fl,
            py + Math.sin(ang) * fl - 12,
          );
          ctx.stroke();
        }
      }
    }
  });
}

// (c) 可憐な白い野花クラスター（Golden Reference そのまま）
export function createWildflowerTexture(T) {
  return makeCanvas(T, (ctx) => {
    ctx.clearRect(0, 0, 512, 512);
    const rng = createRng(3099);
    const tips = [];
    for (let i = 0; i < 28; i++) {
      const bx = 85 + rng() * 342;
      const h = 190 + rng() * 255;
      const lean = (rng() - 0.5) * 150;
      const tx = bx + lean;
      const ty = 512 - h;
      const grad = ctx.createLinearGradient(bx, 512, tx, ty);
      grad.addColorStop(0.0, '#4d736e');
      grad.addColorStop(0.6, '#7ea35f');
      grad.addColorStop(1.0, '#b9cc6e');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 5 + rng() * 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, 512);
      ctx.quadraticCurveTo(bx + lean * 0.35, 512 - h * 0.52, tx, ty);
      ctx.stroke();
      if (i < 22) tips.push({ x: tx, y: ty, s: 0.7 + rng() * 0.7 });
    }
    for (const tip of tips) {
      const r = 11 * tip.s;
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * TAU + rng() * 0.4;
        ctx.fillStyle = rng() > 0.25 ? '#fffdf5' : '#f7f1d7';
        ctx.beginPath();
        ctx.ellipse(
          tip.x + Math.cos(ang) * r * 0.65,
          tip.y + Math.sin(ang) * r * 0.65,
          r * 0.58, r * 0.42, ang, 0, TAU,
        );
        ctx.fill();
      }
      ctx.fillStyle = '#e8c45e';
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, r * 0.32, 0, TAU);
      ctx.fill();
    }
  });
}

// ── 直立3枚交差クロスカード（createUprightClumpGeometry 100% そのまま） ──
export function createUprightClumpGeometry(T, width = 1.0, height = 1.0) {
  const planes = [];
  for (let f = 0; f < 3; f++) {
    const ang = (f / 3) * Math.PI;
    const pGeo = new T.PlaneGeometry(width, height, 1, 3);
    pGeo.translate(0, height * 0.5 - 0.04, 0);
    const pos = pGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      const t = Math.max(0, py / height);
      const bendZ = t * t * 0.14 * (f % 2 === 0 ? 1 : -1);
      pos.setZ(i, pos.getZ(i) + bendZ);
    }
    pGeo.rotateY(ang);
    planes.push(pGeo);
  }
  let totalVerts = 0, totalIdx = 0;
  for (const g of planes) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint16Array(totalIdx);
  let vOff = 0, iOff = 0;
  for (const g of planes) {
    g.computeVertexNormals();
    positions.set(g.attributes.position.array, vOff * 3);
    normals.set(g.attributes.normal.array, vOff * 3);
    uvs.set(g.attributes.uv.array, vOff * 2);
    const idx = g.index.array;
    for (let k = 0; k < idx.length; k++) indices[iOff + k] = idx[k] + vOff;
    vOff += g.attributes.position.count;
    iOff += idx.length;
    g.dispose();
  }
  const merged = new T.BufferGeometry();
  merged.setAttribute('position', new T.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new T.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  merged.setIndex(new T.BufferAttribute(indices, 1));
  return merged;
}

// ── Golden Reference ShaderMaterial（Alpha Test 厳守・上向き法線・風の波・逆光透過・青紫接地AO）──
export function createGrassShaderMaterial(T, tex, uniforms, opts = {}) {
  const {
    swayAmp = 0.22,
    tipGlow = 0.30,
    rootAoStrength = 0.52,
    isReed = false,
    ringRadius = 36.0,
  } = opts;
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      ...uniforms,
      uMap: { value: tex },
      uSwayAmp: { value: swayAmp },
      uTipGlow: { value: tipGlow },
      uRootAo: { value: rootAoStrength },
      uIsReed: { value: isReed ? 1.0 : 0.0 },
      uRingCenter: { value: new T.Vector3(0, 0, 0) },
      uRingRadius: { value: ringRadius },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColorVar;
      attribute float aPhase;

      uniform float uTime;
      uniform float uWindStrength;
      uniform float uSwayAmp;
      uniform vec3 uPlayerPos;
      uniform vec3 uRingCenter;
      uniform float uRingRadius;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vColorVar;
      varying float vWindWave;

      void main() {
        vUv = uv;
        vColorVar = aColorVar;

        vec3 localPos = position;
        #ifdef USE_INSTANCING
          vec4 worldBase = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float ringFade = 1.0 - smoothstep(uRingRadius * 0.74, uRingRadius, length(worldBase.xz - uRingCenter.xz));
          localPos.y *= ringFade;
          vec4 wp = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 worldBase = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 wp = modelMatrix * vec4(localPos, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
        #endif

        float bendFactor = uv.y * uv.y;
        float waveCoord = dot(worldBase.xz, vec2(0.14, 0.11)) - uTime * 1.35;
        float gust = sin(waveCoord) * 0.55 + sin(waveCoord * 2.1 + 1.4) * 0.30 + sin(uTime * 2.4 + aPhase) * 0.15;
        float windDisp = (gust * 0.65 + 0.35) * uSwayAmp * uWindStrength * bendFactor;
        wp.x += windDisp * 0.92;
        wp.z += windDisp * 0.42;
        wp.y -= abs(windDisp) * 0.18;

        vec2 toGrass = wp.xz - uPlayerPos.xz;
        float pDist = length(toGrass);
        float push = (1.0 - smoothstep(0.15, 1.25, pDist)) * bendFactor;
        vec2 pushDir = pDist > 0.001 ? (toGrass / pDist) : vec2(1.0, 0.0);
        wp.xz += pushDir * push * 0.55;
        wp.y -= push * 0.18;

        vWorldPos = wp.xyz;
        vWindWave = clamp(gust * 0.5 + 0.5, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uShadowTint;
      uniform float uShadowTintStrength;
      uniform vec3 uFogWarmColor;
      uniform vec3 uFogCoolColor;
      uniform float uFogDensity;
      uniform float uTipGlow;
      uniform float uRootAo;
      uniform float uIsReed;
      uniform float uNight;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vColorVar;
      varying float vWindWave;
      ${GLSL_V2_NOISE_AND_FOG}

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.42) discard;

        float dayK = 1.0 - clamp(uNight, 0.0, 1.0) * 0.82;
        vec3 upN = normalize(mix(vNormalW, vec3(0.0, 1.0, 0.0), 0.85));
        float sunAmt = dot(upN, uSunDir) * 0.35 + 0.65;

        vec3 baseCol = tex.rgb * vColorVar * sunAmt * (0.28 + 0.90 * dayK);

        float shimmer = smoothstep(0.45, 0.95, vWindWave) * smoothstep(0.35, 1.0, vUv.y);
        baseCol += mix(vec3(0.16, 0.18, 0.04), vec3(0.26, 0.22, 0.10), uIsReed) * shimmer * dayK;

        vec3 V = normalize(cameraPosition - vWorldPos);
        float backLight = pow(max(dot(-V, uSunDir), 0.0), 2.2) * 0.65 + 0.35;
        baseCol += uSunColor * backLight * smoothstep(0.28, 1.0, vUv.y) * uTipGlow * dayK;

        float rootMask = 1.0 - smoothstep(0.0, 0.46, vUv.y);
        vec3 rootShadowCol = mix(baseCol * 0.58, uShadowTint * 0.42 * dayK + baseCol * 0.32, 0.65 * uShadowTintStrength);
        vec3 col = mix(baseCol, rootShadowCol, rootMask * uRootAo);

        col = applyAtmosphericFog(col, vWorldPos, cameraPosition, uSunDir, uFogWarmColor, uFogCoolColor, uFogDensity, uNight);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// ── プレイヤー追従・3層高密度ストリーミング草原（合計 3 ドローコール） ──
export function createWorldV2Meadow(T, parent, uniforms, opts = {}) {
  if (!T || typeof T.InstancedMesh !== 'function' || typeof T.ShaderMaterial !== 'function') {
    return { root: null, meshes: [], update() {}, dispose() {} };
  }
  const terrain = opts.terrain || null;
  const pond = opts.pond || null;
  const lakes = Array.isArray(opts.lakes) ? opts.lakes : [];
  const waterwayTest = typeof opts.waterwayTest === 'function' ? opts.waterwayTest : null;
  const safehouseBounds = opts.safehouseBounds || null;
  const half = Number.isFinite(opts.half) ? opts.half : 600;
  const radius = Number.isFinite(opts.radius) ? opts.radius : 36;

  const grassTex = createWatercolorGrassTexture(T);
  const pampasTex = createPampasReedTexture(T);
  const flowerTex = createWildflowerTexture(T);
  if (!grassTex || !pampasTex || !flowerTex) {
    return { root: null, meshes: [], update() {}, dispose() {} };
  }

  const root = new T.Group();
  root.name = 'world_v2_meadow';
  if (parent && typeof parent.add === 'function') parent.add(root);

  const grassGeo = createUprightClumpGeometry(T, 1.08, 0.72);
  const reedGeo = createUprightClumpGeometry(T, 1.16, 1.04);
  const flowerGeo = createUprightClumpGeometry(T, 0.96, 0.66);

  const grassMat = createGrassShaderMaterial(T, grassTex, uniforms, { swayAmp: 0.22, tipGlow: 0.30, rootAoStrength: 0.52, isReed: false, ringRadius: radius });
  const reedMat = createGrassShaderMaterial(T, pampasTex, uniforms, { swayAmp: 0.34, tipGlow: 0.44, rootAoStrength: 0.44, isReed: true, ringRadius: radius });
  const flowerMat = createGrassShaderMaterial(T, flowerTex, uniforms, { swayAmp: 0.24, tipGlow: 0.26, rootAoStrength: 0.48, isReed: false, ringRadius: radius });

  const layers = [
    {
      name: 'meadow', geo: grassGeo, mat: grassMat, maxCount: 2800, cell: 0.92, salt: 11,
      accept(x, z, r1) {
        const clump = valueNoise2D(x * 0.10, z * 0.10);
        return !(clump < 0.16 && r1 < 0.70);
      },
      scale(r1, r2) {
        const s = 0.80 + r1 * 0.65;
        return [s * (0.92 + r2 * 0.32), s * (0.82 + r2 * 0.46)];
      },
      tint(r1, r2) { return [0.92 + r1 * 0.22, 0.96 + r2 * 0.14, 0.88 + r1 * 0.16]; },
    },
    {
      name: 'pampas', geo: reedGeo, mat: reedMat, maxCount: 1600, cell: 1.22, salt: 29,
      accept(x, z, r1) {
        const band = valueNoise2D(x * 0.085 + 5.1, z * 0.085 - 2.3);
        return band > 0.36 || r1 > 0.72;
      },
      scale(r1, r2) {
        const s = 0.78 + r1 * 0.42;
        return [s * (0.90 + r2 * 0.28), s * (0.82 + r2 * 0.34)];
      },
      tint(r1, r2) { return [1.0 + r1 * 0.10, 0.98 + r2 * 0.08, 0.93 + r1 * 0.08]; },
    },
    {
      name: 'flowers', geo: flowerGeo, mat: flowerMat, maxCount: 950, cell: 1.55, salt: 53,
      accept(x, z, r1) {
        const patch = valueNoise2D(x * 0.14 - 4.0, z * 0.14 + 7.0);
        return patch > 0.36 && r1 < 0.72;
      },
      scale(r1, r2) {
        const s = 0.76 + r1 * 0.52;
        return [s, s * (0.85 + r2 * 0.32)];
      },
      tint() { return [1.02, 1.02, 1.0]; },
    },
  ];

  const meshes = [];
  for (const L of layers) {
    const mesh = new T.InstancedMesh(L.geo, L.mat, L.maxCount);
    mesh.name = `world_v2_${L.name}`;
    mesh.frustumCulled = false;
    L.colorVars = new Float32Array(L.maxCount * 3);
    L.phases = new Float32Array(L.maxCount);
    L.colorAttr = new T.InstancedBufferAttribute(L.colorVars, 3);
    L.phaseAttr = new T.InstancedBufferAttribute(L.phases, 1);
    L.geo.setAttribute('aColorVar', L.colorAttr);
    L.geo.setAttribute('aPhase', L.phaseAttr);
    mesh.count = 0;
    L.mesh = mesh;
    root.add(mesh);
    meshes.push(mesh);
  }

  function isExcluded(x, z) {
    if (Math.abs(x) > half - 2 || Math.abs(z) > half - 2) return true;
    if (safehouseBounds) {
      const b = safehouseBounds;
      if (x >= b.x0 - 0.8 && x <= b.x1 + 0.8 && z >= b.z0 - 0.8 && z <= b.z1 + 0.8) return true;
    }
    if (waterwayTest && waterwayTest(x, z, 0.85)) return true;
    if (pond) {
      const dx = (x - pond.x) / (pond.rx + 0.8), dz = (z - pond.z) / (pond.rz + 0.8);
      if (dx * dx + dz * dz < 1) return true;
    }
    for (let i = 0; i < lakes.length; i++) {
      const l = lakes[i];
      const dx = (x - l.x) / (l.rx + 1.0), dz = (z - l.z) / (l.rz + 1.0);
      if (dx * dx + dz * dz < 1) return true;
    }
    if (terrain) {
      if (typeof terrain.roadDistance === 'function' && terrain.roadDistance(x, z) < 4.4) return true;
      if (Array.isArray(terrain.pads)) {
        for (let i = 0; i < terrain.pads.length; i++) {
          const p = terrain.pads[i];
          if (!p) continue;
          if (p.shape === 'rect') {
            const hw = (p.hw ?? (p.w || 0) * 0.5) + 0.6;
            const hd = (p.hd ?? (p.d || 0) * 0.5) + 0.6;
            if (Math.abs(x - p.x) < hw && Math.abs(z - p.z) < hd) return true;
          } else {
            const r = (p.r ?? (p.w || 0) * 0.5) + 0.6;
            const dx = x - p.x, dz = z - p.z;
            if (dx * dx + dz * dz < r * r) return true;
          }
        }
      }
      const y = typeof terrain.heightAt === 'function' ? terrain.heightAt(x, z) : 0;
      if (y < WATER_Y + 0.12) return true;
      if (typeof terrain.normalAt === 'function') {
        const n = terrain.normalAt(x, z);
        if (n && n.slope > 0.68) return true;
      }
    }
    return false;
  }

  const dummy = new T.Object3D();
  let lastX = 1e9, lastZ = 1e9;
  let alive = true;

  function rebuild(cx, cz) {
    lastX = cx;
    lastZ = cz;
    const r2 = radius * radius;
    for (const L of layers) {
      L.mat.uniforms.uRingCenter.value.set(cx, 0, cz);
      const cell = L.cell;
      const gx0 = Math.floor((cx - radius) / cell);
      const gx1 = Math.ceil((cx + radius) / cell);
      const gz0 = Math.floor((cz - radius) / cell);
      const gz1 = Math.ceil((cz + radius) / cell);
      let count = 0;
      for (let gz = gz0; gz <= gz1 && count < L.maxCount; gz++) {
        for (let gx = gx0; gx <= gx1 && count < L.maxCount; gx++) {
          const r1 = hashCell(gx, gz, L.salt);
          const r2v = hashCell(gx, gz, L.salt + 1);
          const x = (gx + 0.12 + r1 * 0.76) * cell;
          const z = (gz + 0.12 + r2v * 0.76) * cell;
          const dx = x - cx, dz = z - cz;
          if (dx * dx + dz * dz > r2) continue;
          if (!L.accept(x, z, r1)) continue;
          if (isExcluded(x, z)) continue;
          const y = terrain && typeof terrain.heightAt === 'function' ? terrain.heightAt(x, z) : 0;
          const [sxz, sy] = L.scale(hashCell(gx, gz, L.salt + 2), hashCell(gx, gz, L.salt + 3));
          const yaw = hashCell(gx, gz, L.salt + 4) * TAU;
          const tiltX = (hashCell(gx, gz, L.salt + 5) - 0.5) * 0.14;
          const tiltZ = (hashCell(gx, gz, L.salt + 6) - 0.5) * 0.14;
          dummy.position.set(x, y, z);
          dummy.rotation.set(tiltX, yaw, tiltZ);
          dummy.scale.set(sxz, sy, sxz);
          dummy.updateMatrix();
          L.mesh.setMatrixAt(count, dummy.matrix);
          const t = L.tint(r1, r2v);
          L.colorVars[count * 3] = t[0];
          L.colorVars[count * 3 + 1] = t[1];
          L.colorVars[count * 3 + 2] = t[2];
          L.phases[count] = yaw;
          count++;
        }
      }
      L.mesh.count = count;
      L.mesh.instanceMatrix.needsUpdate = true;
      L.colorAttr.needsUpdate = true;
      L.phaseAttr.needsUpdate = true;
    }
  }

  rebuild(0, 0);

  return {
    root,
    meshes,
    update(playerPos) {
      if (!alive || !playerPos) return;
      const px = Number.isFinite(playerPos.x) ? playerPos.x : lastX;
      const pz = Number.isFinite(playerPos.z) ? playerPos.z : lastZ;
      const dx = px - lastX, dz = pz - lastZ;
      if (dx * dx + dz * dz >= 2.5 * 2.5) rebuild(px, pz);
    },
    dispose() {
      if (!alive) return;
      alive = false;
      root.removeFromParent?.();
      for (const L of layers) {
        L.mesh.dispose?.();
        L.geo.dispose();
        L.mat.dispose();
      }
      grassTex.dispose();
      pampasTex.dispose();
      flowerTex.dispose();
    },
  };
}
