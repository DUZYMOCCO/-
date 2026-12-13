// muscle-detective/js/actors/outfit_variants.mjs
// キャラクター衣服・コスチュームバリエーションシステム（Manny-25 軽量アタッチ版）。
//
// 方針:
// - リグのボーン構造・アニメーションには一切触らない。既存 Manny-25 への
//   「メッシュ配色切替」と「ボーン親付けアクセサリ（帽子・ネクタイ・ベルト等）」のみ。
// - 配色は頂点カラー方式: スキンメッシュの各頂点の主影響ボーン（skinIndex/skinWeight）から
//   ゾーン（skin / torso / arms / legs / feet）を判定し、1つの共有マテリアルで描く。
//   追加ドローコールは 0（本体メッシュ数は不変）。レフェリーの縦縞は頂点位置で判定する。
// - アクセサリは 1 キャラあたり 3〜6 メッシュ以内（各プリセット 2〜4 個）、
//   ジオメトリとマテリアルはモジュール内キャッシュで共有する（dispose しても共有分は破棄しない）。
// - iPhone Safari WebGL 60fps 厳守: 新規シェーダーは書かず、既存
//   applyWorldV2Painterly（../world_v2/palette.mjs）を共有マテリアルへ適用するだけ。
// - 本モジュールは Three.js を import しない（foot_ik.mjs と同じ方式）。
//   ランタイムは applyOutfitToWrestler(THREE, root, ...) の形で名前空間を受け取る。

import { applyWorldV2Painterly } from '../world_v2/palette.mjs?v=32';

/** Manny-25 の 25 骨一覧（assets/models/wrestler_m25_manifest.json の joints と一致）。 */
export const MANNY25_BONES = Object.freeze([
  'root',
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'Head',
  'clavicle_l',
  'upperarm_l',
  'lowerarm_l',
  'hand_l',
  'clavicle_r',
  'upperarm_r',
  'lowerarm_r',
  'hand_r',
  'thigh_l',
  'calf_l',
  'foot_l',
  'ball_l',
  'ball_leaf_l',
  'thigh_r',
  'calf_r',
  'foot_r',
  'ball_r',
  'ball_leaf_r',
]);

const MANNY25_BONE_SET = new Set(MANNY25_BONES);

/** iPhone 厳守: 1 キャラあたりの追加アクセサリメッシュ上限。 */
export const OUTFIT_ACCESSORY_BUDGET = 6;

/** 市民ランダム配信用の 8 色パレット（pickCitizenOutfit が seed から 1 つ選択する）。 */
export const CITIZEN_CASUAL_PALETTE = Object.freeze([
  Object.freeze({ index: 0, name: '空色シャツ', torso: 0x3b82f6, legs: 0x475569, feet: 0xf1f5f9, cap: 0x2563eb }),
  Object.freeze({ index: 1, name: '赤パーカー', torso: 0xc2410c, legs: 0x1e3a5f, feet: 0xf8fafc, cap: 0x991b1b }),
  Object.freeze({ index: 2, name: 'モスグリーン', torso: 0x4d7c0f, legs: 0x713f12, feet: 0xe7e5e4, cap: 0x365314 }),
  Object.freeze({ index: 3, name: '夕焼けオレンジ', torso: 0xea580c, legs: 0x334155, feet: 0x78350f, cap: 0x9a3412 }),
  Object.freeze({ index: 4, name: 'ラベンダー', torso: 0x8b7bb8, legs: 0x27272a, feet: 0xf5f5f4, cap: 0x6d28d9 }),
  Object.freeze({ index: 5, name: 'ティール', torso: 0x0f766e, legs: 0x44403c, feet: 0xf8fafc, cap: 0x115e59 }),
  Object.freeze({ index: 6, name: 'キャメル', torso: 0xb45309, legs: 0x3f3f46, feet: 0x292524, cap: 0x92400e }),
  Object.freeze({ index: 7, name: 'ローズ', torso: 0xbe5a83, legs: 0x475569, feet: 0xfdf2f8, cap: 0xa21caf }),
]);

function freezeSpec(spec) {
  for (const a of spec.accessories || []) Object.freeze(a);
  Object.freeze(spec.accessories);
  Object.freeze(spec.colors);
  return Object.freeze(spec);
}

/**
 * 8 種の衣装プリセット（純データ）。
 * colors: skin / torso / arms（null = 素肌）/ legs / feet / hair / eyes
 * accessories: [{ kind, bone, color, position:[x,y,z], rotation:[x,y,z], scale? }]
 *   position/rotation はアタッチ先ボーンのローカル空間（rad）。
 */
export const OUTFIT_PRESETS = Object.freeze({
  tank_detective: freezeSpec({
    id: 'tank_detective',
    label: 'タンク探偵',
    description: '紺スーツパンツ＋白シャツ風胴＋赤ネクタイ＋茶レザーベルト＋リストテープ',
    colors: {
      skin: 0xe8b898, torso: 0xf5f1e6, arms: null, legs: 0x1e2a4a,
      feet: 0x3a2517, hair: 0x3a2a1a, eyes: 0x2a1a12,
    },
    roughness: 0.68, metalness: 0.04,
    accessories: [
      { kind: 'tie', bone: 'spine_03', color: 0xb01e24, position: [0, 0.10, 0.20], rotation: [0.10, 0, 0] },
      { kind: 'belt', bone: 'pelvis', color: 0x54331a, position: [0, 0.15, 0], rotation: [Math.PI / 2, 0, 0], scale: [1.10, 0.88, 1] },
      { kind: 'wrist_tape', bone: 'lowerarm_l', color: 0xf0ead8, position: [0, 0.17, 0], rotation: [0, 0, 0] },
      { kind: 'wrist_tape', bone: 'lowerarm_r', color: 0xf0ead8, position: [0, 0.17, 0], rotation: [0, 0, 0] },
    ],
  }),
  tank_ring: freezeSpec({
    id: 'tank_ring',
    label: 'タンク・リング仕様',
    description: '青レスリングタイツ＋チャンピオンベルト＋レスリングブーツ',
    colors: {
      skin: 0xe3ac87, torso: 0x1d4ed8, arms: null, legs: 0x1d4ed8,
      feet: 0x172554, hair: 0x2a2018, eyes: 0x2a1a12,
    },
    roughness: 0.55, metalness: 0.05,
    accessories: [
      { kind: 'champion_belt', bone: 'pelvis', color: 0xd9a520, position: [0, 0.15, 0], rotation: [Math.PI / 2, 0, 0], scale: [1.10, 0.88, 1] },
      { kind: 'belt_buckle', bone: 'pelvis', color: 0xf3d27a, position: [0, 0.15, 0.20], rotation: [0, 0, 0] },
      { kind: 'boots', bone: 'foot_l', color: 0x172554, position: [0, 0.04, 0.035], rotation: [0, 0, 0] },
      { kind: 'boots', bone: 'foot_r', color: 0x172554, position: [0, 0.04, 0.035], rotation: [0, 0, 0] },
    ],
  }),
  watson_mentor: freezeSpec({
    id: 'watson_mentor',
    label: 'ワトソン刑事',
    description: 'ベージュトレンチ調＋中折れフェドラ帽＋茶ネクタイ',
    colors: {
      skin: 0xd9a97e, torso: 0xbfa075, arms: 0xbfa075, legs: 0x6b5b45,
      feet: 0x2f2118, hair: 0x4a3a28, eyes: 0x2a1a12,
    },
    roughness: 0.74, metalness: 0.03,
    accessories: [
      { kind: 'fedora', bone: 'Head', color: 0x6f5638, position: [0, 0.13, 0], rotation: [-0.18, 0, 0.06] },
      { kind: 'tie', bone: 'spine_03', color: 0x5b4632, position: [0, 0.10, 0.20], rotation: [0.10, 0, 0] },
      { kind: 'trench_hem', bone: 'pelvis', color: 0xb39468, position: [0, 0.14, 0.01], rotation: [0.10, 0, 0] },
    ],
  }),
  watson_referee: freezeSpec({
    id: 'watson_referee',
    label: 'ワトソン・レフェリー仕様',
    description: '白黒縦縞レフェリーシャツ＋黒パンツ＋黒リストバンド',
    colors: {
      skin: 0xe8b898, torso: 0xf8fafc, torsoAccent: 0x111827, arms: 0xf8fafc, legs: 0x111827,
      feet: 0x111111, hair: 0x3a2a1a, eyes: 0x2a1a12,
    },
    stripes: true,
    roughness: 0.62, metalness: 0.04,
    accessories: [
      { kind: 'wristband', bone: 'lowerarm_l', color: 0x111827, position: [0, 0.17, 0], rotation: [0, 0, 0] },
      { kind: 'wristband', bone: 'lowerarm_r', color: 0x111827, position: [0, 0.17, 0], rotation: [0, 0, 0] },
    ],
  }),
  lion_mayor: freezeSpec({
    id: 'lion_mayor',
    label: 'ライオンマスク市長',
    description: '濃紺市長スーツ＋赤ネクタイ＋黄金たてがみ襟＋金のチェーン',
    colors: {
      skin: 0xdfa678, torso: 0x1b2a52, arms: 0x1b2a52, legs: 0x2a2d3a,
      feet: 0x17130e, hair: 0x8a5a20, eyes: 0x2a1a12,
    },
    roughness: 0.60, metalness: 0.08,
    accessories: [
      { kind: 'mane_collar', bone: 'spine_03', color: 0xd9a441, position: [0, 0.22, 0], rotation: [0, 0, 0], scale: [1.05, 1, 0.85] },
      { kind: 'tie', bone: 'spine_03', color: 0xb01e24, position: [0, 0.10, 0.20], rotation: [0.10, 0, 0] },
      { kind: 'chain', bone: 'spine_03', color: 0xd9a520, position: [0, 0.03, 0.19], rotation: [0.15, 0, 0], scale: [1, 1.15, 1] },
    ],
  }),
  bobby_punk: freezeSpec({
    id: 'bobby_punk',
    label: 'ナックル・ボビー',
    description: '赤スカジャン風＋白リストバンド＋頭バンダナ',
    colors: {
      skin: 0xe8b898, torso: 0xc1272d, arms: 0xc1272d, legs: 0x243447,
      feet: 0xf1f1f1, hair: 0x7c2d12, eyes: 0x2a1a12,
    },
    roughness: 0.58, metalness: 0.06,
    accessories: [
      { kind: 'bandana', bone: 'Head', color: 0xf5f5f5, position: [0, 0.12, 0], rotation: [-0.25, 0, 0] },
      { kind: 'wristband', bone: 'lowerarm_l', color: 0xf5f5f5, position: [0, 0.17, 0], rotation: [0, 0, 0] },
      { kind: 'wristband', bone: 'lowerarm_r', color: 0xf5f5f5, position: [0, 0.17, 0], rotation: [0, 0, 0] },
    ],
  }),
  cobra_suit: freezeSpec({
    id: 'cobra_suit',
    label: 'コブラ会',
    description: 'ダークパープルスーツ＋金ネクタイ＋サングラス',
    colors: {
      skin: 0xd9a97e, torso: 0x3b1d5e, arms: 0x3b1d5e, legs: 0x241335,
      feet: 0x120a1e, hair: 0x1c1410, eyes: 0x2a1a12,
    },
    roughness: 0.52, metalness: 0.10,
    accessories: [
      { kind: 'sunglasses', bone: 'Head', color: 0x111111, position: [0, 0.07, 0.10], rotation: [0, 0, 0] },
      { kind: 'tie', bone: 'spine_03', color: 0xd9a520, position: [0, 0.10, 0.20], rotation: [0.10, 0, 0] },
    ],
  }),
  citizen_casual: freezeSpec({
    id: 'citizen_casual',
    label: '市民カジュアル',
    description: '市民ランダム8色バリエーション（pickCitizenOutfit(seed) で配色を選択）',
    colors: {
      skin: 0xe8b898, torso: CITIZEN_CASUAL_PALETTE[0].torso, arms: CITIZEN_CASUAL_PALETTE[0].torso,
      legs: CITIZEN_CASUAL_PALETTE[0].legs, feet: CITIZEN_CASUAL_PALETTE[0].feet,
      hair: 0x3a2a1a, eyes: 0x2a1a12,
    },
    roughness: 0.72, metalness: 0.03,
    accessories: [
      { kind: 'cap', bone: 'Head', color: CITIZEN_CASUAL_PALETTE[0].cap, position: [0, 0.13, 0], rotation: [-0.15, 0, 0] },
    ],
  }),
});

/** プリセット ID の一覧（定義順）。 */
export const OUTFIT_IDS = Object.freeze(Object.keys(OUTFIT_PRESETS));

/**
 * 衣装 ID からプリセット（純データ）を返す純関数。未知の ID では null。
 * 'citizen_casual' はパレット 0 番のベース仕様を返す（配色を変えたい場合は pickCitizenOutfit を使う）。
 */
export function getOutfitSpec(id) {
  if (typeof id !== 'string') return null;
  return OUTFIT_PRESETS[id] || null;
}

function hashSeed(seed) {
  const s = seed === null || seed === undefined ? '0' : String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  // 数値 seed の連続値が偏らないよう最終混合を入れる。
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/**
 * 市民カジュアルの配色を seed から決定的に選ぶ純関数。
 * 同じ seed では常に同じ仕様が返り、返値は applyOutfitToWrestler へそのまま渡せる。
 * citizenIndex（0〜7）と citizenName が付く。
 */
export function pickCitizenOutfit(seed) {
  const base = OUTFIT_PRESETS.citizen_casual;
  const entry = CITIZEN_CASUAL_PALETTE[hashSeed(seed) % CITIZEN_CASUAL_PALETTE.length];
  return {
    ...base,
    citizenIndex: entry.index,
    citizenName: entry.name,
    colors: {
      ...base.colors,
      torso: entry.torso,
      arms: entry.torso,
      legs: entry.legs,
      feet: entry.feet,
    },
    accessories: base.accessories.map((a) => ({ ...a, color: entry.cap })),
  };
}

/**
 * ボーン名 → 配色ゾーンの純関数。
 * 'citizen' などの長袖仕様は colors.arms がゾーン色を持ち、半袖/タンク仕様は null で素肌になる。
 */
export function outfitZoneForBone(boneName, spec) {
  const colors = (spec && spec.colors) || {};
  const sleeved = colors.arms !== null && colors.arms !== undefined;
  switch (boneName) {
    case 'Head':
    case 'neck_01':
    case 'hand_l':
    case 'hand_r':
      return 'skin';
    case 'spine_01':
    case 'spine_02':
    case 'spine_03':
    case 'clavicle_l':
    case 'clavicle_r':
      return 'torso';
    case 'upperarm_l':
    case 'upperarm_r':
    case 'lowerarm_l':
    case 'lowerarm_r':
      return sleeved ? 'arms' : 'skin';
    case 'pelvis':
    case 'thigh_l':
    case 'thigh_r':
    case 'calf_l':
    case 'calf_r':
      return 'legs';
    case 'foot_l':
    case 'foot_r':
    case 'ball_l':
    case 'ball_r':
    case 'ball_leaf_l':
    case 'ball_leaf_r':
      return 'feet';
    default:
      return 'torso';
  }
}

function hexToRgb(hex, out) {
  const h = Number.isFinite(hex) ? hex : 0xffffff;
  out[0] = ((h >> 16) & 0xff) / 255;
  out[1] = ((h >> 8) & 0xff) / 255;
  out[2] = h & 0xff;
  return out;
}

function colorToRgb(color, out) {
  if (color && Number.isFinite(color.r) && Number.isFinite(color.g) && Number.isFinite(color.b)) {
    out[0] = color.r;
    out[1] = color.g;
    out[2] = color.b;
    return out;
  }
  return hexToRgb(color, out);
}

function resolveSpec(outfitId, opts) {
  if (opts && opts.spec && typeof opts.spec === 'object') return opts.spec;
  if (outfitId && typeof outfitId === 'object') return outfitId;
  return getOutfitSpec(outfitId);
}

function sanitizeSpec(spec) {
  if (!spec || typeof spec !== 'object') return null;
  return {
    id: typeof spec.id === 'string' ? spec.id : 'custom',
    colors: spec.colors && typeof spec.colors === 'object' ? spec.colors : {},
    stripes: spec.stripes === true,
    roughness: Number.isFinite(spec.roughness) ? spec.roughness : 0.65,
    metalness: Number.isFinite(spec.metalness) ? spec.metalness : 0.05,
    accessories: Array.isArray(spec.accessories) ? spec.accessories : [],
  };
}

// ---------------------------------------------------------------------------
// 共有ジオメトリ／マテリアルキャッシュ（T 単位・uniforms 単位で束ねる）
// ---------------------------------------------------------------------------

const geometryCacheByT = new WeakMap();
const materialCacheByUniforms = new WeakMap();
const materialCacheNoUniforms = new Map();

function geometryCacheFor(T) {
  let m = geometryCacheByT.get(T);
  if (!m) {
    m = new Map();
    geometryCacheByT.set(T, m);
  }
  return m;
}

function materialCacheFor(uniforms) {
  if (!uniforms) return materialCacheNoUniforms;
  let m = materialCacheByUniforms.get(uniforms);
  if (!m) {
    m = new Map();
    materialCacheByUniforms.set(uniforms, m);
  }
  return m;
}

function sharedBodyMaterial(T, uniforms, spec) {
  const cache = materialCacheFor(uniforms);
  const key = `body:${spec.id}`;
  let mat = cache.get(key);
  if (mat) return mat;
  mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: spec.roughness,
    metalness: spec.metalness,
  });
  if (uniforms) applyWorldV2Painterly(mat, uniforms, { tag: `outfit-${spec.id}`, rimScale: 0.9 });
  cache.set(key, mat);
  return mat;
}

function sharedAccessoryMaterial(T, uniforms, spec, acc) {
  const cache = materialCacheFor(uniforms);
  const metallic = acc.kind === 'champion_belt' || acc.kind === 'belt_buckle' || acc.kind === 'chain';
  const key = `acc:${acc.kind}:${acc.color}`;
  let mat = cache.get(key);
  if (mat) return mat;
  mat = new T.MeshStandardMaterial({
    color: acc.color,
    roughness: metallic ? 0.32 : 0.58,
    metalness: metallic ? 0.72 : 0.05,
    side: T.DoubleSide,
  });
  if (uniforms) applyWorldV2Painterly(mat, uniforms, { tag: `outfit-${spec.id}-${acc.kind}`, rimScale: 0.85 });
  cache.set(key, mat);
  return mat;
}

function buildAccessoryGeometry(T, kind) {
  switch (kind) {
    case 'tie': {
      const g = new T.BoxGeometry(0.050, 0.34, 0.014);
      g.translate(0, -0.16, 0);
      return g;
    }
    case 'belt':
      return new T.TorusGeometry(0.150, 0.024, 8, 26);
    case 'champion_belt':
      return new T.TorusGeometry(0.162, 0.040, 10, 28);
    case 'belt_buckle':
      return new T.BoxGeometry(0.115, 0.075, 0.022);
    case 'wristband':
    case 'wrist_tape':
      return new T.CylinderGeometry(0.052, 0.052, 0.062, 14, 1, true);
    case 'boots':
      return new T.BoxGeometry(0.09, 0.20, 0.15);
    case 'fedora': {
      const pts = [
        new T.Vector2(0.001, 0.108),
        new T.Vector2(0.082, 0.102),
        new T.Vector2(0.104, 0.078),
        new T.Vector2(0.110, 0.045),
        new T.Vector2(0.175, 0.014),
        new T.Vector2(0.190, 0.004),
      ];
      return new T.LatheGeometry(pts, 20);
    }
    case 'cap':
      return new T.SphereGeometry(0.118, 16, 9, 0, Math.PI * 2, 0, Math.PI * 0.52);
    case 'bandana':
      return new T.SphereGeometry(0.122, 16, 9, 0, Math.PI * 2, 0, Math.PI * 0.48);
    case 'sunglasses':
      return new T.BoxGeometry(0.175, 0.046, 0.026);
    case 'mane_collar':
      return new T.ConeGeometry(0.19, 0.16, 12, 1, true);
    case 'trench_hem': {
      const g = new T.ConeGeometry(0.27, 0.26, 18, 1, true);
      g.translate(0, -0.10, 0);
      return g;
    }
    case 'chain':
      return new T.TorusGeometry(0.132, 0.015, 8, 26);
    default:
      return new T.BoxGeometry(0.08, 0.08, 0.08);
  }
}

function sharedAccessoryGeometry(T, kind) {
  const cache = geometryCacheFor(T);
  let geo = cache.get(kind);
  if (!geo) {
    geo = buildAccessoryGeometry(T, kind);
    cache.set(kind, geo);
  }
  return geo;
}

function readVec3(attr, i) {
  if (!attr) return null;
  if (typeof attr.getX === 'function') return [attr.getX(i), attr.getY(i), attr.getZ(i)];
  if (attr.array) {
    const o = i * (attr.itemSize || 3);
    return [attr.array[o], attr.array[o + 1], attr.array[o + 2]];
  }
  return null;
}

function readVec4(attr, i, out) {
  if (!attr) return false;
  if (typeof attr.getX === 'function') {
    out[0] = attr.getX(i); out[1] = attr.getY(i); out[2] = attr.getZ(i); out[3] = attr.getW(i);
    return true;
  }
  if (attr.array) {
    const o = i * (attr.itemSize || 4);
    out[0] = attr.array[o]; out[1] = attr.array[o + 1]; out[2] = attr.array[o + 2]; out[3] = attr.array[o + 3];
    return true;
  }
  return false;
}

/**
 * 衣装をレスラーへ適用する。
 *
 * @param {object} T THREE 名前空間
 * @param {object} wrestlerRoot Manny-25 を含むルート（GLTF scene）
 * @param {string|object} outfitId OUTFIT_PRESETS の ID、または pickCitizenOutfit(seed) の返値などの仕様オブジェクト
 * @param {object} [worldV2Uniforms] createWorldV2Uniforms の返値（省略時は painterly なしで描く）
 * @param {object} [opts] { spec, castShadow=true }
 * @returns {Function} dispose()（冪等）。本体メッシュの配色とアクセサリを元に戻す。
 *   共有ジオメトリ／共有マテリアルは他キャラと共用するため dispose しても破棄しない。
 */
export function applyOutfitToWrestler(T, wrestlerRoot, outfitId, worldV2Uniforms, opts = {}) {
  const spec = sanitizeSpec(resolveSpec(outfitId, opts));
  let done = false;
  const disposers = [];

  const dispose = () => {
    if (done) return;
    done = true;
    for (const fn of disposers) {
      try { fn(); } catch { /* dispose は例外を外へ漏らさない */ }
    }
    disposers.length = 0;
  };

  if (!T || !wrestlerRoot || !spec) {
    dispose.spec = spec;
    dispose.accessoryMeshes = [];
    return dispose;
  }

  // ボーン収集（traverse 優先、欠損は getObjectByName で補う）。
  const boneByName = new Map();
  if (typeof wrestlerRoot.traverse === 'function') {
    wrestlerRoot.traverse((o) => {
      if (o && o.isBone && o.name) boneByName.set(o.name, o);
    });
  }
  if (typeof wrestlerRoot.getObjectByName === 'function') {
    for (const acc of spec.accessories) {
      if (acc && acc.bone && !boneByName.has(acc.bone) && MANNY25_BONE_SET.has(acc.bone)) {
        const found = wrestlerRoot.getObjectByName(acc.bone);
        if (found) boneByName.set(acc.bone, found);
      }
    }
  }

  const colors = spec.colors;
  const skinHex = Number.isFinite(colors.skin) ? colors.skin : 0xe8b898;
  const zoneHex = {
    skin: skinHex,
    torso: Number.isFinite(colors.torso) ? colors.torso : 0xcccccc,
    arms: Number.isFinite(colors.arms) ? colors.arms : skinHex,
    legs: Number.isFinite(colors.legs) ? colors.legs : 0x444444,
    feet: Number.isFinite(colors.feet) ? colors.feet : 0x222222,
  };
  const stripeHex = Number.isFinite(colors.torsoAccent) ? colors.torsoAccent : zoneHex.torso;

  // --- 本体メッシュの頂点カラー配色（クローンしたジオメトリへ焼く） ---
  const meshes = [];
  if (typeof wrestlerRoot.traverse === 'function') {
    wrestlerRoot.traverse((o) => {
      if (o && o.isMesh) meshes.push(o);
    });
  }

  const tmpRgb = [1, 1, 1];
  // ゾーン色は頂点ごとに変換せず、適用前に一度だけ RGB へ落とす（7k 頂点 × 6 体でも軽い）。
  const zoneRgb = {};
  for (const [zone, hex] of Object.entries(zoneHex)) {
    zoneRgb[zone] = colorToRgbSafe(T, hex);
  }
  const stripeRgb = colorToRgbSafe(T, stripeHex);
  const eyesRgb = colorToRgbSafe(T, Number.isFinite(colors.eyes) ? colors.eyes : 0x2a1a12);
  const hairRgb = colorToRgbSafe(T, Number.isFinite(colors.hair) ? colors.hair : 0x3a2a1a);
  const bodyMat = sharedBodyMaterial(T, worldV2Uniforms, spec);
  const castShadow = !(opts && opts.castShadow === false);

  for (const mesh of meshes) {
    const origGeo = mesh.geometry;
    const origMat = mesh.material;
    if (!origGeo || typeof origGeo.clone !== 'function') continue;
    const geo = origGeo.clone();
    const posAttr = geo.attributes && geo.attributes.position;
    const skinIndexAttr = geo.attributes && geo.attributes.skinIndex;
    const skinWeightAttr = geo.attributes && geo.attributes.skinWeight;
    const count = posAttr ? posAttr.count : 0;

    const isEyes = mesh.name === 'Eyes';
    const isBrows = mesh.name === 'Eyebrows' || mesh.name === 'Brows';
    const meshHex = isEyes
      ? (Number.isFinite(colors.eyes) ? colors.eyes : 0x2a1a12)
      : isBrows
        ? (Number.isFinite(colors.hair) ? colors.hair : 0x3a2a1a)
        : null;

    if (count > 0 && typeof T.BufferAttribute === 'function') {
      const colorArr = new Float32Array(count * 3);
      const boneNames = mesh.skeleton && Array.isArray(mesh.skeleton.bones)
        ? mesh.skeleton.bones.map((b) => (b && b.name) || '')
        : null;
      const idx4 = [0, 0, 0, 0];
      const w4 = [0, 0, 0, 0];
      for (let i = 0; i < count; i++) {
        let rgb;
        if (meshHex !== null) {
          rgb = isEyes ? eyesRgb : hairRgb;
        } else {
          let boneName = '';
          if (skinIndexAttr && skinWeightAttr && readVec4(skinIndexAttr, i, idx4) && readVec4(skinWeightAttr, i, w4)) {
            let best = 0;
            for (let k = 1; k < 4; k++) if (w4[k] > w4[best]) best = k;
            const jointIdx = Math.round(idx4[best]);
            boneName = boneNames ? (boneNames[jointIdx] || '') : (MANNY25_BONES[jointIdx] || '');
          }
          const zone = outfitZoneForBone(boneName, spec);
          rgb = zoneRgb[zone] || zoneRgb.torso;
          if (spec.stripes && (zone === 'torso' || zone === 'arms')) {
            const p = readVec3(posAttr, i);
            const band = Math.floor(((p ? p[0] : 0) + 0.5) / 0.09);
            if ((((band % 2) + 2) % 2) !== 0) rgb = stripeRgb;
          }
        }
        tmpRgb[0] = rgb[0]; tmpRgb[1] = rgb[1]; tmpRgb[2] = rgb[2];
        colorArr[i * 3] = tmpRgb[0];
        colorArr[i * 3 + 1] = tmpRgb[1];
        colorArr[i * 3 + 2] = tmpRgb[2];
      }
      geo.setAttribute('color', new T.BufferAttribute(colorArr, 3));
    }

    mesh.geometry = geo;
    mesh.material = bodyMat;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    disposers.push(() => {
      mesh.geometry = origGeo;
      mesh.material = origMat;
      if (geo && typeof geo.dispose === 'function') geo.dispose();
    });
  }

  // --- ボーン親付けアクセサリ ---
  const accessoryMeshes = [];
  let accIndex = 0;
  for (const acc of spec.accessories) {
    if (!acc || typeof acc.kind !== 'string' || typeof acc.bone !== 'string') continue;
    if (!MANNY25_BONE_SET.has(acc.bone)) continue;
    const bone = boneByName.get(acc.bone);
    if (!bone || typeof bone.add !== 'function') continue;
    const geo = sharedAccessoryGeometry(T, acc.kind);
    const mat = sharedAccessoryMaterial(T, worldV2Uniforms, spec, acc);
    const mesh = new T.Mesh(geo, mat);
    mesh.name = `outfit-${spec.id}-${acc.kind}-${accIndex++}`;
    const p = Array.isArray(acc.position) ? acc.position : [0, 0, 0];
    const r = Array.isArray(acc.rotation) ? acc.rotation : [0, 0, 0];
    mesh.position.set(
      Number.isFinite(p[0]) ? p[0] : 0,
      Number.isFinite(p[1]) ? p[1] : 0,
      Number.isFinite(p[2]) ? p[2] : 0,
    );
    mesh.rotation.set(
      Number.isFinite(r[0]) ? r[0] : 0,
      Number.isFinite(r[1]) ? r[1] : 0,
      Number.isFinite(r[2]) ? r[2] : 0,
    );
    if (Array.isArray(acc.scale)) {
      mesh.scale.set(
        Number.isFinite(acc.scale[0]) ? acc.scale[0] : 1,
        Number.isFinite(acc.scale[1]) ? acc.scale[1] : 1,
        Number.isFinite(acc.scale[2]) ? acc.scale[2] : 1,
      );
    }
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    bone.add(mesh);
    accessoryMeshes.push(mesh);
    disposers.push(() => {
      if (typeof mesh.removeFromParent === 'function') mesh.removeFromParent();
      else if (bone && typeof bone.remove === 'function') bone.remove(mesh);
    });
  }

  dispose.spec = spec;
  dispose.accessoryMeshes = accessoryMeshes;
  return dispose;
}

function colorToRgbSafe(T, hex) {
  const out = [1, 1, 1];
  try {
    if (T && typeof T.Color === 'function') {
      const tmp = new T.Color(hex);
      return colorToRgb(tmp, out);
    }
  } catch { /* Fallback below */ }
  return hexToRgb(hex, out);
}
