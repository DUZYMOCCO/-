// 主人公専用 5.7頭身ローポリ人型＋防具4部位ビルダー
// 正面 = -z 方向 / Y-up / 足元 y = 0 / 総身長 1.72m。Three.js 非依存。
//
// 敵・住人と同じ human_rig_parts.mjs の素体（顔・表情・髪・ジャケット）を再利用し、
// armor.mjs の頭・胴・マント・脚の装備を「色替え」ではなく専用ジオメトリで上乗せする。
// 出力は human_rig_parts.mjs と完全互換:
//   { w, h, d, x, y, z, rx, ry, rz, color, emissive?, tag }

import { ARMOR_DEFS } from './armor.mjs';
import { EXPRESSION_TYPES, buildHumanPartBlueprint } from './human_rig_parts.mjs';

export const PLAYER_HEIGHT = 1.72;
export const PLAYER_HEAD_HEIGHT = 0.3;
export const PLAYER_PART_BUDGET = Object.freeze({
  maxHeadParts: 28,
  maxBodyParts: 26,
  maxLimbParts: 16,
});

// 未装備でも「生き延びてきた放浪サバイバー」に見える素体。
const BASE_LOOK = Object.freeze({
  skinTone: 0xd8a97c,
  hairColor: 0x2f251c,
  hairStyle: 'short',
  beard: 'stubble',
  accessory: 'none',
  outfit: 'civilian',
  cape: 'none',
  primaryColor: 0x46523f,
  accentColor: 0xb5543c,
});

const ACCENT = 0xb5543c;
const HAIR_TAGS = ['hair-top', 'hair-back', 'hair-side', 'hair-front'];
const HAIR_AND_EAR = [...HAIR_TAGS, 'ear'];
const FACE_AND_HAIR = [
  'eye', 'pupil', 'brow', 'nose', 'mouth', 'cheek', 'beard', ...HAIR_TAGS, 'ear',
];

function shade(color, factor) {
  const c = Math.max(0, Math.min(0xffffff, Math.round(Number.isFinite(color) ? color : 0)));
  const r = Math.min(255, Math.round(((c >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((c >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((c & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}

function part(w, h, d, x, y, z, color, tag, extra = {}) {
  return {
    w, h, d, x, y, z,
    rx: Number.isFinite(extra.rx) ? extra.rx : 0,
    ry: Number.isFinite(extra.ry) ? extra.ry : 0,
    rz: Number.isFinite(extra.rz) ? extra.rz : 0,
    color,
    tag,
    ...(extra.emissive !== undefined ? { emissive: extra.emissive } : {}),
  };
}

function strip(parts, tags) {
  const drop = new Set(tags);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (drop.has(parts[i].tag)) parts.splice(i, 1);
  }
}

function normalizeArmor(equipped) {
  const out = { head: null, body: null, cloak: null, legs: null };
  if (!equipped || typeof equipped !== 'object') return out;
  for (const slot of Object.keys(out)) {
    const id = equipped[slot];
    const def = typeof id === 'string' ? ARMOR_DEFS[id] : null;
    if (def && def.slot === slot) out[slot] = id;
  }
  return out;
}

// ── 素体のサバイバー装備（全防具で共通） ───────────────

function dressSurvivor(body) {
  body.push(
    part(0.30, 0.34, 0.16, 0, 1.16, 0.19, 0x5e4530, 'backpack'),
    part(0.26, 0.09, 0.05, 0, 1.275, 0.275, 0x6b4c34, 'pack-flap'),
    part(0.36, 0.10, 0.11, 0, 1.345, 0.19, 0x7a6a52, 'bedroll'),
  );
}

// ── 頭部防具 ───────────────────────────────────────────

function buildHeadArmor(head, id) {
  const color = ARMOR_DEFS[id].color;
  const T = (name) => `armor-${id}-${name}`;

  switch (id) {
    case 'cloth_hood':
      strip(head, HAIR_AND_EAR);
      head.push(
        part(0.345, 0.09, 0.345, 0, 1.725, 0, color, T('crown')),
        part(0.34, 0.30, 0.10, 0, 1.565, 0.155, shade(color, 0.93), T('back'), { rx: 0.05 }),
        part(0.06, 0.29, 0.30, -0.172, 1.575, 0.01, shade(color, 0.93), T('fold')),
        part(0.06, 0.29, 0.30, 0.172, 1.575, 0.01, shade(color, 0.93), T('fold')),
        part(0.30, 0.16, 0.16, 0, 1.445, 0.10, shade(color, 0.86), T('drape')),
        part(0.05, 0.025, 0.03, 0, 1.42, -0.085, ACCENT, T('cord')),
      );
      break;
    case 'scrap_helm':
      strip(head, HAIR_AND_EAR);
      head.push(
        part(0.33, 0.13, 0.34, 0, 1.71, 0, color, T('dome')),
        part(0.34, 0.02, 0.35, 0, 1.655, 0, shade(color, 0.78), T('rim')),
        part(0.33, 0.18, 0.07, 0, 1.55, 0.16, shade(color, 0.86), T('neck-guard')),
        part(0.05, 0.16, 0.22, -0.165, 1.56, 0.015, color, T('cheek')),
        part(0.05, 0.16, 0.22, 0.165, 1.56, 0.015, color, T('cheek')),
        part(0.022, 0.022, 0.022, 0, 1.69, -0.172, shade(color, 1.2), T('rivet')),
        part(0.022, 0.022, 0.022, -0.10, 1.665, -0.172, shade(color, 1.2), T('rivet')),
        part(0.022, 0.022, 0.022, 0.10, 1.665, -0.172, shade(color, 1.2), T('rivet')),
        part(0.10, 0.05, 0.02, 0.06, 1.725, -0.171, shade(color, 1.3), T('dent-patch'), { rz: 0.3 }),
      );
      break;
    case 'gasmask_helm':
      strip(head, FACE_AND_HAIR);
      head.push(
        part(0.34, 0.15, 0.35, 0, 1.675, 0, shade(color, 1.05), T('helmet')),
        part(0.24, 0.21, 0.13, 0, 1.52, -0.165, color, T('mask')),
        part(0.09, 0.09, 0.09, -0.115, 1.475, -0.205, shade(color, 0.8), T('filter')),
        part(0.09, 0.09, 0.09, 0.115, 1.475, -0.205, shade(color, 0.8), T('filter')),
        part(0.075, 0.06, 0.04, -0.07, 1.60, -0.226, 0xb2c88d, T('lens'), { emissive: 0x223015 }),
        part(0.075, 0.06, 0.04, 0.07, 1.60, -0.226, 0xb2c88d, T('lens'), { emissive: 0x223015 }),
        part(0.06, 0.06, 0.07, 0, 1.555, -0.23, shade(color, 0.9), T('snout')),
        part(0.03, 0.05, 0.26, -0.165, 1.585, 0.02, 0x262c28, T('strap')),
        part(0.03, 0.05, 0.26, 0.165, 1.585, 0.02, 0x262c28, T('strap')),
        part(0.32, 0.20, 0.10, 0, 1.54, 0.145, shade(color, 0.92), T('hood')),
      );
      break;
    case 'knight_helm':
      strip(head, FACE_AND_HAIR);
      head.push(
        part(0.335, 0.31, 0.35, 0, 1.565, 0, color, T('shell')),
        part(0.27, 0.03, 0.03, 0, 1.60, -0.178, 0x14171a, T('visor-slit')),
        part(0.05, 0.09, 0.30, 0, 1.735, 0, shade(color, 1.25), T('crest')),
        part(0.37, 0.10, 0.10, 0, 1.435, 0.06, shade(color, 0.85), T('neck-guard')),
        part(0.025, 0.025, 0.025, -0.145, 1.60, -0.176, shade(color, 1.3), T('rivet')),
        part(0.025, 0.025, 0.025, 0.145, 1.60, -0.176, shade(color, 1.3), T('rivet')),
        part(0.02, 0.02, 0.03, -0.05, 1.50, -0.177, 0x14171a, T('breath-hole')),
        part(0.02, 0.02, 0.03, 0.05, 1.50, -0.177, 0x14171a, T('breath-hole')),
      );
      break;
    default:
      break;
  }
}

// ── 胴防具 ─────────────────────────────────────────────

function buildBodyArmor(body, id) {
  const color = ARMOR_DEFS[id].color;
  const T = (name) => `armor-${id}-${name}`;

  switch (id) {
    case 'leather_vest':
      body.push(
        part(0.19, 0.36, 0.055, -0.105, 1.13, -0.15, color, T('panel')),
        part(0.19, 0.36, 0.055, 0.105, 1.13, -0.15, color, T('panel')),
        part(0.34, 0.16, 0.06, 0, 1.26, 0.145, shade(color, 0.88), T('yoke'), { rx: -0.05 }),
        part(0.05, 0.09, 0.26, -0.225, 1.32, 0, shade(color, 0.92), T('seam')),
        part(0.05, 0.09, 0.26, 0.225, 1.32, 0, shade(color, 0.92), T('seam')),
        part(0.02, 0.14, 0.02, -0.105, 1.13, -0.182, shade(color, 1.35), T('stitch')),
        part(0.02, 0.14, 0.02, 0.105, 1.13, -0.182, shade(color, 1.35), T('stitch')),
        part(0.16, 0.04, 0.05, 0, 1.365, -0.115, ACCENT, T('collar-strap')),
      );
      break;
    case 'scrap_plate':
      body.push(
        part(0.34, 0.30, 0.075, 0, 1.17, -0.15, color, T('chest-plate')),
        part(0.30, 0.18, 0.07, 0, 0.985, -0.145, shade(color, 0.86), T('belly-plate')),
        part(0.20, 0.13, 0.27, -0.28, 1.315, 0, shade(color, 1.08), T('pauldron'), { rz: 0.16 }),
        part(0.20, 0.13, 0.27, 0.28, 1.315, 0, shade(color, 1.08), T('pauldron'), { rz: -0.16 }),
        part(0.028, 0.028, 0.028, 0, 1.30, -0.192, shade(color, 0.7), T('bolt')),
        part(0.028, 0.028, 0.028, -0.11, 1.09, -0.187, shade(color, 0.7), T('bolt')),
        part(0.05, 0.30, 0.05, -0.085, 1.15, -0.185, shade(color, 0.92), T('brace'), { rz: 0.55 }),
        part(0.03, 0.16, 0.035, 0.14, 1.26, -0.185, ACCENT, T('strap'), { rz: -0.3 }),
      );
      break;
    case 'chainmail':
      body.push(
        part(0.44, 0.46, 0.085, 0, 1.12, -0.145, color, T('hauberk')),
        part(0.42, 0.20, 0.11, 0, 0.90, 0, shade(color, 0.9), T('skirt')),
        part(0.40, 0.028, 0.03, 0, 1.02, -0.19, shade(color, 1.12), T('mail-row')),
        part(0.40, 0.028, 0.03, 0, 1.12, -0.19, shade(color, 1.12), T('mail-row')),
        part(0.40, 0.028, 0.03, 0, 1.22, -0.19, shade(color, 1.12), T('mail-row')),
        part(0.04, 0.06, 0.04, -0.13, 0.83, -0.155, shade(color, 0.72), T('ring')),
        part(0.04, 0.06, 0.04, 0.13, 0.83, -0.155, shade(color, 0.72), T('ring')),
      );
      break;
    case 'kevlar_vest':
      body.push(
        part(0.36, 0.36, 0.10, 0, 1.14, -0.14, color, T('vest')),
        part(0.24, 0.20, 0.035, 0, 1.19, -0.198, shade(color, 1.35), T('insert')),
        part(0.09, 0.11, 0.07, -0.10, 1.02, -0.19, shade(color, 1.18), T('pouch')),
        part(0.09, 0.11, 0.07, 0, 1.02, -0.19, shade(color, 1.18), T('pouch')),
        part(0.09, 0.11, 0.07, 0.10, 1.02, -0.19, shade(color, 1.18), T('pouch')),
        part(0.05, 0.16, 0.05, -0.15, 1.35, -0.115, shade(color, 0.82), T('shoulder-strap')),
        part(0.05, 0.16, 0.05, 0.15, 1.35, -0.115, shade(color, 0.82), T('shoulder-strap')),
      );
      break;
    case 'exo_armor':
      body.push(
        part(0.44, 0.34, 0.13, 0, 1.15, -0.125, color, T('chest-shell')),
        part(0.10, 0.06, 0.05, 0, 1.12, -0.205, 0xffb347, T('core'), { emissive: 0x7a3d00 }),
        part(0.24, 0.16, 0.30, -0.30, 1.33, 0, shade(color, 1.12), T('pauldron'), { rz: 0.12 }),
        part(0.24, 0.16, 0.30, 0.30, 1.33, 0, shade(color, 1.12), T('pauldron'), { rz: -0.12 }),
        part(0.16, 0.30, 0.10, 0, 1.20, 0.20, shade(color, 0.82), T('spine')),
        part(0.06, 0.22, 0.06, -0.27, 1.02, 0.02, shade(color, 0.9), T('actuator')),
        part(0.06, 0.22, 0.06, 0.27, 1.02, 0.02, shade(color, 0.9), T('actuator')),
        part(0.03, 0.03, 0.03, 0.10, 1.31, -0.20, shade(color, 1.3), T('bolt')),
      );
      break;
    default:
      break;
  }
}

// ── マント ─────────────────────────────────────────────

function buildCloak(body, id) {
  const color = ARMOR_DEFS[id].color;
  const T = (name) => `armor-${id}-${name}`;

  switch (id) {
    case 'rag_cloak':
      body.push(
        part(0.46, 0.58, 0.05, 0, 1.06, 0.29, color, T('cape'), { rx: 0.05 }),
        part(0.14, 0.16, 0.05, -0.12, 0.73, 0.305, shade(color, 0.88), T('tatter')),
        part(0.14, 0.16, 0.05, 0.12, 0.73, 0.305, shade(color, 0.82), T('tatter')),
        part(0.30, 0.10, 0.16, 0, 1.36, 0.10, shade(color, 0.9), T('collar')),
        part(0.05, 0.05, 0.02, 0.10, 1.15, 0.318, ACCENT, T('patch')),
      );
      break;
    case 'shadow_cloak':
      body.push(
        part(0.32, 0.16, 0.13, 0, 1.40, 0.09, color, T('collar')),
        part(0.46, 0.52, 0.05, 0, 1.08, 0.275, shade(color, 0.92), T('layer'), { rx: 0.06 }),
        part(0.38, 0.34, 0.05, 0, 0.80, 0.315, shade(color, 0.82), T('layer'), { rx: 0.1 }),
        part(0.04, 0.04, 0.03, 0, 1.375, -0.125, 0xd8c26b, T('clasp')),
      );
      break;
    case 'warlord_cape':
      body.push(
        part(0.50, 0.62, 0.05, 0, 1.04, 0.285, color, T('cape'), { rx: 0.08 }),
        part(0.42, 0.12, 0.24, 0, 1.37, 0.10, 0xd8cfc2, T('fur-mantle')),
        part(0.05, 0.05, 0.04, -0.10, 1.365, -0.13, 0xd8b26a, T('clasp')),
        part(0.05, 0.05, 0.04, 0.10, 1.365, -0.13, 0xd8b26a, T('clasp')),
        part(0.52, 0.05, 0.06, 0, 0.705, 0.30, shade(color, 0.8), T('hem')),
      );
      break;
    default:
      break;
  }
}

// ── 脚防具 ─────────────────────────────────────────────

function buildLegArmor(legs, id) {
  const color = ARMOR_DEFS[id].color;
  const T = (name) => `armor-${id}-${name}`;

  for (const side of [-1, 1]) {
    const x = side * 0.115;
    const target = side < 0 ? legs.left : legs.right;
    switch (id) {
      case 'cloth_wraps':
        target.push(
          part(0.19, 0.07, 0.215, x, 0.28, -0.01, color, T('wrap')),
          part(0.035, 0.05, 0.04, side * 0.19, 0.30, 0.05, shade(color, 1.25), T('knot')),
        );
        break;
      case 'iron_greaves':
        target.push(
          part(0.15, 0.30, 0.05, x, 0.33, -0.11, color, T('shin-plate')),
          part(0.20, 0.05, 0.225, x, 0.50, 0, shade(color, 0.82), T('strap')),
        );
        break;
      case 'tac_boots':
        target.push(
          part(0.19, 0.28, 0.21, x, 0.26, 0, shade(color, 1.15), T('shaft')),
          part(0.09, 0.16, 0.03, x, 0.26, -0.112, shade(color, 1.6), T('lace')),
        );
        break;
      default:
        break;
    }
  }
}

// ── 公開API ────────────────────────────────────────────

/**
 * armorEquipped の4部位から主人公のパーツ設計図を組み立てる。
 * @param {{head?:string|null, body?:string|null, cloak?:string|null, legs?:string|null}} [armorEquipped]
 * @param {{expression?:string, facingZ?:number, rng?:Function}} [opts]
 */
export function buildPlayerPartBlueprint(armorEquipped = {}, opts = {}) {
  const armor = normalizeArmor(armorEquipped);
  const expression = EXPRESSION_TYPES.includes(opts.expression) ? opts.expression : 'stoic';
  const facingZ = opts.facingZ === 1 ? 1 : -1;

  const base = buildHumanPartBlueprint(BASE_LOOK, {
    expression,
    role: 'ordinary',
    facingZ: -1,
    rng: opts.rng,
  });

  const head = base.head.map((p) => p.tag === 'beard'
    ? { ...p, w: 0.19, h: 0.043, d: 0.021, y: 1.449, z: -0.147, color: shade(BASE_LOOK.skinTone, 0.79) }
    : p);
  const body = base.body.slice();
  const arms = { left: base.arms.left.slice(), right: base.arms.right.slice() };
  const legs = { left: base.legs.left.slice(), right: base.legs.right.slice() };

  dressSurvivor(body);
  if (armor.head) buildHeadArmor(head, armor.head);
  // 残っている瞳だけに同じ斜光方向の小さな反射を足す。発光はさせない。
  for (const p of head.filter((p) => p.tag === 'pupil')) {
    head.push(part(0.010, 0.009, 0.005, p.x - 0.005, p.y + 0.007, p.z - p.d / 2, 0xc9c7b5, 'eye-highlight'));
  }
  if (armor.body) buildBodyArmor(body, armor.body);
  if (armor.cloak) buildCloak(body, armor.cloak);
  if (armor.legs) buildLegArmor(legs, armor.legs);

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
    expression,
    facingZ,
    armor,
    head,
    body,
    arms,
    legs,
    stats: {
      headCount: head.length,
      bodyCount: body.length,
      limbCount,
      totalCount: head.length + body.length + limbCount,
    },
  };
}
