// muscle-detective/js/world_v2/render_profile.mjs
// iPhone 実機（iOS Safari WebGL）60fps 厳守プロファイル＆ライトリグ設定。
//
// 厳守ルール:
// 1. renderer.shadowMap.enabled は起動時に ON 固定（512px PCFShadowMap ±28m）。実行中トグル厳禁。
// 2. alphaTest の草・葉には castShadow = false を徹底。
// 3. 死体・悶絶余韻は同時最大 6 体キャップ（MAX_PAIN_BODIES = 6）。
// 4. ペア投げ技の対象は等身大スケール（MAX_GRAPPLE_SCALE = 1.05）。

import { WORLD_V2_TIME_PRESETS } from './palette.mjs?v=32';

export const IPHONE_GUARDRAILS = Object.freeze({
  SHADOW_MAP_SIZE: 512,
  SHADOW_CAMERA_EXTENT: 28,
  SHADOW_MAP_FIXED_ON: true,
  MAX_PIXEL_RATIO: 2,
  MAX_PAIN_BODIES: 6,
  MAX_GRAPPLE_SCALE: 1.05,
  CAMERA_FAR: 160,
});

/**
 * WebGLRenderer へ iPhone 60fps 基準の設定を一度だけ適用する。
 */
export function configureRendererForIPhone(T, renderer) {
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, IPHONE_GUARDRAILS.MAX_PIXEL_RATIO));
  renderer.shadowMap.enabled = IPHONE_GUARDRAILS.SHADOW_MAP_FIXED_ON;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = WORLD_V2_TIME_PRESETS.evening.exposure;
  renderer.outputColorSpace = T.SRGBColorSpace;
}

/**
 * 屋外ライトリグ（太陽シャドウ 512px ±28m ＋ 半球環境光）を作成する。
 */
export function createOutdoorLights(T, scene, presetName = 'evening') {
  const p = WORLD_V2_TIME_PRESETS[presetName] || WORLD_V2_TIME_PRESETS.evening;
  const sun = new T.DirectionalLight(p.sunColor, p.sunIntensity);
  const dir = new T.Vector3(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
  sun.position.copy(dir).multiplyScalar(32);
  sun.castShadow = true;
  sun.shadow.mapSize.set(IPHONE_GUARDRAILS.SHADOW_MAP_SIZE, IPHONE_GUARDRAILS.SHADOW_MAP_SIZE);
  const ext = IPHONE_GUARDRAILS.SHADOW_CAMERA_EXTENT;
  sun.shadow.camera.left = -ext;
  sun.shadow.camera.right = ext;
  sun.shadow.camera.top = ext;
  sun.shadow.camera.bottom = -ext;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;

  const hemi = new T.HemisphereLight(p.hemiSky, p.hemiGround, p.hemiIntensity);

  scene.add(sun);
  scene.add(sun.target);
  scene.add(hemi);

  return {
    sun,
    hemi,
    followTarget(x, z) {
      sun.target.position.set(x, 0, z);
      sun.position.set(
        x + dir.x * 32,
        Math.max(8, dir.y * 32),
        z + dir.z * 32,
      );
    },
    applyPreset(name) {
      const next = WORLD_V2_TIME_PRESETS[name] || WORLD_V2_TIME_PRESETS.evening;
      dir.set(next.sunDir[0], next.sunDir[1], next.sunDir[2]).normalize();
      sun.color.setHex(next.sunColor);
      sun.intensity = next.sunIntensity;
      hemi.color.setHex(next.hemiSky);
      hemi.groundColor.setHex(next.hemiGround);
      hemi.intensity = next.hemiIntensity;
      return next;
    },
  };
}

/**
 * 簡易スカイドーム（頂点カラーグラデーション、1ドローコール、sin/pow/discard ゼロ）。
 */
export function createSimpleSkyDome(T, scene, presetName = 'evening') {
  const p = WORLD_V2_TIME_PRESETS[presetName] || WORLD_V2_TIME_PRESETS.evening;
  const geo = new T.SphereGeometry(154, 24, 14);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const topCol = new T.Color(p.skyTop);
  const horCol = new T.Color(p.skyHorizon);
  const tmp = new T.Color();

  const paint = (topHex, horHex) => {
    topCol.setHex(topHex);
    horCol.setHex(horHex);
    for (let i = 0; i < pos.count; i++) {
      const ny = Math.max(0, Math.min(1, pos.getY(i) / 154));
      const t = Math.pow(ny, 0.55);
      tmp.copy(horCol).lerp(topCol, t);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    geo.attributes.color.needsUpdate = true;
  };
  paint(p.skyTop, p.skyHorizon);

  const mat = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = 'PumpUpCity SkyDome';
  mesh.renderOrder = -950;
  mesh.frustumCulled = false;
  scene.add(mesh);

  return {
    mesh,
    applyPreset(name) {
      const next = WORLD_V2_TIME_PRESETS[name] || WORLD_V2_TIME_PRESETS.evening;
      paint(next.skyTop, next.skyHorizon);
    },
    follow(x, z) {
      mesh.position.set(x, 0, z);
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}
