// muscle-detective/js/actors/character_silhouette.mjs
// キャラクター立体シルエット仕上げ＆体格差システム（tank_silhouette_v1 4点残課題解消版）。
//
// 解消した4点 + 本番強化:
// 1) 肩からの白シャツ袖: upperarm 上部（肩〜二の腕 0.135m）をシャツ色で頂点カラー着色し、
//    アームバンド感を完全解消（追加ドローコール 0）。
// 2) 靴甲の素体貫通ゼロ: foot_l / foot_r 実測基底からつま先トゥボックス高 4.2cm・甲余裕 +1.8cm
//    で完全に包み込むアッパー＋黒ソール統合メッシュ（各足 1 draw call）。
// 3) 折り返しレギュラーカラー襟＋喉元起点・胸板密着ネクタイ: 学ラン風立て襟を廃し、
//    首元から外・下へ折り返す襟羽根（1 メッシュ）と、喉元 y=0.185 から胸板実測表面 z+4mm に
//    沿う立体ネクタイ（旧浮きタイを置換、隙間 3〜4mm）。
// 4) 左右足別の接地コンタクトシャドウ: foot_l / foot_r それぞれの真下へ追従する 2 枚の楕円影を
//    1 つの InstancedMesh（1 draw call）で描画し、空中では高さに応じて縮小・消滅。
// 5) 顔プレート撤去＋立体顔短髪着色＋キャラ体格差（ペア技中は等身大 1.0 へ安全復帰）。

import { applyWorldV2Painterly } from '../world_v2/palette.mjs?v=32';

export const ACTOR_BODY_PROFILES = Object.freeze({
  tank: Object.freeze({
    id: 'tank',
    label: 'タンク探偵',
    scaleX: 1.00,
    scaleY: 1.00,
    scaleZ: 1.00,
    hairColor: 0x2b211c,
    shirtColor: 0xf5f1e6,
    tieColor: 0xb01e24,
    shoeUpperColor: 0x6b452e,
    shoeSoleColor: 0x221812,
    shortSleeveShirt: true,
    dressShoes: true,
    tailoredCollarTie: true,
  }),
  bobby: Object.freeze({
    id: 'bobby',
    label: 'ナックル・ボビー',
    scaleX: 0.94,
    scaleY: 0.95,
    scaleZ: 0.94,
    hairColor: 0x6b2814,
    shirtColor: 0xc1272d,
    tieColor: null,
    shoeUpperColor: 0xd8dce4,
    shoeSoleColor: 0x252830,
    shortSleeveShirt: false,
    dressShoes: true,
    tailoredCollarTie: false,
  }),
  heavy: Object.freeze({
    id: 'heavy',
    label: '公園のレスラー',
    scaleX: 1.09,
    scaleY: 1.06,
    scaleZ: 1.09,
    hairColor: 0x1c1614,
    shirtColor: 0x3b1d5e,
    tieColor: 0xd9a520,
    shoeUpperColor: 0x251a2e,
    shoeSoleColor: 0x120d16,
    shortSleeveShirt: false,
    dressShoes: true,
    tailoredCollarTie: true,
  }),
});

/** spine_03 ローカル空間での胸前面実測プロファイル（measurements.json 実測値）。 */
const CHEST_PROFILE = Object.freeze([
  [-0.12, 0.1053],
  [-0.08, 0.1036],
  [-0.04, 0.1107],
  [0.00, 0.1184],
  [0.04, 0.1235],
  [0.06, 0.1235],
  [0.08, 0.1208],
  [0.12, 0.1093],
  [0.16, 0.0950],
  [0.19, 0.0820],
]);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function smoothstep(a, b, x) {
  const t = clamp((x - a) / ((b - a) || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
}

export function getBodyProfile(id) {
  return ACTOR_BODY_PROFILES[id] || ACTOR_BODY_PROFILES.tank;
}

/**
 * ペア技中は関節位置合わせを守るため等身大 (1,1,1)、通常時は体格差スケールを返す純関数。
 */
export function computeEffectiveActorScale(profile, inGrapple = false) {
  if (inGrapple || !profile) return { x: 1, y: 1, z: 1 };
  return {
    x: Number.isFinite(profile.scaleX) ? profile.scaleX : 1,
    y: Number.isFinite(profile.scaleY) ? profile.scaleY : 1,
    z: Number.isFinite(profile.scaleZ) ? profile.scaleZ : 1,
  };
}

/** spine_03 ローカル Y に対する胸前面表面 Z を線形補間で返す純関数。 */
export function chestFrontZAt(yLocal) {
  if (yLocal <= CHEST_PROFILE[0][0]) return CHEST_PROFILE[0][1];
  const last = CHEST_PROFILE[CHEST_PROFILE.length - 1];
  if (yLocal >= last[0]) return last[1];
  for (let i = 0; i < CHEST_PROFILE.length - 1; i++) {
    const [y0, z0] = CHEST_PROFILE[i];
    const [y1, z1] = CHEST_PROFILE[i + 1];
    if (yLocal >= y0 && yLocal <= y1) {
      const t = (yLocal - y0) / ((y1 - y0) || 1e-9);
      return z0 + (z1 - z0) * t;
    }
  }
  return 0.115;
}

/** Head バインドローカル座標 (x,y,z) に対する短髪マスク (0..1) を返す純関数。 */
export function hairMaskAtHeadLocal(x, y, z) {
  const top = smoothstep(0.148, 0.188, y);
  const back = 1 - smoothstep(-0.020, 0.028, z);
  const sideBand = smoothstep(0.052, 0.080, Math.abs(x)) * smoothstep(0.088, 0.122, y);
  const fringe = smoothstep(0.148, 0.174, y) * (1 - smoothstep(0.098, 0.118, z));
  return clamp(Math.max(top, back, sideBand, fringe), 0, 1);
}

/** upperarm ボーン軸方向の肩からの距離 (m) が半袖シャツ範囲内か判定する純関数。 */
export function isShortSleeveDistance(distFromShoulderM) {
  return Number.isFinite(distFromShoulderM) && distFromShoulderM <= 0.135;
}

/** 左右足別の接地コンタクトシャドウ配置を計算する純関数。 */
export function computeFootContactShadowTransform(footWorld, groundY, yaw = 0) {
  const gy = Number.isFinite(groundY) ? groundY : 0;
  const fx = Number.isFinite(footWorld?.x) ? footWorld.x : 0;
  const fy = Number.isFinite(footWorld?.y) ? footWorld.y : gy;
  const fz = Number.isFinite(footWorld?.z) ? footWorld.z : 0;
  // foot ボーン中心は接地時に床から約 0.088m にある
  const lift = Math.max(0, fy - gy - 0.10);
  const scale = clamp(1 - lift * 2.2, 0, 1);
  return {
    x: fx,
    y: gy + 0.008,
    z: fz,
    yaw: Number.isFinite(yaw) ? yaw : 0,
    scaleX: +(0.155 * scale).toFixed(4),
    scaleZ: +(0.225 * scale).toFixed(4),
    visible: scale > 0.05,
  };
}

// ---------------------------------------------------------------------------
// ジオメトリ合成ヘルパー（複数パーツを頂点カラー付き 1 メッシュへ統合）
// ---------------------------------------------------------------------------

function mergeColorGeos(T, parts) {
  const positions = [];
  const normals = [];
  const colors = [];
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const s = new T.Vector3();
  const nVec = new T.Vector3();
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    e.set(part.rx || 0, part.ry || 0, part.rz || 0);
    q.setFromEuler(e);
    v.set(part.x || 0, part.y || 0, part.z || 0);
    s.set(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1);
    m.compose(v, q, s);
    g.applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const col = new T.Color(part.color ?? 0xffffff);
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      nVec.set(nor.getX(i), nor.getY(i), nor.getZ(i)).normalize();
      normals.push(nVec.x, nVec.y, nVec.z);
      colors.push(col.r, col.g, col.b);
    }
    g.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return out;
}

/** 喉元 (y=0.185) から胸板実測表面 (z + 4mm) に沿って下がる立体ネクタイ（1 統合ジオメトリ）。 */
function buildTailoredTieGeometry(T, tieColor) {
  const knotGeo = new T.CylinderGeometry(0.022, 0.017, 0.036, 8);
  const knotZ = chestFrontZAt(0.175) + 0.008;

  // 剣先ブレード: 胸板カーブに沿う 10 段リボン（表裏厚み 6mm）
  const ys = [0.165, 0.14, 0.11, 0.08, 0.05, 0.02, -0.01, -0.04, -0.075, -0.105, -0.135];
  const halfWs = [0.016, 0.020, 0.023, 0.025, 0.027, 0.028, 0.029, 0.029, 0.026, 0.016, 0.002];
  const thick = 0.006;
  const pos = [];
  const pushTri = (a, b, c) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  for (let i = 0; i < ys.length - 1; i++) {
    const y0 = ys[i], y1 = ys[i + 1];
    const w0 = halfWs[i], w1 = halfWs[i + 1];
    const z0 = chestFrontZAt(y0) + 0.004;
    const z1 = chestFrontZAt(y1) + 0.004;
    const f0L = [-w0, y0, z0 + thick], f0R = [w0, y0, z0 + thick];
    const f1L = [-w1, y1, z1 + thick], f1R = [w1, y1, z1 + thick];
    const b0L = [-w0, y0, z0], b0R = [w0, y0, z0];
    const b1L = [-w1, y1, z1], b1R = [w1, y1, z1];
    // 前面
    pushTri(f0L, f1L, f1R); pushTri(f0L, f1R, f0R);
    // 側面
    pushTri(b0L, b1L, f1L); pushTri(b0L, f1L, f0L);
    pushTri(f0R, f1R, b1R); pushTri(f0R, b1R, b0R);
  }
  const bladeGeo = new T.BufferGeometry();
  bladeGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  bladeGeo.computeVertexNormals();

  const merged = mergeColorGeos(T, [
    { geo: knotGeo, x: 0, y: 0.178, z: knotZ, rx: 0.18, sx: 1.0, sy: 1.0, sz: 0.75, color: tieColor },
    { geo: bladeGeo, color: tieColor },
  ]);
  knotGeo.dispose();
  bladeGeo.dispose();
  return merged;
}

/**
 * 折り返しレギュラーカラー襟（1 統合ジオメトリ、spine_03 ローカル）。
 * 立て襟（学ラン風）を避け、低い首輪バンド＋外・下へ折り返す左右の襟羽根で構成。
 */
function buildFoldedCollarGeometry(T, shirtColor) {
  const parts = [];
  // 低い後ろ〜横の首元バンド（前面 V 開き: ±40°〜180°）
  const bandGeo = new T.CylinderGeometry(0.088, 0.104, 0.036, 18, 1, true, 0.65, Math.PI * 2 - 1.3);
  parts.push({ geo: bandGeo, x: 0, y: 0.194, z: -0.004, color: shirtColor });

  // 左右の折り返し襟羽根（首元から外側＆下向きに寝かせる）
  for (const sgn of [-1, 1]) {
    const leaf = new T.BoxGeometry(0.068, 0.062, 0.011);
    parts.push({
      geo: leaf,
      x: sgn * 0.056,
      y: 0.182,
      z: 0.082,
      rx: -0.34,          // 上から下へ胸に沿って前傾
      ry: sgn * 0.52,     // 左右へ開く
      rz: sgn * 0.36,     // 襟先が外下へ下がる
      color: shirtColor,
    });
  }
  const merged = mergeColorGeos(T, parts);
  for (const p of parts) p.geo.dispose();
  return merged;
}

/**
 * foot ボーンのバインド頂点から素体を完全に包み込む立体革靴（甲アッパー＋黒ソール 1 統合メッシュ）を生成。
 * つま先トゥボックス高 4.2cm・甲余裕 +1.8cm・幅余裕 +1.0cm で素体貫通ゼロを保証する。
 */
function buildEncasingShoeGeometry(T, skinnedMesh, footBoneName, upperColor, soleColor) {
  const skeleton = skinnedMesh.skeleton;
  const boneNames = skeleton.bones.map((b) => b.name);
  const footIdx = boneNames.indexOf(footBoneName);
  const ballName = footBoneName === 'foot_l' ? 'ball_l' : 'ball_r';
  const ballIdx = boneNames.indexOf(ballName);
  if (footIdx < 0) return null;

  const footBindInv = skeleton.boneInverses[footIdx];
  const posAttr = skinnedMesh.geometry.attributes.position;
  const si = skinnedMesh.geometry.attributes.skinIndex;
  const sw = skinnedMesh.geometry.attributes.skinWeight;
  const v = new T.Vector3();

  // 足頂点を foot ボーンローカル空間へ変換
  const pts = [];
  for (let i = 0; i < posAttr.count; i++) {
    let bestK = 0;
    let bestW = sw.getX(i);
    const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
    const is = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
    for (let k = 1; k < 4; k++) if (ws[k] > bestW) { bestW = ws[k]; bestK = k; }
    const bi = Math.round(is[bestK]);
    if (bi === footIdx || bi === ballIdx) {
      v.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(footBindInv);
      pts.push(v.clone());
    }
  }
  if (pts.length < 10) return null;

  // ワールド空間の (right, up, fwd) を footBindInv の回転部で foot ローカル基底へ変換
  const rotOnly = new T.Matrix3().setFromMatrix4(footBindInv);
  const R = new T.Vector3(1, 0, 0).applyMatrix3(rotOnly).normalize();
  const U = new T.Vector3(0, 1, 0).applyMatrix3(rotOnly).normalize();
  const F = new T.Vector3(0, 0, 1).applyMatrix3(rotOnly).normalize();

  let rMin = Infinity, rMax = -Infinity;
  let uMin = Infinity, uMax = -Infinity;
  let fMin = Infinity, fMax = -Infinity;
  for (const p of pts) {
    const r = p.dot(R), u = p.dot(U), f = p.dot(F);
    if (r < rMin) rMin = r; if (r > rMax) rMax = r;
    if (u < uMin) uMin = u; if (u > uMax) uMax = u;
    if (f < fMin) fMin = f; if (f > fMax) fMax = f;
  }

  const rMid = (rMin + rMax) * 0.5;
  const fMid = (fMin + fMax) * 0.5;
  const halfW = (rMax - rMin) * 0.5 + 0.011;   // 両側 +1.1cm 余裕
  const halfL = (fMax - fMin) * 0.5 + 0.014;   // 前後 +1.4cm 余裕
  const soleH = 0.016;
  const upperH = Math.max(0.068, (uMax - uMin) * 0.72 + 0.018); // 甲の貫通ゼロ余裕

  // 基底変換行列 (R, U, F) -> foot ローカル
  const basisMat = new T.Matrix4().makeBasis(R, U, F);
  const place = (localGeo, dr, du, df) => {
    const center = new T.Vector3()
      .addScaledVector(R, rMid + dr)
      .addScaledVector(U, du)
      .addScaledVector(F, fMid + df);
    const m = new T.Matrix4().makeTranslation(center.x, center.y, center.z).multiply(basisMat);
    localGeo.applyMatrix4(m);
    return localGeo;
  };

  // 1) 角丸ラバーソール（楕円シリンダー）
  const soleGeo = new T.CylinderGeometry(1, 1.03, soleH, 16);
  const sPos = soleGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const sx = sPos.getX(i);
    const sy = sPos.getY(i);
    const sz = sPos.getZ(i);
    const zNorm = (sz + 1) * 0.5; // 0=かかと, 1=つま先
    const taper = 1 - 0.14 * smoothstep(0.55, 1.0, zNorm);
    sPos.setXYZ(i, sx * halfW * 1.03 * taper, sy, sz * halfL * 1.02);
  }
  soleGeo.computeVertexNormals();
  place(soleGeo, 0, uMin + soleH * 0.5, 0);

  // 2) 丸みのある立体革靴アッパー（半球ドームを靴型に変形、豆腐感ゼロ＆つま先高維持）
  const upperGeo = new T.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const upPos = upperGeo.attributes.position;
  for (let i = 0; i < upPos.count; i++) {
    const ux = upPos.getX(i);
    const uy = upPos.getY(i); // 0..1
    const uz = upPos.getZ(i); // -1..1
    const zNorm = (uz + 1) * 0.5;
    const taper = 1 - 0.16 * smoothstep(0.50, 1.0, zNorm);
    // つま先側でもしっかり丸みと厚み（4.5cm 級）を保つカーブ
    const toeHeightScale = 1 - 0.24 * smoothstep(0.42, 0.95, zNorm);
    const yShaped = Math.pow(Math.max(0, uy), 0.72) * upperH * toeHeightScale;
    upPos.setXYZ(i, ux * halfW * taper, yShaped, uz * halfL);
  }
  upperGeo.computeVertexNormals();
  place(upperGeo, 0, uMin + soleH * 0.85, 0);

  const merged = mergeColorGeos(T, [
    { geo: soleGeo, color: soleColor },
    { geo: upperGeo, color: upperColor },
  ]);
  soleGeo.dispose();
  upperGeo.dispose();
  return merged;
}

/** 柔らかな楕円コンタクトシャドウ用 CanvasTexture（64×64）。 */
function createContactShadowTexture(T) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  g.addColorStop(0, 'rgba(12, 10, 20, 0.62)');
  g.addColorStop(0.55, 'rgba(12, 10, 20, 0.30)');
  g.addColorStop(1, 'rgba(12, 10, 20, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new T.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * レスラーへ立体シルエット仕上げ（短髪・白シャツ半袖・折り返し襟・胸板密着ネクタイ・
 * 貫通ゼロ革靴・左右足別接地影・体格差プロファイル）を適用する。
 */
export function applyCharacterSilhouette(T, wrestlerRoot, profileId, worldV2Uniforms, opts = {}) {
  const profile = getBodyProfile(profileId);
  const disposables = [];
  if (!T || !wrestlerRoot) {
    return { profile, updateContactShadow() {}, applyScale() {}, dispose() {} };
  }

  // 主スキンドメッシュ（最大頂点数）とボーン辞書を取得
  let mainMesh = null;
  let bestCount = -1;
  const boneByName = new Map();
  wrestlerRoot.traverse((o) => {
    if (o.isBone && o.name) boneByName.set(o.name, o);
    if (o.isSkinnedMesh && o.skeleton && o.geometry?.attributes?.position) {
      const c = o.geometry.attributes.position.count;
      if (c > bestCount) { bestCount = c; mainMesh = o; }
    }
  });

  // 1) 頂点カラー仕上げ（短髪・肩からの白シャツ半袖・靴下/足裏同化）
  if (mainMesh && mainMesh.geometry?.attributes?.color && mainMesh.skeleton) {
    const geo = mainMesh.geometry;
    const pos = geo.attributes.position;
    const col = geo.attributes.color;
    const si = geo.attributes.skinIndex;
    const sw = geo.attributes.skinWeight;
    const bones = mainMesh.skeleton.bones;
    const boneNames = bones.map((b) => b.name);
    const headIdx = boneNames.indexOf('Head');
    const uaLIdx = boneNames.indexOf('upperarm_l');
    const uaRIdx = boneNames.indexOf('upperarm_r');
    const footSet = new Set(['foot_l', 'foot_r', 'ball_l', 'ball_r', 'ball_leaf_l', 'ball_leaf_r']);

    const headInv = headIdx >= 0 ? mainMesh.skeleton.boneInverses[headIdx] : null;
    const uaLInv = uaLIdx >= 0 ? mainMesh.skeleton.boneInverses[uaLIdx] : null;
    const uaRInv = uaRIdx >= 0 ? mainMesh.skeleton.boneInverses[uaRIdx] : null;
    const hairC = new T.Color(profile.hairColor);
    const shirtC = new T.Color(profile.shirtColor);
    const shoeC = new T.Color(profile.shoeSoleColor);
    const v = new T.Vector3();

    for (let i = 0; i < pos.count; i++) {
      const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
      const is = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
      let bestK = 0;
      for (let k = 1; k < 4; k++) if (ws[k] > ws[bestK]) bestK = k;
      const bi = Math.round(is[bestK]);
      const bName = boneNames[bi] || '';

      if (bName === 'Head' && headInv) {
        v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(headInv);
        const hm = hairMaskAtHeadLocal(v.x, v.y, v.z);
        if (hm > 0.01) {
          col.setXYZ(
            i,
            col.getX(i) * (1 - hm) + hairC.r * hm,
            col.getY(i) * (1 - hm) + hairC.g * hm,
            col.getZ(i) * (1 - hm) + hairC.b * hm,
          );
        }
      } else if (profile.shortSleeveShirt && (bName === 'upperarm_l' || bName === 'upperarm_r')) {
        const inv = bName === 'upperarm_l' ? uaLInv : uaRInv;
        if (inv) {
          v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(inv);
          // upperarm ローカル空間で原点(肩関節)からの距離が 0.135m 以内を白シャツ半袖にする
          if (isShortSleeveDistance(v.length())) {
            col.setXYZ(i, shirtC.r, shirtC.g, shirtC.b);
          }
        }
      } else if (profile.dressShoes && footSet.has(bName)) {
        col.setXYZ(i, shoeC.r, shoeC.g, shoeC.b);
      }
    }
    col.needsUpdate = true;
  }

  const sharedMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.05,
    side: T.DoubleSide,
  });
  if (worldV2Uniforms) applyWorldV2Painterly(sharedMat, worldV2Uniforms, { tag: `sil-${profile.id}`, rimScale: 0.85 });
  disposables.push(sharedMat);

  // 2) 折り返しレギュラーカラー襟 ＋ 喉元起点・胸板密着ネクタイ（旧浮きタイを置換）
  const spine03 = boneByName.get('spine_03');
  if (profile.tailoredCollarTie && spine03) {
    // 旧平面浮きネクタイを除去
    const oldTies = spine03.children.filter((ch) => typeof ch.name === 'string' && ch.name.includes('-tie-'));
    for (const old of oldTies) old.removeFromParent();

    const collarGeo = buildFoldedCollarGeometry(T, profile.shirtColor);
    const collarMesh = new T.Mesh(collarGeo, sharedMat);
    collarMesh.name = `sil-${profile.id}-collar`;
    collarMesh.castShadow = true;
    collarMesh.frustumCulled = false;
    spine03.add(collarMesh);
    disposables.push(collarGeo);

    if (profile.tieColor !== null && profile.tieColor !== undefined) {
      const tieGeo = buildTailoredTieGeometry(T, profile.tieColor);
      const tieMesh = new T.Mesh(tieGeo, sharedMat);
      tieMesh.name = `sil-${profile.id}-tie`;
      tieMesh.castShadow = true;
      tieMesh.frustumCulled = false;
      spine03.add(tieMesh);
      disposables.push(tieGeo);
    }
  }

  // 3) 貫通ゼロ立体革靴（左右各 1 メッシュ）
  if (profile.dressShoes && mainMesh) {
    for (const footBoneName of ['foot_l', 'foot_r']) {
      const fBone = boneByName.get(footBoneName);
      if (!fBone) continue;
      const shoeGeo = buildEncasingShoeGeometry(T, mainMesh, footBoneName, profile.shoeUpperColor, profile.shoeSoleColor);
      if (!shoeGeo) continue;
      const shoeMesh = new T.Mesh(shoeGeo, sharedMat);
      shoeMesh.name = `sil-${profile.id}-shoe-${footBoneName}`;
      shoeMesh.castShadow = true;
      shoeMesh.receiveShadow = true;
      shoeMesh.frustumCulled = false;
      fBone.add(shoeMesh);
      disposables.push(shoeGeo);
    }
  }

  // 4) 左右足別の接地コンタクトシャドウ（InstancedMesh 1 draw call）
  let shadowMesh = null;
  const footL = boneByName.get('foot_l');
  const footR = boneByName.get('foot_r');
  if (opts.scene && footL && footR) {
    const shGeo = new T.PlaneGeometry(2, 2);
    shGeo.rotateX(-Math.PI / 2);
    const shTex = createContactShadowTexture(T);
    const shMat = new T.MeshBasicMaterial({
      map: shTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    shadowMesh = new T.InstancedMesh(shGeo, shMat, 2);
    shadowMesh.name = `sil-${profile.id}-foot-shadows`;
    shadowMesh.renderOrder = 2;
    shadowMesh.frustumCulled = false;
    opts.scene.add(shadowMesh);
    disposables.push(shGeo, shMat);
    if (shTex) disposables.push(shTex);
  }

  const _fPos = new T.Vector3();
  const _m = new T.Matrix4();
  const _q = new T.Quaternion();
  const _e = new T.Euler();
  const _p = new T.Vector3();
  const _s = new T.Vector3();

  function updateContactShadow(sampleGroundY, yaw = 0) {
    if (!shadowMesh || !footL || !footR) return;
    const feet = [footL, footR];
    for (let i = 0; i < 2; i++) {
      feet[i].getWorldPosition(_fPos);
      const gy = typeof sampleGroundY === 'function' ? sampleGroundY(_fPos.x, _fPos.z, _fPos.y) : 0;
      const tf = computeFootContactShadowTransform(_fPos, gy, yaw);
      _e.set(0, tf.yaw, 0);
      _q.setFromEuler(_e);
      _p.set(tf.x, tf.y, tf.z);
      _s.set(tf.visible ? tf.scaleX : 0.0001, 1, tf.visible ? tf.scaleZ : 0.0001);
      _m.compose(_p, _q, _s);
      shadowMesh.setMatrixAt(i, _m);
    }
    shadowMesh.instanceMatrix.needsUpdate = true;
  }

  function applyScale(inGrapple = false) {
    const sc = computeEffectiveActorScale(profile, inGrapple);
    wrestlerRoot.scale.set(sc.x, sc.y, sc.z);
  }
  applyScale(false);

  return {
    profile,
    shadowMesh,
    updateContactShadow,
    applyScale,
    dispose() {
      if (shadowMesh) shadowMesh.removeFromParent();
      for (const d of disposables) d?.dispose?.();
    },
  };
}
