// 境界街・高品質ローポリ廃車4種＋路上プロップ3種（road_props.glb）のレイアウト＆InstancedMeshローダー。
// 描画は最大 7 InstancedMesh（＋接地影 1 InstancedMesh）。共有マテリアル 1 個＋applyHeightFog。

import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { applyHeightFog } from './render_profile.mjs?v=38';
import { generateOvergrownCity } from './env_overgrown.mjs?v=26';
import { makeRng, buildReservedRects, isInReservedRect } from './scenery_flora.mjs?v=31';
import { FRONTIER } from './frontier_map.mjs?v=48';

export const ROAD_PROPS_GLB = '../assets/models/road_props.glb?v=1';

export const ROAD_PROP_KINDS = Object.freeze([
  'CarSedan',
  'CarKeiTruck',
  'CarVan',
  'CarPolice',
  'PropVending',
  'PropGuardrail',
  'PropPoleSign',
]);

export const CAR_KINDS = Object.freeze(['CarSedan', 'CarKeiTruck', 'CarVan', 'CarPolice']);

const SHADOW_SIZE = Object.freeze({
  CarSedan:      Object.freeze({ w: 1.95, d: 4.35 }),
  CarKeiTruck:   Object.freeze({ w: 1.68, d: 3.55 }),
  CarVan:        Object.freeze({ w: 1.95, d: 4.45 }),
  CarPolice:     Object.freeze({ w: 1.98, d: 4.45 }),
  PropVending:   Object.freeze({ w: 1.35, d: 0.98 }),
  PropGuardrail: Object.freeze({ w: 3.65, d: 0.65 }),
  PropPoleSign:  Object.freeze({ w: 1.45, d: 0.95 }),
});

function overlapsAnyBox(x, z, r, boxes) {
  for (const b of boxes) {
    if (b.collide === false || (b.maxY ?? 0) <= 0.3) continue;
    if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) return true;
  }
  return false;
}

function nearAnyPlaced(x, z, minDist, list) {
  const m2 = minDist * minDist;
  for (const p of list) {
    const dx = p.x - x, dz = p.z - z;
    if (dx * dx + dz * dz < m2) return true;
  }
  return false;
}

function nearAnyEntrance(x, z, ruins, radius = 5.5) {
  const r2 = radius * radius;
  for (const r of ruins || []) {
    const e = r?.entrance;
    if (!e) continue;
    const dx = e.x - x, dz = e.z - z;
    if (dx * dx + dz * dz < r2) return true;
  }
  return false;
}

/**
 * マップ上の廃車4種＋路上プロップ3種の配置リストを決定論的に生成する（Three.js 非依存）。
 * @param {object} map
 * @param {{ruins?:Array, houses?:Array, seed?:number}} [opt]
 */
export function planRoadProps(map = {}, opt = {}) {
  const half = Math.max(12, Number.isFinite(map?.half) ? map.half : 44);
  const wide = half >= 90;
  const rng = makeRng(opt.seed ?? 0x51a7c4e1);
  const start = map?.playerStart || { x: 0, z: 0 };
  const boxes = Array.isArray(map?.boxes) ? map.boxes : [];
  const ruins = opt.ruins ?? map?.ruins ?? null;
  const houses = opt.houses ?? map?.houses ?? null;
  const reserved = buildReservedRects({ ruins, houses, includeDefaultRuins: wide, margin: 1.2 });

  const out = [];
  const canPlace = (x, z, clearance, minPeerDist) => {
    if (Math.abs(x) > half - 4 || Math.abs(z) > half - 4) return false;
    if (Math.hypot(x - start.x, z - start.z) < 8.5) return false;
    if (isInReservedRect(x, z, reserved)) return false;
    if (nearAnyEntrance(x, z, ruins, 5.5)) return false;
    if (overlapsAnyBox(x, z, clearance, boxes)) return false;
    if (nearAnyPlaced(x, z, minPeerDist, out)) return false;
    return true;
  };

  // 0) frontier のヒーロー廃車4種＆ヒーロー標識3本（frontier_map の透明コライダーと座標一致）
  if (wide) {
    for (const w of FRONTIER.heroWrecks) {
      out.push({
        kind: w.kind,
        x: w.x,
        y: 0,
        z: w.z,
        yaw: w.along === 'x' ? Math.PI * 0.5 : 0,
        scale: 1,
        shadow: SHADOW_SIZE[w.kind],
      });
    }
    for (const s of FRONTIER.heroSigns) {
      out.push({
        kind: 'PropPoleSign',
        x: s.x,
        y: 0,
        z: s.z,
        yaw: s.yaw,
        scale: 1,
        shadow: SHADOW_SIZE.PropPoleSign,
      });
    }
  }

  // 1) 既存の env_overgrown 廃車位置を引き継ぎ、4車種へ振り分ける
  const existingCars = generateOvergrownCity(map).parts.filter((p) => p.layer === 'cars' && p.w === 1.9);
  for (let i = 0; i < existingCars.length; i++) {
    const c = existingCars[i];
    if (isInReservedRect(c.x, c.z, reserved)) continue;
    if (Math.hypot(c.x - start.x, c.z - start.z) < 6.5) continue;
    const kind = CAR_KINDS[i % CAR_KINDS.length];
    // 旧箱セダンは X 軸が車長方向だったため +PI/2 回転して glTF の +Z 前方へ合わせる
    out.push({
      kind,
      x: c.x,
      y: 0,
      z: c.z,
      yaw: (c.ry || 0) + Math.PI * 0.5,
      scale: 1,
      shadow: SHADOW_SIZE[kind],
    });
  }

  // 2) 広大フィールド（frontier）の国道沿いに廃車・ガードレール・電柱標識・自販機を追加
  const roads = wide ? FRONTIER.roads : [{ axis: 'z', at: -6, width: 8 }];
  let carCursor = existingCars.length;

  for (const road of roads) {
    const alongZ = road.axis === 'z';
    const shoulder = road.width * 0.5 + 1.15;
    const span = half - 14;

    // 路肩の追加廃車（斜めに乗り上げた雰囲気）
    for (let pos = -span + 8; pos <= span - 8; pos += wide ? 34 : 28) {
      if (Math.abs(pos - (alongZ ? 26 : -7)) < 12) continue; // 交差点は空ける
      const side = (Math.floor(pos * 0.13) & 1) ? 1 : -1;
      const laneOff = road.at + side * (road.width * 0.34);
      const x = alongZ ? laneOff : pos + (rng() - 0.5) * 4;
      const z = alongZ ? pos + (rng() - 0.5) * 4 : laneOff;
      if (!canPlace(x, z, 2.3, 9.0)) continue;
      const kind = CAR_KINDS[(carCursor++) % CAR_KINDS.length];
      const baseYaw = alongZ ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      out.push({
        kind,
        x,
        y: 0,
        z,
        yaw: baseYaw + (rng() - 0.5) * 0.36,
        scale: 1,
        shadow: SHADOW_SIZE[kind],
      });
    }

    // ガードレール（路肩沿い）
    for (let pos = -span + 6; pos <= span - 6; pos += wide ? 24 : 22) {
      if (Math.abs(pos - (alongZ ? 26 : -7)) < 11) continue;
      const side = ((Math.round(pos) >> 2) & 1) ? 1 : -1;
      const x = alongZ ? road.at + side * shoulder : pos;
      const z = alongZ ? pos : road.at + side * shoulder;
      if (!canPlace(x, z, 1.3, 4.8)) continue;
      const yaw = (alongZ ? Math.PI * 0.5 : 0) + (rng() - 0.5) * 0.08;
      out.push({
        kind: 'PropGuardrail',
        x,
        y: 0,
        z,
        yaw,
        scale: 1,
        shadow: SHADOW_SIZE.PropGuardrail,
      });
    }

    // 電柱＆「止まれ」標識（路肩の外側）
    for (let pos = -span + 14; pos <= span - 14; pos += wide ? 38 : 30) {
      if (Math.abs(pos - (alongZ ? 26 : -7)) < 8) continue;
      const side = ((Math.round(pos) >> 3) & 1) ? -1 : 1;
      const x = alongZ ? road.at + side * (shoulder + 0.9) : pos;
      const z = alongZ ? pos : road.at + side * (shoulder + 0.9);
      if (!canPlace(x, z, 1.0, 6.0)) continue;
      const yaw = (alongZ ? (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5) : (side > 0 ? Math.PI : 0)) + (rng() - 0.5) * 0.14;
      out.push({
        kind: 'PropPoleSign',
        x,
        y: 0,
        z,
        yaw,
        scale: 1,
        shadow: SHADOW_SIZE.PropPoleSign,
      });
    }
  }

  // 3) 自動販売機（交差点脇・路肩のアクセント）
  const vendingCandidates = wide
    ? [
        { x: -1.2, z: 18.8, yaw: Math.PI },
        { x: -13.2, z: 32.5, yaw: 0 },
        { x: 14.5, z: 20.2, yaw: Math.PI },
        { x: -13.4, z: -20.0, yaw: Math.PI * 0.5 },
        { x: 34.0, z: 31.8, yaw: Math.PI },
        { x: -28.0, z: 20.4, yaw: 0 },
      ]
    : [
        { x: -1.0, z: 10.5, yaw: Math.PI },
        { x: -11.5, z: -8.0, yaw: Math.PI * 0.5 },
      ];
  for (const v of vendingCandidates) {
    if (!canPlace(v.x, v.z, 0.9, 4.0)) continue;
    out.push({
      kind: 'PropVending',
      x: v.x,
      y: 0,
      z: v.z,
      yaw: v.yaw,
      scale: 1,
      shadow: SHADOW_SIZE.PropVending,
    });
  }

  return out;
}

function buildPropShadowMesh(THREE, items) {
  if (!items.length) return null;
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size * 2 - 1;
      const v = (y + 0.5) / size * 2 - 1;
      const edge = Math.max(Math.abs(u), Math.abs(v));
      const a = Math.max(0, 1 - edge * edge) ** 1.6;
      data[(y * size + x) * 4 + 3] = Math.round(168 * a);
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map, color: 0x262426, transparent: true, opacity: 0.62, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.name = 'Road props contact shadows';
  const dummy = new THREE.Object3D();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y + 0.028, it.z);
    dummy.rotation.set(0, it.yaw, 0);
    dummy.scale.set(it.shadow.w * it.scale, 1, it.shadow.d * it.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return { mesh, dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); map.dispose(); } };
}

/**
 * road_props.glb を読み込み、7種すべてを InstancedMesh でシーンに配置する。
 */
export function attachRoadProps(scene, THREE, map, opt = {}) {
  const root = new THREE.Group();
  root.name = 'Boundary City road props';
  scene.add(root);
  const items = planRoadProps(map, opt);
  const byKind = new Map();
  for (const it of items) {
    if (!byKind.has(it.kind)) byKind.set(it.kind, []);
    byKind.get(it.kind).push(it);
  }

  let disposed = false;
  const cleanups = [];
  const shadowPack = buildPropShadowMesh(THREE, items);
  if (shadowPack) {
    root.add(shadowPack.mesh);
    cleanups.push(() => shadowPack.dispose());
  }

  const url = new URL(ROAD_PROPS_GLB, import.meta.url).href;
  const loader = new GLTFLoader();
  const ready = loader.loadAsync(url).then((gltf) => {
    if (disposed) return false;
    const dummy = new THREE.Object3D();
    const sharedMats = new Set();

    for (const [kind, list] of byKind.entries()) {
      const node = gltf.scene.getObjectByName(kind);
      if (!node || !node.isMesh || !node.geometry) continue;
      const mat = Array.isArray(node.material) ? node.material[0] : node.material;
      if (mat && !sharedMats.has(mat)) {
        sharedMats.add(mat);
        applyHeightFog(mat);
      }
      const inst = new THREE.InstancedMesh(node.geometry, mat, list.length);
      inst.name = `RoadProp:${kind}`;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(0, it.yaw, 0);
        dummy.scale.setScalar(it.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      root.add(inst);
      cleanups.push(() => {
        inst.removeFromParent();
        inst.dispose();
        node.geometry.dispose();
      });
    }
    cleanups.push(() => {
      for (const m of sharedMats) {
        m.map?.dispose();
        m.dispose();
      }
    });
    return true;
  }).catch(() => false);

  return {
    root,
    items,
    ready,
    dispose() {
      disposed = true;
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      root.removeFromParent();
    },
  };
}
