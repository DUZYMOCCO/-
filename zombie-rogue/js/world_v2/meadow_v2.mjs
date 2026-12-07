// world_v2/meadow_v2.mjs — Golden Reference (watercolor_meadow_sim.html) 100% 忠実移植の
// 3層高密度ストリーミング草原（水彩草タフト＋腰〜胸高の黄金アイボリーススキ穂＋白い野花）。
//
// - 合計 3 ドローコール（meadow / pampas / wildflower 各 1 InstancedMesh）
// - 純粋な THREE.ShaderMaterial（Alpha Test 0.42 厳守・上向き法線 85% ブレンド・
//   広域風の波＋葉先シマー・太陽逆光透過・青紫接地 AO・プレイヤー押し分け・方向性フォグ）
// - 512x512 プロシージャル水彩テクスチャ＋12パスカラーブリード（白フチ・黒ハローゼロ）
// - ワールド座標グリッド決定論ストリーミング（歩いても既存株が一切ズレない）

import { WATER_Y } from '../terrain.mjs?v=96';
import { GLSL_V2_NOISE_AND_FOG } from './palette.mjs?v=118';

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

// ── 高速フロンティア方式エッジカラーブリード（起動時ヒッチゼロ・数msで完了） ──
// 全ピクセルを12回走査する代わりに、境界ピクセルだけを Int32Array キューで 5 パス拡張する。
export function applyColorBleed(canvas, passes = 5) {
  const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx || typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') return;
  const w = canvas.width | 0, h = canvas.height | 0;
  if (w < 3 || h < 3) return;
  let img;
  try { img = ctx.getImageData(0, 0, w, h); } catch { return; }
  const data = img.data;
  const n = w * h;
  const valid = new Uint8Array(n);
  const queued = new Uint8Array(n);
  let frontier = new Int32Array(n);
  let nextFrontier = new Int32Array(n);
  let fLen = 0;

  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] > 16) valid[i] = 1;
  }
  const offsets = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  // 初期フロンティア：不透明ピクセルに隣接する透明ピクセルだけを収集
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      if (valid[idx]) continue;
      if (valid[idx - 1] || valid[idx + 1] || valid[idx - w] || valid[idx + w]) {
        frontier[fLen++] = idx;
        queued[idx] = 1;
      }
    }
  }

  for (let pass = 0; pass < passes && fLen > 0; pass++) {
    let nLen = 0;
    for (let i = 0; i < fLen; i++) {
      const idx = frontier[i];
      let sr = 0, sg = 0, sb = 0, cnt = 0;
      for (let k = 0; k < 8; k++) {
        const nb = idx + offsets[k];
        if (valid[nb]) {
          const o = nb * 4;
          sr += data[o]; sg += data[o + 1]; sb += data[o + 2];
          cnt++;
        }
      }
      if (cnt > 0) {
        const o = idx * 4;
        data[o] = (sr / cnt) | 0;
        data[o + 1] = (sg / cnt) | 0;
        data[o + 2] = (sb / cnt) | 0;
        // 次パス用に隣接の未処理透明ピクセルを積む
        const x = idx % w, y = (idx / w) | 0;
        if (x > 1 && x < w - 2 && y > 1 && y < h - 2) {
          for (let k = 0; k < 4; k++) {
            const nb = idx + offsets[k];
            if (!valid[nb] && !queued[nb]) {
              queued[nb] = 1;
              nextFrontier[nLen++] = nb;
            }
          }
        }
      }
    }
    for (let i = 0; i < fLen; i++) valid[frontier[i]] = 1;
    const tmp = frontier; frontier = nextFrontier; nextFrontier = tmp;
    fLen = nLen;
  }
  ctx.putImageData(img, 0, 0);
}

function makeCanvas(T, painter) {
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  if (!T || typeof T.CanvasTexture !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext && c.getContext('2d');
  if (!ctx) return null;
  ctx.scale(0.5, 0.5);
  painter(ctx);
  applyColorBleed(c, 5);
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
      grad.addColorStop(0.0, warmShift > 0.5 ? '#355c66' : '#3e665c');
      grad.addColorStop(0.42, warmShift > 0.4 ? '#83ac52' : '#6f9b54');
      grad.addColorStop(0.84, warmShift > 0.35 ? '#d4de74' : '#c0d468');
      grad.addColorStop(1.0, '#f4eb9e');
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

        float nightK = clamp(uNight, 0.0, 1.0);
        float dayK = 1.0 - nightK;
        vec3 upN = normalize(mix(vNormalW, vec3(0.0, 1.0, 0.0), 0.85));
        float sunAmt = dot(upN, uSunDir) * 0.35 + 0.65;

        // リニア空間：昼は 1.18 倍で明るく、夜は月明かり下 0.055 倍＋青銀ティントへ自然に落とす
        float lightMul = mix(0.055, 1.18, pow(dayK, 1.15));
        vec3 nightTint = mix(vec3(1.0), vec3(0.46, 0.58, 0.88), nightK * 0.85);
        vec3 baseCol = tex.rgb * vColorVar * sunAmt * lightMul * nightTint;

        float shimmer = smoothstep(0.45, 0.95, vWindWave) * smoothstep(0.35, 1.0, vUv.y);
        baseCol += mix(vec3(0.16, 0.18, 0.04), vec3(0.26, 0.22, 0.10), uIsReed) * shimmer * dayK * dayK;

        vec3 V = normalize(cameraPosition - vWorldPos);
        float backLight = pow(max(dot(-V, uSunDir), 0.0), 2.2) * 0.65 + 0.35;
        baseCol += uSunColor * backLight * smoothstep(0.28, 1.0, vUv.y) * uTipGlow * dayK * dayK;

        float rootMask = 1.0 - smoothstep(0.0, 0.46, vUv.y);
        vec3 rootShadowCol = mix(baseCol * 0.58, uShadowTint * 0.42 * dayK * dayK + baseCol * 0.32, 0.65 * uShadowTintStrength);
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

  const grassMat = createGrassShaderMaterial(T, grassTex, uniforms, { swayAmp: 0.22, tipGlow: 0.32, rootAoStrength: 0.62, isReed: false, ringRadius: radius });
  const reedMat = createGrassShaderMaterial(T, pampasTex, uniforms, { swayAmp: 0.34, tipGlow: 0.46, rootAoStrength: 0.52, isReed: true, ringRadius: radius });
  const flowerMat = createGrassShaderMaterial(T, flowerTex, uniforms, { swayAmp: 0.24, tipGlow: 0.28, rootAoStrength: 0.56, isReed: false, ringRadius: radius });

  const layers = [
    {
      name: 'meadow', geo: grassGeo, mat: grassMat, maxCount: 2000, cell: 0.98, salt: 11,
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
      name: 'pampas', geo: reedGeo, mat: reedMat, maxCount: 1200, cell: 1.28, salt: 29,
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
      name: 'flowers', geo: flowerGeo, mat: flowerMat, maxCount: 650, cell: 1.65, salt: 53,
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
    if (T.DynamicDrawUsage !== undefined && mesh.instanceMatrix?.setUsage) {
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    }
    L.colorVars = new Float32Array(L.maxCount * 3);
    L.phases = new Float32Array(L.maxCount);
    L.colorAttr = new T.InstancedBufferAttribute(L.colorVars, 3);
    L.phaseAttr = new T.InstancedBufferAttribute(L.phases, 1);
    if (T.DynamicDrawUsage !== undefined) {
      L.colorAttr.setUsage?.(T.DynamicDrawUsage);
      L.phaseAttr.setUsage?.(T.DynamicDrawUsage);
    }
    L.geo.setAttribute('aColorVar', L.colorAttr);
    L.geo.setAttribute('aPhase', L.phaseAttr);
    mesh.count = 0;
    L.mesh = mesh;
    root.add(mesh);
    meshes.push(mesh);
  }

  // パッドは各リビルド時に近傍だけ抽出して O(1) に近づける
  const allPads = Array.isArray(terrain?.pads) ? terrain.pads : [];
  let nearPads = [];
  function collectNearPads(cx, cz) {
    nearPads = [];
    const lim = radius + 24;
    for (let i = 0; i < allPads.length; i++) {
      const p = allPads[i];
      if (!p) continue;
      if (Math.abs(p.x - cx) <= lim && Math.abs(p.z - cz) <= lim) nearPads.push(p);
    }
  }

  const hasRoadDist = terrain && typeof terrain.roadDistance === 'function';
  const hasHeightAt = terrain && typeof terrain.heightAt === 'function';
  const bSh = safehouseBounds;

  function sampleHeightOrExclude(x, z) {
    if (Math.abs(x) > half - 2 || Math.abs(z) > half - 2) return NaN;
    if (bSh && x >= bSh.x0 - 0.8 && x <= bSh.x1 + 0.8 && z >= bSh.z0 - 0.8 && z <= bSh.z1 + 0.8) return NaN;
    if (waterwayTest && waterwayTest(x, z, 0.85)) return NaN;
    if (pond) {
      const dx = (x - pond.x) / (pond.rx + 0.8), dz = (z - pond.z) / (pond.rz + 0.8);
      if (dx * dx + dz * dz < 1) return NaN;
    }
    for (let i = 0; i < lakes.length; i++) {
      const l = lakes[i];
      const dx = (x - l.x) / (l.rx + 1.0), dz = (z - l.z) / (l.rz + 1.0);
      if (dx * dx + dz * dz < 1) return NaN;
    }
    if (hasRoadDist && terrain.roadDistance(x, z) < 4.4) return NaN;
    for (let i = 0; i < nearPads.length; i++) {
      const p = nearPads[i];
      if (p.shape === 'rect') {
        const hw = (p.hw ?? (p.w || 0) * 0.5) + 0.6;
        const hd = (p.hd ?? (p.d || 0) * 0.5) + 0.6;
        if (Math.abs(x - p.x) < hw && Math.abs(z - p.z) < hd) return NaN;
      } else {
        const r = (p.r ?? (p.w || 0) * 0.5) + 0.6;
        const dx = x - p.x, dz = z - p.z;
        if (dx * dx + dz * dz < r * r) return NaN;
      }
    }
    const y = hasHeightAt ? terrain.heightAt(x, z) : 0;
    if (y < WATER_Y + 0.12) return NaN;
    return y;
  }

  let lastX = 1e9, lastZ = 1e9;
  let pendingLayer = -1;
  let targetX = 0, targetZ = 0;
  let alive = true;

  // 1レイヤー分だけを高速再構築（4x4行列を直接書き込み・Object3D計算ゼロ）
  function rebuildLayer(L, cx, cz) {
    L.mat.uniforms.uRingCenter.value.set(cx, 0, cz);
    const cell = L.cell;
    const r2 = radius * radius;
    const gx0 = Math.floor((cx - radius) / cell);
    const gx1 = Math.ceil((cx + radius) / cell);
    const gz0 = Math.floor((cz - radius) / cell);
    const gz1 = Math.ceil((cz + radius) / cell);
    const matArr = L.mesh.instanceMatrix.array;
    const colArr = L.colorVars;
    const phArr = L.phases;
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
        const y = sampleHeightOrExclude(x, z);
        if (y !== y) continue; // NaN = excluded
        const [sxz, sy] = L.scale(hashCell(gx, gz, L.salt + 2), hashCell(gx, gz, L.salt + 3));
        const yaw = hashCell(gx, gz, L.salt + 4) * TAU;
        const cy = Math.cos(yaw), siny = Math.sin(yaw);
        const o = count * 16;
        matArr[o] = cy * sxz;     matArr[o + 1] = 0;   matArr[o + 2] = -siny * sxz; matArr[o + 3] = 0;
        matArr[o + 4] = 0;        matArr[o + 5] = sy;  matArr[o + 6] = 0;           matArr[o + 7] = 0;
        matArr[o + 8] = siny * sxz; matArr[o + 9] = 0; matArr[o + 10] = cy * sxz;   matArr[o + 11] = 0;
        matArr[o + 12] = x;       matArr[o + 13] = y;  matArr[o + 14] = z;          matArr[o + 15] = 1;
        const t = L.tint(r1, r2v);
        const c3 = count * 3;
        colArr[c3] = t[0]; colArr[c3 + 1] = t[1]; colArr[c3 + 2] = t[2];
        phArr[count] = yaw;
        count++;
      }
    }
    L.mesh.count = count;
    L.mesh.instanceMatrix.needsUpdate = true;
    L.colorAttr.needsUpdate = true;
    L.phaseAttr.needsUpdate = true;
  }

  // 初回のみ全層を原点で構築
  collectNearPads(0, 0);
  lastX = 0; lastZ = 0;
  for (let i = 0; i < layers.length; i++) rebuildLayer(layers[i], 0, 0);

  return {
    root,
    meshes,
    update(playerPos) {
      if (!alive || !playerPos) return;
      // 3層を1フレーム1層ずつ分散再構築（移動中のカクつきを完全解消）
      if (pendingLayer >= 0) {
        rebuildLayer(layers[pendingLayer], targetX, targetZ);
        pendingLayer++;
        if (pendingLayer >= layers.length) pendingLayer = -1;
        return;
      }
      const px = Number.isFinite(playerPos.x) ? playerPos.x : lastX;
      const pz = Number.isFinite(playerPos.z) ? playerPos.z : lastZ;
      const dx = px - lastX, dz = pz - lastZ;
      if (dx * dx + dz * dz >= 5.5 * 5.5) {
        lastX = px; lastZ = pz;
        targetX = px; targetZ = pz;
        collectNearPads(px, pz);
        rebuildLayer(layers[0], targetX, targetZ);
        pendingLayer = 1;
      }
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
