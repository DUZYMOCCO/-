import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STAGES } from '../js/data.js';
import {
  createInitialSave,
  normalizeSave,
  computeStageReward,
  upgradeSkill,
} from '../js/rules.js?v=44';
import { OboroApp } from '../js/ui.js?v=61';
import {
  SLOT_SPECS,
  LEGACY_SAVE_KEY,
  LAST_SLOT_KEY,
  SLOT_RECORD_FORMAT,
  SLOT_RECORD_VERSION,
  createSlotStore,
  createLocalStorageRawStore,
  validateSaveShape,
  preserveLegacyFields,
} from '../js/save-slots.js?v=12';

const PREFIX = 'game_studio_';
const keep = (value) => JSON.parse(JSON.stringify(value));
const slotKey = (id) => SLOT_SPECS.find(spec => spec.id === id).key;
const auxKey = SLOT_SPECS[0].auxKey;

function fakeLocalStorage(initial = {}, options = {}) {
  const map = new Map(Object.entries(initial).map(([key, value]) => [PREFIX + key, value]));
  const state = {
    failGetKeys: new Set((options.failGetKeys || []).map(key => PREFIX + key)),
    failSetKeys: new Set((options.failSetKeys || []).map(key => PREFIX + key)),
    failRemoveKeys: new Set((options.failRemoveKeys || []).map(key => PREFIX + key)),
    quota: !!options.quota,
    tamperKeys: new Set((options.tamperKeys || []).map(key => PREFIX + key)),
    setCalls: [],
    getCalls: [],
  };
  const ls = {
    map,
    state,
    getItem(key) {
      state.getCalls.push(key);
      if (state.failGetKeys.has(key)) throw new Error('access denied');
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      state.setCalls.push(key);
      if (state.quota || state.failSetKeys.has(key)) throw new Error('QuotaExceededError');
      map.set(key, String(value));
      if (state.tamperKeys.has(key)) {
        map.set(key, String(value).slice(0, 8));
        state.tamperKeys.delete(key);
      }
    },
    removeItem(key) {
      if (state.failRemoveKeys.has(key)) throw new Error('remove denied');
      map.delete(key);
    },
    raw(key) { return map.has(PREFIX + key) ? map.get(PREFIX + key) : null; },
    setRaw(key, raw) { map.set(PREFIX + key, raw); },
    dump() { return Object.fromEntries([...map.entries()].sort(([a], [b]) => a.localeCompare(b))); },
  };
  return ls;
}

function makeStore(ls, opts = {}) {
  return createSlotStore(createLocalStorageRawStore(ls), opts);
}

function legacySaveFixture() {
  const base = createInitialSave('soldier');
  const fixture = {
    ...base,
    version: 4,
    merit: 456,
    battlesTotal: 7,
    battlesSurvived: 5,
    meritPointsClaimed: 2,
    points: 4,
    clearedStages: [1, 2],
    bestStage: 2,
    totalKills: 42,
    totalYokaiKills: 7,
    bestCombo: 9,
    fallenCount: 1,
    fallenLog: [{ name: '古参の佐藤', stageId: 1 }],
    materials: { forgeScrap: 13 },
    gearBag: [{ itemId: 'head_linen_band', quality: 2 }],
    equipment: { ...base.equipment, head: { itemId: 'head_linen_band', quality: 1 } },
    skills: { ...base.skills, bu_blade: 2, hou_ward: 1 },
    heroClass: 'archer',
    roster: base.roster.map((peer, i) => ({
      ...peer,
      survived: i % 4,
      kills: i,
      toughness: i % 3,
      ...(i === 0 ? { customPeerField: 'keep-peer' } : {}),
    })),
    customTop: { keep: true, nested: [1, 2, 3] },
  };
  return fixture;
}

function fakeEl(tag = 'div') {
  const classes = new Set();
  const attrs = {};
  const el = {
    tagName: tag,
    children: [],
    className: '',
    textContent: '',
    hidden: false,
    disabled: false,
    tabIndex: 0,
    dataset: {},
    style: { setProperty() {} },
    classList: {
      add: (...names) => names.forEach(name => classes.add(name)),
      remove: (...names) => names.forEach(name => classes.delete(name)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name); else classes.add(name);
        } else if (force) classes.add(name); else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
    setAttribute(name, value) { attrs[name] = value; },
    getAttribute(name) { return attrs[name]; },
    replaceChildren(...kids) { this.children = kids; },
    append(...kids) { this.children.push(...kids); },
    appendChild(kid) { this.children.push(kid); return kid; },
    addEventListener(type, fn) { (this.listeners ||= {})[type] = fn; },
    click() { this.listeners?.click?.({ target: this, preventDefault() {}, stopPropagation() {} }); },
    focus() { this.focused = true; },
    isConnected: true,
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  let html = '';
  Object.defineProperty(el, 'innerHTML', {
    get() { return html; },
    set(value) { html = value; if (value === '') el.children = []; },
  });
  return el;
}

function actionBtn() {
  const icon = fakeEl('span');
  const label = fakeEl('span');
  const btn = fakeEl('button');
  btn.querySelector = (sel) => sel === '.ob-act-icon' ? icon : sel === '.ob-act-label' ? label : null;
  btn._icon = icon;
  btn._label = label;
  return btn;
}

function makeSlotApp(ls) {
  const nodes = new Map();
  const getNode = (sel) => {
    if (!nodes.has(sel)) nodes.set(sel, fakeEl());
    return nodes.get(sel);
  };
  const app = Object.create(OboroApp.prototype);
  app.slotStore = makeStore(ls, { now: () => '2027-01-02T03:04:05.000Z' });
  app.slotSession = null;
  app.activeSlotId = null;
  app.pendingNewSlotId = null;
  app.slotDialogMode = null;
  app.slotDialogTrigger = null;
  app.slotNotice = '';
  app.lastSlotId = app.slotStore.getLastSlotId();
  app.lastSaveReason = null;
  app.save = null;
  app.needsJobPick = false;
  app.jobChoice = null;
  app.jobNotice = '';
  app.skillNotice = '';
  app.forgeNotice = '';
  app.recruitNotice = '';
  app.battleSlotId = null;
  app.world = null;
  app.pendingBattleResult = null;
  app.appliedBattleResult = null;
  app.peerDetail = null;
  app.peerDetailNotice = '';
  app.replayBuffer = { total: 0 };
  app.keys = new Set();
  app.stickPointerId = null;
  app.forgeRun = null;
  app.container = {
    querySelector: (sel) => getNode(sel),
    querySelectorAll: (sel) => {
      if (sel === '#ob-slot-list .ob-slot-option') return nodes.get('#ob-slot-list')?.children || [];
      return [];
    },
  };
  const screens = { title: fakeEl(), camp: fakeEl(), battle: fakeEl() };
  app.el = {
    screens,
    modalSlots: getNode('#ob-modal-slots'),
    modalJob: getNode('#ob-modal-job'),
    modalPeer: fakeEl(),
    modalForge: fakeEl(),
    modalPause: fakeEl(),
    modalResult: fakeEl(),
    modalDialogue: fakeEl(),
    btnSlash: actionBtn(),
    btnTalisman: actionBtn(),
  };
  app.showScreen = (name) => { app._screen = name; };
  return { app, nodes };
}

function slotOptionText(btn) {
  const parts = [btn.textContent];
  for (const child of btn.children || []) parts.push(slotOptionText(child));
  return parts.filter(Boolean).join(' ');
}

test('eight independent slots start empty; new games write only the chosen slot key and reject reuse', () => {
  const ls = fakeLocalStorage();
  const store = makeStore(ls, { now: () => '2027-01-02T03:04:05.000Z' });
  const slots = store.listSlots();
  assert.equal(slots.length, 8);
  assert.deepEqual(slots.map(s => [s.id, s.status]), Array.from({length:8}, (_, i) => [i+1, 'empty']));
  assert.equal(slots[0].writeKey, auxKey);
  assert.equal(slots[1].writeKey, slotKey(2));
  assert.equal(slots[2].writeKey, slotKey(3));
  assert.equal(store.readSlot(99), null);
  assert.equal(store.commitNew(99, createInitialSave()).ok, false);
  assert.equal(store.readSlot(2).status, 'empty');

  const save = createInitialSave('shinobi');
  save.merit = 77;
  const created = store.commitNew(2, save);
  assert.equal(created.ok, true);
  assert.equal(created.session.slotId, 2);
  assert.equal(created.session.writeKey, slotKey(2));
  assert.equal(created.session.revision, 1);
  assert.equal(ls.raw(slotKey(2)) !== null, true);
  assert.equal(ls.raw(LEGACY_SAVE_KEY), null, 'new game in slot 2 never touches legacy key');
  assert.equal(ls.raw(slotKey(3)), null);
  const envelope = JSON.parse(ls.raw(slotKey(2)));
  assert.equal(envelope.format, SLOT_RECORD_FORMAT);
  assert.equal(envelope.formatVersion, SLOT_RECORD_VERSION);
  assert.equal(envelope.slot, 2);
  assert.equal(envelope.revision, 1);
  assert.equal(envelope.updatedAt, '2027-01-02T03:04:05.000Z');
  assert.equal(envelope.save.heroClass, 'shinobi');
  assert.equal(envelope.save.merit, 77);

  const before = ls.raw(slotKey(2));
  const again = store.commitNew(2, createInitialSave('archer'));
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'occupied');
  assert.equal(ls.raw(slotKey(2)), before, 'occupied slot is never overwritten by new-game flow');

  const other = createInitialSave('caster');
  other.merit = 5;
  assert.equal(store.commitNew(3, other).ok, true);
  const desc2 = store.readSlot(2);
  const desc3 = store.readSlot(3);
  assert.equal(desc2.meta.heroClass, 'shinobi');
  assert.equal(desc3.meta.heroClass, 'caster');
  assert.equal(JSON.parse(ls.raw(slotKey(2))).save.merit, 77, 'slots stay isolated');
  assert.equal(JSON.parse(ls.raw(slotKey(3))).save.merit, 5);

  // An empty slot 1 can start fresh on the primary legacy key without touching slot 2/3.
  assert.equal(store.commitNew(1, createInitialSave('archer')).ok, true);
  const ls1 = JSON.parse(ls.raw(auxKey));
  assert.equal(ls1.format, SLOT_RECORD_FORMAT);
  assert.equal(ls1.save.heroClass, 'archer');
  assert.equal(ls.raw(LEGACY_SAVE_KEY), null);
});

test('legacy save is slot 1 read-only; loading/title reads never write, migration writes only a verified aux key', () => {
  const fixture = legacySaveFixture();
  const legacyRaw = JSON.stringify(fixture);
  const ls = fakeLocalStorage({ [LEGACY_SAVE_KEY]: legacyRaw });
  const beforeMap = ls.dump();
  const store = makeStore(ls, { now: () => '2027-01-02T03:04:05.000Z' });

  // Listing/reading for title display touches nothing.
  const slots = store.listSlots();
  assert.deepEqual(ls.dump(), beforeMap, 'title/list rendering is strictly read-only');
  const slot1 = slots[0];
  assert.equal(slot1.status, 'occupied');
  assert.equal(slot1.source, 'legacy');
  assert.equal(slot1.readKey, LEGACY_SAVE_KEY);
  assert.equal(slot1.writeKey, auxKey);
  assert.equal(slot1.updatedAt, null, 'legacy save has no known saved-at time');
  assert.equal(slot1.meta.heroClass, 'archer');
  assert.equal(slot1.meta.merit, 456);
  assert.equal(slot1.meta.battlesSurvived, 5);
  assert.equal(slot1.meta.clearedStages, 2);
  assert.equal(slot1.save.customTop.nested[2], 3);
  assert.equal(slot1.save.roster.find(p => p.id === fixture.roster[0].id).customPeerField, 'keep-peer');
  assert.equal(slots[1].status, 'empty');
  assert.equal(slots[2].status, 'empty');

  const session = store.createSession(slot1);
  assert.equal(session.source, 'legacy');
  assert.equal(session.writeKey, auxKey);
  const next = upgradeSkill(slot1.save, 'bu_blade').save;
  const committed = store.commit(session, next);
  assert.equal(committed.ok, true);
  assert.equal(committed.session.revision, 1);
  assert.equal(ls.raw(LEGACY_SAVE_KEY), legacyRaw, 'legacy raw data is byte-for-byte untouched');
  assert.ok(ls.raw(auxKey), 'migration writes to the separate aux key');
  const stored = JSON.parse(ls.raw(auxKey));
  assert.equal(stored.format, SLOT_RECORD_FORMAT);
  assert.equal(stored.save.skills.bu_blade, 3);
  assert.equal(stored.save.merit, fixture.merit);
  assert.equal(stored.save.customTop.keep, true);
  assert.deepEqual(stored.save.customTop.nested, [1, 2, 3]);
  const storedPeer = stored.save.roster.find(p => p.id === fixture.roster[0].id);
  assert.equal(storedPeer.customPeerField, 'keep-peer');
  assert.equal(stored.save.fallenLog[0].name, '古参の佐藤');
  assert.deepEqual(stored.save.materials, { forgeScrap: 13 });
  assert.deepEqual(stored.save.equipment.head, { itemId: 'head_linen_band', quality: 1 });
  assert.deepEqual(stored.save.gearBag, [{ itemId: 'head_linen_band', quality: 2 }]);
  assert.equal(stored.save.heroClass, 'archer');

  // After successful migration, slot 1 prefers the aux key and keeps updating it only.
  const reread = store.readSlot(1);
  assert.equal(reread.source, 'aux');
  assert.equal(reread.readKey, auxKey);
  assert.equal(reread.writeKey, auxKey);
  assert.equal(reread.updatedAt, '2027-01-02T03:04:05.000Z');
  const session2 = store.createSession(reread);
  const next2 = upgradeSkill(reread.save, 'bu_blade').save;
  const committed2 = store.commit(session2, next2);
  assert.equal(committed2.ok, true);
  assert.equal(committed2.session.revision, 2);
  assert.equal(ls.raw(LEGACY_SAVE_KEY), legacyRaw);
});

test('legacy migration abort, quota, tamper and write exceptions are fail-safe and retryable', () => {
  const legacyRaw = JSON.stringify(legacySaveFixture());
  const ls = fakeLocalStorage({ [LEGACY_SAVE_KEY]: legacyRaw }, { failSetKeys: [auxKey] });
  const store = makeStore(ls, { now: () => '2027-01-02T03:04:05.000Z' });
  const slot1 = store.readSlot(1);
  const session = store.createSession(slot1);
  const next = upgradeSkill(slot1.save, 'bu_blade').save;

  const failed = store.commit(session, next);
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'write_failed');
  assert.equal(ls.raw(auxKey), null, 'no partial aux key left behind');
  assert.equal(ls.raw(LEGACY_SAVE_KEY), legacyRaw, 'legacy raw still untouched');
  assert.equal(store.readSlot(1).source, 'legacy');

  // Same session retries after storage recovers.
  ls.state.failSetKeys.delete(PREFIX + auxKey);
  const retried = store.commit(session, next);
  assert.equal(retried.ok, true);
  assert.equal(ls.raw(LEGACY_SAVE_KEY), legacyRaw);
  assert.ok(ls.raw(auxKey));

  // Read-back mismatch rolls the target back to its previous value.
  const ls2 = fakeLocalStorage();
  const store2 = makeStore(ls2, { now: () => '2027-01-02T03:04:05.000Z' });
  const created = store2.commitNew(2, createInitialSave('soldier'));
  assert.equal(created.ok, true);
  const previous = ls2.raw(slotKey(2));
  ls2.state.tamperKeys.add(PREFIX + slotKey(2));
  const next2 = upgradeSkill(created.session.save, 'bu_blade').save;
  const tampered = store2.commit(created.session, next2);
  assert.equal(tampered.ok, false);
  assert.equal(tampered.reason, 'write_failed');
  assert.equal(ls2.raw(slotKey(2)), previous, 'failed verification restores the previous valid save');

  // Global quota failure: commitNew leaves both keys absent and returns false.
  const ls3 = fakeLocalStorage({}, { quota: true });
  const store3 = makeStore(ls3);
  const quota = store3.commitNew(2, createInitialSave('archer'));
  assert.equal(quota.ok, false);
  assert.equal(quota.reason, 'write_failed');
  assert.equal(ls3.dump().hasOwnProperty(PREFIX + slotKey(2)), false);
  assert.equal(store3.readSlot(2).status, 'empty');

  // Removing an invalid/new key during rollback must not touch the legacy raw.
  const ls4 = fakeLocalStorage({ [LEGACY_SAVE_KEY]: legacyRaw }, { tamperKeys: [auxKey] });
  const store4 = makeStore(ls4);
  const s4 = store4.readSlot(1);
  const attempt = store4.commit(store4.createSession(s4), next);
  assert.equal(attempt.ok, false);
  assert.equal(ls4.raw(auxKey), null);
  assert.equal(ls4.raw(LEGACY_SAVE_KEY), legacyRaw);
});

test('broken, invalid-JSON, unknown-schema and inaccessible slots are never shown as empty or overwritten', () => {
  const validSlot3 = JSON.stringify({
    format: SLOT_RECORD_FORMAT,
    formatVersion: SLOT_RECORD_VERSION,
    slot: 3,
    revision: 1,
    updatedAt: '2027-01-02T02:00:00.000Z',
    save: { ...createInitialSave('shinobi'), merit: 91 },
  });

  const cases = [
    ['invalid_json', '{not json'],
    ['unknown_schema', JSON.stringify({ version: 99, merit: 10 })],
    ['unknown_schema', JSON.stringify({ format: 'other-game', formatVersion: 1, save: { merit: 1 } })],
    ['unknown_schema', JSON.stringify({ format: SLOT_RECORD_FORMAT, formatVersion: 99, save: { merit: 1 } })],
    ['corrupt', JSON.stringify({ merit: 10, roster: 'broken' })],
    ['corrupt', JSON.stringify([1, 2, 3])],
    ['corrupt', JSON.stringify({ format: SLOT_RECORD_FORMAT, formatVersion: 1, slot: 1, revision: 1, updatedAt: '2027-01-01T00:00:00Z', save: null })],
    ['corrupt', JSON.stringify({ format: SLOT_RECORD_FORMAT, formatVersion: 1, slot: 9, revision: 1, updatedAt: '2027-01-01T00:00:00Z', save: createInitialSave() })],
  ];
  for (const [reason, raw] of cases) {
    const ls = fakeLocalStorage({ [LEGACY_SAVE_KEY]: raw, [slotKey(3)]: validSlot3 });
    const store = makeStore(ls);
    const s1 = store.readSlot(1);
    assert.equal(s1.status, 'broken', `${raw.slice(0, 30)} must not be empty`);
    assert.equal(s1.reason, reason);
    assert.equal(s1.writeKey, null);
    const before1 = ls.raw(LEGACY_SAVE_KEY);
    const attempt = store.commitNew(1, createInitialSave('archer'));
    assert.equal(attempt.ok, false);
    assert.equal(attempt.reason, 'broken');
    assert.equal(ls.raw(LEGACY_SAVE_KEY), before1, 'broken slot is not overwritten by new-game flow');
    assert.equal(store.listSlots().some(slot => slot.id === 1 && slot.status === 'empty'), false);
    const other = store.readSlot(3);
    assert.equal(other.status, 'occupied');
    assert.equal(other.meta.heroClass, 'shinobi');
    assert.equal(store.commitNew(2, createInitialSave('caster')).ok, true, 'other valid slots stay playable');
  }

  // Per-key access failure: slot 1 is broken, slot 3 can still load and save.
  const ls = fakeLocalStorage({ [LEGACY_SAVE_KEY]: JSON.stringify(createInitialSave()), [slotKey(3)]: validSlot3 },
    { failGetKeys: [LEGACY_SAVE_KEY] });
  const store = makeStore(ls);
  const s1 = store.readSlot(1);
  assert.equal(s1.status, 'broken');
  assert.equal(s1.reason, 'access');
  assert.equal(s1.writeKey, null);
  assert.equal(store.commitNew(1, createInitialSave()).ok, false);
  assert.equal(ls.raw(LEGACY_SAVE_KEY) !== null, true);
  const s3 = store.readSlot(3);
  assert.equal(s3.status, 'occupied');
  const session3 = store.createSession(s3);
  const next3 = upgradeSkill(s3.save, 'bu_blade').save;
  assert.equal(store.commit(session3, next3).ok, true);
  assert.equal(JSON.parse(ls.raw(slotKey(3))).save.skills.bu_blade, 1);

  // Both legacy and aux present: aux wins when valid; broken aux blocks slot 1 instead of falling back.
  const legacyRaw = JSON.stringify(createInitialSave('soldier'));
  const lsAux = fakeLocalStorage({
    [LEGACY_SAVE_KEY]: legacyRaw,
    [auxKey]: JSON.stringify({
      format: SLOT_RECORD_FORMAT, formatVersion: SLOT_RECORD_VERSION, slot: 1,
      revision: 2, updatedAt: '2027-01-02T05:00:00.000Z',
      save: { ...createInitialSave('caster'), merit: 300 },
    }),
  });
  const auxStore = makeStore(lsAux);
  const preferred = auxStore.readSlot(1);
  assert.equal(preferred.source, 'aux');
  assert.equal(preferred.meta.heroClass, 'caster');
  assert.equal(preferred.meta.merit, 300);
  assert.equal(lsAux.raw(LEGACY_SAVE_KEY), legacyRaw);
  lsAux.setRaw(auxKey, '{broken');
  const brokenAux = auxStore.readSlot(1);
  assert.equal(brokenAux.status, 'broken');
  assert.equal(brokenAux.reason, 'invalid_json');
  assert.equal(auxStore.commitNew(1, createInitialSave('archer')).ok, false);
  assert.equal(lsAux.raw(LEGACY_SAVE_KEY), legacyRaw);

  // A throwing localStorage accessor (privacy mode) is treated as unreadable, not empty.
  const throwing = makeStore(createLocalStorageRawStore({
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  }));
  const allBroken = throwing.listSlots();
  assert.equal(allBroken.every(slot => slot.status === 'broken' && slot.reason === 'access'), true);
  assert.equal(throwing.commitNew(1, createInitialSave()).ok, false);
});

test('stale sessions from another tab are rejected without overwriting the newer save', () => {
  const ls = fakeLocalStorage();
  const storeA = makeStore(ls, { now: () => '2027-01-02T01:00:00.000Z' });
  const storeB = makeStore(ls, { now: () => '2027-01-02T02:00:00.000Z' });
  const created = storeA.commitNew(2, createInitialSave('soldier'));
  assert.equal(created.ok, true);
  const sessionA = created.session;
  const sessionB = storeB.createSession(storeB.readSlot(2));

  // Tab B saves first: revision 1 -> 2.
  const bNext = upgradeSkill(sessionB.save, 'bu_blade').save;
  const bCommit = storeB.commit(sessionB, bNext);
  assert.equal(bCommit.ok, true);
  assert.equal(bCommit.session.revision, 2);
  const newerRaw = ls.raw(slotKey(2));

  // Tab A still holds revision 1 (stale): rejected, no write, no mutation.
  const aNext = upgradeSkill(sessionA.save, 'hou_ward').save;
  const stale = storeA.commit(sessionA, aNext);
  assert.equal(stale.ok, false);
  assert.equal(stale.reason, 'stale');
  assert.equal(ls.raw(slotKey(2)), newerRaw, 'stale tab cannot overwrite the newer save');
  assert.equal(JSON.parse(newerRaw).revision, 2);
  assert.equal(JSON.parse(newerRaw).save.skills.bu_blade, 1);
  assert.equal(JSON.parse(newerRaw).save.skills.hou_ward, 0);

  // Reloading the slot refreshes the generation and then saves normally.
  const reloaded = storeA.createSession(storeA.readSlot(2));
  const reloadedNext = upgradeSkill(reloaded.save, 'hou_ward').save;
  const retry = storeA.commit(reloaded, reloadedNext);
  assert.equal(retry.ok, true);
  assert.equal(retry.session.revision, 3);
  assert.equal(JSON.parse(ls.raw(slotKey(2))).save.skills.bu_blade, 1);
  assert.equal(JSON.parse(ls.raw(slotKey(2))).save.skills.hou_ward, 1);

  // A legacy reader is also stale after another tab creates the aux key.
  const legacyRaw = JSON.stringify(legacySaveFixture());
  const lsL = fakeLocalStorage({ [LEGACY_SAVE_KEY]: legacyRaw });
  const store1 = makeStore(lsL, { now: () => '2027-01-02T01:00:00.000Z' });
  const store2 = makeStore(lsL, { now: () => '2027-01-02T02:00:00.000Z' });
  const legacySession1 = store1.createSession(store1.readSlot(1));
  const legacySession2 = store2.createSession(store2.readSlot(1));
  const win = store2.commit(legacySession2, upgradeSkill(legacySession2.save, 'bu_blade').save);
  assert.equal(win.ok, true);
  const auxRaw = lsL.raw(auxKey);
  const lose = store1.commit(legacySession1, upgradeSkill(legacySession1.save, 'hou_ward').save);
  assert.equal(lose.ok, false);
  assert.equal(lose.reason, 'stale');
  assert.equal(lsL.raw(auxKey), auxRaw);
  assert.equal(lsL.raw(LEGACY_SAVE_KEY), legacyRaw);
});

test('legacy fields are preserved verbatim through normalize/preserve helpers', () => {
  const fixture = legacySaveFixture();
  const normalized = normalizeSave(keep(fixture));
  const merged = preserveLegacyFields(normalized, fixture);
  assert.deepEqual(merged.customTop, fixture.customTop);
  assert.equal(merged.roster.find(p => p.id === fixture.roster[0].id).customPeerField, 'keep-peer');
  assert.equal(merged.merit, 456);
  assert.equal(merged.skills.bu_blade, 2);
  assert.deepEqual(merged.equipment.head, { itemId: 'head_linen_band', quality: 1 });
  assert.deepEqual(merged.materials, { forgeScrap: 13 });
  assert.equal(validateSaveShape(fixture).ok, true);
  assert.equal(validateSaveShape({ ...fixture, version: undefined }).ok, true);
  assert.equal(validateSaveShape({ foo: 1 }).reason, 'unknown_schema');
  const invalidJsonCheck = (() => { try { JSON.parse('{oops'); return false; } catch { return true; } })();
  assert.equal(invalidJsonCheck, true);
});

test('last played slot metadata is separate, validated and best-effort', () => {
  const ls = fakeLocalStorage();
  const store = makeStore(ls);
  assert.equal(store.getLastSlotId(), null);
  assert.equal(store.setLastSlotId(2), true);
  assert.equal(store.getLastSlotId(), 2);
  assert.equal(store.setLastSlotId(0), false);
  assert.equal(store.setLastSlotId(9), false);
  assert.equal(store.setLastSlotId('x'), false);
  assert.equal(store.getLastSlotId(), 2);
  assert.equal(JSON.parse(ls.raw(LAST_SLOT_KEY)).slot, 2);

  ls.setRaw(LAST_SLOT_KEY, '{broken');
  assert.equal(store.getLastSlotId(), null);
  ls.setRaw(LAST_SLOT_KEY, JSON.stringify({ slot: 9 }));
  assert.equal(store.getLastSlotId(), null);

  // Failure to store last-slot metadata does not break the underlying save.
  const lsFail = fakeLocalStorage({}, { failSetKeys: [LAST_SLOT_KEY] });
  const storeFail = makeStore(lsFail);
  const created = storeFail.commitNew(2, createInitialSave('archer'));
  assert.equal(created.ok, true);
  assert.equal(lsFail.raw(LAST_SLOT_KEY), null);
  assert.equal(storeFail.readSlot(2).status, 'occupied');
  assert.equal(storeFail.setLastSlotId(2), false);
});

test('new-game UI flow: slot -> job picker -> saved camp; back/cancel/failure write nothing; double tap writes once', () => {
  const previousDocument = globalThis.document;
  try {
    globalThis.document = { createElement: (tag) => fakeEl(tag) };
    const ls = fakeLocalStorage();
    const { app, nodes } = makeSlotApp(ls);
    const before = ls.dump();

    assert.equal(app.openSlotDialog('new'), true);
    assert.equal(app.el.modalSlots.classList.contains('oboro-hidden'), false);
    const options = nodes.get('#ob-slot-list').children;
    assert.equal(options.length, 8);
    assert.equal(options.every(btn => btn.disabled === false), true, 'all empty slots selectable for new game');
    assert.deepEqual(ls.dump(), before, 'opening the dialog writes nothing');

    // Back/cancel leaves no trace and does not create a save/roster.
    assert.equal(app.selectSlotCard(1), true);
    assert.equal(app.pendingNewSlotId, 1);
    assert.equal(app.needsJobPick, true);
    assert.equal(app.save, null, 'no save object initialized before job confirm');
    assert.deepEqual(ls.dump(), before, 'choosing a slot writes nothing');
    assert.equal(nodes.get('#ob-job-grid').children.length, 4);
    app.onJobBack();
    assert.equal(app.pendingNewSlotId, null);
    assert.equal(app.needsJobPick, false);
    assert.equal(app.slotDialogMode, 'new');
    assert.deepEqual(ls.dump(), before, 'back from job picker writes nothing');

    // Select slot 2, fail the save, then retry with the same choice.
    const list = nodes.get('#ob-slot-list');
    app.selectSlotCard(2);
    const archerBtn = nodes.get('#ob-job-grid').children.find(btn => btn.dataset.heroClass === 'archer');
    archerBtn.click();
    assert.equal(app.jobChoice, 'archer');
    ls.state.failSetKeys.add(PREFIX + slotKey(2));
    assert.equal(app.confirmJobChoice(), false);
    assert.match(nodes.get('#ob-job-msg').textContent, /保存に失敗/);
    assert.equal(app.save, null);
    assert.equal(app.slotSession, null);
    assert.equal(app.needsJobPick, true);
    assert.equal(app.jobChoice, 'archer', 'failed save keeps the choice for retry');
    assert.equal(ls.raw(slotKey(2)), null, 'failed write leaves the slot empty');
    assert.equal(ls.raw(LEGACY_SAVE_KEY), null);

    ls.state.failSetKeys.delete(PREFIX + slotKey(2));
    assert.equal(app.confirmJobChoice(), true);
    assert.equal(app.save.heroClass, 'archer');
    assert.equal(app.activeSlotId, 2);
    assert.equal(app.slotSession.slotId, 2);
    assert.equal(app.needsJobPick, false);
    assert.equal(app._screen, 'camp');
    assert.equal(app.lastSlotId, 2);
    assert.equal(app.el.modalJob.classList.contains('oboro-hidden'), true);
    const savedEnvelope = JSON.parse(ls.raw(slotKey(2)));
    assert.equal(savedEnvelope.save.heroClass, 'archer');
    assert.equal(ls.raw(LEGACY_SAVE_KEY), null);
    assert.equal(JSON.parse(ls.raw(LAST_SLOT_KEY)).slot, 2);

    // Double confirm after success writes nothing.
    const after = ls.dump();
    assert.equal(app.confirmJobChoice(), false);
    assert.deepEqual(ls.dump(), after);
    // Double-tapping the slot card no longer has an open dialog.
    assert.equal(app.selectSlotCard(2), false);
    assert.deepEqual(ls.dump(), after);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('slot UI load/new states: legacy and new slots show job, progress, saved time; broken slots are not empty', () => {
  const previousDocument = globalThis.document;
  try {
    globalThis.document = { createElement: (tag) => fakeEl(tag) };
    const legacyRaw = JSON.stringify(legacySaveFixture());
    const newSlotRaw = JSON.stringify({
      format: SLOT_RECORD_FORMAT,
      formatVersion: SLOT_RECORD_VERSION,
      slot: 2,
      revision: 3,
      updatedAt: '2027-01-02T03:04:05.000Z',
      save: { ...createInitialSave('shinobi'), battlesSurvived: 9, merit: 321, clearedStages: [1, 2, 3] },
    });
    const ls = fakeLocalStorage({
      [LEGACY_SAVE_KEY]: legacyRaw,
      [slotKey(2)]: newSlotRaw,
      [slotKey(3)]: '{broken json',
    });
    const { app, nodes } = makeSlotApp(ls);
    app.slotStore.setLastSlotId(2);
    app.lastSlotId = 2;
    const before = ls.dump();

    assert.equal(app.openSlotDialog('new'), true);
    let options = nodes.get('#ob-slot-list').children;
    assert.equal(options.length, 8);
    assert.equal(options[0].disabled, true, 'occupied legacy slot not selectable for new');
    assert.equal(options[1].disabled, true, 'occupied new slot not selectable for new');
    assert.equal(options[2].disabled, true, 'broken slot not selectable for new');
    assert.equal(app.selectSlotCard(3), false);
    assert.match(app.slotNotice, /読み込めません/);
    assert.equal(app.selectSlotCard(2), false);
    assert.equal(app.selectSlotCard(1), false);
    assert.deepEqual(ls.dump(), before, 'disabled/broken selections write nothing');

    assert.equal(app.closeSlotDialog(), true);
    assert.equal(app.openSlotDialog('load'), true);
    options = nodes.get('#ob-slot-list').children;
    assert.equal(options[0].disabled, false);
    assert.equal(options[1].disabled, false);
    assert.equal(options[2].disabled, true);
    const texts = options.map(slotOptionText);
    assert.match(texts[0], /弓兵/);
    assert.match(texts[0], /生存 5戦/);
    assert.match(texts[0], /戦功 456/);
    assert.match(texts[0], /制覇 2\/5/);
    assert.doesNotMatch(texts[0], /最終保存/, 'legacy unknown saved time is omitted');
    assert.match(texts[1], /忍者/);
    assert.match(texts[1], /生存 9戦/);
    assert.match(texts[1], /戦功 321/);
    assert.match(texts[1], /最終保存/);
    assert.match(texts[1], /2027\/01\/02/);
    assert.match(texts[2], /読み込めません/);
    assert.doesNotMatch(texts[2], /空き/, 'broken slot must never look empty');
    assert.match(slotOptionText(options[1]), /前回/);

    // Broken selection does nothing; legacy selection loads into camp without rewriting the save.
    assert.equal(app.selectSlotCard(3), false);
    assert.equal(app.slotSession, null);
    assert.equal(app.selectSlotCard(1), true);
    assert.equal(app.activeSlotId, 1);
    assert.equal(app.save.merit, 456);
    assert.equal(app.slotSession.source, 'legacy');
    assert.equal(app._screen, 'camp');
    assert.equal(JSON.parse(ls.raw(LAST_SLOT_KEY)).slot, 1);
    assert.equal(ls.raw(LEGACY_SAVE_KEY), legacyRaw, 'loading legacy slot writes no save data');
    assert.equal(ls.raw(auxKey), null, 'legacy slot is not migrated just by loading');

    // Camp -> title releases the session and never writes saves.
    const mapBeforeTitle = ls.dump();
    assert.equal(app.returnToTitle(), true);
    assert.equal(app.activeSlotId, null);
    assert.equal(app.slotSession, null);
    assert.equal(app.save, null);
    assert.equal(app._screen, 'title');
    assert.deepEqual(ls.dump(), mapBeforeTitle);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('slot switching is locked during battle or a pending result; returnToTitle is blocked', () => {
  const ls = fakeLocalStorage();
  const store = makeStore(ls);
  const created = store.commitNew(2, createInitialSave('soldier'));
  const { app } = makeSlotApp(ls);
  app.slotStore = store;
  app.slotSession = created.session;
  app.activeSlotId = 2;
  app.save = created.session.save;

  // Active battle world blocks title/slot UI.
  app.world = { state: 'playing', save: app.save };
  assert.equal(app.returnToTitle(), false);
  assert.equal(app.openSlotDialog('load'), false);
  assert.equal(app.activeSlotId, 2);
  assert.equal(app.save, app.world.save);

  // Pending unsaved battle result also blocks leaving or switching.
  app.world = null;
  app.pendingBattleResult = { nextSave: app.save };
  assert.equal(app.returnToTitle(), false);
  assert.equal(app.openSlotDialog('new'), false);
  assert.equal(app.slotSession, created.session);

  app.pendingBattleResult = null;
  assert.equal(app.returnToTitle(), true);
  assert.equal(app.activeSlotId, null);
  assert.equal(app.slotSession, null);
});

test('battle results save once to the battle slot; unsaved results never spill into another slot; duplicate apply is ignored', () => {
  const previousDocument = globalThis.document;
  globalThis.document = {
    hidden: false,
    activeElement: null,
    createElement: (tag) => fakeEl(tag),
    addEventListener() {},
    removeEventListener() {},
  };
  const previousWindow = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  try {
    const ls = fakeLocalStorage();
    const storeA = makeStore(ls, { now: () => '2027-01-02T03:04:05.000Z' });
    const base = createInitialSave('archer');
    const created = storeA.commitNew(2, base);
    const { app } = makeSlotApp(ls);
    app.slotStore = storeA;
    app.slotSession = created.session;
    app.activeSlotId = 2;
    app.battleSlotId = 2;
    const initialSave = created.session.save;
    app.save = initialSave;
    app.keys = new Set();

    const deadId = base.roster[0].id;
    const reward = computeStageReward({
      save: base,
      stage: STAGES[0],
      won: true,
      battleMerit: 30,
      kills: 2,
      yokaiKills: 0,
      rescued: 0,
      maxCombo: 2,
      peerOutcomes: Object.fromEntries(base.roster.map(p => [p.id, { alive: p.id !== deadId }])),
      pickedLoot: { forgeScrap: 2 },
    });

    // Failed write: pending result kept, save untouched, results not written anywhere else.
    ls.state.failSetKeys.add(PREFIX + slotKey(2));
    const beforeFail = ls.raw(slotKey(2));
    app.onBattleFinish(reward);
    assert.equal(app.pendingBattleResult, reward);
    assert.equal(app.save, initialSave);
    assert.equal(app.appliedBattleResult, null);
    assert.equal(ls.raw(slotKey(2)), beforeFail);
    assert.equal(ls.raw(slotKey(3)), null);
    // Even if the active pointer were changed to another slot, a pending result cannot write there.
    app.activeSlotId = 3;
    app.retryBattleSave();
    assert.equal(ls.raw(slotKey(3)), null, 'unsaved result never goes to another slot');
    assert.equal(ls.raw(slotKey(2)), beforeFail);

    // Restore the battle slot, allow writes, retry exactly once.
    app.activeSlotId = 2;
    ls.state.failSetKeys.delete(PREFIX + slotKey(2));
    app.retryBattleSave();
    app.retryBattleSave();
    assert.equal(app.pendingBattleResult, null);
    assert.equal(app.appliedBattleResult, reward);
    assert.equal(app.save, reward.nextSave);
    const saved = JSON.parse(ls.raw(slotKey(2)));
    assert.equal(saved.revision, 2);
    assert.equal(saved.save.merit, reward.nextSave.merit);
    assert.equal(saved.save.roster.length, 11);
    assert.equal(saved.save.recruitOffers.length, 1);
    assert.equal(saved.save.materials.forgeScrap, 2);
    assert.equal(ls.raw(slotKey(3)), null);

    // Re-applying the same result object does not reward twice.
    const after = ls.raw(slotKey(2));
    app.onBattleFinish(reward);
    assert.equal(ls.raw(slotKey(2)), after);
    assert.equal(app.save.roster.length, 11);
    assert.equal(app.save.merit, reward.nextSave.merit);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('camp save entries (forge/equip/skill) go through the active slot and stale state fails without mutation', () => {
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  globalThis.document = {
    hidden: false,
    activeElement: null,
    createElement: (tag) => fakeEl(tag),
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  try {
    const ls = fakeLocalStorage();
    const store = makeStore(ls, { now: () => '2027-01-02T06:00:00.000Z' });
    const base = createInitialSave('soldier');
    base.materials = { forgeScrap: 3 };
    const created = store.commitNew(2, base);
    const { app } = makeSlotApp(ls);
    app.slotStore = store;
    app.slotSession = created.session;
    app.activeSlotId = 2;
    app.save = created.session.save;
    app.renderCamp = () => {};
    app.el = { ...app.el, modalForge: fakeEl() };

    // Forge through UI writes slot 2 (not legacy, not slot 3).
    app.forgeRun = { itemId: 'head_linen_band', startedAt: 0, resolved: false, rafId: 0 };
    app.finishForgeRun(3, false);
    assert.equal(app.save.materials.forgeScrap, 1);
    assert.equal(app.save.gearBag.length, 1);
    assert.equal(app.save.gearBag[0].quality, 3);
    assert.equal(JSON.parse(ls.raw(slotKey(2))).revision, 2);
    assert.equal(ls.raw(LEGACY_SAVE_KEY), null);
    assert.equal(ls.raw(slotKey(3)), null);

    // Equip through commit transaction writes slot 2 revision 3.
    assert.equal(app.assignForgedGear(0, { type: 'hero' }), true);
    assert.equal(app.save.equipment.head.itemId, 'head_linen_band');
    assert.equal(JSON.parse(ls.raw(slotKey(2))).revision, 3);

    // Another tab updates slot 2: this tab's next save is rejected as stale.
    const other = makeStore(ls, { now: () => '2027-01-02T07:00:00.000Z' });
    const otherSession = other.createSession(other.readSlot(2));
    const otherNext = { ...otherSession.save, points: otherSession.save.points + 5 };
    assert.equal(other.commit(otherSession, otherNext).ok, true);
    const afterOther = ls.raw(slotKey(2));
    const beforeSave = keep(app.save);
    const attempt = app.tryCommitCamp({ ...app.save, points: app.save.points + 1 }, 'ok');
    assert.equal(attempt, false);
    assert.match(app.forgeNotice, /別のタブで更新/);
    assert.equal(ls.raw(slotKey(2)), afterOther, 'stale camp save cannot overwrite another tab');
    assert.deepEqual(app.save, beforeSave);

    // Reloading from the slot recovers and allows saving again.
    const fresh = other.readSlot(2);
    app.slotSession = other.createSession(fresh);
    app.save = fresh.save;
    app.slotStore = other;
    app.activeSlotId = 2;
    assert.equal(app.tryCommitCamp({
      ...fresh.save,
      gearBag: [{ itemId: 'head_linen_band', quality: 2 }],
    }, 'ok'), true);
    assert.ok(JSON.parse(ls.raw(slotKey(2))).revision >= 5);

    // Direct skill result through commit helper also fails safely under quota.
    ls.state.quota = true;
    const beforeQuota = ls.raw(slotKey(2));
    const skillNext = upgradeSkill(app.save, 'bu_blade').save;
    // saveToActiveSlot is the shared writer used by skill/forge/recruit/equip/result entries.
    const shared = app.saveToActiveSlot(skillNext);
    assert.equal(shared, false);
    assert.equal(app.lastSaveReason, 'write_failed');
    assert.equal(ls.raw(slotKey(2)), beforeQuota);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('UI wiring, markup and version/cache synchronization for the slot flow', async () => {
  const [ui, css, sw, index, saveSlots] = await Promise.all([
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../css/oboro-risshi.css', import.meta.url), 'utf8'),
    readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/index.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/save-slots.js', import.meta.url), 'utf8'),
  ]);
  assert.match(ui, /id="ob-btn-new">新しく始める/);
  assert.match(ui, /id="ob-btn-load">セーブを選ぶ/);
  assert.match(ui, /id="ob-btn-camp-title"/);
  assert.match(ui, /id="ob-modal-slots" role="dialog"/);
  assert.match(ui, /id="ob-slot-list"/);
  assert.match(ui, /id="ob-slot-back" type="button">戻る/);
  assert.match(ui, /this\.openSlotDialog\('new'|this\.openSlotDialog\("new"/);
  assert.match(ui, /this\.returnToTitle\(\)/);
  assert.match(ui, /save-slots\.js\?v=78/);
  assert.match(ui, /if \(this\.needsJobPick && this\.el\?\.modalJob/);
  assert.match(ui, /this\.slotStore\.commitNew\(targetSlotId, nextSave\)/);
  assert.match(ui, /this\.saveToActiveSlot\(save\)/);
  assert.match(ui, /saveFailureNotice/);
  assert.match(saveSlots, /navigator\.locks|stale/);
  assert.match(sw, /version: 'v78'/);
  assert.match(sw, /gameVersion: '0\.13\.12'/);
  assert.match(sw, /'js\/save-slots\.js'/);
  assert.match(index, /ui\.js\?v=78/);
  assert.match(index, /oboro-risshi\.css\?v=78/);
  assert.match(css, /\.ob-slot-option\s*\{[\s\S]*?min-height: 64px;/);
  assert.match(css, /\.oboro-root:has\(#ob-modal-slots:not\(\.oboro-hidden\)\)\s*\{\s*touch-action: pan-y;/);
  assert.match(css, /@media \(orientation: landscape\) and \(max-height: 540px\)\s*\{[\s\S]*?\.ob-slot-list\s*\{[\s\S]*?grid-template-columns: repeat\(3/);
  assert.match(ui, /id="ob-slot-delete-cancel"/);
  assert.doesNotMatch(ui, /セーブをリセット|上書きする|上書き保存/);
});

test('live mutation wrapper gates a second tap and fails closed without a lock', async () => {
  const orig = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let invoke;
  Object.defineProperty(globalThis, 'navigator', { configurable:true,value:{locks:{
    request(name, opts, cb) {
      assert.match(name,/oboro-save-slots/);
      assert.equal(opts.mode,'exclusive');
      return new Promise(resolve => { invoke = lock => resolve(cb(lock)); });
    },
  }}});
  try {
    const app=Object.create(OboroApp.prototype);
    app.useSlotWriteLock=true;
    app.slotStore={commit(){ assert.fail('unsafe write'); }};
    app.slotSession={};
    const pending=app.runSlotMutation(()=>app.saveToActiveSlot({}));
    assert.equal(app.isSlotSwitchLocked(),true);
    assert.equal(app.runSlotMutation(()=>assert.fail('duplicate tap')),false);
    invoke(null);
    assert.equal(await pending,false);
    assert.equal(app.lastSaveReason,'lock_unavailable');
    assert.equal(app.isSlotSwitchLocked(),false);
  } finally {
    Object.defineProperty(globalThis,'navigator',orig);
  }
});

test('legacy tombstone retains original bytes, blocks stale and never resets revision on recreation', () => {
  const original = JSON.stringify(createInitialSave('caster'));
  const ls = fakeLocalStorage({[LEGACY_SAVE_KEY]: original});
  const a = makeStore(ls);
  const b = makeStore(ls);
  const observed = a.readSlot(1);
  const oldSession = b.createSession(b.readSlot(1));
  assert.equal(a.commitDelete(observed).ok,true);
  assert.equal(a.readSlot(1).status,'empty');
  assert.equal(a.readSlot(1).revision,1);
  assert.equal(ls.raw(LEGACY_SAVE_KEY),original);
  const replacement = a.commitNew(1,createInitialSave('shinobi'));
  assert.equal(replacement.session.revision,2);
  assert.equal(a.readSlot(1).save.heroClass,'shinobi');
  assert.equal(b.commit(oldSession,createInitialSave('caster')).ok,false);
  assert.equal(a.commitDelete(observed).reason,'stale');
  assert.equal(a.readSlot(1).status,'occupied');
});

test('slot 8 tombstone is scope-pinned across writes and fails closed on quota and corruption', () => {
  const ls = fakeLocalStorage();
  const a = makeStore(ls);
  a.commitNew(8,createInitialSave('soldier'));
  a.commitNew(2,createInitialSave('archer'));
  const keep = ls.raw(slotKey(2));
  const observed = a.readSlot(8);
  ls.state.failSetKeys.add(PREFIX + slotKey(8));
  assert.equal(a.commitDelete(observed).ok,false);
  assert.equal(ls.raw(slotKey(8)),observed.raw);
  ls.state.failSetKeys.clear();
  const newer = a.commit(a.createSession(observed),{...observed.save,merit:231});
  assert.equal(newer.ok,true);
  assert.equal(a.commitDelete(observed).reason,'stale');
  assert.equal(a.commitDelete(a.readSlot(8)).descriptor.revision,3);
  assert.equal(a.commitNew(8,createInitialSave('caster')).session.revision,4);
  assert.equal(ls.raw(slotKey(2)),keep);
  ls.setRaw(slotKey(8),'{broken');
  assert.equal(a.commitDelete(a.readSlot(8)).ok,false);
  assert.equal(ls.raw(slotKey(8)),'{broken');
});
