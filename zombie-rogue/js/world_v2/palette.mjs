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
  vec3 nightFogCol = vec3(0.032, 0.052, 0.115);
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
