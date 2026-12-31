import {retainingWalls, steelSpan, viaductSection, viaductJoints, pier} from './bridge-art.js?v=67';
/**
 * 僕、アルバイトォォ！3D — 実在鉄道路線の本格3D線路＆Poly Haven級プロシージャルPBR電車（v4.13.0）
 * 1) 国土地理院の鉄道中心線（1km・4km・所沢市全域 45km）へ、
 *    バラスト道床・PC枕木・4本の高金属レール（1,067mm狭軌複線）・架線柱・架線を敷設。
 * 2) 西武2000系（クラシックイエロー）＆ 西武30000系（スマイルトレイン・ステンレス）を
 *    Albedo + Normal + Packed ORM（R=AO, G=Roughness, B=Metalness）+ 夜間Emissive の PBR で描画し、
 *    西武新宿線（新所沢・航空公園）と外周幹線（池袋線・狭山線・武蔵野線等）へ複数編成を走らせる。
 * buildRailwayRoutes / TRACK_GAUGE / TRACK_CENTER_OFFSET は DOM / WebGL 非依存で単体テスト可能。
 */
import { SEIBU_SHINJUKU_ROUTE, chainPolylines, buildPolylineTable, samplePolyline } from './town-life.js?v=67';
import {
  getRailElevation, guardPoint,
  UNDERPASS_BRIDGES,
  VIADUCT_SPANS,
  LEVEL_CROSSINGS,
  isPierClearOfRoads,
  computeCrossingGateState,
} from './railway-grade.js?v=67';

export const TRACK_GAUGE = 1.07; // 1,067 mm narrow gauge (m)
export const TRACK_CENTER_OFFSET = 1.815; // double-track center offset (m)
export const RAIL_OFFSETS = [
  -TRACK_CENTER_OFFSET - TRACK_GAUGE * 0.5, // -2.35
  -TRACK_CENTER_OFFSET + TRACK_GAUGE * 0.5, // -1.28
  TRACK_CENTER_OFFSET - TRACK_GAUGE * 0.5,  // +1.28
  TRACK_CENTER_OFFSET + TRACK_GAUGE * 0.5,  // +2.35
];
export const RAIL_TOP_OFFSET = 0.30; // top of steel rail relative to ground (m)
export const TRAIN_CAR_LENGTH = 16.4;
export const TRAIN_CAR_GAP = 17.1;

function minDistToCore(pts, corePts) {
  let best = Infinity;
  const step = Math.max(1, Math.floor(pts.length / 5));
  for (let i = 0; i < pts.length; i += step) {
    const px = pts[i][0], pz = pts[i][1];
    for (let j = 0; j < corePts.length; j++) {
      const d = Math.hypot(px - corePts[j][0], pz - corePts[j][1]);
      if (d < best) best = d;
    }
  }
  return best;
}

/**
 * GSI鉄道ポリライン群から、コアの西武新宿線＋外周主要路線を重複除去して返す
 */
export function buildRailwayRoutes(railPolylines, coreRoute = SEIBU_SHINJUKU_ROUTE) {
  const routes = [];
  if (Array.isArray(coreRoute) && coreRoute.length >= 2) {
    const table = buildPolylineTable(coreRoute);
    routes.push({ id: 'seibu_shinjuku', name: '西武新宿線', pts: coreRoute, len: table.totalLen, table });
  }
  const chained = chainPolylines(railPolylines || [], 26.0);
  let outerIdx = 0;
  for (const ch of chained) {
    if (ch.len < 1200) continue;
    // Skip duplicate chains that largely follow the Seibu Shinjuku core corridor
    if (coreRoute && minDistToCore(ch.pts, coreRoute) < 120) continue;
    const table = buildPolylineTable(ch.pts);
    routes.push({ id: `outer_rail_${outerIdx++}`, name: `所沢鉄道線${outerIdx}`, pts: ch.pts, len: table.totalLen, table });
    if (routes.length >= 6) break;
  }
  return routes;
}

function makeBucket() {
  return { pos: [], nor: [], uv: [], idx: [] };
}

function pushQuad(b, p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1) {
  const base = b.pos.length / 3;
  b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
  b.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
  b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function finalizeBucket(THREE, b, mat, parent, name) {
  if (b.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geo.setIndex(b.idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

function mergeSimpleBoxes(THREE, specs) {
  const pos = [], nor = [], uv = [], idx = [];
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const pA = unit.attributes.position, nA = unit.attributes.normal, uA = unit.attributes.uv, iA = unit.index;
  for (const s of specs) {
    const start = pos.length / 3;
    const rx = s.rx || 0, ry = s.ry || 0, rz = s.rz || 0;
    const dummy = (rx || ry || rz) ? new THREE.Object3D() : null;
    const m4 = dummy ? new THREE.Matrix4() : null;
    const nm = dummy ? new THREE.Matrix3() : null;
    const v = dummy ? new THREE.Vector3() : null;
    const n = dummy ? new THREE.Vector3() : null;
    if (dummy) {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(s.w, s.h, s.d);
      dummy.updateMatrix();
      m4.copy(dummy.matrix);
      nm.getNormalMatrix(m4);
    }
    for (let i = 0; i < pA.count; i++) {
      if (dummy) {
        v.fromBufferAttribute(pA, i).applyMatrix4(m4);
        n.fromBufferAttribute(nA, i).applyNormalMatrix(nm).normalize();
        pos.push(v.x, v.y, v.z);
        nor.push(n.x, n.y, n.z);
      } else {
        pos.push(pA.getX(i) * s.w + s.x, pA.getY(i) * s.h + s.y, pA.getZ(i) * s.d + s.z);
        nor.push(nA.getX(i), nA.getY(i), nA.getZ(i));
      }
      uv.push(uA.getX(i), uA.getY(i));
    }
    for (let i = 0; i < iA.count; i++) idx.push(start + iA.getX(i));
  }
  unit.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * 流線型の通勤電車ボディ（3マテリアルグループ: 0=側面, 1=前面/後面, 2=屋根肩）
 * 車輪底 y = 0.30m（レール上面）を基準に車体下端 y = 0.88m〜上端 y = 3.84m。
 */
function createTrainCarGeometry(THREE) {
  const hw = 1.43; // 2.86 m wide
  const hl = TRAIN_CAR_LENGTH * 0.5 - 0.1; // 8.1 m half-length
  const yBot = 0.88;
  const yShoulder = 3.56;
  const yTop = 3.84;
  const hwTop = 1.24;

  const pos = [], nor = [], uv = [], idx = [];
  const groups = [];

  const pushFace = (p0, p1, p2, p3, nx, ny, nz, u0, v0, u1, v1) => {
    const base = pos.length / 3;
    pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
    nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Group 0: Sides (-X, +X) mapped cleanly onto 1024x512 livery textures (v=0 bottom, v=1 top in Three.js)
  let gStart = idx.length;
  // Right side (+X)
  pushFace([hw, yBot, hl], [hw, yBot, -hl], [hw, yShoulder, -hl], [hw, yShoulder, hl], 1, 0, 0, 0, 0, 1, 1);
  // Left side (-X)
  pushFace([-hw, yBot, -hl], [-hw, yBot, hl], [-hw, yShoulder, hl], [-hw, yShoulder, -hl], -1, 0, 0, 0, 0, 1, 1);
  groups.push({ start: gStart, count: idx.length - gStart, materialIndex: 0 });

  // Group 1: Front (+Z) & Rear (-Z) cab faces
  gStart = idx.length;
  pushFace([-hw, yBot, hl], [hw, yBot, hl], [hw, yShoulder, hl], [-hw, yShoulder, hl], 0, 0, 1, 0, 0, 1, 1);
  pushFace([hw, yBot, -hl], [-hw, yBot, -hl], [-hw, yShoulder, -hl], [hw, yShoulder, -hl], 0, 0, -1, 0, 0, 1, 1);
  groups.push({ start: gStart, count: idx.length - gStart, materialIndex: 1 });

  // Group 2: Chamfered roof crown & underside
  gStart = idx.length;
  // Right cantrail slope
  pushFace([hw, yShoulder, hl], [hw, yShoulder, -hl], [hwTop, yTop, -hl], [hwTop, yTop, hl], 0.83, 0.56, 0, 0.0, 0.0, 0.12, 1.0);
  // Left cantrail slope
  pushFace([-hwTop, yTop, hl], [-hwTop, yTop, -hl], [-hw, yShoulder, -hl], [-hw, yShoulder, hl], -0.83, 0.56, 0, 0.88, 0.0, 1.0, 1.0);
  // Roof flat deck
  pushFace([-hwTop, yTop, hl], [hwTop, yTop, hl], [hwTop, yTop, -hl], [-hwTop, yTop, -hl], 0, 1, 0, 0.12, 0.0, 0.88, 1.0);
  // Front & rear roof brow caps
  pushFace([-hw, yShoulder, hl], [hw, yShoulder, hl], [hwTop, yTop, hl], [-hwTop, yTop, hl], 0, 0.5, 0.86, 0.2, 0.0, 0.8, 0.1);
  pushFace([hw, yShoulder, -hl], [-hw, yShoulder, -hl], [-hwTop, yTop, -hl], [hwTop, yTop, -hl], 0, 0.5, -0.86, 0.2, 0.0, 0.8, 0.1);
  // Underside floor cap
  pushFace([-hw, yBot, -hl], [hw, yBot, -hl], [hw, yBot, hl], [-hw, yBot, hl], 0, -1, 0, 0, 0, 1, 1);
  groups.push({ start: gStart, count: idx.length - gStart, materialIndex: 2 });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  for (const g of groups) geo.addGroup(g.start, g.count, g.materialIndex);
  return geo;
}

/**
 * 屋根上の集中冷房装置2基＋シングルアームパンタグラフ＋アンテナ
 */
function createTrainRoofDetailGeo(THREE) {
  return mergeSimpleBoxes(THREE, [
    // Two rooftop HVAC chiller units
    { x: 0, y: 4.02, z: -3.2, w: 1.88, h: 0.36, d: 3.7 },
    { x: 0, y: 4.02, z: 3.2, w: 1.88, h: 0.36, d: 3.7 },
    { x: 0, y: 4.21, z: -3.2, w: 1.35, h: 0.04, d: 3.1 },
    { x: 0, y: 4.21, z: 3.2, w: 1.35, h: 0.04, d: 3.1 },
    // Single-arm pantograph (seamlessly connected lower arm -> elbow -> upper arm -> collector bow at y=5.08m)
    { x: 0, y: 3.94, z: -0.05, w: 1.15, h: 0.16, d: 0.95 },
    { x: 0, y: 4.30, z: -0.24, w: 0.13, h: 0.72, d: 0.11, rx: -0.58 },
    { x: 0, y: 4.78, z: -0.22, w: 0.10, h: 0.76, d: 0.09, rx: 0.62 },
    { x: 0, y: 5.08, z: 0.00, w: 1.72, h: 0.06, d: 0.16 }, // collector bow directly on upper arm tip
    // Radio antenna
    { x: 0, y: 4.04, z: 6.4, w: 0.18, h: 0.38, d: 0.42 },
  ]);
}

/**
 * 床下機器・2台車（8輪フランジ付き・車輪底 y=0.30m でレール上面にピッタリ接地！）＋連結幌
 */
function createTrainUnderbodyGeo(THREE) {
  const specs = [
    // Underframe VVVF inverter & compressor boxes
    { x: 0, y: 0.66, z: 0, w: 2.38, h: 0.44, d: 7.4 },
    { x: -0.8, y: 0.62, z: 2.6, w: 0.65, h: 0.38, d: 1.8 },
    { x: 0.8, y: 0.62, z: -2.4, w: 0.65, h: 0.38, d: 1.8 },
    // Rubber gangway bellows (front/rear skirts kept subtle)
    { x: 0, y: 2.2, z: 8.22, w: 1.28, h: 2.45, d: 0.22 },
    // Front/rear lower steel anti-climber skirt
    { x: 0, y: 0.56, z: 7.98, w: 2.52, h: 0.52, d: 0.28 },
    { x: 0, y: 0.56, z: -7.98, w: 2.52, h: 0.52, d: 0.28 },
  ];
  // 2 twin-axle bogies at z = ±5.1m; wheel bottom = 0.30m (exact rail top!)
  for (const bz of [-5.1, 5.1]) {
    specs.push({ x: 0, y: 0.66, z: bz, w: 2.02, h: 0.34, d: 2.4 });
    for (const axOff of [-0.88, 0.88]) {
      for (const sx of [-0.535, 0.535]) {
        // Steel wheel (diameter = 0.68m -> center at 0.30 + 0.34 = 0.64m)
        specs.push({ x: sx, y: 0.64, z: bz + axOff, w: 0.14, h: 0.68, d: 0.68 });
      }
      // Axle bar
      specs.push({ x: 0, y: 0.64, z: bz + axOff, w: 1.18, h: 0.12, d: 0.12 });
    }
  }
  return mergeSimpleBoxes(THREE, specs);
}

/**
 * 複線用H型鋼架線柱（高さ6.2m・両側柱＋上部梁＋吊架碍子2本）
 */
function createCatenaryGantryGeo(THREE) {
  return mergeSimpleBoxes(THREE, [
    { x: -4.15, y: 3.05, z: 0, w: 0.24, h: 6.3, d: 0.24 },
    { x: 4.15, y: 3.05, z: 0, w: 0.24, h: 6.3, d: 0.24 },
    { x: 0, y: 5.72, z: 0, w: 8.65, h: 0.24, d: 0.22 },
    { x: 0, y: 5.36, z: 0, w: 8.3, h: 0.10, d: 0.14 },
    // Insulator dropper arms above each track centerline (±1.815m)
    { x: -TRACK_CENTER_OFFSET, y: 5.35, z: 0, w: 0.12, h: 0.48, d: 0.12 },
    { x: TRACK_CENTER_OFFSET, y: 5.35, z: 0, w: 0.12, h: 0.48, d: 0.12 },
  ]);
}

export function createRailways(THREE, parent, getGroundY, registry, opts = {}) {
  const group = new THREE.Group();
  group.name = 'tokorozawa_railways';
  parent.add(group);

  const texLoader = new THREE.TextureLoader();
  const baseUrl = new URL('../assets/textures/rail/', import.meta.url).href;
  const loadTex = (name, isSRGB = false, repeat = false) => {
    const t = texLoader.load(`${baseUrl}${name}?v=33`);
    if (isSRGB) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    registry?.push(t);
    return t;
  };

  // ---- 1. Load Poly Haven-grade procedural PBR maps (R=AO, G=Roughness, B=Metalness) ----
  const ballastAlb = loadTex('track_ballast_albedo.webp', true, true);
  const ballastNor = loadTex('track_ballast_normal.webp', false, true);
  const ballastOrm = loadTex('track_ballast_orm.webp', false, true);

  const sideEm = loadTex('train_side_emissive.webp', true, false);
  const frontAlb = loadTex('train_front_albedo.webp', true, false);
  const frontNor = loadTex('train_front_normal.webp', false, false);
  const frontOrm = loadTex('train_front_orm.webp', false, false);
  const frontEm = loadTex('train_front_emissive.webp', true, false);
  const roofAlb = loadTex('train_roof_albedo.webp', true, false);
  const roofNor = loadTex('train_roof_normal.webp', false, false);
  const roofOrm = loadTex('train_roof_orm.webp', false, false);

  const makeLiveryMats = (mode) => {
    const alb = loadTex(`train_${mode}_albedo.webp`, true, false);
    const nor = loadTex(`train_${mode}_normal.webp`, false, false);
    const orm = loadTex(`train_${mode}_orm.webp`, false, false);
    const sideMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: alb,
      normalMap: nor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      aoMap: orm,
      aoMapIntensity: 0.72,
      roughnessMap: orm,
      metalnessMap: orm,
      roughness: 1.0,
      metalness: 1.0,
      emissiveMap: sideEm,
      emissive: '#ffdca2',
      emissiveIntensity: 0.9,
      envMapIntensity: 1.4,
    });
    const endMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: frontAlb,
      normalMap: frontNor,
      normalScale: new THREE.Vector2(0.85, 0.85),
      aoMap: frontOrm,
      aoMapIntensity: 0.7,
      roughnessMap: frontOrm,
      metalnessMap: frontOrm,
      roughness: 1.0,
      metalness: 1.0,
      emissiveMap: frontEm,
      emissive: '#ffebb8',
      emissiveIntensity: 0.95,
      envMapIntensity: 1.35,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: roofAlb,
      normalMap: roofNor,
      normalScale: new THREE.Vector2(0.75, 0.75),
      aoMap: roofOrm,
      aoMapIntensity: 0.65,
      roughnessMap: roofOrm,
      metalnessMap: roofOrm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 0.9,
    });
    return [sideMat, endMat, roofMat];
  };

  const ballastMat = new THREE.MeshStandardMaterial({
    color: '#d8d4ce',
    map: ballastAlb,
    normalMap: ballastNor,
    normalScale: new THREE.Vector2(1.05, 1.05),
    aoMap: ballastOrm,
    aoMapIntensity: 0.82,
    roughnessMap: ballastOrm,
    metalnessMap: ballastOrm,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 0.45,
  });
  const msConc = opts.pbr?.sets?.ms_concrete || null;
  const msMill = opts.pbr?.sets?.ms_mill_steel || null;
  const viaductMat = new THREE.MeshStandardMaterial({
    color: '#b6b4ae',
    map: loadTex('bridge_concrete.webp',true,true),
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: msConc?.roughnessMap || null,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.25,
  });
  const girderMat = new THREE.MeshStandardMaterial({
    color: '#3e5f6a',
    map: loadTex('bridge_steel.webp',true,true),
    normalMap: msMill?.normalMap || null,
    normalScale: new THREE.Vector2(0.50, 0.50),
    roughnessMap: msMill?.roughnessMap || null,
    emissive: '#111b20',
    emissiveIntensity: 0.24,
    roughness: 0.42,
    metalness: 0.50,
    envMapIntensity: 0.85,
  });
  const crossingDeckMat = new THREE.MeshStandardMaterial({
    color: '#4f555e',
    map: msConc?.map || null,
    normalMap: msConc?.normalMap || null,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: msConc?.roughnessMap || null,
    roughness: 0.90,
    metalness: 0.06,
  });
  const makeHazardStripeTex = (diag = true) => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f5c418';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#181c22';
    if (diag) {
      for (let x = -64; x < 320; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 64);
        ctx.lineTo(x + 24, 64);
        ctx.lineTo(x + 48, 0);
        ctx.lineTo(x + 24, 0);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      for (let x = 0; x < 256; x += 32) {
        ctx.fillRect(x, 0, 16, 64);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    registry?.push(t);
    return t;
  };
  const hazardTex = makeHazardStripeTex(true);
  const poleStripeTex = makeHazardStripeTex(false);
  const hazardMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: hazardTex,
    roughness: 0.55,
    metalness: 0.12,
    emissive: '#4d3a07',
    emissiveIntensity: 0.28,
  });
  const poleStripeMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: poleStripeTex,
    roughness: 0.48,
    metalness: 0.18,
  });
  const signWhiteMat = new THREE.MeshStandardMaterial({ color: '#f3f5f7', roughness: 0.52, metalness: 0.08 });
  const housingDarkMat = new THREE.MeshStandardMaterial({ color: '#1b2028', roughness: 0.62, metalness: 0.35 });
  const soffitLight = new THREE.MeshBasicMaterial({color:'#fff1cc',toneMapped:false});
  const lampOffMat = new THREE.MeshBasicMaterial({ color: '#3b0b0f' });
  const lampOnMat = new THREE.MeshBasicMaterial({ color: '#ff2b38', toneMapped: false });
  const railSteelMat = new THREE.MeshStandardMaterial({
    color: '#dce4ee',
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.55,
  });
  const gantryMat = new THREE.MeshStandardMaterial({
    color: '#7c8796',
    roughness: 0.56,
    metalness: 0.62,
    envMapIntensity: 1.0,
  });
  const wireMat = new THREE.MeshBasicMaterial({ color: '#1e2530',side:THREE.DoubleSide });
  const roofDetailMat = new THREE.MeshStandardMaterial({
    color: '#b4bcc8',
    roughness: 0.46,
    metalness: 0.55,
    envMapIntensity: 1.15,
  });
  const underbodyMat = new THREE.MeshStandardMaterial({
    color: '#252b36',
    roughness: 0.68,
    metalness: 0.52,
  });
  const lampBeamMat = new THREE.MeshBasicMaterial({
    map: opts.atlases?.lightPoolTex || null,
    color: '#fff3c4',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const yellowMats = makeLiveryMats('yellow');
  const smileMats = makeLiveryMats('smile');

  // ---- 2. 3D Tracks, Grade Separation Bridges, Viaducts & Catenary Builders ----
  const railElev = (x, z) => getRailElevation(x, z, getGroundY);
  const railGroundY = (x, z) => getRailElevation(x, z, getGroundY).y;

  const trackLayers = new Map();
  const pierBodies=new Map(),wallBodies=[];
  for(let i=-156;i<148;i+=4)for(const side of [-1,1]){
    const [x,z]=guardPoint(i,side*5.26),[u,v]=guardPoint(i+4,side*5.26);
    wallBodies.push({x:(x+u)/2,z:(z+v)/2,w:.23,l:Math.hypot(u-x,v-z)/2,
      yaw:Math.atan2(u-x,v-z),kind:'wall'});
  }
  const layerSpecs = new Map();
  const gantryGeo = createCatenaryGantryGeo(THREE);
  const ownedGeos = [gantryGeo];
  const allPolylines = [];

  const structGroup = new THREE.Group();
  structGroup.name = 'rail_grade_structures';
  group.add(structGroup);

  const crossingsGroup = new THREE.Group();
  crossingsGroup.name = 'rail_level_crossings';
  group.add(crossingsGroup);
  const crossingControllers = [];

  function pushBoxOriented(b, cx, cy, cz, w, h, d, yaw = 0) {
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const xf = (lx, ly, lz) => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
    const nf = (nx, ny, nz) => [nx * c + nz * s, ny, -nx * s + nz * c];
    // +Z
    pushQuad(b, xf(-hw, -hh, hd), xf(hw, -hh, hd), xf(hw, hh, hd), xf(-hw, hh, hd), ...nf(0, 0, 1), 0, 0, w * 0.4, h * 0.4);
    // -Z
    pushQuad(b, xf(hw, -hh, -hd), xf(-hw, -hh, -hd), xf(-hw, hh, -hd), xf(hw, hh, -hd), ...nf(0, 0, -1), 0, 0, w * 0.4, h * 0.4);
    // +X
    pushQuad(b, xf(hw, -hh, hd), xf(hw, -hh, -hd), xf(hw, hh, -hd), xf(hw, hh, hd), ...nf(1, 0, 0), 0, 0, d * 0.4, h * 0.4);
    // -X
    pushQuad(b, xf(-hw, -hh, -hd), xf(-hw, -hh, hd), xf(-hw, hh, hd), xf(-hw, hh, -hd), ...nf(-1, 0, 0), 0, 0, d * 0.4, h * 0.4);
    // +Y
    pushQuad(b, xf(-hw, hh, hd), xf(hw, hh, hd), xf(hw, hh, -hd), xf(-hw, hh, -hd), 0, 1, 0, 0, 0, w * 0.4, d * 0.4);
    // -Y
    pushQuad(b, xf(-hw, -hh, -hd), xf(hw, -hh, -hd), xf(hw, -hh, hd), xf(-hw, -hh, hd), 0, -1, 0, 0, 0, w * 0.4, d * 0.4);
  }

  function buildUnderpassStructures() {
    while (structGroup.children.length > 0) {
      const ch = structGroup.children.pop();
      ch.geometry?.dispose?.();
    }
    const concB = makeBucket();
    const girderB = makeBucket();
    const hazardB = makeBucket();
    const trim=makeBucket(),dark=makeBucket(),light=makeBucket();
    const parts={box:pushBoxOriented,quad:pushQuad,concrete:concB,steel:girderB,hazard:hazardB,
      ground:getGroundY,trim,dark,light};
    retainingWalls(parts);

    for (const b of UNDERPASS_BRIDGES) {
      const ux = Math.sin(b.railYaw), uz = Math.cos(b.railYaw);
      const roadFloorY = getGroundY(b.x, b.z);
      const deckTop = b.bridgeY + 0.16;
      const deckBot = b.bridgeY - b.girderDepth;
      const abutBot = Math.min(roadFloorY - 4.2, deckBot - 5.2);
      const abutH = Math.max(2.0, deckBot - .54 - abutBot);
      const abutY = abutBot + abutH * 0.5;

      // Left & right reinforced concrete bridge abutments seated deep below road cut
      for (const sgn of [-1, 1]) {
        const ax = b.x + ux * sgn * (b.spanHalf + 1.0);
        const az = b.z + uz * sgn * (b.spanHalf + 1.0);
        pushBoxOriented(concB, ax, abutY, az, 10.6, abutH, 2.2, b.railYaw);

        pushBoxOriented(concB,ax+ux*sgn*1.13,(deckTop+deckBot-.54)/2,az+uz*sgn*1.13,
          10.6,deckTop-deckBot+.54,1.43,b.railYaw);
        if(b===UNDERPASS_BRIDGES[0])continue;
        // Compact cheek/wing retaining walls seated deeply into terrain outside ±(roadWidth*0.5 + 1.85m)
        const rux = Math.sin(b.roadYaw), ruz = Math.cos(b.roadYaw);
        const rrx = -ruz, rrz = rux;
        const wallOff = b.roadWidth * 0.5 + 1.85;
        for (const ws of [-1, 1]) {
          const wx = b.x + rux * sgn * 6.2 + rrx * ws * wallOff;
          const wz = b.z + ruz * sgn * 6.2 + rrz * ws * wallOff;
          const wy = getGroundY(wx, wz);
          const wingBot = Math.min(roadFloorY, wy) - 3.5;
          const wingTop = Math.min(b.bridgeY + 0.05, Math.max(wy + 0.65, deckBot + 0.55));
          const wh = Math.max(1.8, wingTop - wingBot);
          pushBoxOriented(concB, wx, wingBot + wh * 0.5, wz, 0.85, wh, 8.2, b.roadYaw);
        }
      }

      steelSpan(parts,b);
    }
    finalizeBucket(THREE,trim,gantryMat,structGroup,'rail_underpass_trim');
    finalizeBucket(THREE,dark,housingDarkMat,structGroup,'rail_underpass_drains');
    finalizeBucket(THREE,light,soffitLight,structGroup,'rail_underpass_lights');
    finalizeBucket(THREE, concB, viaductMat, structGroup, 'rail_underpass_abutments');
    finalizeBucket(THREE, girderB, girderMat, structGroup, 'rail_underpass_girders');
    finalizeBucket(THREE, hazardB, hazardMat, structGroup, 'rail_underpass_hazard');
  }

  function buildLevelCrossings() {
    while (crossingsGroup.children.length > 0) {
      const ch = crossingsGroup.children.pop();
      ch.traverse((o) => { if (o.geometry && !ownedGeos.includes(o.geometry)) o.geometry.dispose(); });
    }
    crossingControllers.length = 0;

    const haloGeo = new THREE.PlaneGeometry(0.95, 0.95);
    const slabGeo = new THREE.BoxGeometry(1, 0.16, 7.6);
    const mastGeo = new THREE.CylinderGeometry(0.085, 0.095, 4.15, 8);
    const baseBoxGeo = new THREE.BoxGeometry(0.42, 0.95, 0.42);
    const crossBarGeo = new THREE.BoxGeometry(1.18, 0.14, 0.06);
    const lampBoxGeo = new THREE.BoxGeometry(0.96, 0.36, 0.22);
    const diskGeo = new THREE.CircleGeometry(0.135, 14);
    const armGeo = new THREE.BoxGeometry(1, 0.075, 0.075);
    const cwGeo = new THREE.BoxGeometry(0.55, 0.18, 0.16);
    ownedGeos.push(haloGeo, slabGeo, mastGeo, baseBoxGeo, crossBarGeo, lampBoxGeo, diskGeo, armGeo, cwGeo);

    for (const c of LEVEL_CROSSINGS) {
      const cg = new THREE.Group();
      cg.name = `crossing_${c.id}`;
      const cy = railGroundY(c.x, c.z);
      cg.position.set(c.x, cy, c.z);
      crossingsGroup.add(cg);

      // Flush precast crossing deck slab spanning the carriageway across both tracks
      const yayoi=c.id==='yayoi_local';
      const slab = new THREE.Mesh(slabGeo, crossingDeckMat);
      slab.scale.set(c.roadWidth + 1.0, 1, 1);
      slab.position.set(0, 0.22, 0);
      slab.rotation.y = c.railYaw;
      if(yayoi){
        // Clip the deck to the intersection of the diagonal rail and road strips.
        const skew=c.roadYaw-c.railYaw;
        const geo=slabGeo.clone(),p=geo.attributes.position;
        for(let i=0;i<p.count;i++){
          const lateral=p.getX(i)*(c.roadWidth+.16);
          const along=(p.getZ(i)-lateral*Math.cos(skew))/Math.sin(skew);
          p.setXYZ(i,lateral,p.getY(i),along);
        }
        geo.computeVertexNormals();
        slab.geometry=geo;ownedGeos.push(geo);
        slab.rotation.y=c.roadYaw;slab.scale.setScalar(1);
        slab.position.y=.217;
      }
      slab.name='crossing_deck_'+c.id;
      cg.add(slab);

      const gates = [];
      const lamps = [];
      const roadHalf = c.roadWidth * 0.5;
      const rux = Math.sin(c.roadYaw), ruz = Math.cos(c.roadYaw);
      const rrx = -ruz, rrz = rux;
      // Place warning mast + gate on approaching left side of each road direction (Japanese left-hand drive)
      const armLen = Math.min(7.8, c.roadWidth + 0.55);
      for (const dir of [-1, 1]) {
        const distFromTrack = yayoi?11.7:5.45;
        // Left side when traveling toward crossing along (-dir * rux, -dir * ruz)
        const latOffset = dir * (roadHalf + 0.92);
        const mx = rux * dir * distFromTrack + rrx * latOffset;
        const mz = ruz * dir * distFromTrack + rrz * latOffset;
        const postGroup = new THREE.Group();
        postGroup.position.set(mx, 0, mz);
        // Local +Z faces approaching driver (away from tracks)
        postGroup.rotation.y = c.roadYaw + (dir > 0 ? 0 : Math.PI);
        cg.add(postGroup);

        const mast = new THREE.Mesh(mastGeo, poleStripeMat);
        mast.position.set(0, 2.08, 0);
        postGroup.add(mast);

        const st = new THREE.Mesh(baseBoxGeo, housingDarkMat);
        st.position.set(0, 0.48, 0);
        postGroup.add(st);

        // X-shaped crossbuck sign (踏切標)
        const xb1 = new THREE.Mesh(crossBarGeo, signWhiteMat);
        xb1.position.set(0, 3.55, 0.14);
        xb1.rotation.z = Math.PI * 0.25;
        const xb2 = new THREE.Mesh(crossBarGeo, signWhiteMat);
        xb2.position.set(0, 3.55, 0.14);
        xb2.rotation.z = -Math.PI * 0.25;
        postGroup.add(xb1, xb2);

        // Dual hooded warning lamp housing
        const lbox = new THREE.Mesh(lampBoxGeo, housingDarkMat);
        lbox.position.set(0, 2.48, 0.16);
        postGroup.add(lbox);

        const dL = new THREE.Mesh(diskGeo, lampOffMat);
        dL.position.set(-0.24, 2.48, 0.28);
        const dR = new THREE.Mesh(diskGeo, lampOffMat);
        dR.position.set(0.24, 2.48, 0.28);
        postGroup.add(dL, dR);

        const haloL = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({
          map: opts.atlases?.lightPoolTex || null,
          color: '#ff2430',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }));
        haloL.position.set(-0.24, 2.48, 0.31);
        const haloR = haloL.clone();
        haloR.material = haloL.material.clone();
        haloR.position.set(0.24, 2.48, 0.31);
        postGroup.add(haloL, haloR);
        lamps.push({ dL, dR, haloL, haloR });

        // Tapered striped barrier arm pivoting from driver's left-hand side (local -X mast) across local +X carriageway
        const armPivot = new THREE.Group();
        armPivot.position.set(0.08, 0.96, 0.08);
        armPivot.rotation.z = 1.34;
        postGroup.add(armPivot);

        const arm = new THREE.Mesh(armGeo, poleStripeMat);
        arm.scale.set(armLen, 1, 1);
        arm.position.set(armLen * 0.5, 0, 0);
        const cw = new THREE.Mesh(cwGeo, housingDarkMat);
        cw.position.set(-0.32, 0, 0);
        armPivot.add(arm, cw);
        gates.push({ pivot: armPivot, angle: 1.34 });
      }

      crossingControllers.push({ spec: c, group: cg, gates, lamps, active: false });
    }
  }

  // Track shape and spacing are planned once against the original polylines.
  // Render in small areas so a DEM tile arrival cannot replace a 45 km layer.
  const dirtyTrack = new Set();
  let dirtyStructures = false, nearViaduct = true;
  let railChunksRebuilt = 0;
  const chunkSize = 384, maxChunkItems = 56;
  const intersects = (box, x0, x1, z0, z1) =>
    box.x0 <= x1 && box.x1 >= x0 && box.z0 <= z1 && box.z1 >= z0;

  function planTrack(key, polylines, withCatenary) {
    const cells = new Map(), chunks = [];
    let gantryCount = 0;
    const maxGantries = key === 'core' ? 120 : (key === 'outer' ? 180 : 120);
    const joints = viaductJoints(polylines);
    function insert(kind, item, x, z, x0=x, z0=z, x1=x, z1=z) {
      const cell=Math.floor(x/chunkSize)+':'+Math.floor(z/chunkSize);
      let chunk=cells.get(cell);
      if (!chunk || chunk.items >= maxChunkItems) {
        chunk={key, parent:null, group:null, withCatenary, joints, items:0, spans:[], piers:[], gantries:[],
          x0:Infinity,x1:-Infinity,z0:Infinity,z1:-Infinity};
        cells.set(cell,chunk);
        chunks.push(chunk);
      }
      chunk[kind].push(item);
      chunk.items++;
      chunk.x0=Math.min(chunk.x0,x0,x1); chunk.x1=Math.max(chunk.x1,x0,x1);
      chunk.z0=Math.min(chunk.z0,z0,z1); chunk.z1=Math.max(chunk.z1,z0,z1);
    }
    for (const raw of polylines) {
      if (!raw || raw.length < 2) continue;
      allPolylines.push(raw);
      let cumDist=0, nextGantry=18, nextPier=12;
      for (let i=0;i<raw.length-1;i++) {
        const [ax0,az0]=raw[i], [ax1,az1]=raw[i+1];
        const segLen=Math.hypot(ax1-ax0,az1-az0);
        if(segLen<.8)continue;
        const ux=(ax1-ax0)/segLen, uz=(az1-az0)/segLen;
        const rx=-uz, rz=ux, segYaw=Math.atan2(ux,uz);
        const nearYayoi=Math.min(ax0,ax1)<-490&&Math.max(ax0,ax1)>-500&&
          Math.min(az0,az1)<-132&&Math.max(az0,az1)>-152;
        const steps=Math.max(1,Math.ceil(segLen/(nearYayoi?1.5:12))), subLen=segLen/steps;
        for(let i=0;i<steps;i++){
          const sx0=ax0+ux*(i*subLen), sz0=az0+uz*(i*subLen);
          const sx1=i+1===steps?ax1:ax0+ux*((i+1)*subLen);
          const sz1=i+1===steps?az1:az0+uz*((i+1)*subLen);
          const mx=(sx0+sx1)*.5,mz=(sz0+sz1)*.5;
          const v0=cumDist/3.4,v1=(cumDist+subLen)/3.4;
          cumDist+=subLen;
          insert('spans',{sx0,sz0,sx1,sz1,mx,mz,rx,rz,segYaw,v0,v1,distance:cumDist-subLen,subLen},
            mx,mz,sx0,sz0,sx1,sz1);
        }
        let localPierD=nextPier;
        for(;localPierD<=segLen;localPierD+=26){
          const x=ax0+ux*localPierD,z=az0+uz*localPierD;
          const pe=railElev(x,z);
          if(pe.mode!=='viaduct'||!pe.structure||!isPierClearOfRoads(x,z,pe.structure,13.0))continue;
          const j=Math.min(steps-1,Math.floor(localPierD/subLen));
          const x0=ax0+ux*subLen*j,z0=az0+uz*subLen*j;
          const x1=ax0+ux*subLen*(j+1),z1=az0+uz*subLen*(j+1);
          const f=(localPierD/subLen-j);
          insert('piers',{x,z,x0,z0,x1,z1,f,yaw:segYaw},x,z,x0,z0,x1,z1);
        }
        nextPier=Math.max(6,localPierD-segLen);
        if(withCatenary){
          let localD=nextGantry;
          for(;localD<=segLen;localD+=58){
            const x=ax0+ux*localD,z=az0+uz*localD;
            if(gantryCount>=maxGantries&&railElev(x,z).mode!=='viaduct')continue;
            insert('gantries',{x,z,yaw:segYaw},x,z);
            gantryCount++;
          }
          nextGantry=Math.max(8,localD-segLen);
        }
      }
    }
    return chunks;
  }

  function renderTrackChunk(chunk) {
    const {key,withCatenary,joints}=chunk;
    const layerGroup=new THREE.Group();
    const ballastB=makeBucket(),viaductB=makeBucket(),girderB=makeBucket();
    const railB=makeBucket(),wireB=makeBucket(),trim=makeBucket(),hazard=makeBucket();
    const parts={box:pushBoxOriented,quad:pushQuad,concrete:viaductB,steel:girderB,trim,hazard};
    const pierSpots=[],gantrySpots=[];
    for(const span of chunk.spans){
      const {sx0,sz0,sx1,sz1,mx,mz,rx,rz,segYaw,v0,v1,distance,subLen}=span;
      const e0 = railElev(sx0, sz0);
      const e1 = railElev(sx1, sz1);
      const em = railElev(mx, mz);
      const g0 = e0.y;
      const g1 = e1.y;
      const topY0 = g0 + 0.16, topY1 = g1 + 0.16;

      const tW = 3.6, bW = 4.5;
      if (em.mode === 'underpass') {
        // Steel plate-girder bed — NO gravel skirts blocking road below!
        pushQuad(
          girderB,
          [sx0 - rx * tW, topY0, sz0 - rz * tW],
          [sx0 + rx * tW, topY0, sz0 + rz * tW],
          [sx1 + rx * tW, topY1, sz1 + rz * tW],
          [sx1 - rx * tW, topY1, sz1 - rz * tW],
          0, 1, 0,
          0, v0, 1, v1
        );
      } else if (em.mode === 'viaduct') {
        viaductSection(parts,[sx0,g0,sz0],[sx1,g1,sz1],segYaw,distance,subLen,joints);
      } else {
        // Standard raised trapezoidal ballast bed (top flat ±3.6m, bottom skirt ±4.5m)
        const botY0 = g0 - 0.24, botY1 = g1 - 0.24;
        pushQuad(
          ballastB,
          [sx0 - rx * tW, topY0, sz0 - rz * tW],
          [sx0 + rx * tW, topY0, sz0 + rz * tW],
          [sx1 + rx * tW, topY1, sz1 + rz * tW],
          [sx1 - rx * tW, topY1, sz1 - rz * tW],
          0, 1, 0,
          0, v0, 1, v1
        );
        pushQuad(
          ballastB,
          [sx0 - rx * bW, botY0, sz0 - rz * bW],
          [sx0 - rx * tW, topY0, sz0 - rz * tW],
          [sx1 - rx * tW, topY1, sz1 - rz * tW],
          [sx1 - rx * bW, botY1, sz1 - rz * bW],
          -rx * 0.4, 0.9, -rz * 0.4,
          0, v0, 0.1, v1
        );
        pushQuad(
          ballastB,
          [sx0 + rx * tW, topY0, sz0 + rz * tW],
          [sx0 + rx * bW, botY0, sz0 + rz * bW],
          [sx1 + rx * bW, botY1, sz1 + rz * bW],
          [sx1 + rx * tW, topY1, sz1 + rz * tW],
          rx * 0.4, 0.9, rz * 0.4,
          0.9, v0, 1, v1
        );
      }

      // 4 extruded metallic steel rails (1,067mm narrow-gauge double track)
      const rh = 0.048;
      for (const off of RAIL_OFFSETS) {
        const r0x = sx0 + rx * off, r0z = sz0 + rz * off;
        const r1x = sx1 + rx * off, r1z = sz1 + rz * off;
        const ry0 = g0 + RAIL_TOP_OFFSET, ry1 = g1 + RAIL_TOP_OFFSET;
        pushQuad(railB, [r0x - rx * rh, ry0, r0z - rz * rh], [r0x + rx * rh, ry0, r0z + rz * rh], [r1x + rx * rh, ry1, r1z + rz * rh], [r1x - rx * rh, ry1, r1z - rz * rh], 0, 1, 0, 0, v0, 1, v1);
        pushQuad(railB, [r0x - rx * rh, ry0 - 0.14, r0z - rz * rh], [r0x - rx * rh, ry0, r0z - rz * rh], [r1x - rx * rh, ry1, r1z - rz * rh], [r1x - rx * rh, ry1 - 0.14, r1z - rz * rh], -rx, 0, -rz, 0, v0, 1, v1);
        pushQuad(railB, [r0x + rx * rh, ry0, r0z + rz * rh], [r0x + rx * rh, ry0 - 0.14, r0z + rz * rh], [r1x + rx * rh, ry1 - 0.14, r1z + rz * rh], [r1x + rx * rh, ry1, r1z + rz * rh], rx, 0, rz, 0, v0, 1, v1);
      }

      // Overhead contact wires above both track centerlines
      if (withCatenary) {
        for (const cOff of [-TRACK_CENTER_OFFSET, TRACK_CENTER_OFFSET]) {
          const wx0 = sx0 + rx * cOff, wz0 = sz0 + rz * cOff;
          const wx1 = sx1 + rx * cOff, wz1 = sz1 + rz * cOff;
          const wy0 = g0 + 5.15, wy1 = g1 + 5.15;
          pushQuad(wireB, [wx0 - rx * 0.025, wy0, wz0 - rz * 0.025], [wx0 + rx * 0.025, wy0, wz0 + rz * 0.025], [wx1 + rx * 0.025, wy1, wz1 + rz * 0.025], [wx1 - rx * 0.025, wy1, wz1 - rz * 0.025], 0, 1, 0, 0, 0, 1, 1);
        }
      }
    }
    for(const {x,z,x0,z0,x1,z1,f,yaw} of chunk.piers){
      if(railElev(x,z).clearance<1.8)continue;
      const groundY=getGroundY(x,z), h=railGroundY(x0,z0);
      const deck=h+(railGroundY(x1,z1)-h)*f;
      if(deck-groundY>2.45)pierSpots.push({x,z,topY:deck-1.30,botY:groundY-2.8,yaw});
    }
    for(const spot of chunk.gantries)gantrySpots.push({...spot,y:railGroundY(spot.x,spot.z)});
    for(const p of pierSpots)pier(parts,p);
    if(pierSpots.length)pierBodies.set(chunk,pierSpots.map(({x,z,yaw})=>({x,z,yaw,w:1.39,l:1.035,kind:'wall'})));
    else pierBodies.delete(chunk);
    finalizeBucket(THREE,hazard,hazardMat,layerGroup,`rail_pier_stripes_${key}`);
    finalizeBucket(THREE,trim,gantryMat,layerGroup,`rail_trim_${key}`);
    finalizeBucket(THREE, ballastB, ballastMat, layerGroup, `rail_ballast_${key}`);
    finalizeBucket(THREE, viaductB, viaductMat, layerGroup, `rail_viaduct_${key}`);
    finalizeBucket(THREE, girderB, girderMat, layerGroup, `rail_girder_${key}`);
    finalizeBucket(THREE, railB, railSteelMat, layerGroup, `rail_steel_${key}`);
    if (withCatenary) finalizeBucket(THREE, wireB, wireMat, layerGroup, `rail_wires_${key}`);

    if (withCatenary && gantrySpots.length > 0) {
      const gm = new THREE.InstancedMesh(gantryGeo, gantryMat, gantrySpots.length);
      gm.name = `rail_gantries_${key}`;
      const d = new THREE.Object3D();
      gantrySpots.forEach((s, i) => {
        d.position.set(s.x, s.y, s.z);
        d.rotation.set(0, s.yaw, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        gm.setMatrixAt(i, d.matrix);
      });
      gm.instanceMatrix.needsUpdate = true;
      layerGroup.add(gm);
    }

    for(const mesh of layerGroup.children){
      mesh.frustumCulled=true;
      if(mesh.isInstancedMesh)mesh.computeBoundingSphere();
      else mesh.geometry.computeBoundingSphere();
      if(/^rail_(trim|viaduct|pier_stripes)_/.test(mesh.name))mesh.visible=nearViaduct;
    }
    // Keep the previous geometry until its replacement exists.
    if(chunk.group){
      chunk.group.removeFromParent();
      for(const mesh of chunk.group.children){
        if(mesh.isInstancedMesh)mesh.dispose();
        if(mesh.geometry&&!ownedGeos.includes(mesh.geometry))mesh.geometry.dispose();
      }
    }
    chunk.group=layerGroup;
    chunk.parent.add(layerGroup);
    railChunksRebuilt++;
  }

  function addTrackPolylines(key, polylines, withCatenary=true) {
    if(!polylines?.length||trackLayers.has(key))return;
    const layer=new THREE.Group();
    layer.name=`rail_layer_${key}`;
    const chunks=planTrack(key,polylines,withCatenary);
    for(const chunk of chunks){
      chunk.parent=layer;
      renderTrackChunk(chunk);
    }
    trackLayers.set(key,layer);
    layerSpecs.set(key,chunks);
    group.add(layer);
  }

  function refreshElevations(x0,x1,z0,z1) {
    const hasBox=[x0,x1,z0,z1].every(Number.isFinite);
    for(const chunks of layerSpecs.values())for(const chunk of chunks)
      if(!hasBox||intersects(chunk,x0,x1,z0,z1))dirtyTrack.add(chunk);
    if(!hasBox||UNDERPASS_BRIDGES.some(b=>
      b.x>=x0-180&&b.x<=x1+180&&b.z>=z0-100&&b.z<=z1+100))dirtyStructures=true;
    for(const cc of crossingControllers){
      const {x,z}=cc.spec;
      if(!hasBox||(x>=x0&&x<=x1&&z>=z0&&z<=z1))cc.group.position.y=railGroundY(x,z);
    }
  }

  function refreshOneRailChunk(player) {
    if(dirtyStructures){
      dirtyStructures=false;
      buildUnderpassStructures();
      return;
    }
    let best=null,dist=Infinity;
    for(const chunk of dirtyTrack){
      const d=player?Math.hypot(
        Math.max(chunk.x0-player.x,player.x-chunk.x1,0),
        Math.max(chunk.z0-player.z,player.z-chunk.z1,0)):0;
      if(d<dist){best=chunk;dist=d;}
    }
    if(best){
      dirtyTrack.delete(best);
      renderTrackChunk(best);
    }
  }

  // ---- 3. Train Fleet (Classic Yellow + Modern Smile Train PBR InstancedMeshes) ----
  const carBodyGeo = createTrainCarGeometry(THREE);
  const roofDetailGeo = createTrainRoofDetailGeo(THREE);
  const underbodyGeo = createTrainUnderbodyGeo(THREE);
  const beamGeo = new THREE.PlaneGeometry(5.8, 16.0);
  beamGeo.rotateX(-Math.PI * 0.5);
  ownedGeos.push(carBodyGeo, roofDetailGeo, underbodyGeo, beamGeo);

  const MAX_YELLOW = 16;
  const MAX_SMILE = 16;
  const MAX_TOTAL = MAX_YELLOW + MAX_SMILE;

  const yellowMesh = new THREE.InstancedMesh(carBodyGeo, yellowMats, MAX_YELLOW);
  const smileMesh = new THREE.InstancedMesh(carBodyGeo, smileMats, MAX_SMILE);
  const roofDetailMesh = new THREE.InstancedMesh(roofDetailGeo, roofDetailMat, MAX_TOTAL);
  const underbodyMesh = new THREE.InstancedMesh(underbodyGeo, underbodyMat, MAX_TOTAL);
  const beamMesh = new THREE.InstancedMesh(beamGeo, lampBeamMat, 6);

  yellowMesh.name = 'rail_trains_yellow';
  smileMesh.name = 'rail_trains_smile';
  roofDetailMesh.name = 'rail_trains_roof_detail';
  underbodyMesh.name = 'rail_trains_underbody';
  beamMesh.name = 'rail_trains_headlight_beams';
  for (const m of [yellowMesh, smileMesh, roofDetailMesh, underbodyMesh, beamMesh]) {
    m.frustumCulled = false;
    m.count = 0;
    group.add(m);
  }

  const trains = [];
  let activeRoutes = [];
  const coreTable = buildPolylineTable(SEIBU_SHINJUKU_ROUTE);
  const spawnFleet = (routes) => {
    trains.length = 0;
    // 2 flagship 6-car trains on Seibu Shinjuku Line (right by 新所沢駅 & 航空公園駅!)
    trains.push({
      id: 'shinjuku_yellow',
      route: coreTable,
      dist: Math.min(coreTable.totalLen - 120, 1980),
      reverse: false,
      cars: 6,
      livery: 'yellow',
      speed: 21.0,
      headX: 0,
      headZ: 0,
      headYaw: 0,
    });
    trains.push({
      id: 'shinjuku_smile',
      route: coreTable,
      dist: Math.min(coreTable.totalLen - 120, 1650),
      reverse: true,
      cars: 6,
      livery: 'smile',
      speed: 20.0,
      headX: 0,
      headZ: 0,
      headYaw: 0,
    });
    // Up to 4 additional 5-car trains on outer Tokorozawa railway corridors
    const outerRoutes = routes.filter((r) => r.id !== 'seibu_shinjuku').slice(0, 4);
    outerRoutes.forEach((r, idx) => {
      trains.push({
        id: `outer_train_${idx}`,
        route: r.table,
        dist: r.len * (0.25 + 0.16 * idx),
        reverse: idx % 2 === 1,
        cars: 5,
        livery: idx % 2 === 0 ? 'smile' : 'yellow',
        speed: 22.0,
        headX: 0,
        headZ: 0,
        headYaw: 0,
      });
    });
  };
  spawnFleet([]);

  const dummy = new THREE.Object3D();
  const trainPositions = [];
  const updateFleet = (dt) => {
    let yIdx = 0;
    let sIdx = 0;
    let dIdx = 0;
    let bIdx = 0;
    trainPositions.length = 0;

    for (const t of trains) {
      const table = t.route;
      const minD = 90;
      const maxD = Math.max(minD + 100, table.totalLen - 90);
      t.dist += t.speed * dt;
      if (t.dist > maxD) t.dist = minD + ((t.dist - maxD) % (maxD - minD));

      for (let c = 0; c < t.cars; c++) {
        const carDist = Math.max(6, Math.min(table.totalLen - 6, t.dist - c * TRAIN_CAR_GAP));
        const frontS = samplePolyline(table, Math.min(table.totalLen, carDist + 5.1), t.reverse);
        const rearS = samplePolyline(table, Math.max(0, carDist - 5.1), t.reverse);
        const fx = frontS.x + frontS.lx * TRACK_CENTER_OFFSET;
        const fz = frontS.z + frontS.lz * TRACK_CENTER_OFFSET;
        const rx = rearS.x + rearS.lx * TRACK_CENTER_OFFSET;
        const rz = rearS.z + rearS.lz * TRACK_CENTER_OFFSET;
        const fy = railGroundY(fx, fz);
        const ry = railGroundY(rx, rz);
        const midX = (fx + rx) * 0.5;
        const midZ = (fz + rz) * 0.5;
        const midY = (fy + ry) * 0.5;
        const yaw = Math.atan2(fx - rx, fz - rz);
        const span = Math.max(0.1, Math.hypot(fx - rx, fz - rz));
        const pitch = -Math.atan2(fy - ry, span);
        trainPositions.push({ x: midX, z: midZ });

        if (c === 0) {
          t.headX = midX;
          t.headZ = midZ;
          t.headYaw = yaw;
          if (bIdx < beamMesh.instanceMatrix.count) {
            dummy.position.set(midX + Math.sin(yaw) * 14.5, midY + 0.42, midZ + Math.cos(yaw) * 14.5);
            dummy.rotation.set(pitch, yaw, 0, 'YXZ');
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            beamMesh.setMatrixAt(bIdx++, dummy.matrix);
          }
        }

        dummy.position.set(midX, midY, midZ);
        dummy.rotation.set(pitch, yaw, 0, 'YXZ');
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();

        if (t.livery === 'yellow' && yIdx < MAX_YELLOW) yellowMesh.setMatrixAt(yIdx++, dummy.matrix);
        else if (t.livery === 'smile' && sIdx < MAX_SMILE) smileMesh.setMatrixAt(sIdx++, dummy.matrix);

        if (dIdx < MAX_TOTAL) {
          roofDetailMesh.setMatrixAt(dIdx, dummy.matrix);
          underbodyMesh.setMatrixAt(dIdx, dummy.matrix);
          dIdx++;
        }
      }
    }

    yellowMesh.count = yIdx;
    smileMesh.count = sIdx;
    roofDetailMesh.count = dIdx;
    underbodyMesh.count = dIdx;
    beamMesh.count = bIdx;
    yellowMesh.instanceMatrix.needsUpdate = true;
    smileMesh.instanceMatrix.needsUpdate = true;
    roofDetailMesh.instanceMatrix.needsUpdate = true;
    underbodyMesh.instanceMatrix.needsUpdate = true;
    beamMesh.instanceMatrix.needsUpdate = true;
  };

  const updateCrossings = (dt, elapsed = 0) => {
    const rate = 2.4 * Math.max(0.016, dt);
    for (const cc of crossingControllers) {
      const state = computeCrossingGateState(cc.spec, trainPositions, elapsed);
      cc.active = state.active;
      for (const g of cc.gates) {
        const diff = state.targetAngle - g.angle;
        if (Math.abs(diff) <= rate) g.angle = state.targetAngle;
        else g.angle += Math.sign(diff) * rate;
        g.pivot.rotation.z = g.angle;
      }
      for (const l of cc.lamps) {
        l.dL.material = state.flashLeft ? lampOnMat : lampOffMat;
        l.dR.material = state.flashRight ? lampOnMat : lampOffMat;
        l.haloL.material.opacity = state.flashLeft ? 0.72 : 0.0;
        l.haloR.material.opacity = state.flashRight ? 0.72 : 0.0;
      }
    }
  };

  // Seed initial Seibu Shinjuku Line track, grade structures, crossings & trains immediately
  addTrackPolylines('core', [SEIBU_SHINJUKU_ROUTE], true);
  buildUnderpassStructures();
  buildLevelCrossings();
  updateFleet(0);
  updateCrossings(0, 0);

  let railClock = 0;

  function applyTime(preset) {
    const isDay = preset ? preset.isDay : false;
    const ls = preset ? preset.lampScale : 1.0;
    const emWin = isDay ? 0.04 : (preset?.id === 'night' ? 1.45 : 1.12);
    const emFront = isDay ? 0.35 : (preset?.id === 'night' ? 1.35 : 1.05);
    yellowMats[0].emissiveIntensity = emWin;
    smileMats[0].emissiveIntensity = emWin;
    yellowMats[1].emissiveIntensity = emFront;
    smileMats[1].emissiveIntensity = emFront;
    ballastMat.color.set(isDay ? '#e2ded6' : '#767a84');
    viaductMat.color.set(isDay ? '#c6c3bc' : '#717782');
    girderMat.color.set(isDay ? '#446875' : '#263840');
    gantryMat.color.set(isDay ? '#8892a0' : '#4a5464');
    lampBeamMat.opacity = isDay ? 0.0 : 0.48 * Math.max(0.5, ls);
  }

  return {
    addTrackPolylines,
    refreshElevations,
    rebuildOuterRoutes() {
      activeRoutes = buildRailwayRoutes(allPolylines, SEIBU_SHINJUKU_ROUTE);
      spawnFleet(activeRoutes);
      updateFleet(0);
      updateCrossings(0, railClock);
    },
    roadBodies(x,z,out){
      const add=list=>{
        for(const b of list)if(Math.abs(b.x-x)<11&&Math.abs(b.z-z)<11)out.push(b);
      };
      if(Math.abs(x+472)<175&&Math.abs(z+168)<95)add(wallBodies);
      if(z>4000||x< -2200)for(const list of pierBodies.values())add(list);
    },
    getRailGroundY: railGroundY,
    getRailElevation: railElev,
    setTrainDistance(id, dist) {
      const tr = trains.find((t) => t.id === id);
      if (!tr) return false;
      tr.dist = Math.max(90, Math.min(tr.route.totalLen - 90, dist));
      updateFleet(0);
      return true;
    },
    time: applyTime,
    update(dt, elapsed, player) {
      if(player){
        const {x,z}=player;
        structGroup.visible=UNDERPASS_BRIDGES.some(b=>Math.hypot(b.x-x,b.z-z)<1300);
        const showViaduct=VIADUCT_SPANS.some(span=>span.points.some(([a,b])=>Math.hypot(a-x,b-z)<1450));
        if(nearViaduct!==showViaduct){
          nearViaduct=showViaduct;
          for(const layer of trackLayers.values())layer.traverse(mesh=>{
            if(/^rail_(trim|viaduct|pier_stripes)_/.test(mesh.name))mesh.visible=nearViaduct;
          });
        }
      }
      if(dirtyStructures || dirtyTrack.size)refreshOneRailChunk(player);
      const clamped = Math.max(0, Math.min(0.15, dt || 0));
      railClock = Number.isFinite(elapsed) ? elapsed : (railClock + clamped);
      updateFleet(clamped);
      updateCrossings(clamped, railClock);
    },
    getTrains() {
      return trains.map((t) => ({
        id: t.id,
        livery: t.livery,
        cars: t.cars,
        dist: t.dist,
        headX: t.headX,
        headZ: t.headZ,
        headYaw: t.headYaw,
        routeLen: t.route.totalLen,
      }));
    },
    getGradeStats() {
      const bridgeClearances = UNDERPASS_BRIDGES.map((b) => ({
        id: b.id,
        name: b.name,
        bridgeY: b.bridgeY,
        roadY: Number(getGroundY(b.x, b.z).toFixed(2)),
        clearance: Number((b.bridgeY - b.girderDepth - getGroundY(b.x, b.z)).toFixed(2)),
      }));
      return {
        underpasses: UNDERPASS_BRIDGES.length,
        viaducts: VIADUCT_SPANS.length,
        crossings: LEVEL_CROSSINGS.length,
        activeCrossingIds: crossingControllers.filter((c) => c.active).map((c) => c.spec.id),
        bridgeClearances,
      };
    },
    getStats() {
      return {
        layers: [...trackLayers.keys()],
        trackChunks: [...layerSpecs.values()].reduce((n,list)=>n+list.length,0),
        pendingTrackChunks: dirtyTrack.size,
        railChunksRebuilt,
        routeCount: Math.max(1, activeRoutes.length),
        trainCount: trains.length,
        trainCars: yellowMesh.count + smileMesh.count,
        trainHeads: trains.map((t) => ({ x: t.headX, z: t.headZ, livery: t.livery })),
      };
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of [
        ...yellowMats, ...smileMats, soffitLight, ballastMat, viaductMat, girderMat, crossingDeckMat,
        hazardMat, poleStripeMat, signWhiteMat, housingDarkMat, lampOffMat, lampOnMat,
        railSteelMat, gantryMat, wireMat, roofDetailMat, underbodyMat, lampBeamMat,
      ]) {
        m.dispose();
      }
      dirtyTrack.clear();
      dirtyStructures = false;
      pierBodies.clear();
      layerSpecs.clear();
      trackLayers.clear();
      group.traverse((o) => {
        if(o.isInstancedMesh)o.dispose();
        if (o.geometry && !ownedGeos.includes(o.geometry)) o.geometry.dispose();
        if (o.material?.blending === THREE.AdditiveBlending && o.material !== lampBeamMat) o.material.dispose();
      });
      group.removeFromParent();
    },
  };
}
