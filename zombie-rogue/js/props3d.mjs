// 罠・乗り物（バイク・戦車・ヘリ）・ステルス視界のボクセル調3Dモデル管理
import { createAnimeGirlMesh, loadFriendlyGirlGlb, loadAnimeGirlVariant } from './anime_girl.mjs?v=102';
import { buildHumanPartBlueprint } from './human_rig_parts.mjs?v=29';
import { buildHousePartBlueprint } from './house_parts.mjs?v=33';
import { STEALTH_CFG, effectiveVisionLength } from './stealth.mjs?v=105';

// ── 視界コーン：目から放射状に広がる3Dコーン（純関数・テスト可能）────────
// 頂点（apex）は敵の目 origin.y + EYE_HEIGHT。前方へ放射状に広がる楕円錐の側面シェル。
// 頂点 0 が目、以降リングごとに segs+1 頂点（周囲を一周する分割＋継ぎ目重複）。
export const VISION_RINGS = 6;
export const VISION_SEGS = 20; // 周囲楕円の分割数（PERIM）
export const VISION_PERIM = VISION_SEGS;
// 全角 110°（半角 55°）。既存 CircleGeometry と同じ向き・同じ開き。
export const VISION_HALF_ANGLE = (55 * Math.PI) / 180;
// 敵の目の高さ（stealth.mjs のゲーム判定と共有）
export const EYE_HEIGHT = STEALTH_CFG.eyeHeight;
// 描画コーンの垂直広がり：目線から上 +14°（ゲーム判定の了解後26°より絞った視覚表現）／下 -22°
export const VISION_UP_ANGLE = (14 * Math.PI) / 180;
export const VISION_DOWN_ANGLE = STEALTH_CFG.visionDownAngle;
// 地面より下に潜る頂点をクランプする高さ（地形 + この値以上に保つ）
export const VISION_LIFT = 0.05;

const numOr0 = (v) => (Number.isFinite(v) ? v : 0);
const clamp01Cone = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** dark（0..1）から暗闇度を解決する。第7引数として数値 dark か {dark|night, lightOn} を受ける。 */
function resolveConeDark(arg) {
  if (typeof arg === 'number') return clamp01Cone(arg);
  if (arg && typeof arg === 'object') {
    if (arg.lightOn) return 0;
    if (Number.isFinite(arg.dark)) return clamp01Cone(arg.dark);
    return clamp01Cone(arg.night);
  }
  return 0;
}

/** 頂点配列とインデックスと頂点カラー（目元→先端フェード）を事前確保して返す（毎フレームの GC を出さない）。 */
export function buildVisionConeTopology(rings = VISION_RINGS, segs = VISION_SEGS) {
  const r = Math.max(1, Math.floor(numOr0(rings)) || 1);
  const s = Math.max(1, Math.floor(numOr0(segs)) || 1);
  const vertexCount = 1 + r * (s + 1);
  const positions = new Float32Array(vertexCount * 3);
  // 頂点カラー：目元は明るく、先端へ滑らかにフェードアウト（グレースケール倍率）
  const colors = new Float32Array(vertexCount * 3);
  const setShade = (v, shade) => { colors[v * 3] = shade; colors[v * 3 + 1] = shade; colors[v * 3 + 2] = shade; };
  setShade(0, 1);
  for (let ring = 1; ring <= r; ring++) {
    const shade = 1 - 0.75 * (ring / r); // 1 → 0.25
    const start = 1 + (ring - 1) * (s + 1);
    for (let seg = 0; seg <= s; seg++) setShade(start + seg, shade);
  }
  const ringStart = (ring) => 1 + (ring - 1) * (s + 1);
  const indices = [];
  for (let a = 0; a < s; a++) indices.push(0, ringStart(1) + a + 1, ringStart(1) + a);
  for (let ring = 1; ring < r; ring++) {
    const inner = ringStart(ring), outer = ringStart(ring + 1);
    for (let a = 0; a < s; a++) {
      const i0 = inner + a, i1 = inner + a + 1, o0 = outer + a, o1 = outer + a + 1;
      indices.push(i0, o0, o1, i0, o1, i1);
    }
  }
  return { positions, colors, indices: new Uint16Array(indices), vertexCount, rings: r, segs: s, indexCount: indices.length };
}

/**
 * 目を頂点とする放射コーンの全頂点を world 座標で書き換える。
 * 向きは yaw の前方 (-sin(yaw), -cos(yaw)) 中心。水平 ±55°・垂直は上 +14°〜下 -22°
 * （dark に応じて下限が -22°*(1-0.22*dark) へ絞られる）。各頂点は目から
 * (ring/rings)*len の放射距離に置き、地面より下なら groundAt + 0.05 へクランプする。
 * 第7引数 darkOrOpts: 数値 dark か { dark?, night?, lightOn? }（省略時は昼）。
 */
export function updateVisionConePositions(positions, origin, len, groundAt, rings = VISION_RINGS, segs = VISION_SEGS, darkOrOpts = 0) {
  const r = Math.max(1, Math.floor(numOr0(rings)) || 1);
  const s = Math.max(1, Math.floor(numOr0(segs)) || 1);
  const need = (1 + r * (s + 1)) * 3;
  if (!positions || positions.length < need) return positions;
  const ground = typeof groundAt === 'function' ? groundAt : null;
  const ox = numOr0(origin?.x), oz = numOr0(origin?.z), oy = numOr0(origin?.y);
  const yaw = numOr0(origin?.yaw);
  const dark = resolveConeDark(darkOrOpts);
  const downAngle = VISION_DOWN_ANGLE * (1 - 0.22 * dark);
  const tanHalf = Math.tan(VISION_HALF_ANGLE);
  const tanUp = Math.tan(VISION_UP_ANGLE);
  const tanDown = -Math.tan(downAngle);
  const vertCenter = (tanUp + tanDown) / 2;
  const vertRadius = (tanUp - tanDown) / 2;
  const length = Math.max(0, numOr0(len));
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const groundAtSafe = (x, z) => {
    if (!ground) return 0;
    const h = ground(x, z);
    return Number.isFinite(h) ? h : 0;
  };

  // 頂点0：敵の目（origin.y + EYE_HEIGHT）。地中なら地面直上へクランプする。
  const eyeY = oy + EYE_HEIGHT;
  positions[0] = ox;
  positions[1] = Math.max(eyeY, groundAtSafe(ox, oz) + VISION_LIFT);
  positions[2] = oz;
  let p = 3;
  for (let ring = 1; ring <= r; ring++) {
    const rad = length * (ring / r);
    for (let seg = 0; seg <= s; seg++) {
      const a = 2 * Math.PI * (seg / s);
      // 楕円断面の方向（接平面座標）：右 = sin(a)*tan(55°)・上 = 中心+半径*cos(a)
      const u = Math.sin(a) * tanHalf;
      const v = vertCenter + Math.cos(a) * vertRadius;
      const inv = 1 / Math.hypot(1, u, v);
      const wx = ox + rad * (fx + rx * u) * inv;
      const wz = oz + rad * (fz + rz * u) * inv;
      const wy = eyeY + rad * v * inv;
      positions[p++] = wx;
      positions[p++] = Math.max(wy, groundAtSafe(wx, wz) + VISION_LIFT);
      positions[p++] = wz;
    }
  }
  return positions;
}

export function createProps3D(scene, THREE, charVisuals = null, surfaces = null, actors = null, terrain = null) {
  const root = new THREE.Group();
  scene.add(root);
  const gY = (x, z) => (terrain ? terrain.heightAt(x, z) : 0);

  const trapMeshes = new Map();
  const vehicleMeshes = new Map();
  const encMeshes = new Map();
  const smokeMeshes = new Map();
  const lureMeshes = new Map();
  const structMeshes = new Map();
  const houseMeshes = new Map();
  const visionPool = [];
  const matCache = new Map();

  const mat = (color, opts = {}) => {
    const key = `${color}_${opts.emissive || 0}_${opts.opacity ?? 1}_${opts.side || 0}`;
    if (!matCache.has(key)) {
      matCache.set(key, new THREE.MeshLambertMaterial({
        color,
        emissive: opts.emissive || 0x000000,
        transparent: opts.opacity != null && opts.opacity < 1,
        opacity: opts.opacity ?? 1,
        side: opts.side ?? THREE.FrontSide,
      }));
    }
    return matCache.get(key);
  };

  const box = (parent, w, h, d, color, x, y, z, opts = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // ── 罠メッシュ ─────────────────────────────────────
  function makeTrapMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'spike') {
      box(g, 2.2, 0.08, 2.2, 0x4b585e, 0, 0.04, 0);
      const coneGeo = new THREE.ConeGeometry(0.11, 0.42, 4);
      const spikeMat = mat(0xcfd8dc);
      for (const sx of [-0.7, 0, 0.7]) {
        for (const sz of [-0.7, 0, 0.7]) {
          const sp = new THREE.Mesh(coneGeo, spikeMat);
          sp.position.set(sx, 0.25, sz);
          g.add(sp);
        }
      }
    } else if (kind === 'shock') {
      box(g, 0.8, 0.3, 0.8, 0x3b4856, 0, 0.15, 0);
      box(g, 0.26, 1.35, 0.26, 0x627c92, 0, 0.95, 0);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), mat(0x5ae6ff, { emissive: 0x1ca8d8 }));
      orb.position.set(0, 1.8, 0);
      g.add(orb);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 18).rotateX(-Math.PI / 2), mat(0x63e8ff, { emissive: 0x1ca8d8, opacity: 0.45, side: THREE.DoubleSide }));
      ring.position.y = 0.06;
      g.add(ring);
      g.userData.pulse = orb;
      g.userData.ring = ring;
    } else if (kind === 'mine') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.16, 10), mat(0x4b5346));
      base.position.y = 0.08;
      g.add(base);
      const led = box(g, 0.18, 0.09, 0.18, 0xff3b30, 0, 0.2, 0, { emissive: 0xcc1810 });
      g.userData.led = led;
    } else if (kind === 'decoy') {
      box(g, 0.65, 0.95, 0.65, 0x36423d, 0, 0.48, 0);
      box(g, 0.48, 0.36, 0.72, 0xf2c94c, 0, 0.72, 0, { emissive: 0x553d00 });
      const wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 24).rotateX(-Math.PI / 2), mat(0xffd452, { emissive: 0x805a00, opacity: 0.55, side: THREE.DoubleSide }));
      wave.position.y = 0.08;
      g.add(wave);
      g.userData.wave = wave;
    }
    return g;
  }

  // ── 乗り物ボクセルメッシュ（前方向 = +z）──────────────
  function makeVehicleMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'bike') {
      // 武装バイク
      box(g, 0.52, 0.42, 1.85, 0xd94b38, 0, 0.62, 0);
      box(g, 0.32, 0.52, 0.52, 0x1e2226, 0, 0.32, 0.78);
      box(g, 0.34, 0.52, 0.52, 0x1e2226, 0, 0.32, -0.78);
      box(g, 0.92, 0.1, 0.12, 0x9aa6b2, 0, 0.98, 0.55);
      box(g, 0.14, 0.14, 0.7, 0x3a4046, -0.34, 0.72, 0.68);
      box(g, 0.14, 0.14, 0.7, 0x3a4046, 0.34, 0.72, 0.68);
      box(g, 0.24, 0.18, 0.12, 0xfff0a0, 0, 0.78, 0.96, { emissive: 0xc0a030 });
    } else if (kind === 'tank') {
      // ボクセル戦車
      box(g, 0.52, 0.62, 3.4, 0x262b24, -1.12, 0.31, 0);
      box(g, 0.52, 0.62, 3.4, 0x262b24, 1.12, 0.31, 0);
      box(g, 1.9, 0.78, 3.1, 0x556b46, 0, 0.72, 0);
      box(g, 1.4, 0.62, 1.45, 0x677e54, 0, 1.38, -0.1);
      box(g, 0.26, 0.26, 2.35, 0x3e4b35, 0, 1.42, 1.45);
      box(g, 0.34, 0.34, 0.28, 0x2b3426, 0, 1.42, 2.62);
    } else if (kind === 'heli') {
      // ボクセル戦闘ヘリ
      box(g, 1.4, 1.05, 2.9, 0x3e525c, 0, 1.1, 0.1);
      box(g, 1.25, 0.52, 0.85, 0x7fd6ff, 0, 1.2, 1.25, { emissive: 0x104058 });
      box(g, 0.36, 0.38, 2.3, 0x32434b, 0, 1.22, -2.1);
      box(g, 0.16, 0.85, 0.45, 0x28353c, 0, 1.55, -3.15);
      // スキッド
      box(g, 0.12, 0.12, 2.4, 0x222a2e, -0.82, 0.12, 0.1);
      box(g, 0.12, 0.12, 2.4, 0x222a2e, 0.82, 0.12, 0.1);
      // ロケットポッド
      box(g, 0.38, 0.32, 0.85, 0x4b4b4b, -0.95, 0.92, 0.35);
      box(g, 0.38, 0.32, 0.85, 0x4b4b4b, 0.95, 0.92, 0.35);
      // メインローター
      const rotor = new THREE.Group();
      rotor.position.set(0, 1.82, 0.1);
      box(rotor, 5.2, 0.06, 0.24, 0x1a2024, 0, 0, 0);
      box(rotor, 0.24, 0.06, 5.2, 0x1a2024, 0, 0, 0);
      g.add(rotor);
      // テールローター
      const tail = new THREE.Group();
      tail.position.set(0.18, 1.68, -3.15);
      box(tail, 0.06, 0.95, 0.12, 0x1a2024, 0, 0, 0);
      g.add(tail);
      g.userData.rotor = rotor;
      g.userData.tail = tail;
    }
    return g;
  }

  // ── 敵の視界コーンプール（スニーク中に近くの未発見ゾンビの視界を可視化）──
  // 目を頂点とする3D放射コーン（楕円錐シェル）。頂点カラーで目元→先端へフェードさせる。
  const visionMat = new THREE.MeshBasicMaterial({
    color: 0xffdf6b,
    vertexColors: true,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const humanVisionMat = new THREE.MeshBasicMaterial({
    color: 0xff7b42,
    vertexColors: true,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const targetMat = new THREE.MeshBasicMaterial({
    color: 0x5cff9a,
    vertexColors: true,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  for (let i = 0; i < 16; i++) {
    const topo = buildVisionConeTopology(VISION_RINGS, VISION_SEGS);
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(topo.positions, 3);
    if (THREE.DynamicDrawUsage != null && typeof posAttr.setUsage === 'function') posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', new THREE.BufferAttribute(topo.colors, 3));
    geo.setIndex(new THREE.BufferAttribute(topo.indices, 1));
    const m = new THREE.Mesh(geo, visionMat);
    m.visible = false;
    m.renderOrder = 2;
    m.frustumCulled = false;
    m.userData.positions = topo.positions;
    m.userData.posAttr = posAttr;
    root.add(m);
    visionPool.push(m);
  }

  // ── エンカウンター・煙幕・石ころメッシュ ─────────────
  function makeEncounterMesh(kind) {
    const g = new THREE.Group();
    const col = kind === 'supply_drop' ? 0x38d9ff : kind === 'skirmish' ? 0xc06cff : 0xff9f38;
    box(g, 1.35, 0.85, 0.95, col, 0, 0.43, 0, { emissive: 0x221608 });
    box(g, 1.4, 0.16, 1.0, 0x2d3436, 0, 0.88, 0);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.35, 11, 8, 1, true),
      mat(col, { emissive: col, opacity: 0.28, side: THREE.DoubleSide })
    );
    beam.position.y = 5.5;
    g.add(beam);
    g.userData.beam = beam;
    return g;
  }

  function makeSmokeMesh(radius) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 12, 8),
      mat(0xdce6e8, { opacity: 0.38, side: THREE.DoubleSide })
    );
    m.position.y = radius * 0.35;
    return m;
  }

  function makeLureMesh() {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.7, 20).rotateX(-Math.PI / 2),
      mat(0x98ffce, { emissive: 0x2a8858, opacity: 0.65, side: THREE.DoubleSide })
    );
    m.position.y = 0.08;
    return m;
  }

  // ── 防御建築＆生活クラフト設備メッシュ ────────────────
  function makeStructureMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'wood_fence') {
      for (const sx of [-1.1, -0.37, 0.37, 1.1]) box(g, 0.16, 1.18, 0.16, 0x6b4b2e, sx, 0.59, 0);
      box(g, 2.5, 0.14, 0.1, 0x825d3a, 0, 0.92, 0);
      box(g, 2.5, 0.14, 0.1, 0x825d3a, 0, 0.42, 0);
    } else if (kind === 'barbed_fence') {
      for (const sx of [-1.2, 0, 1.2]) box(g, 0.14, 1.45, 0.14, 0x4b565e, sx, 0.72, 0);
      for (const sy of [0.35, 0.75, 1.15]) box(g, 2.6, 0.06, 0.06, 0x9aa8b2, 0, sy, 0);
      for (const sx of [-0.9, -0.3, 0.3, 0.9]) {
        const coil = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), mat(0xc2ced6));
        coil.position.set(sx, 1.48, 0);
        g.add(coil);
      }
    } else if (kind === 'sandbag') {
      for (const sx of [-0.85, 0, 0.85]) box(g, 0.8, 0.32, 0.56, 0xa89474, sx, 0.16, 0);
      for (const sx of [-0.45, 0.45]) box(g, 0.82, 0.32, 0.52, 0x968262, sx, 0.48, 0);
      box(g, 1.1, 0.3, 0.46, 0xb29e7d, 0, 0.78, 0);
    } else if (kind === 'steel_wall') {
      box(g, 2.8, 1.9, 0.36, 0x4b5862, 0, 0.95, 0);
      for (const sx of [-1.1, 0, 1.1]) box(g, 0.22, 1.96, 0.46, 0x323c44, sx, 0.98, 0);
      box(g, 2.84, 0.18, 0.4, 0xd8a22a, 0, 0.22, 0);
    } else if (kind === 'watchtower') {
      for (const sx of [-0.72, 0.72]) for (const sz of [-0.72, 0.72]) box(g, 0.18, 2.7, 0.18, 0x5c4430, sx, 1.35, sz);
      box(g, 1.85, 0.18, 1.85, 0x725438, 0, 2.65, 0);
      for (const side of [-0.85, 0.85]) {
        box(g, 1.85, 0.48, 0.12, 0x4c5860, 0, 2.98, side);
        box(g, 0.12, 0.48, 1.85, 0x4c5860, side, 2.98, 0);
      }
      box(g, 0.52, 0.38, 0.75, 0x3b4852, 0, 3.35, 0);
      const lamp = box(g, 0.24, 0.24, 0.24, 0xffe478, 0, 3.68, 0, { emissive: 0xc09020 });
      g.userData.flame = lamp;
    } else if (kind === 'fireplace') {
      box(g, 1.3, 0.28, 1.0, 0x6b7075, 0, 0.14, 0);
      box(g, 0.26, 0.88, 0.92, 0x5d6268, -0.52, 0.68, 0);
      box(g, 0.26, 0.88, 0.92, 0x5d6268, 0.52, 0.68, 0);
      box(g, 1.3, 0.92, 0.24, 0x55595e, 0, 0.7, -0.38);
      box(g, 1.36, 0.22, 1.0, 0x777c82, 0, 1.18, 0);
      box(g, 0.62, 0.95, 0.56, 0x63686e, 0, 1.72, -0.16);
      const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.26), mat(0xff8426, { emissive: 0xd9480f }));
      flame.position.set(0, 0.52, 0.08);
      g.add(flame);
      g.userData.flame = flame;
    } else if (kind === 'cooking_table') {
      for (const sx of [-0.68, 0.68]) for (const sz of [-0.36, 0.36]) box(g, 0.14, 0.86, 0.14, 0x5e4128, sx, 0.43, sz);
      box(g, 1.65, 0.12, 0.92, 0x8a6440, 0, 0.88, 0);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.26, 10), mat(0x2e3438));
      pot.position.set(-0.34, 1.07, 0);
      g.add(pot);
      box(g, 0.36, 0.05, 0.32, 0xd8be94, 0.38, 0.96, 0.04);
      box(g, 0.36, 0.06, 0.36, 0xe08234, -0.34, 1.2, 0, { emissive: 0x5a2808 });
    } else if (kind === 'workbench') {
      for (const sx of [-0.74, 0.74]) for (const sz of [-0.38, 0.38]) box(g, 0.16, 0.88, 0.16, 0x563c24, sx, 0.44, sz);
      box(g, 1.76, 0.14, 0.96, 0x765436, 0, 0.9, 0);
      box(g, 1.76, 0.85, 0.1, 0x5c422c, 0, 1.38, -0.44);
      box(g, 0.34, 0.24, 0.28, 0x52626e, -0.52, 1.08, 0.22);
      box(g, 0.14, 0.42, 0.06, 0xb8c4cc, 0.22, 1.42, -0.36);
      box(g, 0.12, 0.38, 0.06, 0xc8a048, -0.22, 1.42, -0.36);
    } else if (kind === 'water_tank') {
      for (const sx of [-0.42, 0.42]) for (const sz of [-0.42, 0.42]) box(g, 0.14, 0.48, 0.14, 0x5c4228, sx, 0.24, sz);
      box(g, 1.05, 0.1, 1.05, 0x725436, 0, 0.48, 0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.05, 12), mat(0x3a7ca5));
      barrel.position.set(0, 1.05, 0);
      g.add(barrel);
      const topWater = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 12), mat(0x6ad4f8, { emissive: 0x165c78 }));
      topWater.position.set(0, 1.56, 0);
      g.add(topWater);
      box(g, 0.12, 0.12, 0.28, 0x7a868e, 0, 0.72, 0.52);
    } else if (kind === 'bed') {
      for (const sx of [-0.44, 0.44]) for (const sz of [-0.88, 0.88]) box(g, 0.12, 0.34, 0.12, 0x5e4128, sx, 0.17, sz);
      box(g, 1.02, 0.14, 1.92, 0x725236, 0, 0.34, 0);
      box(g, 0.94, 0.18, 1.82, 0xdce0e4, 0, 0.49, 0);
      box(g, 0.96, 0.12, 1.24, 0x4b7c64, 0, 0.56, 0.26);
      box(g, 0.72, 0.14, 0.34, 0xf2f5f8, 0, 0.62, -0.66);
    }
    return g;
  }

  // ── 誰かの家（風化した躯体と室内灯を各1バッチへ結合） ──
  function makeHouseMesh(kind, seed = 1) {
    const g = new THREE.Group();
    g.userData.houseKind = kind;
    if (surfaces) {
      g.add(surfaces.buildHouse(kind, seed));
    } else if (charVisuals?.bakeParts) {
      const bp = buildHousePartBlueprint(kind, seed);
      g.add(charVisuals.bakeParts(bp.parts, 0, 0, 0));
    } else {
      const wallCol = kind === 'friendly' ? 0xd8d2c2 : kind === 'trader' ? 0xc29e6d : kind === 'bandit' ? 0x5c4b3c : 0xa88f70;
      const roofCol = kind === 'friendly' ? 0x3b7a8c : kind === 'trader' ? 0xd68c28 : kind === 'bandit' ? 0x4b5358 : 0x7a4834;
      box(g, 3.6, 2.5, 3.2, wallCol, 0, 1.25, 0);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.0, 1.45, 4), mat(roofCol));
      roof.position.set(0, 3.2, 0);
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
    }

    // 非敵対の家にはセーフゾーン柵の内側（玄関ポーチ）へ5.7頭身住人またはアニメ調女の子を配置（正面 = +z）
    if (kind !== 'bandit') {
      const npc = new THREE.Group();
      npc.position.set(0.85, 0, 2.05);
      if (kind === 'friendly') {
        const girl = createAnimeGirlMesh(THREE);
        npc.add(girl);
        g.userData.animeGirl = girl;
        // FRACTAL_BLUE 由来リグ付きアニメモデル（friendly_girl.glb）を非同期ロードして差し替え（clone不使用で原点ズレなし）
        loadFriendlyGirlGlb(THREE).then((res) => {
          if (!res?.group || !g.parent) {
            res?.dispose?.();
            return;
          }
          girl.visible = false;
          npc.add(res.group);
          g.userData.glbGirl = res;
        });
      } else if (charVisuals?.bakeParts) {
        const npcLook = kind === 'trader'
          ? { skinTone: 0xdcb089, hairStyle: 'hat', hairColor: 0x3b2d22, beard: 'goatee', accessory: 'none', outfit: 'trader', cape: 'none', primaryColor: 0xc48228, accentColor: 0xe2c068 }
          : { skinTone: 0xe4be9b, hairStyle: 'short', hairColor: 0x2a2420, beard: 'stubble', accessory: 'none', outfit: 'civilian', cape: 'none', primaryColor: 0x56748e, accentColor: 0xd8b26a };
        const bp = buildHumanPartBlueprint(npcLook, { role: 'ordinary', expression: kind === 'trader' ? 'smirk' : 'calm', facingZ: 1 });
        const all = [...bp.head, ...bp.body, ...bp.arms.left, ...bp.arms.right, ...bp.legs.left, ...bp.legs.right];
        const fallback = charVisuals.bakeParts(all, 0, 0, 0);
        npc.add(fallback);
        // 民家(casual: 155cmユメカ) / 行商人(trader: 135cmユメカ) へ服付きアニメ調女の子GLBを接続
        const variant = kind === 'trader' ? 'trader' : 'casual';
        loadAnimeGirlVariant(THREE, variant).then((res) => {
          if (!res?.group || !g.parent) {
            res?.dispose?.();
            return;
          }
          fallback.visible = false;
          npc.add(res.group);
          g.userData.glbGirl = res;
        });
      } else {
        box(npc, 0.45, 0.7, 0.28, 0x56748e, 0, 1.0, 0);
        box(npc, 0.34, 0.34, 0.34, 0xe4be9b, 0, 1.56, 0);
      }
      g.add(npc);
      g.userData.npc = npc;
    }
    return g;
  }

  function disposeHouse(mesh) {
    mesh.removeFromParent();
    mesh.userData.glbGirl?.dispose?.();
    mesh.userData.residentActor?.dispose?.();
    mesh.userData.animeGirl?.userData?.disposeMats?.();
    mesh.traverse((o) => { o.geometry?.dispose?.(); });
  }

  let clock = 0;

  return {
    sync(trapState, vehicleState, zombies, playerPos, sneaking, stealthTarget, dt, extras = {}) {
      clock += dt;

      // 1. 罠の同期
      const activeTrapIds = new Set();
      for (const t of trapState?.traps || []) {
        activeTrapIds.add(t.id);
        let mesh = trapMeshes.get(t.id);
        if (!mesh) {
          mesh = makeTrapMesh(t.trapId);
          root.add(mesh);
          trapMeshes.set(t.id, mesh);
        }
        mesh.position.set(t.x, gY(t.x, t.z), t.z);
        if (mesh.userData.pulse) {
          mesh.userData.pulse.rotation.y += dt * 3;
          const s = 1 + Math.sin(clock * 8) * 0.12;
          mesh.userData.pulse.scale.setScalar(s);
        }
        if (mesh.userData.ring) {
          const k = 1 + ((clock * 1.4) % 1) * 3.5;
          mesh.userData.ring.scale.setScalar(k);
        }
        if (mesh.userData.led) {
          mesh.userData.led.visible = Math.floor(clock * 4) % 2 === 0;
        }
        if (mesh.userData.wave) {
          const w = 1 + ((clock * 1.8) % 1) * 5.5;
          mesh.userData.wave.scale.setScalar(w);
        }
      }
      for (const [id, mesh] of trapMeshes.entries()) {
        if (!activeTrapIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          trapMeshes.delete(id);
        }
      }

      // 2. 乗り物の同期
      const activeVehIds = new Set();
      for (const v of vehicleState?.vehicles || []) {
        activeVehIds.add(v.id);
        let mesh = vehicleMeshes.get(v.id);
        if (!mesh) {
          mesh = makeVehicleMesh(v.vehicleId);
          root.add(mesh);
          vehicleMeshes.set(v.id, mesh);
        }
        const vy = v.vehicleId === 'heli' ? Math.max(gY(v.x, v.z), v.y || 0) : gY(v.x, v.z);
        mesh.position.set(v.x, vy, v.z);
        mesh.rotation.y = v.yaw || 0;
        if (mesh.userData.rotor) {
          const spin = (vehicleState.mountedId === v.id || (v.y || 0) > 0.1) ? 22 : 3;
          mesh.userData.rotor.rotation.y += dt * spin;
          mesh.userData.tail.rotation.x += dt * spin * 1.4;
        }
      }
      for (const [id, mesh] of vehicleMeshes.entries()) {
        if (!activeVehIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          vehicleMeshes.delete(id);
        }
      }

      // 3. スニーク中（しゃがみ・伏せ）のみ未発見敵の視界コーンを表示する
      let used = 0;
      const coneOrigin = { x: 0, y: 0, z: 0, yaw: 0 };
      if (sneaking && playerPos && zombies) {
        const range = 22;
        const extrasProne = Boolean(extras.prone);
        for (const z of zombies) {
          if (used >= visionPool.length) break;
          if (!z.alive || z.demo || z.alerted) continue;
          const d = Math.hypot(z.x - playerPos.x, z.z - playerPos.z);
          // 描画長さはゲーム判定と同一の純関数で決める（暗殺可能ターゲット時は 2.6m）
          const coneLen = z === stealthTarget ? 2.6 : effectiveVisionLength(z, {
            sneaking, prone: extrasProne, stealthMul: extras.stealthMul,
            night: extras.night, lightOn: extras.lightOn, inTallGrass: Boolean(extras.inTallGrass),
          });
          if (d > range && d > coneLen) continue;
          const cone = visionPool[used++];
          cone.visible = true;
          // 頂点を world 座標で書き換える（mesh 自体は原点・無回転・等倍のまま）
          coneOrigin.x = z.x; coneOrigin.y = z.y || 0; coneOrigin.z = z.z; coneOrigin.yaw = z.yaw || 0;
          updateVisionConePositions(
            cone.userData.positions,
            coneOrigin,
            coneLen,
            gY,
            VISION_RINGS,
            VISION_SEGS,
            extras.lightOn ? 0 : clamp01Cone(extras.night),
          );
          cone.userData.posAttr.needsUpdate = true;
          cone.material = z === stealthTarget ? targetMat : z.faction === 'human' ? humanVisionMat : visionMat;
        }
      }
      for (let i = used; i < visionPool.length; i++) visionPool[i].visible = false;

      // 4. エンカウンター（宝箱＋光柱）同期
      const activeEncIds = new Set();
      for (const enc of extras.encounters?.active || []) {
        if (enc.done) continue;
        activeEncIds.add(enc.id);
        let mesh = encMeshes.get(enc.id);
        if (!mesh) {
          mesh = makeEncounterMesh(enc.kind);
          root.add(mesh);
          encMeshes.set(enc.id, mesh);
        }
        mesh.position.set(enc.x, gY(enc.x, enc.z), enc.z);
        if (mesh.userData.beam) mesh.userData.beam.rotation.y += dt * 1.4;
      }
      for (const [id, mesh] of encMeshes.entries()) {
        if (!activeEncIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          encMeshes.delete(id);
        }
      }

      // 5. 煙幕＆石ころ誘引同期
      const activeSmokeIds = new Set();
      for (const sm of extras.gadgets?.smokes || []) {
        activeSmokeIds.add(sm.id);
        let mesh = smokeMeshes.get(sm.id);
        if (!mesh) {
          mesh = makeSmokeMesh(sm.radius || 5.5);
          root.add(mesh);
          smokeMeshes.set(sm.id, mesh);
        }
        mesh.position.set(sm.x, gY(sm.x, sm.z) + (sm.radius || 5.5) * 0.35, sm.z);
      }
      for (const [id, mesh] of smokeMeshes.entries()) {
        if (!activeSmokeIds.has(id)) {
          root.remove(mesh);
          mesh.geometry?.dispose?.();
          smokeMeshes.delete(id);
        }
      }

      const activeLureIds = new Set();
      for (const lu of extras.gadgets?.lures || []) {
        activeLureIds.add(lu.id);
        let mesh = lureMeshes.get(lu.id);
        if (!mesh) {
          mesh = makeLureMesh();
          root.add(mesh);
          lureMeshes.set(lu.id, mesh);
        }
        mesh.position.set(lu.x, gY(lu.x, lu.z) + 0.08, lu.z);
        mesh.scale.setScalar(1 + ((clock * 2.2) % 1) * 4.5);
      }
      for (const [id, mesh] of lureMeshes.entries()) {
        if (!activeLureIds.has(id)) {
          root.remove(mesh);
          mesh.geometry?.dispose?.();
          lureMeshes.delete(id);
        }
      }

      // 6. 防御建築＆生活クラフト設備同期
      const activeStructIds = new Set();
      for (const st of extras.structures?.items || []) {
        if (st.hp <= 0) continue;
        activeStructIds.add(st.id);
        let mesh = structMeshes.get(st.id);
        if (!mesh) {
          mesh = makeStructureMesh(st.kind);
          root.add(mesh);
          structMeshes.set(st.id, mesh);
        }
        mesh.position.set(st.x, gY(st.x, st.z), st.z);
        mesh.rotation.y = st.yaw || 0;
        if (mesh.userData.flame) {
          mesh.userData.flame.rotation.y += dt * 4;
          const sc = 0.92 + Math.sin(clock * 11) * 0.14;
          mesh.userData.flame.scale.setScalar(sc);
        }
      }
      for (const [id, mesh] of structMeshes.entries()) {
        if (!activeStructIds.has(id)) {
          root.remove(mesh);
          mesh.traverse((o) => { o.geometry?.dispose?.(); });
          structMeshes.delete(id);
        }
      }

      // 7. 誰かの家同期
      const houses = extras.houses?.items || [];
      surfaces?.syncHouses(scene, houses);
      const activeHouseIds = new Set();
      for (const hs of houses) {
        activeHouseIds.add(hs.id);
        let mesh = houseMeshes.get(hs.id);
        if (mesh?.userData.houseKind !== hs.kind) {
          if (mesh) disposeHouse(mesh);
          const seedNum = Number(String(hs.id).replace(/\D/g, '')) || 1;
          mesh = makeHouseMesh(hs.kind, seedNum);
          root.add(mesh);
          houseMeshes.set(hs.id, mesh);
        }
        const hy = gY(hs.x, hs.z);
        mesh.position.set(hs.x, hy, hs.z);
        const yaw = mesh.rotation.y = hs.yaw || 0;
        const npc = mesh.userData.npc;
        const height = npc && surfaces ? surfaces.surfaceHeightAt(
          hs.x + npc.position.x * Math.cos(yaw) + npc.position.z * Math.sin(yaw),
          hs.z - npc.position.x * Math.sin(yaw) + npc.position.z * Math.cos(yaw),
        ) - hy : 0;
        if (npc) npc.position.y = height;
        if (mesh.userData.glbGirl) {
          mesh.userData.glbGirl.mixer?.update?.(dt);
        } else if (mesh.userData.residentActor) {
          mesh.userData.residentActor.update(dt, { clip: 'Idle' });
        } else if (mesh.userData.animeGirl) {
          const ag = mesh.userData.animeGirl;
          ag.position.y = Math.abs(Math.sin(clock * 2.4)) * 0.03;
          if (ag.userData.armR) ag.userData.armR.rotation.z = 2.45 + Math.sin(clock * 5.2) * 0.26;
          if (ag.userData.head) ag.userData.head.rotation.z = Math.sin(clock * 1.8) * 0.07;
          if (ag.userData.tail) ag.userData.tail.rotation.z = Math.sin(clock * 2.6) * 0.12;
        } else if (mesh.userData.npc) {
          mesh.userData.npc.position.y += Math.abs(Math.sin(clock * 2.5)) * 0.03;
        }
      }
      for (const [id, mesh] of houseMeshes.entries()) {
        if (!activeHouseIds.has(id)) {
          disposeHouse(mesh);
          houseMeshes.delete(id);
        }
      }
    },

    dispose() {
      root.removeFromParent();
      surfaces?.syncHouses(scene, []);
      for (const mesh of trapMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of vehicleMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of encMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of smokeMeshes.values()) mesh.geometry?.dispose?.();
      for (const mesh of lureMeshes.values()) mesh.geometry?.dispose?.();
      for (const mesh of structMeshes.values()) mesh.traverse((o) => { o.geometry?.dispose?.(); });
      for (const mesh of houseMeshes.values()) disposeHouse(mesh);
      trapMeshes.clear();
      vehicleMeshes.clear();
      encMeshes.clear();
      smokeMeshes.clear();
      lureMeshes.clear();
      structMeshes.clear();
      houseMeshes.clear();
      for (const mesh of visionPool) mesh.geometry?.dispose?.();
      visionMat.dispose();
      humanVisionMat.dispose();
      targetMat.dispose();
      for (const m of matCache.values()) m.dispose();
      matCache.clear();
    },
  };
}
