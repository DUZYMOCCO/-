// 軽量ローポリ人型造形ビルダー：顔・髪・服・手足のパーツ設計図を返す
// 正面 = -z 方向 / Y-up / 総身長 ≈ 1.72m。Three.js 非依存（描画は char_visuals.mjs 側）。
//
// 出力はそのまま InstancedMesh / 箱の集合に流せる形：
//   { w, h, d, x, y, z, rx, ry, rz, color, emissive?, tag }

export const EXPRESSION_TYPES = Object.freeze(['calm', 'fierce', 'smirk', 'tired', 'stoic']);

export const HUMAN_PART_BUDGET = Object.freeze({
  maxHeadParts: 26,
  maxBodyParts: 20,
  maxLimbParts: 12,
});

// 表情ごとの眉・口の姿勢（テストで「明確な差」を担保できるよう全種で別値）
const EXPRESSION_POSE = Object.freeze({
  calm:   { browRz: 0.02,  browLift: 0,      mouthW: 0.090, mouthY: 1.505, mouthRz: 0.00, mouthShift: 0 },
  fierce: { browRz: -0.26, browLift: -0.010, mouthW: 0.105, mouthY: 1.500, mouthRz: -0.03, mouthShift: 0 },
  smirk:  { browRz: 0.16,  browLift: 0.008,  mouthW: 0.100, mouthY: 1.508, mouthRz: 0.05, mouthShift: 0.02 },
  tired:  { browRz: 0.20,  browLift: -0.012, mouthW: 0.085, mouthY: 1.500, mouthRz: 0.01, mouthShift: 0 },
  stoic:  { browRz: -0.08, browLift: 0,      mouthW: 0.095, mouthY: 1.505, mouthRz: 0.00, mouthShift: 0 },
});

const ROLE_EXPRESSION_WEIGHTS = Object.freeze({
  bandit:   { calm: 1,   fierce: 2.4, smirk: 1.6, tired: 1,   stoic: 1 },
  thief:    { calm: 1,   fierce: 1,   smirk: 2.6, tired: 1.2, stoic: 0.9 },
  robber:   { calm: 0.4, fierce: 4,   smirk: 0.8, tired: 1,   stoic: 3 },
  ordinary: { calm: 3.2, fierce: 0.4, smirk: 2,   tired: 1.2, stoic: 1 },
  friendly: { calm: 3.6, fierce: 0.2, smirk: 2.6, tired: 0.8, stoic: 0.6 },
});

// 衣装ごとの配色（クラン色とは別に、布・鎧のベース色を持つ）
const OUTFIT_COLORS = Object.freeze({
  rags:        0x6b6552,
  leather:     0x6b4428,
  chainmail:   0x8b959e,
  scrap_plate: 0x6e736d,
  tactical:    0x2c353a,
  knight_armor: 0x3b444d,
  civilian:    0x7d8a6a,
  trader:      0x8a6d62,
});

const SKIN_FALLBACK = 0xe6bfa0;
const HAIR_FALLBACK = 0x3a2a1c;
const PRIMARY_FALLBACK = 0x6b6552;
const ACCENT_FALLBACK = 0xd94b38;
const PANTS_COLOR = 0x3a3a33;
const BOOT_COLOR = 0x2a2723;
const EYE_WHITE = 0xf3efe6;
const PUPIL_COLOR = 0x241f1b;
const MOUTH_COLOR = 0x6b3a3a;

const HAIR_STYLES = new Set(['bald', 'mohawk', 'spiky', 'long', 'ponytail', 'hood', 'helmet', 'short', 'bob', 'hat']);
const OUTFITS = new Set(Object.keys(OUTFIT_COLORS));
const HEAVY_OUTFITS = new Set(['scrap_plate', 'knight_armor', 'tactical']);
const ACCESSORIES = new Set(['none', 'eyepatch', 'goggles', 'bandana', 'gasmask', 'scar', 'horns']);
const BEARDS = new Set(['none', 'stubble', 'goatee', 'mustache', 'full_beard']);

function finite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function rgb(value, fallback) {
  return Math.max(0, Math.min(0xffffff, Math.round(finite(value, fallback))));
}

function clamp01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(Math.max(n, 0), 1 - Number.EPSILON);
}

function shade(color, factor) {
  const c = Math.max(0, Math.min(0xffffff, Math.round(finite(color, 0))));
  const r = Math.min(255, Math.round(((c >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((c >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((c & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}

function cheekTint(skin) {
  const r = (skin >> 16) & 0xff;
  const g = (skin >> 8) & 0xff;
  const b = skin & 0xff;
  // 肌の明るさをほぼ保ち、色相だけを少し赤みへ寄せる。
  return (Math.round(r + (255 - r) * 0.16) << 16) | (Math.round(g * 0.965) << 8) | Math.round(b * 0.95);
}

function part(w, h, d, x, y, z, color, tag, extra = {}) {
  return {
    w, h, d, x, y, z,
    rx: finite(extra.rx, 0),
    ry: finite(extra.ry, 0),
    rz: finite(extra.rz, 0),
    color,
    tag,
    ...(extra.emissive !== undefined ? { emissive: extra.emissive } : {}),
  };
}

export function pickExpression(look, role = 'bandit', rng = Math.random) {
  const weights = Object.hasOwn(ROLE_EXPRESSION_WEIGHTS, role)
    ? ROLE_EXPRESSION_WEIGHTS[role] : ROLE_EXPRESSION_WEIGHTS.bandit;
  const total = EXPRESSION_TYPES.reduce((sum, id) => sum + weights[id], 0);
  let roll = clamp01(rng()) * total;
  for (const id of EXPRESSION_TYPES) {
    roll -= weights[id];
    if (roll < 0) return id;
  }
  return EXPRESSION_TYPES[EXPRESSION_TYPES.length - 1];
}

// ── 頭部パーツ ─────────────────────────────────────────

function buildHair(look, palette) {
  const style = HAIR_STYLES.has(look.hairStyle) ? look.hairStyle : 'short';
  const { hair, primary, accent } = palette;
  const parts = [];

  switch (style) {
    case 'bald':
      break;
    case 'mohawk':
      parts.push(part(0.09, 0.105, 0.31, 0, 1.76, 0, hair, 'hair-crest'));
      parts.push(part(0.065, 0.073, 0.045, 0, 1.72, -0.15, shade(hair, 1.15), 'hair-front'));
      parts.push(part(0.072, 0.12, 0.045, 0, 1.68, 0.15, hair, 'hair-back'));
      break;
    case 'spiky':
      parts.push(part(0.31, 0.07, 0.31, 0, 1.74, 0, hair, 'hair-top'));
      parts.push(part(0.09, 0.11, 0.09, -0.09, 1.79, -0.04, hair, 'hair-spike', { rz: 0.35 }));
      parts.push(part(0.09, 0.12, 0.09, 0.02, 1.80, -0.06, hair, 'hair-spike', { rx: -0.2 }));
      parts.push(part(0.09, 0.11, 0.09, 0.10, 1.79, 0.02, hair, 'hair-spike', { rz: -0.35 }));
      parts.push(part(0.13, 0.045, 0.055, 0.04, 1.711, -0.15, shade(hair, 1.12), 'hair-front', { rz: -0.16 }));
      parts.push(part(0.23, 0.085, 0.05, 0, 1.686, 0.15, hair, 'hair-back'));
      for (const side of [-1, 1]) {
        parts.push(part(0.05, 0.065, 0.11, side * 0.15, 1.686, 0.02, hair, 'hair-side'));
      }
      break;
    case 'long':
      parts.push(part(0.31, 0.06, 0.31, 0, 1.735, 0, hair, 'hair-top'));
      parts.push(part(0.32, 0.30, 0.07, 0, 1.58, 0.17, hair, 'hair-back'));
      parts.push(part(0.06, 0.28, 0.12, -0.17, 1.57, 0.08, hair, 'hair-side'));
      parts.push(part(0.06, 0.28, 0.12, 0.17, 1.57, 0.08, hair, 'hair-side'));
      parts.push(part(0.20, 0.046, 0.06, -0.045, 1.712, -0.154, shade(hair, 1.12), 'hair-front', { rz: 0.13 }));
      break;
    case 'ponytail':
      parts.push(part(0.31, 0.06, 0.31, 0, 1.735, 0, hair, 'hair-top'));
      parts.push(part(0.10, 0.10, 0.10, 0, 1.62, 0.19, accent, 'hair-tie'));
      parts.push(part(0.10, 0.30, 0.10, 0, 1.44, 0.24, hair, 'hair-tail', { rx: 0.25 }));
      parts.push(part(0.26, 0.11, 0.06, 0, 1.664, 0.15, hair, 'hair-back'));
      for (const side of [-1, 1]) {
        parts.push(part(0.045, 0.085, 0.16, side * 0.15, 1.67, 0.02, hair, 'hair-side'));
      }
      parts.push(part(0.24, 0.035, 0.05, 0, 1.721, -0.15, shade(hair, 1.12), 'hair-front'));
      break;
    case 'hood':
      parts.push(part(0.34, 0.10, 0.34, 0, 1.745, 0, primary, 'hood-top'));
      parts.push(part(0.34, 0.30, 0.09, 0, 1.60, 0.18, primary, 'hood-back'));
      parts.push(part(0.07, 0.30, 0.30, -0.19, 1.60, 0.02, primary, 'hood-side'));
      parts.push(part(0.07, 0.30, 0.30, 0.19, 1.60, 0.02, primary, 'hood-side'));
      break;
    case 'helmet':
      parts.push(part(0.34, 0.095, 0.35, 0, 1.73, 0, 0x3b444c, 'helmet-dome'));
      parts.push(part(0.36, 0.028, 0.055, 0, 1.691, -0.155, accent, 'helmet-brim'));
      parts.push(part(0.34, 0.20, 0.07, 0, 1.60, 0.15, 0x303840, 'helmet-back'));
      for (const side of [-1, 1]) {
        parts.push(part(0.055, 0.18, 0.29, side * 0.155, 1.61, 0, 0x3b444c, 'helmet-side'));
      }
      if (look.accessory !== 'gasmask') {
        parts.push(part(0.03, 0.10, 0.045, 0, 1.64, -0.175, accent, 'helmet-nose-guard'));
      }
      break;
    case 'hat':
      parts.push(part(0.44, 0.04, 0.44, 0, 1.70, 0, shade(0x5c4938, 1), 'hat-brim'));
      parts.push(part(0.28, 0.12, 0.28, 0, 1.77, 0, shade(0x5c4938, 1.1), 'hat-crown'));
      parts.push(part(0.30, 0.04, 0.30, 0, 1.72, 0, accent, 'hat-band'));
      parts.push(part(0.28, 0.075, 0.05, 0, 1.66, 0.15, hair, 'hair-back'));
      break;
    case 'bob':
      parts.push(part(0.32, 0.07, 0.32, 0, 1.735, 0, hair, 'hair-top'));
      parts.push(part(0.33, 0.20, 0.10, 0, 1.62, 0.16, hair, 'hair-back'));
      parts.push(part(0.06, 0.20, 0.16, -0.17, 1.63, 0.06, hair, 'hair-side'));
      parts.push(part(0.06, 0.20, 0.16, 0.17, 1.63, 0.06, hair, 'hair-side'));
      parts.push(part(0.26, 0.043, 0.06, 0.012, 1.709, -0.155, shade(hair, 1.12), 'hair-front', { rz: -0.08 }));
      break;
    default: // short
      parts.push(part(0.31, 0.06, 0.31, 0, 1.735, 0, hair, 'hair-top'));
      parts.push(part(0.31, 0.12, 0.05, 0, 1.65, 0.15, hair, 'hair-back'));
      parts.push(part(0.05, 0.12, 0.10, -0.165, 1.66, 0.05, hair, 'hair-side'));
      parts.push(part(0.05, 0.12, 0.10, 0.165, 1.66, 0.05, hair, 'hair-side'));
      parts.push(part(0.24, 0.038, 0.06, -0.015, 1.711, -0.15, shade(hair, 1.12), 'hair-front', { rz: 0.08 }));
      break;
  }
  return parts;
}

function buildBeard(beard, hair) {
  switch (beard) {
    case 'stubble':
      return [part(0.24, 0.07, 0.04, 0, 1.46, -0.15, shade(hair, 0.85), 'beard')];
    case 'goatee':
      return [part(0.09, 0.12, 0.05, 0, 1.45, -0.16, hair, 'beard')];
    case 'mustache':
      return [part(0.14, 0.035, 0.04, 0, 1.482, -0.165, hair, 'beard')];
    case 'full_beard':
      return [
        part(0.27, 0.12, 0.05, 0, 1.455, -0.155, hair, 'beard'),
        part(0.18, 0.14, 0.05, 0, 1.365, -0.145, hair, 'beard'),
      ];
    default:
      return [];
  }
}

function buildAccessory(accessory, palette) {
  const { accent } = palette;
  switch (accessory) {
    case 'gasmask':
      return [
        part(0.22, 0.20, 0.10, 0, 1.50, -0.185, 0x262c28, 'gasmask'),
        part(0.08, 0.08, 0.08, -0.10, 1.45, -0.217, 0x4b564e, 'gasmask-filter'),
        part(0.08, 0.08, 0.08, 0.10, 1.45, -0.217, 0x4b564e, 'gasmask-filter'),
        part(0.16, 0.06, 0.04, 0, 1.585, -0.232, 0x9ef06a, 'lens', { emissive: 0x245512 }),
      ];
    case 'goggles':
      return [
        part(0.30, 0.045, 0.04, 0, 1.615, -0.17, 0x2c3238, 'goggles'),
        part(0.08, 0.07, 0.05, -0.07, 1.605, -0.175, 0x6ce5ff, 'lens', { emissive: 0x185870 }),
        part(0.08, 0.07, 0.05, 0.07, 1.605, -0.175, 0x6ce5ff, 'lens', { emissive: 0x185870 }),
      ];
    case 'eyepatch':
      return [
        part(0.09, 0.07, 0.04, -0.075, 1.61, -0.165, 0x141414, 'eyepatch'),
        part(0.30, 0.025, 0.31, 0, 1.665, 0, 0x141414, 'eyepatch-strap', { rz: -0.18 }),
      ];
    case 'bandana':
      return [
        part(0.317, 0.028, 0.336, 0, 1.706, -0.004, accent, 'bandana'),
        part(0.075, 0.047, 0.068, 0.085, 1.704, 0.169, shade(accent, 0.88), 'bandana-knot', { rz: -0.23 }),
      ];
    case 'scar':
      return [part(0.025, 0.16, 0.03, -0.09, 1.57, -0.16, 0xa83030, 'scar', { rz: 0.35 })];
    case 'horns':
      return [
        part(0.05, 0.18, 0.05, -0.13, 1.76, -0.03, 0xe8dcc4, 'horn', { rz: 0.4 }),
        part(0.05, 0.18, 0.05, 0.13, 1.76, -0.03, 0xe8dcc4, 'horn', { rz: -0.4 }),
      ];
    default:
      return [];
  }
}

function buildHead(look, palette, expression) {
  const { skin, hair } = palette;
  const pose = EXPRESSION_POSE[expression] ?? EXPRESSION_POSE.calm;
  const head = [part(0.30, 0.30, 0.30, 0, 1.57, 0, skin, 'head')];

  const masked = look.accessory === 'gasmask';
  if (!masked) {
    for (const side of [-1, 1]) {
      head.push(part(0.065, 0.05, 0.02, side * 0.072, 1.615, -0.152, EYE_WHITE, 'eye'));
      head.push(part(0.032, 0.034, 0.018, side * 0.07, 1.612, -0.164, PUPIL_COLOR, 'pupil'));
      head.push(part(0.075, 0.018, 0.02, side * 0.075, 1.665 + pose.browLift,
        -0.153, hair, 'brow', { rz: -side * pose.browRz }));
    }
    head.push(part(0.055, 0.07, 0.05, 0, 1.565, -0.165, shade(skin, 0.82), 'nose'));
    head.push(part(pose.mouthW, 0.022, 0.02,
      pose.mouthShift, pose.mouthY, -0.156, MOUTH_COLOR, 'mouth', { rz: pose.mouthRz }));
    const tint = cheekTint(skin);
    for (const side of [-1, 1]) {
      head.push(part(0.05, 0.03, 0.018, side * 0.11, 1.545, -0.156, tint, 'cheek'));
    }
  }

  const covered = look.hairStyle === 'helmet' || look.hairStyle === 'hood';
  if (!covered) {
    for (const side of [-1, 1]) {
      head.push(part(0.03, 0.07, 0.05, side * 0.16, 1.57, 0.005, skin, 'ear'));
    }
  }

  head.push(...buildHair(look, palette));
  if (!masked) head.push(...buildBeard(BEARDS.has(look.beard) ? look.beard : 'none', hair));
  head.push(...buildAccessory(ACCESSORIES.has(look.accessory) ? look.accessory : 'none', palette));

  return head;
}

// ── 胴体衣装 ─────────────────────────────────────────

function capeColor(cape, palette) {
  switch (cape) {
    case 'clan_banner': return palette.accent;
    case 'fur_cape': return 0xd8cfc2;
    case 'tattered': return palette.primary;
    case 'hooded_cloak': return palette.primary;
    default: return null;
  }
}

function buildBody(look, palette) {
  const { primary, accent } = palette;
  const outfitId = OUTFITS.has(look.outfit) ? look.outfit : 'civilian';
  const cloth = OUTFIT_COLORS[outfitId];
  const body = [];

  body.push(part(0.46, 0.56, 0.26, 0, 1.10, 0, cloth, 'torso'));
  body.push(part(0.16, 0.10, 0.16, 0, 1.42, 0, palette.skin, 'neck'));
  body.push(part(0.092, 0.067, 0.058, 0, 1.415, -0.077, shade(palette.skin, 0.88), 'throat'));
  body.push(part(0.28, 0.052, 0.268, 0, 1.368, 0, accent, 'collar'));

  if (outfitId === 'scrap_plate') {
    body.push(part(0.24, 0.32, 0.09, -0.083, 1.17, -0.15, shade(cloth, 1.25), 'chest-plate', { rz: 0.15 }));
    body.push(part(0.18, 0.21, 0.075, 0.12, 1.10, -0.156, primary, 'chest-plate', { rz: -0.12 }));
    body.push(part(0.19, 0.13, 0.30, -0.275, 1.32, 0, accent, 'shoulder-pad'));
  } else if (outfitId === 'tactical') {
    body.push(part(0.35, 0.35, 0.08, 0, 1.135, -0.155, shade(cloth, 1.35), 'vest'));
    for (const x of [-0.105, 0, 0.105]) {
      body.push(part(0.083, 0.115, 0.07, x, 1.05, -0.197, primary, 'vest-pouch'));
    }
  } else if (outfitId === 'knight_armor') {
    body.push(part(0.42, 0.34, 0.09, 0, 1.16, -0.15, shade(cloth, 1.25), 'chest-plate'));
    body.push(part(0.40, 0.12, 0.10, 0, 0.94, -0.15, shade(cloth, 0.9), 'chest-plate'));
    body.push(part(0.095, 0.115, 0.025, 0, 1.21, -0.202, primary, 'crest'));
    for (const side of [-1, 1]) {
      body.push(part(0.19, 0.16, 0.30, side * 0.28, 1.32, 0, accent, 'shoulder-pad', { rz: -side * 0.18 }));
    }
  } else if (outfitId === 'chainmail') {
    body.push(part(0.42, 0.40, 0.08, 0, 1.12, -0.145, shade(cloth, 0.92), 'mail-overlay'));
    for (const y of [1.04, 1.14, 1.24]) {
      body.push(part(0.36, 0.026, 0.028, 0, y, -0.183, shade(cloth, 1.12), 'mail-row'));
    }
  } else if (outfitId === 'rags') {
    body.push(part(0.30, 0.10, 0.085, 0, 1.32, -0.125, primary, 'scarf'));
    body.push(part(0.12, 0.35, 0.055, -0.075, 1.14, -0.15, shade(cloth, 1.18), 'wrap', { rz: -0.38 }));
    body.push(part(0.14, 0.10, 0.04, 0.14, 0.995, -0.135, accent, 'patch', { rz: 0.18 }));
  } else {
    const leather = outfitId === 'leather';
    for (const side of [-1, 1]) {
      body.push(part(0.15, 0.38, 0.055, side * 0.10, 1.13, -0.145, shade(cloth, 0.88), leather ? 'vest' : 'jacket'));
      if (leather) body.push(part(0.07, 0.15, 0.055, side * 0.08, 1.29, -0.169, primary, 'lapel', { rz: -side * 0.35 }));
    }
    if (!leather) body.push(part(0.037, 0.36, 0.035, 0, 1.13, -0.142, primary, 'jacket-trim'));
  }

  body.push(part(0.48, 0.07, 0.28, 0, 0.865, 0, shade(cloth, 0.55), 'belt'));
  body.push(part(0.08, 0.06, 0.04, 0, 0.865, -0.155, accent, 'buckle'));
  body.push(part(0.10, 0.13, 0.09, 0.20, 0.85, -0.10, shade(0x6b4428, 0.9), 'pouch'));

  if (outfitId === 'trader') {
    const packZ = capeColor(look.cape, palette) !== null ? 0.23 : 0.19;
    body.push(part(0.32, 0.37, 0.16, 0, 1.14, packZ, 0x654028, 'backpack'));
    body.push(part(0.27, 0.095, 0.05, 0, 1.25, packZ + 0.072, primary, 'pack-flap'));
    for (const side of [-1, 1]) {
      body.push(part(0.045, 0.37, 0.035, side * 0.14, 1.16, -0.18, accent, 'pack-strap'));
    }
  }
  if (look.armorVisual === true && !HEAVY_OUTFITS.has(outfitId)) {
    body.push(part(0.125, 0.09, 0.21, 0.27, 1.315, 0, shade(primary, 0.85), 'shoulder-pad'));
  }

  const cape = look.cape;
  const capeTint = capeColor(cape, palette);
  if (capeTint !== null) {
    body.push(part(0.46, 0.62, 0.05, 0, 1.06, 0.17, capeTint, 'cape'));
    if (cape === 'clan_banner' || cape === 'fur_cape') {
      body.push(part(0.30, 0.14, 0.06, 0, 1.36, 0.18, accent, 'cape-mantle'));
    }
  }
  if (look.hairStyle === 'hood') {
    body.push(part(0.40, 0.14, 0.30, 0, 1.35, 0.03, primary, 'cowl'));
  }

  return body;
}

// ── 腕・脚 ────────────────────────────────────────────

function buildLimb(side, outfitId, palette) {
  const heavy = HEAVY_OUTFITS.has(outfitId);
  const gloveColor = heavy ? 0x3b444c : shade(palette.skin, 0.9);
  const bootColor = heavy ? 0x2f353b : BOOT_COLOR;
  const armX = side * 0.284; // 胴へ16mm差し込み、肩の回転余裕を確保する。

  const arm = [
    part(0.14, 0.56, 0.15, armX, 1.02, 0, outfitId === 'rags' ? palette.skin : OUTFIT_COLORS[outfitId], 'arm'),
    part(0.15, 0.06, 0.17, armX, 0.755, 0, palette.accent, 'cuff'),
    part(0.11, 0.10, 0.13, armX, 0.685, 0, gloveColor, heavy ? 'gauntlet' : 'glove'),
  ];
  const leg = [
    // 足元を動かさず、脚の上端を腰の内側へ70mm差し込む。
    part(0.17, 0.86, 0.19, side * 0.115, 0.46, 0, PANTS_COLOR, 'leg'),
    heavy
      ? part(0.16, 0.10, 0.04, side * 0.115, 0.45, -0.098, palette.accent, 'knee-pad')
      : part(0.186, 0.043, 0.211, side * 0.115, 0.155, -0.009, shade(bootColor, 1.35), 'boot-cuff'),
    part(0.19, 0.16, 0.25, side * 0.115, 0.08, -0.02, bootColor, 'boot'),
  ];
  return { arm, leg };
}

function buildLimbs(outfitId, palette) {
  const left = buildLimb(-1, outfitId, palette);
  const right = buildLimb(1, outfitId, palette);
  return { arms: { left: left.arm, right: right.arm }, legs: { left: left.leg, right: right.leg } };
}

/**
 * ルックから頭・胴・手足のパーツ設計図を組み立てる
 * @param {object} look clan_looks.mjs の rollHumanLook() 出力（部分オブジェクト可）
 * @param {{expression?:string, role?:string, facingZ?:number, rng?:Function}} [opts]
 */
export function buildHumanPartBlueprint(look = {}, opts = {}) {
  const source = look && typeof look === 'object' ? look : {};
  const palette = {
    skin: rgb(source.skinTone, SKIN_FALLBACK),
    hair: rgb(source.hairColor, HAIR_FALLBACK),
    primary: rgb(source.primaryColor, PRIMARY_FALLBACK),
    accent: rgb(source.accentColor, ACCENT_FALLBACK),
  };
  const role = opts.role ?? 'bandit';
  const expression = EXPRESSION_TYPES.includes(opts.expression)
    ? opts.expression
    : pickExpression(source, role, opts.rng ?? Math.random);
  const facingZ = opts.facingZ === 1 ? 1 : -1;
  const outfitId = OUTFITS.has(source.outfit) ? source.outfit : 'civilian';

  const head = buildHead(source, palette, expression);
  const body = buildBody(source, palette);
  const { arms, legs } = buildLimbs(outfitId, palette);

  // Z反射ではX/Y軸回りの回転も反転する。Z軸回りは維持。
  if (facingZ === 1) {
    for (const parts of [head, body, arms.left, arms.right, legs.left, legs.right]) {
      for (const p of parts) {
        if (p.z !== 0) p.z = -p.z;
        if (p.rx !== 0) p.rx = -p.rx;
        if (p.ry !== 0) p.ry = -p.ry;
      }
    }
  }

  const limbCount = arms.left.length + arms.right.length + legs.left.length + legs.right.length;
  return {
    expression, facingZ, head, body, arms, legs,
    stats: {
      headCount: head.length,
      bodyCount: body.length,
      limbCount,
      totalCount: head.length + body.length + limbCount,
    },
  };
}
