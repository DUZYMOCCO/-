/**
 * 僕、アルバイトォォ！3D — 屋外トワイライト空・街並み・駐車場・外観プロップ（Poly Haven + MatSynth + CC0 GLTF）
 */
import { GLTFLoader } from '../vendor/GLTFLoader.js';

function createTwilightSky(THREE) {
  const uniforms = {
    uNight: { value: 0.0 },
    uTime: { value: 0.0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      uniform float uTime;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.1, 1.0);

        // 夕方トワイライトグラデーション（群青〜薄紫〜琥珀の地平線）
        vec3 eZenith  = vec3(0.06, 0.11, 0.25);
        vec3 eMid     = vec3(0.18, 0.27, 0.48);
        vec3 eViolet  = vec3(0.45, 0.37, 0.52);
        vec3 eHorizon = vec3(0.90, 0.55, 0.34);

        vec3 eve = mix(eHorizon, eViolet, smoothstep(0.0, 0.16, h));
        eve = mix(eve, eMid, smoothstep(0.12, 0.40, h));
        eve = mix(eve, eZenith, smoothstep(0.35, 0.90, h));

        // 太陽の残り香（西〜南西寄り）
        vec3 sunDir = normalize(vec3(-0.35, 0.10, 0.92));
        float sunGlow = pow(max(0.0, dot(d, sunDir)), 7.0);
        eve += vec3(0.95, 0.52, 0.24) * sunGlow * 0.45 * (1.0 - smoothstep(0.05, 0.45, h));

        // 深夜グラデーション（将来のホラーモード用）
        vec3 nightCol = mix(vec3(0.04, 0.06, 0.12), vec3(0.01, 0.02, 0.05), smoothstep(0.0, 0.65, h));
        vec3 col = mix(eve, nightCol, uNight);

        // 流れる薄雲
        if (h > 0.01) {
          vec2 cuv = d.xz / (h + 0.18) * 1.65 + vec2(uTime * 0.008, uTime * 0.003);
          float c = noise(cuv) * 0.6 + noise(cuv * 2.3 + 4.1) * 0.4;
          float cloudMask = smoothstep(0.48, 0.78, c) * smoothstep(0.01, 0.14, h) * (1.0 - smoothstep(0.55, 0.95, h));
          vec3 cloudEve = mix(vec3(0.28, 0.30, 0.44), vec3(0.95, 0.68, 0.48), smoothstep(0.4, 0.0, h) * 0.8 + sunGlow * 0.3);
          vec3 cloudNight = vec3(0.07, 0.09, 0.15);
          col = mix(col, mix(cloudEve, cloudNight, uNight), cloudMask * 0.55);
        }

        // 高い空の繊細な星（丸いピンポイント）と月
        vec2 starGrid = vec2(atan(d.z, d.x) * 185.0, d.y * 195.0);
        vec2 starCell = floor(starGrid);
        vec2 starLocal = fract(starGrid) - 0.5;
        float starRnd = hash21(starCell);
        float starDot = smoothstep(0.18, 0.04, length(starLocal)) * step(0.985, starRnd);
        float st = starDot * smoothstep(0.18, 0.58, h);
        col += vec3(0.92, 0.96, 1.0) * st * mix(0.55, 1.0, uNight);

        vec3 moonDir = normalize(vec3(0.46, 0.34, 0.82));
        float md = dot(d, moonDir);
        float moonHalo = pow(max(0.0, md), 28.0) * 0.25;
        float moonDisc = smoothstep(0.9986, 0.9992, md);
        col += vec3(0.92, 0.95, 1.0) * (moonHalo + moonDisc * 0.95);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(96, 24, 16), mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms, mat };
}

function makeLampHaloTex(THREE, registry) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 240, 195, 0.95)');
  g.addColorStop(0.35, 'rgba(255, 198, 115, 0.45)');
  g.addColorStop(1.0, 'rgba(255, 160, 60, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  registry.push(tex);
  return tex;
}

/**
 * GLTFモデルを非同期読込して Box3 で正確に接地配置するヘルパー
 */
function loadPlacedGLTF(THREE, loader, url, opts, parent, state, onError) {
  loader.load(
    url,
    (gltf) => {
      if (state.disposed) return;
      const obj = gltf.scene;
      if (opts.scale) obj.scale.setScalar(opts.scale);
      if (opts.rotY) obj.rotation.y = opts.rotY;
      if (opts.rotX) obj.rotation.x = opts.rotX;
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const center = new THREE.Vector3();
      box.getCenter(center);

      if (opts.groundY !== undefined) {
        obj.position.set(opts.x, opts.groundY - box.min.y, opts.z);
      } else {
        obj.position.set(opts.x, opts.y ?? 0, opts.z);
      }

      obj.traverse((child) => {
        if (child.isMesh && child.material) {
          if (opts.onMaterial) opts.onMaterial(child.material, child);
        }
      });

      parent.add(obj);
      state.loadedRoots.push(obj);
      if (opts.onLoaded) opts.onLoaded(obj, box);
    },
    undefined,
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function buildExteriorScenery(THREE, root, pbr, atlases, registry, batch) {
  const sky = createTwilightSky(THREE);
  root.add(sky.mesh);

  const state = {
    disposed: false,
    loadedRoots: [],
    noboriFlags: [],
    aviationLights: [],
    commuteCar: null,
  };
  const gltfLoader = new GLTFLoader();

  // ---- PBR マテリアル ----
  const asphaltMat = pbr.makeMat('asphalt', { color: '#b4b8c0', normalScale: 0.72, metalness: 0.0, roughness: 0.76 });
  asphaltMat.envMapIntensity = 0.55;
  const concreteMat = pbr.makeMat('concrete', { color: '#c4c0b8', normalScale: 0.62, metalness: 0.0 });
  const facadeTileMat = pbr.makeMat('facade_tiles', { color: '#d0cdc4', normalScale: 0.6, metalness: 0.05 });
  const alumMat = pbr.makeMat('ms_aluminium', { color: '#b0b8c4', normalScale: 0.45, metalness: 0.68 });
  const steelDarkMat = pbr.makeMat('ms_mill_steel', { color: '#9aa4b2', normalScale: 0.5, metalness: 0.58 });
  const msConcreteMat = pbr.makeMat('ms_concrete', { color: '#aba8a0', normalScale: 0.55, metalness: 0.0 });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: atlases.contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.75,
  });

  // ---- 駐車場・2車線道路（Poly Haven asphalt_04 PBR） ----
  const roadPlane = new THREE.Mesh(new THREE.PlaneGeometry(96, 76), asphaltMat);
  roadPlane.rotation.x = -Math.PI * 0.5;
  roadPlane.position.set(0, -0.02, 21.5);
  root.add(roadPlane);

  // ---- 店舗前コンクリート歩道エプロン＆スロープ＆向かい歩道（Poly Haven cracked_concrete PBR） ----
  const apron = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.10, 2.35), concreteMat);
  apron.position.set(0, 0.03, 6.12);
  root.add(apron);

  const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 0.55), concreteMat);
  ramp.position.set(0, 0.0, 7.52);
  ramp.rotation.x = 0.15;
  root.add(ramp);

  // 反対側の歩道
  const oppWalk = new THREE.Mesh(new THREE.BoxGeometry(68, 0.14, 3.0), concreteMat);
  oppWalk.position.set(0, 0.05, 22.8);
  root.add(oppWalk);

  // 縁石ブロック
  batch.addBox('ext_conc', 0, 0.08, 7.31, 15.2, 0.12, 0.14);
  batch.addBox('ext_conc', 0, 0.11, 21.3, 68, 0.18, 0.18);

  // ---- 道路白線・駐車枠・横断歩道（バッチ化で1ドローコール） ----
  const lineMatKey = 'road_paint';
  batch.registerMaterial(lineMatKey, new THREE.MeshBasicMaterial({ color: '#dde2e8' }));
  // 駐車枠線 6台分（中央通路を確保）
  for (const lx of [-6.8, -4.4, -2.0, 2.0, 4.4, 6.8]) {
    batch.addBox(lineMatKey, lx, -0.008, 9.8, 0.12, 0.01, 4.7);
  }
  batch.addBox(lineMatKey, -4.4, -0.008, 12.15, 4.9, 0.01, 0.12);
  batch.addBox(lineMatKey, 4.4, -0.008, 12.15, 4.9, 0.01, 0.12);
  // 道路中央破線（z = 16.9・横断歩道 |x| < 3.6 を避けて描画）
  for (let rx = -24; rx <= 24; rx += 4.2) {
    if (Math.abs(rx) < 3.6) continue;
    batch.addBox(lineMatKey, rx, -0.008, 16.9, 2.2, 0.01, 0.14);
  }
  // 道路路側帯
  batch.addBox(lineMatKey, 0, -0.008, 13.7, 56, 0.01, 0.14);
  batch.addBox(lineMatKey, 0, -0.008, 20.4, 56, 0.01, 0.14);
  // 横断歩道（正面から真っすぐ見える）
  for (let zx = -1.6; zx <= 1.61; zx += 0.64) {
    batch.addBox(lineMatKey, zx, -0.007, 17.0, 0.36, 0.01, 5.4);
  }

  // 車止め（InstancedMesh 1ドローコール）
  const stopPositions = [
    [-5.6, 8.25], [-3.2, 8.25], [3.2, 8.25], [5.6, 8.25],
  ];
  const stopMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.11, 0.18), concreteMat, stopPositions.length * 2);
  const dm = new THREE.Object3D();
  stopPositions.forEach(([sx, sz], i) => {
    for (let k = 0; k < 2; k++) {
      dm.position.set(sx + (k === 0 ? -0.52 : 0.52), 0.04, sz);
      dm.rotation.set(0, 0, 0);
      dm.scale.set(1, 1, 1);
      dm.updateMatrix();
      stopMesh.setMatrixAt(i * 2 + k, dm.matrix);
    }
  });
  stopMesh.instanceMatrix.needsUpdate = true;
  root.add(stopMesh);

  // ---- 店舗外壁クラッディング＆庇キャノピー＆3色看板（正面専用面で引き伸ばしゼロ！） ----
  // 屋根スラブ＋パラペット
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.25, 10.6), msConcreteMat);
  roof.position.set(0, 3.44, 0.0);
  root.add(roof);
  batch.addBox('ext_steel', 0, 3.68, -5.22, 12.6, 0.32, 0.18);
  batch.addBox('ext_steel', -6.22, 3.68, 0, 0.18, 0.32, 10.6);
  batch.addBox('ext_steel', 6.22, 3.68, 0, 0.18, 0.32, 10.6);

  // 左右外壁タイル張り（Poly Haven rectangular_facade_tiles_02）
  const leftExt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 10.2), facadeTileMat);
  leftExt.position.set(-6.06, 1.7, 0.0);
  root.add(leftExt);
  const rightExt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 10.2), facadeTileMat);
  rightExt.position.set(6.06, 1.7, 0.0);
  root.add(rightExt);
  // 正面左右のタイル袖壁ピラー
  batch.addBox('ext_tile', -5.92, 1.65, 5.04, 0.44, 3.3, 0.24);
  batch.addBox('ext_tile', 5.92, 1.65, 5.04, 0.44, 3.3, 0.24);

  // 庇キャノピー本体（MatSynth ms_aluminium・下面スッキリ無地）
  const canopyBox = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.06, 1.48), alumMat);
  canopyBox.position.set(0, 3.68, 5.72);
  root.add(canopyBox);
  // 看板本体（正面+Z面だけ glowing 一撃マート 24H テクスチャ！）
  const signFrontMat = new THREE.MeshStandardMaterial({
    map: atlases.fasciaSignTex,
    emissiveMap: atlases.fasciaSignTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.62,
    roughness: 0.32,
    metalness: 0.05,
  });
  const signFront = new THREE.Mesh(new THREE.PlaneGeometry(12.35, 1.00), signFrontMat);
  signFront.position.set(0, 3.68, 6.475);
  root.add(signFront);

  // 軒下ダウンライト5灯
  const soffitLightMat = new THREE.MeshBasicMaterial({ color: '#fff8e1' });
  batch.registerMaterial('soffit_glow', soffitLightMat);
  for (const dx of [-4.6, -2.3, 0.0, 2.3, 4.6]) {
    batch.addBox('soffit_glow', dx, 3.14, 5.82, 0.38, 0.03, 0.18);
  }

  // 屋外室外機2基（屋根・脇）
  for (const ax of [-3.8, -2.3]) {
    batch.addBox('ext_steel', ax, 3.92, -3.5, 0.95, 0.72, 0.42);
  }

  // ---- 軒先プロップ（自販機・3分別ゴミ箱・傘立て・のぼり旗） ----
  const vendBody = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.84, 0.68), steelDarkMat);
  vendBody.position.set(5.15, 1.0, 5.52);
  root.add(vendBody);
  const vendFront = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 1.78),
    new THREE.MeshStandardMaterial({
      map: atlases.vendingTex,
      emissiveMap: atlases.vendingTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.48,
      roughness: 0.25,
    })
  );
  vendFront.position.set(5.15, 1.0, 5.87);
  root.add(vendFront);

  const binBody = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.94, 0.56), steelDarkMat);
  binBody.position.set(-4.65, 0.55, 5.52);
  root.add(binBody);
  const binFront = new THREE.Mesh(
    new THREE.PlaneGeometry(1.22, 0.88),
    new THREE.MeshStandardMaterial({ map: atlases.trashBinTex, roughness: 0.5 })
  );
  binFront.position.set(-4.65, 0.55, 5.81);
  root.add(binFront);

  // 傘立て
  batch.addBox('ext_alum', -1.85, 0.34, 5.38, 0.48, 0.52, 0.26);

  // 軒先プロップ接地シャドウ
  for (const [sx, sz, sw, sd] of [
    [5.15, 5.55, 1.4, 1.0],
    [-4.65, 5.55, 1.6, 0.9],
  ]) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), shadowMat);
    sh.rotation.x = -Math.PI * 0.5;
    sh.position.set(sx, 0.086, sz);
    root.add(sh);
  }

  // のぼり旗 3本（風揺れアニメーション付き）
  const noboriMat = new THREE.MeshStandardMaterial({
    map: atlases.noboriTex,
    side: THREE.DoubleSide,
    roughness: 0.72,
    emissive: '#7f1d1d',
    emissiveIntensity: 0.14,
  });
  const poleWhiteMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4, metalness: 0.4 });
  for (const [idx, nx] of [-6.4, -2.15, 6.4].entries()) {
    const g = new THREE.Group();
    g.position.set(nx, 0.08, 6.95);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.34), msConcreteMat);
    base.position.y = 0.08;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.35, 6), poleWhiteMat);
    pole.position.y = 1.25;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.56, 6), poleWhiteMat);
    arm.rotation.z = Math.PI * 0.5;
    arm.position.set(0.28, 2.38, 0);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 1.48), noboriMat);
    cloth.position.set(0.30, 1.62, 0);
    g.add(base, pole, arm, cloth);
    root.add(g);
    state.noboriFlags.push({ cloth, phase: idx * 1.9 });
  }

  // ---- ロードサイド大型ポール看板 ----
  const pylonPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.6, 10), steelDarkMat);
  pylonPole.position.set(-7.6, 3.3, 12.6);
  root.add(pylonPole);
  const pylonBoxMat = new THREE.MeshStandardMaterial({
    map: atlases.pylonSignTex,
    emissiveMap: atlases.pylonSignTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.58,
    roughness: 0.28,
  });
  const pylonFaceMats = [steelDarkMat, steelDarkMat, steelDarkMat, steelDarkMat, pylonBoxMat, pylonBoxMat];
  const pylonSign = new THREE.Mesh(new THREE.BoxGeometry(1.55, 3.1, 0.36), pylonFaceMats);
  pylonSign.position.set(-7.6, 5.4, 12.6);
  root.add(pylonSign);

  // ---- 電柱・街灯・電線（カテナリー垂れ下がり） ----
  const haloTex = makeLampHaloTex(THREE, registry);
  const lampHaloMat = new THREE.SpriteMaterial({
    map: haloTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.72,
  });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: '#ffefc2' });
  batch.registerMaterial('street_lamp_bulb', lampBulbMat);

  const poleCoords = [
    [-12.2, 13.1],
    [-4.2, 13.1],
    [5.8, 13.1],
    [13.6, 13.1],
    [-8.5, 21.6],
    [8.5, 21.6],
  ];
  for (const [px, pz] of poleCoords) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 7.6, 8), msConcreteMat);
    pole.position.set(px, 3.78, pz);
    root.add(pole);
    // 腕金
    batch.addBox('ext_steel', px, 6.85, pz, 1.55, 0.08, 0.08);
    // トランス（一部電柱のみ）
    if (Math.abs(px) < 9) {
      batch.addBox('ext_steel', px + 0.22, 5.9, pz, 0.32, 0.56, 0.32);
    }
    // 街灯アーム＋暖かい電球＋ハロー
    const towardRoad = pz < 16 ? 1 : -1;
    batch.addBox('ext_steel', px, 5.65, pz + towardRoad * 0.52, 0.07, 0.07, 1.05);
    batch.addBox('street_lamp_bulb', px, 5.56, pz + towardRoad * 0.96, 0.32, 0.09, 0.22);
    const halo = new THREE.Sprite(lampHaloMat);
    halo.position.set(px, 5.52, pz + towardRoad * 0.96);
    halo.scale.set(1.5, 1.5, 1);
    root.add(halo);
  }

  // 電線（放物線垂れ下がり）
  const wireMat = new THREE.LineBasicMaterial({ color: '#1e2430', transparent: true, opacity: 0.78 });
  const addWire = (x1, y1, z1, x2, y2, z2, sag = 0.55) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = x1 + (x2 - x1) * t;
      const z = z1 + (z2 - z1) * t;
      const y = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * sag;
      pts.push(new THREE.Vector3(x, y, z));
    }
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  };
  for (let i = 0; i < 3; i++) {
    const [x1, z1] = poleCoords[i];
    const [x2, z2] = poleCoords[i + 1];
    addWire(x1 - 0.55, 6.86, z1, x2 - 0.55, 6.86, z2, 0.48);
    addWire(x1 + 0.55, 6.86, z1, x2 + 0.55, 6.86, z2, 0.52);
  }
  addWire(-8.5, 6.86, 21.6, 8.5, 6.86, 21.6, 0.65);

  // 駐車場を柔らかく照らす街灯ポイントライト（1灯のみ）
  const streetLight = new THREE.PointLight('#ffd294', 10.5, 22, 1.55);
  streetLight.position.set(-4.2, 5.4, 12.2);
  root.add(streetLight);

  // ---- 軽量な偽ボリューメトリック光柱（InstancedMesh 1ドローコール：街灯6＋軒下5） ----
  const beamMat = new THREE.MeshBasicMaterial({
    map: atlases.volumetricBeamTex,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamConeGeo = new THREE.CylinderGeometry(0.18, 1.85, 1.0, 12, 1, true);
  const beamCount = poleCoords.length + 5;
  const beamMesh = new THREE.InstancedMesh(beamConeGeo, beamMat, beamCount);
  const bColor = new THREE.Color();
  const bd = new THREE.Object3D();
  let bIdx = 0;
  for (const [px, pz] of poleCoords) {
    const towardRoad = pz < 16 ? 1 : -1;
    bd.position.set(px, 2.82, pz + towardRoad * 0.96);
    bd.rotation.set(0, 0, 0);
    bd.scale.set(1.0, 5.45, 1.0);
    bd.updateMatrix();
    beamMesh.setMatrixAt(bIdx, bd.matrix);
    bColor.set('#ffcf86');
    beamMesh.setColorAt(bIdx, bColor);
    bIdx++;
  }
  for (const dx of [-4.6, -2.3, 0.0, 2.3, 4.6]) {
    bd.position.set(dx, 1.60, 5.82);
    bd.rotation.set(0, 0, 0);
    bd.scale.set(0.56, 3.05, 0.56);
    bd.updateMatrix();
    beamMesh.setMatrixAt(bIdx, bd.matrix);
    bColor.set('#fff3d6');
    beamMesh.setColorAt(bIdx, bColor);
    bIdx++;
  }
  beamMesh.instanceMatrix.needsUpdate = true;
  if (beamMesh.instanceColor) beamMesh.instanceColor.needsUpdate = true;
  root.add(beamMesh);

  // ---- 路面の光だまり（InstancedMesh 1ドローコール：街灯6＋店舗入口1） ----
  const poolMat = new THREE.MeshBasicMaterial({
    map: atlases.lightPoolTex,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, poleCoords.length + 1);
  let pIdx = 0;
  for (const [px, pz] of poleCoords) {
    const towardRoad = pz < 16 ? 1 : -1;
    bd.position.set(px, 0.004, pz + towardRoad * 0.96);
    bd.rotation.set(-Math.PI * 0.5, 0, 0);
    bd.scale.set(5.2, 5.2, 1);
    bd.updateMatrix();
    poolMesh.setMatrixAt(pIdx, bd.matrix);
    bColor.set('#ffcf86');
    poolMesh.setColorAt(pIdx, bColor);
    pIdx++;
  }
  // 自動ドア前の暖かい漏れ光
  bd.position.set(0, 0.089, 6.2);
  bd.rotation.set(-Math.PI * 0.5, 0, 0);
  bd.scale.set(5.6, 3.0, 1);
  bd.updateMatrix();
  poolMesh.setMatrixAt(pIdx, bd.matrix);
  bColor.set('#fff5de');
  poolMesh.setColorAt(pIdx, bColor);
  poolMesh.instanceMatrix.needsUpdate = true;
  if (poolMesh.instanceColor) poolMesh.instanceColor.needsUpdate = true;
  root.add(poolMesh);

  // ---- 向かい側のガードレール・信号機 ----
  for (let gx = -18; gx <= 18; gx += 4.5) {
    if (Math.abs(gx) < 2.2) continue;
    batch.addBox('ext_alum', gx, 0.62, 21.1, 3.8, 0.24, 0.06);
    batch.addBox('ext_alum', gx - 1.5, 0.36, 21.1, 0.08, 0.72, 0.08);
    batch.addBox('ext_alum', gx + 1.5, 0.36, 21.1, 0.08, 0.72, 0.08);
  }
  // 信号機（右奥交差点）
  batch.addBox('ext_steel', 9.2, 2.7, 20.9, 0.16, 5.4, 0.16);
  batch.addBox('ext_steel', 8.0, 4.9, 20.9, 2.4, 0.12, 0.12);
  batch.addBox('ext_steel', 7.2, 4.65, 20.78, 0.96, 0.34, 0.22);
  const sigGreen = new THREE.Mesh(new THREE.CircleGeometry(0.09, 10), new THREE.MeshBasicMaterial({ color: '#34d399' }));
  sigGreen.position.set(6.92, 4.65, 20.66);
  sigGreen.rotation.y = Math.PI;
  root.add(sigGreen);

  // 歩行者用信号機（横断歩道の両端）
  for (const [psx, psz, rotY] of [[2.25, 20.9, Math.PI], [-2.25, 13.4, 0]]) {
    batch.addBox('ext_steel', psx, 1.85, psz, 0.10, 3.7, 0.10);
    batch.addBox('ext_steel', psx, 3.05, psz, 0.28, 0.56, 0.22);
    const walkLamp = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.20),
      new THREE.MeshBasicMaterial({ color: '#34d399' })
    );
    walkLamp.position.set(psx, 2.94, psz + (rotY === 0 ? 0.115 : -0.115));
    walkLamp.rotation.y = rotY;
    root.add(walkLamp);
  }

  // ---- 向かい側の都会バス停シェルター・2台目の自販機・ベンチ ----
  const busGlassMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.28,
    roughness: 0.12,
    metalness: 0.3,
    depthWrite: false,
  });
  batch.addBox('ext_steel', -7.5, 2.52, 22.35, 3.2, 0.12, 1.3);
  batch.addBox('ext_alum', -9.02, 1.28, 22.85, 0.08, 2.5, 0.08);
  batch.addBox('ext_alum', -5.98, 1.28, 22.85, 0.08, 2.5, 0.08);
  batch.addBox('ext_alum', -7.5, 0.52, 22.35, 1.85, 0.08, 0.42); // ベンチ座面
  batch.addBox('ext_steel', -8.25, 0.26, 22.35, 0.08, 0.52, 0.36);
  batch.addBox('ext_steel', -6.75, 0.26, 22.35, 0.08, 0.52, 0.36);
  const busGlassBack = new THREE.Mesh(new THREE.BoxGeometry(2.96, 2.25, 0.05), busGlassMat);
  busGlassBack.position.set(-7.5, 1.34, 22.85);
  root.add(busGlassBack);
  const busMap = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 1.42),
    new THREE.MeshStandardMaterial({
      map: atlases.busStopTex,
      emissiveMap: atlases.busStopTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.55,
      roughness: 0.28,
    })
  );
  busMap.position.set(-9.02, 1.35, 22.26);
  busMap.rotation.y = Math.PI;
  root.add(busMap);

  // 向かい歩道の明るい自販機
  const vend2Body = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.84, 0.68), steelDarkMat);
  vend2Body.position.set(11.2, 1.0, 23.6);
  root.add(vend2Body);
  const vend2Front = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 1.78),
    new THREE.MeshStandardMaterial({
      map: atlases.vendingTex,
      emissiveMap: atlases.vendingTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.55,
      roughness: 0.25,
    })
  );
  vend2Front.position.set(11.2, 1.0, 23.25);
  vend2Front.rotation.y = Math.PI;
  root.add(vend2Front);

  // 都会の横断歩道・店舗フロントを照らす暖色ライト
  const avenueLight = new THREE.PointLight('#ffc88a', 9.0, 26, 1.5);
  avenueLight.position.set(0.5, 5.2, 19.5);
  root.add(avenueLight);

  // ---- 周囲の都会雑居ビル・1F路面店・ネオン看板・遠景高層タワー群 ----
  const bldgWinMat = new THREE.MeshStandardMaterial({
    map: atlases.buildingWindowsTex,
    emissiveMap: atlases.buildingWindowsTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.48,
    roughness: 0.72,
  });
  const storefrontMat = new THREE.MeshStandardMaterial({
    map: atlases.storefrontTex,
    emissiveMap: atlases.storefrontTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  batch.registerMaterial('ext_ms_conc', msConcreteMat);
  batch.registerMaterial('ext_bldg_win', bldgWinMat);
  const awningRedMat = new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.75 });
  const awningTealMat = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.75 });
  batch.registerMaterial('ext_awning_r', awningRedMat);
  batch.registerMaterial('ext_awning_t', awningTealMat);

  const bldgs = [
    { x: -21.0, z: 27.5, w: 9.5, h: 16.5, d: 7.2, shop: true },
    { x: -10.2, z: 28.2, w: 10.0, h: 14.2, d: 7.5, shop: true },
    { x: 5.6,   z: 28.2, w: 9.2, h: 18.0, d: 7.0, shop: true },
    { x: 16.5,  z: 27.6, w: 10.6, h: 13.5, d: 7.4, shop: true },
    { x: 26.5,  z: 27.2, w: 8.5, h: 15.8, d: 7.2, shop: true },
    { x: -16.8, z: 10.2, w: 7.4, h: 11.4, d: 11.0, shop: false },
    { x: -16.8, z: -2.0, w: 7.8, h: 10.6, d: 9.2, shop: false },
    { x: 16.8,  z: 9.5,  w: 7.2, h: 12.2, d: 10.8, shop: false },
    { x: 16.8,  z: -2.5, w: 7.8, h: 11.8, d: 9.6, shop: false },
    { x: 0.0,   z: -16.5, w: 28.0, h: 15.0, d: 8.5, shop: false },
  ];
  for (const b of bldgs) {
    batch.addBox('ext_ms_conc', b.x, b.h * 0.5 - 0.02, b.z, b.w, b.h, b.d);
    batch.addBox('ext_bldg_win', b.x, b.h * 0.5 - 0.02, b.z - b.d * 0.5 - 0.03, b.w * 0.96, b.h * 0.94, 0.04);
    batch.addBox('ext_bldg_win', b.x, b.h * 0.5 - 0.02, b.z + b.d * 0.5 + 0.03, b.w * 0.96, b.h * 0.94, 0.04);
    batch.addBox('ext_steel', b.x, b.h + 0.16, b.z, b.w + 0.25, 0.34, b.d + 0.25);
    if (b.shop) {
      // 1F 路面店の暖かいショーウィンドウ＆日よけオーニング
      const sf = new THREE.Mesh(new THREE.PlaneGeometry(b.w * 0.88, 3.0), storefrontMat);
      sf.position.set(b.x, 1.62, b.z - b.d * 0.5 - 0.08);
      sf.rotation.y = Math.PI;
      root.add(sf);
      batch.addBox(b.x < 0 ? 'ext_awning_r' : 'ext_awning_t', b.x, 3.25, b.z - b.d * 0.5 - 0.65, b.w * 0.92, 0.18, 1.35, 0.18, 0, 0);
    }
  }

  // 日本語縦型ネオン・LED袖看板（6基：ビル壁面へしっかりボルト固定！）
  const neonPlacements = [
    { x: -16.2, y: 6.4, z: 23.65, texIdx: 0, rotY: 0 }, // 左端ビル壁(-21±4.75)
    { x: -6.2,  y: 7.2, z: 24.15, texIdx: 1, rotY: 0 }, // 左ビル壁(-10.2±5.0)
    { x: 1.9,   y: 6.6, z: 24.42, texIdx: 2, rotY: 0 }, // 右中ビル壁(5.6±4.6)
    { x: 12.1,  y: 7.0, z: 23.62, texIdx: 3, rotY: 0 }, // 右ビル壁(16.5±5.3)
    { x: -12.6, y: 5.8, z: 9.8,   texIdx: 4, rotY: Math.PI * 0.5 },
    { x: 12.6,  y: 5.8, z: 8.6,   texIdx: 5, rotY: -Math.PI * 0.5 },
  ];
  for (const ns of neonPlacements) {
    const tex = atlases.urbanSigns[ns.texIdx % atlases.urbanSigns.length];
    const signMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: '#ffffff',
      emissiveIntensity: 0.78,
      roughness: 0.25,
    });
    const signBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 3.45, 0.24),
      [steelDarkMat, steelDarkMat, steelDarkMat, steelDarkMat, signMat, signMat]
    );
    signBox.position.set(ns.x, ns.y, ns.z);
    signBox.rotation.y = ns.rotY;
    root.add(signBox);
    if (ns.rotY === 0) {
      batch.addBox('ext_steel', ns.x, ns.y + 1.0, ns.z + 0.55, 0.14, 0.14, 1.15);
      batch.addBox('ext_steel', ns.x, ns.y - 1.0, ns.z + 0.55, 0.14, 0.14, 1.15);
    } else {
      const sideSign = ns.x < 0 ? -1 : 1;
      batch.addBox('ext_steel', ns.x + sideSign * 0.55, ns.y + 1.0, ns.z, 1.15, 0.14, 0.14);
      batch.addBox('ext_steel', ns.x + sideSign * 0.55, ns.y - 1.0, ns.z, 1.15, 0.14, 0.14);
    }
  }

  // 遠景高層都市スカイライン（縦リピート窓テクスチャで自然な階高比率・2ドローコールのみ！）
  const skyWinTex = atlases.buildingWindowsTex.clone();
  skyWinTex.needsUpdate = true;
  skyWinTex.wrapS = THREE.RepeatWrapping;
  skyWinTex.wrapT = THREE.RepeatWrapping;
  skyWinTex.repeat.set(2, 4);
  registry.push(skyWinTex);
  const skyWinMat = new THREE.MeshStandardMaterial({
    map: skyWinTex,
    emissiveMap: skyWinTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.40,
    roughness: 0.72,
  });
  batch.registerMaterial('ext_sky_win', skyWinMat);
  const skylineTowers = [
    [-42, 50, 12, 34, 10], [-28, 46, 11, 44, 11], [-16, 54, 14, 38, 12],
    [-4,  48, 10, 49, 10], [8,   52, 13, 36, 11], [20,  47, 12, 46, 12],
    [34,  51, 14, 32, 11], [46,  48, 11, 28, 10], [-24, 58, 10, 26, 9],
    [14,  59, 11, 29, 10],
  ];
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const beaconGeo = new THREE.SphereGeometry(0.32, 6, 6);
  skylineTowers.forEach(([tx, tz, tw, th, td], idx) => {
    batch.addBox('ext_ms_conc', tx, th * 0.5, tz, tw, th, td);
    batch.addBox('ext_sky_win', tx, th * 0.5, tz - td * 0.5 - 0.05, tw * 0.94, th * 0.92, 0.06);
    if (th >= 38) {
      batch.addBox('ext_steel', tx, th + 2.2, tz, 0.25, 4.4, 0.25);
      const beacon = new THREE.Mesh(beaconGeo, beaconMat.clone());
      beacon.position.set(tx, th + 4.5, tz);
      root.add(beacon);
      state.aviationLights.push({ mesh: beacon, phase: idx * 1.4 });
    }
  });

  // ---- 夕景の街路樹・生け垣（InstancedMesh / バッチで軽量化） ----
  const foliageMat = new THREE.MeshStandardMaterial({ color: '#1f3b2c', roughness: 0.88 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3b2e', roughness: 0.9 });
  batch.registerMaterial('ext_foliage', foliageMat);
  batch.registerMaterial('ext_trunk', trunkMat);
  const treeSpots = [
    [-10.2, 6.2], [-10.2, 11.5], [10.2, 6.2], [10.2, 11.5],
    [-14.5, 22.8], [-5.2, 22.8], [4.5, 22.8], [14.2, 22.8],
  ];
  for (const [tx, tz] of treeSpots) {
    batch.addBox('ext_trunk', tx, 1.15, tz, 0.22, 2.3, 0.22);
    batch.addBox('ext_foliage', tx, 2.85, tz, 1.65, 1.45, 1.65);
    batch.addBox('ext_foliage', tx, 3.65, tz, 1.15, 0.95, 1.15);
  }
  // 駐車場端の低い生け垣
  for (const [hx, hz, hw, hd] of [
    [-9.2, 8.8, 1.1, 4.6],
    [9.2, 8.8, 1.1, 4.6],
  ]) {
    batch.addBox('ext_foliage', hx, 0.42, hz, hw, 0.85, hd);
  }

  // ---- 非同期 Poly Haven GLTF 屋外プロップ ----
  const phModUrl = (slug, file) => new URL(`../assets/models/polyhaven/${slug}/${file}`, import.meta.url).href;
  loadPlacedGLTF(THREE, gltfLoader, phModUrl('utility_box_01', 'utility_box_01_1k.gltf'),
    { x: -6.28, groundY: 0.08, z: 3.15, rotY: -Math.PI * 0.5, scale: 1.05 }, root, state);
  loadPlacedGLTF(THREE, gltfLoader, phModUrl('security_light', 'security_light_1k.gltf'),
    { x: -5.25, y: 2.95, z: 5.10, rotY: 0, scale: 0.95 }, root, state);
  loadPlacedGLTF(THREE, gltfLoader, phModUrl('security_light', 'security_light_1k.gltf'),
    { x: 5.25, y: 2.95, z: 5.10, rotY: 0, scale: 0.95 }, root, state);
  loadPlacedGLTF(THREE, gltfLoader, phModUrl('trashbag', 'trashbag_1k.gltf'),
    { x: -5.65, groundY: 0.08, z: 5.58, rotY: 0.45, scale: 0.92 }, root, state);

  // ---- 非同期 CC0 駐車セダン 2台（sedan_cc0.glb） ----
  const carUrl = new URL('../assets/models/sedan_cc0.glb', import.meta.url).href;
  const carSpecs = [
    { x: -3.2, z: 10.05, rotY: Math.PI, color: '#dde3ea' },
    { x: 5.6,  z: 10.15, rotY: Math.PI - 0.05, color: '#3b4d66' },
  ];
  gltfLoader.load(
    carUrl,
    (gltf) => {
      if (state.disposed) return;
      carSpecs.forEach((spec, idx) => {
        const car = gltf.scene.clone(true);
        let headMat = null;
        car.rotation.y = spec.rotY;
        car.traverse((child) => {
          if (!child.isMesh || !child.material) return;
          const m = child.material.clone();
          if (m.name === 'Blue') {
            m.color.set(spec.color);
            m.roughness = 0.18;
            m.metalness = 0.64;
            m.envMapIntensity = 1.45;
          } else if (m.name === 'Windows') {
            m.color.set('#142233');
            m.roughness = 0.06;
            m.metalness = 0.90;
            m.envMapIntensity = 1.55;
          } else if (m.name === 'TailLights') {
            m.emissive.set('#ef4444');
            m.emissiveIntensity = 0.42;
          } else if (m.name === 'Headlights') {
            m.emissive.set('#fef3c7');
            m.emissiveIntensity = 0.22;
            headMat = m;
          }
          child.material = m;
        });
        car.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(car);
        const baseY = -0.02 - box.min.y;
        car.position.set(spec.x, baseY, spec.z);
        root.add(car);
        state.loadedRoots.push(car);

        const cShad = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 4.9), shadowMat);
        cShad.rotation.x = -Math.PI * 0.5;
        cShad.position.set(spec.x, -0.012, spec.z);
        root.add(cShad);

        if (idx === 0) {
          state.commuteCar = {
            car,
            shadow: cShad,
            headMat,
            baseX: spec.x,
            baseY,
            baseZ: spec.z,
            baseRotY: spec.rotY,
          };
        }
      });
    },
    undefined,
    () => {}
  );

  // マテリアル登録（外装用）
  batch.registerMaterial('ext_conc', concreteMat);
  batch.registerMaterial('ext_steel', steelDarkMat);
  batch.registerMaterial('ext_alum', alumMat);
  batch.registerMaterial('ext_tile', facadeTileMat);

  return {
    setCommuteCarProgress(p) {
      const cc = state.commuteCar;
      if (!cc) return null;
      if (p === null || p === undefined) {
        cc.car.position.set(cc.baseX, cc.baseY, cc.baseZ);
        cc.car.rotation.y = cc.baseRotY;
        cc.shadow.position.set(cc.baseX, -0.012, cc.baseZ);
        cc.shadow.rotation.z = 0;
        if (cc.headMat) cc.headMat.emissiveIntensity = 0.22;
        return { x: cc.baseX, y: cc.baseY, z: cc.baseZ, rotY: cc.baseRotY };
      }
      const k = Math.max(0, Math.min(1, p));
      let x = cc.baseX;
      let z = cc.baseZ;
      let rotY = cc.baseRotY;
      if (k < 0.28) {
        // 停車中でヘッドライト点灯・暖機
        if (cc.headMat) cc.headMat.emissiveIntensity = k < 0.08 ? 0.22 : 1.6;
      } else if (k < 0.58) {
        // 駐車場からバックで道路(z=16.9)へ出て右折体勢
        const t = (k - 0.28) / 0.30;
        const e = t * t * (3 - 2 * t);
        x = cc.baseX + e * 3.8;
        z = cc.baseZ + e * 6.85;
        rotY = Math.PI - e * Math.PI * 0.5;
        if (cc.headMat) cc.headMat.emissiveIntensity = 1.65;
      } else {
        // 夜の都会道路(+X方向)へ加速して帰宅！
        const t = (k - 0.58) / 0.42;
        const e = t * (0.45 + 0.55 * t);
        x = cc.baseX + 3.8 + e * 28.0;
        z = 16.9;
        rotY = Math.PI * 0.5;
        if (cc.headMat) cc.headMat.emissiveIntensity = 1.65;
      }
      cc.car.position.set(x, cc.baseY, z);
      cc.car.rotation.y = rotY;
      cc.shadow.position.set(x, -0.012, z);
      cc.shadow.rotation.z = rotY - cc.baseRotY;
      return { x, y: cc.baseY, z, rotY };
    },
    setNight(night01) {
      sky.uniforms.uNight.value = night01;
      signFrontMat.emissiveIntensity = night01 > 0.5 ? 0.85 : 0.62;
      pylonBoxMat.emissiveIntensity = night01 > 0.5 ? 0.82 : 0.58;
      bldgWinMat.emissiveIntensity = night01 > 0.5 ? 0.66 : 0.48;
      storefrontMat.emissiveIntensity = night01 > 0.5 ? 0.72 : 0.55;
      streetLight.intensity = night01 > 0.5 ? 14.0 : 10.5;
      avenueLight.intensity = night01 > 0.5 ? 13.0 : 9.0;
      beamMat.opacity = night01 > 0.5 ? 0.22 : 0.14;
      poolMat.opacity = night01 > 0.5 ? 0.34 : 0.24;
    },
    update(dt, elapsed) {
      sky.uniforms.uTime.value = elapsed || 0;
      for (const f of state.noboriFlags) {
        f.cloth.rotation.y = Math.sin((elapsed || 0) * 2.2 + f.phase) * 0.14;
      }
      for (const al of state.aviationLights) {
        const blink = Math.sin((elapsed || 0) * 3.1 + al.phase) > 0.2;
        al.mesh.visible = blink;
      }
    },
    dispose() {
      state.disposed = true;
      sky.mat.dispose();
    },
  };
}
