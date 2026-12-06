// Two periodic 512px atlases. Albedo is sRGB; relief (R) and roughness (G) are linear.
//
// 水彩・ガッシュ背景美術（ジブリ／ブレワイ寄り）の手描きタイル。
//   ・大きな筆ムラのウォッシュ下地（温かな陽だまり × 淡い青紫の陰影）
//   ・目地・板目・打ち継ぎは定規の直線ではなく、筆圧でわずかに揺れる手描き線
//   ・境界へ向かって絵具が濃く溜まるウォーターカラー・エッジブルーム
//   ・黒く沈まない明るいパレット（クリーム／温灰／ラベンダー／緑青／空色）
// 値はメッシュの頂点ティントに乗算されるため、テクスチャは明るいまま保つ。
export const SURFACE_TILE = Object.freeze({
  concrete: 0, asphalt: 1, paving: 2, timber: 3, tiles: 4, metal: 5, cloth: 6, leaf: 7,
  plaster: 8, paint: 9, glass: 10, carPaint: 11, moss: 12, soil: 13, flat: 14, bark: 15,
});
export const ATLAS_SIZE = 512;
export const TILE_PIXELS = 128;
export const TILE_BORDER = 8;
export const TILE_CONTENT = TILE_PIXELS - TILE_BORDER * 2;

const lerp = (a, b, t) => a + (b - a) * t;
const smoothed = t => t * t * (3 - 2 * t);
const fract = n => n - Math.floor(n);
const limit = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const byte = n => Math.round(limit(n, 0, 255));

function hash(x, y, seed) {
  let n = Math.imul(x + seed, 0x45d9f3b) ^ Math.imul(y + seed, 0x27d4eb2d);
  n = Math.imul(n ^ (n >>> 15), 0x7feb352d);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise(u, v, sx, sy, seed) {
  const x = u * sx, y = v * sy;
  const ix = Math.floor(x), iy = Math.floor(y);
  const a = smoothed(x - ix), b = smoothed(y - iy);
  return lerp(
    lerp(hash(ix, iy, seed), hash((ix + 1) % sx, iy, seed), a),
    lerp(hash(ix, (iy + 1) % sy, seed), hash((ix + 1) % sx, (iy + 1) % sy, seed), a), b,
  );
}

// 水彩の大きな筆ムラ。低周波をたっぷり効かせ、紙の上で溶けた濃淡を作る（-0.5..0.5）。
function wash(u, v, seed, scale = 3) {
  return (noise(u, v, scale, scale, seed) - 0.5) * 0.86
    + (noise(u, v, scale * 2, scale * 2 + 1, seed + 11) - 0.5) * 0.42
    + (noise(u, v, scale * 5, scale * 5 + 2, seed + 29) - 0.5) * 0.18;
}

// 一刷毛の筆跡。ストローク方向へ引き伸ばした異方性ノイズ（-0.5..0.5）。
// dir 'v' は縦、'h' は横、'd' は斜め。水彩の「筆が走った跡」を作る。
function stroke(u, v, seed, dir = 'v') {
  const [sx, sy] = dir === 'h' ? [2, 26] : dir === 'd' ? [4, 22] : [26, 2];
  const stretch = dir === 'd' ? 0.55 : 0.35;
  const a = noise(u, v, sx, sy, seed) - 0.5;
  const b = noise(u + 0.31, v - 0.17, sx, sy, seed + 3) - 0.5;
  return a * (1 - stretch) + b * stretch;
}

// 手描きの揺らぎ。定規で引いた直線にならないよう、筆圧で座標を大きくずらす。
function wobble(u, v, seed, amp = 0.02) {
  return [
    u + (noise(u, v, 7, 3, seed) - 0.5) * amp * 2.6,
    v + (noise(u, v, 3, 7, seed + 17) - 0.5) * amp * 2.6,
  ];
}

// 目地・打ち継ぎ・板割り。1 = 面の中央、0 = 目地の底。
// 目地は手描きでうねらせ、境界に向かって絵具が濃く溜まる（watercolor edge bloom）。
function mortar(u, v, across, courses, joint) {
  const [wu, wv] = wobble(u, v, 911 + across * 7 + courses * 13, joint * 0.9);
  const row = Math.floor(wv * courses);
  const x = fract(wu * across + row % 2 * 0.5), y = fract(wv * courses);
  const edgeX = Math.min(x, 1 - x), edgeY = Math.min(y, 1 - y);
  // 目地の幅も筆圧でわずかに変化させる。
  const w = joint * (0.72 + 0.56 * noise(u, v, 13, 13, 503));
  return limit(Math.min(edgeX, edgeY) / w, 0, 1);
}

const mixColor = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scaleColor = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const smoothstep = (a, b, x) => { const t = limit((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// 水彩の縁だまり。境界へ寄るほど絵具が濃く溜まる（0..1）。
const bloom = edge => edge ** 3;

// 明るく澄んだ水彩パレット。黒・鈍い茶は使わない。
const C = {
  cream: [238, 232, 216],
  warmGrey: [216, 210, 200],
  plaster: [242, 236, 222],
  lavender: [190, 194, 220],
  lavenderDeep: [156, 162, 194],
  skyWash: [176, 202, 226],
  terracotta: [214, 150, 118],
  ochre: [224, 184, 134],
  rose: [202, 148, 144],
  mortarCream: [236, 226, 208],
  honey: [212, 166, 112],
  amber: [184, 134, 82],
  woodShadow: [146, 104, 64],
  verdigris: [146, 178, 170],
  slateTeal: [130, 160, 168],
  slateDeep: [104, 132, 142],
  rust: [202, 132, 92],
  moss: [152, 178, 122],
  mossDeep: [118, 146, 96],
  soilWarm: [200, 182, 150],
  barkLight: [198, 170, 134],
  barkDeep: [150, 118, 88],
  canvas: [234, 226, 206],
  whitewash: [242, 238, 228],
  paper: [240, 236, 228],
};

// Relative to the mesh's vertex tint. Texture highlights stay near white to avoid over-darkening it.
//
// 水彩の描き方の癖を共通化する：
//  ・wash  = 大きな溶けムラ（下地）
//  ・stroke= 筆が走った跡（方向のある濃淡）
//  ・bloom = 縁に溜まる絵具（乾き際の濃い線）
function swatch(tile, u, v, x, y) {
  const seed = 117 + 37 * tile;
  const grit = hash(x, y, seed);
  const broad = noise(u, v, 4, 4, seed);
  const grain = noise(u, v, 27, 27, seed);
  // 手描きの筆ムラ。強弱を大きくして「絵の具が乗っている」感を出す。
  const brush = (dir) => stroke(u, v, seed + 71, dir);
  switch (tile) {
    case SURFACE_TILE.concrete: {
      // 朝の光を受ける明るいコンクリート。大きなウォッシュに淡いラベンダーの陰り、
      // 打ち継ぎは手描きでうねり、目地の縁に絵具が溜まる。控えめな苔・雨だれ。
      const w = wash(u, v, seed, 3);
      const paint = brush('h') * 0.55 + brush('d') * 0.25;
      const streak = noise(u, v, 19, 4, seed + 13);
      const damp = smoothstep(0.58, 0.96, streak * 0.7 + broad * 0.2 + 0.22) * 0.75;
      const panel = mortar(u, v, 2, 2, 0.03);
      const edge = 1 - panel;
      const chips = smoothstep(0.962, 0.998, grit);
      const moss = smoothstep(0.7, 0.93, noise(u, v, 5, 7, seed + 31) + damp * 0.2);
      // 陽だまりのクリーム → 影の温灰 → 淡いラベンダー。
      let c = mixColor(C.cream, C.warmGrey, limit(0.5 - w * 1.5 - paint * 0.5 + grain * 0.1, 0, 1));
      c = mixColor(c, C.lavender, limit(damp * 0.8 + (0.5 - broad) * 0.55, 0, 0.85));
      c = mixColor(c, C.moss, moss * 0.3);
      c = mixColor(c, C.paper, chips * 0.2);
      c = scaleColor(c, 1 - bloom(edge) * 0.3 - chips * 0.03);
      const bump = 172 + panel * 62 - bloom(edge) * 44 + (grit - 0.5) * 12 - chips * 30;
      return [c[0], c[1], c[2], bump, 196 + w * 26 + grain * 14];
    }
    case SURFACE_TILE.asphalt: {
      // 空の青紫を映した明るいスレート。大きなウォッシュの斑、手描きの柔らかなひび、淡い苔。
      const w = wash(u, v, seed + 17, 4);
      const paint = brush('d') * 0.6 + brush('h') * 0.3;
      const crackField = noise(u, v, 4, 4, seed + 8) - 0.55 + (noise(u, v, 3, 3, seed + 5) - 0.5) * 0.42;
      const crack = smoothstep(0.055, 0.01, Math.abs(crackField)) * smoothstep(0.3, 0.62, broad);
      const patch = noise(u, v, 9, 9, seed + 17);
      const moss = smoothstep(0.72, 0.95, noise(u, v, 4, 6, seed + 41)) * 0.45;
      let c = mixColor(C.lavender, C.lavenderDeep, limit(0.42 - w * 1.4 - paint * 0.45 + grain * 0.18, 0, 1));
      c = mixColor(c, C.warmGrey, limit((patch - 0.5) * 0.7 + 0.1, 0, 0.55));
      c = mixColor(c, C.moss, moss);
      c = mixColor(c, C.cream, 0.1 + grit * 0.09 + Math.max(0, w) * 0.16);
      c = scaleColor(c, 1 - crack * 0.16);
      const bump = 130 + (1 - crack) * 30 + grain * 14 - patch * 10;
      return [c[0], c[1], c[2], bump, 202 + patch * 26 + grit * 12];
    }
    case SURFACE_TILE.paving: {
      // ラベンダーグレーの石畳＋明るいクリーム目地。石ごとに色が違い、目地へ絵具が溜まる。
      const stone = mortar(u, v, 3, 4, 0.056);
      const cellX = Math.floor(u * 3 + Math.floor(v * 4) % 2 * 0.5) % 3;
      const cellY = Math.floor(v * 4);
      const variation = hash(cellX, cellY, seed + 1);
      const inside = hash(cellX, cellY, seed + 55);
      const edge = 1 - stone;
      const w = wash(u, v, seed + 9, 3);
      const paint = brush('d') * 0.4;
      let face = mixColor(C.lavender, C.warmGrey, variation * 0.65 + (w + 0.5) * 0.24);
      face = mixColor(face, inside > 0.7 ? C.rose : C.ochre, limit((inside - 0.55) * 0.22, 0, 0.13));
      face = mixColor(face, C.lavenderDeep, limit(paint * 0.7 + (0.4 - w) * 0.4, 0, 0.4));
      face = scaleColor(face, 1 - bloom(edge) * 0.22);
      const c = mixColor(C.mortarCream, face, smoothstep(0.02, 0.6, stone));
      const bump = 116 + stone * 88 + grain * 12;
      return [c[0], c[1], c[2], bump, 176 + stone * 30 + grain * 14];
    }
    case SURFACE_TILE.timber: {
      // 蜂蜜〜飴色の手描き木目板。柔らかな年輪・節、板の継ぎ目は筆圧でうねる。
      const boardEdge = mortar(u, v, 3, 1, 0.028);
      const rings = noise(u, v, 5, 31, seed + 4);
      const pore = noise(u, v, 7, 48, seed + 2);
      const knotField = noise(u, v, 3, 3, seed + 61);
      const knot = smoothstep(0.8, 0.92, knotField) * (1 - smoothstep(0.9, 0.96, knotField));
      const figure = Math.sin((v * 9 + rings * 3.2 + u * 1.4) * Math.PI * 2) * 0.5 + 0.5;
      const w = wash(u, v, seed + 4, 3);
      let c = mixColor(C.honey, C.amber, limit(0.38 - rings * 0.9 - figure * 0.16 + w * 0.3, 0, 1));
      c = mixColor(c, C.woodShadow, limit((0.36 - pore) * 1.05, 0, 0.5));
      c = mixColor(c, C.woodShadow, knot * 0.4);
      c = mixColor(c, C.cream, limit(knot * 0.1 + Math.max(0, figure - 0.8) * 0.5, 0, 0.35));
      c = scaleColor(c, 1 - bloom(1 - boardEdge) * 0.34);
      const bump = 178 - knot * 18 - (0.32 - pore) * 82 + boardEdge * 30;
      return [c[0], c[1], c[2], bump, 192 + rings * 30];
    }
    case SURFACE_TILE.tiles: {
      // 緑青・スレートブルーの瓦。一枚ごとに釉の色が違い、重ねの陰に絵具が溜まる。
      const row = Math.floor(v * 5), tileX = fract(u * 6 + row % 2 * 0.5);
      const tileY = fract(v * 5);
      const curve = Math.sin(tileX * Math.PI);
      const overlap = tileY < 0.14 ? tileY / 0.14 : 1;
      const glaze = hash(Math.floor(u * 6 + row % 2 * 0.5) % 6, row, seed + 1);
      const w = wash(u, v, seed + 3, 3);
      const rust = smoothstep(0.66, 0.92, noise(u, v, 7, 11, seed + 29) + w * 0.4) * 0.75;
      let c = mixColor(C.slateDeep, C.slateTeal, limit(curve * 0.7 + glaze * 0.45 + (w + 0.5) * 0.3, 0, 1));
      c = mixColor(c, C.verdigris, overlap * 0.3 + 0.08);
      c = mixColor(c, C.rust, rust);
      c = mixColor(c, C.slateDeep, (1 - overlap) * 0.5);
      c = mixColor(c, C.cream, Math.max(0, curve - 0.75) * 0.55);
      const bump = 104 + curve * 92 + overlap * 30 + grain * 10;
      return [c[0], c[1], c[2], bump, 146 + glaze * 56 + (1 - overlap) * 20];
    }
    case SURFACE_TILE.metal: {
      // トタン波板：緑青のガッシュ筆致に柔らかな錆オレンジのしみ。
      const ridgeWobble = (noise(u, v, 6, 2, seed + 21) - 0.5) * 0.08;
      const ridge = (Math.sin((u + ridgeWobble) * Math.PI * 24) + 1) * 0.5;
      const w = wash(u, v, seed + 7, 3);
      const rust = limit((broad + grain * 0.26 + w * 0.55 - 0.66) * 3.2, 0, 0.95);
      const paint = brush('v') * 0.5;
      let c = mixColor(C.slateDeep, C.verdigris, limit(ridge * 0.6 + 0.3 + w * 0.4 + paint * 0.3, 0, 1));
      c = mixColor(c, C.rust, rust * 0.85);
      c = mixColor(c, C.cream, Math.max(0, ridge - 0.8) * 0.6);
      const bump = 108 + ridge ** 2 * 86 + rust * 30 + grit * 10;
      return [c[0], c[1], c[2], bump, 142 + rust * 92 + ridge * 26];
    }
    case SURFACE_TILE.cloth: {
      // 明るい帆布。柔らかな織り目と皺へ筆が走る。
      const weave = 0.5 * Math.sin(u * Math.PI * 102) * Math.sin(v * Math.PI * 104);
      const wrinkles = noise(u, v, 16, 3, seed + 17);
      const w = wash(u, v, seed + 5, 3);
      const paint = brush('d') * 0.45;
      let c = mixColor(C.canvas, C.cream, limit(0.5 + w * 0.9 + wrinkles * 0.16, 0, 1));
      c = mixColor(c, C.lavender, limit((0.5 - wrinkles) * 0.3 + paint * 0.4 + (0.5 - broad) * 0.18, 0, 0.35));
      c = scaleColor(c, 1 + weave * 0.06);
      return [c[0], c[1], c[2], 148 + wrinkles * 28 + weave * 22, 224 + broad * 20];
    }
    case SURFACE_TILE.leaf:
    case SURFACE_TILE.moss: {
      // 水彩の苔・葉。濁らない明るい黄緑に、日だまりの淡い黄。
      const foliage = noise(u, v, 15, 15, seed + 19);
      const clump = noise(u, v, 5, 5, seed + 51);
      const w = wash(u, v, seed + 15, 4);
      const paint = brush('d') * 0.5;
      let c = mixColor(C.moss, C.mossDeep, limit(0.42 - w * 1.3 - paint * 0.5 + grain * 0.2, 0, 1));
      c = mixColor(c, C.ochre, limit((clump - 0.62) * 1.6, 0, 0.3));
      c = mixColor(c, C.cream, Math.max(0, foliage - 0.6) * 0.6 + Math.max(0, clump - 0.75) * 0.3);
      c = scaleColor(c, 1 - (1 - foliage) * 0.16);
      return [c[0] - 3, c[1] + 4, c[2] - 12, 114 + foliage * 66 + clump * 16, 182 + grain * 38];
    }
    case SURFACE_TILE.plaster: {
      // 漆喰の白い壁。大きな明るいウォッシュに淡いラベンダーの雨だれ、剥がれの水彩にじみ。
      const w = wash(u, v, seed + 12, 3);
      const paint = brush('h') * 0.6;
      const streak = noise(u, v, 17, 4, seed + 12);
      const damp = smoothstep(0.56, 0.95, streak * 0.72 + w * 0.26 + 0.22) * 0.8;
      const flake = smoothstep(0.955, 0.998, grit);
      let c = mixColor(C.plaster, C.cream, limit(0.5 + w * 0.9 + paint * 0.4 + grain * 0.12, 0, 1));
      c = mixColor(c, C.lavender, limit(damp * 0.8, 0, 0.62));
      c = mixColor(c, C.warmGrey, limit(-w * 0.5, 0, 0.2));
      c = mixColor(c, C.moss, smoothstep(0.84, 0.99, noise(u, v, 6, 8, seed + 33)) * 0.28);
      c = mixColor(c, C.terracotta, flake * 0.4);
      c = scaleColor(c, 1 - flake * 0.08);
      return [c[0], c[1], c[2], 166 + grain * 24 - damp * 30 - flake * 46, 192 + streak * 38];
    }
    case SURFACE_TILE.paint: {
      // 白塗装。明るいまま、刷毛の跡と剥がれだけ控えめに。
      const w = wash(u, v, seed + 9, 3);
      const paint = brush('h') * 0.9;
      const chipped = smoothstep(0.84, 0.97, grain * 0.6 + grit * 0.24 + broad * 0.26);
      let c = mixColor(C.whitewash, C.cream, limit(0.5 + w * 1.1 + paint * 0.5 + grain * 0.16, 0, 1));
      c = mixColor(c, C.lavender, limit(Math.max(0, 0.5 - broad) * 0.4 + Math.max(0, -paint) * 0.5, 0, 0.35));
      c = mixColor(c, C.warmGrey, chipped * 0.6);
      return [c[0], c[1], c[2], 176 - chipped * 30 - Math.abs(paint) * 14, 186 + grain * 30 + chipped * 20];
    }
    case SURFACE_TILE.glass: {
      // アニメ背景美術の窓ガラス：水彩の空色ウォッシュに斜めの白い光のストローク。
      const diag = fract(u * 0.92 - v * 0.58 + broad * 0.08);
      const glare = smoothstep(0.05, 0.0, Math.abs(diag - 0.28)) + smoothstep(0.032, 0.0, Math.abs(diag - 0.7)) * 0.8;
      const w = wash(u, v, seed + 2, 4);
      const sky = mixColor(C.skyWash, C.cream, limit(v * 0.5 + broad * 0.3, 0, 0.7));
      let c = mixColor(sky, C.lavender, limit((0.5 - u) * 0.4 + (0.5 - broad) * 0.28 + w * 0.4, 0, 0.42));
      c = mixColor(c, C.lavenderDeep, limit((0.5 - v) * 0.2, 0, 0.16));
      c = mixColor(c, [252, 250, 244], limit(glare, 0, 1) * 0.92);
      c = scaleColor(c, 1 + grain * 0.03);
      return [c[0], c[1], c[2], 126 + glare * 30, 70 + grain * 24];
    }
    case SURFACE_TILE.carPaint: {
      // 淡いパステルの車体。酸化は明るいラベンダー〜錆色ににじむ。
      const oxidized = limit((noise(u, v, 7, 11, seed + 21) + broad * 0.7 - 0.84) * 2.8, 0, 0.9);
      const chip = smoothstep(0.95, 0.995, grit);
      const w = wash(u, v, seed + 3, 3);
      const paint = brush('h') * 0.5;
      let c = mixColor([216, 226, 218], C.cream, limit(0.5 + w * 0.9 + paint * 0.4, 0, 1));
      c = mixColor(c, C.lavender, oxidized * 0.6);
      c = mixColor(c, C.rust, oxidized * 0.3);
      c = mixColor(c, [252, 250, 244], chip * 0.35);
      return [c[0], c[1], c[2], 138 + oxidized * 24, 88 + oxidized * 104];
    }
    case SURFACE_TILE.soil: {
      // 乾いた明るい土。水彩のにじみと小石・土塊。
      const w = wash(u, v, seed + 6, 4);
      const clod = noise(u, v, 11, 11, seed + 27);
      const pebble = smoothstep(0.7, 0.76, clod) * (1 - smoothstep(0.76, 0.92, clod));
      const paint = brush('d') * 0.5;
      let c = mixColor(C.soilWarm, C.ochre, limit(0.5 + w * 1.1 + paint * 0.5 + grain * 0.2, 0, 1));
      c = mixColor(c, C.amber, smoothstep(0.8, 0.97, grit) * 0.32 + limit((0.42 - clod) * 0.7, 0, 0.4));
      c = mixColor(c, C.cream, pebble * 0.3);
      return [c[0] + 4, c[1] + 2, c[2] - 10, 114 + grain * 46 + grit * 14 + pebble * 28, 226 + broad * 20];
    }
    case SURFACE_TILE.bark: {
      // 温かな樹皮。手描きの縦の溝と柔らかな光。
      const bark = noise(u, v, 25, 3, seed + 1);
      const w = wash(u, v, seed + 1, 3);
      const paint = brush('v') * 0.7;
      let c = mixColor(C.barkLight, C.barkDeep, limit(0.4 - bark * 1.1 - paint * 0.5 + grain * 0.18, 0, 1));
      c = mixColor(c, C.cream, Math.max(0, bark - 0.62) * 0.55);
      return [c[0] + 4, c[1] + 1, c[2] - 3, 96 + bark * 88, 204 + broad * 30];
    }
    default: {
      // flat：素の紙。頂点ティントをそのまま活かしつつ、ごく淡い筆ムラだけを乗せる。
      const w = wash(u, v, seed + 7, 3);
      const fiber = noise(u, v, 23, 23, seed + 9);
      const edge = smoothstep(0.3, 1.0, Math.abs(w) * 1.6);
      let c = mixColor(C.paper, C.cream, limit(0.5 + w * 2.2 + fiber * 0.34, 0, 1));
      c = mixColor(c, C.warmGrey, edge * 0.6);
      c = mixColor(c, C.lavender, limit(Math.max(0, 0.5 - w) * 0.9, 0, 0.45));
      return [c[0], c[1], c[2], 120 + fiber * 18 + edge * 12, 224 + w * 22];
    }
  }
}

export function buildSurfaceAtlas() {
  const albedo = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
  const relief = new Uint8Array(albedo.length);
  for (let tile = 0; tile < 16; tile++) {
    const ox = (tile % 4) * TILE_PIXELS, oy = Math.floor(tile / 4) * TILE_PIXELS;
    // Tile content and the apron share the same periodic pixels for filtered repetition.
    const tileBytes = new Uint8Array(TILE_CONTENT * TILE_CONTENT * 5);
    for (let y = 0; y < TILE_CONTENT; y++) for (let x = 0; x < TILE_CONTENT; x++) {
      const values = swatch(tile, (x + 0.5) / TILE_CONTENT, (y + 0.5) / TILE_CONTENT, x, y);
      const i = (y * TILE_CONTENT + x) * 5;
      for (let k = 0; k < 5; k++) tileBytes[i + k] = byte(values[k]);
    }
    for (let y = 0; y < TILE_PIXELS; y++) for (let x = 0; x < TILE_PIXELS; x++) {
      const sx = (x - TILE_BORDER + TILE_CONTENT) % TILE_CONTENT;
      const sy = (y - TILE_BORDER + TILE_CONTENT) % TILE_CONTENT;
      const i = (sy * TILE_CONTENT + sx) * 5;
      const j = ((oy + y) * ATLAS_SIZE + ox + x) * 4;
      albedo.set([tileBytes[i], tileBytes[i + 1], tileBytes[i + 2], 255], j);
      relief.set([tileBytes[i + 3], tileBytes[i + 4], 255, 255], j);
    }
  }
  return { albedo, relief };
}
