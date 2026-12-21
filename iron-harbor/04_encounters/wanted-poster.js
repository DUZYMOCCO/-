// 公開掲示として出回っている WANTED のデータ草案。
// The public surface is intentionally narrow: masked alias, masked portrait and
// A danger rank. Everything else about the person stays out of client data;
// production notes live outside this module.
export const PUBLIC_POSTER_KEYS = Object.freeze([
  'id', 'alias', 'dangerRank', 'posterNo', 'office', 'silhouette', 'notice'
]);
// Anything outside PUBLIC_POSTER_KEYS is rejected, so an accidental extra field
// cannot ship with the poster.
const FORBIDDEN_KEYS = Object.freeze([
  'name', 'trueName', 'realName', 'givenName', 'family', 'familyName',
  'parents', 'parent', 'mother', 'father', 'relations', 'relation',
  'charges', 'charge', 'crimes', 'crime', 'fate', 'whereabouts', 'status'
]);
// English terms use boundary guards so ordinary words such as "current" or
// "person" never trip the check; Japanese terms are scanned as plain substrings.
const FORBIDDEN_TEXT = Object.freeze([
  /(?<![a-z])(?:ren|nagi|mother|father|parents?|daughter|son|sister|brother|family|charges?|crimes?|fate|missing|whereabouts|truename|realname)(?![a-z])/i,
  /母|父|親|娘|息子|家族|兄弟|姉妹|罪|容疑|犯行|行方|生死|本名/
]);

const freeze = value => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    return Object.freeze(value);
  }
  return value;
};
const text = value => typeof value === 'string' && value.trim().length > 0;

// Masked alias and masked portrait only. The guild posts it without a name.
export const MASKED_POSTER = freeze({
  id: 'wanted:a-017',
  alias: '墨面',
  dangerRank: 'A',
  posterNo: 'A-017',
  office: 'ハンターギルド',
  silhouette: {
    height: 1.70,
    build: 0.94,
    head: 'oval',
    covering: 'hood',
    mask: 'veil',
    prop: 'none',
    stance: 'still',
    signature: 'ash-veil-hood-veil-still',
    palette: { ink: '#0d1113', body: '#2e3a3e', trim: '#8ea4a9', accent: '#cfdfda' }
  },
  notice: ['氏名不詳。覆面。', '危険度 A。単独の追跡は推奨しない。']
});

// The only shape any client should read. Returns a fresh frozen copy.
export function publicPoster(poster) {
  const out = {};
  for (const key of PUBLIC_POSTER_KEYS) {
    if (poster && Object.prototype.hasOwnProperty.call(poster, key)) out[key] = poster[key];
  }
  return freeze(out);
}

export function verifyPoster(poster) {
  const errors = [];
  if (!poster || typeof poster !== 'object') return ['object'];
  for (const key of Object.keys(poster)) {
    if (!PUBLIC_POSTER_KEYS.includes(key)) errors.push('public-key:' + key);
  }
  for (const key of PUBLIC_POSTER_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(poster, key)) errors.push('missing:' + key);
  }
  if (!text(poster.id) || !poster.id.startsWith('wanted:')) errors.push('id');
  if (!text(poster.alias)) errors.push('alias');
  if (poster.dangerRank !== 'A') errors.push('rank');
  if (!text(poster.posterNo)) errors.push('posterNo');
  if (!text(poster.office)) errors.push('office');
  if (!poster.silhouette || !['band', 'veil', 'full'].includes(poster.silhouette.mask)) {
    errors.push('masked');
  }
  if (!Array.isArray(poster.notice) || poster.notice.length < 1
    || poster.notice.some(line => !text(line))) errors.push('notice');
  const serialized = JSON.stringify(poster);
  for (const term of FORBIDDEN_TEXT) {
    if (term.test(serialized)) errors.push('leak:' + term);
  }
  for (const key of FORBIDDEN_KEYS) {
    if (Object.prototype.hasOwnProperty.call(poster, key)) errors.push('forbidden-key:' + key);
  }
  return errors;
}
