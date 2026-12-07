// muscle-detective/js/actors/face_atlas.mjs
// 夜間依頼7: キャラクター顔・表情パターンモジュール（10キャラ × 3表情 = 30パターン）。
//
// 使い方:
//   import { getFaceSpec, drawFaceCanvas, getFaceTexture, createFacePlate,
//            attachFacePlate } from './face_atlas.mjs';
//   const tex = getFaceTexture(THREE, 'tank', 'fierce');          // 256×256 キャッシュ済み CanvasTexture
//   const plate = createFacePlate(THREE, 'lion_mask', 'normal'); // Head ボーン前面の曲面プレート
//   attachFacePlate(THREE, headBone, 'watson', 'normal');        // Head ボーンへ装着（子オブジェクト化）
//
// iPhone Safari WebGL 60fps 厳守:
// - 顔テクスチャは 256×256 CanvasTexture を (キャラクター, 表情) 単位でキャッシュ再利用する。
//   同一組み合わせの再生成は起きず、上限は 30 枚（10×3）で固定される。
// - 顔プレートは 1 キャラ 1 ドローコール（SphereGeometry 部分面 1 枚＋マテリアル 1 枚）。
//   実行時シェーダーは使わず、通常の MeshStandardMaterial の map差し替えのみ。
// - 純データ (FACE_PRESETS) と純関数 (getFaceSpec) は DOM/THREE 非依存で Node テスト可能。
//
// 既存ファイル・GLB・リグのアニメーションには一切触らない（本モジュールは新規のみ）。

export const FACE_TEXTURE_SIZE = 256;
export const FACE_EXPRESSIONS = Object.freeze(['normal', 'fierce', 'pain']);
export const FACE_PRESET_IDS = Object.freeze([
  'tank',
  'watson',
  'lion_mask',
  'bobby',
  'thug_b',
  'mafia',
  'cobra_agent',
  'cobra_quincy',
  'cat_mask',
  'citizen',
]);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

// ---------------------------------------------------------------------------
// 純データ: 10 キャラクターの顔プリセット（座標基準は 256×256 キャンバス）
// ---------------------------------------------------------------------------

export const FACE_PRESETS = deepFreeze({
  tank: {
    id: 'tank',
    labelJa: 'タンク',
    noteJa: '渋い正義の探偵顔・太眉・精悍な顎',
    skin: '#e0a878', skinShadow: '#b97f52', skinHighlight: '#f2c69b', lip: '#9c5a44',
    faceWidth: 158, jawWidthRatio: 0.92, chinSharpness: 0.55,
    hairStyle: 'crop', hairColor: '#2b211c', hairHighlight: '#57443a',
    browThickness: 11, browColor: '#241a16', browAngleBase: 6,
    eyeShape: 'almond', eyeColor: '#2a1c14', eyeSize: 13, eyeSpacing: 68, eyeYOffset: 0,
    noseSize: 1.05,
    mouthKind: 'heroic', mouthWidth: 52,
    beardStyle: 'stubbleLight', beardColor: '#3a2a20',
    glassesStyle: 'none', maskStyle: 'none',
    scar: 'chin', noseBandage: false, mole: false,
    wrinkles: 0.25, blush: 0, sweatProne: true, veinProne: true, asymBrowPx: 0,
  },
  watson: {
    id: 'watson',
    labelJa: 'ワトソン刑事',
    noteJa: '白ヒゲ・優しい目元の老練メンター',
    skin: '#eec39c', skinShadow: '#c79a72', skinHighlight: '#f8dcc0', lip: '#a5715e',
    faceWidth: 150, jawWidthRatio: 0.8, chinSharpness: 0.2,
    hairStyle: 'baldSides', hairColor: '#f2ede2', hairHighlight: '#ffffff',
    browThickness: 8, browColor: '#ddd6c6', browAngleBase: -2,
    eyeShape: 'droopy', eyeColor: '#4a3828', eyeSize: 12, eyeSpacing: 66, eyeYOffset: 2,
    noseSize: 1.0,
    mouthKind: 'mentor', mouthWidth: 44,
    beardStyle: 'fullWhite', beardColor: '#f4efe4',
    glassesStyle: 'none', maskStyle: 'none',
    scar: 'none', noseBandage: false, mole: false,
    wrinkles: 0.8, blush: 0.15, sweatProne: true, veinProne: false, asymBrowPx: 0,
  },
  lion_mask: {
    id: 'lion_mask',
    labelJa: 'ライオンマスク市長',
    noteJa: '黄金＆赤のライオンプロレスマスク・たてがみ模様',
    skin: '#e8a91c', skinShadow: '#b97c10', skinHighlight: '#f6d878', lip: '#8a1f14',
    faceWidth: 150, jawWidthRatio: 0.9, chinSharpness: 0.35,
    hairStyle: 'none', hairColor: '#c1271b', hairHighlight: '#e0563a',
    browThickness: 9, browColor: '#8a1f14', browAngleBase: 8,
    eyeShape: 'almond', eyeColor: '#7a1d10', eyeSize: 14, eyeSpacing: 68, eyeYOffset: 0,
    noseSize: 1.1,
    mouthKind: 'lion', mouthWidth: 58,
    beardStyle: 'none', beardColor: '#c1271b',
    glassesStyle: 'none', maskStyle: 'lion',
    maskBase: '#e8a91c', maskAccent: '#c1271b', maskAccent2: '#f6d878', maskLip: '#f6d878',
    scar: 'none', noseBandage: false, mole: false,
    wrinkles: 0, blush: 0, sweatProne: false, veinProne: false, asymBrowPx: 0,
  },
  bobby: {
    id: 'bobby',
    labelJa: 'ナックル・ボビー',
    noteJa: '鋭い目つき・鼻絆創膏・ニヤリ口',
    skin: '#efb98d', skinShadow: '#c78d5f', skinHighlight: '#ffd9ae', lip: '#8f4f3c',
    faceWidth: 148, jawWidthRatio: 0.84, chinSharpness: 0.4,
    hairStyle: 'spiky', hairColor: '#3a2a20', hairHighlight: '#6e5340',
    browThickness: 9, browColor: '#2a1c12', browAngleBase: 12,
    eyeShape: 'sharp', eyeColor: '#20140e', eyeSize: 12, eyeSpacing: 66, eyeYOffset: -1,
    noseSize: 0.95,
    mouthKind: 'smirk', mouthWidth: 50,
    beardStyle: 'stubbleLight', beardColor: '#4a3626',
    glassesStyle: 'none', maskStyle: 'none',
    scar: 'brow', noseBandage: true, mole: false,
    wrinkles: 0.1, blush: 0, sweatProne: true, veinProne: true, asymBrowPx: 0,
  },
  thug_b: {
    id: 'thug_b',
    labelJa: 'チンピラB',
    noteJa: 'サングラス・無精ヒゲ',
    skin: '#d99a68', skinShadow: '#b07548', skinHighlight: '#efbd8e', lip: '#8a5138',
    faceWidth: 152, jawWidthRatio: 0.9, chinSharpness: 0.45,
    hairStyle: 'messy', hairColor: '#17120f', hairHighlight: '#3d332a',
    browThickness: 10, browColor: '#17120f', browAngleBase: 10,
    eyeShape: 'narrow', eyeColor: '#20140e', eyeSize: 11, eyeSpacing: 68, eyeYOffset: 0,
    noseSize: 1.0,
    mouthKind: 'tough', mouthWidth: 54,
    beardStyle: 'stubbleDark', beardColor: '#241a14',
    glassesStyle: 'sunglasses', glassesColor: '#101216', maskStyle: 'none',
    scar: 'none', noseBandage: false, mole: false,
    wrinkles: 0.3, blush: 0, sweatProne: true, veinProne: true, asymBrowPx: 0,
  },
  mafia: {
    id: 'mafia',
    labelJa: 'マフィア幹部',
    noteJa: '黒グラサン・傷跡',
    skin: '#e5b088', skinShadow: '#bd865c', skinHighlight: '#f4c9a0', lip: '#7e4636',
    faceWidth: 154, jawWidthRatio: 0.95, chinSharpness: 0.6,
    hairStyle: 'slickback', hairColor: '#100d0c', hairHighlight: '#4a423c',
    browThickness: 9, browColor: '#100d0c', browAngleBase: 8,
    eyeShape: 'narrow', eyeColor: '#1c1410', eyeSize: 12, eyeSpacing: 70, eyeYOffset: 0,
    noseSize: 1.05,
    mouthKind: 'boss', mouthWidth: 48,
    beardStyle: 'none', beardColor: '#241a14',
    glassesStyle: 'sunglasses', glassesColor: '#0a0a0c', maskStyle: 'none',
    scar: 'cheek', noseBandage: false, mole: false,
    wrinkles: 0.45, blush: 0, sweatProne: true, veinProne: false, asymBrowPx: 0,
  },
  cobra_agent: {
    id: 'cobra_agent',
    labelJa: 'コブラ会構成員',
    noteJa: '紫ゴーグル/マスク風・冷徹',
    skin: '#e2b48f', skinShadow: '#bb8a64', skinHighlight: '#f6cfa8', lip: '#d9c8ff',
    faceWidth: 146, jawWidthRatio: 0.85, chinSharpness: 0.5,
    hairStyle: 'hood', hairColor: '#4b2a6b', hairHighlight: '#7a55b0',
    browThickness: 7, browColor: '#2c1450', browAngleBase: 4,
    eyeShape: 'narrow', eyeColor: '#24103f', eyeSize: 12, eyeSpacing: 68, eyeYOffset: -4,
    noseSize: 0.95,
    mouthKind: 'cold', mouthWidth: 44,
    beardStyle: 'none', beardColor: '#4b2a6b',
    glassesStyle: 'goggles', glassesColor: '#2c1450', maskStyle: 'half',
    maskBase: '#5b339e', maskAccent: '#8f6fe0', maskAccent2: '#2c1450', maskLip: '#d9c8ff',
    scar: 'none', noseBandage: false, mole: false,
    wrinkles: 0.15, blush: 0, sweatProne: true, veinProne: false, asymBrowPx: 0,
  },
  cobra_quincy: {
    id: 'cobra_quincy',
    labelJa: 'コブラ・クインシー',
    noteJa: 'オールバック・不敵な社長悪役顔',
    skin: '#eec09a', skinShadow: '#c69368', skinHighlight: '#fadbb6', lip: '#96543e',
    faceWidth: 150, jawWidthRatio: 0.88, chinSharpness: 0.65,
    hairStyle: 'slickback', hairColor: '#14100e', hairHighlight: '#5a4c40',
    browThickness: 8, browColor: '#14100e', browAngleBase: 5,
    eyeShape: 'sharp', eyeColor: '#1c1410', eyeSize: 12, eyeSpacing: 67, eyeYOffset: -1,
    noseSize: 1.0,
    mouthKind: 'smug', mouthWidth: 48,
    beardStyle: 'none', beardColor: '#241a14',
    glassesStyle: 'none', maskStyle: 'none',
    scar: 'none', noseBandage: false, mole: true,
    wrinkles: 0.35, blush: 0, sweatProne: true, veinProne: false, asymBrowPx: 5,
  },
  cat_mask: {
    id: 'cat_mask',
    labelJa: '猫マスク',
    noteJa: 'サイドクエスト用の覆面レスラー',
    skin: '#3fb8a6', skinShadow: '#2b8a7c', skinHighlight: '#7fd8c6', lip: '#f28bb4',
    faceWidth: 148, jawWidthRatio: 0.84, chinSharpness: 0.3,
    hairStyle: 'none', hairColor: '#2b8a7c', hairHighlight: '#7fd8c6',
    browThickness: 6, browColor: '#1f6f63', browAngleBase: 2,
    eyeShape: 'almond', eyeColor: '#173f3a', eyeSize: 13, eyeSpacing: 66, eyeYOffset: 0,
    noseSize: 0.9,
    mouthKind: 'cat', mouthWidth: 38,
    beardStyle: 'none', beardColor: '#2b8a7c',
    glassesStyle: 'none', maskStyle: 'cat',
    maskBase: '#3fb8a6', maskAccent: '#f28bb4', maskAccent2: '#eafaf5', maskLip: '#f28bb4',
    scar: 'none', noseBandage: false, mole: false,
    wrinkles: 0, blush: 0.5, sweatProne: false, veinProne: false, asymBrowPx: 0,
  },
  citizen: {
    id: 'citizen',
    labelJa: '一般市民',
    noteJa: '親しみやすい表情',
    skin: '#f0bd93', skinShadow: '#cb986c', skinHighlight: '#ffd8ae', lip: '#a55f4b',
    faceWidth: 150, jawWidthRatio: 0.82, chinSharpness: 0.25,
    hairStyle: 'soft', hairColor: '#6b4a30', hairHighlight: '#94795a',
    browThickness: 7, browColor: '#4a3220', browAngleBase: -2,
    eyeShape: 'round', eyeColor: '#33241a', eyeSize: 14, eyeSpacing: 66, eyeYOffset: 1,
    noseSize: 0.95,
    mouthKind: 'friendly', mouthWidth: 50,
    beardStyle: 'none', beardColor: '#6b4a30',
    glassesStyle: 'none', maskStyle: 'none',
    scar: 'none', noseBandage: false, mole: false,
    wrinkles: 0.2, blush: 0.45, sweatProne: true, veinProne: false, asymBrowPx: 0,
  },
});

// 表情ごとの素の変化量（眉の内側上下・目開き・汗など）
const EXPRESSION_DELTAS = deepFreeze({
  normal: { browSlantAdd: 0, eyeOpenFactor: 1, sweat: 0, vein: 0 },
  fierce: { browSlantAdd: 14, eyeOpenFactor: 0.72, sweat: 0, vein: 1 },
  pain: { browSlantAdd: -13, eyeOpenFactor: 0, sweat: 1, vein: 0 },
});

// 口の種類の解決表: mouthKind × expression -> mouthType
const MOUTH_TABLE = deepFreeze({
  heroic: { normal: 'flat', fierce: 'grinTeeth', pain: 'grimaceWavy' },
  mentor: { normal: 'smile', fierce: 'flat', pain: 'openPain' },
  lion: { normal: 'grinTeeth', fierce: 'openShout', pain: 'grimaceWavy' },
  smirk: { normal: 'smirk', fierce: 'grinTeeth', pain: 'grimaceWavy' },
  tough: { normal: 'flat', fierce: 'grimace', pain: 'grimaceWavy' },
  boss: { normal: 'flat', fierce: 'grimace', pain: 'grimaceWavy' },
  cold: { normal: 'flat', fierce: 'grimace', pain: 'grimaceWavy' },
  smug: { normal: 'smirk', fierce: 'grinTeeth', pain: 'grimaceWavy' },
  cat: { normal: 'smile', fierce: 'grinTeeth', pain: 'openPain' },
  friendly: { normal: 'smile', fierce: 'openShout', pain: 'openPain' },
});

function isValidExpression(expression) {
  return expression === 'normal' || expression === 'fierce' || expression === 'pain';
}

/**
 * (presetId, expression) から描画用スペックを解決する純関数。
 * - 未知の presetId は 'citizen' へ、未知の表情は 'normal' へフォールバックする（例外を投げない）。
 * - 戻り値は毎回新しいオブジェクト（プリセット本体は凍結済みで汚染されない）。
 */
export function getFaceSpec(presetId, expression) {
  const fallbackPreset = !Object.prototype.hasOwnProperty.call(FACE_PRESETS, presetId);
  const preset = fallbackPreset ? FACE_PRESETS.citizen : FACE_PRESETS[presetId];
  const fallbackExpression = !isValidExpression(expression);
  const expr = fallbackExpression ? 'normal' : expression;
  const delta = EXPRESSION_DELTAS[expr];

  let eyeMode;
  if (preset.glassesStyle === 'sunglasses') eyeMode = 'glasses';
  else if (preset.glassesStyle === 'goggles') eyeMode = 'goggles';
  else if (preset.maskStyle === 'lion' || preset.maskStyle === 'cat') eyeMode = 'maskHoles';
  else eyeMode = expr === 'pain' ? 'closed' : 'open';

  const mouthType = (MOUTH_TABLE[preset.mouthKind] || MOUTH_TABLE.friendly)[expr];
  const sweat = expr === 'pain' && preset.sweatProne && preset.maskStyle !== 'lion' && preset.maskStyle !== 'cat';
  const vein = expr === 'fierce' && delta.vein === 1 && preset.veinProne;
  // クインシーの片眉上げは通常時のみ強く出し、激怒・痛みでは左右対称側へ寄せる
  const asym = expr === 'normal' ? preset.asymBrowPx : Math.round(preset.asymBrowPx * 0.3);

  return {
    ...preset,
    presetId: preset.id,
    requestedPresetId: typeof presetId === 'string' ? presetId : null,
    expression: expr,
    requestedExpression: typeof expression === 'string' ? expression : null,
    fallbackPreset,
    fallbackExpression,
    browSlantDeg: preset.browAngleBase + delta.browSlantAdd,
    eyeMode,
    eyeOpenFactor: eyeMode === 'open' ? delta.eyeOpenFactor : 1,
    eyeClosed: eyeMode === 'closed',
    mouthType,
    mouthWidthPx: preset.mouthWidth,
    sweat,
    vein,
    asymBrowPx: asym,
  };
}

// ---------------------------------------------------------------------------
// 描画ヘルパー（256×256 基準座標。drawFaceCanvas が size へスケールする）
// ---------------------------------------------------------------------------

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function ellipsePath(ctx, cx, cy, rx, ry, rot = 0) {
  ctx.beginPath();
  if (typeof ctx.ellipse === 'function') ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
  else ctx.arc(cx, cy, Math.max(rx, ry), 0, Math.PI * 2);
}

function fillStroke(ctx, fill, stroke, lineWidth) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 3; ctx.stroke(); }
}

// 頭の輪郭パス（faceWidth / 顎の絞り込み / 顎の尖りで個性を出す）
function headPath(ctx, spec) {
  const cx = 128;
  const w = spec.faceWidth;
  const halfW = w / 2;
  const h = w * 1.22;
  const top = 128 - h / 2 + 8;
  const bottom = 128 + h / 2 - 4;
  const jawHalf = halfW * spec.jawWidthRatio;
  const chinCtrl = jawHalf * (0.85 - spec.chinSharpness * 0.4);
  ctx.beginPath();
  ctx.moveTo(cx - halfW, 128 - 8);
  ctx.quadraticCurveTo(cx - halfW, top + 34, cx - halfW * 0.42, top + 4);
  ctx.quadraticCurveTo(cx, top - 6, cx + halfW * 0.42, top + 4);
  ctx.quadraticCurveTo(cx + halfW, top + 34, cx + halfW, 128 - 8);
  ctx.quadraticCurveTo(cx + halfW, bottom - 40, cx + jawHalf, bottom - 16);
  ctx.quadraticCurveTo(cx + chinCtrl, bottom + 2, cx, bottom);
  ctx.quadraticCurveTo(cx - chinCtrl, bottom + 2, cx - jawHalf, bottom - 16);
  ctx.quadraticCurveTo(cx - halfW, bottom - 40, cx - halfW, 128 - 8);
  ctx.closePath();
  return { cx, halfW, top, bottom, jawHalf };
}

function drawMane(ctx, spec, geom) {
  // ライオンのたてがみ: 輪郭の外側に赤い三角毛束を一周させる
  const { cx, halfW, top, bottom } = geom;
  ctx.fillStyle = spec.maskAccent;
  const spikes = 26;
  const rx = halfW + 8;
  const ry = (bottom - top) / 2 + 10;
  const cy = (top + bottom) / 2;
  ctx.beginPath();
  for (let i = 0; i < spikes; i++) {
    const a0 = (i / spikes) * Math.PI * 2;
    const a1 = ((i + 0.5) / spikes) * Math.PI * 2;
    const a2 = ((i + 1) / spikes) * Math.PI * 2;
    const ix = cx + Math.cos(a0) * rx * 0.82, iy = cy + Math.sin(a0) * ry * 0.82;
    const ox = cx + Math.cos(a1) * (rx + 12), oy = cy + Math.sin(a1) * (ry + 12);
    const ix2 = cx + Math.cos(a2) * rx * 0.82, iy2 = cy + Math.sin(a2) * ry * 0.82;
    if (i === 0) ctx.moveTo(ix, iy); else ctx.lineTo(ix, iy);
    ctx.lineTo(ox, oy);
    ctx.lineTo(ix2, iy2);
  }
  ctx.closePath();
  ctx.fill();
  // 内側の金色リング
  ctx.strokeStyle = spec.maskAccent2;
  ctx.lineWidth = 5;
  ellipsePath(ctx, cx, cy, rx * 0.84, ry * 0.84);
  ctx.stroke();
}

function drawCatEars(ctx, spec, geom) {
  const { cx, halfW, top } = geom;
  ctx.fillStyle = spec.maskBase;
  ctx.strokeStyle = spec.skinShadow;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  for (const s of [-1, 1]) {
    const ex = cx + s * (halfW - 18);
    ctx.beginPath();
    ctx.moveTo(ex - 24, top + 18);
    ctx.lineTo(ex - 10, top - 30);
    ctx.lineTo(ex + 24, top + 12);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = spec.maskAccent;
    ctx.beginPath();
    ctx.moveTo(ex - 12, top + 14);
    ctx.lineTo(ex - 8, top - 16);
    ctx.lineTo(ex + 12, top + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = spec.maskBase;
  }
}

function drawHair(ctx, spec, geom) {
  const { cx, halfW, top, bottom } = geom;
  const style = spec.hairStyle;
  if (style === 'none' || style === 'hood') {
    if (style === 'hood') {
      // コブラ構成員のフード/頭巾: 上半分と側面を紫で覆う
      ctx.fillStyle = spec.hairColor;
      headPath(ctx, spec);
      ctx.fill();
      ctx.save();
      headPath(ctx, spec);
      ctx.clip();
      ctx.fillStyle = spec.skin;
      ctx.beginPath();
      ctx.ellipse(cx, 150, halfW * 0.78, 86, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.hairHighlight;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(cx - halfW, top + 6, halfW * 2, 8);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    return;
  }

  ctx.save();
  headPath(ctx, spec);
  ctx.clip();
  ctx.fillStyle = spec.hairColor;
  if (style === 'baldSides') {
    // 禿げ上がり＋横髪（ワトソン）: 両サイドの帯だけ残す
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * (halfW - 34), top + 8);
      ctx.quadraticCurveTo(cx + s * halfW, top + 34, cx + s * (halfW - 6), 150);
      ctx.quadraticCurveTo(cx + s * halfW, top + 40, cx + s * (halfW - 30), top + 44);
      ctx.closePath();
      ctx.fill();
    }
    // 頭頂のツヤ
    ctx.fillStyle = spec.skinHighlight;
    ctx.globalAlpha = 0.55;
    ellipsePath(ctx, cx - 8, top + 26, 30, 12, -0.2);
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (style === 'spiky') {
    ctx.beginPath();
    ctx.moveTo(cx - halfW - 4, top + 56);
    const spikeHeights = [16, 2, 12, 0, 18, 6, 0, 14, 4, 16, 8, 2, 12];
    const spikes = spikeHeights.length - 1;
    for (let i = 0; i <= spikes; i++) {
      const x = cx - halfW - 4 + ((halfW * 2 + 8) * i) / spikes;
      ctx.lineTo(x, top + spikeHeights[i]);
    }
    ctx.lineTo(cx + halfW + 4, top + 56);
    ctx.closePath();
    ctx.fill();
  } else {
    // crop / slickback / messy / soft: 頭頂キャップ（生え際の形で分ける）
    const hairline = style === 'slickback' ? top + 62 : style === 'messy' ? top + 48 : top + 54;
    ctx.beginPath();
    ctx.moveTo(cx - halfW - 2, top + 70);
    ctx.quadraticCurveTo(cx - halfW, top - 4, cx, top - 4);
    ctx.quadraticCurveTo(cx + halfW, top - 4, cx + halfW + 2, top + 70);
    if (style === 'messy') {
      ctx.quadraticCurveTo(cx + halfW * 0.5, hairline + 16, cx + halfW * 0.28, hairline - 2);
      ctx.quadraticCurveTo(cx + halfW * 0.05, hairline + 16, cx - halfW * 0.18, hairline - 2);
      ctx.quadraticCurveTo(cx - halfW * 0.45, hairline + 14, cx - halfW - 2, top + 70);
    } else if (style === 'slickback') {
      ctx.quadraticCurveTo(cx + halfW * 0.4, hairline - 12, cx, hairline - 16);
      ctx.quadraticCurveTo(cx - halfW * 0.4, hairline - 12, cx - halfW - 2, top + 70);
    } else {
      ctx.quadraticCurveTo(cx, hairline + 12, cx - halfW - 2, top + 70);
    }
    ctx.closePath();
    ctx.fill();
    // ツヤの筋（ガッシュのハイライト）
    ctx.strokeStyle = spec.hairHighlight;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.75;
    const shineN = style === 'slickback' ? 3 : 2;
    for (let i = 0; i < shineN; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - 34 + i * 26, top + 20 + i * 3);
      ctx.quadraticCurveTo(cx - 10 + i * 26, top + 8, cx + 14 + i * 24, top + 18 + i * 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  void bottom;
}

function drawBeard(ctx, spec, geom) {
  const { cx, halfW, bottom } = geom;
  if (spec.beardStyle === 'fullWhite') {
    ctx.fillStyle = spec.beardColor;
    ctx.beginPath();
    ctx.moveTo(cx - halfW + 8, 138);
    ctx.quadraticCurveTo(cx - halfW + 2, bottom - 18, cx, bottom - 2);
    ctx.quadraticCurveTo(cx + halfW - 2, bottom - 18, cx + halfW - 8, 138);
    ctx.quadraticCurveTo(cx + halfW * 0.55, 176, cx + 27, 174);
    ctx.quadraticCurveTo(cx, 186, cx - 27, 174);
    ctx.quadraticCurveTo(cx - halfW * 0.55, 176, cx - halfW + 8, 138);
    ctx.closePath();
    ctx.fill();
    // 口周りの窪み（皮膚色で抜いてから口を描く）
    ctx.fillStyle = spec.skin;
    ellipsePath(ctx, cx, 187, 27, 15);
    ctx.fill();
    // 口ヒゲ
    ctx.fillStyle = spec.beardColor;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx, 172);
      ctx.quadraticCurveTo(cx + s * 26, 166, cx + s * 30, 176);
      ctx.quadraticCurveTo(cx + s * 14, 182, cx, 180);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }
  if (spec.beardStyle === 'stubbleDark' || spec.beardStyle === 'stubbleLight') {
    const density = spec.beardStyle === 'stubbleDark' ? 0.55 : 0.18;
    const keepProb = spec.beardStyle === 'stubbleDark' ? 0.62 : 0.34;
    const rand = seededRand(hashSeed(`${spec.id}:stubble`));
    ctx.save();
    headPath(ctx, spec);
    ctx.clip();
    ctx.fillStyle = spec.beardColor;
    ctx.globalAlpha = density;
    for (let y = 168; y < bottom - 4; y += 5) {
      for (let x = cx - halfW + 8; x < cx + halfW - 6; x += 5) {
        // 口の周辺（楕円内）は剃り残し感を落とす
        const dx = (x - cx) / 34, dy = (y - 184) / 20;
        if (dx * dx + dy * dy < 1) continue;
        if (rand() > keepProb) continue;
        ctx.fillRect(x + (rand() - 0.5) * 2, y + (rand() - 0.5) * 2, 2.2, 2.2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

function drawWrinklesAndBlush(ctx, spec, geom) {
  const { cx, halfW } = geom;
  const eyeY = 120 + spec.eyeYOffset;
  if (spec.wrinkles > 0.05) {
    ctx.strokeStyle = spec.skinShadow;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.35 * spec.wrinkles + 0.1;
    // 額の横ジワ
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - 40, 76 + i * 11);
      ctx.quadraticCurveTo(cx, 70 + i * 11, cx + 40, 76 + i * 11);
      ctx.stroke();
    }
    // 目尻のカラスの足跡
    for (const s of [-1, 1]) {
      const ex = cx + s * (spec.eyeSpacing / 2);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(ex + s * 20, eyeY + i * 4);
        ctx.lineTo(ex + s * 30, eyeY + i * 7 - 2);
        ctx.stroke();
      }
      // 法令線
      ctx.beginPath();
      ctx.moveTo(cx + s * 26, 156);
      ctx.quadraticCurveTo(cx + s * 40, 168, cx + s * 34, 182);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (spec.blush > 0.03) {
    ctx.fillStyle = spec.maskStyle === 'cat' ? spec.maskAccent : '#e77a5e';
    ctx.globalAlpha = 0.2 * spec.blush + (spec.maskStyle === 'cat' ? 0.25 : 0);
    for (const s of [-1, 1]) {
      ellipsePath(ctx, cx + s * 46, 158, 13, 8, s * 0.25);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  void halfW;
}

function drawBrows(ctx, spec, geom) {
  const { cx } = geom;
  const slant = (spec.browSlantDeg * Math.PI) / 180;
  const eyeY = 120 + spec.eyeYOffset;
  const browY = eyeY - 26;
  ctx.fillStyle = spec.browColor;
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    const ex = cx + s * (spec.eyeSpacing / 2);
    const lift = s > 0 ? spec.asymBrowPx : 0;
    const len = 38;
    const dir = s; // 外側方向
    const innerX = ex - dir * (len / 2 - 2);
    const outerX = ex + dir * (len / 2 + 2);
    const innerY = browY - lift + Math.tan(slant) * 16;
    const outerY = browY - lift - Math.tan(slant) * 8;
    const t = spec.browThickness;
    ctx.beginPath();
    ctx.moveTo(innerX, innerY - t * 0.55);
    ctx.quadraticCurveTo(ex, browY - lift - t * 0.6 - 4, outerX, outerY - t * 0.3);
    ctx.quadraticCurveTo(ex, browY - lift + t * 0.7, innerX, innerY + t * 0.55);
    ctx.closePath();
    ctx.fill();
    // 毛流れの細い筋
    ctx.strokeStyle = spec.browColor;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(innerX + dir * 3, innerY - t * 0.2);
    ctx.lineTo(outerX - dir * 4, outerY - t * 0.1);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = spec.browColor;
  }
}

function almondPath(ctx, ex, ey, rx, ry, flick = 0) {
  ctx.beginPath();
  ctx.moveTo(ex - rx, ey);
  ctx.quadraticCurveTo(ex, ey - ry * 1.5 - flick, ex + rx, ey - flick * 1.4);
  ctx.quadraticCurveTo(ex, ey + ry * 1.25, ex - rx, ey);
  ctx.closePath();
}

function drawEyesOpen(ctx, spec, geom) {
  const { cx } = geom;
  const eyeY = 120 + spec.eyeYOffset;
  const open = spec.eyeOpenFactor;
  for (const s of [-1, 1]) {
    const ex = cx + s * (spec.eyeSpacing / 2);
    const rx = 17;
    let ry = spec.eyeSize * (spec.eyeShape === 'round' ? 0.95 : 0.72) * open;
    ry = Math.max(3.5, ry);
    const flick = spec.eyeShape === 'sharp' ? 3.5 * s : 0;
    almondPath(ctx, ex, eyeY, rx, ry, flick > 0 ? flick : 0);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();
    ctx.save();
    almondPath(ctx, ex, eyeY, rx, ry, flick > 0 ? flick : 0);
    ctx.clip();
    // 虹彩
    const irisR = Math.min(rx * 0.52, ry * 1.15);
    ctx.fillStyle = spec.eyeColor;
    ctx.beginPath();
    ctx.arc(ex, eyeY - ry * 0.1, irisR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#171008';
    ctx.beginPath();
    ctx.arc(ex, eyeY - ry * 0.1, irisR * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - irisR * 0.3, eyeY - ry * 0.35, Math.max(1.4, irisR * 0.22), 0, Math.PI * 2);
    ctx.fill();
    // 重たいまぶた（droopy / narrow）
    if (spec.eyeShape === 'droopy') {
      ctx.fillStyle = spec.skinShadow;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(ex - rx - 2, eyeY - ry - 4, rx * 2 + 4, ry * 0.9);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // 上まぶたの線
    ctx.strokeStyle = spec.eyeColor;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - rx, eyeY);
    ctx.quadraticCurveTo(ex, eyeY - ry * 1.5 - (flick > 0 ? flick : 0), ex + rx, eyeY - (flick > 0 ? flick * 1.4 : 0));
    ctx.stroke();
    if (spec.eyeShape === 'droopy') {
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(ex - rx + 3, eyeY + ry + 5);
      ctx.quadraticCurveTo(ex, eyeY + ry + 9, ex + rx - 3, eyeY + ry + 5);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
}

function drawEyesClosed(ctx, spec, geom) {
  // 痛みでぎゅっと閉じた目: 下にたるむ曲線＋目尻のstrainedな小ジワ
  const { cx } = geom;
  const eyeY = 120 + spec.eyeYOffset;
  ctx.strokeStyle = spec.eyeColor;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    const ex = cx + s * (spec.eyeSpacing / 2);
    ctx.beginPath();
    ctx.moveTo(ex - 15, eyeY - 4);
    ctx.quadraticCurveTo(ex, eyeY + 10, ex + 15, eyeY - 4);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(ex + s * 15, eyeY - 4);
    ctx.lineTo(ex + s * 21, eyeY - 9);
    ctx.moveTo(ex - s * 15, eyeY - 4);
    ctx.lineTo(ex - s * 20, eyeY - 8);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 4.5;
  }
}

function drawMaskEyeHoles(ctx, spec, geom) {
  const { cx } = geom;
  const eyeY = 120 + spec.eyeYOffset;
  const closed = spec.expression === 'pain';
  for (const s of [-1, 1]) {
    const ex = cx + s * (spec.eyeSpacing / 2);
    if (closed) {
      // 痛み: 穴が細い曲線に潰れる
      ctx.strokeStyle = spec.maskStyle === 'cat' ? '#14423b' : '#7a1d10';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 14, eyeY - 2);
      ctx.quadraticCurveTo(ex, eyeY + 8, ex + 14, eyeY - 2);
      ctx.stroke();
      continue;
    }
    const rx = spec.maskStyle === 'lion' ? 19 : 17;
    const ry = spec.maskStyle === 'lion' ? 12 : 10.5;
    const slanted = spec.expression === 'fierce' ? 3 * s : 0;
    almondPath(ctx, ex, eyeY, rx, ry, 0);
    ctx.fillStyle = spec.maskStyle === 'lion' ? '#fff3cf' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = spec.maskStyle === 'cat' ? spec.skinShadow : spec.maskAccent;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    const irisR = spec.maskStyle === 'lion' ? 6.5 : 5.5;
    ctx.fillStyle = spec.eyeColor;
    ctx.beginPath();
    ctx.arc(ex, eyeY + slanted, irisR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2, eyeY + slanted - 2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // 猫マスクは目の下にホワイトの三角模様
    if (spec.maskStyle === 'cat') {
      ctx.fillStyle = spec.maskAccent2;
      ctx.beginPath();
      ctx.moveTo(ex - 6, eyeY + 14);
      ctx.lineTo(ex + 6, eyeY + 14);
      ctx.lineTo(ex, eyeY + 22);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawSunglasses(ctx, spec, geom) {
  const { cx, halfW } = geom;
  const eyeY = 120 + spec.eyeYOffset;
  ctx.fillStyle = spec.glassesColor;
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2.5;
  for (const s of [-1, 1]) {
    const ex = cx + s * (spec.eyeSpacing / 2);
    const w = 42, h = 28;
    roundRectPath(ctx, ex - w / 2, eyeY - h / 2 - 2, w, h, 9);
    ctx.fill();
    ctx.stroke();
    // ガッシュの光の筋
    ctx.save();
    roundRectPath(ctx, ex - w / 2, eyeY - h / 2 - 2, w, h, 9);
    ctx.clip();
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(ex - 12, eyeY + 14);
    ctx.lineTo(ex - 2, eyeY - 16);
    ctx.lineTo(ex + 5, eyeY - 16);
    ctx.lineTo(ex - 5, eyeY + 14);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(ex + 10, eyeY - 6, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
    // テンプルアーム
    ctx.strokeStyle = spec.glassesColor;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex + s * (w / 2 - 1), eyeY - 8);
    ctx.lineTo(cx + s * (halfW - 2), eyeY - 14);
    ctx.stroke();
  }
  // ブリッジ
  ctx.fillStyle = spec.glassesColor;
  ctx.fillRect(cx - 14, eyeY - 10, 28, 6);
}

function drawGoggles(ctx, spec, geom) {
  const { cx, halfW } = geom;
  const eyeY = 120 + spec.eyeYOffset;
  // ストラップ
  ctx.fillStyle = spec.maskAccent2;
  ctx.fillRect(cx - halfW - 2, eyeY - 24, halfW * 2 + 4, 15);
  ctx.strokeStyle = spec.maskAccent;
  ctx.lineWidth = 2;
  ctx.strokeRect(cx - halfW - 2, eyeY - 24, halfW * 2 + 4, 15);
  ctx.fillStyle = spec.maskAccent;
  ctx.fillRect(cx - halfW - 2, eyeY - 24, halfW * 2 + 4, 4);
  for (const s of [-1, 1]) {
    const ex = cx + s * (spec.eyeSpacing / 2);
    const r = 18;
    ctx.beginPath();
    ctx.arc(ex, eyeY - 2, r, 0, Math.PI * 2);
    ctx.fillStyle = spec.glassesColor;
    ctx.fill();
    ctx.strokeStyle = spec.maskAccent;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = spec.maskAccent2;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, eyeY - 2, r - 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.arc(ex - 6, eyeY - 9, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (spec.expression === 'pain') {
      // 痛み: レンズ内側に閉じた目の線が透ける
      ctx.strokeStyle = '#b79fe8';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 9, eyeY - 4);
      ctx.quadraticCurveTo(ex, eyeY + 4, ex + 9, eyeY - 4);
      ctx.stroke();
    }
  }
  ctx.fillStyle = spec.maskAccent2;
  ctx.fillRect(cx - 8, eyeY - 14, 16, 7);
}

function drawNose(ctx, spec, geom) {
  const { cx } = geom;
  if (spec.maskStyle === 'lion') {
    // ライオンマスクの鼻: 茶色い三角＋鼻線
    ctx.fillStyle = '#7a3b1e';
    ctx.beginPath();
    ctx.moveTo(cx - 13, 146);
    ctx.lineTo(cx + 13, 146);
    ctx.lineTo(cx + 6, 160);
    ctx.lineTo(cx - 6, 160);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5e2a12';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, 160);
    ctx.lineTo(cx, 168);
    ctx.stroke();
    return;
  }
  if (spec.maskStyle === 'cat') {
    // 猫マスクの鼻: ピンクの小三角＋ヒゲ線
    ctx.fillStyle = spec.maskAccent;
    ctx.beginPath();
    ctx.moveTo(cx - 7, 150);
    ctx.lineTo(cx + 7, 150);
    ctx.lineTo(cx, 159);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = spec.skinShadow;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + s * 16, 150 + i * 6);
        ctx.lineTo(cx + s * 44, 146 + i * 8);
        ctx.stroke();
      }
    }
    return;
  }
  // 素顔の鼻影: 右側の陰影＋小鼻の影
  const ns = spec.noseSize;
  ctx.strokeStyle = spec.skinShadow;
  ctx.lineWidth = 4 * ns;
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.moveTo(cx + 3 * ns, 130);
  ctx.quadraticCurveTo(cx + 10 * ns, 142, cx + 7 * ns, 152 * ns);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = spec.skinShadow;
  ellipsePath(ctx, cx + 1, 156 * ns, 9 * ns, 4.5 * ns);
  ctx.fill();
  ctx.fillStyle = '#8a5a3c';
  ctx.globalAlpha = 0.7;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + s * 5 * ns, 158 * ns, 1.8 * ns, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHalfMask(ctx, spec, geom) {
  // コブラ構成員の下半顔マスク（鼻の下〜顎）
  const { cx, bottom } = geom;
  ctx.fillStyle = spec.maskBase;
  ctx.beginPath();
  ctx.moveTo(cx - 58, 162);
  ctx.quadraticCurveTo(cx, 150, cx + 58, 162);
  ctx.quadraticCurveTo(cx + 52, bottom - 24, cx, bottom - 8);
  ctx.quadraticCurveTo(cx - 52, bottom - 24, cx - 58, 162);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = spec.maskAccent;
  ctx.lineWidth = 3;
  ctx.stroke();
  // 縫い目
  ctx.strokeStyle = spec.maskAccent2;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.8;
  ctx.setLineDash?.([5, 5]);
  ctx.beginPath();
  ctx.moveTo(cx - 46, 172);
  ctx.quadraticCurveTo(cx, 162, cx + 46, 172);
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

function drawScarAndBandage(ctx, spec, geom) {
  const { cx } = geom;
  const eyeY = 120 + spec.eyeYOffset;
  if (spec.scar === 'cheek') {
    ctx.strokeStyle = '#c98a68';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + 40, 148);
    ctx.lineTo(cx + 56, 180);
    ctx.stroke();
    ctx.strokeStyle = spec.skinHighlight;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + 43, 150);
    ctx.lineTo(cx + 57, 178);
    ctx.stroke();
  } else if (spec.scar === 'brow') {
    ctx.strokeStyle = '#d9a87e';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 46, eyeY - 30);
    ctx.lineTo(cx - 38, eyeY - 20);
    ctx.stroke();
  } else if (spec.scar === 'chin') {
    ctx.strokeStyle = '#d9a87e';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 8, geom.bottom - 18);
    ctx.lineTo(cx + 6, geom.bottom - 8);
    ctx.stroke();
  }
  if (spec.mole) {
    ctx.fillStyle = '#2a1a12';
    ctx.beginPath();
    ctx.arc(cx - 40, 170, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (spec.noseBandage) {
    ctx.save();
    ctx.translate(cx + 2, 147);
    ctx.rotate(-0.38);
    ctx.fillStyle = '#e8c39a';
    ctx.strokeStyle = '#b98d63';
    ctx.lineWidth = 2;
    roundRectPath(ctx, -30, -8, 60, 16, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f4dcbc';
    roundRectPath(ctx, -11, -6, 22, 12, 5);
    ctx.fill();
    ctx.restore();
  }
}

function mouthStroke(ctx, spec, pts, color, width = 4) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].length === 2) ctx.lineTo(pts[i][0], pts[i][1]);
    else ctx.quadraticCurveTo(pts[i][0], pts[i][1], pts[i][2], pts[i][3]);
  }
  ctx.stroke();
}

function drawTeethMouth(ctx, spec, cx, my, w, h, lipColor) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  roundRectPath(ctx, x0, my - h / 2, w, h, Math.min(6, h / 2));
  ctx.fillStyle = '#fff8ee';
  ctx.fill();
  ctx.strokeStyle = lipColor;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(90,50,40,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x0 + 3, my);
  ctx.lineTo(x1 - 3, my);
  for (let i = 1; i < 4; i++) {
    const x = x0 + (w * i) / 4;
    ctx.moveTo(x, my - h / 2 + 2);
    ctx.lineTo(x, my + h / 2 - 2);
  }
  ctx.stroke();
}

function drawMouth(ctx, spec, geom) {
  const { cx } = geom;
  const my = 186;
  const w = spec.mouthWidthPx;
  const onMask = spec.maskStyle === 'lion' || spec.maskStyle === 'cat';
  const lip = onMask ? spec.maskLip : spec.lip;
  const dark = onMask ? (spec.maskStyle === 'lion' ? '#4a1408' : '#14423b') : '#5e3325';

  if (onMask) {
    // マスクの口穴（暗い楕円）＋中身
    const rx = w / 2 + 6, ry = spec.maskStyle === 'lion' ? 15 : 12;
    ellipsePath(ctx, cx, my, rx, ry);
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.strokeStyle = spec.maskStyle === 'lion' ? spec.maskAccent : spec.skinShadow;
    ctx.lineWidth = 3;
    ctx.stroke();
    if (spec.mouthType === 'grinTeeth') {
      ctx.fillStyle = '#fff8ee';
      ctx.beginPath();
      ctx.moveTo(cx - rx + 6, my - 4);
      ctx.lineTo(cx + rx - 6, my - 4);
      ctx.lineTo(cx + rx - 14, my + 5);
      ctx.lineTo(cx - rx + 14, my + 5);
      ctx.closePath();
      ctx.fill();
      // 犬歯
      ctx.beginPath();
      ctx.moveTo(cx - rx + 10, my - 4);
      ctx.lineTo(cx - rx + 20, my - 4);
      ctx.lineTo(cx - rx + 13, my + 9);
      ctx.closePath();
      ctx.moveTo(cx + rx - 10, my - 4);
      ctx.lineTo(cx + rx - 20, my - 4);
      ctx.lineTo(cx + rx - 13, my + 9);
      ctx.closePath();
      ctx.fill();
    } else if (spec.mouthType === 'openShout') {
      ctx.fillStyle = '#b85a4a';
      ellipsePath(ctx, cx, my + 5, rx * 0.55, ry * 0.45);
      ctx.fill();
      ctx.fillStyle = '#fff8ee';
      ctx.fillRect(cx - rx + 8, my - ry + 3, rx * 2 - 16, 6);
    } else if (spec.mouthType === 'smile') {
      mouthStroke(ctx, spec, [[cx - 20, my - 2, cx, my + 10, cx + 20, my - 2]], spec.maskAccent === '#f28bb4' ? '#ffffff' : lip, 3.5);
    } else if (spec.mouthType === 'openPain') {
      ctx.fillStyle = '#b85a4a';
      ellipsePath(ctx, cx, my + 4, rx * 0.5, ry * 0.4);
      ctx.fill();
      mouthStroke(ctx, spec, [[cx - 12, my - 5], [cx - 4, my - 1], [cx + 4, my - 5], [cx + 12, my - 1]], '#ffffff', 3);
    } else {
      // grimaceWavy（マスク上）
      const pts = [];
      for (let i = 0; i <= 6; i++) pts.push([cx - 20 + i * (40 / 6), my + (i % 2 === 0 ? -4 : 4)]);
      mouthStroke(ctx, spec, pts, lip, 3.5);
    }
    return;
  }

  const onHalfMask = spec.maskStyle === 'half';
  const mouthColor = onHalfMask ? spec.maskLip : dark;
  switch (spec.mouthType) {
    case 'flat':
      mouthStroke(ctx, spec, [[cx - w / 2, my + 2, cx, my + 5, cx + w / 2, my + 2]], mouthColor, 4.5);
      break;
    case 'smile':
      mouthStroke(ctx, spec, [[cx - w / 2, my - 3, cx, my + 13, cx + w / 2, my - 3]], mouthColor, 4.5);
      break;
    case 'smirk':
      mouthStroke(ctx, spec, [[cx - w / 2 + 4, my + 3, cx + 2, my + 8, cx + w / 2, my - 7]], mouthColor, 4.5);
      ctx.strokeStyle = mouthColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + w / 2 - 2, my - 7);
      ctx.lineTo(cx + w / 2 + 5, my - 12);
      ctx.stroke();
      break;
    case 'grinTeeth':
      drawTeethMouth(ctx, spec, cx, my + 1, w, 17, mouthColor);
      break;
    case 'grimace':
      drawTeethMouth(ctx, spec, cx, my + 1, w, 14, mouthColor);
      break;
    case 'grimaceWavy': {
      const pts = [];
      const amp = 5;
      const n = 7;
      pts.push([cx - w / 2, my]);
      for (let i = 1; i < n; i++) {
        pts.push([cx - w / 2 + (w * i) / n, my + (i % 2 === 0 ? -amp : amp)]);
      }
      pts.push([cx + w / 2, my]);
      mouthStroke(ctx, spec, pts, mouthColor, 4.5);
      break;
    }
    case 'openShout': {
      ellipsePath(ctx, cx, my + 2, w / 2, 15);
      ctx.fillStyle = '#5e2318';
      ctx.fill();
      ctx.fillStyle = '#b85a4a';
      ellipsePath(ctx, cx, my + 9, w * 0.3, 6);
      ctx.fill();
      ctx.fillStyle = '#fff8ee';
      ctx.fillRect(cx - w / 2 + 5, my - 10, w - 10, 7);
      ctx.strokeStyle = mouthColor;
      ctx.lineWidth = 3;
      ellipsePath(ctx, cx, my + 2, w / 2, 15);
      ctx.stroke();
      break;
    }
    case 'openPain': {
      ellipsePath(ctx, cx, my + 2, w / 2 - 3, 13);
      ctx.fillStyle = '#5e2318';
      ctx.fill();
      ctx.fillStyle = '#fff8ee';
      ctx.fillRect(cx - w / 2 + 8, my - 8, w - 16, 6);
      ctx.strokeStyle = mouthColor;
      ctx.lineWidth = 3.5;
      ellipsePath(ctx, cx, my + 2, w / 2 - 3, 13);
      ctx.stroke();
      break;
    }
    default:
      mouthStroke(ctx, spec, [[cx - w / 2, my, cx, my + 3, cx + w / 2, my]], mouthColor, 4);
  }
}

function drawSweatAndVein(ctx, spec, geom) {
  const { cx, halfW } = geom;
  const eyeY = 120 + spec.eyeYOffset;
  if (spec.vein) {
    const vx = cx - halfW + 20, vy = eyeY - 34;
    ctx.strokeStyle = '#b03a2e';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      ctx.moveTo(vx, vy);
      ctx.quadraticCurveTo(vx + Math.cos(a) * 7, vy + Math.sin(a) * 7, vx + Math.cos(a) * 12, vy + Math.sin(a) * 12);
    }
    ctx.stroke();
  }
  if (spec.sweat) {
    const drops = [
      [cx + halfW - 14, eyeY - 30, 7],
      [cx - halfW + 12, eyeY - 20, 5],
    ];
    for (const [dx, dy, r] of drops) {
      ctx.beginPath();
      ctx.moveTo(dx, dy - r * 1.6);
      ctx.quadraticCurveTo(dx + r, dy, dx + r * 0.7, dy + r * 0.6);
      ctx.quadraticCurveTo(dx, dy + r * 1.3, dx - r * 0.7, dy + r * 0.6);
      ctx.quadraticCurveTo(dx - r, dy, dx, dy - r * 1.6);
      ctx.closePath();
      ctx.fillStyle = '#7fc4e8';
      ctx.fill();
      ctx.strokeStyle = '#4a90b8';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(dx - r * 0.3, dy + r * 0.4, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function drawGouacheSpeckles(ctx, spec, geom) {
  // 水彩・ガッシュ調の掠れ: 輪郭内側に決定的な短い筆致を散らす
  const { cx, halfW, top, bottom } = geom;
  const rand = seededRand(hashSeed(`${spec.id}:${spec.expression}:gouache`));
  ctx.save();
  headPath(ctx, spec);
  ctx.clip();
  ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const x = cx - halfW + 8 + rand() * (halfW * 2 - 16);
    const y = top + 10 + rand() * (bottom - top - 20);
    const light = rand() > 0.45;
    ctx.strokeStyle = light ? spec.skinHighlight : spec.skinShadow;
    ctx.globalAlpha = 0.05 + rand() * 0.07;
    ctx.lineWidth = 2 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 14, y + (rand() - 0.5) * 8);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/**
 * 顔キャンバスへ1キャラ分を描く。
 * ctx は CanvasRenderingContext2D 前提（size 基準で自動スケールする）。
 * 戻り値は解決済みスペック。ctx が無効なら null。
 */
export function drawFaceCanvas(ctx, presetId, expression, size = FACE_TEXTURE_SIZE) {
  if (!ctx || typeof ctx.beginPath !== 'function') return null;
  const spec = getFaceSpec(presetId, expression);
  const s = Number.isFinite(size) && size > 0 ? size / 256 : 1;
  ctx.save();
  if (typeof ctx.setTransform === 'function') ctx.setTransform(s, 0, 0, s, 0, 0);

  const isLion = spec.maskStyle === 'lion';
  const geom = headPath(ctx, spec); // パス生成のみ（まだ描かない）

  if (isLion) drawMane(ctx, spec, geom);
  if (spec.maskStyle === 'cat') drawCatEars(ctx, spec, geom);

  // ベース（素顔 or マスク地）
  headPath(ctx, spec);
  ctx.fillStyle = spec.skin;
  ctx.fill();

  // 陰影（右側＋顎下）— headPath でクリップしてから
  ctx.save();
  headPath(ctx, spec);
  ctx.clip();
  ctx.fillStyle = spec.skinShadow;
  ctx.globalAlpha = 0.32;
  ctx.beginPath();
  ctx.moveTo(geom.cx + geom.halfW * 0.35, geom.top - 4);
  ctx.quadraticCurveTo(geom.cx + geom.halfW * 1.05, 128, geom.cx + geom.halfW * 0.55, geom.bottom + 4);
  ctx.quadraticCurveTo(geom.cx + geom.halfW * 0.2, 170, geom.cx + geom.halfW * 0.35, geom.top - 4);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.18;
  ellipsePath(ctx, geom.cx, geom.bottom - 2, geom.jawHalf * 0.9, 16);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();

  // 耳（フード・マスク時は隠れるため素顔のみ）
  if (spec.maskStyle === 'none') {
    ctx.fillStyle = spec.skin;
    for (const side of [-1, 1]) {
      ellipsePath(ctx, geom.cx + side * (geom.halfW - 1), 136, 10, 16);
      ctx.fill();
      ctx.fillStyle = spec.skinShadow;
      ellipsePath(ctx, geom.cx + side * (geom.halfW - 1), 136, 4.5, 8);
      ctx.fill();
      ctx.fillStyle = spec.skin;
    }
  }

  drawGouacheSpeckles(ctx, spec, geom);
  drawHair(ctx, spec, geom);
  if (spec.maskStyle === 'half') drawHalfMask(ctx, spec, geom);
  drawWrinklesAndBlush(ctx, spec, geom);
  drawBeard(ctx, spec, geom);
  drawScarAndBandage(ctx, spec, geom);
  drawNose(ctx, spec, geom);
  drawBrows(ctx, spec, geom);

  if (spec.eyeMode === 'open') drawEyesOpen(ctx, spec, geom);
  else if (spec.eyeMode === 'closed') drawEyesClosed(ctx, spec, geom);
  else if (spec.eyeMode === 'maskHoles') drawMaskEyeHoles(ctx, spec, geom);
  else if (spec.eyeMode === 'glasses') drawSunglasses(ctx, spec, geom);
  else if (spec.eyeMode === 'goggles') drawGoggles(ctx, spec, geom);

  drawMouth(ctx, spec, geom);
  drawSweatAndVein(ctx, spec, geom);

  // 輪郭の墨線（ガッシュ調のくっきり感）
  headPath(ctx, spec);
  ctx.strokeStyle = spec.maskStyle === 'none' ? spec.skinShadow : '#00000033';
  ctx.lineWidth = 3;
  ctx.globalAlpha = spec.maskStyle === 'none' ? 0.55 : 0.25;
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.restore();
  return spec;
}

// ---------------------------------------------------------------------------
// CanvasTexture キャッシュ（256×256・組み合わせ単位で再利用）
// ---------------------------------------------------------------------------

const textureCache = new Map();

export function getFaceTextureCacheSize() {
  return textureCache.size;
}

export function clearFaceTextureCache() {
  for (const tex of textureCache.values()) {
    if (tex && typeof tex.dispose === 'function') tex.dispose();
  }
  textureCache.clear();
}

/**
 * (presetId, expression) の顔 CanvasTexture を返す。生成は初回のみで、
 * 以後はキャッシュを再利用する（iPhone 向け転送コスト削減）。
 * DOM が無い環境（Node）や T.CanvasTexture が無い場合は null。
 */
export function getFaceTexture(T, presetId, expression) {
  if (!T || typeof T.CanvasTexture !== 'function') return null;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const spec = getFaceSpec(presetId, expression);
  const key = `${spec.presetId}:${spec.expression}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = FACE_TEXTURE_SIZE;
  canvas.height = FACE_TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawFaceCanvas(ctx, spec.presetId, spec.expression, FACE_TEXTURE_SIZE);
  const tex = new T.CanvasTexture(canvas);
  if ('SRGBColorSpace' in T && T.SRGBColorSpace !== undefined) tex.colorSpace = T.SRGBColorSpace;
  if (typeof tex.needsUpdate !== 'undefined') tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// 曲面顔プレート（Manny-25 Head ボーン前面）
// ---------------------------------------------------------------------------

export const FACE_PLATE_CFG = Object.freeze({
  radius: 0.126,
  widthSegments: 18,
  heightSegments: 12,
  phiLength: 2.05,
  thetaStart: 0.32,
  thetaLength: 2.26,
  offsetUp: 0.1,
  offsetForward: 0.012,
  scale: Object.freeze([0.92, 1.08, 1.0]),
  rotationY: 0,
  // 256 キャンバスの顔は中央約59%幅しか占めないため、UV を寄せて顔がプレート全面に来るようにする
  uvMarginX: 0.17,
  uvMarginY: 0.055,
});

/**
 * Head ボーン前面へ軽く沿う球面パッチの顔プレートを生成する。
 * プレート正面はローカル +Z、前方 +Y が上方向という前提
 * （Head ボーンのローカル軸が通常の Manny 変換と異なる場合は opts.rotationY / offset* で調整）。
 * options: { parent?, radius?, phiLength?, thetaStart?, thetaLength?,
 *            offsetUp?, offsetForward?, rotationY?, scale? }
 * 戻り値 mesh.userData に { isFacePlate, presetId, expression, texture, disposePlate() } を持つ。
 * disposePlate はジオメトリとマテリアルだけを解放し、共有テクスチャはキャッシュに残す。
 */
export function createFacePlate(T, presetId, expression, options = {}) {
  if (!T || typeof T.SphereGeometry !== 'function' || typeof T.Mesh !== 'function') return null;
  const spec = getFaceSpec(presetId, expression);
  const cfg = { ...FACE_PLATE_CFG, ...(options || {}) };
  const phiStart = Math.PI / 2 - cfg.phiLength / 2;
  const geo = new T.SphereGeometry(
    cfg.radius,
    cfg.widthSegments,
    cfg.heightSegments,
    phiStart,
    cfg.phiLength,
    cfg.thetaStart,
    cfg.thetaLength,
  );
  // UV を寄せて（透明な余白を切り落として）顔の絵柄がパッチ全面に回るようにする
  const uvAttr = geo.attributes && geo.attributes.uv;
  if (uvAttr && typeof uvAttr.getX === 'function' && typeof uvAttr.setXY === 'function' && typeof uvAttr.count === 'number') {
    const mx = cfg.uvMarginX ?? 0, my = cfg.uvMarginY ?? 0;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, mx + uvAttr.getX(i) * (1 - mx * 2), my + uvAttr.getY(i) * (1 - my * 2));
    }
    if ('needsUpdate' in uvAttr) uvAttr.needsUpdate = true;
  }
  const tex = getFaceTexture(T, spec.presetId, spec.expression);
  const matParams = {
    roughness: 0.85,
    metalness: 0.0,
    transparent: true,
    depthWrite: true,
  };
  if (tex) matParams.map = tex;
  else matParams.color = spec.skin;
  if ('FrontSide' in T && T.FrontSide !== undefined) matParams.side = T.FrontSide;
  const MatCtor = T.MeshStandardMaterial || T.MeshBasicMaterial;
  if (typeof MatCtor !== 'function') return null;
  const mat = new MatCtor(matParams);
  const mesh = new T.Mesh(geo, mat);
  mesh.name = `FacePlate_${spec.presetId}_${spec.expression}`;
  mesh.position.set(0, cfg.offsetUp, cfg.offsetForward);
  if (cfg.rotationY) mesh.rotation.y = cfg.rotationY;
  const sc = cfg.scale || FACE_PLATE_CFG.scale;
  if (typeof mesh.scale.set === 'function') mesh.scale.set(sc[0], sc[1], sc[2]);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData = {
    isFacePlate: true,
    presetId: spec.presetId,
    expression: spec.expression,
    texture: tex || null,
    disposePlate() {
      if (typeof geo.dispose === 'function') geo.dispose();
      if (typeof mat.dispose === 'function') mat.dispose();
    },
  };
  if (cfg.parent && typeof cfg.parent.add === 'function') cfg.parent.add(mesh);
  return mesh;
}

/**
 * Head ボーン（THREE.Bone / Object3D）へ顔プレートを子として装着する。
 * ボーンやアニメーション自体は変更せず、子メッシュを追加するだけ。
 */
export function attachFacePlate(T, headBone, presetId, expression, options = {}) {
  if (!headBone || typeof headBone.add !== 'function') return null;
  return createFacePlate(T, presetId, expression, { ...(options || {}), parent: headBone });
}
