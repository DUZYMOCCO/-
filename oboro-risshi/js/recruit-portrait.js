import { paintedPortraitAsset, paintedFace, portraitEarring } from './recruit-painted-faces.js?v=3';
export { portraitEarring, paintedFaceAge } from './recruit-painted-faces.js?v=3';
import { isShinobiWeapon, isShinobiRole, shinobiRoleForGender } from './shinobi.js?v=1';
const NAMED = new Set(['genta', 'sayo', 'toudou', 'mio']);
const FEMALE = { archer: [1,5,8,9,10,11,12,13,14,15], onmyoji: [0,2,4,7,9,10,11,12,13,14,15], soldier: [1,5,8,9,10,11,12,13,14,15] };
const FEMALE_ROW = { soldier:0, archer:1, onmyoji:2, kunoichi:3 };

const addedColumn = (role, tile) => tile - (role === 'kunoichi' ? 1 : 12);
function isAddedFace(role, tile) {
  const col = addedColumn(role, tile);
  return Object.hasOwn(FEMALE_ROW, role) && Number.isInteger(col) && col >= 0 && col < 4;
}

export function recruitPortraitAsset({role,tile}) {
  const painted=paintedPortraitAsset({role,tile});
  if(painted) return painted;
  const row = FEMALE_ROW[role];
  const added = row !== undefined && (role === 'kunoichi' ? tile >= 1 : tile >= 12);
  return added
    ? { file:'recruits-female-20270102.webp', x:(tile-(role==='kunoichi'?1:12))*100/3, y:row*100/3, rows:4 }
    : { file:`recruits-${role}.webp`, x:(tile%4)*100/3, y:Math.floor(tile/4)*50, rows:3 };
}


function roleFor(unit) {
  if (!unit?.id || unit.isStoryNpc || NAMED.has(unit.id) || NAMED.has(unit.portraitId)) return null;
  if (isShinobiWeapon(unit.weapon)) return shinobiRoleForGender(portraitGender(unit));
  return unit.weapon === 'bow' ? 'archer'
    : unit.weapon === 'talisman' ? 'onmyoji'
    : ['katana','spear','sword','axe','hammer'].includes(unit.weapon) ? 'soldier' : null;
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
  const paint=paintedFace(p);
  if (paint) return p.role===role && (!gender || gender===paint.gender) &&
    (p.variant===0 || !!portraitEarring(p));
  if (isShinobiRole(role)) {
    return p?.role === role && Number.isInteger(p.tile) && p.tile >= 0 && p.tile <= (role==='kunoichi'?4:0) && (p.variant === 0 || (isAddedFace(role, p.tile) && p.variant === 1));
  }
  return p?.role === role && Number.isInteger(p.tile) && p.tile >= 0 && p.tile < 16 &&
    Number.isInteger(p.variant) && p.variant >= 0 && p.variant < (isAddedFace(role, p.tile) ? 2 : 4) &&
    (!gender || FEMALE[role].includes(p.tile) === (gender === 'female'));
}

export function recruitPortrait(unit) {
  const role = roleFor(unit);
  if (!role) return null;
  if (validAppearance(unit.appearance, role, portraitGender(unit))) return unit.appearance;
  return candidates(unit, role)[0];
}

function candidates(unit, role) {
  const gender = portraitGender(unit);
  const seed = seedFor(unit.id);
  const baseCount = role === 'kunoichi' ? 5 : role === 'shinobi' ? 1 : 16;
  const count = unit.recruitStyle ? ({soldier:23,archer:22,onmyoji:20,shinobi:4,kunoichi:7}[role] || baseCount) : baseCount;
  const tiles = Array.from({ length: count }, (_, i) => i)
    .filter(tile=>validAppearance({role,tile,variant:0},role,gender));
  const start = seed % tiles.length;
  // Try every base face before reusing one with an accessory.
  const order = tiles.map((_,i)=>tiles[(start+i)%tiles.length]);
  return [0,1,2,3].flatMap(variant =>
    order.map(tile=>({role,tile,variant})).filter(p=>validAppearance(p,role,gender)));
}

export function recruitFaceKey(unit) {
  const p=recruitPortrait(unit);
  return p ? p.role+':'+p.tile : null;
}

export function fitUnclaimedRecruit(unit, seen) {
  const role=roleFor(unit);
  if(!role) return unit;
  const key=recruitFaceKey(unit);
  if(!seen.has(key)) return unit.appearance ? unit : {...unit,appearance:recruitPortrait(unit)};
  const own=portraitEarring(unit.appearance);
  const open=candidates(unit,role).find(p=>p.variant===0 && !seen.has(p.role+':'+p.tile));
  if(!open) return null;
  const alternate=own ? {...open,variant:unit.appearance.variant} : open;
  return {...unit,appearance:validAppearance(alternate,role,portraitGender(unit))?alternate:open};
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
    const p = unit.appearance;
    if (validAppearance(p, role, portraitGender(unit))) {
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
    const unclaimedBase = face => face.variant===0 && !reservedBases.has(face.role+':'+face.tile);
    const seed=seedFor(unit.id);
    const painted = unit.recruitStyle && (seed>>>15)%4!==3
      ? compatible.find(face=>paintedFace(face)?.age<=17 && unclaimedBase(face)) ||
        compatible.find(face=>paintedFace(face) && unclaimedBase(face)) : null;
    const idol = unit.recruitStyle && (seed>>>22)%4===0
      ? compatible.find(face=>paintedFace(face)?.sheet==='idol' && unclaimedBase(face)) : null;
    const fresh = idol || painted || compatible.find(unclaimedBase);
    const paint=paintedFace(fresh);
    const decorated=fresh && paint?.stud && ((seed>>>18)&1)
      ? {...fresh,variant:((seed>>>17)&1) && paint.gender==='female' ? 3 : 2} : null;
    const selected=decorated || fresh;
    const p = selected
      || compatible.find(face => face.variant!==1 && !reserved.has(appearanceKey(face)))
      || compatible.find(face => !reserved.has(appearanceKey(face)))
      || compatible[0];
    if (!p) continue;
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
