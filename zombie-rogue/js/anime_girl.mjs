// アニメ調の女の子NPCローダー（doll_f.glb + アニメ調トゥーン質感・1〜2体限定で超軽量）
import { GLTFLoader } from '../vendor/GLTFLoader.js';

export const ANIME_GIRL_ASSETS = Object.freeze({
  model: '../assets/models/doll_f.glb',
  skinTex: '../assets/tex/skin_01_light.png',
  outfitTex: '../assets/tex/outfit_drifter_a.png',
});

let cachedPromise = null;

function createToonGradient(THREE) {
  const data = new Uint8Array([145, 145, 145, 255, 225, 225, 225, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export function loadAnimeGirl(THREE) {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  if (cachedPromise) return cachedPromise;

  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  const modelUrl = new URL(ANIME_GIRL_ASSETS.model, import.meta.url).href;
  const skinUrl = new URL(ANIME_GIRL_ASSETS.skinTex, import.meta.url).href;
  const outfitUrl = new URL(ANIME_GIRL_ASSETS.outfitTex, import.meta.url).href;

  cachedPromise = new Promise((resolve) => {
    loader.load(
      modelUrl,
      (gltf) => {
        try {
          const root = gltf.scene;
          const grad = createToonGradient(THREE);
          const skinTex = texLoader.load(skinUrl);
          skinTex.flipY = false;
          if ('colorSpace' in skinTex && THREE.SRGBColorSpace) skinTex.colorSpace = THREE.SRGBColorSpace;
          const outfitTex = texLoader.load(outfitUrl);
          outfitTex.flipY = false;
          if ('colorSpace' in outfitTex && THREE.SRGBColorSpace) outfitTex.colorSpace = THREE.SRGBColorSpace;

          root.traverse((obj) => {
            if (!obj.isMesh) return;
            const n = (obj.name || '').toLowerCase();
            const isOutfit = n.includes('cloth') || n.includes('outfit') || n.includes('shirt') || n.includes('pants') || n.includes('boot') || n.includes('skirt');
            const origMap = obj.material?.map || (isOutfit ? outfitTex : skinTex);
            const mat = new THREE.MeshToonMaterial({
              color: 0xffffff,
              map: origMap,
              gradientMap: grad,
              emissive: 0x1a1412,
              emissiveIntensity: 0.22,
            });
            obj.material = mat;
            obj.castShadow = false;
            obj.receiveShadow = false;
          });

          // ゲーム内キャラクター身長（約1.72m）に自動正規化＆足元 y=0 接地
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          box.getSize(size);
          const h = size.y > 0.01 ? size.y : 1.72;
          const scale = 1.72 / h;
          root.scale.setScalar(scale);
          box.setFromObject(root);
          root.position.y -= box.min.y;

          const wrap = new THREE.Group();
          wrap.name = 'zr-anime-girl';
          wrap.add(root);
          resolve({ group: wrap, animations: gltf.animations || [] });
        } catch {
          resolve(null);
        }
      },
      undefined,
      () => resolve(null),
    );
  });

  return cachedPromise;
}
