/**
 * 朧京立志伝 — 忍（シノビ／クノイチ）の最小ルール
 * すべて架空のゲーム内仕様。実在の装置・技術とは無関係。
 * 武器は苦無（kunai）と手裏剣（shuriken）、性別で姿が変わる。
 */

export const SHINOBI_WEAPONS = Object.freeze(['kunai', 'shuriken']);
export const SHINOBI_ROLES = Object.freeze(['shinobi', 'kunoichi']);

export function isShinobiWeapon(weapon) {
  return weapon === 'kunai' || weapon === 'shuriken';
}

export function shinobiRoleForGender(gender) {
  return gender === 'female' ? 'kunoichi' : 'shinobi';
}

export function isShinobiRole(role) {
  return role === 'shinobi' || role === 'kunoichi';
}

/** Persistent visual actor: female peers are kunoichi, everyone else shinobi. */
export function shinobiActorFor(unit) {
  if (unit?.appearance?.role === 'kunoichi') return 'kunoichi';
  if (unit?.appearance?.role === 'shinobi') return 'shinobi';
  return unit?.gender === 'female' ? 'kunoichi' : 'shinobi';
}

// Short-range, weaker than the core archer (bow range 235-265).
export const NINJA_WEAPONS = Object.freeze({
  kunai: Object.freeze({
    id: 'kunai', label: '苦無', role: '忍',
    range: 150, speed: 360, cooldown: 1.28, dmgMult: 0.82,
    baseHp: 68, baseAtk: 7, radius: 14,
  }),
  shuriken: Object.freeze({
    id: 'shuriken', label: '手裏剣', role: '忍',
    range: 132, speed: 320, cooldown: 1.12, dmgMult: 0.66,
    baseHp: 66, baseAtk: 6, radius: 14,
  }),
});

export function ninjaWeaponDef(weapon) {
  return NINJA_WEAPONS[weapon] || null;
}

/** Fictional tool timings and hard caps (seconds / px / counts). */
export const NINJA_TOOLS = Object.freeze({
  smoke: Object.freeze({
    duration: 1.8, cooldown: 11, triggerRadius: 76, hpRatio: 0.6,
    radius: 34, maxActive: 4, // never grants invulnerability
  }),
  powder: Object.freeze({
    cooldown: 10, range: 170, speed: 300, dmgMult: 0.5,
    disrupt: 0.8, maxActiveProjectiles: 8, delayScale: 0.9,
  }),
  caltrops: Object.freeze({
    cooldown: 13, range: 128, radius: 34, duration: 12,
    slowFactor: 0.62, slowDuration: 2.2, maxActive: 6,
  }),
});

/** Weak single-target heal for living wounded allies (never revives, never AoE). */
export const ALLY_HEAL = Object.freeze({
  archerCooldown: 7.5, shinobiCooldown: 9.0, range: 170,
  base: 4, atkScale: 0.5, maxAmount: 10, minCredit: 3,
});

export function isHealerWeapon(weapon) {
  return weapon === 'bow' || isShinobiWeapon(weapon);
}

export function healCooldownFor(weapon) {
  return isShinobiWeapon(weapon) ? ALLY_HEAL.shinobiCooldown : ALLY_HEAL.archerCooldown;
}

/** Mastery is earned only by meaningful use and capped per battle. */
export const MASTERY = Object.freeze({
  perBattleCap: 2, thresholds: Object.freeze([2, 6, 12]), maxPoints: 999,
  labels: Object.freeze({ heal: '癒', trap: '罠' }),
});

export function normalizeMastery(raw) {
  const clamp = (v) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? Math.max(0, Math.min(MASTERY.maxPoints, n)) : 0;
  };
  return { heal: clamp(raw?.heal), trap: clamp(raw?.trap) };
}

export function emptyMasteryEarned() {
  return { heal: 0, trap: 0 };
}

export function masteryLevel(points) {
  const n = Math.max(0, Math.floor(Number(points) || 0));
  let lv = 0;
  for (const t of MASTERY.thresholds) if (n >= t) lv++;
  return lv;
}

/** Clamp one battle's contribution per branch, then add to the persisted ledger. */
export function addMastery(current, earned) {
  const base = normalizeMastery(current);
  const cap = (v) => Math.max(0, Math.min(MASTERY.perBattleCap, Math.floor(Number(v) || 0)));
  return {
    heal: Math.min(MASTERY.maxPoints, base.heal + cap(earned?.heal)),
    trap: Math.min(MASTERY.maxPoints, base.trap + cap(earned?.trap)),
  };
}

export function masteryHealBonus(mastery) {
  return Math.min(2, masteryLevel(normalizeMastery(mastery).heal));
}

export function masteryTrapBonus(mastery) {
  return Math.min(2, masteryLevel(normalizeMastery(mastery).trap));
}

/** Record a meaningful-use credit on the battle actor; capped per battle. */
export function creditMastery(unit, branch, amount = 1) {
  if (!unit?.isPeer || (branch !== 'heal' && branch !== 'trap')) return 0;
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (n <= 0) return 0;
  if (!unit.masteryEarned) unit.masteryEarned = emptyMasteryEarned();
  const cur = Math.max(0, Math.floor(Number(unit.masteryEarned[branch]) || 0));
  const add = Math.min(n, MASTERY.perBattleCap - cur);
  if (add <= 0) return 0;
  unit.masteryEarned[branch] = cur + add;
  return add;
}

export function healAmountFor(unit) {
  const atk = Math.max(0, Number(unit?.atk) || 0);
  const base = Math.min(ALLY_HEAL.maxAmount, ALLY_HEAL.base + Math.floor(atk * ALLY_HEAL.atkScale));
  return Math.min(ALLY_HEAL.maxAmount, Math.max(1, base + masteryHealBonus(unit?.mastery)));
}

/** Single target: the most wounded living ally (self excluded, dead/downed/full excluded). */
export function pickHealTarget(healer, allies) {
  let best = null;
  let bestFrac = 1;
  for (const a of allies || []) {
    if (!a || a === healer) continue;
    if (!a.alive || a.fainted || a.downed) continue;
    if (!(a.hp > 0) || !(a.maxHp > 0) || a.hp >= a.maxHp) continue;
    if (Math.hypot(a.x - healer.x, a.y - healer.y) > ALLY_HEAL.range) continue;
    const frac = a.hp / a.maxHp;
    if (frac < bestFrac) { bestFrac = frac; best = a; }
  }
  return best;
}

export function enemySlowFactorFrom(enemy, caltrops) {
  let factor = 1;
  for (const c of caltrops || []) {
    if (!(c.life > 0)) continue;
    const dx = enemy.x - c.x;
    const dy = enemy.y - c.y;
    if (dx * dx + dy * dy <= (c.radius + (enemy.radius || 14) * 0.35) ** 2) {
      factor = Math.min(factor, Math.max(0.2, Math.min(1, NINJA_TOOLS.caltrops.slowFactor)));
    }
  }
  return factor;
}

export function trapDurationFor(unit) {
  return NINJA_TOOLS.caltrops.duration + masteryTrapBonus(unit?.mastery) * 0.25;
}
