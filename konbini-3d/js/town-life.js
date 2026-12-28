/**
 * 僕、アルバイトォォ！3D — 「生きた街」交通・通行人・西武新宿線モジュール（v3.4.0）
 * 歩道を歩く通行人（44人）・幹線道路を左側通行する一般車（28台）・
 * 西武新宿線の黄色い6両電車（2編成=12両）を、わずか17個の InstancedMesh で描画する。
 * DOM / WebGL 非依存のポリライン連結・サンプリング関数をエクスポートし、単体テスト可能。
 */

// 実在 GSI 美原小学校前通り（弥生町歩道橋東 〜 ミニストップ前 〜 美原小学校 〜 病院 〜 マンション東）
export const HERO_AVENUE_ROUTE = [
  [-192.2, -42.6], [-166.7, -31.6], [-152.1, -25.9], [-116.1, -10.1],
  [-104.5, -5.2], [-63.2, 8.1], [-38.9, 13.7], [-22.0, 16.6],
  [-4.0, 17.8], [0.7, 17.6], [11.4, 18.5], [64.7, 18.7],
  [108.5, 19.1], [114.7, 19.0], [179.4, 18.5], [206.2, 18.3],
  [395.6, 15.8], [427.1, 15.5], [454.9, 14.9],
];

// 実在 GSI 西武新宿線（所沢側 〜 新所沢駅(-225,-439) 〜 航空公園駅(-1059,505) 〜 狭山側）
export const SEIBU_SHINJUKU_ROUTE = [
  [1035, -1888], [883, -1704], [766, -1572], [306, -1055],
  [-67, -632], [-148, -539], [-286, -380], [-424, -222],
  [-652, 33], [-901, 317], [-967, 396], [-1104, 551],
  [-1389, 869], [-1588, 1094], [-1675, 1188], [-1737, 1236],
  [-1778, 1260], [-2040, 1323],
];

const SEIBU_STATIONS = [
  [-225, -439], // 新所沢駅
  [-1059, 505], // 航空公園駅
];

const PED_JACKET_COLORS = [
  '#1e3a5f', '#475569', '#78716c', '#7f1d1d',
  '#365314', '#cbd5e1', '#312e81', '#92400e',
];
const PED_HAIR_COLORS = ['#18181b', '#27272a', '#3b261c', '#52525b'];
const CAR_COLORS = [
  '#f1f5f9', '#cbd5e1', '#1e293b', '#334155',
  '#991b1b', '#1e3a5f', '#d6d3d1', '#3f6212',
];

/**
 * 端点が近いポリライン同士を貪欲に連結し、長い順に返す。
 */
export function chainPolylines(lines, eps = 5.0) {
  const segs = (lines || [])
    .filter((pts) => Array.isArray(pts) && pts.length >= 2)
    .map((pts) => pts.map((p) => [p[0], p[1]]));

  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const a = segs[i];
        const b = segs[j];
        const a0 = a[0];
        const a1 = a[a.length - 1];
        const b0 = b[0];
        const b1 = b[b.length - 1];
        const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d(a1, b0) <= eps) {
          segs[i] = a.concat(b.slice(1));
          segs.splice(j, 1);
          changed = true;
          break;
        }
        if (d(a1, b1) <= eps) {
          segs[i] = a.concat(b.slice(0, -1).reverse());
          segs.splice(j, 1);
          changed = true;
          break;
        }
        if (d(a0, b1) <= eps) {
          segs[i] = b.concat(a.slice(1));
          segs.splice(j, 1);
          changed = true;
          break;
        }
        if (d(a0, b0) <= eps) {
          segs[i] = b.slice(1).reverse().concat(a);
          segs.splice(j, 1);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }

  return segs
    .map((pts) => {
      let len = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      }
      return { pts, len };
    })
    .sort((a, b) => b.len - a.len);
}

/**
 * ポリラインの累積距離テーブルを作成
 */
export function buildPolylineTable(pts) {
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    totalLen += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    cumLen.push(totalLen);
  }
  return { pts, cumLen, totalLen };
}

/**
 * 距離 dist 上の座標・進行方向単位ベクトル(ux,uz)・日本式左側法線(lx,lz)=(uz,-ux)を返す。
 */
export function samplePolyline(table, dist, reverse = false) {
  const { pts, cumLen, totalLen } = table;
  if (!pts || pts.length < 2 || totalLen <= 1e-6) {
    return { x: 0, z: 0, ux: 1, uz: 0, lx: 0, lz: -1 };
  }
  const clamped = Math.max(0, Math.min(totalLen, dist));
  const target = reverse ? totalLen - clamped : clamped;

  let idx = 0;
  while (idx < pts.length - 2 && cumLen[idx + 1] < target) idx++;

  const segStart = cumLen[idx];
  const segLen = Math.max(1e-6, cumLen[idx + 1] - segStart);
  const t = Math.max(0, Math.min(1, (target - segStart) / segLen));

  const p0 = pts[idx];
  const p1 = pts[idx + 1];
  const x = p0[0] + (p1[0] - p0[0]) * t;
  const z = p0[1] + (p1[1] - p0[1]) * t;

  let ux = (p1[0] - p0[0]) / segLen;
  let uz = (p1[1] - p0[1]) / segLen;
  if (reverse) {
    ux = -ux;
    uz = -uz;
  }
  // Right-handed Y-up: up(0,1,0) × u(ux,0,uz) = (uz, 0, -ux) -> left side of travel
  const lx = uz;
  const lz = -ux;
  return { x, z, ux, uz, lx, lz };
}

function mergeBoxes(THREE, specs) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const pA = unit.attributes.position;
  const nA = unit.attributes.normal;
  const uA = unit.attributes.uv;
  const iA = unit.index;

  for (const s of specs) {
    const start = pos.length / 3;
    for (let i = 0; i < pA.count; i++) {
      pos.push(
        pA.getX(i) * s.w + s.x,
        pA.getY(i) * s.h + s.y,
        pA.getZ(i) * s.d + s.z
      );
      nor.push(nA.getX(i), nA.getY(i), nA.getZ(i));
      uv.push(uA.getX(i), uA.getY(i));
    }
    for (let i = 0; i < iA.count; i++) {
      idx.push(start + iA.getX(i));
    }
  }
  unit.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function overlapsHeroAvenue(pts) {
  const mid = pts[Math.floor(pts.length * 0.5)];
  let minD = Infinity;
  for (const hp of HERO_AVENUE_ROUTE) {
    const d = Math.hypot(mid[0] - hp[0], mid[1] - hp[1]);
    if (d < minD) minD = d;
  }
  return minD < 28;
}

function makeInstanced(THREE, geo, mat, count, name, parent) {
  const im = new THREE.InstancedMesh(geo, mat, count);
  im.name = name;
  im.frustumCulled = false;
  im.count = count;
  parent.add(im);
  return im;
}

/**
 * 通行人・一般車・西武新宿線6両電車のInstancedMesh管理を生成
 */
export function createTownLife(THREE, parent, getGroundY) {
  const group = new THREE.Group();
  group.name = 'mihara_town_life';
  parent.add(group);

  const rand = seededRand(20261228);
  const heroTable = buildPolylineTable(HERO_AVENUE_ROUTE);
  const railTable = buildPolylineTable(SEIBU_SHINJUKU_ROUTE);
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // ---------------- A. 通行人（44人 / 8 InstancedMesh） ----------------
  const PED_COUNT = 44;
  const pedGeoTorso = new THREE.BoxGeometry(0.42, 0.58, 0.24);
  const pedGeoHead = new THREE.SphereGeometry(0.145, 8, 7);
  const pedGeoHair = new THREE.SphereGeometry(0.155, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const pedGeoLeg = new THREE.BoxGeometry(0.13, 0.72, 0.14);
  pedGeoLeg.translate(0, -0.36, 0);
  const pedGeoArm = new THREE.BoxGeometry(0.11, 0.56, 0.12);
  pedGeoArm.translate(0, -0.28, 0);
  const pedGeoShadow = new THREE.CircleGeometry(0.32, 10);
  pedGeoShadow.rotateX(-Math.PI * 0.5);

  const pedTorsoMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82, metalness: 0.0 });
  const pedSkinMat = new THREE.MeshStandardMaterial({ color: '#f1c7a6', roughness: 0.78, metalness: 0.0 });
  const pedHairMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.0 });
  const pedPantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.88, metalness: 0.0 });
  const pedShadowMat = new THREE.MeshBasicMaterial({ color: '#05080f', transparent: true, opacity: 0.34, depthWrite: false });

  const pedMeshes = {
    torso: makeInstanced(THREE, pedGeoTorso, pedTorsoMat, PED_COUNT, 'life_ped_torso', group),
    head: makeInstanced(THREE, pedGeoHead, pedSkinMat, PED_COUNT, 'life_ped_head', group),
    hair: makeInstanced(THREE, pedGeoHair, pedHairMat, PED_COUNT, 'life_ped_hair', group),
    legL: makeInstanced(THREE, pedGeoLeg, pedPantsMat, PED_COUNT, 'life_ped_leg_l', group),
    legR: makeInstanced(THREE, pedGeoLeg, pedPantsMat, PED_COUNT, 'life_ped_leg_r', group),
    armL: makeInstanced(THREE, pedGeoArm, pedTorsoMat, PED_COUNT, 'life_ped_arm_l', group),
    armR: makeInstanced(THREE, pedGeoArm, pedTorsoMat, PED_COUNT, 'life_ped_arm_r', group),
    shadow: makeInstanced(THREE, pedGeoShadow, pedShadowMat, PED_COUNT, 'life_ped_shadow', group),
  };

  for (let i = 0; i < PED_COUNT; i++) {
    colorTmp.set(PED_JACKET_COLORS[Math.floor(rand() * PED_JACKET_COLORS.length)]);
    pedMeshes.torso.setColorAt(i, colorTmp);
    pedMeshes.armL.setColorAt(i, colorTmp);
    pedMeshes.armR.setColorAt(i, colorTmp);
    colorTmp.set(PED_HAIR_COLORS[Math.floor(rand() * PED_HAIR_COLORS.length)]);
    pedMeshes.hair.setColorAt(i, colorTmp);
  }
  if (pedMeshes.torso.instanceColor) pedMeshes.torso.instanceColor.needsUpdate = true;
  if (pedMeshes.armL.instanceColor) pedMeshes.armL.instanceColor.needsUpdate = true;
  if (pedMeshes.armR.instanceColor) pedMeshes.armR.instanceColor.needsUpdate = true;
  if (pedMeshes.hair.instanceColor) pedMeshes.hair.instanceColor.needsUpdate = true;

  const peds = [];
  const spawnPedsOnRoutes = (routes) => {
    peds.length = 0;
    const heroCount = 24;
    for (let i = 0; i < PED_COUNT; i++) {
      const useHero = i < heroCount || routes.length === 0;
      const route = useHero ? heroTable : routes[(i - heroCount) % routes.length];
      const frac = useHero ? ((i + 0.35) / heroCount) : rand();
      const side = (i % 2 === 0) ? 1 : -1;
      const jitter = (rand() - 0.5) * 0.8; // [-0.4, +0.4]
      peds.push({
        route,
        dist: Math.max(4, Math.min(route.totalLen - 4, frac * route.totalLen)),
        dir: rand() < 0.5 ? 1 : -1,
        speed: 1.1 + rand() * 0.45,
        latOffset: side * (6.75 + jitter),
        heightScale: 0.88 + rand() * 0.20,
        phase: rand() * Math.PI * 2,
      });
    }
  };
  spawnPedsOnRoutes([]);

  // ---------------- B. 一般車（28台 / 6 InstancedMesh：ミラー・グリル・ナンバープレート・接地影付き！） ----------------
  const CAR_COUNT = 28;
  const carBodyGeo = mergeBoxes(THREE, [
    { x: 0, y: 0.56, z: 0.0, w: 1.72, h: 0.62, d: 4.20 },
    { x: 0, y: 0.64, z: 1.38, w: 1.62, h: 0.46, d: 1.18 },
    { x: 0, y: 0.38, z: 2.12, w: 1.66, h: 0.24, d: 0.14 },
    { x: 0, y: 0.38, z: -2.12, w: 1.66, h: 0.24, d: 0.14 },
    // サイドミラー（左右）
    { x: -0.96, y: 0.94, z: 0.58, w: 0.20, h: 0.12, d: 0.16 },
    { x: 0.96, y: 0.94, z: 0.58, w: 0.20, h: 0.12, d: 0.16 },
    // ドアハンドル（左右前後）
    { x: -0.875, y: 0.78, z: 0.05, w: 0.03, h: 0.05, d: 0.18 },
    { x: 0.875, y: 0.78, z: 0.05, w: 0.03, h: 0.05, d: 0.18 },
    { x: -0.875, y: 0.78, z: -0.78, w: 0.03, h: 0.05, d: 0.18 },
    { x: 0.875, y: 0.78, z: -0.78, w: 0.03, h: 0.05, d: 0.18 },
  ]);
  const carCabinGeo = mergeBoxes(THREE, [
    { x: 0, y: 1.12, z: -0.22, w: 1.48, h: 0.56, d: 2.15 },
    // フロントグリル
    { x: 0, y: 0.52, z: 2.15, w: 0.86, h: 0.18, d: 0.06 },
  ]);
  const carWheelsGeo = mergeBoxes(THREE, [
    { x: -0.82, y: 0.31, z: 1.24, w: 0.22, h: 0.62, d: 0.62 },
    { x: 0.82, y: 0.31, z: 1.24, w: 0.22, h: 0.62, d: 0.62 },
    { x: -0.82, y: 0.31, z: -1.24, w: 0.22, h: 0.62, d: 0.62 },
    { x: 0.82, y: 0.31, z: -1.24, w: 0.22, h: 0.62, d: 0.62 },
  ]);
  const carHeadGeo = mergeBoxes(THREE, [
    { x: -0.60, y: 0.58, z: 2.13, w: 0.34, h: 0.16, d: 0.08 },
    { x: 0.60, y: 0.58, z: 2.13, w: 0.34, h: 0.16, d: 0.08 },
    // 前後ナンバープレート（白板）
    { x: 0, y: 0.34, z: 2.20, w: 0.36, h: 0.16, d: 0.03 },
    { x: 0, y: 0.36, z: -2.20, w: 0.36, h: 0.16, d: 0.03 },
  ]);
  const carTailGeo = mergeBoxes(THREE, [
    { x: -0.62, y: 0.62, z: -2.13, w: 0.36, h: 0.16, d: 0.08 },
    { x: 0.62, y: 0.62, z: -2.13, w: 0.36, h: 0.16, d: 0.08 },
  ]);
  const carShadowGeo = new THREE.PlaneGeometry(2.55, 5.15);
  carShadowGeo.rotateX(-Math.PI * 0.5);

  const carBodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.24,
    metalness: 0.54,
    envMapIntensity: 1.35,
  });
  const carCabinMat = new THREE.MeshStandardMaterial({
    color: '#182538',
    roughness: 0.08,
    metalness: 0.88,
    envMapIntensity: 1.5,
  });
  const carWheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.88, metalness: 0.1 });
  const carHeadMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
  const carTailMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const carShadowMat = new THREE.MeshBasicMaterial({ color: '#05080f', transparent: true, opacity: 0.42, depthWrite: false });

  const carMeshes = {
    body: makeInstanced(THREE, carBodyGeo, carBodyMat, CAR_COUNT, 'life_car_body', group),
    cabin: makeInstanced(THREE, carCabinGeo, carCabinMat, CAR_COUNT, 'life_car_cabin', group),
    wheels: makeInstanced(THREE, carWheelsGeo, carWheelMat, CAR_COUNT, 'life_car_wheels', group),
    head: makeInstanced(THREE, carHeadGeo, carHeadMat, CAR_COUNT, 'life_car_headlights', group),
    tail: makeInstanced(THREE, carTailGeo, carTailMat, CAR_COUNT, 'life_car_taillights', group),
    shadow: makeInstanced(THREE, carShadowGeo, carShadowMat, CAR_COUNT, 'life_car_shadows', group),
  };

  for (let i = 0; i < CAR_COUNT; i++) {
    colorTmp.set(CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)]);
    carMeshes.body.setColorAt(i, colorTmp);
  }
  if (carMeshes.body.instanceColor) carMeshes.body.instanceColor.needsUpdate = true;

  const cars = [];
  let innerCarRoutes = [];
  let outerCarRoutes = [];

  const rebuildCars = () => {
    cars.length = 0;
    // 0..9: 美原小学校前通り（東行5台＋西行5台）
    for (let i = 0; i < 10; i++) {
      const reverse = i >= 5;
      const k = i % 5;
      cars.push({
        route: heroTable,
        dist: ((k + 0.18 + rand() * 0.12) / 5) * heroTable.totalLen,
        reverse,
        speed: 9.2 + rand() * 3.8,
        curSpeed: 10.5,
        laneOffset: 1.95,
      });
    }
    // 10..21: その他1km幹線（12台）
    for (let i = 0; i < 12; i++) {
      const route = innerCarRoutes.length > 0 ? innerCarRoutes[i % innerCarRoutes.length] : heroTable;
      cars.push({
        route,
        dist: rand() * route.totalLen,
        reverse: i % 2 === 1,
        speed: 9.0 + rand() * 4.2,
        curSpeed: 10.5,
        laneOffset: 1.95,
      });
    }
    // 22..27: 外周4km幹線（6台）
    for (let i = 0; i < 6; i++) {
      const route = outerCarRoutes.length > 0 ? outerCarRoutes[i % outerCarRoutes.length] : heroTable;
      cars.push({
        route,
        dist: rand() * route.totalLen,
        reverse: i % 2 === 1,
        speed: 10.5 + rand() * 3.0,
        curSpeed: 11.5,
        laneOffset: 1.95,
      });
    }
  };
  rebuildCars();

  // ---------------- C. 西武新宿線 黄色い6両電車（2編成=12両 / 4 InstancedMesh） ----------------
  const TRAIN_SETS = 2;
  const CARS_PER_TRAIN = 6;
  const TRAIN_CAR_COUNT = TRAIN_SETS * CARS_PER_TRAIN;
  const CAR_GAP = 16.4;

  const trainBodyGeo = new THREE.BoxGeometry(2.85, 3.45, 15.6);
  trainBodyGeo.translate(0, 1.95, 0);
  const trainWinSpecs = [];
  for (const side of [-1, 1]) {
    for (let w = -2; w <= 2; w++) {
      trainWinSpecs.push({ x: side * 1.435, y: 2.38, z: w * 2.85, w: 0.04, h: 1.05, d: 2.15 });
    }
  }
  trainWinSpecs.push({ x: 0, y: 2.42, z: 7.81, w: 2.15, h: 0.96, d: 0.04 });
  trainWinSpecs.push({ x: 0, y: 2.42, z: -7.81, w: 2.15, h: 0.96, d: 0.04 });
  const trainWinGeo = mergeBoxes(THREE, trainWinSpecs);

  const trainRoofGeo = mergeBoxes(THREE, [
    { x: 0, y: 3.74, z: 0, w: 2.74, h: 0.18, d: 15.5 },
    { x: 0, y: 3.96, z: -3.4, w: 1.78, h: 0.28, d: 3.2 },
    { x: 0, y: 3.96, z: 3.4, w: 1.78, h: 0.28, d: 3.2 },
  ]);
  const trainLampGeo = mergeBoxes(THREE, [
    { x: -0.95, y: 1.48, z: 7.83, w: 0.36, h: 0.22, d: 0.08 },
    { x: 0.95, y: 1.48, z: 7.83, w: 0.36, h: 0.22, d: 0.08 },
  ]);

  const trainBodyMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    emissive: '#6b4f06',
    emissiveIntensity: 0.30,
    roughness: 0.36,
    metalness: 0.25,
  });
  const trainWinMat = new THREE.MeshBasicMaterial({ color: '#fef3c7' });
  const trainRoofMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.55, metalness: 0.40 });
  const trainLampMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

  const trainMeshes = {
    body: makeInstanced(THREE, trainBodyGeo, trainBodyMat, TRAIN_CAR_COUNT, 'life_train_body', group),
    windows: makeInstanced(THREE, trainWinGeo, trainWinMat, TRAIN_CAR_COUNT, 'life_train_windows', group),
    roof: makeInstanced(THREE, trainRoofGeo, trainRoofMat, TRAIN_CAR_COUNT, 'life_train_roof', group),
    lamps: makeInstanced(THREE, trainLampGeo, trainLampMat, TRAIN_CAR_COUNT, 'life_train_lamps', group),
  };

  // 先頭車ランプは電球色、後尾車は赤色（中間車は本体へ隠れる）
  for (let i = 0; i < TRAIN_CAR_COUNT; i++) {
    const carIdx = i % CARS_PER_TRAIN;
    if (carIdx === 0) colorTmp.set('#fef08a');
    else if (carIdx === CARS_PER_TRAIN - 1) colorTmp.set('#ef4444');
    else colorTmp.set('#64748b');
    trainMeshes.lamps.setColorAt(i, colorTmp);
  }
  if (trainMeshes.lamps.instanceColor) trainMeshes.lamps.instanceColor.needsUpdate = true;

  const trains = [
    { dist: 1850, reverse: false, baseSpeed: 22.0, headX: 0, headZ: 0 }, // 下り：新所沢〜美原町西付近
    { dist: 1550, reverse: true, baseSpeed: 22.0, headX: 0, headZ: 0 },  // 上り：航空公園駅付近
  ];

  // ---------------- 更新処理 ----------------
  const updatePeds = (dt) => {
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      p.dist += p.dir * p.speed * dt;
      if (p.dist >= p.route.totalLen - 3) {
        p.dist = p.route.totalLen - 3;
        p.dir = -1;
      } else if (p.dist <= 3) {
        p.dist = 3;
        p.dir = 1;
      }
      p.phase += p.speed * dt * 4.2;

      const s = samplePolyline(p.route, p.dist, p.dir < 0);
      const px = s.x + s.lx * p.latOffset;
      const pz = s.z + s.lz * p.latOffset;
      const gy = (getGroundY ? getGroundY(px, pz) : 0) + 0.16;
      const yaw = Math.atan2(s.ux, s.uz);
      const hs = p.heightScale;
      const swing = Math.sin(p.phase) * 0.45;
      const bob = Math.abs(Math.sin(p.phase)) * 0.032;
      const rx = -s.uz;
      const rz = s.ux;

      // 胴体
      dummy.position.set(px, gy + (1.02 + bob) * hs, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(hs, hs, hs);
      dummy.updateMatrix();
      pedMeshes.torso.setMatrixAt(i, dummy.matrix);

      // 頭＆髪
      dummy.position.set(px, gy + (1.48 + bob) * hs, pz);
      dummy.updateMatrix();
      pedMeshes.head.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, gy + (1.50 + bob) * hs, pz);
      dummy.updateMatrix();
      pedMeshes.hair.setMatrixAt(i, dummy.matrix);

      // 脚（左右スイング）
      dummy.position.set(px + rx * 0.11 * hs, gy + (0.74 + bob) * hs, pz + rz * 0.11 * hs);
      dummy.rotation.set(swing, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.legL.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px - rx * 0.11 * hs, gy + (0.74 + bob) * hs, pz - rz * 0.11 * hs);
      dummy.rotation.set(-swing, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.legR.setMatrixAt(i, dummy.matrix);

      // 腕（脚と逆位相）
      dummy.position.set(px + rx * 0.27 * hs, gy + (1.28 + bob) * hs, pz + rz * 0.27 * hs);
      dummy.rotation.set(-swing * 0.85, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.armL.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px - rx * 0.27 * hs, gy + (1.28 + bob) * hs, pz - rz * 0.27 * hs);
      dummy.rotation.set(swing * 0.85, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.armR.setMatrixAt(i, dummy.matrix);

      // 足元コンタクトシャドウ
      dummy.position.set(px, gy + 0.008, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(hs, hs, hs);
      dummy.updateMatrix();
      pedMeshes.shadow.setMatrixAt(i, dummy.matrix);
    }

    for (const key of Object.keys(pedMeshes)) {
      pedMeshes[key].instanceMatrix.needsUpdate = true;
    }
  };

  const updateCars = (dt, playerInfo) => {
    const pDrive = !!(playerInfo && playerInfo.drive);
    const ppx = playerInfo?.x ?? 0;
    const ppz = playerInfo?.z ?? 0;

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const sNow = samplePolyline(c.route, c.dist, c.reverse);
      const cx0 = sNow.x + sNow.lx * c.laneOffset;
      const cz0 = sNow.z + sNow.lz * c.laneOffset;

      let targetSpeed = c.speed;
      if (pDrive) {
        const dx = ppx - cx0;
        const dz = ppz - cz0;
        const d = Math.hypot(dx, dz);
        const ahead = dx * sNow.ux + dz * sNow.uz;
        const lat = Math.abs(dx * sNow.lx + dz * sNow.lz);
        if (d < 7.5 || (ahead > 0 && ahead < 14.0 && lat < 3.6)) {
          targetSpeed = 0.0;
        }
      }
      c.curSpeed += (targetSpeed - c.curSpeed) * Math.min(1, dt * 4.5);

      c.dist += c.curSpeed * dt;
      if (c.dist > c.route.totalLen) c.dist -= c.route.totalLen;
      if (c.dist < 0) c.dist += c.route.totalLen;

      const s = samplePolyline(c.route, c.dist, c.reverse);
      const px = s.x + s.lx * c.laneOffset;
      const pz = s.z + s.lz * c.laneOffset;
      const gy = getGroundY ? getGroundY(px, pz) : 0;
      const yaw = Math.atan2(s.ux, s.uz);

      dummy.position.set(px, gy + 0.03, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      carMeshes.body.setMatrixAt(i, dummy.matrix);
      carMeshes.cabin.setMatrixAt(i, dummy.matrix);
      carMeshes.wheels.setMatrixAt(i, dummy.matrix);
      carMeshes.head.setMatrixAt(i, dummy.matrix);
      carMeshes.tail.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, gy + 0.045, pz);
      dummy.updateMatrix();
      carMeshes.shadow.setMatrixAt(i, dummy.matrix);
    }

    for (const key of Object.keys(carMeshes)) {
      carMeshes[key].instanceMatrix.needsUpdate = true;
    }
  };

  const updateTrains = (dt) => {
    let instIdx = 0;
    const minD = 60;
    const maxD = railTable.totalLen - 60;
    const span = Math.max(200, maxD - minD);

    for (const t of trains) {
      const headS = samplePolyline(railTable, t.dist, t.reverse);
      let nearStation = false;
      for (const st of SEIBU_STATIONS) {
        if (Math.hypot(headS.x - st[0], headS.z - st[1]) < 90) {
          nearStation = true;
          break;
        }
      }
      const speed = nearStation ? 8.0 : t.baseSpeed;
      t.dist += speed * dt;
      if (t.dist > maxD) t.dist = minD + ((t.dist - maxD) % span);

      for (let c = 0; c < CARS_PER_TRAIN; c++) {
        const carDist = Math.max(0, Math.min(railTable.totalLen, t.dist - c * CAR_GAP));
        const s = samplePolyline(railTable, carDist, t.reverse);
        const px = s.x + s.lx * 2.05;
        const pz = s.z + s.lz * 2.05;
        const gy = (getGroundY ? getGroundY(px, pz) : 0) + 0.22;
        const yaw = Math.atan2(s.ux, s.uz);

        if (c === 0) {
          t.headX = px;
          t.headZ = pz;
        }

        dummy.position.set(px, gy, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        trainMeshes.body.setMatrixAt(instIdx, dummy.matrix);
        trainMeshes.windows.setMatrixAt(instIdx, dummy.matrix);
        trainMeshes.roof.setMatrixAt(instIdx, dummy.matrix);

        // 先頭車は前向き、後尾車は後ろ向きにランプを配置
        if (c === CARS_PER_TRAIN - 1) {
          dummy.rotation.set(0, yaw + Math.PI, 0);
          dummy.updateMatrix();
        } else if (c > 0) {
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
        }
        trainMeshes.lamps.setMatrixAt(instIdx, dummy.matrix);
        instIdx++;
      }
    }

    for (const key of Object.keys(trainMeshes)) {
      trainMeshes[key].instanceMatrix.needsUpdate = true;
    }
  };

  // 初期フレームを行列に反映
  updatePeds(0);
  updateCars(0, null);
  updateTrains(0);

  return {
    initInner(innerData) {
      if (!innerData || !Array.isArray(innerData.r)) return;
      const mainPolys = [];
      for (const rd of innerData.r) {
        if (rd[1] < 1) continue;
        const pts = [];
        for (let i = 2; i < rd.length; i += 2) {
          pts.push([rd[i] * 0.1, rd[i + 1] * 0.1]);
        }
        mainPolys.push(pts);
      }
      const chained = chainPolylines(mainPolys, 5.0)
        .filter((c) => c.len >= 120 && !overlapsHeroAvenue(c.pts));
      innerCarRoutes = chained.slice(0, 5).map((c) => buildPolylineTable(c.pts));
      const pedRoutes = chained.slice(0, 4).map((c) => buildPolylineTable(c.pts));
      spawnPedsOnRoutes(pedRoutes);
      rebuildCars();
      updatePeds(0);
      updateCars(0, null);
    },
    initOuter(outerData) {
      if (!outerData || !Array.isArray(outerData.r)) return;
      const mainPolys = [];
      for (const rd of outerData.r) {
        if (rd[1] < 1) continue;
        const pts = [];
        for (let i = 2; i < rd.length; i += 2) {
          pts.push([rd[i], rd[i + 1]]);
        }
        mainPolys.push(pts);
      }
      const chained = chainPolylines(mainPolys, 12.0)
        .filter((c) => c.len >= 550);
      outerCarRoutes = chained.slice(0, 3).map((c) => buildPolylineTable(c.pts));
      rebuildCars();
      updateCars(0, null);
    },
    update(dt, _elapsed, playerInfo) {
      const clampedDt = Math.max(0, Math.min(0.15, dt || 0));
      updatePeds(clampedDt);
      updateCars(clampedDt, playerInfo);
      updateTrains(clampedDt);
    },
    getStats() {
      return {
        pedestrians: PED_COUNT,
        cars: CAR_COUNT,
        trainCars: TRAIN_CAR_COUNT,
        trainHeads: trains.map((t) => ({ x: t.headX, z: t.headZ })),
      };
    },
    dispose() {
      group.traverse((obj) => {
        if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
        if (obj.material && obj.material.dispose) obj.material.dispose();
      });
    },
  };
}
