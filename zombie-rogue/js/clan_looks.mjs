// 拡張クラン（8派閥）＆人間敵の外見ジェネレータ
// Three.js 非依存。返すのは色とパーツ名だけのレシピで、3D組み立ては char_visuals.mjs が行う。
//
// 出力フィールドは統合側（char_visuals.applyLook）がそのまま参照する。

export const SKIN_TONES = Object.freeze([0xf0d5bd, 0xe6bfa0, 0xcf9c74, 0xa9754c, 0x7d5236]);
export const HAIR_STYLES = Object.freeze(['bald', 'mohawk', 'spiky', 'long', 'ponytail', 'hood', 'helmet']);
export const HAIR_COLORS = Object.freeze([0x1b1512, 0x3a2a1c, 0x6b4a2a, 0xb08d57, 0xd9d4cc, 0x8a2b2b, 0x4a5568]);
export const BEARD_STYLES = Object.freeze(['none', 'stubble', 'goatee', 'mustache', 'full_beard']);
export const ACCESSORIES = Object.freeze(['none', 'eyepatch', 'goggles', 'bandana', 'gasmask', 'scar', 'horns']);
export const OUTFIT_STYLES = Object.freeze(['rags', 'leather', 'chainmail', 'scrap_plate', 'tactical', 'knight_armor']);
export const CAPE_STYLES = Object.freeze(['none', 'tattered', 'clan_banner', 'fur_cape', 'hooded_cloak']);

export const EXTENDED_CLANS = Object.freeze({
  iron_fang: {
    id: 'iron_fang',
    name: '鉄牙団',
    blurb: '赤・モヒカン＆トゲ鎧系',
    primaryColor: 0xd94b38,
    accentColor: 0x2a2320,
    armorVisual: 0.5,
    weights: {
      hairStyle: { mohawk: 4, spiky: 2, bald: 1 },
      beard: { stubble: 2, goatee: 1.5, mustache: 1, none: 1 },
      accessory: { scar: 2.5, eyepatch: 1, none: 1 },
      outfit: { leather: 2, scrap_plate: 2, rags: 1 },
      cape: { tattered: 2, none: 1, clan_banner: 0.8 },
    },
  },
  night_crow: {
    id: 'night_crow',
    name: '夜鴉組',
    blurb: '紫紺・フード＆隠密マント系',
    primaryColor: 0x5c4b8a,
    accentColor: 0x241c38,
    armorVisual: 0.15,
    weights: {
      hairStyle: { hood: 5, long: 1.2, bald: 0.5 },
      beard: { none: 2.5, stubble: 1 },
      accessory: { none: 2, eyepatch: 1.5, bandana: 1 },
      outfit: { rags: 2, leather: 2, chainmail: 0.6 },
      cape: { hooded_cloak: 4, tattered: 1.5, none: 0.6 },
    },
  },
  scrap_dogs: {
    id: 'scrap_dogs',
    name: '廃鉄犬',
    blurb: '黄土・ゴーグル＆廃材プレート系',
    primaryColor: 0xd4a438,
    accentColor: 0x4a3a1a,
    armorVisual: 0.75,
    weights: {
      hairStyle: { bald: 2, spiky: 1.5, mohawk: 1 },
      beard: { stubble: 2, mustache: 1.5, full_beard: 1 },
      accessory: { goggles: 4, none: 1 },
      outfit: { scrap_plate: 3.5, leather: 1.5, rags: 1 },
      cape: { tattered: 1.2, none: 1.5 },
    },
  },
  crimson_lotus: {
    id: 'crimson_lotus',
    name: '紅蓮衆',
    blurb: '深紅・侍風＆ポニーテール＆陣羽織マント系',
    primaryColor: 0x9e1f2e,
    accentColor: 0xd9a441,
    armorVisual: 0.4,
    weights: {
      hairStyle: { ponytail: 4, long: 2, bald: 1 },
      beard: { none: 2, goatee: 1.5, mustache: 1 },
      accessory: { scar: 1.5, bandana: 1, none: 2 },
      outfit: { leather: 2, chainmail: 1.5, tactical: 1 },
      cape: { clan_banner: 4, tattered: 1, none: 0.5 },
    },
  },
  frost_wolf: {
    id: 'frost_wolf',
    name: '氷狼団',
    blurb: '氷青・毛皮マント＆ヒゲ豪傑系',
    primaryColor: 0x7fb8d6,
    accentColor: 0xe8f1f5,
    armorVisual: 0.55,
    weights: {
      hairStyle: { long: 3, spiky: 2, bald: 1 },
      beard: { full_beard: 3.5, mustache: 1.5, none: 0.5 },
      accessory: { scar: 2, none: 1.5, goggles: 0.8 },
      outfit: { leather: 2, chainmail: 1.5, scrap_plate: 1 },
      cape: { fur_cape: 4.5, tattered: 1 },
    },
  },
  sand_vipers: {
    id: 'sand_vipers',
    name: '砂塵の牙',
    blurb: '砂金・バンダナマスク＆軽装盗賊系',
    primaryColor: 0xc9a45c,
    accentColor: 0x6b4b25,
    armorVisual: 0.3,
    weights: {
      hairStyle: { bald: 2.5, spiky: 1.5, hood: 1.5 },
      beard: { stubble: 2, none: 1.5 },
      accessory: { bandana: 5, goggles: 1.5, none: 1 },
      outfit: { rags: 2.5, leather: 2, tactical: 0.8 },
      cape: { tattered: 2, none: 2 },
    },
  },
  black_steel: {
    id: 'black_steel',
    name: '黒鋼騎士団',
    blurb: '黒鉄・フルヘルム＆重装鎧＆大マント系',
    primaryColor: 0x2f353b,
    accentColor: 0x8d96a1,
    armorVisual: 0.95,
    weights: {
      hairStyle: { helmet: 6, bald: 0.5 },
      beard: { none: 2, full_beard: 1, mustache: 0.8 },
      accessory: { gasmask: 2, none: 1.5, goggles: 1 },
      outfit: { knight_armor: 4.5, tactical: 1.5, chainmail: 1 },
      cape: { clan_banner: 3, none: 1, hooded_cloak: 0.8 },
    },
  },
  dusk_cult: {
    id: 'dusk_cult',
    name: '黄昏教団',
    blurb: '深緑＆金・ガスマスク＆ローブマント系',
    primaryColor: 0x24452f,
    accentColor: 0xd6b25a,
    armorVisual: 0.35,
    weights: {
      hairStyle: { hood: 4, bald: 1, long: 1 },
      beard: { none: 2.5, stubble: 1 },
      accessory: { gasmask: 4, none: 1, scar: 1 },
      outfit: { rags: 2, chainmail: 1.5, leather: 1 },
      cape: { hooded_cloak: 4.5, clan_banner: 1 },
    },
  },
});

export const EXTENDED_CLAN_IDS = Object.freeze(Object.keys(EXTENDED_CLANS));

const ROLE_DEFS = Object.freeze({
  bandit: {
    name: '山賊',
    bias: {},
  },
  thief: {
    name: '盗賊',
    bias: {
      hairStyle: { hood: 3, bald: 0.6, helmet: 0.15 },
      beard: { none: 1.6, full_beard: 0.4 },
      accessory: { bandana: 2.5, eyepatch: 1.5, goggles: 1.2, gasmask: 0.2 },
      outfit: { rags: 2, leather: 1.5, tactical: 0.2, knight_armor: 0.05 },
      cape: { tattered: 2, hooded_cloak: 2, clan_banner: 0.6 },
    },
  },
  robber: {
    name: '武装強盗',
    bias: {
      hairStyle: { helmet: 3, bald: 1, hood: 0.4 },
      beard: { full_beard: 1.5, mustache: 1.4, none: 0.8 },
      accessory: { gasmask: 3, goggles: 1.5, none: 0.6 },
      outfit: { tactical: 2.2, knight_armor: 2, scrap_plate: 1.5, rags: 0.15 },
      cape: { clan_banner: 1.5, none: 1.2, hooded_cloak: 0.4 },
    },
  },
});

const HEAVY_OUTFITS = Object.freeze(['scrap_plate', 'tactical', 'knight_armor']);

const HAIR_LABELS = {
  bald: '坊主', mohawk: 'モヒカン', spiky: 'ツンツン髪', long: '長髪', ponytail: 'ポニーテール',
  hood: 'フード', helmet: 'フルヘルム',
};
const BEARD_LABELS = {
  none: 'ヒゲなし', stubble: '無精ヒゲ', goatee: 'ヤギヒゲ', mustache: '口ヒゲ', full_beard: 'ふさふさのヒゲ',
};
const ACCESSORY_LABELS = {
  none: '素顔', eyepatch: '眼帯', goggles: 'ゴーグル', bandana: 'バンダナ', gasmask: 'ガスマスク',
  scar: '顔の傷', horns: '角飾り',
};
const OUTFIT_LABELS = {
  rags: 'ボロ服', leather: '革装束', chainmail: '鎖帷子', scrap_plate: '廃材プレート',
  tactical: 'タクティカル', knight_armor: '重装鎧',
};
const CAPE_LABELS = {
  none: 'マントなし', tattered: 'ボロマント', clan_banner: 'クラン大マント', fur_cape: '毛皮マント',
  hooded_cloak: 'フード付きローブ',
};

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(Math.max(n, 0), 1 - Number.EPSILON);
}

function pickWeighted(table, bias, rng, fallback) {
  const items = Object.entries(table ?? {})
    .map(([value, weight]) => ({ value, weight: weight * (bias?.[value] ?? 1) }))
    .filter((item) => item.weight > 0);
  if (!items.length) return fallback;

  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = clamp01(rng()) * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll < 0) return item.value;
  }
  return items[items.length - 1].value;
}

function pickUniform(list, rng, fallback) {
  const index = Math.floor(clamp01(rng()) * list.length);
  return list[Math.min(index, list.length - 1)] ?? fallback;
}

export function rollExtendedClan(rng = Math.random) {
  return pickUniform(EXTENDED_CLAN_IDS, rng, EXTENDED_CLAN_IDS[0]);
}

export function rollHumanLook(clanId, variant = 'bandit', rng = Math.random) {
  const clan = EXTENDED_CLANS[clanId] ?? EXTENDED_CLANS.iron_fang;
  const role = ROLE_DEFS[variant] ?? ROLE_DEFS.bandit;
  const bias = role.bias;

  // 既定では全パーツに薄く重みを置き、クラン好みの値だけ厚くする
  const weightTable = (catalog, preferred, fallbackWeight = 0.3) => {
    const table = {};
    for (const value of catalog) table[value] = preferred?.[value] ?? fallbackWeight;
    return table;
  };

  const hairStyle = pickWeighted(weightTable(HAIR_STYLES, clan.weights.hairStyle), bias.hairStyle, rng, 'bald');
  const hairColor = pickUniform(HAIR_COLORS, rng, HAIR_COLORS[0]);
  const beard = pickWeighted(weightTable(BEARD_STYLES, clan.weights.beard), bias.beard, rng, 'none');
  const accessory = pickWeighted(weightTable(ACCESSORIES, clan.weights.accessory), bias.accessory, rng, 'none');
  const outfit = pickWeighted(weightTable(OUTFIT_STYLES, clan.weights.outfit), bias.outfit, rng, 'rags');
  const cape = pickWeighted(weightTable(CAPE_STYLES, clan.weights.cape), bias.cape, rng, 'none');
  const skinTone = pickUniform(SKIN_TONES, rng, SKIN_TONES[0]);

  // 重装系の服は必ず装甲パーツ付き。軽装でもクランの気風で追加装甲が出ることがある
  const armorVisual = HEAVY_OUTFITS.includes(outfit) || clamp01(rng()) < clan.armorVisual * 0.5;

  const label = `${clan.name}の${role.name}（${HAIR_LABELS[hairStyle]}／${ACCESSORY_LABELS[accessory]}／${OUTFIT_LABELS[outfit]}／${CAPE_LABELS[cape]}）`;

  return {
    clanId: clan.id,
    clanName: clan.name,
    primaryColor: clan.primaryColor,
    accentColor: clan.accentColor,
    skinTone,
    hairStyle,
    hairColor,
    beard,
    accessory,
    outfit,
    cape,
    armorVisual,
    label,
  };
}

export const LOOK_LABEL_TABLES = Object.freeze({
  hairStyle: HAIR_LABELS,
  beard: BEARD_LABELS,
  accessory: ACCESSORY_LABELS,
  outfit: OUTFIT_LABELS,
  cape: CAPE_LABELS,
});
