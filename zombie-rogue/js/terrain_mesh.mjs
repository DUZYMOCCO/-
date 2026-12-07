// 連続ハイトフィールド地形メッシュ（1ドローコール・プレイヤー追従マルチ解像度）＋
// 起伏に追従する外周ハイウェイリボン（1ドローコール）。
// モバイル予算内で「足元の側溝・段差のキレ（1.5m刻み）」と「600m先の山稜」を両立する。

import { applyHeightFog } from './render_profile.mjs?v=124';

// 水彩・ガッシュ背景美術調の地面（追加ドローコール 0）。uOilMode でランタイム切替する。
// uOilWaterY は terrain.mjs の WATER_Y（0.033）と同値。水面から 0.75m の帯域で
// 柔らかいボカシで湿った砂・小石・苔へ溶け込む。
export const OIL_TERRAIN_UNIFORM_DEFAULTS = Object.freeze({
  uOilMode: 1,
  uOilWaterY: 0.033,
  waterBandHeight: 0.75,
  strokeLarge: Object.freeze([3.5, 8.0]),   // 大ぶりの水彩ウォッシュ（幅 3.5m × 長さ 8.0m）
  strokeFine: Object.freeze([0.35, 0.9]),   // 水彩紙の紙肌・絵具の粒感（淡く残す）
  impastoSteps: 5,                          // 柔らかい色面分割（gouache washes）
  impastoStepMix: 0.12,                     // 平滑さを残す段差の混ぜ率
  shadowTint: 0x4c62a6,                     // 影の青紫リフト（Golden Reference morning）
});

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

const lerpByte = (a, b, t) => (a + (b - a) * t) / 255;
// sRGB(0..1) → リニア（uShadowTint はリニア空間で合成されるため）
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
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
          // 空の青紫を反射した明るいスレートブルー〜ラベンダーグレー（炭色にしない）
          if (isLine) {
            col.push(0.815 * wear, 0.776 * wear, 0.672 * wear);
          } else if (isEdge) {
            col.push(0.181 * wear, 0.212 * wear, 0.287 * wear);
          } else {
            col.push(0.266 * wear, 0.301 * wear, 0.402 * wear);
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
  // 水彩ガッシュの地面 uniform（追加ドローコール 0。既定は水彩モード）
  const oilUniforms = {
    uOilMode: { value: OIL_TERRAIN_UNIFORM_DEFAULTS.uOilMode },
    uOilWaterY: { value: OIL_TERRAIN_UNIFORM_DEFAULTS.uOilWaterY },
    // Golden Reference の影の青紫リフト（#4c62a6 朝 / #363a7d 夕方 / 夜は暗藍へ）
    uShadowTint: { value: new T.Color(OIL_TERRAIN_UNIFORM_DEFAULTS.shadowTint) },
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
    shader.uniforms.uOilMode = oilUniforms.uOilMode;
    shader.uniforms.uOilWaterY = oilUniforms.uOilWaterY;
    shader.uniforms.uShadowTint = oilUniforms.uShadowTint;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vDappleWorldPos;
        varying vec3 vOilNormalW;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vDappleWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      )
      .replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
        // 水彩の温色/寒色コントラストはワールド法線の傾きで決める（追加ドロー0）
        vOilNormalW = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uDappleTime;
        uniform vec3 uDappleSunDir;
        uniform float uDappleNight;
        uniform float uDappleSunset;
        uniform float uOilMode;
        uniform float uOilWaterY;
        uniform vec3 uShadowTint;
        varying vec3 vDappleWorldPos;
        varying vec3 vOilNormalW;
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
        }
        // ─── 水彩ガッシュのヘルパー ─────────────────────────────
        float _oilHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float _oilNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(_oilHash(i), _oilHash(i + vec2(1.0, 0.0)), u.x),
            mix(_oilHash(i + vec2(0.0, 1.0)), _oilHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        // ─── Golden Reference（watercolor_meadow_sim.html）の
        //     ドメインワープ FBM ガッシュ色面ウォッシュ ─────────────
        float pNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = _oilHash(i);
          float b = _oilHash(i + vec2(1.0, 0.0));
          float c = _oilHash(i + vec2(0.0, 1.0));
          float d = _oilHash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }
        // 4オクターブ・回転付き FBM（格子軸の繰り返し・斜めの癖を消す）
        float pFbm(vec2 p) {
          float v = 0.0, amp = 0.5;
          mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 4; i++) {
            v += amp * pNoise(p);
            p = rot * p * 2.03 + vec2(17.3, -9.1);
            amp *= 0.5;
          }
          return v;
        }
        // 筆致の向きを与えられた角度へ揃え、ストローク方向へ引き伸ばした異方性ノイズ。
        // cell.x がストローク長、cell.y がストローク幅（m）。大ぶり 8.0×3.5m／紙肌 0.90×0.35m。
        // 角度をまとめて1回だけ評価して渡すことで sin の評価回数を抑える（モバイル GPU 配慮）。
        float _oilStroke(vec2 p, vec2 cell, float ang) {
          float ca = cos(ang), sa = sin(ang);
          vec2 local = vec2(ca * p.x - sa * p.y, sa * p.x + ca * p.y);
          return _oilNoise(local / cell + ang * 0.159);
        }
        // 角のない水彩ウォッシュ：smoothstep で縁を柔らかく溶かした色面を作る。
        // 重い絵具の粒や暗い泥のムラではなく、にじみの広い色移りを主役にする。
        float _oilWash(vec2 p, vec2 cell, float ang) {
          return smoothstep(0.22, 0.86, _oilStroke(p, cell, ang));
        }
        // 色面の段差（ガッシュの塗り分け）は薄く、平滑さを保つ
        float _oilStep(float v, float steps, float k) {
          return mix(v, floor(v * steps) / steps, k);
        }
        // 水辺の湿り気マスク（水面下は 1.0、水面から 0.75m で滑らかに 0 へ）
        float gOilWet = 0.0;
        // 筆致の粗さ（絵具の隆起）と油彩モードの実効ブレンド率
        float gOilImp = 0.0;
        float gOilK = 0.0;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // ─── 水彩ガッシュの地面（光の抜け感と柔らかい色面）──────────────
        // 追加ドローコール 0。uOilMode=1 で水彩ガッシュ、0 で従来の頂点カラー床へ戻す。
        {
          float oilK = clamp(uOilMode, 0.0, 1.0);
          gOilK = oilK;
          if (oilK > 0.001) {
            vec2 owp = vDappleWorldPos.xz;
            float camD = length(cameraPosition - vDappleWorldPos);
            vec3 onW = normalize(vOilNormalW);

            // ① 主役は「角のない大ぶりの水彩ウォッシュ」（3.5〜8.0m の柔らかな色移り）
            //    重い厚塗りノイズは作らず、広いにじみの重ね塗りで色面を割る
            float washAng = _oilNoise(owp * 0.041) * 6.28318;
            float washA = _oilWash(owp, vec2(8.0, 3.5), washAng);
            float washB = _oilWash(owp, vec2(5.5, 4.0), washAng + 1.37);
            float washC = _oilWash(owp, vec2(3.5, 3.5), washAng - 0.72);
            float wash = washA * 0.46 + washB * 0.34 + washC * 0.20;
            float imp = _oilStep(wash, 5.0, 0.12);
            // 保水性のごく淡い筆ムラだけ残す（ざらついた絵具肌は作らない）
            float brushA = _oilStroke(owp, vec2(6.0, 2.5), washAng);
            float brushB = _oilStroke(owp, vec2(4.0, 3.2), washAng + 0.94);
            float edge = brushA * 0.55 + brushB * 0.45;
            // 近景の水彩紙の紙肌は距離で消す＝細かいピクセルダブを残さない
            float paper = _oilStroke(owp, vec2(0.90, 0.35), washAng + 1.91);
            float grain = mix(edge, paper, 1.0 - smoothstep(38.0, 95.0, camD));

            // ② リファレンス準拠の明るいガッシュパレット（リニア値）
            //    温かな黄緑〜黄土の陽だまり × 澄んだ青紫の影。黒い泥は一切使わない。
            vec3 C_MEADOW = vec3(0.4793, 0.6038, 0.1746); // 陽だまりの黄緑 #b8cc74
            vec3 C_SAGE   = vec3(0.5395, 0.6240, 0.3515); // 柔らかなセージ黄緑 #c2cfa0
            vec3 C_OCHRE  = vec3(0.7605, 0.6240, 0.2705); // 温かな明るい黄土 #e2cf8e
            vec3 C_SAND   = vec3(0.8632, 0.7682, 0.4793); // 淡いクリーム砂色 #efe3b8
            vec3 C_SUNGLOW = vec3(1.0000, 0.9131, 0.6038); // 陽光クリーム #fff5cc
            vec3 C_SHADOW = vec3(0.28, 0.36, 0.56);       // 澄んだ青紫〜ティール寄りの影
            vec3 C_MOSS   = vec3(0.2747, 0.3916, 0.1274); // 日陰の苔（明るく持ち上げ） #8fa864
            vec3 C_OLIVE  = vec3(0.4851, 0.5089, 0.2542); // セージオリーブの淡い面 #b9bd8a
            vec3 C_RUST   = vec3(0.5271, 0.2542, 0.1441); // 淡いテラコッタのアクセント #c08a6a
            vec3 C_SLATE  = vec3(0.4564, 0.5149, 0.5271); // 明るい霧のかかった灰青 #b4bec0
            vec3 C_PRUS   = vec3(0.2582, 0.3325, 0.5520); // 澄んだ青紫の深み（影の芯） #8b9cc4
            vec3 C_GRASS  = vec3(0.6867, 0.5972, 0.3050); // 乾いた草のドライブラシ #d8cb96
            vec3 C_WETMUD = vec3(0.3916, 0.2789, 0.1500); // 湿った砂泥（明るく、黒くしない）
            vec3 C_GRAVEL = vec3(0.5520, 0.5029, 0.4125); // 河原の小石 #c4bcac
            vec3 C_SHOREMOSS = vec3(0.2918, 0.3916, 0.1746); // 水際の苔 #93a874
            const float desat = 0.10;                     // 統一感だけ与える控えめな彩度調整

            // 既存頂点カラーは色相の手掛かりだけに使い、彩度は desat で軽く均す
            vec3 vcol = vec3(0.55, 0.60, 0.48);
            #if defined( USE_COLOR )
              vcol = vColor.rgb;
            #endif
            float vcolLum = dot(vcol, vec3(0.2126, 0.7152, 0.0722));
            vcol = mix(vcol, vec3(vcolLum), desat);
            float rust = smoothstep(0.02, 0.22, vcol.r - vcol.g * 1.06);
            float lush = smoothstep(0.00, 0.10, vcol.g - vcol.r * 0.94);

            // ③ 大ぶりの色面で根基色を割る（暗い泥色ではなく水彩の重ね塗り）
            vec3 base = mix(C_MEADOW, C_SAGE, washA * 0.70 + washB * 0.30);
            base = mix(base, C_OLIVE, washB * 0.16);
            base = mix(base, C_MOSS, lush * 0.20);
            base = mix(base, C_OCHRE, washB * 0.30);
            base = mix(base, C_SAND, smoothstep(0.55, 1.0, washC) * 0.26);
            base = mix(base, C_RUST, rust * 0.18);

            // ④ 温色の日差し × 澄んだ青紫の影（暗い泥黒は使わない）
            float up = clamp(onW.y, 0.0, 1.0);
            float slopeK = 1.0 - up;
            float lit = dot(onW, normalize(uDappleSunDir)) * 0.5 + 0.5;
            float cool = clamp(slopeK * 0.90 + (1.0 - lit) * 0.45, 0.0, 1.0);
            float warm = clamp(up * (0.34 + lit * 0.74), 0.0, 1.0);
            base = mix(base, C_SLATE, slopeK * 0.14);
            base = mix(base, C_PRUS, cool * cool * 0.16);
            base = mix(base, C_SHADOW, cool * 0.40);
            base = mix(base, C_SUNGLOW, warm * (0.16 + 0.22 * washA));
            base = mix(base, C_GRASS, warm * 0.12);

            // ④b Golden Reference のドメインワープ FBM ガッシュ色面ウォッシュ
            //     4オクターブ FBM のワープで色面の縁を歪ませ、水彩の溜まりを作る
            vec2 wp = owp;
            vec2 warp = vec2(
              pFbm(wp * 0.055 + vec2(3.1, 1.7)),
              pFbm(wp * 0.055 + vec2(-4.2, 6.8))
            ) - 0.5;
            float wash1 = pFbm(wp * 0.065 + warp * 1.45);
            float wash2 = pFbm(wp * 0.14 - warp * 1.1 + vec2(9.2, -5.4));
            float gran = pNoise(wp * 1.65) * 0.6 + pNoise(wp * 4.2) * 0.4;
            // ガッシュ4色パレット（リファレンスのリニア値をそのまま使う）
            vec3 colSunGreen = vec3(0.42, 0.55, 0.16); // 陽だまりの黄緑
            vec3 colOchre    = vec3(0.68, 0.50, 0.19); // 黄金オーカー
            vec3 colSage     = vec3(0.24, 0.40, 0.21); // 柔らかなセージ
            vec3 colTealDip  = vec3(0.14, 0.30, 0.36); // 窪み・日陰の青緑ティール
            vec3 gouache = mix(colSage, colSunGreen, smoothstep(0.28, 0.74, wash1));
            // 丘の高い場所ほど黄金オーカー寄りへ
            gouache = mix(gouache, colOchre,
              smoothstep(0.50, 0.94, wash2) * 0.55
              + smoothstep(1.2, 3.6, vDappleWorldPos.y) * 0.45);
            // 窪み・日陰は青緑ティールへ沈める（黒へは落とさない）
            gouache = mix(gouache, colTealDip,
              clamp(slopeK * 0.55 + (1.0 - lit) * 0.30, 0.0, 1.0) * 0.50);
            // 色面境界の微細な水彩エッジ溜まり（縁だけ濃く溜まる絵具）
            float edgePool = (1.0 - smoothstep(0.0, 0.075, abs(wash1 - 0.5))) * 0.26
              + (1.0 - smoothstep(0.0, 0.05, abs(wash2 - 0.5))) * 0.14;
            gouache *= 1.0 - edgePool;
            // 紙目粒状感（0.91 + gran * 0.18）
            gouache *= 0.91 + gran * 0.18;
            base = mix(base, gouache, 0.46 * oilK);
            // アスファルト道路：真っ黒にせず空を映すラベンダーグレー〜スレートブルーへ
            // （暗く彩度の低い頂点カラー＝舗装だけを拾う。edge0 < edge1 を守る）
            float roadK = (1.0 - smoothstep(0.22, 0.31, vcolLum)) * (1.0 - lush) * (1.0 - rust);
            if (roadK > 0.002) {
              vec3 asphalt = mix(vec3(0.20, 0.23, 0.35), vec3(0.32, 0.35, 0.48),
                wash2 * 0.75 + gran * 0.25);
              base = mix(base, asphalt, roadK * 0.78);
            }
            // 影の青紫リフト：暗部を黒潰れさせず柔らかく持ち上げる
            // （夜は uDappleNight で抑え、暗闇ステルスを壊さない）
            float lift = clamp(1.0 - dot(base, vec3(0.2126, 0.7152, 0.0722)) * 1.35, 0.0, 1.0);
            lift *= (1.0 - 0.88 * clamp(uDappleNight, 0.0, 1.0));
            base = mix(base, base * 0.80 + uShadowTint * 0.34, lift * 0.55);

            // ⑤ 面の粒立ちは水彩紙のごく弱いムラに留め、明るい面へ砂色をひと刷け
            base *= mix(0.965, 1.050, grain);
            base += C_SAND * smoothstep(0.62, 1.0, washC) * 0.05;

            // ⑥ 水際の柔らかいボカシ遷移（水面〜+0.75m で湿った砂・小石・苔へ溶け込む）
            float wet = 1.0 - smoothstep(uOilWaterY, uOilWaterY + 0.75, vDappleWorldPos.y);
            if (wet > 0.001) {
              float pebble = _oilNoise(owp / vec2(0.62, 0.52));
              float shore = wet * wet * (3.0 - 2.0 * wet);
              base = mix(base, C_SHOREMOSS, shore * smoothstep(0.42, 0.80, wet) * 0.28);
              base = mix(base, C_WETMUD, shore * 0.56);
              base = mix(base, C_GRAVEL, shore * smoothstep(0.56, 0.96, pebble) * 0.34);
              base *= mix(1.0, 0.92, shore);
            }

            diffuseColor.rgb = mix(diffuseColor.rgb, base, oilK);
            gOilImp = imp;
            gOilWet = wet * oilK;
          }
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // 水際は濡れた砂の艶を少し残し、乾いた面は水彩紙のごく弱いムラに寄せる
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.94 + 0.02 * gOilImp, gOilK);
        roughnessFactor = mix(roughnessFactor, 0.34, gOilWet * 0.78);`,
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
  const C_TOWN   = lin(0x9cb274); // 境界街の明るい草土
  const C_WASTE  = lin(0xc08a5e); // 赤土の荒野（明るく温かい）
  const C_FOREST = lin(0x7d9a5f); // 原生林の苔と下草
  const C_WET    = lin(0x86a08f); // 湿地の湿った土草
  const C_HWY    = lin(0xb2ab92); // 工業地の乾いた砂利土
  const C_ROCK   = lin(0xbfae9c); // 急斜面・崖の明るい岩肌
  const C_RROCK  = lin(0xc2805f); // 荒野メサの赤い岩壁
  const C_DITCH  = lin(0x8a9478); // 側溝・窪地の湿った土（黒くしない）
  const C_ASH    = lin(0x9a928a); // クレーター底の焦土・瓦礫
  const C_BED    = lin(0x8f9a86); // 水底の砂利（明るく）
  const C_CREST  = lin(0xd2cf94); // 尾根の乾いた日当たり草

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
    oilUniforms,
    oilMode: oilUniforms.uOilMode.value > 0.5,
    // 既定は水彩ガッシュモード。false で従来の頂点カラー床へ戻す（再コンパイル不要）
    setOilMode(enabled) {
      oilUniforms.uOilMode.value = enabled ? 1 : 0;
      this.oilMode = Boolean(enabled);
      return this.oilMode;
    },
    // エイリアス：呼び出し側の語彙（painterly）でも同じ切替に触れる
    setPainterlyMode(enabled) {
      return this.setOilMode(enabled);
    },
    update(px = 0, pz = 0, dt = 0, clock = null) {
      if (dt > 0) dappleUniforms.uDappleTime.value += dt;
      if (clock) {
        const sd = clock.sunDir;
        if (sd) dappleUniforms.uDappleSunDir.value.set(sd[0], sd[1], sd[2]).normalize();
        dappleUniforms.uDappleNight.value = clock.night ?? 0;
        dappleUniforms.uDappleSunset.value = clock.sunset ?? 0;
        // 影の青紫リフト：#4c62a6（朝）→ #363a7d（夕方）→ 夜は暗藍へ落とす
        if (oilUniforms.uShadowTint) {
          const ns = Math.min(1, Math.max(0, Number(clock.sunset) || 0));
          const nn = Math.min(1, Math.max(0, Number(clock.night) || 0));
          const warmR = srgbToLinear(lerpByte(0x4c, 0x36, ns));
          const warmG = srgbToLinear(lerpByte(0x62, 0x3a, ns));
          const warmB = srgbToLinear(lerpByte(0xa6, 0x7d, ns));
          const darkR = srgbToLinear(0x14 / 255);
          const darkG = srgbToLinear(0x1d / 255);
          const darkB = srgbToLinear(0x34 / 255);
          oilUniforms.uShadowTint.value.setRGB(
            warmR + (darkR - warmR) * nn,
            warmG + (darkG - warmG) * nn,
            warmB + (darkB - warmB) * nn,
          );
        }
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
