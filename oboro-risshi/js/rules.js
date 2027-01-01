/**
 * 朧京立志伝 — 純粋ゲームルール（DOM非依存・Nodeテスト可能）
 */
import { RANKS, BU_SKILLS, HOU_SKILLS, MAX_SKILL_LEVEL, STAGES } from './data.js';

export const SAVE_VERSION = 1;

export function createInitialSave() {
  const skills = {};
  for (const s of [...BU_SKILLS, ...HOU_SKILLS]) {
    skills[s.id] = 0;
  }
  return {
    version: SAVE_VERSION,
    merit: 0,
    points: 2,
    clearedStages: [],
    bestStage: 0,
    totalKills: 0,
    totalYokaiKills: 0,
    bestCombo: 0,
    skills,
  };
}

export function normalizeSave(raw) {
  const base = createInitialSave();
  if (!raw || typeof raw !== 'object') return base;
  base.merit = Math.max(0, Math.floor(Number(raw.merit) || 0));
  base.points = Math.max(0, Math.floor(Number(raw.points) || 0));
  base.totalKills = Math.max(0, Math.floor(Number(raw.totalKills) || 0));
  base.totalYokaiKills = Math.max(0, Math.floor(Number(raw.totalYokaiKills) || 0));
  base.bestCombo = Math.max(0, Math.floor(Number(raw.bestCombo) || 0));
  if (Array.isArray(raw.clearedStages)) {
    base.clearedStages = [...new Set(raw.clearedStages.map(n => Number(n)).filter(n => Number.isInteger(n) && n >= 1 && n <= STAGES.length))].sort((a, b) => a - b);
  }
  base.bestStage = base.clearedStages.length ? Math.max(...base.clearedStages) : 0;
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

export function rankForMerit(merit) {
  const m = Math.max(0, Number(merit) || 0);
  let best = RANKS[0];
  for (const r of RANKS) {
    if (m >= r.reqMerit) best = r;
  }
  return best;
}

export function nextRankForMerit(merit) {
  const current = rankForMerit(merit);
  const idx = RANKS.findIndex(r => r.id === current.id);
  return idx >= 0 && idx < RANKS.length - 1 ? RANKS[idx + 1] : null;
}

export function computeHarmony(buLevel, houLevel) {
  const bu = Math.max(0, Math.floor(buLevel || 0));
  const hou = Math.max(0, Math.floor(houLevel || 0));
  const total = bu + hou;
  const diff = Math.abs(bu - hou);
  const ratio = total > 0 ? bu / total : 0.5;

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
      flameFollowUp: 0.3,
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
  const rank = rankForMerit(normalized.merit);
  const buLevel = sumSkillBranch(sk, BU_SKILLS);
  const houLevel = sumSkillBranch(sk, HOU_SKILLS);
  const harmony = computeHarmony(buLevel, houLevel);

  const maxHp = Math.round((165 + rank.hpBonus + sk.bu_armor * 28 + sk.hou_ward * 8) * harmony.hpMult);
  const slashDmg = Math.round((24 + rank.atkBonus + sk.bu_blade * 7) * harmony.humanMult);
  const slashRange = 64 + sk.bu_sweep * 8;
  const slashArc = 1.65 + sk.bu_sweep * 0.12;
  const moveSpeed = 168 + sk.bu_step * 9;
  const dashCooldown = Math.max(0.9, 1.6 - sk.bu_step * 0.1);

  const maxSpirit = 100 + rank.spiritBonus + sk.hou_spirit * 16;
  const spiritGainPerHit = (9 + sk.hou_spirit * 1.8) * harmony.spiritGainMult;
  const talismanDmg = Math.round((26 + rank.spiritBonus * 0.7 + sk.hou_talisman * 8) * harmony.spiritMult);
  const talismanCount = 1 + (sk.hou_talisman >= 2 ? 1 : 0) + (sk.hou_talisman >= 5 ? 1 : 0);
  const talismanCost = 14;

  const barrierDmg = Math.round((46 + rank.spiritBonus * 1.1 + sk.hou_barrier * 14) * harmony.spiritMult);
  const barrierRadius = 128 + sk.hou_barrier * 16;
  const barrierHeal = 18 + sk.hou_barrier * 7;
  const barrierCost = 36;
  const mistResist = Math.min(0.65, sk.hou_ward * 0.11);

  return {
    rank,
    harmony,
    buLevel,
    houLevel,
    maxHp,
    slashDmg,
    slashRange,
    slashArc,
    moveSpeed,
    dashCooldown,
    maxSpirit,
    spiritGainPerHit,
    talismanDmg,
    talismanCount,
    talismanCost,
    barrierDmg,
    barrierRadius,
    barrierHeal,
    barrierCost,
    mistResist,
  };
}

/**
 * 物理（武）と法力（法）の霊障・破魔ブレイク計算
 */
export function computeDamage({
  baseDamage,
  kind = 'physical',
  targetIsYokai = false,
  targetWard = 0,
  targetBroken = false,
  harmony = null,
}) {
  const dmg = Math.max(1, Number(baseDamage) || 1);
  const h = harmony || computeHarmony(0, 0);
  let hpDamage = dmg;
  let wardDamage = 0;
  let flameDamage = 0;
  let resisted = false;
  let brokeWard = false;

  if (targetIsYokai && targetWard > 0) {
    if (kind === 'physical') {
      // 霊障が張られた妖魔は物理を大幅に弾く
      hpDamage = Math.max(1, Math.round(dmg * 0.25));
      wardDamage = Math.max(1, Math.round(dmg * 0.12 * h.wardBreakMult));
      resisted = true;
      if (h.flameFollowUp > 0) {
        flameDamage = Math.max(1, Math.round(dmg * h.flameFollowUp));
        wardDamage += Math.round(flameDamage * 1.4);
      }
    } else {
      // 法力は霊障に特効
      wardDamage = Math.max(1, Math.round(dmg * 2.5 * h.wardBreakMult));
      hpDamage = Math.max(1, Math.round(dmg * 0.72));
    }
    if (targetWard - wardDamage <= 0) {
      brokeWard = true;
      // 破魔ブレイクの衝撃ダメージ
      hpDamage += Math.round(dmg * 0.5);
    }
  } else if (targetBroken) {
    if (kind === 'physical') {
      hpDamage = Math.max(1, Math.round(dmg * 1.8));
    } else {
      hpDamage = Math.max(1, Math.round(dmg * 1.25));
    }
    if (kind === 'physical' && h.flameFollowUp > 0) {
      flameDamage = Math.max(1, Math.round(dmg * h.flameFollowUp));
    }
  } else {
    if (kind === 'physical' && h.flameFollowUp > 0 && targetIsYokai) {
      flameDamage = Math.max(1, Math.round(dmg * h.flameFollowUp));
    }
  }

  return {
    hpDamage,
    wardDamage,
    flameDamage,
    totalHpDamage: hpDamage + flameDamage,
    resisted,
    brokeWard,
  };
}

export function isStageUnlocked(save, stageId) {
  if (stageId <= 1) return true;
  const cleared = save?.clearedStages || [];
  return cleared.includes(stageId - 1);
}

export function computeStageReward({ save, stage, won, battleMerit, kills, yokaiKills, rescued, maxCombo }) {
  const prevRank = rankForMerit(save.merit);
  const firstClear = won && !save.clearedStages.includes(stage.id);
  const bonusMerit = won ? stage.clearMerit : Math.round(stage.clearMerit * 0.2);
  const rescueBonus = (rescued || 0) * 28;
  const earnedMerit = Math.max(0, Math.round(battleMerit + bonusMerit + rescueBonus));

  let earnedPoints = 0;
  if (won) {
    earnedPoints = firstClear ? stage.clearPoints : 1;
  } else if (kills >= 6) {
    earnedPoints = 1;
  }

  const nextMerit = save.merit + earnedMerit;
  const nextRank = rankForMerit(nextMerit);
  const promoted = nextRank.level > prevRank.level;
  if (promoted) {
    earnedPoints += 1;
  }

  const nextCleared = won
    ? [...new Set([...save.clearedStages, stage.id])].sort((a, b) => a - b)
    : [...save.clearedStages];

  const nextSave = {
    ...save,
    merit: nextMerit,
    points: save.points + earnedPoints,
    clearedStages: nextCleared,
    bestStage: nextCleared.length ? Math.max(...nextCleared) : 0,
    totalKills: save.totalKills + Math.max(0, kills || 0),
    totalYokaiKills: save.totalYokaiKills + Math.max(0, yokaiKills || 0),
    bestCombo: Math.max(save.bestCombo || 0, Math.max(0, maxCombo || 0)),
  };

  return {
    nextSave,
    earnedMerit,
    earnedPoints,
    firstClear,
    prevRank,
    nextRank,
    promoted,
    rescueBonus,
  };
}
