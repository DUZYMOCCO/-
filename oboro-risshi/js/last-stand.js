// A final-wave curse layer. It does not change the standard spirit ward or story routes.
export const LAST_STAND_RULES = Object.freeze({
  4: Object.freeze({ chip: 2, repairPerSecond: 8, opening: 6 }),
  5: Object.freeze({ chip: 1, repairPerSecond: 13, opening: 5 }),
});
export function createLastStand(stage, waveIndex, isBoss) {
  const rule = LAST_STAND_RULES[stage?.id];
  if (!rule || !isBoss || !stage.waves?.length || waveIndex !== stage.waves.length - 1) return null;
  return { rule, open: 0, announced: false };
}
export function lastStandHit(guard, result, classUp, hp = Infinity) {
  if (!guard) return { result, opened: false, muted: false };
  const canOpen = classUp && (result.totalHpDamage > 0 || result.wardDamage > 0);
  const opened = Boolean(canOpen && guard.open <= 0);
  // Open one window per seal break; no permanent opening from repeated strikes.
  if (opened) guard.open = guard.rule.opening;
  if (guard.open > 0) return { result, opened, muted: false };
  return {
    result: {
      ...result,
      totalHpDamage: Math.max(0, Math.min(result.totalHpDamage || 0, guard.rule.chip, hp - 1)),
      wardDamage: 0,
      brokeWard: false,
    },
    opened: false,
    muted: true,
  };
}
export function updateLastStand(enemy, dt) {
  const guard = enemy.lastStand;
  if (!guard || !enemy.alive || !(dt > 0)) return;
  if (guard.open > 0) {
    guard.open = Math.max(0, guard.open - dt);
    if (!guard.open) guard.announced = false;
    return;
  }
  if (enemy.hp > 0 && enemy.hp < enemy.maxHp) {
    enemy.hp = Math.min(enemy.maxHp, enemy.hp + dt * guard.rule.repairPerSecond);
  }
}