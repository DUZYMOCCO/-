// Isolated convoy prototype data. Nothing here is wired into startup, the
// service worker, or saved workshop data. Robot display names/kinds mirror
// the real roster in 02_workshop/crew.js so the prototype stays aligned with
// the game, while chassis numbering is self-contained for the prototype.

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

export const PROTOTYPE_VERSION = 1;
export const PONCO_ID = 'ponco';

const chassis = (chassisNo, id, name) => Object.freeze({
  id, name, chassisNo, obtainable: true,
});

export const OBTAINABLE_CHASSIS = deepFreeze([
  chassis(1, 'buggy', 'バギー'),
  chassis(2, 'light-tank', '軽戦車'),
  chassis(3, 'medium-tank', '中戦車'),
  chassis(4, 'heavy-tank', '重戦車'),
  chassis(5, 'armored-car', '装甲車'),
  chassis(6, 'scout-car', '偵察車'),
  chassis(7, 'amphibious-tank', '水陸両用戦車'),
  chassis(8, 'inferno-tank', '火焔戦車'),
  chassis(9, 'heavy-recovery', '重回収車'),
  chassis(10, 'land-cruiser', '陸上巡洋艦'),
]);

export const OBTAINABLE_CHASSIS_IDS = deepFreeze(
  OBTAINABLE_CHASSIS.map(entry => entry.id),
);

// The rookie red rival is an NPC-only chassis: visible in the catalog but
// never obtainable and never valid in acquired/convoy/assignments.
export const NPC_RIVAL = Object.freeze({
  id: 'rookie-red-rival',
  name: '紅の新米',
  role: 'npc',
  chassisNo: null,
  obtainable: false,
});

export const NPC_CHASSIS = deepFreeze([NPC_RIVAL]);
export const NPC_CHASSIS_IDS = deepFreeze(NPC_CHASSIS.map(entry => entry.id));

export const ROBOT_ROSTER = deepFreeze({
  ponco: {
    id: 'ponco',
    name: 'PONCO',
    kind: '堅実な運転手',
  },
  owl: {
    id: 'owl',
    name: 'フクロウ',
    kind: '何でも見えるが、決断が遅い観測屋',
  },
  flint: {
    id: 'flint',
    name: 'フリント',
    kind: '自分では見つけられないが、腕は抜群の砲手',
  },
  rivet: {
    id: 'rivet',
    name: 'リベット',
    kind: '装填と引きつけが得意な水場の整備屋',
  },
});

export const ROBOT_IDS = deepFreeze(Object.keys(ROBOT_ROSTER));
