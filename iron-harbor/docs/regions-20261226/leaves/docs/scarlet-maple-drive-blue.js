// 非公開・独立試作「紅葉の道・朱と青空」比較用コピー。
// 既存の紅葉の道（旧 B）はそのまま残し、同じ入口・同じ道・同じ幹位置・同じカメラのまま、
// 冠・枝・空・風だけを写真の鮮やかさに寄せて作り直した別入口のシーン。
//
// - 空は明るいシアン寄りの青。桃色の霧や暖色の色かぶりで画面全体を朱に染めない。
// - 冠は巨大な 1 群ではなく、1 本あたり 13 群（近景の 3 本だけ 16 群）の小さな紅葉の房。
//   下段の濃紅は小さく少なく、朱・赤橙・橙を横広の段に分ける。段ごとに枝が抜け、
//   外縁の房ほど小さく不揃いにして、空との隙間を作る。幹の位置は動かさず、木も傾けない。
// - 風は 3 本の短い帯に 15 枚（近い 3 枚＋遠い 12 枚）だけ。旧 B の 42 枚から増やさない。
// - 既存の初号車「鴎」、低い追従カメラ、道幅・横の余白、走行・入力・フレームポンプは
//   既存モジュールのものをそのまま使う。追加の依存・画像テクスチャ・外部通信は無い。
import * as T from '../03_field/vendor/three.module.min.js';
import {
  SCARLET_MAPLE_DRIVE, MAPLE_GUIDE,
  mulberry32, roadPoint, terrainHeightAt,
  buildTrees, buildGroundLeaves, buildWindBands, buildWindLeaves, windLeafAt,
} from './scarlet-maple-core.js';
import {
  buildSkyDome, buildRidges, buildTerrain, buildRoad, buildTrunks,
  buildGroundLeafInstances, buildGroundFleckGeometry, buildMapleLeafGeometry,
  startScarletMapleDrive,
} from './scarlet-maple-drive.js';

export {SCARLET_MAPLE_DRIVE, MAPLE_GUIDE};

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// 写真の鮮やかさを基準にした色。空は明るいシアン青、紅葉は朱〜赤橙。
// 旧 B の暗いえんじの塊は使わず、下段の濃紅も赤として読める明度に留める。
export const BLUE_MAPLE_PALETTE = Object.freeze({
  skyHorizon: 0x9feaf5, skyMid: 0x46c7ef, skyZenith: 0x1787dc,
  fog: 0xb8ebf3, sun: 0xfff0c8,
  deep: 0xab1e26, vermilion: 0xe22c19, redOrange: 0xf05424, orange: 0xf78031,
  airLeaves: Object.freeze([0xd83a1e, 0xe64a22, 0xee6a2b]),
  nearLeaf: 0xde3a1d, nearLeafGlow: 0xf58a36,
  groundLeaves: Object.freeze([0x57201b, 0x87371f, 0xba3b1e, 0xd9782d]),
  groundEdgeBases: Object.freeze([0xe4b183, 0xedc293, 0xdba278, 0xe9b78a]),
  groundFleckBody: 0xa9654e, groundFleckYellow: 0xffeba3, groundFleckRed: 0xf1764d,
  trunk: 0x503325, trunkDark: 0x2e1c15,
  roadLane: 0xb8b3a8, roadShoulder: 0x9c9386, roadEdge: 0x6d6058, roadRut: 0x584a43,
  terrainNear: 0x7b7264, terrainFar: 0x687877,
  ridgeNear: 0x83c2d9, ridgeFar: 0xb2dde9,
  hemiSky: 0xddf5ff, hemiGround: 0x4b3c38, sunLight: 0xfff0d4,
});

export const BLUE_MAPLE_ATMOSPHERE = Object.freeze({
  fogDensity: 0.0064, hemiIntensity: 1.05, sunIntensity: 2.15,
  sunPosition: Object.freeze([-36, 50, -66]),
});

// 風の短い帯。1 帯 5 枚（近い 1＋遠い 4）、3 帯で計 15 枚だけ。
// 帯の幅も旧 B の 19m×9m から 13.2m×5.6m に縮め、画面全体へ散らさない。
export const BLUE_MAPLE_WIND = Object.freeze({
  bands: 3, perBand: 5, nearQuota: Object.freeze([1, 1, 1]), nearStreamPerBand: 1,
  gapMin: 17, gapSpan: 6,
  periodMin: 9.6, periodSpan: 2.8,
  spanAcross: 13.2, spanToward: 5.6, fall: 0.30, settleHeight: 0.04,
  heightMin: 2.5, heightMax: 4.7,
  nearHeightMin: 3.0, nearHeightSpan: 1.3,
  nearStartMin: -7.4, nearStartSpan: 2.2,
  farStartMin: -7.2, farStartSpan: 3.6,
  flutterU: 0.22, flutterT: 0.18, flutterH: 0.12,
  leafSizeMin: 0.19, leafSizeSpan: 0.08, nearSizeMin: 0.34, nearSizeSpan: 0.07,
  phaseJitter: 0.05, maxDt: 0.05,
});

// 冠の 1 房。五裂の小さな葉を 10 枚、横長のスプレー状に重ねる（各葉 10 三角形 → 計 100）。
// 葉は房の幅より十分小さく、面ごとの法線ではなく葉ごとの面法線を焼くので、
// 遠目でも紙片の小面がちらつかない。葉ごとに僅かな明度差の頂点色を入れ、一枚板に見せない。
const SPRAY_LEAVES = Object.freeze([
  Object.freeze([0.00, 0.05, 0.00, -0.55, 0.20, 0.10, 0.45, 1.00]),
  Object.freeze([-0.70, 0.10, 0.10, -0.35, -0.50, -0.30, 0.41, 0.86]),
  Object.freeze([0.68, 0.08, -0.10, -0.40, 0.50, 0.32, 0.42, 0.98]),
  Object.freeze([-0.36, -0.10, -0.20, 0.45, 0.25, -0.55, 0.39, 0.80]),
  Object.freeze([0.38, -0.10, 0.22, 0.48, -0.30, 0.50, 0.40, 0.92]),
  Object.freeze([0.02, 0.23, 0.10, -0.75, 0.10, 0.18, 0.38, 0.95]),
  Object.freeze([-0.92, 0.00, 0.20, -0.15, -0.70, -0.18, 0.36, 0.88]),
  Object.freeze([0.94, 0.02, -0.18, -0.22, 0.72, 0.18, 0.37, 0.97]),
  Object.freeze([-0.58, -0.06, 0.36, 0.52, -0.28, 0.55, 0.38, 0.84]),
  Object.freeze([0.60, -0.05, -0.36, 0.55, 0.32, -0.52, 0.38, 0.90]),
]);
const LOBED_POINTS = (() => {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    const r = i % 2 === 0 ? 1.0 : 0.56; // 切れ込みを浅めにして、星形の紙片より柔らかい五裂にする。
    pts.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
  }
  return pts;
})();
export function buildBlueCanopySprayGeometry() {
  const pos = [], nor = [], col = [], e = new T.Euler(), m = new T.Matrix4(), v = new T.Vector3(), n = new T.Vector3();
  for (const [cx, cy, cz, rx, ry, rz, sc, shade] of SPRAY_LEAVES) {
    e.set(rx, ry, rz, 'XYZ');
    m.makeRotationFromEuler(e);
    n.set(0, 0, 1).applyEuler(e);
    for (let i = 0; i < 10; i++) {
      const p = LOBED_POINTS[i], q = LOBED_POINTS[(i + 1) % 10];
      pos.push(cx, cy, cz);
      v.set(p[0] * sc, p[1] * sc, 0).applyMatrix4(m);
      pos.push(cx + v.x, cy + v.y, cz + v.z);
      v.set(q[0] * sc, q[1] * sc, 0).applyMatrix4(m);
      pos.push(cx + v.x, cy + v.y, cz + v.z);
      for (let k = 0; k < 3; k++) {nor.push(n.x, n.y, n.z); col.push(shade, shade, shade);}
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

// 黒茶の枝。根元を共有せず高さをずらした 5 本が、冠の下段から上段へ横に抜ける。
// 各枝は細い四角柱（8 三角形）で計 40。1 本の木に 1 インスタンス、向きは道の外側方向。
const BRANCH_SPANS = Object.freeze([
  Object.freeze({base: Object.freeze([0, 0.02, 0.00]), tip: Object.freeze([-0.80, 0.24, 0.12]), r0: 0.015, r1: 0.005}),
  Object.freeze({base: Object.freeze([0, 0.12, 0.00]), tip: Object.freeze([0.78, 0.34, -0.12]), r0: 0.014, r1: 0.005}),
  Object.freeze({base: Object.freeze([0, 0.25, 0.00]), tip: Object.freeze([-0.58, 0.56, 0.26]), r0: 0.013, r1: 0.0045}),
  Object.freeze({base: Object.freeze([0, 0.36, 0.00]), tip: Object.freeze([0.54, 0.66, -0.26]), r0: 0.013, r1: 0.0045}),
  Object.freeze({base: Object.freeze([0, 0.48, 0.00]), tip: Object.freeze([0.05, 0.86, 0.05]), r0: 0.012, r1: 0.004}),
]);
export function buildBlueBranchGeometry() {
  const pos = [];
  const axis = new T.Vector3(), ref = new T.Vector3(), u = new T.Vector3(), w = new T.Vector3();
  const base = new T.Vector3(), tip = new T.Vector3();
  const ring = (p, r) => [
    [p.x + (u.x + w.x) * r, p.y + (u.y + w.y) * r, p.z + (u.z + w.z) * r],
    [p.x + (-u.x + w.x) * r, p.y + (-u.y + w.y) * r, p.z + (-u.z + w.z) * r],
    [p.x + (-u.x - w.x) * r, p.y + (-u.y - w.y) * r, p.z + (-u.z - w.z) * r],
    [p.x + (u.x - w.x) * r, p.y + (u.y - w.y) * r, p.z + (u.z - w.z) * r],
  ];
  for (const span of BRANCH_SPANS) {
    base.set(...span.base); tip.set(...span.tip);
    axis.copy(tip).normalize();
    ref.set(Math.abs(axis.y) > 0.9 ? 1 : 0, Math.abs(axis.y) > 0.9 ? 0 : 1, 0);
    u.crossVectors(axis, ref).normalize();
    w.crossVectors(axis, u).normalize();
    const a = ring(base, span.r0), b = ring(tip, span.r1);
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      pos.push(...a[k], ...b[k], ...b[k1], ...a[k], ...b[k1], ...a[k1]);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// 4 つの色層。下段の濃紅は 1 本に 2 房だけ・小さめ。主役は朱と赤橙、橙は上段の小房。
export const BLUE_CANOPY_LAYERS = Object.freeze([
  Object.freeze({key: 'deep', label: '冠・下段の濃紅（小さい内層）', role: 'shade', color: 'deep',
    emissive: 0x160304, sizeScale: 0.78}),
  Object.freeze({key: 'vermilion', label: '冠・下段の朱（主色）', role: 'main', color: 'vermilion',
    emissive: 0x1c0302, sizeScale: 1.0}),
  Object.freeze({key: 'redOrange', label: '冠・中段の赤橙（主色）', role: 'main', color: 'redOrange',
    emissive: 0x220802, sizeScale: 0.97}),
  Object.freeze({key: 'orange', label: '冠・上段の橙（小さい光）', role: 'accent', color: 'orange',
    emissive: 0x2a1003, sizeScale: 0.84}),
]);

// 枝の高さに合わせた 4 段。1 本あたり下段の濃紅 3・朱 6・赤橙 6・橙 5 の計 20 房。
// 房は小さく、横に重ねて続ける。lift の帯は互いに重ならない範囲で揺らす。
const CANOPY_TIER_SPEC = Object.freeze([
  Object.freeze({tier: 0, layer: 'deep', items: Object.freeze([
    Object.freeze({oz: -0.38, ox: 0.02, lift: 0.300, size: 0.62, rot: 0.35}),
    Object.freeze({oz: -0.02, ox: 0.08, lift: 0.335, size: 0.72, rot: -0.20}),
    Object.freeze({oz: 0.34, ox: 0.02, lift: 0.320, size: 0.60, rot: -0.45}),
  ])}),
  Object.freeze({tier: 1, layer: 'vermilion', items: Object.freeze([
    Object.freeze({oz: -0.78, ox: -0.42, lift: 0.405, size: 0.64, rot: -0.35}),
    Object.freeze({oz: -0.48, ox: -0.58, lift: 0.436, size: 0.86, rot: 0.22}),
    Object.freeze({oz: -0.16, ox: -0.36, lift: 0.446, size: 1.00, rot: -0.18}),
    Object.freeze({oz: 0.15, ox: -0.60, lift: 0.432, size: 0.96, rot: 0.42}),
    Object.freeze({oz: 0.46, ox: -0.34, lift: 0.442, size: 0.98, rot: -0.12}),
    Object.freeze({oz: 0.77, ox: -0.52, lift: 0.410, size: 0.66, rot: 0.36}),
  ])}),
  Object.freeze({tier: 2, layer: 'redOrange', items: Object.freeze([
    Object.freeze({oz: -0.82, ox: -0.32, lift: 0.594, size: 0.62, rot: 0.30}),
    Object.freeze({oz: -0.50, ox: -0.54, lift: 0.626, size: 0.82, rot: -0.28}),
    Object.freeze({oz: -0.16, ox: -0.28, lift: 0.606, size: 0.95, rot: 0.12}),
    Object.freeze({oz: 0.17, ox: -0.54, lift: 0.632, size: 0.94, rot: -0.45}),
    Object.freeze({oz: 0.49, ox: -0.30, lift: 0.618, size: 0.98, rot: 0.24}),
    Object.freeze({oz: 0.80, ox: -0.48, lift: 0.590, size: 0.64, rot: -0.34}),
  ])}),
  Object.freeze({tier: 3, layer: 'orange', items: Object.freeze([
    Object.freeze({oz: -0.70, ox: -0.36, lift: 0.762, size: 0.64, rot: -0.25}),
    Object.freeze({oz: -0.36, ox: -0.18, lift: 0.800, size: 0.72, rot: 0.20}),
    Object.freeze({oz: 0.00, ox: -0.30, lift: 0.774, size: 0.66, rot: 0.40}),
    Object.freeze({oz: 0.35, ox: -0.22, lift: 0.810, size: 0.74, rot: -0.15}),
    Object.freeze({oz: 0.70, ox: -0.40, lift: 0.764, size: 0.62, rot: 0.32}),
  ])}),
]);
// 近景の 3 本だけ、左右の外縁に小さな房を 6 つ足して横広の不規則な輪郭を柔らかくする。
const HERO_EDGE_SPEC = Object.freeze([
  Object.freeze({tier: 1, layer: 'vermilion', oz: -0.86, ox: -0.52, lift: 0.505, size: 0.47, rot: -0.55}),
  Object.freeze({tier: 1, layer: 'vermilion', oz: 0.84, ox: -0.48, lift: 0.490, size: 0.46, rot: 0.52}),
  Object.freeze({tier: 2, layer: 'redOrange', oz: -0.84, ox: -0.44, lift: 0.660, size: 0.47, rot: 0.48}),
  Object.freeze({tier: 2, layer: 'redOrange', oz: 0.86, ox: -0.46, lift: 0.646, size: 0.46, rot: -0.50}),
  Object.freeze({tier: 3, layer: 'orange', oz: -0.80, ox: -0.36, lift: 0.737, size: 0.43, rot: -0.30}),
  Object.freeze({tier: 3, layer: 'orange', oz: 0.80, ox: -0.40, lift: 0.770, size: 0.45, rot: 0.34}),
]);
export const BLUE_HERO_MIN_T = 12;
export const BLUE_HERO_MAX_T = 24;
export function isBlueHeroTree(tree) {
  return tree.t >= BLUE_HERO_MIN_T && tree.t <= BLUE_HERO_MAX_T;
}
const BLUE_TOWARD_ROAD = -0.16; // 主層は道の上へ少し張り出す。下段の濃紅は奥に残す。

// 固定 seed の冠の配置。乱数は木ごとに独立し、同じ seed・同じ木なら毎回同じ房になる。
// 出力の 1 要素が 1 房で、ox は道から外へ、oz は道なり、lift は冠高に対する高さ。
export function buildBlueCanopyPlan(trees, seed = SCARLET_MAPLE_DRIVE.seed) {
  const plan = [];
  for (const tr of trees) {
    const rng = mulberry32(((Number(seed) >>> 0) ^ Math.imul(tr.id + 1, 0x9E3779B1) ^ 0x51A9E) >>> 0);
    const hero = isBlueHeroTree(tr);
    const add = (spec, extra) => {
      const oz = spec.oz + (extra ? 0 : (rng() - 0.5) * 0.12);
      const toward = spec.layer === 'deep' ? 0 : BLUE_TOWARD_ROAD;
      const ox = spec.ox + toward + (rng() - 0.45) * 0.16;
      const lift = spec.lift + (extra ? (rng() - 0.5) * 0.018 : (rng() - 0.5) * 0.032);
      const size = spec.size * (extra ? 0.94 + rng() * 0.12 : 0.90 + rng() * 0.20);
      const rot = spec.rot + (rng() - 0.5) * 0.50;
      const tint = rng();
      plan.push({
        treeId: tr.id, side: tr.side, tier: spec.tier, layer: spec.layer,
        ox, oz, lift, size, rot, tint, hero, extra: !!extra,
      });
    };
    for (const tier of CANOPY_TIER_SPEC) for (const item of tier.items) add({...item, tier: tier.tier, layer: tier.layer}, false);
    if (hero) for (const item of HERO_EDGE_SPEC) add(item, true);
  }
  return plan;
}

function treeOutBasis(tr) {
  const p = roadPoint(tr.t, tr.u), cp = roadPoint(tr.t, 0);
  let outX = p[0] - cp[0], outZ = p[2] - cp[2];
  const l = Math.hypot(outX, outZ) || 1;
  outX /= l; outZ /= l;
  return {p, outX, outZ, latX: -outZ, latZ: outX, yaw: Math.atan2(-outZ, outX)};
}

function buildBlueCanopyLayer(trees, palette, layer, clusterGeo, items) {
  const mat = new T.MeshLambertMaterial({
    color: 0xffffff, side: T.DoubleSide, vertexColors: true, emissive: layer.emissive,
  });
  const mesh = new T.InstancedMesh(clusterGeo, mat, items.length);
  const dummy = new T.Object3D(), c = new T.Color();
  const base = new T.Color(palette[layer.color]);
  items.forEach((it, n) => {
    const tr = trees[it.treeId], b = treeOutBasis(tr);
    // 手前の 3 本（hero）とカメラ脇の近い木は、房を小さくして紙片の旗に見せない。
    const nearEdge = it.hero || tr.t < BLUE_HERO_MIN_T;
    const cw = tr.crownW, sx = it.size * cw * (nearEdge ? 0.245 : 0.31) * layer.sizeScale;
    // 房は小さめ。横に広く、奥行きは中程度、高さは低い。外縁ほど小さい。
    const sy = sx * (0.50 + 0.08 * it.tint);
    const sz = sx * (2.00 + 0.25 * it.tint);
    const x = b.p[0] + b.outX * it.ox * cw + b.latX * it.oz * cw;
    const z = b.p[2] + b.outZ * it.ox * cw + b.latZ * it.oz * cw;
    const y = tr.groundY + tr.height * 0.38 + it.lift * tr.crownH;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, b.yaw + it.rot, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    c.copy(base);
    c.offsetHSL(
      0.008 * (tr.shade - 0.5) + 0.010 * (it.tint - 0.5),
      0.04 * (it.tint - 0.5),
      0.035 * (tr.shade - 0.5) + 0.050 * (it.tint - 0.5),
    );
    mesh.setColorAt(n, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.name = layer.label;
  mesh.userData = {
    key: layer.key, role: layer.role, color: layer.color, perTree: 'variable',
    countByTree: items.length, heroExtra: items.filter(it => it.extra).length,
    sizeScale: layer.sizeScale, plan: items,
  };
  return mesh;
}

function buildBlueBranches(trees, palette, branchGeo) {
  const mat = new T.MeshLambertMaterial({color: 0xffffff, side: T.DoubleSide});
  const mesh = new T.InstancedMesh(branchGeo, mat, trees.length);
  const dummy = new T.Object3D(), c = new T.Color();
  const base = new T.Color(palette.trunk), dark = new T.Color(palette.trunkDark);
  trees.forEach((tr, i) => {
    const b = treeOutBasis(tr);
    dummy.position.set(b.p[0], tr.groundY + tr.height * 0.38, b.p[2]);
    // 木は傾けない。向きは道の外側方向に合わせ、冠の房と同じ水平の広がりを使う。
    dummy.rotation.set(0, b.yaw + (tr.crownType - 1) * 0.05, 0);
    dummy.scale.set(tr.crownW, tr.crownH, tr.crownW);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.copy(base).lerp(dark, 0.28 + tr.shade * 0.34);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.name = '黒茶の枝（段の隙間を横へ抜ける）';
  mesh.userData = {role: 'branch', perTree: 1, limbs: BRANCH_SPANS.length};
  return mesh;
}

// 短い風の帯を渡る赤い葉。遠い 12 枚と近い 3 枚を 2 メッシュに分ける。
function buildBlueAirLeaves(leaves, bands, palette, leafGeo, seed) {
  const farList = leaves.filter(l => !l.near), nearList = leaves.filter(l => l.near);
  const makeMesh = (list, name) => {
    const mat = new T.MeshLambertMaterial({color: 0xffffff, side: T.DoubleSide});
    const mesh = new T.InstancedMesh(leafGeo, mat, list.length);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = name;
    mesh.userData = {list};
    return mesh;
  };
  const far = makeMesh(farList, '短い風の帯・遠い赤葉（双面）');
  const near = makeMesh(nearList, '短い風の帯・近い数枚（裏返る赤葉）');
  const dummy = new T.Object3D(), c = new T.Color();
  const airTones = palette.airLeaves.map(h => new T.Color(h));
  const nearA = new T.Color(palette.nearLeaf), nearB = new T.Color(palette.nearLeafGlow);
  far.userData.farList = farList; near.userData.nearList = nearList;
  function update(time, carT = 0) {
    let n = 0;
    for (const leaf of farList) {
      const at = windLeafAt(leaf, time, bands, carT, seed, BLUE_MAPLE_WIND);
      dummy.position.set(at.world[0], at.world[1], at.world[2]);
      dummy.rotation.set(at.rotation[0], at.rotation[1], at.rotation[2]);
      dummy.scale.setScalar(leaf.size * 0.5);
      dummy.updateMatrix();
      far.setMatrixAt(n, dummy.matrix);
      c.copy(airTones[leaf.tone % airTones.length]);
      far.setColorAt(n, c);
      n++;
    }
    far.instanceMatrix.needsUpdate = true;
    if (far.instanceColor) far.instanceColor.needsUpdate = true;
    n = 0;
    for (const leaf of nearList) {
      const at = windLeafAt(leaf, time, bands, carT, seed, BLUE_MAPLE_WIND);
      dummy.position.set(at.world[0], at.world[1], at.world[2]);
      dummy.rotation.set(at.rotation[0], at.rotation[1], at.rotation[2]);
      dummy.scale.setScalar(leaf.size * 0.5);
      dummy.updateMatrix();
      near.setMatrixAt(n, dummy.matrix);
      c.copy(nearA).lerp(nearB, at.glow);
      near.setColorAt(n, c);
      n++;
    }
    near.instanceMatrix.needsUpdate = true;
    if (near.instanceColor) near.instanceColor.needsUpdate = true;
  }
  update(0, 0);
  const group = new T.Group();
  group.name = '短い風の帯を渡る楓の葉';
  group.add(far, near);
  group.userData = {update, far, near, farList, nearList};
  return {group, far, near, farList, nearList, update};
}

// シーン組み立て（WebGL なしでも Node で呼べる）。カメラ・道・車・入力は既存の入口と同じ。
export function buildBlueMapleScene(scene, options = {}) {
  const seed = options.seed ?? SCARLET_MAPLE_DRIVE.seed;
  const pal = BLUE_MAPLE_PALETTE;
  const trees = buildTrees(seed);
  const bands = buildWindBands(seed, BLUE_MAPLE_WIND);
  const airLeavesList = buildWindLeaves(seed, BLUE_MAPLE_WIND);
  const groundLeafList = buildGroundLeaves(seed);
  const leafGeo = buildMapleLeafGeometry();
  const fleckGeo = buildGroundFleckGeometry(leafGeo, pal);
  const clusterGeo = buildBlueCanopySprayGeometry();
  const branchGeo = buildBlueBranchGeometry();

  const backdrop = new T.Group();
  backdrop.name = '遠景（カメラに追従する青空と稜線）';
  const sky = buildSkyDome(pal);
  const hills = buildRidges(pal);
  const sun = new T.Mesh(
    new T.CircleGeometry(10, 24),
    new T.MeshBasicMaterial({color: pal.sun, fog: false, transparent: true, opacity: 0.90, depthWrite: false}),
  );
  sun.position.set(-52, 30, -178);
  sun.lookAt(0, 2, 0);
  sun.name = '淡い暖色の太陽';
  backdrop.add(sky, hills, sun);
  scene.add(backdrop);

  const terrain = buildTerrain(pal);
  const road = buildRoad(pal);
  const trunks = buildTrunks(trees, pal);
  const branches = buildBlueBranches(trees, pal, branchGeo);
  const plan = buildBlueCanopyPlan(trees, seed);
  const canopies = {};
  for (const layer of BLUE_CANOPY_LAYERS) {
    canopies[layer.key] = buildBlueCanopyLayer(
      trees, pal, layer, clusterGeo, plan.filter(it => it.layer === layer.key),
    );
  }
  const edgeLeftList = groundLeafList.filter(g => g.zone === 'edge' && g.side < 0);
  const edgeRightList = groundLeafList.filter(g => g.zone === 'edge' && g.side > 0);
  const rutList = groundLeafList.filter(g => g.zone === 'rut');
  const groundEdgeLeft = buildGroundLeafInstances(edgeLeftList, pal, fleckGeo,
    {flecked: true, zone: 'edge', side: -1, name: '道端の落葉・左（黄赤の薄い斑）'});
  const groundEdgeRight = buildGroundLeafInstances(edgeRightList, pal, fleckGeo,
    {flecked: true, zone: 'edge', side: 1, name: '道端の落葉・右（黄赤の薄い斑）'});
  const groundRut = buildGroundLeafInstances(rutList, pal, leafGeo,
    {flecked: false, zone: 'rut', side: 0, name: '車輪の溝の乾いた落葉'});
  const groundLeaves = new T.Group();
  groundLeaves.name = '道端と溝の乾いた落ち葉';
  groundLeaves.add(groundEdgeLeft, groundEdgeRight, groundRut);
  const air = buildBlueAirLeaves(airLeavesList, bands, pal, leafGeo, seed);

  scene.add(terrain, road, trunks, branches, ...Object.values(canopies), groundLeaves, air.group);

  scene.background = new T.Color(pal.skyHorizon);
  scene.fog = new T.FogExp2(pal.fog, BLUE_MAPLE_ATMOSPHERE.fogDensity);
  const hemi = new T.HemisphereLight(pal.hemiSky, pal.hemiGround, BLUE_MAPLE_ATMOSPHERE.hemiIntensity);
  const sunLight = new T.DirectionalLight(pal.sunLight, BLUE_MAPLE_ATMOSPHERE.sunIntensity);
  sunLight.position.set(...BLUE_MAPLE_ATMOSPHERE.sunPosition);
  scene.add(hemi, sunLight);

  function updateBackdrop(camera) {
    backdrop.position.set(camera.position.x, 0, camera.position.z);
  }
  function updateWind(time, carT = 0) {
    air.update(time, carT);
  }
  const canopySum = () => BLUE_CANOPY_LAYERS.reduce((s, l) => s + canopies[l.key].count, 0);
  function counts() {
    const canopy = {};
    for (const l of BLUE_CANOPY_LAYERS) canopy[l.key] = canopies[l.key].count;
    return {
      trees: trees.length, trunks: trunks.count, branches: branches.count,
      canopy,
      canopyInstances: canopySum(),
      heroTrees: trees.filter(isBlueHeroTree).length,
      airLeaves: air.far.count + air.near.count, airFar: air.far.count, airNear: air.near.count,
      nearLeaves: air.nearList.length,
      groundLeaves: groundEdgeLeft.count + groundEdgeRight.count + groundRut.count,
      bands: bands.length,
      ownDraws: 16,
      instances: trunks.count + branches.count + canopySum()
        + air.far.count + air.near.count + groundEdgeLeft.count + groundEdgeRight.count + groundRut.count,
    };
  }
  function budget() {
    const canopyInstances = canopySum();
    const airLeaves = air.far.count + air.near.count;
    const groundLeavesTotal = groundEdgeLeft.count + groundEdgeRight.count + groundRut.count;
    return {
      trees: trees.length,
      trunkInstances: trunks.count,
      branchInstances: branches.count,
      branchLimbs: BRANCH_SPANS.length,
      canopyLayers: BLUE_CANOPY_LAYERS.length,
      canopyInstances,
      canopyTriangles: clusterGeo.attributes.position.count / 3,
      airLeaves,
      nearLeaves: air.nearList.length,
      bands: bands.length,
      groundLeaves: groundLeavesTotal,
      totalInstances: trunks.count + branches.count + canopyInstances + airLeaves + groundLeavesTotal,
      ownDraws: 16,
      ownTriangles: trees.length * 24 + branches.count * 40 + canopyInstances * (clusterGeo.attributes.position.count / 3)
        + airLeaves * 42 + groundLeavesTotal * 42 + 4200,
    };
  }
  function dispose() {
    const geos = new Set([leafGeo, fleckGeo, clusterGeo, branchGeo]), mats = new Set();
    const meshes = [sky, hills, sun, terrain, road, trunks, branches, ...Object.values(canopies),
      groundEdgeLeft, groundEdgeRight, groundRut, air.far, air.near];
    for (const m of meshes) {
      if (m.geometry) geos.add(m.geometry);
      if (m.material) mats.add(m.material);
    }
    for (const g of geos) g.dispose?.();
    for (const m of mats) m.dispose?.();
    backdrop.remove(sky, hills, sun);
    scene.remove(backdrop, terrain, road, trunks, branches, ...Object.values(canopies),
      groundLeaves, air.group, hemi, sunLight);
  }
  return {
    seed, palette: pal, windProfile: BLUE_MAPLE_WIND, backdrop, sky, hills, sun, terrain, road,
    trunks, branches, canopies, canopyPlan: plan,
    groundLeaves, groundLeafMeshes: {edgeLeft: groundEdgeLeft, edgeRight: groundEdgeRight, rut: groundRut},
    groundEdgeLeftList: edgeLeftList, groundEdgeRightList: edgeRightList, groundRutList: rutList,
    airLeaves: air.group, airLeafMeshes: {far: air.far, near: air.near},
    airFarList: air.farList, airNearList: air.nearList,
    hemi, sunLight, trees, bands, airLeavesList, groundLeafList, leafGeo, fleckGeo, clusterGeo, branchGeo,
    updateBackdrop, updateWind, counts, budget, dispose,
  };
}

// 既存の入口（操作・カメラ・車・フレームポンプ）をそのまま使い、シーンだけ差し替える。
// 明示された buildScene（実物 GLB の wrap など）はそのまま渡し、未指定の旧青は従来どおり
// buildBlueMapleScene を使う。spread の後ろに既定値を固定すると明示指定を捨ててしまう。
export function startBlueMapleDrive(canvas, options = {}) {
  const buildScene = typeof options.buildScene === 'function' ? options.buildScene : buildBlueMapleScene;
  return startScarletMapleDrive(canvas, {...options, buildScene});
}
