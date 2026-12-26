// 非公開・独立試作「秋の実物GLB並木・移動LOD統合（夜間検証 .202）」の DOM / WebGL / Three 非依存コア。
// .201 の +38m（t=50）の細い朱冠を保ち、木 5（左）が画面に映っている間は同じ既存 mapleMid GLB の
// 持ち上げパッチを奥行きで打ち切らず維持する。役の受け渡しは木 5 が画面外へ完全に出た時点だけで行い、
// 画面外では通常の近景 2＋中景 4 の割り当てへ戻す。無限に特例を増やさないよう、判定は
// 「可視（crownPatch の可視判定）」と「中景 1 枠の予約」の 2 つだけにする。
// 形・色・枠・近景 2 本＋中景 4 本・イチョウ・中継冠・低枝クリア・読み込み/失敗時フォールバックは変更しない。
// .184 の入口・ベース（astra-trees-* / astra-leafsea* / ginkgo-avenue* / scarlet-maple*）と GLB は
// 1 バイトも変えず、.182 で実画合格した次の 2 つだけを最小選択して引き継ぐ。
//   1. 走行位置に合わせて実物 GLB の近景 2 本＋中景 4 本（常に 6 インスタンス）を付け替える計画。
//      走行で変わってもファイルは読み直さず、同じ 6 インスタンスの行き先だけを移す。
//   2. 実物のすぐ先を低ポリの「中継冠」（共有形状 1 ジオメトリ・InstancedMesh 1 ドローコール）で
//      つなぎ、実物 GLB の幅・葉の高さ・色から既存の手続き樹冠へ k=0..4 で滑らかに寄せる。
//      楓は .188 の実画不合格を受け、可視の前方へは置かず 96m の地平線より先だけに限る
//      （イチョウの中継冠は .188 の合格状態のまま）。
// - 遠景へ高ポリ GLB を複製しない（遠景 GLB は常に 0 本）。中継冠は 1 入口あたり最大 10 枠だけ。
// - 木の本数・trees 配列・固定 seed・既存の枝・GLB・葉層は変えない。置き換えは描画インスタンスだけ。
// - 楓は「実物が最初から前方で主役」になるよう、近景・中景は前方の可視木から選ぶ。
//   .188 の手前の低枝クリア外の旧木を中継冠へ置き換える経路は既定で使わない（旧 .184 と同じく
//   その木は既存の手続き冠のまま）。楓の中継冠は見えない距離（96m の地平線より先）だけに置き、
//   可視の前方へは出さない。イチョウの中継冠・色・本数は .188 の合格状態から一切変えない。
// - 中継冠の幅は車線端＋車体半幅＋余白を越えないよう既存 GLB の実測値から安全側に制限する。
// - 色は写真の朱（楓）／黄金（イチョウ）の色相を保ち、暗いえんじの塊へ落とさない。
import {
  ASTRA_TREE_MASTERS, astraYawDeg, projectToNdc, MAPLE_REAL, fitMapleScale, mapleReachUpTo,
} from './astra-trees-core.js';

const num = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = v => clamp(v, 0, 1);
const round4 = v => Math.round(v * 1e4) / 1e4;
const round6 = v => Math.round(v * 1e6) / 1e6;
const smooth01 = t => { const s = clamp01(t); return s * s * (3 - 2 * s); };
const lerp = (a, b, t) => a + (b - a) * t;

// 固定 seed の決定的な 0..1。乱数・時刻・毎フレームの計算は使わない。
function unitOf(seed) {
  let a = (Number(seed) >>> 0) || 0;
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// GLB 実物の樹冠プロファイル（葉の最下点 leafMinY から樹頂 height までを 0..1 に正規化し、
// 各高さ帯の最大水平半径を全体の最大半径で割った値。Astra 6.2 の game GLB 頂点から実測）。
const GINKGO_PROFILE = Object.freeze([
  Object.freeze([0.042, 0.615]), Object.freeze([0.125, 0.717]), Object.freeze([0.208, 0.84]),
  Object.freeze([0.292, 0.814]), Object.freeze([0.375, 1]), Object.freeze([0.458, 0.999]),
  Object.freeze([0.542, 0.928]), Object.freeze([0.625, 0.917]), Object.freeze([0.708, 0.843]),
  Object.freeze([0.792, 0.781]), Object.freeze([0.875, 0.746]), Object.freeze([0.958, 0.521]),
]);
const MAPLE_PROFILE = Object.freeze([
  Object.freeze([0.042, 0.762]), Object.freeze([0.125, 0.855]), Object.freeze([0.208, 0.87]),
  Object.freeze([0.292, 0.883]), Object.freeze([0.375, 0.837]), Object.freeze([0.458, 0.858]),
  Object.freeze([0.542, 0.976]), Object.freeze([0.625, 1]), Object.freeze([0.708, 0.996]),
  Object.freeze([0.792, 0.999]), Object.freeze([0.875, 0.911]), Object.freeze([0.958, 0.494]),
]);

// .184 の実測（既存シーン＋実物 GLB 6 本）を基準にした上限。
// - real: .184 が既に描いていた実物 GLB の draw / tri を超えない（12 メッシュ / 195108・134400）。
// - scene: .182 で実画合格した中継冠 10 枠（+1 draw / +3000 tri）まで。遠景 GLB は 0 本。
export const LOD_CONTINUITY = Object.freeze({
  version: 'night-202',
  nearPerSide: 1,              // 近景 near は左右 1 本ずつ = 2 本（game GLB）
  midPerSide: 2,               // 中景 mid は左右 2 本ずつ = 4 本（mid GLB）
  transitionPerSide: 5,        // 中継冠は左右 5 本ずつ = 最大 10 枠（低ポリ 1 メッシュ）
  windowStep: 3.2,             // カメラがこれだけ動いたときだけ計画を見直す [m]
  horizon: 96,                 // 対象にする奥行きの上限 [m]
  // 楓: .188 の手前の中継冠置換は使わない（可視の旧木は .184 と同じく手続き冠のまま）。
  //  mapleTransitionMinDepth は楓の中継冠を置ける最小奥行き。horizon と同じ 96m なので
  //  既定の可視窓（depth <= 96m）には 1 枠も置かれない。96m より先へ延ばした時だけ遠方の接続に使う。
  mapleRelay: false,           // 低枝クリア外の手前の旧木を中継冠へ置き換えない
  mapleTransitionMinDepth: 96, // 楓の中継冠を置く最小奥行き [m]（可視窓の外）
  budgets: Object.freeze({
    ginkgo: Object.freeze({drawCallsMax: 28, trianglesMax: 314054, realDrawCallsMax: 12, realTrianglesMax: 195108}),
    maple: Object.freeze({drawCallsMax: 29, trianglesMax: 278862, realDrawCallsMax: 12, realTrianglesMax: 134400}),
  }),
  base184: Object.freeze({
    ginkgo: Object.freeze({drawCalls: 27, triangles: 311054, sceneDrawCalls: 15, sceneTriangles: 115946}),
    maple: Object.freeze({drawCalls: 28, triangles: 275862, sceneDrawCalls: 16, sceneTriangles: 141462}),
  }),
  geometry: Object.freeze({radialSegments: 10, branches: 5}),
  species: Object.freeze({
    ginkgo: Object.freeze({
      kind: 'ginkgo', label: '黄金のイチョウ並木',
      minAbsX: 7.0, visibilityHeightFrac: 0,
      nearAsset: 'ginkgoGame', midAsset: 'ginkgoMid',
      baseScale: 0.86, scaleClamp: Object.freeze([0.80, 0.90]), scaleVariation: Object.freeze([0.97, 1.025]),
      yawPatternDeg: Object.freeze([-8, -4, 0, 4, 8]),
      visibleNdcLimit: 0.95, yLimit: 1.05,
      // sRGB の色。real は実物アトラス平均（0.97, 0.79, 0.29）の黄金、outer は既存の手続きの
      // 近景冠（陽の黄金〜琥珀）へ寄せた黄金。どちらも黄金の色相から離れない。
      palette: Object.freeze({
        real: Object.freeze([Object.freeze([0.97, 0.79, 0.29]), Object.freeze([1.0, 0.90, 0.55]), Object.freeze([0.86, 0.66, 0.22])]),
        outer: Object.freeze([Object.freeze([0.95, 0.76, 0.32]), Object.freeze([0.90, 0.70, 0.24]), Object.freeze([0.76, 0.54, 0.16])]),
        branch: Object.freeze([0.64, 0.46, 0.24]), emissiveHex: 0x6b4a12, emissiveIntensity: 0.22,
      }),
      height: 13.9212, leafMinY: 2.055, profile: GINKGO_PROFILE,
    }),
    maple: Object.freeze({
      kind: 'maple', label: '紅葉の道',
      minVerge: MAPLE_REAL.minVerge, visibilityHeightFrac: 0.55,
      nearAsset: 'mapleGame', midAsset: 'mapleMid',
      scaleVariation: MAPLE_REAL.scaleVariation,
      yawPatternDeg: MAPLE_REAL.yawPatternDeg,
      visibleNdcLimit: MAPLE_REAL.visibleNdcLimit, yLimit: 1.25,
      // 低枝クリア（.184 の既存実測）。中継冠も同じ車線端＋車体半幅＋余白を守る。
      carEnvelope: MAPLE_REAL.carEnvelope, clearanceMargin: MAPLE_REAL.clearanceMargin,
      lowCanopyTop: MAPLE_REAL.lowCanopyTop, minRelayRadius: 1.2,
      // sRGB の色。real は実物アトラス平均（0.86, 0.21, 0.12）の朱、outer は既存の楓の朱〜赤橙。
      palette: Object.freeze({
        real: Object.freeze([Object.freeze([0.86, 0.21, 0.12]), Object.freeze([0.97, 0.37, 0.17]), Object.freeze([0.68, 0.13, 0.10])]),
        outer: Object.freeze([Object.freeze([0.86, 0.22, 0.13]), Object.freeze([0.94, 0.36, 0.17]), Object.freeze([0.62, 0.12, 0.10])]),
        branch: Object.freeze([0.50, 0.32, 0.25]), emissiveHex: 0x4a120e, emissiveIntensity: 0.20,
      }),
      height: 8.7683, leafMinY: 1.556, profile: MAPLE_PROFILE,
      // .202: 木 5（左）が画面に映っている間ずっと同じ形で維持する局部パッチ（木 5 だけの 1 本）。
      // 既存の実物 mapleMid GLB を高さ範囲の下限相当まで縮め、木の高さに合わせて持ち上げ、低い枝葉
      // （2.5m 以下）を車線端＋車体半幅＋余白の外へ逃がす。奥行き 8〜20m の専用窓は使わず、可視判定は
      // 実物 GLB の最大樹冠半径（×余白）で膨らませた円柱サンプルが画面内 [-1,1] に入るかで決める。
      // 画面外へ完全に出たら役を解放し、通常の近景 2＋中景 4 へ戻す。
      crownPatch: Object.freeze({
        enabled: true,
        treeId: 5, side: -1,
        asset: 'mapleMid',           // 予算内に収まる既存の実物 GLB（中景 1 枠を予約して使う）
        visibleMargin: 1.05,         // 樹冠半径に掛ける保守余白（早すぎる受け渡しを防ぐ）
        radialSamples: 12,           // 円柱まわりの投影サンプル数
        visibleDepthMin: 0.6,        // これより手前は可視候補にしない [m]
        visibleNdcMax: 1.0,          // 画面端の NDC（ここを完全に外れた時だけ解放）
      }),
    }),
  }),
});

export function speciesPolicy(species = 'ginkgo', config = LOD_CONTINUITY) {
  const p = config?.species?.[species];
  if (!p) throw new Error('未定義の樹種です: ' + species);
  return p;
}

// 実物 GLB 1 本のスケール。既存 .184 の式（イチョウは 0.80〜0.90、楓は fitMapleScale）と同じ。
export function slotScaleFor(species, tree, config = LOD_CONTINUITY) {
  const p = speciesPolicy(species, config);
  const id = num(tree?.id);
  if (species === 'ginkgo') {
    const [lo, hi] = p.scaleVariation;
    const vary = lo + (hi - lo) * unitOf(((id + 1) * 0x85EBCA6B) ^ 0x67696E6B);
    return round4(clamp(num(p.baseScale, 0.86) * vary, p.scaleClamp[0], p.scaleClamp[1]));
  }
  const fit = fitMapleScale(tree?.u, MAPLE_REAL) ?? MAPLE_REAL.scaleMin;
  const [lo, hi] = p.scaleVariation;
  const vary = lo + (hi - lo) * unitOf(((id + 1) * 0x9E3779B1) ^ 0x61737472);
  const h = ASTRA_TREE_MASTERS.assets[p.nearAsset].height;
  return round4(clamp(fit * vary, MAPLE_REAL.heightMin / h, MAPLE_REAL.heightMax / h));
}

function yawOf(tree, p) {
  const deg = astraYawDeg(tree.id, p);
  return {yawDeg: deg, yaw: round6(deg * Math.PI / 180)};
}

function realCrownDims(p, scale) {
  const a = ASTRA_TREE_MASTERS.assets[p.nearAsset];
  return {
    startY: num(a.leafMinY) * scale,
    endY: num(a.height) * scale,
    rx: ((num(a.crownRadiusX?.[0], 0) + num(a.crownRadiusX?.[1], 0)) * 0.5) * scale,
    rz: ((num(a.crownRadiusZ?.[0], 0) + num(a.crownRadiusZ?.[1], 0)) * 0.5) * scale,
  };
}

// 既存の手続き樹冠のローカル寸法（地面から見た葉の始まり・樹頂・半径）。中継冠の外側の寄せ先。
export function proceduralCrownDims(species, tree, config = LOD_CONTINUITY) {
  const p = speciesPolicy(species, config);
  if (species === 'ginkgo') {
    const r = num(tree?.crownRadius, 2.0);
    return {startY: num(tree?.crownBase, 4.7), endY: num(tree?.height, p.height), rx: r, rz: r};
  }
  const h = num(tree?.height, p.height), w = num(tree?.crownW, h * 0.6);
  return {startY: round4(h * 0.34), endY: h, rx: round4(w * 0.5), rz: round4(w * 0.5)};
}

// 中継冠 k（0=実物のすぐ先、4=既存の手続きへ最も近い）の色。sRGB [r,g,b]。
export function transitionColor(species, tree, k, blend, config = LOD_CONTINUITY) {
  const p = speciesPolicy(species, config);
  const r = unitOf(((num(tree?.id) + 1) * 0x9E3779B1) ^ 0x6C6F6431 ^ ((num(k) + 1) * 0x45D9F3B));
  const pick = r < 0.2 ? 2 : r < 0.68 ? 0 : 1;
  const real = p.palette.real[pick], outer = p.palette.outer[pick];
  const b = clamp01(num(blend, 0));
  return Object.freeze(real.map((ch, i) => round4(lerp(ch, outer[i], b))));
}

// 楓の低枝クリア余白（m）。実物 GLB は低い枝葉の張り出し、中継冠は半径で測る。0 以上で合格。
export function mapleLaneClearance(tree, dims, config = LOD_CONTINUITY) {
  const p = speciesPolicy('maple', config);
  const u = Math.abs(num(tree?.u));
  const used = num(dims?.width) > 0 ? num(dims.width) : (num(dims?.lowBranchReach) > 0 ? num(dims.lowBranchReach) : 0);
  return round4(u - p.carEnvelope - p.clearanceMargin - used);
}

// .201 局所パッチ：既存の実物 GLB を持ち上げたときの寸法と低枝クリア。
// - スケールは既存の楓の高さ範囲の下限（heightMin）に相当する大きさにし、持ち上げ lift で
//   全体の高さ（endY）を元の木の高さに合わせる。冠の上端は元の手続き冠より高く届く。
// - 低い枝葉の判定は「地面から 2.5m 以下」のまま。持ち上げ分 lift を差し引いた生の高さで
//   既存の実測表 mapleReachUpTo を引き、スケール後の張り出しが車線の外にあることを確かめる。
export function mapleRaisedPatchMetrics(tree, config = LOD_CONTINUITY) {
  const p = speciesPolicy('maple', config);
  const patch = p.crownPatch;
  const asset = ASTRA_TREE_MASTERS.assets[patch?.asset ?? p.midAsset];
  const scale = round4(clamp(MAPLE_REAL.heightMin / asset.height, MAPLE_REAL.scaleMin, MAPLE_REAL.scaleMax));
  const targetHeight = clamp(num(tree?.height, MAPLE_REAL.heightMin), MAPLE_REAL.heightMin, MAPLE_REAL.heightMax);
  const lift = round4(targetHeight - asset.height * scale);
  const rawLowTop = Math.max(0, (p.lowCanopyTop - lift) / Math.max(1e-6, scale));
  const lowBranchReach = round4(mapleReachUpTo(rawLowTop) * scale);
  return Object.freeze({
    asset: patch?.asset ?? p.midAsset,
    scale, lift, targetHeight: round4(targetHeight),
    startY: round4(num(asset.leafMinY) * scale + lift),
    endY: round4(asset.height * scale + lift),
    rawLowTop: round4(rawLowTop), lowBranchReach,
    laneClearance: round4(Math.abs(num(tree?.u)) - p.carEnvelope - p.clearanceMargin - lowBranchReach),
  });
}

// .202: 木 5 の持ち上げパッチが画面に映っているか。既存実物 GLB の最大樹冠半径に保守余白を掛けた
// 円柱（高さ 0〜targetHeight）の代表点を投影し、1 点でも画面内 NDC [-1,1] かつ奥行き範囲内なら可視。
// 奥行き 8〜20m のような専用窓は使わない。呼び出しごとに固定の代表点だけを見る決定的な純関数。
export function maplePatchOnScreen(tree, point, pose, aspect = 16 / 9, config = LOD_CONTINUITY) {
  const p = speciesPolicy('maple', config);
  const patch = p.crownPatch;
  if (!patch?.enabled || !pose?.position || !pose?.target) return false;
  const m = mapleRaisedPatchMetrics(tree, config);
  if (m.laneClearance < -1e-3) return false;
  const a = ASTRA_TREE_MASTERS.assets[m.asset];
  const radii = [a.crownRadiusX?.[0], a.crownRadiusX?.[1], a.crownRadiusZ?.[0], a.crownRadiusZ?.[1]].map(v => num(v, 0));
  const radius = Math.max(...radii) * m.scale * num(patch.visibleMargin, 1.05);
  const x = num(point?.x), y = num(point?.y ?? point?.groundY), z = num(point?.z);
  const heights = [0, m.targetHeight * 0.5, m.targetHeight];
  const samples = Math.max(4, Math.trunc(num(patch.radialSamples, 12)));
  const depthMin = num(patch.visibleDepthMin, 0.6);
  const ndcMax = num(patch.visibleNdcMax, 1.0) + 1e-6;
  const check = px => {
    const ndc = projectToNdc(pose, px, aspect);
    return !!ndc && ndc.depth >= depthMin && ndc.depth <= config.horizon
      && Math.abs(ndc.x) <= ndcMax && Math.abs(ndc.y) <= ndcMax;
  };
  for (const h of heights) {
    if (check([x, y + h, z])) return true;
    for (let i = 0; i < samples; i++) {
      const ang = (i / samples) * Math.PI * 2;
      if (check([x + Math.cos(ang) * radius, y + h, z + Math.sin(ang) * radius])) return true;
    }
  }
  return false;
}

function buildSlot(p, c, slot, assetKey) {
  const tree = c.tr;
  const a = ASTRA_TREE_MASTERS.assets[assetKey];
  const scale = slotScaleFor(p.kind, tree);
  const yaw = yawOf(tree, p);
  const base = {
    species: p.kind, slot, asset: assetKey, lod: a.lod, treeId: tree.id, side: tree.side,
    sourceLod: tree.lod ?? null,
    x: round4(c.x), y: round4(c.groundY), z: round4(c.z), depth: round4(c.depth),
    yawDeg: yaw.yawDeg, yaw: yaw.yaw, scale, height: round4(a.height * scale),
  };
  if (p.kind === 'maple') {
    const rawReach = mapleReachUpTo(p.lowCanopyTop / Math.max(1e-6, scale));
    const lowBranchReach = round4(rawReach * scale);
    base.u = round4(tree.u);
    base.relay = false;
    base.lowBranchReach = lowBranchReach;
    base.laneClearance = round4(Math.abs(tree.u) - p.carEnvelope - p.clearanceMargin - lowBranchReach);
  }
  return Object.freeze(base);
}

function buildPatchSlot(p, c, config) {
  const tree = c.tr;
  const patch = p.crownPatch;
  const m = mapleRaisedPatchMetrics(tree, config);
  const a = ASTRA_TREE_MASTERS.assets[m.asset];
  const yaw = yawOf(tree, p);
  return Object.freeze({
    species: p.kind, slot: 'patch', patch: true, asset: m.asset, lod: a.lod, treeId: tree.id, side: tree.side,
    sourceLod: tree.lod ?? null,
    x: round4(c.x), y: round4(c.groundY), z: round4(c.z), depth: round4(c.depth),
    yawDeg: yaw.yawDeg, yaw: yaw.yaw, scale: m.scale, height: round4(a.height * m.scale),
    // 実物 GLB を y + lift に置く。冠の下端 startY・上端 endY は地面からの高さ。
    lift: m.lift, startY: m.startY, endY: m.endY, targetHeight: m.targetHeight,
    u: round4(tree.u), relay: false,
    lowBranchReach: m.lowBranchReach, laneClearance: m.laneClearance,
    rawLowTop: m.rawLowTop, widthLimit: null, clearanceClamped: false,
    reason: 'raised-real-maple-glb',
  });
}

function buildTransitionSlot(p, c, side, k, config, opts = {}) {
  const tree = c.tr;
  const scale = slotScaleFor(p.kind, tree);
  const real = realCrownDims(p, scale);
  const proc = proceduralCrownDims(p.kind, tree, config);
  const blend = round4(smooth01(k / Math.max(1, config.transitionPerSide - 1)));
  const mix = (a, b) => round4(lerp(a, b, blend));
  const yaw = yawOf(tree, p);
  let widthX = mix(real.rx, proc.rx), widthZ = mix(real.rz, proc.rz);
  const widthLimit = Number.isFinite(opts.widthLimit) ? opts.widthLimit : Infinity;
  const clamped = widthX > widthLimit + 1e-9 || widthZ > widthLimit + 1e-9;
  widthX = Math.min(widthX, widthLimit);
  widthZ = Math.min(widthZ, widthLimit);
  const base = {
    species: p.kind, slot: 'transition', treeId: tree.id, side, sourceLod: tree.lod ?? null, k, blend,
    x: round4(c.x), y: round4(c.groundY), z: round4(c.z), depth: round4(c.depth),
    yawDeg: yaw.yawDeg, yaw: yaw.yaw, scale,
    startY: mix(real.startY, proc.startY), endY: mix(real.endY, proc.endY),
    widthX: round4(widthX), widthZ: round4(widthZ),
    color: transitionColor(p.kind, tree, k, blend, config),
  };
  if (p.kind === 'maple') {
    base.u = round4(tree.u);
    base.relay = opts.relay === true;
    base.widthLimit = Number.isFinite(widthLimit) ? round4(widthLimit) : null;
    base.clearanceClamped = clamped;
    base.laneClearance = mapleLaneClearance(tree, {width: Math.max(widthX, widthZ)}, config);
  } else {
    base.relay = false;
  }
  return Object.freeze(base);
}

// 走行位置（カメラ pose）から、左右それぞれの木へ近景 1 本（game）→中景 2 本（mid）→中継冠 5 本を割り当てる。
// - イチョウ: .182 の実画合格どおり、可視の近景候補だけを使い、その先の手続き木へ中継冠を置く（不変）。
// - 楓: 近景・中景は前方の可視で低枝クリアを満たす木から選ぶ（.184 と同じ）。低枝クリアを満たさない
//   手前の旧木は中継冠へ置き換えず、既存の手続き冠のまま残す。中継冠は mapleTransitionMinDepth
//   （既定 96m = horizon）より奥の木だけに限るので、既定の可視窓には 1 枠も出ない。
//   k=0 が最も手前、k=4 が最も奥（枠が使われる場合）。
// - .202 楓の局所パッチ: crownPatch に指定した 1 本（木 5・左）が画面に映っている間だけ、既存の
//   実物 mapleMid GLB を持ち上げた patch スロットを 1 本使う。奥行きの専用窓は持たず、可視判定
//   maplePatchOnScreen が画面外を返した時点で役を解放する。パッチは同じ側の中景 1 枠を予約して
//   使うので、同時表示は常に 6 GLB インスタンス以内・予算上限以下（+2 draw / +12764 tri）。
export function planLodWindow(trees, {pose, aspect = 16 / 9, species = 'ginkgo', config = LOD_CONTINUITY, roadPoint = null} = {}) {
  if (!Array.isArray(trees)) throw new TypeError('trees 配列が必要です');
  if (!pose || !pose.position || !pose.target) throw new TypeError('pose が必要です');
  const p = speciesPolicy(species, config);
  const relayMode = species === 'maple' && config.mapleRelay === true;
  const patchCfg = species === 'maple' && p.crownPatch?.enabled && !relayMode ? p.crownPatch : null;
  const mapleMinDepth = species === 'maple' && Number.isFinite(Number(config.mapleTransitionMinDepth))
    ? Number(config.mapleTransitionMinDepth) : -Infinity;
  const candidates = [], patchCandidates = [];
  for (const tr of trees) {
    if (p.minAbsX != null && Math.abs(num(tr.x)) < p.minAbsX) continue;
    const isPatchTree = !!patchCfg && num(tr.id) === num(patchCfg.treeId) && num(tr.side) === num(patchCfg.side);
    let eligible = true, allowed = Infinity;
    if (p.minVerge != null) {
      const uAbs = Math.abs(num(tr.u));
      if (relayMode) {
        allowed = uAbs - p.carEnvelope - p.clearanceMargin;
        eligible = uAbs >= p.minVerge && fitMapleScale(tr.u, MAPLE_REAL) !== null;
        if (!eligible && !(allowed >= p.minRelayRadius)) continue;
      } else if (uAbs < p.minVerge && !isPatchTree) continue;
    }
    let x = num(tr.x), y = num(tr.groundY, 0), z = num(tr.z);
    if (typeof roadPoint === 'function') {
      const rp = roadPoint(tr.t, tr.u);
      if (!rp) continue;
      x = num(rp[0], x); y = num(tr.groundY, num(rp[1], 0)); z = num(rp[2], z);
    }
    const visY = y + num(tr.height, p.height) * num(p.visibilityHeightFrac, 0);
    const ndc = projectToNdc(pose, [x, visY, z], aspect);
    if (isPatchTree) {
      // 木 5 は専用の可視判定（樹冠の広がり込み）だけで決める。画面外なら候補にせず手続き冠へ戻す。
      if (maplePatchOnScreen(tr, {x, y, z}, pose, aspect, config)) {
        patchCandidates.push({tr, depth: ndc ? ndc.depth : patchCfg.visibleDepthMin, x, z, groundY: y});
      }
      continue; // 局所パッチの木は従来の近景・中景・中継冠の候補には入れない
    }
    if (!ndc || ndc.depth < 0.6 || ndc.depth > config.horizon) continue;
    if (Math.abs(ndc.x) > p.visibleNdcLimit || Math.abs(ndc.y) > p.yLimit) continue;
    candidates.push({tr, depth: ndc.depth, x, z, groundY: y, eligible, allowed});
  }
  // パッチは先に確定し、同じ側の中景枠を 1 つ予約する。予備枠の競合は「パッチが優先、同じ側の
  // 中景は残り枠数だけ」で解く（近景 2＋中景 3＋パッチ 1 = 常に 6 GLB インスタンス以内）。
  const patch = [];
  if (patchCfg && patchCandidates.length) {
    const c = patchCandidates.slice().sort((a, b) => a.depth - b.depth || a.tr.id - b.tr.id)[0];
    const slot = buildPatchSlot(p, c, config);
    if (slot.laneClearance >= -1e-3) patch.push(slot);
  }
  const reservedSide = patch.length ? patch[0].side : null;
  const near = [], mid = [], transition = [];
  for (const side of [-1, 1]) {
    const row = candidates.filter(c => c.tr.side === side).sort((a, b) => a.depth - b.depth || a.tr.id - b.tr.id);
    if (relayMode) {
      const eligibleRow = row.filter(c => c.eligible);
      const used = new Set();
      const nearC = eligibleRow[0];
      if (nearC) { near.push(buildSlot(p, nearC, 'near', p.nearAsset)); used.add(nearC.tr.id); }
      for (let i = 1; i <= config.midPerSide; i++) {
        const c = eligibleRow[i];
        if (c) { mid.push(buildSlot(p, c, 'mid', p.midAsset)); used.add(c.tr.id); }
      }
      const relayRow = row.filter(c => !used.has(c.tr.id) && c.allowed >= p.minRelayRadius && c.depth > mapleMinDepth);
      for (let k = 0; k < config.transitionPerSide; k++) {
        const c = relayRow[k];
        if (!c) break;
        transition.push(buildTransitionSlot(p, c, side, k, config, {relay: true, widthLimit: c.allowed}));
      }
    } else {
      const take = config.nearPerSide + config.midPerSide + config.transitionPerSide;
      const sideRow = row.slice(0, take);
      for (let i = 0; i < config.nearPerSide; i++) if (sideRow[i]) near.push(buildSlot(p, sideRow[i], 'near', p.nearAsset));
      // パッチがある側だけ中景を 1 枠減らして予約する（ginkgo と画面外の楓は従来どおり 2 枠）。
      const midCap = config.midPerSide - (reservedSide === side ? 1 : 0);
      for (let i = 0; i < midCap; i++) {
        const c = sideRow[config.nearPerSide + i];
        if (c) mid.push(buildSlot(p, c, 'mid', p.midAsset));
      }
      const base = config.nearPerSide + midCap;
      const farRow = Number.isFinite(mapleMinDepth)
        ? row.slice(base).filter(c => c.depth > mapleMinDepth).slice(0, config.transitionPerSide)
        : sideRow.slice(base);
      for (let k = 0; k < config.transitionPerSide; k++) {
        const c = farRow[k];
        if (c) transition.push(buildTransitionSlot(p, c, side, k, config, {relay: false}));
      }
    }
  }
  const slots = Object.freeze([...near, ...mid, ...patch, ...transition]);
  const hiddenTreeIds = Object.freeze([...new Set(slots.map(s => s.treeId))].sort((a, b) => a - b));
  return Object.freeze({
    kind: p.kind, label: p.label, nearMax: config.nearPerSide * 2, slots,
    near: Object.freeze(near), mid: Object.freeze(mid), patch: Object.freeze(patch), transition: Object.freeze(transition),
    hiddenTreeIds, far: Object.freeze([]),
    files: Object.freeze([p.nearAsset, p.midAsset]),
    transitionCapacity: config.transitionPerSide * 2,
    relayTrees: transition.filter(s => s.relay).length,
    patchTrees: patch.length,
    anchor: Object.freeze({x: round4(pose.position[0]), y: round4(pose.position[1]), z: round4(pose.position[2])}),
  });
}

// 付け替えの有無だけを見る署名（奥行きの小数変化では変わらない）。
export function windowSignature(plan) {
  const ids = arr => arr.map(s => `${s.side}:${s.treeId}`).join(',');
  return [plan.kind, ids(plan.near), ids(plan.mid), ids(plan.patch ?? []), ids(plan.transition)].join('|');
}

export function movedEnough(lastPose, pose, step = LOD_CONTINUITY.windowStep) {
  if (!lastPose || !lastPose.position || !pose?.position) return true;
  const dx = num(pose.position[0]) - num(lastPose.position[0]);
  const dz = num(pose.position[2]) - num(lastPose.position[2]);
  return Math.hypot(dx, dz) >= step;
}

// 共有形状 1 個あたりの三角形数（冠の側面＋上下の蓋＋枝 5 本×4 面）。
export function transitionTriangles(species = 'ginkgo', config = LOD_CONTINUITY) {
  const p = speciesPolicy(species, config);
  const seg = config.geometry.radialSegments;
  const rings = p.profile.length + 2;
  return 2 * seg * (rings - 1) + 2 * seg + config.geometry.branches * 4;
}

// 追加負荷とシーン全体の見積り。base を渡すと既存シーンとの合計も返す。
export function continuityBudget(plan, {base = null, config = LOD_CONTINUITY} = {}) {
  const assets = ASTRA_TREE_MASTERS.assets;
  const sum = slots => slots.reduce((acc, s) => {
    const a = assets[s.asset];
    acc.triangles += a.triangles; acc.vertices += a.vertices; acc.meshes += a.meshes; acc.instances += 1;
    return acc;
  }, {triangles: 0, vertices: 0, meshes: 0, instances: 0});
  const near = sum(plan.near), mid = sum(plan.mid), patch = sum(plan.patch ?? []);
  const glb = {
    triangles: near.triangles + mid.triangles + patch.triangles,
    vertices: near.vertices + mid.vertices + patch.vertices,
    meshes: near.meshes + mid.meshes + patch.meshes,
    instances: near.instances + mid.instances + patch.instances,
  };
  const capacity = config.transitionPerSide * 2;
  const perCrown = transitionTriangles(plan.kind, config);
  const transition = {triangles: perCrown * capacity, instances: capacity, capacity, used: plan.transition.length, meshes: 1, trianglesPerCrown: perCrown};
  const added = {triangles: glb.triangles + transition.triangles, meshes: glb.meshes + transition.meshes};
  const scene = base
    ? {triangles: num(base.triangles) + added.triangles, drawCalls: num(base.meshes) + added.meshes}
    : null;
  return Object.freeze({
    kind: plan.kind, nearTrees: plan.near.length, midTrees: plan.mid.length, patchTrees: patch.instances,
    transitionTrees: plan.transition.length, relayTrees: plan.relayTrees ?? 0,
    transitionCapacity: capacity, farGlbTrees: 0, files: plan.files.length, fileKeys: plan.files,
    near: Object.freeze(near), mid: Object.freeze(mid), patch: Object.freeze(patch), glb: Object.freeze(glb),
    transition: Object.freeze(transition), added: Object.freeze(added),
    scene: scene ? Object.freeze(scene) : null,
    geometryCopies: glb.instances, uniqueGeometriesPerAsset: 1,
  });
}

// 実物 GLB の draw / tri は .184 の既存実測を超えず、中継冠を含む合計は上限内かを判定する。
export function checkContinuityBudget(budget, config = LOD_CONTINUITY) {
  const limits = config.budgets[budget.kind] ?? config.budgets.ginkgo;
  if (!budget.scene) return Object.freeze({ok: false, reason: 'base シーンの三角形・draw が必要です', limits});
  const drawOk = budget.scene.drawCalls <= limits.drawCallsMax;
  const triOk = budget.scene.triangles <= limits.trianglesMax;
  const realDrawOk = budget.glb.meshes <= limits.realDrawCallsMax;
  const realTriOk = budget.glb.triangles <= limits.realTrianglesMax;
  const realOk = realDrawOk && realTriOk;
  return Object.freeze({
    ok: drawOk && triOk && realOk, drawOk, triOk, realOk, realDrawOk, realTriOk,
    drawCalls: budget.scene.drawCalls, triangles: budget.scene.triangles,
    realDrawCalls: budget.glb.meshes, realTriangles: budget.glb.triangles, limits,
    reason: drawOk && triOk && realOk ? '' : `draw ${budget.scene.drawCalls}/${limits.drawCallsMax}・tri ${budget.scene.triangles}/${limits.trianglesMax}・real ${budget.glb.meshes}/${limits.realDrawCallsMax}・${budget.glb.triangles}/${limits.realTrianglesMax}`,
  });
}

// 中継冠の共有形状を作るための純粋な Spec（Three 側はこれだけを見る）。
export function transitionGeometrySpec(species = 'ginkgo', config = LOD_CONTINUITY) {
  const p = speciesPolicy(species, config);
  return Object.freeze({
    species, profile: p.profile, radialSegments: config.geometry.radialSegments,
    branches: config.geometry.branches, branchColor: p.palette.branch,
    emissiveHex: p.palette.emissiveHex, emissiveIntensity: p.palette.emissiveIntensity,
    triangles: transitionTriangles(species, config),
  });
}
