// 誰かの家（民家・親切な家・行商人の家・山賊の住処）の高ディテール建築ジェネレータ。
// Three.js 非依存：{ shape, w, h, d, x, y, z, rx, ry, rz, color, emissive?, tag } を返すだけ。
// 統合側は頂点色で通常/発光の最大2バッチに形状を結合する想定。leaf も単位外寸から拡縮。
//
// 座標系：メートル、+Y 上、正面 +z、足元 y = 0。
// y は「そのプリミティブの中心高さ」（scenery_flora.mjs / env_overgrown.mjs と同じ規約）。
//
// ART_DIRECTION.md の4層侵食ルールで組む：
//   構造（基壇・柱・梁・垂木・框）→ 風化（色ムラ・欠け・傾き）→ 植生（垂れツタ・屋根苔）
//   → 生活の光（窓明かり・ランタン）。
// 陽の当たる面は金色寄り（sun）、影の面は青緑寄り（shade）に色を焼き込み、
// 暖色/寒色の補色コントラストを作る（テクスチャもライト追加も要らない）。
//
// 玄関前の住人 (1.05, 0, 2.35) は props3d.mjs が固定で置く。
// 低い（足元〜頭 2.05m 未満の）パーツは住人の体（半径 0.42m）から水平 0.25m 以上離し、
// 頭上に張り出すのは軒・庇だけにする（tests/house_parts.test.mjs が回転込みで検証）。

export const HOUSE_PART_BUDGET = Object.freeze({ maxPartsPerHouse: 95 });

const KINDS = ['ordinary', 'friendly', 'trader', 'bandit'];
const TAU = Math.PI * 2;

// ── 寸法（実寸・メートル） ───────────────────────────────
const BODY = Object.freeze({
  halfW: 1.85, halfD: 1.45, plinth: 0.24, wallTop: 2.68,
  eaveZ: 1.76, eaveY: 2.66, ridgeY: 3.84, roofHalfW: 2.06,
  doorX: -0.62, doorW: 0.86,
});
const MAIN_WIN = Object.freeze({ x: 1.05, w: 0.66, h: 0.80, cy: 1.58 });

// ── 色彩（ART_DIRECTION のパレットを基準に、陽/影の2方向へ焼いた階調を持つ） ──
const SUN_TINT = 0xffd9a0;
const SHADE_TINT = 0x3b5a6e;
const SUN_K = 0.16;
const SHADE_K = 0.34;

const RAW = {
  concrete: [0xb8b2a4, 0xa8a49a, 0x9a988e, 0x8f928c, 0x7f8789, 0x617579],
  cream: [0xe8dfc6, 0xdcd2b4, 0xcfc4a6, 0xbfb494],
  plaster: [0xd8c8a6, 0xc8b691, 0xb5a17c, 0x9f8b68],
  timber: [0xa4825a, 0x91704c, 0x7c5d40, 0x6b4f36, 0x5c422c, 0x4a3728],
  shingle: [0x9a6244, 0x8a563c, 0x7a4834, 0x6a3d2c, 0x5a3325],
  teal: [0x3aa49a, 0x2e9a92, 0x288b84, 0x1f6f6a, 0x175851],
  slate: [0x66787a, 0x5b666b, 0x4b5358, 0x425456, 0x364345],
  steel: [0x7a888a, 0x66787a, 0x556668, 0x425456, 0x364345],
  rust: [0xb25c3c, 0xa65236, 0x8f563e, 0x7d4432, 0x5a463c],
  stone: [0xb0aca1, 0xa8a49a, 0x8f928c],
  leaf: [0x9cc06a, 0x8cb45f, 0x78a65a, 0x659054, 0x5a8448, 0x3b6144],
  flower: [0xf7f5e8, 0xf2e8b8, 0xe89ca8, 0xd8c26b],
  warm: [0xffe48c, 0xffd36b, 0xff9d3b],
  cloth: [0x288b84, 0xa65236, 0xd8c26b, 0x3b6144],
  dark: [0x4a423a, 0x3b332c, 0x2f2b28, 0x3f382f, 0x33302a, 0x27251f],
  glass: [0x35474b, 0x2b3a3e],
  glow: [0x6b4a16, 0x8a4a10, 0x5c120c],
  blood: [0xd9483b, 0xb0332a],
};

function mixHex(a, b, t) {
  const k = Math.min(1, Math.max(0, t));
  const ch = (s) => {
    const x = (a >> s) & 255;
    const y = (b >> s) & 255;
    return Math.round(x + (y - x) * k) & 255;
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

const graded = (list, k, target) => list.map((c) => mixHex(c, target, k));

export const HOUSE_PALETTE = Object.freeze(Object.fromEntries(
  Object.entries(RAW).map(([key, list]) => [key, Object.freeze({
    sun: Object.freeze(graded(list, SUN_K, SUN_TINT)),
    base: Object.freeze(list),
    shade: Object.freeze(graded(list, SHADE_K, SHADE_TINT)),
  })]),
));

const mat = (name, light = 'base') => HOUSE_PALETTE[name][light] ?? HOUSE_PALETTE[name].base;

function makeRng(seed) {
  let state = (Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) >>> 0 : 1) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const tone = (list, rng) => (list.length <= 2 ? list[0] : list[1 + Math.floor(rng() * (list.length - 2))]);
const pick = (list, rng) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

// ── 幾何ヘルパー ─────────────────────────────────────────

// 傾斜した板（屋根パネル・庇・破風）。局所 +z を (z0,y0)→(z1,y1) へ向ける（dz > 0 で使う）。
function sloped(ctx, o) {
  const dy = o.y1 - o.y0;
  const dz = o.z1 - o.z0;
  const len = Math.hypot(dy, dz) + (o.pad ?? 0.05);
  const rx = -Math.atan2(dy, dz);
  return ctx.put('box', o.w, o.thick, len, o.x ?? 0, (o.y0 + o.y1) / 2, (o.z0 + o.z1) / 2, o.color, o.tag, { rx });
}

// 2点を結ぶ梁・筋交い（scenery_flora.mjs の beam() と同じ規約：局所 +Y を p0→p1 へ）
function beamPart(ctx, x0, y0, z0, x1, y1, z1, w, d, color, tag) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dy, dz) || 1e-4;
  const tilt = Math.acos(clamp(dy / len, -1, 1));
  const yaw = Math.sin(tilt) > 1e-5 ? Math.atan2(dz, -dx) : 0;
  return ctx.put('box', w, len, d, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, color, tag, { ry: yaw, rz: tilt });
}

function corners(part) {
  const cx = Math.cos(part.rx), sx = Math.sin(part.rx);
  const cy = Math.cos(part.ry), sy = Math.sin(part.ry);
  const cz = Math.cos(part.rz), sz = Math.sin(part.rz);
  const out = [];
  for (const ix of [-0.5, 0.5]) for (const iy of [-0.5, 0.5]) for (const iz of [-0.5, 0.5]) {
    const x = ix * part.w, y = iy * part.h, z = iz * part.d;
    const x1 = x * cz - y * sz;
    const y1 = x * sz + y * cz;
    const x2 = x1 * cy + z * sy;
    const z2 = -x1 * sy + z * cy;
    out.push([part.x + x2, part.y + (y1 * cx - z2 * sx), part.z + (y1 * sx + z2 * cx)]);
  }
  return out;
}

// ── 共通の躯体 ───────────────────────────────────────────
function buildShell(ctx, st) {
  const { rng, put } = ctx;
  const sun = mat(st.wall, 'sun');
  const base = mat(st.wall, 'base');
  const shade = mat(st.wall, 'shade');
  const trim = mat(st.trim, 'base');
  const trimShade = mat(st.trim, 'shade');
  const stone = mat('stone', 'shade');

  put('box', 3.90, 0.24, 3.00, 0, 0.12, 0, stone[1], 'plinth');

  // 正面：3枚に割って雨だれ・補修の色ムラを出す（陽が当たるので暖色寄り）
  for (const [x, w] of [[-1.40, 0.90], [-0.40, 1.10], [1.00, 1.70]]) {
    put('box', w, 2.44, 0.16, x, 1.46, 1.37, tone(sun, rng), 'wall');
  }
  // 背面・側面は影側（寒色寄り）
  for (const [x, w] of [[-0.925, 1.85], [0.925, 1.85]]) {
    put('box', w, 2.44, 0.16, x, 1.46, -1.37, tone(shade, rng), 'wall');
  }
  for (const sign of [-1, 1]) {
    for (const [z, d] of [[-0.685, 1.37], [0.685, 1.37]]) {
      put('box', 0.16, 2.44, d, sign * 1.77, 1.46, z, tone(base, rng), 'wall');
    }
  }

  // 湿気で変色した腰壁と、左側の補修パッチ
  put('box', 3.72, 0.34, 0.05, 0, 0.44, 1.485, mat(st.wall, 'shade')[2], 'skirt');
  put('box', 0.62, 0.46, 0.03, -1.25, 1.92, 1.475, mat(st.wall, 'sun')[0], 'patch');

  // 隅柱（壁からわずかに出て継ぎ目が読める）・桁・筋交い
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    put('box', 0.18, 2.52, 0.18, sx * 1.79, 1.50, sz * 1.39, trim[3], 'post');
  }
  for (const sz of [-1, 1]) put('box', 3.94, 0.14, 0.22, 0, 2.72, sz * 1.40, trimShade[2], 'plate');
  beamPart(ctx, -1.80, 1.50, 1.50, -1.45, 2.55, 1.50, 0.10, 0.16, trim[4], 'brace');
  beamPart(ctx, 1.80, 1.50, 1.50, 1.45, 2.55, 1.50, 0.10, 0.16, trim[4], 'brace');
}

// ── 切妻屋根（軒の垂木・破風・棟）────────────────────────
function buildRoof(ctx, st) {
  const { rng, put } = ctx;
  const roofSun = mat(st.roof, 'sun');
  const roofBase = mat(st.roof, 'base');
  const roofShade = mat(st.roof, 'shade');
  const trim = mat(st.trim, 'base');
  const stone = mat('stone', 'shade');
  const theta = Math.atan2(BODY.ridgeY - BODY.eaveY, BODY.eaveZ);
  const ny = Math.cos(theta);
  const nz = Math.sin(theta);

  // 前面（棟→軒）と背面（軒→棟）。どちらも局所 +y が空を向く。
  sloped(ctx, { w: 4.12, thick: 0.11, y0: BODY.ridgeY, z0: 0, y1: BODY.eaveY, z1: BODY.eaveZ, color: tone(roofSun, rng), tag: 'roof' });
  sloped(ctx, { w: 4.12, thick: 0.11, y0: BODY.eaveY, z0: -BODY.eaveZ, y1: BODY.ridgeY, z1: 0, color: tone(roofShade, rng), tag: 'roof' });

  // 瓦／トタンの段（軒に向かって少しずつ重なる）
  for (const side of [1, -1]) {
    for (const t of [0.30, 0.66]) {
      const z = BODY.eaveZ * t * side;
      const y = BODY.ridgeY - (BODY.ridgeY - BODY.eaveY) * t;
      put('box', 4.02, 0.055, 0.60, 0, y + ny * 0.07, z + nz * side * 0.07, pick(roofBase, rng), 'shingle',
        { rx: theta * side });
    }
  }

  // 棟木
  put('box', 4.16, 0.15, 0.22, 0, BODY.ridgeY + 0.06, 0, trim[3], 'ridge');

  // 軒の垂木（壁から外へ突き出す）と軒先の鼻隠し
  for (const side of [1, -1]) {
    for (const x of [-1.30, 1.30]) {
      put('box', 0.10, 0.10, 0.46, x, 2.64, side * 1.62, trim[2], 'rafter', { rx: theta * side });
    }
    put('box', 4.12, 0.14, 0.09, 0, 2.62, side * 1.80, trim[4], 'fascia');
  }

  // 妻壁（段々に積んで三角形を読ませる）と破風板
  for (const end of [-1, 1]) {
    const bands = st.gable;
    for (let i = 0; i < bands; i++) {
      const y0 = 2.68 + i * (1.10 / bands);
      const y1 = y0 + 1.10 / bands;
      const halfZ = 1.45 * Math.max(0.06, 1 - (y0 + 0.05 - 2.68) / 1.16);
      put('box', 0.16, y1 - y0, halfZ * 1.9, end * 1.78, (y0 + y1) / 2, 0, tone(mat(st.wall, 'base'), rng), 'gable');
    }
    sloped(ctx, { x: end * 1.90, w: 0.10, thick: 0.22, y0: 2.63, z0: 1.70, y1: 3.80, z1: 0.04, color: trim[4], tag: 'bargeboard' });
    sloped(ctx, { x: end * 1.90, w: 0.10, thick: 0.22, y0: 2.63, z0: -1.70, y1: 3.80, z1: -0.04, color: trim[4], tag: 'bargeboard' });
  }

  return { theta, stone };
}

// ── 玄関（扉・框・階段・ポーチ） ─────────────────────────
function buildDoorway(ctx, st, o = {}) {
  const { put, rng } = ctx;
  const trim = mat(st.trim, 'base');
  const trimShade = mat(st.trim, 'shade');
  const x = BODY.doorX;
  const doorH = o.doorH ?? 1.86;

  put('box', 0.84, doorH, 0.07, x, 0.30 + doorH / 2, 1.435, o.doorColor ?? trim[2], 'door');
  put('box', 0.10, doorH + 0.12, 0.14, x - 0.47, 0.30 + doorH / 2, 1.48, trimShade[2], 'door_frame');
  put('box', 0.10, doorH + 0.12, 0.14, x + 0.47, 0.30 + doorH / 2, 1.48, trimShade[2], 'door_frame');
  put('box', 1.12, 0.14, 0.16, x, 0.30 + doorH + 0.07, 1.48, trimShade[2], 'door_frame');
  put('box', 0.06, 0.06, 0.12, x + 0.32, 1.12, 1.50, mat('dark', 'base')[0], 'door_frame');
  put('box', 1.06, 0.09, 0.28, x, 0.285, 1.58, mat('stone', 'base')[0], 'threshold');

  // 木の階段（2段・蹴上げ 0.12）
  put('box', 1.30, 0.12, 0.34, x, 0.06, 1.70, trim[1], 'step');
  put('box', 1.16, 0.12, 0.22, x, 0.18, 1.55, trim[2], 'step');

  if (o.porch) {
    put('box', 0.10, 2.30, 0.10, x - 0.54, 1.40, 1.83, trimShade[1], 'porch_post');
    put('box', 0.10, 2.30, 0.10, x + 0.54, 1.40, 1.83, trimShade[1], 'porch_post');
    put('box', 1.50, 0.09, 0.40, x, 2.55, 1.66, o.hoodColor ?? trim[4], 'porch_hood', { rx: 0.26 });
    void rng;
  }
}

// ── 窓 ───────────────────────────────────────────────────
function buildWindow(ctx, o) {
  const { put } = ctx;
  const trim = mat('timber', 'base');
  const { x, y, z, w, h, glass, glow, frameColor } = o;
  const fc = frameColor ?? trim[3];
  const f = 0.07;

  put('box', w, h, 0.05, x, y, z - 0.015, glass, 'glass', { emissive: glow });
  if (o.sill) put('box', w + 0.18, 0.06, 0.14, x, y - h / 2 - f - 0.03, z + 0.04, fc, 'window');
  put('box', w + 0.10, f, 0.09, x, y + h / 2 + f / 2, z + 0.02, fc, 'window_frame');
  put('box', w + 0.10, f, 0.09, x, y - h / 2 - f / 2, z + 0.02, fc, 'window_frame');
  put('box', f, h, 0.09, x - w / 2 - f / 2, y, z + 0.02, fc, 'window_frame');
  put('box', f, h, 0.09, x + w / 2 + f / 2, y, z + 0.02, fc, 'window_frame');
  if (o.sash !== false) {
    put('box', 0.035, h, 0.06, x, y, z + 0.04, fc, 'sash');
    put('box', w, 0.035, 0.06, x, y, z + 0.04, fc, 'sash');
  }

  if (o.shutters) {
    for (const side of [-1, 1]) {
      const sx = x + side * (w / 2 + f + 0.15);
      put('box', 0.30, h + 0.08, 0.06, sx, y, z + 0.05, trim[2], 'shutter');
      for (const dy of [-0.20, 0.20]) {
        put('box', 0.26, 0.05, 0.03, sx, y + dy, z + 0.09, trim[4], 'shutter_slat');
      }
    }
  }
}

function buildSideWindow(ctx, o) {
  const { put } = ctx;
  const trim = mat('timber', 'base');
  const { side, z, y = 1.62, w = 0.60, h = 0.74, glass, glow } = o;
  const x = side * 1.845;
  const f = 0.06;

  put('box', 0.05, h, w, x + side * 0.01, y, z, glass, 'glass', { emissive: glow });
  put('box', 0.08, f, w + 0.12, x, y + h / 2 + f / 2, z, trim[3], 'window_frame');
  put('box', 0.08, f, w + 0.12, x, y - h / 2 - f / 2, z, trim[3], 'window_frame');
  put('box', 0.08, h, f, x, y, z - w / 2 - f / 2, trim[3], 'window_frame');
  put('box', 0.08, h, f, x, y, z + w / 2 + f / 2, trim[3], 'window_frame');
  put('box', 0.06, h, 0.035, x + side * 0.02, y, z, trim[4], 'sash');
}

// ── 植生 ─────────────────────────────────────────────────
function ivyCluster(ctx, o) {
  const { put, rng } = ctx;
  const { x, y, z, count = 5, drop = 1.35, spread = 0.34, normal = [0, 1] } = o;
  const leaf = mat('leaf', 'base');
  const [nx, nz] = normal;
  const tx = -nz;
  const tz = nx;

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const lat = (rng() - 0.5) * spread;
    const w = 0.46 * (1 - 0.55 * t);
    const h = 0.30 * (1 - 0.35 * t);
    const d = 0.20 * (1 - 0.2 * t);
    const idx = clamp(Math.round((1 - t) * (leaf.length - 1) + (rng() - 0.5) * 1.2), 0, leaf.length - 1);
    put('leaf', w, h, d, x + tx * lat + nx * -0.02, y - drop * t, z + tz * lat + nz * -0.02, leaf[idx], 'ivy',
      { rx: (rng() - 0.5) * 0.3, ry: (rng() - 0.5) * 1.2, rz: (rng() - 0.5) * 0.3 });
  }
}

function roofMoss(ctx, spots) {
  const { put, rng } = ctx;
  const moss = mat('leaf', 'base');
  for (const [x, z] of spots) {
    const y = BODY.ridgeY - (BODY.ridgeY - BODY.eaveY) * (Math.abs(z) / BODY.eaveZ) + 0.10 + Math.cos(0) * 0.02;
    const s = 0.30 + rng() * 0.16;
    put('leaf', s, s * 0.32, s * 0.8, x, y, z, pick(moss, rng), 'roof_moss', { rx: (rng() - 0.5) * 0.2, ry: (rng() - 0.5) * 2.0 });
  }
}

function flowerBox(ctx, o) {
  const { put, rng } = ctx;
  const { x, y, z, w, along = 'x', flowers = 4, normal = [0, 1] } = o;
  const trim = mat('timber', 'base');
  const flower = mat('flower', 'base');
  const leaf = mat('leaf', 'base');
  const depth = 0.16;

  if (along === 'x') {
    put('box', w, 0.16, depth, x, y, z, trim[2], 'flowerbox');
  } else {
    put('box', depth, 0.16, w, x, y, z, trim[2], 'flowerbox');
  }
  for (let i = 0; i < flowers; i++) {
    const t = flowers === 1 ? 0 : i / (flowers - 1) - 0.5;
    const px = along === 'x' ? x + t * (w - 0.16) : x;
    const pz = along === 'x' ? z : z + t * (w - 0.16);
    const s = 0.10 + rng() * 0.05;
    const c = i % 2 === 0 ? pick(flower, rng) : (rng() < 0.5 ? flower[2] : flower[0]);
    put('leaf', s, s, s, px, y + 0.13, pz, c, 'flower', { ry: (rng() - 0.5) * 2.0 });
  }
  void leaf;
  void normal;
}

// ── 種ごとの意匠 ─────────────────────────────────────────
function buildOrdinary(ctx, st) {
  const { rng, put } = ctx;
  buildShell(ctx, st);
  buildRoof(ctx, st);
  const trim = mat('timber', 'base');

  // 煙突（傾き 1°）
  put('box', 0.48, 1.62, 0.48, 1.15, 3.52, -0.58, mat('concrete', 'shade')[3], 'chimney', { rz: 0.02 });
  put('box', 0.56, 0.12, 0.56, 1.15, 4.06, -0.58, mat('stone', 'base')[1], 'chimney');
  put('peak', 0.62, 0.18, 0.62, 1.15, 4.36, -0.58, mat('stone', 'shade')[0], 'chimney_cap');

  buildDoorway(ctx, st, { porch: true });
  buildWindow(ctx, {
    x: MAIN_WIN.x, y: MAIN_WIN.cy, z: 1.455, w: MAIN_WIN.w, h: MAIN_WIN.h,
    glass: mat('warm', 'base')[0], glow: mat('glow', 'base')[0], shutters: true, sill: true,
  });
  buildSideWindow(ctx, { side: -1, z: -0.30, glass: mat('warm', 'base')[0], glow: mat('glow', 'base')[0] });

  ivyCluster(ctx, { x: 1.55, y: 2.46, z: 1.45, count: 5, drop: 1.35, normal: [0, 1] });
  ivyCluster(ctx, { x: -1.55, y: 2.42, z: 1.45, count: 3, drop: 1.05, spread: 0.30, normal: [0, 1] });
  ivyCluster(ctx, { x: -1.55, y: 2.36, z: -1.45, count: 3, drop: 1.1, spread: 0.28, normal: [0, -1] });
  roofMoss(ctx, [[-1.35, 0.55], [0.35, 1.25]]);

  // 郵便受けと木箱
  put('box', 0.08, 1.05, 0.08, 0.22, 0.525, 1.72, trim[3], 'mailbox');
  put('box', 0.34, 0.28, 0.26, 0.22, 1.19, 1.72, mat('steel', 'base')[1], 'mailbox');
  put('box', 0.50, 0.44, 0.44, -1.62, 0.22, 1.60, trim[1], 'crate');
  put('box', 0.46, 0.40, 0.42, -1.62, 0.64, 1.60, trim[2], 'crate', { ry: 0.10 });
  put('box', 0.34, 0.30, 0.32, -1.60, 0.99, 1.62, trim[3], 'crate', { ry: -0.15 });
  void rng;
}

function buildFriendly(ctx, st) {
  const { put } = ctx;
  buildShell(ctx, st);
  buildRoof(ctx, st);

  buildDoorway(ctx, st, { porch: true });
  buildWindow(ctx, {
    x: MAIN_WIN.x, y: MAIN_WIN.cy, z: 1.455, w: MAIN_WIN.w, h: MAIN_WIN.h,
    glass: mat('warm', 'base')[0], glow: mat('glow', 'base')[0], sash: true, sill: true,
  });
  buildSideWindow(ctx, { side: -1, z: -0.30, glass: mat('warm', 'base')[0], glow: mat('glow', 'base')[0] });

  // 窓辺のフラワーボックス（正面＋左側面）
  flowerBox(ctx, { x: MAIN_WIN.x, y: 1.10, z: 1.50, w: 0.78, flowers: 4, along: 'x' });
  flowerBox(ctx, { x: -1.90, y: 1.16, z: -0.30, w: 0.74, flowers: 3, along: 'z', normal: [-1, 0] });

  // 玄関ランタン（壁付け・暖色の光）
  put('box', 0.05, 0.05, 0.22, -1.28, 2.12, 1.52, mat('steel', 'shade')[2], 'lantern');
  put('box', 0.16, 0.22, 0.16, -1.28, 2.00, 1.66, mat('warm', 'base')[1], 'lantern', { emissive: mat('glow', 'base')[1] });
  put('box', 0.20, 0.05, 0.20, -1.28, 2.14, 1.66, mat('steel', 'base')[2], 'lantern');

  // ベンチと薪棚
  put('box', 1.10, 0.10, 0.32, -1.45, 0.42, 1.72, mat('timber', 'base')[1], 'bench');
  put('box', 0.10, 0.36, 0.30, -1.92, 0.22, 1.72, mat('timber', 'base')[3], 'bench');
  put('box', 0.10, 0.36, 0.30, -0.98, 0.22, 1.72, mat('timber', 'base')[3], 'bench');
  for (const [y, z] of [[0.11, -0.55], [0.11, -0.95], [0.30, -0.75]]) {
    put('tank', 0.22, 0.70, 0.22, 1.93, y, z, mat('timber', 'base')[0], 'woodpile', { rx: Math.PI / 2 });
  }

  // 屋根を這う緑
  for (const [x, z, s] of [[-0.60, 0.10, 0.42], [0.20, -0.12, 0.36], [0.85, 0.16, 0.32]]) {
    put('leaf', s, s * 0.36, s * 0.9, x, 3.86, z, mat('leaf', 'base')[2], 'roof_ivy', { ry: 0.3 });
  }
  ivyCluster(ctx, { x: -1.58, y: 2.38, z: 1.45, count: 3, drop: 1.10, spread: 0.28, normal: [0, 1] });
}

function buildTrader(ctx, st) {
  const { put, rng } = ctx;
  buildShell(ctx, st);
  const { theta } = buildRoof(ctx, st);
  const trim = mat('timber', 'base');
  const cloth = mat('cloth', 'base');

  // 屋根の鉄板の継ぎ接ぎ（2枚）
  for (const [x, t, color] of [[-0.55, 0.42, mat('rust', 'base')[1]], [0.70, 0.62, mat('rust', 'base')[3]]]) {
    const z = BODY.eaveZ * t;
    const y = BODY.ridgeY - (BODY.ridgeY - BODY.eaveY) * t;
    put('box', 0.90, 0.05, 0.42, x, y + Math.cos(theta) * 0.08, z + Math.sin(theta) * 0.08, color, 'roof_patch', { rx: theta });
  }
  // 煙突は細いストーブ煙突
  put('tank', 0.16, 0.95, 0.16, 1.45, 3.85, -0.85, mat('steel', 'shade')[2], 'chimney');
  put('peak', 0.24, 0.12, 0.24, 1.45, 4.36, -0.85, mat('steel', 'base')[1], 'chimney_cap');

  buildDoorway(ctx, st);
  buildWindow(ctx, {
    x: MAIN_WIN.x, y: MAIN_WIN.cy, z: 1.455, w: MAIN_WIN.w, h: MAIN_WIN.h,
    glass: mat('warm', 'base')[0], glow: mat('glow', 'base')[0], sash: true,
  });

  // ストライプの庇（4枚）と支柱
  for (let i = 0; i < 4; i++) {
    const x = -1.74 + i * 0.47;
    const c = i % 2 === 0 ? cloth[2] : cloth[1];
    put('box', 0.45, 0.05, 0.38, x, 2.40, 1.66, c, 'awning', { rx: 0.62 });
  }
  put('box', 0.08, 2.34, 0.08, -1.90, 1.17, 1.80, trim[3], 'awning_post');
  put('box', 0.08, 2.34, 0.08, -0.10, 1.17, 1.80, trim[3], 'awning_post');

  // 木のカウンターと商品
  put('box', 1.70, 0.10, 0.36, -1.02, 0.94, 1.62, trim[1], 'counter');
  put('box', 0.10, 0.88, 0.10, -1.80, 0.44, 1.62, trim[3], 'counter');
  put('box', 0.10, 0.88, 0.10, -0.24, 0.44, 1.62, trim[3], 'counter');
  put('box', 0.30, 0.26, 0.26, -1.10, 1.12, 1.62, trim[2], 'goods', { ry: 0.18 });
  put('box', 0.26, 0.14, 0.20, -0.70, 1.06, 1.60, mat('steel', 'base')[2], 'goods');
  put('tank', 0.11, 0.16, 0.11, -1.55, 1.065, 1.60, mat('teal', 'shade')[2], 'goods');
  put('tank', 0.046, 0.074, 0.046, -1.55, 1.17, 1.60, mat('teal', 'base')[2], 'goods_bottle_neck');
  put('box', 0.12, 0.20, 0.12, -0.36, 1.09, 1.62, mat('warm', 'base')[1], 'lantern', { emissive: mat('glow', 'base')[1] });

  // 吊り看板
  put('box', 1.10, 0.42, 0.06, -1.02, 2.12, 1.55, trim[1], 'sign');
  put('box', 0.03, 0.26, 0.03, -1.45, 2.32, 1.55, mat('dark', 'base')[0], 'sign');
  put('box', 0.03, 0.26, 0.03, -0.59, 2.32, 1.55, mat('dark', 'base')[0], 'sign');

  // 裏手の樽と荷車
  put('tank', 0.42, 0.62, 0.42, -1.62, 0.31, -1.60, mat('timber', 'base')[0], 'barrel');
  put('tank', 0.40, 0.56, 0.40, -1.18, 0.28, -1.66, mat('timber', 'base')[2], 'barrel');
  put('box', 1.10, 0.12, 0.55, -0.55, 0.40, -1.62, trim[2], 'cart');
  put('tank', 0.52, 0.10, 0.52, -1.00, 0.26, -1.62, mat('timber', 'base')[3], 'cart', { rx: Math.PI / 2 });
  put('tank', 0.52, 0.10, 0.52, -0.10, 0.26, -1.62, mat('timber', 'base')[3], 'cart', { rx: Math.PI / 2 });
  put('box', 0.90, 0.08, 0.08, 0.10, 0.42, -1.62, trim[3], 'cart');

  // 旅の旗
  put('box', 0.07, 4.20, 0.07, 1.92, 2.10, -1.62, trim[4], 'flag');
  put('box', 0.50, 0.34, 0.04, 1.65, 3.90, -1.62, cloth[2], 'flag', { ry: 0.12 });
  put('box', 0.50, 0.34, 0.04, 1.65, 3.50, -1.62, cloth[1], 'flag', { ry: -0.1, rz: 0.06 });

  ivyCluster(ctx, { x: -1.62, y: 2.38, z: 1.45, count: 2, drop: 0.9, spread: 0.24, normal: [0, 1] });
  ivyCluster(ctx, { x: -1.55, y: 2.20, z: -1.45, count: 2, drop: 0.85, spread: 0.22, normal: [0, -1] });
  void rng;
}

function buildBandit(ctx, st) {
  const { rng, put } = ctx;
  buildShell(ctx, st);
  const { theta } = buildRoof(ctx, st);
  const trim = mat('dark', 'base');
  const rust = mat('rust', 'base');
  const steel = mat('steel', 'base');

  // トタンの継ぎ接ぎ（錆びた鉄板を斜めに重ねる）
  const patchSpots = [[-1.10, 0.24], [0.55, 0.34], [1.20, 0.58], [-0.45, 0.72], [0.05, 0.16], [-1.55, 0.52]];
  for (let i = 0; i < patchSpots.length; i++) {
    const [x, t] = patchSpots[i];
    const z = BODY.eaveZ * t;
    const y = BODY.ridgeY - (BODY.ridgeY - BODY.eaveY) * t;
    const w = 0.52 + rng() * 0.34;
    put('box', w, 0.05, 0.40, x + (rng() - 0.5) * 0.12, y + Math.cos(theta) * 0.09, z + Math.sin(theta) * 0.09,
      pick(rust, rng), 'tin_patch', { rx: theta + (rng() - 0.5) * 0.05, ry: (rng() - 0.5) * 0.08 });
  }
  // 壁の錆染み
  for (const [x, y] of [[-1.35, 1.05], [1.55, 0.62], [-0.30, 1.85]]) {
    put('box', 0.55, 0.38, 0.03, x, y, 1.475, pick(rust, rng), 'patch', { rz: (rng() - 0.5) * 0.06 });
  }

  // 扉は板を打ち付けた粗末なもの
  buildDoorway(ctx, st, { doorH: 1.80, doorColor: trim[1], hoodColor: trim[2] });
  put('box', 0.80, 0.07, 0.05, BODY.doorX, 1.55, 1.48, trim[2], 'door_frame', { rz: 0.14 });

  // 板張り窓（内側から赤い光）
  const boardWin = (x, z, y, w, h, boards) => {
    put('box', w, h, 0.05, x, y, z - 0.015, mat('blood', 'base')[0], 'glass', { emissive: mat('glow', 'base')[2] });
    for (const [dy, rz] of boards) {
      put('box', w + 0.14, 0.10, 0.05, x, y + dy, z + 0.02, trim[1], 'board_window', { rz });
    }
  };
  boardWin(MAIN_WIN.x, 1.455, MAIN_WIN.cy, MAIN_WIN.w, MAIN_WIN.h, [[-0.22, 0.20], [0.02, -0.20], [0.24, 0.16]]);
  put('box', 0.05, 0.74, 0.60, -1.845, 1.62, -0.30, mat('blood', 'base')[0], 'glass', { emissive: mat('glow', 'base')[2] });
  put('box', 0.05, 0.10, 0.72, -1.855, 1.48, -0.30, trim[1], 'board_window', { rz: 0.18 });
  put('box', 0.05, 0.10, 0.72, -1.855, 1.76, -0.30, trim[1], 'board_window', { rz: -0.16 });

  // バリケード（錆鉄板）とスパイク
  for (let i = 0; i < 3; i++) {
    put('box', 0.50, 1.05, 0.06, -1.50 + i * 0.55, 0.55, 1.72, pick(rust, rng), 'barricade', { rx: -0.10, ry: 0.05 * (i - 1) });
  }
  put('box', 0.10, 1.35, 0.10, -1.85, 0.675, 1.78, trim[0], 'barricade');
  put('box', 0.10, 1.35, 0.10, -0.15, 0.675, 1.78, trim[0], 'barricade');
  for (let i = 0; i < 6; i++) {
    put('box', 0.07, 0.30, 0.07, -1.65 + i * 0.26, 1.18, 1.78, steel[3], 'spike', { rx: -0.45, rz: 0.3 });
  }

  // ドラム缶
  for (const [x, z] of [[1.55, -1.30], [1.05, -1.55]]) {
    put('tank', 0.44, 0.70, 0.44, x, 0.35, z, pick(rust, rng), 'drum');
    put('tank', 0.48, 0.06, 0.48, x, 0.55, z, steel[4], 'drum');
  }

  // 赤いドクロのクラン旗
  put('box', 0.07, 4.10, 0.07, 1.92, 2.05, -1.55, trim[0], 'skull_flag');
  put('box', 0.58, 0.46, 0.04, 1.64, 3.79, -1.55, mat('rust', 'base')[1], 'skull_flag');
  const bone = mat('cream', 'base')[0];
  put('box', 0.22, 0.145, 0.014, 1.63, 3.82, -1.526, bone, 'skull_mark');
  put('box', 0.128, 0.077, 0.014, 1.63, 3.721, -1.526, bone, 'skull_jaw');
  for (const side of [-1, 1]) {
    put('box', 0.050, 0.044, 0.008, 1.63 + side * 0.056, 3.814, -1.517, trim[2], 'skull_eye');
  }

  ivyCluster(ctx, { x: -1.55, y: 2.30, z: 1.45, count: 4, drop: 1.20, spread: 0.30, normal: [0, 1] });
  roofMoss(ctx, [[-1.05, 0.95], [0.90, 0.45]]);
  put('box', 0.44, 0.40, 0.40, -1.62, 0.20, -1.58, trim[1], 'crate', { ry: 0.2 });
  put('box', 0.36, 0.32, 0.34, -1.20, 0.16, -1.66, trim[3], 'crate', { ry: -0.12 });
}

const STYLE = {
  ordinary: { wall: 'concrete', trim: 'timber', roof: 'shingle', gable: 3 },
  friendly: { wall: 'cream', trim: 'timber', roof: 'teal', gable: 3 },
  trader: { wall: 'plaster', trim: 'timber', roof: 'slate', gable: 3 },
  bandit: { wall: 'concrete', trim: 'dark', roof: 'steel', gable: 2 },
};

const BUILDERS = {
  ordinary: buildOrdinary,
  friendly: buildFriendly,
  trader: buildTrader,
  bandit: buildBandit,
};

function makeStats(kind, parts) {
  const byTag = {};
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let height = 0;
  let emissiveParts = 0;
  let ivyParts = 0;

  for (const p of parts) {
    byTag[p.tag] = (byTag[p.tag] ?? 0) + 1;
    if ('emissive' in p) emissiveParts++;
    if (p.tag === 'ivy' || p.tag === 'roof_ivy' || p.tag === 'roof_moss') ivyParts++;
    for (const [x, y, z] of corners(p)) {
      maxX = Math.max(maxX, Math.abs(x));
      maxZ = Math.max(maxZ, Math.abs(z));
      height = Math.max(height, y);
    }
  }

  return {
    kind,
    totalParts: parts.length,
    budget: HOUSE_PART_BUDGET.maxPartsPerHouse,
    byTag,
    emissiveParts,
    ivyParts,
    height: Math.round(height * 1000) / 1000,
    footprint: { w: Math.round(maxX * 2000) / 1000, d: Math.round(maxZ * 2000) / 1000 },
  };
}

export function buildHousePartBlueprint(kind, seed = 1) {
  const id = KINDS.includes(kind) ? kind : 'ordinary';
  const rng = makeRng(seed);
  const parts = [];
  const ctx = {
    id,
    rng,
    parts,
    put(shape, w, h, d, x, y, z, color, tag, extra = {}) {
      const part = { shape, w, h, d, x, y, z, rx: extra.rx ?? 0, ry: extra.ry ?? 0, rz: extra.rz ?? 0, color };
      if (extra.emissive !== undefined) part.emissive = extra.emissive;
      part.tag = tag;
      parts.push(part);
      return part;
    },
  };

  BUILDERS[id](ctx, STYLE[id]);
  return { kind: id, parts, stats: makeStats(id, parts) };
}
