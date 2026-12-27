// Preview-only helpers for the standalone ten-bay garage preview.
// Uses its own key and never reads or writes the workshop save (v2).
import {
  CHASSIS_ROSTER, GARAGE_BAY_COUNT, discoverChassis, discoverableChassis, garageBayRoster
} from './chassis-roster.js';

export const PREVIEW_STORAGE_KEY = 'metal-tank-trial-20261226:garage-bays-preview:v1';
export const EMPTY_DISCOVERED = Object.freeze([]);

const IDS = Object.freeze(Object.keys(CHASSIS_ROSTER)
  .sort((a, b) => CHASSIS_ROSTER[a].rosterNumber - CHASSIS_ROSTER[b].rosterNumber));
const STORY_IDS = Object.freeze(IDS
  .filter(id => CHASSIS_ROSTER[id].discovery.phase === 'story')
  .sort((a, b) => CHASSIS_ROSTER[a].discovery.order - CHASSIS_ROSTER[b].discovery.order));

export function normalizeDiscovered(list) {
  if (!Array.isArray(list)) return EMPTY_DISCOVERED;
  const seen = new Set();
  for (const id of list) {
    if (typeof id === 'string' && Object.hasOwn(CHASSIS_ROSTER, id)) seen.add(id);
  }
  if (!seen.size) return EMPTY_DISCOVERED;
  return Object.freeze(IDS.filter(id => seen.has(id)));
}

export function previewPreset(kind) {
  if (kind === 'story') return normalizeDiscovered(STORY_IDS);
  if (kind === 'all') return normalizeDiscovered(IDS);
  return EMPTY_DISCOVERED;
}

export function previewDiscoverNext(discovered, phase) {
  const current = normalizeDiscovered(discovered);
  const nextId = discoverableChassis(current, phase)[0];
  if (!nextId) return null;
  const next = normalizeDiscovered(discoverChassis(current, nextId, phase));
  return Object.freeze({ id: nextId, discovered: next });
}

export function previewStateName(discovered) {
  const current = normalizeDiscovered(discovered);
  if (current.length === 0) return 'empty';
  if (current.length === GARAGE_BAY_COUNT) return 'all10';
  if (current.length === STORY_IDS.length && current.every(id => STORY_IDS.includes(id))) return 'story3';
  return 'custom';
}

export function garageBaysPreview(discovered) {
  const bays = garageBayRoster(normalizeDiscovered(discovered));
  const occupied = bays.reduce((count, bay) => count + (bay.occupied ? 1 : 0), 0);
  return Object.freeze({
    total: GARAGE_BAY_COUNT,
    occupied,
    empty: GARAGE_BAY_COUNT - occupied,
    bays
  });
}

export function readPreviewState(storage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return null;
    const raw = storage.getItem(PREVIEW_STORAGE_KEY);
    if (typeof raw !== 'string') return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeDiscovered(parsed) : null;
  } catch {
    return null;
  }
}

export function writePreviewState(storage, discovered) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    storage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify(normalizeDiscovered(discovered)));
    return true;
  } catch {
    return false;
  }
}
