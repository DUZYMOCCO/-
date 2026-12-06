// 連続ハイトフィールド地形メッシュ（1ドローコール・プレイヤー追従マルチ解像度）＋
// 起伏に追従する外周ハイウェイリボン（1ドローコール）。
// モバイル予算内で「足元の側溝・段差のキレ（1.5m刻み）」と「600m先の山稜」を両立する。

import { applyHeightFog } from './render_profile.mjs?v=41';

// 1D 軸オフセット表（対称・123頂点 → 15,129頂点 / 1ドローコール）
// プレイヤー周囲 ±48m は 1.5m 刻み、±120m は 6m、±264m は 18m、±696m は 48m。
function buildAxisOffsets() {
  const pos = [0];
  let cur = 0;
  for (let i = 0; i < 32; i++) { cur += 1.5; pos.push(cur); }  // 48m
  for (let i = 0; i < 12; i++) { cur += 6.0; pos.push(cur); }  // 120m
  for (let i = 0; i < 8; i++)  { cur += 18.0; pos.push(cur); } // 264m
  for (let i = 0; i < 9; i++)  { cur += 48.0; pos.push(cur); } // 696m
  const neg = pos.slice(1).reverse().map((v) => -v);
  return Float32Array.from([...neg, ...pos]);
}

// シームレスな土・草・砂利の微細ディテールテクスチャ（DOM canvas 不要の DataTexture）
function makeTerrainDetailTexture(T) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let s = 0x4a2f91;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = Math.sin((x / size) * Math.PI * 8) * Math.cos((y / size) * Math.PI * 8);
      const b = Math.sin(((x + y) / size) * Math.PI * 16);
      const speck = (rnd() - 0.5) * 32;
      const pebble = rnd() < 0.035 ? (rnd() < 0.5 ? -26 : 22) : 0;
      const v = Math.max(155, Math.min(255, Math.round(224 + a * 10 + b * 6 + speck + pebble)));
      const i = (y * size + x) * 4;
      data[i] = v;
      data[i + 1] = Math.min(255, v + 3);
      data[i + 2] = Math.max(140, v - 5);
      data[i + 3] = 255;
    }
  }
  const tex = new T.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// 外周ハイウェイ（r > 96m）の起伏追従リボンメッシュ（アスファルト＋肩＋白破線を1メッシュに統合）
function buildOuterHighwayRibbon(T, highways, terrain) {
  if (!Array.isArray(highways) || !highways.length) return null;
  const pos = [], nor = [], col = [], idx = [];
  const halfW = 5.0;
  const cross = [-halfW, -0.35, 0.35, halfW];

  for (const route of highways) {
    const pts = route.points || [];
    const segCount = route.closed ? pts.length : pts.length - 1;
    for (let s = 0; s < segCount; s++) {
      const [ax, az] = pts[s];
      const [bx, bz] = pts[(s + 1) % pts.length];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1) continue;
      const ux = dx / len, uz = dz / len;
      const rx = -uz, rz = ux;
      const steps = Math.max(2, Math.ceil(len / 4.0));
      let prevRow = null;

      for (let i = 0; i <= steps; i++) {
        const d = (i / steps) * len;
        const cx = ax + ux * d, cz = az + uz * d;
        const radial = Math.hypot(cx, cz);
        // 中央核（r <= 96m）は既存の平箱舗装に任せ、96m以遠を起伏追従リボンで描く
        if (radial < 96) {
          prevRow = null;
          continue;
        }
        const dash = ((d % 12) < 3.4) && radial > 106;
        const row = [];
        for (let k = 0; k < 4; k++) {
          const ox = cross[k];
          const wx = cx + rx * ox, wz = cz + rz * ox;
          const wy = terrain.heightAt(wx, wz) + 0.042;
          const n = terrain.normalAt(wx, wz, 0.5);
          const vi = pos.length / 3;
          pos.push(wx, wy, wz);
          nor.push(n.x, n.y, n.z);
          // 縁はわずかに砂埃色、中央帯は破線時にくすんだ白線
          const isEdge = k === 0 || k === 3;
          const isLine = dash && (k === 1 || k === 2);
          const wear = 0.94 + 0.06 * Math.sin(wx * 0.27 + wz * 0.31);
          if (isLine) {
            col.push(0.76 * wear, 0.74 * wear, 0.68 * wear);
          } else if (isEdge) {
            col.push(0.32 * wear, 0.31 * wear, 0.28 * wear);
          } else {
            col.push(0.24 * wear, 0.25 * wear, 0.24 * wear);
          }
          row.push(vi);
        }
        if (prevRow) {
          for (let k = 0; k < 3; k++) {
            const a0 = prevRow[k], a1 = prevRow[k + 1], b0 = row[k], b1 = row[k + 1];
            idx.push(a0, b0, a1, a1, b0, b1);
          }
        }
        prevRow = row;
      }
    }
  }
  if (!idx.length) return null;
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0.02,
    envMapIntensity: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  applyHeightFog(mat);
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'Boundary City terrain highways';
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return { mesh, dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); } };
}

/**
 * 連続ハイトフィールド地形＋外周起伏ハイウェイの描画インスタンスを生成する。
 */
export function createTerrainVisuals(T, map, terrain) {
  const offsets = buildAxisOffsets();
  const N = offsets.length; // 123
  const vCount = N * N;     // 15,129
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const colors = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const indices = new Uint32Array((N - 1) * (N - 1) * 6);
  let ptr = 0;
  for (let gz = 0; gz < N - 1; gz++) {
    for (let gx = 0; gx < N - 1; gx++) {
      const a = gz * N + gx;
      const b = a + 1;
      const c = a + N;
      const d = c + 1;
      indices[ptr++] = a; indices[ptr++] = c; indices[ptr++] = b;
      indices[ptr++] = b; indices[ptr++] = c; indices[ptr++] = d;
    }
  }

  const geo = new T.BufferGeometry();
  const posAttr = new T.BufferAttribute(positions, 3);
  const norAttr = new T.BufferAttribute(normals, 3);
  const colAttr = new T.BufferAttribute(colors, 3);
  const uvAttr = new T.BufferAttribute(uvs, 2);
  posAttr.setUsage(T.DynamicDrawUsage);
  norAttr.setUsage(T.DynamicDrawUsage);
  colAttr.setUsage(T.DynamicDrawUsage);
  uvAttr.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('normal', norAttr);
  geo.setAttribute('color', colAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(new T.BufferAttribute(indices, 1));

  const detailTex = makeTerrainDetailTexture(T);
  const dappleUniforms = {
    uDappleTime: { value: 0 },
    uDappleSunDir: { value: new T.Vector3(0.45, 0.65, 0.60).normalize() },
    uDappleNight: { value: 0 },
    uDappleSunset: { value: 0 },
  };
  const mat = new T.MeshStandardMaterial({
    map: detailTex,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.48,
  });
  applyHeightFog(mat);
  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uDappleTime = dappleUniforms.uDappleTime;
    shader.uniforms.uDappleSunDir = dappleUniforms.uDappleSunDir;
    shader.uniforms.uDappleNight = dappleUniforms.uDappleNight;
    shader.uniforms.uDappleSunset = dappleUniforms.uDappleSunset;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vDappleWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vDappleWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDappleTime;
        uniform vec3 uDappleSunDir;
        uniform float uDappleNight;
        uniform float uDappleSunset;
        varying vec3 vDappleWorldPos;
        float _dappleHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float _dappleNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(_dappleHash(i), _dappleHash(i + vec2(1.0, 0.0)), u.x),
            mix(_dappleHash(i + vec2(0.0, 1.0)), _dappleHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`,
      )
      .replace(
        '#include <dithering_fragment>',
        `// 原生林の地面に揺れる木漏れ日（Dappled Light）3層投影（追加ドローコール 0）
        // 大きな樹冠の影＋中くらいの枝漏れ＋細かな葉のちらつき（太陽方位に引き伸ばしたスポット）
        {
          float r = length(vDappleWorldPos.xz);
          float outer = smoothstep(94.0, 142.0, r);
          float nx = vDappleWorldPos.x / max(1.0, r);
          float forestMask = outer * pow(max(0.0, nx), 2.0);
          float sunElev = smoothstep(0.05, 0.30, uDappleSunDir.y) * (1.0 - uDappleNight * 0.94);
          float k = forestMask * sunElev;
          if (k > 0.005) {
            vec2 proj = vDappleWorldPos.xz - uDappleSunDir.xz * (7.5 / max(0.28, uDappleSunDir.y));
            vec2 sDir = normalize(uDappleSunDir.xz + vec2(0.0001, 0.0));
            vec2 sPerp = vec2(-sDir.y, sDir.x);
            vec2 sp = vec2(dot(proj, sDir), dot(proj, sPerp));
            vec2 sway1 = vec2(sin(uDappleTime * 0.55 + proj.y * 0.14), cos(uDappleTime * 0.48 + proj.x * 0.14)) * 0.35;
            vec2 sway2 = vec2(cos(uDappleTime * 0.82 - proj.x * 0.22), sin(uDappleTime * 0.74 + proj.y * 0.22)) * 0.20;
            vec2 sway3 = vec2(sin(uDappleTime * 1.35 + proj.x * 0.55), cos(uDappleTime * 1.12 - proj.y * 0.55)) * 0.10;
            float n1 = _dappleNoise((sp + sway1) * vec2(0.115, 0.165));
            float n2 = _dappleNoise((sp + sway2) * vec2(0.30, 0.54) + vec2(11.3, -7.1));
            float n3 = _dappleNoise((sp + sway3) * vec2(0.85, 1.55) + vec2(-5.7, 9.2));
            // 細層は近景でのみ有効にし、遠方のアライヤシング／点滅を防ぐ
            float camD = length(cameraPosition - vDappleWorldPos);
            float fineFade = 1.0 - smoothstep(55.0, 110.0, camD);
            float canopy = mix(n1 * 0.56 + n2 * 0.44, n1 * 0.50 + n2 * 0.32 + n3 * 0.18, fineFade);
            float sunSpot = smoothstep(0.44, 0.70, canopy);
            float deepShade = 1.0 - smoothstep(0.28, 0.58, canopy);
            vec3 shadeMul = mix(vec3(0.62, 0.70, 0.76), vec3(1.36, 1.26, 1.00), sunSpot);
            // 木陰の深い青緑と黄金スポットのコントラストを映画的に高める
            shadeMul = mix(shadeMul, vec3(0.38, 0.52, 0.50), deepShade * 0.55);
            vec3 warmGlow = mix(vec3(1.0, 0.95, 0.76), vec3(1.0, 0.70, 0.40), uDappleSunset);
            gl_FragColor.rgb *= mix(vec3(1.0), shadeMul, k * 0.88);
            gl_FragColor.rgb += gl_FragColor.rgb * warmGlow * sunSpot * k * 0.26;
          }
        }
        #include <dithering_fragment>`,
      );
  };

  const terrainMesh = new T.Mesh(geo, mat);
  terrainMesh.name = 'Boundary City continuous terrain';
  terrainMesh.frustumCulled = false;
  terrainMesh.receiveShadow = true;

  const ribbon = buildOuterHighwayRibbon(T, map?.highways, terrain);

  // パレット（sRGB → リニア変換済み rgb で高速ブレンド）
  const lin = (hex) => { const c = new T.Color(hex); return [c.r, c.g, c.b]; };
  const C_TOWN   = lin(0x5e7445); // 境界街の草土
  const C_WASTE  = lin(0x884f34); // 赤土の荒野
  const C_FOREST = lin(0x314a2c); // 原生林の苔と下草
  const C_WET    = lin(0x3f5b52); // 湿地の湿った土草
  const C_HWY    = lin(0x5f5c52); // 工業地の乾いた砂利土
  const C_ROCK   = lin(0x4f4941); // 急斜面・崖の岩肌
  const C_RROCK  = lin(0x6d3b28); // 荒野メサの赤い岩壁
  const C_DITCH  = lin(0x30362a); // 側溝・窪地の湿った暗土
  const C_ASH    = lin(0x2d2926); // クレーター底の焦土・瓦礫
  const C_BED    = lin(0x2a332b); // 水底の暗砂利
  const C_CREST  = lin(0x7c8655); // 尾根の乾いた日当たり草

  let snapX = NaN, snapZ = NaN;
  const SNAP = 6.0;

  function rebuild(cx, cz) {
    snapX = cx; snapZ = cz;
    for (let gz = 0; gz < N; gz++) {
      const wz = cz + offsets[gz];
      const row = gz * N;
      for (let gx = 0; gx < N; gx++) {
        const wx = cx + offsets[gx];
        const i = row + gx;
        const y = terrain.heightAt(wx, wz);
        const n = terrain.normalAt(wx, wz, Math.abs(offsets[gx]) > 60 || Math.abs(offsets[gz]) > 60 ? 1.5 : 0.45);
        const bw = terrain.biomeWeights(wx, wz);

        // バイオーム基本色
        let r = bw.town * C_TOWN[0] + bw.wasteland * C_WASTE[0] + bw.forest * C_FOREST[0] + bw.wetlands * C_WET[0] + bw.highway * C_HWY[0];
        let g = bw.town * C_TOWN[1] + bw.wasteland * C_WASTE[1] + bw.forest * C_FOREST[1] + bw.wetlands * C_WET[1] + bw.highway * C_HWY[1];
        let b = bw.town * C_TOWN[2] + bw.wasteland * C_WASTE[2] + bw.forest * C_FOREST[2] + bw.wetlands * C_WET[2] + bw.highway * C_HWY[2];

        // 高所の尾根は乾いた草色へ明るく寄せる
        const crest = smoothstep(1.6, 4.8, y) * (1 - bw.wasteland * 0.7);
        if (crest > 0.01) {
          r += (C_CREST[0] - r) * crest * 0.38;
          g += (C_CREST[1] - g) * crest * 0.38;
          b += (C_CREST[2] - b) * crest * 0.38;
        }

        // 急斜面・崖は岩肌露出（荒野は赤岩、その他は灰褐色スレート）
        const rockK = smoothstep(0.32, 0.78, n.slope);
        if (rockK > 0.01) {
          const rr = C_ROCK[0] + (C_RROCK[0] - C_ROCK[0]) * bw.wasteland;
          const rg = C_ROCK[1] + (C_RROCK[1] - C_ROCK[1]) * bw.wasteland;
          const rb = C_ROCK[2] + (C_RROCK[2] - C_ROCK[2]) * bw.wasteland;
          r += (rr - r) * rockK * 0.85;
          g += (rg - g) * rockK * 0.85;
          b += (rb - b) * rockK * 0.85;
        }

        // 側溝・低い窪地は湿った暗土へ
        if (y < -0.18) {
          const dk = smoothstep(-0.18, -0.65, y);
          r += (C_DITCH[0] - r) * dk * 0.55;
          g += (C_DITCH[1] - g) * dk * 0.55;
          b += (C_DITCH[2] - b) * dk * 0.55;
        }

        // クレーター内部は焦げた暗土・瓦礫色
        const cm = terrain.craterMask(wx, wz);
        if (cm > 0.01) {
          r += (C_ASH[0] - r) * cm * 0.62;
          g += (C_ASH[1] - g) * cm * 0.62;
          b += (C_ASH[2] - b) * cm * 0.62;
        }

        // 水底（y < 0.03）は濡れた暗砂利へ
        if (y < 0.05) {
          const wk = smoothstep(0.05, -0.45, y);
          r += (C_BED[0] - r) * wk * 0.65;
          g += (C_BED[1] - g) * wk * 0.65;
          b += (C_BED[2] - b) * wk * 0.65;
        }

        // 微細な空間ムラで単調さを消す
        const patch = 0.92 + 0.14 * Math.sin(wx * 0.085 + wz * 0.062) * Math.cos(wx * 0.041 - wz * 0.093);
        const i3 = i * 3, i2 = i * 2;
        positions[i3] = wx; positions[i3 + 1] = y; positions[i3 + 2] = wz;
        normals[i3] = n.x; normals[i3 + 1] = n.y; normals[i3 + 2] = n.z;
        colors[i3] = r * patch; colors[i3 + 1] = g * patch; colors[i3 + 2] = b * patch;
        uvs[i2] = wx * 0.22; uvs[i2 + 1] = wz * 0.22;
      }
    }
    posAttr.needsUpdate = true;
    norAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
  }

  rebuild(0, 0);

  return {
    meshes: ribbon ? [terrainMesh, ribbon.mesh] : [terrainMesh],
    dappleUniforms,
    update(px = 0, pz = 0, dt = 0, clock = null) {
      if (dt > 0) dappleUniforms.uDappleTime.value += dt;
      if (clock) {
        const sd = clock.sunDir;
        if (sd) dappleUniforms.uDappleSunDir.value.set(sd[0], sd[1], sd[2]).normalize();
        dappleUniforms.uDappleNight.value = clock.night ?? 0;
        dappleUniforms.uDappleSunset.value = clock.sunset ?? 0;
      }
      if (!Number.isFinite(px) || !Number.isFinite(pz)) return;
      const tx = Math.round(px / SNAP) * SNAP;
      const tz = Math.round(pz / SNAP) * SNAP;
      if (tx !== snapX || tz !== snapZ) rebuild(tx, tz);
    },
    dispose() {
      terrainMesh.removeFromParent();
      geo.dispose();
      mat.dispose();
      detailTex.dispose();
      ribbon?.dispose();
    },
  };
}
