// Fixed ten-chassis roster for Iron Harbor. Pure data and pure helpers only:
// no DOM, clock, RNG, save schema, weapon behaviour, movement physics or art.
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    return Object.freeze(value);
  }
  return value;
}

export const DISCOVERY_PHASES = deepFreeze({
  story: { label: '序盤・物語', rank: 0, fixedOrder: true },
  exploration: { label: '中盤以降・探索', rank: 1, fixedOrder: false },
  finale: { label: '終盤・最終決戦準備', rank: 2, fixedOrder: false }
});

export const ADAPTERS = deepFreeze({
  water: {
    label: '潜水アタッチメント', domain: 'water',
    specialist: 'amphibious', standardRating: 0.6, specialistRating: 1
  },
  underground: {
    label: '掘削アタッチメント', domain: 'underground',
    specialist: 'drill', standardRating: 0.6, specialistRating: 1
  }
});
export const ADAPTER_IDS = deepFreeze(Object.keys(ADAPTERS));

// Chassis themselves are fixed discoveries. Only parts roll random modifiers
// or random discovery. Parts upgrades stay available to the starter all game.
export const ACQUISITION_RULES = deepFreeze({
  chassis: { discovery: 'fixed', proceduralDrops: false, dropTable: null },
  parts: { discovery: 'random', modifiers: 'random' },
  upgrades: { applyToAllChassis: true, starterId: 'buggy', starterViableThroughFinale: true },
  finale: { mandatory: false }
});

const standardAdapters = () => ({
  water: { fits: true, rating: ADAPTERS.water.standardRating },
  underground: { fits: true, rating: ADAPTERS.underground.standardRating }
});

export const CHASSIS_ROSTER = deepFreeze({
  buggy: {
    id: 'buggy', rosterNumber: 1, label: 'バギー', archetype: 'buggy', drive: 'wheels',
    discovery: { phase: 'story', order: 1, anyOrder: false, optional: false, mandatory: true },
    fuelDraw: 1,
    adapters: standardAdapters()
  },
  'wheeled-turret-heavy': {
    id: 'wheeled-turret-heavy', rosterNumber: 2, label: '砲台付き重車両',
    archetype: 'wheeled-turreted-heavy', drive: 'wheels',
    discovery: { phase: 'story', order: 2, anyOrder: false, optional: false, mandatory: true },
    fuelDraw: 1.35,
    adapters: standardAdapters()
  },
  'small-tracked-tank': {
    id: 'small-tracked-tank', rosterNumber: 3, label: '小型軽量戦車',
    archetype: 'small-tracked-tank', drive: 'tracks',
    discovery: { phase: 'story', order: 3, anyOrder: false, optional: false, mandatory: true },
    fuelDraw: 1.2,
    adapters: standardAdapters()
  },
  'armored-transport': {
    id: 'armored-transport', rosterNumber: 4, label: '輸送装甲車',
    archetype: 'armored-transport', drive: 'wheels',
    discovery: { phase: 'exploration', order: null, anyOrder: true, optional: true, mandatory: false },
    fuelDraw: 1.4,
    adapters: standardAdapters()
  },
  'missile-carrier': {
    id: 'missile-carrier', rosterNumber: 5, label: 'ミサイル車両',
    archetype: 'missile-carrier', drive: 'wheels',
    discovery: { phase: 'exploration', order: null, anyOrder: true, optional: true, mandatory: false },
    fuelDraw: 1.55,
    adapters: standardAdapters()
  },
  sniper: {
    id: 'sniper', rosterNumber: 6, label: 'スナイパー戦車',
    archetype: 'fast-light-stealth-sniper', drive: 'wheels',
    discovery: { phase: 'exploration', order: null, anyOrder: true, optional: true, mandatory: false },
    fuelDraw: 0.9,
    adapters: standardAdapters()
  },
  'medium-tank': {
    id: 'medium-tank', rosterNumber: 7, label: '中型戦車',
    archetype: 'standard-medium-tank', drive: 'tracks',
    discovery: { phase: 'exploration', order: null, anyOrder: true, optional: true, mandatory: false },
    fuelDraw: 1.5,
    adapters: standardAdapters()
  },
  amphibious: {
    id: 'amphibious', rosterNumber: 8, label: '水陸両用車',
    archetype: 'amphibious', drive: 'wheels',
    discovery: { phase: 'exploration', order: null, anyOrder: true, optional: true, mandatory: false },
    fuelDraw: 1.4,
    adapters: {
      water: { fits: true, rating: ADAPTERS.water.specialistRating },
      underground: { fits: true, rating: ADAPTERS.underground.standardRating }
    }
  },
  drill: {
    id: 'drill', rosterNumber: 9, label: 'ドリル戦車',
    archetype: 'drill', drive: 'tracks',
    discovery: { phase: 'exploration', order: null, anyOrder: true, optional: true, mandatory: false },
    fuelDraw: 1.6,
    adapters: {
      water: { fits: true, rating: ADAPTERS.water.standardRating },
      underground: { fits: true, rating: ADAPTERS.underground.specialistRating }
    }
  },
  'heavy-finale': {
    id: 'heavy-finale', rosterNumber: 10, label: '大型戦車',
    archetype: 'heavy-finale', drive: 'tracks',
    discovery: { phase: 'finale', order: null, anyOrder: false, optional: true, mandatory: false },
    fuelDraw: 2.6,
    adapters: standardAdapters()
  }
});

const own = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
const IDs = Object.keys(CHASSIS_ROSTER);
const CHASSIS_BY_NUMBER = new Map(IDs.map(id => [CHASSIS_ROSTER[id].rosterNumber, CHASSIS_ROSTER[id]]));

// Ten physical bays exist from the first visit. Only the bay number identifies
// a slot; undiscovered vehicles contribute neither art nor labels to empties.
export const GARAGE_BAY_COUNT = 10;
export const GARAGE_BAYS = deepFreeze(Array.from({ length: GARAGE_BAY_COUNT }, (_, slot) => ({
  id: `garage-bay-${slot + 1}`,
  bayNumber: slot + 1,
  slot
})));

// Render-facing view: always ten entries in bay order. Unknown or duplicate ids
// are ignored, and valid ids occupy only the bay matching their roster number.
export function garageBayRoster(discovered) {
  const acquired = new Set(Array.isArray(discovered)
    ? discovered.filter(id => own(CHASSIS_ROSTER, id))
    : []);
  return Object.freeze(GARAGE_BAYS.map(bay => {
    const chassis = CHASSIS_BY_NUMBER.get(bay.bayNumber);
    if (!chassis || !acquired.has(chassis.id)) {
      return Object.freeze({
        ...bay, occupied: false, chassisId: null, label: null, silhouette: null
      });
    }
    return Object.freeze({
      ...bay, occupied: true, chassisId: chassis.id,
      label: chassis.label, silhouette: chassis.archetype
    });
  }));
}
const PHASE_IDS = Object.keys(DISCOVERY_PHASES);
const STORY_IDS = IDs
  .filter(id => CHASSIS_ROSTER[id].discovery.phase === 'story')
  .sort((a, b) => CHASSIS_ROSTER[a].discovery.order - CHASSIS_ROSTER[b].discovery.order);

function validDiscovered(list) {
  return Array.isArray(list) && list.every((id, i) => own(CHASSIS_ROSTER, id) && list.indexOf(id) === i);
}

function previousStoryId(order) {
  return STORY_IDS.find(id => CHASSIS_ROSTER[id].discovery.order === order - 1);
}

// Pure phase gate for a fixed roster entry. Unknown ids/phases, duplicates and
// out-of-order story picks are refused without touching the caller's array.
export function canDiscoverChassis(discovered, id, phase) {
  if (!own(DISCOVERY_PHASES, phase) || !validDiscovered(discovered) || !own(CHASSIS_ROSTER, id)) return false;
  if (discovered.includes(id)) return false;
  const entry = CHASSIS_ROSTER[id].discovery;
  if (entry.phase === 'story') {
    if (phase !== 'story') return false;
    if (entry.order > 1 && !discovered.includes(previousStoryId(entry.order))) return false;
    return true;
  }
  if (entry.phase === 'exploration') return DISCOVERY_PHASES[phase].rank >= DISCOVERY_PHASES.exploration.rank;
  if (phase !== 'finale') return false;
  return STORY_IDS.every(storyId => discovered.includes(storyId));
}

export function discoverChassis(discovered, id, phase) {
  if (!canDiscoverChassis(discovered, id, phase)) return discovered;
  return Object.freeze([...discovered, id]);
}

export function discoverableChassis(discovered, phase) {
  if (!own(DISCOVERY_PHASES, phase) || !validDiscovered(discovered)) return Object.freeze([]);
  return Object.freeze(IDs.filter(id => canDiscoverChassis(discovered, id, phase)));
}

export function adapterStatus(chassisId, adapterId) {
  if (!own(CHASSIS_ROSTER, chassisId) || !own(ADAPTERS, adapterId)) return null;
  const entry = CHASSIS_ROSTER[chassisId].adapters[adapterId];
  return Object.freeze({
    chassisId, adapterId, fits: entry.fits, rating: entry.rating,
    specialist: ADAPTERS[adapterId].specialist === chassisId
  });
}
