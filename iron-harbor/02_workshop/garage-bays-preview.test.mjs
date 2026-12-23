import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {
  PREVIEW_STORAGE_KEY, EMPTY_DISCOVERED, normalizeDiscovered, previewPreset,
  previewDiscoverNext, previewStateName, garageBaysPreview,
  readPreviewState, writePreviewState
} from './garage-bays-preview.js';
import {CHASSIS_ROSTER, GARAGE_BAY_COUNT} from './chassis-roster.js';
import {DEFAULT_KEY} from './workshop.js';

const ids = Object.keys(CHASSIS_ROSTER)
  .sort((a, b) => CHASSIS_ROSTER[a].rosterNumber - CHASSIS_ROSTER[b].rosterNumber);

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); }
  };
}

test('preview storage key is separate from the workshop v2 save', () => {
  assert.equal(typeof PREVIEW_STORAGE_KEY, 'string');
  assert.notEqual(PREVIEW_STORAGE_KEY, DEFAULT_KEY);
  assert.match(PREVIEW_STORAGE_KEY, /preview/);
});

test('empty, story 3, all 10 presets and state names stay within ten fixed bays', () => {
  const empty = previewPreset('empty');
  const story = previewPreset('story');
  const all = previewPreset('all');
  assert.equal(previewPreset('unknown'), EMPTY_DISCOVERED);

  assert.equal(EMPTY_DISCOVERED.length, 0);
  assert.equal(Object.isFrozen(story), true);
  assert.deepEqual(story, ids.filter(id => CHASSIS_ROSTER[id].rosterNumber <= 3));
  assert.equal(all.length, 10);

  const emptyView = garageBaysPreview(empty);
  assert.equal(emptyView.total, GARAGE_BAY_COUNT);
  assert.equal(emptyView.occupied, 0);
  assert.equal(emptyView.empty, 10);
  assert.equal(emptyView.bays.length, 10);
  assert.equal(emptyView.bays.every(bay => bay.occupied === false), true);
  assert.equal(emptyView.bays.every(bay => bay.label === null && bay.chassisId === null), true);
  assert.equal(previewStateName(empty), 'empty');

  const storyView = garageBaysPreview(story);
  assert.equal(storyView.occupied, 3);
  assert.equal(storyView.empty, 7);
  assert.deepEqual(storyView.bays.filter(bay => bay.occupied).map(bay => bay.bayNumber), [1, 2, 3]);
  assert.equal(previewStateName(story), 'story3');

  const allView = garageBaysPreview(all);
  assert.equal(allView.occupied, 10);
  assert.equal(allView.empty, 0);
  assert.equal(allView.bays.every(bay => bay.occupied === true), true);
  assert.deepEqual(allView.bays.map(bay => bay.bayNumber), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(previewStateName(all), 'all10');

  assert.equal(previewStateName(['sniper', 'buggy']), 'custom');
  assert.equal(previewStateName(['unknown']), 'empty');
  // Empty entries never leak names, silhouettes or chassis ids.
  const emptyJson = JSON.stringify(emptyView.bays);
  for (const row of Object.values(CHASSIS_ROSTER)) {
    assert.equal(emptyJson.includes(row.label), false);
    assert.equal(emptyJson.includes(row.archetype), false);
  }
});

test('normalizeDiscovered drops duplicates and unknown ids without mutating input', () => {
  const input = ['unknown', 'buggy', 'buggy', 7, null, 'sniper'];
  const snapshot = [...input];
  const normalized = normalizeDiscovered(input);
  assert.deepEqual(input, snapshot);
  assert.deepEqual(normalized, ['buggy', 'sniper']);
  assert.equal(Object.isFrozen(normalized), true);
  assert.equal(normalizeDiscovered(null), EMPTY_DISCOVERED);
  assert.equal(normalizeDiscovered('buggy'), EMPTY_DISCOVERED);
  assert.equal(normalizeDiscovered({0: 'buggy', length: 1}), EMPTY_DISCOVERED);
});

test('previewDiscoverNext follows the fixed story order and fills the matching bay', () => {
  let state = EMPTY_DISCOVERED;
  const picked = [];
  for (let i = 0; i < 3; i += 1) {
    const step = previewDiscoverNext(state, 'story');
    assert.ok(step);
    picked.push(step.id);
    state = step.discovered;
  }
  assert.deepEqual(picked, ['buggy', 'wheeled-turret-heavy', 'small-tracked-tank']);
  assert.equal(previewStateName(state), 'story3');
  assert.equal(previewDiscoverNext(state, 'story'), null);
  // Exploration can continue from the 3/10 state, and the finale bay is last.
  const exploration = previewDiscoverNext(state, 'exploration');
  assert.ok(exploration);
  assert.equal(exploration.discovered.length, 4);
  assert.equal(previewStateName(exploration.discovered), 'custom');
  assert.equal(previewDiscoverNext(state, 'bad-phase'), null);

  const all = previewPreset('all');
  assert.equal(previewDiscoverNext(all, 'story'), null);
  assert.equal(previewDiscoverNext(all, 'exploration'), null);
  assert.equal(previewDiscoverNext(all, 'finale'), null);
});

test('preview read/write uses only the dedicated key and survives broken storage', () => {
  const storage = memoryStorage();
  assert.equal(readPreviewState(storage), null);
  assert.equal(writePreviewState(storage, ['buggy', 'sniper', 'unknown', 'buggy']), true);
  assert.deepEqual([...storage.data.keys()], [PREVIEW_STORAGE_KEY]);
  assert.equal(readPreviewState(storage).join(','), 'buggy,sniper');

  assert.equal(writePreviewState(storage, previewPreset('all')), true);
  assert.equal(readPreviewState(storage).length, 10);

  const broken = memoryStorage({[PREVIEW_STORAGE_KEY]: '{not json'});
  assert.equal(readPreviewState(broken), null);
  const wrongShape = memoryStorage({[PREVIEW_STORAGE_KEY]: '{"buggy":true}'});
  assert.equal(readPreviewState(wrongShape), null);

  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); }
  };
  assert.equal(readPreviewState(throwing), null);
  assert.equal(writePreviewState(throwing, ['buggy']), false);
  assert.equal(readPreviewState(null), null);
  assert.equal(writePreviewState(null, ['buggy']), false);
});

// Narrow landscape regression case: the standalone preview's <=960px landscape
// rule must stay scoped to bay cards, mark occupied bays with a gold left bar
// and bright text, and keep empty bays dim, dashed and anonymous.
function braceBlock(source, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return {body: source.slice(openIndex + 1, i), end: i + 1};
    }
  }
  throw new Error('unbalanced CSS block');
}

function parseStyleRules(body) {
  const rules = new Map();
  for (const match of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = match[1].trim().replace(/\s+/g, ' ');
    const declarations = {};
    for (const part of match[2].split(';')) {
      const colon = part.indexOf(':');
      if (colon < 0) continue;
      declarations[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
    }
    rules.set(selector, declarations);
  }
  return rules;
}

test('narrow landscape media rule stays scoped to occupied vs empty bays', () => {
  const previewHtml = fileURLToPath(new URL('../garage-bays-preview.html', import.meta.url));
  const html = fs.readFileSync(previewHtml, 'utf8');
  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/);
  assert.ok(styleMatch, 'preview has an inline style block');
  const style = styleMatch[1];

  const medias = [...style.matchAll(/@media\s*([^{]+)\{/g)].map(match => {
    const block = braceBlock(style, match.index + match[0].length - 1);
    return {query: match[1].trim(), start: match.index, end: block.end, body: block.body};
  });
  const landscapeMedias = medias.filter(media => /orientation\s*:\s*landscape/.test(media.query));
  assert.equal(landscapeMedias.length, 1, 'exactly one landscape media rule');
  const narrow = landscapeMedias[0];
  assert.match(narrow.query,
    /^\(\s*max-width\s*:\s*960px\s*\)\s*and\s*\(\s*orientation\s*:\s*landscape\s*\)$/,
    'narrow landscape query has no extra min-width or max-height restrictions');

  const baseTwoColumn = medias.find(media => /^\(\s*max-width\s*:\s*900px\s*\)$/.test(media.query));
  assert.ok(baseTwoColumn, 'base <=900px two-column rule exists');
  assert.ok(baseTwoColumn.start < narrow.start, 'narrow landscape rule comes after the two-column base');
  assert.match(baseTwoColumn.body, /\.bays\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/,
    'two-column base stays responsible for grid columns');

  const narrowRules = parseStyleRules(narrow.body);
  const selectors = [...narrowRules.keys()];
  assert.ok(selectors.length > 0, 'narrow landscape rule has declarations');
  for (const selector of selectors) {
    assert.equal(selector.includes(','), false, 'no grouped selector leaks the rule: ' + selector);
    assert.match(selector,
      /^\.bay\[data-occupied=(?:"(?:true|false)"|'(?:true|false)')\](?:\s|$)/,
      'narrow landscape rule targets bay cards only: ' + selector);
  }

  const occupied = narrowRules.get('.bay[data-occupied="true"]');
  const empty = narrowRules.get('.bay[data-occupied="false"]');
  assert.ok(occupied && empty, 'both occupied and empty bay rules exist');
  assert.equal(occupied['border-left'], '4px solid var(--gold)', 'occupied gold left bar');
  assert.equal(occupied['border-top'], '3px solid var(--gold)', 'occupied gold top rule');
  assert.equal(occupied.background, 'linear-gradient(180deg,#2a4141,#1a2f31)', 'occupied brighter gradient');
  assert.notEqual(occupied['box-shadow'], 'none', 'occupied keeps its inset highlight');
  assert.equal(empty.border, '1px dashed #4a534f', 'empty dim dashed border');
  assert.equal(empty.background, '#0d1315', 'empty near-black background');
  assert.equal(empty['box-shadow'], 'none', 'empty drops highlight');
  assert.notEqual(occupied['border-left'], empty.border, 'occupied and empty borders differ');

  assert.equal(narrowRules.get('.bay[data-occupied="true"] .bay-name').color, '#ffe4a8');
  assert.equal(narrowRules.get('.bay[data-occupied="true"] .bay-no').color, '#e6d5b2');
  assert.equal(narrowRules.get('.bay[data-occupied="true"] .bay-meta').color, '#d8cdb9');
  assert.equal(narrowRules.get('.bay[data-occupied="false"] .bay-no').color, '#899591');
  const vacant = narrowRules.get('.bay[data-occupied="false"] .vacant');
  assert.equal(vacant.color, '#7f8d89');
  assert.equal(vacant['font-size'], '12px');
  assert.equal(
    selectors.some(selector =>
      selector.startsWith('.bay[data-occupied="false"]') && /\.bay-(name|meta)\b/.test(selector)),
    false,
    'empty bays get no name or meta styling'
  );

  // Base rules outside the media query must remain untouched: the gold left bar
  // and brighter gradient exist only in the narrow landscape override.
  let baseCss = '';
  let cursor = 0;
  for (const media of medias) {
    baseCss += style.slice(cursor, media.start);
    cursor = media.end;
  }
  baseCss += style.slice(cursor);
  const baseRules = parseStyleRules(baseCss);
  const baseOccupied = baseRules.get('.bay[data-occupied="true"]');
  assert.ok(baseOccupied, 'base occupied rule exists');
  assert.equal(baseOccupied['border-left'], undefined, 'base occupied has no gold left bar');
  assert.equal(baseOccupied['border-top'], '3px solid var(--gold)');
  const baseEmpty = baseRules.get('.bay[data-occupied="false"]');
  assert.ok(baseEmpty, 'base empty rule exists');
  assert.equal(baseEmpty['border-style'], 'dashed');
  assert.equal(baseEmpty.background, '#111719');
});
