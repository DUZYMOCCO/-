/**
 * ABYSS DIVE — Hermes 納品 `.glb` 3D モデル自動差し替えローダー（v5.12.0 パフォーマンス最適化版）
 *
 * - テンプレート読み込み時に 1 回だけ深海リムライト補正を適用し、非発光マテリアルは全個体で共有する
 *   （個体ごとのシェーダー再コンパイルによる移動時カクつき・ドローコール増加を根絶）。
 * - SkinnedMesh（ボーン付き `.glb`）は `cloneWithSkeleton()` でボーン参照を独立再バインド。
 */

import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

export const AVAILABLE_GLB_MODELS = Object.freeze({
  submersible_stage1: true,
  submersible_stage2: true,
  submersible_stage3: true,
  stingray: true,
  predator_hunter: true,
  giant_manta: true,
  jelly_territorial: true,
  boss_geocrab: true,
  landmark_base1: true,
  landmark_mark1_dock: true,
  landmark_ruins_arch: true,
  jupiter_ribbon_jelly: true,
  solar_phoenix_ray: true,
  boss_leviathan: true,
});

const loader = new GLTFLoader();
const cache = new Map();

function applyDeepSeaCreatureRim(mat, rimHex = 0x3ec8f0, rimPower = 2.8, rimStrength = 0.42) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.__abyssRimApplied) return;
  mat.userData.__abyssRimApplied = true;
  if (!mat.roughnessMap && typeof mat.roughness === 'number' && mat.roughness > 0.58) {
    mat.roughness = mat.roughness * 0.72;
  }
  if (mat.normalScale && mat.normalMap) {
    mat.normalScale.set(1.35, 1.35);
  }
  const rimCol = new THREE.Color(rimHex);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimCol = { value: rimCol };
    shader.uniforms.uRimPow = { value: rimPower };
    shader.uniforms.uRimStr = { value: rimStrength };
    shader.fragmentShader =
      `uniform vec3 uRimCol;\nuniform float uRimPow;\nuniform float uRimStr;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `vec3 _vDir = normalize(vViewPosition);
        float _fres = pow(1.0 - clamp(abs(dot(normalize(normal), _vDir)), 0.0, 1.0), uRimPow);
        gl_FragColor.rgb += uRimCol * _fres * uRimStr;
        #include <dithering_fragment>`
      );
  };
  mat.customProgramCacheKey = () => `abyss_creature_rim_${rimHex.toString(16)}`;
}

export function loadSharedGLB(key) {
  if (!AVAILABLE_GLB_MODELS[key]) return Promise.resolve(null);
  if (cache.has(key)) return cache.get(key);
  const url = new URL(`../assets/models/${key}.glb`, import.meta.url).href;
  const p = new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => resolve(gltf && gltf.scene ? gltf.scene : null),
      undefined,
      () => resolve(null)
    );
  });
  cache.set(key, p);
  return p;
}

/**
 * SkinnedMesh のボーン参照を複製先ツリーへ正しく再バインドするクローン関数（SkeletonUtils.clone 互換）。
 */
function cloneWithSkeleton(source) {
  const sourceLookup = new Map();
  const cloneLookup = new Map();
  const clone = source.clone(true);

  function parallelTraverse(a, b, cb) {
    cb(a, b);
    for (let i = 0; i < a.children.length; i++) {
      parallelTraverse(a.children[i], b.children[i], cb);
    }
  }
  parallelTraverse(source, clone, (sNode, cNode) => {
    sourceLookup.set(cNode, sNode);
    cloneLookup.set(sNode, cNode);
  });

  clone.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const srcMesh = sourceLookup.get(node);
    const srcBones = srcMesh.skeleton.bones;
    const newBones = srcBones.map((b) => cloneLookup.get(b) || b);
    node.skeleton = srcMesh.skeleton.clone();
    node.skeleton.bones = newBones;
    node.bindMatrix.copy(srcMesh.bindMatrix);
    node.bind(node.skeleton, node.bindMatrix);
  });
  return clone;
}

/**
 * ロード済みテンプレートを複製し、可動ノード参照を返す。
 * 非発光マテリアルはテンプレート側で 1 回だけリム補正して全個体で共有し、
 * 発光制御が必要なノード（LureEmissive / GlowEmissive / WeakCore）のみ個別クローンする。
 */
export function instantiateGLBCreature(template, opts = {}) {
  const rimHex = opts.rimHex ?? 0x3ec8f0;
  // テンプレート側の非発光マテリアルに 1 回だけリム補正を適用（全クローンで同一シェーダー共有！）
  if (!template.userData.__abyssPrepared) {
    template.userData.__abyssPrepared = true;
    template.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.name !== 'LureEmissive' && obj.name !== 'GlowEmissive' && obj.name !== 'WeakCore') {
        applyDeepSeaCreatureRim(obj.material, rimHex);
      }
    });
  }

  const wrapper = new THREE.Group();
  const inner = cloneWithSkeleton(template);
  if (opts.flipForLookAt) {
    inner.rotation.y = Math.PI;
  }
  wrapper.add(inner);

  const nodes = {
    tailPivot: null,
    wingL: null,
    wingR: null,
    bell: null,
    tentacles: null,
    ribbonL: null,
    ribbonR: null,
    clawL: null,
    clawR: null,
    head: null,
    jaw: null,
    bodySeg1: null,
    bodySeg2: null,
    weakCore: null,
    emissiveMat: null,
  };
  inner.traverse((obj) => {
    if (obj.name === 'TailPivot') nodes.tailPivot = obj;
    else if (obj.name === 'WingL') nodes.wingL = obj;
    else if (obj.name === 'WingR') nodes.wingR = obj;
    else if (obj.name === 'Bell') nodes.bell = obj;
    else if (obj.name === 'Tentacles') nodes.tentacles = obj;
    else if (obj.name === 'RibbonL') nodes.ribbonL = obj;
    else if (obj.name === 'RibbonR') nodes.ribbonR = obj;
    else if (obj.name === 'ClawL') nodes.clawL = obj;
    else if (obj.name === 'ClawR') nodes.clawR = obj;
    else if (obj.name === 'Head') nodes.head = obj;
    else if (obj.name === 'Jaw') nodes.jaw = obj;
    else if (obj.name === 'BodySeg1') nodes.bodySeg1 = obj;
    else if (obj.name === 'BodySeg2') nodes.bodySeg2 = obj;
    else if (obj.name === 'WeakCore') nodes.weakCore = obj;

    if (obj.isMesh && obj.material && (obj.name === 'LureEmissive' || obj.name === 'GlowEmissive' || obj.name === 'WeakCore')) {
      obj.material = obj.material.clone();
      nodes.emissiveMat = obj.material;
    }
  });
  return { root: wrapper, nodes };
}
