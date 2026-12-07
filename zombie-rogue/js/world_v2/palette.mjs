// world_v2/palette.mjs — Golden Reference (watercolor_meadow_sim.html) 準拠の
// 共有ユニフォーム・時間帯プリセット・方向性空気遠近フォグ GLSL。
// 旧描画モジュール（painterly_style.mjs 等）には一切依存しないクリーン基盤。

export const WORLD_V2_TIME_PRESETS = Object.freeze({
  morning: Object.freeze({
    sunDir: Object.freeze([0.58, 0.36, -0.73]),
    sunColor: 0xfff1cc,
    sunIntensity: 2.45,
    hemiSky: 0xa9d4f7,
    hemiGround: 0x5869a6,
    hemiIntensity: 1.28,
    shadowTint: 0x4c62a6,
    fogWarm: 0xfbf0d6,
    fogCool: 0xb7cce8,
    rimStrength: 0.78,
    exposure: 1.08,
  }),
  afternoon: Object.freeze({
    sunDir: Object.freeze([0.32, 0.68, -0.66]),
    sunColor: 0xfff9e6,
    sunIntensity: 2.65,
    hemiSky: 0x8bc8ff,
    hemiGround: 0x5d7ab3,
    hemiIntensity: 1.36,
    shadowTint: 0x486cb2,
    fogWarm: 0xeef7fa,
    fogCool: 0xadcbf0,
    rimStrength: 0.55,
    exposure: 1.06,
  }),
  evening: Object.freeze({
    sunDir: Object.freeze([0.72, 0.21, -0.66]),
    sunColor: 0xffbe73,
    sunIntensity: 2.35,
    hemiSky: 0x9a8bc4,
    hemiGround: 0x3d417a,
    hemiIntensity: 1.18,
    shadowTint: 0x363a7d,
    fogWarm: 0xf2c191,
    fogCool: 0x8e88be,
    rimStrength: 1.22,
    exposure: 1.02,
  }),
});

export const GLSL_V2_NOISE_AND_FOG = /* glsl */ `
float pHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float pNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x),
    mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float pFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * pNoise(p);
    p = rot * p * 2.02 + vec2(11.3, 7.1);
    a *= 0.5;
  }
  return v;
}

// 太陽方向で暖色クリーム↔寒色ラベンダーブルーへ変化する高さ＋距離フォグ（夜間は暗藍色へ自動遷移）
vec3 applyAtmosphericFog(vec3 color, vec3 worldPos, vec3 camPos, vec3 sunDir,
                         vec3 warmCol, vec3 coolCol, float density, float nightMix) {
  vec3 toFrag = worldPos - camPos;
  float dist = length(toFrag);
  vec3 viewDir = toFrag / max(dist, 0.0001);

  float sunAlign = max(dot(viewDir, sunDir), 0.0);
  vec3 dayFogCol = mix(coolCol, warmCol, pow(sunAlign, 1.7) * 0.82 + 0.14);
  // リニア空間の深い月夜霧（sRGB ~ #0f182c 相当）
  vec3 nightFogCol = vec3(0.004, 0.008, 0.020);
  vec3 fogCol = mix(dayFogCol, nightFogCol, clamp(nightMix, 0.0, 1.0));

  float heightAtten = exp(-max(worldPos.y - 0.3, 0.0) * 0.048);
  float distFactor = 1.0 - exp(-pow(dist * 0.0115 * density, 1.38));
  float fogAmt = clamp(distFactor * (0.62 + 0.38 * heightAtten), 0.0, 0.96);

  return mix(color, fogCol, fogAmt);
}
`;

export function createWorldV2Uniforms(T) {
  const m = WORLD_V2_TIME_PRESETS.morning;
  const sunDir = new T.Vector3(m.sunDir[0], m.sunDir[1], m.sunDir[2]).normalize();
  return {
    uTime: { value: 0 },
    uPainterlyMix: { value: 1.0 },
    uSunDir: { value: sunDir },
    uSunColor: { value: new T.Color(m.sunColor) },
    uShadowTint: { value: new T.Color(m.shadowTint) },
    uShadowTintStrength: { value: 1.0 },
    uFogWarmColor: { value: new T.Color(m.fogWarm) },
    uFogCoolColor: { value: new T.Color(m.fogCool) },
    uFogDensity: { value: 1.0 },
    uWindStrength: { value: 1.0 },
    uRimStrength: { value: m.rimStrength },
    uPlayerPos: { value: new T.Vector3(0, 0, 0) },
    uNight: { value: 0 },
  };
}

export function updateWorldV2Uniforms(uniforms, dt, clock, playerPos) {
  if (!uniforms) return;
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
  uniforms.uTime.value += step;

  const night = Math.max(0, Math.min(1, Number(clock?.night) || 0));
  uniforms.uNight.value = night;

  const hour = Number.isFinite(clock?.hour) ? clock.hour : 8.4;
  const sunset = Math.max(0, Math.min(1, Number(clock?.sunset) || 0));

  const m = WORLD_V2_TIME_PRESETS.morning;
  const a = WORLD_V2_TIME_PRESETS.afternoon;
  const e = WORLD_V2_TIME_PRESETS.evening;

  // 朝(08:22) → 昼下がり(13:00) → 抑えめ夕方(17:00) の滑らか補間
  const afternoonW = Math.max(0, Math.min(1, 1 - Math.abs(hour - 13.0) / 3.5)) * (1 - sunset);
  const eveningW = Math.max(sunset, hour > 15.5 ? Math.min(1, (hour - 15.5) / 1.8) : 0);

  const cA = uniforms.uSunColor.value;
  cA.setHex(m.sunColor);
  if (afternoonW > 0.001) cA.lerp(new cA.constructor(a.sunColor), afternoonW);
  if (eveningW > 0.001) cA.lerp(new cA.constructor(e.sunColor), eveningW);

  const cS = uniforms.uShadowTint.value;
  cS.setHex(m.shadowTint);
  if (afternoonW > 0.001) cS.lerp(new cS.constructor(a.shadowTint), afternoonW);
  if (eveningW > 0.001) cS.lerp(new cS.constructor(e.shadowTint), eveningW);

  const cW = uniforms.uFogWarmColor.value;
  cW.setHex(m.fogWarm);
  if (afternoonW > 0.001) cW.lerp(new cW.constructor(a.fogWarm), afternoonW);
  if (eveningW > 0.001) cW.lerp(new cW.constructor(e.fogWarm), eveningW);

  const cC = uniforms.uFogCoolColor.value;
  cC.setHex(m.fogCool);
  if (afternoonW > 0.001) cC.lerp(new cC.constructor(a.fogCool), afternoonW);
  if (eveningW > 0.001) cC.lerp(new cC.constructor(e.fogCool), eveningW);

  if (Array.isArray(clock?.sunDir) && clock.sunDir.length >= 3) {
    const [sx, sy, sz] = clock.sunDir;
    const len = Math.hypot(sx, sy, sz) || 1;
    uniforms.uSunDir.value.set(sx / len, Math.max(0.18, sy / len), sz / len).normalize();
  }

  if (playerPos) {
    const px = Number.isFinite(playerPos.x) ? playerPos.x : 0;
    const py = Number.isFinite(playerPos.y) ? playerPos.y : 0;
    const pz = Number.isFinite(playerPos.z) ? playerPos.z : 0;
    uniforms.uPlayerPos.value.set(px, py, pz);
  }
}

/**
 * 全オブジェクト共通の水彩・ガッシュ陰影フック（追加ドローコール 0）。
 * 日向＝温かな黄金〜クリーム斜光＋リムライト、影側＝黒や泥茶に潰さず
 * 濃く澄んだ青紫〜インディゴ（uShadowTint）へ持ち上げる。夜は uNight で自動減衰。
 */
export function applyWorldV2Painterly(mat, uniforms, opts = {}) {
  if (!mat || !uniforms) return mat;
  const rimScale = Number.isFinite(opts.rimScale) ? opts.rimScale : 0.85;
  const shadowLift = Number.isFinite(opts.shadowLift) ? opts.shadowLift : 0.72;
  const sunWarm = Number.isFinite(opts.sunWarm) ? opts.sunWarm : 0.22;
  const tag = opts.tag || 'v2p';
  const prevCompile = mat.onBeforeCompile;
  const prevKey = typeof mat.customProgramCacheKey === 'function' ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
    shader.uniforms.uV2SunDir = uniforms.uSunDir;
    shader.uniforms.uV2SunCol = uniforms.uSunColor;
    shader.uniforms.uV2ShadowTint = uniforms.uShadowTint;
    shader.uniforms.uV2RimStr = uniforms.uRimStrength;
    shader.uniforms.uV2Night = uniforms.uNight;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vV2WPos;
varying vec3 vV2WNrm;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
#ifdef USE_INSTANCING
  vV2WPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vV2WNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
  vV2WPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vV2WNrm = normalize(mat3(modelMatrix) * objectNormal);
#endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uV2SunDir;
uniform vec3 uV2SunCol;
uniform vec3 uV2ShadowTint;
uniform float uV2RimStr;
uniform float uV2Night;
varying vec3 vV2WPos;
varying vec3 vV2WNrm;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
{
  float _v2Day = 1.0 - clamp(uV2Night, 0.0, 1.0) * 0.96;
  vec3 _v2N = normalize(vV2WNrm);
  vec3 _v2V = normalize(cameraPosition - vV2WPos);
  vec3 _v2S = normalize(uV2SunDir);
  float _v2Ndl = dot(_v2N, _v2S);
  float _v2Lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  // リニア空間：影側・低輝度部を黒や泥茶に潰さず、濃く澄んだ青紫〜インディゴへ寄せる
  float _v2Shad = clamp((1.0 - smoothstep(0.02, 0.20, _v2Lum)) * 0.55 + (1.0 - smoothstep(-0.15, 0.28, _v2Ndl)) * 0.48, 0.0, 1.0);
  vec3 _v2Indigo = uV2ShadowTint * 0.16;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.84, 0.88, 1.08) + _v2Indigo, _v2Shad * ${shadowLift.toFixed(2)} * _v2Day);
  // 日向側へ温かな黄緑〜黄金の抜け感＋輪郭の細い黄金リムライト
  float _v2Lit = smoothstep(0.15, 0.85, _v2Ndl);
  gl_FragColor.rgb += uV2SunCol * gl_FragColor.rgb * _v2Lit * ${sunWarm.toFixed(2)} * _v2Day;
  float _v2Fres = pow(1.0 - max(dot(_v2N, _v2V), 0.0), 3.0);
  float _v2RimSun = smoothstep(-0.20, 0.80, _v2Ndl * 0.55 + 0.45);
  gl_FragColor.rgb += uV2SunCol * _v2Fres * _v2RimSun * uV2RimStr * ${(rimScale * 0.34).toFixed(3)} * _v2Day;
}`,
      );
  };
  mat.customProgramCacheKey = () => `${prevKey}:wv2-${tag}`;
  mat.needsUpdate = true;
  return mat;
}
