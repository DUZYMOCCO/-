// One stall per outdoor sortie. An occupied bank or boulder is never selected.
export const UDON_REACH = 82;
export const UDON_HEAL_RATIO = .3;
const LOCATIONS = Object.freeze([
  [660, 650], [715, 1050], [865, 690], [900, 994],
  [1040, 635], [1050, 1065], [1135, 720], [1135, 1005],
]);
export function placeUdonStall(stage, random = Math.random) {
  if (!stage || stage.id < 1 || stage.id > 4) return null;
  const obstacles = [...(stage.pillars || []), ...(stage.miasmaRifts || [])];
  const candidates = LOCATIONS.filter(([x,y]) =>
    (!stage.river || x < stage.river.xMin - 66 || x > stage.river.xMax + 66) &&
    !obstacles.some(p => Math.hypot(p.x-x,p.y-y) < 56 + (p.r || p.radius || 16)));
  if (!candidates.length) return null;
  const idx = Math.min(candidates.length - 1, Math.max(0, Math.floor(Number(random()) * candidates.length) || 0));
  const [x,y]=candidates[idx];
  return { x, y, served:false };
}
export function udonHealAmount(actor) {
  return actor?.hp > 0 && actor.hp < actor.maxHp ? Math.min(actor.maxHp-actor.hp,Math.ceil(actor.maxHp*UDON_HEAL_RATIO)) : 0;
}
