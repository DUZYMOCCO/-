// アニメ調トゥーン質感の可愛い女の子NPCビルダー＆AF_iter02_legs由来リグ付きGLBローダー
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { applyHeightFog } from './render_profile.mjs?v=113';
import { banditGirlPose } from './girl_pose.mjs?v=102';

export const FRIENDLY_GIRL_GLB = '../assets/models/friendly_girl.glb';
export const ANIME_GIRL_VARIANTS = Object.freeze({
  casual: { url: '../assets/models/girl_casual.glb?v=94', height: 1.56, clip: 'Idle' },
  trader: { url: '../assets/models/girl_trader.glb?v=94', height: 1.40, clip: 'Idle' },
  bandit: { url: '../assets/models/girl_bandit.glb?v=94', height: 1.56, clip: 'Idle' },
});

export function playFriendlyIdle(THREE, root, idle) {
  const mixer = new THREE.AnimationMixer(root);
  const source = mixer.clipAction(idle).play();
  mixer.update(0);

  // Match the idle to the porch pose while keeping the authored breathing, neck and wrist motion.
  const arms = [
    ['upperarm_l', 'lowerarm_l', [0.14, -1, 0.03]],
    ['lowerarm_l', 'hand_l', [0.10, -1, 0.15]],
    ['upperarm_r', 'lowerarm_r', [-0.17, -1, 0.04]],
    ['lowerarm_r', 'hand_r', [-0.04, -1, 0.26]],
  ];
  const clip = idle.clone();
  const inverseParent = new THREE.Quaternion(), offset = new THREE.Quaternion(), key = new THREE.Quaternion();
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  for (const [name, childName, direction] of arms) {
    const bone = root.getObjectByName(name), child = root.getObjectByName(childName);
    const track = clip.tracks.find((item) => item.name === `${name}.quaternion`);
    if (!track || !bone?.parent || child?.parent !== bone) continue;
    bone.parent.getWorldQuaternion(inverseParent).invert();
    from.copy(child.position).applyQuaternion(bone.quaternion).normalize();
    to.set(...direction).applyQuaternion(inverseParent).normalize();
    offset.setFromUnitVectors(from, to);
    for (let i = 0; i < track.values.length; i += 4) {
      key.fromArray(track.values, i).premultiply(offset).normalize().toArray(track.values, i);
    }
    // The forearm correction uses the already corrected upper arm frame.
    bone.quaternion.premultiply(offset);
  }

  source.stop();
  mixer.uncacheClip(idle);
  mixer.clipAction(clip).play();
  mixer.update(0);
  return mixer;
}

/**
 * AF_iter02_legs.blend 由来のリグ付きGLB（1マテリアル・Idleアニメ内蔵）を読み込む。
 * SkinnedMesh.clone(true) のバインド行列ズレを防ぐため、ロードした scene 本体をそのまま返す。
 */
export function loadFriendlyGirlGlb(THREE) {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  const loader = new GLTFLoader();
  const url = new URL(FRIENDLY_GIRL_GLB, import.meta.url).href;
  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        try {
          const root = gltf.scene;
          const materials = new Set(), textures = new Set(), geometries = new Set(), skeletons = new Set();
          root.traverse((obj) => {
            if (!obj.isMesh) return;
            const material = obj.material;
            materials.add(material);
            geometries.add(obj.geometry);
            if (obj.skeleton) skeletons.add(obj.skeleton);
            if (material.map) textures.add(material.map);
            material.roughness = .73;
            if ('specularIntensity' in material) {
              material.specularIntensity = .32;
              material.specularColor.setHex(0xffffff);
            }
            applyHeightFog(material);
            if (obj.isSkinnedMesh) {
              obj.computeBoundingSphere();
              obj.boundingSphere.radius += .12;
            }
          });

          // 身長1.72mへ正規化＆足元 y=0 接地
          const box = new THREE.Box3().setFromObject(root);
          const sz = new THREE.Vector3();
          box.getSize(sz);
          const scale = sz.y > 0.01 ? 1.72 / sz.y : 1;
          root.scale.setScalar(scale);
          box.setFromObject(root);
          root.position.y -= box.min.y;

          const idle = gltf.animations.find((clip) => clip.name === 'Idle');
          const mixer = idle ? playFriendlyIdle(THREE, root, idle) : null;

          resolve({
            group: root,
            mixer,
            dispose: () => {
              mixer?.stopAllAction();
              mixer?.uncacheRoot(root);
              for (const material of materials) material.dispose();
              for (const texture of textures) { texture.dispose(); texture.image?.close?.(); }
              for (const geometry of geometries) geometry.dispose();
              for (const skeleton of skeletons) skeleton.dispose();
            },
          });
        } catch {
          resolve(null);
        }
      },
      undefined,
      () => resolve(null),
    );
  });
}

function prepareAnimeRoot(THREE, root, targetHeight) {
  const materials = new Set(), textures = new Set(), geometries = new Set(), skeletons = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || materials.has(m)) continue;
      materials.add(m);
      if (m.map) textures.add(m.map);
      if ('roughness' in m) m.roughness = Math.max(0.55, m.roughness ?? 0.78);
      applyHeightFog(m);
    }
    geometries.add(obj.geometry);
    if (obj.skeleton) skeletons.add(obj.skeleton);
    if (obj.isSkinnedMesh) {
      obj.frustumCulled = false;
      obj.castShadow = false;
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const sz = new THREE.Vector3();
  box.getSize(sz);
  const scale = sz.y > 0.01 ? targetHeight / sz.y : 1;
  root.scale.setScalar(scale);
  box.setFromObject(root);
  root.position.y -= box.min.y;
  return { materials, textures, geometries, skeletons };
}

/**
 * 服を着せたアニメ調女の子GLB（民家: casual / 行商人: trader）を読み込む。
 */
export function loadAnimeGirlVariant(THREE, variant = 'casual') {
  const cfg = ANIME_GIRL_VARIANTS[variant];
  if (!cfg || typeof window === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const loader = new GLTFLoader();
    const url = new URL(cfg.url, import.meta.url).href;
    loader.load(
      url,
      (gltf) => {
        try {
          const root = gltf.scene;
          const { materials, textures, geometries, skeletons } = prepareAnimeRoot(THREE, root, cfg.height);
          const clip = gltf.animations.find((c) => c.name === cfg.clip) || gltf.animations[0] || null;
          let mixer = null;
          if (clip && THREE.AnimationMixer) {
            mixer = new THREE.AnimationMixer(root);
            mixer.clipAction(clip).play();
            mixer.update(0);
          }
          resolve({
            group: root,
            mixer,
            dispose: () => {
              mixer?.stopAllAction?.();
              mixer?.uncacheRoot?.(root);
              for (const m of materials) m.dispose?.();
              for (const t of textures) { t.dispose?.(); t.image?.close?.(); }
              for (const g of geometries) g.dispose?.();
              for (const s of skeletons) s.dispose?.();
            },
          });
        } catch {
          resolve(null);
        }
      },
      undefined,
      () => resolve(null),
    );
  });
}

function cloneSkinnedHierarchy(THREE, source) {
  const root = source.clone(true);
  const map = new Map();
  const walk = (a, b) => {
    map.set(a, b);
    for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]);
  };
  walk(source, root);
  const skeletons = [];
  for (const [orig, copy] of map) {
    if (!orig.isSkinnedMesh) continue;
    const bones = orig.skeleton.bones.map((b) => map.get(b));
    const skel = new THREE.Skeleton(bones, orig.skeleton.boneInverses);
    copy.bind(skel, orig.bindMatrix);
    copy.frustumCulled = false;
    copy.castShadow = false;
    skeletons.push(skel);
  }
  return { root, skeletons };
}

/**
 * 汚れた服の女山賊・女盗賊（girl_bandit.glb）の共有ライブラリを読み込む。
 */
export async function loadBanditGirlLibrary(THREE) {
  if (typeof window === 'undefined') return null;
  const cfg = ANIME_GIRL_VARIANTS.bandit;
  let gltf;
  try {
    gltf = await new GLTFLoader().loadAsync(new URL(cfg.url, import.meta.url).href);
  } catch {
    return null;
  }
  const source = gltf.scene;
  const { materials, textures, geometries, skeletons: baseSkeletons } = prepareAnimeRoot(THREE, source, cfg.height);
  const instances = new Set();

  function create() {
    const { root, skeletons } = cloneSkinnedHierarchy(THREE, source);
    // 向きを zombie-tps の敵（正面 = -z）へ合わせる
    root.rotation.y = Math.PI;
    const wrap = new THREE.Group();
    wrap.add(root);
    // 同梱クリップの Idle が T ポーズ、Attack も数本しか動かないため、
    // 骨の局所回転を毎フレーム与える（girl_pose.mjs）。
    const bones = {};
    root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
    const hipsBase = bones.Hips ? bones.Hips.position.clone() : null;
    // 腰の沈み（hipsY）は「世界で下向き」の軸へ足す。このリグは Hips の親が
    // -90°X 回転しているため、ローカル +Y は世界の奥行き。軸を取り違えると
    // 倒れた体が横へずれるだけで浮いたままになる。
    const hipsDrop = new THREE.Vector3(0, -1, 0);
    let hipsDropReady = false;
    // バインド姿勢の回転はゼロではない（リグの軸変換）。差分として掛ける。
    const baseQ = {};
    for (const [name, bone] of Object.entries(bones)) baseQ[name] = bone.quaternion.clone();
    const euler = new THREE.Euler(0, 0, 0, 'XYZ');
    const deltaQ = new THREE.Quaternion();
    const targetQ = new THREE.Quaternion();
    let clock = 0, attack = 0, reactName = '', reactProgress = 0;
    let smoothHipsY = 0;
    let initialized = false;
    const REACT = { HurtLight: 'hurt_light', HurtHeavy: 'hurt_heavy', Knockdown: 'knockdown', PainHold: 'pain', Getup: 'getup' };
    const REACT_LEN = { HurtLight: 0.35, HurtHeavy: 0.55, Knockdown: 0.75, PainHold: 1.2, Getup: 0.75 };
    const actor = {
      root: wrap,
      setDistance() {},
      setHitFlash() {},
      update(dt, { clip = 'Idle', speed = 1 } = {}) {
        const step = Math.max(0, Math.min(0.1, dt || 0));
        let state = clip === 'Attack' ? 'attack' : clip === 'Run' ? 'run' : clip === 'Walk' ? 'walk' : 'idle';
        let progress;
        if (REACT[clip]) {
          // 被弾・ダウン・起き上がりは専用の手続きポーズ
          if (clip !== reactName) { reactName = clip; reactProgress = 0; }
          reactProgress = Math.min(1, reactProgress + step / REACT_LEN[clip]);
          state = REACT[clip];
          progress = clip === 'PainHold' ? (clock * 0.55) % 1 : reactProgress;
        } else {
          reactName = '';
        }
        if (state === 'attack') {
          attack += step / 0.9;
          if (attack >= 1) attack = 0.3; // 攻撃が続く間は踏み込みから振り直す
        } else attack = 0;
        const speedMul = (state === 'walk' || state === 'run') && Number.isFinite(speed) ? speed : 1;
        clock += step * (state === 'run' ? 6.8 : state === 'walk' ? 4.8 : 1.0) * speedMul;
        const pose = banditGirlPose({ state, t: clock, attack, progress });
        // 状態遷移のパキッとしたワープを防ぐクォータニオン・スムーズブレンド
        const blendRate = (state === 'attack' || Boolean(REACT[clip])) ? 22 : 14;
        const alpha = !initialized || step <= 0 ? 1 : 1 - Math.exp(-blendRate * step);
        for (const [name, rot] of Object.entries(pose.bones)) {
          const bone = bones[name];
          if (!bone) continue;
          euler.set(rot.x, rot.y, rot.z, rot.order || 'XYZ');
          targetQ.copy(baseQ[name]).multiply(deltaQ.setFromEuler(euler));
          if (alpha >= 0.999) bone.quaternion.copy(targetQ);
          else bone.quaternion.slerp(targetQ, alpha);
        }
        smoothHipsY = alpha >= 0.999 ? pose.hipsY : smoothHipsY + (pose.hipsY - smoothHipsY) * alpha;
        initialized = true;
        if (bones.Hips && hipsBase) {
          if (!hipsDropReady && bones.Hips.parent) {
            const inverseParent = new THREE.Quaternion();
            bones.Hips.parent.updateWorldMatrix(true, false);
            bones.Hips.parent.getWorldQuaternion(inverseParent).invert();
            hipsDrop.set(0, -1, 0).applyQuaternion(inverseParent).normalize();
            hipsDropReady = true;
          }
          bones.Hips.position.copy(hipsBase).addScaledVector(hipsDrop, -smoothHipsY);
        }
      },
      dispose() {
        wrap.removeFromParent();
        for (const s of skeletons) s.dispose();
        instances.delete(actor);
      },
    };
    instances.add(actor);
    actor.update(0, { clip: 'Idle' });
    return actor;
  }

  return {
    create,
    dispose() {
      for (const inst of [...instances]) inst.dispose();
      for (const m of materials) m.dispose?.();
      for (const t of textures) { t.dispose?.(); t.image?.close?.(); }
      for (const g of geometries) g.dispose?.();
      for (const s of baseSkeletons) s.dispose?.();
    },
  };
}

export function createAnimeGirlMesh(THREE) {
  const g = new THREE.Group();
  g.name = 'zr-anime-girl';

  const gradData = new Uint8Array([155, 155, 155, 255, 225, 225, 225, 255, 255, 255, 255, 255]);
  const grad = new THREE.DataTexture(gradData, 3, 1, THREE.RGBAFormat);
  grad.minFilter = THREE.NearestFilter;
  grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;

  const mats = [];
  const toon = (color, emissive = 0x100c0c) => {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, emissive, emissiveIntensity: 0.16 });
    mats.push(m);
    return m;
  };
  const box = (parent, w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon(color));
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  const skin = 0xffe2cc;
  const hair = 0x6b3e2e;
  const ribbon = 0xf26b8a;
  const topCol = 0xf7f2e8;
  const vestCol = 0x4ca87a;
  const skirtCol = 0x3b6e6c;
  const bootCol = 0x5c3e2e;

  // 脚＆ショートブーツ＆ニーソックス
  for (const s of [-1, 1]) {
    box(g, 0.13, 0.16, 0.2, bootCol, s * 0.1, 0.08, 0.02);
    box(g, 0.11, 0.28, 0.12, 0x2e353b, s * 0.1, 0.3, 0);
    box(g, 0.11, 0.18, 0.12, skin, s * 0.1, 0.52, 0);
  }

  // フレアスカート＋リボンベルト
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.31, 0.34, 8), toon(skirtCol));
  skirt.position.set(0, 0.72, 0);
  g.add(skirt);
  box(g, 0.36, 0.07, 0.24, ribbon, 0, 0.88, 0);

  // トップス＋緑のサバイバルベスト＋スカーフ
  box(g, 0.34, 0.38, 0.22, topCol, 0, 1.08, 0);
  box(g, 0.12, 0.36, 0.24, vestCol, -0.11, 1.08, 0);
  box(g, 0.12, 0.36, 0.24, vestCol, 0.11, 1.08, 0);
  box(g, 0.26, 0.08, 0.24, ribbon, 0, 1.27, 0.01);
  // 首
  box(g, 0.12, 0.1, 0.12, skin, 0, 1.32, 0);

  // 左腕（自然に下ろす）
  const armL = new THREE.Group();
  armL.position.set(-0.23, 1.22, 0);
  box(armL, 0.11, 0.2, 0.11, topCol, 0, -0.09, 0);
  box(armL, 0.095, 0.22, 0.095, skin, 0, -0.28, 0);
  armL.rotation.z = -0.14;
  g.add(armL);

  // 右腕（可愛く手を振って挨拶）
  const armR = new THREE.Group();
  armR.position.set(0.23, 1.22, 0);
  box(armR, 0.11, 0.2, 0.11, topCol, 0, -0.09, 0);
  box(armR, 0.095, 0.22, 0.095, skin, 0, -0.28, 0);
  armR.rotation.z = 2.45;
  armR.rotation.x = -0.25;
  g.add(armR);

  // 頭部（アニメ調の大きめ瞳＋白いハイライト＋ピンクチーク＋ふんわりボブ＆サイドテール＋リボン）
  const head = new THREE.Group();
  head.position.set(0, 1.54, 0);
  box(head, 0.34, 0.34, 0.32, skin, 0, 0, 0);
  // 大きめのアニメ目（白目＋茶色の瞳＋白いキラキラハイライト＋まつ毛）
  for (const s of [-1, 1]) {
    box(head, 0.085, 0.085, 0.02, 0xffffff, s * 0.085, 0.01, 0.162);
    box(head, 0.06, 0.072, 0.024, 0x3b2620, s * 0.082, 0.005, 0.168);
    box(head, 0.024, 0.024, 0.028, 0xffffff, s * 0.068, 0.028, 0.172); // ハイライト
    box(head, 0.095, 0.022, 0.024, 0x2c1b16, s * 0.085, 0.06, 0.168);  // まつ毛
    box(head, 0.065, 0.032, 0.018, 0xffa6b4, s * 0.11, -0.055, 0.162); // チーク
  }
  // 小さな笑顔の口
  box(head, 0.07, 0.022, 0.02, 0xd86b72, 0, -0.085, 0.164);

  // ふんわり前髪・サイド・後ろ髪・ポニーテール＋リボン
  box(head, 0.38, 0.1, 0.36, hair, 0, 0.17, -0.01);
  box(head, 0.36, 0.075, 0.06, hair, 0, 0.115, 0.155); // 前髪
  box(head, 0.07, 0.28, 0.16, hair, -0.175, 0.0, 0.04); // 左サイド髪
  box(head, 0.07, 0.28, 0.16, hair, 0.175, 0.0, 0.04);  // 右サイド髪
  box(head, 0.38, 0.26, 0.1, hair, 0, 0.02, -0.16);     // 後ろ髪
  // ポニーテール＆リボン
  box(head, 0.14, 0.09, 0.08, ribbon, 0, 0.14, -0.2);
  const tail = box(head, 0.12, 0.34, 0.11, hair, 0, -0.02, -0.25, 0.32, 0, 0);

  g.add(head);
  g.userData.head = head;
  g.userData.armR = armR;
  g.userData.tail = tail;
  g.userData.disposeMats = () => {
    grad.dispose();
    for (const m of mats) m.dispose();
  };
  return g;
}
