// muscle-detective/js/scene/office_sunset.mjs
// タンクの私立探偵事務所「黄金の夕陽差し込みセット」（safehouse_sunset.mjs 実証手法ベース）。
//
// 設計:
// - 位置・室内判定・フェードは Three.js 非依存の純データ／純関数（Node でテスト可能）。
// - 商店街の店壁 z = -6.0 のすぐ奥（中心 x = 2.2, z = -9.5）に配置し、
//   南面（z = -6.0）の入口からパンプアップ・シティのファイトサークルへシームレスに出入り可能。
// - iPhone Safari 厳守: 室内専用のリアルタイム影マップは一切作らず（shadowMap トグルゼロ）、
//   床の木目フローリング＋西窓4連の黄金ライトパッチ＋群青の隅影を CanvasTexture に焼き込む。
// - ドローコール予算 <= 12。

export const OFFICE_CFG = Object.freeze({
  id: 'tank_detective_office',
  name: 'タンク私立探偵事務所',
  x: 2.2,
  z: -9.5,
  width: 8.4,
  depth: 7.0,
  height: 3.4,
  wallThickness: 0.22,
  doorSide: 'south', // 南 = +Z（z = -6.0 の商店街歩道へ直結）
  doorWidth: 2.2,
  doorHeight: 2.35,
  doorOffset: 0.0,
  windowBays: 3, // 西壁（-X）の3連大窓から夕陽が差し込む
  windowSill: 0.90,
  windowHead: 2.75,
  blendInSeconds: 0.65,
  blendOutSeconds: 0.30,
  dustCount: 140,
  drawCallBudget: 12,
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);
const smoothstep01 = (t) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

export function createOfficeActorLight() {
  return {
    blend: { value: 0 },
    rimColor: { value: [1.0, 0.80, 0.50] },
    indigoColor: { value: [0.14, 0.16, 0.40] },
    windowDir: { value: [-1.0, 0.28, 0.0] },
    rimStrength: { value: 0.90 },
  };
}

export const OFFICE_ACTOR_LIGHT = createOfficeActorLight();

/**
 * 座標 (x, z) が探偵事務所の室内にあるかを判定する純関数。
 */
export function isInsideOffice(x, z, margin = 0.15) {
  const hw = OFFICE_CFG.width * 0.5 - margin;
  const hd = OFFICE_CFG.depth * 0.5 - margin;
  return (
    Math.abs(x - OFFICE_CFG.x) <= hw &&
    Math.abs(z - OFFICE_CFG.z) <= hd
  );
}

/**
 * 事務所の出入口（南側ドア）の中心座標を返す。
 */
export function getOfficeDoorPos() {
  return {
    x: OFFICE_CFG.x + OFFICE_CFG.doorOffset,
    y: 0.16,
    z: OFFICE_CFG.z + OFFICE_CFG.depth * 0.5,
  };
}

/**
 * 焼き込みライトマップ付きフローリング床テクスチャ（512×512）を生成する。
 * 西窓からの黄金光パッチ＋方立の影＋隅の深い群青影を事前ベイク。
 */
function createBakedOfficeFloorTexture(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // ベース木目フローリング
  ctx.fillStyle = '#5c4332';
  ctx.fillRect(0, 0, 512, 512);
  const plankH = 24;
  for (let y = 0; y < 512; y += plankH) {
    const shade = ((y / plankH) % 3) * 8 - 8;
    ctx.fillStyle = `rgb(${94 + shade}, ${69 + shade}, ${50 + shade})`;
    ctx.fillRect(0, y, 512, plankH - 1);
    ctx.fillStyle = 'rgba(25, 18, 28, 0.35)';
    ctx.fillRect(0, y + plankH - 1, 512, 1);
    const offset = ((y / plankH) * 97) % 160;
    for (let x = offset; x < 512; x += 160) {
      ctx.fillRect(x, y, 1, plankH);
    }
  }

  // 隅の深い群青アンビエントオクルージョン
  const vig = ctx.createRadialGradient(210, 260, 60, 256, 256, 360);
  vig.addColorStop(0, 'rgba(30, 34, 78, 0.0)');
  vig.addColorStop(0.65, 'rgba(28, 32, 82, 0.36)');
  vig.addColorStop(1, 'rgba(20, 22, 62, 0.72)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 512, 512);

  // 西窓（左側 u = 0）から斜めに差し込む3連黄金ライトパッチ
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < OFFICE_CFG.windowBays; i++) {
    const wy = 92 + i * 126;
    const grad = ctx.createLinearGradient(12, wy, 360, wy + 78);
    grad.addColorStop(0, 'rgba(255, 206, 122, 0.88)');
    grad.addColorStop(0.55, 'rgba(255, 178, 92, 0.42)');
    grad.addColorStop(1, 'rgba(255, 152, 74, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(8, wy);
    ctx.lineTo(355, wy + 52);
    ctx.lineTo(340, wy + 132);
    ctx.lineTo(8, wy + 82);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // デスク接地影（事務所北西寄り）
  ctx.fillStyle = 'rgba(18, 20, 48, 0.42)';
  ctx.fillRect(210, 125, 130, 74);

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 探偵事務所（室内＋外装シェル＋夕陽演出）を生成して parent へ追加する。
 */
export function createDetectiveOffice(T, parent) {
  if (!T || !parent) return null;
  const group = new T.Group();
  group.name = 'Tank Detective Office';
  group.position.set(OFFICE_CFG.x, 0.16, OFFICE_CFG.z);

  const disposables = [];
  const w = OFFICE_CFG.width;
  const d = OFFICE_CFG.depth;
  const h = OFFICE_CFG.height;
  const t = OFFICE_CFG.wallThickness;

  // 1. 焼き込みフローリング床（1ドローコール）
  const floorTex = createBakedOfficeFloorTexture(T);
  const floorGeo = new T.PlaneGeometry(w, d);
  const floorMat = new T.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.82,
    metalness: 0.04,
  });
  const floorMesh = new T.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0.02;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  disposables.push(floorGeo, floorMat, floorTex);

  // 2. 室内壁シェル＆天井（1グループ、共有マテリアルで軽量化）
  const wallMat = new T.MeshStandardMaterial({
    color: 0xd8cdb8,
    roughness: 0.90,
    metalness: 0.02,
  });
  const trimMat = new T.MeshStandardMaterial({
    color: 0x4e3729,
    roughness: 0.78,
    metalness: 0.05,
  });
  disposables.push(wallMat, trimMat);

  const addBox = (bw, bh, bd, px, py, pz, mat, cast = true) => {
    const geo = new T.BoxGeometry(bw, bh, bd);
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(px, py, pz);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
    return mesh;
  };

  // 北壁・東壁・天井
  addBox(w, h, t, 0, h * 0.5, -d * 0.5, wallMat);
  addBox(t, h, d, w * 0.5, h * 0.5, 0, wallMat);
  addBox(w, 0.24, d, 0, h + 0.12, 0, trimMat);

  // 西壁（3連窓の上下と柱）
  addBox(t, OFFICE_CFG.windowSill, d, -w * 0.5, OFFICE_CFG.windowSill * 0.5, 0, wallMat);
  const topH = h - OFFICE_CFG.windowHead;
  addBox(t, topH, d, -w * 0.5, OFFICE_CFG.windowHead + topH * 0.5, 0, wallMat);
  for (let i = 0; i <= OFFICE_CFG.windowBays; i++) {
    const pz = -d * 0.5 + (d / OFFICE_CFG.windowBays) * i;
    addBox(t + 0.06, OFFICE_CFG.windowHead - OFFICE_CFG.windowSill, 0.24, -w * 0.5, (OFFICE_CFG.windowSill + OFFICE_CFG.windowHead) * 0.5, pz, trimMat);
  }

  // 南壁（中央に商店街へ抜けるドア開口）
  const sideW = (w - OFFICE_CFG.doorWidth) * 0.5;
  addBox(sideW, h, t, -w * 0.5 + sideW * 0.5, h * 0.5, d * 0.5, wallMat);
  addBox(sideW, h, t, w * 0.5 - sideW * 0.5, h * 0.5, d * 0.5, wallMat);
  const lintelH = h - OFFICE_CFG.doorHeight;
  addBox(OFFICE_CFG.doorWidth, lintelH, t, 0, OFFICE_CFG.doorHeight + lintelH * 0.5, d * 0.5, wallMat);

  // 3. 探偵事務所の家具（デスク・捜査ボード・ダンベルラック）
  const deskMat = new T.MeshStandardMaterial({ color: 0x6b4730, roughness: 0.72 });
  const boardMat = new T.MeshStandardMaterial({ color: 0xc29b68, roughness: 0.92 });
  const ironMat = new T.MeshStandardMaterial({ color: 0x2f3542, roughness: 0.45, metalness: 0.65 });
  disposables.push(deskMat, boardMat, ironMat);

  // 探偵デスク＆椅子
  addBox(2.1, 0.78, 1.05, 0.4, 0.39, -1.2, deskMat, false);
  addBox(0.62, 0.95, 0.62, 0.4, 0.48, -2.15, deskMat, false);
  // 事件捜査ボード（北壁）
  addBox(2.8, 1.4, 0.08, -0.8, 1.85, -d * 0.5 + 0.16, boardMat, false);
  // 筋肉探偵らしいダンベルラック＆ベンチ（東壁沿い）
  addBox(0.55, 0.85, 1.9, w * 0.5 - 0.55, 0.425, 0.4, ironMat, false);
  addBox(0.45, 0.46, 1.35, w * 0.5 - 1.55, 0.23, 0.4, ironMat, false);

  // 4. 室内夕陽演出グループ（西窓グロー・斜め光柱・漂う埃）
  const fxGroup = new T.Group();
  fxGroup.name = 'Office Sunset FX';
  group.add(fxGroup);

  // 西窓グロー面
  const winGlowGeo = new T.PlaneGeometry(d - 0.6, OFFICE_CFG.windowHead - OFFICE_CFG.windowSill);
  const winGlowMat = new T.MeshBasicMaterial({
    color: 0xffd28c,
    transparent: true,
    opacity: 0.45,
    side: T.DoubleSide,
    depthWrite: false,
  });
  const winGlow = new T.Mesh(winGlowGeo, winGlowMat);
  winGlow.rotation.y = Math.PI / 2;
  winGlow.position.set(-w * 0.5 + 0.14, (OFFICE_CFG.windowSill + OFFICE_CFG.windowHead) * 0.5, 0);
  fxGroup.add(winGlow);
  disposables.push(winGlowGeo, winGlowMat);

  // 斜め夕陽シャフト（3本を1ジオメトリ相当の軽量メッシュ）
  const shaftMat = new T.MeshBasicMaterial({
    color: 0xffc978,
    transparent: true,
    opacity: 0.14,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  disposables.push(shaftMat);
  for (let i = 0; i < OFFICE_CFG.windowBays; i++) {
    const shaftGeo = new T.PlaneGeometry(4.8, 1.5);
    const shaft = new T.Mesh(shaftGeo, shaftMat);
    const pz = -d * 0.34 + i * (d * 0.34);
    shaft.position.set(-w * 0.5 + 2.3, 1.45, pz);
    shaft.rotation.z = -0.34;
    fxGroup.add(shaft);
    disposables.push(shaftGeo);
  }

  // 光柱内を漂う埃パーティクル（1ドローコール）
  const dustCount = OFFICE_CFG.dustCount;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSeed = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = -w * 0.45 + Math.random() * (w * 0.72);
    dustPos[i * 3 + 1] = 0.35 + Math.random() * 2.4;
    dustPos[i * 3 + 2] = -d * 0.42 + Math.random() * (d * 0.84);
    dustSeed[i] = Math.random() * Math.PI * 2;
  }
  const dustGeo = new T.BufferGeometry();
  dustGeo.setAttribute('position', new T.BufferAttribute(dustPos, 3));
  const dustMat = new T.PointsMaterial({
    color: 0xffe0a8,
    size: 0.055,
    transparent: true,
    opacity: 0.55,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const dustPoints = new T.Points(dustGeo, dustMat);
  fxGroup.add(dustPoints);
  disposables.push(dustGeo, dustMat);

  // 室内専用フィルライト（影なし＝iPhone 影再コンパイルゼロ）
  const officeWarmLight = new T.PointLight(0xffbe6b, 3.2, 9.5, 1.5);
  officeWarmLight.position.set(-2.2, 2.2, 0);
  officeWarmLight.castShadow = false;
  fxGroup.add(officeWarmLight);

  parent.add(group);

  let blend = 0;
  let elapsed = 0;
  let disposed = false;

  return {
    group,
    fxGroup,
    config: OFFICE_CFG,
    update(dt = 0, playerPos = null, clock = null) {
      if (disposed) return;
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
      elapsed += step;

      const inside = playerPos ? isInsideOffice(playerPos.x, playerPos.z) : false;
      const rate = inside ? 1 / OFFICE_CFG.blendInSeconds : 1 / OFFICE_CFG.blendOutSeconds;
      blend = clamp01(blend + (inside ? 1 : -1) * step * rate);
      const s = smoothstep01(blend);
      OFFICE_ACTOR_LIGHT.blend.value = s;

      const night = clamp01(clock?.night ?? 0);
      const sunStrength = 1 - night * 0.75;
      winGlowMat.opacity = (0.28 + 0.22 * s) * sunStrength;
      shaftMat.opacity = (0.09 + 0.08 * s) * sunStrength;
      officeWarmLight.intensity = (1.6 + 2.2 * s) * (0.55 + 0.45 * sunStrength);

      // 埃をゆったり漂わせる
      const posAttr = dustGeo.attributes.position;
      for (let i = 0; i < dustCount; i++) {
        const seed = dustSeed[i];
        let y = posAttr.getY(i) + Math.sin(elapsed * 0.6 + seed) * step * 0.06;
        if (y > 2.8) y = 0.35;
        if (y < 0.3) y = 2.7;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    },
    getBlend() {
      return blend;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const d of disposables) d?.dispose?.();
    },
  };
}
