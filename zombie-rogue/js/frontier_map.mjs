// 境界街の広大フィールド。
// zombie-tps の公式拡張口 registerMap('frontier', buildFrontierMap) から呼ばれる純データ生成で、
// Three.js には触れない。返すのは { boxes, spawns, lamps, playerStart, half, theme }。
//
// 設計の狙い（ART_DIRECTION / art_reference）:
// - 灰色の囲い壁を作らず、草・旧国道・点在するランドマークだけの開けた大地にする。
// - 目印は「崩れた高架」「給水塔」「無線塔」と、中に入れる廃墟ビル4棟。
// - 木箱・土嚢・仕切り壁のような視界を塞ぐ小物を置かない。文明の痕跡は廃車・標識・ひびだけ。
//
// 拡張設計（第21弾）:
// - half が唯一の広さの正本。320（640m四方）→ 600 → 1000 と変えるだけで、
//   外周境界・旧国道・外周ランドマークがすべて自動でスケールする。
// - 中央 115m の核（住宅集落・高架・廃墟4棟・池・2つの丘・西倉庫）は half に依存せず固定。
// - 外周は world_biomes.mjs の 4 バイオーム（赤土の荒野／原生林／大湖・湿地／旧国道・工業）。

import { buildAllRuins } from './ruin_buildings.mjs?v=7';
import { TOWN_RADIUS } from './world_biomes.mjs?v=1';
import { buildAbBusShelter } from './ab_bus_shelter.mjs?v=67';
import { buildAbRoadOffice } from './ab_road_office.mjs?v=67';
import { createFrontierTerrain } from './terrain.mjs?v=96';
import { frontierRiver, waterwayExclusion } from './sky_water.mjs?v=95';
import { planForestLayout, createForestColliderIndex } from './forest_layout.mjs?v=102';
import { planStealthGrass, createStealthGrassIndex } from './stealth_grass.mjs?v=107';
import { planWaterfalls } from './waterfall.mjs?v=106';
import { SAFEHOUSE_CFG, planSafehouseClassroom } from './safehouse_sunset.mjs?v=108';

const FRONTIER_HALF = 600;
const HIGHWAY_WIDTH = 10;

function buildHighways(half) {
  const r = Math.round(half * 0.72), end = half - 18;
  // 国道1号は西丘の北側から住宅集落の南側へ。2号は橋脚の東を抜け、旧国道 x=-7 に戻る。
  return Object.freeze([
    { id: 'ring', name: '外周環状線', closed: true, points: [[-r, -r], [r, -r], [r, r], [-r, r]] },
    { id: 'route_1', name: '国道1号', closed: false, points: [[-end, 18], [-36, 18], [8, 31], [end, 31]] },
    { id: 'route_2', name: '国道2号', closed: false, points: [[1, -end], [1, -34], [-7, 14], [-7, end]] },
  ].map((route) => Object.freeze({ ...route, width: HIGHWAY_WIDTH, points: Object.freeze(route.points.map((p) => Object.freeze(p))) })));
}

function* highwaySegments({ points, closed }) {
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    yield [points[i], points[(i + 1) % points.length]];
  }
}

export function highwayDistance(highways, x, z) {
  let closest = Infinity;
  for (const route of highways) {
    for (const [[ax, az], [bx, bz]] of highwaySegments(route)) {
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      closest = Math.min(closest, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
  }
  return closest;
}

const BASE_HALF = 320;
export function outerScale(half) { return (Number.isFinite(half) ? half : BASE_HALF) / BASE_HALF; }
const isOuter = (p) => Math.hypot(p.x, p.z) > TOWN_RADIUS;
function scalePoint(p, k) {
  if (k === 1 || !isOuter(p)) return Object.freeze({ ...p });
  return Object.freeze({ ...p, x: p.x * k, z: p.z * k });
}
function scaleTrail(trail, k) {
  if (k === 1) return trail;
  return Object.freeze({
    ...trail,
    points: Object.freeze(trail.points.map(([x, z]) => Object.freeze(Math.hypot(x, z) > TOWN_RADIUS ? [x * k, z * k] : [x, z]))),
  });
}

const BASE_FRONTIER = Object.freeze({
  landmarks: Object.freeze([
    Object.freeze({ id: 'overpass', kind: 'overpass', x: -34, z: -40, radius: 16 }),
    Object.freeze({ id: 'watertower', kind: 'watertower', x: 56, z: -58, radius: 11 }),
    Object.freeze({ id: 'radio', kind: 'radio', x: -54, z: 44, radius: 9 }),
    // 外周: 赤土の荒野（北〜北西）
    Object.freeze({ id: 'wasteland_camp', kind: 'camp', x: -196, z: -206, radius: 13 }),
    Object.freeze({ id: 'pylon_west', kind: 'pylon', x: -196, z: -268, radius: 11 }),
    Object.freeze({ id: 'pylon_north', kind: 'pylon', x: -128, z: -268, radius: 11 }),
    // 外周: 深い原生林（東〜北東）
    Object.freeze({ id: 'forest_hut', kind: 'hut', x: 255, z: -196, radius: 11 }),
    // 外周: 南の大湖・湿地帯（南〜南東）
    Object.freeze({ id: 'lake_bridge', kind: 'bridge', x: 125, z: 195, radius: 34 }),
    // 外周: 旧国道・工業廃墟（西〜南西）
    Object.freeze({ id: 'gas_station', kind: 'gas', x: -254, z: 62, radius: 14 }),
    Object.freeze({ id: 'outer_warehouse', kind: 'warehouse', x: -292, z: 34, radius: 15 }),
  ]),
  roads: Object.freeze([
    Object.freeze({ axis: 'z', at: -7, width: 10 }),
    Object.freeze({ axis: 'x', at: 26, width: 8 }),
  ]),
  // 歩いて登れる芝生／岩の丘（0.25m刻みの八角形テラス、見た目は scenery.mjs の滑らか丘陵メッシュ）
  // 先頭2つは中央の核（給水塔・無線塔が頂上に建つ）。外周の丘は景観と展望のため。
  hills: Object.freeze([
    Object.freeze({ id: 'east_hill', x: 56, z: -58, rBase: 22, rTop: 9, height: 2.5, steps: 10 }),
    Object.freeze({ id: 'west_hill', x: -54, z: 44, rBase: 19, rTop: 7.5, height: 2.0, steps: 8 }),
    Object.freeze({ id: 'wasteland_hill', x: -175, z: -185, rBase: 24, rTop: 10, height: 3.25, steps: 13, biome: 'wasteland' }),
    Object.freeze({ id: 'forest_hill', x: 185, z: -165, rBase: 22, rTop: 9, height: 2.75, steps: 11, biome: 'forest' }),
    Object.freeze({ id: 'wetland_mound', x: 260, z: 260, rBase: 18, rTop: 7, height: 1.9, steps: 8, biome: 'wetlands' }),
  ]),
  // 南東の静かな池（オアシス）。水面・桟橋・葦は scenery.mjs が描画。
  pond: Object.freeze({ x: 38, z: 58, rx: 13, rz: 9.5 }),
  // 外周の大きな水面。scenery.mjs の反射水面 InstancedMesh へ統合（追加ドロー 0）。
  lakes: Object.freeze([
    Object.freeze({ id: 'south_lake', x: 125, z: 195, rx: 38, rz: 28 }),
    Object.freeze({ id: 'wetland_pool', x: 256, z: 128, rx: 16, rz: 10 }),
    Object.freeze({ id: 'wasteland_sink', x: -214, z: -268, rx: 11, rz: 7 }),
  ]),
  // 曲がりくねった獣道（踏み分け道の折れ線）。各点は通過点で、区間ごとに土色の石畳を敷く。
  trails: Object.freeze([
    Object.freeze({ id: 'to_pond', points: Object.freeze([[42, 30], [41, 36], [39, 41], [38, 46]]) }),
    Object.freeze({ id: 'to_warehouse', points: Object.freeze([[-16, 24], [-28, 18], [-42, 11], [-54, 4], [-60, -2]]) }),
    Object.freeze({ id: 'to_east_hill', points: Object.freeze([[46, -12], [50, -22], [53, -31], [55, -38]]) }),
    Object.freeze({ id: 'to_west_hill', points: Object.freeze([[-16, 28], [-27, 33], [-37, 37]]) }),
    // 外周: 原生林への獣道（東の丘の麓から森の見張り小屋へ）
    Object.freeze({ id: 'to_forest', points: Object.freeze([[78, -70], [104, -92], [132, -118], [162, -146], [196, -172], [247, -186]]) }),
    // 外周: 荒野の踏み跡（西の丘の麓から前哨キャンプへ）
    Object.freeze({ id: 'to_wasteland', points: Object.freeze([[-76, -34], [-104, -62], [-132, -96], [-158, -132], [-176, -168], [-190, -196]]) }),
  ]),
  // 脈絡ある人家配置：東の住宅集落（路地向き4軒）＋西の工業地帯の山賊アジト（1軒）
  villageHouses: Object.freeze([
    Object.freeze({ id: 'house_village_1', kind: 'ordinary', x: 33, z: 2,  yaw: Math.PI * 0.5 }),
    Object.freeze({ id: 'house_village_2', kind: 'friendly', x: 33, z: 18, yaw: Math.PI * 0.5 }),
    Object.freeze({ id: 'house_village_3', kind: 'trader',   x: 20, z: 19, yaw: 0 }),
    Object.freeze({ id: 'house_village_4', kind: 'ordinary', x: 51, z: 19, yaw: -Math.PI * 0.5 }),
    Object.freeze({ id: 'house_bandit_1',  kind: 'bandit',   x: -54, z: -24, yaw: 0.45 }),
  ]),
  // 見た目は road_props.glb（CarSedan / CarKeiTruck / CarVan / CarPolice）が描く。ここはコライダーと座標の正本。
  heroWrecks: Object.freeze([
    Object.freeze({ kind: 'CarSedan',    x: 16,  z: -20, along: 'x' }),
    Object.freeze({ kind: 'CarKeiTruck', x: -34, z: 10,  along: 'z' }),
    Object.freeze({ kind: 'CarVan',      x: 18,  z: 40,  along: 'x' }),
    Object.freeze({ kind: 'CarPolice',   x: -22, z: -76, along: 'z' }),
    // 外周: 荒野の乗り捨て車と工業筋のトラック
    Object.freeze({ kind: 'CarSedan',    x: -186, z: -152, along: 'z' }),
    Object.freeze({ kind: 'CarKeiTruck', x: -255, z: 118, along: 'x' }),
  ]),
  heroSigns: Object.freeze([
    Object.freeze({ x: 9,     z: -30, yaw: Math.PI * 0.5 + 0.12 }),
    Object.freeze({ x: -1.6,  z: 50,  yaw: -Math.PI * 0.5 - 0.15 }),
    Object.freeze({ x: -13.6, z: 74,  yaw: Math.PI * 0.5 + 0.08 }),
    // 外周: 旧国道の案内標識
    Object.freeze({ x: -254, z: -8, yaw: Math.PI * 0.5 }),
    Object.freeze({ x: -7.6, z: -254, yaw: 0 }),
  ]),
  // 外周の探索物資スポット（位置の正本。バイオームごとに1箇所、中央の核の外）。
  outerSites: Object.freeze([
    Object.freeze({ id: 'wasteland_cache', name: '荒野の補給箱', biome: 'wasteland', x: -178, z: -254 }),
    Object.freeze({ id: 'forest_cache', name: '森の見張り物資', biome: 'forest', x: 274, z: -200 }),
    Object.freeze({ id: 'wetland_cache', name: '葦原の船着き場', biome: 'wetlands', x: 178, z: 256 }),
    Object.freeze({ id: 'highway_cache', name: '工業筋の資材', biome: 'highway', x: -262, z: 176 }),
  ]),
});

// half に合わせて外周一式を 320m 基準 (BASE_FRONTIER) から比例スケールした世界。
function buildWorldScale(half) {
  const k = outerScale(half);
  return {
    highways: buildHighways(half),
    landmarks: Object.freeze(BASE_FRONTIER.landmarks.map((m) => scalePoint(m, k))),
    hills: Object.freeze(BASE_FRONTIER.hills.map((h) => scalePoint(h, k))),
    lakes: Object.freeze(BASE_FRONTIER.lakes.map((w) => scalePoint(w, k))),
    trails: Object.freeze(BASE_FRONTIER.trails.map((t) => scaleTrail(t, k))),
    heroWrecks: Object.freeze(BASE_FRONTIER.heroWrecks.map((w) => scalePoint(w, k))),
    heroSigns: Object.freeze(BASE_FRONTIER.heroSigns.map((w) => scalePoint(w, k))),
    villageHouses: Object.freeze(BASE_FRONTIER.villageHouses.map((h) => scalePoint(h, k))),
    outerSites: Object.freeze(BASE_FRONTIER.outerSites.map((w) => scalePoint(w, k))),
  };
}

const DEFAULT_WORLD = buildWorldScale(FRONTIER_HALF);
export const FRONTIER = Object.freeze({
  half: FRONTIER_HALF,
  highways: DEFAULT_WORLD.highways,
  seed: 2026,
  playerStart: Object.freeze({ x: 0, z: 6, yaw: 0 }),
  coreRadius: TOWN_RADIUS,
  roads: BASE_FRONTIER.roads,
  pond: BASE_FRONTIER.pond,
  landmarks: DEFAULT_WORLD.landmarks,
  hills: DEFAULT_WORLD.hills,
  lakes: DEFAULT_WORLD.lakes,
  trails: DEFAULT_WORLD.trails,
  villageHouses: DEFAULT_WORLD.villageHouses,
  heroWrecks: DEFAULT_WORLD.heroWrecks,
  heroSigns: DEFAULT_WORLD.heroSigns,
  outerSites: DEFAULT_WORLD.outerSites,
});

const lm = (id) => FRONTIER.landmarks.find((l) => l.id === id);
let WORLD = null;
const olm = (id) => (WORLD ?? FRONTIER).landmarks.find((l) => l.id === id);

// 見た目は scenery.mjs の葉冠カード樹木へ一本化する。ここは幹のコライダーだけ置く（地形高さへ接地）。
const trunk = (B, x, z, h, terrain = null) => {
  const y0 = terrain ? terrain.heightAt(x, z) - 0.25 : 0;
  return B.add('log', x, y0, z, 0.56, h + 0.25, 0.56);
};

// 新規追加ボックス群をまとめて地形標高 y0 だけ持ち上げる（外周ランドマーク接地用）。
function liftAdded(B, y0, fn) {
  const start = B.boxes.length;
  fn();
  if (!y0) return;
  for (let i = start; i < B.boxes.length; i++) {
    B.boxes[i].minY += y0;
    B.boxes[i].maxY += y0;
  }
}

// ── 歩ける芝生の丘（連続ハイトフィールドへ一本化。階段ボックスは廃止し頂上周辺のみ木除け予約）──
function buildHills(B) {
  for (const hill of (WORLD ?? FRONTIER).hills) {
    B.reserve(hill.x - hill.rTop - 2, hill.z - hill.rTop - 2, hill.x + hill.rTop + 2, hill.z + hill.rTop + 2);
  }
}

// ── 崩れた高架ハイウェイ（東西3径間に延長） ────────────
function overpass(B) {
  const { add, deco } = B;
  const { x, z } = lm('overpass');
  // 連続する橋脚（x = -56 〜 +2、くぐれる高さ 6.6m）
  for (const dx of [-22, -11.5, -4, 5.5, 16, 26]) {
    add('concrete', x + dx, 0, z, 1.9, 6.6, 2.6, { tint: 0x9c9a90 });
    deco('concrete', x + dx, 6.0, z, 2.6, 0.5, 3.2, { tint: 0x8b8880 });
  }
  // 途切れた高架スラブ 3径間
  add('concrete', x - 16.8, 6.6, z, 11.4, 1.15, 9.2, { tint: 0xa4a29a });
  add('concrete', x - 7.7, 6.6, z, 9.2, 1.15, 9.2, { tint: 0xa09e95 });
  add('concrete', x + 10.8, 6.6, z, 12.6, 1.15, 9.2, { tint: 0x9b998f });
  add('concrete', x + 23.5, 6.6, z, 9.4, 1.15, 9.2, { tint: 0xa2a096 });
  deco('concrete', x - 12.5, 7.75, z - 4.3, 20.0, 0.8, 0.35, { tint: 0x8d8b83 });
  deco('concrete', x + 16.5, 7.75, z - 4.3, 22.0, 0.8, 0.35, { tint: 0x8d8b83 });
  deco('road', x - 12.5, 7.72, z, 19.4, 0.06, 8.2);
  deco('road', x + 16.5, 7.72, z, 21.4, 0.06, 8.2);
  // 折れた桁の断面から突き出る錆びた鉄筋
  for (const dz of [-3.2, -1.4, 0.5, 2.4]) {
    deco('metal', x - 2.3, 6.95 + (Math.abs(dz) * 0.08), z + dz, 1.35, 0.08, 0.08, { tint: 0x6e4332 });
    deco('metal', x + 4.1, 6.90 + (Math.abs(dz) * 0.06), z + dz, 1.25, 0.08, 0.08, { tint: 0x6e4332 });
  }
  // 落ちた桁と瓦礫（低く、通り道は空ける）
  deco('concrete', x + 1.2, 0, z + 6.2, 8.4, 0.9, 3.2, { tint: 0x8f8d85, rz: 0.09 });
  for (let i = 0; i < 6; i++) {
    const a = i * 2.1;
    deco('concrete', x - 3 + Math.cos(a) * 5.2, 0, z + 1.4 + Math.sin(a) * 3.4, 1.1 + (i % 3) * 0.5, 0.55, 0.9, { tint: 0x87857d });
  }
  trunk(B, x + 28.5, z - 5.4, 5.0);
  trunk(B, x - 26.5, z + 5.0, 5.4);
}

// ── 給水塔（北東の見晴らし丘 y=2.5 の頂上に建つ）────────
function waterTower(B) {
  const { add, deco } = B;
  const { x, z } = lm('watertower');
  const y0 = FRONTIER.hills[0].height; // 2.5m の丘の上
  for (const dx of [-2.5, 2.5]) for (const dz of [-2.5, 2.5]) {
    add('metal', x + dx, y0, z + dz, 0.45, 9.4, 0.45, { tint: 0x7d4432 });
  }
  add('metal', x, y0, z, 0.9, 9.5, 0.9, { tint: 0x556366 });
  for (const y of [y0 + 3.4, y0 + 6.6]) {
    deco('metal', x, y, z - 2.5, 5.4, 0.16, 0.16, { tint: 0x8a5340 });
    deco('metal', x, y, z + 2.5, 5.4, 0.16, 0.16, { tint: 0x8a5340 });
    deco('metal', x - 2.5, y, z, 0.16, 0.16, 5.4, { tint: 0x8a5340 });
    deco('metal', x + 2.5, y, z, 0.16, 0.16, 5.4, { tint: 0x8a5340 });
  }
  for (const dz of [-2.5, 2.5]) {
    deco('metal', x, y0 + 5.0, z + dz, 0.12, 5.8, 0.12, { tint: 0x6e4332, rz: 0.62 });
    deco('metal', x, y0 + 5.0, z + dz, 0.12, 5.8, 0.12, { tint: 0x6e4332, rz: -0.62 });
  }
  add('metal', x, y0 + 9.4, z, 7.4, 1.5, 7.4, { tint: 0x425456 });
  deco('metal', x, y0 + 10.65, z - 4.1, 8.2, 0.12, 0.12, { tint: 0x7d4432 });
  deco('metal', x, y0 + 10.65, z + 4.1, 8.2, 0.12, 0.12, { tint: 0x7d4432 });
  deco('metal', x - 4.1, y0 + 10.65, z, 0.12, 0.12, 8.2, { tint: 0x7d4432 });
  deco('metal', x + 4.1, y0 + 10.65, z, 0.12, 0.12, 8.2, { tint: 0x7d4432 });
  add('metal', x, y0 + 10.9, z, 7.0, 4.4, 7.0, { tint: 0xa65236 });
  deco('metal', x, y0 + 12.1, z, 7.1, 0.35, 7.1, { tint: 0xd8cfc2 });
  deco('metal', x, y0 + 15.6, z, 6.2, 1.1, 6.2, { tint: 0x536e70 });
  deco('metal', x + 3.55, y0 + 12.4, z, 0.22, 3.6, 0.22, { tint: 0x8a5340 });
  // 丘の麓まわりに松林
  for (let i = 0; i < 6; i++) {
    const a = -0.9 + i * 0.42;
    trunk(B, x + Math.cos(a) * 24.5, z + Math.sin(a) * 24.5, 4.8 + (i % 3) * 0.9);
  }
}

// ── 中に入って探索できる廃墟ビル4棟 ─────────────────
function ruins(B) {
  const list = buildAllRuins();
  for (const ruin of list) {
    for (const b of ruin.boxes) B.boxes.push(b);
    // 建物のまわりには木や野草を置かない（入口前は特に）
    B.reserve(ruin.x - ruin.w / 2 - 1.2, ruin.z - ruin.d / 2 - 1.2, ruin.x + ruin.w / 2 + 1.2, ruin.z + ruin.d / 2 + 1.2);
    const e = ruin.entrance;
    B.reserve(e.x - e.width / 2 - 0.8, e.z, e.x + e.width / 2 + 0.8, e.z + 4.2);
  }
  return list;
}

// ── 無線塔（南西の丘 y=2.0 の頂上に建つ）──────────────
function radioTower(B) {
  const { add, deco } = B;
  const { x, z } = lm('radio');
  const y0 = FRONTIER.hills[1].height; // 2.0m の丘の上
  add('concrete', x, y0, z, 3.8, 0.4, 3.8, { tint: 0x8f8d85 });
  // 足元の通信機器キャビネット
  add('metal', x + 1.35, y0 + 0.4, z - 0.9, 1.0, 1.45, 0.75, { tint: 0x6f7b7a });
  deco('dark', x + 1.35, y0 + 1.25, z - 0.5, 0.72, 0.22, 0.05);
  for (let i = 0; i < 8; i++) {
    const w = 1.5 - i * 0.14;
    const y = y0 + i * 3.0 + 0.4;
    const tint = i % 2 ? 0xa65236 : 0xd8cfc2;
    const h = w * 0.5;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      deco('metal', x + sx * h, y, z + sz * h, 0.14, 3.0, 0.14, { tint });
    }
    if (i % 2 === 0) {
      deco('metal', x, y + 1.5, z - h, w, 0.1, 0.1, { tint: 0x7d4432 });
      deco('metal', x, y + 1.5, z + h, w, 0.1, 0.1, { tint: 0x7d4432 });
    }
    deco('metal', x, y + 2.6, z, w + 1.1, 0.1, 0.1, { tint: 0x7d4432 });
  }
  deco('metal', x, y0 + 12.2, z, 2.3, 0.14, 2.3, { tint: 0x556366 });
  deco('metal', x + 1.25, y0 + 12.9, z, 0.35, 1.15, 1.15, { tint: 0xd8cfc2 });
  deco('metal', x - 1.15, y0 + 18.2, z + 0.2, 0.3, 0.95, 0.95, { tint: 0xd8cfc2 });
  deco('metal', x, y0 + 24.4, z, 0.08, 2.6, 0.08, { tint: 0x425456 });
  deco('light', x, y0 + 26.8, z, 0.42, 0.42, 0.42, { tint: 0xff6b4a });
  B.lamp(x + 3.2, z + 2.6);
  for (let i = 0; i < 4; i++) trunk(B, x - 20 - i * 3.4, z + 6.5 - i * 1.2, 4.6 + (i % 2) * 0.8);
}

// ── 環状線・国道の舗装（核 r<=105m は水平箱、外周 r>96m は terrain_mesh.mjs の起伏追従リボン）──
function paveHighways(B, [ring, eastWest, northSouth]) {
  const { deco, half } = B;
  const r = ring.points[1][0];
  const x = northSouth.points.at(-1)[0];
  const [, [ax, az], [bx, bz]] = eastWest.points;
  const junctions = [
    ...ring.points, [-r, eastWest.points[0][1]], [r, eastWest.points.at(-1)[1]],
    [northSouth.points[0][0], -r], [x, r], [x, az + (bz - az) * (x - ax) / (bx - ax)],
  ];
  const nearJunction = (x, z) => junctions.some(([jx, jz]) => Math.hypot(x - jx, z - jz) < 9);
  for (const [i, route] of [ring, eastWest, northSouth].entries()) {
    for (const [[ax, az], [bx, bz]] of highwaySegments(route)) {
      const dx = bx - ax, dz = bz - az;
      const length = Math.hypot(dx, dz), alongZ = Math.abs(dz) > Math.abs(dx);
      const span = Math.max(Math.abs(dx), Math.abs(dz));
      // 環状線（外周）は起伏追従リボン側で描くため、水平 y=0.02 の平箱は中央核 (r<=105m) のみ敷く。
      if (route.closed) continue;
      const strips = dx && dz ? Math.ceil(span / 2) : Math.max(1, Math.ceil(span / 24));
      const breadth = route.width * length / span;
      for (let j = 0; j < strips; j++) {
        const t = (j + 0.5) / strips, strip = span / strips;
        const sx = ax + dx * t, sz = az + dz * t;
        if (Math.hypot(sx, sz) > 104) continue;
        deco('road', sx, 0.02 + i * 0.003, sz,
          alongZ ? breadth : strip, 0.04, alongZ ? strip : breadth);
      }
      const step = dx && dz ? 7 : 12;
      for (let d = step / 2; d < length - 2; d += step) {
        const x = ax + dx * d / length, z = az + dz * d / length;
        if (Math.hypot(x, z) > 104 || nearJunction(x, z)) continue;
        deco('roadLine', x, 0.067, z, alongZ ? 0.24 : 2.6, 0.012, alongZ ? 2.6 : 0.24, { tint: 0xf1f0e7 });
        if (Math.abs(x) < 104 && Math.abs(z) < 104) {
          deco('dark', x - 2 * dz / length, 0.067, z + 2 * dx / length,
            alongZ ? 0.16 : 1.8, 0.009, alongZ ? 1.8 : 0.16);
        }
      }
    }
  }
}

// ── 生活路地・獣道・水たまり・標識・廃車（すべて連続地形高さへ接地）──
function roadsAndTraces(B, terrain) {
  const { add, deco } = B;
  const gy = (x, z) => (terrain ? terrain.heightAt(x, z) : 0);
  // 水たまり（空を映す浅い面）
  for (const [x, z, w, d] of [[-16, -14, 3.4, 2.2], [12, 34, 2.8, 1.8], [-30, 58, 3.0, 2.0], [38, -22, 2.4, 1.6], [-52, -8, 3.2, 2.4]]) {
    deco('glass', x, gy(x, z) + 0.035, z, w, 0.03, d, { tint: 0x8fb3b8 });
  }
  // 東の住宅集落の生活路地（人家がまとまる石畳の路地）
  deco('cobble', 42, 0.03, 10, 4.2, 0.05, 42, { tint: 0x9c927d });
  deco('cobble', 40, 0.03, 11, 36, 0.05, 3.8, { tint: 0x9c927d });
  // 曲がりくねった土の獣道（地形起伏に沿って踏み石を配置）
  for (const trail of (WORLD ?? FRONTIER).trails) {
    const path = trail.points;
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1];
      const seg = Math.hypot(bx - ax, bz - az);
      const blocks = seg > 24 ? 4 : 3;
      for (let s = 0; s < blocks; s++) {
        const t = (s + 0.5) / blocks;
        const tx = ax + (bx - ax) * t, tz = az + (bz - az) * t;
        deco('cobble', tx, gy(tx, tz) + 0.025, tz, 2.3, 0.04, 2.3, { tint: 0x8b775a });
      }
    }
  }
  // 南東の池エリア（木や建物を入れないよう予約）
  const p = FRONTIER.pond;
  B.reserve(p.x - p.rx - 2, p.z - p.rz - 2, p.x + p.rx + 2, p.z + p.rz + 2);
  for (const lake of (WORLD ?? FRONTIER).lakes) {
    B.reserve(lake.x - lake.rx - 2, lake.z - lake.rz - 2, lake.x + lake.rx + 2, lake.z + lake.rz + 2);
  }
  for (const vh of (WORLD ?? FRONTIER).villageHouses) {
    B.reserve(vh.x - 5.5, vh.z - 5.5, vh.x + 5.5, vh.z + 5.5);
  }
  for (const s of (WORLD ?? FRONTIER).heroSigns) {
    add('none', s.x, gy(s.x, s.z), s.z, 0.35, 3.0, 0.35);
  }
  for (const w of (WORLD ?? FRONTIER).heroWrecks) {
    const alongX = w.along === 'x';
    add('none', w.x, gy(w.x, w.z), w.z, alongX ? 4.2 : 1.85, 1.5, alongX ? 1.85 : 4.2);
  }
}

// ── 野草・低木（scenery.mjs の細密草束 InstancedMesh に任せるため豆腐ブロックは置かない）──
function groundcover() {}

// ── 見えない外周境界（壁ではなく、押し戻しだけ）──────
function boundary(B) {
  const H = B.half ?? FRONTIER.half;
  const t = 0.6, y0 = -10, h = 50;
  B.add('none', 0, y0, -H - 0.3, H * 2, h, t, { barrier: true, noTop: true });
  B.add('none', 0, y0, H + 0.3, H * 2, h, t, { barrier: true, noTop: true });
  B.add('none', -H - 0.3, y0, 0, t, h, H * 2, { barrier: true, noTop: true });
  B.add('none', H + 0.3, y0, 0, t, h, H * 2, { barrier: true, noTop: true });
  // 遠景スポーン口（原作の pickSpawnPoint が配列を要求するため）
  for (const [x, z] of [[0, -H + 6], [H - 6, 0], [0, H - 6], [-H + 6, 0], [52, -H + 8], [-52, H - 8]]) {
    B.spawns.push({ x, z });
  }
}

// ── 疎林（視界を抜けさせるため、木は塊で置く）────────
// 中央の核の外周ぶんだけ手置き。half を広げてもここは増えない（外周の木は scenery.mjs が half に連動して散布）。
const GROVES = [
  [-72, -84, 4], [-18, -88, 5], [40, -86, 4], [88, -34, 3], [90, 14, 3],
  [72, 84, 4], [12, 90, 5], [-46, 88, 4], [-90, 44, 3], [-92, -18, 3],
  [26, -50, 2], [-20, 46, 2], [76, -6, 2], [-66, 6, 2],
];

function groves(B, terrain) {
  let seed = 0x51f3a1;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (const [gx, gz, n] of GROVES) {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, rad = 3 + rand() * 6;
      const x = gx + Math.cos(a) * rad, z = gz + Math.sin(a) * rad;
      if (highwayDistance(WORLD.highways, x, z) < HIGHWAY_WIDTH / 2 + 1.8) continue;
      if (!B.free(x, z, 1.8) || B.hit(x, z, 1.8)) continue;
      trunk(B, x, z, 3.8 + rand() * 2.2, terrain);
    }
  }
}

// ── 外周: 赤土の荒野（北〜北西）──────────────────────
// 崩れた送電鉄塔（段ごとの格子＋折れた腕金）
function transmissionPylon(B, x, z, opt = {}) {
  const { add, deco } = B;
  const levels = 4;
  const lean = opt.lean ?? 0.05;
  for (let i = 0; i < levels; i++) {
    const y = i * 3.4;
    const w0 = 1.7 - i * 0.3;
    const w1 = 1.7 - (i + 1) * 0.3;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add('metal', x + sx * w1 + i * lean * 3, y, z + sz * w1, 0.34, 3.4, 0.34, { tint: 0x6e4332, rz: sx * lean });
      deco('metal', x + sx * w0 + i * lean * 3, y + 1.7, z + sz * w0, 0.12, 0.12, 4.6, { tint: 0x8a5340 });
      deco('metal', x + sx * w0 + i * lean * 3, y + 1.7, z + sz * w0, 4.6, 0.12, 0.12, { tint: 0x8a5340 });
    }
    deco('metal', x + i * lean * 3, y + 3.3, z, w1 * 2.4, 0.14, 0.14, { tint: 0x556366 });
  }
  // 折れた腕金（片側だけ垂れ下がる）
  const ty = levels * 3.4;
  deco('metal', x + 0.6, ty - 0.4, z, 6.4, 0.2, 0.22, { tint: 0x556366, rz: 0.22 });
  deco('metal', x - 0.4, ty + 0.1, z, 4.2, 0.2, 0.22, { tint: 0x556366, rz: -0.09 });
  for (const dx of [-2.6, 0.4, 3.1]) deco('dark', x + dx, ty - 0.9, z, 0.16, 0.9, 0.16);
}

// 荒野の前哨キャンプ跡（骨組みだけのテント・焚き火跡・剥がれた輸送コンテナ・低い土塁）
function wastelandCamp(B) {
  const { add, deco } = B;
  const { x, z } = olm('wasteland_camp');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    deco('metal', x + sx * 2.6, 1.0, z + sz * 2.0, 0.12, 2.0, 0.12, { tint: 0x8a5340, rz: sx * 0.16 });
  }
  deco('cloth', x, 2.0, z, 5.6, 0.08, 4.4, { tint: 0xb6a184, rz: 0.11 });
  // 焚き火跡（石環と焦げた薪）
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    deco('concrete', x + 9 + Math.cos(a) * 1.15, 0.09, z + 2.4 + Math.sin(a) * 1.15, 0.42, 0.2, 0.42, { tint: 0x7b7368 });
  }
  deco('dark', x + 9, 0.06, z + 2.4, 0.9, 0.08, 0.22, { tint: 0x2c2620, ry: 0.7 });
  deco('dark', x + 9, 0.06, z + 2.4, 0.22, 0.08, 0.9, { tint: 0x2c2620, ry: -0.5 });
  // 埋もれた輸送コンテナ（板を剥がされた箱）
  add('metal', x - 8.4, 0.9, z + 5.2, 6.2, 2.0, 2.6, { tint: 0x7d5b46, ry: 0.22 });
  deco('metal', x - 8.4, 2.1, z + 5.2, 6.3, 0.14, 2.7, { tint: 0x6a4b39, ry: 0.22 });
  // 見張りの土盛り（歩いて登れる低い塁）
  add('none', x + 4.4, 0, z - 6.2, 4.4, 0.55, 2.2, { walk: true, tint: 0x9a5b3c });
  add('none', x + 4.4, 0, z - 6.2, 2.2, 0.9, 3.6, { walk: true, tint: 0x9a5b3c });
  B.reserve(x - 13, z - 9, x + 13, z + 9);
}

// ── 外周: 深い原生林（東〜北東）────────────────────
// 廃監視小屋（床が抜け、屋根と梯子だけ残る）
function forestHut(B) {
  const { add, deco } = B;
  const { x, z } = olm('forest_hut');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add('log', x + sx * 2.3, 0, z + sz * 2.0, 0.36, 2.6, 0.36, { tint: 0x5c4632 });
  }
  deco('plank', x, 2.72, z, 5.6, 0.18, 4.8, { tint: 0x50402f, rz: 0.13 });
  deco('plank', x, 2.52, z + 0.9, 4.6, 0.1, 1.1, { tint: 0x6b5943, rz: 0.13 });
  // 崩れた壁（板張りの残骸）
  add('plank', x - 2.0, 0, z + 0.6, 0.22, 1.9, 3.4, { tint: 0x6b5943 });
  deco('plank', x + 1.2, 0.4, z + 2.0, 3.0, 0.14, 1.6, { tint: 0x604f3b, rz: 0.05 });
  // 見張り台の梯子（のぼり口）
  for (let i = 0; i < 5; i++) deco('metal', x + 2.9, 0.3 + i * 0.52, z - 1.2, 0.7, 0.1, 0.12, { tint: 0x8a5340 });
  deco('metal', x + 3.2, 1.3, z - 1.2, 0.1, 2.6, 0.1, { tint: 0x8a5340, rz: -0.18 });
  B.reserve(x - 6, z - 6, x + 6, z + 6);
}

// ── 外周: 南の大湖・湿地帯（南〜南東）──────────────
// 湖を横断する朽ちた木橋（歩いて渡れる）
function lakeBridge(B) {
  const { add, deco } = B;
  const lake = (WORLD ?? FRONTIER).lakes[0];
  const z = lake.z;
  const x0 = lake.x - lake.rx - 6;
  const x1 = lake.x + lake.rx + 6;
  const span = x1 - x0;
  for (const t of [0.03, 0.25, 0.5, 0.75, 0.97]) {
    const px = x0 + span * t;
    for (const dz of [-1.15, 1.15]) add('log', px, -1.5, z + dz, 0.34, 2.85, 0.34, { tint: 0x5c4632, bridge: true });
  }
  // 床板（水面 0.033 の上 y=0.35m を渡る。湖底 -1.25m の上を歩いて横断できる）
  for (let i = 0; i < 26; i++) {
    const t = (i + 0.5) / 26;
    add('plank', x0 + span * t, 0.12, z, span / 26 + 0.02, 0.24, 2.4, { walk: true, bridge: true, tint: i % 3 === 0 ? 0x6e563e : 0x7e6448 });
  }
  for (const dz of [-1.25, 1.25]) deco('plank', x0 + span * 0.5, 0.68, z + dz, span, 0.1, 0.1, { tint: 0x5c4632 });
  B.reserve(x0 - 2, z - 4, x1 + 2, z + 4);
}

// ── 外周: 旧国道・工業廃墟（西〜南西）──────────────
// 廃ガソリンスタンド（雨除けキャノピー・給油機・売店の残骸）
function gasStation(B) {
  const { add, deco } = B;
  const { x, z } = olm('gas_station');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add('concrete', x + sx * 5.2, 0, z + sz * 3.4, 0.7, 5.0, 0.7, { tint: 0x9c9a90 });
  }
  add('concrete', x, 5.0, z, 12.6, 0.85, 8.4, { tint: 0xa4a29a, ry: 0.03 });
  deco('concrete', x, 5.86, z, 13.0, 0.16, 8.8, { tint: 0x8b8880, ry: 0.03 });
  deco('light', x - 2.2, 4.86, z + 2.4, 1.5, 0.1, 0.5, { tint: 0xd8d2c4 });
  deco('light', x + 2.2, 4.86, z + 2.4, 1.5, 0.1, 0.5, { tint: 0xd8d2c4 });
  // 給油機 2台（うち1台は倒れている）
  add('metal', x - 2.4, 0, z + 1.2, 0.9, 1.9, 0.7, { tint: 0xa65236 });
  add('metal', x + 2.4, 0, z + 1.2, 0.9, 1.9, 0.7, { tint: 0x8a5340 });
  deco('metal', x + 4.4, 0.5, z - 1.6, 1.9, 0.9, 0.7, { tint: 0xa65236, rz: 1.32 });
  // 売店の残骸（窓なしの箱と倒れた看板）
  add('concrete', x - 9.0, 0, z - 1.4, 5.6, 3.0, 6.4, { tint: 0x9b998f });
  add('concrete', x - 6.2, 0, z - 1.4, 0.4, 3.0, 6.4, { tint: 0xa4a29a });
  deco('metal', x - 9.0, 3.1, z - 1.4, 5.9, 0.16, 6.7, { tint: 0x87857d });
  deco('metal', x - 1.2, 0.9, z - 5.8, 3.4, 1.8, 0.14, { tint: 0xd8cfc2, rz: 0.24 });
  B.reserve(x - 13, z - 7, x + 8, z + 6);
}

// 外周の大型倉庫跡（吹き抜けの鉄骨とトタン壁）
function outerWarehouse(B) {
  const { add, deco } = B;
  const w = olm('outer_warehouse');
  const x = w.x, z = w.z;
  add('concrete', x, 0, z, 8.6, 0.25, 7.4, { tint: 0x8f8d85 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add('metal', x + sx * 4.1, 0.25, z + sz * 3.5, 0.36, 5.6, 0.36, { tint: 0x556366 });
  }
  for (const sx of [-1, 1]) {
    add('metal', x + sx * 4.1, 0.25, z, 0.3, 5.6, 0.3, { tint: 0x425456 });
    deco('metal', x + sx * 4.1, 5.9, z, 0.2, 0.2, 7.4, { tint: 0x556366 });
  }
  add('metal', x, 5.7, z - 3.5, 8.8, 0.28, 0.3, { tint: 0x556366 });
  add('metal', x, 5.7, z + 3.5, 8.8, 0.28, 0.3, { tint: 0x556366 });
  deco('metal', x - 1.4, 5.95, z, 5.2, 0.14, 7.0, { tint: 0x87857d, rz: 0.03 });
  // トタン壁（北面は開口）
  add('metal', x, 0.25, z + 3.6, 8.4, 3.2, 0.14, { tint: 0x7d5b46 });
  add('metal', x - 4.2, 0.25, z, 0.14, 3.2, 7.2, { tint: 0x6a4b39 });
  add('metal', x + 4.2, 0.25, z - 1.0, 0.14, 3.2, 5.2, { tint: 0x6a4b39 });
  deco('concrete', x + 2.4, 0.35, z - 1.2, 2.2, 0.5, 2.2, { tint: 0x8b8880 });
  // 隣接する小さな事務棟（半分崩落）
  add('concrete', x + 9.6, 0, z + 4.6, 5.0, 2.6, 4.4, { tint: 0x9b998f });
  deco('concrete', x + 9.6, 2.72, z + 4.6, 5.4, 0.2, 4.8, { tint: 0x87857d, rz: 0.06 });
  B.reserve(x - 12, z - 8, x + 14, z + 9);
}

/**
 * 外周ランドマーク（4バイオームの目印）。位置は FRONTIER.landmarks が正本で、
 * half を広げても核 115m と外周の相対関係はそのまま。
 */
function outerLandmarks(B, terrain) {
  const gy = (x, z) => (terrain ? terrain.heightAt(x, z) : 0);
  const pw = olm('pylon_west'), pn = olm('pylon_north');
  liftAdded(B, gy(pw.x, pw.z), () => transmissionPylon(B, pw.x, pw.z, { lean: 0.06 }));
  liftAdded(B, gy(pn.x, pn.z), () => transmissionPylon(B, pn.x, pn.z, { lean: -0.04 }));
  const wc = olm('wasteland_camp');
  liftAdded(B, gy(wc.x, wc.z), () => wastelandCamp(B));
  const fh = olm('forest_hut');
  liftAdded(B, gy(fh.x, fh.z), () => forestHut(B));
  lakeBridge(B);
  const gs = olm('gas_station');
  liftAdded(B, gy(gs.x, gs.z), () => gasStation(B));
  const ow = olm('outer_warehouse');
  liftAdded(B, gy(ow.x, ow.z), () => outerWarehouse(B));
  for (const s of (WORLD ?? FRONTIER).outerSites) {
    B.deco('concrete', s.x, gy(s.x, s.z) + 0.02, s.z, 1.6, 0.14, 1.6, { tint: 0x8b8880 });
    B.reserve(s.x - 3, s.z - 3, s.x + 3, s.z + 3);
  }
}

/**
 * 1 つの世界を組み立てる（buildFrontierMap と buildFrontierMapAt の共通本体）。
 * half は「広さの正本」で、外周ランドマーク一式は buildWorldScale が比例させる。
 */
function assemble(builder, half) {
  const scaled = buildWorldScale(half);
  const savedWorld = WORLD;
  WORLD = scaled;
  try {
    const B = builder(half, FRONTIER.seed);
    B.reserve(-14, -8, 14, 20);
    buildHills(B);
    const ruinList = ruins(B);
    // 手置きの路傍ランドマーク（既存の廃墟4棟とは別枠。当たり判定は構造箱だけ）。
    const roadsideLandmarks = [buildAbBusShelter(B), buildAbRoadOffice(B)].filter(Boolean);
    // 建物・集落・高架・外周ランドマークの造成パッドを集約して連続ハイトフィールドを構築する
    const pads = [
      { shape: 'circle', x: FRONTIER.playerStart.x, z: FRONTIER.playerStart.z, r: 4.5, fade: 4.5, y: 0 },
      { shape: 'rect', x: -28, z: -40, w: 62, d: 14, fade: 6.5, y: 0 }, // 高架ハイウェイ下
      { shape: 'rect', x: 40, z: 11, w: 38, d: 40, fade: 6.0, y: 0 },  // 東の住宅集落路地
    ];
    for (const r of ruinList) {
      pads.push({ shape: 'rect', x: r.x, z: r.z, w: r.w + 3.0, d: r.d + 5.5, fade: 4.5, y: 0 });
    }
    for (const b of roadsideLandmarks) {
      if (b.interior) {
        const cx = (b.interior.x0 + b.interior.x1) * 0.5;
        const cz = (b.interior.z0 + b.interior.z1) * 0.5;
        const w = Math.abs(b.interior.x1 - b.interior.x0) + 6;
        const d = Math.abs(b.interior.z1 - b.interior.z0) + 6;
        pads.push({ shape: 'rect', x: cx, z: cz, w, d, fade: 4.5, y: 0 });
      } else if (Number.isFinite(b.x) && Number.isFinite(b.z)) {
        pads.push({ shape: 'circle', x: b.x, z: b.z, r: 7.5, fade: 4.5, y: 0 });
      }
    }
    for (const vh of scaled.villageHouses) {
      pads.push({ shape: 'circle', x: vh.x, z: vh.z, r: 5.5, fade: 4.5, y: 0 });
    }
    // 外周ランドマーク用の景観パッド（メサ段丘・森の尾根・工業敷地）
    const outerPadY = {
      wasteland_camp: 2.4, pylon_west: 2.6, pylon_north: 2.1,
      forest_hut: 2.9, gas_station: 0.4, outer_warehouse: 0.6,
    };
    for (const m of scaled.landmarks) {
      if (outerPadY[m.id] == null) continue;
      pads.push({ shape: 'circle', x: m.x, z: m.z, r: Math.max(8, m.radius - 1), fade: 7.5, y: outerPadY[m.id] });
    }
    pads.push({
      shape: 'rect',
      x: SAFEHOUSE_CFG.x,
      z: SAFEHOUSE_CFG.z,
      w: SAFEHOUSE_CFG.width + 1.0,
      d: SAFEHOUSE_CFG.depth + 1.0,
      fade: 3.0,
      y: 0,
    });
    const river = frontierRiver({ half, pond: FRONTIER.pond, lakes: scaled.lakes, highways: scaled.highways });
    const terrain = createFrontierTerrain({
      half, highways: scaled.highways, hills: scaled.hills,
      pond: FRONTIER.pond, lakes: scaled.lakes, river, pads,
    });
    const waterwayTest = waterwayExclusion({ pond: FRONTIER.pond, lakes: scaled.lakes, river });
    const forestLayout = planForestLayout({
      half, terrain, pond: FRONTIER.pond, lakes: scaled.lakes, waterwayTest,
    });
    terrain.setForestColliders(createForestColliderIndex(forestLayout.trees));
    const stealthGrassPlan = planStealthGrass({
      half, terrain, pond: FRONTIER.pond, lakes: scaled.lakes, waterwayTest,
    });
    const stealthGrassIndex = createStealthGrassIndex(stealthGrassPlan.patches);
    const waterfalls = planWaterfalls({
      half, terrain, pond: FRONTIER.pond, lakes: scaled.lakes, river,
    });
    const safehousePlan = planSafehouseClassroom({ terrain });
    paveHighways(B, scaled.highways);
    roadsAndTraces(B, terrain);
    overpass(B);
    waterTower(B);
    radioTower(B);
    outerLandmarks(B, terrain);
    groundcover(B);
    groves(B, terrain);
    boundary(B);
    const result = B.done(
      { ground: 'grass', tint: 0x7f9a6a, k: 0.12, far: 'office', farTint: 0x9fb0bb },
      {
        playerStart: { ...FRONTIER.playerStart },
        backdrop: 'city',
        half,
        coreRadius: FRONTIER.coreRadius,
        highways: scaled.highways,
        hills: scaled.hills,
        landmarks: scaled.landmarks,
        pond: FRONTIER.pond,
        lakes: scaled.lakes,
        trails: scaled.trails,
        villageHouses: scaled.villageHouses,
        outerSites: scaled.outerSites,
        heroSigns: scaled.heroSigns,
        heroWrecks: scaled.heroWrecks,
        roadsideLandmarks,
        ruins: ruinList.map((r) => ({
          id: r.id, kind: r.kind, name: r.name, x: r.x, z: r.z, w: r.w, d: r.d, height: r.height,
          entrance: r.entrance, loot: r.loot, ambush: r.ambush,
        })),
      },
    );
    // terrain / forestLayout / stealthGrass は non-enumerable で付与し、structuredClone / deepEqual を阻害しない。
    Object.defineProperty(result, 'terrain', { value: terrain, enumerable: false, configurable: true, writable: false });
    Object.defineProperty(result, 'forestLayout', { value: forestLayout, enumerable: false, configurable: true, writable: false });
    Object.defineProperty(result, 'stealthGrassPlan', { value: stealthGrassPlan, enumerable: false, configurable: true, writable: false });
    Object.defineProperty(result, 'stealthGrassIndex', { value: stealthGrassIndex, enumerable: false, configurable: true, writable: false });
    Object.defineProperty(result, 'river', { value: river, enumerable: false, configurable: true, writable: false });
    Object.defineProperty(result, 'waterfalls', { value: waterfalls, enumerable: false, configurable: true, writable: false });
    Object.defineProperty(result, 'safehousePlan', { value: safehousePlan, enumerable: false, configurable: true, writable: false });
    return result;
  } finally {
    WORLD = savedWorld;
  }
}

/** registerMap('frontier', buildFrontierMap) 用。builder は zombie-tps/js/map.js の内部関数。 */
export function buildFrontierMap(builder) {
  return assemble(builder, FRONTIER.half);
}

/**
 * テスト・設計確認用: half を差し替えた地図を作る。
 * half だけで 640m → 1200m → 2000m へ破綻なく広がることを保証するための入口。
 */
export function buildFrontierMapAt(builder, half) {
  return assemble(builder, half);
}

/** 建物や木と重ならないか（家・エンカウンターの配置判定に使う純関数）。 */
export function frontierClear(map, x, z, radius = 3) {
  if (!map || !Array.isArray(map.boxes)) return false;
  if (Math.abs(x) + radius > (map.half ?? FRONTIER.half) - 4) return false;
  if (Math.abs(z) + radius > (map.half ?? FRONTIER.half) - 4) return false;
  for (const b of map.boxes) {
    if (!b.collide || b.barrier) continue;
    if (x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ) return false;
  }
  return true;
}

/** 開けた地面の割合（テスト・設計確認用）。collider のfootprintだけを数える。 */
export function frontierOpenRatio(map) {
  const half = map?.half ?? FRONTIER.half;
  let covered = 0;
  for (const b of map?.boxes ?? []) {
    if (!b.collide || b.barrier || b.hill) continue;
    covered += (b.maxX - b.minX) * (b.maxZ - b.minZ);
  }
  return Math.max(0, 1 - covered / ((half * 2) ** 2));
}

/** 外周バイオームごとの探索物資スポット（half に比例した実際の座標）。 */
export function outerSupplySites(map = null) {
  const k = outerScale(map?.half ?? FRONTIER.half);
  return (map?.outerSites ?? BASE_FRONTIER.outerSites.map((s) => scalePoint(s, k)))
    .map((s) => ({ ...s, half: map?.half ?? FRONTIER.half }));
}

/**
 * テスト・設計確認用: half を差し替えた地図を作る（600/1000 でも破綻しないこと）。
 * FRONTIER は凍結済みなので、拡大余地の検証はこの関数で行う。
 */
