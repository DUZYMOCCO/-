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
const RUN = 0.46;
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

function debris(out, x, z, n = 6, y = 0) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.3, r = 0.4 + (i % 3) * 0.5;
    out.push(deco('concrete', x + Math.cos(a) * r - 0.25, x + Math.cos(a) * r + 0.25, y, y + 0.18, z + Math.sin(a) * r - 0.2, z + Math.sin(a) * r + 0.2, { tint: 0x8b8880 }));
  }
}

/** 事務デスク＋モニター＋椅子（倒れた椅子オプションあり） */
function officeDesk(out, x, y, z, opt = {}) {
  out.push(deco('plank', x - 0.8, x + 0.8, y + 0.70, y + 0.77, z - 0.42, z + 0.42, { tint: opt.tint ?? 0x8a7350 }));
  out.push(deco('metal', x - 0.72, x + 0.72, y, y + 0.70, z - 0.34, z + 0.34, { tint: 0x59615c }));
  if (opt.pc !== false) out.push(deco('dark', x - 0.26, x + 0.22, y + 0.77, y + 1.12, z - 0.14, z + 0.06));
  const cz = z + (opt.chairDir ?? 0.68);
  if (opt.tipped) {
    out.push(deco('metal', x - 0.25, x + 0.32, y + 0.02, y + 0.42, cz - 0.24, cz + 0.24, { tint: 0x454d52 }));
  } else {
    out.push(deco('metal', x - 0.22, x + 0.22, y + 0.38, y + 0.84, cz - 0.20, cz + 0.22, { tint: 0x4b565c }));
  }
}

/** 書類棚・本棚・ロッカー（壁際用） */
function cabinet(out, x, y, z, w = 1.2, h = 1.8, d = 0.46, tint = 0x6c7572) {
  out.push(deco('metal', x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, { tint }));
  out.push(deco('dark', x - w / 2 + 0.08, x + w / 2 - 0.08, y + h * 0.48, y + h * 0.52, z - d / 2 - 0.02, z + d / 2 + 0.02));
}

/** ベッド（木枠＋布団＋枕） */
function bedUnit(out, x, y, z, alongX = true, blanket = 0x58717a) {
  const hw = alongX ? 1.05 : 0.65, hd = alongX ? 0.65 : 1.05;
  out.push(deco('plank', x - hw, x + hw, y, y + 0.28, z - hd, z + hd, { tint: 0x725438 }));
  out.push(deco('cloth', x - hw + 0.08, x + hw - 0.08, y + 0.28, y + 0.46, z - hd + 0.08, z + hd - 0.08, { tint: blanket }));
  if (alongX) out.push(deco('cloth', x - hw + 0.12, x - hw + 0.46, y + 0.46, y + 0.58, z - 0.38, z + 0.38, { tint: 0xd8cfc0 }));
  else out.push(deco('cloth', x - 0.38, x + 0.38, y + 0.46, y + 0.58, z - hd + 0.12, z - hd + 0.46, { tint: 0xd8cfc0 }));
}

/** 積み上げた木箱・段ボールの山 */
function cratePile(out, x, y, z, tint = 0x8b6e4b) {
  out.push(deco('plank', x - 0.48, x + 0.48, y, y + 0.72, z - 0.42, z + 0.42, { tint }));
  out.push(deco('plank', x + 0.42, x + 1.08, y, y + 0.54, z - 0.26, z + 0.38, { tint: 0x9c825d }));
  out.push(deco('plank', x - 0.28, x + 0.36, y + 0.72, y + 1.24, z - 0.26, z + 0.28, { tint: 0x7d6242 }));
}

/** 錆びたドラム缶（2本組） */
function drumPair(out, x, y, z, tintA = 0x8e4a38, tintB = 0x4d6870) {
  out.push(deco('metal', x - 0.30, x + 0.30, y, y + 0.92, z - 0.30, z + 0.30, { tint: tintA }));
  out.push(deco('metal', x + 0.36, x + 0.96, y, y + 0.92, z - 0.16, z + 0.44, { tint: tintB }));
}

/** 枯れた観葉植物の鉢 */
function pottedPlant(out, x, y, z) {
  out.push(deco('concrete', x - 0.22, x + 0.22, y, y + 0.36, z - 0.22, z + 0.22, { tint: 0x8a5b44 }));
  out.push(deco('leaves', x - 0.32, x + 0.32, y + 0.36, y + 0.95, z - 0.32, z + 0.32, { tint: 0x5c7c48 }));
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
  // 階スラブ（昇り口・降り口に 1.4m+ の広い踊り場を確保）
  slab(out, { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL, y: F, hole: [-6.4, -4.6, -3.5, 3.8] });
  slab(out, { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL, y: TOP, hole: [1.6, 3.4, -3.5, 3.8] });
  // 階段（1F→2F、2F→屋上。各 15段×0.46m = 6.9m で z=-3.2..+3.7）
  stairs(out, { x0: -6.3, x1: -4.7, z: -3.2, steps: 15, dir: 1 });
  stairs(out, { x0: 1.7, x1: 3.3, z: -3.2, y0: F, steps: 15, dir: 1 });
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
  // 1F 内部：受付カウンター・待合ソファ・事務デスク群・書類棚・観葉植物・段ボール
  out.push(deco('metal', -4.2, -1.8, 0, 1.05, 3.4, 4.3, { tint: 0x7c6a52 }));
  out.push(deco('dark', -3.3, -2.6, 1.05, 1.42, 3.6, 3.85)); // 受付モニター
  // ロビー待合ソファ＆ローテーブル
  out.push(deco('cloth', -2.8, -0.4, 0, 0.45, -4.6, -3.7, { tint: 0x5c6d63 }));
  out.push(deco('cloth', -2.8, -0.4, 0.45, 0.92, -4.6, -4.35, { tint: 0x526259 }));
  out.push(deco('plank', -2.2, -1.0, 0, 0.36, -3.2, -2.5, { tint: 0x7d6245 }));
  officeDesk(out, 3.2, 0, 2.8, { chairDir: -0.68 });
  officeDesk(out, 5.2, 0, 2.8, { chairDir: -0.68, tipped: true });
  officeDesk(out, 3.2, 0, -0.8, { chairDir: 0.68 });
  officeDesk(out, 5.2, 0, -0.8, { chairDir: 0.68, pc: false });
  cabinet(out, 6.2, 0, -3.4, 0.5, 1.9, 1.6, 0x6b7470);
  cabinet(out, 3.2, 0, -4.75, 1.8, 1.85, 0.48, 0x727874);
  cratePile(out, 0.6, 0, -4.2);
  pottedPlant(out, -1.8, 0, 4.5);
  pottedPlant(out, 1.8, 0, 4.5);
  // 2F 内部：間仕切り（階段と干渉しない位置）・会議テーブル・デスク群・棚・ホワイトボード
  out.push(box('concrete', -3.6, 0.6, F, F + 1.6, -0.8, -0.5, { tint: 0xb0aca1 }));
  officeDesk(out, -2.4, F, -3.2, { chairDir: 0.68, tint: 0x737d77 });
  officeDesk(out, -0.2, F, -3.2, { chairDir: 0.68, tipped: true, tint: 0x737d77 });
  officeDesk(out, -2.4, F, 2.2, { chairDir: -0.68 });
  officeDesk(out, 4.8, F, 2.2, { chairDir: -0.68 });
  officeDesk(out, 4.8, F, -1.6, { chairDir: 0.68, tipped: true });
  cabinet(out, 6.2, F, -3.4, 0.5, 1.9, 1.8, 0x6b7470);
  cabinet(out, -6.2, F, 4.5, 1.6, 1.6, 0.48, 0x6d7572);
  out.push(deco('concrete', -3.4, -0.8, F + 1.0, F + 2.1, -Z + WALL + 0.04, -Z + WALL + 0.1, { tint: 0xe2dfd4 })); // ホワイトボード
  cratePile(out, 4.6, F, -4.1);
  debris(out, 4.4, 4.2, 5, 0);
  debris(out, -1.0, 3.8, 4, F);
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
  // 屋根スラブ（本体のみ）＋外階段の着地踊り場（階段の頭上は吹き抜けにして登れるようにする）
  out.push(box('concrete', -X, X, H - 0.2, H, -Z, Z, { walk: true, tint: 0xd6cfbe }));
  out.push(box('concrete', X, X + 1.6, H - 0.2, H, 2.8, Z, { walk: true, tint: 0xd6cfbe }));
  for (const [x0, x1, z0, z1] of [[-X, X, -Z, -Z + 0.3], [-X, X, Z - 0.3, Z], [-X, -X + 0.3, -Z, Z]]) {
    out.push(box('concrete', x0, x1, H, H + 0.8, z0, z1, { tint: 0x9a978d }));
  }
  // 側面の外階段（右外側・幅1.6m）→ 屋上（16段×0.44m=7.04m、z=-4.2..+2.84 で踊り場にピッタリ着地）
  stairs(out, { x0: X, x1: X + 1.6, z: -Z + 0.3, steps: 16, dir: 1, run: 0.44, rise: H / 16, mat: 'metal' });
  railing(out, { x0: X, x1: X + 1.6, z: Z, y: H, along: 'x', h: 0.9 });
  // 傾いた看板・庇
  out.push(deco('metal', -2.4, 2.4, H + 0.9, H + 1.6, Z + 0.2, Z + 0.34, { tint: 0xc98c45, rx: 0.08 }));
  out.push(deco('metal', -3.4, 3.4, 2.95, 3.1, Z, Z + 1.1, { tint: 0x7d8488 }));
  // 陳列棚＋商品パッケージ・冷蔵飲料ケース・レジスター・バックヤード段ボール
  const packColors = [0xc25444, 0x4c809a, 0xd4a94e, 0x5c8c58, 0xc9c2b2];
  let pi = 0;
  for (const z of [-2.2, -0.4, 1.4]) {
    out.push(box('plank', -4.8, -0.6, 0, 1.35, z - 0.32, z + 0.32, { tint: 0x8a7a58 }));
    for (const y of [0.65, 1.35]) {
      for (const px of [-4.2, -2.7, -1.2]) {
        out.push(deco('metal', px - 0.22, px + 0.22, y, y + 0.24, z - 0.18, z + 0.18, { tint: packColors[(pi++) % packColors.length] }));
      }
    }
  }
  // 奥壁の冷蔵飲料ケース
  out.push(deco('metal', -5.2, 1.8, 0, 2.1, -Z + WALL + 0.04, -Z + WALL + 0.62, { tint: 0x738286 }));
  out.push(deco('glass', -5.0, 1.6, 0.35, 1.95, -Z + WALL + 0.58, -Z + WALL + 0.65, { tint: 0x6ea0ad }));
  // レジカウンター＋レジスター＋雑誌ラック
  out.push(box('metal', 1.4, 3.6, 0, 0.95, 0.6, 1.7, { tint: 0x7a6a52 }));
  out.push(deco('dark', 2.0, 2.65, 0.95, 1.32, 0.85, 1.35)); // レジスター
  out.push(deco('plank', 4.6, 5.45, 0, 1.15, 2.0, 3.7, { tint: 0x8a7052 })); // 雑誌ラック
  out.push(wallZ('concrete', 2.4, 2.8, 0, H, -Z + WALL, -2.0));
  out.push(deco('glass', 2.6, 5.6, 1.4, 2.7, -Z + WALL + 0.02, -Z + WALL + 0.06));
  cratePile(out, 4.2, 0, -3.2);
  cratePile(out, 3.2, 0, -1.6, 0x9c825d);
  debris(out, -1.6, 3.0, 5, 0);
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
  // 1F の間仕切り（左部屋を区切りつつ、右の階段昇り口 z=-4.6..-3.0 は完全に開放！）
  out.push(wallZ('concrete', -1.2, -0.8, 0, F, -Z + WALL, 0.6));
  out.push(wallZ('concrete', 2.6, 3.0, 0, F, -1.6, 1.4));
  out.push(wallX('concrete', -X + WALL, -2.6, 0, F, -1.4, -1.0)); // 奥部屋へのドア開口あり
  // 2F スラブ・階段・ベランダ（階段は z=-3.0..+3.6 で昇り口 1.6m・降り口 1.0m 確保）
  slab(out, { x0: -X + WALL, x1: X - WALL, z0: -Z + WALL, z1: Z - WALL, y: F, hole: [3.4, 5.4, -3.2, 3.7] });
  stairs(out, { x0: 3.5, x1: 5.3, z: -3.0, steps: 15, dir: 1, run: 0.44, rise: F / 15 });
  slab(out, { x0: -X, x1: X, z0: Z, z1: Z + 1.7, y: F, t: 0.22 });
  railing(out, { x0: -X, x1: X, z: Z + 1.7, y: F, along: 'x', h: 1.0 });
  railing(out, { x0: -X, x1: -X + 0.05, z: Z, y: F, along: 'z', h: 1.0 });
  out.push(wallX('concrete', -X, X, TOP, TOP + 0.1, -Z, -Z + 0.3));
  // ベランダの物干し・植木
  out.push(deco('metal', -3.0, 2.6, F + 1.7, F + 1.74, Z + 1.5, Z + 1.56, { tint: 0x8a8f92 }));
  for (const x of [-5.2, -2.0, 3.4]) out.push(deco('leaves', x - 0.35, x + 0.35, F + 0.02, F + 0.55, Z + 0.7, Z + 1.3, { tint: 0x7fa45f }));
  // 1F 室内の生活家具（ベッド・ちゃぶ台・テレビ台・本棚・キッチン・冷蔵庫・荷物）
  bedUnit(out, -4.6, 0, -3.4, true, 0x5c727a);
  bedUnit(out, -4.6, 0, 2.6, true, 0x7a5c54);
  out.push(deco('plank', -3.2, -1.8, 0, 0.38, 0.6, 1.7, { tint: 0x7c5a3a })); // ちゃぶ台
  cabinet(out, -5.8, 0, 0.4, 0.48, 1.75, 1.5, 0x6e543a); // 本棚
  out.push(deco('plank', -5.8, -5.0, 0, 0.55, -2.0, -1.6, { tint: 0x6b4f33 })); // テレビ台
  out.push(deco('dark', -5.7, -5.15, 0.55, 1.02, -1.95, -1.65)); // ブラウン管TV
  // キッチン＆冷蔵庫（1F 中央奥）
  out.push(deco('metal', 0.2, 2.2, 0, 0.88, -Z + WALL + 0.05, -Z + WALL + 0.65, { tint: 0x8f948e }));
  out.push(deco('metal', -0.6, 0.15, 0, 1.75, -Z + WALL + 0.05, -Z + WALL + 0.72, { tint: 0xd0ccc0 })); // 冷蔵庫
  cratePile(out, 0.8, 0, 1.4);
  // 2F 室内の生活家具（ベッド・ダイニングテーブル・タンス・観葉植物・荷物）
  bedUnit(out, -4.6, F, 2.4, true, 0x687a5c);
  bedUnit(out, -4.6, F, -3.2, true, 0x7a6552);
  officeDesk(out, 0.6, F, -2.8, { chairDir: 0.68, pc: false, tint: 0x7c5c3e }); // ダイニングテーブル
  cabinet(out, -5.8, F, -0.4, 0.5, 1.8, 1.6, 0x6b5038); // タンス
  cabinet(out, 1.8, F, 4.1, 1.5, 1.5, 0.46, 0x725b44); // 食器棚
  pottedPlant(out, -1.4, F, 3.8);
  cratePile(out, 0.2, F, 1.4);
  vines(out, -X + 0.1, -3.0, 0.5, 3.0, -Z + 0.02);
  debris(out, 5.2, 3.4, 4, 0);
  loot.push({ id: 'apartment-1f', label: '1階の部屋', x: -3.2, y: 0, z: -2.8 });
  loot.push({ id: 'apartment-2f', label: '2階の部屋', x: 1.6, y: F, z: 2.2 });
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
  // 中2階ロフト（奥 1/3）＋手すり（階段口 x=5.5..7.6 は開放！）＋上り階段（z=3.4→-1.66）
  out.push(box('metal', -X + WALL, X - WALL, LOFT - 0.18, LOFT, -Z + WALL, -1.6, { walk: true, tint: 0x9c9384 }));
  railing(out, { x0: -X + WALL, x1: 5.4, z: -1.6, y: LOFT, h: 0.95, along: 'x' });
  stairs(out, { x0: 5.6, x1: 7.2, z: 3.4, steps: 11, dir: -1, run: 0.46, rise: LOFT / 11, mat: 'metal' });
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
  // 内部：木箱パレット・整備ピット・作業台・ドラム缶群・鉄骨ラック・ロフト資材
  for (const [x, z, n] of [[-4.6, 1.0, 2], [-3.4, 1.2, 1], [3.6, 0.4, 2], [-1.0, -2.2, 2]]) {
    for (let i = 0; i < n; i++) out.push(box('crate', x - 0.55, x + 0.55, i, i + 1, z - 0.55, z + 0.55));
  }
  out.push(box('dark', 0.2, 2.4, 0, 0.02, 0.2, 2.6, { collide: false }));
  // 壁際の大型作業台＋工具箱＋鉄骨ラック
  out.push(deco('plank', -7.2, -4.6, 0.82, 0.92, 3.6, 4.6, { tint: 0x7e6244 }));
  out.push(deco('metal', -7.1, -4.7, 0, 0.82, 3.7, 4.5, { tint: 0x586266 }));
  out.push(deco('metal', -6.6, -5.8, 0.92, 1.24, 3.85, 4.35, { tint: 0x9e3e34 })); // 赤い工具箱
  cabinet(out, -7.2, 0, -0.4, 0.55, 2.1, 2.4, 0x5e696d);
  cabinet(out, 2.8, 0, -4.9, 2.2, 2.0, 0.55, 0x5e696d);
  drumPair(out, -6.2, 0, -4.2);
  drumPair(out, 3.8, 0, 3.6, 0x546e52, 0x8e4a38);
  cratePile(out, -4.2, 0, -4.2);
  // 中2階ロフトの資材・木箱・ドラム缶
  cratePile(out, -5.6, LOFT, -4.2);
  cratePile(out, 0.8, LOFT, -4.0, 0x7c6444);
  drumPair(out, 3.4, LOFT, -4.2, 0x4d6870, 0x8a6d48);
  vines(out, -X + 0.1, -2.0, 0.5, 3.2, -Z + 0.02);
  debris(out, -5.8, 3.6, 5, 0);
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
