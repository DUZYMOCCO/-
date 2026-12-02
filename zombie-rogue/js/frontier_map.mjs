// 境界街の広大フィールド（半幅108m ≒ 216m四方）。
// zombie-tps の公式拡張口 registerMap('frontier', buildFrontierMap) から呼ばれる純データ生成で、
// Three.js には触れない。返すのは { boxes, spawns, lamps, playerStart, half, theme }。
//
// 設計の狙い（ART_DIRECTION / art_reference）：
// - 灰色の囲い壁を作らず、草・旧国道・点在するランドマークだけの開けた大地にする。
// - 目印は「崩れた高架」「給水塔」「無線塔」と、中に入れる廃墟ビル4棟。
// - 木箱・土嚢・仕切り壁のような視界を塞ぐ小物を置かない。文明の痕跡は廃車・標識・ひびだけ。

import { buildAllRuins } from './ruin_buildings.mjs?v=7';

export const FRONTIER = Object.freeze({
  half: 108,
  seed: 2026,
  playerStart: Object.freeze({ x: 0, z: 6, yaw: 0 }),
  // 主要ランドマーク。間隔は 40m 以上（テストで保証）。
  landmarks: Object.freeze([
    Object.freeze({ id: 'overpass', kind: 'overpass', x: -34, z: -40, radius: 16 }),
    Object.freeze({ id: 'watertower', kind: 'watertower', x: 56, z: -58, radius: 11 }),
    Object.freeze({ id: 'radio', kind: 'radio', x: -54, z: 44, radius: 9 }),
  ]),
  roads: Object.freeze([
    Object.freeze({ axis: 'z', at: -7, width: 10 }),
    Object.freeze({ axis: 'x', at: 26, width: 8 }),
  ]),
  // 歩いて登れる2つの芝生丘（0.25m刻みの八角形テラス、見た目は scenery.mjs の滑らか丘陵メッシュ）
  hills: Object.freeze([
    Object.freeze({ id: 'east_hill', x: 56, z: -58, rBase: 22, rTop: 9, height: 2.5, steps: 10 }),
    Object.freeze({ id: 'west_hill', x: -54, z: 44, rBase: 19, rTop: 7.5, height: 2.0, steps: 8 }),
  ]),
  // 南東の静かな池（オアシス）。水面・桟橋・葦は scenery.mjs が描画。
  pond: Object.freeze({ x: 38, z: 58, rx: 13, rz: 9.5 }),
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
    Object.freeze({ kind: 'CarKeiTruck', x: -34, z: 12,  along: 'z' }),
    Object.freeze({ kind: 'CarVan',      x: 14,  z: 36,  along: 'x' }),
    Object.freeze({ kind: 'CarPolice',   x: -22, z: -76, along: 'z' }),
  ]),
  heroSigns: Object.freeze([
    Object.freeze({ x: -2.2,  z: -30, yaw: Math.PI * 0.5 + 0.12 }),
    Object.freeze({ x: -1.6,  z: 50,  yaw: -Math.PI * 0.5 - 0.15 }),
    Object.freeze({ x: -13.6, z: 74,  yaw: Math.PI * 0.5 + 0.08 }),
  ]),
});

const lm = (id) => FRONTIER.landmarks.find((l) => l.id === id);

// 見た目は scenery.mjs の葉冠カード樹木へ一本化する。ここは幹のコライダーだけ置く。
const trunk = (B, x, z, h) => B.add('log', x, 0, z, 0.56, h, 0.56);

// ── 歩ける芝生の丘（0.25m刻みの八角形テラス：直交2矩形で円を92%近似）──
function buildHills(B) {
  for (const hill of FRONTIER.hills) {
    const rise = hill.height / hill.steps;
    for (let i = 0; i < hill.steps; i++) {
      const top = rise * (i + 1);
      // scenery.mjs のコサインS字プロファイルに合わせて半径を決定
      const frac = 1 - (i + 0.5) / hill.steps;
      const r = hill.rTop + (hill.rBase - hill.rTop) * frac;
      const a = r * 1.92;
      const b = r * 1.18;
      B.add('none', hill.x, 0, hill.z, a, top, b, { walk: true, hill: true });
      B.add('none', hill.x, 0, hill.z, b, top, a, { walk: true, hill: true });
    }
    B.reserve(hill.x - hill.rBase - 1, hill.z - hill.rBase - 1, hill.x + hill.rBase + 1, hill.z + hill.rBase + 1);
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

// ── 旧国道・路肩のひび・水たまり・標識・廃車 ─────────
function roadsAndTraces(B) {
  const { add, deco } = B;
  const H = FRONTIER.half;
  for (const road of FRONTIER.roads) {
    const along = road.axis === 'z';
    deco('road', along ? road.at : 0, 0.02, along ? 0 : road.at, along ? road.width : H * 2, 0.04, along ? H * 2 : road.width);
    // 白線（破線）と轍のひび
    for (let a = -H + 4; a < H; a += 6) {
      deco('roadLine', along ? road.at : a, 0.055, along ? a : road.at, along ? 0.24 : 2.6, 0.02, along ? 2.6 : 0.24);
    }
    for (let a = -H + 9; a < H; a += 13) {
      const off = road.at + ((a * 7) % 5) * 0.6 - 1.2;
      deco('dark', along ? off : a, 0.06, along ? a : off, along ? 0.22 : 3.4, 0.015, along ? 3.4 : 0.22, { rz: 0.04 });
    }
    deco('cobble', along ? road.at - road.width / 2 - 0.7 : 0, 0.03, along ? 0 : road.at - road.width / 2 - 0.7,
      along ? 1.3 : H * 2, 0.05, along ? H * 2 : 1.3, { tint: 0x8f8d85 });
    deco('cobble', along ? road.at + road.width / 2 + 0.7 : 0, 0.03, along ? 0 : road.at + road.width / 2 + 0.7,
      along ? 1.3 : H * 2, 0.05, along ? H * 2 : 1.3, { tint: 0x8f8d85 });
  }
  // 水たまり（空を映す浅い面）
  for (const [x, z, w, d] of [[-16, -14, 3.4, 2.2], [12, 34, 2.8, 1.8], [-30, 58, 3.0, 2.0], [38, -22, 2.4, 1.6], [-52, -8, 3.2, 2.4]]) {
    deco('glass', x, 0.035, z, w, 0.03, d, { tint: 0x8fb3b8 });
  }
  // 東の住宅集落の生活路地（人家がまとまる石畳の路地）
  deco('cobble', 42, 0.03, 10, 4.2, 0.05, 42, { tint: 0x9c927d });
  deco('cobble', 40, 0.03, 11, 36, 0.05, 3.8, { tint: 0x9c927d });
  // 曲がりくねった土の獣道（集落→池、幹線道→西倉庫、集落→東丘、幹線道→西丘）
  const trails = [
    [[42, 30], [41, 36], [39, 41], [38, 46]],
    [[-16, 24], [-28, 18], [-42, 11], [-54, 4], [-60, -2]],
    [[46, -12], [50, -22], [53, -31], [55, -38]],
    [[-16, 28], [-27, 33], [-37, 37]],
  ];
  for (const path of trails) {
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1];
      for (let s = 0; s < 3; s++) {
        const t = (s + 0.5) / 3;
        deco('cobble', ax + (bx - ax) * t, 0.028, az + (bz - az) * t, 2.3, 0.04, 2.3, { tint: 0x8b775a });
      }
    }
  }
  // 南東の池エリア（木や建物を入れないよう予約）
  const p = FRONTIER.pond;
  B.reserve(p.x - p.rx - 2, p.z - p.rz - 2, p.x + p.rx + 2, p.z + p.rz + 2);
  // 住宅集落の家5軒の敷地を予約（木が家に被らないように）
  for (const vh of FRONTIER.villageHouses) {
    B.reserve(vh.x - 5.5, vh.z - 5.5, vh.x + 5.5, vh.z + 5.5);
  }
  // 標識と廃車は見た目を road_props.glb へ一本化し、ここには当たり判定コライダーのみ置く
  for (const s of FRONTIER.heroSigns) {
    add('none', s.x, 0, s.z, 0.35, 3.0, 0.35);
  }
  for (const w of FRONTIER.heroWrecks) {
    const alongX = w.along === 'x';
    add('none', w.x, 0, w.z, alongX ? 4.2 : 1.85, 1.5, alongX ? 1.85 : 4.2);
  }
}

// ── 野草・低木（scenery.mjs の細密草束 InstancedMesh に任せるため豆腐ブロックは置かない）──
function groundcover() {}

// ── 見えない外周境界（壁ではなく、押し戻しだけ）──────
function boundary(B) {
  const H = FRONTIER.half;
  const t = 0.6, h = 9;
  B.add('none', 0, 0, -H - 0.3, H * 2, h, t, { barrier: true, noTop: true });
  B.add('none', 0, 0, H + 0.3, H * 2, h, t, { barrier: true, noTop: true });
  B.add('none', -H - 0.3, 0, 0, t, h, H * 2, { barrier: true, noTop: true });
  B.add('none', H + 0.3, 0, 0, t, h, H * 2, { barrier: true, noTop: true });
  // 遠景スポーン口（原作の pickSpawnPoint が配列を要求するため）
  for (const [x, z] of [[0, -H + 6], [H - 6, 0], [0, H - 6], [-H + 6, 0], [52, -H + 8], [-52, H - 8]]) {
    B.spawns.push({ x, z });
  }
}

// ── 疎林（視界を抜けさせるため、木は塊で置く）────────
const GROVES = [
  [-72, -84, 6], [-18, -88, 7], [40, -86, 6], [88, -34, 5], [90, 14, 4],
  [72, 84, 6], [12, 90, 7], [-46, 88, 5], [-90, 44, 5], [-92, -18, 5],
  [26, -50, 4], [-20, 46, 4], [76, -6, 3], [-66, 6, 3],
];

function groves(B) {
  let seed = 0x51f3a1;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (const [gx, gz, n] of GROVES) {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, rad = 3 + rand() * 6;
      const x = gx + Math.cos(a) * rad, z = gz + Math.sin(a) * rad;
      if (!B.free(x, z, 1.8) || B.hit(x, z, 1.8)) continue;
      // 幹コライダーだけ置き、樹冠は scenery.mjs の高品質プロシージャル樹木へ一本化
      B.add('log', x, 0, z, 0.56, 3.8 + rand() * 2.2, 0.56);
    }
  }
}

/** registerMap('frontier', buildFrontierMap) 用。builder は zombie-tps/js/map.js の内部関数。 */
export function buildFrontierMap(builder) {
  const B = builder(FRONTIER.half, FRONTIER.seed);
  B.reserve(-14, -8, 14, 20);
  buildHills(B);
  roadsAndTraces(B);
  overpass(B);
  waterTower(B);
  const ruinList = ruins(B);
  radioTower(B);
  groundcover(B);
  groves(B);
  boundary(B);
  // 外周の緑の豆腐（leaves の箱）を出さない。遠景は霞んだ廃墟シルエットだけにする。
  return B.done(
    { ground: 'grass', tint: 0x7f9a6a, k: 0.12, far: 'office', farTint: 0x9fb0bb },
    {
      playerStart: { ...FRONTIER.playerStart },
      backdrop: 'city',
      hills: FRONTIER.hills,
      pond: FRONTIER.pond,
      villageHouses: FRONTIER.villageHouses,
      ruins: ruinList.map((r) => ({
        id: r.id, kind: r.kind, name: r.name, x: r.x, z: r.z, w: r.w, d: r.d, height: r.height,
        entrance: r.entrance, loot: r.loot, ambush: r.ambush,
      })),
    },
  );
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
