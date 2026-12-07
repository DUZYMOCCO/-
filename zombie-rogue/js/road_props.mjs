// 境界街・高品質ローポリ廃車4種＋路上プロップ3種（road_props.glb）のレイアウト＆InstancedMeshローダー。
// 描画は最大 7 InstancedMesh（＋接地影 1 InstancedMesh）。共有マテリアル 1 個＋applyHeightFog。

import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { applyHeightFog } from './render_profile.mjs?v=113';
import { frontierRiver, waterwayExclusion } from './sky_water.mjs?v=95';
import { generateOvergrownCity } from './env_overgrown.mjs?v=67';
import { makeRng, buildReservedRects, isInReservedRect } from './scenery_flora.mjs?v=31';
import { FRONTIER, highwayDistance } from './frontier_map.mjs?v=113';

const ROAD_PROP_LIMIT = 76;
const DRIVE_CLEARANCE = 3.2;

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

// プロップの当たり判定寸法（w=横幅, d=奥行, h=高さ）。描画の影寸法より一回り小さくし、
// 見た目より大きな透明な壁にならないようにする。h が 0.5 未満の箱は LW ナビの
// 視線判定からは外れるため、ガードレールは「移動は止まるが視線は抜ける」形にする。
const COLLIDER_SIZE = Object.freeze({
  CarSedan:      Object.freeze({ w: 1.80, d: 4.20, h: 1.45 }),
  CarKeiTruck:   Object.freeze({ w: 1.55, d: 3.30, h: 1.95 }),
  CarVan:        Object.freeze({ w: 1.80, d: 4.30, h: 1.95 }),
  CarPolice:     Object.freeze({ w: 1.80, d: 4.30, h: 1.45 }),
  PropVending:   Object.freeze({ w: 1.25, d: 0.85, h: 1.90 }),
  PropGuardrail: Object.freeze({ w: 3.60, d: 0.45, h: 0.45 }),
  PropPoleSign:  Object.freeze({ w: 0.35, d: 0.35, h: 3.00 }),
});

/**
 * 配置済みプロップを map.boxes 向けの軸平行コライダーへ変換する。
 * 既に frontier_map 側でコライダーを持つ手置き品（heroWrecks / heroSigns）は除く。
 * これまでプロップは描画のみで、移動・射撃・視線・経路がすべて素通りしていた。
 */
export function roadPropColliders(items, terrain = null) {
  const out = [];
  for (const it of items ?? []) {
    if (!it || it.hero) continue;
    const size = COLLIDER_SIZE[it.kind];
    if (!size) continue;
    const yaw = Number.isFinite(it.yaw) ? it.yaw : 0;
    const cos = Math.abs(Math.cos(yaw)), sin = Math.abs(Math.sin(yaw));
    const hx = (cos * size.w + sin * size.d) / 2;
    const hz = (sin * size.w + cos * size.d) / 2;
    const y = terrain ? terrain.heightAt(it.x, it.z) : (Number.isFinite(it.y) ? it.y : 0);
    out.push({
      mat: 'none',
      minX: it.x - hx, maxX: it.x + hx,
      minY: y, maxY: y + size.h,
      minZ: it.z - hz, maxZ: it.z + hz,
      collide: true, prop: true,
    });
  }
  return out;
}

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

// 地図が広がっても個数は増やさず、幹線全体の距離に沿って候補を散らす。
function* shoulderSamples(points, slots, minStep, phase, offset) {
  const spans = points.slice(1).map(([x, z], i) => {
    const [ax, az] = points[i], dx = x - ax, dz = z - az;
    const length = Math.hypot(dx, dz);
    return { ax, az, length, ux: dx / length, uz: dz / length };
  }).filter((s) => s.length > 0);
  const total = spans.reduce((sum, s) => sum + s.length, 0);
  const count = Math.min(slots, Math.ceil(total / minStep));
  for (let i = 0; i < count; i++) {
    let distance = total * (i + phase) / count;
    for (const { ax, az, length, ux, uz } of spans) {
      if (distance < length) {
        const side = i % 2 ? 1 : -1;
        yield [side, ax + ux * distance - uz * side * offset, az + uz * distance + ux * side * offset, Math.atan2(ux, uz)];
        break;
      }
      distance -= length;
    }
  }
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
  const houses = opt.houses ?? map?.houses ?? map?.villageHouses ?? null;
  const reserved = buildReservedRects({ ruins, houses, includeDefaultRuins: wide, margin: 1.2 });
  const highways = map.highways ?? [];
  const isWaterway = waterwayExclusion(map.pond,map.lakes,frontierRiver(map));

  const out = [];
  const put = (kind, x, z, yaw, hero = false) => {
    const shadow = SHADOW_SIZE[kind];
    // 影の寸法に小さな余白を足し、モデルの外接円で走行帯を空ける。
    if (out.length >= ROAD_PROP_LIMIT) return;
    const footprint = Math.hypot(shadow.w, shadow.d) / 2 + 0.05;
    if (highwayDistance(highways, x, z) < DRIVE_CLEARANCE + footprint) return;
    const item = { kind, x, y: 0, z, yaw, scale: 1, shadow };
    if (hero) item.hero = true; // frontier_map 側に既にコライダーがある手置き品
    out.push(item);
  };
  const canPlace = (x, z, clearance, minPeerDist) => {
    if (Math.abs(x) > half - 4 || Math.abs(z) > half - 4) return false;
    if (Math.hypot(x - start.x, z - start.z) < 8.5) return false;
    if (isInReservedRect(x, z, reserved)) return false;
    if (nearAnyEntrance(x, z, ruins, 5.5)) return false;
    if (overlapsAnyBox(x, z, clearance, boxes) || isWaterway(x,z,clearance)) return false;
    if (nearAnyPlaced(x, z, minPeerDist, out)) return false;
    return true;
  };

  // 地図ごとの座標を使用し、拡張時も透明コライダーとモデルを一致させる。
  if (wide) {
    for (const w of map.heroWrecks ?? FRONTIER.heroWrecks) {
      put(w.kind, w.x, w.z, w.along === 'x' ? Math.PI * 0.5 : 0, true);
    }
    for (const s of map.heroSigns ?? FRONTIER.heroSigns) put('PropPoleSign', s.x, s.z, s.yaw, true);
  }

  // 既存の箱セダンは X 軸が車長方向だったため +PI/2 回転して glTF の +Z へ合わせる。
  const existingCars = generateOvergrownCity(map).parts.filter((p) => p.layer === 'cars' && p.w === 1.9);
  for (const [i, c] of existingCars.entries()) {
    if (!canPlace(c.x, c.z, 2.3, 6)) continue;
    put(CAR_KINDS[i % CAR_KINDS.length], c.x, c.z, (c.ry || 0) + Math.PI * 0.5);
  }

  // 自販機の枠を路肩の反復配置より先に確保する。
  const vendingCandidates = wide
    ? [[-1.2, 18.8, Math.PI], [-13.2, 32.5, 0], [14.5, 20.2, Math.PI],
        [-13.4, -20, Math.PI * 0.5], [34, 38, Math.PI], [-28, 31, 0]]
    : [[-1, 10.5, Math.PI], [-11.5, -8, Math.PI * 0.5]];
  for (const [x, z, yaw] of vendingCandidates) {
    if (canPlace(x, z, 0.9, 4)) put('PropVending', x, z, yaw);
  }

  const roads = highways.length ? highways.filter((h) => !h.closed)
    : [{ width: 8, points: [[-6, -half + 8], [-6, half - 8]] }];
  let carCursor = existingCars.length;
  for (const road of roads) {
    const shoulder = road.width / 2 + 1.7;
    for (const [side, x, z, yaw] of shoulderSamples(road.points, 9, 28, 0.25, shoulder)) {
      if (!canPlace(x, z, 2.3, 9)) continue;
      const kind = CAR_KINDS[carCursor++ % CAR_KINDS.length];
      put(kind, x, z, yaw + (side < 0 ? Math.PI : 0) + (rng() - 0.5) * 0.36);
    }
    for (const [, x, z, yaw] of shoulderSamples(road.points, 9, 22, 0.65, shoulder)) {
      if (canPlace(x, z, 1.3, 4.8)) put('PropGuardrail', x, z, yaw + Math.PI * 0.5 + (rng() - 0.5) * 0.08);
    }
    for (const [side, x, z, yaw] of shoulderSamples(road.points, 6, 30, 0.5, shoulder + 0.9)) {
      if (canPlace(x, z, 1, 6)) put('PropPoleSign', x, z, yaw + side * Math.PI * 0.5 + (rng() - 0.5) * 0.14);
    }
  }

  return out;
}

function buildPropShadowMesh(THREE, items, terrain = null) {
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
  const dummy = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(), qYaw = new THREE.Quaternion(), qTilt = new THREE.Quaternion();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const ty = terrain ? terrain.heightAt(it.x, it.z) : it.y;
    const tn = terrain ? terrain.normalAt(it.x, it.z) : null;
    dummy.position.set(it.x, ty + 0.032, it.z);
    qYaw.setFromAxisAngle(up, it.yaw);
    if (tn) {
      nv.set(tn.x, tn.y, tn.z).normalize();
      qTilt.setFromUnitVectors(up, nv);
      dummy.quaternion.copy(qTilt).multiply(qYaw);
    } else {
      dummy.quaternion.copy(qYaw);
    }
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
  const terrain = map?.terrain ?? null;
  const shadowPack = buildPropShadowMesh(THREE, items, terrain);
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
      const up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(), qYaw = new THREE.Quaternion(), qTilt = new THREE.Quaternion();
      const tiltable = kind.startsWith('Car') || kind === 'PropGuardrail';
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        const ty = terrain ? terrain.heightAt(it.x, it.z) : it.y;
        const tn = tiltable && terrain ? terrain.normalAt(it.x, it.z) : null;
        dummy.position.set(it.x, ty, it.z);
        qYaw.setFromAxisAngle(up, it.yaw);
        if (tn) {
          nv.set(tn.x, tn.y, tn.z).normalize();
          qTilt.setFromUnitVectors(up, nv);
          dummy.quaternion.copy(qTilt).multiply(qYaw);
        } else {
          dummy.quaternion.copy(qYaw);
        }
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
