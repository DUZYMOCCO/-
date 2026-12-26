// 非公開・独立試作「紅葉の道・落ち葉の海」の色+葉形プリセット。
// このファイルは DOM / WebGL / Three.js / 画像テクスチャに依存しない純データ。
// 純粋な海・踏み跡・舞い上がりモジュール（leaf-sea-core.js）は preset を引数で受け取り、
// ここにある色（tones / wake / trail）と葉形（outline / anchor / stem）だけを差し替える。
// 同じモジュールへ楓（朱の裂片）とイチョウ（金の扇形）を流せるよう、色と形をここへ分ける。

const OUTLINE_FREEZE = pts => Object.freeze(pts.map(p => Object.freeze([p[0], p[1]])));

// 楓の五裂。+y を葉先の基準にし、72° ごとの裂片先（r=1.0）と切り込み（r=0.42）を
// 交互に 10 点で結ぶ。切り込みが深いので、遠くても星形ではなく裂片の楓と読める。
function mapleOutline() {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const k = Math.floor(i / 2);
    const deg = (i % 2 === 0 ? k * 72 : (k + 0.5) * 72);
    const phi = deg * Math.PI / 180;
    const r = i % 2 === 0 ? 1.0 : 0.42;
    pts.push([Math.sin(phi) * r, 0.05 + Math.cos(phi) * r]);
  }
  return pts;
}

// イチョウの扇形。柄の付け根（幅 0.2）から左右 ±58° の扇形に広がり、上端の弧の
// 中央だけが r=0.52 まで切れ込む（中央の切れ込み）。11 点の輪郭。楓の裂片とは
// 明らかに違う「広い扇形＋上端中央の切れ込み」になる。
function ginkgoOutline() {
  const pts = [];
  const y0 = 0.05;
  pts.push([-0.10, 0.02]);
  for (const phi of [-1.02, -0.52, -0.14]) pts.push([Math.sin(phi), y0 + Math.cos(phi)]);
  pts.push([Math.sin(-0.07) * 0.68, y0 + Math.cos(-0.07) * 0.68]);
  pts.push([0, y0 + 0.52]);
  pts.push([Math.sin(0.07) * 0.68, y0 + Math.cos(0.07) * 0.68]);
  for (const phi of [0.14, 0.52, 1.02]) pts.push([Math.sin(phi), y0 + Math.cos(phi)]);
  pts.push([0.10, 0.02]);
  return pts;
}

const OUTLINE_MAPLE = OUTLINE_FREEZE(mapleOutline());
const OUTLINE_GINKGO = OUTLINE_FREEZE(ginkgoOutline());

// 楓：朱の裂片。朱〜赤橙を主役に、濃紅を差し色、橙を小さな光に使う。8 色・8 重み（計 1）。
export const MAPLE_LEAF_SEA_PRESET = Object.freeze({
  id: 'maple',
  label: '楓・朱の裂片',
  species: 'Acer',
  colors: Object.freeze({
    tones: Object.freeze([0xe03a1c, 0xc9281f, 0xee5a24, 0xd8451e, 0xf07d2e, 0xa82721, 0xe94b25, 0xcf331d]),
    toneWeights: Object.freeze([0.20, 0.16, 0.16, 0.14, 0.10, 0.08, 0.10, 0.06]),
    wake: Object.freeze([0xe64a22, 0xf0682b, 0xcf2d21, 0xf2873a]),
    trail: 0x7a2a20,
  }),
  leaf: Object.freeze({
    kind: 'maple-lobed',
    outline: OUTLINE_MAPLE,
    anchor: Object.freeze([0, 0.05]),
    stem: Object.freeze({x: 0, y0: -0.28, y1: -0.62, w: 0.035}),
    lobes: 5,
  }),
});

// イチョウ：金の扇形。黄金〜山吹〜琥珀の 8 色。葉形は扇形＋上端中央の切れ込み。
export const GINKGO_LEAF_SEA_PRESET = Object.freeze({
  id: 'ginkgo',
  label: 'イチョウ・金の扇形',
  species: 'Ginkgo',
  colors: Object.freeze({
    tones: Object.freeze([0xf3c334, 0xe8aa22, 0xf9d95c, 0xd99a1a, 0xfbe37e, 0xc98b1c, 0xf1b72c, 0xe0a326]),
    toneWeights: Object.freeze([0.20, 0.16, 0.16, 0.14, 0.10, 0.08, 0.10, 0.06]),
    wake: Object.freeze([0xf5cf45, 0xfbe07a, 0xe6a920, 0xf9d95c]),
    trail: 0x8a6a12,
  }),
  leaf: Object.freeze({
    kind: 'ginkgo-fan',
    outline: OUTLINE_GINKGO,
    anchor: Object.freeze([0, 0.24]),
    stem: Object.freeze({x: 0, y0: 0.02, y1: -0.36, w: 0.032}),
    fanHalfAngle: 1.02,
    notchDepth: 0.48,
  }),
});

export const LEAF_SEA_PRESETS = Object.freeze({
  maple: MAPLE_LEAF_SEA_PRESET,
  ginkgo: GINKGO_LEAF_SEA_PRESET,
});

export function leafSeaPreset(key = 'maple') {
  const preset = LEAF_SEA_PRESETS[String(key || 'maple')];
  if (!preset) throw new Error(`未知の落ち葉プリセットです: ${key}`);
  return preset;
}

// プリセットの形だけを見る小さな読み出し（検査と .175 の移植境界で使う）。
export function leafSeaShape(preset) {
  const leaf = preset?.leaf;
  if (!leaf) return null;
  return Object.freeze({
    kind: leaf.kind,
    outlinePoints: leaf.outline.length,
    fanHalfAngle: leaf.fanHalfAngle ?? null,
    notchDepth: leaf.notchDepth ?? null,
    lobes: leaf.lobes ?? null,
  });
}
