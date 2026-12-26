/**
 * 僕、アルバイトォォ！3D — 本格3Dコンビニ建築ビルダー（Three.js r170）
 * 全プロシージャルCanvasTexture＋InstancedMesh 3バッチ（130+商品）でモバイル60fps対応。
 */
import { STORE_BOUNDS } from './store-layout.js?v=2';

function makeCanvasTexture(THREE, w, h, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

function buildFloorTex(THREE) {
  return makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#e7e2d4';
      ctx.fillRect(0, 0, w, h);
      const cell = 64;
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          const alt = ((x / cell) + (y / cell)) % 2 === 0;
          ctx.fillStyle = alt ? '#ebe6d8' : '#dfd9c9';
          ctx.fillRect(x, y, cell, cell);
          // ごく薄い石目ノイズ
          ctx.fillStyle = 'rgba(130, 120, 100, 0.05)';
          for (let i = 0; i < 6; i++) {
            ctx.fillRect(x + ((i * 19 + y) % cell), y + ((i * 29 + x) % cell), 4, 2);
          }
          ctx.strokeStyle = 'rgba(120, 115, 105, 0.25)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
        }
      }
    },
    10,
    8
  );
}

function buildAsphaltTex(THREE) {
  return makeCanvasTexture(
    THREE,
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#2d3138';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const x = (i * 53) % w;
        const y = (i * 97 + Math.floor(i / 5) * 13) % h;
        const shade = 35 + (i % 35);
        ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
        ctx.fillRect(x, y, 2, 2);
      }
    },
    6,
    3
  );
}

function buildSignTex(THREE) {
  return makeCanvasTexture(THREE, 512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    // 定番の3色ストライプ看板
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(0, 24, w, 16);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, h - 22, w, 22);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('一撃マート 24H', w * 0.5, h * 0.56);
  });
}

function buildCigaretteTex(THREE) {
  return makeCanvasTexture(THREE, 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1e242b';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#e2e8f0', '#8b5cf6', '#06b6d4'];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 10; col++) {
        const px = 8 + col * 24;
        const py = 10 + row * 28;
        ctx.fillStyle = cols[(row * 3 + col) % cols.length];
        ctx.fillRect(px, py, 18, 20);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(px + 2, py + 4, 14, 5);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(px + 2, py + 21, 14, 4);
      }
    }
  });
}

function buildBackdoorSignTex(THREE) {
  return makeCanvasTexture(THREE, 128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#fef2f2';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#991b1b';
    ctx.font = '900 18px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('関係者以外', w * 0.5, 22);
    ctx.fillText('立入禁止', w * 0.5, 44);
  });
}

function buildPosScreenTex(THREE) {
  return makeCanvasTexture(THREE, 128, 96, (ctx, w, h) => {
    ctx.fillStyle = '#0f2d3a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(6, 6, w - 12, 18);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('POS REG-01', 12, 19);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(8, 34, 60, 22);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(74, 34, 46, 22);
    ctx.fillStyle = '#334155';
    ctx.fillRect(8, 62, 112, 26);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 12px monospace';
    ctx.fillText('¥ 000', 70, 79);
  });
}

function buildGraffitiTex(THREE) {
  return makeCanvasTexture(THREE, 256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.rotate(-0.08);
    ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#dc2626';
    ctx.strokeText('夜露死苦', 12, 68);
    ctx.fillStyle = '#facc15';
    ctx.fillText('夜露死苦', 12, 68);
    ctx.restore();
    // スプレー垂れ
    ctx.fillStyle = '#dc2626';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(34 + i * 32, 74, 4, 16 + (i % 3) * 14);
    }
  });
}

function buildMagazineTex(THREE) {
  return makeCanvasTexture(THREE, 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 0, w, h);
    const colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#ec4899', '#a855f7', '#14b8a6'];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 6; c++) {
        const px = 8 + c * 40;
        const py = 8 + r * 58;
        ctx.fillStyle = colors[(r * 5 + c) % colors.length];
        ctx.fillRect(px, py, 34, 48);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(px + 3, py + 4, 28, 10);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(px + 4, py + 20, 26, 22);
      }
    }
  });
}

export function buildKonbiniScene(THREE) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#202b3c');
  scene.fog = new THREE.Fog('#202b3c', 14, 34);

  const root = new THREE.Group();
  scene.add(root);

  // ---- ライティング（明るい昼・夕方の店内 ↔ 将来の深夜ホラー切替対応） ----
  const hemi = new THREE.HemisphereLight('#f8fbff', '#b6aa92', 1.15);
  scene.add(hemi);

  const mainLightL = new THREE.PointLight('#fffaf0', 18, 18, 1.3);
  mainLightL.position.set(-2.5, 3.0, 0.5);
  scene.add(mainLightL);

  const mainLightR = new THREE.PointLight('#f0faff', 18, 18, 1.3);
  mainLightR.position.set(2.5, 3.0, 0.5);
  scene.add(mainLightR);

  const coolerLight = new THREE.PointLight('#bae6fd', 10, 9, 1.5);
  coolerLight.position.set(4.5, 1.8, -0.5);
  scene.add(coolerLight);

  const extLight = new THREE.DirectionalLight('#e2e8f0', 0.55);
  extLight.position.set(2, 10, 12);
  scene.add(extLight);

  const mat = (color, roughness = 0.72, metalness = 0.05, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

  // ---- 床・天井・壁 ----
  const floorTex = buildFloorTex(THREE);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(12.2, 10.2),
    mat('#ffffff', 0.36, 0.06, { map: floorTex })
  );
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.set(0, 0, 0);
  root.add(floor);

  // 入口マット
  const welcomeMat = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.02, 1.3),
    mat('#263238', 0.95, 0.0)
  );
  welcomeMat.position.set(0, 0.01, 4.1);
  root.add(welcomeMat);

  // 駐車場＆歩道
  const asphaltTex = buildAsphaltTex(THREE);
  const parking = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 14),
    mat('#ffffff', 0.92, 0.0, { map: asphaltTex })
  );
  parking.rotation.x = -Math.PI * 0.5;
  parking.position.set(0, -0.02, 12.0);
  root.add(parking);

  // 白線駐車スペース
  const lineMat = mat('#e5e7eb', 0.8, 0.0);
  for (const lx of [-5.2, -2.6, 2.6, 5.2]) {
    const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 4.8), lineMat);
    ln.rotation.x = -Math.PI * 0.5;
    ln.position.set(lx, -0.01, 10.2);
    root.add(ln);
  }

  // 外の街灯
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.8, 8), mat('#475569', 0.5, 0.6));
  lampPole.position.set(-4.2, 2.4, 8.2);
  root.add(lampPole);
  const lampBulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.14, 0.35),
    new THREE.MeshBasicMaterial({ color: '#fef3c7' })
  );
  lampBulb.position.set(-3.9, 4.8, 8.2);
  root.add(lampBulb);

  // 天井（グリッドパネル）
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 10.2), mat('#f1efe9', 0.85, 0.0));
  ceil.rotation.x = Math.PI * 0.5;
  ceil.position.set(0, STORE_BOUNDS.ceilingY, 0);
  root.add(ceil);

  // 蛍光灯 6本（2列×3行）
  const tubeMat = new THREE.MeshBasicMaterial({ color: '#fffef5' });
  const housingMat = mat('#cbd5e1', 0.5, 0.3);
  for (const lx of [-2.8, 0.2, 3.2]) {
    for (const lz of [-2.1, 2.0]) {
      const hsg = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.28), housingMat);
      hsg.position.set(lx, STORE_BOUNDS.ceilingY - 0.04, lz);
      root.add(hsg);
      const tube = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.05, 0.18), tubeMat);
      tube.position.set(lx, STORE_BOUNDS.ceilingY - 0.08, lz);
      root.add(tube);
    }
  }

  // 奥壁・左壁・右壁
  const wallMat = mat('#ebe7dc', 0.86, 0.0);
  const wainscotMat = mat('#c8c1b0', 0.72, 0.05);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(12.0, 3.4, 0.2), wallMat);
  backWall.position.set(0, 1.7, -4.95);
  root.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.4, 10.2), wallMat);
  leftWall.position.set(-5.9, 1.7, 0.0);
  root.add(leftWall);
  const leftSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.9, 10.0), wainscotMat);
  leftSkirt.position.set(-5.88, 0.45, 0.0);
  root.add(leftSkirt);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.4, 10.2), wallMat);
  rightWall.position.set(5.9, 1.7, 0.0);
  root.add(rightWall);

  // スタッフルームの金属扉（左奥）
  const staffDoor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 1.05), mat('#64748b', 0.48, 0.55));
  staffDoor.position.set(-5.78, 1.1, -3.9);
  root.add(staffDoor);
  const staffSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.45, 0.22),
    new THREE.MeshBasicMaterial({ map: buildBackdoorSignTex(THREE) })
  );
  staffSign.rotation.y = Math.PI * 0.5;
  staffSign.position.set(-5.73, 1.58, -3.9);
  root.add(staffSign);

  // ---- 正面ガラスファサード＋自動ドア（スライド開閉）＋3色看板 ----
  const frameMat = mat('#94a3b8', 0.38, 0.68);
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#cce9f0',
    transparent: true,
    opacity: 0.24,
    roughness: 0.12,
    metalness: 0.25,
    depthWrite: false,
  });

  // 左右固定ガラス壁
  for (const side of [-1, 1]) {
    const fixedGlass = new THREE.Mesh(new THREE.BoxGeometry(4.45, 2.65, 0.06), glassMat);
    fixedGlass.position.set(side * 3.58, 1.325, 5.0);
    root.add(fixedGlass);
    // 上下サッシ
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.12, 0.12), frameMat);
    botBar.position.set(side * 3.58, 0.06, 5.0);
    root.add(botBar);
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.08, 0.1), frameMat);
    midBar.position.set(side * 3.58, 1.15, 5.0);
    root.add(midBar);
    // 縦方立
    for (const mx of [1.38, 3.6, 5.78]) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.09, 3.3, 0.12), frameMat);
      mullion.position.set(side * mx, 1.65, 5.0);
      root.add(mullion);
    }
  }

  // ドア上部らんま＋看板
  const transom = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.65, 0.16), frameMat);
  transom.position.set(0, 2.98, 5.0);
  root.add(transom);

  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(12.4, 1.15, 0.35),
    new THREE.MeshBasicMaterial({ map: buildSignTex(THREE) })
  );
  signBoard.position.set(0, 3.85, 5.35);
  root.add(signBoard);

  // スライド自動ドア2枚
  const frostedBandMat = new THREE.MeshBasicMaterial({
    color: '#f1f5f9',
    transparent: true,
    opacity: 0.52,
  });
  const makeDoorLeaf = () => {
    const g = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.34, 2.58, 0.06), glassMat);
    pane.position.y = 1.29;
    g.add(pane);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.18, 0.07), frostedBandMat);
    band.position.y = 1.18;
    g.add(band);
    const topF = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.1), frameMat);
    topF.position.y = 2.56;
    g.add(topF);
    const botF = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.12, 0.1), frameMat);
    botF.position.y = 0.06;
    g.add(botF);
    for (const sx of [-0.65, 0.65]) {
      const sideF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.6, 0.1), frameMat);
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
  const sensorBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.14), mat('#1e293b', 0.5, 0.4));
  sensorBox.position.set(0, 2.68, 4.86);
  root.add(sensorBox);
  const sensorLed = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), sensorLedMat);
  sensorLed.position.set(0, 2.68, 4.78);
  root.add(sensorLed);

  // ---- レジカウンター＆設備 ----
  const counterMat = mat('#334155', 0.55, 0.12);
  const counterTopMat = mat('#f8fafc', 0.3, 0.08);
  const counterAccentMat = mat('#16a34a', 0.5, 0.1);

  const counterBody = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.9, 0.65), counterMat);
  counterBody.position.set(-3.7, 0.45, -2.88);
  root.add(counterBody);
  const counterStripe = new THREE.Mesh(new THREE.BoxGeometry(4.12, 0.14, 0.04), counterAccentMat);
  counterStripe.position.set(-3.7, 0.76, -2.52);
  root.add(counterStripe);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 0.75), counterTopMat);
  counterTop.position.set(-3.7, 0.93, -2.88);
  root.add(counterTop);

  // L字リターン（奥壁との間に1.45mのスタッフ出入口を確保）
  const counterSide = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.9, 0.8), counterMat);
  counterSide.position.set(-1.75, 0.45, -2.95);
  root.add(counterSide);
  const counterSideTop = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.06, 0.9), counterTopMat);
  counterSideTop.position.set(-1.75, 0.93, -2.95);
  root.add(counterSideTop);

  // POSレジ端末・画面・コイントレイ
  const posBase = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.44), mat('#1e293b', 0.4, 0.4));
  posBase.position.set(-3.1, 1.03, -2.95);
  root.add(posBase);
  const posScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.34, 0.06),
    new THREE.MeshBasicMaterial({ map: buildPosScreenTex(THREE) })
  );
  posScreen.position.set(-3.1, 1.24, -3.12);
  posScreen.rotation.x = -0.25;
  root.add(posScreen);
  const coinTray = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.2), mat('#0f172a', 0.5, 0.2));
  coinTray.position.set(-2.55, 0.97, -2.72);
  root.add(coinTray);

  // ホットスナックケース（揚げ物・肉まん）
  const hsCase = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.48, 0.42), glassMat);
  hsCase.position.set(-2.05, 1.2, -2.85);
  root.add(hsCase);
  const hsBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.44), mat('#b91c1c', 0.45, 0.2));
  hsBase.position.set(-2.05, 1.0, -2.85);
  root.add(hsBase);
  const chickenMat = mat('#d97706', 0.78, 0.0);
  for (let i = 0; i < 4; i++) {
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.12), chickenMat);
    ch.position.set(-2.24 + i * 0.13, 1.12, -2.85);
    root.add(ch);
  }

  // コーヒーマシン
  const coffeeMachine = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.38), mat('#1f2937', 0.38, 0.45));
  coffeeMachine.position.set(-4.35, 1.24, -2.92);
  root.add(coffeeMachine);

  // タバコ棚（レジ裏奥壁）
  const cigRack = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.2, 0.14),
    new THREE.MeshStandardMaterial({ map: buildCigaretteTex(THREE), roughness: 0.6 })
  );
  cigRack.position.set(-3.1, 1.65, -4.78);
  root.add(cigRack);

  // ---- 中央ゴンドラ棚 2列 ----
  const shelfMetalMat = mat('#f1f5f9', 0.45, 0.25);
  const shelfTrimMat = mat('#f97316', 0.5, 0.1);
  for (const gx of [-1.6, 1.8]) {
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.62, 3.56), shelfMetalMat);
    spine.position.set(gx, 0.81, 1.1);
    root.add(spine);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 3.6), shelfTrimMat);
    topBar.position.set(gx, 1.63, 1.1);
    root.add(topBar);
    for (const sy of [0.16, 0.56, 0.96, 1.32]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 3.58), shelfMetalMat);
      board.position.set(gx, sy, 1.1);
      root.add(board);
    }
  }

  // ---- 右壁ドリンク冷蔵庫（1枚ヒンジ開閉扉付き） ----
  const coolerBody = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.15, 6.0), mat('#e2e8f0', 0.4, 0.3));
  coolerBody.position.set(5.45, 1.075, -0.5);
  root.add(coolerBody);
  const coolerInterior = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.86, 5.7),
    new THREE.MeshBasicMaterial({ color: '#dbeafe' })
  );
  coolerInterior.position.set(5.16, 1.12, -0.5);
  root.add(coolerInterior);

  // 開閉できる中央扉（冷蔵庫ダイバー用！）
  const fridgePivot = new THREE.Group();
  fridgePivot.position.set(4.86, 1.1, 0.12);
  const fridgeDoorPane = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.86, 1.12), glassMat);
  fridgeDoorPane.position.set(0, 0, -0.56);
  const fridgeDoorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.05), frameMat);
  fridgeDoorHandle.position.set(-0.05, 0, -1.0);
  const fridgeDoorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.14), frameMat);
  fridgeDoorFrame.position.set(0, 0.92, -0.56);
  fridgePivot.add(fridgeDoorPane, fridgeDoorHandle, fridgeDoorFrame);
  root.add(fridgePivot);

  // その他のガラス扉枠
  for (const dz of [-2.85, -1.7, 0.72, 1.86]) {
    const fixedDoor = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.86, 1.08), glassMat);
    fixedDoor.position.set(4.86, 1.1, dz);
    root.add(fixedDoor);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.9, 0.06), frameMat);
    bar.position.set(4.86, 1.1, dz - 0.55);
    root.add(bar);
  }

  // ---- 奥壁お弁当・おにぎりオープンケース ----
  const bentoCase = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.85, 0.75), mat('#1e293b', 0.45, 0.25));
  bentoCase.position.set(2.65, 0.925, -4.45);
  root.add(bentoCase);
  const bentoGlow = new THREE.Mesh(
    new THREE.BoxGeometry(4.06, 1.25, 0.06),
    new THREE.MeshBasicMaterial({ color: '#fef9c3' })
  );
  bentoGlow.position.set(2.65, 1.08, -4.1);
  root.add(bentoGlow);

  // ---- 前左マガジンラック & 前右ATM・コピー機 ----
  const magRack = new THREE.Mesh(
    new THREE.BoxGeometry(3.05, 1.2, 0.48),
    new THREE.MeshStandardMaterial({ map: buildMagazineTex(THREE), roughness: 0.6 })
  );
  magRack.position.set(-3.6, 0.6, 4.56);
  root.add(magRack);

  const atm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.48, 0.78), mat('#16a34a', 0.4, 0.25));
  atm.position.set(3.75, 0.74, 4.25);
  root.add(atm);
  const atmScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.54, 0.36),
    new THREE.MeshBasicMaterial({ color: '#7dd3fc' })
  );
  atmScreen.rotation.y = Math.PI;
  atmScreen.position.set(3.75, 1.12, 3.85);
  root.add(atmScreen);

  const copier = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.12, 0.85), mat('#cbd5e1', 0.45, 0.2));
  copier.position.set(5.0, 0.56, 4.25);
  root.add(copier);

  // ---- InstancedMesh 3バッチで 140+ 商品を並べる ----
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // バッチ1: スナック箱・カップ麺（ゴンドラ棚）
  const boxCoords = [];
  const boxPalette = ['#ef4444', '#f59e0b', '#3b82f6', '#10b981', '#eab308', '#ec4899', '#8b5cf6', '#f97316'];
  for (const gx of [-1.6, 1.8]) {
    for (const side of [-0.28, 0.28]) {
      for (const sy of [0.29, 0.69, 1.09]) {
        for (let z = -0.45; z <= 2.65; z += 0.48) {
          boxCoords.push({ x: gx + side, y: sy, z });
        }
      }
    }
  }
  const boxMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.24, 0.24, 0.32),
    mat('#ffffff', 0.55, 0.05),
    boxCoords.length
  );
  boxCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 0.85 + (i % 3) * 0.14, 1);
    dummy.updateMatrix();
    boxMesh.setMatrixAt(i, dummy.matrix);
    color.set(boxPalette[(i * 3) % boxPalette.length]);
    boxMesh.setColorAt(i, color);
  });
  boxMesh.instanceMatrix.needsUpdate = true;
  if (boxMesh.instanceColor) boxMesh.instanceColor.needsUpdate = true;
  root.add(boxMesh);

  // バッチ2: ペットボトル＆缶（ドリンク冷蔵庫）
  const bottleCoords = [];
  const bottlePalette = ['#22c55e', '#38bdf8', '#facc15', '#f87171', '#f8fafc', '#fb923c', '#92400e'];
  for (const sy of [0.42, 0.88, 1.34, 1.72]) {
    for (let z = -3.1; z <= 2.1; z += 0.46) {
      bottleCoords.push({ x: 4.92, y: sy, z });
    }
  }
  const bottleMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.24, 7),
    mat('#ffffff', 0.25, 0.15),
    bottleCoords.length
  );
  bottleCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 0.82 + (i % 2) * 0.26, 1);
    dummy.updateMatrix();
    bottleMesh.setMatrixAt(i, dummy.matrix);
    color.set(bottlePalette[(i * 5) % bottlePalette.length]);
    bottleMesh.setColorAt(i, color);
  });
  bottleMesh.instanceMatrix.needsUpdate = true;
  if (bottleMesh.instanceColor) bottleMesh.instanceColor.needsUpdate = true;
  root.add(bottleMesh);

  // バッチ3: お弁当・おにぎりトレイ（奥壁オープンケース）
  const bentoCoords = [];
  const bentoPalette = ['#f8fafc', '#1e293b', '#f97316', '#ef4444', '#84cc16', '#eab308'];
  for (const sy of [0.58, 0.98, 1.36]) {
    for (let x = 0.85; x <= 4.45; x += 0.56) {
      bentoCoords.push({ x, y: sy, z: -4.08 });
    }
  }
  const bentoMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.38, 0.11, 0.24),
    mat('#ffffff', 0.5, 0.05),
    bentoCoords.length
  );
  bentoCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0.32, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bentoMesh.setMatrixAt(i, dummy.matrix);
    color.set(bentoPalette[i % bentoPalette.length]);
    bentoMesh.setColorAt(i, color);
  });
  bentoMesh.instanceMatrix.needsUpdate = true;
  if (bentoMesh.instanceColor) bentoMesh.instanceColor.needsUpdate = true;
  root.add(bentoMesh);

  // ---- 壁落書きデカール（落書きヤンキー用・通常は非表示） ----
  const graffitiMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.85),
    new THREE.MeshBasicMaterial({ map: buildGraffitiTex(THREE), transparent: true })
  );
  graffitiMesh.rotation.y = Math.PI * 0.5;
  graffitiMesh.position.set(-5.77, 1.55, 1.5);
  graffitiMesh.visible = false;
  root.add(graffitiMesh);

  return {
    scene,
    root,
    graffitiMesh,
    setDoorOpen(open01) {
      const o = Math.max(0, Math.min(1, open01 || 0));
      doorLeft.position.x = -0.675 - o * 1.18;
      doorRight.position.x = 0.675 + o * 1.18;
    },
    setSensorActive(flag) {
      sensorLedMat.color.set(flag ? '#4ade80' : '#334155');
    },
    setFridgeOpen(open01) {
      const o = Math.max(0, Math.min(1, open01 || 0));
      fridgePivot.rotation.y = -o * Math.PI * 0.58;
    },
    setLightingMode(mode = 'bright') {
      if (mode === 'night') {
        scene.background.set('#05080f');
        scene.fog.color.set('#05080f');
        hemi.intensity = 0.25;
        mainLightL.intensity = 4.5;
        mainLightR.intensity = 3.5;
        extLight.intensity = 0.08;
      } else {
        scene.background.set('#202b3c');
        scene.fog.color.set('#202b3c');
        hemi.intensity = 1.15;
        mainLightL.intensity = 18;
        mainLightR.intensity = 18;
        extLight.intensity = 0.55;
      }
    },
  };
}
