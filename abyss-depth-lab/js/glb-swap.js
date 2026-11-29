/**
 * ABYSS DIVE — Hermes 納品 `.glb` 3D モデル自動差し替えローダー（受け皿）
 *
 * `docs/HERMES_TASKS.md` で制作された 3D 生物・進化自艇モデルが
 * `assets/models/` にマージされた際、1 行登録するだけで既存プレースホルダを
 * 自動差し替え＆可動ノード（TailPivot / LureEmissive / WingL/R / Bell / GlowEmissive）を
 * 実時間連動させる。未納品モデルに対する無駄な 404 リクエストは一切発生させない。
 */

import { GLTFLoader } from '../vendor/GLTFLoader.js';

/**
 * リポジトリへ正式マージ済みのモデル一覧。
 * Hermes の納品ブランチを main へ取り込んだ際にここを true にするだけで自動有効化される。
 */
export const AVAILABLE_GLB_MODELS = Object.freeze({
  submersible_stage1: true,
  submersible_stage2: false,
  predator_hunter: false,
  giant_manta: false,
  jelly_territorial: false,
  boss_geocrab: false,
});

const loader = new GLTFLoader();
const cache = new Map(); // key -> Promise<THREE.Group | null>

/**
 * 指定キーの `.glb` モデルをキャッシュ付きで非同期ロードする（未登録なら即 null）。
 */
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
 * ロード済みテンプレートを複製し、HERMES_3D_SPEC.md / HERMES_TASKS.md 準拠の
 * 可動ノード参照を抽出して返す。
 */
export function instantiateGLBCreature(template) {
  const root = template.clone(true);
  const nodes = {
    tailPivot: null,
    wingL: null,
    wingR: null,
    bell: null,
    tentacles: null,
    emissiveMat: null,
  };
  root.traverse((obj) => {
    if (obj.name === 'TailPivot') nodes.tailPivot = obj;
    else if (obj.name === 'WingL') nodes.wingL = obj;
    else if (obj.name === 'WingR') nodes.wingR = obj;
    else if (obj.name === 'Bell') nodes.bell = obj;
    else if (obj.name === 'Tentacles') nodes.tentacles = obj;
    if ((obj.name === 'LureEmissive' || obj.name === 'GlowEmissive') && obj.isMesh && obj.material) {
      obj.material = obj.material.clone();
      nodes.emissiveMat = obj.material;
    }
  });
  return { root, nodes };
}
