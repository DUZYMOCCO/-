/**
 * ABYSS DIVE — メビウス屈折波紋バリア・カスタムシェーダー（STORY.md §2.7 / §5 準拠）
 *
 * 「主役は絶景」のライティング方針に従い、通常時はほぼ透明に溶け込み、
 * バリアモード展開・接近・被弾・デュアル連結時のみ Fresnel 縁光と
 * 電磁波紋リング（ゴールド＆エメラルド）が球面を伝って広がる低負荷 1 ドローコール表現。
 */

import * as THREE from '../../vendor/three.module.min.js';

const VERT = /* glsl */ `
varying vec3 vNormalV;
varying vec3 vViewDir;
varying vec3 vLocalDir;

void main() {
  vLocalDir = normalize(position);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalV = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

const FRAG = /* glsl */ `
precision highp float;

varying vec3 vNormalV;
varying vec3 vViewDir;
varying vec3 vLocalDir;

uniform float uTime;
uniform float uStrength;   // 0..1: バリア展開強度
uniform float uHitTime;    // 0..1: 波紋進行度（0=発火直後、1=減衰完了）
uniform vec3  uHitDir;     // 球面上の接触方向（正規化済み）
uniform vec3  uColCore;    // エメラルド基調
uniform vec3  uColRim;     // 黄金リム

void main() {
  float ndotv = abs(dot(normalize(vNormalV), normalize(vViewDir)));
  float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.8);

  // 極細の電磁干渉波（絶景を塞がない上品な屈折感）
  float wave = 0.5 + 0.5 * sin(vLocalDir.y * 26.0 - uTime * 3.8 + vLocalDir.z * 14.0);
  float shimmer = smoothstep(0.65, 1.0, wave) * 0.22;

  // 接触点から全周へ広がる電磁波紋リング（被弾・接近・展開ロック時に発火）
  float angDist = acos(clamp(dot(normalize(vLocalDir), normalize(uHitDir)), -1.0, 1.0)) / 3.14159265;
  float rippleRadius = uHitTime * 1.15;
  float rippleBand = exp(-pow((angDist - rippleRadius) * 16.0, 2.0));
  float rippleFade = (1.0 - smoothstep(0.0, 1.0, uHitTime)) * step(0.001, 1.0 - uHitTime);
  float ripple = rippleBand * rippleFade * 1.35;

  // 縁はエメラルド〜黄金、波紋は白金〜黄金に輝く
  vec3 col = mix(uColCore, uColRim, fresnel * 0.72 + ripple * 0.65);
  col += vec3(1.0, 0.94, 0.74) * ripple * 0.55;

  float baseAlpha = uStrength * (fresnel * 0.52 + shimmer * fresnel * 0.45);
  float alpha = clamp(baseAlpha + ripple * 0.65, 0.0, 0.82);

  if (alpha < 0.006) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

export function createMobiusShieldMesh(radius = 0.42) {
  const geo = new THREE.SphereGeometry(radius, 28, 20);
  const uniforms = {
    uTime:     { value: 0 },
    uStrength: { value: 0 },
    uHitTime:  { value: 1.0 },
    uHitDir:   { value: new THREE.Vector3(0, 0, -1) },
    uColCore:  { value: new THREE.Color(0x52ebb8) },
    uColRim:   { value: new THREE.Color(0xffd87a) },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.renderOrder = 20;

  let hitClock = 1.0;

  function triggerRipple(dirX = 0, dirY = 0, dirZ = -1) {
    uniforms.uHitDir.value.set(dirX, dirY, dirZ).normalize();
    hitClock = 0.0;
    uniforms.uHitTime.value = 0.0;
    mesh.visible = true;
  }

  function update(dt, elapsed, strength) {
    uniforms.uTime.value = elapsed;
    uniforms.uStrength.value = strength;
    if (hitClock < 1.0) {
      hitClock = Math.min(1.0, hitClock + dt * 1.45);
      uniforms.uHitTime.value = hitClock;
    }
    mesh.visible = strength > 0.03 || hitClock < 0.99;
  }

  return { mesh, uniforms, triggerRipple, update };
}
