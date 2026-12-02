import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAllRuins } from '../js/ruin_buildings.mjs';
import {
  planInteriorProps,
  interiorPropRect,
  INTERIOR_PROP_KINDS,
  INTERIOR_PROP_FOOTPRINT,
  INTERIOR_PROP_PLACEMENT_FOOTPRINT,
  INTERIOR_FLOOR_HEIGHTS,
  INTERIOR_STAIR_RECTS,
} from '../js/interior_props.mjs';

const ENTRANCE_CLEAR = 2.4;
const STAIR_MARGIN = 0.4;
const LOOT_CLEAR = 1.0;
const MIN_PEER_DIST = 1.1;
const EPS = 1e-6;

const ruins = buildAllRuins();
const byId = new Map(ruins.map((r) => [r.id, r]));
const items = planInteriorProps(ruins);

/** 家具の接地 AABB（yaw を反映）と点／矩形の水平距離。 */
const rect = (it) => interiorPropRect(it);

function pointGap(r, x, z) {
  return Math.hypot(Math.max(0, r.minX - x, x - r.maxX), Math.max(0, r.minZ - z, z - r.maxZ));
}

function rectOverlaps(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

test('the interior furniture plan is deterministic, uses all 7 kinds, and lands in 45..75 pieces', () => {
  const again = planInteriorProps(buildAllRuins());
  assert.deepEqual(items, again, 'layout must be deterministic');

  const counts = Object.fromEntries(INTERIOR_PROP_KINDS.map((k) => [k, 0]));
  for (const it of items) {
    assert.ok(INTERIOR_PROP_KINDS.includes(it.kind), `unknown kind ${it.kind}`);
    counts[it.kind] += 1;
    assert.equal(it.scale, 1);
    assert.ok(Number.isFinite(it.x) && Number.isFinite(it.z) && Number.isFinite(it.yaw), 'finite transform');
  }
  for (const kind of INTERIOR_PROP_KINDS) assert.ok(counts[kind] >= 1, `expected at least one ${kind}`);
  assert.ok(items.length >= 45 && items.length <= 75, `total ${items.length} outside 45..75`);

  // 棟ごとの目安（指示書の内訳）
  const per = (kind) => items.filter((it) => byId.get(it.ruinId).kind === kind);
  const office = per('office');
  const store = per('store');
  const apartment = per('apartment');
  const warehouse = per('warehouse');
  const ofKind = (list, k) => list.filter((it) => it.kind === k).length;

  assert.ok(ofKind(office, 'FurnOfficeDesk') >= 10 && ofKind(office, 'FurnOfficeDesk') <= 14, 'office desks');
  assert.ok(ofKind(office, 'FurnCabinet') >= 6 && ofKind(office, 'FurnCabinet') <= 8, 'office cabinets');
  assert.ok(ofKind(office, 'FurnPalletDrums') >= 2 && ofKind(office, 'FurnPalletDrums') <= 3, 'office pallets');

  assert.ok(ofKind(store, 'FurnFridgeCase') >= 2 && ofKind(store, 'FurnFridgeCase') <= 3, 'store fridge cases');
  assert.ok(ofKind(store, 'FurnStoreShelf') >= 4 && ofKind(store, 'FurnStoreShelf') <= 6, 'store shelves');
  assert.ok(ofKind(store, 'FurnPalletDrums') >= 2 && ofKind(store, 'FurnPalletDrums') <= 3, 'store pallets');
  assert.ok(ofKind(store, 'FurnCabinet') >= 1 && ofKind(store, 'FurnCabinet') <= 2, 'store cabinets');

  assert.equal(ofKind(apartment, 'FurnBed'), 4, 'apartment beds');
  assert.ok(ofKind(apartment, 'FurnTvSet') >= 3 && ofKind(apartment, 'FurnTvSet') <= 4, 'apartment TVs');
  assert.ok(ofKind(apartment, 'FurnCabinet') >= 4 && ofKind(apartment, 'FurnCabinet') <= 5, 'apartment cabinets');
  assert.ok(ofKind(apartment, 'FurnOfficeDesk') >= 2 && ofKind(apartment, 'FurnOfficeDesk') <= 3, 'apartment desks');
  assert.ok(ofKind(apartment, 'FurnPalletDrums') >= 1 && ofKind(apartment, 'FurnPalletDrums') <= 2, 'apartment pallets');

  assert.ok(ofKind(warehouse, 'FurnPalletDrums') >= 8 && ofKind(warehouse, 'FurnPalletDrums') <= 10, 'warehouse pallets');
  assert.equal(ofKind(warehouse, 'FurnCabinet'), 4, 'warehouse cabinets');
  assert.equal(ofKind(warehouse, 'FurnOfficeDesk'), 2, 'warehouse desks');
  assert.equal(ofKind(warehouse, 'FurnFridgeCase'), 1, 'warehouse cooler');

  // ロフトと2階にも置かれている（全高が 1 フロアで終わっていない）
  for (const kind of ['office', 'apartment', 'warehouse']) {
    const upper = per(kind).filter((it) => it.y > 0.5);
    assert.ok(upper.length >= 4, `${kind} upper floor props ${upper.length}`);
  }
});

test('every interior prop stays inside its ruin and on a real floor height', () => {
  for (const it of items) {
    const ruin = byId.get(it.ruinId);
    assert.ok(ruin, `unknown ruin ${it.ruinId}`);
    const r = rect(it);
    const b = ruin.interior;
    assert.ok(
      r.minX >= b.x0 - EPS && r.maxX <= b.x1 + EPS && r.minZ >= b.z0 - EPS && r.maxZ <= b.z1 + EPS,
      `${it.kind} at (${it.x.toFixed(1)}, ${it.z.toFixed(1)}) pokes outside ${ruin.kind} interior`
    );
    assert.ok(
      INTERIOR_FLOOR_HEIGHTS[ruin.kind].includes(it.y),
      `${it.kind} sits at y=${it.y}, not a floor of ${ruin.kind}`
    );
    assert.equal(it.y, it.floor, 'floor field must equal y');
  }
});

test('no furniture stands inside a wall, doorway, stairwell, loot point or entrance approach', () => {
  for (const it of items) {
    const ruin = byId.get(it.ruinId);
    const r = rect(it);

    // 壁・柱・カウンターなど、家具の高さ帯に実体がある静的ボックスと重ならない
    for (const box of ruin.boxes) {
      if (box.maxY <= it.y + 0.3 || box.minY >= it.y + 1.15) continue;
      assert.equal(
        rectOverlaps(r, box),
        false,
        `${it.kind} (${it.y}m) intersects ${box.mat} at ${ruin.kind}`
      );
    }

    // 入口前 2.4m は空ける
    const e = ruin.entrance;
    assert.ok(
      pointGap(r, e.x, e.z) >= ENTRANCE_CLEAR - EPS,
      `${it.kind} blocks the ${ruin.kind} entrance (${pointGap(r, e.x, e.z).toFixed(2)}m)`
    );

    // 階段の水平領域＋0.4m マージンには置かない
    for (const s of INTERIOR_STAIR_RECTS[ruin.kind]) {
      const zone = {
        minX: ruin.x + s.x0 - STAIR_MARGIN, maxX: ruin.x + s.x1 + STAIR_MARGIN,
        minZ: ruin.z + s.z0 - STAIR_MARGIN, maxZ: ruin.z + s.z1 + STAIR_MARGIN,
      };
      assert.equal(rectOverlaps(r, zone), false, `${it.kind} sits on the ${ruin.kind} stairs`);
    }

    // 同じ階の物資ポイントの半径 1.0m は空ける
    for (const p of ruin.loot) {
      if (Math.abs(p.y - it.y) > 0.05) continue;
      assert.ok(
        pointGap(r, p.x, p.z) >= LOOT_CLEAR - EPS,
        `${it.kind} covers loot ${p.id} (${pointGap(r, p.x, p.z).toFixed(2)}m)`
      );
    }
  }
});

test('furniture does not intersect or crowd itself on the same floor', () => {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (a.ruinId !== b.ruinId || Math.abs(a.y - b.y) > 0.05) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(d >= MIN_PEER_DIST - EPS, `${a.kind}/${b.kind} only ${d.toFixed(2)}m apart at ${a.y}m`);
      assert.equal(rectOverlaps(rect(a), rect(b)), false, `${a.kind}/${b.kind} overlap at ${a.y}m`);
    }
  }
});

test('footprints match the GLB contract and the appearance stays varied', () => {
  const expected = {
    FurnOfficeDesk: [1.55, 1.25],
    FurnCabinet: [1.20, 0.52],
    FurnFridgeCase: [2.20, 0.72],
    FurnStoreShelf: [2.00, 0.72],
    FurnBed: [2.05, 1.25],
    FurnTvSet: [1.10, 0.62],
    FurnPalletDrums: [1.70, 1.30],
  };
  for (const [kind, [w, d]] of Object.entries(expected)) {
    assert.equal(INTERIOR_PROP_FOOTPRINT[kind].w, w);
    assert.equal(INTERIOR_PROP_FOOTPRINT[kind].d, d);
    // 実配置判定は GLB の実寸まで見るので、契約寸法より小さくなってはいけない
    assert.ok(INTERIOR_PROP_PLACEMENT_FOOTPRINT[kind].w >= w - EPS, `${kind} placement w`);
    assert.ok(INTERIOR_PROP_PLACEMENT_FOOTPRINT[kind].d >= d - EPS, `${kind} placement d`);
  }

  // 机は同じ向きに揃わず、少しずつ角度が違う（雑然としている）
  const desks = items.filter((it) => it.kind === 'FurnOfficeDesk');
  const yaws = new Set(desks.map((it) => it.yaw.toFixed(2)));
  assert.ok(yaws.size >= desks.length * 0.7, `desk yaws too uniform: ${yaws.size}/${desks.length}`);

  // 向きは壁なりに軸へ沿わせつつ、±0.25rad ほどは傾けてある（カチッと揃わない）
  for (const it of items) {
    const off = Math.abs(it.yaw - Math.round(it.yaw / (Math.PI / 2)) * (Math.PI / 2));
    assert.ok(off <= 0.25 + 1e-9, `${it.kind} yaw ${it.yaw.toFixed(3)} is not near an axis`);
  }
});

test('the shipped interior_props.glb fits inside the footprints the planner reserves', () => {
  // 実際に書き出された GLB のバウンディングボックスが配置枠を超えていたら、
  // 家具が壁やドアへめり込む。ここで契約と実物のズレを検出する。
  const asset = readFileSync(new URL('../assets/models/interior_props.glb', import.meta.url));
  const jsonEnd = 20 + asset.readUInt32LE(12);
  const gltf = JSON.parse(asset.toString('utf8', 20, jsonEnd));
  const meshes = new Map((gltf.meshes ?? []).map((m) => [m.name, m]));

  for (const kind of INTERIOR_PROP_KINDS) {
    const mesh = meshes.get(kind);
    assert.ok(mesh, `GLB is missing ${kind}`);
    const pos = gltf.accessors[mesh.primitives[0].attributes.POSITION];
    const w = pos.max[0] - pos.min[0];
    const d = pos.max[2] - pos.min[2];
    const fp = INTERIOR_PROP_PLACEMENT_FOOTPRINT[kind];
    assert.ok(w <= fp.w + 1e-3, `${kind} is ${w.toFixed(2)}m wide, planner reserves ${fp.w}m`);
    assert.ok(d <= fp.d + 1e-3, `${kind} is ${d.toFixed(2)}m deep, planner reserves ${fp.d}m`);
    assert.ok(Math.abs(pos.min[1]) < 1e-3, `${kind} must sit on y = 0`);
    assert.ok(Math.abs((pos.min[0] + pos.max[0]) / 2) < 1e-3, `${kind} must be centred on x`);
    assert.ok(Math.abs((pos.min[2] + pos.max[2]) / 2) < 1e-3, `${kind} must be centred on z`);
  }
});
