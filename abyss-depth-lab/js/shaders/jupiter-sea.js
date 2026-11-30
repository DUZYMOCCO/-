/**
 * ABYSS DIVE — 第 4 章「木星内部海（4,000〜40,000 マイル）」液体金属水素＆磁力線ホログラム海
 *
 * 深度（uLayer: 0.0 → 1.0）に応じて 3 層へ滑らかに遷移する:
 *   0.00〜0.35: 上層・液体水素大対流層（深藍〜蒼紺の帯流＋遠雷のような放電脈動）
 *   0.35〜0.72: 中層・超臨界水素＆磁力線ホログラム回廊（シアン〜エメラルドの磁場帯）
 *   0.72〜1.00: 深層・液体金属水素海（白銀〜蒼紫の鏡面金属光沢と静謐な極光）
 *
 * さらに大対流を漂う「スカベンジ漂流残骸（InstancedMesh 1dc）」と
 * 「磁力線リング群（InstancedMesh 1dc）」を含め、合計わずか 3 ドローコールで超軽量描画する。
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
uniform float uLayer; // 0.0=液体水素大対流 / 0.5=磁力線ホログラム / 1.0=液体金属水素海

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
    p = p * 2.02 + vec3(1.1, -0.4, 0.8);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float t = uTime * 0.14;

  // 木星特有の横帯大対流＋垂直縦穴のうねり
  vec3 flow = vec3(d.x * 3.4 + t * 0.9, d.y * 5.2 - t * 0.6, d.z * 3.4 - t * 0.5);
  float n1 = fbm(flow);
  float n2 = fbm(d * 6.2 + vec3(-t * 0.8, n1 * 1.6, t * 0.7));
  float bands = sin(d.y * 10.0 + n1 * 4.2 + uTime * 0.35) * 0.5 + 0.5;
  float holo = smoothstep(0.68, 0.96, sin((d.x * 8.0 - d.z * 8.0) + n2 * 5.0 - uTime * 0.85) * 0.5 + 0.5);

  // 上層: 液体水素大対流（深藍〜蒼紺＋琥珀帯）
  vec3 cUpper = mix(vec3(0.03, 0.07, 0.16), vec3(0.10, 0.24, 0.44), bands * 0.7 + n1 * 0.3);
  cUpper += vec3(0.32, 0.20, 0.10) * smoothstep(0.62, 0.92, n2) * bands * 0.45;

  // 中層: 超臨界水素＆磁力線ホログラム（蒼青〜シアン・エメラルド）
  vec3 cMid = mix(vec3(0.04, 0.12, 0.24), vec3(0.14, 0.46, 0.58), n1);
  cMid += vec3(0.38, 0.92, 0.98) * holo * 0.65;

  // 深層: 液体金属水素海（白銀〜蒼紫の鏡面金属光沢）
  vec3 cMetal = mix(vec3(0.10, 0.12, 0.26), vec3(0.56, 0.68, 0.86), smoothstep(0.22, 0.82, n2));
  cMetal += vec3(0.74, 0.86, 1.00) * holo * 0.55;

  float t1 = smoothstep(0.18, 0.50, uLayer);
  float t2 = smoothstep(0.56, 0.88, uLayer);
  vec3 col = mix(mix(cUpper, cMid, t1), cMetal, t2);

  // 縦穴下方から湧き上がる金属水素の淡い極光
  float coreUp = smoothstep(0.35, -0.92, d.y);
  col += mix(vec3(0.08, 0.24, 0.38), vec3(0.30, 0.36, 0.56), t2) * coreUp * 0.52;

  col = col / (1.0 + col * 0.35);
  gl_FragColor = vec4(col, 1.0);
}
`;

const TAU = Math.PI * 2;

/**
 * 木星内部海ステージ（3 層液体金属水素スカイ＋磁力線リング 1dc＋スカベンジ漂流残骸 1dc）を生成する。
 */
export function createJupiterSeaRealm() {
  const group = new THREE.Group();
  group.visible = false;

  // 1) 360° 液体金属水素＆磁力線スカイドーム（1dc）
  const skyGeo = new THREE.SphereGeometry(112, 32, 24);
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

  // 2) 磁力線ホログラムリング群（InstancedMesh 1dc で 14 本の巨大磁場リング）
  const RING_COUNT = 14;
  const ringGeo = new THREE.TorusGeometry(28, 0.36, 8, 48);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x76e8ff,
    transparent: true,
    opacity: 0.30,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringInst = new THREE.InstancedMesh(ringGeo, ringMat, RING_COUNT);
  const _dummy = new THREE.Object3D();
  const ringSeeds = [];
  for (let i = 0; i < RING_COUNT; i++) {
    const fy = i / (RING_COUNT - 1);
    const seed = {
      x: Math.sin(i * 1.4) * 14.0,
      y: -18 - fy * 860,
      z: Math.cos(i * 1.1) * 14.0,
      rx: Math.PI * 0.5 + Math.sin(i * 0.9) * 0.28,
      ry: i * 0.55,
      sc: 0.82 + (i % 4) * 0.16,
    };
    ringSeeds.push(seed);
    _dummy.position.set(seed.x, seed.y, seed.z);
    _dummy.rotation.set(seed.rx, seed.ry, 0);
    _dummy.scale.setScalar(seed.sc);
    _dummy.updateMatrix();
    ringInst.setMatrixAt(i, _dummy.matrix);
  }
  ringInst.instanceMatrix.needsUpdate = true;
  group.add(ringInst);

  // 3) スカベンジ漂流残骸フィールド（InstancedMesh 1dc で 24 個の漂流金属パーツ）
  const DEBRIS_COUNT = 24;
  const debrisGeo = new THREE.DodecahedronGeometry(0.95, 0);
  debrisGeo.scale(1.4, 0.55, 0.9);
  const debrisMat = new THREE.MeshStandardMaterial({
    color: 0xaad4e8,
    emissive: 0x38c8ff,
    emissiveIntensity: 0.75,
    roughness: 0.38,
    metalness: 0.65,
  });
  const debrisInst = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_COUNT);
  const debrisList = [];
  for (let i = 0; i < DEBRIS_COUNT; i++) {
    const fy = 0.06 + (i / DEBRIS_COUNT) * 0.88;
    const ang = (i * 2.399963) % TAU;
    const rad = 5.5 + (i % 4) * 3.8;
    const item = {
      x: Math.cos(ang) * rad,
      y: -fy * 890,
      z: Math.sin(ang) * rad,
      ph: i * 1.3,
      value: 45 + Math.round(fy * 35),
      collected: false,
    };
    debrisList.push(item);
  }
  group.add(debrisInst);

  function update(elapsed, cameraPos, layerFrac, playerPos, onScavenge) {
    skyUniforms.uTime.value = elapsed;
    skyUniforms.uLayer.value = layerFrac;
    skyMesh.position.copy(cameraPos);

    for (let i = 0; i < RING_COUNT; i++) {
      const s = ringSeeds[i];
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(s.rx, s.ry + elapsed * (i % 2 === 0 ? 0.14 : -0.12), Math.sin(elapsed * 0.3 + i) * 0.12);
      _dummy.scale.setScalar(s.sc);
      _dummy.updateMatrix();
      ringInst.setMatrixAt(i, _dummy.matrix);
    }
    ringInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const d = debrisList[i];
      if (d.collected) {
        _dummy.position.set(0, -9999, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        debrisInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const dy = d.y + Math.sin(elapsed * 1.1 + d.ph) * 0.85;
      _dummy.position.set(d.x, dy, d.z);
      _dummy.rotation.set(elapsed * 0.4 + d.ph, elapsed * 0.65 + d.ph, 0.3);
      _dummy.scale.setScalar(1.0);
      _dummy.updateMatrix();
      debrisInst.setMatrixAt(i, _dummy.matrix);

      if (playerPos) {
        const dx = d.x - playerPos.x;
        const ddy = dy - playerPos.y;
        const dz = d.z - playerPos.z;
        if (dx * dx + ddy * ddy + dz * dz < 10.5) {
          d.collected = true;
          if (onScavenge) onScavenge(d.value, { x: d.x, y: dy, z: d.z });
        }
      }
    }
    debrisInst.instanceMatrix.needsUpdate = true;
  }

  return { group, update };
}
