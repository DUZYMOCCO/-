// 名のある賞金首（手書き・物語ランク）の雛形と実例。
// Pure data and validation only: no DOM, renderer, clock, storage, randomness or
// game-day generation. This family is deliberately separate from the rotating
// contracts and ordinary outlaws; nothing here is rolled, seeded or persisted.
export const NAMED_CLASS = 'named-bounty';
export const NAMED_RANKS = Object.freeze(['S', 'A', 'B', 'C']);
export const NAMED_HEAD_SHAPES = Object.freeze(['oval', 'square', 'long', 'round']);
export const NAMED_COVERINGS = Object.freeze(['bare', 'hood', 'kerchief', 'cap']);
export const NAMED_MASKS = Object.freeze([false, 'band', 'veil', 'full']);
export const NAMED_PROPS = Object.freeze(['none', 'seal', 'hook', 'lantern', 'staff']);
export const NAMED_STANCES = Object.freeze(['still', 'wide', 'forward']);
// Field list shown in the standalone preview; the validator is the authority.
export const NAMED_FIELDS = Object.freeze([
  'id', 'alias', 'rank', 'class', 'silhouette', 'personality',
  'dialogue', 'manner', 'approach', 'provenance'
]);
// Three bounty families, kept apart on purpose. Only the named family lives here.
export const BOUNTY_FAMILIES = Object.freeze({
  named: Object.freeze({ id: NAMED_CLASS, generated: false, rotating: false, handwritten: true }),
  outlaw: Object.freeze({ id: 'outlaw', generated: false, rotating: false, handwritten: false }),
  rotating: Object.freeze({ id: 'rotating-run', generated: true, rotating: true, handwritten: false })
});
export const RANK_ORDER = Object.freeze({ S: 0, A: 1, B: 2, C: 3 });

const freeze = value => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    return Object.freeze(value);
  }
  return value;
};
const text = value => typeof value === 'string' && value.trim().length > 0;
const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const finite = value => Number.isFinite(value);

function checkSilhouette(s, errors) {
  if (!s || typeof s !== 'object') { errors.push('silhouette'); return; }
  if (!finite(s.height) || s.height < 1.4 || s.height > 2.2) errors.push('silhouette.height');
  if (!finite(s.build) || s.build < .7 || s.build > 1.4) errors.push('silhouette.build');
  if (!NAMED_HEAD_SHAPES.includes(s.head)) errors.push('silhouette.head');
  if (!NAMED_COVERINGS.includes(s.covering)) errors.push('silhouette.covering');
  if (!NAMED_MASKS.includes(s.mask)) errors.push('silhouette.mask');
  if (!NAMED_PROPS.includes(s.prop)) errors.push('silhouette.prop');
  if (!NAMED_STANCES.includes(s.stance)) errors.push('silhouette.stance');
  if (!text(s.signature)) errors.push('silhouette.signature');
  if (!s.palette || typeof s.palette !== 'object') errors.push('silhouette.palette');
  else for (const key of ['ink', 'body', 'trim', 'accent']) {
    if (!hex(s.palette[key])) errors.push('silhouette.palette.' + key);
  }
}

export function validateNamedBounty(b) {
  const errors = [];
  if (!b || typeof b !== 'object') return ['object'];
  if (!text(b.id) || !b.id.startsWith('named:')) errors.push('id');
  if (!text(b.alias)) errors.push('alias');
  if (!NAMED_RANKS.includes(b.rank)) errors.push('rank');
  if (b.class !== NAMED_CLASS) errors.push('class');
  checkSilhouette(b.silhouette, errors);
  if (!Array.isArray(b.personality) || b.personality.length < 3
    || b.personality.some(value => !text(value))
    || new Set(b.personality).size !== b.personality.length) errors.push('personality');
  if (!Array.isArray(b.dialogue) || b.dialogue.length < 3
    || b.dialogue.some(value => !text(value))
    || new Set(b.dialogue).size !== b.dialogue.length) errors.push('dialogue');
  if (!text(b.manner)) errors.push('manner');
  if (!text(b.approach)) errors.push('approach');
  const p = b.provenance;
  if (!p || typeof p !== 'object') errors.push('provenance');
  else {
    if (p.handwritten !== true) errors.push('provenance.handwritten');
    if (p.rotating !== false) errors.push('provenance.rotating');
    if (p.gameDay !== null) errors.push('provenance.gameDay');
    if (p.catalogKind !== null) errors.push('provenance.catalogKind');
  }
  return errors;
}

// Copy only known fields so callers cannot smuggle a rotation seed, day or
// catalog kind into a handwritten bounty through extra properties.
export function createNamedBounty(input) {
  const errors = validateNamedBounty(input);
  if (errors.length) throw new TypeError('named bounty: ' + errors.join(','));
  return freeze({
    id: input.id.trim(),
    alias: input.alias.trim(),
    rank: input.rank,
    class: NAMED_CLASS,
    silhouette: {
      height: input.silhouette.height,
      build: input.silhouette.build,
      head: input.silhouette.head,
      covering: input.silhouette.covering,
      mask: input.silhouette.mask,
      prop: input.silhouette.prop,
      stance: input.silhouette.stance,
      signature: input.silhouette.signature.trim(),
      palette: {
        ink: input.silhouette.palette.ink,
        body: input.silhouette.palette.body,
        trim: input.silhouette.palette.trim,
        accent: input.silhouette.palette.accent
      }
    },
    personality: [...input.personality],
    dialogue: [...input.dialogue],
    manner: input.manner.trim(),
    approach: input.approach.trim(),
    provenance: { handwritten: true, rotating: false, gameDay: null, catalogKind: null }
  });
}

// One handwritten, unrelated demo. Rank B keeps it visibly apart from the
// A-rank public notice, and its hooded seal-bearer silhouette shares no
// signature, prop, stance or palette with that masked poster.
export const BRASS_VERDICT = createNamedBounty({
  id: 'named:brass-verdict',
  alias: '真鍮の判事',
  rank: 'B',
  class: NAMED_CLASS,
  silhouette: {
    height: 1.92,
    build: 1.18,
    head: 'square',
    covering: 'hood',
    mask: false,
    prop: 'seal',
    stance: 'wide',
    signature: 'verdict-hood-seal-wide',
    palette: { ink: '#111410', body: '#46503f', trim: '#a58242', accent: '#d9b96f' }
  },
  personality: ['几帳面', '皮肉', '収集癖'],
  dialogue: [
    '順番を守らない者から、順番に量る。',
    'この判は沈んだ役所のものだ。返す気はない。',
    'きみの欄はまだ白紙だ。埋めたければ、そこに立て。',
    '逃げるなら線の外へ。線の内は私の机だ。'
  ],
  manner: '発言の前に真鍮の判を一度鳴らす。',
  approach: '床に引いた線を踏ませて足を止め、間合いを測ってから判を振る。',
  provenance: { handwritten: true, rotating: false, gameDay: null, catalogKind: null }
});

export const NAMED_BOUNTIES = freeze({ [BRASS_VERDICT.id]: BRASS_VERDICT });

export function namedBounty(id) {
  return typeof id === 'string' ? (NAMED_BOUNTIES[id] ?? null) : null;
}
export function isNamedBountyId(id) {
  return typeof id === 'string' && id.startsWith('named:');
}
export function rankOf(b) {
  return b && Object.prototype.hasOwnProperty.call(RANK_ORDER, b.rank) ? RANK_ORDER[b.rank] : null;
}
