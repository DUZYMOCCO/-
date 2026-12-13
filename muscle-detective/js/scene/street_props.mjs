// muscle-detective/js/scene/street_props.mjs
// ストリートプロップス＆アメリカン車両（パンプアップ・シティ第1街区の通り・歩道・公園・裏路地）。
//
// 空間設計ルール（DIMENSIONS_ja.md pass9 厳守）:
// - 店先ファイトサークル（x: -1.8..6.2, z: -6.0..0.5）にはプロップスを 1 個も置かない。
// - 全路地（青果と探偵の間・西の戻り・東の戻り・裏路地）の最小有効幅 >= 1.7m を維持する。
//   小物は壁際 0.45m 以内・歩道縁石・公園・車道へ配置し、西/東の戻りには何も置かない。
// - 自販機は東の戻り入口を塞がない位置（中心 x >= 12.6）に置く。
//
// iPhone Safari WebGL 60fps 厳守:
// - 同じ種類の小物は頂点カラーでマージした共有ジオメトリの InstancedMesh にバッチ化し、
//   総ドローコールは 19（予算 <= 22）。
// - 葉・植物メッシュは castShadow = false を徹底。
//
// 純データ PROP_PLACEMENTS と純関数 auditPropClearance(placements) は Three.js 非依存で
// Node の単体テストからそのまま検証できる。createStreetProps(T, parent, worldV2Uniforms)
// が実描画を生成し、水彩シェーディング applyWorldV2Painterly を共有マテリアルへ適用する。

import { applyWorldV2Painterly, evaluateClockWeights } from '../world_v2/palette.mjs?v=32';

/** 店先ファイトサークル（戦闘範囲）。この矩形へのプロップス侵入は 0 件でなければならない。 */
export const FIGHT_CIRCLE_RECT = Object.freeze({ x0: -1.8, x1: 6.2, z0: -6.0, z1: 0.5 });

/**
 * 路地コリドー定義（muscle-detective の建物配置＝town_district / town_nav コライダー準拠）。
 * narrowAxis: 'x' は幅が X 方向（南北に伸びる路地）、'z' は幅が Z 方向（東西に伸びる裏路地）。
 */
export const ALLEY_CORRIDORS = Object.freeze([
  { id: 'gap-produce', name: '青果と探偵の間', x0: -6.2, x1: -2.0, z0: -13.0, z1: -6.0, narrowAxis: 'x' },
  { id: 'return-west', name: '西の戻り', x0: -15.35, x1: -13.0, z0: -17.6, z1: -6.0, narrowAxis: 'x' },
  { id: 'return-east', name: '東の戻り', x0: 14.0, x1: 16.65, z0: -17.6, z1: -6.0, narrowAxis: 'x' },
  { id: 'alley-back', name: '裏の路地', x0: -22.0, x1: 22.0, z0: -17.6, z1: -13.0, narrowAxis: 'z' },
]);

export const MIN_ALLEY_CLEAR_WIDTH = 1.7;

/** ドローコール総予算（iPhone Safari 60fps 厳守）と本モジュールの実コール数。 */
export const STREET_PROP_DRAW_CALL_BUDGET = 22;
export const STREET_PROP_DRAW_CALLS = 19;

/**
 * プロップス配置の純データ。w/d は rotY 回転前のローカル幅（X）/奥行（Z）。
 * y は歩行面の高さ（歩道 0.16 / 車道 0.04 / 公園芝 0.10）。
 */
export const PROP_PLACEMENTS = Object.freeze(
  [
    // アメリカン・セダン（西の空き地のタクシーイエロー／車道脇のクラシックネイビー）
    { id: 'car_taxi', kind: 'car', variant: 'taxi', x: -19.3, z: -11.6, y: 0.16, rotY: 0, w: 5.6, d: 2.3 },
    { id: 'car_navy', kind: 'car', variant: 'navy', x: 11.0, z: 6.45, y: 0.04, rotY: Math.PI, w: 5.6, d: 2.3 },
    // クラシック街灯（歩道縁石沿い。店先ファイトサークルの x 範囲は避けて配置）
    { id: 'lamp_n1', kind: 'street_lamp', x: -16.0, z: -1.62, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    { id: 'lamp_n2', kind: 'street_lamp', x: -9.0, z: -1.62, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    { id: 'lamp_n3', kind: 'street_lamp', x: 9.5, z: -1.62, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    { id: 'lamp_n4', kind: 'street_lamp', x: 16.0, z: -1.62, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    { id: 'lamp_s1', kind: 'street_lamp', x: -14.0, z: 8.12, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    { id: 'lamp_s2', kind: 'street_lamp', x: -6.0, z: 8.12, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    { id: 'lamp_s3', kind: 'street_lamp', x: 2.0, z: 8.12, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    { id: 'lamp_s4', kind: 'street_lamp', x: 10.0, z: 8.12, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    { id: 'lamp_s5', kind: 'street_lamp', x: 18.0, z: 8.12, y: 0.16, rotY: 0, w: 0.66, d: 0.66 },
    // 赤い消火栓
    { id: 'hydrant_n1', kind: 'fire_hydrant', x: -12.0, z: -1.75, y: 0.16, rotY: 0.4, w: 0.56, d: 0.56 },
    { id: 'hydrant_s1', kind: 'fire_hydrant', x: 6.5, z: 8.15, y: 0.16, rotY: -0.3, w: 0.56, d: 0.56 },
    { id: 'hydrant_park', kind: 'fire_hydrant', x: 15.3, z: -2.1, y: 0.1, rotY: 0.9, w: 0.56, d: 0.56 },
    // 青い郵便ポスト
    { id: 'mailbox_n1', kind: 'mailbox', x: -13.5, z: -5.45, y: 0.16, rotY: 0, w: 0.62, d: 0.6 },
    { id: 'mailbox_s1', kind: 'mailbox', x: 4.5, z: 10.55, y: 0.16, rotY: Math.PI, w: 0.62, d: 0.6 },
    // 自動販売機（東の戻り入口を塞がない位置。中心 x = 13.2 >= 12.6）
    { id: 'vending_east', kind: 'vending_machine', x: 13.2, z: -5.5, y: 0.16, rotY: 0, w: 1.15, d: 0.72 },
    // 公園の木製ベンチ
    { id: 'bench_park1', kind: 'park_bench', x: 18.5, z: -3.4, y: 0.1, rotY: 0, w: 1.95, d: 0.7 },
    { id: 'bench_park2', kind: 'park_bench', x: 21.8, z: -6.8, y: 0.1, rotY: -Math.PI / 2, w: 1.95, d: 0.7 },
    // 植木鉢（鉢＋葉。葉メッシュは castShadow = false）
    { id: 'planter_shop_w', kind: 'planter', x: -3.4, z: -5.45, y: 0.16, rotY: 0, w: 0.68, d: 0.68 },
    { id: 'planter_shop_e', kind: 'planter', x: 8.9, z: -5.5, y: 0.16, rotY: 0, w: 0.68, d: 0.68 },
    { id: 'planter_park', kind: 'planter', x: 14.7, z: -2.0, y: 0.1, rotY: 0, w: 0.68, d: 0.68 },
    { id: 'planter_back', kind: 'planter', x: -2.7, z: -13.38, y: 0.16, rotY: 0, w: 0.68, d: 0.68 },
    { id: 'planter_westlot', kind: 'planter', x: -17.6, z: -13.55, y: 0.16, rotY: 0, w: 0.68, d: 0.68 },
    // 裏路地のゴミ袋＆木製クレート（裏壁沿い 0.45m 以内）
    { id: 'bag_back1', kind: 'trash_bag', x: -10.9, z: -13.42, y: 0.16, rotY: 0.3, w: 0.6, d: 0.6 },
    { id: 'bag_back2', kind: 'trash_bag', x: -10.35, z: -13.36, y: 0.16, rotY: -0.5, w: 0.52, d: 0.52 },
    { id: 'bag_back3', kind: 'trash_bag', x: -4.6, z: -13.44, y: 0.16, rotY: 0.9, w: 0.6, d: 0.6 },
    { id: 'bag_shop_w', kind: 'trash_bag', x: -11.6, z: -5.5, y: 0.16, rotY: 0.1, w: 0.56, d: 0.56 },
    { id: 'crate_back1', kind: 'crate', x: -9.7, z: -13.4, y: 0.16, rotY: 0.15, w: 0.58, d: 0.58 },
    { id: 'crate_back1_top', kind: 'crate', x: -9.7, z: -13.4, y: 0.54, rotY: 0.5, w: 0.58, d: 0.58 },
    { id: 'crate_back2', kind: 'crate', x: 3.9, z: -13.42, y: 0.16, rotY: -0.2, w: 0.58, d: 0.58 },
    // 電柱（垂れ下がり電線は生成時にカテナリー曲線で接続）
    { id: 'pole_west', kind: 'utility_pole', x: -13.0, z: 9.3, y: 0.16, rotY: 0, w: 0.5, d: 0.5 },
    { id: 'pole_east', kind: 'utility_pole', x: 15.0, z: 9.3, y: 0.16, rotY: 0, w: 0.5, d: 0.5 },
  ].map((p) => Object.freeze(p)),
);

/** rotY 回転込みの水平 AABB（minX/maxX/minZ/maxZ）を返す純関数。 */
export function propFootprintAABB(p) {
  const hwLocal = (Number(p.w) || 0) / 2;
  const hdLocal = (Number(p.d) || 0) / 2;
  const c = Math.abs(Math.cos(Number(p.rotY) || 0));
  const s = Math.abs(Math.sin(Number(p.rotY) || 0));
  const hw = c * hwLocal + s * hdLocal;
  const hd = s * hwLocal + c * hdLocal;
  const x = Number(p.x);
  const z = Number(p.z);
  return { minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd };
}

const clamp01 = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

/**
 * 配置検証の純関数。
 * - 戦闘範囲（ファイトサークル）へのフットプリント侵入を数える（0 件が必須）
 * - 各路地を 0.2m 刻みにスライスし、最小有効幅（最も狭い断面の最大空き幅）が
 *   >= 1.7m かを判定する（pass9-check.mjs の実測方式と同一）
 * - 自販機の x >= 12.6 制約と有限座標も検証する
 */
export function auditPropClearance(placements) {
  const list = Array.isArray(placements) ? placements : [];
  const violations = [];
  const footprints = [];

  for (const p of list) {
    const finite =
      Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.y ?? 0) &&
      Number.isFinite(p.rotY ?? 0) && Number.isFinite(p.w) && Number.isFinite(p.d) && p.w > 0 && p.d > 0;
    if (!finite) violations.push({ id: p.id ?? '(unknown)', kind: p.kind ?? '?', reason: 'non-finite-or-invalid-placement' });
    if (p.kind === 'vending_machine' && !(Number(p.x) >= 12.6)) {
      violations.push({ id: p.id ?? '(unknown)', kind: p.kind, reason: 'vending-x<12.6', x: p.x });
    }
    if (finite) footprints.push({ p, aabb: propFootprintAABB(p) });
  }

  const f = FIGHT_CIRCLE_RECT;
  const fightCircleIntrusions = [];
  for (const { p, aabb } of footprints) {
    const dx = Math.min(aabb.maxX, f.x1) - Math.max(aabb.minX, f.x0);
    const dz = Math.min(aabb.maxZ, f.z1) - Math.max(aabb.minZ, f.z0);
    if (dx > 0 && dz > 0) {
      fightCircleIntrusions.push({ id: p.id, kind: p.kind, dx: +dx.toFixed(2), dz: +dz.toFixed(2) });
      violations.push({ id: p.id, kind: p.kind, reason: 'inside-fight-circle' });
    }
  }

  const alleyClearWidths = {};
  for (const alley of ALLEY_CORRIDORS) {
    const inside = footprints.filter(({ aabb }) => {
      const dx = Math.min(aabb.maxX, alley.x1) - Math.max(aabb.minX, alley.x0);
      const dz = Math.min(aabb.maxZ, alley.z1) - Math.max(aabb.minZ, alley.z0);
      return dx > 0 && dz > 0;
    });
    const narrowX = alley.narrowAxis === 'x';
    const span = narrowX ? [alley.x0, alley.x1] : [alley.z0, alley.z1];
    const length = narrowX ? [alley.z0, alley.z1] : [alley.x0, alley.x1];
    let narrowest = span[1] - span[0];
    for (let t = length[0] + 0.1; t <= length[1]; t += 0.2) {
      const blocked = [];
      for (const { aabb } of inside) {
        const a0 = narrowX ? aabb.minZ : aabb.minX;
        const a1 = narrowX ? aabb.maxZ : aabb.maxX;
        if (t < a0 || t > a1) continue;
        blocked.push(
          narrowX
            ? [Math.max(aabb.minX, span[0]), Math.min(aabb.maxX, span[1])]
            : [Math.max(aabb.minZ, span[0]), Math.min(aabb.maxZ, span[1])],
        );
      }
      blocked.sort((a, b) => a[0] - b[0]);
      let cursor = span[0];
      let widest = 0;
      for (const [b0, b1] of blocked) {
        widest = Math.max(widest, b0 - cursor);
        cursor = Math.max(cursor, b1);
      }
      widest = Math.max(widest, span[1] - cursor);
      narrowest = Math.min(narrowest, widest);
    }
    const narrowestFree = +narrowest.toFixed(2);
    alleyClearWidths[alley.id] = {
      name: alley.name,
      total: +(span[1] - span[0]).toFixed(2),
      narrowestFree,
      ok: narrowestFree >= MIN_ALLEY_CLEAR_WIDTH,
    };
    if (narrowestFree < MIN_ALLEY_CLEAR_WIDTH) {
      violations.push({ id: alley.id, kind: 'alley', reason: `clear-width-${narrowestFree}<${MIN_ALLEY_CLEAR_WIDTH}` });
    }
  }

  return {
    ok: violations.length === 0,
    checkedCount: list.length,
    fightCircleIntrusions,
    alleyClearWidths,
    violations,
  };
}

// ---------------------------------------------------------------------------
// 実描画（Three.js 依存）。頂点カラーでマージした共有ジオメトリを InstancedMesh 化する。
// ---------------------------------------------------------------------------

/**
 * パーツ列 [{geo, x,y,z, rx,ry,rz, sx,sy,sz, color}] を 1 つの非インデックス付き
 * 頂点カラージオメトリにマージする（ドローコール抑制用）。
 */
function mergeParts(T, parts) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const s = new T.Vector3();
  for (const part of parts) {
    let geo = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    e.set(part.rx || 0, part.ry || 0, part.rz || 0);
    q.setFromEuler(e);
    v.set(part.x || 0, part.y || 0, part.z || 0);
    s.set(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1);
    m.compose(v, q, s);
    geo.applyMatrix4(m);
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const col = new T.Color(part.color ?? 0xffffff);
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (nor) normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      else normals.push(0, 1, 0);
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0, 0);
      const tint = geo.attributes.color;
      if (tint) colors.push(tint.getX(i) * col.r, tint.getY(i) * col.g, tint.getZ(i) * col.b);
      else colors.push(col.r, col.g, col.b);
    }
    geo.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  out.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  out.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return out;
}

function lathePoints(T, pairs) {
  return pairs.map(([r, y]) => new T.Vector2(r, y));
}

// 東側の琺瑯自販機。棚や缶を個別の Mesh にせず、発光面 1 枚にまとめる。
// 乱数を固定して再読込時の傷・商品配置も変えない。使用済みの色名はローカルな架空銘柄。
function makeVendingEnamel(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 416;
  const c = canvas.getContext('2d');
  if (!c) return null;
  const bar = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  function fade(x, y, w, h, colors, sideways = false) {
    const g = c.createLinearGradient(x, y, x + (sideways ? w : 0), y + (sideways ? 0 : h));
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    bar(x, y, w, h, g);
  }
  function word(txt, x, y, font, color) {
    c.fillStyle = color;
    c.font = font;
    c.textAlign = 'center';
    c.fillText(txt, x, y);
  }
  function frame(x, y, w, h) {
    bar(x, y, w, h, '#251a21');
    bar(x + 1, y + 1, w - 2, h - 2, '#a79e86');
    bar(x + 3, y + 3, w - 6, h - 6, '#2e2931');
    bar(x + 2, y + h - 3, w - 4, 1, '#ded7b8');
  }
  fade(0, 0, 256, 416, ['#381d29', '#873634', '#622227', '#401e28', '#1f1922']);
  fade(0, 0, 256, 416, ['#20152788', '#58222900', '#1a19293f', '#5a242409', '#22142099'], true);
  frame(8, 7, 240, 61);
  fade(12, 11, 232, 53, ['#787466', '#f6e2a8', '#ffe8b8', '#c1a176']);
  for (const y of [31, 37, 43]) {
    bar(19, y, 40, 2, '#a34430');
    bar(197, y, 40, 2, '#a34430');
  }
  c.save();
  c.transform(1, -0.05, 0, 1, 0, 6);
  word('PUMP', 128, 46, 'italic 900 42px Arial, sans-serif', '#89262a');
  c.restore();
  word('C O L D   D R I N K S', 128, 59, 'bold 9px Arial, sans-serif', '#3b2734');

  frame(10, 76, 168, 194);
  const labels = ['#bc4432', '#267083', '#df912b', '#b7ceb0', '#517b54', '#7b3c2c'];
  for (let row = 0; row < 3; row++) {
    const y = 81 + row * 61;
    fade(16, y, 156, 47, ['#354553', '#c7d9ce', '#879fa1', '#425364', '#232636']);
    bar(16, y + 46, 156, 3, '#aea58e');
    for (let i = 0; i < 5; i++) {
      const x = 22 + i * 31, k = (row * 2 + i * 3 + (i > 1 ? 1 : 0)) % labels.length;
      const top = y + (k % 3 ? 9 : 13);
      bar(x - 2, top + 4, 22, y + 42 - top, '#19333870');
      bar(x + 1, top - 1, 17, 3, '#d5d5bb');
      bar(x, top + 2, 19, y + 41 - top, labels[k]);
      bar(x, top + 8, 19, 4, '#eee3bb');
      bar(x + 1, y + 42, 17, 2, '#b2b4a4');
      word('P', x + 10, top + 23, 'italic bold 13px Arial', k === 3 ? '#544739' : '#f7e9c4');
      fade(x, top + 1, 19, y + 42 - top, ['#0a122875', '#fff7da40', '#00000000', '#13182640', '#01122299'], true);
      bar(x + 3, y + 51, 14, 6, '#111922');
      bar(x + 4, y + 52, 12, 3, k === 3 ? '#e08e4e' : '#8de2ba');
    }
  }
  c.save();
  c.beginPath(); c.rect(16, 81, 156, 181); c.clip(); c.rotate(0.39);
  bar(103, -15, 22, 310, '#d3edff1d');
  bar(132, -15, 6, 310, '#e8fafc20');
  c.restore();
  frame(187, 116, 58, 148);
  fade(193, 122, 46, 136, ['#636567', '#423e3b', '#34313b']);
  bar(198, 130, 36, 18, '#0f2028');
  word('120', 216, 144, 'bold 14px monospace', '#ffb46b');
  bar(201, 160, 30, 4, '#161924');
  bar(201, 164, 30, 1, '#cec7ae');
  bar(211, 181, 10, 21, '#b8996e');
  bar(213, 183, 5, 15, '#1c212d');
  bar(202, 214, 27, 10, '#b6542e');
  bar(201, 234, 30, 16, '#222029');
  word('ICE', 217, 99, 'italic bold 18px Arial', '#f4ca83');
  frame(31, 298, 166, 55);
  fade(36, 304, 156, 42, ['#11101c', '#251e24', '#44414a', '#151620']);
  bar(40, 305, 148, 2, '#666368');
  bar(204, 313, 30, 23, '#c4ae89');
  bar(206, 316, 26, 6, '#873636');
  for (let i = 0; i < 6; i++) {
    bar(27, 371 + i * 6, 202, 3, '#181620');
    bar(27, 374 + i * 6, 202, 1, '#71433c');
  }
  let seed = 807;
  const rnd = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  for (let i = 0; i < 1600; i++) {
    const x = rnd() * 256, y = rnd() * 416;
    const worn = x < 8 || x > 248 || y > 354 || Math.abs(y - 295) < 3;
    c.globalAlpha = rnd() * (worn ? 0.42 : 0.09);
    bar(x, y, 1 + rnd() * (worn ? 6 : 2), 1 + rnd(), rnd() < 0.6 ? '#140d19' : '#f5d7a8');
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

// 回転体の断面で素材の切替と縁の擦れを描く。継ぎ目の頂点色は同値。
// indices を保つため植木鉢・消火栓の回転体で別の面用マテリアルを作らない。
function paintRings(T, geo, palette) {
  const pos = geo.attributes.position;
  const cols = palette.map(hex => new T.Color(hex));
  const color = new T.BufferAttribute(new Uint8Array(pos.count * 3), 3, true);
  for (let i = 0; i < pos.count; i++) {
    const c = cols[i % cols.length];
    const k = 0.88 + 0.12 * Math.sin(25 * pos.getX(i) + 33 * pos.getZ(i) + 5 * pos.getY(i));
    color.setXYZ(i, c.r * k, c.g * k, c.b * k);
  }
  geo.setAttribute('color', color);
  return geo;
}

// 3層の広葉。外側だけ垂らし、中央の若葉は立てる。各葉の3断面は稜線とねじれを持つ。
// 葉の裏は DoubleSide で描く。影パスやフレームごとの更新処理は増やさない。
function rosette(T) {
  const xyz = [], rgb = [], faces = [];
  const green = new T.Color();
  function vertex(x, y, z, tint) {
    xyz.push(x, y, z);
    rgb.push(green.r * tint, green.g * tint, green.b * tint);
  }
  for (let i = 0; i < 25; i++) {
    const angle = i * 2.39996;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const noise = Math.sin(i * 7.95);
    const k = i / 24;
    const reach = 0.345 - 0.193 * k * k + 0.005 * noise;
    const peak = 0.596 + 0.35 * k + 0.067 * noise;
    const droop = 0.101 * (1 - k) ** 1.2;
    const width = (0.074 - 0.026 * k) * (1 + 0.13 * noise);
    const base = xyz.length / 3;
    green.setHex([0x70a749, 0x729a40, 0x5f9347, 0x78ad53, 0xa2bb5f][i % 5]);
    vertex(dx * reach * 0.195, 0.345, dz * reach * 0.195, 0.11);
    function section(radius, height, half, tilt, tone) {
      const x = dx * reach * radius, z = dz * reach * radius, w = half * width;
      const t = noise * tilt;
      vertex(x - dz * w, height + t, z + dx * w, tone * 0.8);
      vertex(x + dx * 0.005, height - w * 0.22, z + dz * 0.005, tone * 0.68);
      vertex(x + dz * w, height - t, z - dx * w, tone);
    }
    section(0.46, 0.369 + (peak - 0.369) * 0.73, 0.82, 0.022, 0.57);
    section(0.707, peak - 0.03 * k, 1, 0.029, 0.93);
    section(0.91, peak - droop * 0.32 + 0.035 * k, 0.66, 0.018, 1.05);
    vertex(dx * reach - dz * 0.016 * noise, peak - droop + 0.056 * k, dz * reach + dx * 0.016 * noise, 0.70);
    const j = base;
    faces.push(j,j+1,j+2, j,j+2,j+3);
    for (const n of [j+1, j+4]) {
      faces.push(n,n+3,n+1, n+1,n+3,n+4, n+1,n+4,n+2, n+2,n+4,n+5);
    }
    faces.push(j+7,j+10,j+8, j+8,j+10,j+9);
  }
  const g = new T.BufferGeometry();
  g.setIndex(faces);
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  return g;
}


/** 木製クレートの板目 CanvasTexture（128px）。 */
function createCrateTexture(T) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#9a6b44';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 32) {
    ctx.fillStyle = 'rgba(62,38,20,0.55)';
    ctx.fillRect(0, y + 29, 128, 3);
    ctx.fillStyle = `rgba(255,220,170,${0.05 + ((y / 32) % 3) * 0.03})`;
    ctx.fillRect(0, y + 3, 128, 10);
  }
  ctx.fillStyle = 'rgba(74,46,24,0.85)';
  ctx.fillRect(0, 0, 14, 128);
  ctx.fillRect(114, 0, 14, 128);
  ctx.fillRect(0, 0, 128, 12);
  ctx.fillRect(0, 116, 128, 12);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * ストリートプロップス＆車両を生成して parent へ追加する。
 * 戻り値 { group, update(dt, clock), dispose(), placements, audit }。
 * update は街灯グローブの夜間アンバー発光・ヘッドライト/テールランプ・
 * タクシーサイン・自販機前面の明るさを昼夜（clock.night / sunset）へ連動させる。
 */
export function createStreetProps(T, parent, worldV2Uniforms) {
  if (!T || !parent) return null;
  const group = new T.Group();
  group.name = 'Street Props & Vehicles';
  const disposables = [];

  const track = (d) => {
    disposables.push(d);
    return d;
  };
  const painterly = (mat, tag, rimScale) => {
    if (worldV2Uniforms) applyWorldV2Painterly(mat, worldV2Uniforms, { tag, rimScale: rimScale ?? 0.9 });
    return mat;
  };

  const byKind = (kind) => PROP_PLACEMENTS.filter((p) => p.kind === kind);
  const placementMatrix = (p, local) => {
    const m = new T.Matrix4().compose(
      new T.Vector3(p.x, p.y, p.z),
      new T.Quaternion().setFromEuler(new T.Euler(0, p.rotY || 0, 0)),
      new T.Vector3(1, 1, 1),
    );
    return local ? m.multiply(local) : m;
  };
  const localMatrix = (x, y, z, ry = 0) =>
    new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)),
      new T.Vector3(1, 1, 1),
    );

  function addInstanced(geo, mat, matrices, { cast = true, receive = true, colors = null } = {}) {
    const mesh = new T.InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    if (colors) {
      colors.forEach((hex, i) => mesh.setColorAt(i, new T.Color(hex)));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  // --- 共有マテリアル -------------------------------------------------------
  const matPaint = track(painterly(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.08 }), 'sp-paint', 1.0));
  const matGlass = track(painterly(new T.MeshStandardMaterial({ color: 0x243b4d, roughness: 0.2, metalness: 0.2 }), 'sp-glass', 0.7));
  const matVertex = track(painterly(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.18 }), 'sp-vertex'));
  const matBag = track(painterly(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 }), 'sp-bag'));
  const matPot = track(painterly(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 }), 'sp-pot'));
  const matFoliage = track(painterly(new T.MeshStandardMaterial({ side: T.DoubleSide, vertexColors: true, roughness: 0.92, metalness: 0.0 }), 'sp-foliage', 0.08));
  const matLampIron = track(painterly(new T.MeshStandardMaterial({ color: 0x232a2c, roughness: 0.5, metalness: 0.55 }), 'sp-lamp'));
  const matGlobe = track(new T.MeshStandardMaterial({
    color: 0xfff3da, emissive: 0xffb45c, emissiveIntensity: 0.08, roughness: 0.4, metalness: 0.0,
  }));
  const matLights = track(new T.MeshBasicMaterial({ vertexColors: true }));
  const matTaxiSign = track(new T.MeshBasicMaterial({ color: 0xffedb5 }));
  const matVendingBody = track(painterly(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 }), 'sp-vending'));
  const enamel = makeVendingEnamel(T);
  if (enamel) track(enamel);
  const matVendingFront = track(new T.MeshBasicMaterial({ map: enamel }));
  const matWire = track(painterly(new T.MeshStandardMaterial({ color: 0x1d1f24, roughness: 0.6, metalness: 0.1 }), 'sp-wire'));

  // --- アメリカン・セダン（2台分のインスタンスを共有ジオメトリで描く） -----
  const cars = byKind('car');
  const paintGeo = track(mergeParts(T, [
    { geo: new T.BoxGeometry(4.9, 0.62, 1.95), y: 0.62 },
    { geo: new T.BoxGeometry(4.55, 0.16, 1.82), x: -0.05, y: 0.99 },
    { geo: new T.BoxGeometry(2.5, 0.6, 1.76), x: -0.2, y: 1.3 },
    { geo: new T.BoxGeometry(2.34, 0.09, 1.68), x: -0.2, y: 1.64 },
    // ピラー（前後左右の角柱。ガラスの上から見える塗装部として重ねる）
    { geo: new T.BoxGeometry(0.14, 0.44, 0.1), x: 0.98, y: 1.3, z: 0.86 },
    { geo: new T.BoxGeometry(0.14, 0.44, 0.1), x: 0.98, y: 1.3, z: -0.86 },
    { geo: new T.BoxGeometry(0.12, 0.44, 0.1), x: -0.2, y: 1.3, z: 0.86 },
    { geo: new T.BoxGeometry(0.12, 0.44, 0.1), x: -0.2, y: 1.3, z: -0.86 },
    { geo: new T.BoxGeometry(0.14, 0.44, 0.1), x: -1.38, y: 1.3, z: 0.86 },
    { geo: new T.BoxGeometry(0.14, 0.44, 0.1), x: -1.38, y: 1.3, z: -0.86 },
  ]));
  const glassGeo = track(mergeParts(T, [
    { geo: new T.BoxGeometry(2.36, 0.4, 1.8), x: -0.2, y: 1.3 },
  ]));
  const chrome = 0xd7dde6;
  const darkTrim = 0x2b3038;
  const detailGeo = track(mergeParts(T, [
    { geo: new T.BoxGeometry(0.3, 0.24, 2.02), x: 2.58, y: 0.52, color: chrome }, // 前バンパー
    { geo: new T.BoxGeometry(0.3, 0.24, 2.02), x: -2.58, y: 0.52, color: chrome }, // 後バンパー
    { geo: new T.BoxGeometry(0.08, 0.3, 1.0), x: 2.46, y: 0.66, color: darkTrim }, // グリル
    { geo: new T.BoxGeometry(4.2, 0.07, 0.04), y: 0.78, z: 0.99, color: chrome }, // サイドトリム
    { geo: new T.BoxGeometry(4.2, 0.07, 0.04), y: 0.78, z: -0.99, color: chrome },
    { geo: new T.BoxGeometry(0.07, 0.16, 0.24), x: 1.02, y: 1.18, z: 1.0, color: darkTrim }, // サイドミラー
    { geo: new T.BoxGeometry(0.07, 0.16, 0.24), x: 1.02, y: 1.18, z: -1.0, color: darkTrim },
    { geo: new T.BoxGeometry(0.05, 0.19, 0.48), x: 2.74, y: 0.52, color: 0xf2f0e6 }, // 前ナンバー
    { geo: new T.BoxGeometry(0.05, 0.19, 0.48), x: -2.74, y: 0.52, color: 0xf2f0e6 }, // 後ナンバー
  ]));
  const lightsGeo = track(mergeParts(T, [
    { geo: new T.BoxGeometry(0.07, 0.17, 0.4), x: 2.47, y: 0.72, z: 0.72, color: 0xffedb8 },
    { geo: new T.BoxGeometry(0.07, 0.17, 0.4), x: 2.47, y: 0.72, z: -0.72, color: 0xffedb8 },
    { geo: new T.BoxGeometry(0.07, 0.15, 0.5), x: -2.47, y: 0.74, z: 0.66, color: 0xff3b30 },
    { geo: new T.BoxGeometry(0.07, 0.15, 0.5), x: -2.47, y: 0.74, z: -0.66, color: 0xff3b30 },
  ]));
  const wheelGeo = track(mergeParts(T, [
    { geo: new T.CylinderGeometry(0.36, 0.36, 0.24, 14), rx: Math.PI / 2, color: 0x17181c },
    { geo: new T.CylinderGeometry(0.19, 0.19, 0.27, 12), rx: Math.PI / 2, color: 0xb9c0c9 },
    { geo: new T.CylinderGeometry(0.07, 0.07, 0.29, 8), rx: Math.PI / 2, color: 0x3a4048 },
  ]));
  const carMatrices = cars.map((p) => placementMatrix(p));
  const carPaintMesh = addInstanced(paintGeo, matPaint, carMatrices, {
    colors: cars.map((p) => (p.variant === 'taxi' ? 0xf0ae1e : 0x1c2f4d)),
  });
  const carGlassMesh = addInstanced(glassGeo, matGlass, carMatrices);
  const carDetailMesh = addInstanced(detailGeo, matVertex, carMatrices);
  const carLightsMesh = addInstanced(lightsGeo, matLights, carMatrices, { cast: false, receive: false });
  const wheelMatrices = [];
  for (const p of cars) {
    for (const wx of [1.62, -1.62]) {
      for (const wz of [0.95, -0.95]) wheelMatrices.push(placementMatrix(p, localMatrix(wx, 0.36, wz)));
    }
  }
  const carWheelMesh = addInstanced(wheelGeo, matVertex, wheelMatrices);
  // タクシールーフサイン（タクシー車のみ通常メッシュ 1 個）
  const taxi = cars.find((p) => p.variant === 'taxi');
  let taxiSignMesh = null;
  if (taxi) {
    const signGeo = track(new T.BoxGeometry(0.9, 0.22, 0.3));
    taxiSignMesh = new T.Mesh(signGeo, matTaxiSign);
    taxiSignMesh.matrixAutoUpdate = false;
    taxiSignMesh.matrix.copy(placementMatrix(taxi, localMatrix(-0.2, 1.8, 0)));
    taxiSignMesh.castShadow = false;
    group.add(taxiSignMesh);
  }

  // --- クラシック街灯（鋳鉄ポール＋グローブランプ） -------------------------
  const lamps = byKind('street_lamp');
  const lampIronGeo = track(mergeParts(T, [
    {
      geo: new T.LatheGeometry(lathePoints(T, [
        [0.34, 0], [0.34, 0.07], [0.2, 0.14], [0.15, 0.3], [0.12, 0.7], [0.095, 1.6],
        [0.08, 2.8], [0.075, 3.55], [0.11, 3.68], [0.11, 3.78], [0.07, 3.88], [0.07, 3.96],
      ]), 12),
    },
    { geo: new T.ConeGeometry(0.36, 0.24, 12), y: 4.48 },
    { geo: new T.SphereGeometry(0.06, 8, 6), y: 4.64 },
  ]));
  const globeGeo = track(new T.SphereGeometry(0.24, 12, 9));
  const lampMatrices = lamps.map((p) => placementMatrix(p));
  addInstanced(lampIronGeo, matLampIron, lampMatrices);
  addInstanced(
    globeGeo, matGlobe,
    lamps.map((p) => placementMatrix(p, localMatrix(0, 4.16, 0))),
    { cast: false, receive: false },
  );
  // 夜間の温かな光のプール（影なしポイントライト ×2。スポットは街路中央の街灯に寄せる）
  const lampLights = [];
  for (const id of ['lamp_n2', 'lamp_s3']) {
    const p = lamps.find((l) => l.id === id);
    if (!p) continue;
    const pl = new T.PointLight(0xffb45c, 0, 11, 1.8);
    pl.position.set(p.x, p.y + 4.16, p.z);
    pl.castShadow = false;
    group.add(pl);
    lampLights.push(pl);
  }

  // --- 赤い消火栓 -------------------------------------------------------------
  // 鋳鉄フランジ・塗膜・砲金キャップを1バッチに収める。
  const casting = paintRings(T, new T.LatheGeometry(lathePoints(T, [
    [0.28, 0], [0.28, 0.056], [0.261, 0.079], [0.173, 0.105],
    [0.15, 0.18], [0.15, 0.54], [0.179, 0.612], [0.19, 0.62],
    [0.19, 0.659], [0.16, 0.663], [0.183, 0.687], [0.175, 0.745],
    [0.148, 0.803], [0.089, 0.848], [0.049, 0.858],
  ]), 10), [
    0x302b26, 0x6f392a, 0xe1844a, 0x6c221f, 0xc13322,
    0xf24629, 0x832822, 0xb74125, 0xff8752, 0x462c23,
    0xf85031, 0xe54725, 0xff6037, 0xfa8b53, 0x713d2e,
  ]);
  const nozzle = paintRings(T, new T.LatheGeometry(lathePoints(T, [
    [0.081, 0.09], [0.098, 0.175], [0.114, 0.182], [0.114, 0.208],
    [0.096, 0.223], [0.08, 0.249], [0.043, 0.249], [0.039, 0.28], [0, 0.28],
  ]), 7), [
    0x9b2a21, 0xca4929, 0x493c34, 0xe4b87b, 0x785132, 0xbb8556, 0x5c3e27, 0xf8cc83, 0xc19353,
  ]);
  const hydrantGeo = track(mergeParts(T, [
    { geo: casting },
    { geo: nozzle, y: 0.437, rz: Math.PI / 2 },
    { geo: nozzle, y: 0.437, rz: -Math.PI / 2 },
    { geo: nozzle, y: 0.478, rx: Math.PI / 2 },
    { geo: new T.CylinderGeometry(0.056, 0.068, 0.109, 6), y: 0.897, color: 0xc1915b },
    ...[0,1,2,3].map(i => ({
      geo: new T.CylinderGeometry(0.021, 0.024, 0.035, 5),
      x: 0.218 * Math.cos(0.76 + i * Math.PI / 2),
      z: 0.218 * Math.sin(0.76 + i * Math.PI / 2),
      y: 0.097, color: 0xb88246,
    })),
  ]));
  addInstanced(hydrantGeo, matVertex, byKind('fire_hydrant').map((p) => placementMatrix(p)));

  // --- 青い郵便ポスト ----------------------------------------------------------
  const mailboxGeo = track(mergeParts(T, [
    { geo: new T.BoxGeometry(0.58, 0.95, 0.55), y: 0.78, color: 0x1d4e89 },
    { geo: new T.CylinderGeometry(0.29, 0.29, 0.55, 12), rx: Math.PI / 2, y: 1.25, color: 0x1d4e89 },
    { geo: new T.BoxGeometry(0.4, 0.05, 0.03), y: 1.18, z: 0.29, color: 0xd8d4c8 },
    { geo: new T.BoxGeometry(0.07, 0.32, 0.07), x: 0.22, y: 0.16, z: 0.2, color: 0x16365f },
    { geo: new T.BoxGeometry(0.07, 0.32, 0.07), x: -0.22, y: 0.16, z: 0.2, color: 0x16365f },
    { geo: new T.BoxGeometry(0.07, 0.32, 0.07), x: 0.22, y: 0.16, z: -0.2, color: 0x16365f },
    { geo: new T.BoxGeometry(0.07, 0.32, 0.07), x: -0.22, y: 0.16, z: -0.2, color: 0x16365f },
  ]));
  addInstanced(mailboxGeo, matVertex, byKind('mailbox').map((p) => placementMatrix(p)));

  // --- 自動販売機 --------------------------------------------------------------
  const vending = byKind('vending_machine')[0];
  if (vending) {
    const vm = placementMatrix(vending);
    const burgundy = 0x993b30, oxide = 0x5e2623, nickel = 0xb4a68c;
    const bodyGeo = track(mergeParts(T, [
      { geo: new T.BoxGeometry(1.14, 1.72, 0.70), y: 0.975, z: -0.01, color: burgundy },
      { geo: new T.BoxGeometry(1.07, 0.127, 0.654), y: 0.064, color: 0x28232a },
      { geo: new T.BoxGeometry(1.144, 0.025, 0.72), y: 0.111, color: 0x635346 },
      { geo: new T.BoxGeometry(1.148, 0.038, 0.724), y: 1.838, color: 0xb8563c },
      { geo: new T.BoxGeometry(1.10, 0.02, 0.685), y: 1.865, color: oxide },
      { geo: new T.BoxGeometry(1.126, 0.022, 0.054), y: 1.815, z: 0.366, color: nickel },
      { geo: new T.BoxGeometry(0.716, 0.021, 0.05), x: -0.053, y: 0.614, z: 0.364, color: nickel },
      { geo: new T.BoxGeometry(0.694, 0.017, 0.043), x: -0.053, y: 0.395, z: 0.361, color: 0x735f4f },
      ...[-1,1].flatMap(side => [
        { geo: new T.BoxGeometry(0.044, 1.7, 0.056), x: side * 0.548, y: 0.969, z: 0.362, color: oxide },
        { geo: new T.BoxGeometry(0.011, 1.664, 0.057), x: side * 0.53, y: 0.975, z: 0.366, color: nickel },
        { geo: new T.BoxGeometry(0.012, 1.675, 0.024), x: side * 0.569, y: 0.973, z: 0.246, color: oxide },
        ...[0,1,2,3].map(i => ({
          geo: new T.BoxGeometry(0.01, 0.026, 0.39), x: side * 0.57, y: 0.2 + i * 0.052, z: -0.054, color: 0x3c2726,
        })),
      ]),
    ]));
    const body = new T.Mesh(bodyGeo, matVendingBody);
    body.matrixAutoUpdate = false;
    body.matrix.copy(vm);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    // 1枚の表面にまとめる。旧看板と水色パネルの同一深度のちらつきも避ける。
    const frontGeo = track(new T.PlaneGeometry(1.07, 1.704).translate(0, 0.967, 0.35));
    const front = new T.Mesh(frontGeo, matVendingFront);
    front.matrixAutoUpdate = false;
    front.matrix.copy(vm);
    front.castShadow = false;
    front.receiveShadow = false;
    group.add(front);
  }

  // --- 公園の木製ベンチ ----------------------------------------------------------
  const benchWood = 0x8a5f3c;
  const benchWood2 = 0x7a5334;
  const benchIron = 0x2e3338;
  const benchParts = [
    { geo: new T.BoxGeometry(1.9, 0.05, 0.13), y: 0.46, z: 0.16, color: benchWood },
    { geo: new T.BoxGeometry(1.9, 0.05, 0.13), y: 0.46, z: -0.02, color: benchWood2 },
    { geo: new T.BoxGeometry(1.9, 0.05, 0.13), y: 0.46, z: -0.2, color: benchWood },
    { geo: new T.BoxGeometry(1.9, 0.14, 0.04), y: 0.78, z: -0.3, rx: -0.12, color: benchWood },
    { geo: new T.BoxGeometry(1.9, 0.14, 0.04), y: 0.98, z: -0.33, rx: -0.12, color: benchWood2 },
    { geo: new T.BoxGeometry(0.07, 0.05, 0.6), x: 0.88, y: 0.68, color: benchIron },
    { geo: new T.BoxGeometry(0.07, 0.05, 0.6), x: -0.88, y: 0.68, color: benchIron },
    { geo: new T.BoxGeometry(0.07, 0.55, 0.07), x: 0.88, y: 0.75, z: -0.3, color: benchIron },
    { geo: new T.BoxGeometry(0.07, 0.55, 0.07), x: -0.88, y: 0.75, z: -0.3, color: benchIron },
  ];
  for (const lx of [0.85, -0.85]) {
    for (const lz of [0.2, -0.2]) {
      benchParts.push({ geo: new T.BoxGeometry(0.08, 0.46, 0.08), x: lx, y: 0.23, z: lz, color: benchIron });
    }
  }
  const benchGeo = track(mergeParts(T, benchParts));
  addInstanced(benchGeo, matVertex, byKind('park_bench').map((p) => placementMatrix(p)));

  // --- 裏路地のゴミ袋 ------------------------------------------------------------
  const bagGeo = track(mergeParts(T, [
    { geo: new T.IcosahedronGeometry(0.3, 1), y: 0.26, sy: 0.85 },
    { geo: new T.ConeGeometry(0.09, 0.16, 8), y: 0.56 },
  ]));
  const bags = byKind('trash_bag');
  addInstanced(bagGeo, matBag, bags.map((p) => placementMatrix(p)), {
    colors: bags.map((p, i) => [0x23262b, 0x2c3036, 0x252a26, 0x2a2d33][i % 4]),
  });

  // --- 木製クレート --------------------------------------------------------------
  const crateTex = createCrateTexture(T);
  if (crateTex) track(crateTex);
  const matCrate = track(painterly(
    new T.MeshStandardMaterial({ map: crateTex || undefined, color: crateTex ? 0xffffff : 0x9a6b44, roughness: 0.88, metalness: 0.02 }),
    'sp-crate',
  ));
  const crateGeo = track(new T.BoxGeometry(0.55, 0.38, 0.55));
  addInstanced(
    crateGeo, matCrate,
    byKind('crate').map((p) => placementMatrix(p, localMatrix(0, 0.19, 0))),
  );

  // --- 植木鉢（葉は castShadow = false 厳守） --------------------------------------
  const planters = byKind('planter');
  const potGeo = track(paintRings(T, new T.LatheGeometry(lathePoints(T, [
    [0.209, 0], [0.244, 0.033], [0.243, 0.057], [0.258, 0.072],
    [0.303, 0.288], [0.306, 0.308], [0.314, 0.339], [0.343, 0.351],
    [0.349, 0.419], [0.34, 0.438], [0.296, 0.438], [0.281, 0.391],
    [0.278, 0.389], [0, 0.39],
  ]), 10), [
    0x4b2c21, 0x7b4129, 0xc07644, 0xab5739, 0xd47d47, 0xf2c88a, 0x7f3924,
    0x995134, 0xc56238, 0xeea361, 0xe29155, 0x5f3824, 0x4a2e22, 0x2e241e,
  ]));
  addInstanced(potGeo, matPot, planters.map((p) => placementMatrix(p)));
  const bushGeo = track(rosette(T));
  addInstanced(
    bushGeo, matFoliage,
    planters.map((p, i) => placementMatrix(p, localMatrix(0, 0, 0, i * 0.7))),
    {
      cast: false,
      receive: false,
      colors: planters.map((p, i) => [0xdde3c3, 0xffecc4, 0xf4fffd, 0xd8d991, 0xe4fbf4][i % 5]),
    },
  );

  // --- 電柱＆垂れ下がり電線（カテナリー曲線） ---------------------------------------
  const poleGeo = track(mergeParts(T, [
    { geo: new T.CylinderGeometry(0.14, 0.18, 7.2, 10), y: 3.6, color: 0x5d4a38 },
    { geo: new T.BoxGeometry(0.12, 0.12, 2.2), y: 6.55, color: 0x4c3b2c },
    { geo: new T.BoxGeometry(0.12, 0.12, 1.6), y: 6.05, color: 0x4c3b2c },
    { geo: new T.CylinderGeometry(0.05, 0.05, 0.14, 8), z: 0.95, y: 6.68, color: 0xd8d4c8 },
    { geo: new T.CylinderGeometry(0.05, 0.05, 0.14, 8), z: -0.95, y: 6.68, color: 0xd8d4c8 },
    { geo: new T.CylinderGeometry(0.05, 0.05, 0.14, 8), z: 0.65, y: 6.18, color: 0xd8d4c8 },
    { geo: new T.CylinderGeometry(0.05, 0.05, 0.14, 8), z: -0.65, y: 6.18, color: 0xd8d4c8 },
    { geo: new T.CylinderGeometry(0.28, 0.28, 0.7, 10), z: 0.28, y: 5.15, color: 0x6b7280 },
  ]));
  const poles = byKind('utility_pole');
  addInstanced(poleGeo, matVertex, poles.map((p) => placementMatrix(p)));

  const wireParts = [];
  const wireSpan = (a, b, sag, radius) => {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new T.Vector3(
        a.x + (b.x - a.x) * t,
        a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t),
        a.z + (b.z - a.z) * t,
      ));
    }
    return { geo: new T.TubeGeometry(new T.CatmullRomCurve3(pts), 32, radius, 5), color: 0xffffff };
  };
  if (poles.length >= 2) {
    const [pw, pe] = [poles[0], poles[1]];
    const top = (p, dz) => new T.Vector3(p.x, p.y + 6.72, p.z + dz);
    wireParts.push(wireSpan(top(pw, -0.95), top(pe, -0.95), 1.15, 0.03));
    wireParts.push(wireSpan(top(pw, 0.95), top(pe, 0.95), 1.3, 0.03));
    wireParts.push(wireSpan(
      new T.Vector3(pw.x, pw.y + 5.7, pw.z),
      new T.Vector3(pe.x, pe.y + 5.7, pe.z),
      1.9, 0.035,
    ));
  }
  if (wireParts.length) {
    const wireGeo = track(mergeParts(T, wireParts));
    addInstanced(wireGeo, matWire, [new T.Matrix4()], { cast: false, receive: false });
  }

  parent.add(group);

  let glowCur = -1;
  let disposed = false;
  let hasTaxiSignTex = false;
  const audit = auditPropClearance(PROP_PLACEMENTS);

  function upgradeVehicles(pack) {
    if (disposed || !pack) return false;
    carPaintMesh.geometry = pack.paintGeo;
    carGlassMesh.geometry = pack.glassGeo;
    carDetailMesh.geometry = pack.trimGeo;
    carLightsMesh.geometry = pack.lightsGeo;
    carWheelMesh.geometry = pack.wheelGeo;
    matPaint.roughness = 0.34;
    matPaint.metalness = 0.22;
    matPaint.needsUpdate = true;
    matGlass.color.setHex(0x162432);
    matGlass.roughness = 0.14;
    matGlass.metalness = 0.35;
    matGlass.needsUpdate = true;
    const offsets = pack.metrics?.wheelOffsets;
    if (Array.isArray(offsets) && offsets.length === 4) {
      let idx = 0;
      for (const p of cars) {
        for (const [lx, ly, lz] of offsets) {
          const flipY = lz > 0 ? Math.PI : 0;
          carWheelMesh.setMatrixAt(idx++, placementMatrix(p, localMatrix(lx, ly, lz, flipY)));
        }
      }
      carWheelMesh.instanceMatrix.needsUpdate = true;
    }
    if (taxi && taxiSignMesh && pack.taxiSignGeo) {
      taxiSignMesh.geometry = pack.taxiSignGeo;
      const [sx, sy, sz] = pack.metrics?.taxiSignOffset || [-0.27, 1.56, 0];
      taxiSignMesh.matrix.copy(placementMatrix(taxi, localMatrix(sx, sy, sz)));
      if (pack.taxiSignTex) {
        matTaxiSign.map = pack.taxiSignTex;
        matTaxiSign.color.setHex(0xffffff);
        matTaxiSign.needsUpdate = true;
        hasTaxiSignTex = true;
      }
    }
    return true;
  }

  return {
    group,
    placements: PROP_PLACEMENTS,
    audit,
    drawCallBudget: STREET_PROP_DRAW_CALL_BUDGET,
    drawCalls: STREET_PROP_DRAW_CALLS,
    upgradeVehicles,
    update(dt = 0, clock = null) {
      if (disposed) return { glow: clamp01(glowCur) };
      const step = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
      const { night, eveningW } = evaluateClockWeights(clock || {});
      const target = clamp01(night * 1.15 + eveningW * 0.5);
      // dt=0 の初回呼び出しは即時反映（プレビュー撮影の決定的な固定用）、通常は滑らかに追従
      glowCur = glowCur < 0 || step === 0 ? target : glowCur + (target - glowCur) * Math.min(1, step * 3);
      const g = clamp01(glowCur);
      matGlobe.emissiveIntensity = 0.06 + g * 2.6;
      for (const pl of lampLights) pl.intensity = g * 16;
      matLights.color.setScalar(0.85 + g * 1.1);
      matTaxiSign.color.setHex(hasTaxiSignTex ? 0xffffff : 0xffedb5).multiplyScalar(0.8 + g * 0.75);
      matVendingFront.color.setScalar(0.78 + g * 0.55);
      return { glow: g };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose?.();
      });
      for (const d of disposables) d?.dispose?.();
    },
  };
}
