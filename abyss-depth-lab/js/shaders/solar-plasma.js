/**
 * ABYSS DIVE — 第 5 章「太陽内部の黄金の海」3 層プラズマオーロラ・カスタムシェーダー
 *
 * 深度（uLayer: 0.0 → 1.0）に応じて 3 層の絶景を滑らかに遷移する:
 *   0.00〜0.35: 対流層（琥珀〜黄金に脈動するオーロラの海）
 *   0.35〜0.72: 磁場ループ回廊（蒼白〜紫紺の重厚な磁力線アーチ）
 *   0.72〜1.00: 太陽核（静謐なる白銀の極光聖域）
 *
 * 1 ドローコールのスカイ＆ボリューム球＋磁場ループアーチ群で構成し、iPhone 60fps を維持。
 */

import * as THREE from '../../vendor/three.module.min.js';

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;

uniform float uTime;
uniform float uLayer; // 0.0=対流層(琥珀黄金) / 0.5=磁場ループ(蒼白紫紺) / 1.0=太陽核(白銀極光)

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float fbm(vec3 p) {
  float v = 0.0, a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.04 + vec3(0.7, -0.5, 0.9);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float t = uTime * 0.18;

  // マルチレイヤー 3D プラズマ乱流＋オーロラ帯
  vec3 flow = d * 3.1 + vec3(sin(t) * 0.6, t * 1.15, cos(t * 0.8) * 0.6);
  float n1 = fbm(flow);
  float n2 = fbm(d * 5.8 - vec3(t * 0.7, n1 * 1.8, -t * 0.9));
  float aurora = smoothstep(0.32, 0.86, sin(d.y * 6.0 + n1 * 5.5 - uTime * 0.55) * 0.5 + 0.5);
  float plasma = clamp(n1 * 0.55 + n2 * 0.45, 0.0, 1.0);

  // 第 1 層: 対流層（琥珀〜黄金のオーロラ海）
  vec3 cConvDark = vec3(0.22, 0.06, 0.02);
  vec3 cConvMid  = vec3(0.88, 0.42, 0.08);
  vec3 cConvHot  = vec3(1.00, 0.84, 0.36);
  vec3 colConv = mix(cConvDark, cConvMid, smoothstep(0.18, 0.68, plasma));
  colConv = mix(colConv, cConvHot, aurora * smoothstep(0.45, 0.88, n2));

  // 第 2 層: 磁場ループ回廊（蒼白〜紫紺の磁力線）
  vec3 cMagDark = vec3(0.05, 0.04, 0.16);
  vec3 cMagMid  = vec3(0.18, 0.28, 0.68);
  vec3 cMagArc  = vec3(0.68, 0.90, 1.00);
  float magRibbon = smoothstep(0.58, 0.92, sin((d.x * 7.0 + d.z * 5.0) + n1 * 6.0 + uTime * 0.7) * 0.5 + 0.5);
  vec3 colMag = mix(cMagDark, cMagMid, plasma);
  colMag = mix(colMag, cMagArc, magRibbon * 0.85);

  // 第 3 層: 太陽核（静謐なる白銀の極光聖域）
  vec3 cCoreBase = vec3(0.24, 0.32, 0.44);
  vec3 cCoreGlow = vec3(0.86, 0.93, 1.00);
  vec3 cCoreGold = vec3(1.00, 0.96, 0.82);
  vec3 colCore = mix(cCoreBase, cCoreGlow, smoothstep(0.2, 0.8, plasma));
  colCore = mix(colCore, cCoreGold, aurora * 0.55);

  // 深度 uLayer に応じて 3 層を滑らか補間
  float t1 = smoothstep(0.20, 0.50, uLayer);
  float t2 = smoothstep(0.58, 0.88, uLayer);
  vec3 col = mix(mix(colConv, colMag, t1), colCore, t2);

  // 下方（太陽中心側）から差し込む柔らかい極光グラデーション
  float downGlow = smoothstep(0.4, -0.95, d.y);
  col += mix(vec3(0.42, 0.22, 0.05), vec3(0.32, 0.44, 0.60), t2) * downGlow * 0.45;

  // 映画的トーン圧縮（眩しすぎず絶景の立体感を保つ）
  col = col / (1.0 + col * 0.38);
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * 太陽内部 3 層プラズマ海グループ（スカイ球＋磁場ループアーチ群）を生成する。
 */
export function createSolarPlasmaRealm() {
  const group = new THREE.Group();
  group.visible = false;

  // 1) 360° プラズマオーロラ・スカイドーム（カメラ追従）
  const skyGeo = new THREE.SphereGeometry(110, 32, 24);
  const skyUniforms = {
    uTime:  { value: 0 },
    uLayer: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // 2) 磁場ループ回廊＆プラズマ対流リング（12 本の巨大な弧を描く磁力線アーチ）
  const archGroup = new THREE.Group();
  const archMats = [];
  const archGeo = new THREE.TorusGeometry(26, 0.55, 10, 48, Math.PI * 1.35);
  for (let i = 0; i < 12; i++) {
    const fy = i / 11;
    const col = fy < 0.36 ? 0xffb84a : (fy < 0.72 ? 0x7cb8ff : 0xeef6ff);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const m = new THREE.Mesh(archGeo, mat);
    m.position.set(Math.sin(i * 1.3) * 14, -22 - fy * 840, Math.cos(i * 1.3) * 14);
    m.rotation.set(0.35 + (i % 3) * 0.25, i * 0.72, 0.4);
    m.scale.setScalar(0.85 + (i % 4) * 0.22);
    archGroup.add(m);
    archMats.push(mat);
  }
  group.add(archGroup);

  function update(elapsed, cameraPos, layerFrac) {
    skyUniforms.uTime.value = elapsed;
    skyUniforms.uLayer.value = layerFrac;
    skyMesh.position.copy(cameraPos);
    for (let i = 0; i < archGroup.children.length; i++) {
      const a = archGroup.children[i];
      a.rotation.z = 0.4 + Math.sin(elapsed * 0.35 + i) * 0.14;
      archMats[i].opacity = 0.22 + 0.14 * Math.sin(elapsed * 1.4 + i * 0.9);
    }
  }

  return { group, update };
}
