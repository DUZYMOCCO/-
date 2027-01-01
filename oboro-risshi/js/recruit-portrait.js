import { isShinobiWeapon, isShinobiRole, shinobiRoleForGender } from './shinobi.js?v=1';
const NAMED = new Set(['genta', 'sayo', 'toudou', 'mio']);
const FEMALE = { archer: [1, 5, 8, 9, 10, 11], onmyoji: [0, 2, 4, 7, 9, 10, 11], soldier: [1, 5, 8, 9, 10, 11] };

function roleFor(unit) {
  if (!unit?.id || unit.isStoryNpc || NAMED.has(unit.id) || NAMED.has(unit.portraitId)) return null;
  if (isShinobiWeapon(unit.weapon)) return shinobiRoleForGender(portraitGender(unit));
  return unit.weapon === 'bow' ? 'archer'
    : unit.weapon === 'talisman' ? 'onmyoji'
    : ['katana', 'spear', 'sword'].includes(unit.weapon) ? 'soldier' : null;
}

export function portraitGender(unit) {
  return unit?.gender === 'female' || unit?.gender === 'male' ? unit.gender : undefined;
}

function seedFor(id) {
  let hash = 2166136261;
  for (const c of String(id)) hash = Math.imul(hash ^ c.codePointAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function validAppearance(p, role, gender) {
  if (isShinobiRole(role)) {
    return p?.role === role && p.tile === 0 && p.variant === 0;
  }
  return p?.role === role && Number.isInteger(p.tile) && p.tile >= 0 && p.tile < 12 &&
    Number.isInteger(p.variant) && p.variant >= 0 && p.variant < 4 &&
    (!gender || FEMALE[role].includes(p.tile) === (gender === 'female'));
}

export function recruitPortrait(unit) {
  const role = roleFor(unit);
  if (!role) return null;
  if (isShinobiRole(role)) return { role, tile: 0, variant: 0 };
  if (validAppearance(unit.appearance, role, portraitGender(unit))) return unit.appearance;
  return candidates(unit, role)[0];
}

function candidates(unit, role) {
  if (isShinobiRole(role)) return [{ role, tile: 0, variant: 0 }];
  const gender = portraitGender(unit);
  const seed = seedFor(unit.id);
  const tiles = Array.from({ length: 12 }, (_, i) => i)
    .filter(tile => !gender || FEMALE[role].includes(tile) === (gender === 'female'));
  const start = seed % tiles.length;
  return Array.from({length: 4}, (_, i) => ((seed >>> 5) + i) % 4)
    .flatMap(variant => tiles.map((_, i) => ({role, tile: tiles[(start + i) % tiles.length], variant})));
}

function appearanceKey({role, tile, variant}) { return `${role}:${tile}:${variant}`; }

export function assignRosterPortraits(roster) {
  const reserved = new Set();
  const reservedBases = new Set();
  const assigned = new Map();
  const pending = [];
  for (const unit of roster) {
    const role = roleFor(unit);
    if (!role) continue;
    if (isShinobiRole(role)) {
      // One approved face per gender from the source paintings; identity is the person's own.
      assigned.set(unit, { role, tile: 0, variant: 0 });
      continue;
    }
    const p = unit.appearance;
    if (validAppearance(p, role, portraitGender(unit)) && !reserved.has(appearanceKey(p))) {
      reserved.add(appearanceKey(p));
      reservedBases.add(`${role}:${p.tile}`);
      assigned.set(unit, p);
    } else pending.push([unit, role]);
  }
  // Narrow specified gender pools first. Undeclared gender never constrains allocation.
  pending.sort(([a], [b]) => Number(!!portraitGender(b)) - Number(!!portraitGender(a)) ||
    (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  for (const [unit, role] of pending) {
    const compatible = candidates(unit, role);
    const p = compatible.find(face => face.variant === 0 && !reservedBases.has(`${role}:${face.tile}`))
      || compatible.find(face => !reserved.has(appearanceKey(face)));
    if (!p) continue; // Only possible beyond the supported live roster size.
    assigned.set(unit, p);
    reserved.add(appearanceKey(p));
    reservedBases.add(`${role}:${p.tile}`);
  }
  return roster.map(unit => assigned.has(unit) && unit.appearance !== assigned.get(unit)
    ? { ...unit, appearance: assigned.get(unit) } : unit);
}

// Eye midpoint x/y and lens interval are measured as % of the portrait tile.
export const PORTRAIT_EYES = {
  archer: [[43,24,14],[68,29,10],[68,31,12],[55,24,14],[68,33,11],[65,34,11],[69,33,10],[50,27,16],[67,32,11],[53,30,19],[60,29,20],[63,42,19]],
  onmyoji: [[66,36,11],[47,22,16],[62,39,12],[66,31,11],[64,35,11],[55,27,14],[51,23,15],[65,31,10],[64,28,9],[65,30,19],[59,40,17],[41,34,17]],
  soldier: [[48,24,17],[38,31,11],[42,29,12],[45,25,14],[39,30,12],[42,32,12],[39,28,12],[46,20,12],[35,28,11],[47,40,19],[61,31,19],[60,33,20]],
  shinobi: [[62,40,18]],
  kunoichi: [[64,32,16]],
};
