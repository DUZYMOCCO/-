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

import { applyWorldV2Painterly, evaluateClockWeights } from '../world_v2/palette.mjs?v=1';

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
      colors.push(col.r, col.g, col.b);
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
  const matPot = track(painterly(new T.MeshStandardMaterial({ color: 0xa85f43, roughness: 0.9, metalness: 0.02 }), 'sp-pot'));
  const matFoliage = track(painterly(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 }), 'sp-foliage'));
  const matLampIron = track(painterly(new T.MeshStandardMaterial({ color: 0x232a2c, roughness: 0.5, metalness: 0.55 }), 'sp-lamp'));
  const matGlobe = track(new T.MeshStandardMaterial({
    color: 0xfff3da, emissive: 0xffb45c, emissiveIntensity: 0.08, roughness: 0.4, metalness: 0.0,
  }));
  const matLights = track(new T.MeshBasicMaterial({ vertexColors: true }));
  const matTaxiSign = track(new T.MeshBasicMaterial({ color: 0xffedb5 }));
  const matVendingBody = track(painterly(new T.MeshStandardMaterial({ color: 0xb3232a, roughness: 0.5, metalness: 0.2 }), 'sp-vending'));
  const matVendingFront = track(new T.MeshBasicMaterial({ vertexColors: true }));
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
  const hydrantGeo = track(mergeParts(T, [
    {
      geo: new T.LatheGeometry(lathePoints(T, [
        [0.3, 0], [0.3, 0.09], [0.19, 0.15], [0.165, 0.42], [0.2, 0.5], [0.2, 0.56],
        [0.165, 0.62], [0.13, 0.76], [0.07, 0.86], [0.001, 0.9],
      ]), 12),
      color: 0xc22e24,
    },
    { geo: new T.CylinderGeometry(0.085, 0.085, 0.44, 10), rz: Math.PI / 2, y: 0.5, color: 0xc22e24 },
    { geo: new T.CylinderGeometry(0.085, 0.085, 0.4, 10), rx: Math.PI / 2, y: 0.5, color: 0xc22e24 },
    { geo: new T.CylinderGeometry(0.11, 0.11, 0.08, 10), rz: Math.PI / 2, x: 0.24, y: 0.5, color: 0xb9c0c9 },
    { geo: new T.CylinderGeometry(0.11, 0.11, 0.08, 10), rz: Math.PI / 2, x: -0.24, y: 0.5, color: 0xb9c0c9 },
    { geo: new T.CylinderGeometry(0.11, 0.11, 0.08, 10), rx: Math.PI / 2, z: 0.22, y: 0.5, color: 0xb9c0c9 },
    { geo: new T.CylinderGeometry(0.11, 0.11, 0.08, 10), rx: Math.PI / 2, z: -0.22, y: 0.5, color: 0xb9c0c9 },
    { geo: new T.CylinderGeometry(0.06, 0.06, 0.09, 6), y: 0.92, color: 0xb9c0c9 },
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
    const bodyGeo = track(new T.BoxGeometry(1.15, 1.85, 0.72));
    const body = new T.Mesh(bodyGeo, matVendingBody);
    body.matrixAutoUpdate = false;
    body.matrix.copy(vm).multiply(localMatrix(0, 0.95, 0));
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const frontGeo = track(mergeParts(T, [
      { geo: new T.BoxGeometry(0.62, 1.05, 0.04), x: -0.18, y: 1.25, z: 0.38, color: 0x9fc4d8 },
      { geo: new T.BoxGeometry(1.05, 0.24, 0.04), y: 1.68, z: 0.38, color: 0xffe2a8 },
      { geo: new T.BoxGeometry(0.28, 0.5, 0.04), x: 0.38, y: 1.15, z: 0.38, color: 0x2a2e35 },
      { geo: new T.BoxGeometry(0.7, 0.22, 0.04), x: -0.1, y: 0.42, z: 0.38, color: 0x23262b },
    ]));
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
  const potGeo = track(new T.LatheGeometry(lathePoints(T, [
    [0.001, 0], [0.22, 0], [0.26, 0.06], [0.3, 0.3], [0.35, 0.36], [0.35, 0.44], [0.29, 0.44], [0.27, 0.38],
  ]), 12));
  addInstanced(potGeo, matPot, planters.map((p) => placementMatrix(p)));
  const bushGeo = track(new T.IcosahedronGeometry(0.36, 1));
  addInstanced(
    bushGeo, matFoliage,
    planters.map((p, i) => placementMatrix(p, localMatrix(0, 0.66, 0, i * 0.7))),
    {
      cast: false,
      receive: false,
      colors: planters.map((p, i) => [0x4c7a3f, 0x5d8a48, 0x446f38, 0x557f42, 0x4c7a3f][i % 5]),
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
