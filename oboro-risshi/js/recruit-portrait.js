import { isShinobiWeapon, isShinobiRole, shinobiRoleForGender } from './shinobi.js?v=1';
const NAMED = new Set(['genta', 'sayo', 'toudou', 'mio']);
const FEMALE = { archer: [1,5,8,9,10,11,12,13,14,15], onmyoji: [0,2,4,7,9,10,11,12,13,14,15], soldier: [1,5,8,9,10,11,12,13,14,15] };
const FEMALE_ROW = { soldier:0, archer:1, onmyoji:2, kunoichi:3 };

const ADDED_PUPILS = [
  [115,124,175,128], [352,112,402,96], [619,134,671,133], [870,114,920,107],
  [126,371,175,355], [372,357,430,358], [629,367,684,383], [859,371,909,376],
  [118,629,177,627], [371,627,420,630], [629,634,685,636], [869,627,919,618],
  [113,893,166,885], [359,893,402,874], [627,883,689,884], [862,879,920,862],
];
const addedColumn = (role, tile) => tile - (role === 'kunoichi' ? 1 : 12);
function isAddedFace(role, tile) {
  const col = addedColumn(role, tile);
  return Object.hasOwn(FEMALE_ROW, role) && Number.isInteger(col) && col >= 0 && col < 4;
}

// Refit older portraits individually when their tilted faces need a true
// two-pupil alignment. Native soldier tile 4 is 160px square.
const LEGACY_FITTED_PUPILS = Object.freeze({ 'soldier:4': [51,51,70,43] });
/** Fitted accessory, in normalized 256 × 256 portrait tile coordinates. */
export function fittedPortraitGlasses({role, tile, variant}) {
  if (variant !== 1) return null;
  const older = LEGACY_FITTED_PUPILS[role+':'+tile];
  if (!older && !isAddedFace(role,tile)) return null;
  const row = older ? 0 : FEMALE_ROW[role], col = older ? 0 : addedColumn(role,tile);
  const [lx, ly, rx, ry] = older ? older.map(x=>x*256/160) : ADDED_PUPILS[row*4+col];
  return {
    x: (lx + rx) / 2 - 256 * col,
    y: (ly + ry) / 2 - 256 * row,
    gap: Math.hypot(rx - lx, ry - ly),
    angle: Math.atan2(ry - ly, rx - lx) * 180 / Math.PI,
  };
}

const glassesUrls = new Map();
export function fittedPortraitGlassesUrl(portrait) {
  const key = appearanceKey(portrait);
  if (glassesUrls.has(key)) return glassesUrls.get(key);
  const fit = fittedPortraitGlasses(portrait);
  if (!fit) return null;
  const {x, y, gap, angle} = fit;
  const dot = n => n.toFixed(3);
  const pupil = dot(gap / 2), rx = dot(gap * .41), ry = dot(gap * .30), bridge = dot(gap * .09);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" preserveAspectRatio="none"><g transform="translate(${x} ${y}) rotate(${dot(angle)})" stroke="#4d3833" stroke-width="3.6" stroke-linecap="round"><ellipse cx="-${pupil}" rx="${rx}" ry="${ry}" fill="#e5eee2" fill-opacity=".09"/><ellipse cx="${pupil}" rx="${rx}" ry="${ry}" fill="#e5eee2" fill-opacity=".09"/><path d="M-${bridge} 0 Q0 -6 ${bridge} 0" fill="none"/></g></svg>`;
  const url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  glassesUrls.set(key, url);
  return url;
}

export function recruitPortraitAsset({role,tile}) {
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
  const count = role === 'kunoichi' ? 5 : role === 'shinobi' ? 1 : 16;
  const tiles = Array.from({ length: count }, (_, i) => i)
    .filter(tile => isShinobiRole(role) || !gender || FEMALE[role].includes(tile) === (gender === 'female'));
  const start = seed % tiles.length;
  // Compare every base before reusing a face with an accessory. Added faces
  // offer fitted glasses only; legacy accessory positions stay untouched.
  const order = tiles.map((_,i)=>tiles[(start+i)%tiles.length]);
  return [0,1,2,3].flatMap(variant =>
    order.map(tile=>({role,tile,variant})).filter(p=>validAppearance(p,role,gender)));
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
    const fresh = compatible.find(face => face.variant === 0 && !reservedBases.has(`${role}:${face.tile}`));
    // The draw generates a style before portrait allocation. Let roughly one in
    // four eligible new candidates wear glasses without changing the base tile.
    const glasses = fresh && unit.recruitStyle && isAddedFace(role, fresh.tile)
      && ((seedFor(unit.id) >>> 14) & 3) === 0 ? { ...fresh, variant: 1 } : null;
    const p = glasses || fresh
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
