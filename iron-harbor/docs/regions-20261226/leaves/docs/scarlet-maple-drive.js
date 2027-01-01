import {installFieldView,installDistrictDrive} from '../../../../integration/field-view.js?v=20270101.07';
import {leafArmorFromSearch} from './leaf-armor.js';
import {attachLeafForward} from './leaf-forward.js';
// 非公開・独立試作「紅葉の道・風が渡る並木」。
// このコピーだけの独立した実 3D 運転試遊の入口。既存の初号車「鴎」（docs/salt-lookout.js の
// createSaltLookoutCar を読み取り専用で呼ぶ）に乗り、緩いカーブの道を両脇の紅葉した楓の並木と
// 風の帯のあいだで走る。新しい地形・道・セーブ・敵・目的地・音・通信は持たない。
//
// - 湖と空の試作と同じ美術指針: 低い暖色の太陽と桃色の空の色を地面・道・葉へ移し、
//   暗いえんじ／朱／透ける橙を層に分け、淡い遠景（空のグラデーション・稜線・霧）と
//   暗い幹、走れる道の余白を残す。画面全体を色かぶりさせる光・霧・フルスクリーン着色は使わない。
// - 新 B の冠: 朱を手前・側面・上の主色にし、暗いえんじは枝の奥の遮蔽と重なりだけに絞る。
//   巨大な一枚板の三角面ではなく、小さく不規則な葉群（6 枚の三裂の葉刃と細い軸）を
//   枝先で重ね、楓の冠と読める輪郭にする。光が透ける橙は 1 本に 1 群だけの小さな塊。
// - 新 B の舞う葉: 赤い中間色の双面の葉だけにし、暗い黒点や橙金一色を混ぜない。
//   近い 3〜5 枚（5 枚）だけを識別できる大きさにし、途中で裏返る時間と裂片の形を持たせる。
//   残りは小さなまま、本数 42・帯 3 本・自然な疎密を維持し、全部を均一拡大や増量しない。
// - 新 B の落葉: 道端の落ち葉に黄赤の薄い斑（頂点色）を載せ、溝の落ち葉は従来の乾いた色のまま。
//   道路中央の走行域（|u| < 1.08 m）には落ち葉を置かず、塗らない。
// - フルスクリーン着色（ShaderMaterial / ポストプロセス / 画像テクスチャ）は使わない。
//   空は頂点色のドーム、遠景は頂点色の稜線、材質はすべて Three.js 標準の Lambert / Basic。
//   外部アセットへのアクセスも無い（新規の絵画素材は Astra に任せる）。
// - 低 draw / 有限個: 既存車両を除く自分の描画は 17、インスタンスは 808（幹 58・枝 58・冠 290・
//   舞う葉 42・地面の葉 360）。固定 seed で毎回同じ並び。旧比較 A のカメラ・木の位置・道・
//   淡い奥行き・速度・葉の数は固定のまま、同じ時刻の再現で比較できる。
// - 舞う葉は 3 本の帯だけが道を奥から手前へ横切り、全画面には散らさない。近い葉は
//   途中で裏返り、赤の中間色から橙に少し光って落ちる。停止中も風は流れ、画面外（IntersectionObserver）・
//   非表示（visibilitychange）・風オフ・動きを減らす設定では計算とフレーム予約を止める。
import * as T from '../03_field/vendor/three.module.min.js';
import {createSaltLookoutCar} from './salt-lookout.js';
import {
  SCARLET_MAPLE_DRIVE, MAPLE_GUIDE, MAPLE_DRIVE_KEYS,
  roadPoint, roadCenterX, roadCenterY, terrainHeightAt, carYaw, MAPLE_WIDE_LIMIT,
  createDriveState, mapleCameraPose, buildTrees, buildGroundLeaves,
  buildWindBands, buildWindLeaves, windLeafAt,
  createWindState, toggleWind, windActive, stepMaple, mapleLayout, mapleBudget,
  mapleInputFromKeys, mapleInputFromStick, createFramePump,
} from './scarlet-maple-core.js';

export {SCARLET_MAPLE_DRIVE, MAPLE_GUIDE, MAPLE_DRIVE_KEYS};

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// 湖と空の試作から移した暖色の美術指針。暗いえんじ → 朱 → 透ける橙の順に明るくなる。
// 空・霧・ライトの色は旧 A から変えず、画面全体を色かぶりさせない。
export const SCARLET_MAPLE_PALETTE = Object.freeze({
  skyHorizon: 0xf8d6b4, skyMid: 0xeab59e, skyZenith: 0x9c97bd,
  fog: 0xf1cfb0, sun: 0xffdda2,
  maroon: 0x521426, vermilion: 0xc9361e, orange: 0xf6933a, orangeOpacity: 0.58,
  // 近い数枚は赤い中間色を土台にし、裏返る間だけ橙に少し寄る（淡い金一色にしない）。
  nearLeaf: 0xc7301f, nearLeafGlow: 0xf07a34,
  // 舞う葉はすべて赤い中間色（暗いえんじや橙金を混ぜない）。
  airLeaves: Object.freeze([0xb3261d, 0xc9361e, 0xd04325]),
  groundLeaves: Object.freeze([0x571c1c, 0x8c3d20, 0xc03a1f, 0xda7a2e]),
  // 道端の落葉は淡い暖色を土台にし、頂点色の黄斑・赤斑・本体色を掛けて薄い斑を作る。
  groundEdgeBases: Object.freeze([0xeaa57c, 0xf0ae84, 0xe69b72, 0xedb088]),
  groundFleckBody: 0xc97862, groundFleckYellow: 0xfff0a6, groundFleckRed: 0xff9d7c,
  trunk: 0x35201b, trunkDark: 0x241512,
  roadLane: 0xb59f88, roadShoulder: 0x9a7a5e, roadEdge: 0x6d5145, roadRut: 0x5d4339,
  terrainNear: 0xa9744c, terrainFar: 0x8b5a48,
  ridgeNear: 0xd9ab9b, ridgeFar: 0xe7c2ad,
  hemiSky: 0xffe2c2, hemiGround: 0x6a3138, sunLight: 0xffc98f,
});
export const ROAD_COLUMN_TONES = Object.freeze(['edge', 'shoulder', 'rut', 'lane', 'rut', 'shoulder', 'edge']);

// 五つの裂片（上・斜め上左右・斜め下左右）と鋸歯の切り込みを持つ楓の葉のシルエット。
// 半径 1 の XY 平面、+Z 向き。両面材質で使う。テクスチャは使わない。
export function buildMapleLeafGeometry(segments = 40) {
  const pos = [];
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const lobe = Math.abs(Math.cos(2.5 * (a - Math.PI / 2)));
    const r = 0.34 + 0.66 * Math.pow(lobe, 1.35);
    pts.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
  }
  for (let i = 0; i < segments; i++) {
    const p = pts[i], q = pts[(i + 1) % segments];
    pos.push(0, 0.05, 0, p[0], p[1], p[2], q[0], q[1], q[2]);
  }
  // 葉柄（下の切り込みから短く伸ばす）。
  const s0 = -0.62, s1 = -0.28, sw = 0.034;
  pos.push(-sw, s1, 0, sw, s1, 0, sw, s0, 0, -sw, s1, 0, sw, s0, 0, -sw, s0, 0);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// 道端の落葉の「黄赤の薄い斑」。葉の扇形を葉ごとに同じ角度の小片へ分け、本体より
// 明るい黄斑 2 片・赤斑 2 片を頂点色で焼く（画像テクスチャは使わない）。淡い暖色の
// インスタンス色と掛け合わさって、乾いた葉に薄い斑として載る。
export function buildGroundFleckGeometry(leafGeo, palette = SCARLET_MAPLE_PALETTE) {
  const g = leafGeo.clone();
  const pos = g.attributes.position, n = pos.count;
  const col = new Float32Array(n * 3);
  const body = new T.Color(palette.groundFleckBody);
  const yellow = new T.Color(palette.groundFleckYellow);
  const red = new T.Color(palette.groundFleckRed);
  const yellowTri = new Set([6, 7, 25, 26]);
  const redTri = new Set([13, 14, 33, 34]);
  const triangles = Math.floor(n / 3);
  for (let t = 0; t < triangles; t++) {
    const c = t < 40 && yellowTri.has(t) ? yellow : t < 40 && redTri.has(t) ? red : body;
    for (let k = 0; k < 3; k++) {
      const i = (t * 3 + k) * 3;
      col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
    }
  }
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  return g;
}

// 冠の 1 群（クラスタ）。6 枚の小さな三裂の葉刃（各 4 三角形）と細い軸（2 三角形）で
// 26 三角形。半径 1 程度の不揃いな塊なので、拡大しても巨大な一枚板の三角面にならない。
// 葉刃は [中心 x, y, z, 傾き rx, ry, rz, 大きさ] を固定表で置き、不規則に重ねる。
const CLUSTER_BLADES = Object.freeze([
  Object.freeze([0.02, 0.06, 0.00, -0.55, 0.30, 0.15, 1.05]),
  Object.freeze([-0.52, 0.22, 0.18, -0.95, -0.35, -0.45, 0.94]),
  Object.freeze([0.50, 0.26, -0.16, 0.85, 0.95, 0.40, 0.90]),
  Object.freeze([-0.30, -0.28, -0.28, 0.35, -0.75, 0.80, 1.02]),
  Object.freeze([0.34, -0.24, 0.30, -0.25, 1.55, -0.55, 0.96]),
  Object.freeze([-0.08, 0.44, 0.12, 1.25, 0.55, -0.20, 0.88]),
]);
const BLADE_POINTS = Object.freeze([
  Object.freeze([0, -0.10, 0]), Object.freeze([-0.36, 0.18, 0.03]), Object.freeze([-0.10, 0.42, 0.10]),
  Object.freeze([0, 0.64, 0.03]), Object.freeze([0.10, 0.42, 0.10]), Object.freeze([0.36, 0.18, 0.03]),
]);
const BLADE_TRIS = Object.freeze([
  Object.freeze([0, 1, 2]), Object.freeze([0, 2, 4]), Object.freeze([0, 4, 5]), Object.freeze([2, 3, 4]),
]);
export function buildCanopyClusterGeometry() {
  const pos = [];
  const e = new T.Euler(), m = new T.Matrix4(), v = new T.Vector3(), out = [];
  for (const [cx, cy, cz, rx, ry, rz, sc] of CLUSTER_BLADES) {
    e.set(rx, ry, rz, 'XYZ');
    m.makeRotationFromEuler(e);
    out.length = 0;
    for (const p of BLADE_POINTS) {
      v.set(p[0], p[1], p[2]).applyMatrix4(m);
      out.push([cx + v.x * sc, cy + v.y * sc, cz + v.z * sc]);
    }
    for (const [a, b, c] of BLADE_TRIS) pos.push(...out[a], ...out[b], ...out[c]);
  }
  // 枝先に付く細い軸（2 三角形）。葉群の下から上へ抜ける短い軸。
  pos.push(-0.035, -0.90, 0, 0.035, -0.90, 0, 0.028, 0.12, 0.02);
  pos.push(-0.035, -0.90, 0, 0.028, 0.12, 0.02, -0.028, 0.12, 0.02);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// 暗い枝。3 本の細い角柱（各 4 面・8 三角形）が冠の下から三方の枝先へ伸びる（計 24 三角形）。
// 1 本の木に 1 インスタンス。葉群はこの枝先の周りで重なる。
export function buildBranchGeometry() {
  const pos = [];
  const tips = [[-0.62, 0.56, 0.06], [0.48, 0.42, 0.52], [0.40, 0.50, -0.50]];
  const axis = new T.Vector3(), ref = new T.Vector3(), u = new T.Vector3(), w = new T.Vector3();
  const base = new T.Vector3(), tip = new T.Vector3();
  for (const t of tips) {
    base.set(0, 0, 0); tip.set(t[0], t[1], t[2]);
    axis.copy(tip).normalize();
    ref.set(Math.abs(axis.y) > 0.9 ? 1 : 0, Math.abs(axis.y) > 0.9 ? 0 : 1, 0);
    u.crossVectors(axis, ref).normalize();
    w.crossVectors(axis, u).normalize();
    const ring = (p, r) => [
      [p.x + (u.x + w.x) * r, p.y + (u.y + w.y) * r, p.z + (u.z + w.z) * r],
      [p.x + (-u.x + w.x) * r, p.y + (-u.y + w.y) * r, p.z + (-u.z + w.z) * r],
      [p.x + (-u.x - w.x) * r, p.y + (-u.y - w.y) * r, p.z + (-u.z - w.z) * r],
      [p.x + (u.x - w.x) * r, p.y + (u.y - w.y) * r, p.z + (u.z - w.z) * r],
    ];
    const a = ring(base, 0.040), b = ring(tip, 0.016);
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

// 空は半径 300 のドームを頂点色で塗るだけ（フルスクリーン着色なし・霧の外）。
export function buildSkyDome(colors) {
  const radius = 300;
  const geo = new T.SphereGeometry(radius, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3);
  const cH = new T.Color(colors.skyHorizon), cM = new T.Color(colors.skyMid), cZ = new T.Color(colors.skyZenith), c = new T.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / radius;
    if (y < 0.10) c.copy(cH);
    else if (y < 0.36) c.copy(cH).lerp(cM, (y - 0.10) / 0.26);
    else c.copy(cM).lerp(cZ, clamp01((y - 0.36) / 0.52));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new T.BufferAttribute(cols, 3));
  const mat = new T.MeshBasicMaterial({vertexColors: true, side: T.BackSide, fog: false, depthWrite: false});
  const mesh = new T.Mesh(geo, mat);
  mesh.renderOrder = -10; mesh.frustumCulled = false; mesh.name = '空のグラデーション';
  return mesh;
}

// 淡い遠景の稜線 2 枚（手前と奥）を 1 メッシュにまとめる。霧で淡く溶ける。
export function buildRidges(colors) {
  const pos = [], col = [];
  const cNear = new T.Color(colors.ridgeNear), cFar = new T.Color(colors.ridgeFar);
  function strip(z, base, amp, color, seedA, seedB) {
    const N = 46, span = 300;
    for (let i = 0; i < N; i++) {
      const x0 = (i / N - 0.5) * span, x1 = ((i + 1) / N - 0.5) * span;
      const top0 = base + amp * (0.55 + 0.25 * Math.sin(i * 0.37 + seedA) + 0.13 * Math.sin(i * 0.93 + seedB) + 0.07 * Math.sin(i * 1.7 + seedA * 2));
      const top1 = base + amp * (0.55 + 0.25 * Math.sin((i + 1) * 0.37 + seedA) + 0.13 * Math.sin((i + 1) * 0.93 + seedB) + 0.07 * Math.sin((i + 1) * 1.7 + seedA * 2));
      const bot = -8;
      pos.push(x0, bot, z, x1, bot, z, x1, top1, z, x0, bot, z, x1, top1, z, x0, top0, z);
      for (let k = 0; k < 6; k++) col.push(color.r, color.g, color.b);
    }
  }
  strip(-168, 5, 20, cFar, 1.3, 4.1);
  strip(-142, 2, 13, cNear, 3.7, 0.6);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mat = new T.MeshBasicMaterial({vertexColors: true, fog: true, side: T.DoubleSide});
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.name = '淡い遠景の稜線';
  return mesh;
}

// 道の両脇の地形。道の下は少し低く、外側はゆるく盛り上がる。暖色の頂点色。
export function buildTerrain(colors) {
  const T0 = -30, T1 = 420, ROWS = 45, COLS = 16, U0 = -72, U1 = 72;
  const pos = [], col = [], idx = [];
  const cNear = new T.Color(colors.terrainNear), cFar = new T.Color(colors.terrainFar), c = new T.Color();
  for (let r = 0; r <= ROWS; r++) {
    const t = T0 + (r / ROWS) * (T1 - T0);
    for (let k = 0; k <= COLS; k++) {
      const u = U0 + (k / COLS) * (U1 - U0);
      const p = roadPoint(t, u);
      const y = terrainHeightAt(t, u);
      pos.push(p[0], y, p[2]);
      const far = clamp01((Math.abs(u) - 7) / 24);
      c.copy(cNear).lerp(cFar, far);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < ROWS; r++) {
    for (let k = 0; k < COLS; k++) {
      const a = r * (COLS + 1) + k, b = a + 1, d = a + COLS + 1, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({vertexColors: true});
  const mesh = new T.Mesh(g, mat);
  mesh.name = '紅葉の地面';
  return mesh;
}

// 道。道幅 10.8 m を 7 本の縦帯（道端・余白・車輪の溝・中央・溝・余白・道端）に分ける。
// 道端と溝は暗く、走れる余白と中央は淡い暖色。落ち葉はこの上に薄く載る。
export function buildRoad(colors) {
  const cols = SCARLET_MAPLE_DRIVE.road.columns, L = SCARLET_MAPLE_DRIVE.road.length;
  const toneColor = {
    edge: new T.Color(colors.roadEdge), shoulder: new T.Color(colors.roadShoulder),
    rut: new T.Color(colors.roadRut), lane: new T.Color(colors.roadLane),
  };
  const pos = [], col = [];
  for (let t0 = 0; t0 < L - 1e-6; t0 += 2) {
    const t1 = Math.min(L, t0 + 2);
    for (let j = 0; j < cols.length - 1; j++) {
      const ua = cols[j], ub = cols[j + 1], c = toneColor[ROAD_COLUMN_TONES[j]];
      const a = roadPoint(t0, ua), b = roadPoint(t0, ub), c1 = roadPoint(t1, ub), d = roadPoint(t1, ua);
      pos.push(a[0], a[1] + 0.03, a[2], b[0], b[1] + 0.03, b[2], c1[0], c1[1] + 0.03, c1[2]);
      pos.push(a[0], a[1] + 0.03, a[2], c1[0], c1[1] + 0.03, c1[2], d[0], d[1] + 0.03, d[2]);
      for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({vertexColors: true, side: T.DoubleSide});
  const mesh = new T.Mesh(g, mat);
  mesh.name = '緩いカーブの道';
  return mesh;
}

// 木の幹（1 インスタンス／本）。
export function buildTrunks(trees, palette) {
  const geo = new T.CylinderGeometry(0.62, 1.0, 1, 6, 1);
  geo.translate(0, 0.5, 0);
  const mat = new T.MeshLambertMaterial({color: 0xffffff});
  const mesh = new T.InstancedMesh(geo, mat, trees.length);
  const dummy = new T.Object3D(), c = new T.Color(), dark = new T.Color(palette.trunkDark);
  trees.forEach((tr, i) => {
    const p = roadPoint(tr.t, tr.u);
    dummy.position.set(p[0], tr.groundY, p[2]);
    dummy.rotation.set(0, tr.turn, 0);
    dummy.scale.set(tr.trunkRadius, tr.height * 0.40 + tr.crownH * 0.85, tr.trunkRadius);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.set(palette.trunk).lerp(dark, tr.shade * 0.8);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.name = '暗い幹';
  return mesh;
}

// 暗い枝（1 インスタンス／本）。冠の下から枝先へ伸び、葉群をぶら下げる土台になる。
function buildBranches(trees, palette, branchGeo) {
  const mat = new T.MeshLambertMaterial({color: 0xffffff, side: T.DoubleSide});
  const mesh = new T.InstancedMesh(branchGeo, mat, trees.length);
  const dummy = new T.Object3D(), c = new T.Color();
  const base = new T.Color(palette.trunk), dark = new T.Color(palette.trunkDark);
  trees.forEach((tr, i) => {
    const p = roadPoint(tr.t, tr.u);
    dummy.position.set(p[0], tr.groundY + tr.height * 0.36, p[2]);
    dummy.rotation.set(0, tr.turn, 0);
    dummy.scale.set(tr.crownW * 0.62, tr.crownH * 0.64, tr.crownW * 0.62);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.copy(base).lerp(dark, 0.35 + tr.shade * 0.55);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.name = '暗い枝（枝先へ伸びる）';
  mesh.userData = {role: 'branch', perTree: 1};
  return mesh;
}

// 冠の 5 群。配列の順に 1 本へ 1 群ずつ置く（各 58 インスタンス）。
// toward は道の方へ（+）／道から奥へ（−）、lift は冠高に対する高さ、side は左右のずれ。
// 朱（main）は手前・側面・上の 3 群で主色を作り、暗いえんじ（occluder）は枝の奥の
// 遮蔽として低く奥に 1 群だけ、透ける橙（light）は上に小さく 1 群だけ置く。
const CANOPY_LAYERS = Object.freeze([
  Object.freeze({key: 'maroon', label: '冠・奥の暗いえんじ（枝の奥の遮蔽）', role: 'occluder', color: 'maroon',
    toward: -0.16, lift: 0.36, side: 0.00, sway: 0, size: 0.60, rot: 0.3,
    opacity: 1, transparent: false, depthWrite: true, emissive: 0x000000}),
  Object.freeze({key: 'front', label: '冠・朱・手前（主色）', role: 'main', color: 'vermilion',
    toward: 0.28, lift: 0.42, side: 0.03, sway: 0, size: 0.60, rot: 1.2,
    opacity: 1, transparent: false, depthWrite: true, emissive: 0x1a0702}),
  Object.freeze({key: 'side', label: '冠・朱・側面（主色）', role: 'main', color: 'vermilion',
    toward: 0.02, lift: 0.48, side: 0.34, sway: 1, size: 0.54, rot: 2.3,
    opacity: 1, transparent: false, depthWrite: true, emissive: 0x1a0702}),
  Object.freeze({key: 'top', label: '冠・朱・上（帽子）', role: 'main', color: 'vermilion',
    toward: 0.05, lift: 0.64, side: 0.03, sway: 0, size: 0.52, rot: 3.4,
    opacity: 1, transparent: false, depthWrite: true, emissive: 0x1a0702}),
  Object.freeze({key: 'orange', label: '冠・透ける橙（光漏れ）', role: 'light', color: 'orange',
    toward: 0.22, lift: 0.72, side: 0.10, sway: 1, size: 0.38, rot: 4.5,
    opacity: SCARLET_MAPLE_PALETTE.orangeOpacity, transparent: true, depthWrite: false, emissive: 0x4a1e06}),
]);

function buildCanopyLayer(trees, palette, layer, clusterGeo) {
  const base = new T.Color(palette[layer.color]);
  const mat = new T.MeshLambertMaterial({
    color: 0xffffff, side: T.DoubleSide, transparent: layer.transparent, opacity: layer.opacity,
    depthWrite: layer.depthWrite, emissive: layer.emissive,
  });
  const count = trees.length;
  const mesh = new T.InstancedMesh(clusterGeo, mat, count);
  const dummy = new T.Object3D(), c = new T.Color(), drift = new T.Color();
  // 道から木の方へ向かう外向きの水平単位ベクトル（道の中心 → 木）。toward はその逆。
  trees.forEach((tr, n) => {
    const p = roadPoint(tr.t, tr.u), cp = roadPoint(tr.t, 0);
    let outX = p[0] - cp[0], outZ = p[2] - cp[2];
    const ol = Math.hypot(outX, outZ) || 1;
    outX /= ol; outZ /= ol;
    const latX = -outZ, latZ = outX;
    const sway = layer.sway ? (tr.id % 2 === 0 ? 1 : -1) * (0.85 + 0.3 * tr.shade) : 1;
    const ox = (-layer.toward * outX + layer.side * sway * latX) * tr.crownW;
    const oz = (-layer.toward * outZ + layer.side * sway * latZ) * tr.crownW;
    const crownBase = tr.groundY + tr.height * 0.38;
    dummy.position.set(p[0] + ox, crownBase + layer.lift * tr.crownH, p[2] + oz);
    dummy.rotation.set(0, tr.turn * 0.7 + layer.rot, 0);
    dummy.scale.set(layer.size * tr.crownW, layer.size * tr.crownH, layer.size * tr.crownW);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    if (layer.key === 'orange') drift.set(palette.sun);
    else if (layer.key === 'maroon') drift.set(palette.maroon).offsetHSL(0.004 * (tr.shade - 0.5), 0, 0.03 * (tr.shade - 0.5));
    else drift.set(palette.vermilion).offsetHSL(0.012 * (tr.shade - 0.5), 0, 0.05 * (tr.shade - 0.5));
    c.copy(base).lerp(drift, layer.key === 'orange' ? tr.shade * 0.35 : tr.shade * 0.30);
    mesh.setColorAt(n, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.name = layer.label;
  mesh.userData = {key: layer.key, role: layer.role, color: layer.color, perTree: 1,
    size: layer.size, toward: layer.toward, lift: layer.lift, side: layer.side};
  return mesh;
}

// 地面に溜まった乾いた落ち葉。道端は左右 2 メッシュ（黄赤の斑入り）、溝は 1 メッシュ。
// flecked のときだけ頂点色（斑）付きの形状と vertexColors 材質を使う。
export function buildGroundLeafInstances(list, palette, geo, options = {}) {
  const flecked = !!options.flecked;
  const mat = new T.MeshLambertMaterial({color: 0xffffff, side: T.DoubleSide, vertexColors: flecked});
  const mesh = new T.InstancedMesh(geo, mat, list.length);
  const dummy = new T.Object3D(), c = new T.Color();
  const tones = (flecked ? palette.groundEdgeBases : palette.groundLeaves).map(h => new T.Color(h));
  list.forEach((g, i) => {
    const p = roadPoint(g.t, g.u);
    const y = roadCenterY(g.t) + 0.045 + (g.id % 3) * 0.006 + (g.zone === 'edge' ? 0.006 : 0);
    dummy.position.set(p[0], y, p[2]);
    dummy.rotation.set(-Math.PI / 2 + g.tilt, g.yaw, g.tilt * 0.55, 'YXZ');
    dummy.scale.setScalar(g.size * 0.5);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.copy(tones[g.tone % tones.length]);
    mesh.setColorAt(i, c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere?.();
  mesh.name = options.name || '乾いた落ち葉';
  mesh.userData = {zone: options.zone || null, side: options.side ?? 0, flecked, list};
  return mesh;
}

// 風の帯を渡る葉。遠い葉（赤い中間色）と近い数枚（裏返る）を 2 メッシュに分け、
// 合わせて 42 枚のまま。update(time, carT) で位置・姿勢・光りを進める。
function buildAirLeaves(leaves, bands, palette, leafGeo) {
  const farList = leaves.filter(l => !l.near), nearList = leaves.filter(l => l.near);
  const makeMesh = (list, name) => {
    const mat = new T.MeshLambertMaterial({color: 0xffffff, side: T.DoubleSide});
    const mesh = new T.InstancedMesh(leafGeo, mat, list.length);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false; // 1 draw のまま。葉は帯と一緒に動く。
    mesh.name = name;
    mesh.userData = {list};
    return mesh;
  };
  const far = makeMesh(farList, '風の帯・遠い赤葉（双面）');
  const near = makeMesh(nearList, '風の帯・近い数枚（裏返る赤葉）');
  const dummy = new T.Object3D(), c = new T.Color();
  const airTones = palette.airLeaves.map(h => new T.Color(h));
  const nearA = new T.Color(palette.nearLeaf), nearB = new T.Color(palette.nearLeafGlow);
  far.userData.farList = farList; near.userData.nearList = nearList;
  function update(time, carT = 0) {
    let n = 0;
    for (const leaf of farList) {
      const at = windLeafAt(leaf, time, bands, carT);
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
      const at = windLeafAt(leaf, time, bands, carT);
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
  group.name = '風の帯を渡る楓の葉';
  group.add(far, near);
  group.userData = {update, far, near, farList, nearList};
  return {group, far, near, farList, nearList, update};
}

// シーン組み立て（WebGL なしでも Node で呼べる）。戻り値は配置・一括更新・破棄。
export function buildScarletMapleScene(scene, options = {}) {
  const seed = options.seed ?? SCARLET_MAPLE_DRIVE.seed;
  const pal = SCARLET_MAPLE_PALETTE;
  const trees = buildTrees(seed), bands = buildWindBands(seed);
  const airLeavesList = buildWindLeaves(seed), groundLeafList = buildGroundLeaves(seed);
  const leafGeo = buildMapleLeafGeometry();
  const fleckGeo = buildGroundFleckGeometry(leafGeo, pal);
  const clusterGeo = buildCanopyClusterGeometry();
  const branchGeo = buildBranchGeometry();

  const backdrop = new T.Group();
  backdrop.name = '遠景（カメラに追従する空と稜線）';
  const sky = buildSkyDome(pal);
  const hills = buildRidges(pal);
  const sun = new T.Mesh(
    new T.CircleGeometry(10, 24),
    new T.MeshBasicMaterial({color: pal.sun, fog: false, transparent: true, opacity: 0.92, depthWrite: false}),
  );
  sun.position.set(-52, 30, -178);
  sun.lookAt(0, 2, 0);
  sun.name = '低い暖色の太陽';
  backdrop.add(sky, hills, sun);
  scene.add(backdrop);

  const terrain = buildTerrain(pal);
  const road = buildRoad(pal);
  const trunks = buildTrunks(trees, pal);
  const branches = buildBranches(trees, pal, branchGeo);
  const canopies = {};
  for (const layer of CANOPY_LAYERS) {
    canopies[layer.key] = buildCanopyLayer(trees, pal, layer, clusterGeo);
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
  const air = buildAirLeaves(airLeavesList, bands, pal, leafGeo);

  scene.add(terrain, road, trunks, branches, ...Object.values(canopies), groundLeaves, air.group);

  scene.background = new T.Color(pal.skyHorizon);
  scene.fog = new T.FogExp2(pal.fog, SCARLET_MAPLE_DRIVE.fog.density);
  const hemi = new T.HemisphereLight(pal.hemiSky, pal.hemiGround, 1.15);
  const sunLight = new T.DirectionalLight(pal.sunLight, 2.05);
  sunLight.position.set(-40, 46, -70);
  scene.add(hemi, sunLight);

  function updateBackdrop(camera) {
    backdrop.position.set(camera.position.x, 0, camera.position.z);
  }
  function updateWind(time, carT = 0) {
    air.update(time, carT);
  }
  const canopySum = () => CANOPY_LAYERS.reduce((s, l) => s + canopies[l.key].count, 0);
  function counts() {
    const canopy = {};
    for (const l of CANOPY_LAYERS) canopy[l.key] = canopies[l.key].count;
    return {
      trees: trees.length, trunks: trunks.count, branches: branches.count,
      canopy,
      canopyInstances: canopySum(),
      airLeaves: air.far.count + air.near.count, airFar: air.far.count, airNear: air.near.count,
      nearLeaves: air.nearList.length,
      groundLeaves: groundEdgeLeft.count + groundEdgeRight.count + groundRut.count,
      bands: bands.length,
      ownDraws: 17,
      instances: trunks.count + branches.count + canopySum()
        + air.far.count + air.near.count + groundEdgeLeft.count + groundEdgeRight.count + groundRut.count,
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
    seed, backdrop, sky, hills, sun, terrain, road, trunks, branches, canopies,
    groundLeaves, groundLeafMeshes: {edgeLeft: groundEdgeLeft, edgeRight: groundEdgeRight, rut: groundRut},
    groundEdgeLeftList: edgeLeftList, groundEdgeRightList: edgeRightList, groundRutList: rutList,
    airLeaves: air.group, airLeafMeshes: {far: air.far, near: air.near},
    airFarList: air.farList, airNearList: air.nearList,
    hemi, sunLight, trees, bands, airLeavesList, groundLeafList, leafGeo, fleckGeo, clusterGeo, branchGeo,
    updateBackdrop, updateWind, counts, dispose,
  };
}

const DRIVE_KEY_SET = new Set(MAPLE_DRIVE_KEYS);

export function startScarletMapleDrive(canvas, options = {}) {
  if (!canvas) throw new Error('表示先の canvas が必要です');
  const button = options.button ?? document.querySelector('#maple-wind');
  const note = options.note ?? document.querySelector('#maple-note');
  const renderer = new T.WebGLRenderer({
    canvas, antialias: SCARLET_MAPLE_DRIVE.render.antialias, powerPreference: 'high-performance', alpha: false,
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(SCARLET_MAPLE_DRIVE.camera.fov, 16 / 9, SCARLET_MAPLE_DRIVE.camera.near, SCARLET_MAPLE_DRIVE.camera.far);
  const built = typeof options.buildScene === 'function'
    ? options.buildScene(scene, options)
    : buildScarletMapleScene(scene, options);
  const carArt = createSaltLookoutCar();
  scene.add(carArt.car);
  carArt.env.uDay.value = 1; // 既存車両の昼の値。絵は変えない。
  const carState = {time: 0, distance: 0, speed: 0, steering: 0, light: 1, armor: leafArmorFromSearch(), chassis: 'cart', front: '', alert: false, thermal: false};

  let drive = createDriveState();
  let wind = createWindState();
  const keys = new Set();
  let leafForward,autoEnd=null;
  const autoButton=options.autoButton;
  function setAuto(end=null){autoEnd=end;autoButton?.setAttribute('aria-pressed',String(end!==null));}
  function toggleAuto(){if(fieldView.blocked)return;setAuto(autoEnd===null?drive.t+26:null);requestDraw();}
  let stick = null, reduced = false, disposed = false;
  let hidden = !!globalThis.document?.hidden, intersecting = true;
  let frames = 0, last = null, dirty = true, sizeKey = '';
  const camTarget = new T.Vector3();

  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  reduced = !!motion?.matches;
  const onMotionChange = event => {
    reduced = !!event.matches;
    dirty = true;
    pump.request();
  };
  if (motion) {
    if (typeof motion.addEventListener === 'function') motion.addEventListener('change', onMotionChange);
    else if (typeof motion.addListener === 'function') motion.addListener(onMotionChange);
  }

  function measure() {
    const w = Math.max(1, canvas.clientWidth || globalThis.innerWidth || 1);
    const h = Math.max(1, canvas.clientHeight || globalThis.innerHeight || 1);
    const dpr = Math.min(globalThis.devicePixelRatio || 1, SCARLET_MAPLE_DRIVE.render.pixelRatioCap,
      Math.sqrt(SCARLET_MAPLE_DRIVE.render.maxPixels / (w * h)));
    return {w, h, dpr, layout: mapleLayout(w, h)};
  }
  function resizeIfNeeded() {
    const {w, h, dpr, layout} = measure();
    const key = `${w}x${h}@${dpr}|${layout.fov}`;
    if (key === sizeKey) return false;
    sizeKey = key;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = layout.aspect;
    camera.fov = layout.fov;
    camera.updateProjectionMatrix();
    const root = globalThis.document?.documentElement;
    if (root) {
      root.style.setProperty('--maple-wind-size', `${layout.button.size}px`);
      root.style.setProperty('--maple-margin', `${layout.margin}px`);
      root.style.setProperty('--maple-guide-max', `${layout.guide.maxWidth}px`);
    }
    return true;
  }

  // 既存車両「鴎」を道の上へ。モデルの前は -Z なので向きは -yaw（既存 salt-lookout と同じ）。
  // 路面の高さと、前後の高低に合わせた小さな傾き（登りで鼻上げ）を合わせる。
  function syncCar() {
    const p = roadPoint(drive.t, drive.u), yaw = carYaw(drive);
    const y = roadCenterY(drive.t) + 0.032;
    carArt.car.position.set(p[0], y, p[2]);
    const tAhead = drive.t + 1.8;
    const tBehind = Math.max(0, drive.t - 1.8);
    const pitch = Math.atan2(roadCenterY(tAhead) - roadCenterY(tBehind), Math.max(0.5, tAhead - tBehind));
    carArt.car.rotation.set(pitch, -yaw, 0, 'YXZ');
    carState.distance = drive.odometer;
    carState.speed = drive.speed;districtDrive?.speed(drive.speed);
    carState.steering = drive.steer;
    carArt.update(carState);
  }

  function currentInput() {
    if(fieldView.blocked)return {throttle:0,steer:0};
    const fromKeys = mapleInputFromKeys(keys);
    if(districtDrive){const t=districtDrive.input();fromKeys.throttle||=t.throttle;fromKeys.steer||=t.steer;}
    else if(!fromKeys.throttle&&leafForward?.held)fromKeys.throttle=1;
    if(fromKeys.throttle||fromKeys.steer||stick)setAuto();
    if(autoEnd!==null){
      if(drive.t>=autoEnd-0.05||(options.wideRoute?MAPLE_WIDE_LIMIT:SCARLET_MAPLE_DRIVE.road.tMax)-drive.t<0.1)setAuto();
      else return {throttle:1,steer:0};
    }
    if (!stick) return fromKeys;
    const fromStick = mapleInputFromStick(stick.dx, stick.dy);
    return {
      throttle: fromStick.throttle !== 0 ? fromStick.throttle : fromKeys.throttle,
      steer: fromStick.steer !== 0 ? fromStick.steer : fromKeys.steer,
    };
  }

  function draw() {
    if(Math.abs(drive.speed)>.35)leafForward?.used();
    const pose = mapleCameraPose(drive, camera.aspect);
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camTarget.set(pose.target[0], pose.target[1], pose.target[2]);
    camera.lookAt(camTarget);
    if(fieldView.seated){
      const [x,,z]=roadPoint(drive.t,drive.u);
      fieldView.apply(camera,{x,y:roadCenterY(drive.t)+.032,z,heading:carYaw(drive)});
    }
    camera.updateMatrixWorld();
    built.updateBackdrop(camera);
    built.updateWind(wind.time, drive.t);
    syncCar();
    renderer.render(scene, camera);
    frames++;
    if (button) button.setAttribute('aria-pressed', wind.on !== false ? 'true' : 'false');
    const live = windActive(wind, {reduced, hidden, intersecting});
    options.onRender?.({
      frames, drive: {...drive}, wind: {...wind}, stopped: Math.abs(drive.speed) <= SCARLET_MAPLE_DRIVE.drive.stopSpeed,
      reduced, windOn: wind.on !== false, live,
    });
  }

  function onFrame(now) {
    if (disposed) return false;
    const stamp = Number.isFinite(now) ? now : (globalThis.performance?.now?.() ?? 0);
    const dt = last === null ? 0 : Math.min(SCARLET_MAPLE_DRIVE.maxStep, Math.max(0, (stamp - last) / 1000));
    last = stamp;
    const resized = resizeIfNeeded();
    const input = currentInput();
    const result = stepMaple({drive, wind}, input, dt, {reduced, hidden, intersecting, roadLimit:options.wideRoute?MAPLE_WIDE_LIMIT:undefined});
    drive = result.drive;
    wind = result.wind;
    if (dirty || resized || result.driveChanged || result.windChanged) {
      dirty = false;
      if (!hidden && intersecting) draw(); // 非表示・画面外では描画も計算も進めない
    }
    return result.busy;
  }

  const pump = createFramePump({
    requestFrame: fn => requestAnimationFrame(fn),
    cancelFrame: fn => cancelAnimationFrame(fn),
    onFrame,
  });
  function requestDraw() {dirty = true; pump.request();}

  // ---- 入力 -------------------------------------------------------------------------
  function onKeyDown(event) {
    if (event.repeat||fieldView.blocked) return;
    if ((event.target===button||event.target===autoButton) && (event.code === 'Space' || event.code === 'Enter')) return;
    if (!DRIVE_KEY_SET.has(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
    requestDraw();
  }
  function onKeyUp(event) {
    if (!DRIVE_KEY_SET.has(event.code)) return;
    keys.delete(event.code);
    requestDraw();
  }
  function onPointerDown(event) {
    if(districtDrive)return;
    if(fieldView.blocked)return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    stick = {id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0};
    try {canvas.setPointerCapture(event.pointerId);} catch {}
    requestDraw();
  }
  function onPointerMove(event) {
    if (!stick || event.pointerId !== stick.id) return;
    stick.dx = event.clientX - stick.x;
    stick.dy = event.clientY - stick.y;
    requestDraw();
  }
  function onPointerEnd(event) {
    if (!stick || event.pointerId !== stick.id) return;
    stick = null;
    requestDraw();
  }
  function onButtonClick(event) {
    event.preventDefault();
    wind = toggleWind(wind);
    if (button) button.setAttribute('aria-pressed', wind.on !== false ? 'true' : 'false');
    requestDraw();
  }
  // 非表示（タブ切替など）ではキーと入力を離し、風の時計とフレーム予約を止める。
  function onVisibility() {
    hidden = !!globalThis.document?.hidden;
    if (hidden) {keys.clear(); stick = null;setAuto();}
    else last = null;
    requestDraw();
  }
  // 画面外（canvas がビューポートの外）でも同じく止める。戻ったら1枚描いて再開する。
  const observer = typeof globalThis.IntersectionObserver === 'function'
    ? new globalThis.IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      const next = !!(entry && entry.isIntersecting);
      if (next === intersecting) return;
      intersecting = next;
      if (!next) {keys.clear(); stick = null;setAuto();}
      else last = null;
      requestDraw();
    }, {threshold: 0.01})
    : null;
  observer?.observe(canvas);

  function onResize() {requestDraw();}
  function onContextLost(event) {event.preventDefault();}
  function onContextRestored() {last = null; requestDraw();}
  const onContextMenu = event => event.preventDefault();

  let districtDrive=null;
  const fieldView=installFieldView(canvas,{
    request:requestDraw,onChange:()=>{districtDrive?.clear();keys.clear();stick=null;setAuto();requestDraw();}
  });
  districtDrive=installDistrictDrive(canvas,{blocked:()=>fieldView.blocked,change:requestDraw});
  globalThis.addEventListener('resize', onResize);
  leafForward=attachLeafForward(options.forwardButton,requestDraw);
  globalThis.addEventListener('keydown', onKeyDown);
  globalThis.addEventListener('keyup', onKeyUp);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('lostpointercapture', onPointerEnd);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  button?.addEventListener('click', onButtonClick);
  autoButton?.addEventListener('click',toggleAuto);
  button?.addEventListener('contextmenu', onContextMenu);

  if (button) button.setAttribute('aria-pressed', 'true');
  resizeIfNeeded();
  requestDraw();

  const api = {
    scene, camera, renderer, built, car: carArt,
    draw: () => {dirty = true; pump.request();},
    dispose() {
      if (disposed) return;
      disposed = true;
      pump.dispose();
      observer?.disconnect();
      globalThis.removeEventListener('resize', onResize);
      districtDrive?.dispose();fieldView.dispose();
      leafForward.dispose();
      globalThis.removeEventListener('keydown', onKeyDown);
      globalThis.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('lostpointercapture', onPointerEnd);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      button?.removeEventListener('click', onButtonClick);
      autoButton?.removeEventListener('click',toggleAuto);
      button?.removeEventListener('contextmenu', onContextMenu);
      if (motion) {
        if (typeof motion.removeEventListener === 'function') motion.removeEventListener('change', onMotionChange);
        else if (typeof motion.removeListener === 'function') motion.removeListener(onMotionChange);
      }
      carArt.dispose();
      built.dispose();
      renderer.dispose();
    },
    get frames() {return frames;},
    get drive() {return {...drive};},
    get wind() {return {...wind};},
    get reduced() {return reduced;},
    get hidden() {return hidden;},
    get intersecting() {return intersecting;},
    get pending() {return pump.pending;},
    get stopped() {return Math.abs(drive.speed) <= SCARLET_MAPLE_DRIVE.drive.stopSpeed;},
    snapshot() {
      return {
        frames, pending: pump.pending, stopped: Math.abs(drive.speed) <= SCARLET_MAPLE_DRIVE.drive.stopSpeed,
        reduced, hidden, intersecting, windOn: wind.on !== false,
        live: windActive(wind, {reduced, hidden, intersecting}), windTime: wind.time,
        drive: {...drive}, wind: {...wind}, counts: built.counts(),
        budget: typeof built.budget === 'function' ? built.budget() : mapleBudget(built.seed),
      };
    },
  };
  if (options.expose !== false) globalThis.__scarletMaple = api;
  return api;
}
