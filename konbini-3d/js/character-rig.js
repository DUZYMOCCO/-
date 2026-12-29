/**
 * 僕、アルバイトォォ！3D — 15関節リアル人体リグ＆多パターン脱力ラグドールアニメーター
 * 共有ジオメトリキャッシュで軽量化しつつ、自然な等身シルエットと
 * 5種類のダウン演出（crumple / fall_back / flop_side / spin_drop / launched）を描画。
 */

const geoCache = new WeakMap();

function getSharedGeos(THREE) {
  if (geoCache.has(THREE)) return geoCache.get(THREE);
  const g = {
    shadow: new THREE.CircleGeometry(0.42, 18),
    alertRing: new THREE.RingGeometry(0.46, 0.56, 24),
    pelvis: new THREE.SphereGeometry(0.138, 12, 10),
    lowerTorso: new THREE.CylinderGeometry(0.140, 0.126, 0.25, 12),
    upperTorso: new THREE.CylinderGeometry(0.162, 0.138, 0.26, 12),
    shoulderSlope: new THREE.SphereGeometry(0.172, 14, 10),
    neck: new THREE.CylinderGeometry(0.050, 0.058, 0.095, 10),
    head: new THREE.SphereGeometry(0.126, 16, 14),
    facePatch: new THREE.SphereGeometry(
      0.129,
      16,
      12,
      Math.PI * 0.22,
      Math.PI * 0.56,
      Math.PI * 0.22,
      Math.PI * 0.56
    ),
    nose: new THREE.SphereGeometry(0.017, 8, 8),
    ear: new THREE.SphereGeometry(0.025, 8, 8),
    thigh: new THREE.CapsuleGeometry(0.068, 0.30, 5, 10),
    shin: new THREE.CapsuleGeometry(0.055, 0.30, 5, 10),
    shoeBase: new THREE.BoxGeometry(0.095, 0.065, 0.21),
    shoeToe: new THREE.SphereGeometry(0.048, 8, 6),
    shoulderBall: new THREE.SphereGeometry(0.062, 10, 8),
    upperArm: new THREE.CapsuleGeometry(0.047, 0.19, 4, 8),
    forearm: new THREE.CapsuleGeometry(0.039, 0.19, 4, 8),
    hand: new THREE.SphereGeometry(0.042, 8, 8),
    hairBack: new THREE.SphereGeometry(0.134, 14, 12),
    hairSide: new THREE.SphereGeometry(0.052, 8, 8),
    hairCap: new THREE.SphereGeometry(0.132, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairPonytail: new THREE.CapsuleGeometry(0.038, 0.16, 4, 8),
    hairBobSide: new THREE.CapsuleGeometry(0.042, 0.16, 4, 8),
    hairPomp: new THREE.CapsuleGeometry(0.055, 0.13, 5, 8),
    collar: new THREE.CylinderGeometry(0.082, 0.098, 0.042, 10),
    shirtV: new THREE.ConeGeometry(0.072, 0.22, 3),
    tie: new THREE.BoxGeometry(0.032, 0.19, 0.016),
    skirt: new THREE.CylinderGeometry(0.145, 0.195, 0.32, 12),
    hood: new THREE.SphereGeometry(0.115, 10, 8),
    shadesLens: new THREE.BoxGeometry(0.082, 0.038, 0.022),
    shadesBridge: new THREE.BoxGeometry(0.03, 0.012, 0.018),
    basket: new THREE.BoxGeometry(0.28, 0.18, 0.22),
    cig: new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6),
    sprayCan: new THREE.CylinderGeometry(0.038, 0.038, 0.17, 10),
    stolenBento: new THREE.BoxGeometry(0.28, 0.09, 0.20),
    helmetDome: new THREE.SphereGeometry(0.148, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    helmetBrim: new THREE.CylinderGeometry(0.165, 0.165, 0.018, 14),
    headband: new THREE.TorusGeometry(0.126, 0.016, 6, 18),
    fireworkTube: new THREE.CylinderGeometry(0.034, 0.034, 0.34, 10),
    drunkBottle: new THREE.CylinderGeometry(0.032, 0.038, 0.26, 10),
    boomboxBody: new THREE.BoxGeometry(0.36, 0.19, 0.14),
    boomboxSpeaker: new THREE.CylinderGeometry(0.056, 0.056, 0.025, 12),
    trashBagProp: new THREE.DodecahedronGeometry(0.115, 0),
    selfieStick: new THREE.CylinderGeometry(0.008, 0.010, 0.42, 6),
    phoneProp: new THREE.BoxGeometry(0.068, 0.115, 0.012),
    clerkVestStripe: new THREE.BoxGeometry(0.32, 0.036, 0.24),
    clerkHammerShaft: new THREE.CylinderGeometry(0.016, 0.018, 0.36, 8),
    clerkHammerHead: new THREE.CylinderGeometry(0.048, 0.048, 0.17, 10),
    clerkHammerCap: new THREE.CylinderGeometry(0.052, 0.052, 0.022, 10),
    clerkBatKnob: new THREE.SphereGeometry(0.022, 8, 6),
    clerkBatGrip: new THREE.CylinderGeometry(0.015, 0.017, 0.22, 10),
    clerkBatBarrel: new THREE.CylinderGeometry(0.034, 0.016, 0.52, 12),
    clerkBatTip: new THREE.SphereGeometry(0.034, 10, 8),
    clerkBatRing: new THREE.CylinderGeometry(0.027, 0.025, 0.045, 12),
  };
  geoCache.set(THREE, g);
  return g;
}

function makeDetailedFaceTex(THREE, cust, isKO = false) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const isNuisance = cust.kind === 'nuisance';
  const skinBase = cust.archetype === 'yankee' ? '#ecc09f' : isNuisance ? '#f0c7a8' : '#f4d3b8';

  // 肌のベースグラデーション（陰影で立体感を出す）
  const sg = ctx.createRadialGradient(128, 118, 22, 128, 132, 148);
  sg.addColorStop(0.0, skinBase);
  sg.addColorStop(0.75, skinBase);
  sg.addColorStop(1.0, '#d8aa88');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, 256, 256);

  // ほのかな頬の血色（泥酔客は真っ赤に酔っ払い）
  ctx.fillStyle =
    cust.nuisanceType === 'drunk'
      ? 'rgba(220, 45, 45, 0.52)'
      : isNuisance
        ? 'rgba(220, 90, 75, 0.16)'
        : 'rgba(235, 130, 120, 0.22)';
  ctx.beginPath();
  ctx.ellipse(68, 152, cust.nuisanceType === 'drunk' ? 36 : 26, cust.nuisanceType === 'drunk' ? 22 : 15, 0, 0, Math.PI * 2);
  ctx.ellipse(188, 152, cust.nuisanceType === 'drunk' ? 36 : 26, cust.nuisanceType === 'drunk' ? 22 : 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // 目の位置
  const ey = 116;
  const lx = 84;
  const rx = 172;

  if (isKO) {
    // KO時の気絶・ぐるぐる目 / ギュッと閉じた目
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    for (const ex of [lx, rx]) {
      ctx.beginPath();
      ctx.moveTo(ex - 16, ey - 12); ctx.lineTo(ex + 16, ey + 12);
      ctx.moveTo(ex + 16, ey - 12); ctx.lineTo(ex - 16, ey + 12);
      ctx.stroke();
    }
    // 眉（困り眉）
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(lx - 20, ey - 28); ctx.lineTo(lx + 18, ey - 38);
    ctx.moveTo(rx + 20, ey - 28); ctx.lineTo(rx - 18, ey - 38);
    ctx.stroke();
    // あんぐり開いた口
    ctx.fillStyle = '#5c1a1a';
    ctx.beginPath();
    ctx.ellipse(128, 192, 26, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.beginPath();
    ctx.ellipse(128, 200, 15, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 白目＋虹彩＋瞳＋ハイライト
    const irisColor = isNuisance ? '#4b2d23' : '#2d2420';
    for (const ex of [lx, rx]) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 22, isNuisance ? 13 : 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#33221c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 22, isNuisance ? 13 : 16, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.fillStyle = irisColor;
      ctx.beginPath();
      ctx.arc(ex, ey + 1, isNuisance ? 9 : 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex, ey + 1, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 4, ey - 4, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 眉
    ctx.strokeStyle = cust.hairColor || '#1e1b18';
    ctx.lineWidth = isNuisance ? 9 : 6;
    ctx.lineCap = 'round';
    if (isNuisance) {
      ctx.beginPath();
      ctx.moveTo(lx - 22, ey - 32); ctx.lineTo(lx + 22, ey - 19);
      ctx.moveTo(rx + 22, ey - 32); ctx.lineTo(rx - 22, ey - 19);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(lx - 20, ey - 24); ctx.quadraticCurveTo(lx, ey - 32, lx + 20, ey - 24);
      ctx.moveTo(rx - 20, ey - 24); ctx.quadraticCurveTo(rx, ey - 32, rx + 20, ey - 24);
      ctx.stroke();
    }

    // 鼻筋の軽い陰影
    ctx.strokeStyle = 'rgba(148, 92, 66, 0.38)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128, 128); ctx.lineTo(124, 156); ctx.lineTo(132, 160);
    ctx.stroke();

    // 口
    if (isNuisance) {
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.moveTo(92, 184);
      ctx.quadraticCurveTo(128, 212, 164, 178);
      ctx.quadraticCurveTo(128, 194, 92, 184);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(104, 186, 48, 7);
    } else {
      ctx.strokeStyle = '#9a5b4a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(128, 178, 24, 0.16 * Math.PI, 0.84 * Math.PI);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function springOut(t) {
  if (t <= 0) return 0;
  return Math.max(0, Math.min(1.12, 1 - Math.exp(-7.5 * t) * Math.cos(11.5 * t)));
}

function smoothstep01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function lerp(a, b, k) {
  return a + (b - a) * k;
}

export function createHumanRig(THREE, cust) {
  const g = getSharedGeos(THREE);
  const root = new THREE.Group();
  const isNuisance = cust.kind === 'nuisance';
  const heightScale = cust.heightScale || 1.0;

  const skinColor = cust.archetype === 'yankee' ? '#ecc09f' : isNuisance ? '#f0c7a8' : '#f4d3b8';
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.68 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: cust.shirt || '#3b82f6', roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: cust.pants || '#293241', roughness: 0.84 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: isNuisance ? '#1f2937' : '#262930', roughness: 0.58 });
  const hairMat = new THREE.MeshStandardMaterial({
    color: cust.hairColor || (isNuisance && cust.nuisanceType === 'graffiti' ? '#eab308' : '#1b1a1c'),
    roughness: 0.82,
  });

  // 接地影
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#000000',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(g.shadow, shadowMat);
  shadow.rotation.x = -Math.PI * 0.5;
  shadow.position.y = 0.014;
  root.add(shadow);

  // 迷惑客警告リング
  let alertRing = null;
  if (isNuisance) {
    alertRing = new THREE.Mesh(
      g.alertRing,
      new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide, transparent: true, opacity: 0.82 })
    );
    alertRing.rotation.x = -Math.PI * 0.5;
    alertRing.position.y = 0.035;
    root.add(alertRing);
  }

  // 全身スケールラッパー
  const rigScale = new THREE.Group();
  rigScale.scale.setScalar(heightScale);
  root.add(rigScale);

  // 骨盤（ルート関節 y = 0.90）
  const hips = new THREE.Group();
  hips.position.y = 0.90;
  rigScale.add(hips);

  const pelvisMesh = new THREE.Mesh(g.pelvis, pantsMat);
  pelvisMesh.scale.set(1.12, 0.72, 0.76);
  hips.add(pelvisMesh);

  // 女性・OL風の膝丈スカートシルエット
  if (cust.archetype === 'ol' || cust.archetype === 'commuter' || (cust.archetype === 'clerk' && cust.gender === 'female')) {
    const skirt = new THREE.Mesh(g.skirt, pantsMat);
    skirt.position.set(0, -0.14, 0);
    skirt.scale.set(1.06, 1.0, 0.82);
    hips.add(skirt);
  }

  // 左右脚（股関節→膝→足首→靴）
  const buildLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095, -0.02, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(g.thigh, cust.archetype === 'ol' ? skinMat : pantsMat);
    thigh.position.y = -0.22;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hip.add(knee);

    const shin = new THREE.Mesh(g.shin, cust.archetype === 'ol' ? skinMat : pantsMat);
    shin.position.y = -0.21;
    knee.add(shin);

    const shoe = new THREE.Group();
    shoe.position.set(0, -0.405, 0.042);
    const sBase = new THREE.Mesh(g.shoeBase, shoeMat);
    const sToe = new THREE.Mesh(g.shoeToe, shoeMat);
    sToe.position.set(0, -0.002, 0.095);
    sToe.scale.set(0.95, 0.68, 1.15);
    shoe.add(sBase, sToe);
    knee.add(shoe);

    return { hip, knee, shoe };
  };
  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  // 背骨→胸→首→頭
  const spine = new THREE.Group();
  spine.position.set(0, 0.08, 0);
  hips.add(spine);

  const lowerTorso = new THREE.Mesh(g.lowerTorso, shirtMat);
  lowerTorso.position.y = 0.11;
  lowerTorso.scale.set(1.12, 1.0, 0.72);
  spine.add(lowerTorso);

  const chest = new THREE.Group();
  chest.position.set(0, 0.23, 0);
  spine.add(chest);

  const upperTorso = new THREE.Mesh(g.upperTorso, shirtMat);
  upperTorso.position.y = 0.125;
  upperTorso.scale.set(cust.nuisanceType === 'wall_breacher' ? 1.38 : 1.22, 1.0, cust.nuisanceType === 'wall_breacher' ? 0.82 : 0.72);
  chest.add(upperTorso);

  // なだらかな肩・僧帽筋ドーム（樽のような角ばった上端を完全に解消！）
  const shoulderDome = new THREE.Mesh(g.shoulderSlope, shirtMat);
  shoulderDome.position.set(0, 0.235, 0);
  shoulderDome.scale.set(cust.nuisanceType === 'wall_breacher' ? 1.40 : 1.24, 0.42, 0.68);
  chest.add(shoulderDome);

  // 襟元・Vネック白シャツ・ネクタイ・パーカーフードでシルエット差別化
  if (cust.archetype === 'salaryman' || cust.archetype === 'student') {
    const collarMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
    const collar = new THREE.Mesh(g.collar, collarMat);
    collar.position.set(0, 0.275, 0.008);
    chest.add(collar);
    if (cust.archetype === 'salaryman') {
      const shirtV = new THREE.Mesh(g.shirtV, collarMat);
      shirtV.rotation.x = Math.PI;
      shirtV.position.set(0, 0.168, 0.104);
      shirtV.scale.set(0.95, 1.0, 0.28);
      chest.add(shirtV);
      const tie = new THREE.Mesh(
        g.tie,
        new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.55 })
      );
      tie.position.set(0, 0.145, 0.124);
      chest.add(tie);
    }
  } else if (cust.archetype === 'hoodie') {
    const hood = new THREE.Mesh(g.hood, shirtMat);
    hood.position.set(0, 0.26, -0.095);
    hood.scale.set(1.05, 0.72, 0.65);
    chest.add(hood);
  } else if (cust.archetype === 'clerk') {
    // コンビニ店員ベスト（白襟＋緑ベスト＋オレンジ／赤ライン）
    const collarMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
    const collar = new THREE.Mesh(g.collar, collarMat);
    collar.position.set(0, 0.275, 0.008);
    chest.add(collar);
    const orangeStripe = new THREE.Mesh(
      g.clerkVestStripe,
      new THREE.MeshStandardMaterial({ color: cust.accentColor || '#ea580c', roughness: 0.55 })
    );
    orangeStripe.position.set(0, 0.18, 0.01);
    const redStripe = new THREE.Mesh(
      g.clerkVestStripe,
      new THREE.MeshStandardMaterial({ color: cust.gender === 'female' ? '#fef3c7' : '#c81e1e', roughness: 0.55 })
    );
    redStripe.position.set(0, 0.13, 0.01);
    chest.add(orangeStripe, redStripe);
  }

  // 首
  const neck = new THREE.Group();
  neck.position.set(0, 0.265, 0);
  chest.add(neck);
  const neckMesh = new THREE.Mesh(g.neck, skinMat);
  neckMesh.position.y = 0.04;
  neck.add(neckMesh);

  // 頭（球体ベース＋正面顔パッチ＋鼻＋耳＋立体ヘア）
  const head = new THREE.Group();
  head.position.set(0, 0.088, 0);
  neck.add(head);

  const cranium = new THREE.Mesh(g.head, skinMat);
  cranium.position.y = 0.108;
  cranium.scale.set(0.90, 1.06, 0.96);
  head.add(cranium);

  const faceTex = makeDetailedFaceTex(THREE, cust, false);
  const koFaceTex = makeDetailedFaceTex(THREE, cust, true);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.66 });
  const facePatch = new THREE.Mesh(g.facePatch, faceMat);
  facePatch.position.y = 0.108;
  facePatch.scale.set(0.90, 1.06, 0.96);
  head.add(facePatch);

  const nose = new THREE.Mesh(g.nose, skinMat);
  nose.position.set(0, 0.098, 0.122);
  nose.scale.set(0.85, 1.0, 1.15);
  head.add(nose);

  for (const es of [-1, 1]) {
    const ear = new THREE.Mesh(g.ear, skinMat);
    ear.position.set(es * 0.114, 0.106, -0.005);
    ear.scale.set(0.55, 1.15, 0.85);
    head.add(ear);
  }

  // 髪型（立体メッシュ）
  const hairStyle = cust.hairStyle || 'short';
  const hairCap = new THREE.Mesh(g.hairCap, hairMat);
  hairCap.position.set(0, 0.124, -0.008);
  hairCap.scale.set(0.92, 1.02, 0.98);
  head.add(hairCap);

  const hairBack = new THREE.Mesh(g.hairBack, hairMat);
  hairBack.position.set(0, 0.105, -0.045);
  hairBack.scale.set(0.86, 0.94, 0.72);
  head.add(hairBack);

  if (hairStyle === 'pompadour') {
    const pomp = new THREE.Mesh(g.hairPomp, hairMat);
    pomp.rotation.x = Math.PI * 0.44;
    pomp.position.set(0, 0.242, 0.068);
    pomp.scale.set(1.15, 1.1, 0.85);
    head.add(pomp);
  } else if (hairStyle === 'bob') {
    for (const s of [-1, 1]) {
      const sideH = new THREE.Mesh(g.hairBobSide, hairMat);
      sideH.position.set(s * 0.105, 0.075, -0.015);
      head.add(sideH);
    }
  } else if (hairStyle === 'ponytail') {
    const tail = new THREE.Mesh(g.hairPonytail, hairMat);
    tail.rotation.x = -0.35;
    tail.position.set(0, 0.075, -0.155);
    head.add(tail);
  } else if (hairStyle === 'parted') {
    // 額に自然に沿う斜め分け前髪（帽子つばっぽさを解消）
    const fringe = new THREE.Mesh(g.hairSide, hairMat);
    fringe.position.set(-0.025, 0.188, 0.068);
    fringe.rotation.z = -0.18;
    fringe.scale.set(1.55, 0.52, 0.62);
    head.add(fringe);
    const fringeR = new THREE.Mesh(g.hairSide, hairMat);
    fringeR.position.set(0.055, 0.184, 0.066);
    fringeR.rotation.z = 0.22;
    fringeR.scale.set(1.1, 0.45, 0.58);
    head.add(fringeR);
  }

  // サングラス（迷惑客の一部）
  if (
    cust.nuisanceType === 'fridge' ||
    cust.nuisanceType === 'shoplifter' ||
    cust.nuisanceType === 'fireworks' ||
    cust.nuisanceType === 'boombox'
  ) {
    const shadesMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.7 });
    const lLens = new THREE.Mesh(g.shadesLens, shadesMat);
    lLens.position.set(-0.048, 0.125, 0.118);
    const rLens = new THREE.Mesh(g.shadesLens, shadesMat);
    rLens.position.set(0.048, 0.125, 0.118);
    const bridge = new THREE.Mesh(g.shadesBridge, shadesMat);
    bridge.position.set(0, 0.128, 0.124);
    head.add(lLens, rLens, bridge);
  }

  // 天井ぶち抜き：黄色い工事ヘルメット
  if (cust.nuisanceType === 'ceiling_crasher') {
    const helMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.28, metalness: 0.12 });
    const dome = new THREE.Mesh(g.helmetDome, helMat);
    dome.position.set(0, 0.14, 0);
    const brim = new THREE.Mesh(g.helmetBrim, helMat);
    brim.position.set(0, 0.14, 0.015);
    head.add(dome, brim);
  } else if (cust.archetype === 'clerk') {
    if (cust.headbandColor) {
      const band = new THREE.Mesh(g.headband, new THREE.MeshStandardMaterial({ color: cust.headbandColor, roughness: 0.65 }));
      band.rotation.x = Math.PI * 0.48;
      band.position.set(0, 0.165, 0.004);
      head.add(band);
    } else if (cust.capColor !== null) {
      const capMat = new THREE.MeshStandardMaterial({ color: cust.capColor || '#0f8a4c', roughness: 0.55 });
      const dome = new THREE.Mesh(g.helmetDome, capMat);
      dome.position.set(0, 0.14, 0);
      const visor = new THREE.Mesh(g.shadesLens, capMat);
      visor.position.set(0, 0.17, 0.145);
      visor.scale.set(2.0, 0.55, 2.8);
      visor.rotation.x = 0.22;
      head.add(dome, visor);
    }
  } else if (cust.nuisanceType === 'wall_breacher') {
    // 壁ぶち抜き：赤い気合いハチマキ
    const band = new THREE.Mesh(g.headband, new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.65 }));
    band.rotation.x = Math.PI * 0.48;
    band.position.set(0, 0.165, 0.004);
    head.add(band);
  }

  // 左右腕（肩→肘→手：体幹へ自然に差し込む）
  const buildArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.205, 0.22, 0);
    chest.add(shoulder);

    const deltoid = new THREE.Mesh(g.shoulderBall, shirtMat);
    shoulder.add(deltoid);

    const uArm = new THREE.Mesh(g.upperArm, shirtMat);
    uArm.position.y = -0.135;
    shoulder.add(uArm);

    const elbow = new THREE.Group();
    elbow.position.y = -0.265;
    shoulder.add(elbow);

    const fArm = new THREE.Mesh(g.forearm, shirtMat);
    fArm.position.y = -0.125;
    elbow.add(fArm);

    const hand = new THREE.Mesh(g.hand, skinMat);
    hand.position.y = -0.255;
    elbow.add(hand);

    return { shoulder, elbow, hand };
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // 小道具
  let basketProp = null;
  if (cust.kind === 'normal') {
    basketProp = new THREE.Mesh(
      g.basket,
      new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.45 })
    );
    basketProp.position.set(0, -0.34, 0.06);
    armR.elbow.add(basketProp);
  } else if (cust.nuisanceType === 'smoker') {
    const cig = new THREE.Mesh(g.cig, new THREE.MeshBasicMaterial({ color: '#f8fafc' }));
    cig.rotation.x = Math.PI * 0.5;
    cig.position.set(0.03, 0.055, 0.16);
    head.add(cig);
  } else if (cust.nuisanceType === 'graffiti') {
    const can = new THREE.Mesh(
      g.sprayCan,
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.28, metalness: 0.55 })
    );
    can.position.set(0, -0.26, 0.05);
    armR.elbow.add(can);
  } else if (cust.nuisanceType === 'shoplifter') {
    const stolen = new THREE.Mesh(
      g.stolenBento,
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.5 })
    );
    stolen.position.set(0, -0.22, 0.09);
    armL.elbow.add(stolen);
  } else if (cust.nuisanceType === 'fireworks') {
    const tube = new THREE.Mesh(
      g.fireworkTube,
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.42 })
    );
    tube.rotation.x = Math.PI * 0.12;
    tube.position.set(0, -0.24, 0.09);
    armR.elbow.add(tube);
  } else if (cust.nuisanceType === 'drunk') {
    const bottle = new THREE.Mesh(
      g.drunkBottle,
      new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.22, metalness: 0.1 })
    );
    bottle.position.set(0, -0.22, 0.08);
    bottle.rotation.x = 0.25;
    armR.elbow.add(bottle);
  } else if (cust.nuisanceType === 'boombox') {
    const bb = new THREE.Group();
    const body = new THREE.Mesh(
      g.boomboxBody,
      new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.4, metalness: 0.55 })
    );
    const spkMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.55 });
    for (const sx of [-0.10, 0.10]) {
      const spk = new THREE.Mesh(g.boomboxSpeaker, spkMat);
      spk.rotation.x = Math.PI * 0.5;
      spk.position.set(sx, 0, 0.072);
      bb.add(spk);
    }
    bb.add(body);
    bb.position.set(0.06, -0.18, 0.14);
    bb.rotation.x = 1.15;
    armR.elbow.add(bb);
  } else if (cust.nuisanceType === 'litterer') {
    const bag = new THREE.Mesh(
      g.trashBagProp,
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.65 })
    );
    bag.position.set(0, -0.32, 0.05);
    armR.elbow.add(bag);
  }
  let clerkWeaponProp = null;
  if (cust.kind === 'clerk' && (cust.weapon === 'bat' || (cust.gender === 'female' && cust.hasHammer === false))) {
    // 女性同僚のアルミ金属バット（黒グリップ＋ノブ＋高メタリック銀バレル＋アクセント帯）
    const bGrp = new THREE.Group();
    const darkGripMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 });
    const metalBatMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.88, roughness: 0.18, envMapIntensity: 1.35 });
    const accentBatMat = new THREE.MeshStandardMaterial({ color: cust.accentColor || '#f472b6', roughness: 0.35, metalness: 0.25 });
    const knob = new THREE.Mesh(g.clerkBatKnob, darkGripMat);
    knob.position.set(0, -0.02, 0);
    const grip = new THREE.Mesh(g.clerkBatGrip, darkGripMat);
    grip.position.set(0, 0.09, 0);
    const barrel = new THREE.Mesh(g.clerkBatBarrel, metalBatMat);
    barrel.position.set(0, 0.45, 0);
    const ring = new THREE.Mesh(g.clerkBatRing, accentBatMat);
    ring.position.set(0, 0.37, 0);
    const tip = new THREE.Mesh(g.clerkBatTip, metalBatMat);
    tip.position.set(0, 0.71, 0);
    bGrp.add(knob, grip, barrel, ring, tip);
    bGrp.position.set(0, -0.22, 0.04);
    bGrp.rotation.set(Math.PI * 0.36, 0, -0.18);
    armR.elbow.add(bGrp);
    clerkWeaponProp = bGrp;
  } else if (cust.kind === 'clerk' && cust.hasHammer !== false) {
    // 店員の正位置ピコハン風ヘビーハンマー（下がグリップ、上が赤い打撃ヘッド！）
    const hGrp = new THREE.Group();
    const shaft = new THREE.Mesh(
      g.clerkHammerShaft,
      new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.58 })
    );
    shaft.position.y = 0.16;
    const headDrum = new THREE.Mesh(
      g.clerkHammerHead,
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.34, metalness: 0.35 })
    );
    headDrum.rotation.x = Math.PI * 0.5;
    headDrum.position.set(0, 0.33, 0);
    const capMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.28, metalness: 0.55 });
    const capF = new THREE.Mesh(g.clerkHammerCap, capMat);
    capF.rotation.x = Math.PI * 0.5;
    capF.position.set(0, 0.33, 0.09);
    const capB = new THREE.Mesh(g.clerkHammerCap, capMat);
    capB.rotation.x = Math.PI * 0.5;
    capB.position.set(0, 0.33, -0.09);
    hGrp.add(shaft, headDrum, capF, capB);
    hGrp.position.set(0, -0.24, 0.05);
    hGrp.rotation.x = Math.PI * 0.42; // 肘が下に垂れていても前上にしっかり構える
    armR.elbow.add(hGrp);
    clerkWeaponProp = hGrp;
  } else if (cust.nuisanceType === 'jaywalker') {
    const stick = new THREE.Mesh(
      g.selfieStick,
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.8, roughness: 0.3 })
    );
    stick.rotation.x = -Math.PI * 0.35;
    stick.position.set(0, -0.14, 0.18);
    const phone = new THREE.Mesh(
      g.phoneProp,
      new THREE.MeshBasicMaterial({ color: '#7dd3fc' })
    );
    phone.position.set(0, -0.04, 0.36);
    phone.rotation.x = -0.35;
    armR.elbow.add(stick, phone);
  }

  let clerkCarryBox = null;
  if (cust.archetype === 'clerk') {
    clerkCarryBox = new THREE.Group();
    clerkCarryBox.position.set(0, 0.06, 0.34);
    clerkCarryBox.visible = false;
    const cbBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.24, 0.28),
      new THREE.MeshStandardMaterial({ color: '#c89b6a', roughness: 0.85 })
    );
    const cbTape = new THREE.Mesh(
      new THREE.BoxGeometry(0.37, 0.012, 0.055),
      new THREE.MeshStandardMaterial({ color: '#e6c99b', roughness: 0.56 })
    );
    cbTape.position.y = 0.121;
    clerkCarryBox.add(cbBody, cbTape);
    chest.add(clerkCarryBox);
  }

  return {
    root,
    rigScale,
    hips,
    spine,
    chest,
    neck,
    head,
    legL,
    legR,
    armL,
    armR,
    shadow,
    alertRing,
    basketProp,
    clerkCarryBox,
    clerkWeaponProp,
    faceMat,
    faceTex,
    koFaceTex,
    // Read this pose at impact and drive the same nodes from the simulation.
    ragdollNodes:{
      hips,spine,chest,head:neck,
      armL:armL.shoulder,foreL:armL.elbow,handL:armL.hand,
      armR:armR.shoulder,foreR:armR.elbow,handR:armR.hand,
      legL:legL.hip,shinL:legL.knee,shoeL:legL.shoe,
      legR:legR.hip,shinR:legR.knee,shoeR:legR.shoe,
    },
    disposables: [skinMat, shirtMat, pantsMat, shoeMat, hairMat, shadowMat, faceMat, faceTex, koFaceTex],
  };
}

// Physical rotations are local to their parent joints. The original shoes,
// clothing, hair and face remain attached to the same model during the fall.
export function applyPhysicalPose(rig,d,ground) {
  const p=d.parts,hip=p.hips.origin;
  rig.root.position.set(hip.x,ground,hip.z);
  rig.root.rotation.set(0,0,0);
  rig.hips.position.set(0,(hip.y-ground)/d.scale,0);
  rig.head.quaternion.identity();
  for(const name in rig.ragdollNodes)rig.ragdollNodes[name].quaternion.copy(p[name].local);
  if(rig.basketProp)rig.basketProp.visible=false;
  if(rig.alertRing)rig.alertRing.visible=false;
  rig.physical=true;
}

export function updateHumanRig(rig, cust) {
  if(rig.physical){
    rig.neck.quaternion.identity();
    for(const side of ['L','R']){
      rig['leg'+side].shoe.quaternion.identity();
      rig['arm'+side].hand.quaternion.identity();
    }
    rig.physical=false;
  }
  rig.root.position.set(cust.x, cust.y, cust.z);
  rig.root.rotation.set(0, cust.yaw, 0);

  const isKO = cust.state === 'launched';
  const targetFace = isKO ? rig.koFaceTex : rig.faceTex;
  if (rig.faceMat.map !== targetFace) {
    rig.faceMat.map = targetFace;
    rig.faceMat.needsUpdate = true;
  }

  // 買い物かごはレジ待ち中（カウンターに商品を置いた後）非表示
  if (rig.basketProp) {
    rig.basketProp.visible = !(cust.state === 'waiting' || cust.state === 'launched');
  }
  if (rig.clerkCarryBox) {
    rig.clerkCarryBox.visible = Boolean(cust.kind === 'clerk' && cust.carryingBox);
  }
  if (rig.clerkWeaponProp) {
    rig.clerkWeaponProp.visible = !(cust.carryingBox && !(cust.swingTimer > 0));
  }

  // 消滅フェード（最後の0.45秒はスッと小さくなって自然に退場）
  const hs = cust.heightScale || 1.0;
  if (isKO && cust.timer < 0.45) {
    const k = Math.max(0.05, cust.timer / 0.45);
    rig.rigScale.scale.setScalar(hs * (0.25 + 0.75 * k));
  } else {
    rig.rigScale.scale.setScalar(hs);
  }

  if (isKO) {
    if (rig.alertRing) rig.alertRing.visible = false;
    const t = cust.fallTime || 0;
    const side = cust.fallSide || 1;
    const style = cust.fallStyle || 'crumple';
    const sp = springOut(t);
    const e = smoothstep01(t / 0.34);

    if (style === 'launched') {
      rig.shadow.visible = false;
      rig.hips.position.set(0, 0.90, 0);
      rig.hips.rotation.set(cust.rotX, 0, cust.rotZ);
      const flail = Math.sin(t * 20);
      rig.spine.rotation.set(-0.25, 0, 0);
      rig.chest.rotation.set(0, flail * 0.25, 0);
      rig.head.rotation.set(-0.3, 0, flail * 0.2);
      rig.legL.hip.rotation.set(flail * 0.7, 0, 0.2);
      rig.legR.hip.rotation.set(-flail * 0.7, 0, -0.2);
      rig.legL.knee.rotation.set(0.6 + flail * 0.3, 0, 0);
      rig.legR.knee.rotation.set(0.6 - flail * 0.3, 0, 0);
      rig.armL.shoulder.rotation.set(-1.6 + flail * 0.5, 0, 0.85);
      rig.armR.shoulder.rotation.set(-1.6 - flail * 0.5, 0, -0.85);
      rig.armL.elbow.rotation.set(-0.5, 0, 0);
      rig.armR.elbow.rotation.set(-0.5, 0, 0);
      return;
    }

    // 接地型ラグドール（床に影を広げたまま残す）
    rig.shadow.visible = true;
    const bounce = t > 0.26 && t < 0.52 ? Math.sin(((t - 0.26) / 0.26) * Math.PI) * 0.065 : 0;

    if (style === 'crumple') {
      // その場で膝からグニャッと崩れ落ちる脱力ダウン！
      rig.shadow.scale.set(1.35, 1.35, 1);
      rig.hips.position.set(0, lerp(0.90, 0.16, e) + bounce * 0.6, 0);
      rig.hips.rotation.set(lerp(0, 0.24, sp), 0, lerp(0, side * 0.34, sp));
      rig.spine.rotation.set(lerp(0, 1.02, sp), lerp(0, side * 0.22, e), lerp(0, -side * 0.24, e));
      rig.chest.rotation.set(lerp(0, 0.22, e), 0, lerp(0, side * 0.18, e));
      rig.head.rotation.set(lerp(0, 0.68, sp), lerp(0, side * 0.38, e), lerp(0, -side * 0.25, e));
      rig.legL.hip.rotation.set(lerp(0, -1.52, sp), 0, lerp(0, 0.22, e));
      rig.legR.hip.rotation.set(lerp(0, -1.36, sp), 0, lerp(0, -0.34, e));
      rig.legL.knee.rotation.set(lerp(0, 1.98, sp), 0, 0);
      rig.legR.knee.rotation.set(lerp(0, 1.65, sp), 0, 0);
      rig.armL.shoulder.rotation.set(lerp(0, -0.25, e), 0, lerp(0, 0.92, sp));
      rig.armR.shoulder.rotation.set(lerp(0, -0.62, e), 0, lerp(0, -1.08, sp));
      rig.armL.elbow.rotation.set(lerp(0, -0.65, e), 0, 0);
      rig.armR.elbow.rotation.set(lerp(0, -0.45, e), 0, 0);
    } else if (style === 'fall_back') {
      // 後ろへ仰け反りバタンと大の字ダウン（かかとまで床へ自然に接地）
      rig.shadow.scale.set(1.25, 2.0, 1);
      rig.hips.position.set(0, lerp(0.90, 0.13, e) + bounce, 0);
      rig.hips.rotation.set(lerp(0, -Math.PI * 0.49, sp), 0, lerp(0, side * 0.08, e));
      rig.spine.rotation.set(lerp(0, 0.06, e), 0, lerp(0, -side * 0.08, e));
      rig.chest.rotation.set(0, 0, 0);
      rig.head.rotation.set(lerp(0, -0.22, sp), lerp(0, side * 0.48, e), 0);
      rig.legL.hip.rotation.set(lerp(0, -0.06, sp), 0, lerp(0, 0.22, e));
      rig.legR.hip.rotation.set(lerp(0, -0.14, sp), 0, lerp(0, -0.26, e));
      rig.legL.knee.rotation.set(lerp(0, 0.22, sp), 0, 0);
      rig.legR.knee.rotation.set(lerp(0, 0.36, sp), 0, 0);
      rig.armL.shoulder.rotation.set(lerp(0, -0.22, e), 0, lerp(0, 1.32, sp));
      rig.armR.shoulder.rotation.set(lerp(0, -0.48, e), 0, lerp(0, -1.42, sp));
      rig.armL.elbow.rotation.set(lerp(0, -0.35, e), 0, 0);
      rig.armR.elbow.rotation.set(lerp(0, -0.52, e), 0, 0);
    } else if (style === 'flop_side') {
      // 横向きにグニャリと折れ曲がって倒れる
      rig.shadow.scale.set(1.65, 1.45, 1);
      rig.hips.position.set(0, lerp(0.90, 0.18, e) + bounce * 0.7, 0);
      rig.hips.rotation.set(lerp(0, 0.12, e), 0, lerp(0, side * 1.46, sp));
      rig.spine.rotation.set(lerp(0, 0.28, e), 0, lerp(0, -side * 0.30, sp));
      rig.chest.rotation.set(lerp(0, 0.18, e), lerp(0, side * 0.22, e), 0);
      rig.head.rotation.set(lerp(0, 0.25, e), lerp(0, -side * 0.35, e), lerp(0, -side * 0.32, sp));
      rig.legL.hip.rotation.set(lerp(0, side > 0 ? -0.78 : -0.25, sp), 0, 0.12);
      rig.legR.hip.rotation.set(lerp(0, side > 0 ? -0.25 : -0.78, sp), 0, -0.12);
      rig.legL.knee.rotation.set(lerp(0, 1.28, sp), 0, 0);
      rig.legR.knee.rotation.set(lerp(0, 0.68, sp), 0, 0);
      rig.armL.shoulder.rotation.set(lerp(0, -0.92, sp), 0, lerp(0, 0.45, e));
      rig.armR.shoulder.rotation.set(lerp(0, -0.38, e), 0, lerp(0, -0.95, sp));
      rig.armL.elbow.rotation.set(lerp(0, -0.82, sp), 0, 0);
      rig.armR.elbow.rotation.set(lerp(0, -0.42, e), 0, 0);
    } else {
      // spin_drop: クルッとよろめいてうつ伏せダウン
      if (t < 0.38) {
        const k = t / 0.38;
        rig.hips.position.set(0, lerp(0.90, 0.56, k), 0);
        rig.hips.rotation.set(lerp(0, 0.42, k), 0, lerp(0, side * 0.22, k));
        rig.spine.rotation.set(-0.22, 0, 0);
        rig.armL.shoulder.rotation.set(-0.4, 0, 1.15);
        rig.armR.shoulder.rotation.set(-0.4, 0, -1.15);
        rig.legL.knee.rotation.set(0.55, 0, 0);
        rig.legR.knee.rotation.set(0.45, 0, 0);
      } else {
        const k2 = springOut(t - 0.38);
        const e2 = smoothstep01((t - 0.38) / 0.28);
        rig.hips.position.set(0, lerp(0.56, 0.14, e2) + bounce * 0.6, 0);
        rig.hips.rotation.set(lerp(0.42, Math.PI * 0.47, k2), 0, lerp(side * 0.22, side * 0.10, e2));
        rig.spine.rotation.set(lerp(-0.22, -0.10, e2), 0, lerp(0, side * 0.15, e2));
        rig.head.rotation.set(lerp(0, -0.15, e2), lerp(0, side * 0.95, k2), 0);
        rig.legL.hip.rotation.set(lerp(0, 0.12, e2), 0, 0.18);
        rig.legR.hip.rotation.set(lerp(0, 0.08, e2), 0, -0.26);
        rig.legL.knee.rotation.set(lerp(0.55, 0.62, k2), 0, 0);
        rig.legR.knee.rotation.set(lerp(0.45, 0.32, k2), 0, 0);
        rig.armL.shoulder.rotation.set(lerp(-0.4, -2.35, k2), 0, 0.55);
        rig.armR.shoulder.rotation.set(lerp(-0.4, -1.95, k2), 0, -0.78);
        rig.armL.elbow.rotation.set(-0.45, 0, 0);
        rig.armR.elbow.rotation.set(-0.72, 0, 0);
      }
    }
    return;
  }

  // 通常生存状態
  rig.shadow.visible = true;
  rig.shadow.scale.set(1, 1, 1);
  if (rig.alertRing) {
    rig.alertRing.visible = true;
    const s = 0.92 + 0.14 * Math.sin(cust.animTime * 9.5);
    rig.alertRing.scale.set(s, s, 1);
  }
  rig.hips.rotation.set(0, 0, 0);
  rig.spine.rotation.set(0, 0, 0);
  rig.chest.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);

  const walking =
    cust.state === 'entering' ||
    cust.state === 'to_register' ||
    cust.state === 'leaving' ||
    cust.state === 'to_target' ||
    cust.state === 'escaping' ||
    cust.state === 'chase_nuisance' ||
    cust.state === 'to_mess' ||
    cust.state === 'to_supply' ||
    cust.state === 'to_restock';

  if (cust.state === 'breaching') {
    const ph = cust.animTime * 12;
    rig.shadow.visible = cust.breachType === 'wall';
    if (cust.breachType === 'ceiling') {
      // 天井からダイブ落下中！
      rig.hips.position.set(0, 0.90, 0);
      rig.spine.rotation.set(-0.22, 0, Math.sin(ph) * 0.1);
      rig.legL.hip.rotation.set(-0.55 + Math.sin(ph) * 0.2, 0, 0.18);
      rig.legR.hip.rotation.set(-0.35 - Math.sin(ph) * 0.2, 0, -0.18);
      rig.legL.knee.rotation.set(0.85, 0, 0);
      rig.legR.knee.rotation.set(0.70, 0, 0);
      rig.armL.shoulder.rotation.set(-2.35, 0, 0.45);
      rig.armR.shoulder.rotation.set(-2.25, 0, -0.45);
      rig.armL.elbow.rotation.set(-0.25, 0, 0);
      rig.armR.elbow.rotation.set(-0.25, 0, 0);
    } else {
      // 壁ぶち抜きショルダータックル突進！
      rig.hips.position.set(0, 0.84 + Math.abs(Math.sin(ph)) * 0.04, 0);
      rig.spine.rotation.set(0.45, -0.22, 0);
      rig.head.rotation.set(-0.25, 0.15, 0);
      rig.legL.hip.rotation.set(Math.sin(ph) * 0.72, 0, 0);
      rig.legR.hip.rotation.set(-Math.sin(ph) * 0.72, 0, 0);
      rig.legL.knee.rotation.set(Math.max(0, -Math.sin(ph)) * 0.8, 0, 0);
      rig.legR.knee.rotation.set(Math.max(0, Math.sin(ph)) * 0.8, 0, 0);
      rig.armL.shoulder.rotation.set(-1.35, 0, 0.35);
      rig.armR.shoulder.rotation.set(-0.95, 0, -0.65);
      rig.armL.elbow.rotation.set(-1.25, 0, 0);
      rig.armR.elbow.rotation.set(-1.45, 0, 0);
    }
  } else if (walking) {
    const ph = cust.animTime * 8.6;
    const legSwing = Math.sin(ph) * 0.48;
    const kneeL = Math.max(0, -Math.sin(ph - 0.5)) * 0.64;
    const kneeR = Math.max(0, -Math.sin(ph + Math.PI - 0.5)) * 0.64;
    rig.hips.position.set(0, 0.90 + Math.abs(Math.sin(ph)) * 0.028, 0);
    rig.spine.rotation.set(0.055, Math.sin(ph) * 0.06, 0);
    rig.legL.hip.rotation.set(legSwing, 0, 0);
    rig.legR.hip.rotation.set(-legSwing, 0, 0);
    rig.legL.knee.rotation.set(kneeL, 0, 0);
    rig.legR.knee.rotation.set(kneeR, 0, 0);
    rig.armL.shoulder.rotation.set(-legSwing * 0.65, 0, 0.08);
    rig.armR.shoulder.rotation.set(cust.kind === 'normal' ? -0.35 : legSwing * 0.65, 0, -0.08);
    rig.armL.elbow.rotation.set(-0.28 - Math.max(0, -legSwing) * 0.35, 0, 0);
    rig.armR.elbow.rotation.set(cust.kind === 'normal' ? -0.68 : -0.28 - Math.max(0, legSwing) * 0.35, 0, 0);
  } else if (cust.state === 'acting') {
    const ph = cust.animTime * 9.5;
    rig.hips.position.set(0, 0.90 + Math.sin(ph * 0.5) * 0.015, 0);
    rig.legL.hip.rotation.set(0, 0, 0.06);
    rig.legR.hip.rotation.set(0, 0, -0.06);
    rig.legL.knee.rotation.set(0.08, 0, 0);
    rig.legR.knee.rotation.set(0.08, 0, 0);
    if (cust.nuisanceType === 'smoker') {
      rig.armR.shoulder.rotation.set(-1.15 + Math.sin(ph * 0.35) * 0.2, 0, -0.18);
      rig.armR.elbow.rotation.set(-1.25, 0, 0);
      rig.armL.shoulder.rotation.set(-0.1, 0, 0.14);
      rig.armL.elbow.rotation.set(-0.4, 0, 0);
    } else if (cust.nuisanceType === 'graffiti') {
      rig.armR.shoulder.rotation.set(-1.25 + Math.sin(ph) * 0.25, Math.cos(ph * 0.8) * 0.25, -0.18);
      rig.armR.elbow.rotation.set(-0.45, 0, 0);
      rig.armL.shoulder.rotation.set(-0.1, 0, 0.12);
      rig.armL.elbow.rotation.set(-0.3, 0, 0);
    } else if (cust.nuisanceType === 'squatter') {
      // ヤンキー座り（うんこ座り）！
      rig.hips.position.set(0, 0.44 + Math.sin(ph * 0.25) * 0.015, 0);
      rig.spine.rotation.set(0.42, 0, Math.sin(ph * 0.22) * 0.05);
      rig.head.rotation.set(-0.28, 0, 0);
      rig.legL.hip.rotation.set(-1.62, 0, 0.36);
      rig.legR.hip.rotation.set(-1.62, 0, -0.36);
      rig.legL.knee.rotation.set(1.96, 0, 0);
      rig.legR.knee.rotation.set(1.96, 0, 0);
      rig.armL.shoulder.rotation.set(-0.92, 0, 0.18);
      rig.armR.shoulder.rotation.set(-0.92, 0, -0.18);
      rig.armL.elbow.rotation.set(-1.15, 0, 0);
      rig.armR.elbow.rotation.set(-1.15, 0, 0);
    } else if (cust.nuisanceType === 'drunk') {
      const sway = Math.sin(cust.animTime * 2.5);
      rig.hips.position.set(0, 0.88, 0);
      rig.hips.rotation.set(0, 0, sway * 0.18);
      rig.spine.rotation.set(0.08, sway * 0.22, Math.sin(cust.animTime * 2.5 + 0.6) * 0.22);
      rig.head.rotation.set(0.12, -sway * 0.35, -sway * 0.16);
      rig.armR.shoulder.rotation.set(-1.65 + Math.sin(ph * 0.5) * 0.3, 0, -0.45);
      rig.armR.elbow.rotation.set(-0.55, 0, 0);
      rig.armL.shoulder.rotation.set(-0.4, 0, 0.48 + sway * 0.2);
      rig.armL.elbow.rotation.set(-0.45, 0, 0);
    } else if (cust.nuisanceType === 'boombox') {
      const beat = Math.abs(Math.sin(cust.animTime * 7.2));
      rig.hips.position.set(0, 0.86 + beat * 0.08, 0);
      rig.spine.rotation.set(beat * 0.1, Math.sin(cust.animTime * 3.6) * 0.16, 0);
      rig.legL.knee.rotation.set(0.18 * (1 - beat), 0, 0);
      rig.legR.knee.rotation.set(0.18 * (1 - beat), 0, 0);
      rig.armR.shoulder.rotation.set(-1.1, 0, -0.22);
      rig.armR.elbow.rotation.set(-1.15, 0, 0);
      rig.armL.shoulder.rotation.set(-2.1 + beat * 0.6, 0, 0.35);
      rig.armL.elbow.rotation.set(-0.55, 0, 0);
    } else if (cust.nuisanceType === 'car_kicker') {
      const kick = Math.max(0, Math.sin(cust.animTime * 5.2));
      rig.spine.rotation.set(-0.18 * kick, 0, 0);
      rig.legR.hip.rotation.set(-1.28 * kick, 0, -0.05);
      rig.legR.knee.rotation.set(0.28 + 0.3 * (1 - kick), 0, 0);
      rig.legL.hip.rotation.set(0.12 * kick, 0, 0.1);
      rig.armL.shoulder.rotation.set(0.45 * kick, 0, 0.45);
      rig.armR.shoulder.rotation.set(0.45 * kick, 0, -0.45);
    } else if (cust.nuisanceType === 'jaywalker') {
      const d = Math.sin(cust.animTime * 7.5);
      rig.hips.position.set(0, 0.88 + Math.abs(d) * 0.07, 0);
      rig.hips.rotation.set(0, d * 0.28, d * 0.12);
      rig.spine.rotation.set(0.05, -d * 0.35, -d * 0.1);
      rig.armL.shoulder.rotation.set(-1.8 + d * 0.8, 0, 0.65);
      rig.armL.elbow.rotation.set(-0.5, 0, 0);
      rig.armR.shoulder.rotation.set(-1.35, 0, -0.25);
      rig.armR.elbow.rotation.set(-0.25, 0, 0);
      rig.legL.knee.rotation.set(Math.max(0, d) * 0.45, 0, 0);
      rig.legR.knee.rotation.set(Math.max(0, -d) * 0.45, 0, 0);
    } else if (cust.nuisanceType === 'fireworks') {
      rig.armR.shoulder.rotation.set(-1.9 + Math.sin(ph * 0.4) * 0.12, 0, -0.15);
      rig.armR.elbow.rotation.set(-0.25, 0, 0);
      rig.armL.shoulder.rotation.set(-0.35, 0, 0.22);
      rig.armL.elbow.rotation.set(-0.5, 0, 0);
    } else if (cust.nuisanceType === 'litterer') {
      const toss = Math.sin(ph * 0.55);
      rig.armR.shoulder.rotation.set(-0.85 - toss * 0.65, 0, -0.18);
      rig.armR.elbow.rotation.set(-0.35, 0, 0);
    } else {
      rig.spine.rotation.set(0.18, Math.sin(ph * 0.5) * 0.14, 0);
      rig.armL.shoulder.rotation.set(-0.9 + Math.sin(ph) * 0.45, 0, 0.15);
      rig.armR.shoulder.rotation.set(-0.9 - Math.sin(ph) * 0.45, 0, -0.15);
      rig.armL.elbow.rotation.set(-0.55, 0, 0);
      rig.armR.elbow.rotation.set(-0.55, 0, 0);
    }
  } else {
    // 待機・レジ待ち・カウンター商品置きモーション
    const breathe = Math.sin(cust.animTime * 2.4) * 0.014;
    rig.hips.position.set(0, 0.90, 0);
    rig.spine.rotation.set(breathe, 0, 0);
    rig.legL.hip.rotation.set(0, 0, 0.03);
    rig.legR.hip.rotation.set(0, 0, -0.03);
    rig.legL.knee.rotation.set(0.03, 0, 0);
    rig.legR.knee.rotation.set(0.03, 0, 0);
    if (cust.placeTimer > 0) {
      const k = Math.sin((cust.placeTimer / 0.55) * Math.PI);
      rig.spine.rotation.set(0.12 * k, 0, 0);
      rig.armR.shoulder.rotation.set(-1.12 * k, 0, -0.08);
      rig.armR.elbow.rotation.set(-0.42 * k, 0, 0);
      rig.armL.shoulder.rotation.set(-0.22 * k, 0, 0.1);
      rig.armL.elbow.rotation.set(-0.35 * k, 0, 0);
    } else {
      rig.armL.shoulder.rotation.set(-0.04, 0, 0.08);
      rig.armR.shoulder.rotation.set(cust.kind === 'normal' ? -0.18 : -0.04, 0, -0.08);
      rig.armL.elbow.rotation.set(-0.18, 0, 0);
      rig.armR.elbow.rotation.set(-0.24, 0, 0);
    }
  }

  // AI店員のハンマー豪快振り下ろし / 金属バット水平フルスイング / 補充箱抱えポーズ
  if (cust.kind === 'clerk' && cust.swingTimer > 0) {
    if (cust.weapon === 'bat') {
      const p = 1 - Math.min(1, cust.swingTimer / 0.34);
      if (p < 0.26) {
        const k = p / 0.26;
        rig.spine.rotation.set(0.06, -0.55 * k, 0);
        rig.armR.shoulder.rotation.set(-1.15, -0.65 * k, -0.55 * k);
        rig.armR.elbow.rotation.set(-0.35, 0, 0);
        rig.armL.shoulder.rotation.set(-0.75 * k, 0.35 * k, 0.2);
      } else {
        const k = Math.min(1, (p - 0.26) / 0.74);
        const s = Math.sin(k * Math.PI * 0.5);
        rig.spine.rotation.set(0.08, -0.55 + s * 1.40, 0);
        rig.armR.shoulder.rotation.set(-1.22, -0.65 + s * 1.80, -0.55 + s * 0.38);
        rig.armR.elbow.rotation.set(-0.22, 0, 0);
        rig.armL.shoulder.rotation.set(-0.95, 0.35 - s * 0.45, 0.12);
      }
    } else {
      const p = 1 - Math.min(1, cust.swingTimer / 0.30);
      const swing = p < 0.28 ? -p / 0.28 : Math.sin(((p - 0.28) / 0.72) * Math.PI);
      rig.spine.rotation.x = 0.22 * swing;
      rig.armR.shoulder.rotation.set(-1.9 + swing * 1.45, 0, -0.12);
      rig.armR.elbow.rotation.set(-0.35 + swing * 0.2, 0, 0);
    }
  } else if (cust.kind === 'clerk' && cust.carryingBox) {
    rig.armL.shoulder.rotation.set(-0.82, 0, 0.32);
    rig.armR.shoulder.rotation.set(-0.82, 0, -0.32);
    rig.armL.elbow.rotation.set(-0.88, 0, 0);
    rig.armR.elbow.rotation.set(-0.88, 0, 0);
  }
}

export function disposeHumanRig(rig) {
  if (!rig) return;
  for (const d of rig.disposables || []) {
    if (d && d.dispose) d.dispose();
  }
}
