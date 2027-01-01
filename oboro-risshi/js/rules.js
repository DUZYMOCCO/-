import { assignRosterPortraits, portraitGender } from './recruit-portrait.js?v=12';
import { isShinobiWeapon, NINJA_WEAPONS, normalizeMastery, addMastery, shinobiRoleForGender } from './shinobi.js?v=1';
import {
  normalizeHeroClass,
  normalizeEquipment,
  normalizeGearBag,
  emptyEquipment,
  playerGearTotals,
} from './gear.js?v=1';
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
} from './data.js?v=12';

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

/** Persisted materials ledger used by a future forge. Unknown keys are dropped. */
export const MATERIAL_IDS = ['forgeScrap'];
export const MATERIAL_LABELS = { forgeScrap: '鍛冶くず' };

export function normalizeMaterials(raw) {
  const out = {};
  for (const id of MATERIAL_IDS) out[id] = Math.max(0, Math.floor(Number(raw?.[id]) || 0));
  return out;
}

export function addMaterials(ledger, picked) {
  const out = normalizeMaterials(ledger);
  for (const id of MATERIAL_IDS) out[id] += Math.max(0, Math.floor(Number(picked?.[id]) || 0));
  return out;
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
    if (ally.weapon === 'spear') {
      return { id: 'peer_thrust', shortTag: '突', label: '突!', cooldown, mult, length: 86, width: 30, knock: 115 };
    }
    if (ally.weapon === 'bow') {
      return { id: 'peer_double', shortTag: '連', label: '連射!', cooldown, mult: veteran ? 0.96 : 0.88, arrows: 2, spread: 0.12, range: 245 };
    }
    if (ally.weapon === 'katana') {
      return { id: 'peer_cleave', shortTag: '薙', label: '薙!', cooldown, mult, range: 68, arc: 1.5 };
    }
    return null; // shinobi growth comes from meaningful-use mastery instead
  }
  return null;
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
  const weapon = RECRUIT_WEAPONS.includes(forced?.weapon) ? forced.weapon
    : archetype?.weapon || 'katana';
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
  return {
    id: forced?.id || `peer_${seed}_${name}`,
    name,
    portraitId: forced?.portraitId || null,
    gender,
    weapon,
    level: 1,
    survived: 0,
    kills: 0,
    maxHp: stats.hp,
    toughness: 0,
    mastery: normalizeMastery(forced?.mastery),
    equipment: normalizeEquipment(forced?.equipment),
    atk: stats.atk,
    epithet: '',
    color: weaponColorFor(weapon, gender),
    trim: weaponTrimFor(weapon, gender),
  };
}

export function createInitialRoster() {
  const used = new Set();
  const list = [];
  let idx = 1;
  while (list.length < ROSTER_SIZE) {
    const slot = INITIAL_ROSTER_SCHEDULE[list.length] || null;
    const forced = slot ? { ...slot, id: undefined, name: undefined } : null;
    list.push(createRecruitPeer(used, idx++, forced));
  }
  return assignRosterPortraits(list);
}

export function replenishRoster(roster, seedStart = 100) {
  const clean = Array.isArray(roster) ? roster.filter(Boolean).slice(0, ROSTER_SIZE) : [];
  const used = new Set(clean.map(p => p.name));
  let seed = seedStart + Math.floor(Math.random() * 1000);
  while (clean.length < ROSTER_SIZE) {
    clean.push(createRecruitPeer(used, seed++));
  }
  return clean;
}

export function createInitialSave() {
  const skills = {};
  for (const s of [...BU_SKILLS, ...HOU_SKILLS]) {
    skills[s.id] = 0;
  }
  return {
    version: SAVE_VERSION,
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
    heroClass: 'soldier',
    equipment: emptyEquipment(),
    gearBag: [],
    roster: createInitialRoster(),
    nextPeerSeed: 100,
    skills,
  };
}

export function normalizeSave(raw) {
  const base = createInitialSave();
  if (!raw || typeof raw !== 'object') return base;
  base.materials = normalizeMaterials(raw.materials);
  base.heroClass = normalizeHeroClass(raw.heroClass);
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

  if (Array.isArray(raw.roster) && raw.roster.length > 0) {
    // 旧セーブで名簿に入っていた主要キャラ（源太・小夜）を別枠NPCへ移行するため除外
    const filtered = raw.roster.filter(p => {
      if (!p) return false;
      if (p.id === 'peer_genta' || p.id === 'peer_sayo') return false;
      if ((p.name === '源太' || p.name === '小夜') && p.portraitId) return false;
      return true;
    });
    const normalizedPeers = filtered.slice(0, ROSTER_SIZE).map((p, i) => {
      const survived = Math.max(0, Math.floor(Number(p.survived) || 0));
      const kills = Math.max(0, Math.floor(Number(p.kills) || 0));
      const weapon = ['katana', 'spear', 'bow', 'kunai', 'shuriken'].includes(p.weapon) ? p.weapon : 'katana';
      const appearanceGender = p.appearance?.role === 'kunoichi' ? 'female'
        : p.appearance?.role === 'shinobi' ? 'male' : undefined;
      const gender = stockPeerGender(p) || appearanceGender ||
        (isShinobiWeapon(weapon) ? 'male' : undefined);
      const stats = baseStatsForWeapon(weapon);
      return {
        id: String(p.id || `peer_norm_${i}`),
        name: String(p.name || RECRUIT_NAMES[i % RECRUIT_NAMES.length]),
        portraitId: null,
        appearance: p.appearance,
        gender,
        weapon,
        level: Math.max(1, Math.floor(Number(p.level) || (1 + Math.floor(survived / 2)))),
        survived,
        kills,
        toughness: boundedToughness(p.toughness),
        mastery: normalizeMastery(p.mastery),
        equipment: normalizeEquipment(p.equipment),
        maxHp: Math.floor(combatMagnitude(p.maxHp, 60, isShinobiWeapon(weapon) ? stats.hp : weapon === 'bow' ? 76 : 94)),
        atk: Math.floor(combatMagnitude(p.atk, 6, isShinobiWeapon(weapon) ? stats.atk : 9)),
        epithet: epithetForSurvived(survived),
        color: p.color || weaponColorFor(weapon, gender),
        trim: p.trim || weaponTrimFor(weapon, gender),
      };
    });
    base.roster = assignRosterPortraits(replenishRoster(normalizedPeers, base.nextPeerSeed));
  }

  if (raw.skills && typeof raw.skills === 'object') {
    for (const s of [...BU_SKILLS, ...HOU_SKILLS]) {
      const v = Math.floor(Number(raw.skills[s.id]) || 0);
      base.skills[s.id] = Math.max(0, Math.min(MAX_SKILL_LEVEL, v));
    }
  }
  return base;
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
  const rank = rankForProgress(normalized.battlesSurvived, normalized.merit);
  const buLevel = sumSkillBranch(sk, BU_SKILLS);
  const houLevel = sumSkillBranch(sk, HOU_SKILLS);
  const harmony = computeHarmony(buLevel, houLevel);
  const gear = playerGearTotals(normalized);

  // 序盤は非力な新兵（HP98 / 斬17 / 霊80）から必死に成り上がる
  const maxHp = Math.round((98 + rank.hpBonus + sk.bu_armor * 22 + sk.hou_ward * 6 + (gear.maxHp || 0)) * harmony.hpMult);
  const slashDmg = Math.round((17 + rank.atkBonus + sk.bu_blade * 6 + (gear.slashDmg || 0)) * harmony.humanMult);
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
  const barrierRadius = 120 + sk.hou_barrier * 14;
  const barrierHeal = 10 + sk.hou_barrier * 5 + (gear.barrierHeal || 0);
  const barrierCost = 40;
  const mistResist = Math.min(0.65, sk.hou_ward * 0.1 + (gear.mistResist || 0));
  const guard = Math.min(0.5, Math.max(0, gear.guard || 0));

  return {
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
    barrierHeal: combatMagnitude(barrierHeal, 1),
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

// Returns measured damage and at most one baseline health bar of credit per battle.
export function peerPhysicalHit(unit, damage) {
  if (!unit.alive || !(damage > 0) || !Number.isFinite(damage)) return 0;
  const guard = unit.isPeer && !unit.isStoryNpc
    ? Math.min(0.6, Math.max(0, (unit.toughnessGuard || 0) + (unit.gearGuard || 0)))
    : 0;
  const taken = Math.min(unit.hp, guard > 0 ? Math.max(1, Math.round(damage * (1 - guard))) : damage);
  if (taken <= 0) return 0;
  unit.hp -= taken;
  if (unit.isPeer && !unit.isStoryNpc && unit.trainingBaseHp > 0) {
    unit.toughnessDamage = Math.min(unit.trainingBaseHp, (unit.toughnessDamage || 0) + taken);
  }
  return taken;
}

export function peerToughnessCredit(unit) {
  if (!unit.alive || !(unit.trainingBaseHp > 0)) return 0;
  return boundedToughness(PEER_TOUGHNESS_PER_BATTLE * (unit.toughnessDamage || 0) / unit.trainingBaseHp,
    PEER_TOUGHNESS_PER_BATTLE);
}

export function resolveRosterAfterBattle(roster, outcomeById, nextPeerSeedStart = 100, { treatMissingAsFallen = false } = {}) {
  const survivors = [];
  const deadList = [];
  let seed = nextPeerSeedStart;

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
      atk,
      epithet,
    });
  }

  const used = new Set(survivors.map(p => p.name));
  const recruited = [];
  while (survivors.length + recruited.length < ROSTER_SIZE) {
    recruited.push(createRecruitPeer(used, seed++));
  }

  const nextRoster = assignRosterPortraits([...survivors, ...recruited]);
  return {
    roster: nextRoster,
    survivors: nextRoster.slice(0, survivors.length),
    deadList,
    recruited: nextRoster.slice(survivors.length),
    nextPeerSeed: seed,
  };
}

export function computeStageReward({ save, stage, won, retreated = false, battleMerit, kills, yokaiKills, rescued, maxCombo, peerOutcomes = {}, pickedLoot = {} }) {
  const prevRank = rankForProgress(save.battlesSurvived, save.merit);
  const isRetreat = !won && !!retreated;
  const firstClear = won && !save.clearedStages.includes(stage.id);
  // Retreat earns no clear reward and no ordinary-defeat concession.
  const bonusMerit = won ? stage.clearMerit : isRetreat ? 0 : Math.round(stage.clearMerit * 0.15);
  const rescueBonus = (rescued || 0) * 20;
  const earnedMerit = Math.max(0, Math.round(battleMerit + bonusMerit + rescueBonus));

  const nextMerit = save.merit + earnedMerit;
  const nextBattlesTotal = save.battlesTotal + 1;
  const nextBattlesSurvived = save.battlesSurvived + (won ? 1 : 0);

  // 戦功100ごとに鍛錬点+1（敗走しても少しずつ成長できる）
  const totalMilestones = Math.floor(nextMerit / 100);
  const milestonePoints = Math.max(0, totalMilestones - (save.meritPointsClaimed || 0));
  const nextClaimed = Math.max(save.meritPointsClaimed || 0, totalMilestones);

  let earnedPoints = milestonePoints;
  if (won && firstClear) earnedPoints += stage.clearPoints;

  const nextRank = rankForProgress(nextBattlesSurvived, nextMerit);
  const promoted = nextRank.level > prevRank.level;
  if (promoted) earnedPoints += 1;

  // 同僚パーマデス＆生還成長（撤退時は名簿に残る同行者だけが生存扱い）
  const rosterResult = resolveRosterAfterBattle(save.roster, peerOutcomes, save.nextPeerSeed || 100, { treatMissingAsFallen: isRetreat });
  const fallenEntries = rosterResult.deadList.map(d => ({ name: `${d.epithet}${d.name}`, stageId: stage.id }));
  const nextFallenLog = [...fallenEntries, ...(save.fallenLog || [])].slice(0, 8);

  const nextCleared = won
    ? [...new Set([...save.clearedStages, stage.id])].sort((a, b) => a - b)
    : [...save.clearedStages];

  const nextSave = {
    ...save,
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
    fallenCount: (save.fallenCount || 0) + rosterResult.deadList.length,
    fallenLog: nextFallenLog,
    materials: addMaterials(save.materials, won || retreated ? pickedLoot : null),
    roster: rosterResult.roster,
    nextPeerSeed: rosterResult.nextPeerSeed,
  };

  return {
    nextSave,
    earnedMerit,
    earnedPoints,
    firstClear,
    retreated: isRetreat,
    lootPicked: normalizeMaterials(won || retreated ? pickedLoot : null),
    prevRank,
    nextRank,
    promoted,
    rescueBonus,
    deadPeers: rosterResult.deadList,
    survivedPeers: rosterResult.survivors,
    recruitedPeers: rosterResult.recruited,
  };
}
