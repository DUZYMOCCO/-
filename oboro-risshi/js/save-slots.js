// Slot 1 always writes a separate envelope; legacy bytes remain untouched.
// The browser caller acquires an exclusive Web Lock before mutating any slot.
import { SAVE_VERSION, normalizeSave } from './rules.js?v=87';

export const SLOT_SPECS = Object.freeze([
  Object.freeze({ id: 1, key: 'oboro_risshi_save_v1', auxKey: 'oboro_risshi_slot1_v1' }),
  Object.freeze({ id: 2, key: 'oboro_risshi_slot2_v1', auxKey: null }),
  Object.freeze({ id: 3, key: 'oboro_risshi_slot3_v1', auxKey: null }),
  Object.freeze({ id: 4, key: 'oboro_risshi_slot4_v1', auxKey: null }),
  Object.freeze({ id: 5, key: 'oboro_risshi_slot5_v1', auxKey: null }),
  Object.freeze({ id: 6, key: 'oboro_risshi_slot6_v1', auxKey: null }),
  Object.freeze({ id: 7, key: 'oboro_risshi_slot7_v1', auxKey: null }),
  Object.freeze({ id: 8, key: 'oboro_risshi_slot8_v1', auxKey: null }),
]);

export const LEGACY_SAVE_KEY = SLOT_SPECS[0].key;
export const LAST_SLOT_KEY = 'oboro_risshi_last_slot_v1';
export const SLOT_COUNT = SLOT_SPECS.length;
export const SLOT_RECORD_FORMAT = 'oboro-save-slot';
export const SLOT_RECORD_VERSION = 1;

const RECOGNIZED_SAVE_KEYS = [
  'version', 'merit', 'battlesTotal', 'battlesSurvived', 'points', 'clearedStages',
  'skills', 'materials', 'roster', 'heroClass', 'soldierWeapon', 'equipment', 'gearBag', 'recruitOffers',
  'rescuedWarriors', 'reserveRoster', 'reserveOffer', 'nextPeerSeed', 'fallenLog', 'fallenCount', 'bestStage', 'totalKills', 'totalYokaiKills',
  'bestCombo', 'meritPointsClaimed', 'story',
];

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isValidUpdatedAt(value) {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return value.trim().length > 0 && !Number.isNaN(Date.parse(value));
  return false;
}

/**
 * Validates the save payload shape without normalizing/dropping anything.
 * Unknown future schema versions and obviously corrupted fields are rejected so a broken
 * slot is never mistaken for an empty one and is never overwritten.
 */
export function validateSaveShape(raw) {
  if (!isPlainObject(raw)) return { ok: false, reason: 'corrupt' };
  if (raw.version !== undefined && raw.version !== null) {
    if (!Number.isInteger(raw.version)) return { ok: false, reason: 'unknown_schema' };
    if (raw.version < 1 || raw.version > SAVE_VERSION) return { ok: false, reason: 'unknown_schema' };
  }
  if (!RECOGNIZED_SAVE_KEYS.some(key => Object.prototype.hasOwnProperty.call(raw, key))) {
    return { ok: false, reason: 'unknown_schema' };
  }
  if (raw.roster !== undefined) {
    if (!Array.isArray(raw.roster)) return { ok: false, reason: 'corrupt' };
    if (raw.roster.some(peer => peer !== null && !isPlainObject(peer))) return { ok: false, reason: 'corrupt' };
  }
  if (raw.skills !== undefined && !isPlainObject(raw.skills)) return { ok: false, reason: 'corrupt' };
  if (raw.materials !== undefined && raw.materials !== null && !isPlainObject(raw.materials)) {
    return { ok: false, reason: 'corrupt' };
  }
  if (raw.clearedStages !== undefined && !Array.isArray(raw.clearedStages)) return { ok: false, reason: 'corrupt' };
  if (raw.equipment !== undefined && raw.equipment !== null && !isPlainObject(raw.equipment)) {
    return { ok: false, reason: 'corrupt' };
  }
  if (raw.gearBag !== undefined && !Array.isArray(raw.gearBag)) return { ok: false, reason: 'corrupt' };
  if (raw.recruitOffers !== undefined && !Array.isArray(raw.recruitOffers)) return { ok: false, reason: 'corrupt' };
  if (raw.reserveRoster !== undefined && (!Array.isArray(raw.reserveRoster) ||
      raw.reserveRoster.some(peer => !isPlainObject(peer)))) return { ok: false, reason: 'corrupt' };
  if (raw.reserveOffer != null && (!isPlainObject(raw.reserveOffer) || !Array.isArray(raw.reserveOffer.candidates) ||
      raw.reserveOffer.candidates.some(peer => !isPlainObject(peer)))) return { ok: false, reason: 'corrupt' };
  if (raw.rescuedWarriors !== undefined && (!Array.isArray(raw.rescuedWarriors) ||
      raw.rescuedWarriors.some(peer => !isPlainObject(peer)))) return { ok: false, reason: 'corrupt' };
  if (raw.fallenLog !== undefined && !Array.isArray(raw.fallenLog)) return { ok: false, reason: 'corrupt' };
  if (raw.story !== undefined && raw.story !== null && !isPlainObject(raw.story)) {
    return { ok: false, reason: 'corrupt' };
  }
  if (raw.heroClass !== undefined && raw.heroClass !== null && typeof raw.heroClass !== 'string') {
    return { ok: false, reason: 'corrupt' };
  }
  for (const numericKey of ['merit', 'points', 'battlesTotal', 'battlesSurvived', 'meritPointsClaimed',
    'totalKills', 'totalYokaiKills', 'bestCombo', 'fallenCount', 'nextPeerSeed', 'bestStage']) {
    if (raw[numericKey] !== undefined && raw[numericKey] !== null && !Number.isFinite(Number(raw[numericKey]))) {
      return { ok: false, reason: 'corrupt' };
    }
  }
  return { ok: true };
}

function parseStoredRaw(raw, slotId) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  if (!isPlainObject(parsed)) return { ok: false, reason: 'corrupt' };

  if (Object.prototype.hasOwnProperty.call(parsed, 'format')) {
    if (parsed.format !== SLOT_RECORD_FORMAT) return { ok: false, reason: 'unknown_schema' };
    if (parsed.formatVersion !== SLOT_RECORD_VERSION) return { ok: false, reason: 'unknown_schema' };
    if (parsed.slot !== undefined && parsed.slot !== slotId) return { ok: false, reason: 'corrupt' };
    if (!Number.isSafeInteger(parsed.revision) || parsed.revision < 1) return { ok: false, reason: 'corrupt' };
    if (!isValidUpdatedAt(parsed.updatedAt)) return { ok: false, reason: 'corrupt' };
    if (parsed.deleted === true) {
      if (parsed.slot !== slotId || Object.hasOwn(parsed, 'save')) return {ok:false,reason:'corrupt'};
      return {ok:true,envelope:true,deleted:true,revision:parsed.revision,updatedAt:parsed.updatedAt};
    }
    if (Object.hasOwn(parsed, 'deleted')) return {ok:false,reason:'corrupt'};
    const shape = validateSaveShape(parsed.save);
    if (!shape.ok) return shape;
    return {
      ok: true,
      envelope: true,
      saveRaw: parsed.save,
      revision: parsed.revision,
      updatedAt: parsed.updatedAt,
    };
  }
  // Unknown envelope markers without our format are not legacy saves.
  if (Object.prototype.hasOwnProperty.call(parsed, 'formatVersion')) return { ok: false, reason: 'unknown_schema' };
  const shape = validateSaveShape(parsed);
  if (!shape.ok) return shape;
  return {
    ok: true,
    envelope: false,
    saveRaw: parsed,
    revision: null,
    updatedAt: null,
  };
}

/** Keeps every field of a legacy save that normalizeSave does not know about. */
export function preserveLegacyFields(normalized, rawSave) {
  if (!isPlainObject(rawSave)) return normalized;
  const out = { ...normalized };
  for (const key of Object.keys(rawSave)) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = rawSave[key];
  }
  if (Array.isArray(normalized.roster) && Array.isArray(rawSave.roster)) {
    const rawById = new Map(rawSave.roster
      .filter(peer => isPlainObject(peer) && typeof peer.id === 'string')
      .map(peer => [peer.id, peer]));
    out.roster = normalized.roster.map(peer => {
      const old = rawById.get(peer.id);
      if (!isPlainObject(old)) return peer;
      const merged = { ...peer };
      for (const key of Object.keys(old)) {
        if (!Object.prototype.hasOwnProperty.call(merged, key)) merged[key] = old[key];
      }
      return merged;
    });
  }
  return out;
}

function buildDescriptor(spec, store) {
  const base = {
    id: spec.id,
    label: `第${spec.id}枠`,
    status: 'empty',
    reason: null,
    readKey: spec.key,
    writeKey: spec.auxKey || spec.key,
    raw: null,
    source: null,
    revision: null,
    updatedAt: null,
    save: null,
    meta: null,
  };
  const readKeys = spec.auxKey ? [spec.auxKey, spec.key] : [spec.key];
  let chosen = null;
  for (const key of readKeys) {
    const result = store.readKey(key);
    if (!result.ok) {
      return {
        ...base,
        status: 'broken',
        reason: 'access',
        readKey: key,
        writeKey: null,
      };
    }
    if (result.raw !== null && result.raw !== undefined) {
      chosen = { key, raw: result.raw };
      break;
    }
  }
  if (!chosen) return base;

  const parsed = parseStoredRaw(chosen.raw, spec.id);
  if (!parsed.ok) {
    return {
      ...base,
      status: 'broken',
      reason: parsed.reason,
      readKey: chosen.key,
      writeKey: null,
      raw: chosen.raw,
    };
  }

  let source;
  let writeKey;
  if (chosen.key === spec.auxKey) {
    source = 'aux';
    writeKey = spec.auxKey;
  } else if (spec.auxKey) {
    // A genuine old save at the legacy key: never rewrite it in place.
    source = 'legacy';
    writeKey = spec.auxKey;
  } else {
    source = 'primary';
    writeKey = spec.key;
  }

  if (parsed.deleted) return {
    ...base, readKey:chosen.key, writeKey, raw:chosen.raw, source,
    revision:parsed.revision, updatedAt:parsed.updatedAt,
  };

  let normalized;
  try {
    normalized = preserveLegacyFields(normalizeSave(parsed.saveRaw), parsed.saveRaw);
  } catch {
    return {
      ...base,
      status: 'broken',
      reason: 'corrupt',
      readKey: chosen.key,
      writeKey: null,
      raw: chosen.raw,
    };
  }
  const meta = {
    heroClass: normalized.heroClass,
    battlesSurvived: normalized.battlesSurvived,
    battlesTotal: normalized.battlesTotal,
    merit: normalized.merit,
    clearedStages: normalized.clearedStages.length,
    rosterCount: normalized.roster.length,
  };
  return {
    ...base,
    status: 'occupied',
    readKey: chosen.key,
    writeKey,
    raw: chosen.raw,
    source,
    revision: parsed.revision,
    updatedAt: parsed.updatedAt,
    save: normalized,
    meta,
  };
}

function readRaw(store, key) {
  try {
    return store.readKey(key);
  } catch {
    return { ok: false };
  }
}

function writeRaw(store, key, raw) {
  try {
    return store.writeKey(key, raw) === true;
  } catch {
    return false;
  }
}

function restoreRaw(store, key, oldRaw) {
  try {
    if (oldRaw === null || oldRaw === undefined) {
      return store.removeKey(key) === true;
    }
    return store.writeKey(key, oldRaw) === true;
  } catch {
    return false;
  }
}

function makeEnvelope(slotId, revision, updatedAt, save) {
  return JSON.stringify({
    format: SLOT_RECORD_FORMAT,
    formatVersion: SLOT_RECORD_VERSION,
    slot: slotId,
    revision,
    updatedAt,
    save,
  });
}

function getSpec(slotId) {
  return SLOT_SPECS.find(spec => spec.id === Number(slotId)) || null;
}

export function createSlotStore(store, { now = () => new Date().toISOString(), rollbackOnReadbackFailure = true } = {}) {
  if (!store || typeof store.readKey !== 'function' || typeof store.writeKey !== 'function') {
    throw new Error('save slot store requires readKey/writeKey');
  }

  const readSlot = (slotId) => {
    const spec = getSpec(slotId);
    if (!spec) return null;
    return buildDescriptor(spec, store);
  };

  const createSession = (descriptor) => {
    if (!descriptor || descriptor.status !== 'occupied' || !descriptor.save) return null;
    return {
      slotId: descriptor.id,
      readKey: descriptor.readKey,
      writeKey: descriptor.writeKey,
      source: descriptor.source,
      observedRaw: descriptor.raw,
      revision: descriptor.revision || 0,
      save: descriptor.save,
    };
  };

  const commit = (session, nextSave) => {
    if (!session || !getSpec(session.slotId)) return { ok: false, reason: 'invalid_session' };
    if (!isPlainObject(nextSave)) return { ok: false, reason: 'invalid_save' };
    const fresh = readSlot(session.slotId);
    if (!fresh || fresh.status !== 'occupied') return { ok: false, reason: 'stale' };
    if (fresh.raw !== session.observedRaw || (fresh.revision || 0) !== (session.revision || 0)) {
      return { ok: false, reason: 'stale' };
    }
    if (!fresh.writeKey || fresh.writeKey !== session.writeKey) return { ok: false, reason: 'stale' };

    const newRevision = (session.revision || 0) + 1;
    if (!Number.isSafeInteger(newRevision)) return {ok:false,reason:'write_failed'};
    let raw;
    try {
      raw = makeEnvelope(session.slotId, newRevision, now(), nextSave);
    } catch {
      return { ok: false, reason: 'invalid_save' };
    }

    const previous = readRaw(store, fresh.writeKey);
    if (!previous.ok) return { ok: false, reason: 'write_failed' };
    const previousRaw = previous.raw ?? null;
    if (!writeRaw(store, fresh.writeKey, raw)) return { ok: false, reason: 'write_failed' };

    const check = readRaw(store, fresh.writeKey);
    if (!check.ok || check.raw !== raw) {
      if (rollbackOnReadbackFailure) restoreRaw(store, fresh.writeKey, previousRaw);
      return { ok: false, reason: 'write_failed' };
    }
    const verified = readSlot(session.slotId);
    if (!verified || verified.status !== 'occupied' || verified.raw !== raw) {
      if (rollbackOnReadbackFailure) restoreRaw(store, fresh.writeKey, previousRaw);
      return { ok: false, reason: 'write_failed' };
    }
    const nextSession = createSession(verified);
    if (!nextSession) {
      if (rollbackOnReadbackFailure) restoreRaw(store, fresh.writeKey, previousRaw);
      return { ok: false, reason: 'write_failed' };
    }
    return { ok: true, session: nextSession, descriptor: verified, save: verified.save };
  };

  const commitNew = (slotId, nextSave) => {
    const spec = getSpec(slotId);
    if (!spec) return { ok: false, reason: 'invalid_slot' };
    if (!isPlainObject(nextSave)) return { ok: false, reason: 'invalid_save' };
    const fresh = readSlot(spec.id);
    if (!fresh) return { ok: false, reason: 'invalid_slot' };
    if (fresh.status === 'broken') return { ok: false, reason: 'broken' };
    if (fresh.status !== 'empty') return { ok: false, reason: 'occupied' };
    if (!fresh.writeKey) return { ok: false, reason: 'write_failed' };

    let raw;
    try {
      const revision = (fresh.revision || 0) + 1;
      if (!Number.isSafeInteger(revision)) return {ok:false,reason:'write_failed'};
      raw = makeEnvelope(spec.id, revision, now(), nextSave);
    } catch {
      return { ok: false, reason: 'invalid_save' };
    }
    const previous = readRaw(store, fresh.writeKey);
    if (!previous.ok) return { ok: false, reason: 'write_failed' };
    const previousRaw = previous.raw ?? null;
    if (!writeRaw(store, fresh.writeKey, raw)) return { ok: false, reason: 'write_failed' };
    const check = readRaw(store, fresh.writeKey);
    if (!check.ok || check.raw !== raw) {
      if (rollbackOnReadbackFailure) restoreRaw(store, fresh.writeKey, previousRaw);
      return { ok: false, reason: 'write_failed' };
    }
    const verified = readSlot(spec.id);
    if (!verified || verified.status !== 'occupied' || verified.raw !== raw) {
      if (rollbackOnReadbackFailure) restoreRaw(store, fresh.writeKey, previousRaw);
      return { ok: false, reason: 'write_failed' };
    }
    const session = createSession(verified);
    if (!session) {
      if (rollbackOnReadbackFailure) restoreRaw(store, fresh.writeKey, previousRaw);
      return { ok: false, reason: 'write_failed' };
    }
    return { ok: true, session, descriptor: verified, save: verified.save };
  };

  // The caller holds the shared write lock. Read and compare the exact inspected
  // envelope before replacing it with a higher-revision, payload-free tombstone.
  // Never remove slot 1's legacy key, and never restore a record after readback.
  const commitDelete = (observed) => {
    if (!observed || observed.status !== 'occupied') return {ok:false,reason:'invalid_session'};
    const fresh = readSlot(observed.id);
    if (!fresh || fresh.status !== 'occupied' || fresh.raw !== observed.raw ||
        fresh.revision !== observed.revision || fresh.readKey !== observed.readKey ||
        fresh.writeKey !== observed.writeKey) return {ok:false,reason:'stale'};
    const revision = (fresh.revision || 0) + 1;
    if (!fresh.writeKey || !Number.isSafeInteger(revision)) return {ok:false,reason:'write_failed'};
    let raw;
    try {
      raw = JSON.stringify({format:SLOT_RECORD_FORMAT, formatVersion:SLOT_RECORD_VERSION,
        slot:fresh.id, revision, updatedAt:now(), deleted:true});
    } catch { return {ok:false,reason:'write_failed'}; }
    if (!writeRaw(store, fresh.writeKey, raw)) return {ok:false,reason:'write_failed'};
    const verified = readSlot(fresh.id);
    if (verified?.status !== 'empty' || verified.raw !== raw) return {ok:false,reason:'write_failed'};
    return {ok:true,descriptor:verified};
  };

  const getLastSlotId = () => {
    const result = readRaw(store, LAST_SLOT_KEY);
    if (!result.ok || result.raw === null || result.raw === undefined) return null;
    try {
      const parsed = JSON.parse(result.raw);
      const id = Number(isPlainObject(parsed) ? parsed.slot : parsed);
      return Number.isInteger(id) && id >= 1 && id <= SLOT_COUNT ? id : null;
    } catch {
      return null;
    }
  };

  const setLastSlotId = (slotId) => {
    const id = Number(slotId);
    if (!Number.isInteger(id) || id < 1 || id > SLOT_COUNT) return false;
    try {
      return store.writeKey(LAST_SLOT_KEY, JSON.stringify({ slot: id })) === true;
    } catch {
      return false;
    }
  };

  return {
    listSlots() {
      return SLOT_SPECS.map(spec => buildDescriptor(spec, store));
    },
    readSlot,
    createSession,
    commit,
    commitNew,
    commitDelete,
    getLastSlotId,
    setLastSlotId,
  };
}

/** Browser localStorage adapter. Distinguishes missing keys from JSON/access failures. */
export function createLocalStorageRawStore(localStorageObj, prefix = 'game_studio_') {
  return {
    readKey(key) {
      try {
        if (!localStorageObj || typeof localStorageObj.getItem !== 'function') return { ok: false };
        const raw = localStorageObj.getItem(prefix + key);
        return { ok: true, raw: raw === undefined ? null : raw };
      } catch {
        return { ok: false };
      }
    },
    writeKey(key, raw) {
      try {
        if (!localStorageObj || typeof localStorageObj.setItem !== 'function') return false;
        localStorageObj.setItem(prefix + key, raw);
        return true;
      } catch {
        return false;
      }
    },
    removeKey(key) {
      try {
        if (!localStorageObj || typeof localStorageObj.removeItem !== 'function') return false;
        localStorageObj.removeItem(prefix + key);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Adapter over the shared storage helper (used only where raw localStorage is absent). */
export function createSharedStorageRawStore(sharedStorage) {
  return {
    readKey(key) {
      try {
        const value = sharedStorage.get(key, undefined);
        if (value === undefined || value === null) return { ok: true, raw: null };
        return { ok: true, raw: JSON.stringify(value) };
      } catch {
        return { ok: false };
      }
    },
    writeKey(key, raw) {
      try {
        let value;
        try { value = JSON.parse(raw); } catch { return false; }
        return sharedStorage.set(key, value) === true;
      } catch {
        return false;
      }
    },
    removeKey(key) {
      try {
        return sharedStorage.remove(key) === true;
      } catch {
        return false;
      }
    },
  };
}

/** True when a raw storage failure means the slot is unavailable rather than empty. */
export function brokenReasonText(reason) {
  if (reason === 'access') return 'ストレージにアクセスできません';
  if (reason === 'invalid_json') return 'データが壊れています';
  if (reason === 'unknown_schema') return '未対応のセーブ形式です';
  return 'データが壊れています';
}
