// Clean preview entry/API for the isolated convoy data prototype.
// Tests and the future preview UI should import this module, not production
// workshop modules. Nothing here is wired into startup, the service worker,
// or saved workshop data.
import {
  createConvoyState, validateConvoy, acquireChassis, discoverRobot,
  assignRobot, unassignRobot, validateSwap, swapRobots, selectParty,
  selectConvoy, convoyPreview,
} from './convoy-model.js';

export {
  PROTOTYPE_VERSION, PONCO_ID, OBTAINABLE_CHASSIS, OBTAINABLE_CHASSIS_IDS,
  NPC_CHASSIS, NPC_RIVAL, NPC_CHASSIS_IDS, ROBOT_ROSTER, ROBOT_IDS,
} from './convoy-data.js';
export {
  createConvoyState, validateConvoy, acquireChassis, discoverRobot,
  assignRobot, unassignRobot, validateSwap, swapRobots, selectParty,
  selectConvoy, convoyPreview,
} from './convoy-model.js';

const cloneState = state => ({
  ...state,
  acquired: [...state.acquired],
  discovered: [...state.discovered],
  assignments: {...state.assignments},
  convoy: [...state.convoy],
  party: [...state.party],
});

// Stateful preview facade. Failed actions leave the current state untouched;
// successful actions replace it with the returned immutable state snapshot.
export function createConvoyPreview(options = {}) {
  let state = createConvoyState(options);
  const commit = result => {
    if (result.ok && result.changed) state = result.state;
    return {...result, state: cloneState(state)};
  };
  return Object.freeze({
    getState: () => cloneState(state),
    preview: () => convoyPreview(state),
    validate: () => validateConvoy(state),
    acquire: chassisId => commit(acquireChassis(state, chassisId)),
    discover: robotId => commit(discoverRobot(state, robotId)),
    assign: (chassisId, robotId) => commit(assignRobot(state, chassisId, robotId)),
    unassign: chassisId => commit(unassignRobot(state, chassisId)),
    validateSwap: (fromChassisId, toChassisId) => validateSwap(state, fromChassisId, toChassisId),
    swap: (fromChassisId, toChassisId) => commit(swapRobots(state, fromChassisId, toChassisId)),
    selectParty: robotIds => commit(selectParty(state, robotIds)),
    selectConvoy: chassisIds => commit(selectConvoy(state, chassisIds)),
  });
}
