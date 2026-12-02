// 中に入って探索できる廃墟ビル群（オフィス・店舗・アパート・倉庫）。
// Three.js 非依存の純データ。zombie-tps の map box 形式（AABB）をそのまま返す。
//
// 座標系：メートル、+Y 上、正面 +z。足元 y = 0。
// プレイヤーの当たり判定と段差（groundHeight / collideCircle の step=0.3）に合わせ、
// 階段は 1段 0.25m・奥行 0.62m。天井高は 3.4m 以上、入口開口は 2.4m 以上。
//
// 返り値：{ kind, name, x, z, w, d, height, entrance, boxes, loot, ambush, stats }

export const RUIN_KINDS = Object.freeze(['office', 'store', 'apartment', 'warehouse']);

const WALL = 0.4;
const RISE = 0.25;
const RUN = 0.62;
const FLOOR_H = 3.75;

const R = (o) => o;

function box(mat, x0, x1, y0, y1, z0, z1, opt = {}) {
  return { mat, minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1, collide: opt.collide !== false, ...opt };
}

/** 縦の壁（z 方向に伸びる） */
const wallZ = (m, x0, x1, y0, y1, z0, z1) => box(m, x0, x1, y0, y1, z0, z1);
/** 横の壁（x 方向に伸びる） */
const wallX = (m, x0, x1, y0, y1, z0, z1) => box(m, x0, x1, y0, y1, z0, z1);

const deco = (mat, x0, x1, y0, y1, z0, z1) => box(mat, x0, x1, y0, y1, z0, z1, { collide: false });

/** 上昇階段。x0..x1 の幅で z 方向へ。dir=+1 で +z 方向へ登る。 */
function stairs(out, { x0, x1, z, y0 = 0, steps, dir = 1, rise = RISE, run = RUN, mat = 'concrete' }) {
  for (let i = 0; i < steps; i++) {
    const za = z + dir * i * run, zb = z + dir * (i + 1) * run;
    const lo = Math.min(za, zb), hi = Math.max(za, zb);
    const top = y0 + rise * (i + 1);
    out.push(box(mat, x0, x1, y0, top, lo, hi, { walk: true }));
  }
}

/** 床スラブ。矩形から階段穴を抜く（穴は 1つ）。 */
function slab(out, { x0, x1, z0, z1, y, t = 0.2, hole = null, mat = 'concrete', tint = 0xd6cfbe }) {
  const top = y, bot = y - t;
  if (!hole) { out.push(box(mat, x0, x1, bot, top, z0, z1, { walk: true, tint })); return; }
  const [hx0, hx1, hz0, hz1] = hole;
  if (hz0 > z0) out.push(box(mat, x0, x1, bot, top, z0, hz0, { walk: true, tint }));
  if (hz1 < z1) out.push(box(mat, x0, x1, bot, top, hz1, z1, { walk: true, tint }));
  if (hx0 > x0) out.push(box(mat, x0, hx0, bot, top, Math.max(z0, hz0), Math.min(z1, hz1), { walk: true, tint }));
  if (hx1 < x1) out.push(box(mat, hx1, x1, bot, top, Math.max(z0, hz0), Math.min(z1, hz1), { walk: true, tint }));
}

/** 外周の手すり（細い箱を並べる） */
function railing(out, { x0, x1, z, y, h = 1.0, along = 'x' }) {
  if (along === 'x') {
    out.push(box('metal', x0, x1, y + h - 0.08, y + h, z - 0.05, z + 0.05, { collide: true, tint: 0x7d8488 }));
    for (let x = x0; x <= x1; x += 1.2) out.push(box('metal', x - 0.05, x + 0.05, y, y + h, z - 0.05, z + 0.05, { collide: false, tint: 0x7d8488 }));
  } else {
    out.push(box('metal', z - 0.05, z + 0.05, y + h - 0.08, y + h, x0, x1, { collide: true, tint: 0x7d8488 }));
  }
}

function windowBand(out, { x0, x1, y0, y1, z, mat = 'glass' }) {
  out.push(deco(mat, x0, x1, y0, y1, z - 0.03, z + 0.03));
  out.push(deco('dark', x0, x1, y0 - 0.06, y0, z - 0.06, z + 0.06));
  out.push(deco('dark', x0, x1, y1, y1 + 0.06, z - 0.06, z + 0.06));
}

function acUnit(out, x, y, z) {
  out.push(box('metal', x - 0.55, x + 0.55, y, y + 0.75, z - 0.4, z + 0.4, { collide: false, tint: 0x8a9296 }));
  out.push(deco('dark', x - 0.42, x + 0.42, y + 0.12, y + 0.62, z + 0.4, z + 0.44));
}

function vines(out, x0, x1, y0, y1, z) {
  let k = 0;
  for (let x = x0; x <= x1; x += 0.55) {
    const h = 0.4 + ((k++ * 37) % 7) / 10;
    out.push(deco('leaves', x - 0.22, x + 0.22, y1 - h, y1, z, z + 0.12, { tint: 0x6f9a55 }));
  }
}

function debris(out, x, z, n = 6) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.3, r = 0.4 + (i % 3) * 0.5;
    out.push(deco('concrete', x + Math.cos(a) * r - 0.25, x + Math.cos(a) * r + 0.25, 0, 0.18, z + Math.sin(a) * r - 0.2, z + Math.sin(a) * r + 0.2, { tint: 0x8b8880 }));
  }
}

/** 屋内の床・巾木・天井灯。地面の芝が室内に覗かないようにする。 */
function interiorFloor(out, X, Z, tint = 0xd7d0bf) {
  out.push(box('concrete', -X + WALL, X - WALL, 0, 0.06, -Z + WALL, Z - WALL, { walk: true, tint }));
  for (const [x0, x1, z0, z1] of [[-X + WALL, X - WALL, -Z + WALL, -Z + WALL + 0.1], [-X + WALL, X - WALL, Z - WALL - 0.1, Z - WALL],
    [-X + WALL, -X + WALL + 0.1, -Z + WALL, Z - WALL], [X - WALL - 0.1, X - WALL, -Z + WALL, Z - WALL]]) {
    out.push(deco('concrete', x0, x1, 0.06, 0.22, z0, z1, { tint: 0x6a655c }));
  }
}

function ceilingLamps(out, xs, zs, y) {
  for (const x of xs) for (const z of zs) {
    out.push(deco('light', x - 0.62, x + 0.62, y - 0.1, y - 0.02, z - 0.14, z + 0.14, { tint: 0xffd7a2 }));
    out.push(deco('dark', x - 0.72, x + 0.72, y - 0.02, y, z - 0.2, z + 0.2));
  }
}

/** 天井灯の中心座標（ベイク・光だまり用）。ceilingLamps と同じ引数で列挙する。 */
function lampCenters(xs, zs, y) {
  const out = [];
  for (const x of xs) for (const z of zs) out.push({ x, y: y - 0.06, z });
  return out;
}

/** 壁面の開口（世界座標の線分＋高さ帯）。屋内度の「最寄り開口」に使う。 */
const opening = (ax, az, bx, bz, y0, y1) => ({ ax, az, bx, bz, y0, y1 });

/** 外壁の窓（枠・見切り・割れたガラス）。 */
function windowUnit(out, x, y, z, w, h, opt = {}) {
  const glass = opt.glass ?? 0x5f7f8c;
  out.push(deco('dark', x - w / 2 - 0.06, x + w / 2 + 0.06, y - 0.06, y + h + 0.06, z - 0.07, z + 0.07));
  out.push(deco('glass', x - w / 2, x + w / 2, y, y + h, z - 0.05, z + 0.02, { tint: glass }));
  out.push(deco('dark', x - 0.05, x + 0.05, y, y + h, z - 0.06, z + 0.05));
  out.push(deco('metal', x - w / 2 - 0.14, x + w / 2 + 0.14, y - 0.14, y - 0.02, z - 0.02, z + 0.16, { tint: 0xb9b4a6 }));
  if (opt.broken) out.push(deco('glass', x + w * 0.1, x + w / 2, y + h * 0.35, y + h, z - 0.04, z + 0.01, { tint: 0x2b3238 }));
}

// ── 1. 廃墟オフィスビル（2階建て＋屋上） ──────────────
function office() {
  const w = 14, d = 11, out = [], loot = [];
  const X = w / 2, Z = d / 2, F = FLOOR_H, TOP = F * 2; // 7.5
  // 外壁
  out.push(wallX('concrete', -X, -1.6, 0, F, Z - WALL, Z));
  out.push(wallX('concrete', 1.6, X, 0, F, Z - WALL, Z));
  out.push(wallX('concrete', -1.6, 1.6, 2.6, F, Z - WALL, Z)); // 入口の鴨居
  out.push(wallX('concrete', -X, X, 0, TOP, -Z, -Z + WALL));
  out.push(wallZ('concrete', -X, -X + WALL, 0, TOP, -Z, Z));
  out.push(wallZ('concrete', X - WALL, X, 0, TOP, -Z, Z));
  interiorFloor(out, X, Z);
  ceilingLamps(out, [-4.2, 0, 4.2], [2.6, -2.4], F - 0.22);
  ceilingLamps(out, [-4.2, 0, 4.2], [2.6, -2.4], TOP - 0.22);
  // 1階のショーウィンドウ
  for (const [cx, broken] of [[-4.6, false], [4.6, true]]) windowUnit(out, cx, 1.15, Z + 0.005, 2.9, 1.4, { broken });
  // 2階の外壁（窓帯つき）
  out.push(wallX('concrete', -X, X, F, TOP, Z - WALL, Z));
  for (const [i, cx] of [-4.6, 0, 4.6].entries()) {
    windowUnit(out, cx, F + 0.95, Z + 0.005, 3.4, 1.4, { broken: i === 1, glass: 0x4e6d78 });
  }
  // 階スラブ
  slab(out, { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL, y: F, hole: [-6.4, -4.6, -4.9, 0.6] });
  slab(out, { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL, y: TOP, hole: [1.6, 3.4, -5.0, 0.3] });
  // 階段（1F→2F、2F→屋上）
  stairs(out, { x0: -6.3, x1: -4.7, z: -4.6, steps: 15, dir: 1 });
  stairs(out, { x0: 1.7, x1: 3.3, z: -4.9, y0: F, steps: 15, dir: 1 });
  // 屋上パラペット・空調・給水タンク
  for (const [x0, x1, z0, z1] of [[-X, X, -Z, -Z + 0.35], [-X, X, Z - 0.35, Z], [-X, -X + 0.35, -Z, Z], [X - 0.35, X, -Z, Z]]) {
    out.push(box('concrete', x0, x1, TOP, TOP + 0.85, z0, z1, { tint: 0x9a978d }));
  }
  acUnit(out, -2.6, TOP, -2.2); acUnit(out, -1.2, TOP, -2.2);
  out.push(box('metal', 3.8, 5.4, TOP, TOP + 1.5, 1.4, 3.0, { tint: 0x6f7c80 }));
  // エントランス庇・柱・看板
  out.push(deco('concrete', -2.6, 2.6, 2.55, 2.9, Z, Z + 1.7, { tint: 0xa39f93 }));
  for (const sx of [-2.2, 2.2]) out.push(box('concrete', sx - 0.14, sx + 0.14, 0, 2.55, Z + 1.35, Z + 1.63, { tint: 0x9c978c }));
  out.push(deco('metal', -1.9, 1.9, 3.05, 3.55, Z + 0.2, Z + 0.28, { tint: 0x8a5340 }));
  // 内部：受付・机・パーティション・残骸
  out.push(deco('metal', -4.6, -2.2, 0, 1.05, 3.4, 4.3, { tint: 0x7c6a52 }));
  for (const [x, z] of [[3.6, 3.2], [5.6, 3.2], [3.6, 0.6]]) {
    out.push(deco('plank', x - 1.0, x + 1.0, 0.72, 0.8, z - 0.55, z + 0.55, { tint: 0x8a7350 }));
    for (const sx of [-0.85, 0.85]) out.push(deco('metal', x + sx - 0.06, x + sx + 0.06, 0, 0.72, z - 0.5, z + 0.5, { tint: 0x59615c }));
  }
  out.push(box('concrete', 0.2, 5.8, F, F + 1.5, -1.2, -0.9, { tint: 0xb0aca1 })); // 2F 仕切り
  for (const [x, z] of [[-2.2, -3.2], [-3.4, -1.4], [2.2, -2.4]]) {
    out.push(deco('metal', x - 0.9, x + 0.9, F + 0.7, F + 0.78, z - 0.5, z + 0.5, { tint: 0x6f7a74 }));
  }
  debris(out, 4.4, 4.2, 7);
  vines(out, -X + 0.1, -2.0, 0.4, 3.0, -Z + 0.02);
  vines(out, -X + 0.1, -2.4, F + 0.3, F + 2.6, -Z + 0.02);
  loot.push({ id: 'office-lobby', label: 'ロビーの受付', x: -3.4, y: 0, z: 4.0 });
  loot.push({ id: 'office-2f', label: '2階のオフィス', x: 4.0, y: F, z: 1.4 });
  loot.push({ id: 'office-roof', label: '屋上の物置', x: -2.0, y: TOP, z: -2.6 });
  // 屋内ライティング用：開口・階高・灯具（見た目の寸法は変えない）
  const openings = [opening(-1.6, Z, 1.6, Z, 0, 2.6)];
  for (const cx of [-4.6, 4.6]) openings.push(opening(cx - 1.45, Z, cx + 1.45, Z, 1.15, 2.55));
  for (const cx of [-4.6, 0, 4.6]) openings.push(opening(cx - 1.7, Z, cx + 1.7, Z, F + 0.95, F + 2.35));
  return { kind: 'office', name: '廃墟オフィス', w, d, height: TOP + 1, out, loot,
    floors: [0, F], top: TOP, interior: { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL },
    openings, lamps: [...lampCenters([-4.2, 0, 4.2], [2.6, -2.4], F - 0.22), ...lampCenters([-4.2, 0, 4.2], [2.6, -2.4], TOP - 0.22)],
    entrance: { x: 0, z: Z, width: 3.2 } };
}

// ── 2. 廃墟コンビニ／店舗（1階＋屋上） ────────────────
function store() {
  const w = 12, d = 9, out = [], loot = [];
  const X = w / 2, Z = d / 2, H = 3.9;
  out.push(wallX('concrete', -X, -3.0, 0, H, Z - WALL, Z));
  out.push(wallX('concrete', 3.0, X, 0, H, Z - WALL, Z));
  out.push(wallX('concrete', -3.0, 3.0, 2.8, H, Z - WALL, Z)); // 店頭の鴨居
  out.push(wallX('concrete', -X, X, 0, H, -Z, -Z + WALL));
  out.push(wallZ('concrete', -X, -X + WALL, 0, H, -Z, Z));
  out.push(wallZ('concrete', X - WALL, X, 0, H, -Z, Z));
  interiorFloor(out, X, Z, 0xcfc8b6);
  ceilingLamps(out, [-3.2, 0, 3.2], [1.6, -2.2], H - 0.22);
  // 割れたショーウィンドウ枠
  for (let x = -3.0; x < 3.0; x += 1.0) {
    out.push(deco('glass', x + 0.04, x + 0.96, 0.35, 2.75, Z - 0.06, Z));
    out.push(deco('dark', x, x + 0.08, 0.3, 2.8, Z - 0.08, Z));
  }
  // 屋根スラブ＋パラペット（外階段の踊り場まで張り出す）
  out.push(box('concrete', -X, X + 1.6, H - 0.2, H, -Z, Z, { walk: true, tint: 0xd6cfbe }));
  for (const [x0, x1, z0, z1] of [[-X, X + 1.6, -Z, -Z + 0.3], [-X, X + 1.6, Z - 0.3, Z], [-X, -X + 0.3, -Z, Z]]) {
    out.push(box('concrete', x0, x1, H, H + 0.8, z0, z1, { tint: 0x9a978d }));
  }
  // 側面の外階段（右外側）→ 屋上
  stairs(out, { x0: X + 0.2, x1: X + 1.5, z: -Z + 0.6, steps: 16, dir: 1, mat: 'metal' });
  railing(out, { x0: X + 0.2, x1: X + 1.5, z: Z, y: H, along: 'x', h: 0.9 });
  // 傾いた看板・庇
  out.push(deco('metal', -2.4, 2.4, H + 0.9, H + 1.6, Z + 0.2, Z + 0.34, { tint: 0xc98c45, rx: 0.08 }));
  out.push(deco('metal', -3.4, 3.4, 2.95, 3.1, Z, Z + 1.1, { tint: 0x7d8488 }));
  // 陳列棚・レジ・バックヤード
  for (const z of [-2.2, -0.4, 1.4]) {
    out.push(box('plank', -4.8, -0.4, 0, 1.35, z - 0.35, z + 0.35, { tint: 0x8a7a58 }));
    for (const y of [0.4, 0.8, 1.15]) out.push(deco('metal', -4.75, -0.45, y, y + 0.04, z - 0.32, z + 0.32, { tint: 0x6f7a74 }));
  }
  out.push(box('metal', 1.4, 3.4, 0, 0.95, 0.6, 1.7, { tint: 0x7a6a52 }));
  out.push(wallZ('concrete', 2.4, 2.8, 0, H, -Z + WALL, -2.0));
  out.push(deco('glass', 2.6, 5.6, 1.4, 2.7, -Z + WALL + 0.02, -Z + WALL + 0.06));
  debris(out, -1.6, 3.0, 5);
  vines(out, -X + 0.1, -1.0, 0.4, 2.6, -Z + 0.02);
  loot.push({ id: 'store-shelf', label: '陳列棚の残骸', x: -2.6, y: 0, z: 0.5 });
  loot.push({ id: 'store-back', label: 'バックヤード', x: 4.2, y: 0, z: -2.6 });
  loot.push({ id: 'store-roof', label: '屋上の看板裏', x: 1.0, y: H, z: -2.2 });
  const openings = [opening(-3.0, Z, 3.0, Z, 0, 2.8), opening(2.6, -Z + WALL, 5.6, -Z + WALL, 1.4, 2.7)];
  return { kind: 'store', name: '廃墟コンビニ', w, d, height: H + 1.6, out, loot,
    floors: [0], top: H, interior: { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL },
    openings, lamps: lampCenters([-3.2, 0, 3.2], [1.6, -2.2], H - 0.22),
    entrance: { x: 0, z: Z, width: 6.0 } };
}

// ── 3. アパート／集合住宅跡（2階建て・ベランダ） ─────
function apartment() {
  const w = 13, d = 10, out = [], loot = [];
  const X = w / 2, Z = d / 2, F = 3.6, TOP = F * 2;
  out.push(wallX('concrete', -X, -1.4, 0, F, Z - WALL, Z));
  out.push(wallX('concrete', 1.4, X, 0, F, Z - WALL, Z));
  out.push(wallX('concrete', -1.4, 1.4, 2.6, F, Z - WALL, Z));
  out.push(wallX('concrete', -X, X, 0, TOP, -Z, -Z + WALL));
  out.push(wallZ('concrete', -X, -X + WALL, 0, TOP, -Z, Z));
  out.push(wallZ('concrete', X - WALL, X, 0, TOP, -Z, Z));
  out.push(wallX('concrete', -X, X, F, TOP, Z - WALL, Z));
  for (const [i, cx] of [-4.2, 0, 4.2].entries()) windowUnit(out, cx, F + 0.9, Z + 0.005, 2.4, 1.2, { broken: i === 2, glass: 0x54707a });
  for (const cx of [-4.2, 4.2]) windowUnit(out, cx, 1.1, Z + 0.005, 2.2, 1.2, { broken: cx < 0 });
  interiorFloor(out, X, Z, 0xd3c9b8);
  ceilingLamps(out, [-4.0, 1.6], [2.4, -2.6], F - 0.22);
  ceilingLamps(out, [-4.0, 1.6], [2.4, -2.6], TOP - 0.22);
  // 1F の間仕切り（2部屋＋廊下）
  out.push(wallZ('concrete', -1.2, -0.8, 0, F, -Z + WALL, 1.0));
  out.push(wallZ('concrete', 2.6, 3.0, 0, F, -Z + WALL, 1.0));
  out.push(wallX('concrete', -X + WALL, -0.8, 0, F, -1.4, -1.0));
  // 2F スラブ・階段・ベランダ
  slab(out, { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL, y: F, hole: [3.0, 4.8, -4.6, 1.0] });
  stairs(out, { x0: 3.1, x1: 4.7, z: -4.4, steps: 15, dir: 1, rise: F / 15 });
  slab(out, { x0: -X, x1: X, z0: Z, z1: Z + 1.7, y: F, t: 0.22 });
  railing(out, { x0: -X, x1: X, z: Z + 1.7, y: F, along: 'x', h: 1.0 });
  railing(out, { x0: -X, x1: -X + 0.05, z: Z, y: F, along: 'z', h: 1.0 });
  out.push(wallX('concrete', -X, X, TOP, TOP + 0.1, -Z, -Z + 0.3));
  // ベランダの物干し・植木
  out.push(deco('metal', -3.0, 2.6, F + 1.7, F + 1.74, Z + 1.5, Z + 1.56, { tint: 0x8a8f92 }));
  for (const x of [-5.2, -2.0, 3.4]) out.push(deco('leaves', x - 0.35, x + 0.35, F + 0.02, F + 0.55, Z + 0.7, Z + 1.3, { tint: 0x7fa45f }));
  // 室内の生活痕
  for (const [x, z, y] of [[-4.0, 2.6, 0], [-4.0, -3.0, 0], [4.6, 2.4, F], [-4.4, 2.2, F]]) {
    out.push(deco('plank', x - 1.1, x + 1.1, y + 0.18, y + 0.42, z - 0.75, z + 0.75, { tint: 0x7c5a3a }));
  }
  out.push(box('plank', -5.6, -3.2, F, F + 0.55, -3.6, -2.4, { tint: 0x6b4f33 }));
  vines(out, -X + 0.1, -3.0, 0.5, 3.0, -Z + 0.02);
  debris(out, 5.2, 3.4, 4);
  loot.push({ id: 'apartment-1f', label: '1階の部屋', x: -4.2, y: 0, z: -2.8 });
  loot.push({ id: 'apartment-2f', label: '2階の部屋', x: 4.4, y: F, z: 2.0 });
  const openings = [opening(-1.4, Z, 1.4, Z, 0, 2.6)];
  for (const cx of [-4.2, 4.2]) openings.push(opening(cx - 1.1, Z, cx + 1.1, Z, 1.1, 2.3));
  for (const cx of [-4.2, 0, 4.2]) openings.push(opening(cx - 1.2, Z, cx + 1.2, Z, F + 0.9, F + 2.1));
  return { kind: 'apartment', name: '集合住宅跡', w, d: d + 1.7, height: TOP + 0.2, out, loot,
    floors: [0, F], top: TOP, interior: { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL },
    openings, lamps: [...lampCenters([-4.0, 1.6], [2.4, -2.6], F - 0.22), ...lampCenters([-4.0, 1.6], [2.4, -2.6], TOP - 0.22)],
    entrance: { x: 0, z: Z, width: 2.8 } };
}

// ── 4. 廃墟ガレージ／倉庫（大空間＋中2階ロフト） ─────
function warehouse() {
  const w = 16, d = 12, out = [], loot = [];
  const X = w / 2, Z = d / 2, H = 7.2, LOFT = 2.7;
  out.push(wallX('metal', -X, -2.5, 0, H, Z - WALL, Z));
  out.push(wallX('metal', 2.5, X, 0, H, Z - WALL, Z));
  out.push(wallX('metal', -2.5, 2.5, 2.8, H, Z - WALL, Z)); // シャッターの鴨居
  out.push(wallX('metal', -X, X, 0, H, -Z, -Z + WALL));
  out.push(wallZ('metal', -X, -X + WALL, 0, H, -Z, Z));
  out.push(wallZ('metal', X - WALL, X, 0, H, -Z, Z));
  // 半開きシャッター（人が通れる高さ 1.9m まで）。頭上は開いている。
  for (let y = 1.9; y < 2.8; y += 0.22) out.push(deco('metal', -2.5, 2.5, y, y + 0.18, Z - 0.12, Z + 0.02, { tint: 0x8f8a80 }));
  out.push(deco('dark', -2.5, 2.5, 1.86, 1.9, Z - 0.12, Z + 0.03));
  // 鉄骨柱・梁
  for (const x of [-5.4, 0, 5.4]) for (const z of [-3.4, 2.4]) {
    out.push(box('metal', x - 0.16, x + 0.16, 0, H, z - 0.16, z + 0.16, { tint: 0x6f5a48 }));
  }
  for (const z of [-3.4, 2.4]) out.push(deco('metal', -X + WALL, X - WALL, H - 0.55, H - 0.3, z - 0.14, z + 0.14, { tint: 0x6f5a48 }));
  // 中2階ロフト（奥 1/3）＋手すり＋上り階段
  out.push(box('metal', -X + WALL, X - WALL, LOFT - 0.18, LOFT, -Z + WALL, -1.6, { walk: true, tint: 0x9c9384 }));
  railing(out, { x0: -X + WALL, x1: X - WALL, z: -1.6, y: LOFT, h: 0.95, along: 'x' });
  stairs(out, { x0: 5.6, x1: 7.2, z: -1.4, steps: 11, dir: -1, rise: LOFT / 11, mat: 'metal' });
  // 屋根
  out.push(box('metal', -X, X, H, H + 0.2, -Z, Z, { tint: 0x7c7266 }));
  interiorFloor(out, X, Z, 0xc9c2b2);
  ceilingLamps(out, [-4.6, 0, 4.6], [2.0, -1.0], H - 0.3);
  // 高窓（明かり取り）と壁の波板の継ぎ目
  for (const side of [-1, 1]) {
    for (let x = -6.4; x <= 6.4; x += 2.2) {
      out.push(deco('glass', x - 0.85, x + 0.85, 4.6, 5.9, side < 0 ? -Z + 0.02 : Z - 0.06, side < 0 ? -Z + 0.06 : Z - 0.02, { tint: 0x6f8a92 }));
    }
  }
  for (let x = -X + 1; x < X; x += 1.4) {
    out.push(deco('dark', x - 0.02, x + 0.02, 0.1, H, Z - 0.04, Z + 0.01));
  }
  // 内部：木箱・整備ピット・棚
  for (const [x, z, n] of [[-4.6, 1.0, 2], [-3.4, 1.2, 1], [3.8, 0.4, 2], [4.6, 1.4, 1], [-1.0, -2.2, 2]]) {
    for (let i = 0; i < n; i++) out.push(box('crate', x - 0.55, x + 0.55, i, i + 1, z - 0.55, z + 0.55));
  }
  out.push(box('dark', 0.2, 2.4, 0, 0.02, 0.2, 2.6, { collide: false }));
  out.push(deco('metal', -X + 0.8, -X + 2.6, 0.6, 1.7, -Z + 0.8, -Z + 1.4, { tint: 0x6f7a74 }));
  vines(out, -X + 0.1, -2.0, 0.5, 3.2, -Z + 0.02);
  debris(out, -5.8, 3.6, 6);
  loot.push({ id: 'warehouse-floor', label: '整備ピットの脇', x: 1.4, y: 0, z: 1.4 });
  loot.push({ id: 'warehouse-loft', label: '中2階のロフト', x: -2.6, y: LOFT, z: -3.2 });
  const openings = [opening(-2.5, Z, 2.5, Z, 0, 1.9)];
  for (const side of [-1, 1]) for (let x = -6.4; x <= 6.4; x += 2.2) {
    openings.push(opening(x - 0.85, side * Z, x + 0.85, side * Z, 4.6, 5.9));
  }
  return { kind: 'warehouse', name: '廃墟倉庫', w, d, height: H + 0.2, out, loot,
    floors: [0], top: H, interior: { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL },
    openings, lamps: lampCenters([-4.6, 0, 4.6], [2.0, -1.0], H - 0.3),
    entrance: { x: 0, z: Z, width: 5.0 } };
}

const BUILDERS = { office, store, apartment, warehouse };

/**
 * 廃墟を指定位置へ建設する。
 * @param {string} kind
 * @param {{x?:number,z?:number,seed?:number}} [opt]
 */
export function buildRuin(kind, opt = {}) {
  const id = RUIN_KINDS.includes(kind) ? kind : 'office';
  const x = Number.isFinite(opt.x) ? opt.x : 0;
  const z = Number.isFinite(opt.z) ? opt.z : 0;
  const base = BUILDERS[id]();
  const boxes = base.out.map((b) => ({
    ...b,
    minX: b.minX + x, maxX: b.maxX + x, minZ: b.minZ + z, maxZ: b.maxZ + z,
  }));
  const loot = base.loot.map((p) => ({ ...p, x: p.x + x, z: p.z + z, taken: false, ready: 0 }));
  const entrance = { x: base.entrance.x + x, z: base.entrance.z + z, width: base.entrance.width };
  const openings = (base.openings ?? []).map((o) => ({
    ...o, ax: o.ax + x, az: o.az + z, bx: o.bx + x, bz: o.bz + z,
  }));
  const lamps = (base.lamps ?? []).map((l) => ({ x: l.x + x, y: l.y, z: l.z + z }));
  const interior = base.interior
    ? { x0: base.interior.x0 + x, x1: base.interior.x1 + x, z0: base.interior.z0 + z, z1: base.interior.z1 + z }
    : null;
  const ambush = [
    { x: entrance.x - base.entrance.width * 0.55, z: entrance.z + 3.2 },
    { x: entrance.x + base.entrance.width * 0.55, z: entrance.z + 3.2 },
  ];
  return {
    id: `${id}@${Math.round(x)},${Math.round(z)}`,
    kind: id, name: base.name, x, z, w: base.w, d: base.d, height: base.height,
    entrance, boxes, loot, ambush,
    floors: base.floors, top: base.top, interior, openings, lamps,
    stats: { parts: boxes.length, colliders: boxes.filter((b) => b.collide).length, loot: loot.length },
  };
}

/** frontier に置く4棟の配置（互いに40m以上、主要ランドマークとも40m以上）。 */
export const RUIN_SITES = Object.freeze([
  Object.freeze({ kind: 'office', x: 44, z: 40 }),
  Object.freeze({ kind: 'store', x: 6, z: 56 }),
  Object.freeze({ kind: 'apartment', x: 66, z: -2 }),
  Object.freeze({ kind: 'warehouse', x: -72, z: -6 }),
]);

export function buildAllRuins(sites = RUIN_SITES) {
  return sites.map((s, i) => buildRuin(s.kind, { ...s, seed: i + 1 }));
}
