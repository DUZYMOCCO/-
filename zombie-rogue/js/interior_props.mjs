// 廃墟4棟（オフィス・コンビニ・アパート・倉庫）の屋内家具（interior_props.glb 7種）の
// レイアウトプランナー＆InstancedMesh ローダー。
// プランナーは Three.js 非依存・100% 決定論（廃墟の box 情報だけを見る）。
// 描画は最大 7 InstancedMesh（種ごとに 1 本）＋共有マテリアル 1 個＋applyHeightFog。

import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { applyHeightFog } from './render_profile.mjs?v=113';

export const INTERIOR_PROPS_GLB = '../assets/models/interior_props.glb?v=1';

export const INTERIOR_PROP_KINDS = Object.freeze([
  'FurnOfficeDesk',
  'FurnCabinet',
  'FurnFridgeCase',
  'FurnStoreShelf',
  'FurnBed',
  'FurnTvSet',
  'FurnPalletDrums',
]);

/** 底面フットプリント（メートル、yaw=0 のとき +x が w・+z が d）。GLB 契約と同じ寸法。 */
export const INTERIOR_PROP_FOOTPRINT = Object.freeze({
  FurnOfficeDesk: Object.freeze({ w: 1.55, d: 1.25 }),
  FurnCabinet: Object.freeze({ w: 1.20, d: 0.52 }),
  FurnFridgeCase: Object.freeze({ w: 2.20, d: 0.72 }),
  FurnStoreShelf: Object.freeze({ w: 2.00, d: 0.72 }),
  FurnBed: Object.freeze({ w: 2.05, d: 1.25 }),
  FurnTvSet: Object.freeze({ w: 1.10, d: 0.62 }),
  FurnPalletDrums: Object.freeze({ w: 1.70, d: 1.30 }),
});

/**
 * 配置判定に使う実寸フットプリント。契約寸法と、実際に書き出された GLB の
 * バウンディングボックスの大きい方を採る（GLB が契約より少し深い種があっても壁へめり込ませない）。
 */
export const INTERIOR_PROP_PLACEMENT_FOOTPRINT = Object.freeze({
  FurnOfficeDesk: Object.freeze({ w: 1.60, d: 1.30 }),
  FurnCabinet: Object.freeze({ w: 1.26, d: 0.80 }),
  FurnFridgeCase: Object.freeze({ w: 2.28, d: 0.80 }),
  FurnStoreShelf: Object.freeze({ w: 2.04, d: 0.94 }),
  FurnBed: Object.freeze({ w: 2.10, d: 1.30 }),
  FurnTvSet: Object.freeze({ w: 1.14, d: 0.66 }),
  FurnPalletDrums: Object.freeze({ w: 1.80, d: 1.36 }),
});

/** 各棟の有効な床高（0 = 地面、以降は階高）。 */
export const INTERIOR_FLOOR_HEIGHTS = Object.freeze({
  office: Object.freeze([0, 3.75]),
  store: Object.freeze([0]),
  apartment: Object.freeze([0, 3.6]),
  warehouse: Object.freeze([0, 2.7]),
});

/** 階段の水平領域（ローカル座標、実際の踏み板と同じ範囲）。0.4m マージンは利用側で足す。 */
export const INTERIOR_STAIR_RECTS = Object.freeze({
  office: Object.freeze([
    Object.freeze({ x0: -6.3, x1: -4.7, z0: -3.2, z1: 3.7 }),
    Object.freeze({ x0: 1.7, x1: 3.3, z0: -3.2, z1: 3.7 }),
  ]),
  store: Object.freeze([Object.freeze({ x0: 6.0, x1: 7.6, z0: -4.2, z1: 2.84 })]),
  apartment: Object.freeze([Object.freeze({ x0: 3.5, x1: 5.3, z0: -3.0, z1: 3.6 })]),
  warehouse: Object.freeze([Object.freeze({ x0: 5.6, x1: 7.2, z0: -1.66, z1: 3.4 })]),
});

const STAIR_MARGIN = 0.4;
const ENTRANCE_CLEAR = 2.4;
const LOOT_CLEAR = 1.0;
const MIN_PEER_DIST = 1.1;
const FOOT_GAP = 0.10;
const WALL_GAP = 0.08;
const EDGE_MARGIN = 0.02;
const BLOCK_BAND = Object.freeze({ lo: 0.30, hi: 1.15 });
const INTERIOR_SEED = 0x5eed1c0;

/** 棟ごと・階ごとの配置枠（合計 45〜70）。 */
const FLOOR_PLANS = Object.freeze({
  office: Object.freeze({
    0: Object.freeze([
      Object.freeze({ kind: 'FurnOfficeDesk', count: 6 }),
      Object.freeze({ kind: 'FurnCabinet', count: 3 }),
      Object.freeze({ kind: 'FurnPalletDrums', count: 2 }),
    ]),
    3.75: Object.freeze([
      Object.freeze({ kind: 'FurnOfficeDesk', count: 6 }),
      Object.freeze({ kind: 'FurnCabinet', count: 4 }),
      Object.freeze({ kind: 'FurnPalletDrums', count: 1 }),
    ]),
  }),
  store: Object.freeze({
    0: Object.freeze([
      Object.freeze({ kind: 'FurnFridgeCase', count: 3 }),
      Object.freeze({ kind: 'FurnStoreShelf', count: 5 }),
      Object.freeze({ kind: 'FurnPalletDrums', count: 3 }),
      Object.freeze({ kind: 'FurnCabinet', count: 2 }),
    ]),
  }),
  apartment: Object.freeze({
    0: Object.freeze([
      Object.freeze({ kind: 'FurnBed', count: 2 }),
      Object.freeze({ kind: 'FurnTvSet', count: 1 }),
      Object.freeze({ kind: 'FurnCabinet', count: 2 }),
      Object.freeze({ kind: 'FurnOfficeDesk', count: 1 }),
      Object.freeze({ kind: 'FurnPalletDrums', count: 1 }),
    ]),
    3.6: Object.freeze([
      Object.freeze({ kind: 'FurnBed', count: 2 }),
      Object.freeze({ kind: 'FurnTvSet', count: 3 }),
      Object.freeze({ kind: 'FurnCabinet', count: 3 }),
      Object.freeze({ kind: 'FurnOfficeDesk', count: 2 }),
      Object.freeze({ kind: 'FurnPalletDrums', count: 1 }),
    ]),
  }),
  warehouse: Object.freeze({
    0: Object.freeze([
      Object.freeze({ kind: 'FurnPalletDrums', count: 5 }),
      Object.freeze({ kind: 'FurnCabinet', count: 3 }),
      Object.freeze({ kind: 'FurnOfficeDesk', count: 2 }),
      Object.freeze({ kind: 'FurnFridgeCase', count: 1 }),
    ]),
    2.7: Object.freeze([
      Object.freeze({ kind: 'FurnPalletDrums', count: 4 }),
      Object.freeze({ kind: 'FurnCabinet', count: 1 }),
    ]),
  }),
});

/** 壁際に寄せる種（背面を壁へ付ける）。それ以外は床置き。 */
const WALL_KINDS = new Set(['FurnCabinet', 'FurnFridgeCase', 'FurnStoreShelf', 'FurnTvSet', 'FurnBed']);
const CORNER_KINDS = new Set(['FurnPalletDrums']);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashText(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** yaw で回したフットプリントの軸平行バウンディングボックス（中心基準の半幅）。 */
function halfExtents(kind, yaw) {
  const { w, d } = INTERIOR_PROP_PLACEMENT_FOOTPRINT[kind] ?? INTERIOR_PROP_FOOTPRINT[kind];
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  return { hx: (c * w + s * d) / 2, hz: (s * w + c * d) / 2 };
}

/** 配置要素のワールド座標 AABB。テストからも使う（プランナーの出力だけで計算できる）。 */
export function interiorPropRect(item) {
  const { hx, hz } = halfExtents(item.kind, item.yaw || 0);
  return { minX: item.x - hx, maxX: item.x + hx, minZ: item.z - hz, maxZ: item.z + hz, y: item.y };
}

function rectGap(a, b) {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dz = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ);
  return Math.hypot(dx, dz);
}

function overlapsRect(a, b, gap = 0) {
  return a.minX - gap < b.maxX && a.maxX + gap > b.minX && a.minZ - gap < b.maxZ && a.maxZ + gap > b.minZ;
}

/**
 * レイアウト計算は棟ローカル座標（interior を原点側へ寄せた空間）で行い、
 * 最後に 1 度だけ ruin.x / ruin.z を足して世界座標へ戻す。
 */
function localSpace(ruin) {
  const ox = ruin.x || 0, oz = ruin.z || 0;
  const it = ruin.interior;
  return {
    ox, oz,
    interior: { x0: it.x0 - ox, x1: it.x1 - ox, z0: it.z0 - oz, z1: it.z1 - oz },
    stairs: (INTERIOR_STAIR_RECTS[ruin.kind] ?? []).map((r) => ({
      minX: r.x0 - STAIR_MARGIN, maxX: r.x1 + STAIR_MARGIN,
      minZ: r.z0 - STAIR_MARGIN, maxZ: r.z1 + STAIR_MARGIN,
    })),
    entrance: ruin.entrance
      ? { x: ruin.entrance.x - ox, z: ruin.entrance.z - oz, r: ENTRANCE_CLEAR }
      : null,
    loot: (ruin.loot ?? []).map((p) => ({ x: p.x - ox, z: p.z - oz, y: p.y ?? 0, r: LOOT_CLEAR })),
    boxes: ruin.boxes.map((b) => ({
      minX: b.minX - ox, maxX: b.maxX - ox, minZ: b.minZ - oz, maxZ: b.maxZ - oz, minY: b.minY, maxY: b.maxY,
    })),
    // 踏み板（階段の 1 段）は幅が狭いので、家具を載せる床としては扱わない
    walk: ruin.boxes
      .filter((b) => b.walk && b.maxY >= -0.05 && b.maxY <= (ruin.height ?? 99)
        && Math.min(b.maxX - b.minX, b.maxZ - b.minZ) >= 0.9)
      .map((b) => ({
        minX: b.minX - ox, maxX: b.maxX - ox, minZ: b.minZ - oz, maxZ: b.maxZ - oz, top: b.maxY,
      })),
  };
}

/** その階で実際に歩ける床スラブ（天端が y とほぼ一致する walk ボックス）。床が無い空中は含まない。 */
function walkFloors(space, y) {
  return space.walk.filter((w) => Math.abs(w.top - y) <= 0.08);
}

/** 家具の高さ帯（floorY+0.3 .. floorY+1.15）に実体がある既存ボックス＝入れてはいけない場所。 */
function blockers(space, y) {
  const lo = y + BLOCK_BAND.lo, hi = y + BLOCK_BAND.hi;
  return space.boxes.filter((b) => b.maxY > lo && b.minY < hi && b.maxY - b.minY > 0.05);
}

function insideInterior(space, r, floors = []) {
  const it = space.interior;
  if (!(r.minX >= it.x0 + EDGE_MARGIN && r.maxX <= it.x1 - EDGE_MARGIN
    && r.minZ >= it.z0 + EDGE_MARGIN && r.maxZ <= it.z1 - EDGE_MARGIN)) return false;
  if (!floors.length) return true;
  // 中2階ロフトのように床が一部にしか無い階では、必ず実在するスラブの上に置く
  return floors.some((f) => r.minX >= f.minX - EDGE_MARGIN && r.maxX <= f.maxX + EDGE_MARGIN
    && r.minZ >= f.minZ - EDGE_MARGIN && r.maxZ <= f.maxZ + EDGE_MARGIN);
}

function makeValidator(space, y) {
  const stairs = space.stairs;
  const entrance = space.entrance;
  const loots = space.loot.filter((p) => Math.abs(p.y - y) < 0.05);
  const blocks = blockers(space, y);
  const floors = walkFloors(space, y);
  // 引数はすべてローカル座標（棟ローカル）。世界座標への変換は planInteriorProps 側で 1 度だけ行う。
  return (cand, peers) => {
    const r = interiorPropRect(cand);
    if (!insideInterior(space, r, floors)) return false;
    for (const s of stairs) if (overlapsRect(r, s)) return false;
    for (const b of blocks) if (overlapsRect(r, b)) return false;
    if (entrance) {
      const p = { minX: entrance.x, maxX: entrance.x, minZ: entrance.z, maxZ: entrance.z };
      if (rectGap(r, p) < entrance.r) return false;
    }
    for (const l of loots) {
      const p = { minX: l.x, maxX: l.x, minZ: l.z, maxZ: l.z };
      if (rectGap(r, p) < l.r) return false;
    }
    for (const other of peers) {
      if (Math.hypot(other.x - cand.x, other.z - cand.z) < MIN_PEER_DIST) return false;
      if (overlapsRect(r, interiorPropRect(other), FOOT_GAP)) return false;
    }
    return true;
  };
}

/** 壁に向き合わせた候補（背面を壁へ付ける）。score が小さいほど優先。 */
function wallCandidates(space, kind, rng) {
  const { d } = INTERIOR_PROP_PLACEMENT_FOOTPRINT[kind] ?? INTERIOR_PROP_FOOTPRINT[kind];
  const it = space.interior;
  const off = d / 2 + WALL_GAP;
  const walls = [
    { axis: 'x', fixed: it.z0 + off, yaw: 0, lo: it.x0, hi: it.x1 },
    { axis: 'x', fixed: it.z1 - off, yaw: Math.PI, lo: it.x0, hi: it.x1 },
    { axis: 'z', fixed: it.x0 + off, yaw: Math.PI / 2, lo: it.z0, hi: it.z1 },
    { axis: 'z', fixed: it.x1 - off, yaw: -Math.PI / 2, lo: it.z0, hi: it.z1 },
  ];
  const out = [];
  for (const wall of walls) {
    for (let t = wall.lo + 0.45; t <= wall.hi - 0.45; t += 0.55) {
      const pos = t + (rng() - 0.5) * 0.5;
      if (pos < wall.lo + 0.02 || pos > wall.hi - 0.02) continue;
      const yaw = wall.yaw + (rng() - 0.5) * 0.10;
      const local = wall.axis === 'x' ? { x: pos, z: wall.fixed } : { x: wall.fixed, z: pos };
      // 角に寄りすぎない位置を少し優先
      const edge = Math.min(pos - wall.lo, wall.hi - pos);
      out.push({ ...local, yaw, score: rng() * 0.8 + Math.min(edge, 3.0) * 0.25 });
    }
  }
  return out;
}

/** 部屋の隅・壁沿いの塊（パレット＋ドラム缶）。 */
function cornerCandidates(space, kind, rng) {
  const { w, d } = INTERIOR_PROP_PLACEMENT_FOOTPRINT[kind] ?? INTERIOR_PROP_FOOTPRINT[kind];
  const it = space.interior;
  const ox = w / 2 + 0.12, oz = d / 2 + 0.12;
  const out = [];
  for (const [x, z] of [
    [it.x0 + ox, it.z0 + oz], [it.x1 - ox, it.z0 + oz],
    [it.x0 + ox, it.z1 - oz], [it.x1 - ox, it.z1 - oz],
  ]) out.push({ x, z, yaw: Math.floor(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.12, score: rng() * 0.6 });
  return out;
}

/** 床置き（事務机・ダイニング机・売場の陳列棚）。少しずつ向きをずらして散らす。 */
function floorCandidates(space, kind, rng) {
  const it = space.interior;
  const out = [];
  for (let x = it.x0 + 0.8; x <= it.x1 - 0.8; x += 0.7) {
    for (let z = it.z0 + 0.8; z <= it.z1 - 0.8; z += 0.7) {
      const wall = nearestWallYaw(it, x, z);
      const yaw = wall + (rng() - 0.5) * 0.26;
      out.push({ x: x + (rng() - 0.5) * 0.16, z: z + (rng() - 0.5) * 0.16, yaw, score: 0.9 + rng() });
    }
  }
  return out;
}

/** 最寄りの壁の「内向き」yaw（家具の正面が部屋側を向く）。 */
function nearestWallYaw(it, x, z) {
  const walls = [
    { v: z - it.z0, yaw: 0 },
    { v: it.z1 - z, yaw: Math.PI },
    { v: x - it.x0, yaw: Math.PI / 2 },
    { v: it.x1 - x, yaw: -Math.PI / 2 },
  ];
  walls.sort((a, b) => a.v - b.v);
  return walls[0].yaw;
}

/** 候補の合成。壁際 → 床置きの順に試し、置ける場所が無いときに詰まらないようにする。 */
function candidatesFor(space, kind, rng) {
  const wall = WALL_KINDS.has(kind) ? wallCandidates(space, kind, rng) : [];
  const corner = CORNER_KINDS.has(kind) ? cornerCandidates(space, kind, rng) : [];
  const floor = floorCandidates(space, kind, rng);
  return [...corner, ...wall, ...floor];
}

/**
 * 廃墟4棟の屋内家具レイアウトを決定論的に生成する（Three.js 非依存）。
 * @param {Array} ruins buildAllRuins() の返り値
 * @param {{seed?:number}} [opt]
 * @returns {Array<{kind:string,ruinId:string,floor:number,x:number,y:number,z:number,yaw:number,scale:number}>}
 */
export function planInteriorProps(ruins = [], opt = {}) {
  const list = Array.isArray(ruins) ? ruins : [];
  const out = [];
  for (const ruin of list) {
    const plan = FLOOR_PLANS[ruin?.kind];
    if (!plan || !ruin.interior || !Array.isArray(ruin.boxes)) continue;
    const space = localSpace(ruin);
    const seed = (opt.seed ?? INTERIOR_SEED) ^ hashText(`${ruin.id}:${ruin.kind}`);
    const rng = mulberry32(seed);
    for (const floorKey of Object.keys(plan)) {
      const y = Number(floorKey);
      const validate = makeValidator(space, y);
      const placed = [];
      for (const stage of plan[floorKey]) {
        let need = stage.count;
        if (need <= 0) continue;
        const pool = candidatesFor(space, stage.kind, rng)
          .map((c) => ({ ...c, key: c.score + rng() * 0.02 }))
          .sort((a, b) => a.key - b.key);
        for (const c of pool) {
          if (need <= 0) break;
          const local = { kind: stage.kind, x: c.x, y, z: c.z, yaw: c.yaw, scale: 1 };
          if (!validate(local, placed)) continue;
          placed.push(local);
          out.push({
            kind: stage.kind, ruinId: ruin.id, floor: y,
            x: space.ox + c.x, y, z: space.oz + c.z, yaw: c.yaw, scale: 1,
          });
          need--;
        }
      }
    }
  }
  return out;
}

/**
 * interior_props.glb を読み込み、7種を InstancedMesh でシーンへ配置する（最大 +7 ドロー）。
 * ロード失敗時も例外は投げない。
 */
export function attachInteriorProps(scene, THREE, ruins, opt = {}) {
  const root = new THREE.Group();
  root.name = 'Ruin interior props';
  scene.add(root);

  const items = planInteriorProps(ruins, opt);
  const byKind = new Map();
  for (const it of items) {
    if (!byKind.has(it.kind)) byKind.set(it.kind, []);
    byKind.get(it.kind).push(it);
  }

  let disposed = false;
  const cleanups = [];

  const url = new URL(INTERIOR_PROPS_GLB, import.meta.url).href;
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
        // 屋内は空の環境光が強く出るので、反射を落として白飛びを抑える
        if ('envMapIntensity' in mat) mat.envMapIntensity = 0.25;
        mat.needsUpdate = true;
      }
      const inst = new THREE.InstancedMesh(node.geometry, mat, list.length);
      inst.name = `InteriorProp:${kind}`;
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
