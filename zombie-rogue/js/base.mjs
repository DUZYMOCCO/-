export function createBase() {
  return { hp: 100, maxHp: 100, wall: 0, infirmary: 0, remaining: 0 };
}
// Prices quote the next level; wall starts at 2 scrap, then +1 per level.
export function baseCost(base, id) {
  if (id === 'infirmary') return { scrap: 1, cloth: 1 + base.infirmary };
  return id === 'wall' ? { scrap: 2 + base.wall, cloth: 0 } : null;
}

// Infirmary: 1 scrap and (level + 1) cloth; grants 6 recovery HP per level.
export function reliefHp(base) {
  return 6 * base.infirmary;
}

export function buildBase(base, survival, id) {
  const cost = baseCost(base, id);
  if (!cost || !(survival.scrap >= cost.scrap && survival.cloth >= cost.cloth)) return false;
  survival.scrap -= cost.scrap;
  survival.cloth -= cost.cloth;
  base[id]++;
  return true;
}
// District 1 lasts 12 seconds; each later district adds 2 seconds, capped at 20.
export function beginDefense(base, district = 1) {
  base.kills = 0;
  base.remaining = 12 + 2 * Math.min(4, Math.max(0, Math.floor(district) - 1));
}

// dt is seconds; kills is this tick's delta (not a lifetime total).
export function advanceDefense(base, dt, threat, kills) {
  if (base.hp === 0) return 'lost';
  if (base.remaining === 0) return base.kills > 0 ? 'held' : 'lost';
  // Each nearby enemy deals 3 HP/second divided by (wall level + 1).
  const elapsed = Math.min(base.remaining, Math.max(0, dt));
  base.hp = Math.max(0, base.hp - elapsed * threat * 3 / (1 + base.wall));
  base.kills += kills;
  base.remaining -= elapsed;
  if (base.hp === 0) return 'lost';
  return base.remaining > 0 ? 'active' : base.kills > 0 ? 'held' : 'lost';
}
