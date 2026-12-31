/**
 * 僕、アルバイトォォ！3D — Three.js レンダリング・リアル人体リグ・カウンター商品・レイキャストコントローラ
 */
import { createWorldScenery } from './world-scenery.js?v=72';
import {roadAttitude} from './road-network.js?v=67';
import {Ragdolls} from './ragdoll.js?v=67';
import {streetZ} from './avenue.js?v=69';
import {chaseDistance,pedestrianStep} from './drive.js?v=67';
import {createCrashView} from './crash-view.js?v=67';
import * as THREE from '../vendor/r188/three.module.min.js';
import { GLTFLoader } from '../vendor/r188/GLTFLoader.js';
import { buildKonbiniScene } from './store-builder.js?v=72';
import { createHumanRig, updateHumanRig, applyPhysicalPose, disposeHumanRig } from './character-rig.js?v=67';
import {homeShot} from './home-plan.js?v=67';
import { setTownColliders, removeTownCollidersByBldId, setDynamicRubbleColliders, clearTownColliders } from './engine.js?v=73';
import { UNDERPASS_BRIDGES } from './railway-grade.js?v=67';
import { TIME_PRESETS } from './exterior-scenery.js?v=70';

// Keep the chase view below a railway deck only when following the lower
// road. Do not treat the upper deck as the drivable surface or a solid wall.
export function underpassChaseY(x,z,y,roadY) {
  for(const b of UNDERPASS_BRIDGES){
    const dx=x-b.x,dz=z-b.z;
    if(Math.abs(dx)>25||Math.abs(dz)>25)continue;
    const sin=Math.sin(b.railYaw),cos=Math.cos(b.railYaw);
    if(Math.abs(dx*sin+dz*cos)>b.spanHalf+1.1||Math.abs(-dx*cos+dz*sin)>5.2)continue;
    const ceiling=b.bridgeY-b.girderDepth-.35;
    if(roadY+.75<ceiling)y=Math.min(y,ceiling);
  }
  return y;
}

const SKY_LANDMARKS = [
  { id: 'lm_store', label: '🏪 ミニ撃ストップ', x: 0, y: 12, z: 0 },
  { id: 'lm_seven', label: '🏪 セブンイレブン', x: 227, y: 12, z: -2 },
  { id: 'lm_elem', label: '🏫 美原小学校', x: 109, y: 20, z: 83 },
  { id: 'lm_kita', label: '🏫 所沢北高校', x: 329.1, y: 19, z: 80 },
  { id: 'lm_hosp', label: '🏥 所沢美原総合病院', x: 290, y: 34, z: -32 },
  { id: 'lm_shin', label: '🚃 新所沢駅', x: -225, y: 28, z: -439 },
  { id: 'lm_koku_st', label: '🚃 航空公園駅', x: -1059, y: 28, z: 505 },
  { id: 'lm_koku_pk', label: '✈️ 所沢航空記念公園', x: -1093, y: 28, z: 1309 },
  { id: 'lm_tokoro', label: '🚃 所沢駅', x: -2321.5, y: 30, z: 1151.2 },
  { id: 'lm_higashi', label: '🚃 東所沢駅', x: -600.6, y: 30, z: 4896.2 },
  { id: 'lm_nishi', label: '🚃 西所沢駅', x: -2240.6, y: 30, z: -470.6 },
  { id: 'lm_sayama', label: '🚃 狭山ヶ丘駅', x: -154.5, y: 30, z: -4013.3 },
  { id: 'lm_dome', label: '🏟️ 西武球場前駅', x: -4552.7, y: 30, z: -3248.6 },
];

/**
 * 夕暮れトワイライト＆店内蛍光灯・街ネオンを焼き込んだ軽量環境マップ（PMREM IBL）
 * 1回だけ生成して車・ガラス・金属ハンマー・床の映り込みを劇的に向上させる。
 */
function buildTimeEnvMap(THREE, renderer, preset = TIME_PRESETS.evening) {
  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(20, 20, 12);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uH: { value: new THREE.Color(preset.horizon) },
      uM: { value: new THREE.Color(preset.mid) },
      uZ: { value: new THREE.Color(preset.zenith) },
      uG: { value: new THREE.Color(preset.hemiGround) },
    },
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vD;
      void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uH;
      uniform vec3 uM;
      uniform vec3 uZ;
      uniform vec3 uG;
      varying vec3 vD;
      void main() {
        float h = vD.y;
        vec3 col;
        if (h >= 0.0) {
          col = mix(uH, uM, smoothstep(0.0, 0.26, h));
          col = mix(col, uZ, smoothstep(0.22, 0.85, h));
        } else {
          col = mix(uG * 0.65, uG * 0.28, smoothstep(0.0, -0.6, h));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // 天井蛍光灯ストリップ（金属・床・車のハイライト用）
  const stripGeo = new THREE.PlaneGeometry(14, 1.8);
  const stripMat = new THREE.MeshBasicMaterial({ color: preset.isDay ? '#ffffff' : '#fff7e6', side: THREE.DoubleSide });
  for (const z of [-4, 4]) {
    const m = new THREE.Mesh(stripGeo, stripMat);
    m.rotation.x = Math.PI * 0.5;
    m.position.set(0, 9, z);
    envScene.add(m);
  }
  // 昼の太陽スペキュラハイライト（ボディのクリアコート＆ガラス反射ライン）
  let sunDisc = null;
  if (preset.isDay && preset.sunDir) {
    const sGeo = new THREE.CircleGeometry(3.2, 20);
    const sMat = new THREE.MeshBasicMaterial({ color: preset.sunColor || '#fffde8', side: THREE.DoubleSide });
    sunDisc = new THREE.Mesh(sGeo, sMat);
    const sd = new THREE.Vector3(...preset.sunDir).normalize().multiplyScalar(14);
    sunDisc.position.copy(sd);
    sunDisc.lookAt(0, 0, 0);
    envScene.add(sunDisc);
  }
  // 都会のネオン色アクセント反射パネル（昼は自然な空反射パネルで清潔に）
  const neonGeo = new THREE.PlaneGeometry(6, 3);
  const neons = preset.isDay ? [
    { pos: [-10, 2.5, 9], ry: Math.PI * 0.35, col: '#cfe8ff' },
    { pos: [10, 2.5, 9], ry: -Math.PI * 0.35, col: '#eef6ff' },
    { pos: [0, 3.0, -12], ry: 0, col: '#fff5e0' },
  ] : [
    { pos: [-10, 2.5, 9], ry: Math.PI * 0.35, col: '#38bdf8' },
    { pos: [10, 2.5, 9], ry: -Math.PI * 0.35, col: '#f59e0b' },
    { pos: [0, 3.0, -12], ry: 0, col: '#34d399' },
  ];
  const neonMats = [];
  for (const n of neons) {
    const nm = new THREE.MeshBasicMaterial({ color: n.col, side: THREE.DoubleSide });
    neonMats.push(nm);
    const mesh = new THREE.Mesh(neonGeo, nm);
    mesh.position.set(n.pos[0], n.pos[1], n.pos[2]);
    mesh.rotation.y = n.ry;
    envScene.add(mesh);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();

  skyGeo.dispose(); skyMat.dispose();
  stripGeo.dispose(); stripMat.dispose();
  if (sunDisc) { sunDisc.geometry.dispose(); sunDisc.material.dispose(); }
  neonGeo.dispose(); neonMats.forEach((m) => m.dispose());
  return rt;
}

function makeJapanPlateTex(THREE) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5eaf0';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = '#064e3b';
  ctx.font = '900 38px "Hiragino Sans", "Yu Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('所沢 330', 128, 36);
  ctx.font = '900 66px "Hiragino Sans", "Yu Gothic", sans-serif';
  ctx.fillText('さ 20-26', 128, 88);
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath(); ctx.arc(46, 20, 7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(210, 20, 7, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCounterItemMesh(item) {
  const group = new THREE.Group();
  const baseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.085, 0.118, 18),
    new THREE.MeshBasicMaterial({
      color: '#34d399',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  baseRing.rotation.x = -Math.PI * 0.5;
  baseRing.position.y = 0.015;
  group.add(baseRing);

  const model = new THREE.Group();
  group.add(model);

  if (item.kind === 'onigiri') {
    // コンビニ風・丸みのある三角海苔おにぎり（白飯＋海苔帯＋赤シール）
    const riceMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.72 });
    const noriMat = new THREE.MeshStandardMaterial({ color: '#1b2b22', roughness: 0.85 });
    const onigiriShape = new THREE.Shape();
    onigiriShape.moveTo(0, 0.088);
    onigiriShape.quadraticCurveTo(0.072, 0.035, 0.056, -0.012);
    onigiriShape.quadraticCurveTo(0, -0.022, -0.056, -0.012);
    onigiriShape.quadraticCurveTo(-0.072, 0.035, 0, 0.088);
    const body = new THREE.Mesh(
      new THREE.ExtrudeGeometry(onigiriShape, { depth: 0.044, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }),
      riceMat
    );
    body.position.set(0, 0.03, -0.022);
    const nori = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.056, 0.064), noriMat);
    nori.position.set(0, 0.042, 0);
    const sticker = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.020, 0.006),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 })
    );
    sticker.position.set(0, 0.066, -0.034);
    model.add(body, nori, sticker);
  } else if (item.kind === 'bento') {
    // 幕の内弁当（黒トレイ＋ごはん＆梅＋鮭＋卵焼き＋ブロッコリー）
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.034, 0.16),
      new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.5 })
    );
    tray.position.y = 0.022;
    const rice = new THREE.Mesh(
      new THREE.BoxGeometry(0.086, 0.024, 0.125),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.72 })
    );
    rice.position.set(0.052, 0.040, 0);
    const ume = new THREE.Mesh(
      new THREE.SphereGeometry(0.015, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4 })
    );
    ume.position.set(0.052, 0.054, 0);
    const salmon = new THREE.Mesh(
      new THREE.BoxGeometry(0.072, 0.020, 0.048),
      new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.58 })
    );
    salmon.position.set(-0.046, 0.044, -0.032);
    const tamago = new THREE.Mesh(
      new THREE.BoxGeometry(0.044, 0.022, 0.044),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.65 })
    );
    tamago.position.set(-0.062, 0.042, 0.032);
    const veg = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.75 })
    );
    veg.position.set(-0.022, 0.044, 0.032);
    model.add(tray, rice, ume, salmon, tamago, veg);
  } else if (item.kind === 'ramen') {
    // カップ麺
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.048, 0.118, 12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.48 })
    );
    cup.position.y = 0.064;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.059, 0.054, 0.042, 12),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42 })
    );
    band.position.y = 0.072;
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.064, 0.010, 12),
      new THREE.MeshStandardMaterial({ color: '#fde047', roughness: 0.4 })
    );
    rim.position.y = 0.123;
    model.add(cup, band, rim);
  } else if (item.kind === 'drink') {
    // 緑茶ペットボトル
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.145, 10),
      new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.22, metalness: 0.08 })
    );
    body.position.y = 0.078;
    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0375, 0.0375, 0.065, 10),
      new THREE.MeshStandardMaterial({ color: '#86efac', roughness: 0.35 })
    );
    label.position.y = 0.076;
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.034, 0.036, 10),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.72, roughness: 0.15 })
    );
    neck.position.y = 0.168;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.017, 0.017, 0.018, 10),
      new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.3 })
    );
    cap.position.y = 0.194;
    model.add(body, label, neck, cap);
  } else if (item.kind === 'sandwich') {
    // 三角サンドイッチパック
    const s1 = new THREE.Mesh(
      new THREE.ConeGeometry(0.064, 0.11, 3),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.72 })
    );
    s1.position.set(-0.022, 0.056, 0);
    s1.scale.set(0.95, 1.0, 0.42);
    const filling = new THREE.Mesh(
      new THREE.BoxGeometry(0.076, 0.072, 0.018),
      new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.65 })
    );
    filling.position.set(0.008, 0.045, 0);
    const wrap = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.115, 0.068),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', transparent: true, opacity: 0.22, roughness: 0.15 })
    );
    wrap.position.y = 0.058;
    model.add(s1, filling, wrap);
  } else {
    // ホットコーヒー紙カップ
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.032, 0.125, 12),
      new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.62 })
    );
    cup.position.y = 0.066;
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.039, 0.035, 0.048, 12),
      new THREE.MeshStandardMaterial({ color: '#d6b48c', roughness: 0.85 })
    );
    sleeve.position.y = 0.062;
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.016, 12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
    );
    lid.position.y = 0.132;
    model.add(cup, sleeve, lid);
  }

  // タップ判定を快適にする大きめ透明ヒット球（Raycaster専用）
  const hitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 8, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitMesh.position.y = 0.095;
  hitMesh.userData.itemId = item.id;
  group.add(hitMesh);

  return { group, model, baseRing, hitMesh };
}

export class Konbini3DView {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    this.camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.12, 780);
    this.camera.rotation.order = 'YXZ';

    // Queue shader links together before the first draw. Do not block input on
    // completion or force a second scene render. Only use the parallel path on
    // supporting drivers, and use the real scene's lights for streamed props.
    const parallel=this.renderer.extensions.has('KHR_parallel_shader_compile');
    this.precompile=parallel ? object=>this.renderer.compile(object,this.camera,this.scene) : null;
    const built = buildKonbiniScene(THREE, {
      // Small decorative GLTF props can finish linking while driving.
      // Keep them attached for normal disposal even during a fast exit.
      prepareProp:parallel ? object=>{
        object.visible=false;
        const show=()=>{object.visible=true;};
        this.renderer.compileAsync(object,this.camera,this.scene).then(show,show);
      } : null,
      onCollidersReady: (aabbs) => setTownColliders(aabbs),
      onRemoveCollider: (bldId) => removeTownCollidersByBldId(bldId),
      onRubbleCollidersReady: (aabbs) => setDynamicRubbleColliders(aabbs),
    });
    this.scene = built.scene;
    this.store = built;
    this.driveSurfaceY=(x,z)=>built.miharaTown.getDriveSurfaceY(x,z);
    this.worldScenery = createWorldScenery(this.scene, built.miharaTown);
    this.countryside = this.worldScenery;
    built.miharaTown.addTerrainCellListener?.((key, gx, gz) => {
      this.worldScenery?.refreshForCell?.(gx, gz);
    });
    this.ragdolls=new Ragdolls((x,z)=>{
      const verge=Math.abs(z-streetZ(x));
      const pavement=x>=0 && x<384 && verge>4 && verge<8 &&
        !built.miharaTown.getRoadNetwork()?.covers(x,z,.05);
      const apron=Math.abs(x)<7.6 && z>=5 && z<=7.3;
      return built.getGroundY(x,z)+(apron ? .08 : pavement ? .16 : .018);
    },built.roadBodies);
    this.envCache = new Map();
    const initEnv = buildTimeEnvMap(THREE, this.renderer, TIME_PRESETS.evening);
    this.envCache.set('evening', initEnv);
    this.scene.environment = initEnv.texture;
    this.activeTimeOfDay = 'evening';
    this.fogScale = TIME_PRESETS.evening.fogScale;
    this.scene.add(this.camera);

    // 一人称の持ち物：正位置ヘビーハンマー（下がグリップ、上が赤い打撃ヘッド！）
    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0.42, -0.34, -0.58);
    this.weaponPivot.rotation.set(0.0, -0.14, 0.06);
    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.050, 0.058, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.72 })
    );
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.set(0.02, -0.04, 0.10);
    const glove = new THREE.Mesh(
      new THREE.BoxGeometry(0.088, 0.082, 0.095),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 })
    );
    glove.position.set(0.0, 0.0, 0.0);

    const hammerGroup = new THREE.Group();
    hammerGroup.position.set(0.0, 0.0, 0.0);
    hammerGroup.rotation.set(-0.20, 0.14, 0.12); // 手前から少し前方へ構える
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.019, 0.021, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 })
    );
    grip.position.set(0, -0.01, 0);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.019, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.58, metalness: 0.1 })
    );
    shaft.position.set(0, 0.17, 0);
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.020, 0.045, 10),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.25, metalness: 0.85, envMapIntensity: 1.25 })
    );
    collar.position.set(0, 0.295, 0);
    const hammerDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.20, 14),
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.28, metalness: 0.40, envMapIntensity: 1.15 })
    );
    hammerDrum.rotation.x = Math.PI * 0.5;
    hammerDrum.position.set(0, 0.34, 0);
    const capMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.22, metalness: 0.65, envMapIntensity: 1.25 });
    const capF = new THREE.Mesh(new THREE.CylinderGeometry(0.059, 0.059, 0.028, 14), capMat);
    capF.rotation.x = Math.PI * 0.5;
    capF.position.set(0, 0.34, -0.108);
    const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.059, 0.059, 0.028, 14), capMat);
    capB.rotation.x = Math.PI * 0.5;
    capB.position.set(0, 0.34, 0.108);
    hammerGroup.add(grip, shaft, collar, hammerDrum, capF, capB);
    this.weaponPivot.add(cuff, glove, hammerGroup);
    this.camera.add(this.weaponPivot);

    this.customerMeshes = new Map();
    this.clerkRig = null;
    this.lastBlastPreview = null;

    // 店内ハンマー射程内ターゲットの足元3Dハイライトリング
    const htGroup = new THREE.Group();
    htGroup.name = 'hammer_target_ring';
    htGroup.visible = false;
    const htOuterGeo = new THREE.RingGeometry(0.42, 0.56, 28);
    htOuterGeo.rotateX(-Math.PI * 0.5);
    this.hammerRingOuterMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.90,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const htFillGeo = new THREE.CircleGeometry(0.42, 24);
    htFillGeo.rotateX(-Math.PI * 0.5);
    this.hammerRingFillMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    htGroup.add(new THREE.Mesh(htFillGeo, this.hammerRingFillMat), new THREE.Mesh(htOuterGeo, this.hammerRingOuterMat));
    this.hammerTargetRing = htGroup;
    this.scene.add(this.hammerTargetRing);
    this.counterItemMeshes = new Map();
    this.counterHitTargets = [];
    this.messMeshes = new Map();
    this.breachMeshes = new Map();
    this.particles = [];
    this.scanFlashes = [];
    this.soundWaves = [];
    this.smokePuffs = [];
    this.width = 640;
    this.height = 360;
    this.projVec = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.ndcVec = new THREE.Vector2();

    // ヒットパーティクル用共有リソース
    this.sparkGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    this.laserGeo = new THREE.BoxGeometry(0.30, 0.012, 0.012);
    this.waveGeo = new THREE.RingGeometry(0.28, 0.36, 24);
    this.smokeGeo = new THREE.SphereGeometry(0.12, 7, 7);
    this.smokeMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.52 });

    this.precompile?.(this.scene);
    this.townQueued=false;

    // ドライブモード用の自車ヒーロークーペ（BOB 1.3.3 + MatSynth PBR）＋ソフト放射状接地シャドウ
    this.playerCar = null;
    this.playerCarWheels = []; // { steerGroup, spinGroup, isFront }
    this.carWheelSpin = 0;
    this.carWheelSteer = 0;
    this.carPrevSpeed = 0;
    this.carSuspPitch = 0;
    this.carSuspRoll = 0;
    this.carCurFov = 66;
    const shCanvas = document.createElement('canvas');
    shCanvas.width = 64; shCanvas.height = 128;
    const shCtx = shCanvas.getContext('2d');
    const shGrad = shCtx.createRadialGradient(32, 64, 8, 32, 64, 32);
    shGrad.addColorStop(0.0, 'rgba(6, 8, 14, 0.78)');
    shGrad.addColorStop(0.68, 'rgba(6, 8, 14, 0.42)');
    shGrad.addColorStop(1.0, 'rgba(6, 8, 14, 0.0)');
    shCtx.fillStyle = shGrad;
    shCtx.save(); shCtx.translate(32, 64); shCtx.scale(1, 2); shCtx.beginPath(); shCtx.arc(0, 0, 32, 0, Math.PI * 2); shCtx.fill(); shCtx.restore();
    const shTex = new THREE.CanvasTexture(shCanvas);
    this.playerCarShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.75, 5.20),
      new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.94 })
    );
    this.playerCarShadow.rotation.x = -Math.PI * 0.5;
    this.playerCarShadow.visible = false;
    this.scene.add(this.playerCarShadow);
    this.playerCarBaseY = 0;
    this.playerCarTailMat = null;
    this.playerCarHeadMat = null;
    this.playerCarPlateTex = null;
    this._carDisposed = false;
    const carLoader = new GLTFLoader();
    const heroCarUrl = new URL('../assets/models/hero_car_bob.glb?v=37', import.meta.url).href;
    const fallbackCarUrl = new URL('../assets/models/sedan_cc0.glb', import.meta.url).href;

    const mountHeroCar = (car, isBob) => {
      if (this._carDisposed) return;
      const pbrSets = this.store?.pbr?.sets || {};
      const msAlu = pbrSets.ms_aluminium;
      const msMill = pbrSets.ms_mill_steel;
      const msBrushed = pbrSets.ms_brushed_steel;
      const plateTex = isBob ? makeJapanPlateTex(THREE) : null;
      if (plateTex) this.playerCarPlateTex = plateTex;

      const matMap = {};
      if (isBob) {
        matMap.Body = new THREE.MeshPhysicalMaterial({
          name: 'Body',
          color: '#f4f7fb',
          metalness: 0.52,
          roughness: 0.20,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
          normalMap: msAlu?.normalMap || null,
          normalScale: new THREE.Vector2(0.08, 0.08),
          roughnessMap: msAlu?.roughnessMap || null,
          envMapIntensity: 1.85,
        });
        matMap.Glass = new THREE.MeshPhysicalMaterial({
          name: 'Glass',
          color: '#0c1826',
          metalness: 0.14,
          roughness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          envMapIntensity: 2.25,
        });
        matMap.Trim = new THREE.MeshStandardMaterial({
          name: 'Trim',
          color: '#1b2028',
          metalness: 0.35,
          roughness: 0.44,
          normalMap: msMill?.normalMap || null,
          normalScale: new THREE.Vector2(0.25, 0.25),
          roughnessMap: msMill?.roughnessMap || null,
        });
        matMap.Alloy = new THREE.MeshStandardMaterial({
          name: 'Alloy',
          color: '#dce4ee',
          map: msBrushed?.map || null,
          normalMap: msBrushed?.normalMap || null,
          normalScale: new THREE.Vector2(0.22, 0.22),
          roughnessMap: msBrushed?.roughnessMap || null,
          metalness: 0.90,
          roughness: 0.24,
          envMapIntensity: 1.9,
        });
        matMap.Tire = new THREE.MeshStandardMaterial({ name: 'Tire', color: '#1e2126', roughness: 0.88, metalness: 0.05 });
        matMap.Caliper = new THREE.MeshStandardMaterial({ name: 'Caliper', color: '#dc2626', roughness: 0.30, metalness: 0.45 });
        matMap.TailLights = new THREE.MeshStandardMaterial({
          name: 'TailLights', color: '#5c0a12', emissive: '#ff1e2d', emissiveIntensity: 1.2, roughness: 0.12, metalness: 0.2,
        });
        matMap.HeadLights = new THREE.MeshStandardMaterial({
          name: 'HeadLights', color: '#fffbeb', emissive: '#fff6d6', emissiveIntensity: 1.5, roughness: 0.10, metalness: 0.2,
        });
        matMap.Plate = new THREE.MeshStandardMaterial({
          name: 'Plate', color: '#ffffff', map: plateTex, roughness: 0.45, metalness: 0.08,
        });
        this.playerCarTailMat = matMap.TailLights;
        this.playerCarHeadMat = matMap.HeadLights;
      }

      const wheelTemplates = {};
      car.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        if (isBob) {
          const origName = child.material.name || '';
          const nextMat = matMap[origName] || child.material.clone();
          child.material = nextMat;
          if (child.name === 'wheel_tire' || child.name === 'wheel_rim' || child.name === 'wheel_caliper') {
            wheelTemplates[child.name] = child;
          }
          // Fix license plate planar UV projection (facing ±Z)
          if (child.name === 'plate' && child.geometry?.attributes?.position) {
            const pA = child.geometry.attributes.position;
            const uvArr = new Float32Array(pA.count * 2);
            for (let i = 0; i < pA.count; i++) {
              const x = pA.getX(i), y = pA.getY(i), z = pA.getZ(i);
              const u = (z < 0 ? (0.17 - x) : (x + 0.17)) / 0.34;
              const yc = z < 0 ? 0.54 : 0.34;
              const v = (y - (yc - 0.085)) / 0.17;
              uvArr[i * 2] = Math.max(0, Math.min(1, u));
              uvArr[i * 2 + 1] = Math.max(0, Math.min(1, v));
            }
            child.geometry.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
          }
        } else {
          const m = child.material.clone();
          if (m.name === 'Blue') {
            m.color.set('#f1f5f9'); m.roughness = 0.18; m.metalness = 0.62; m.envMapIntensity = 1.45;
          } else if (m.name === 'Windows') {
            m.color.set('#142233'); m.roughness = 0.06; m.metalness = 0.90; m.envMapIntensity = 1.55;
          } else if (m.name === 'TailLights') {
            m.emissive.set('#ef4444'); m.emissiveIntensity = 0.75; this.playerCarTailMat = m;
          } else if (m.name === 'Headlights') {
            m.emissive.set('#fef3c7'); m.emissiveIntensity = 1.45; this.playerCarHeadMat = m;
          }
          child.material = m;
        }
      });

      this.playerCarWheels = [];
      if (isBob && wheelTemplates.wheel_tire && wheelTemplates.wheel_rim) {
        const tireGeo = wheelTemplates.wheel_tire.geometry;
        const rimGeo = wheelTemplates.wheel_rim.geometry;
        const calGeo = wheelTemplates.wheel_caliper?.geometry || null;
        Object.values(wheelTemplates).forEach((t) => { t.visible = false; t.removeFromParent(); });
        const axles = [
          { name: 'wheel_fl', x: -0.78, y: 0.332, z:  1.28, isFront: true,  isLeft: true  },
          { name: 'wheel_fr', x:  0.78, y: 0.332, z:  1.28, isFront: true,  isLeft: false },
          { name: 'wheel_rl', x: -0.78, y: 0.332, z: -1.28, isFront: false, isLeft: true  },
          { name: 'wheel_rr', x:  0.78, y: 0.332, z: -1.28, isFront: false, isLeft: false },
        ];
        for (const a of axles) {
          const steerGroup = new THREE.Group();
          steerGroup.name = a.name;
          steerGroup.position.set(a.x, a.y, a.z);
          if (a.isLeft) steerGroup.rotation.y = Math.PI;
          const mount = new THREE.Group();
          const spinGroup = new THREE.Group();
          const tMesh = new THREE.Mesh(tireGeo, matMap.Tire);
          tMesh.name = `${a.name}_tire`;
          const rMesh = new THREE.Mesh(rimGeo, matMap.Alloy);
          rMesh.name = `${a.name}_rim`;
          spinGroup.add(tMesh, rMesh);
          mount.add(spinGroup);
          if (calGeo) {
            const cMesh = new THREE.Mesh(calGeo, matMap.Caliper);
            cMesh.name = `${a.name}_caliper`;
            mount.add(cMesh);
          }
          steerGroup.add(mount);
          car.add(steerGroup);
          this.playerCarWheels.push({ steerGroup: mount, spinGroup, isFront: a.isFront, isLeft: a.isLeft });
        }
      }

      car.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(car);
      this.playerCarBaseY = isBob ? 0 : -box.min.y;
      car.visible = false;
      this.scene.add(car);
      this.playerCar = car;
      this.precompile?.(car);
      this.crashView = createCrashView(THREE, this.scene, car);
      this.crashView.warmup?.(this.renderer, this.camera, this.scene);
    };

    carLoader.load(
      heroCarUrl,
      (gltf) => mountHeroCar(gltf.scene, true),
      undefined,
      () => carLoader.load(fallbackCarUrl, (gltf) => mountHeroCar(gltf.scene, false), undefined, () => {})
    );
  }

  resize(width, height) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  pickCounterItem(clientX, clientY) {
    if (this.counterHitTargets.length === 0) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndcVec.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndcVec.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const hits = this.raycaster.intersectObjects(this.counterHitTargets, false);
    if (hits.length > 0 && hits[0].object.userData.itemId !== undefined) {
      return hits[0].object.userData.itemId;
    }
    // 指先のわずかなズレを吸収する画面距離フォールバック（54px以内）
    const tapX = clientX - rect.left;
    const tapY = clientY - rect.top;
    let bestId = null;
    let bestDist = 54;
    for (const target of this.counterHitTargets) {
      target.getWorldPosition(this.projVec);
      this.projVec.project(this.camera);
      if (this.projVec.z > 1) continue;
      const sx = (this.projVec.x * 0.5 + 0.5) * rect.width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * rect.height;
      const d = Math.hypot(tapX - sx, tapY - sy);
      if (d <= bestDist) {
        bestDist = d;
        bestId = target.userData.itemId;
      }
    }
    return bestId;
  }

  spawnScanFlash(x, y, z) {
    const laserMat = new THREE.MeshBasicMaterial({ color: '#ff2244', transparent: true, opacity: 0.95 });
    const laser = new THREE.Mesh(this.laserGeo, laserMat);
    laser.position.set(x, y, z);
    this.scene.add(laser);
    this.scanFlashes.push({ mesh: laser, life: 0.24 });

    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? '#6ee7b7' : '#ffffff' })
      );
      m.position.set(x, y, z);
      m.scale.setScalar(0.55);
      const ang = (Math.PI * 2 * i) / 6;
      const spd = 1.6 + Math.random() * 1.4;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 1.4 + Math.random() * 1.6,
        vz: Math.sin(ang) * spd,
        life: 0.28,
      });
    }
  }

  spawnBreachDebris(kind, x, y, z) {
    const palette = kind === 'ceiling' ? ['#e2e8f0', '#cbd5e1', '#94a3b8', '#78350f'] : ['#d6d3cb', '#94a3b8', '#b45309', '#475569'];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshStandardMaterial({ color: palette[i % palette.length], roughness: 0.85 })
      );
      m.position.set(x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.5) * 0.4, z + (Math.random() - 0.5) * 0.6);
      const sx = 0.8 + Math.random() * 1.4;
      const sy = 0.5 + Math.random() * 0.9;
      m.scale.set(sx, sy, 0.8 + Math.random());
      const vx = kind === 'wall' ? 2.5 + Math.random() * 4.5 : (Math.random() - 0.5) * 3.8;
      const vy = kind === 'wall' ? 1.2 + Math.random() * 3.2 : -1.0 + Math.random() * 1.5;
      const vz = (Math.random() - 0.5) * 3.8;
      this.scene.add(m);
      this.particles.push({ mesh: m, vx, vy, vz, life: 0.85 + Math.random() * 0.45 });
    }
    for (let i = 0; i < 8; i++) {
      const puff = new THREE.Mesh(this.smokeGeo, this.smokeMat.clone());
      puff.position.set(x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 0.5, z + (Math.random() - 0.5) * 0.7);
      puff.scale.setScalar(1.4 + Math.random() * 1.2);
      this.scene.add(puff);
      this.smokePuffs.push({ mesh: puff, life: 1.25 });
    }
  }

  spawnFireworkBurst(x, y, z) {
    const colors = ['#ff3b30', '#fde047', '#38bdf8', '#f472b6', '#4ade80'];
    const burstY = y + 2.2 + Math.random() * 1.4;
    for (let i = 0; i < 18; i++) {
      const col = colors[i % colors.length];
      const m = new THREE.Mesh(this.sparkGeo, new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(x, burstY, z);
      const theta = (Math.PI * 2 * i) / 18;
      const phi = (Math.random() - 0.5) * Math.PI * 0.75;
      const spd = 2.6 + Math.random() * 2.2;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(theta) * Math.cos(phi) * spd,
        vy: Math.sin(phi) * spd + 1.8,
        vz: Math.sin(theta) * Math.cos(phi) * spd,
        life: 0.65 + Math.random() * 0.35,
      });
    }
    // 打ち上げ跡の白煙
    const puff = new THREE.Mesh(this.smokeGeo, this.smokeMat.clone());
    puff.position.set(x, burstY - 0.2, z);
    puff.scale.setScalar(1.5);
    this.scene.add(puff);
    this.smokePuffs.push({ mesh: puff, life: 0.9 });
  }

  spawnSoundWave(x, y, z, color = '#22d3ee') {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.waveGeo, mat);
    ring.position.set(x, y, z);
    ring.rotation.x = -Math.PI * 0.5;
    this.scene.add(ring);
    this.soundWaves.push({ mesh: ring, life: 0.75, maxLife: 0.75 });
  }

  spawnCarFlash(x, y, z) {
    this.spawnSoundWave(x, y + 0.1, z, '#fb923c');
    const flash = new THREE.Mesh(
      this.sparkGeo,
      new THREE.MeshBasicMaterial({ color: '#ff9500', transparent: true, opacity: 0.9 })
    );
    flash.position.set(x, y, z);
    flash.scale.set(2.2, 1.2, 1.0);
    this.scene.add(flash);
    this.scanFlashes.push({ mesh: flash, life: 0.22 });
  }

  spawnHitBurst(x, y, z, isGood = true) {
    const col = isGood ? '#fde047' : '#f87171';
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? col : '#ffffff' })
      );
      m.position.set(x, y, z);
      const ang = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
      const spd = 2.8 + Math.random() * 4.5;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 1.5 + Math.random() * 4.0,
        vz: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.2,
      });
    }
  }

  render(game, dt = 0.016, moving = false, showBlastPreview = false) {
    if(!this.townQueued && this.store.miharaTown.isReady()){
      this.townQueued=true;
      this.store.miharaTown.warmupDestruction?.(this.renderer, this.camera, this.scene);
      this.precompile?.(this.scene);
    }
    const tod = game.timeOfDay || 'evening';
    if (tod !== this.activeTimeOfDay) {
      const preset = this.store.setTimeOfDay ? this.store.setTimeOfDay(tod) : (TIME_PRESETS[tod] || TIME_PRESETS.evening);
      this.activeTimeOfDay = preset.id;
      this.fogScale = preset.fogScale;
      if (!this.envCache.has(preset.id)) {
        this.envCache.set(preset.id, buildTimeEnvMap(THREE, this.renderer, preset));
      }
      this.scene.environment = this.envCache.get(preset.id).texture;
    }

    const driving=game.phase==='spectate'&&game.player.travelMode==='drive';
    if(this.ragdolls.active.size){
      if(game.phase!=='spectate'||this.ragdollOwner!==game.player)this.ragdolls.reset();
      for(const [actor,d] of this.ragdolls.active){
        if(d.shop && (actor.state==='launched'||!game.customers.includes(actor)))this.ragdolls.remove(actor);
      }
      this.ragdolls.step(dt,driving?game.player:null);
      if(this.ragdolls.thud){
        this.ragdolls.thud=false;
        game.events.push({type:'ragdollThud',intensity:'dosa',driveContact:true});
      }
    }
    this.ragdollOwner=game.player;
    const shot=game.phase==='commute_home'||game.phase==='commute_done'?homeShot(game.commuteTimer):null;
    this.commuteLabel=shot?.label;
    if(shot && !this.returning){
      // No need to draw distant shop interiors through the arrival street.
      this.beforeCommuteFar=this.camera.far;
      this.camera.far=285;
      this.camera.updateProjectionMatrix();
    }else if(!shot && this.returning){
      this.store.setCommuteCarProgress(null);
      this.camera.far=this.beforeCommuteFar;
      this.camera.updateProjectionMatrix();
    }
    this.returning=!!shot;
    if (this.store.update) {
      this.store.update(dt, game.phaseTime, {
        x: shot?.eye[0]??game.player.x,
        z: shot?.eye[2]??game.player.z,
        commute:shot,
        drive:driving,car:game.player,ragdolls:this.ragdolls,
        horn:()=>game.events.push({type:'trafficHorn'}),
      });
    }
    if (this.store.drainChainCollapsed) {
      const chains = this.store.drainChainCollapsed();
      if (chains.length > 0 && game.recordDestruction) {
        game.recordDestruction(chains, chains[0], true);
      }
    }

    // タイトル画面では夕暮れの外観と都会の街並みをゆったり見渡す
    if (game.phase === 'title') {
      const t = game.phaseTime;
      this.camera.position.set(Math.sin(t * 0.20) * 2.4, 1.82, 0.8 + Math.cos(t * 0.15) * 1.4);
      this.camera.lookAt(0, 1.65, 16.0);
      this.weaponPivot.visible = false;
      this.store.setDoorOpen(0.5 + 0.5 * Math.sin(t * 0.65));
      this.store.setSensorActive(true);
      this.store.setFridgeOpen(0);
      this.renderMain();
      return;
    }

    if(shot){
      this.weaponPivot.visible=false;
      this.store.setDoorOpen(game.doorOpen);
      this.store.setCommuteCarProgress(shot);
      const [x,h,z]=shot.eye,[tx,th,tz]=shot.look;
      this.camera.position.set(x,this.store.getGroundY(x,z)+h,z);
      this.camera.lookAt(tx,this.store.getGroundY(tx,tz)+th,tz);
      this.store.syncCamera(x,z,this.camera.far*.85);
      if(this.scene.fog)this.scene.fog.density=.0029*this.fogScale;
      this.renderer.render(this.scene,this.camera);
      return;
    }

    this.weaponPivot.visible = game.phase === 'playing';

    // 店舗ドア・冷蔵庫更新
    this.store.setDoorOpen(game.doorOpen);
    this.store.setSensorActive(game.sensorActive);
    this.store.setFridgeOpen(game.fridgeOpen);

    // 落書きデカール表示
    const hasGraffiti = game.messes.some((m) => m.kind === 'graffiti')
      || game.customers.some((c) => c.nuisanceType === 'graffiti' && c.state === 'acting');
    this.store.graffitiMesh.visible = hasGraffiti;

    // カウンター上の3D商品メッシュ同期
    const activeItemIds = new Set();
    this.counterHitTargets.length = 0;
    for (const item of game.counterItems || []) {
      activeItemIds.add(item.id);
      let entry = this.counterItemMeshes.get(item.id);
      if (!entry) {
        entry = createCounterItemMesh(item);
        this.scene.add(entry.group);
        this.counterItemMeshes.set(item.id, entry);
      }
      const p = Math.min(1, item.placeAnim || 1);
      const dropY = (1 - p) * (1 - p) * 0.26;
      entry.group.position.set(item.x, item.y + dropY, item.z);
      entry.model.rotation.y = item.rotY || 0;
      const pulse = 0.92 + 0.16 * Math.sin(game.phaseTime * 5.2 + item.id);
      entry.baseRing.scale.set(pulse, pulse, 1);
      entry.baseRing.material.opacity = 0.52 + 0.25 * Math.sin(game.phaseTime * 5.2 + item.id);
      this.counterHitTargets.push(entry.hitMesh);
    }
    for (const [id, entry] of this.counterItemMeshes.entries()) {
      if (!activeItemIds.has(id)) {
        this.scene.remove(entry.group);
        entry.group.traverse((obj) => {
          if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
          if (obj.material && obj.material.dispose) obj.material.dispose();
        });
        this.counterItemMeshes.delete(id);
      }
    }

    // 天井・壁のぶち抜き穴＆瓦礫同期
    const activeBreachIds = new Set();
    for (const br of game.breaches || []) {
      activeBreachIds.add(br.id);
      if (!this.breachMeshes.has(br.id)) {
        const g = new THREE.Group();
        const holeTex = this.store.breachHoleTex || null;
        const holeMat = new THREE.MeshBasicMaterial({
          map: holeTex,
          color: holeTex ? '#ffffff' : '#0b0e14',
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        if (br.kind === 'ceiling') {
          const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 1.78), holeMat);
          plane.rotation.x = Math.PI * 0.5;
          plane.position.set(br.x, 3.27, br.z);
          g.add(plane);
          // 垂れ下がった天井ボード片4枚
          const flapMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85, side: THREE.DoubleSide });
          for (let k = 0; k < 4; k++) {
            const ang = (Math.PI * 0.5) * k;
            const flap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.36), flapMat);
            flap.position.set(br.x + Math.cos(ang) * 0.62, 3.10, br.z + Math.sin(ang) * 0.62);
            flap.rotation.y = -ang + Math.PI * 0.5;
            flap.rotation.x = 0.72;
            g.add(flap);
          }
          // 床に落ちた石膏瓦礫の山
          const rubMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.9 });
          for (let k = 0; k < 6; k++) {
            const r = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.22), rubMat);
            r.position.set(br.x + (k - 2.5) * 0.28, 0.03, br.z + Math.sin(k * 2.1) * 0.45);
            r.rotation.y = k * 0.9;
            g.add(r);
          }
        } else {
          const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 2.24), holeMat);
          plane.rotation.y = Math.PI * 0.5;
          plane.position.set(-5.76, 1.15, br.z);
          g.add(plane);
          // 壁下に散らばった瓦礫ブロック
          const rubMat = new THREE.MeshStandardMaterial({ color: '#d6d3cb', roughness: 0.9 });
          for (let k = 0; k < 7; k++) {
            const r = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.24), rubMat);
            r.position.set(-5.4 + (k % 4) * 0.26, 0.07, br.z + (Math.floor(k / 4) - 0.5) * 0.68 + Math.sin(k) * 0.15);
            r.rotation.set(k * 0.2, k * 0.8, k * 0.15);
            g.add(r);
          }
        }
        this.scene.add(g);
        this.breachMeshes.set(br.id, g);
      }
    }
    for (const [id, mesh] of this.breachMeshes.entries()) {
      if (!activeBreachIds.has(id)) {
        this.scene.remove(mesh);
        this.breachMeshes.delete(id);
      }
    }

    // 散らかったゴミ（棚荒らし・屋外ポイ捨て）
    const activeMessIds = new Set();
    for (const ms of game.messes) {
      if (ms.kind === 'graffiti') continue;
      activeMessIds.add(ms.id);
      if (!this.messMeshes.has(ms.id)) {
        const g = new THREE.Group();
        const palette = ['#ef4444', '#facc15', '#3b82f6', '#22c55e'];
        for (let k = 0; k < 5; k++) {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.2, 0.1, 0.24),
            new THREE.MeshStandardMaterial({ color: palette[k % palette.length], roughness: 0.6 })
          );
          box.position.set((k - 2) * 0.18 + Math.sin(k * 2) * 0.08, 0.06, Math.cos(k * 3) * 0.22);
          box.rotation.y = k * 0.9;
          g.add(box);
        }
        g.position.set(ms.x, 0, ms.z);
        this.scene.add(g);
        this.messMeshes.set(ms.id, g);
      }
    }
    for (const [id, mesh] of this.messMeshes.entries()) {
      if (!activeMessIds.has(id)) {
        this.scene.remove(mesh);
        this.messMeshes.delete(id);
      }
    }

    // AI店員リグ同期（見学モード用）
    if (game.aiClerk) {
      if (!this.clerkRig) {
        this.clerkRig = createHumanRig(THREE, game.aiClerk);
        this.scene.add(this.clerkRig.root);
      }
      updateHumanRig(this.clerkRig, game.aiClerk);
    } else if (this.clerkRig) {
      this.scene.remove(this.clerkRig.root);
      disposeHumanRig(this.clerkRig);
      this.clerkRig = null;
    }

    // 顧客リアル人体リグ同期＆ラグドール姿勢更新
    const activeIds = new Set();
    for (const c of game.customers) {
      activeIds.add(c.uid);
      let entry = this.customerMeshes.get(c.uid);
      if (!entry) {
        entry = createHumanRig(THREE, c);
        this.scene.add(entry.root);
        this.customerMeshes.set(c.uid, entry);
      }
      updateHumanRig(entry, c);
      if(entry.alertRing && (driving||Math.hypot(c.x-game.player.x,c.z-game.player.z)>30)){
        entry.alertRing.visible=false;
      }
      if(game.phase==='spectate' && c.z>5.18 && c.state!=='launched' && (driving||c.reaction)){
        const r=pedestrianStep(c,c.x,c.z,driving?game.player:null,dt,this.ragdolls,true,c.yaw,entry.ragdollNodes);
        const d=this.ragdolls.active.get(c);
        if(d){
          const {x,z}=d.parts.hips.origin;
          applyPhysicalPose(entry,d,this.ragdolls.ground(x,z));
        }else{
          entry.root.position.set(c.x+r.x,c.y,c.z+r.z);
          if(r.alert)entry.root.rotation.y=r.yaw;
        }
      }

      // 喫煙者の煙
      if (c.nuisanceType === 'smoker' && c.state === 'acting' && Math.random() < dt * 4.5) {
        const puff = new THREE.Mesh(this.smokeGeo, this.smokeMat.clone());
        puff.position.set(c.x + (Math.random() - 0.5) * 0.16, 1.56, c.z + (Math.random() - 0.5) * 0.16);
        this.scene.add(puff);
        this.smokePuffs.push({ mesh: puff, life: 1.1 });
      }
    }

    game.hasRagdoll=this.ragdolls.active.size>0;
    for (const [uid, entry] of this.customerMeshes.entries()) {
      if (!activeIds.has(uid)) {
        this.scene.remove(entry.root);
        disposeHumanRig(entry);
        this.customerMeshes.delete(uid);
      }
    }

    // バーコードスキャンレーザーフラッシュ更新
    for (let i = this.scanFlashes.length - 1; i >= 0; i--) {
      const sf = this.scanFlashes[i];
      sf.life -= dt;
      sf.mesh.position.y += dt * 0.18;
      sf.mesh.material.opacity = Math.max(0, sf.life / 0.24);
      if (sf.life <= 0) {
        this.scene.remove(sf.mesh);
        sf.mesh.material.dispose();
        this.scanFlashes.splice(i, 1);
      }
    }

    // パーティクル更新
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 14 * dt;
      p.mesh.rotation.x += 12 * dt;
      p.mesh.rotation.y += 10 * dt;
      const s = Math.max(0.01, p.life * 2);
      p.mesh.scale.setScalar(s);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
      }
    }

    // 音波リング（爆音パリピ・泥酔・車アラーム）更新
    for (let i = this.soundWaves.length - 1; i >= 0; i--) {
      const sw = this.soundWaves[i];
      sw.life -= dt;
      const p = 1 - Math.max(0, sw.life / sw.maxLife);
      sw.mesh.scale.setScalar(1 + p * 6.5);
      sw.mesh.material.opacity = Math.max(0, (1 - p) * 0.8);
      if (sw.life <= 0) {
        this.scene.remove(sw.mesh);
        sw.mesh.material.dispose();
        this.soundWaves.splice(i, 1);
      }
    }

    // 煙更新
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const sf = this.smokePuffs[i];
      sf.life -= dt;
      sf.mesh.position.y += dt * 0.65;
      sf.mesh.scale.multiplyScalar(1 + dt * 0.8);
      sf.mesh.material.opacity = Math.max(0, sf.life * 0.45);
      if (sf.life <= 0) {
        this.scene.remove(sf.mesh);
        sf.mesh.material.dispose();
        this.smokePuffs.splice(i, 1);
      }
    }

    // カメラ位置・シェイク・移動モード（徒歩 / 車ドライブ / 天翔スタイル空飛行）
    let shakeX = 0;
    let shakeY = 0;
    if (game.shakeTimer > 0) {
      const m = game.shakeTimer * 0.45;
      shakeX = (Math.random() - 0.5) * m;
      shakeY = (Math.random() - 0.5) * m;
    }
    const mode = game.phase === 'spectate' ? (game.player.travelMode || 'walk') : 'walk';
    const insideHome = Boolean(game.player.insideHome);
    const groundY = this.store.getGroundY ? this.store.getGroundY(game.player.x, game.player.z) : 0;
    this.store.miharaTown?.setApartmentActive?.(insideHome);

    // 見学・ドライブ・空飛行・3LDK室内は一人称ハンマーを非表示に
    this.weaponPivot.visible = (game.phase === 'playing');

    if (this.playerCar) {
      const showCar = (mode === 'drive' && !insideHome);
      this.playerCar.visible = showCar;
      if (this.playerCarShadow) {
        this.playerCarShadow.visible = showCar;
        if (showCar) {
          this.playerCarShadow.position.set(game.player.x, groundY + 0.04, game.player.z);
          this.playerCarShadow.rotation.z = game.player.carYaw;
        }
      }
      if (showCar) {
        const curSpd = game.player.carSpeed || 0;
        const accel = dt > 0.001 ? Math.max(-22, Math.min(22, (curSpd - this.carPrevSpeed) / dt)) : 0;
        this.carPrevSpeed = curSpd;
        const targetPitch = Math.max(-0.028, Math.min(0.028, -accel * 0.0014));
        const steerIn = Math.max(-1, Math.min(1, game.player.carSteer || 0));
        const targetRoll = steerIn * Math.min(1, Math.abs(curSpd) / 14) * 0.032;
        const damp = Math.min(1, dt * 9);
        this.carSuspPitch += (targetPitch - this.carSuspPitch) * damp;
        this.carSuspRoll += (targetRoll - this.carSuspRoll) * damp;

        // 4輪スピン＆前輪ステアリングアニメーション
        this.carWheelSpin += (curSpd * dt) / 0.332;
        this.carWheelSteer += (-steerIn * 0.42 - this.carWheelSteer) * Math.min(1, dt * 11);
        for (const w of this.playerCarWheels) {
          w.spinGroup.rotation.x = w.isLeft ? -this.carWheelSpin : this.carWheelSpin;
          if (w.isFront) w.steerGroup.rotation.y = w.isLeft ? -this.carWheelSteer : this.carWheelSteer;
        }

        this.playerCar.position.set(game.player.x, groundY + this.playerCarBaseY, game.player.z);
        this.playerCar.rotation.y = game.player.carYaw;
        if (this.playerCarTailMat) {
          const baseTail = game.timeOfDay === 'night' ? 1.5 : 1.1;
          this.playerCarTailMat.emissiveIntensity = game.player.braking ? 3.2 : baseTail;
        }
      }
      this.crashView(game.player,dt,this.store.getGroundY);
      if(showCar){
        const {x,z,carYaw}=game.player;
        const grade=roadAttitude(x,z,carYaw,this.driveSurfaceY||this.store.getGroundY);
        this.playerCar.rotation.x+=grade.pitch+this.carSuspPitch;
        this.playerCar.rotation.z+=grade.roll+this.carSuspRoll;
        this.playerCar.position.y=grade.y+this.playerCarBaseY+.02+(game.player.rubbleRide||0);
        if(this.playerCarShadow){
          this.playerCarShadow.position.y=grade.y+.05;
          this.playerCarShadow.rotation.set(grade.pitch,carYaw,grade.roll,'YXZ');
          this.playerCarShadow.rotateX(-Math.PI/2);
        }
      }
    }

    if (insideHome) {
      if (Math.abs(this.camera.fov - 64) > 0.05) {
        this.carCurFov = 64;
        this.camera.fov = 64;
        this.camera.updateProjectionMatrix();
      }
      const floorY = this.store.miharaTown?.getApartmentFloorY?.() ?? (groundY + 18.77);
      const walkBob = moving ? Math.sin(game.phaseTime * 9.5) * 0.022 : 0;
      this.camera.position.set(game.player.x + shakeX, floorY + 1.56 + walkBob + shakeY, game.player.z);
      this.camera.rotation.y = game.player.yaw + Math.PI;
      this.camera.rotation.x = game.player.pitch;
      if (this.camera.far !== 1800) {
        this.camera.far = 1800;
        this.camera.updateProjectionMatrix();
      }
      // Clear crisp aerial view from 7F balcony across Tokorozawa
      if (this.scene.fog) this.scene.fog.density = 0.00145 * this.fogScale;
    } else if (mode === 'drive') {
      const clear=chaseDistance(game.player,game.roadBodies);
      const chaseDist=this.chaseDist=Math.min(clear,(this.chaseDist??clear)+dt*6);
      const spdFrac = Math.min(1, Math.abs(game.player.carSpeed || 0) / 26);
      const targetFov = 60 + spdFrac * 8.5;
      this.carCurFov += (targetFov - this.carCurFov) * Math.min(1, dt * 6);
      if (Math.abs(this.camera.fov - this.carCurFov) > 0.05) {
        this.camera.fov = this.carCurFov;
        this.camera.updateProjectionMatrix();
      }
      const driveY=this.driveSurfaceY||this.store.getGroundY;
      const floorY=driveY ? driveY(game.player.x,game.player.z) : groundY;
      const chaseH = 2.18+shakeY+.14*(5.8-chaseDist);
      const cx = game.player.x - Math.sin(game.player.yaw) * chaseDist * 0.92;
      const cz = game.player.z - Math.cos(game.player.yaw) * chaseDist * 0.92;
      const camGroundY = driveY ? driveY(cx, cz) : floorY;
      // Crest-opening low & wide chase camera: reveal both rear aero & valley ahead.
      const ax = game.player.x + Math.sin(game.player.yaw) * 18.0;
      const az = game.player.z + Math.cos(game.player.yaw) * 18.0;
      const aheadY = driveY ? driveY(ax, az) : floorY;
      const slopeDelta = Math.max(-4.5, Math.min(4.5, (aheadY - floorY) * 0.55));
      const desiredY=Math.max(floorY+chaseH,camGroundY+1.55);
      this.camera.position.set(cx+shakeX,underpassChaseY(cx+shakeX,cz,desiredY,camGroundY),cz);
      this.camera.lookAt(
        game.player.x + Math.sin(game.player.yaw) * 6.5,
        floorY + 1.15 + slopeDelta * 0.55 + Math.sin(game.player.pitch) * 3.0,
        game.player.z + Math.cos(game.player.yaw) * 6.5
      );
      if (this.camera.far !== 1800) {
        this.camera.far = 1800;
        this.camera.updateProjectionMatrix();
      }
      if (this.scene.fog) this.scene.fog.density = 0.00145 * this.fogScale;
    } else if (mode === 'fly') {
      if (Math.abs(this.camera.fov - 66) > 0.05) {
        this.carCurFov = 66;
        this.camera.fov = 66;
        this.camera.updateProjectionMatrix();
      }
      const alt = Math.max(4, game.player.alt || 52);
      this.camera.position.set(game.player.x, groundY + alt, game.player.z);
      this.camera.rotation.y = game.player.yaw + Math.PI;
      this.camera.rotation.x = game.player.pitch;
      if (this.camera.far !== 3800) {
        this.camera.far = 3800;
        this.camera.updateProjectionMatrix();
      }
      if (this.scene.fog) {
        const t = Math.min(1, alt / 160);
        this.scene.fog.density = (0.0032 * (1 - t) + 0.00046 * t) * this.fogScale;
      }
    } else {
      if (Math.abs(this.camera.fov - 66) > 0.05) {
        this.carCurFov = 66;
        this.camera.fov = 66;
        this.camera.updateProjectionMatrix();
      }
      const walkBob = moving ? Math.sin(game.phaseTime * 11) * 0.032 : 0;
      this.camera.position.set(game.player.x + shakeX, groundY + 1.56 + walkBob + shakeY, game.player.z);
      this.camera.rotation.y = game.player.yaw + Math.PI;
      this.camera.rotation.x = game.player.pitch;
      if (this.camera.far !== 900) {
        this.camera.far = 900;
        this.camera.updateProjectionMatrix();
      }
      if (this.scene.fog) this.scene.fog.density = 0.0034 * this.fogScale;
    }
    if (this.store.syncCamera) this.store.syncCamera(this.camera.position.x, this.camera.position.z, this.camera.far * 0.85);

    // 3D ハンマー射程内ハイライトリング（シフト中）
    if (this.hammerTargetRing) {
      const lock = game.phase === 'playing' ? game.getPunchTarget() : null;
      if (lock) {
        this.hammerTargetRing.visible = true;
        this.hammerTargetRing.position.set(lock.x, 0.035, lock.z);
        const pulse = 1.0 + Math.sin(game.phaseTime * 9.0) * 0.08;
        this.hammerTargetRing.scale.setScalar(pulse);
        const isDanger = lock.kind === 'nuisance';
        this.hammerRingOuterMat.color.set(isDanger ? '#ef4444' : '#f59e0b');
        this.hammerRingFillMat.color.set(isDanger ? '#ef4444' : '#f59e0b');
      } else {
        this.hammerTargetRing.visible = false;
      }
    }

    // 見学モードのリアルタイム3D着弾範囲プレビュー（カメラ行列更新後にレイキャスト）
    if (this.store.setBlastPreview && this.store.pickDestructibleTarget) {
      // The open menu also displays the count even when the moving car hides the ring.
      if (showBlastPreview && game.phase === 'spectate' && !game.player.insideHome) {
        this.camera.updateMatrixWorld();
        const spec = game.getBlastSpec();
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        const hit = this.store.pickDestructibleTarget(
          this.camera.position.x, this.camera.position.y, this.camera.position.z,
          dir.x, dir.y, dir.z, spec.maxDist
        );
        const hitCount = this.store.countTargetsInRadius
          ? this.store.countTargetsInRadius(hit.x, hit.z, spec.radius)
          : 0;
        this.store.setBlastPreview(hit.x, hit.y, hit.z, spec.radius, hitCount, !driving || Math.abs(game.player.carSpeed) < .5, driving);
        this.lastBlastPreview = { hit, hitCount, spec };
      } else if (this.lastBlastPreview) {
        this.store.setBlastPreview(0, 0, 0, 1, 0, false);
        this.lastBlastPreview = null;
      }
    }

    // 手元のハンマー振り下ろしモーション（構え→振り上げ→豪快に前へ叩き下ろす）
    if (game.player.swingTimer > 0) {
      const p = 1 - game.player.swingTimer / 0.28;
      if (p < 0.24) {
        const k = p / 0.24;
        this.weaponPivot.position.set(0.42 + k * 0.04, -0.34 + k * 0.14, -0.58 + k * 0.06);
        this.weaponPivot.rotation.set(k * 0.45, -0.14, 0.06 + k * 0.12);
      } else if (p < 0.62) {
        const k = (p - 0.24) / 0.38;
        const s = Math.sin(k * Math.PI * 0.5);
        this.weaponPivot.position.set(0.46 - s * 0.22, -0.20 - s * 0.14, -0.52 - s * 0.14);
        this.weaponPivot.rotation.set(0.45 - s * 1.65, -0.14 + s * 0.32, 0.18 - s * 0.26);
      } else {
        const k = (p - 0.62) / 0.38;
        this.weaponPivot.position.set(0.24 + k * 0.18, -0.34, -0.66 + k * 0.08);
        this.weaponPivot.rotation.set(-1.20 + k * 1.20, 0.18 - k * 0.32, -0.08 + k * 0.14);
      }
    } else {
      const idleBob = moving ? Math.sin(game.phaseTime * 11) * 0.015 : Math.sin(game.phaseTime * 2.4) * 0.005;
      this.weaponPivot.position.set(0.42, -0.34 + idleBob, -0.58);
      this.weaponPivot.rotation.set(0.0, -0.14, 0.06);
    }

    this.worldScenery.update(dt, this.camera, this.renderer, tod, this.playerCarShadow, {
      x: game.player.x,
      z: game.player.z,
      alt: game.player.alt || 0,
      drive: game.player.travelMode === 'drive',
      car: game.player,
    });
    this.renderMain();
  }

  renderMain() {
    const finishGlassWarmup=this.store.miharaTown.shops.primeGlassForFrame();
    const finishEffectsWarmup=this.worldScenery.primeEffectsForFrame();
    try {
      this.renderer.render(this.scene, this.camera);
    } finally {
      finishEffectsWarmup?.();
      finishGlassWarmup?.();
    }
  }

  getProjectedMarkers(game) {
    if (game.phase !== 'playing' && game.phase !== 'spectate') return [];
    const mode = game.phase === 'spectate' ? (game.player.travelMode || 'walk') : 'walk';

    // 空飛行モード（alt > 25m）では所沢の主要ランドマークを表示して上空からすぐ場所が分かるように！
    if (game.phase === 'spectate' && mode === 'fly' && game.player.alt > 25) {
      const out = [];
      for (const lm of SKY_LANDMARKS) {
        this.projVec.set(lm.x, lm.y, lm.z);
        this.projVec.project(this.camera);
        if (this.projVec.z > 1) continue;
        if (Math.abs(this.projVec.x) > 0.98 || Math.abs(this.projVec.y) > 0.98) continue;
        const x = (this.projVec.x * 0.5 + 0.5) * this.width;
        const y = (-this.projVec.y * 0.5 + 0.5) * this.height;
        out.push({ uid: lm.id, label: lm.label, tone: 'landmark', x, y, offscreen: false });
      }
      return out;
    }

    // ドライブ・徒歩モードでは店員・客のマーカーを出さない。
    if (game.phase === 'spectate') return [];
    if (!game.isNearStoreForHUD() || mode === 'drive') return [];
    const out = [];
    const projectPoint = (uid, label, tone, px, py, pz) => {
      this.projVec.set(px, py, pz);
      this.projVec.project(this.camera);
      const behind = this.projVec.z > 1;
      let nx = this.projVec.x;
      let ny = this.projVec.y;
      if (behind) {
        nx = -nx;
        ny = -Math.abs(ny);
      }
      const x = Math.max(46, Math.min(this.width - 46, (nx * 0.5 + 0.5) * this.width));
      const y = Math.max(54, Math.min(this.height - 86, (-ny * 0.5 + 0.5) * this.height));
      const offscreen = behind || Math.abs(this.projVec.x) > 0.95 || Math.abs(this.projVec.y) > 0.95;
      out.push({ uid, label, tone, x, y, offscreen });
    };

    if (game.aiClerk) {
      projectPoint(game.aiClerk.uid, '👷 店員（オート）', 'good', game.aiClerk.x, 2.08, game.aiClerk.z);
    }

    for (const c of game.customers) {
      if (c.state === 'launched') continue;
      let label = null;
      let tone = 'good';
      if (c.kind === 'nuisance') {
        label = c.outdoor ? `外 ${c.icon} ${c.label}` : `${c.icon} ${c.label}`;
        tone = 'danger';
      } else if (c.kind === 'normal' && c.state === 'waiting') {
        label = game.phase === 'spectate' ? '🟢 会計待ち' : '🟢 タップでスキャン';
        tone = 'good';
      }
      if (!label) continue;
      projectPoint(c.uid, label, tone, c.x, 2.08, c.z);
    }
    return out;
  }

  triggerSpectateDestruction(game) {
    if (!this.store.pickDestructibleTarget || !this.store.detonateAt) return null;
    const spent = game.consumeBlast ? game.consumeBlast() : { ok: true, spec: game.getBlastSpec() };
    if (!spent.ok) return null;
    const { spec } = spent;
    const mode = game.player.travelMode || 'walk';
    const ox = this.camera.position.x;
    const oy = this.camera.position.y;
    const oz = this.camera.position.z;
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const beamFromY = mode === 'fly' ? oy - 4 : null;
    const hit = this.store.pickDestructibleTarget(ox, oy, oz, dir.x, dir.y, dir.z, spec.maxDist);
    const res = this.store.detonateAt(hit.x, hit.y, hit.z, spec.radius, spec.power, beamFromY);
    game.recordDestruction(res.collapsed, hit, false);
    return { hit, ...res };
  }

  carContact(game,event) {
    if(event.kind!=='wall')return;
    const hit=this.store.miharaTown.ram(event);
    if(!hit)return;
    game.recordDestruction([hit],event);
    // Keep some forward momentum only once the contacted collider is actually removed.
    if(!hit.staged)game.player.carSpeed=event.approach*.29;
  }

  restoreTown(game) {
    if (game.consumeRestore && !game.consumeRestore()) return false;
    this.ragdolls.reset();
    game.events=game.events.filter(e=>e.type!=='ragdollThud'||!e.driveContact);
    if (this.store.restoreAllBuildings) this.store.restoreAllBuildings();
    for(const c of game.customers)delete c.reaction;
    this.lastBlastPreview = null;
    if (this.store.setBlastPreview) this.store.setBlastPreview(0, 0, 0, 1, 0, false);
    return true;
  }

  dispose() {
    this.ragdolls.reset();
    this._carDisposed = true;
    clearTownColliders();
    this.worldScenery.dispose();
    if (this.store && this.store.dispose) this.store.dispose();
    if (this.envCache) {
      this.scene.environment = null;
      for (const rt of this.envCache.values()) rt.dispose();
      this.envCache.clear();
    }
    if (this.clerkRig) {
      disposeHumanRig(this.clerkRig);
      this.clerkRig = null;
    }
    for (const entry of this.customerMeshes.values()) {
      disposeHumanRig(entry);
    }
    this.customerMeshes.clear();
    this.scene.traverse((obj) => {
      if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.map && m.map.dispose) m.map.dispose();
          if (m.dispose) m.dispose();
        }
      }
    });
    this.renderer.dispose();
  }
}
