import { normalizeSecretArt } from './secret-arts.js?v=66';
import { SECRET_SEAL_ID, SECRET_SEAL_LABEL, SECRET_SEAL_STACK_MAX } from './rare-boss-loot.js?v=66';
import { normalizeSpecialization, settleSpecializationProgress } from './specialization.js?v=66';
import { assignRosterPortraits, portraitGender, recruitPortrait, recruitFaceKey, fitUnclaimedRecruit } from './recruit-portrait.js?v=20';
import {
  isShinobiWeapon,
  NINJA_WEAPONS,
  NINJA_TOOLS,
  ALLY_HEAL,
  MASTERY,
  normalizeMastery,
  addMastery,
  shinobiRoleForGender,
  isHealerWeapon,
  healCooldownFor,
  healAmountFor,
  masteryLevel,
  masteryHealBonus,
  masteryTrapBonus,
} from './shinobi.js?v=1';
import {
  DEFAULT_HERO_CLASS,
  isHeroClassId,
  heroClassOf,
  heroClassDef,
  normalizeHeroClass,
  normalizeEquipment,
  normalizeGearBag,
  emptyEquipment,
  playerGearTotals,
  peerGearTotals,
  peerClassOf,
  heroClassLabel,
  GEAR_SLOTS,
  GEAR_ITEMS,
  QUALITY_LABELS,
  gearEffectText,
} from './gear.js?v=6';
/**
 * 朧京立志伝 — 純粋ゲームルール（v0.2.0 ハードコア立身・同僚パーマデス・法力対人弱体化）
 */
import {
  RANKS,
  BU_SKILLS,
  HOU_SKILLS,
  MAX_SKILL_LEVEL,
  STAGES,
  ROSTER_SIZE,
  RECRUIT_NAMES,
  PEER_NAME_POOL,
  PEER_EPITHETS,
} from './data.js?v=89';
import { peerAptitude, canUseSacredArrow } from './damage-affinity.js?v=1';
import { battleStoryText, createInitialStory, normalizeStory } from './story.js?v=89';

export const SAVE_VERSION = 5;
export const COMBAT_STAT_MAX = 1000;
export function combatMagnitude(value, min = 0, fallback = min) {
  const n = Number(value);
  return Math.min(COMBAT_STAT_MAX, Math.max(min, Number.isFinite(n) ? n : fallback));
}
export function formatCombatNumber(value) {
  return String(Math.round(combatMagnitude(value)));
}
const STOCK_PEER_GENDER = new Map(PEER_NAME_POOL);

// ---- Retreat (10-second fighting withdrawal) ----
export const RETREAT_SECONDS = 10;
export const RETREAT_HP_RATIO = 0.35;
export const RETREAT_ALLY_RATIO = 0.5;

/** Loss looks likely: the protagonist is badly hurt, or most of the line has fallen. */
export function retreatLooksLikely({ hp, maxHp, standingAllies, initialAllies }) {
  if (!(hp > 0) || !(maxHp > 0)) return false;
  if (hp <= maxHp * RETREAT_HP_RATIO) return true;
  return initialAllies > 0 && standingAllies < initialAllies * RETREAT_ALLY_RATIO;
}

/** Persisted material ledger; optional rare loot does not expand legacy zero-valued saves. */
export const MATERIAL_IDS = ['forgeScrap', SECRET_SEAL_ID];
export const MATERIAL_LABELS = { forgeScrap: '鍛冶くず', [SECRET_SEAL_ID]: SECRET_SEAL_LABEL };
function materialCount(raw, id) {
  const n = Number(raw?.[id]);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(id === SECRET_SEAL_ID ? SECRET_SEAL_STACK_MAX : Number.MAX_SAFE_INTEGER, Math.floor(n)));
}
export function normalizeMaterials(raw) {
  const out = { forgeScrap: materialCount(raw, 'forgeScrap') };
  const seals = materialCount(raw, SECRET_SEAL_ID);
  if (seals > 0) out[SECRET_SEAL_ID] = seals;
  return out;
}

export function addMaterials(ledger, picked) {
  return normalizeMaterials(Object.fromEntries(MATERIAL_IDS.map(id =>
    [id, materialCount(ledger, id) + materialCount(picked, id)])));
}

function stockPeerGender(unit) {
  const explicit = portraitGender(unit);
  if (explicit) return explicit;
  // Only authored names on canonical generated IDs, not a naming convention for custom peers.
  const id = /^peer_\d+_(.*)$/.exec(unit.id || '');
  return id?.[1] === unit.name ? STOCK_PEER_GENDER.get(unit.name) : undefined;
}

function normalizeAngleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * 敵の矢を斬撃の扇範囲で叩き落とせるか判定（鬼火・味方矢は対象外）
 */
export function canDeflectProjectile({
  playerX,
  playerY,
  facingAngle,
  slashRange,
  slashArc,
  projX,
  projY,
  projKind,
  projTeam,
}) {
  if (projTeam !== 'enemy' || projKind !== 'enemy_arrow') return false;
  const dx = projX - playerX;
  const dy = projY - playerY;
  const d = Math.hypot(dx, dy);
  if (d > slashRange + 22) return false;
  if (d <= 32) return true;
  const ang = Math.atan2(dy, dx);
  return Math.abs(normalizeAngleDiff(ang, facingAngle)) <= slashArc * 0.65;
}

/**
 * ストーリー進行度に応じた主要NPCの自動成長ステータス
 */
export function storyNpcStatsFor(npc, storyProgress = 0) {
  const prog = Math.max(0, Math.min(STAGES.length, Math.floor(Number(storyProgress) || 0)));
  return {
    maxHp: combatMagnitude(Math.round(npc.baseHp + prog * (npc.hpPerStage || 0)), 1),
    atk: combatMagnitude(Math.round(npc.baseAtk + prog * (npc.atkPerStage || 0)), 1),
  };
}

/**
 * 味方NPC＆古参同僚の固有スキル定義（新兵・一般味方兵は null）
 */
export function allySkillProfile(ally) {
  if (!ally) return null;
  if (ally.isStoryNpc) {
    switch (ally.id) {
      case 'toudou':
        return { id: 'toudou_cleave', label: '鬨の一閃!', cooldown: 9.5, mult: 1.85, range: 94, arc: 1.85, rallyRadius: 150 };
      case 'mio':
        return { id: 'mio_barrier', label: '浄化陣!', cooldown: 11.0, mult: 1.75, radius: 112, heal: 12 };
      case 'genta':
        return { id: 'genta_thrust', label: '突貫!', cooldown: 8.5, mult: 1.75, length: 116, width: 38, knock: 150 };
      case 'sayo':
        return { id: 'sayo_volley', label: '三連矢!', cooldown: 8.0, mult: 0.92, arrows: 3, spread: 0.16, range: 265 };
      default:
        return null;
    }
  }
  if (ally.isPeer && (ally.survived || 0) >= 3) {
    const veteran = (ally.survived || 0) >= 8;
    const cooldown = veteran ? 8.5 : 10.5;
    const mult = veteran ? 1.65 : 1.45;
    const specialty = peerSoldierSpecialty(ally);
    if (specialty === 'spear') {
      return { id: 'peer_thrust', shortTag: '突', label: '突!', cooldown, mult, length: 86, width: 30, knock: 115 };
    }
    if (ally.weapon === 'bow') {
      return { id: 'peer_double', shortTag: '連', label: '連射!', cooldown, mult: veteran ? 0.96 : 0.88, arrows: 2, spread: 0.12, range: 245 };
    }
    if (specialty === 'sword') {
      return { id: 'peer_cleave', shortTag: '薙', label: '薙!', cooldown, mult, range: 68, arc: 1.5 };
    }
    return null; // shinobi growth comes from meaningful-use mastery instead
  }
  return null;
}

const WEAPON_LABELS = {
  katana: '太刀', spear: '槍', bow: '弓', kunai: '苦無', shuriken: '手裏剣', talisman: '符',
};

function weaponLabelFor(weapon) {
  return WEAPON_LABELS[weapon] || '太刀';
}

/** Real cooldown/multiplier numbers behind each named ally skill, shared by the detail view. */
function allySkillDetailText(sk) {
  if (!sk) return '';
  const cd = String(Math.round(Number(sk.cooldown) * 10) / 10);
  switch (sk.id) {
    case 'peer_thrust':
      return `槍で前方の敵を突く（間合い${sk.length}・威力×${sk.mult}・再使用${cd}秒）`;
    case 'peer_cleave':
      return `前方の扇範囲を薙ぎ払う（間合い${sk.range}・威力×${sk.mult}・再使用${cd}秒）`;
    case 'peer_double':
      return `矢${sk.arrows}本を扇状に射つ（射程${sk.range}・威力×${sk.mult}・再使用${cd}秒）`;
    case 'toudou_cleave':
      return `前方の扇範囲を大薙ぎし、周囲の味方を鼓舞する（間合い${sk.range}・威力×${sk.mult}・再使用${cd}秒）`;
    case 'mio_barrier':
      return `周囲の妖魔へ法力結界を放ち、味方を${sk.heal}回復する（範囲${sk.radius}・威力×${sk.mult}・再使用${cd}秒）`;
    case 'genta_thrust':
      return `踏み込む直線の突きで敵を押し返す（距離${sk.length}・威力×${sk.mult}・再使用${cd}秒）`;
    case 'sayo_volley':
      return `矢${sk.arrows}本を扇状に放つ（射程${sk.range}・威力×${sk.mult}・再使用${cd}秒）`;
    default:
      return '';
  }
}

/**
 * A roster peer's real battle numbers, matching BattleWorld's peer construction:
 * toughness-bonus + gear HP, base + gear attack, and the combined physical guard.
 */
export function allySoldierDefense(weapon) {
  return weapon === 'katana' || weapon === 'spear' ? .20 : 0;
}

export function peerCombatStats(peer) {
  const baseHp = combatMagnitude(peer?.maxHp, 1);
  const baseAtk = combatMagnitude(peer?.atk, 1);
  const toughness = peerToughnessStats(baseHp, peer?.toughness);
  const gear = peerGearTotals(peer || {});
  const soldierMeleeGuard = allySoldierDefense(peer?.weapon);
  const soldierHpBonus = soldierMeleeGuard ? Math.round(baseHp * .25) : 0;
  const guard = Math.min(.60, Math.max(0, (toughness.guard || 0) + (gear.guard || 0)));
  const gearHpBonus = Math.max(0, gear.maxHp || 0);
  const gearAtkBonus = Math.max(0, gear.atk || 0);
  return {
    baseHp,
    baseAtk,
    toughnessHpBonus: Math.max(0, toughness.maxHp - baseHp),
    gearHpBonus,
    gearAtkBonus,
    soldierHpBonus,
    soldierMeleeGuard,
    toughnessGuard: toughness.guard,
    gearGuard: gear.guard || 0,
    effectiveHp: combatMagnitude(toughness.maxHp + gearHpBonus + soldierHpBonus, 1),
    effectiveAtk: combatMagnitude(baseAtk + gearAtkBonus, 1),
    guard,
    meleeGuard: Math.min(.60, guard + soldierMeleeGuard),
    moveSpeed: gear.moveSpeed || 0,
  };
}

/**
 * Everything the council detail view shows about one person, from real data only.
 * Roster peers/recruit candidates report effective HP/attack (with base breakdown);
 * authored story NPCs keep their separate story-progress growth and base-only stats.
 */
export function peerDetailInfo(unit, { storyNpc = false, storyProgress = 0 } = {}) {
  if (!unit || typeof unit !== 'object') return null;
  const weapon = RECRUIT_WEAPONS.includes(unit.weapon) || unit.weapon === 'talisman' ? unit.weapon : 'katana';
  const profile = storyNpc
    ? allySkillProfile({ isStoryNpc: true, id: unit.id })
    : allySkillProfile({ isPeer: true, survived: unit.survived || 0, weapon, soldierWeapon:unit.soldierWeapon });
  const skill = profile
    ? { id: profile.id, name: profile.label, detail: allySkillDetailText(profile), cooldown: profile.cooldown, mult: profile.mult }
    : null;
  const classId = peerClassOf({ weapon });
  const specialty = storyNpc ? null : peerSoldierSpecialty(unit);
  const abilities = [];
  const mastery = [];
  const gear = [];
  let hp;
  let atk;
  let guard = 0;
  let meleeGuard = 0;
  let growthNote;
  let skillNote = '';

  if (storyNpc) {
    const stats = storyNpcStatsFor(unit, storyProgress);
    hp = { kind: 'base', effective: stats.maxHp, base: stats.maxHp, toughnessBonus: 0, gearBonus: 0 };
    atk = { kind: 'base', effective: stats.atk, base: stats.atk, gearBonus: 0 };
    growthNote = '物語の進行で成長（名簿外）';
  } else {
    const stats = peerCombatStats(unit);
    hp = {
      kind: 'effective', effective: stats.effectiveHp, base: stats.baseHp,
      toughnessBonus: stats.toughnessHpBonus, gearBonus: stats.gearHpBonus, soldierBonus: stats.soldierHpBonus,
    };
    atk = { kind: 'effective', effective: stats.effectiveAtk, base: stats.baseAtk, gearBonus: stats.gearAtkBonus };
    guard = stats.guard;
    meleeGuard = stats.meleeGuard;
    growthNote = '生還した戦数で成長（最大HP・攻撃・耐久）';
    if (!skill) {
      skillNote = specialty === 'axe' || specialty === 'hammer'
        ? `固有技なし（${SOLDIER_WEAPONS[specialty].hint}）`
        : isShinobiWeapon(weapon)
        ? '固有技なし（忍具の働きと習熟で成長）'
        : '固有技なし（通常攻撃のみ・古参＝生存3戦で解放）';
    }
    if (isHealerWeapon(weapon)) {
      const heal = healAmountFor({ atk: stats.effectiveAtk, mastery: unit.mastery });
      abilities.push({
        id: 'ally_heal', name: '単体回復',
        detail: `範囲内の最も負傷した味方1人を最大${heal}回復（射程${ALLY_HEAL.range}・再使用${healCooldownFor(weapon)}秒）`,
      });
    }
    if (isShinobiWeapon(weapon)) {
      abilities.push({
        id: 'smoke', name: '煙',
        detail: `敵の注意を${NINJA_TOOLS.smoke.duration}秒そらす（再使用${NINJA_TOOLS.smoke.cooldown}秒）`,
      });
      abilities.push({
        id: 'powder', name: '煙球',
        detail: `当たった敵の攻撃を${NINJA_TOOLS.powder.disrupt}秒止める（射程${NINJA_TOOLS.powder.range}・再使用${NINJA_TOOLS.powder.cooldown}秒）`,
      });
      abilities.push({
        id: 'caltrops', name: '撒菱',
        detail: `踏んだ敵の移動を${Math.round((1 - NINJA_TOOLS.caltrops.slowFactor) * 100)}%鈍らせる（${NINJA_TOOLS.caltrops.duration}秒・再使用${NINJA_TOOLS.caltrops.cooldown}秒）`,
      });
    }
    if (peerClassOf(unit) === 'soldier') {
      abilities.push({ id: 'frontline', name: '前線', detail: '上下の一定範囲で敵の前進を止め、後衛を守る。転倒すると列が空く。' });
      const pts = guardMasteryPoints(unit.guardMastery);
      mastery.push({ id: 'guard', label: '護', points: pts, level: masteryLevel(pts),
        detail: 'オートガードで被害 ' + Math.round((1 - autoGuardDamageMult(pts)) * 100) + '%軽減' });
    }
    const recoveryPts = recoveryMasteryPoints(unit.recoveryMastery);
    mastery.push({ id: 'recovery', label: '自然治癒', points: recoveryPts, level: masteryLevel(recoveryPts),
      detail: '戦闘中、' + recoveryInterval(recoveryPts) + '秒ごとにHP +1' });
    const m = normalizeMastery(unit.mastery);
    if (m.heal > 0) {
      mastery.push({
        id: 'heal', label: MASTERY.labels.heal, points: m.heal, level: masteryLevel(m.heal),
        bonus: masteryHealBonus(m), detail: `回復量 +${masteryHealBonus(m)}`,
      });
    }
    if (m.trap > 0) {
      mastery.push({
        id: 'trap', label: MASTERY.labels.trap, points: m.trap, level: masteryLevel(m.trap),
        bonus: masteryTrapBonus(m), detail: `撒菱の持続 +${Math.round(masteryTrapBonus(m) * 0.25 * 100) / 100}秒`,
      });
    }
    for (const slot of GEAR_SLOTS) {
      const inst = unit.equipment?.[slot.id];
      const def = inst && GEAR_ITEMS[inst.itemId];
      if (!def || def.slot !== slot.id) continue;
      gear.push({
        slot: slot.id, slotLabel: slot.label, itemId: def.id, name: def.name,
        quality: inst.quality,
        qualityLabel: QUALITY_LABELS[Math.max(0, Math.min(QUALITY_LABELS.length - 1, Math.floor(Number(inst.quality) || 0)))],
        effect: gearEffectText(inst.itemId, inst.quality, 'peer'),
      });
    }
  }

  const aptitude = storyNpc ? null : peerAptitude(unit);
  if (aptitude && canUseSacredArrow(classId, { harmony: computeHarmony(aptitude.bu, aptitude.hou) })) {
    abilities.push({ id: 'sacred_arrow', name: '破魔矢', detail: '法力だけが効く亡霊には、普通の矢から破魔矢に持ち替える。' });
  }
  return {
    aptitude,
    id: unit.id || null,
    name: unit.name || '',
    epithet: unit.epithet || '',
    displayName: `${unit.epithet || ''}${unit.name || ''}`,
    classId,
    roleLabel: storyNpc ? (unit.role || heroClassLabel(classId)) : heroClassLabel(classId),
    weapon,
    weaponLabel: specialty ? SOLDIER_WEAPONS[specialty].label : weaponLabelFor(weapon),
    portrait: recruitPortrait(unit),
    growth: storyNpc ? 'story' : 'roster',
    growthNote,
    survived: storyNpc ? 0 : Math.max(0, Math.floor(Number(unit.survived) || 0)),
    kills: storyNpc ? 0 : Math.max(0, Math.floor(Number(unit.kills) || 0)),
    level: storyNpc ? 1 : Math.max(1, Math.floor(Number(unit.level) || 1)),
    hp,
    atk,
    guard,
    meleeGuard,
    guardPercent: Math.round(guard * 1000) / 10,
    skill,
    skillNote,
    abilities,
    mastery,
    gear,
  };
}

export function epithetForSurvived(survived) {
  const s = Math.max(0, Math.floor(Number(survived) || 0));
  for (const e of PEER_EPITHETS) {
    if (s >= e.minSurvived) return e.label;
  }
  return '';
}

function weaponColorFor(weapon, gender) {
  if (weapon === 'spear') return '#2563eb';
  if (weapon === 'bow') return '#0f766e';
  if (weapon === 'kunai') return gender === 'female' ? '#5b2a4a' : '#2f3e6b';
  if (weapon === 'shuriken') return gender === 'female' ? '#6b2f55' : '#3b2f6b';
  return '#334e7b';
}

function weaponTrimFor(weapon, gender) {
  if (weapon === 'spear') return '#93c5fd';
  if (weapon === 'bow') return '#5eead4';
  if (weapon === 'kunai') return gender === 'female' ? '#f5d0fe' : '#c7d2fe';
  if (weapon === 'shuriken') return gender === 'female' ? '#fbcfe8' : '#ddd6fe';
  return '#e2e8f0';
}

const RECRUIT_WEAPONS = ['katana', 'spear', 'bow', 'kunai', 'shuriken'];
// Fresh-game roster keeps the ten classical teammates and adds one shinobi + one kunoichi.
const INITIAL_ROSTER_SCHEDULE = [
  { weapon: 'katana' }, { weapon: 'spear' }, { weapon: 'bow' }, { weapon: 'katana' },
  { weapon: 'spear' }, { weapon: 'bow' }, { weapon: 'katana' }, { weapon: 'spear' },
  { weapon: 'bow' }, { weapon: 'katana' },
  { weapon: 'kunai', gender: 'male' }, { weapon: 'shuriken', gender: 'female' },
];
// Ordinary recruitment pool: both genders can be either kunai or shuriken.
const RECRUIT_ARCHETYPES = [
  { weapon: 'katana' }, { weapon: 'spear' }, { weapon: 'bow' },
  { weapon: 'kunai', gender: 'male' }, { weapon: 'katana' }, { weapon: 'bow' },
  { weapon: 'spear' }, { weapon: 'shuriken', gender: 'male' },
  { weapon: 'kunai', gender: 'female' }, { weapon: 'bow' },
  { weapon: 'katana' }, { weapon: 'shuriken', gender: 'female' },
];

function baseStatsForWeapon(weapon) {
  if (weapon === 'bow') return { hp: 76, atk: 8 };
  if (weapon === 'kunai') return { hp: NINJA_WEAPONS.kunai.baseHp, atk: NINJA_WEAPONS.kunai.baseAtk };
  if (weapon === 'shuriken') return { hp: NINJA_WEAPONS.shuriken.baseHp, atk: NINJA_WEAPONS.shuriken.baseAtk };
  if (weapon === 'spear') return { hp: 98, atk: 10 };
  return { hp: 92, atk: 9 };
}

export function createRecruitPeer(usedNames = new Set(), seed = 1, forced = null) {
  const seeded = Math.abs(Math.floor(seed));
  const archetype = forced?.weapon ? null : RECRUIT_ARCHETYPES[seeded % RECRUIT_ARCHETYPES.length];
  const archetypeWeapon = RECRUIT_WEAPONS.includes(forced?.weapon) ? forced.weapon
    : archetype?.weapon || 'katana';
  const soldierWeapon = isSoldierWeapon(archetypeWeapon)
    ? RECRUIT_SOLDIER_SPECIALTIES.includes(forced?.soldierWeapon) ? forced.soldierWeapon : recruitSoldierSpecialty(seeded)
    : null;
  const weapon = soldierWeapon ? (soldierWeapon === 'spear' ? 'spear' : 'katana') : archetypeWeapon;
  let gender = portraitGender(forced) || archetype?.gender;
  if (isShinobiWeapon(weapon) && !gender) gender = seeded % 2 === 1 ? 'male' : 'female';
  const ninja = isShinobiWeapon(weapon);
  let name = forced?.name || '';
  if (!name) {
    let pool = RECRUIT_NAMES.filter(n => !usedNames.has(n));
    if (gender && (ninja || forced?.gender)) {
      const byGender = pool.filter(n => STOCK_PEER_GENDER.get(n) === gender);
      if (byGender.length) pool = byGender;
    }
    if (!pool.length) pool = RECRUIT_NAMES.filter(n => !gender || STOCK_PEER_GENDER.get(n) === gender);
    if (!pool.length) pool = RECRUIT_NAMES;
    name = pool[seeded % pool.length];
    if (!gender) gender = STOCK_PEER_GENDER.get(name);
    if (usedNames.has(name)) name = `${name}${(Number(seed) || 0) % 9 + 1}`;
  }
  usedNames.add(name);
  if (!gender && !ninja) gender = STOCK_PEER_GENDER.get(name);
  if (ninja && !gender) gender = shinobiRoleForGender(gender) === 'kunoichi' ? 'female' : 'male';
  const stats = baseStatsForWeapon(weapon);
  const id = forced?.id || `peer_${seed}_${name}`;
  return {
    id,
    aptitude: peerAptitude({ id }, forced?.aptitudeSalt),
    name,
    portraitId: forced?.portraitId || null,
    gender,
    weapon,
    ...(soldierWeapon ? {soldierWeapon} : {}),
    level: 1,
    survived: 0,
    kills: 0,
    maxHp: stats.hp,
    toughness: 0,
    mastery: normalizeMastery(forced?.mastery),
    guardMastery: 0,
    recoveryMastery: 0,
    equipment: normalizeEquipment(forced?.equipment),
    atk: stats.atk,
    epithet: '',
    color: weaponColorFor(weapon, gender),
    trim: weaponTrimFor(weapon, gender),
  };
}

export function createInitialRoster(specialtySeed = 0) {
  const used = new Set();
  const list = [];
  // Shuffle only specialties between soldier slots. Keep the same role/kit
  // counts and the same original teammate IDs, portraits and non-soldiers.
  // Zero is deterministic for migrations, previews and fixtures.
  const specialties = INITIAL_ROSTER_SCHEDULE.flatMap((slot,i)=>
    isSoldierWeapon(slot.weapon) ? [recruitSoldierSpecialty(i+1)] : []);
  if (specialtySeed) {
    let mixed = Number(specialtySeed) | 0;
    for (let i=specialties.length-1;i>0;i--) {
      mixed = recruitMix(mixed+i);
      const index = mixed % (i+1);
      [specialties[i],specialties[index]]=[specialties[index],specialties[i]];
    }
  }
  let idx = 1, soldier = 0;
  while (list.length < ROSTER_SIZE) {
    const slot = INITIAL_ROSTER_SCHEDULE[list.length] || null;
    const forced = slot ? {...slot, aptitudeSalt: specialtySeed} : null;
    if (forced && isSoldierWeapon(forced.weapon)) forced.soldierWeapon = specialties[soldier++];
    list.push(createRecruitPeer(used, idx++, forced));
  }
  return assignRosterPortraits(list);
}

// ---- 補充候補: 欠員ごとに3人を提示し、選んだ1人だけを名簿へ入れる ----
export const RECRUIT_SHORTLIST_SIZE = 3;
export const RESERVE_LIMIT = 8;
export const RESERVE_DRAW_ID = "reserve_draw";

const RECRUIT_STYLES = [
  { id: 'attack', hp: -.10, atk: 2 },
  { id: 'guard', hp: .16, atk: -1 },
  { id: 'balanced', hp: 0, atk: 0 },
];
export const RECRUIT_STYLE_LABELS = Object.freeze({ attack: '攻撃寄り', guard: '耐久寄り', balanced: '均衡' });

function recruitMix(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}

function createDrawnRecruit(takenNames, seed, option, forced) {
  const mixed = recruitMix(seed);
  const type = forced || RECRUIT_ARCHETYPES[mixed % RECRUIT_ARCHETYPES.length];
  const peer = createRecruitPeer(new Set(takenNames), seed, type);
  const style = RECRUIT_STYLES[(option + recruitMix(seed - option) % RECRUIT_STYLES.length) % RECRUIT_STYLES.length];
  return {
    ...peer,
    maxHp: Math.max(60, Math.round(peer.maxHp * (1 + style.hp)) + ((mixed >>> 9) % 5) - 2),
    atk: Math.max(6, peer.atk + style.atk),
    recruitStyle: style.id,
  };
}

// A liberated warrior comes from the normal recruit pool, with a 3-in-4 veteran roll.
export function createLiberatedRecruit(takenNames, seed) {
  const roll = recruitMix(seed ^ 0x27011);
  const peer = createDrawnRecruit(takenNames, seed, 0, { weapon: 'katana' });
  if (roll % 4 !== 0) {
    peer.maxHp += 10 + ((roll >>> 4) % 11);
    peer.atk += 2 + ((roll >>> 9) % 3);
  }
  return peer;
}

function normalizeRescuedWarriors(raw, roster) {
  const clean = [];
  const names = new Set(roster.map(p => p.name));
  const ids = new Set(roster.map(p => p.id));
  for (const row of Array.isArray(raw) ? raw : []) {
    if (!isSoldierWeapon(row?.weapon)) continue;
    const peer = normalizeStoredPeer(row, clean.length, { requireIdentity: true });
    if (!peer || names.has(peer.name) || ids.has(peer.id)) continue;
    names.add(peer.name); ids.add(peer.id); clean.push(peer);
  }
  return clean;
}

/** Reference sample only: ordinary draw tables, no frontline guarantee or live save. */
export function* recruitReferenceSample() {
  for (let seed = 100; seed < 868; seed++) {
    yield createDrawnRecruit(new Set(), seed, (seed - 100) % RECRUIT_SHORTLIST_SIZE, null);
  }
}

function drawNonce(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

const RECRUIT_SOLDIER_SPECIALTIES = ['sword', 'axe', 'hammer', 'spear'];
function recruitSoldierSpecialty(seed) {
  return RECRUIT_SOLDIER_SPECIALTIES[recruitMix((Number(seed) | 0) ^ 0x4a731) % 4];
}

function guaranteedFrontline(seed) {
  return { weapon:'katana', soldierWeapon:(recruitMix(seed ^ 0x691) & 1) === 0 ? 'axe' : 'hammer' };
}

export function peerSoldierSpecialty(peer) {
  if (!isSoldierWeapon(peer?.weapon) || peer.isStoryNpc) return null;
  return RECRUIT_SOLDIER_SPECIALTIES.includes(peer.soldierWeapon) ? peer.soldierWeapon
    : peer.weapon === 'spear' ? 'spear' : 'sword';
}

function isSoldierWeapon(weapon) {
  return weapon === 'katana' || weapon === 'spear';
}

function normalizeStoredPeer(p, index = 0, { requireIdentity = false } = {}) {
  if (!p || typeof p !== 'object') return null;
  if (requireIdentity && (typeof p.id !== 'string' || !p.id || typeof p.name !== 'string' || !p.name)) return null;
  const survived = Math.max(0, Math.floor(Number(p.survived) || 0));
  const kills = Math.max(0, Math.floor(Number(p.kills) || 0));
  const weapon = RECRUIT_WEAPONS.includes(p.weapon) ? p.weapon : 'katana';
  const appearanceGender = p.appearance?.role === 'kunoichi' ? 'female'
    : p.appearance?.role === 'shinobi' ? 'male' : undefined;
  const gender = stockPeerGender(p) || appearanceGender ||
    (isShinobiWeapon(weapon) ? 'male' : undefined);
  const stats = baseStatsForWeapon(weapon);
  return {
    id: String(p.id || `peer_norm_${index}`),
    aptitude: peerAptitude({ ...p, id: String(p.id || `peer_norm_${index}`) }),
    name: String(p.name || RECRUIT_NAMES[index % RECRUIT_NAMES.length]),
    portraitId: null,
    appearance: p.appearance,
    gender,
    weapon,
    ...(isSoldierWeapon(weapon) ? {soldierWeapon: peerSoldierSpecialty({...p,weapon}) || (weapon === 'spear' ? 'spear' : 'sword')} : {}),
    level: Math.max(1, Math.floor(Number(p.level) || (1 + Math.floor(survived / 2)))),
    survived,
    kills,
    toughness: boundedToughness(p.toughness),
    ...(Object.hasOwn(RECRUIT_STYLE_LABELS, p.recruitStyle) ? { recruitStyle: p.recruitStyle } : {}),
    mastery: normalizeMastery(p.mastery),
    guardMastery: isSoldierWeapon(weapon) ? guardMasteryPoints(p.guardMastery) : 0,
    recoveryMastery: recoveryMasteryPoints(p.recoveryMastery),
    ...(!requireIdentity ? normalizeSpecialization(p, peerClassOf({weapon})) : {}),
    ...(!requireIdentity ? normalizeSecretArt(p, peerClassOf({weapon})) : {}),
    equipment: normalizeEquipment(p.equipment),
    maxHp: Math.floor(combatMagnitude(p.maxHp, 60, isShinobiWeapon(weapon) ? stats.hp : weapon === 'bow' ? 76 : 94)),
    atk: Math.floor(combatMagnitude(p.atk, 6, isShinobiWeapon(weapon) ? stats.atk : 9)),
    epithet: epithetForSurvived(survived),
    color: p.color || weaponColorFor(weapon, gender),
    trim: p.trim || weaponTrimFor(weapon, gender),
  };
}

function claimRecruitCandidate(peer, takenNames, takenIds) {
  let name = peer.name;
  let id = peer.id;
  let n = 2;
  while (takenNames.has(name) || takenIds.has(id)) {
    if (takenNames.has(name)) name = `${peer.name}${n}`;
    id = `${peer.id}_${n}`;
    n += 1;
  }
  takenNames.add(name);
  takenIds.add(id);
  return name === peer.name && id === peer.id ? peer : { ...peer, name, id };
}

export function recruitFaceAlreadyOwned(save,candidate) {
  const key=recruitFaceKey(candidate);
  return !!key && [...(save?.roster||[]),...(save?.reserveRoster||[])].some(p=>recruitFaceKey(p)===key);
}

function nonduplicateSlate(owned,slate,redraw) {
  const seen=new Set(owned.map(recruitFaceKey).filter(Boolean));
  return slate.map((p,i) => {
    let placed=fitUnclaimedRecruit(p,seen);
    if (!placed && redraw) for(let tries=0; !placed && tries<32; tries++) placed=fitUnclaimedRecruit(redraw(i),seen);
    placed ??= p;
    const key=recruitFaceKey(placed);
    if(key)seen.add(key);
    return placed;
  });
}

/**
 * Reconciles a roster's vacancies with save-stable shortlists (ideally 3 per vacancy).
 * Stored offers/candidates are kept as-is; missing vacancies get deterministic candidates
 * seeded from nextPeerSeed. If no soldier (katana/spear) remains and no stored offer shows
 * one, every shortlist is guaranteed a viable soldier candidate. Pure and idempotent.
 */
export function reconcileRecruitBoard(roster, rawOffers = [], seedStart = 100, reserve = []) {
  const list = Array.isArray(roster) ? roster.filter(Boolean).slice(0, ROSTER_SIZE) : [];
  const capacity = Math.max(0, ROSTER_SIZE - list.length);
  let seed = Math.max(10, Math.floor(Number(seedStart) || 100));
  if (capacity === 0) return { roster: list, offers: [], nextPeerSeed: seed };

  const takenNames = new Set([...list, ...reserve].map(p => p.name));
  const takenIds = new Set([...list, ...reserve].map(p => p.id));
  const kept = [];
  for (const entry of Array.isArray(rawOffers) ? rawOffers : []) {
    if (kept.length >= capacity) break;
    const rawCandidates = Array.isArray(entry?.candidates) ? entry.candidates : [];
    const candidates = [];
    for (const raw of rawCandidates) {
      if (candidates.length >= RECRUIT_SHORTLIST_SIZE) break;
      if (!raw || !RECRUIT_WEAPONS.includes(raw.weapon)) continue;
      const cand = normalizeStoredPeer(raw, 0, { requireIdentity: true });
      if (!cand || takenNames.has(cand.name) || takenIds.has(cand.id)) continue;
      takenNames.add(cand.name);
      takenIds.add(cand.id);
      candidates.push(cand);
    }
    if (!candidates.length) continue;
    const rawId = typeof entry?.id === 'string' && entry.id ? entry.id : '';
    const id = rawId && !kept.some(o => o.id === rawId) ? rawId : `vac_${candidates[0].id}`;
    kept.push({ id, candidates, revealed: entry.revealed !== false, draw: drawNonce(entry.draw) });
  }

  const offers = kept.map(o => ({ ...o, candidates: o.candidates.slice() }));
  const newCandidate = (forced = null, option = 0) => {
    const peer = createDrawnRecruit(takenNames, seed, option, forced);
    seed += 1;
    return claimRecruitCandidate(peer, takenNames, takenIds);
  };

  // Stored shortlists stay stable; only short ones are topped up to the normal size.
  for (const offer of offers) {
    while (offer.candidates.length < RECRUIT_SHORTLIST_SIZE) offer.candidates.push(newCandidate(null, offer.candidates.length));
  }

  const rosterHasSoldier = list.some(p => isSoldierWeapon(p.weapon));
  if (!rosterHasSoldier) {
    for (const offer of offers) {
      if (offer.candidates.some(c => isSoldierWeapon(c.weapon))) continue;
      const soldier = newCandidate(guaranteedFrontline(seed));
      offer.candidates = [...offer.candidates.slice(0, RECRUIT_SHORTLIST_SIZE - 1), soldier];
    }
  }

  while (offers.length < capacity) {
    const firstSeed = seed;
    const candidates = [];
    for (let k = 0; k < RECRUIT_SHORTLIST_SIZE; k++) {
      const forced = k === 0 && !rosterHasSoldier
        ? guaranteedFrontline(seed)
        : null;
      candidates.push(newCandidate(forced, k));
    }
    offers.push({ id: `vac_${firstSeed}`, candidates, revealed: false, draw: 0 });
  }

  const flat = offers.flatMap(o => o.candidates);
  const assigned = assignRosterPortraits([...list, ...flat, ...reserve]);
  const rosterOut = assigned.slice(0, list.length);
  let cursor = list.length;
  const finalOffers = offers.map(o => {
    const candidates = assigned.slice(cursor, cursor + o.candidates.length);
    cursor += o.candidates.length;
    return { ...o, candidates };
  });
  return { roster: rosterOut, offers: finalOffers, nextPeerSeed: seed };
}

export function assignReserveToField(save, reserveId, activeId = null) {
  const active = [...save.roster], reserves = [...(save.reserveRoster || [])];
  const index = reserves.findIndex(p=>p.id===reserveId);
  const activeIndex = active.findIndex(p=>p.id===activeId);
  if (index < 0 || (active.length >= ROSTER_SIZE && activeIndex < 0) ||
      (activeId !== null && activeIndex < 0)) return { ok:false,save };
  const incoming = reserves[index];
  if (activeIndex >= 0) {
    reserves[index] = active[activeIndex]; active[activeIndex] = incoming;
  } else {
    reserves.splice(index,1); active.push(incoming);
  }
  const blocked = [...reserves,...(save.rescuedWarriors||[]),...(save.reserveOffer?.candidates||[])];
  const board = reconcileRecruitBoard(active,save.recruitOffers,save.nextPeerSeed,blocked);
  return {ok:true,save:{...save,roster:board.roster,reserveRoster:reserves,
    recruitOffers:board.offers,nextPeerSeed:board.nextPeerSeed}};
}

function drawReserveCandidates(save, expectedDraw) {
  const stock = save.reserveRoster || [];
  const old = save.reserveOffer;
  if (stock.length >= RESERVE_LIMIT || drawNonce(old?.draw) !== expectedDraw) return {ok:false,reason:'stale_draw',save};
  const retained = [...save.roster,...stock,...(save.rescuedWarriors||[]),
    ...(save.recruitOffers||[]).flatMap(o=>o.candidates)];
  const recent = [...retained,...(old?.candidates||[])];
  const names = new Set(recent.map(p=>p.name)), ids = new Set(recent.map(p=>p.id));
  let seed = Math.max(10, Math.floor(Number(save.nextPeerSeed) || 100));
  const drawn = [];
  for (let i=0;i<RECRUIT_SHORTLIST_SIZE;i++) drawn.push(claimRecruitCandidate(createDrawnRecruit(names,seed++,i,null),names,ids));
  const candidates = nonduplicateSlate([...save.roster,...stock,...(save.rescuedWarriors||[])],
    assignRosterPortraits([...retained,...drawn]).slice(-RECRUIT_SHORTLIST_SIZE),
    i=>claimRecruitCandidate(createDrawnRecruit(names,seed++,i,null),names,ids));
  const offer = { id:RESERVE_DRAW_ID, candidates, revealed:true, draw:expectedDraw+1 };
  return {ok:true,offer,save:{...save,reserveOffer:offer,nextPeerSeed:seed}};
}

/** Reveal a save-stable initial draw, or replace only the requested shortlist for free. */
export function drawRecruitCandidates(save, vacancyId, expectedDraw) {
  if (vacancyId === RESERVE_DRAW_ID) return drawReserveCandidates(save,expectedDraw);
  const roster = Array.isArray(save?.roster) ? save.roster : [];
  const offers = Array.isArray(save?.recruitOffers) ? save.recruitOffers : [];
  const offer = offers.find(o => o.id === vacancyId);
  if (!offer || roster.length >= ROSTER_SIZE || drawNonce(offer.draw) !== expectedDraw) {
    return { ok: false, reason: 'stale_draw', save };
  }
  let nextSeed = Math.max(10, Math.floor(Number(save.nextPeerSeed) || 100));
  let candidates = offer.candidates;
  if (offer.revealed !== false) {
    const retained = [...roster, ...offers.filter(o => o !== offer).flatMap(o => o.candidates), ...(save.rescuedWarriors || []), ...(save.reserveRoster || []), ...(save.reserveOffer?.candidates || [])];
    const takenNames = new Set([...retained, ...offer.candidates].map(p => p.name));
    const takenIds = new Set([...retained, ...offer.candidates].map(p => p.id));
    const frontlineMissing = !roster.some(p => isSoldierWeapon(p.weapon));
    candidates = [];
    for (let k = 0; k < RECRUIT_SHORTLIST_SIZE; k++) {
      const forced = k === 0 && frontlineMissing
        ? guaranteedFrontline(nextSeed)
        : null;
      const peer = createDrawnRecruit(takenNames, nextSeed++, k, forced);
      candidates.push(claimRecruitCandidate(peer, takenNames, takenIds));
    }
    candidates = assignRosterPortraits([...retained, ...candidates]).slice(-RECRUIT_SHORTLIST_SIZE);
  }
  candidates=nonduplicateSlate([...roster,...(save.reserveRoster||[]),...(save.rescuedWarriors||[])],candidates);
  const nextOffer = { ...offer, candidates, revealed: true, draw: expectedDraw + 1 };
  return { ok: true, save: {
    ...save,
    nextPeerSeed: nextSeed,
    recruitOffers: offers.map(o => o === offer ? nextOffer : o),
  }, offer: nextOffer };
}

/** Finds a candidate and its vacancy shortlist in the current save. */
export function findRecruitCandidate(save, candidateId) {
  if (!candidateId) return null;
  for (const offer of Array.isArray(save?.recruitOffers) ? save.recruitOffers : []) {
    const candidate = (offer?.candidates || []).find(c => c && c.id === candidateId);
    if (candidate) return { offer, candidate };
  }
  return null;
}

/**
 * Chooses one candidate for its vacancy. Pure: fills the roster slot, drops only that
 * vacancy's shortlist, and leaves every other living member and shortlist untouched.
 */
export function selectRecruitCandidate(save, candidateId) {
  const roster = Array.isArray(save?.roster) ? save.roster : [];
  const offers = Array.isArray(save?.recruitOffers) ? save.recruitOffers : [];
  const reserve = Array.isArray(save?.rescuedWarriors) ? save.rescuedWarriors : [];
  const rescued = reserve.find(p => p.id === candidateId);
  const reserveCandidate = save?.reserveOffer?.candidates?.find(p=>p.id===candidateId);
  const reserves = save?.reserveRoster || [];
  const toReserve = !!reserveCandidate || (!!rescued && roster.length >= ROSTER_SIZE);
  const found = rescued ? { candidate: rescued, offer: offers[0] } : reserveCandidate
    ? {candidate:reserveCandidate,offer:save.reserveOffer} : findRecruitCandidate(save,candidateId);
  if (!found) return { ok: false, reason: 'missing_candidate', save };
  if (toReserve ? reserves.length >= RESERVE_LIMIT : roster.length >= ROSTER_SIZE) return { ok: false, reason: 'roster_full', save };
  const { candidate } = found;
  if (!rescued && found.offer.revealed === false) return { ok: false, reason: 'unrevealed', save };
  if ([...roster,...reserves].some(p => p && (p.id === candidate.id || p.name === candidate.name))) {
    return { ok: false, reason: 'duplicate', save };
  }
  if (recruitFaceAlreadyOwned(save,candidate)) return {ok:false,reason:'duplicate_face',save};
  const peer = { ...candidate, epithet: epithetForSurvived(candidate.survived) };
  const nextSave = {
    ...save,
    roster: toReserve ? roster : [...roster,peer],
    reserveRoster: toReserve ? [...reserves,peer] : reserves,
    reserveOffer: reserveCandidate ? null : save.reserveOffer || null,
    recruitOffers: toReserve ? offers : offers.filter(o => o !== found.offer),
    ...(rescued ? { rescuedWarriors: reserve.filter(p => p !== rescued) } : {}),
  };
  return { ok: true, save: nextSave, peer, toReserve, vacancyId: found.offer?.id || null };
}

// Free trial weapons for the soldier only. Values multiply the same trained base.
export const SOLDIER_WEAPONS = Object.freeze({
  sword: Object.freeze({ label:'剣', hint:'速い／威力・間合いは標準', damageMult:1, rangeMult:1, arcMult:1 }),
  axe: Object.freeze({ label:'斧', hint:'遅い／高威力／短い間合い', damageMult:2.45, rangeMult:.82, arcMult:1.05, duration:.39, contact:.17, knock:100, maxTargets:2 }),
  hammer: Object.freeze({ label:'ハンマー', hint:'かなり遅い／非常に高威力／標準の間合い', damageMult:4.20, rangeMult:1, arcMult:.88, duration:.60, contact:.29, knock:125, maxTargets:2 }),
  spear: Object.freeze({ label:'槍', hint:'やや遅い／標準の威力／長い間合い・狭い突き', damageMult:1.0, rangeMult:1.46, arcMult:.37, duration:.30, contact:.11, knock:60, maxTargets:2 }),
});
export function normalizeSoldierWeapon(id) {
  return typeof id === 'string' && Object.hasOwn(SOLDIER_WEAPONS, id) ? id : 'sword';
}
export function chooseSoldierWeapon(save, weapon) {
  if (!save || normalizeHeroClass(save.heroClass) !== 'soldier' || !Object.hasOwn(SOLDIER_WEAPONS, weapon) ||
      normalizeSoldierWeapon(save.soldierWeapon) === weapon) return null;
  return {...save,soldierWeapon:weapon};
}

export function createInitialSave(heroClass = DEFAULT_HERO_CLASS, specialtySeed = 0) {
  const skills = {};
  for (const s of [...BU_SKILLS, ...HOU_SKILLS]) {
    skills[s.id] = 0;
  }
  return {
    version: SAVE_VERSION,
    soldierWeapon: 'sword',
    toughness: 0,
    guardMastery: 0,
    recoveryMastery: 0,
    battlesTotal: 0,
    battlesSurvived: 0,
    merit: 0,
    meritPointsClaimed: 0,
    points: 2,
    clearedStages: [],
    bestStage: 0,
    totalKills: 0,
    totalYokaiKills: 0,
    bestCombo: 0,
    fallenCount: 0,
    fallenLog: [],
    materials: normalizeMaterials(null),
    heroClass: isHeroClassId(heroClass) ? heroClass : DEFAULT_HERO_CLASS,
    equipment: emptyEquipment(),
    gearBag: [],
    roster: createInitialRoster(specialtySeed),
    recruitOffers: [],
    rescuedWarriors: [],
    reserveRoster: [],
    reserveOffer: null,
    nextPeerSeed: 100,
    story: createInitialStory(),
    skills,
  };
}

export function normalizeSave(raw) {
  const base = createInitialSave();
  if (!raw || typeof raw !== 'object') return base;
  base.materials = normalizeMaterials(raw.materials);
  base.heroClass = normalizeHeroClass(raw.heroClass);
  Object.assign(base, normalizeSpecialization(raw, heroClassOf(base)), normalizeSecretArt(raw, heroClassOf(base)));
  base.soldierWeapon = normalizeSoldierWeapon(raw.soldierWeapon);
  base.toughness = boundedToughness(raw.toughness);
  base.guardMastery = heroClassOf(base) === 'soldier' ? guardMasteryPoints(raw.guardMastery) : 0;
  base.recoveryMastery = recoveryMasteryPoints(raw.recoveryMastery);
  base.equipment = normalizeEquipment(raw.equipment);
  base.gearBag = normalizeGearBag(raw.gearBag);
  base.merit = Math.max(0, Math.floor(Number(raw.merit) || 0));
  base.points = Math.max(0, Math.floor(Number(raw.points) || 0));
  base.battlesTotal = Math.max(0, Math.floor(Number(raw.battlesTotal) || 0));
  base.battlesSurvived = Math.max(0, Math.floor(Number(raw.battlesSurvived) || 0));
  base.meritPointsClaimed = Math.max(0, Math.floor(Number(raw.meritPointsClaimed) || 0));
  base.totalKills = Math.max(0, Math.floor(Number(raw.totalKills) || 0));
  base.totalYokaiKills = Math.max(0, Math.floor(Number(raw.totalYokaiKills) || 0));
  base.bestCombo = Math.max(0, Math.floor(Number(raw.bestCombo) || 0));
  base.fallenCount = Math.max(0, Math.floor(Number(raw.fallenCount) || 0));
  base.nextPeerSeed = Math.max(10, Math.floor(Number(raw.nextPeerSeed) || 100));

  if (Array.isArray(raw.clearedStages)) {
    base.clearedStages = [...new Set(raw.clearedStages.map(n => Number(n)).filter(n => Number.isInteger(n) && n >= 1 && n <= STAGES.length))].sort((a, b) => a - b);
  }
  base.bestStage = base.clearedStages.length ? Math.max(...base.clearedStages) : 0;

  if (Array.isArray(raw.fallenLog)) {
    base.fallenLog = raw.fallenLog.filter(x => x && typeof x.name === 'string').slice(0, 8);
  }

  // A present empty roster is a real post-battle state, not an uninitialized save.
  // Saves predating the roster field alone use the historical starting company.
  if (Array.isArray(raw.roster)) {
    // 旧セーブで名簿に入っていた主要キャラ（源太・小夜）を別枠NPCへ移行するため除外
    const filtered = raw.roster.filter(p => {
      if (!p) return false;
      if (p.id === 'peer_genta' || p.id === 'peer_sayo') return false;
      if ((p.name === '源太' || p.name === '小夜') && p.portraitId) return false;
      return true;
    });
    const normalizedPeers = filtered.slice(0, ROSTER_SIZE)
      .map((p, i) => normalizeStoredPeer(p, i))
      .filter(Boolean);
    base.roster = assignRosterPortraits(normalizedPeers);
  }

  // 欠員は補充せず残す。保存済みの短名簿はそのまま、無い欠員ぶんだけ同じ種から作り直す。
  const takenIds = new Set(base.roster.map(p=>p.id)), takenNames = new Set(base.roster.map(p=>p.name));
  const reservePeer = rawPeer => {
    if (typeof rawPeer?.id !== 'string' || !rawPeer.id || typeof rawPeer.name !== 'string' || !rawPeer.name) return null;
    const p = normalizeStoredPeer(rawPeer);
    if (!p || takenIds.has(p.id) || takenNames.has(p.name)) return null;
    takenIds.add(p.id);takenNames.add(p.name);return p;
  };
  base.reserveRoster = (Array.isArray(raw.reserveRoster)?raw.reserveRoster:[]).slice(0,RESERVE_LIMIT).map(reservePeer).filter(Boolean);
  base.rescuedWarriors = normalizeRescuedWarriors(raw.rescuedWarriors, [...base.roster,...base.reserveRoster]);
  for (const p of base.rescuedWarriors) { takenIds.add(p.id);takenNames.add(p.name); }
  const reservedOffers = base.reserveRoster.length < RESERVE_LIMIT && Array.isArray(raw.reserveOffer?.candidates)
    ? raw.reserveOffer.candidates.slice(0,RECRUIT_SHORTLIST_SIZE).map(reservePeer).filter(Boolean) : [];
  const groups = [...base.reserveRoster,...base.rescuedWarriors,...reservedOffers];
  const board = reconcileRecruitBoard(base.roster, raw.recruitOffers, base.nextPeerSeed, groups);
  const occupied = [...board.roster, ...board.offers.flatMap(o => o.candidates)];
  const assigned = assignRosterPortraits([...occupied,...groups]).slice(occupied.length);
  base.reserveRoster = assigned.slice(0,base.reserveRoster.length);
  base.rescuedWarriors = assigned.slice(base.reserveRoster.length,base.reserveRoster.length+base.rescuedWarriors.length);
  if (reservedOffers.length) base.reserveOffer = { id:RESERVE_DRAW_ID,
    candidates:assigned.slice(-reservedOffers.length),revealed:true,draw:drawNonce(raw.reserveOffer.draw) };
  base.roster = board.roster;
  base.recruitOffers = board.offers;
  base.nextPeerSeed = board.nextPeerSeed;

  if (raw.skills && typeof raw.skills === 'object') {
    for (const s of [...BU_SKILLS, ...HOU_SKILLS]) {
      const v = Math.floor(Number(raw.skills[s.id]) || 0);
      base.skills[s.id] = Math.max(0, Math.min(MAX_SKILL_LEVEL, v));
    }
  }
  base.story = normalizeStory(raw.story, base.clearedStages);
  return base;
}

/**
 * 同じ土地でも昼（洗脳正規軍）と夜（妖魔・妖怪）で出現構成と景色を切り替える
 */
export function buildStageForTime(stage, timeOfDay = 'day') {
  const isNight = timeOfDay === 'night';
  const mapUnit = (type) => {
    if (!isNight) {
      // 昼：洗脳された正規軍主体
      if (type === 'gaki') return 'ashigaru';
      if (type === 'oni_minor') return 'spearman';
      if (type === 'ghost_samurai') return 'spearman';
      if (type === 'kitsune') return 'archer';
      if (type === 'tsuchigumo') return 'spearman';
      if (type === 'dai_oni' || type === 'boss_yokai') return 'samurai_captain';
      return type;
    }
    // 夜：妖魔・妖怪・化け物主体
    if (type === 'ashigaru') return 'gaki';
    if (type === 'spearman') return 'ghost_samurai';
    if (type === 'archer') return 'kitsune';
    if (type === 'samurai_captain') return 'dai_oni';
    return type;
  };

  const waves = stage.waves.map((w, waveIndex) => {
    const counts = new Map();
    for (const sp of w.spawns) {
      const nt = mapUnit(sp.type);
      counts.set(nt, (counts.get(nt) || 0) + sp.count);
    }
    // Introduce both only at night in the fourth region; replace, never add, bodies.
    if (isNight && stage.id === 4 && waveIndex < 2) {
      const ghosts = counts.get('ghost_samurai') || 0;
      if (ghosts >= 4) {
        counts.set('ghost_samurai', ghosts - 4);
        counts.set('blood_ogre', 2);
        counts.set('hollow_wraith', 2);
      }
    }
    return { spawns: [...counts.entries()].map(([type, count]) => ({ type, count })) };
  });

  const theme = isNight
    ? (stage.id >= 5 ? 'hyakki_gate' : stage.id === 4 ? 'crimson_pass' : 'night_temple')
    : (stage.id === 2 ? 'fog_river' : 'daylight');

  return {
    ...stage,
    ...battleStoryText(stage.id, isNight ? 'night' : 'day'),
    timeOfDay: isNight ? 'night' : 'day',
    theme,
    yokaiTag: isNight ? '夜の妖魔' : '昼の正規軍',
    mistLevel: isNight ? Math.max(0.4, stage.mistLevel || 0.4) : 0.08,
    waves,
  };
}

export function sumSkillBranch(skills, branchDefs) {
  return branchDefs.reduce((acc, def) => acc + Math.max(0, Math.floor(skills?.[def.id] || 0)), 0);
}

export function skillUpgradeCost(currentLevel) {
  const lv = Math.max(0, Math.floor(currentLevel || 0));
  if (lv >= MAX_SKILL_LEVEL) return Infinity;
  return 1 + Math.floor(lv / 2);
}

export function canUpgradeSkill(save, skillId) {
  const current = save?.skills?.[skillId];
  if (current === undefined) return false;
  if (current >= MAX_SKILL_LEVEL) return false;
  return save.points >= skillUpgradeCost(current);
}

export function upgradeSkill(save, skillId) {
  if (!canUpgradeSkill(save, skillId)) return { save, upgraded: false };
  const cost = skillUpgradeCost(save.skills[skillId]);
  const next = {
    ...save,
    points: save.points - cost,
    skills: {
      ...save.skills,
      [skillId]: save.skills[skillId] + 1,
    },
  };
  return { save: next, upgraded: true };
}

/**
 * 生存戦数と累計戦功の両方を満たした最高階級を返す（100戦生き残って初めて伍長）
 */
export function rankForProgress(battlesSurvived, merit) {
  const b = Math.max(0, Number(battlesSurvived) || 0);
  const m = Math.max(0, Number(merit) || 0);
  let best = RANKS[0];
  for (const r of RANKS) {
    if (b >= r.reqBattles && m >= r.reqMerit) best = r;
  }
  return best;
}

export function nextRankForProgress(battlesSurvived, merit) {
  const current = rankForProgress(battlesSurvived, merit);
  const idx = RANKS.findIndex(r => r.id === current.id);
  return idx >= 0 && idx < RANKS.length - 1 ? RANKS[idx + 1] : null;
}

// Legacy alias kept concise for callers that pass merit only (defaults battles=0)
export function rankForMerit(merit, battlesSurvived = 0) {
  return rankForProgress(battlesSurvived, merit);
}

export function computeHarmony(buLevel, houLevel) {
  const bu = Math.max(0, Math.floor(buLevel || 0));
  const hou = Math.max(0, Math.floor(houLevel || 0));
  const total = bu + hou;
  const diff = Math.abs(bu - hou);
  const ratio = total > 0 ? bu / total : 0.5;

  if (total === 0) {
    return {
      mode: 'balanced',
      label: '均衡',
      bu,
      hou,
      ratio: 0.5,
      diff: 0,
      humanMult: 1.0,
      spiritMult: 1.0,
      wardBreakMult: 1.0,
      spiritGainMult: 1.0,
      flameFollowUp: 0,
      hpMult: 1.0,
    };
  }
  if (total >= 2 && diff <= 1) {
    return {
      mode: 'unified',
      label: '武法合一',
      bu,
      hou,
      ratio,
      diff,
      humanMult: 1.08,
      spiritMult: 1.15,
      wardBreakMult: 1.35,
      spiritGainMult: 1.3,
      flameFollowUp: 0.28,
      hpMult: 1.05,
    };
  }
  if (diff <= 2 && total >= 1) {
    return {
      mode: 'balanced',
      label: '調和',
      bu,
      hou,
      ratio,
      diff,
      humanMult: 1.03,
      spiritMult: 1.05,
      wardBreakMult: 1.15,
      spiritGainMult: 1.15,
      flameFollowUp: 0.12,
      hpMult: 1.0,
    };
  }
  if (bu > hou) {
    return {
      mode: 'bu_focus',
      label: '武偏重',
      bu,
      hou,
      ratio,
      diff,
      humanMult: 1.2,
      spiritMult: 0.9,
      wardBreakMult: 0.85,
      spiritGainMult: 0.9,
      flameFollowUp: 0,
      hpMult: 1.08,
    };
  }
  return {
    mode: 'hou_focus',
    label: '法偏重',
    bu,
    hou,
    ratio,
    diff,
    humanMult: 0.92,
    spiritMult: 1.22,
    wardBreakMult: 1.15,
    spiritGainMult: 1.15,
    flameFollowUp: 0,
    hpMult: 0.92,
  };
}

export function computePlayerStats(save) {
  const normalized = normalizeSave(save);
  const sk = normalized.skills;
  const heroClassId = heroClassOf(normalized);
  const heroClassInfo = heroClassDef(heroClassId);
  const rank = rankForProgress(normalized.battlesSurvived, normalized.merit);
  const buLevel = sumSkillBranch(sk, BU_SKILLS);
  const houLevel = sumSkillBranch(sk, HOU_SKILLS);
  const harmony = computeHarmony(buLevel, houLevel);
  const gear = playerGearTotals(normalized);
  const support = heroClassInfo.kit?.support || {};

  // 序盤は非力な新兵から必死に成り上がる。職ごとに基礎値だけが違い、
  // 階級・鍛錬・装備・武法の調和は従来どおり同じ式で伸びる。
  const baseHp = heroClassInfo.baseHp ?? 98;
  const baseAtk = heroClassInfo.baseAtk ?? 17;
  const toughness = peerToughnessStats(baseHp, heroClassInfo.id === 'soldier' ? normalized.toughness : 0);
  const maxHp = Math.round((toughness.maxHp + rank.hpBonus + sk.bu_armor * 22 + sk.hou_ward * 6 + (gear.maxHp || 0)) * harmony.hpMult);
  const slashDmg = Math.round((baseAtk + rank.atkBonus + sk.bu_blade * 6 + (gear.slashDmg || 0)) * harmony.humanMult);
  const slashRange = 58 + sk.bu_sweep * 6;
  const slashArc = 1.55 + sk.bu_sweep * 0.1;
  const moveSpeed = combatMagnitude(160 + sk.bu_step * 7 + (gear.moveSpeed || 0), 1);
  const dashCooldown = Math.max(0.85, 1.7 - sk.bu_step * 0.08);

  const maxSpirit = 80 + rank.spiritBonus + sk.hou_spirit * 14 + (gear.maxSpirit || 0);
  const spiritGainPerHit = (8 + sk.hou_spirit * 1.4 + (gear.spiritGain || 0)) * harmony.spiritGainMult;
  const talismanDmg = Math.round((28 + rank.spiritBonus * 0.8 + sk.hou_talisman * 9 + (gear.talismanDmg || 0)) * harmony.spiritMult);
  const talismanCount = 1 + (sk.hou_talisman >= 3 ? 1 : 0) + (sk.hou_talisman >= 7 ? 1 : 0);
  const talismanCost = 18;

  const barrierDmg = Math.round((48 + rank.spiritBonus * 1.2 + sk.hou_barrier * 14) * harmony.spiritMult);
  const barrierRadius = Math.round((120 + sk.hou_barrier * 14) * (support.barrierRadiusMult || 1));
  const barrierHealRaw = 10 + sk.hou_barrier * 5 + (gear.barrierHeal || 0);
  const barrierHeal = combatMagnitude(Math.round(barrierHealRaw * (support.barrierHealMult || 1)), 1);
  const barrierCost = support.barrierCost ?? 40;
  const mistResist = Math.min(0.65, sk.hou_ward * 0.1 + (gear.mistResist || 0));
  const guard = Math.min(0.5, Math.max(0, (gear.guard || 0) + toughness.guard));

  return {
    heroClass: heroClassInfo.id,
    rank,
    harmony,
    buLevel,
    houLevel,
    maxHp: combatMagnitude(maxHp, 1),
    slashDmg: combatMagnitude(slashDmg, 1),
    slashRange,
    slashArc,
    moveSpeed,
    dashCooldown,
    maxSpirit: combatMagnitude(maxSpirit, 1),
    spiritGainPerHit: combatMagnitude(spiritGainPerHit, 1),
    talismanDmg: combatMagnitude(talismanDmg, 1),
    talismanCount,
    talismanCost,
    barrierDmg: combatMagnitude(barrierDmg, 1),
    barrierRadius,
    barrierHeal,
    barrierCost,
    mistResist,
    guard,
  };
}

/**
 * 物理（武）と法力（法）の相性計算
 * - 法力は人間に極めて効きにくい（18%ダメージ・spiritIneffective）
 * - 物理は霊障持ち妖魔に弾かれる（20%ダメージ・resisted）
 * - 法力で霊障を砕く（2.6倍特効）→ 破魔ブレイク後は物理1.9倍大ダメージ
 */
export function computeDamage({
  baseDamage,
  kind = 'physical',
  targetIsYokai = false,
  targetWard = 0,
  targetBroken = false,
  harmony = null,
}) {
  // Weapon/skill attributes are capped, but hit multipliers (finishers etc.)
  // still apply after the cap, rather than losing the benefit at high stats.
  const n = Number(baseDamage);
  const dmg = Number.isFinite(n) && n <= Number.MAX_VALUE / 64 ? Math.max(1, n) : 1;
  const h = harmony || computeHarmony(0, 0);
  let hpDamage = dmg;
  let wardDamage = 0;
  let flameDamage = 0;
  let resisted = false;
  let spiritIneffective = false;
  let brokeWard = false;

  if (!targetIsYokai && kind === 'spirit') {
    // 破魔符・浄化結界は人間にはほぼ効かない
    hpDamage = Math.max(1, Math.round(dmg * 0.18));
    spiritIneffective = true;
  } else if (targetIsYokai && targetWard > 0) {
    if (kind === 'physical') {
      hpDamage = Math.max(1, Math.round(dmg * 0.2));
      wardDamage = Math.max(1, Math.round(dmg * 0.1 * h.wardBreakMult));
      resisted = true;
      if (h.flameFollowUp > 0) {
        flameDamage = Math.max(1, Math.round(dmg * h.flameFollowUp));
        wardDamage += Math.round(flameDamage * 1.4);
      }
    } else {
      wardDamage = Math.max(1, Math.round(dmg * 2.6 * h.wardBreakMult));
      hpDamage = Math.max(1, Math.round(dmg * 0.72));
    }
    if (targetWard - wardDamage <= 0) {
      brokeWard = true;
      hpDamage += Math.round(dmg * 0.45);
    }
  } else if (targetBroken) {
    hpDamage = kind === 'physical'
      ? Math.max(1, Math.round(dmg * 1.9))
      : Math.max(1, Math.round(dmg * 1.25));
    if (kind === 'physical' && h.flameFollowUp > 0) {
      flameDamage = Math.max(1, Math.round(dmg * h.flameFollowUp));
    }
  } else if (kind === 'physical' && h.flameFollowUp > 0 && targetIsYokai) {
    flameDamage = Math.max(1, Math.round(dmg * h.flameFollowUp));
  }

  return {
    hpDamage,
    wardDamage,
    flameDamage,
    totalHpDamage: hpDamage + flameDamage,
    resisted,
    spiritIneffective,
    brokeWard,
  };
}

export function isStageUnlocked(save, stageId) {
  if (stageId <= 1) return true;
  const cleared = save?.clearedStages || [];
  return cleared.includes(stageId - 1);
}

/**
 * 戦闘終了時の同僚パーマデス処理＆生存者成長＆新兵補充
 */
export const PEER_TOUGHNESS_MAX = 1000;
export const PEER_TOUGHNESS_PER_BATTLE = 40;

function boundedToughness(value, cap = PEER_TOUGHNESS_MAX) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(cap, Math.floor(n))) : 0;
}

export function peerToughnessStats(baseHp, toughness) {
  baseHp = combatMagnitude(baseHp, 1);
  const scale = boundedToughness(toughness) / PEER_TOUGHNESS_MAX;
  return { maxHp: combatMagnitude(baseHp + Math.floor(baseHp * .10 * scale), 1), guard: .15 * scale };
}

// Auto-guard uses the same Lv 1/2/3 thresholds as other mastery branches.
export const GUARD_MASTERY_PER_BATTLE = MASTERY.perBattleCap;
export function guardMasteryPoints(points, earned = 0) {
  const cap = MASTERY.thresholds.at(-1);
  return Math.min(cap, boundedToughness(points, cap) + boundedToughness(earned, GUARD_MASTERY_PER_BATTLE));
}

export const RECOVERY_MASTERY_PER_BATTLE = MASTERY.perBattleCap;
export function recoveryMasteryPoints(points, restored = 0) {
  const cap = MASTERY.thresholds.at(-1);
  return Math.min(cap, boundedToughness(points, cap) + boundedToughness(restored, RECOVERY_MASTERY_PER_BATTLE));
}

export function recoveryInterval(points) {
  return 12 - masteryLevel(recoveryMasteryPoints(points));
}

export function autoGuardDamageMult(points) {
  return .5 - .05 * masteryLevel(guardMasteryPoints(points));
}

// The original enemy hit counts before armor, passive defense, or active guard.
export function creditIncomingToughness(unit, rawDamage) {
  if ((unit.isPeer || unit.id === 'player') && !unit.isStoryNpc && unit.trainingBaseHp > 0 &&
      Number.isFinite(rawDamage) && rawDamage > 0) {
    unit.toughnessDamage = Math.min(unit.trainingBaseHp, (unit.toughnessDamage || 0) + rawDamage);
  }
}

export function peerPhysicalHit(unit, damage, melee = false, rawDamage = damage) {
  if (!unit.alive || !(damage > 0) || !Number.isFinite(damage)) return 0;
  const earned = unit.isPeer && !unit.isStoryNpc ? (unit.toughnessGuard || 0) + (unit.gearGuard || 0) : 0;
  const innate = melee && !unit.isStoryNpc ? unit.soldierMeleeGuard || 0 : 0;
  const guard = Math.min(.60, Math.max(0, earned + innate));
  const taken = Math.min(unit.hp, guard > 0 ? Math.max(1, Math.round(damage * (1 - guard))) : damage);
  if (taken <= 0) return 0;
  unit.hp -= taken;
  creditIncomingToughness(unit, rawDamage);
  return taken;
}

export function peerToughnessCredit(unit) {
  if (unit.alive === false || !(unit.hp > 0) || !(unit.trainingBaseHp > 0)) return 0;
  return boundedToughness(PEER_TOUGHNESS_PER_BATTLE * (unit.toughnessDamage || 0) / unit.trainingBaseHp,
    PEER_TOUGHNESS_PER_BATTLE);
}

export function resolveRosterAfterBattle(roster, outcomeById, nextPeerSeedStart = 100, { treatMissingAsFallen = false, offers = [], reserve = [] } = {}) {
  const survivors = [];
  const deadList = [];

  for (const peer of roster || []) {
    const out = outcomeById?.[peer.id];
    const died = out ? !out.alive : treatMissingAsFallen;
    if (died) {
      deadList.push({ name: peer.name, epithet: peer.epithet, survived: peer.survived, weapon: peer.weapon });
      continue;
    }
    const battleKills = Math.max(0, Math.floor(out?.battleKills || 0));
    const survived = peer.survived + 1;
    const kills = peer.kills + battleKills;
    const level = 1 + Math.floor(survived / 2) + Math.floor(kills / 12);
    const maxHp = combatMagnitude(combatMagnitude(peer.maxHp, 1) + (survived % 2 === 0 ? 10 : 6), 1);
    const atk = combatMagnitude(combatMagnitude(peer.atk, 1) + (survived % 3 === 0 ? 2 : 1), 1);
    const epithet = epithetForSurvived(survived);
    survivors.push({
      ...peer,
      survived,
      kills,
      level,
      maxHp,
      toughness: boundedToughness(boundedToughness(peer.toughness) +
        boundedToughness(out?.toughnessCredit, PEER_TOUGHNESS_PER_BATTLE)),
      mastery: addMastery(peer.mastery, out?.masteryEarned),
      guardMastery: peerClassOf(peer) === 'soldier' ? guardMasteryPoints(peer.guardMastery, out?.guardMasteryEarned) : 0,
      recoveryMastery: recoveryMasteryPoints(peer.recoveryMastery, out?.recoveryMasteryEarned),
      ...settleSpecializationProgress(peer, peerClassOf(peer), out?.specializationEarned),
      atk,
      epithet,
    });
  }

  // 自動補充はしない。欠員は残し、選ぶための短名簿だけを保存用に用意する。
  const board = reconcileRecruitBoard(survivors, offers, nextPeerSeedStart, reserve);
  return {
    roster: board.roster,
    survivors: board.roster,
    deadList,
    recruited: [],
    recruitOffers: board.offers,
    vacancies: Math.max(0, ROSTER_SIZE - board.roster.length),
    nextPeerSeed: board.nextPeerSeed,
  };
}

const BATTLE_MERIT_LABELS = Object.freeze({
  kills: '個人討伐', landed: '近接攻撃を当てた', endured: '敵の近接攻撃に耐えた', support: '援護攻撃を当てた',
  civilianRescue: '避難民・負傷者の救出', healing: '味方の回復', smoke: '煙幕で妨害', rescue: '味方の救助', rally: '味方の鼓舞',
  parries: '矢を払い落とした', wardBreak: '霊障を破った', objective: '瘴気・陣旗を破った',
});

function makeMeritBreakdown(earnedMerit, sources, victoryBonus, rescueBonus) {
  // Preserve the settled total; legacy/fixture totals without sources remain accounted for.
  let remaining = Math.max(0, earnedMerit - victoryBonus - rescueBonus);
  const rows = [];
  for (const [key, label] of Object.entries(BATTLE_MERIT_LABELS)) {
    const allocated = Math.min(remaining, Math.max(0, Math.round(Number(sources?.[key]) || 0)));
    remaining -= allocated;
    const points = allocated + (key === 'rescue' ? rescueBonus : 0);
    if (points > 0) rows.push({ key, label, points });
  }
  if (remaining > 0) rows.push({ key: 'other', label: 'その他の戦闘功績', points: remaining });
  if (victoryBonus > 0) rows.push({ key: 'victory', label: '勝利報酬', points: victoryBonus });
  return rows;
}

export function computeStageReward({ save, stage, won, retreated = false, battleMerit, battleMeritItems, kills, yokaiKills, rescued, maxCombo, peerOutcomes = {}, pickedLoot = {}, freedWarrior = false, specializationEarned = {}, heroToughness = 0, heroGuardMastery = 0, heroRecoveryMastery = 0, personalCredit = true }) {
  const prevRank = rankForProgress(save.battlesSurvived, save.merit);
  const isRetreat = !won && !!retreated;
  if (!won && !isRetreat) {
    // A dead protagonist takes nothing back. Never build a writable save
    // from uncommitted hits, gear changes, wounded peers or battle loot.
    return {
      won: false, outcome: 'defeat', retreated: false, nextSave: null,
      earnedMerit: 0, meritBreakdown: [], earnedPoints: 0, firstClear: false, lootPicked: normalizeMaterials(null),
      prevRank, nextRank: prevRank, promoted: false, rescueBonus: 0,
      deadPeers: [], survivedPeers: [], recruitedPeers: [],
    };
  }
  const creditedVictory = won && personalCredit;
  const firstClear = creditedVictory && !save.clearedStages.includes(stage.id);
  // Retreat retains only earned battle rewards, never the stage-clear bonus.
  const bonusMerit = creditedVictory ? stage.clearMerit : 0;
  const rescueBonus = (rescued || 0) * 20;
  const earnedMerit = Math.max(0, Math.round(battleMerit + bonusMerit + rescueBonus));

  const nextMerit = save.merit + earnedMerit;
  const nextBattlesTotal = save.battlesTotal + 1;
  // Only a victory or a completed withdrawal can reach settlement.
  const nextBattlesSurvived = save.battlesSurvived + 1;

  // 戦功100ごとに鍛錬点+1（10秒撤退で持ち帰った戦功も対象）
  const totalMilestones = Math.floor(nextMerit / 100);
  const milestonePoints = earnedMerit > 0 ? Math.max(0, totalMilestones - (save.meritPointsClaimed || 0)) : 0;
  const nextClaimed = (save.meritPointsClaimed || 0) + milestonePoints;

  let earnedPoints = milestonePoints;
  if (won && firstClear) earnedPoints += stage.clearPoints;

  const nextRank = rankForProgress(nextBattlesSurvived, nextMerit);
  const promoted = nextRank.level > prevRank.level;
  if (promoted) earnedPoints += 1;

  // 同僚パーマデス＆生還成長（撤退時は名簿に残る同行者だけが生存扱い）
  const rosterResult = resolveRosterAfterBattle(save.roster, peerOutcomes, save.nextPeerSeed || 100, {
    treatMissingAsFallen: isRetreat,
    offers: save.recruitOffers,
    reserve: [...(save.rescuedWarriors||[]),...(save.reserveRoster||[]),...(save.reserveOffer?.candidates||[])],
  });
  const reserved = [...(save.rescuedWarriors || [])];
  let recruitSeed = rosterResult.nextPeerSeed;
  let freedWarriorName = null;
  if (won && freedWarrior) {
    const others = [...rosterResult.roster, ...rosterResult.recruitOffers.flatMap(o=>o.candidates), ...reserved, ...(save.reserveRoster||[]), ...(save.reserveOffer?.candidates||[])];
    const names = new Set(others.map(p=>p.name));
    const ids = new Set(others.map(p=>p.id));
    const warrior = claimRecruitCandidate(createLiberatedRecruit(new Set(names),recruitSeed++),names,ids);
    const prepared = assignRosterPortraits([...others,warrior]).at(-1);
    const [assigned] = nonduplicateSlate([...rosterResult.roster,...(save.reserveRoster||[]),...reserved],[prepared]);
    freedWarriorName = assigned.name;
    reserved.push(assigned);
  }
  const fallenEntries = rosterResult.deadList.map(d => ({ name: `${d.epithet}${d.name}`, stageId: stage.id }));
  const nextFallenLog = [...fallenEntries, ...(save.fallenLog || [])].slice(0, 8);

  const nextCleared = creditedVictory
    ? [...new Set([...save.clearedStages, stage.id])].sort((a, b) => a - b)
    : [...save.clearedStages];

  const soldier = heroClassOf(save) === 'soldier';
  const oldToughness = boundedToughness(save.toughness);
  const oldGuardMastery = guardMasteryPoints(save.guardMastery);
  const oldRecoveryMastery = recoveryMasteryPoints(save.recoveryMastery);
  const nextSave = {
    ...save,
    toughness: soldier ? boundedToughness(oldToughness + boundedToughness(heroToughness, PEER_TOUGHNESS_PER_BATTLE)) : oldToughness,
    guardMastery: soldier ? guardMasteryPoints(oldGuardMastery, heroGuardMastery) : 0,
    recoveryMastery: recoveryMasteryPoints(oldRecoveryMastery, heroRecoveryMastery),
    battlesTotal: nextBattlesTotal,
    battlesSurvived: nextBattlesSurvived,
    merit: nextMerit,
    meritPointsClaimed: nextClaimed,
    points: save.points + earnedPoints,
    clearedStages: nextCleared,
    bestStage: nextCleared.length ? Math.max(...nextCleared) : 0,
    totalKills: save.totalKills + Math.max(0, kills || 0),
    totalYokaiKills: save.totalYokaiKills + Math.max(0, yokaiKills || 0),
    bestCombo: Math.max(save.bestCombo || 0, Math.max(0, maxCombo || 0)),
    ...settleSpecializationProgress(save, heroClassOf(save), specializationEarned),
    fallenCount: (save.fallenCount || 0) + rosterResult.deadList.length,
    fallenLog: nextFallenLog,
    materials: addMaterials(save.materials, pickedLoot),
    roster: rosterResult.roster,
    recruitOffers: rosterResult.recruitOffers,
    rescuedWarriors: reserved,
    nextPeerSeed: recruitSeed,
  };

  return {
    won: !!won,
    outcome: won ? 'victory' : 'retreat',
    nextSave,
    earnedMerit,
    meritBreakdown: makeMeritBreakdown(earnedMerit, battleMeritItems, bonusMerit, rescueBonus),
    earnedPoints,
    firstClear,
    retreated: isRetreat,
    lootPicked: normalizeMaterials(pickedLoot),
    freedWarriorName,
    prevRank,
    nextRank,
    promoted,
    rescueBonus,
    heroToughnessEarned: nextSave.toughness - oldToughness,
    heroGuardMasteryEarned: nextSave.guardMastery - oldGuardMastery,
    heroRecoveryMasteryEarned: nextSave.recoveryMastery - oldRecoveryMastery,
    deadPeers: rosterResult.deadList,
    survivedPeers: rosterResult.survivors,
    recruitedPeers: rosterResult.recruited,
    recruitOffers: rosterResult.recruitOffers,
    vacancies: rosterResult.vacancies,
  };
}
