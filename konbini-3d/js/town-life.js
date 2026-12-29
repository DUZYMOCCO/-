/**
 * 僕、アルバイトォォ！3D — 「生きた街」交通・通行人・西武新宿線モジュール（v4.2.0）
 * 歩道を歩く通行人（96人・店内人物と統一された顔/襟/袖/手/靴/接地影付き）・
 * 幹線道路を左側通行する一般車（28台）・西武新宿線の黄色い6両電車（2編成=12両）を
 * わずか22個の InstancedMesh で描画する。
 * DOM / WebGL 非依存のポリライン連結・サンプリング関数をエクスポートし、単体テスト可能。
 */

import {pedestrianStep, sweepBox, sedan, nearby} from './drive.js?v=27';

// r188 puts the middle of the capsule UV island on +X.
export function createPedTorso(THREE) {
  return new THREE.CapsuleGeometry(0.165, 0.36, 4, 10).rotateY(-Math.PI / 2);
}

export const PED_COUNT = 96;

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
  '#1e3a5f', '#475569', '#a89f91', '#7f1d1d',
  '#365314', '#d6dae0', '#312e81', '#92400e',
  '#27272a', '#4e677a', '#9a7b2c', '#4a3728',
];
const PED_PANTS_COLORS = ['#1e293b', '#334155', '#3f3f46', '#4a443c', '#292524'];
const PED_SHOE_COLORS = ['#18181b', '#27272a', '#3b2c26', '#475569'];
const PED_HAIR_COLORS = ['#18181b', '#27272a', '#3b261c', '#52525b'];
const CAR_COLORS = [
  '#f1f5f9', '#cbd5e1', '#1e293b', '#334155',
  '#991b1b', '#1e3a5f', '#d6d3d1', '#3f6212',
];

function createPedFaceTex(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  // ベース肌色（u=0.5 が +Z 正面中央）
  const base = ctx.createLinearGradient(0, 0, 0, 128);
  base.addColorStop(0, '#f5d2b3');
  base.addColorStop(0.65, '#ecc19c');
  base.addColorStop(1, '#d6a27c');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);

  // 左右頬と顎の柔らかな立体陰影
  const jaw = ctx.createRadialGradient(64, 70, 16, 64, 72, 46);
  jaw.addColorStop(0, 'rgba(255, 240, 224, 0.25)');
  jaw.addColorStop(0.75, 'rgba(180, 118, 82, 0.08)');
  jaw.addColorStop(1, 'rgba(148, 92, 62, 0.28)');
  ctx.fillStyle = jaw;
  ctx.fillRect(0, 0, 128, 128);

  // 頬の自然な血色
  ctx.fillStyle = 'rgba(218, 132, 112, 0.22)';
  ctx.beginPath(); ctx.ellipse(47, 74, 6.5, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(81, 74, 6.5, 4, 0, 0, Math.PI * 2); ctx.fill();

  // 耳陰影（左右 u=0.25, 0.75 付近）
  ctx.fillStyle = 'rgba(170, 112, 78, 0.35)';
  ctx.beginPath(); ctx.ellipse(30, 68, 4, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(98, 68, 4, 7, 0, 0, Math.PI * 2); ctx.fill();

  // 眉
  ctx.strokeStyle = '#2d201a';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(46, 54); ctx.quadraticCurveTo(52, 51, 57, 54); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(71, 54); ctx.quadraticCurveTo(76, 51, 82, 54); ctx.stroke();

  // 白目＋黒目＋ハイライト
  for (const ex of [52, 76]) {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.ellipse(ex, 63, 5.2, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1f1918';
    ctx.beginPath(); ctx.ellipse(ex, 63, 3.1, 3.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ex - 1.1, 61.9, 1.0, 0, Math.PI * 2); ctx.fill();
  }

  // 鼻筋の陰影
  ctx.fillStyle = 'rgba(155, 98, 66, 0.42)';
  ctx.beginPath(); ctx.ellipse(64, 73, 2.2, 3.8, 0, 0, Math.PI * 2); ctx.fill();

  // 穏やかな口元
  ctx.strokeStyle = '#8b4e3f';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(57, 83); ctx.quadraticCurveTo(64, 86, 71, 83); ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPedJacketTex(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  // ベース白（instanceColorで乗算着色）
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);

  // 上下の自然な布陰影
  const shade = ctx.createLinearGradient(0, 0, 0, 128);
  shade.addColorStop(0, 'rgba(255,255,255,0.08)');
  shade.addColorStop(0.55, 'rgba(0,0,0,0.0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 128, 128);

  // 正面（u=0.5）のインナー白シャツ Vネック（Capsuleの円筒正面 y=26..72 に描いて見えるようにする！）
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(54, 20);
  ctx.lineTo(74, 20);
  ctx.lineTo(64, 62);
  ctx.closePath();
  ctx.fill();

  // 襟（左右の濃い折り返しラペル）
  ctx.strokeStyle = 'rgba(0,0,0,0.48)';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(48, 22); ctx.lineTo(63, 64);
  ctx.moveTo(80, 22); ctx.lineTo(65, 64);
  ctx.stroke();

  // フロントの合わせ目・ボタン
  ctx.strokeStyle = 'rgba(0,0,0,0.34)';
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(64, 62); ctx.lineTo(64, 128); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  for (const by of [70, 84, 98]) {
    ctx.beginPath(); ctx.arc(64, by, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  // 裾の陰影とベルト帯
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 108, 128, 20);

  // 脇と背中の控えめな陰影
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(26, 0, 7, 128);
  ctx.fillRect(95, 0, 7, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPedShadowTex(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(6, 10, 18, 0.72)');
  g.addColorStop(0.55, 'rgba(6, 10, 18, 0.30)');
  g.addColorStop(1.0, 'rgba(6, 10, 18, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * 端点が近いポリライン同士を貪欲に連結し、長い順に返す。
 */
export function chainPolylines(lines, eps = 5.0) {
  const segs = (lines || [])
    .filter((pts) => Array.isArray(pts) && pts.length >= 2)
    .map((pts) => pts.map((p) => [p[0], p[1]]));

  // Merging only removes endpoints. Earlier exhausted chains can never
  // acquire a new neighbour, so restart at i + 1, not the start of the map.
  const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<=eps;
  for(let i=0;i<segs.length;i++){
    for(let j=i+1;j<segs.length;j++){
      const a=segs[i],b=segs[j];
      if(near(a.at(-1),b[0]))segs[i]=a.concat(b.slice(1));
      else if(near(a.at(-1),b.at(-1)))segs[i]=a.concat(b.slice(0,-1).reverse());
      else if(near(a[0],b.at(-1)))segs[i]=b.concat(a.slice(1));
      else if(near(a[0],b[0]))segs[i]=b.slice(1).reverse().concat(a);
      else continue;
      segs.splice(j,1);
      j=i;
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

  // ---------------- A. 通行人（96人 / 12 InstancedMesh：店内人物の軽量兄弟版！） ----------------
  const pedFaceTex = createPedFaceTex(THREE);
  const pedJacketTex = createPedJacketTex(THREE);
  const pedShadowTex = createPedShadowTex(THREE);

  const pedGeoTorso = createPedTorso(THREE);
  pedGeoTorso.scale(1.22, 1.0, 0.72);
  const pedGeoHead = new THREE.SphereGeometry(0.148, 12, 10);
  pedGeoHead.rotateY(-Math.PI * 0.5);
  // 額・目・眉をしっかり見せつつ後頭部の襟足を包む自然な髪シルエット
  const pedGeoHair = new THREE.SphereGeometry(0.160, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.54);
  pedGeoHair.rotateX(-0.52);
  const pedGeoLeg = new THREE.CapsuleGeometry(0.070, 0.50, 4, 8);
  pedGeoLeg.translate(0, -0.27, 0);
  const pedGeoShoe = new THREE.BoxGeometry(0.115, 0.085, 0.215);
  pedGeoShoe.translate(0, -0.59, 0.045);
  const pedGeoArm = new THREE.CapsuleGeometry(0.055, 0.34, 4, 8);
  pedGeoArm.translate(0, -0.23, 0);
  const pedGeoHand = new THREE.SphereGeometry(0.048, 7, 6);
  pedGeoHand.translate(0, -0.44, 0);
  const pedGeoShadow = new THREE.PlaneGeometry(0.84, 0.84);
  pedGeoShadow.rotateX(-Math.PI * 0.5);

  const pedTorsoMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: pedJacketTex,
    roughness: 0.78,
    metalness: 0.0,
  });
  const pedArmMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.80, metalness: 0.0 });
  const pedHeadMat = new THREE.MeshStandardMaterial({
    color: pedFaceTex ? '#ffffff' : '#f1c7a6',
    map: pedFaceTex,
    roughness: 0.72,
    metalness: 0.0,
  });
  const pedSkinMat = new THREE.MeshStandardMaterial({ color: '#ecc19c', roughness: 0.74, metalness: 0.0 });
  const pedHairMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0.0 });
  const pedPantsMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0.0 });
  const pedShoeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0.06 });
  const pedShadowMat = new THREE.MeshBasicMaterial({
    color: '#05080f',
    map: pedShadowTex,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });

  const pedMeshes = {
    torso: makeInstanced(THREE, pedGeoTorso, pedTorsoMat, PED_COUNT*3, 'life_ped_torso', group),
    head: makeInstanced(THREE, pedGeoHead, pedHeadMat, PED_COUNT, 'life_ped_head', group),
    hair: makeInstanced(THREE, pedGeoHair, pedHairMat, PED_COUNT, 'life_ped_hair', group),
    legL: makeInstanced(THREE, pedGeoLeg, pedPantsMat, PED_COUNT*2, 'life_ped_leg_l', group),
    legR: makeInstanced(THREE, pedGeoLeg, pedPantsMat, PED_COUNT*2, 'life_ped_leg_r', group),
    shoeL: makeInstanced(THREE, pedGeoShoe, pedShoeMat, PED_COUNT, 'life_ped_shoe_l', group),
    shoeR: makeInstanced(THREE, pedGeoShoe, pedShoeMat, PED_COUNT, 'life_ped_shoe_r', group),
    armL: makeInstanced(THREE, pedGeoArm, pedArmMat, PED_COUNT*2, 'life_ped_arm_l', group),
    armR: makeInstanced(THREE, pedGeoArm, pedArmMat, PED_COUNT*2, 'life_ped_arm_r', group),
    handL: makeInstanced(THREE, pedGeoHand, pedSkinMat, PED_COUNT, 'life_ped_hand_l', group),
    handR: makeInstanced(THREE, pedGeoHand, pedSkinMat, PED_COUNT, 'life_ped_hand_r', group),
    shadow: makeInstanced(THREE, pedGeoShadow, pedShadowMat, PED_COUNT, 'life_ped_shadow', group),
  };

  for (let i = 0; i < PED_COUNT; i++) {
    colorTmp.set(PED_JACKET_COLORS[Math.floor(rand() * PED_JACKET_COLORS.length)]);
    pedMeshes.torso.setColorAt(i, colorTmp);
    pedMeshes.armL.setColorAt(i, colorTmp);
    pedMeshes.armR.setColorAt(i, colorTmp);
    colorTmp.set(PED_HAIR_COLORS[Math.floor(rand() * PED_HAIR_COLORS.length)]);
    pedMeshes.hair.setColorAt(i, colorTmp);
    colorTmp.set(PED_PANTS_COLORS[Math.floor(rand() * PED_PANTS_COLORS.length)]);
    pedMeshes.legL.setColorAt(i, colorTmp);
    pedMeshes.legR.setColorAt(i, colorTmp);
    colorTmp.set(PED_SHOE_COLORS[Math.floor(rand() * PED_SHOE_COLORS.length)]);
    pedMeshes.shoeL.setColorAt(i, colorTmp);
    pedMeshes.shoeR.setColorAt(i, colorTmp);
  }
  for (const key of ['torso', 'armL', 'armR', 'hair', 'legL', 'legR', 'shoeL', 'shoeR']) {
    if (pedMeshes[key].instanceColor) pedMeshes[key].instanceColor.needsUpdate = true;
  }

  const peds = [];
  const spawnPedsOnRoutes = (routes) => {
    peds.length = 0;
    const heroCount = 56;
    for (let i = 0; i < PED_COUNT; i++) {
      const useHero = i < heroCount || routes.length === 0;
      const route = useHero ? heroTable : routes[(i - heroCount) % routes.length];
      const frac = useHero ? ((i + 0.25 + rand() * 0.5) / heroCount) : rand();
      const side = (i % 2 === 0) ? 1 : -1;
      const jitter = (rand() - 0.5) * 1.35; // 歩道幅いっぱいに散らして一列行進を防止
      peds.push({
        route,
        dist: Math.max(4, Math.min(route.totalLen - 4, frac * route.totalLen)),
        dir: rand() < 0.5 ? 1 : -1,
        speed: 1.05 + rand() * 0.50,
        latOffset: side * (6.25 + jitter),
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
  // Reserve extra slots only for articulated people. Walking crowds keep their
  // original matrices, meshes, clothing colours and draw call count.
  const articulated=['torso','armL','armR','legL','legR'];
  function drawPhysicalPed(i,d) {
    const hs=d.scale;
    function place(key,partName,offsetY,sy=1,sx=1,extra=false,offsetZ=0){
      const m=pedMeshes[key],p=d.parts[partName];
      dummy.position.set(0,offsetY*hs,offsetZ*hs).applyQuaternion(p.q).add(p.origin);
      dummy.quaternion.copy(p.q);
      dummy.scale.set(hs*sx,hs*sy,hs*sx);
      dummy.updateMatrix();
      if(extra){
        m.getColorAt(i,colorTmp);m.setColorAt(m.count,colorTmp);
        m.instanceColor.needsUpdate=true;
      }
      m.setMatrixAt(extra?m.count++:i,dummy.matrix);
    }
    place('torso','chest',.13,.55);
    place('torso','spine',.10,.43,.92,true);
    place('torso','hips',.016,.34,.86,true);
    place('head','head',.145);
    place('hair','head',.155);
    for(const side of ['L','R']){
      place('leg'+side,'leg'+side,0,.57);
      place('leg'+side,'shin'+side,0,.53,.94,true);
      place('shoe'+side,'shoe'+side,.59,1,1,false,-.045);
      place('arm'+side,'arm'+side,.01,.59);
      place('arm'+side,'fore'+side,.01,.53,.94,true);
      place('hand'+side,'hand'+side,.44);
    }
    const {x,z}=d.parts.hips.origin;
    dummy.position.set(x,(getGroundY?.(x,z)??0)+.174,z);
    dummy.rotation.set(0,0,0);
    dummy.scale.set(hs,hs,hs);dummy.updateMatrix();
    pedMeshes.shadow.setMatrixAt(i,dummy.matrix);
  }
  const updatePeds = (dt,car,ragdolls) => {
    for(const key of articulated)pedMeshes[key].count=PED_COUNT;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if(!p.reaction?.active && !p.reaction?.alert && !p.reaction?.returning)p.dist += p.dir * p.speed * dt;
      if (p.dist >= p.route.totalLen - 3) {
        p.dist = p.route.totalLen - 3;
        p.dir = -1;
      } else if (p.dist <= 3) {
        p.dist = 3;
        p.dir = 1;
      }
      p.phase += p.speed * dt * 4.2;

      const s = samplePolyline(p.route, p.dist, p.dir < 0);
      let px = s.x + s.lx * p.latOffset;
      let pz = s.z + s.lz * p.latOffset;
      const r=pedestrianStep(p,px,pz,car,dt,ragdolls,false,Math.atan2(s.ux,s.uz));
      const d=ragdolls?.active.get(p);
      if(d){drawPhysicalPed(i,d);continue;}
      px+=r.x;pz+=r.z;
      const gy = (getGroundY ? getGroundY(px, pz) : 0) + 0.16;
      const yaw = r.alert||r.returning?r.yaw:Math.atan2(s.ux, s.uz);
      const hs = p.heightScale;
      const swing = Math.sin(p.phase)*.26;
      const bob = Math.abs(Math.sin(p.phase)) * 0.020;
      const torsoRoll = Math.sin(p.phase) * 0.025;
      const torsoYaw = yaw + Math.sin(p.phase) * 0.04;
      const rx = -Math.cos(yaw);
      const rz = Math.sin(yaw);

      // 胴体（腰・首にしっかり重なって隙間ゼロ＋微かな左右ロール＆捻り）
      dummy.position.set(px, gy + (0.94 + bob) * hs, pz);
      dummy.rotation.set(0, torsoYaw, torsoRoll, 'YXZ');
      dummy.scale.set(hs, hs, hs);
      dummy.updateMatrix();
      pedMeshes.torso.setMatrixAt(i, dummy.matrix);

      // 頭＆髪（髪は後ろへ傾けて目・眉・頬をしっかり見せる）
      dummy.position.set(px, gy + (1.37 + bob) * hs, pz);
      dummy.rotation.set(0, yaw, torsoRoll * 0.4, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.head.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, gy + (1.38 + bob) * hs, pz);
      dummy.updateMatrix();
      pedMeshes.hair.setMatrixAt(i, dummy.matrix);

      // 脚＆靴（股関節〜胴体を隙間なく接続＆靴底がちょうど gy + bob*hs に接地！）
      dummy.position.set(px + rx * 0.10 * hs, gy + (0.632 + bob) * hs, pz + rz * 0.10 * hs);
      dummy.rotation.set(swing, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.legL.setMatrixAt(i, dummy.matrix);
      pedMeshes.shoeL.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px - rx * 0.10 * hs, gy + (0.632 + bob) * hs, pz - rz * 0.10 * hs);
      dummy.rotation.set(-swing, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.legR.setMatrixAt(i, dummy.matrix);
      pedMeshes.shoeR.setMatrixAt(i, dummy.matrix);

      // 腕＆手（肩に自然に収まる位置・脚と逆位相・袖＋肌色の球状ハンド）
      dummy.position.set(px + rx * 0.205 * hs, gy + (1.16 + bob) * hs, pz + rz * 0.205 * hs);
      dummy.rotation.set(-swing * 0.78, yaw, 0.05, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.armL.setMatrixAt(i, dummy.matrix);
      pedMeshes.handL.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px - rx * 0.205 * hs, gy + (1.16 + bob) * hs, pz - rz * 0.205 * hs);
      dummy.rotation.set(swing * 0.78, yaw, -0.05, 'YXZ');
      dummy.updateMatrix();
      pedMeshes.armR.setMatrixAt(i, dummy.matrix);
      pedMeshes.handR.setMatrixAt(i, dummy.matrix);

      // 足元ソフトコンタクトシャドウ
      dummy.position.set(px, gy + 0.014, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(hs, hs, hs);
      dummy.updateMatrix();
      pedMeshes.shadow.setMatrixAt(i, dummy.matrix);
    }

    for (const key of Object.keys(pedMeshes)) {
      pedMeshes[key].instanceMatrix.needsUpdate = true;
    }
  };

  const traffic=[];
  let hornCooldown=0;
  const updateCars = (dt, playerInfo) => {
    traffic.length=0;
    hornCooldown=Math.max(0,hornCooldown-dt);
    const pDrive = !!(playerInfo && playerInfo.drive);
    const ppx = playerInfo?.x ?? 0;
    const ppz = playerInfo?.z ?? 0;

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const body=c.body ??= {
        kind:'traffic',id:'traffic_'+i,w:.94,l:2.2,shiftX:0,shiftZ:0,spin:0,dent:0,hold:0,
        pushX:0,pushZ:0,
        push(nx,nz,speed,lever){
          const impulse=Math.min(10.6,speed*.36);
          this.pushX-=impulse*(nx+nz*lever*.6);
          this.pushZ-=impulse*(nz-nx*lever*.6);
          const cap=Math.max(1,Math.hypot(this.pushX,this.pushZ)/11.5);
          this.pushX/=cap;this.pushZ/=cap;
          this.hold=Math.max(this.hold,.35);
        },
        strike(e){
          this.hold=1.4;
          this.dent=Math.min(.2,this.dent+e.strength*.19);
          // An off-centre impact nudges the other car away from the point of contact.
          const lever=Math.max(-1,Math.min(1,((e.x??this.x)-this.x)*e.nz-((e.z??this.z)-this.z)*e.nx));
          const turn=.13+.46*lever+.28*(e.nx*Math.cos(this.yaw)-e.nz*Math.sin(this.yaw));
          this.spin=Math.max(-.65,Math.min(.65,this.spin+turn*e.strength));
          this.shiftX-=e.nx*.06*e.strength;
          this.shiftZ-=e.nz*.06*e.strength;
          this.push(e.nx,e.nz,e.speed,lever);
          c.curSpeed*=.15;
        }
      };
      body.hold=Math.max(0,body.hold-dt);
      const recover=body.hold?1:Math.exp(-1.25*dt);
      // Do not snap back across the street after a sustained push.
      const merge=Math.max(recover,1-2.8*dt/Math.max(.01,Math.hypot(body.shiftX,body.shiftZ)));
      body.shiftX*=merge;body.shiftZ*=merge;body.spin*=recover;
      // Integrate an exponentially damped shove exactly for this time step.
      const drag=Math.exp(-3.8*dt),travel=(1-drag)/3.8;
      body.shiftX+=body.pushX*travel;body.shiftZ+=body.pushZ*travel;
      body.pushX*=drag;body.pushZ*=drag;
      const sNow = samplePolyline(c.route, c.dist, c.reverse);
      const cx0 = sNow.x + sNow.lx * c.laneOffset;
      const cz0 = sNow.z + sNow.lz * c.laneOffset;

      let targetSpeed = body.hold?0:c.speed;
      let braking=!!body.hold;
      if (pDrive) {
        const dx = ppx - cx0;
        const dz = ppz - cz0;
        const d = Math.hypot(dx, dz);
        const ahead = dx * sNow.ux + dz * sNow.uz;
        const lat = Math.abs(dx * sNow.lx + dz * sNow.lz);
        if (d < 7.5 || (ahead > 0 && ahead < 14.0 && lat < 3.6)) {
          targetSpeed = 0.0;
          braking=true;
          if(ahead>0&&lat<2.55&&d<11&&hornCooldown<=0&&c.curSpeed>3){
            playerInfo.horn?.();hornCooldown=2.1;
          }
          if(ahead>3 && ahead<12 && lat<2.5 && !body.hold){
            const sign=(dx*sNow.lx+dz*sNow.lz)>0?-1:1;
            body.shiftX+=sign*sNow.lx*.94*dt;
            body.shiftZ+=sign*sNow.lz*.94*dt;
          }
        }
      }
      c.curSpeed += (targetSpeed - c.curSpeed) * Math.min(1, dt * 4.5);

      c.dist += c.curSpeed * dt;
      if (c.dist > c.route.totalLen) c.dist -= c.route.totalLen;
      if (c.dist < 0) c.dist += c.route.totalLen;

      const s = samplePolyline(c.route, c.dist, c.reverse);
      let px = s.x + s.lx * c.laneOffset+body.shiftX;
      let pz = s.z + s.lz * c.laneOffset+body.shiftZ;
      body.x=px;body.z=pz;body.yaw=Math.atan2(s.ux,s.uz)+body.spin;
      if(pDrive && Math.abs(px-ppx)<10 && Math.abs(pz-ppz)<10){
        const h=sweepBox(body,{x:ppx,z:ppz,yaw:playerInfo.car?.carYaw??0,...sedan},0,0);
        if(h?.depth){
          body.shiftX+=h.nx*h.depth;body.shiftZ+=h.nz*h.depth;
          px=body.x+=h.nx*h.depth;pz=body.z+=h.nz*h.depth;
          c.curSpeed=0;
        }
      }
      // Yield behind an earlier car at a merge. Use the same oriented hull as the player contact.
      if(pDrive && Math.abs(px-ppx)<55 && Math.abs(pz-ppz)<55){
        for(const other of traffic){
          if(Math.abs(other.x-px)>7||Math.abs(other.z-pz)>7)continue;
          const overlap=sweepBox(body,other,0,0);
          if(!overlap?.depth)continue;
          body.shiftX+=overlap.nx*overlap.depth;body.shiftZ+=overlap.nz*overlap.depth;
          px=body.x+=overlap.nx*overlap.depth;pz=body.z+=overlap.nz*overlap.depth;
          c.curSpeed=0;braking=true;
        }
      }
      // Check the displaced hull even after the driver switches to walking.
      if(body.hold || (body.dent && Math.hypot(body.shiftX,body.shiftZ)>.02)){
        for(const wall of nearby(body)){
          const overlap=sweepBox(body,wall,0,0);
          if(!overlap?.depth)continue;
          const {nx,nz,depth}=overlap;
          body.shiftX+=nx*depth;body.shiftZ+=nz*depth;
          px=body.x+=nx*depth;pz=body.z+=nz*depth;
          const toward=Math.min(0,nx*body.pushX+nz*body.pushZ);
          body.pushX-=toward*nx;body.pushZ-=toward*nz;
          c.curSpeed=0;braking=true;
        }
      }
      body.vx=s.ux*c.curSpeed+body.pushX;body.vz=s.uz*c.curSpeed+body.pushZ;
      traffic.push(body);
      const gy = getGroundY ? getGroundY(px, pz) : 0;
      const yaw = body.yaw;
      carMeshes.tail.setColorAt(i,colorTmp.set(braking?'#ffffff':'#883333'));
      // Keep the filmed lane free while the cutscene car is on it.
      const shot=playerInfo?.commute;
      const hide=shot && Math.abs(px-shot.x)<27 && Math.abs(pz-shot.z)<2.4;
      dummy.position.set(px, gy + 0.03, pz);
      dummy.rotation.set(0, yaw, 0);
      if(hide)dummy.scale.setScalar(0);else dummy.scale.set(1, 1, 1-body.dent);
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

    carMeshes.tail.instanceColor.needsUpdate=true;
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
    traffic,
    restore(){
      for(const p of peds)delete p.reaction;
      for(const c of cars)delete c.body;
      hornCooldown=0;updateCars(0,null);
    },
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
      updatePeds(clampedDt,playerInfo?.drive?playerInfo.car:null,playerInfo?.ragdolls);
      updateCars(clampedDt, playerInfo);
      updateTrains(clampedDt);
    },
    getStats() {
      return {
        fallen:peds.filter(p=>p.reaction?.active).length,
        alert:peds.filter(p=>p.reaction?.alert).length,
        damaged:traffic.filter(c=>c.dent>0).length,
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
