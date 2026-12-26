// Private trial: a ten-bay garage roster with a load-out slot guide per bay.
// Based on garage-bays-preview.js. Pure data and pure reducers only: no DOM,
// clock, random, storage, network, audio or new part statistics.
//
// Equipment states are read from the existing pure tables (CHASSIS_ROSTER,
// ADAPTERS, ENGINE_TYPES, FRONT_KITS, RECIPES) and from an in-memory workshop
// state made by the existing createWorkshop(). Nothing is written to a save.
import {
  CHASSIS_ROSTER, GARAGE_BAY_COUNT, ADAPTERS, ADAPTER_IDS,
  adapterStatus, discoverableChassis, DISCOVERY_PHASES
} from '../02_workshop/chassis-roster.js';
import { createWorkshop, ENGINE_TYPES, FRONT_KITS, RECIPES } from '../02_workshop/workshop.js';
import {
  EMPTY_DISCOVERED, normalizeDiscovered, previewPreset, previewDiscoverNext,
  previewStateName, garageBaysPreview
} from '../02_workshop/garage-bays-preview.js';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    return Object.freeze(value);
  }
  return value;
}

// Slot order follows the body diagram from nose to tail, then the running gear.
export const SLOT_IDS = Object.freeze(['front', 'armor', 'engine', 'chassis', 'drive', 'water', 'underground']);

// Percent positions on the neutral body guide (viewBox 0 0 640 360).
// These are layout numbers only, not vehicle or part statistics.
export const SLOT_POSITIONS = deepFreeze({
  front:       { x: 9,  y: 66 },
  armor:       { x: 44, y: 34 },
  engine:      { x: 82, y: 50 },
  chassis:     { x: 50, y: 60 },
  drive:       { x: 46, y: 88 },
  water:       { x: 30, y: 80 },
  underground: { x: 72, y: 84 }
});

export const SLOT_NAMES = deepFreeze({
  front:       { label: '前面装備', short: '前面' },
  armor:       { label: '装甲', short: '装甲' },
  engine:      { label: 'エンジン', short: 'エンジン' },
  chassis:     { label: '車台', short: '車台' },
  drive:       { label: '走行装置', short: '走行' },
  water:       { label: ADAPTERS.water.label, short: '潜水' },
  underground: { label: ADAPTERS.underground.label, short: '掘削' }
});

// Existing icons copied byte-for-byte from 02_workshop/workbench.js glyphs
// (armor / engine / chassis). The workbench keeps them module-private, so the
// markup strings are pinned here and parsed into shape descriptors below.
export const GLYPH_SOURCE = deepFreeze({
  armor: '<path d="M12 2.8 20 6v6.1c0 4-4 7.2-8 9.1-4-1.9-8-5.1-8-9.1V6l8-3.2Z"/><path d="m8 12 2.5 2.5 5-5M7 7.5l5-2 5 2"/>',
  engine: '<path d="M5 8h4l2-3h5l2 3h3v9h-4l-2 2H8l-2-3H3V9h2Zm2 2v4m4-4v4m4-4v4"/><path d="M9 4h6M21 10h1v5h-1"/>',
  chassis: '<path d="M4 16H2v-6h4l3-5h7l3 5h3v6h-2m-6 0h-4M7 10h12M13 5v5"/><circle cx="7" cy="16" r="3"/><circle cx="17" cy="16" r="3"/>'
});

function parseShapes(source) {
  const shapes = [];
  const tag = /<(path|circle|rect)\b([^>]*?)\/>/g;
  let match;
  while ((match = tag.exec(source))) {
    const attrs = {};
    for (const found of match[2].matchAll(/([a-z][a-z-]*)="([^"]*)"/g)) attrs[found[1]] = found[2];
    shapes.push({ tag: match[1], attrs });
  }
  return shapes;
}

export const GLYPHS = deepFreeze(Object.fromEntries(
  Object.entries(GLYPH_SOURCE).map(([id, source]) => [id, parseShapes(source)])
));

// Small accessory pictograms for the slots that have no existing icon
// (front kit, running gear, water and underground adapters). Same 24x24
// stroke-only line art as the existing glyphs; no painted art or new asset.
export const PICTOGRAMS = deepFreeze({
  front: [{ tag: 'path', attrs: { d: 'M4 16h16M6 16v-6h12v6M8 10V8h8v2' } }],
  drive: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '6' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '2' } },
    { tag: 'path', attrs: { d: 'M12 3v3M12 18v3M3 12h3M18 12h3' } }
  ],
  water: [{ tag: 'path', attrs: { d: 'M12 3C9 7 6 10 6 14a6 6 0 0 0 12 0c0-4-3-7-6-11ZM9 15c2-1.4 4-1.4 6 0' } }],
  underground: [{ tag: 'path', attrs: { d: 'M5 4h14M8 7h8M10 10h4M12 10v9M9 19l3 3 3-3' } }]
});

// Neutral side-view guide drawn only with thin strokes. It marks where the
// slots sit on a vehicle body; finished chassis art belongs to Astra.
export const BODY_GUIDE = deepFreeze({
  viewBox: '0 0 640 360',
  shapes: [
    { tag: 'path', attrs: { class: 'hull-line', d: 'M64 250 L84 204 L196 150 L398 128 L548 166 L570 226 L570 296 L64 296 Z' } },
    { tag: 'path', attrs: { class: 'hull-line', d: 'M196 150 L206 126 L380 112 L398 128' } },
    { tag: 'path', attrs: { class: 'hull-line', d: 'M214 146 L214 186 L364 178 L374 136' } },
    { tag: 'path', attrs: { class: 'hull-line', d: 'M64 286 L570 286' } },
    { tag: 'path', attrs: { class: 'hull-line', d: 'M570 250 L590 250' } },
    { tag: 'circle', attrs: { class: 'hull-wheel', cx: '150', cy: '296', r: '30' } },
    { tag: 'circle', attrs: { class: 'hull-wheel', cx: '250', cy: '296', r: '30' } },
    { tag: 'circle', attrs: { class: 'hull-wheel', cx: '430', cy: '296', r: '30' } },
    { tag: 'circle', attrs: { class: 'hull-wheel', cx: '520', cy: '296', r: '30' } },
    { tag: 'path', attrs: { class: 'hull-ground', d: 'M36 334 H604' } }
  ]
});

const own = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
const pad = n => String(n).padStart(2, '0');

// Read the equipment part of an existing workshop state without changing it.
export function equipmentFromState(state) {
  const source = state && typeof state === 'object' ? state : {};
  const equipped = source.equipped && typeof source.equipped === 'object' ? source.equipped : {};
  const parts = Array.isArray(source.parts) ? source.parts : [];

  const armorId = typeof equipped.armor === 'string' ? equipped.armor : 'bare';
  const armorPart = armorId !== 'bare' ? parts.find(part => part && part.id === armorId) : null;
  const armorRecipe = armorPart && own(RECIPES, armorPart.recipe) ? RECIPES[armorPart.recipe] : null;

  const engineId = typeof equipped.engine === 'string' ? equipped.engine : 'stock';
  const engine = own(ENGINE_TYPES, engineId) ? ENGINE_TYPES[engineId] : null;

  const frontId = typeof equipped.front === 'string' ? equipped.front : 'none';
  const front = own(FRONT_KITS, frontId) ? FRONT_KITS[frontId] : null;

  return deepFreeze({
    armor: {
      id: armorId,
      equipped: Boolean(armorRecipe),
      label: armorRecipe ? armorRecipe.label + ' #' + pad(armorPart.serial) : null
    },
    engine: {
      id: engineId,
      equipped: Boolean(engine),
      label: engine ? engine.label : null
    },
    front: {
      id: frontId,
      equipped: frontId !== 'none' && Boolean(front),
      label: frontId !== 'none' && front ? front.label : null
    }
  });
}

export function driveLabel(chassisId) {
  if (!own(CHASSIS_ROSTER, chassisId)) return '';
  return CHASSIS_ROSTER[chassisId].drive === 'tracks' ? '履帯' : '車輪';
}

// One chassis load-out, read from the roster plus one existing workshop
// state (default: the existing initial state, never read from storage).
// Adapter slots only have the existing fits/data; no installed adapter is
// recorded there, so those slots stay empty outlines.
export function chassisLoadout(chassisId, state = createWorkshop()) {
  if (!own(CHASSIS_ROSTER, chassisId)) return null;
  const row = CHASSIS_ROSTER[chassisId];
  const equipment = equipmentFromState(state);
  const drive = driveLabel(chassisId);
  const slots = SLOT_IDS.map(id => {
    const name = SLOT_NAMES[id];
    const position = SLOT_POSITIONS[id];
    let evidence;
    if (id === 'chassis') {
      evidence = { state: 'equipped', item: row.label, icon: { kind: 'glyph', id: 'chassis' } };
    } else if (id === 'drive') {
      evidence = { state: 'equipped', item: drive, icon: { kind: 'pictogram', id: 'drive' } };
    } else if (id === 'armor' || id === 'engine' || id === 'front') {
      const entry = equipment[id];
      evidence = {
        state: entry.equipped ? 'equipped' : 'empty',
        item: entry.equipped ? entry.label : null,
        icon: id === 'front' ? { kind: 'pictogram', id: 'front' } : { kind: 'glyph', id }
      };
    } else {
      const status = adapterStatus(chassisId, id);
      evidence = {
        state: 'empty',
        item: null,
        fits: status ? status.fits === true : false,
        icon: { kind: 'pictogram', id }
      };
    }
    return { id, ...evidence, label: name.label, short: name.short, position };
  });
  const equipped = slots.filter(slot => slot.state === 'equipped').length;
  return deepFreeze({
    chassisId,
    label: row.label,
    drive: row.drive,
    driveLabel: drive,
    slots,
    equipped,
    empty: slots.length - equipped
  });
}

export function slotById(loadout, slotId) {
  if (!loadout || !Array.isArray(loadout.slots)) return null;
  return loadout.slots.find(slot => slot.id === slotId) ?? null;
}

export function slotInfoText(slot) {
  if (!slot) return '';
  return slot.label + ' ／ ' + (slot.state === 'equipped' && slot.item
    ? '装備済み ・ ' + slot.item
    : '未装備');
}

// ---------------------------------------------------------------------------
// UI state and pure reducers. Selection survives opening and closing details.

export const DEFAULT_SELECTED_SLOT = 'chassis';
export const PHASE_IDS = Object.freeze(['story', 'exploration', 'finale']);
export const PHASE_HINT = deepFreeze({
  story: '物語を進めると、第1番から決まった順に1体ずつ見つかる。',
  exploration: '中盤以降は第4〜9番を任意の順で見つけられる。試作ではボタンで次の1体を見つける。',
  finale: '終盤は第1〜3番が見つかった後、第10番を任意で見つけられる。残っている探索の車台もここで見つけられる。'
});
export const STATE_JA = deepFreeze({ empty: '空き区画のみ', story3: '序盤3体', all10: '全10体', custom: '途中まで' });

export function suggestPhase(discovered) {
  const list = normalizeDiscovered(discovered);
  for (const id of PHASE_IDS) if (discoverableChassis(list, id).length) return id;
  return 'finale';
}

// ---------------------------------------------------------------------------
// Short-landscape floating detail placement. Pure view-coordinate math: the
// UI measures the pressed bay and passes plain rects here; no DOM is read.
// The detail stays fixed inside the viewport, beside the pressed bay, and
// leaves the bay row tappable underneath it.

export const DETAIL_POPOVER = deepFreeze({
  margin: 8,
  gap: 8,
  preferredWidth: 340,
  minWidth: 240,
  chromeHeight: 80,
  minMapHeight: 110,
  maxMapHeight: 190
});

export function isShortViewport(viewport) {
  if (!viewport || typeof viewport !== 'object') return false;
  const { width, height } = viewport;
  if (!(Number.isFinite(width) && Number.isFinite(height))) return false;
  return width > height && height > 0 && height <= 430;
}

const roundPx = value => Math.round(value * 100) / 100;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export function detailPopoverPlacement({ trigger, viewport } = {}) {
  if (!trigger || !viewport || typeof trigger !== 'object' || typeof viewport !== 'object') return null;
  const nums = [trigger.left, trigger.top, trigger.right, trigger.bottom, viewport.width, viewport.height];
  if (!nums.every(Number.isFinite)) return null;
  const cfg = DETAIL_POPOVER;
  const vw = viewport.width;
  const vh = viewport.height;
  const { margin, gap } = cfg;
  if (!(vw >= 2 * margin + cfg.minWidth)) return null;
  if (!(vh >= 2 * margin + cfg.chromeHeight + cfg.minMapHeight)) return null;

  const leftEdge = Math.min(trigger.left, trigger.right);
  const rightEdge = Math.max(trigger.left, trigger.right);
  const topEdge = Math.min(trigger.top, trigger.bottom);
  const bottomEdge = Math.max(trigger.top, trigger.bottom);
  const centerX = (leftEdge + rightEdge) / 2;
  const centerY = (topEdge + bottomEdge) / 2;
  const maxWidth = Math.min(cfg.preferredWidth, vw - 2 * margin);

  const leftFor = width => roundPx(clamp(centerX - width / 2, margin, vw - margin - width));
  const mapFor = available => clamp(Math.floor(available - cfg.chromeHeight), cfg.minMapHeight, cfg.maxMapHeight);
  const fitsHeight = available => available >= cfg.chromeHeight + cfg.minMapHeight;
  const box = (placement, left, top, width, mapHeight) => Object.freeze({
    position: 'fixed',
    placement,
    left: roundPx(left),
    top: roundPx(top),
    width,
    height: cfg.chromeHeight + mapHeight,
    mapHeight,
    gap,
    margin
  });

  const above = topEdge - gap - margin;
  if (fitsHeight(above)) {
    const mapHeight = mapFor(above);
    return box('above', leftFor(maxWidth), topEdge - gap - cfg.chromeHeight - mapHeight, maxWidth, mapHeight);
  }

  const below = vh - bottomEdge - gap - margin;
  if (fitsHeight(below)) {
    const mapHeight = mapFor(below);
    return box('below', leftFor(maxWidth), bottomEdge + gap, maxWidth, mapHeight);
  }

  const sideLimit = vh - 2 * margin;
  if (fitsHeight(sideLimit)) {
    const mapHeight = mapFor(sideLimit);
    const height = cfg.chromeHeight + mapHeight;
    const top = clamp(centerY - height / 2, margin, vh - margin - height);
    const rightSpace = vw - rightEdge - gap - margin;
    if (rightSpace >= cfg.minWidth) {
      const width = Math.min(maxWidth, Math.floor(rightSpace));
      return box('right', rightEdge + gap, top, width, mapHeight);
    }
    const leftSpace = leftEdge - gap - margin;
    if (leftSpace >= cfg.minWidth) {
      const width = Math.min(maxWidth, Math.floor(leftSpace));
      return box('left', leftEdge - gap - width, top, width, mapHeight);
    }
  }

  // Last resort: keep the panel fixed and fully inside the viewport.
  if (!fitsHeight(sideLimit)) return null;
  const mapHeight = mapFor(sideLimit);
  return box('overlay', leftFor(maxWidth), margin, maxWidth, mapHeight);
}

export function createUiState(discovered = EMPTY_DISCOVERED) {
  const list = normalizeDiscovered(discovered);
  return Object.freeze({
    discovered: list,
    phase: suggestPhase(list),
    selectedBay: null,
    openBay: null,
    selectedSlot: DEFAULT_SELECTED_SLOT
  });
}

function validBayNumber(bayNumber) {
  return Number.isInteger(bayNumber) && bayNumber >= 1 && bayNumber <= GARAGE_BAY_COUNT;
}

function bayFor(list, bayNumber) {
  if (!validBayNumber(bayNumber)) return null;
  return garageBaysPreview(list).bays[bayNumber - 1] ?? null;
}

export function openBayView(ui) {
  if (!ui || ui.openBay === null) return null;
  const bay = bayFor(ui.discovered, ui.openBay);
  return bay && bay.occupied ? bay : null;
}

export function openBayLoadout(ui, state) {
  const bay = openBayView(ui);
  return bay ? chassisLoadout(bay.chassisId, state) : null;
}

// Bay controls are toggles on occupied bays. Selecting an occupied bay opens
// its detail and selects it; pressing it again closes the detail but keeps the
// bay selected. An empty bay only selects its position and closes any detail.
export function toggleBay(ui, bayNumber) {
  if (!validBayNumber(bayNumber)) return ui;
  const bay = bayFor(ui.discovered, bayNumber);
  if (!bay) return ui;
  if (!bay.occupied) {
    if (ui.selectedBay === bayNumber && ui.openBay === null) return ui;
    return Object.freeze({ ...ui, selectedBay: bayNumber, openBay: null });
  }
  if (ui.openBay === bayNumber) {
    return Object.freeze({ ...ui, selectedBay: bayNumber, openBay: null });
  }
  return Object.freeze({ ...ui, selectedBay: bayNumber, openBay: bayNumber });
}

export function closeDetail(ui) {
  if (ui.openBay === null) return ui;
  return Object.freeze({ ...ui, openBay: null });
}

export function selectSlot(ui, slotId) {
  if (!SLOT_IDS.includes(slotId) || ui.selectedSlot === slotId) return ui;
  return Object.freeze({ ...ui, selectedSlot: slotId });
}

export function setPhase(ui, phase) {
  if (!PHASE_IDS.includes(phase) || ui.phase === phase) return ui;
  return Object.freeze({ ...ui, phase });
}

// Replace the discovered list while keeping the selected bay number and the
// selected slot. If the open bay becomes empty, the detail closes.
export function setDiscovered(ui, discovered, phase) {
  const list = normalizeDiscovered(discovered);
  const bay = ui.openBay === null ? null : bayFor(list, ui.openBay);
  const openBay = bay && bay.occupied ? ui.openBay : null;
  const nextPhase = PHASE_IDS.includes(phase) ? phase : suggestPhase(list);
  return Object.freeze({ ...ui, discovered: list, phase: nextPhase, openBay });
}

export function applyPreset(ui, kind) {
  const list = previewPreset(kind);
  return setDiscovered(ui, list, suggestPhase(list));
}

export function discoverNext(ui) {
  const step = previewDiscoverNext(ui.discovered, ui.phase);
  if (!step) return ui;
  const list = normalizeDiscovered(step.discovered);
  const phase = discoverableChassis(list, ui.phase).length ? ui.phase : suggestPhase(list);
  return setDiscovered(ui, list, phase);
}

// Read-only passthroughs used by the page and tests.
export const previewName = previewStateName;
export const previewBays = garageBaysPreview;
export const ADAPTER_SLOT_IDS = ADAPTER_IDS;
export const DISCOVERY_PHASE_TABLE = DISCOVERY_PHASES;
