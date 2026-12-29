/**
 * 僕、アルバイトォォ！3D — セブン-イレブン 所沢市民体育館前店（出発点クオリティ・規格v1参照実装）
 * 所沢美原総合病院のすぐ西側（GSI区画 1639, 1646）を置換し、
 * 外装看板・3色ストライプ・ロードサイドポール看板・自動ドア・ガラス越しフル内装・駐車場・昼夜照明を備える。
 */
import { GLTFLoader } from '../vendor/r188/GLTFLoader.js';

export const SEVEN_SPEC = {
  schema: 1,
  id: 'seven_mihara',
  name: 'セブン-イレブン 所沢市民体育館前店',
  category: 'konbini',
  status: 'custom',
  center: [227.0, -9.3],
  yaw: 0,
  footprint: { minX: 214.5, maxX: 243.5, minZ: -15.5, maxZ: 14.0 },
  replaces: {
    gsiLots: [1639, 1646],
    planBlocks: [],
    houseIds: [],
  },
  apron: { cx: 228.5, cz: 4.8, halfX: 14.2, halfZ: 9.2 },
  driveway: { xMin: 222.5, xMax: 241.5, zMin: 8.5, zMax: 16.4 },
  destructible: false,
  mapPin: { label: '7', color: '#34d399', skyLabel: '🏪 セブンイレブン' },
};

export const SEVEN_LOTS = new Set(SEVEN_SPEC.replaces.gsiLots);

export function sevenBounds() {
  return [
    // Main store building (parking lot z in [-2..13.5] & driveway x in [222.5..241.5] stay open!)
    { id: 'seven_building', kind: 'solid', minX: 217.8, maxX: 236.2, minZ: -14.8, maxZ: -3.8 },
    // Tall roadside pylon sign pole
    { id: 'seven_pylon', kind: 'solid', minX: 220.6, maxX: 221.8, minZ: 10.6, maxZ: 11.8 },
    // Storefront vending machine (east corner of concrete apron)
    { id: 'seven_vend', kind: 'solid', minX: 234.6, maxX: 235.9, minZ: -3.9, maxZ: -2.8 },
    // Storefront trash bin (west corner of concrete apron)
    { id: 'seven_bin', kind: 'solid', minX: 218.2, maxX: 219.7, minZ: -3.9, maxZ: -2.9 },
  ];
}

function drawSevenEmblem(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  // Crisp white rounded badge
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-size * 0.5, -size * 0.5, size, size);
  ctx.strokeStyle = '#008061';
  ctx.lineWidth = Math.max(2, size * 0.05);
  ctx.strokeRect(-size * 0.5, -size * 0.5, size, size);

  // Iconic top orange bar
  ctx.fillStyle = '#f37021';
  ctx.beginPath();
  ctx.moveTo(-size * 0.28, -size * 0.36);
  ctx.lineTo(size * 0.30, -size * 0.36);
  ctx.lineTo(size * 0.26, -size * 0.16);
  ctx.lineTo(-size * 0.28, -size * 0.16);
  ctx.closePath();
  ctx.fill();

  // Iconic curved red stem of "7"
  ctx.fillStyle = '#d71920';
  ctx.beginPath();
  ctx.moveTo(size * 0.30, -size * 0.36);
  ctx.quadraticCurveTo(size * 0.04, -size * 0.02, -size * 0.02, size * 0.38);
  ctx.lineTo(-size * 0.20, size * 0.38);
  ctx.quadraticCurveTo(-size * 0.12, -size * 0.04, size * 0.10, -size * 0.20);
  ctx.closePath();
  ctx.fill();

  // Green "ELEVEN" bar across the stem
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-size * 0.28, -size * 0.04, size * 0.56, size * 0.19);
  ctx.fillStyle = '#008061';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(size * 0.15)}px Arial, sans-serif`;
  ctx.fillText('ELEVEN', 0, size * 0.055);
  ctx.restore();
}

function makeSevenFasciaTex(THREE, registry) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fafaf8';
  ctx.fillRect(0, 0, c.width, c.height);

  // Classic 7-Eleven horizontal triple stripe: orange / green / red
  ctx.fillStyle = '#f37021';
  ctx.fillRect(0, 14, c.width, 26);
  ctx.fillStyle = '#008061';
  ctx.fillRect(0, 44, c.width, 26);
  ctx.fillStyle = '#d71920';
  ctx.fillRect(0, 74, c.width, 26);
  // Thin bottom accent line
  ctx.fillStyle = '#008061';
  ctx.fillRect(0, 178, c.width, 14);

  // Generous central white cutout behind brand so letters never overlap stripes
  ctx.fillStyle = '#fafaf8';
  ctx.fillRect(156, 8, 712, 100);

  drawSevenEmblem(ctx, 232, 58, 86);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#008061';
  ctx.font = '900 48px "Arial Black", "Yu Gothic", sans-serif';
  ctx.fillText('SEVEN-ELEVEN', 298, 60, 540);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 30px "Yu Gothic", sans-serif';
  ctx.fillText('酒・たばこ・セブン銀行 ATM', 402, 144, 560);

  ctx.fillStyle = '#d71920';
  ctx.font = '900 30px Arial, sans-serif';
  ctx.fillText('24H OPEN', 806, 144, 210);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  registry.push(tex);
  return tex;
}

function makeSevenSideStripeTex(THREE, registry) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fafaf8';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#f37021';
  ctx.fillRect(0, 10, c.width, 22);
  ctx.fillStyle = '#008061';
  ctx.fillRect(0, 35, c.width, 22);
  ctx.fillStyle = '#d71920';
  ctx.fillRect(0, 60, c.width, 22);
  ctx.fillStyle = '#008061';
  ctx.fillRect(0, 118, c.width, 10);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  registry.push(tex);
  return tex;
}

function makeSevenPylonTex(THREE, registry) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, c.width, c.height);

  // Outer green frame
  ctx.fillStyle = '#008061';
  ctx.fillRect(0, 0, 10, c.height);
  ctx.fillRect(c.width - 10, 0, 10, c.height);
  ctx.fillRect(0, 0, c.width, 10);
  ctx.fillRect(0, c.height - 10, c.width, 10);

  // Top 7-Eleven square emblem
  drawSevenEmblem(ctx, 128, 128, 198);

  // Middle orange/red band
  ctx.fillStyle = '#f37021';
  ctx.fillRect(10, 240, c.width - 20, 12);
  ctx.fillStyle = '#008061';
  ctx.fillRect(10, 252, c.width - 20, 12);
  ctx.fillStyle = '#d71920';
  ctx.fillRect(10, 264, c.width - 20, 12);

  // Services: 酒 / たばこ
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#111827';
  ctx.font = '900 44px "Yu Gothic", sans-serif';
  ctx.fillText('酒', 72, 326);
  ctx.font = '900 32px "Yu Gothic", sans-serif';
  ctx.fillText('たばこ', 176, 326);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(20, 368, c.width - 40, 3);

  // ATM
  ctx.fillStyle = '#008061';
  ctx.font = 'bold 26px "Yu Gothic", sans-serif';
  ctx.fillText('セブン銀行', 128, 404);
  ctx.fillStyle = '#d71920';
  ctx.font = '900 40px Arial, sans-serif';
  ctx.fillText('ATM', 84, 456);

  // Blue P parking badge
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(160, 428, 60, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 42px Arial, sans-serif';
  ctx.fillText('P', 190, 458);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  registry.push(tex);
  return tex;
}

function makeSevenPostersTex(THREE, registry) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const panels = [
    { bg: '#2b1b12', accent: '#f37021', title: 'セブン', sub: 'カフェ', foot: '¥120〜' },
    { bg: '#991b1b', accent: '#facc15', title: '揚げたて', sub: 'ななチキ', foot: 'HOT!' },
    { bg: '#00624b', accent: '#f9a8d4', title: '新作', sub: 'スイーツ', foot: '7PREMIUM' },
    { bg: '#f8fafc', accent: '#008061', title: '毎日お得', sub: 'おにぎり', foot: '24H' },
  ];
  panels.forEach((p, i) => {
    const x = i * 128;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x, 0, 128, 256);
    ctx.fillStyle = p.accent;
    ctx.fillRect(x + 8, 12, 112, 12);
    ctx.fillRect(x + 8, 224, 112, 20);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = i === 3 ? '#008061' : '#ffffff';
    ctx.font = '900 24px "Yu Gothic", sans-serif';
    ctx.fillText(p.title, x + 64, 86);
    ctx.font = '900 26px "Yu Gothic", sans-serif';
    ctx.fillText(p.sub, x + 64, 134);
    ctx.fillStyle = i === 1 ? '#111827' : '#ffffff';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(p.foot, x + 64, 234);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  registry.push(tex);
  return tex;
}

function makeSevenNoboriTex(THREE, registry) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#008061';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#f37021';
  ctx.fillRect(0, 0, 128, 26);
  ctx.fillStyle = '#d71920';
  ctx.fillRect(0, 230, 128, 26);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 32px "Yu Gothic", sans-serif';
  [...'セブンカフェ'].forEach((ch, i) => ctx.fillText(ch, 64, 54 + i * 32));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  registry.push(tex);
  return tex;
}

function createBoxBatch(THREE) {
  const buckets = new Map();
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const dummy = new THREE.Object3D();
  const mat4 = new THREE.Matrix4();
  const nMat = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const posA = unit.attributes.position;
  const norA = unit.attributes.normal;
  const uvA = unit.attributes.uv;
  const idxA = unit.index;

  return {
    add(mat, x, y, z, w, h, d, ry = 0) {
      let b = buckets.get(mat);
      if (!b) {
        b = { pos: [], nor: [], uv: [], idx: [] };
        buckets.set(mat, b);
      }
      const start = b.pos.length / 3;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      mat4.copy(dummy.matrix);
      nMat.getNormalMatrix(mat4);
      for (let i = 0; i < posA.count; i++) {
        v.fromBufferAttribute(posA, i).applyMatrix4(mat4);
        n.fromBufferAttribute(norA, i).applyNormalMatrix(nMat).normalize();
        b.pos.push(v.x, v.y, v.z);
        b.nor.push(n.x, n.y, n.z);
        b.uv.push(uvA.getX(i), uvA.getY(i));
      }
      for (let i = 0; i < idxA.count; i++) b.idx.push(start + idxA.getX(i));
    },
    build(group, ownedGeos) {
      for (const [mat, b] of buckets.entries()) {
        if (b.pos.length === 0) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
        geo.setIndex(b.idx);
        ownedGeos.push(geo);
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
      }
      unit.dispose();
    },
  };
}

function addLocalBox(THREE, group, mat, x, y, z, w, h, d, ry = 0) {
  if (group?.userData?.batch) {
    group.userData.batch.add(mat, x, y, z, w, h, d, ry);
    return null;
  }
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (ry) m.rotation.y = ry;
  group.add(m);
  return m;
}

/**
 * セブン-イレブン 所沢市民体育館前店 を構築する
 */
export function buildSevenEleven(ctx) {
  const { THREE, parent, pbr, atlases, registry, ground } = ctx;
  const cx = SEVEN_SPEC.center[0]; // 227.0
  const cz = SEVEN_SPEC.center[1]; // -9.3
  const baseY = ground(cx, cz);

  const root = new THREE.Group();
  root.name = 'seven_eleven_mihara';
  parent.add(root);

  const store = new THREE.Group();
  store.position.set(cx, baseY, cz);
  const storeBatch = createBoxBatch(THREE);
  store.userData.batch = storeBatch;
  root.add(store);

  const ownedGeos = [];
  const ownedMats = [];
  const trackMat = (m) => { ownedMats.push(m); return m; };

  // PBR & base materials matching starting store
  const floorMat = trackMat(pbr.makeMat('terrazzo', { color: '#f3efe6', normalScale: 0.28, metalness: 0.04, roughness: 0.78 }));
  floorMat.emissive.set('#2a261f');
  floorMat.emissiveIntensity = 0.22;

  const wallMat = trackMat(pbr.makeMat('ms_drywall', { color: '#eae5dc', normalScale: 0.38, metalness: 0.0 }));
  wallMat.emissive.set('#302c25');
  wallMat.emissiveIntensity = 0.16;

  const ceilMat = trackMat(pbr.makeMat('ms_drywall', { color: '#e2dfd8', normalScale: 0.32, metalness: 0.0 }));
  ceilMat.emissive.set('#fff5e4');
  ceilMat.emissiveIntensity = 0.28;

  const facadeTileMat = trackMat(pbr.makeMat('facade_tiles', { color: '#eae6dc', normalScale: 0.56, metalness: 0.04 }));
  const concreteMat = trackMat(pbr.makeMat('concrete', { color: '#c8c4bc', normalScale: 0.55, metalness: 0.0 }));
  const msConcreteMat = trackMat(pbr.makeMat('ms_concrete', { color: '#b4b0a8', normalScale: 0.48, metalness: 0.0 }));
  const asphaltMat = trackMat(pbr.sets?.ms_asphalt_race
    ? pbr.makeMat('ms_asphalt_race', { color: '#4e545d', normalScale: 0.62, metalness: 0.0, roughness: 0.94 })
    : pbr.makeMat('asphalt', { color: '#4e545d', normalScale: 0.62, metalness: 0.0, roughness: 0.94 }));
  asphaltMat.envMapIntensity = 0.12;
  const oakMat = trackMat(pbr.makeMat('ms_oak', { color: '#d8c2a6', normalScale: 0.62, metalness: 0.0 }));
  const quartzMat = trackMat(pbr.makeMat('ms_quartz', { color: '#ebe6dc', normalScale: 0.30, metalness: 0.05, roughness: 0.72 }));
  const alumMat = trackMat(pbr.makeMat('ms_aluminium', { color: '#b2bac6', normalScale: 0.42, metalness: 0.68 }));
  const steelMat = trackMat(pbr.makeMat('ms_brushed_steel', { color: '#cfd6de', normalScale: 0.46, metalness: 0.70 }));
  const millMat = trackMat(pbr.makeMat('ms_mill_steel', { color: '#8f98a6', normalScale: 0.48, metalness: 0.55 }));

  const shelfMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d8dce3', roughness: 0.42, metalness: 0.24 }));
  const brandOrangeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f37021', roughness: 0.44, metalness: 0.08 }));
  const brandGreenMat = trackMat(new THREE.MeshStandardMaterial({ color: '#008061', roughness: 0.44, metalness: 0.08 }));
  const brandRedMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d71920', roughness: 0.44, metalness: 0.08 }));
  const glassMat = trackMat(new THREE.MeshStandardMaterial({
    color: '#cfeaf5',
    transparent: true,
    opacity: 0.22,
    roughness: 0.06,
    metalness: 0.35,
    envMapIntensity: 1.35,
    depthWrite: false,
  }));
  const trofferMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fffdf4' }));
  const coolLedMat = trackMat(new THREE.MeshBasicMaterial({ color: '#dff7ff' }));
  const warmLedMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffe8b5' }));
  const linePaintMat = trackMat(new THREE.MeshBasicMaterial({ color: '#e2e8f0' }));
  const bollardYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.42, metalness: 0.25 }));
  const shadowMat = trackMat(new THREE.MeshBasicMaterial({
    map: atlases.contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  }));

  // 7-Eleven brand textures
  const fasciaTex = makeSevenFasciaTex(THREE, registry);
  const sideStripeTex = makeSevenSideStripeTex(THREE, registry);
  const pylonTex = makeSevenPylonTex(THREE, registry);
  const postersTex = makeSevenPostersTex(THREE, registry);
  const noboriTex = makeSevenNoboriTex(THREE, registry);

  const fasciaMat = trackMat(new THREE.MeshStandardMaterial({
    map: fasciaTex,
    emissiveMap: fasciaTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.72,
    roughness: 0.30,
    metalness: 0.05,
  }));
  const sideStripeMat = trackMat(new THREE.MeshStandardMaterial({
    map: sideStripeTex,
    emissiveMap: sideStripeTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.48,
    roughness: 0.34,
  }));
  const pylonFaceMat = trackMat(new THREE.MeshStandardMaterial({
    map: pylonTex,
    emissiveMap: pylonTex,
    emissive: '#ffffff',
    emissiveIntensity: 0.74,
    roughness: 0.28,
  }));

  // ---- 1. Foundation, Floor, Ceiling & Exterior Cladding (W=18, D=10.6, H=3.6) ----
  const W = 18.0;
  const D = 10.6;
  const H = 3.6;

  // Deep concrete foundation skirt so gentle ground slope never shows a gap
  addLocalBox(THREE, store, msConcreteMat, 0, -0.60, 0.2, W + 0.6, 1.24, D + 0.8);
  // Store interior terrazzo floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.3, D - 0.3), floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.set(0, 0.03, 0);
  store.add(floor);
  // Welcome mat
  addLocalBox(THREE, store, trackMat(new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.96 })), 0, 0.04, 4.4, 2.2, 0.02, 1.0);

  // Ceiling + roof slab + parapets + 3 rooftop HVAC units
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.3, D - 0.3), ceilMat);
  ceil.rotation.x = Math.PI * 0.5;
  ceil.position.set(0, H - 0.05, 0);
  store.add(ceil);
  addLocalBox(THREE, store, msConcreteMat, 0, H + 0.14, 0, W + 0.8, 0.28, D + 0.6);
  addLocalBox(THREE, store, millMat, 0, H + 0.42, -D * 0.5 - 0.2, W + 0.8, 0.34, 0.2);
  addLocalBox(THREE, store, millMat, -W * 0.5 - 0.3, H + 0.42, 0, 0.2, 0.34, D + 0.6);
  addLocalBox(THREE, store, millMat, W * 0.5 + 0.3, H + 0.42, 0, 0.2, 0.34, D + 0.6);
  for (const ax of [-5.2, -3.4, -1.6]) {
    addLocalBox(THREE, store, millMat, ax, H + 0.68, -2.8, 1.1, 0.8, 0.55);
  }

  // Ceiling fluorescent troffer strips (8 bright panels)
  for (const lx of [-6.0, -2.0, 2.0, 6.0]) {
    for (const lz of [-2.1, 2.0]) {
      addLocalBox(THREE, store, alumMat, lx, H - 0.09, lz, 2.3, 0.07, 0.36);
      addLocalBox(THREE, store, trofferMat, lx, H - 0.135, lz, 2.15, 0.025, 0.24);
    }
  }
  // 2 ceiling cassette ACs
  for (const ax of [-3.8, 3.8]) {
    addLocalBox(THREE, store, shelfMat, ax, H - 0.09, 0.0, 1.1, 0.06, 1.1);
    addLocalBox(THREE, store, millMat, ax, H - 0.125, 0.0, 0.58, 0.015, 0.58);
  }
  // Hanging aisle signs
  for (const [tex, hx] of [[atlases.headerAisleL, 2.3], [atlases.headerAisleR, -2.3]]) {
    const hm = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.28, 0.05),
      [alumMat, alumMat, alumMat, alumMat,
        trackMat(new THREE.MeshBasicMaterial({ map: tex })),
        trackMat(new THREE.MeshBasicMaterial({ map: tex }))]
    );
    hm.position.set(hx, 2.72, 0.6);
    store.add(hm);
  }

  // Interior/exterior back & side walls
  addLocalBox(THREE, store, wallMat, 0, H * 0.5, -D * 0.5 + 0.12, W, H, 0.22);
  addLocalBox(THREE, store, facadeTileMat, 0, H * 0.5, -D * 0.5 - 0.06, W + 0.2, H, 0.16);
  for (const s of [-1, 1]) {
    addLocalBox(THREE, store, wallMat, s * (W * 0.5 - 0.12), H * 0.5, 0, 0.22, H, D);
    addLocalBox(THREE, store, facadeTileMat, s * (W * 0.5 + 0.06), H * 0.5, 0, 0.16, H, D + 0.2);
    // Front corner tile piers
    addLocalBox(THREE, store, facadeTileMat, s * (W * 0.5 - 0.25), H * 0.5, D * 0.5, 0.65, H, 0.34);
  }

  // ---- 2. Wraparound Canopy & Backlit 7-Eleven Fascia Signboard ----
  const canopyZ = D * 0.5 + 0.9; // 6.2
  addLocalBox(THREE, store, alumMat, 0, H + 0.22, canopyZ, W + 0.8, 1.18, 1.8);
  const frontSign = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.5, 1.12), fasciaMat);
  frontSign.position.set(0, H + 0.22, canopyZ + 0.91);
  store.add(frontSign);
  for (const s of [-1, 1]) {
    const sideSign = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 1.12), sideStripeMat);
    sideSign.rotation.y = s * Math.PI * 0.5;
    sideSign.position.set(s * (W * 0.5 + 0.41), H + 0.22, canopyZ);
    store.add(sideSign);
  }
  // 7 warm soffit downlights under canopy
  for (let i = -3; i <= 3; i++) {
    addLocalBox(THREE, store, trofferMat, i * 2.4, H - 0.38, canopyZ + 0.15, 0.46, 0.04, 0.2);
  }

  // ---- 3. Glazed Storefront, Window Posters & Animated Automatic Sliding Doors ----
  const frontZ = D * 0.5; // 5.3
  for (const s of [-1, 1]) {
    addLocalBox(THREE, store, glassMat, s * 5.05, 1.42, frontZ, 6.8, 2.75, 0.05);
    addLocalBox(THREE, store, alumMat, s * 5.05, 0.08, frontZ, 6.8, 0.16, 0.12);
    addLocalBox(THREE, store, alumMat, s * 5.05, 1.24, frontZ, 6.8, 0.06, 0.10);
    for (const mx of [1.62, 3.85, 6.15, 8.45]) {
      addLocalBox(THREE, store, alumMat, s * mx, 1.72, frontZ, 0.09, 3.45, 0.14);
    }
  }
  addLocalBox(THREE, store, alumMat, 0, 3.16, frontZ, W - 0.2, 0.62, 0.16);

  // 4 double-sided 7-Eleven window promo posters
  const posterSpots = [
    { x: -3.0, slot: 0 },
    { x: -5.4, slot: 1 },
    { x: 3.0, slot: 2 },
    { x: 5.4, slot: 3 },
  ];
  for (const pp of posterSpots) {
    const pTex = postersTex.clone();
    pTex.needsUpdate = true;
    pTex.repeat.set(0.25, 1.0);
    pTex.offset.set(pp.slot * 0.25, 0);
    registry.push(pTex);
    const pMat = trackMat(new THREE.MeshBasicMaterial({ map: pTex, side: THREE.FrontSide }));
    const pOut = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 1.18), pMat);
    pOut.position.set(pp.x, 1.92, frontZ + 0.03);
    store.add(pOut);
    const pIn = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 1.18), pMat);
    pIn.position.set(pp.x, 1.92, frontZ - 0.03);
    pIn.rotation.y = Math.PI;
    store.add(pIn);
  }

  // Animated twin automatic sliding glass doors
  const frostedMat = trackMat(new THREE.MeshBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.45 }));
  const makeDoorLeaf = () => {
    const g = new THREE.Group();
    addLocalBox(THREE, g, glassMat, 0, 1.32, 0, 1.56, 2.64, 0.05);
    addLocalBox(THREE, g, frostedMat, 0, 1.2, 0, 1.52, 0.16, 0.06);
    addLocalBox(THREE, g, alumMat, 0, 2.64, 0, 1.6, 0.09, 0.1);
    addLocalBox(THREE, g, alumMat, 0, 0.07, 0, 1.6, 0.14, 0.1);
    for (const sx of [-0.77, 0.77]) addLocalBox(THREE, g, alumMat, sx, 1.32, 0, 0.06, 2.64, 0.1);
    return g;
  };
  const doorL = makeDoorLeaf();
  const doorR = makeDoorLeaf();
  doorL.position.set(-0.79, 0.03, frontZ - 0.06);
  doorR.position.set(0.79, 0.03, frontZ - 0.06);
  store.add(doorL, doorR);

  const sensorLedMat = trackMat(new THREE.MeshBasicMaterial({ color: '#334155' }));
  addLocalBox(THREE, store, millMat, 0, 2.8, frontZ + 0.14, 0.4, 0.11, 0.14);
  const sensorLed = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), sensorLedMat);
  sensorLed.position.set(0, 2.8, frontZ + 0.22);
  store.add(sensorLed);

  // ---- 4. Full 3D Interior (Counter, 7-Cafe, Gondolas, Drink Cooler, Bento, Magazine, ATM) ----
  // Checkout counter (west side, facing front glass)
  addLocalBox(THREE, store, oakMat, -5.0, 0.48, -2.7, 5.6, 0.86, 0.72);
  addLocalBox(THREE, store, millMat, -5.0, 0.06, -2.7, 5.5, 0.1, 0.62);
  addLocalBox(THREE, store, brandOrangeMat, -5.0, 0.82, -2.33, 5.62, 0.08, 0.03);
  addLocalBox(THREE, store, brandGreenMat, -5.0, 0.74, -2.33, 5.62, 0.06, 0.03);
  addLocalBox(THREE, store, brandRedMat, -5.0, 0.68, -2.33, 5.62, 0.05, 0.03);
  addLocalBox(THREE, store, quartzMat, -5.0, 0.94, -2.7, 5.75, 0.07, 0.84);
  // L-return
  addLocalBox(THREE, store, oakMat, -2.3, 0.48, -3.55, 0.65, 0.86, 1.15);
  addLocalBox(THREE, store, quartzMat, -2.3, 0.94, -3.55, 0.76, 0.07, 1.25);

  // 2 POS terminals
  for (const px of [-5.8, -3.8]) {
    addLocalBox(THREE, store, millMat, px, 1.04, -2.75, 0.56, 0.16, 0.46);
    const pScr = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.34),
      trackMat(new THREE.MeshBasicMaterial({ map: atlases.posScreenTex }))
    );
    pScr.position.set(px, 1.27, -2.62);
    store.add(pScr);
  }
  // Hot snack warmer (ななチキ・肉まん)
  addLocalBox(THREE, store, steelMat, -2.6, 1.02, -2.62, 0.76, 0.1, 0.48);
  addLocalBox(THREE, store, glassMat, -2.6, 1.26, -2.62, 0.7, 0.44, 0.42);
  const hsSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.13),
    trackMat(new THREE.MeshBasicMaterial({ map: atlases.headerHotSnack }))
  );
  hsSign.position.set(-2.6, 1.54, -2.4);
  store.add(hsSign);
  // 2 Seven-Cafe coffee machines
  for (const kx of [-7.45, -6.75]) {
    addLocalBox(THREE, store, shelfMat, kx, 1.28, -2.7, 0.48, 0.6, 0.4);
    addLocalBox(THREE, store, millMat, kx, 1.28, -2.49, 0.42, 0.28, 0.04);
    addLocalBox(THREE, store, millMat, kx, 1.66, -2.72, 0.24, 0.16, 0.24);
  }
  // Back-wall cigarette rack
  const cigRack = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 1.45, 0.16),
    [millMat, millMat, millMat, millMat,
      trackMat(new THREE.MeshStandardMaterial({ map: atlases.cigaretteTex, roughness: 0.48 })),
      millMat]
  );
  cigRack.position.set(-5.0, 1.82, -5.08);
  store.add(cigRack);

  // 2 Central gondola shelving units stocked with InstancedMesh products
  const gondolaXs = [-2.2, 2.2];
  for (const [idx, gx] of gondolaXs.entries()) {
    addLocalBox(THREE, store, millMat, gx, 0.09, 0.8, 0.9, 0.12, 3.8);
    addLocalBox(THREE, store, shelfMat, gx, 0.88, 0.8, 0.1, 1.56, 3.82);
    for (const pz of [-1.1, 0.8, 2.7]) addLocalBox(THREE, store, millMat, gx, 0.88, pz, 0.96, 1.62, 0.06);
    addLocalBox(THREE, store, idx === 0 ? brandGreenMat : brandOrangeMat, gx, 1.68, 0.8, 0.96, 0.06, 3.86);
    for (const sy of [0.18, 0.58, 0.98, 1.36]) {
      addLocalBox(THREE, store, shelfMat, gx, sy, 0.8, 0.96, 0.04, 3.84);
      addLocalBox(THREE, store, idx === 0 ? brandGreenMat : brandOrangeMat, gx - 0.48, sy - 0.01, 0.8, 0.02, 0.04, 3.84);
      addLocalBox(THREE, store, idx === 0 ? brandGreenMat : brandOrangeMat, gx + 0.48, sy - 0.01, 0.8, 0.02, 0.04, 3.84);
    }
    const endSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.94, 0.18),
      trackMat(new THREE.MeshBasicMaterial({ map: idx === 0 ? atlases.headerCup : atlases.headerSnack }))
    );
    endSign.position.set(gx, 1.78, 2.74);
    store.add(endSign);
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const packMat = trackMat(new THREE.MeshStandardMaterial({ map: atlases.snackPackTex, roughness: 0.48, metalness: 0.05 }));
  const mutedTints = ['#ffffff', '#f5ebe0', '#e8f4ea', '#e8f0fe', '#fef3c7', '#fce7f3'];

  const boxCoords = [];
  for (const gx of gondolaXs) for (const side of [-0.28, 0.28]) for (const sy of [0.31, 0.71]) {
    for (let z = -0.85; z <= 2.45; z += 0.44) boxCoords.push({ x: gx + side, y: sy, z });
  }
  const boxGeo = new THREE.BoxGeometry(0.24, 0.22, 0.30);
  ownedGeos.push(boxGeo);
  const boxMesh = new THREE.InstancedMesh(boxGeo, packMat, boxCoords.length);
  boxCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, (i % 2) * Math.PI, 0);
    dummy.scale.set(1, 0.9 + (i % 3) * 0.12, 1);
    dummy.updateMatrix();
    boxMesh.setMatrixAt(i, dummy.matrix);
    boxMesh.setColorAt(i, color.set(mutedTints[i % mutedTints.length]));
  });
  boxMesh.instanceMatrix.needsUpdate = true;
  if (boxMesh.instanceColor) boxMesh.instanceColor.needsUpdate = true;
  store.add(boxMesh);

  const cupCoords = [];
  for (const gx of gondolaXs) for (const side of [-0.26, 0.26]) {
    for (let z = -0.85; z <= 2.45; z += 0.30) cupCoords.push({ x: gx + side, y: 1.07, z });
  }
  const cupGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.14, 10);
  ownedGeos.push(cupGeo);
  const cupMesh = new THREE.InstancedMesh(cupGeo, packMat, cupCoords.length);
  cupCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, (i * 0.7) % Math.PI, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cupMesh.setMatrixAt(i, dummy.matrix);
    cupMesh.setColorAt(i, color.set(mutedTints[i % 4]));
  });
  cupMesh.instanceMatrix.needsUpdate = true;
  if (cupMesh.instanceColor) cupMesh.instanceColor.needsUpdate = true;
  store.add(cupMesh);

  const pouchCoords = [];
  for (const gx of gondolaXs) for (const side of [-0.26, 0.26]) {
    for (let z = -0.8; z <= 2.45; z += 0.36) pouchCoords.push({ x: gx + side, y: 1.5, z, side });
  }
  const pouchGeo = new THREE.BoxGeometry(0.08, 0.24, 0.2);
  ownedGeos.push(pouchGeo);
  const pouchMesh = new THREE.InstancedMesh(pouchGeo, packMat, pouchCoords.length);
  pouchCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, p.side > 0 ? 0.12 : -0.12);
    dummy.scale.set(1, 0.92 + (i % 2) * 0.12, 1);
    dummy.updateMatrix();
    pouchMesh.setMatrixAt(i, dummy.matrix);
    pouchMesh.setColorAt(i, color.set(mutedTints[(i * 3) % mutedTints.length]));
  });
  pouchMesh.instanceMatrix.needsUpdate = true;
  if (pouchMesh.instanceColor) pouchMesh.instanceColor.needsUpdate = true;
  store.add(pouchMesh);

  // East wall refrigerated beverage cooler
  addLocalBox(THREE, store, millMat, 8.38, 1.12, -0.4, 0.85, 2.2, 6.4);
  addLocalBox(THREE, store, trackMat(new THREE.MeshStandardMaterial({ color: '#1b2736', roughness: 0.6 })), 7.95, 1.16, -0.4, 0.04, 1.9, 6.1);
  for (const sy of [0.28, 0.76, 1.24, 1.7]) {
    addLocalBox(THREE, store, steelMat, 7.98, sy, -0.4, 0.45, 0.028, 6.1);
  }
  for (const lz of [-3.4, -2.2, -1.0, 0.2, 1.4, 2.6]) {
    addLocalBox(THREE, store, coolLedMat, 7.82, 1.16, lz, 0.03, 1.88, 0.03);
  }
  addLocalBox(THREE, store, glassMat, 7.78, 1.16, -0.4, 0.04, 1.9, 6.1);

  const bottleCoords = [];
  const bPal = ['#22c55e', '#38bdf8', '#facc15', '#f87171', '#f1f5f9', '#fb923c', '#92400e'];
  for (const sy of [0.42, 0.90, 1.38, 1.82]) {
    for (let z = -3.2; z <= 2.4; z += 0.26) bottleCoords.push({ x: 7.9, y: sy, z });
  }
  const bottleGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.22, 8);
  ownedGeos.push(bottleGeo);
  const bottleMesh = new THREE.InstancedMesh(
    bottleGeo,
    trackMat(new THREE.MeshStandardMaterial({ map: atlases.bottleLabelTex, roughness: 0.24, metalness: 0.12 })),
    bottleCoords.length
  );
  bottleCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, p.y > 1.6 ? 0.72 : 1.0, 1);
    dummy.updateMatrix();
    bottleMesh.setMatrixAt(i, dummy.matrix);
    bottleMesh.setColorAt(i, color.set(bPal[Math.floor(i / 4) % bPal.length]));
  });
  bottleMesh.instanceMatrix.needsUpdate = true;
  if (bottleMesh.instanceColor) bottleMesh.instanceColor.needsUpdate = true;
  store.add(bottleMesh);

  // Back wall bento / onigiri open case
  addLocalBox(THREE, store, millMat, 3.2, 0.98, -4.72, 6.0, 1.92, 0.82);
  for (const sy of [0.62, 1.02, 1.42]) {
    addLocalBox(THREE, store, steelMat, 3.2, sy, -4.48, 5.75, 0.032, 0.44);
    addLocalBox(THREE, store, warmLedMat, 3.2, sy + 0.32, -4.3, 5.65, 0.025, 0.04);
  }
  const bentoSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.8, 0.26),
    trackMat(new THREE.MeshBasicMaterial({ map: atlases.headerBento }))
  );
  bentoSign.position.set(3.2, 1.78, -4.3);
  store.add(bentoSign);

  const bentoCoords = [];
  for (const sy of [0.7, 1.1, 1.5]) {
    for (let x = 0.65; x <= 5.75; x += 0.48) bentoCoords.push({ x, y: sy, z: -4.42 });
  }
  const bentoGeo = new THREE.BoxGeometry(0.38, 0.06, 0.24);
  ownedGeos.push(bentoGeo);
  const bentoMesh = new THREE.InstancedMesh(
    bentoGeo,
    trackMat(new THREE.MeshStandardMaterial({ map: atlases.bentoTrayTex, roughness: 0.38, metalness: 0.05 })),
    bentoCoords.length
  );
  bentoCoords.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0.45, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bentoMesh.setMatrixAt(i, dummy.matrix);
  });
  bentoMesh.instanceMatrix.needsUpdate = true;
  store.add(bentoMesh);

  // Front-left magazine rack
  addLocalBox(THREE, store, millMat, -5.0, 0.62, 4.92, 4.2, 1.24, 0.32);
  const magMat = trackMat(new THREE.MeshStandardMaterial({ map: atlases.magazineCoverTex, roughness: 0.45 }));
  for (const [my, mz] of [[0.42, 4.66], [0.74, 4.72], [1.06, 4.78]]) {
    const row = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.3), magMat);
    row.position.set(-5.0, my, mz);
    row.rotation.x = 0.22;
    row.rotation.y = Math.PI;
    store.add(row);
  }

  // Front-right Seven Bank ATM + Multi-copier
  addLocalBox(THREE, store, millMat, 4.8, 0.74, 4.65, 0.94, 1.48, 0.68);
  addLocalBox(THREE, store, brandGreenMat, 4.8, 1.58, 4.58, 0.96, 0.26, 0.74);
  const atmScr = new THREE.Mesh(
    new THREE.PlaneGeometry(0.58, 0.38),
    trackMat(new THREE.MeshBasicMaterial({ map: atlases.atmScreenTex }))
  );
  atmScr.rotation.y = Math.PI;
  atmScr.position.set(4.8, 1.15, 4.30);
  store.add(atmScr);
  const atmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.16),
    trackMat(new THREE.MeshBasicMaterial({ map: atlases.headerAtm }))
  );
  atmSign.rotation.y = Math.PI;
  atmSign.position.set(4.8, 1.58, 4.20);
  store.add(atmSign);
  addLocalBox(THREE, store, shelfMat, 6.25, 0.58, 4.62, 1.0, 1.16, 0.78);
  addLocalBox(THREE, store, millMat, 6.25, 1.18, 4.62, 0.96, 0.06, 0.76);

  // ---- 5. Storefront Concrete Apron, Exterior Props & Nobori Flags ----
  addLocalBox(THREE, store, concreteMat, 0, 0.02, frontZ + 1.25, W + 2.0, 0.12, 2.5);
  addLocalBox(THREE, store, concreteMat, 0, 0.0, frontZ + 2.75, 4.2, 0.08, 0.65);

  // Vending machine (east storefront)
  addLocalBox(THREE, store, millMat, 8.2, 1.02, frontZ + 0.62, 1.08, 1.88, 0.68);
  const vendFront = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 1.8),
    trackMat(new THREE.MeshStandardMaterial({
      map: atlases.vendingTex,
      emissiveMap: atlases.vendingTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.54,
      roughness: 0.25,
    }))
  );
  vendFront.position.set(8.2, 1.02, frontZ + 0.97);
  store.add(vendFront);

  // 3-way trash bin (west storefront)
  addLocalBox(THREE, store, millMat, -8.0, 0.56, frontZ + 0.62, 1.32, 0.96, 0.58);
  const binFront = new THREE.Mesh(
    new THREE.PlaneGeometry(1.26, 0.9),
    trackMat(new THREE.MeshStandardMaterial({ map: atlases.trashBinTex, roughness: 0.5 }))
  );
  binFront.position.set(-8.0, 0.56, frontZ + 0.92);
  store.add(binFront);

  // Umbrella stand
  addLocalBox(THREE, store, alumMat, -2.3, 0.36, frontZ + 0.45, 0.48, 0.52, 0.26);

  // Safety bollards along storefront edge (InstancedMesh)
  const bollardSpots = [-7.2, -4.6, -2.4, 2.4, 4.6, 7.2];
  const bolGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.78, 8);
  ownedGeos.push(bolGeo);
  const bollards = new THREE.InstancedMesh(bolGeo, bollardYellowMat, bollardSpots.length);
  bollardSpots.forEach((bx, i) => {
    dummy.position.set(bx, 0.46, frontZ + 2.3);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollards.setMatrixAt(i, dummy.matrix);
  });
  bollards.instanceMatrix.needsUpdate = true;
  store.add(bollards);

  // 3 swaying 7-Eleven nobori flags
  const noboriFlags = [];
  const noboriMat = trackMat(new THREE.MeshStandardMaterial({
    map: noboriTex,
    side: THREE.DoubleSide,
    roughness: 0.72,
    emissive: '#004d3a',
    emissiveIntensity: 0.16,
  }));
  const poleWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4, metalness: 0.38 }));
  for (const [idx, nx] of [-9.4, -2.8, 9.4].entries()) {
    const fg = new THREE.Group();
    fg.position.set(nx, 0.08, frontZ + 2.1);
    addLocalBox(THREE, fg, msConcreteMat, 0, 0.08, 0, 0.34, 0.16, 0.34);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.4, 6), poleWhiteMat);
    pole.position.y = 1.25;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.56, 6), poleWhiteMat);
    arm.rotation.z = Math.PI * 0.5;
    arm.position.set(0.28, 2.4, 0);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 1.5), noboriMat);
    cloth.position.set(0.3, 1.62, 0);
    fg.add(pole, arm, cloth);
    store.add(fg);
    noboriFlags.push({ cloth, phase: idx * 1.9 });
  }

  // ---- 6. Conforming Drivable Parking Lot, Driveway Ramp, Retaining Curbs & Pylon Sign ----
  const lotMinX = 214.6, lotMaxX = 242.4, lotMinZ = -3.0, lotMaxZ = 13.8;
  const lotGeo = new THREE.PlaneGeometry(lotMaxX - lotMinX, lotMaxZ - lotMinZ, 16, 12);
  lotGeo.rotateX(-Math.PI * 0.5);
  const lPos = lotGeo.attributes.position;
  const lotCX = (lotMinX + lotMaxX) * 0.5;
  const lotCZ = (lotMinZ + lotMaxZ) * 0.5;
  for (let i = 0; i < lPos.count; i++) {
    const wx = lotCX + lPos.getX(i);
    const wz = lotCZ + lPos.getZ(i);
    lPos.setY(i, ground(wx, wz) + 0.048);
  }
  lotGeo.computeVertexNormals();
  ownedGeos.push(lotGeo);
  const lotMesh = new THREE.Mesh(lotGeo, asphaltMat);
  lotMesh.position.set(lotCX, 0, lotCZ);
  lotMesh.receiveShadow = true;
  lotMesh.name = 'seven_parking_lot';
  root.add(lotMesh);

  // Sloped driveway transition ramp connecting parking apron smoothly to 5m street edge
  const rampGeo = new THREE.PlaneGeometry(19.0, 2.6, 8, 2);
  rampGeo.rotateX(-Math.PI * 0.5);
  const rPos = rampGeo.attributes.position;
  const rampCX = 232.0, rampCZ = 13.5;
  for (let i = 0; i < rPos.count; i++) {
    const wx = rampCX + rPos.getX(i);
    const wz = rampCZ + rPos.getZ(i);
    const t = Math.max(0, Math.min(1, (wz - 12.2) / 2.6));
    const s = t * t * (3 - 2 * t);
    rPos.setY(i, ground(wx, wz) + (0.048 * (1 - s) + 0.022 * s));
  }
  rampGeo.computeVertexNormals();
  ownedGeos.push(rampGeo);
  const rampMesh = new THREE.Mesh(rampGeo, asphaltMat);
  rampMesh.position.set(rampCX, 0, rampCZ);
  rampMesh.receiveShadow = true;
  rampMesh.name = 'seven_driveway_ramp';
  root.add(rampMesh);

  // Concrete retaining curbs along west/east/rear edges of the parking lot (deeply embedded for 5m slopes)
  const curbGeo = new THREE.BoxGeometry(1, 1, 1);
  ownedGeos.push(curbGeo);
  const curbSegs = [];
  for (let wz = -3.0; wz < 13.8; wz += 3.4) {
    const segZ = Math.min(3.4, 13.8 - wz);
    curbSegs.push([lotMinX, wz + segZ * 0.5, 0.24, segZ]);
    curbSegs.push([lotMaxX, wz + segZ * 0.5, 0.24, segZ]);
  }
  for (let wx = lotMinX; wx < lotMaxX; wx += 4.6) {
    const segX = Math.min(4.6, lotMaxX - wx);
    curbSegs.push([wx + segX * 0.5, lotMinZ, segX, 0.24]);
  }
  const curbMesh = new THREE.InstancedMesh(curbGeo, msConcreteMat, curbSegs.length);
  curbMesh.name = 'seven_retaining_curb';
  curbSegs.forEach(([sx, sz, sw, sd], i) => {
    const gy = ground(sx, sz);
    dummy.position.set(sx, gy - 0.34, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sw, 1.02, sd);
    dummy.updateMatrix();
    curbMesh.setMatrixAt(i, dummy.matrix);
  });
  curbMesh.instanceMatrix.needsUpdate = true;
  root.add(curbMesh);

  // Flush static batched boxes for the store into minimal draw calls
  storeBatch.build(store, ownedGeos);
  delete store.userData.batch;

  // White stall lines (6 store-facing stalls, tilted to follow 5m ground slope)
  const bayXs = [217.6, 220.4, 223.2, 229.8, 232.6, 235.4, 238.2];
  for (const bx of bayXs) {
    const y0 = ground(bx, -0.85) + 0.064;
    const y1 = ground(bx, 4.05) + 0.064;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 4.9), linePaintMat);
    line.position.set(bx, (y0 + y1) * 0.5, 1.6);
    line.rotation.x = Math.atan2(y0 - y1, 4.9);
    root.add(line);
  }
  // Concrete wheel stops (InstancedMesh)
  const stopCenters = [219.0, 221.8, 231.2, 234.0, 236.8];
  const stopGeo = new THREE.BoxGeometry(0.62, 0.11, 0.18);
  ownedGeos.push(stopGeo);
  const stopMesh = new THREE.InstancedMesh(stopGeo, concreteMat, stopCenters.length * 2);
  stopCenters.forEach((sx, i) => {
    for (let k = 0; k < 2; k++) {
      const wx = sx + (k === 0 ? -0.52 : 0.52);
      dummy.position.set(wx, ground(wx, -0.3) + 0.095, -0.3);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stopMesh.setMatrixAt(i * 2 + k, dummy.matrix);
    }
  });
  stopMesh.instanceMatrix.needsUpdate = true;
  root.add(stopMesh);

  // Tall illuminated 7-Eleven roadside pylon sign
  const pxSign = 221.2, pzSign = 11.2;
  const pySignBase = ground(pxSign, pzSign);
  const pylonPole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 7.6, 10), millMat);
  pylonPole.position.set(pxSign, pySignBase + 3.8, pzSign);
  root.add(pylonPole);
  const pylonBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 3.8, 0.42),
    [millMat, millMat, millMat, millMat, pylonFaceMat, pylonFaceMat]
  );
  pylonBox.position.set(pxSign, pySignBase + 6.2, pzSign);
  root.add(pylonBox);

  // ---- 7. Light Pools & Distance-Gated Entrance PointLight ----
  const poolMat = trackMat(new THREE.MeshBasicMaterial({
    map: atlases.lightPoolTex,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  ownedGeos.push(poolGeo);
  const poolSpots = [
    { x: cx, z: cz + frontZ + 2.4, sx: 15.0, sz: 6.2 },
    { x: pxSign, z: pzSign, sx: 8.5, sz: 8.5 },
  ];
  for (const ps of poolSpots) {
    const pm = new THREE.Mesh(poolGeo, poolMat);
    pm.rotation.x = -Math.PI * 0.5;
    pm.scale.set(ps.sx, ps.sz, 1);
    pm.position.set(ps.x, ground(ps.x, ps.z) + 0.075, ps.z);
    root.add(pm);
  }

  const canopyLight = new THREE.PointLight('#fff3db', 11.0, 26, 1.45);
  canopyLight.position.set(cx, baseY + 3.5, cz + frontZ + 2.4);
  root.add(canopyLight);

  // ---- 8. Async Parked CC0 Sedans in Two Outer Stalls (center/east open for player!) ----
  let disposed = false;
  let lastLampScale = 1.0;
  let doorOpen = 0.0;
  const loadedCars = [];
  const gltfLoader = new GLTFLoader();
  const carUrl = new URL('../assets/models/sedan_cc0.glb', import.meta.url).href;
  const carSpecs = [
    { x: 219.0, z: 1.65, rotY: Math.PI, color: '#eef2f6' },
    { x: 234.0, z: 1.65, rotY: Math.PI + 0.04, color: '#475569' },
  ];
  gltfLoader.load(
    carUrl,
    (gltf) => {
      if (disposed) return;
      carSpecs.forEach((spec) => {
        const car = gltf.scene.clone(true);
        car.rotation.y = spec.rotY;
        car.traverse((child) => {
          if (!child.isMesh || !child.material) return;
          const m = child.material.clone();
          if (m.name === 'Blue') {
            child.material = new THREE.MeshPhysicalMaterial({
              color: spec.color,
              roughness: 0.24,
              metalness: 0.58,
              clearcoat: 0.85,
              clearcoatRoughness: 0.14,
              envMapIntensity: 1.25,
            });
            return;
          } else if (m.name === 'Windows') {
            m.color.set('#142233');
            m.roughness = 0.06;
            m.metalness = 0.88;
          } else if (m.name === 'TailLights') {
            m.emissive.set('#ef4444');
            m.emissiveIntensity = 0.35;
          } else if (m.name === 'Headlights') {
            m.emissive.set('#fef3c7');
            m.emissiveIntensity = 0.2;
          }
          child.material = m;
        });
        car.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(car);
        const gy = ground(spec.x, spec.z);
        car.position.set(spec.x, gy + 0.02 - box.min.y, spec.z);
        root.add(car);
        loadedCars.push(car);

        const cShad = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 4.9), shadowMat);
        cShad.rotation.x = -Math.PI * 0.5;
        cShad.position.set(spec.x, gy + 0.04, spec.z);
        root.add(cShad);
      });
    },
    undefined,
    () => {}
  );

  function applyTime(preset) {
    const ls = preset ? preset.lampScale : 1.0;
    lastLampScale = ls;
    fasciaMat.emissiveIntensity = 0.16 + 0.72 * ls;
    sideStripeMat.emissiveIntensity = 0.12 + 0.44 * ls;
    pylonFaceMat.emissiveIntensity = 0.16 + 0.74 * ls;
    floorMat.emissiveIntensity = preset?.isDay ? 0.14 : (preset?.id === 'night' ? 0.72 : 0.48);
    wallMat.emissiveIntensity = preset?.isDay ? 0.08 : (preset?.id === 'night' ? 0.58 : 0.38);
    ceilMat.emissiveIntensity = preset?.isDay ? 0.18 : 0.72;
    poolMat.opacity = 0.72 * ls;
    canopyLight.intensity = 12.5 * ls;
  }

  return {
    spec: SEVEN_SPEC,
    bounds: sevenBounds,
    time: applyTime,
    update(dt, elapsed, px = 0, pz = 0) {
      const d = Math.max(0, Math.min(0.15, dt || 0));
      // Wave nobori flags
      for (const f of noboriFlags) {
        f.cloth.rotation.y = Math.sin((elapsed || 0) * 2.1 + f.phase) * 0.14;
      }
      // Automatic sliding doors & distance-gated light
      const dist = Math.hypot(px - cx, pz - (cz + frontZ + 1.5));
      const targetOpen = dist < 6.5 ? 1.0 : 0.0;
      doorOpen += (targetOpen - doorOpen) * Math.min(1, d * 6.5);
      doorL.position.x = -0.79 - doorOpen * 1.25;
      doorR.position.x = 0.79 + doorOpen * 1.25;
      sensorLedMat.color.set(doorOpen > 0.15 ? '#4ade80' : '#334155');
      canopyLight.intensity = dist < 85 ? 11.0 * lastLampScale : 0;
    },
    dispose() {
      disposed = true;
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const c of loadedCars) c.removeFromParent();
      root.removeFromParent();
    },
  };
}
