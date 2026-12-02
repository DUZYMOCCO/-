// 境界街の広大フィールド（半幅108m ≒ 216m四方）。
// zombie-tps の公式拡張口 registerMap('frontier', buildFrontierMap) から呼ばれる純データ生成で、
// Three.js には触れない。返すのは { boxes, spawns, lamps, playerStart, half, theme }。
//
// 設計の狙い（ART_DIRECTION / art_reference）：
// - 灰色の囲い壁を作らず、草・旧国道・点在するランドマークだけの開けた大地にする。
// - 目印は「崩れた高架」「給水塔」「廃墟の島」「無線塔」。どれも遠くから輪郭で分かる。
// - 木箱・土嚢・仕切り壁のような視界を塞ぐ小物を置かない。文明の痕跡は廃車・標識・ひびだけ。

export const FRONTIER = Object.freeze({
  half: 108,
  seed: 2026,
  playerStart: Object.freeze({ x: 0, z: 6, yaw: 0 }),
  // 主要ランドマーク。間隔は 40m 以上（テストで保証）。
  landmarks: Object.freeze([
    Object.freeze({ id: 'overpass', kind: 'overpass', x: -34, z: -40, radius: 16 }),
    Object.freeze({ id: 'watertower', kind: 'watertower', x: 48, z: -46, radius: 11 }),
    Object.freeze({ id: 'ruins', kind: 'ruins', x: 40, z: 42, radius: 15 }),
    Object.freeze({ id: 'radio', kind: 'radio', x: -46, z: 28, radius: 9 }),
  ]),
  roads: Object.freeze([
    Object.freeze({ axis: 'z', at: -7, width: 10 }),
    Object.freeze({ axis: 'x', at: 26, width: 8 }),
  ]),
});

const lm = (id) => FRONTIER.landmarks.find((l) => l.id === id);

// ── 崩れた高架橋 ─────────────────────────────────────
function overpass(B) {
  const { add, deco } = B;
  const { x, z } = lm('overpass');
  // 橋脚（くぐれる高さ 6.6m）
  for (const dx of [-11.5, -4, 5.5, 12]) {
    add('concrete', x + dx, 0, z, 1.9, 6.6, 2.6, { tint: 0x9c9a90 });
    deco('concrete', x + dx, 6.0, z, 2.6, 0.5, 3.2, { tint: 0x8b8880 });
  }
  // 桁。中央の一径間は落ちて欠けている。
  add('concrete', x - 7.7, 6.6, z, 10.2, 1.15, 9.2, { tint: 0xa4a29a });
  add('concrete', x + 8.8, 6.6, z, 8.6, 1.15, 9.2, { tint: 0x9b998f });
  deco('concrete', x - 7.7, 7.75, z - 4.3, 10.2, 0.8, 0.35, { tint: 0x8d8b83 });
  deco('concrete', x + 8.8, 7.75, z - 4.3, 8.6, 0.8, 0.35, { tint: 0x8d8b83 });
  deco('road', x - 7.7, 7.72, z, 9.6, 0.06, 8.2);
  deco('road', x + 8.8, 7.72, z, 8.0, 0.06, 8.2);
  // 落ちた桁と瓦礫（低く、通り道は空ける）
  deco('concrete', x + 1.2, 0, z + 6.2, 8.4, 0.9, 3.2, { tint: 0x8f8d85, rz: 0.09 });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.1;
    deco('concrete', x - 3 + Math.cos(a) * 5.2, 0, z + 1.4 + Math.sin(a) * 3.4, 1.1 + (i % 3) * 0.5, 0.55, 0.9, { tint: 0x87857d });
  }
  // ツタと若木（通り抜けの邪魔をしない位置）
  for (const [dx, dz, w] of [[-9.5, -4.4, 2.4], [-2.0, -4.4, 3.2], [6.0, -4.4, 2.0]]) {
    deco('leaves', x + dx, 5.1, z + dz, w, 2.6, 0.6, { tint: 0x6f9a55 });
    deco('leaves', x + dx, 7.9, z + dz, w * 0.7, 0.7, 0.9, { tint: 0x83a862 });
  }
  B.tree(x + 13.5, z - 5.4, 4.6, 0x8fb06a);
  B.pine(x - 14.5, z + 5.0, 5.2);
}

// ── 給水塔と松の丘 ──────────────────────────────────
function waterTower(B) {
  const { add, deco } = B;
  const { x, z } = lm('watertower');
  for (const dx of [-2.5, 2.5]) for (const dz of [-2.5, 2.5]) {
    add('metal', x + dx, 0, z + dz, 0.45, 9.4, 0.45, { tint: 0x7d4432 });
  }
  for (const y of [3.4, 6.6]) {
    deco('metal', x, y, z - 2.5, 5.4, 0.16, 0.16, { tint: 0x8a5340 });
    deco('metal', x, y, z + 2.5, 5.4, 0.16, 0.16, { tint: 0x8a5340 });
    deco('metal', x - 2.5, y, z, 0.16, 0.16, 5.4, { tint: 0x8a5340 });
    deco('metal', x + 2.5, y, z, 0.16, 0.16, 5.4, { tint: 0x8a5340 });
  }
  add('metal', x, 9.4, z, 7.4, 1.5, 7.4, { tint: 0x425456 });
  add('metal', x, 10.9, z, 7.0, 4.4, 7.0, { tint: 0xa65236 });
  deco('metal', x, 12.1, z, 7.1, 0.35, 7.1, { tint: 0xd8cfc2 });
  deco('metal', x, 15.6, z, 6.2, 1.1, 6.2, { tint: 0x536e70 });
  deco('metal', x + 3.55, 12.4, z, 0.22, 3.6, 0.22, { tint: 0x8a5340 });
  for (let i = 0; i < 6; i++) {
    const a = -0.9 + i * 0.36;
    B.pine(x + Math.cos(a) * 9.5, z + Math.sin(a) * 9.5, 4.6 + (i % 3) * 0.9, 0x9cc890);
  }
}

// ── 緑に侵食された廃墟の島 ──────────────────────────
function ruinCluster(B) {
  const { add, deco } = B;
  const { x, z } = lm('ruins');
  const blocks = [
    { dx: 0, dz: 0, w: 9.5, d: 8.5, h: 12.5, tint: 0x9d9b91 },
    { dx: 9.4, dz: 5.6, w: 7.2, d: 7.6, h: 8.2, tint: 0xa8a49a },
    { dx: -7.4, dz: 7.2, w: 8.0, d: 6.4, h: 5.4, tint: 0x928f86 },
  ];
  for (const b of blocks) {
    const bx = x + b.dx, bz = z + b.dz;
    add('concrete', bx, 0, bz, b.w, b.h, b.d, { tint: b.tint });
    deco('concrete', bx, b.h, bz, b.w + 0.3, 0.4, b.d + 0.3, { tint: 0x8a8880 });
    // 窓（暗い穴＋暖かい残り灯1つ）
    for (let row = 2.4; row < b.h - 1.2; row += 3.0) {
      for (let col = -0.3; col <= 0.3; col += 0.3) {
        deco('dark', bx + col * b.w, row, bz - b.d / 2 - 0.02, b.w * 0.16, 1.1, 0.08);
      }
    }
    deco('light', bx + b.w * 0.22, b.h * 0.45, bz - b.d / 2 - 0.05, 0.5, 0.7, 0.06, { tint: 0xe8ba83 });
    // 壁を這うツタ
    for (const side of [-1, 1]) {
      deco('leaves', bx + side * (b.w / 2 + 0.02), b.h * 0.5, bz - b.d * 0.2, 0.35, b.h * 0.55, b.d * 0.42, { tint: 0x5f8b4c });
    }
    deco('leaves', bx, b.h + 0.5, bz, b.w * 0.6, 0.7, b.d * 0.5, { tint: 0x6f9a55 });
  }
  B.tree(x - 11, z - 3, 5.2, 0x8fb06a);
  B.pine(x + 12.4, z - 6.2, 5.6);
}

// ── 無線塔（遠方からの目印）────────────────────────
function radioTower(B) {
  const { add, deco } = B;
  const { x, z } = lm('radio');
  add('concrete', x, 0, z, 3.4, 0.4, 3.4, { tint: 0x8f8d85 });
  for (let i = 0; i < 8; i++) {
    const w = 1.5 - i * 0.15;
    deco('metal', x, i * 3.0 + 0.4, z, w, 3.0, w, { tint: i % 2 ? 0xa65236 : 0xd8cfc2 });
    deco('metal', x, i * 3.0 + 2.0, z, w + 1.0, 0.12, 0.12, { tint: 0x7d4432 });
  }
  deco('light', x, 24.8, z, 0.5, 0.5, 0.5, { tint: 0xffb060 });
  B.lamp(x + 3.2, z + 2.6);
  for (let i = 0; i < 4; i++) B.pine(x - 8 - i * 3.4, z + 6.5 - i * 1.2, 4.4 + (i % 2) * 0.8);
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
  // 傾いた標識とガードレールの欠片
  for (const [x, z, rz] of [[-2.2, -30, 0.22], [3.4, 52, -0.3], [-13.6, 74, 0.14]]) {
    add('metal', x, 0, z, 0.18, 3.0, 0.18, { tint: 0x8b8880 });
    deco('metal', x, 2.5, z, 1.5, 0.75, 0.12, { tint: 0x7d8c72, rz });
  }
  // 苔と野花に埋もれた廃車
  for (const [x, z, along, tint] of [[16, -20, 'x', 0x6b7f78], [-34, 12, 'z', 0x8a6a52], [40, 12, 'x', 0x5d6f6a], [-22, -76, 'z', 0x7a5a4a]]) {
    B.car(x, z, along, tint);
    deco('leaves', x, 0.5, z, 3.6, 0.5, 1.8, { tint: 0x6f9a55 });
  }
}

// ── 野草・低木（足元だけ。視界と歩行を妨げない）──────
function groundcover(B) {
  const { deco } = B;
  const H = FRONTIER.half;
  let seed = 0x2f81c7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const tuft = (x, z, s) => deco('leaves', x, 0.12, z, s, 0.26, s * 0.8, { tint: rand() < 0.4 ? 0x8fae63 : 0x6f9a55 });
  for (let a = -H + 6; a < H - 6; a += 5.5) {
    for (const side of [-1, 1]) {
      if (rand() < 0.55) continue;
      const x = -7 + side * (5.4 + rand() * 1.6);
      tuft(x, a + rand() * 2, 0.7 + rand() * 0.8);
    }
  }
  for (const m of FRONTIER.landmarks) {
    for (let i = 0; i < 10; i++) {
      const a = rand() * Math.PI * 2, r = m.radius * (0.55 + rand() * 0.55);
      tuft(m.x + Math.cos(a) * r, m.z + Math.sin(a) * r, 0.8 + rand() * 0.9);
    }
  }
  for (let i = 0; i < 150; i++) {
    const x = (rand() * 2 - 1) * (H - 8), z = (rand() * 2 - 1) * (H - 8);
    if (Math.abs(x + 7) < 7) continue;
    if (B.hit(x, z, 0.6)) continue;
    tuft(x, z, 0.7 + rand() * 0.9);
  }
}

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
      B.pine(x, z, 4.4 + rand() * 2.4, i % 3 ? 0x9cc890 : 0x86a878);
    }
  }
}

/** registerMap('frontier', buildFrontierMap) 用。builder は zombie-tps/js/map.js の内部関数。 */
export function buildFrontierMap(builder) {
  const B = builder(FRONTIER.half, FRONTIER.seed);
  B.reserve(-14, -8, 14, 20);
  roadsAndTraces(B);
  overpass(B);
  waterTower(B);
  ruinCluster(B);
  radioTower(B);
  groundcover(B);
  groves(B);
  boundary(B);
  return B.done(
    { ground: 'grass', tint: 0x7f9a6a, k: 0.12, far: 'forest', farTint: 0x9aa8a0 },
    { playerStart: { ...FRONTIER.playerStart }, backdrop: 'forest' },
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
    if (!b.collide || b.barrier) continue;
    covered += (b.maxX - b.minX) * (b.maxZ - b.minZ);
  }
  return Math.max(0, 1 - covered / ((half * 2) ** 2));
}
