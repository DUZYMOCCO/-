/**
 * 朧京立志伝 — 装備枠・鍛冶レシピ・品質・鍛冶ミニゲームの純粋ルール
 *
 * 保存形式:
 *   save.heroClass: 主人公の職（旧セーブは兵士として扱う。未知の職は保持）
 *   save.equipment: { head, torso, hand, foot, waist, charm } 各々 null または { itemId, quality }
 *   save.gearBag:   鍛冶で打った未装備の品 [ { itemId, quality }, ... ]
 *   peer.equipment: 同僚ごとの同じ6枠（同僚IDに紐づく。補充兵へ引き継がない）
 */

export const DEFAULT_HERO_CLASS = 'soldier';

// 新規開始で選ぶ4基本職。保存形式の heroClass はこの id をそのまま使う。
// 将来の職を足すときも id を変えず、ここへデータを追加する。
export const HERO_CLASSES = Object.freeze({
  soldier: Object.freeze({
    id: 'soldier', label: '兵士', title: '兵士', weapon: 'katana', weaponLabel: '太刀',
    blurb: '太刀の三連撃。間合いを詰めて斬る、従来の立ち回り。',
    primaryLabel: '斬撃', primaryIcon: '⚔️', secondaryLabel: '破魔符', secondaryIcon: '📜',
    baseHp: 98, baseAtk: 17,
    kit: Object.freeze({
      primary: Object.freeze({ type: 'slash' }),
      secondary: Object.freeze({ type: 'talisman' }),
      support: Object.freeze({}),
    }),
  }),
  archer: Object.freeze({
    id: 'archer', label: '弓兵', title: '弓兵', weapon: 'bow', weaponLabel: '弓',
    blurb: '狙いを定めた実矢を中距離へ放つ。近づかれると脆い。',
    primaryLabel: '射撃', primaryIcon: '🏹', secondaryLabel: '破魔符', secondaryIcon: '📜',
    baseHp: 86, baseAtk: 15,
    kit: Object.freeze({
      primary: Object.freeze({
        type: 'arrow', range: 250, speed: 430, cooldown: 0.62,
        windup: 0.10, recovery: 0.16, radius: 6, knock: 20, dmgMult: 1.0,
      }),
      secondary: Object.freeze({ type: 'talisman' }),
      support: Object.freeze({}),
    }),
  }),
  caster: Object.freeze({
    id: 'caster', label: '法力使い', title: '陰陽師', weapon: 'talisman', weaponLabel: '符',
    blurb: '霊力を込めた符を飛ばし、結界で味方を癒やす。対妖に強い。',
    primaryLabel: '符', primaryIcon: '📜', secondaryLabel: '破魔符', secondaryIcon: '✨',
    baseHp: 80, baseAtk: 11,
    kit: Object.freeze({
      primary: Object.freeze({
        type: 'ofuda', range: 250, speed: 360, cooldown: 0.72,
        windup: 0.11, recovery: 0.16, radius: 7, knock: 20, dmgMult: 0.78,
      }),
      secondary: Object.freeze({ type: 'talisman' }),
      support: Object.freeze({ barrierRadiusMult: 1.2, barrierHealMult: 1.4, barrierCost: 32 }),
    }),
  }),
  shinobi: Object.freeze({
    id: 'shinobi', label: '忍者', title: '忍者', weapon: 'shuriken', weaponLabel: '手裏剣',
    blurb: '手裏剣は移動中も近くの敵を狙う。敵がいなければ進行方向へ投げる。短い近接と、敵を鈍らせて敵の飛び道具だけを消す煙歩も使える。',
    primaryLabel: '手裏剣', primaryIcon: '✦', secondaryLabel: '煙歩', secondaryIcon: '🌫️',
    utilityLabel: '近接', utilityIcon: '◇',
    baseHp: 84, baseAtk: 13,
    kit: Object.freeze({
      primary: Object.freeze({
        type: 'throw', weapon: 'shuriken', range: 186, speed: 395, cooldown: 0.46,
        windup: 0.06, recovery: 0.13, radius: 6, knock: 14, dmgMult: 0.64,
      }),
      secondary: Object.freeze({
        type: 'smoke_step', cooldown: 4.5, duration: 0.14, speed: 330,
        radius: 128, smokeDuration: 1.65, maxActive: 2,
        slowFactor: 0.56, slowDuration: 0.7, disrupt: 0.32,
      }),
      utility: Object.freeze({type:'ninja_melee',range:44,windup:.05,recovery:.14,cooldown:.56,dmgMult:.75,arc:1.55,knock:27}),
      support: Object.freeze({}),
    }),
  }),
});

export const HERO_CLASS_IDS = Object.freeze(Object.keys(HERO_CLASSES));
export const HERO_CLASS_LABELS = Object.freeze(
  Object.fromEntries(HERO_CLASS_IDS.map(id => [id, HERO_CLASSES[id].label])),
);
const HERO_CLASS_SET = new Set(HERO_CLASS_IDS);

export function isHeroClassId(className) {
  return typeof className === 'string' && HERO_CLASS_SET.has(className);
}

export function heroClassDef(className) {
  return isHeroClassId(className) ? HERO_CLASSES[className] : HERO_CLASSES[DEFAULT_HERO_CLASS];
}

export const GEAR_SLOTS = [
  { id: 'head', label: '頭' },
  { id: 'torso', label: '胴' },
  { id: 'hand', label: '手' },
  { id: 'foot', label: '足' },
  { id: 'waist', label: '腰' },
  { id: 'charm', label: 'お守り' },
];
export const GEAR_SLOT_IDS = GEAR_SLOTS.map(s => s.id);
export const GEAR_SLOT_LABELS = Object.fromEntries(GEAR_SLOTS.map(s => [s.id, s.label]));

export const QUALITY_MAX = 3;
export const QUALITY_LABELS = ['粗品', '並品', '上品', '極品'];
// 外しても粗品は完成する。品質は効果の実値に必ず反映する。
export const QUALITY_MULT = [0.6, 0.8, 1.0, 1.3];

// 効果は既存の戦闘ステータスへそのまま乗せる。数値は品質1（並品）基準。
export const GEAR_ITEMS = {
  head_linen_band: {
    id: 'head_linen_band', name: '麻の鉢巻', slot: 'head', classReq: null, cost: 2,
    effects: { maxSpirit: 10 },
  },
  head_iron_kabuto: {
    id: 'head_iron_kabuto', name: '鉄兜', slot: 'head', classReq: 'soldier', cost: 4,
    effects: { maxHp: 12, guard: 0.03 },
  },
  torso_light_robe: {
    id: 'torso_light_robe', name: '軽装の胴', slot: 'torso', classReq: null, cost: 2,
    effects: { maxHp: 14 },
  },
  torso_iron_do: {
    id: 'torso_iron_do', name: '鉄具足', slot: 'torso', classReq: 'soldier', cost: 4,
    effects: { maxHp: 16, guard: 0.06 },
  },
  hand_leather_tekko: {
    id: 'hand_leather_tekko', name: '革の手甲', slot: 'hand', classReq: null, cost: 2,
    effects: { slashDmg: 3 },
  },
  hand_iron_tekko: {
    id: 'hand_iron_tekko', name: '鉄手甲', slot: 'hand', classReq: 'soldier', cost: 4,
    effects: { slashDmg: 4, guard: 0.02 },
  },
  foot_straw_sandals: {
    id: 'foot_straw_sandals', name: '草鞋', slot: 'foot', classReq: null, cost: 2,
    effects: { moveSpeed: 10 },
  },
  foot_iron_suneate: {
    id: 'foot_iron_suneate', name: '鉄のすね当て', slot: 'foot', classReq: 'soldier', cost: 4,
    effects: { guard: 0.04, moveSpeed: 4 },
  },
  waist_cloth_obi: {
    id: 'waist_cloth_obi', name: '布の帯', slot: 'waist', classReq: null, cost: 2,
    effects: { spiritGain: 2 },
  },
  waist_iron_koshiate: {
    id: 'waist_iron_koshiate', name: '鉄の腰当', slot: 'waist', classReq: 'soldier', cost: 4,
    effects: { maxHp: 8, guard: 0.03 },
  },
  charm_ward_omamori: {
    id: 'charm_ward_omamori', name: '魔除けのお守り', slot: 'charm', classReq: null, cost: 3,
    effects: { talismanDmg: 2, mistResist: 0.1 },
  },
};

export const GEAR_RECIPE_IDS = Object.keys(GEAR_ITEMS);

const FLAT_EFFECT_KEYS = new Set([
  'maxHp', 'slashDmg', 'talismanDmg', 'maxSpirit', 'spiritGain', 'moveSpeed', 'barrierHeal',
]);
const EFFECT_LABELS = {
  maxHp: '最大HP',
  atk: '攻撃',
  slashDmg: '斬撃',
  talismanDmg: '破魔符',
  maxSpirit: '霊力最大',
  spiritGain: '霊力回復',
  moveSpeed: '移動',
  guard: '被ダメージ-',
  barrierHeal: '結界回復',
  mistResist: '妖霧軽減',
};

export function heroClassOf(save) {
  const raw = save?.heroClass;
  return typeof raw === 'string' && raw.trim() ? raw : DEFAULT_HERO_CLASS;
}

export function heroClassLabel(className) {
  return HERO_CLASS_LABELS[className] || className || HERO_CLASS_LABELS[DEFAULT_HERO_CLASS];
}

/** 同僚は武器から職を判定する（兵士＝太刀・槍、弓兵＝弓、忍者＝忍具）。 */
export function peerClassOf(peer) {
  const w = peer?.weapon;
  if (w === 'bow') return 'archer';
  if (w === 'talisman') return 'caster';
  if (w === 'kunai' || w === 'shuriken') return 'shinobi';
  return 'soldier';
}

export function canEquipGear(itemId, target) {
  const def = GEAR_ITEMS[itemId];
  if (!def) return false;
  if (!def.classReq) return true;
  if (!target || typeof target !== 'object') return false;
  // 職が不明な相手には専用品を着せない（旧セーブの保存値は変えない）。
  let cls = '';
  if (typeof target.classId === 'string' && target.classId.trim()) cls = target.classId.trim();
  else if (target.weapon) cls = peerClassOf(target);
  else if (typeof target.heroClass === 'string' && target.heroClass.trim()) cls = target.heroClass.trim();
  return cls === def.classReq;
}

export function emptyEquipment() {
  return { head: null, torso: null, hand: null, foot: null, waist: null, charm: null };
}

export function normalizeGearInstance(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const itemId = typeof raw.itemId === 'string' ? raw.itemId : (typeof raw.id === 'string' ? raw.id : '');
  if (!itemId) return null;
  const q = Math.floor(Number(raw.quality));
  return { itemId, quality: Number.isFinite(q) ? Math.max(0, Math.min(QUALITY_MAX, q)) : 0 };
}

export function normalizeEquipment(raw) {
  const out = emptyEquipment();
  for (const slot of GEAR_SLOT_IDS) out[slot] = normalizeGearInstance(raw?.[slot]);
  return out;
}

export function normalizeGearBag(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw) {
    const item = normalizeGearInstance(entry);
    if (item) out.push(item);
  }
  return out;
}

export function normalizeHeroClass(raw) {
  const cls = typeof raw === 'string' ? raw.trim() : '';
  return cls || DEFAULT_HERO_CLASS;
}

export function gearItemStats(instance) {
  const def = GEAR_ITEMS[instance?.itemId];
  if (!def) return {};
  const q = Math.max(0, Math.min(QUALITY_MAX, Math.floor(Number(instance.quality) || 0)));
  const mult = QUALITY_MULT[q];
  const out = {};
  for (const [key, base] of Object.entries(def.effects)) {
    if (FLAT_EFFECT_KEYS.has(key)) out[key] = Math.max(1, Math.round(base * mult));
    else out[key] = Math.round(base * mult * 1000) / 1000;
  }
  return out;
}

function addStats(target, stats) {
  for (const [key, value] of Object.entries(stats)) {
    target[key] = Math.round(((target[key] || 0) + value) * 1000) / 1000;
  }
  return target;
}

export function equipmentTotals(equipment) {
  const totals = {};
  for (const slot of GEAR_SLOT_IDS) {
    const inst = equipment?.[slot];
    if (!inst) continue;
    const def = GEAR_ITEMS[inst.itemId];
    if (!def || def.slot !== slot) continue;
    addStats(totals, gearItemStats(inst));
  }
  return totals;
}

export function playerGearTotals(save) {
  return equipmentTotals(save?.equipment);
}

export function peerGearTotals(peer) {
  return peerEffects(equipmentTotals(peer?.equipment));
}

function peerEffects(totals) {
  return {
    maxHp: totals.maxHp || 0,
    guard: totals.guard || 0,
    // 同僚の攻撃力には斬撃・破魔符の強化をまとめて乗せる。
    atk: (totals.slashDmg || 0) + (totals.talismanDmg || 0),
    moveSpeed: totals.moveSpeed || 0,
  };
}

function describeEffects(stats) {
  const parts = [];
  for (const [key, value] of Object.entries(stats)) {
    if (!value) continue;
    if (key === 'guard' || key === 'mistResist') {
      parts.push(`${EFFECT_LABELS[key]}${(value * 100).toFixed(1)}%`);
    } else {
      parts.push(`${EFFECT_LABELS[key] || key}+${value}`);
    }
  }
  return parts.join(' / ');
}

export function gearEffectText(itemId, quality = 0, wearer = 'hero') {
  const stats = gearItemStats({ itemId, quality });
  return wearer === 'peer' ? (describeEffects(peerEffects(stats)) || '同僚への戦闘効果なし') : describeEffects(stats);
}

export function peerGearSummary(peer) {
  return describeEffects(peerGearTotals(peer));
}

export function gearRestrictionText(itemId) {
  const def = GEAR_ITEMS[itemId];
  if (!def) return '';
  return def.classReq ? `${heroClassLabel(def.classReq)}専用` : '共有';
}

export function gearSlotLabel(slot) {
  return GEAR_SLOT_LABELS[slot] || slot;
}

export function forgeCost(itemId) {
  return GEAR_ITEMS[itemId]?.cost ?? Infinity;
}

export function canAffordForge(save, itemId) {
  const cost = forgeCost(itemId);
  if (!Number.isFinite(cost)) return false;
  const scrap = Math.max(0, Math.floor(Number(save?.materials?.forgeScrap) || 0));
  return scrap >= cost;
}

// ---- 鍛冶タイミング（短い一回打ち） ----
export const FORGE_SWEEP_MS = 1100;

/** 経過時間から打撃の等級（0=外し/粗品, 1..3=上出来）を返す。 */
export function forgeTimingGrade(elapsedMs, sweepMs = FORGE_SWEEP_MS) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || !(sweepMs > 0) || elapsedMs >= sweepMs) return 0;
  const pos = elapsedMs / sweepMs;
  const off = Math.abs(pos - 0.5);
  if (off <= 0.05) return 3;
  if (off <= 0.12) return 2;
  if (off <= 0.24) return 1;
  return 0;
}

/** 等級はそのまま品質になる。外しても品質0の粗品は完成する。 */
export function qualityForGrade(grade) {
  const g = Math.floor(Number(grade));
  return Number.isFinite(g) ? Math.max(0, Math.min(QUALITY_MAX, g)) : 0;
}

/**
 * 鍛冶の純粋処理。素材が足りなければ save を変更せず失敗を返す。
 * grade は 0..3、品質に直結する。
 */
export function forgeGear(save, itemId, grade) {
  const def = GEAR_ITEMS[itemId];
  if (!def) return { ok: false, reason: 'unknown_recipe', save };
  const scrap = Math.max(0, Math.floor(Number(save?.materials?.forgeScrap) || 0));
  if (scrap < def.cost) return { ok: false, reason: 'materials', save };
  const quality = qualityForGrade(grade);
  const item = { itemId, quality };
  const nextSave = {
    ...save,
    materials: { ...(save.materials || {}), forgeScrap: scrap - def.cost },
    gearBag: [...(Array.isArray(save.gearBag) ? save.gearBag : []), item],
  };
  return { ok: true, save: nextSave, item, spent: def.cost };
}

/**
 * 鍛冶品を主人公または永続同僚に装備/贈呈する純粋処理。
 * 既に同枠に装備があれば袋へ戻す（消えない）。非対応の職・存在しない同僚は失敗。
 */
export function assignGear(save, { bagIndex, target }) {
  const bag = Array.isArray(save?.gearBag) ? save.gearBag : [];
  const inst = bag[bagIndex];
  if (!inst || !Number.isInteger(bagIndex) || bagIndex < 0 || bagIndex >= bag.length) {
    return { ok: false, reason: 'missing_item', save };
  }
  const def = GEAR_ITEMS[inst.itemId];
  if (!def) return { ok: false, reason: 'unknown_item', save };
  const nextBag = bag.filter((_, i) => i !== bagIndex);

  if (target?.type === 'hero') {
    const heroClass = heroClassOf(save);
    if (!canEquipGear(inst.itemId, { classId: heroClass })) {
      return { ok: false, reason: 'incompatible', save };
    }
    const equipment = normalizeEquipment(save.equipment);
    const replaced = equipment[def.slot];
    equipment[def.slot] = { ...inst };
    if (replaced) nextBag.push(replaced);
    return {
      ok: true,
      save: { ...save, equipment, gearBag: nextBag },
      slot: def.slot,
      replaced: replaced || null,
      item: inst,
    };
  }

  if (target?.type === 'peer') {
    const roster = Array.isArray(save.roster) ? save.roster : [];
    const idx = roster.findIndex(p => p && p.id === target.peerId);
    if (idx < 0) return { ok: false, reason: 'missing_peer', save };
    const peer = roster[idx];
    if (!canEquipGear(inst.itemId, peer)) {
      return { ok: false, reason: 'incompatible', save };
    }
    const equipment = normalizeEquipment(peer.equipment);
    const replaced = equipment[def.slot];
    equipment[def.slot] = { ...inst };
    if (replaced) nextBag.push(replaced);
    const nextRoster = roster.slice();
    nextRoster[idx] = { ...peer, equipment };
    return {
      ok: true,
      save: { ...save, roster: nextRoster, gearBag: nextBag },
      slot: def.slot,
      replaced: replaced || null,
      item: inst,
    };
  }

  return { ok: false, reason: 'invalid_target', save };
}

/**
 * 軍議の一回書き込み。writer（storage.set）をちょうど1回呼び、true の時だけ確定する。
 * 失敗・例外では現在のセーブをそのまま返し、素材も品も状態も変えない。
 */
export function commitCampTransaction(currentSave, nextSave, writer) {
  if (!nextSave || nextSave === currentSave) return { ok: false, save: currentSave, reason: 'noop' };
  let written = false;
  try {
    written = writer(nextSave) === true;
  } catch {
    written = false;
  }
  if (!written) return { ok: false, save: currentSave, reason: 'write_failed' };
  return { ok: true, save: nextSave };
}
