/**
 * オハナ新所沢 7階 704号室（一般的な田の字型 3LDK・バルコニー眺望付き）
 * BOB 1.3.3 家具 GLB + MatSynth PBR（oak / drywall / quartz / concrete / aluminium / brushed_steel）
 * 座標変換・間取り壁・ドア開口・家具コリジョンは DOM/WebGL 非依存で単体テスト可能。
 */
import { GLTFLoader } from '../vendor/r188/GLTFLoader.js';
import {
  WINGS,
  APARTMENT_WING_INDEX,
  APARTMENT_FLOOR_OFFSET,
  sitePoint,
} from './home-plan.js?v=67';

const WING = WINGS[APARTMENT_WING_INDEX]; // south wing: yaw=PI/2, span=45.4, bays=7
const BAY_W = WING.span / WING.bays;       // ~6.4857m
const U_CENTER = 3.5 * BAY_W;              // 22.70m

// Room local frame (rx, rz):
//   rx in [-3.20, +3.20] (maps to u = U_CENTER + rx, +rx -> world -Z)
//   rz in [0.00, 13.90]  (maps to d = rz, rz=0 balcony rail edge, rz=13.90 entry wall, +rz -> world +X)
// Looking toward -rz (yaw = -PI/2) faces world -X: Mihara homes, Seibu line, Shin-Tokorozawa & Sayama hills!
export const APT_HALF_W = 3.20;
export const APT_LENGTH = 13.90;
export const APT_CEIL_H = 2.52;
export const APT_BALCONY_DEPTH = 2.10;

export function apartmentLocalToWorld(rx, rz) {
  return sitePoint(WING, U_CENTER + rx, rz);
}

export function worldToApartmentLocal(wx, wz) {
  const dx = wx - WING.x;
  const dz = wz - WING.z;
  const c = Math.cos(WING.yaw);
  const s = Math.sin(WING.yaw);
  const u = dx * c - dz * s;
  const d = dx * s + dz * c;
  return [u - U_CENTER, d];
}

export function getApartmentRoomLabel(wx, wz) {
  const [rx, rz] = worldToApartmentLocal(wx, wz);
  if (rz < APT_BALCONY_DEPTH) return 'バルコニー';
  if (rz < 6.70) return rx < -0.55 ? '和室 (4.5帖)' : 'LDK (14帖)';
  if (rz < 8.55 && rx > 0.65) return 'キッチン';
  if (rz < 9.75 && rx < -0.65) return rz < 8.40 ? '洗面室' : '浴室';
  if (rz < 9.75 && rx > 0.65) return 'トイレ';
  if (rz >= 9.75 && rx < -0.65) return '洋室1 (主寝室)';
  if (rz >= 9.75 && rx > 0.65) return '洋室2';
  if (rz >= 12.60) return '玄関';
  return '廊下';
}

const [spX, spZ] = apartmentLocalToWorld(0.08, 7.10);
export const APARTMENT_SPAWN = { x: spX, z: spZ, yaw: -Math.PI * 0.5, pitch: -0.02 };

const [balX, balZ] = apartmentLocalToWorld(1.25, 0.95);
export const APARTMENT_BALCONY_POINT = { x: balX, z: balZ, yaw: -Math.PI * 0.5, pitch: -0.08 };

// Interior partition walls (x0, z0, x1, z1) in room local coords.
// Doorways are genuine gaps >= 0.85m wide so players walk freely through every room & onto the balcony!
const WALL_BOXES = [
  // Sliding glass window wall between LDK/Washitsu and balcony (rz = 2.10)
  // Open sliding door gap: rx in [+0.20, +2.70] (2.5m wide!)
  { minX: -3.20, maxX: 0.20, minZ: 2.02, maxZ: 2.18, kind: 'wall' },
  { minX: 2.70, maxX: 3.20, minZ: 2.02, maxZ: 2.18, kind: 'wall' },

  // Modern sliding-door pillar between LDK and Washitsu (rx = -0.55) — wide 2.7m open living!
  { minX: -0.61, maxX: -0.49, minZ: 2.18, maxZ: 2.65, kind: 'wall' },
  { minX: -0.61, maxX: -0.49, minZ: 5.35, maxZ: 6.76, kind: 'wall' },

  // Corridor West/North split walls (rz = 6.70)
  { minX: -3.20, maxX: -0.65, minZ: 6.64, maxZ: 6.76, kind: 'wall' },
  // Kitchen open counter on LDK side (leaving wide entry gap rx=+0.65..+1.35)
  { minX: 1.35, maxX: 3.20, minZ: 6.42, maxZ: 6.82, kind: 'counter' },

  // Corridor left wall (rx = -0.65)
  { minX: -0.71, maxX: -0.59, minZ: 6.76, maxZ: 7.35, kind: 'wall' },
  // Gap 7.35..8.30 -> washroom entrance (0.95m)
  { minX: -0.71, maxX: -0.59, minZ: 8.30, maxZ: 10.10, kind: 'wall' },
  // Gap 10.10..11.05 -> bedroom 1 entrance (0.95m)
  { minX: -0.71, maxX: -0.59, minZ: 11.05, maxZ: 13.90, kind: 'wall' },

  // Corridor right wall (rx = +0.65)
  // Gap 6.76..7.55 -> kitchen entrance (0.79m, clear with rx=0.65..1.35)
  { minX: 0.59, maxX: 0.71, minZ: 8.50, maxZ: 8.75, kind: 'wall' },
  // Gap 8.75..9.60 -> toilet entrance (0.85m)
  { minX: 0.59, maxX: 0.71, minZ: 9.60, maxZ: 10.10, kind: 'wall' },
  // Gap 10.10..11.05 -> bedroom 2 entrance (0.95m)
  { minX: 0.59, maxX: 0.71, minZ: 11.05, maxZ: 13.90, kind: 'wall' },

  // Room cross walls (rz = 9.75)
  { minX: -3.20, maxX: -0.71, minZ: 9.69, maxZ: 9.81, kind: 'wall' },
  { minX: 0.71, maxX: 3.20, minZ: 9.69, maxZ: 9.81, kind: 'wall' },

  // Bathroom / washroom separator (rz = 8.42, opening rx = -1.75..-0.95)
  { minX: -3.20, maxX: -1.75, minZ: 8.38, maxZ: 8.46, kind: 'wall' },
  { minX: -0.95, maxX: -0.71, minZ: 8.38, maxZ: 8.46, kind: 'wall' },

  // Toilet box walls (rz = 8.55, rx = +1.85)
  { minX: 0.71, maxX: 1.85, minZ: 8.50, maxZ: 8.60, kind: 'wall' },
  { minX: 1.80, maxX: 1.90, minZ: 8.50, maxZ: 9.75, kind: 'wall' },
];

// Compact furniture AABBs (leave generous >=0.75m walkways everywhere)
const FURN_BOXES = [
  // LDK TV unit against right wall (rx ~ 2.95)
  { minX: 2.70, maxX: 3.20, minZ: 3.30, maxZ: 4.94, kind: 'furn' },
  // LDK Sofa facing TV (rx ~ 1.05, centered at rz=4.12)
  { minX: 0.65, maxX: 1.48, minZ: 3.12, maxZ: 5.12, kind: 'furn' },
  // Low table between sofa & TV
  { minX: 1.72, maxX: 2.24, minZ: 3.62, maxZ: 4.62, kind: 'furn' },
  // Dining table (near kitchen counter, compact so corridor->balcony stays wide open!)
  { minX: 1.50, maxX: 2.90, minZ: 5.45, maxZ: 6.22, kind: 'furn' },
  // Kitchen fridge (right rear corner of kitchen)
  { minX: 2.48, maxX: 3.18, minZ: 7.75, maxZ: 8.45, kind: 'furn' },
  // Kitchen rear cooktop/sink counter
  { minX: 2.52, maxX: 3.20, minZ: 6.82, maxZ: 7.70, kind: 'furn' },
  // Washroom vanity & drum washer
  { minX: -3.18, maxX: -2.52, minZ: 6.80, maxZ: 7.45, kind: 'furn' },
  // Bathtub along back bathroom wall
  { minX: -3.18, maxX: -1.88, minZ: 8.95, maxZ: 9.70, kind: 'furn' },
  // Toilet fixture
  { minX: 1.25, maxX: 1.72, minZ: 9.10, maxZ: 9.70, kind: 'furn' },
  // Bedroom 1 (master) double bed along outer left wall
  { minX: -3.14, maxX: -1.66, minZ: 11.40, maxZ: 13.42, kind: 'furn' },
  // Bedroom 2 single bed along outer right wall
  { minX: 2.12, maxX: 3.14, minZ: 11.45, maxZ: 13.45, kind: 'furn' },
  // Bedroom 2 desk near upper-right wall
  { minX: 1.85, maxX: 3.00, minZ: 9.95, maxZ: 10.50, kind: 'furn' },
];

export const APARTMENT_COLLIDERS = [...WALL_BOXES, ...FURN_BOXES];

/**
 * 704号室（3LDK＋バルコニー）内の衝突解決（DOM/Three 非依存）
 */
export function resolveApartmentCollision(wx, wz, radius = 0.25) {
  let [rx, rz] = worldToApartmentLocal(wx, wz);

  // Outer room bounds (balcony glass railing at rz=0.14 prevents falling off 7F!)
  const minX = -APT_HALF_W + 0.08 + radius;
  const maxX = APT_HALF_W - 0.08 - radius;
  const minZ = 0.14 + radius;
  const maxZ = APT_LENGTH - 0.08 - radius;
  if (rx < minX) rx = minX;
  else if (rx > maxX) rx = maxX;
  if (rz < minZ) rz = minZ;
  else if (rz > maxZ) rz = maxZ;

  // Iterative circle-vs-AABB push-out
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < APARTMENT_COLLIDERS.length; i++) {
      const b = APARTMENT_COLLIDERS[i];
      const cx = Math.max(b.minX, Math.min(rx, b.maxX));
      const cz = Math.max(b.minZ, Math.min(rz, b.maxZ));
      const dx = rx - cx;
      const dz = rz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        rx += (dx / d) * push;
        rz += (dz / d) * push;
      } else {
        // Inside AABB: push out along nearest edge
        const dl = Math.abs(rx - b.minX);
        const dr = Math.abs(b.maxX - rx);
        const dt = Math.abs(rz - b.minZ);
        const db = Math.abs(b.maxZ - rz);
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) rx = b.minX - radius;
        else if (m === dr) rx = b.maxX + radius;
        else if (m === dt) rz = b.minZ - radius;
        else rz = b.maxZ + radius;
      }
    }
  }

  const [outX, outZ] = apartmentLocalToWorld(rx, rz);
  return { x: outX, z: outZ, rx, rz };
}

function makeTatamiTex(THREE, registry) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  // Modern Ryukyu half-tatami checkerboard
  for (let iy = 0; iy < 2; iy++) {
    for (let ix = 0; ix < 2; ix++) {
      const alt = (ix + iy) % 2 === 0;
      ctx.fillStyle = alt ? '#bfc296' : '#aab080';
      ctx.fillRect(ix * 128, iy * 128, 128, 128);
      ctx.strokeStyle = alt ? 'rgba(90,92,60,0.16)' : 'rgba(70,74,45,0.20)';
      ctx.lineWidth = 1;
      for (let k = 2; k < 128; k += 4) {
        ctx.beginPath();
        if (alt) { ctx.moveTo(ix * 128 + k, iy * 128); ctx.lineTo(ix * 128 + k, iy * 128 + 128); }
        else { ctx.moveTo(ix * 128, iy * 128 + k); ctx.lineTo(ix * 128 + 128, iy * 128 + k); }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(75,72,50,0.38)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ix * 128 + 1, iy * 128 + 1, 126, 126);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 2.2);
  tex.anisotropy = 4;
  registry.push(tex);
  return tex;
}

/**
 * オハナ新所沢 704号室（3LDK＋バルコニー）の3Dインテリア＆BOB家具ビルダー
 */
export function buildHomeApartment(THREE, parent, { pbr, registry = [], baseY = APARTMENT_FLOOR_OFFSET } = {}) {
  const root = new THREE.Group();
  root.name = 'ohana_apartment_704';
  const [ox, oz] = apartmentLocalToWorld(0, 0);
  root.position.set(ox, baseY, oz);
  root.rotation.y = WING.yaw;
  parent.add(root);

  const ms = pbr?.sets || {};
  const oakSet = ms.ms_oak;
  const drySet = ms.ms_drywall;
  const qtzSet = ms.ms_quartz;
  const concSet = ms.ms_concrete;
  const aluSet = ms.ms_aluminium;
  const brSet = ms.ms_brushed_steel;

  const makeMat = (opts, set, rx = 1, ry = 1) => {
    const m = new THREE.MeshStandardMaterial(opts);
    if (set?.map) {
      m.map = set.map.clone();
      m.map.repeat.set(rx, ry);
      m.map.needsUpdate = true;
      registry.push(m.map);
    }
    if (set?.normalMap) {
      m.normalMap = set.normalMap.clone();
      m.normalMap.repeat.set(rx, ry);
      m.normalMap.needsUpdate = true;
      registry.push(m.normalMap);
    }
    if (set?.roughnessMap) {
      m.roughnessMap = set.roughnessMap.clone();
      m.roughnessMap.repeat.set(rx, ry);
      m.roughnessMap.needsUpdate = true;
      registry.push(m.roughnessMap);
    }
    return m;
  };

  const floorOakMat = makeMat({ color: '#cfa575', roughness: 0.66, metalness: 0.03, normalScale: new THREE.Vector2(0.32, 0.32) }, oakSet, 4, 8);
  const wallWhiteMat = makeMat({ color: '#f3f0e8', roughness: 0.90, metalness: 0.0, normalScale: new THREE.Vector2(0.22, 0.22) }, drySet, 3, 2);
  const accentWallMat = makeMat({ color: '#cfc8be', roughness: 0.92, metalness: 0.0, normalScale: new THREE.Vector2(0.22, 0.22) }, drySet, 2, 2);
  const ceilMat = makeMat({ color: '#faf9f5', roughness: 0.92, metalness: 0.0 }, drySet, 3, 4);
  const quartzMat = makeMat({ color: '#ece9e2', roughness: 0.28, metalness: 0.08, normalScale: new THREE.Vector2(0.18, 0.18) }, qtzSet, 2, 1);
  const concFloorMat = makeMat({ color: '#c6c0b6', roughness: 0.88, metalness: 0.02, normalScale: new THREE.Vector2(0.35, 0.35) }, concSet, 4, 2);
  const aluMat = makeMat({ color: '#454a52', roughness: 0.36, metalness: 0.72 }, aluSet, 1, 1);
  const woodTrimMat = makeMat({ color: '#8f6948', roughness: 0.56, metalness: 0.04 }, oakSet, 2, 1);
  const brushedMat = makeMat({ color: '#d5dbe3', roughness: 0.28, metalness: 0.72 }, brSet, 2, 2);
  const bathFloorMat = new THREE.MeshStandardMaterial({ color: '#d7dde0', roughness: 0.62, metalness: 0.04 });
  const bathWallMat = new THREE.MeshStandardMaterial({ color: '#e4ecef', roughness: 0.44, metalness: 0.05 });
  const tatamiMat = new THREE.MeshStandardMaterial({ map: makeTatamiTex(THREE, registry), roughness: 0.88, metalness: 0.0 });
  const glassRailMat = new THREE.MeshStandardMaterial({
    color: '#b5dfe6',
    roughness: 0.08,
    metalness: 0.18,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const doorGlassMat = new THREE.MeshStandardMaterial({
    color: '#cbe8ee',
    roughness: 0.06,
    metalness: 0.12,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const ledGlowMat = new THREE.MeshBasicMaterial({ color: '#fff8e8' });
  const matsToDispose = [
    floorOakMat, wallWhiteMat, accentWallMat, ceilMat, quartzMat, concFloorMat,
    aluMat, woodTrimMat, brushedMat, bathFloorMat, bathWallMat, tatamiMat,
    glassRailMat, doorGlassMat, ledGlowMat,
  ];

  const addBox = (mat, w, h, d, cx, cy, cz, name = '') => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    if (name) m.name = name;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  // ---- Floors ----
  // Balcony concrete floor (rz: 0..2.10)
  addBox(concFloorMat, 6.42, 0.12, 2.12, 0, -0.06, 1.05, 'apt_balcony_floor');
  // Main oak wood floor (rz: 2.10..13.90)
  addBox(floorOakMat, 6.40, 0.08, 11.80, 0, -0.04, 8.00, 'apt_main_floor');
  // Ryukyu tatami area (Washitsu: rx -3.16..-0.58, rz 2.14..6.64)
  addBox(tatamiMat, 2.58, 0.025, 4.50, -1.87, 0.012, 4.39, 'apt_tatami');
  // Bathroom wet floor
  addBox(bathFloorMat, 2.52, 0.02, 1.32, -1.90, 0.01, 9.08, 'apt_bath_floor');
  // Entry genkan recessed tile look
  addBox(concFloorMat, 1.28, 0.02, 1.30, 0, 0.01, 13.24, 'apt_genkan_floor');

  // ---- Ceiling (interior only, rz: 2.10..13.90) ----
  addBox(ceilMat, 6.46, 0.12, 11.86, 0, APT_CEIL_H + 0.06, 8.00, 'apt_ceiling');

  // ---- Outer envelope walls of Unit 704 ----
  // Left (rx = -3.20) & Right (rx = +3.20) interior walls (with accent wall behind LDK TV)
  addBox(wallWhiteMat, 0.12, APT_CEIL_H, 11.80, -3.22, APT_CEIL_H * 0.5, 8.00);
  addBox(wallWhiteMat, 0.12, APT_CEIL_H, 7.20, 3.22, APT_CEIL_H * 0.5, 10.30);
  addBox(accentWallMat, 0.12, APT_CEIL_H, 4.60, 3.22, APT_CEIL_H * 0.5, 4.40);
  // Entry side back wall (rz = 13.90) + front wood door
  addBox(wallWhiteMat, 6.48, APT_CEIL_H, 0.14, 0, APT_CEIL_H * 0.5, 13.92);
  addBox(woodTrimMat, 0.96, 2.15, 0.08, 0, 1.075, 13.84, 'apt_entry_door');
  addBox(brushedMat, 0.04, 0.24, 0.06, 0.36, 1.04, 13.78);

  // ---- Balcony panoramic glass railing (crystal clear view to Tokorozawa!) ----
  addBox(glassRailMat, 6.38, 1.10, 0.03, 0, 0.60, 0.08, 'apt_balcony_glass');
  addBox(aluMat, 6.44, 0.055, 0.09, 0, 1.18, 0.08, 'apt_balcony_handrail');
  for (const px of [-3.15, -1.58, 0, 1.58, 3.15]) {
    addBox(aluMat, 0.045, 1.20, 0.045, px, 0.60, 0.08);
  }
  // Low balcony side privacy partitions (short depth only so view stays sweeping)
  addBox(wallWhiteMat, 0.12, APT_CEIL_H, 2.10, -3.22, APT_CEIL_H * 0.5, 1.05);
  addBox(wallWhiteMat, 0.12, APT_CEIL_H, 2.10, 3.22, APT_CEIL_H * 0.5, 1.05);

  // ---- Window wall (rz = 2.10) with large sliding doors to balcony ----
  // Header beam above windows
  addBox(wallWhiteMat, 6.48, 0.42, 0.18, 0, APT_CEIL_H - 0.21, 2.10);
  // Thin pillars
  addBox(wallWhiteMat, 0.36, APT_CEIL_H, 0.18, -3.04, APT_CEIL_H * 0.5, 2.10);
  addBox(wallWhiteMat, 1.05, APT_CEIL_H, 0.18, -0.32, APT_CEIL_H * 0.5, 2.10);
  addBox(wallWhiteMat, 0.50, APT_CEIL_H, 0.18, 2.95, APT_CEIL_H * 0.5, 2.10);
  // Washitsu large picture window (clear glass, low sill)
  addBox(wallWhiteMat, 2.02, 0.36, 0.18, -1.85, 0.18, 2.10);
  addBox(doorGlassMat, 1.98, 1.72, 0.025, -1.85, 1.22, 2.10, 'apt_washitsu_glass');
  addBox(aluMat, 2.02, 0.04, 0.09, -1.85, 0.37, 2.10);
  addBox(aluMat, 2.02, 0.04, 0.09, -1.85, 2.09, 2.10);
  // Sliding glass balcony door track + 2 animated doors (open wide automatically when near!)
  addBox(aluMat, 2.54, 0.04, 0.14, 1.45, 0.02, 2.10);
  addBox(aluMat, 2.54, 0.04, 0.14, 1.45, 2.10, 2.10);
  const makeSlidePanel = (xInit) => {
    const g = new THREE.Group();
    const gp = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.04, 0.022), doorGlassMat);
    gp.position.set(0, 1.04, 0);
    g.add(gp);
    for (const fx of [-0.62, 0.62]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.045, 2.08, 0.05), aluMat);
      f.position.set(fx, 1.04, 0);
      g.add(f);
    }
    const topF = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.045, 0.05), aluMat);
    topF.position.set(0, 2.07, 0);
    g.add(topF);
    const botF = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.045, 0.05), aluMat);
    botF.position.set(0, 0.03, 0);
    g.add(botF);
    g.position.set(xInit, 0, 2.10);
    root.add(g);
    return g;
  };
  const slideDoorL = makeSlidePanel(0.83);
  const slideDoorR = makeSlidePanel(2.07);

  // ---- Interior partition walls (mirrors WALL_BOXES!) ----
  for (const w of WALL_BOXES) {
    if (w.minZ === 2.02) continue; // window wall built explicitly above
    const bw = w.maxX - w.minX;
    const bd = w.maxZ - w.minZ;
    const cx = (w.minX + w.maxX) * 0.5;
    const cz = (w.minZ + w.maxZ) * 0.5;
    if (w.kind === 'counter') {
      // Modern open kitchen peninsula counter with quartz top
      addBox(woodTrimMat, bw, 0.90, bd - 0.06, cx, 0.45, cz);
      addBox(quartzMat, bw + 0.04, 0.055, bd + 0.14, cx, 0.928, cz - 0.04);
      addBox(wallWhiteMat, bw, 0.16, 0.12, cx, 1.03, cz + 0.10);
    } else {
      const mat = cz > 8.3 && cx < -0.7 ? bathWallMat : wallWhiteMat;
      addBox(mat, bw, APT_CEIL_H, bd, cx, APT_CEIL_H * 0.5, cz);
    }
  }
  // Kitchen rear counter with stainless sink area
  addBox(woodTrimMat, 0.66, 0.86, 1.65, 2.86, 0.43, 7.60);
  addBox(quartzMat, 0.68, 0.05, 1.68, 2.85, 0.885, 7.60);
  addBox(brushedMat, 0.46, 0.04, 0.52, 2.82, 0.91, 7.35);
  // Bathroom wall liner & mirror cabinet in washroom
  addBox(bathWallMat, 0.06, APT_CEIL_H, 1.32, -3.14, APT_CEIL_H * 0.5, 9.08);
  addBox(quartzMat, 0.52, 0.82, 0.85, -2.90, 0.41, 7.80);
  addBox(brushedMat, 0.04, 0.72, 0.68, -3.13, 1.48, 7.80);

  // Clean aluminum skirting baseboards along corridor & living walls
  addBox(woodTrimMat, 0.02, 0.07, 11.7, -3.15, 0.035, 8.0);
  addBox(woodTrimMat, 0.02, 0.07, 11.7, 3.15, 0.035, 8.0);

  // ---- Ceiling LED lighting fixtures ----
  const ceilLights = [
    [1.35, 4.35, 0.56], // LDK
    [-1.85, 4.35, 0.48], // Washitsu
    [2.00, 7.55, 0.36], // Kitchen
    [-1.90, 11.80, 0.48], // Master bed
    [1.90, 11.80, 0.44], // Bed 2
    [0.0, 9.40, 0.28], // Corridor
  ];
  for (const [lx, lz, sz] of ceilLights) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(sz * 0.5, sz * 0.5, 0.05, 16), ledGlowMat);
    disc.position.set(lx, APT_CEIL_H - 0.025, lz);
    root.add(disc);
  }
  // 2 lightweight warm interior PointLights (enabled only while inside 704!)
  const ldkLight = new THREE.PointLight('#fff3dc', 0, 14, 1.5);
  ldkLight.position.set(1.25, 2.25, 4.4);
  root.add(ldkLight);
  const hallLight = new THREE.PointLight('#fff1d6', 0, 12, 1.6);
  hallLight.position.set(0.0, 2.25, 10.6);
  root.add(hallLight);

  // ---- Load BOB 1.3.3 furniture GLB & populate all 3LDK rooms ----
  let furnDisposed = false;
  const loader = new GLTFLoader();
  const furnUrl = new URL('../assets/models/apartment_furniture_bob.glb?v=38', import.meta.url).href;
  loader.load(furnUrl, ({ scene }) => {
    if (furnDisposed) return;
    const templates = {};
    const fMats = {
      Fabric: new THREE.MeshStandardMaterial({ color: '#6b7d8e', roughness: 0.92, metalness: 0.0 }),
      Oak: makeMat({ color: '#c49d72', roughness: 0.58, metalness: 0.04 }, oakSet, 1, 1),
      ChairOak: makeMat({ color: '#b58e64', roughness: 0.60, metalness: 0.04 }, oakSet, 1, 1),
      DarkTrim: new THREE.MeshStandardMaterial({ color: '#14181f', roughness: 0.22, metalness: 0.30 }),
      Linen: new THREE.MeshStandardMaterial({ color: '#f0eee8', roughness: 0.90, metalness: 0.0 }),
      LinenBlue: new THREE.MeshStandardMaterial({ color: '#d8e4ee', roughness: 0.90, metalness: 0.0 }),
      BrushedSteel: makeMat({ color: '#cfd6de', roughness: 0.30, metalness: 0.72 }, brSet, 1, 1),
      Porcelain: new THREE.MeshStandardMaterial({ color: '#f2f5f8', roughness: 0.18, metalness: 0.05 }),
      WhiteAppliance: new THREE.MeshStandardMaterial({ color: '#eef1f5', roughness: 0.30, metalness: 0.08 }),
      ApplianceGrey: new THREE.MeshStandardMaterial({ color: '#d8dce2', roughness: 0.52, metalness: 0.22 }),
      PotClay: new THREE.MeshStandardMaterial({ color: '#b8987b', roughness: 0.88, metalness: 0.0 }),
      PlantGreen: new THREE.MeshStandardMaterial({ color: '#3b6a38', roughness: 0.86, metalness: 0.0 }),
    };
    matsToDispose.push(...Object.values(fMats));

    scene.traverse((m) => {
      if (!m.isMesh) return;
      const mn = m.material?.name || '';
      templates[m.name] = { geo: m.geometry, mat: fMats[mn] || m.material };
    });

    const place = (names, x, y, z, ry = 0, scale = 1) => {
      const list = Array.isArray(names) ? names : [names];
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = ry;
      if (scale !== 1) g.scale.setScalar(scale);
      for (const nm of list) {
        const t = templates[nm];
        if (!t) continue;
        const mesh = new THREE.Mesh(t.geo, t.mat);
        mesh.receiveShadow = true;
        g.add(mesh);
      }
      root.add(g);
    };

    // LDK Living area (sofa facing TV on accent wall!)
    place('sofa', 1.06, 0, 4.12, Math.PI * 0.5);
    place('low_table', 1.98, 0, 4.12, Math.PI * 0.5);
    place(['tv_unit', 'tv_screen'], 2.94, 0, 4.12, -Math.PI * 0.5);
    place(['plant_pot', 'plant_leaves'], 2.75, 0, 2.55, 0.4);
    place('ac_indoor', 2.80, 2.08, 2.24, Math.PI);

    // LDK Dining area (1 table + 4 chairs)
    place('table_dining', 2.20, 0, 5.84, 0);
    place('chair', 1.85, 0, 5.32, Math.PI);
    place('chair', 2.55, 0, 5.32, Math.PI);
    place('chair', 1.85, 0, 6.26, 0);
    place('chair', 2.55, 0, 6.26, 0);

    // Kitchen appliances
    place('fridge', 2.82, 0, 8.10, -Math.PI * 0.5);
    place('kitchen_hood', 2.86, 1.56, 7.80, -Math.PI * 0.5);

    // Washitsu / room 3 low table & plant
    place('low_table', -1.85, 0.02, 4.40, 0, 0.92);
    place(['plant_pot', 'plant_leaves'], -2.75, 0.02, 2.65, 1.2, 0.85);

    // Balcony outdoor chairs & AC outdoor unit (does not block panoramic view!)
    place('chair', -1.40, 0, 1.15, 0.35);
    place('chair', -0.45, 0, 1.15, -0.35);
    place('ac_outdoor', 2.65, 0, 1.72, Math.PI);

    // Washroom & bathroom
    place('washer', -2.84, 0, 7.12, Math.PI * 0.5);
    place('bathtub', -2.52, 0, 9.32, 0);

    // Toilet
    place('toilet', 1.48, 0, 9.38, Math.PI);

    // Master bedroom (double bed + AC)
    place(['bed_double_frame', 'bed_double_linen'], -2.40, 0, 12.40, Math.PI);
    place('ac_indoor', -2.96, 2.08, 12.40, Math.PI * 0.5);

    // Bedroom 2 (single bed + study desk & chair)
    place(['bed_single_frame', 'bed_single_linen'], 2.62, 0, 12.45, Math.PI);
    place('desk', 2.42, 0, 10.22, Math.PI);
    place('chair', 2.42, 0, 10.72, 0);
  }, undefined, () => {});

  let doorOpen = 0.25;
  let interiorActive = false;
  let currentIsDay = true;

  function applyLights() {
    if (!interiorActive) {
      ldkLight.intensity = 0;
      hallLight.intensity = 0;
      return;
    }
    const mult = currentIsDay ? 0.42 : 1.45;
    ldkLight.intensity = 8.5 * mult;
    hallLight.intensity = 6.0 * mult;
  }

  return {
    root,
    setInteriorActive(active) {
      interiorActive = Boolean(active);
      applyLights();
    },
    time(preset) {
      currentIsDay = Boolean(preset?.isDay);
      ledGlowMat.color.set(currentIsDay ? '#f4f0e6' : '#fff5d8');
      applyLights();
    },
    update(px, pz, insideHome) {
      const [rx, rz] = worldToApartmentLocal(px, pz);
      const wantsOpen = insideHome && rz < 4.2 && rz > -0.5 && rx > -0.5 && rx < 3.2;
      const target = wantsOpen ? 1.0 : 0.35;
      doorOpen += (target - doorOpen) * 0.14;
      // Slide left door slightly right and right door further right toward pillar
      slideDoorL.position.x = 0.83 - doorOpen * 0.58;
      slideDoorR.position.x = 2.07 + doorOpen * 0.35;
    },
    dispose() {
      furnDisposed = true;
      root.traverse((o) => {
        if (o.geometry?.dispose) o.geometry.dispose();
      });
      for (const m of matsToDispose) m?.dispose?.();
      root.removeFromParent();
    },
  };
}
