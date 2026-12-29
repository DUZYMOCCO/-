/**
 * 僕、アルバイトォォ！3D — 本格3Dコンビニ建築ビルダー（v2.0.0）
 * Poly Haven CC0（床テラゾ・外壁タイル・道路アスファルト・歩道コンクリート・店内外3D小物）
 * ＋ MatSynth 事前ベイクPBR（石膏壁・レジオーク材・天板クォーツ・ヘアライン鋼・アルミサッシ）
 * ＋ バッチ化ジオメトリ＆InstancedMeshでモバイル60fpsを維持。
 */
import { STORE_BOUNDS } from './store-layout.js?v=37';
import { loadPBRSuite, buildJapaneseAtlases } from './pbr-textures.js?v=28';
import { buildExteriorScenery, TIME_PRESETS } from './exterior-scenery.js?v=40';
import { buildMiharaTown } from './mihara-town.js?v=40';
import { GLTFLoader } from '../vendor/r188/GLTFLoader.js';
import { createVehicleLibrary } from './vehicles.js?v=39';

/**
 * 静的トリム・枠・什器パーツを材質ごとにindexed BufferGeometryへ結合するバッチビルダー
 */
function createGeoBatch(THREE) {
  const materials = new Map();
  const buckets = new Map();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const dummy = new THREE.Object3D();
  const mat4 = new THREE.Matrix4();
  const nMat = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  function registerMaterial(key, material) {
    materials.set(key, material);
    if (!buckets.has(key)) buckets.set(key, { pos: [], nor: [], uv: [], idx: [] });
  }

  function addBox(key, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    if (!buckets.has(key)) buckets.set(key, { pos: [], nor: [], uv: [], idx: [] });
    const b = buckets.get(key);
    const start = b.pos.length / 3;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    mat4.copy(dummy.matrix);
    nMat.getNormalMatrix(mat4);

    const posA = unitBox.attributes.position;
    const norA = unitBox.attributes.normal;
    const uvA = unitBox.attributes.uv;
    for (let i = 0; i < posA.count; i++) {
      v.fromBufferAttribute(posA, i).applyMatrix4(mat4);
      n.fromBufferAttribute(norA, i).applyNormalMatrix(nMat).normalize();
      b.pos.push(v.x, v.y, v.z);
      b.nor.push(n.x, n.y, n.z);
      b.uv.push(uvA.getX(i), uvA.getY(i));
    }
    const idxA = unitBox.index;
    for (let i = 0; i < idxA.count; i++) {
      b.idx.push(start + idxA.getX(i));
    }
  }

  function build(parent) {
    const meshes = [];
    for (const [key, b] of buckets.entries()) {
      if (b.pos.length === 0) continue;
      const mat = materials.get(key);
      if (!mat) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setIndex(b.idx);
      const mesh = new THREE.Mesh(geo, mat);
      if (/asphalt|concrete|sidewalk|parking/.test(key)) mesh.receiveShadow = true;
      parent.add(mesh);
      meshes.push(mesh);
    }
    unitBox.dispose();
    return meshes;
  }

  return { registerMaterial, addBox, build };
}

export function buildKonbiniScene(THREE, opts = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1e273e');
  scene.fog = new THREE.FogExp2('#1e273e', 0.0036);

  const root = new THREE.Group();
  scene.add(root);

  const texRegistry = [];
  const pbr = loadPBRSuite(THREE);
  texRegistry.push(...pbr.textures);
  const atlases = buildJapaneseAtlases(THREE, texRegistry);
  const batch = createGeoBatch(THREE);

  // ---- ライティング（夕暮れの青さと店内の暖色のコントラスト強化） ----
  const hemi = new THREE.HemisphereLight('#9ec4ff', '#584b40', 0.68);
  scene.add(hemi);

  const mainLightL = new THREE.PointLight('#fff6e9', 7.8, 13.0, 1.65);
  mainLightL.position.set(-3.0, 2.95, -1.2);
  scene.add(mainLightL);

  const mainLightR = new THREE.PointLight('#f5fbff', 7.8, 13.0, 1.65);
  mainLightR.position.set(2.6, 2.95, -1.2);
  scene.add(mainLightR);

  const mainLightF = new THREE.PointLight('#fff8ed', 6.8, 12.0, 1.65);
  mainLightF.position.set(0.0, 2.95, 2.2);
  scene.add(mainLightF);

  const coolerLight = new THREE.PointLight('#90e2ff', 3.8, 7.5, 1.6);
  coolerLight.position.set(4.3, 1.48, -0.5);
  scene.add(coolerLight);

  const warmerLight = new THREE.PointLight('#ffc875', 3.4, 4.5, 1.7);
  warmerLight.position.set(-2.05, 1.32, -2.85);
  scene.add(warmerLight);

  const extDirLight = new THREE.DirectionalLight('#9ab8eb', 0.52);
  extDirLight.position.set(4, 9, 16);
  const shadowCamera=extDirLight.shadow.camera;
  Object.assign(shadowCamera,{left:-33,right:33,bottom:-33,top:33,near:1,far:520});
  shadowCamera.updateProjectionMatrix();
  extDirLight.shadow.mapSize.set(1536,1536);
  extDirLight.shadow.normalBias=.035;
  extDirLight.shadow.bias=-.00012;
  extDirLight.castShadow=true;
  scene.add(extDirLight,extDirLight.target);

  // ---- Poly Haven & MatSynth PBR マテリアル（PMREM環境反射に最適化） ----
  const floorMat = pbr.makeMat('terrazzo', { color: '#f2eee6', normalScale: 0.28, metalness: 0.04, roughness: 0.80 });
  floorMat.envMapIntensity = 0.42;
  floorMat.emissive.set('#201f1c');
  floorMat.emissiveIntensity = 0.22;
  const wallMat = pbr.makeMat('ms_drywall', { color: '#e6e1d7', normalScale: 0.42, metalness: 0.0 });
  const ceilMat = pbr.makeMat('ms_drywall', { color: '#d8d5ce', normalScale: 0.35, metalness: 0.0 });
  const oakMat = pbr.makeMat('ms_oak', { color: '#d8c2a6', normalScale: 0.65, metalness: 0.0 });
  const quartzMat = pbr.makeMat('ms_quartz', { color: '#e4dfd6', normalScale: 0.32, metalness: 0.06, roughness: 0.72 });
  quartzMat.envMapIntensity = 0.78;
  const brushedSteelMat = pbr.makeMat('ms_brushed_steel', { color: '#cfd6de', normalScale: 0.48, metalness: 0.72 });
  brushedSteelMat.envMapIntensity = 1.08;
  const alumMat = pbr.makeMat('ms_aluminium', { color: '#a5b0bd', normalScale: 0.42, metalness: 0.68 });
  alumMat.envMapIntensity = 1.08;
  const millSteelMat = pbr.makeMat('ms_mill_steel', { color: '#8f98a6', normalScale: 0.48, metalness: 0.56 });
  millSteelMat.envMapIntensity = 1.05;

  const shelfMetalMat = new THREE.MeshStandardMaterial({ color: '#d4d8df', roughness: 0.42, metalness: 0.25 });
  // ミニストップ所沢美原町店モデルのアクセント（ロイヤルブルー・ウォームイエロー・ブライトオレンジ）
  const shelfGreenMat = new THREE.MeshStandardMaterial({ color: '#3b4f6b', roughness: 0.48, metalness: 0.14 });
  const shelfOrangeMat = new THREE.MeshStandardMaterial({ color: '#c9883a', roughness: 0.48, metalness: 0.10 });
  const shelfRedMat = new THREE.MeshStandardMaterial({ color: '#d47936', roughness: 0.48, metalness: 0.10 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#c8e4ef',
    transparent: true,
    opacity: 0.20,
    roughness: 0.06,
    metalness: 0.35,
    envMapIntensity: 1.35,
    depthWrite: false,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: atlases.contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const trofferGlowMat = new THREE.MeshBasicMaterial({ color: '#fffbf0' });
  const coolLedMat = new THREE.MeshBasicMaterial({ color: '#e0f7ff' });
  const warmLedMat = new THREE.MeshBasicMaterial({ color: '#ffe8b5' });

  batch.registerMaterial('alum', alumMat);
  batch.registerMaterial('mill', millSteelMat);
  batch.registerMaterial('steel', brushedSteelMat);
  batch.registerMaterial('shelf', shelfMetalMat);
  batch.registerMaterial('green', shelfGreenMat);
  batch.registerMaterial('orange', shelfOrangeMat);
  batch.registerMaterial('red', shelfRedMat);
  batch.registerMaterial('troffer', trofferGlowMat);
  batch.registerMaterial('cool_led', coolLedMat);
  batch.registerMaterial('warm_led', warmLedMat);

  const addContactShadow = (x, z, w, d, opacity = 0.65) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      opacity === 0.68 ? shadowMat : new THREE.MeshBasicMaterial({
        map: atlases.contactShadowTex, transparent: true, depthWrite: false, opacity,
      })
    );
    m.rotation.x = -Math.PI * 0.5;
    m.position.set(x, 0.008, z);
    root.add(m);
  };

  // ---- 屋外トワイライト空・駐車場・店舗前幹線道路・CC0車両・Poly Haven屋外小物 ----
  const exterior = buildExteriorScenery(THREE, root, pbr, atlases, texRegistry, batch, opts.prepareProp);

  // ---- 所沢市美原町 1km×1km 実在街並み＆所沢市立美原小学校（国土地理院 GSI データ） ----
  const vehicles = createVehicleLibrary(pbr);
  vehicles.setNight(true);
  const miharaTown = buildMiharaTown(THREE, root, pbr, atlases, texRegistry, { ...opts, vehicles });

  // ---- 店内床（Poly Haven terrazzo_tiles PBR）＆入口マット ----
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12.0, 10.0), floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.set(0, 0, 0);
  root.add(floor);

  const welcomeMat = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 0.016, 0.95),
    new THREE.MeshStandardMaterial({ color: '#2d333b', roughness: 0.96, metalness: 0.0 })
  );
  welcomeMat.position.set(0, 0.009, 4.1);
  root.add(welcomeMat);

  // ---- 天井（MatSynth ms_drywall）・蛍光灯トロファー6灯・天井埋込エアコン2基 ----
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(12.0, 10.0), ceilMat);
  ceil.rotation.x = Math.PI * 0.5;
  ceil.position.set(0, STORE_BOUNDS.ceilingY, 0);
  root.add(ceil);

  for (const lx of [-2.9, 0.1, 3.1]) {
    for (const lz of [-2.0, 1.95]) {
      batch.addBox('alum', lx, STORE_BOUNDS.ceilingY - 0.035, lz, 2.04, 0.07, 0.34);
      batch.addBox('troffer', lx, STORE_BOUNDS.ceilingY - 0.074, lz, 1.88, 0.02, 0.22);
    }
  }
  // 4方向天井カセットエアコン 2基
  for (const ax of [-2.4, 2.2]) {
    batch.addBox('shelf', ax, STORE_BOUNDS.ceilingY - 0.03, 0.0, 1.05, 0.06, 1.05);
    batch.addBox('mill', ax, STORE_BOUNDS.ceilingY - 0.062, 0.0, 0.56, 0.015, 0.56);
    batch.addBox('mill', ax, STORE_BOUNDS.ceilingY - 0.061, -0.4, 0.72, 0.015, 0.08);
    batch.addBox('mill', ax, STORE_BOUNDS.ceilingY - 0.061, 0.4, 0.72, 0.015, 0.08);
  }
  // 防犯ドームカメラ（レジ頭上）
  batch.addBox('mill', -1.8, STORE_BOUNDS.ceilingY - 0.08, -1.8, 0.16, 0.14, 0.16);

  // 吊り下げ通路案内ボード
  const makeHangingSign = (tex, x, z) => {
    batch.addBox('alum', x - 0.72, 2.98, z, 0.02, 0.62, 0.02);
    batch.addBox('alum', x + 0.72, 2.98, z, 0.02, 0.62, 0.02);
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.28, 0.04),
      [
        alumMat, alumMat, alumMat, alumMat,
        new THREE.MeshBasicMaterial({ map: tex }),
        new THREE.MeshBasicMaterial({ map: tex }),
      ]
    );
    m.position.set(x, 2.58, z);
    root.add(m);
  };
  makeHangingSign(atlases.headerAisleL, 2.4, 0.8);
  makeHangingSign(atlases.headerAisleR, -1.8, 0.8);

  // ---- 内壁（MatSynth ms_drywall）・巾木（MatSynth ms_mill_steel） ----
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(12.0, 3.4, 0.2), wallMat);
  backWall.position.set(0, 1.7, -4.95);
  root.add(backWall);
  batch.addBox('mill', 0, 0.06, -4.83, 11.9, 0.12, 0.04);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.4, 10.2), wallMat);
  leftWall.position.set(-5.9, 1.7, 0.0);
  root.add(leftWall);
  batch.addBox('mill', -5.78, 0.06, 0.0, 0.04, 0.12, 10.0);
  // 左壁保護腰板
  batch.addBox('steel', -5.78, 0.56, 0.5, 0.03, 0.88, 7.6);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.4, 10.2), wallMat);
  rightWall.position.set(5.9, 1.7, 0.0);
  root.add(rightWall);
  batch.addBox('mill', 5.78, 0.06, 0.0, 0.04, 0.12, 10.0);

  // スタッフルーム金属扉（左奥）
  batch.addBox('mill', -5.76, 1.12, -3.95, 0.07, 2.24, 1.08);
  batch.addBox('alum', -5.72, 1.12, -3.95, 0.03, 2.28, 1.16);
  batch.addBox('steel', -5.71, 1.02, -3.95, 0.05, 0.06, 0.72);
  const staffSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.16),
    new THREE.MeshBasicMaterial({ map: atlases.headerStaffOnly })
  );
  staffSign.rotation.y = Math.PI * 0.5;
  staffSign.position.set(-5.70, 1.62, -3.95);
  root.add(staffSign);

  // ---- 正面ガラスファサード＋自動ドア（スライド開閉）＋窓プロモポスター ----
  for (const side of [-1, 1]) {
    const fixedGlass = new THREE.Mesh(new THREE.BoxGeometry(4.45, 2.65, 0.05), glassMat);
    fixedGlass.position.set(side * 3.58, 1.325, 5.0);
    root.add(fixedGlass);
    batch.addBox('alum', side * 3.58, 0.06, 5.0, 4.45, 0.12, 0.11);
    batch.addBox('alum', side * 3.58, 1.16, 5.0, 4.45, 0.06, 0.09);
    for (const mx of [1.38, 3.6, 5.78]) {
      batch.addBox('alum', side * mx, 1.65, 5.0, 0.09, 3.3, 0.12);
    }
  }
  batch.addBox('alum', 0, 2.98, 5.0, 12.0, 0.64, 0.14);

  // 窓プロモポスター4枚（内外どちらから見ても文字が反転しない両面配置）
  const posterPositions = [
    { x: -2.45, slot: 0 },
    { x: -4.45, slot: 1 },
    { x: 2.45,  slot: 2 },
    { x: 4.45,  slot: 3 },
  ];
  for (const pp of posterPositions) {
    const pTex = atlases.posterTex.clone();
    pTex.needsUpdate = true;
    pTex.repeat.set(0.25, 1.0);
    pTex.offset.set(pp.slot * 0.25, 0);
    texRegistry.push(pTex);
    const pMat = new THREE.MeshBasicMaterial({ map: pTex, side: THREE.FrontSide });
    const posterOut = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.96), pMat);
    posterOut.position.set(pp.x, 1.82, 4.96);
    root.add(posterOut);
    const posterIn = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.96), pMat);
    posterIn.position.set(pp.x, 1.82, 4.94);
    posterIn.rotation.y = Math.PI;
    root.add(posterIn);
  }

  // スライド自動ドア 2枚
  const frostedBandMat = new THREE.MeshBasicMaterial({
    color: '#e2e8f0', transparent: true, opacity: 0.45,
  });
  const makeDoorLeaf = () => {
    const g = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.34, 2.58, 0.05), glassMat);
    pane.position.y = 1.29;
    g.add(pane);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.06), frostedBandMat);
    band.position.y = 1.18;
    g.add(band);
    const topF = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.1), alumMat);
    topF.position.y = 2.56;
    const botF = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 0.1), alumMat);
    botF.position.y = 0.07;
    g.add(topF, botF);
    for (const sx of [-0.65, 0.65]) {
      const sideF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.6, 0.1), alumMat);
      sideF.position.set(sx, 1.3, 0);
      g.add(sideF);
    }
    return g;
  };
  const doorLeft = makeDoorLeaf();
  const doorRight = makeDoorLeaf();
  doorLeft.position.set(-0.675, 0, 4.94);
  doorRight.position.set(0.675, 0, 4.94);
  root.add(doorLeft, doorRight);

  // 自動ドアセンサーLED
  const sensorLedMat = new THREE.MeshBasicMaterial({ color: '#334155' });
  batch.addBox('mill', 0, 2.68, 4.86, 0.36, 0.1, 0.14);
  const sensorLed = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), sensorLedMat);
  sensorLed.position.set(0, 2.68, 4.78);
  root.add(sensorLed);

  // ---- レジカウンター＆設備（COLLIDERSと完全一致・裏1.45m通路維持） ----
  // 本体（MatSynth ms_oak 温かい木目調）
  const counterBody = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.82, 0.65), oakMat);
  counterBody.position.set(-3.7, 0.49, -2.88);
  root.add(counterBody);
  batch.addBox('mill', -3.7, 0.04, -2.88, 4.04, 0.08, 0.56); // 蹴込
  batch.addBox('green', -3.7, 0.78, -2.53, 4.12, 0.09, 0.03);
  batch.addBox('orange', -3.7, 0.71, -2.53, 4.12, 0.045, 0.03);
  batch.addBox('red', -3.7, 0.66, -2.53, 4.12, 0.035, 0.03);
  // 天板（MatSynth ms_quartz）
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 0.75), quartzMat);
  counterTop.position.set(-3.7, 0.93, -2.88);
  root.add(counterTop);

  // L字リターン（z: -3.35 .. -2.55）
  const counterSide = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.82, 0.8), oakMat);
  counterSide.position.set(-1.75, 0.49, -2.95);
  root.add(counterSide);
  batch.addBox('mill', -1.75, 0.04, -2.95, 0.36, 0.08, 0.74);
  const counterSideTop = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.06, 0.9), quartzMat);
  counterSideTop.position.set(-1.75, 0.93, -2.95);
  root.add(counterSideTop);
  addContactShadow(-3.7, -2.88, 4.5, 1.35);

  // 飛沫ガードアクリル板（下部に商品受け渡し用の16cm開口を確保）
  const splash = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.40, 0.02), glassMat);
  splash.position.set(-2.96, 1.32, -2.59);
  root.add(splash);
  batch.addBox('steel', -3.50, 1.04, -2.59, 0.04, 0.16, 0.05);
  batch.addBox('steel', -2.42, 1.04, -2.59, 0.04, 0.16, 0.05);

  // スキャン用マット（中央カウンター開放エリア x: -3.42 .. -2.50）
  const scanMatBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.012, 0.44),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72, metalness: 0.12 })
  );
  scanMatBase.position.set(-2.96, 0.966, -2.82);
  root.add(scanMatBase);
  batch.addBox('green', -2.96, 0.968, -2.60, 0.92, 0.010, 0.02);
  batch.addBox('green', -2.96, 0.968, -3.04, 0.92, 0.010, 0.02);

  // POSレジ端末・画面・スキャナー・コイントレイ（左へ寄せて中央のスキャン領域を開放！）
  batch.addBox('mill', -4.02, 1.03, -2.95, 0.54, 0.14, 0.46);
  const posScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.32),
    new THREE.MeshBasicMaterial({ map: atlases.posScreenTex })
  );
  posScreen.position.set(-4.02, 1.24, -3.12);
  posScreen.rotation.x = -0.22;
  posScreen.rotation.y = Math.PI; // 店員側（-Z側）に向ける
  root.add(posScreen);
  batch.addBox('mill', -4.02, 1.24, -3.09, 0.48, 0.36, 0.04, 0.22, 0, 0);
  // 客側金額表示画面
  const posCustScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.18),
    new THREE.MeshBasicMaterial({ map: atlases.posScreenTex })
  );
  posCustScreen.position.set(-4.02, 1.28, -3.05);
  root.add(posCustScreen);
  batch.addBox('mill', -3.54, 0.975, -2.68, 0.24, 0.025, 0.20); // コイントレイ
  batch.addBox('mill', -4.58, 1.04, -2.84, 0.09, 0.16, 0.09); // バーコードリーダー台

  // 買い物かごスタック（レジ脇）
  for (let b = 0; b < 4; b++) {
    batch.addBox('green', -1.2, 0.08 + b * 0.09, -2.72, 0.38, 0.08, 0.28);
  }

  // ホットスナックケース（ガラス＋棚2段＋隅柱＋MatSynthステンレス＋唐揚げ＆肉まん）
  batch.addBox('steel', -2.05, 1.0, -2.85, 0.72, 0.09, 0.46);
  // 2段棚＆四隅フレーム（食品が宙に浮いて見えないように完全接地！）
  batch.addBox('steel', -2.05, 1.09, -2.85, 0.66, 0.02, 0.38);
  batch.addBox('steel', -2.05, 1.29, -2.85, 0.66, 0.02, 0.38);
  for (const sx of [-2.37, -1.73]) {
    for (const sz of [-3.04, -2.66]) {
      batch.addBox('alum', sx, 1.25, sz, 0.025, 0.46, 0.025);
    }
  }
  const hsGlass = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.45, 0.40), glassMat);
  hsGlass.position.set(-2.05, 1.25, -2.85);
  root.add(hsGlass);
  const hsHeaderMat = new THREE.MeshBasicMaterial({ map: atlases.headerHotSnack, side: THREE.FrontSide });
  const hsHeaderIn = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.11), hsHeaderMat);
  hsHeaderIn.position.set(-2.05, 1.52, -2.87);
  hsHeaderIn.rotation.y = Math.PI; // 店員側から正向き！
  root.add(hsHeaderIn);
  const hsHeaderOut = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.11), hsHeaderMat);
  hsHeaderOut.position.set(-2.05, 1.52, -2.83);
  root.add(hsHeaderOut);
  const karaageMat = new THREE.MeshStandardMaterial({ color: '#c4711d', roughness: 0.82 });
  const nikumanMat = new THREE.MeshStandardMaterial({ color: '#f4eee2', roughness: 0.86 });
  for (let i = 0; i < 4; i++) {
    const kMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.052, 0), karaageMat);
    kMesh.position.set(-2.26 + i * 0.14, 1.132, -2.85);
    kMesh.scale.set(1.1, 0.65, 1.0);
    root.add(kMesh);
    const nMesh = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), nikumanMat);
    nMesh.position.set(-2.26 + i * 0.14, 1.334, -2.85);
    nMesh.scale.set(1.0, 0.72, 1.0);
    root.add(nMesh);
  }

  // コーヒーマシン（左端に寄せてスキャン天板とPOSの余白を確保）
  batch.addBox('steel', -5.18, 1.24, -2.92, 0.44, 0.56, 0.38);
  batch.addBox('mill', -5.18, 1.28, -2.74, 0.38, 0.24, 0.04);
  batch.addBox('mill', -5.18, 1.58, -2.94, 0.22, 0.16, 0.22); // 豆ホッパー
  batch.addBox('shelf', -5.55, 1.06, -2.92, 0.12, 0.20, 0.12); // 紙コップ山

  // タバコ棚（レジ裏奥壁）
  const cigRack = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 1.32, 0.14),
    [
      millSteelMat, millSteelMat, millSteelMat, millSteelMat,
      new THREE.MeshStandardMaterial({ map: atlases.cigaretteTex, roughness: 0.5 }),
      millSteelMat,
    ]
  );
  cigRack.position.set(-3.1, 1.72, -4.78);
  root.add(cigRack);

  // ---- 中央ゴンドラ棚 2列（ラベル付き商品InstancedMesh 3バッチ・単色ブロックゼロ！） ----
  for (const [idx, gx] of [-1.6, 1.8].entries()) {
    addContactShadow(gx, 1.1, 1.35, 4.15, 0.62);
    batch.addBox('mill', gx, 0.06, 1.1, 0.84, 0.12, 3.52); // 蹴込
    batch.addBox('shelf', gx, 0.84, 1.1, 0.10, 1.56, 3.54); // 中央バックボード
    // 両端・中間の垂直支柱（棚板の浮きを解消！）
    for (const pz of [-0.67, 1.1, 2.87]) {
      batch.addBox('mill', gx, 0.84, pz, 0.90, 1.62, 0.06);
    }
    batch.addBox(idx === 0 ? 'red' : 'orange', gx, 1.63, 1.1, 0.90, 0.06, 3.60); // 天端トリム
    for (const sy of [0.14, 0.54, 0.94, 1.32]) {
      batch.addBox('shelf', gx, sy, 1.1, 0.90, 0.04, 3.58);
      batch.addBox(idx === 0 ? 'green' : 'orange', gx - 0.45, sy - 0.01, 1.1, 0.02, 0.04, 3.58);
      batch.addBox(idx === 0 ? 'green' : 'orange', gx + 0.45, sy - 0.01, 1.1, 0.02, 0.04, 3.58);
    }
    // 端面ヘッダー看板（前後どちらから見ても反転ゼロ！）
    const hTex = idx === 0 ? atlases.headerCup : atlases.headerSnack;
    const hMat = new THREE.MeshBasicMaterial({ map: hTex, side: THREE.FrontSide });
    const endSignBack = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.16), hMat);
    endSignBack.position.set(gx, 1.72, -0.71);
    endSignBack.rotation.y = Math.PI; // レジ側(-Z)から正向き
    root.add(endSignBack);
    const endSignBackInner = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.16), hMat);
    endSignBackInner.position.set(gx, 1.72, -0.69);
    root.add(endSignBackInner);
    const endSignF = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.16), hMat);
    endSignF.position.set(gx, 1.72, 2.91); // 入口側(+Z)から正向き
    root.add(endSignF);
    const endSignFInner = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.16), hMat);
    endSignFInner.position.set(gx, 1.72, 2.89);
    endSignFInner.rotation.y = Math.PI;
    root.add(endSignFInner);
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const packMat = new THREE.MeshStandardMaterial({ map: atlases.snackPackTex, roughness: 0.48, metalness: 0.05 });

  // バッチ1: スナック箱・食品ボックス
  const boxCoords = [];
  const mutedTints = ['#ffffff', '#f5ebe0', '#e8f4ea', '#e8f0fe', '#fef3c7', '#fce7f3'];
  for (const gx of [-1.6, 1.8]) {
    for (const side of [-0.28, 0.28]) {
      for (const sy of [0.27, 0.67]) {
        for (let z = -0.45; z <= 2.65; z += 0.46) {
          boxCoords.push({ x: gx + side, y: sy, z, shelfId: gx < 0 ? 'gondola_left' : 'gondola_right' });
        }
      }
    }
  }
  const boxMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.22, 0.30), packMat, boxCoords.length);
  const shelfStockEntries = {
    gondola_left: [],
    gondola_right: [],
    drink_cooler: [],
    bento_case: [],
  };
  const registerShelfItem = (shelfId, mesh, index, matrix, salt) => {
    const hash = Math.abs(Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453) % 1;
    shelfStockEntries[shelfId].push({ mesh, index, matrix: matrix.clone(), order: hash });
  };
  boxCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, (i % 2) * Math.PI, 0);
    dummy.scale.set(1, 0.9 + (i % 3) * 0.12, 1);
    dummy.updateMatrix();
    boxMesh.setMatrixAt(i, dummy.matrix);
    registerShelfItem(p.shelfId, boxMesh, i, dummy.matrix, 1.1);
    color.set(mutedTints[i % mutedTints.length]);
    boxMesh.setColorAt(i, color);
  });
  boxMesh.instanceMatrix.needsUpdate = true;
  if (boxMesh.instanceColor) boxMesh.instanceColor.needsUpdate = true;
  root.add(boxMesh);

  // バッチ2: 円筒カップ麺（上段）
  const cupCoords = [];
  const cupTints = ['#fff5f5', '#f0fdf4', '#eff6ff', '#fffbeb'];
  for (const gx of [-1.6, 1.8]) {
    for (const side of [-0.26, 0.26]) {
      for (let z = -0.48; z <= 2.65; z += 0.28) {
        cupCoords.push({ x: gx + side, y: 1.03, z, shelfId: gx < 0 ? 'gondola_left' : 'gondola_right' });
      }
    }
  }
  const cupMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.068, 0.056, 0.135, 10), packMat, cupCoords.length);
  cupCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, (i * 0.7) % Math.PI, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cupMesh.setMatrixAt(i, dummy.matrix);
    registerShelfItem(p.shelfId, cupMesh, i, dummy.matrix, 2.3);
    color.set(cupTints[i % cupTints.length]);
    cupMesh.setColorAt(i, color);
  });
  cupMesh.instanceMatrix.needsUpdate = true;
  if (cupMesh.instanceColor) cupMesh.instanceColor.needsUpdate = true;
  root.add(cupMesh);

  // バッチ3: 立ちパウチ菓子（最上段）
  const pouchCoords = [];
  for (const gx of [-1.6, 1.8]) {
    for (const side of [-0.26, 0.26]) {
      for (let z = -0.42; z <= 2.62; z += 0.34) {
        pouchCoords.push({ x: gx + side, y: 1.46, z, side, shelfId: gx < 0 ? 'gondola_left' : 'gondola_right' });
      }
    }
  }
  const pouchMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 0.24, 0.20), packMat, pouchCoords.length);
  pouchCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, p.side > 0 ? 0.14 : -0.14);
    dummy.scale.set(1, 0.92 + (i % 2) * 0.14, 1);
    dummy.updateMatrix();
    pouchMesh.setMatrixAt(i, dummy.matrix);
    registerShelfItem(p.shelfId, pouchMesh, i, dummy.matrix, 3.7);
    color.set(mutedTints[(i * 3) % mutedTints.length]);
    pouchMesh.setColorAt(i, color);
  });
  pouchMesh.instanceMatrix.needsUpdate = true;
  if (pouchMesh.instanceColor) pouchMesh.instanceColor.needsUpdate = true;
  root.add(pouchMesh);

  // ---- 右壁ドリンク冷蔵庫（暗い内部＋垂直LED＋ヒンジ開閉扉・白飛びゼロ！） ----
  addContactShadow(5.28, -0.5, 1.4, 6.4, 0.65);
  batch.addBox('mill', 5.42, 1.075, -0.5, 0.80, 2.15, 6.02); // 外殻
  // 暗い冷蔵庫背面（白飛び防止）
  const coolerBack = new THREE.Mesh(
    new THREE.PlaneGeometry(5.78, 1.84),
    new THREE.MeshStandardMaterial({ color: '#1b2736', roughness: 0.6, metalness: 0.2 })
  );
  coolerBack.rotation.y = -Math.PI * 0.5;
  coolerBack.position.set(5.01, 1.12, -0.5);
  root.add(coolerBack);
  // 庫内棚4段＋垂直LED 5本
  for (const sy of [0.24, 0.72, 1.18, 1.62]) {
    batch.addBox('steel', 5.02, sy, -0.5, 0.42, 0.025, 5.75);
    batch.addBox(sy > 1.3 ? 'orange' : 'alum', 4.86, sy - 0.01, -0.5, 0.02, 0.04, 5.75);
  }
  for (const lz of [-3.3, -2.15, -1.0, 0.14, 1.28, 2.42]) {
    batch.addBox('cool_led', 4.92, 1.12, lz, 0.028, 1.82, 0.028);
  }
  // 冷蔵ケースからほんのり漏れ出す冷気ブルーの軽量偽ボリューメトリック光幕
  const coolerVeil = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.85),
    new THREE.MeshBasicMaterial({
      map: atlases.volumetricBeamTex,
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  coolerVeil.rotation.y = -Math.PI * 0.5;
  coolerVeil.position.set(4.66, 1.12, -0.5);
  root.add(coolerVeil);

  // 開閉できる中央扉（冷蔵庫ダイバー用！）
  const fridgePivot = new THREE.Group();
  fridgePivot.position.set(4.86, 1.1, 0.12);
  const fridgeDoorPane = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.86, 1.12), glassMat);
  fridgeDoorPane.position.set(0, 0, -0.56);
  const fridgeDoorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.04), brushedSteelMat);
  fridgeDoorHandle.position.set(-0.05, 0, -1.0);
  const fridgeDoorTop = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.14), alumMat);
  fridgeDoorTop.position.set(0, 0.92, -0.56);
  const fridgeDoorBot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.14), alumMat);
  fridgeDoorBot.position.set(0, -0.92, -0.56);
  fridgePivot.add(fridgeDoorPane, fridgeDoorHandle, fridgeDoorTop, fridgeDoorBot);
  root.add(fridgePivot);

  // その他のガラス扉枠
  for (const dz of [-2.85, -1.7, 0.72, 1.86]) {
    const fixedDoor = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.86, 1.08), glassMat);
    fixedDoor.position.set(4.86, 1.1, dz);
    root.add(fixedDoor);
    batch.addBox('alum', 4.86, 1.1, dz - 0.55, 0.06, 1.9, 0.06);
    batch.addBox('steel', 4.81, 1.05, dz + 0.36, 0.04, 0.42, 0.03);
  }

  // ペットボトル＆缶（ラベルテクスチャ付き InstancedMesh）
  const bottleMat = new THREE.MeshStandardMaterial({ map: atlases.bottleLabelTex, roughness: 0.24, metalness: 0.12 });
  const bCoords = [];
  const bPal = ['#22c55e', '#38bdf8', '#facc15', '#f87171', '#f1f5f9', '#fb923c', '#92400e'];
  for (const sy of [0.38, 0.86, 1.32, 1.75]) {
    for (let z = -3.15; z <= 2.15; z += 0.24) {
      bCoords.push({ x: 4.94, y: sy, z });
    }
  }
  const bottleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.044, 0.048, 0.22, 8), bottleMat, bCoords.length);
  bCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, p.y > 1.5 ? 0.72 : 1.0, 1);
    dummy.updateMatrix();
    bottleMesh.setMatrixAt(i, dummy.matrix);
    registerShelfItem('drink_cooler', bottleMesh, i, dummy.matrix, 4.9);
    color.set(bPal[Math.floor(i / 4) % bPal.length]);
    bottleMesh.setColorAt(i, color);
  });
  bottleMesh.instanceMatrix.needsUpdate = true;
  if (bottleMesh.instanceColor) bottleMesh.instanceColor.needsUpdate = true;
  root.add(bottleMesh);

  // ---- 奥壁お弁当・おにぎりオープン冷蔵ケース（MatSynth ms_brushed_steel） ----
  addContactShadow(2.65, -4.42, 4.7, 1.25, 0.65);
  batch.addBox('mill', 2.65, 0.925, -4.46, 4.3, 1.85, 0.78);
  batch.addBox('steel', 2.65, 0.24, -4.08, 4.22, 0.36, 0.06); // 下部エアカーテングリル
  batch.addBox('steel', 0.56, 0.92, -4.46, 0.12, 1.85, 0.80);
  batch.addBox('steel', 4.74, 0.92, -4.46, 0.12, 1.85, 0.80);
  for (const sy of [0.56, 0.96, 1.34]) {
    batch.addBox('steel', 2.65, sy, -4.22, 4.10, 0.03, 0.44);
    batch.addBox('warm_led', 2.65, sy + 0.30, -4.05, 4.02, 0.025, 0.04);
  }
  const bentoHeader = new THREE.Mesh(
    new THREE.PlaneGeometry(4.24, 0.24),
    new THREE.MeshBasicMaterial({ map: atlases.headerBento })
  );
  bentoHeader.position.set(2.65, 1.72, -4.06);
  root.add(bentoHeader);

  // お弁当トレイ InstancedMesh（食品テクスチャ付き！）
  const bentoCoords = [];
  for (const sy of [0.64, 1.04, 1.42]) {
    for (let x = 0.88; x <= 4.44; x += 0.46) {
      bentoCoords.push({ x, y: sy, z: -4.16 });
    }
  }
  const bentoMat = new THREE.MeshStandardMaterial({ map: atlases.bentoTrayTex, roughness: 0.38, metalness: 0.05 });
  const bentoMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 0.06, 0.24), bentoMat, bentoCoords.length);
  bentoCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0.45, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bentoMesh.setMatrixAt(i, dummy.matrix);
    registerShelfItem('bento_case', bentoMesh, i, dummy.matrix, 6.1);
  });
  bentoMesh.instanceMatrix.needsUpdate = true;
  root.add(bentoMesh);

  for (const list of Object.values(shelfStockEntries)) {
    list.sort((a, b) => a.order - b.order);
  }
  const hiddenItemMatrix = new THREE.Matrix4().makeTranslation(0, -100, 0).scale(new THREE.Vector3(0, 0, 0));
  const lastShelfRatios = new Map();

  // ---- 左奥スタッフルーム扉前の補充ダンボール箱スタック ----
  const supplyGroup = new THREE.Group();
  supplyGroup.name = 'restock_supply_stack';
  supplyGroup.position.set(-5.42, 0, -3.95);
  const cardboardMat = new THREE.MeshStandardMaterial({ color: '#c89b6a', roughness: 0.86, metalness: 0.02 });
  const tapeMat = new THREE.MeshStandardMaterial({ color: '#e6c99b', roughness: 0.58, metalness: 0.04 });
  const labelMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  const makeSupplyBox = (w, h, d, y, ry) => {
    const bg = new THREE.Group();
    bg.position.set(0, y, 0);
    bg.rotation.y = ry;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cardboardMat);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(w + 0.008, 0.012, 0.06), tapeMat);
    tape.position.y = h * 0.5;
    const tapeFront = new THREE.Mesh(new THREE.BoxGeometry(0.06, h * 0.34, d + 0.008), tapeMat);
    tapeFront.position.y = h * 0.33;
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.09), labelMat);
    sticker.rotation.y = Math.PI * 0.5;
    sticker.position.set(w * 0.5 + 0.003, 0.04, 0.08);
    bg.add(body, tape, tapeFront, sticker);
    return bg;
  };
  supplyGroup.add(makeSupplyBox(0.50, 0.34, 0.44, 0.17, 0.06));
  supplyGroup.add(makeSupplyBox(0.46, 0.32, 0.42, 0.50, -0.09));
  supplyGroup.add(makeSupplyBox(0.40, 0.28, 0.36, 0.80, 0.14));
  const restockRingMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const restockRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28), restockRingMat);
  restockRing.rotation.x = -Math.PI * 0.5;
  restockRing.position.set(0.06, 0.02, 0);
  supplyGroup.add(restockRing);
  root.add(supplyGroup);
  addContactShadow(-5.42, -3.95, 0.92, 0.88, 0.58);

  // ---- 前左マガジンラック（側面無地金属・正面3段傾斜表紙のみ） ----
  addContactShadow(-3.6, 4.56, 3.35, 0.95, 0.62);
  batch.addBox('mill', -3.6, 0.60, 4.66, 3.08, 1.20, 0.28);
  batch.addBox('mill', -5.12, 0.60, 4.54, 0.06, 1.20, 0.56);
  batch.addBox('mill', -2.08, 0.60, 4.54, 0.06, 1.20, 0.56);
  batch.addBox('mill', -3.6, 0.12, 4.52, 3.04, 0.24, 0.52);
  const magFrontMat = new THREE.MeshStandardMaterial({ map: atlases.magazineCoverTex, roughness: 0.45 });
  for (const [my, mz] of [[0.38, 4.38], [0.70, 4.44], [1.02, 4.50]]) {
    const row = new THREE.Mesh(new THREE.PlaneGeometry(2.94, 0.30), magFrontMat);
    row.position.set(-3.6, my, mz);
    row.rotation.x = 0.22;
    row.rotation.y = Math.PI; // 店内（-Z）へ向ける！
    root.add(row);
    batch.addBox('alum', -3.6, my - 0.14, mz - 0.03, 2.98, 0.025, 0.03);
  }

  // ---- 前右ATM（立体フード＋画面＋看板）＆マルチコピー機 ----
  addContactShadow(4.4, 4.25, 2.8, 1.25, 0.65);
  batch.addBox('mill', 3.75, 0.72, 4.32, 0.88, 1.44, 0.66); // 本体
  batch.addBox('green', 3.75, 1.54, 4.25, 0.90, 0.24, 0.72); // 上部看板ボックス
  batch.addBox('green', 3.30, 0.98, 4.02, 0.06, 0.95, 0.46); // 左プライバシーフード
  batch.addBox('green', 4.20, 0.98, 4.02, 0.06, 0.95, 0.46); // 右プライバシーフード
  batch.addBox('steel', 3.75, 0.82, 3.96, 0.82, 0.08, 0.28); // テンキー台
  const atmScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.38),
    new THREE.MeshBasicMaterial({ map: atlases.atmScreenTex })
  );
  atmScreen.rotation.y = Math.PI;
  atmScreen.position.set(3.75, 1.12, 3.98);
  root.add(atmScreen);
  const atmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.16),
    new THREE.MeshBasicMaterial({ map: atlases.headerAtm })
  );
  atmSign.rotation.y = Math.PI;
  atmSign.position.set(3.75, 1.54, 3.88);
  root.add(atmSign);

  // マルチコピー機（3段給紙トレイ＋スキャナー蓋＋操作パネル）
  batch.addBox('shelf', 5.05, 0.56, 4.28, 0.98, 1.12, 0.78);
  batch.addBox('mill', 5.05, 1.14, 4.28, 0.96, 0.06, 0.76);
  for (const dy of [0.22, 0.44, 0.66]) {
    batch.addBox('alum', 5.05, dy, 3.88, 0.84, 0.02, 0.02);
  }
  batch.addBox('mill', 4.78, 1.02, 3.86, 0.26, 0.18, 0.10, -0.35, 0, 0);

  // ---- 壁落書きデカール ----
  const graffitiMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.85),
    new THREE.MeshBasicMaterial({ map: atlases.graffitiTex, transparent: true })
  );
  graffitiMesh.rotation.y = Math.PI * 0.5;
  graffitiMesh.position.set(-5.76, 1.55, 1.5);
  graffitiMesh.visible = false;
  root.add(graffitiMesh);

  // 静的バッチを一括ビルド（大幅なドローコール削減！）
  batch.build(root);

  // ---- 非同期 Poly Haven GLTF 店内プロップ（WetFloorSign_01 / wall_clock） ----
  let disposed = false;
  const gltfLoader = new GLTFLoader();
  const phModUrl = (slug, file) => new URL(`../assets/models/polyhaven/${slug}/${file}`, import.meta.url).href;

  gltfLoader.load(
    phModUrl('WetFloorSign_01', 'WetFloorSign_01_1k.gltf'),
    (gltf) => {
      if (disposed) return;
      const sign = gltf.scene;
      sign.rotation.y = 0.52;
      sign.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(sign);
      sign.position.set(-2.35, -box.min.y, 3.55);
      root.add(sign);
      opts.prepareProp?.(sign);
      addContactShadow(-2.35, 3.55, 0.58, 0.58, 0.5);
    },
    undefined,
    () => {}
  );

  gltfLoader.load(
    phModUrl('wall_clock', 'wall_clock_1k.gltf'),
    (gltf) => {
      if (disposed) return;
      const clk = gltf.scene;
      // A small cover on a wall clock should not trigger a second full
      // render of the town when the player turns back towards the shop.
      clk.traverse(({material:m})=>{
        if(m?.name!=='wall_clock_glass')return;
        m.transmission=0;
        m.transparent=true;
        m.opacity=.14;
        m.depthWrite=false;
      });
      clk.scale.setScalar(1.45);
      clk.position.set(-0.25, 2.48, -4.84);
      root.add(clk);
      opts.prepareProp?.(clk);
    },
    undefined,
    () => {}
  );

  return {
    scene,
    root,
    vehicles,
    graffitiMesh,
    breachHoleTex: atlases.breachHoleTex,
    setDoorOpen(open01) {
      const o = Math.max(0, Math.min(1, open01 || 0));
      doorLeft.position.x = -0.675 - o * 1.18;
      doorRight.position.x = 0.675 + o * 1.18;
    },
    setCommuteCarProgress(p) {
      return exterior.setCommuteCarProgress ? exterior.setCommuteCarProgress(p,p?miharaTown.getGroundY(p.x,p.z):0) : null;
    },
    setSensorActive(flag) {
      sensorLedMat.color.set(flag ? '#4ade80' : '#334155');
    },
    setFridgeOpen(open01) {
      const o = Math.max(0, Math.min(1, open01 || 0));
      fridgePivot.rotation.y = -o * Math.PI * 0.58;
    },
    setShelfStocks(shelves) {
      if (!Array.isArray(shelves)) return;
      const dirtyMeshes = new Set();
      for (const s of shelves) {
        const entries = shelfStockEntries[s.id];
        if (!entries || entries.length === 0) continue;
        const maxStock = Math.max(1, Number(s.maxStock) || 1);
        const ratio = Math.max(0, Math.min(1, (Number(s.stock) || 0) / maxStock));
        const visibleCount = Math.round(ratio * entries.length);
        if (lastShelfRatios.get(s.id) === visibleCount) continue;
        lastShelfRatios.set(s.id, visibleCount);
        for (let i = 0; i < entries.length; i++) {
          const e = entries[i];
          e.mesh.setMatrixAt(e.index, i < visibleCount ? e.matrix : hiddenItemMatrix);
          dirtyMeshes.add(e.mesh);
        }
      }
      for (const m of dirtyMeshes) m.instanceMatrix.needsUpdate = true;
    },
    setRestockSupplyHighlight(active, elapsed = 0) {
      if (!active) {
        restockRingMat.opacity = 0;
        restockRing.visible = false;
        return;
      }
      restockRing.visible = true;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.6);
      restockRingMat.opacity = 0.45 + pulse * 0.45;
      const sc = 0.94 + pulse * 0.16;
      restockRing.scale.set(sc, sc, 1);
    },
    setTimeOfDay(presetId) {
      const p = TIME_PRESETS[presetId] || TIME_PRESETS.evening;
      scene.background.set(p.bg);
      scene.fog.color.set(p.bg);
      hemi.color.set(p.hemiSky);
      hemi.groundColor.set(p.hemiGround);
      hemi.intensity = p.hemiInt;
      extDirLight.color.set(p.dirColor);
      extDirLight.intensity = p.dirInt;
      extDirLight.position.set(...p.dirPos).add(extDirLight.target.position);
      if (p.id === 'night') {
        mainLightL.intensity = 3.2;
        mainLightR.intensity = 2.6;
        mainLightF.intensity = 2.4;
      } else {
        mainLightL.intensity = 7.8;
        mainLightR.intensity = 7.8;
        mainLightF.intensity = 6.8;
      }
      vehicles.setNight(!p.isDay);
      exterior.setTimeOfDay(p.id);
      miharaTown.setTimeOfDay(p.id);
      return p;
    },
    setLightingMode(mode = 'bright') {
      return this.setTimeOfDay(mode === 'night' ? 'night' : 'evening');
    },
    getGroundY(x, z) {
      return miharaTown.getGroundY(x, z);
    },
    setSkyCamera(position) { exterior.setSkyCamera(position); },
    syncCamera(camX, camZ) {
      const target=extDirLight.target;
      const x=Math.round(camX/4)*4, z=Math.round(camZ/4)*4;
      extDirLight.position.sub(target.position);
      target.position.set(x,miharaTown.getGroundY(x,z),z);
      extDirLight.position.add(target.position);
    },
    miharaTown,
    roadBodies(x,z){
      const out=[];
      for(const list of [miharaTown.fixtures,exterior.fixtures,miharaTown.traffic])
        for(const obj of list)if(Math.abs(obj.x-x)<12+obj.w && Math.abs(obj.z-z)<12+obj.l)out.push(obj);
      return out;
    },
    detonateAt(x, y, z, radius, power, beamFromY = null) {
      return miharaTown.detonateAt(x, y, z, radius, power, beamFromY);
    },
    pickDestructibleTarget(ox, oy, oz, dx, dy, dz, maxDist) {
      return miharaTown.pickDestructibleTarget(ox, oy, oz, dx, dy, dz, maxDist);
    },
    countTargetsInRadius(x, z, radius) {
      return miharaTown.countTargetsInRadius(x, z, radius);
    },
    setBlastPreview(x, y, z, radius, hitCount, visible, driving=false) {
      return miharaTown.setBlastPreview(x, y, z, radius, hitCount, visible, driving);
    },
    drainChainCollapsed() {
      return miharaTown.drainChainCollapsed();
    },
    restoreAllBuildings() {
      for(const f of exterior.fixtures)f.reset();
      return miharaTown.restoreAllBuildings();
    },
    getDestructionStats() {
      return miharaTown.getDestructionStats();
    },
    update(dt, elapsed, playerInfo) {
      exterior.update(dt, elapsed);
      miharaTown.update(dt, elapsed, playerInfo);
    },
    dispose() {
      disposed = true;
      extDirLight.shadow.dispose();
      exterior.dispose();
      miharaTown.dispose();
      vehicles.dispose();
      for (const t of texRegistry) t.dispose();
    },
  };
}
