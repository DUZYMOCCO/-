// Immutable convoy state model for the isolated 06_prototype preview.
// Pure data and pure transitions: no DOM, no storage, no service worker, no
// production workshop wiring. Failed actions always return the original state.
import {
  PROTOTYPE_VERSION, PONCO_ID, OBTAINABLE_CHASSIS, OBTAINABLE_CHASSIS_IDS,
  NPC_CHASSIS, NPC_CHASSIS_IDS, ROBOT_ROSTER, ROBOT_IDS,
} from './convoy-data.js';

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasOwn = (object, key) => Object.hasOwn(object, key);
const baseReason = error => String(error).split(':')[0];

// PONCO is the always-available companion, even when an older save/state list
// omits it from `discovered`.
const isDiscovered = (state, robotId) => robotId === PONCO_ID || state.discovered.includes(robotId);

export function validateConvoy(state) {
  if (!isRecord(state)) return {ok: false, errors: ['state-not-object']};
  const errors = [];
  if (state.version !== PROTOTYPE_VERSION) errors.push('bad-version');

  const acquired = Array.isArray(state.acquired)
    ? state.acquired
    : (errors.push('acquired-not-array'), []);
  const acquiredSet = new Set();
  for (const chassisId of acquired) {
    if (typeof chassisId === 'string' && NPC_CHASSIS_IDS.includes(chassisId)) {
      errors.push(`unobtainable-chassis:${chassisId}`);
      continue;
    }
    if (typeof chassisId !== 'string' || !OBTAINABLE_CHASSIS_IDS.includes(chassisId)) {
      errors.push(`unknown-chassis:${chassisId}`);
      continue;
    }
    if (acquiredSet.has(chassisId)) {
      errors.push(`duplicate-acquired:${chassisId}`);
      continue;
    }
    acquiredSet.add(chassisId);
  }

  const discovered = Array.isArray(state.discovered)
    ? state.discovered
    : (errors.push('discovered-not-array'), []);
  const discoveredSet = new Set();
  for (const robotId of discovered) {
    if (typeof robotId !== 'string' || !hasOwn(ROBOT_ROSTER, robotId)) {
      errors.push(`unknown-robot:${robotId}`);
      continue;
    }
    if (discoveredSet.has(robotId)) {
      errors.push(`duplicate-discovered:${robotId}`);
      continue;
    }
    discoveredSet.add(robotId);
  }

  const assignments = isRecord(state.assignments)
    ? state.assignments
    : (errors.push('assignments-not-object'), {});
  const robotAssignments = new Map();
  for (const [chassisId, robotId] of Object.entries(assignments)) {
    if (typeof chassisId === 'string' && NPC_CHASSIS_IDS.includes(chassisId)) {
      errors.push(`unobtainable-chassis:${chassisId}`);
    } else if (typeof chassisId !== 'string' || !OBTAINABLE_CHASSIS_IDS.includes(chassisId)) {
      errors.push(`unknown-chassis:${chassisId}`);
    } else if (!acquiredSet.has(chassisId)) {
      errors.push(`chassis-not-acquired:${chassisId}`);
    }

    if (typeof robotId !== 'string' || !hasOwn(ROBOT_ROSTER, robotId)) {
      errors.push(`unknown-robot:${robotId}`);
      continue;
    }
    if (robotId !== PONCO_ID && !discoveredSet.has(robotId)) {
      errors.push(`robot-not-discovered:${robotId}`);
    }
    if (robotAssignments.has(robotId)) {
      errors.push(`duplicate-assignment:${robotId}`);
    } else {
      robotAssignments.set(robotId, chassisId);
    }
  }

  const convoy = Array.isArray(state.convoy)
    ? state.convoy
    : (errors.push('convoy-not-array'), []);
  const convoySet = new Set();
  for (const chassisId of convoy) {
    if (typeof chassisId === 'string' && NPC_CHASSIS_IDS.includes(chassisId)) {
      errors.push(`unobtainable-chassis:${chassisId}`);
      continue;
    }
    if (typeof chassisId !== 'string' || !OBTAINABLE_CHASSIS_IDS.includes(chassisId)) {
      errors.push(`unknown-chassis:${chassisId}`);
      continue;
    }
    if (!acquiredSet.has(chassisId)) {
      errors.push(`convoy-not-acquired:${chassisId}`);
      continue;
    }
    if (convoySet.has(chassisId)) {
      errors.push(`duplicate-convoy:${chassisId}`);
      continue;
    }
    convoySet.add(chassisId);
  }

  const party = Array.isArray(state.party)
    ? state.party
    : (errors.push('party-not-array'), []);
  const partySet = new Set();
  for (const robotId of party) {
    if (typeof robotId !== 'string' || !hasOwn(ROBOT_ROSTER, robotId)) {
      errors.push(`unknown-robot:${robotId}`);
      continue;
    }
    if (partySet.has(robotId)) {
      errors.push(`duplicate-party:${robotId}`);
      continue;
    }
    partySet.add(robotId);
    if (robotId !== PONCO_ID && !discoveredSet.has(robotId)) {
      errors.push(`robot-not-discovered:${robotId}`);
      continue;
    }
    const assignedChassis = robotAssignments.get(robotId);
    if (assignedChassis === undefined) {
      errors.push(`party-robot-unassigned:${robotId}`);
      continue;
    }
    if (!convoySet.has(assignedChassis)) {
      errors.push(`party-outside-convoy:${robotId}`);
    }
  }

  return {ok: errors.length === 0, errors};
}

export function createConvoyState(options = {}) {
  if (!isRecord(options)) throw new TypeError('options must be an object');
  const readArray = (key, fallback) => {
    if (options[key] === undefined) return [...fallback];
    if (!Array.isArray(options[key])) throw new TypeError(`options.${key} must be an array`);
    return [...options[key]];
  };

  const acquired = readArray('acquired', ['buggy']);
  const discovered = readArray('discovered', [PONCO_ID]);

  let assignments;
  if (options.assignments === undefined) {
    assignments = acquired.includes('buggy') ? {buggy: PONCO_ID} : {};
  } else if (!isRecord(options.assignments)) {
    throw new TypeError('options.assignments must be an object');
  } else {
    assignments = {...options.assignments};
  }

  const convoy = readArray('convoy', acquired);
  const party = options.party === undefined
    ? [...new Set(convoy.map(chassisId => assignments[chassisId])
      .filter(robotId => typeof robotId === 'string'))]
    : readArray('party', []);

  const state = {
    version: PROTOTYPE_VERSION,
    acquired,
    discovered,
    assignments,
    convoy,
    party,
  };
  const validation = validateConvoy(state);
  if (!validation.ok) {
    throw new Error(`invalid convoy state: ${validation.errors.join(', ')}`);
  }
  return state;
}

const unchanged = state => ({ok: true, changed: false, reason: null, errors: [], state});
const changed = state => ({ok: true, changed: true, reason: null, errors: [], state});
const failure = (state, reason, code = reason) => ({
  ok: false, changed: false, reason, errors: [code], state,
});

const invalidStateResult = state => {
  const validation = validateConvoy(state);
  if (validation.ok) return null;
  return {ok: false, changed: false, reason: 'state-invalid', errors: validation.errors, state};
};

const chassisProblem = (state, chassisId, requireAcquired) => {
  if (typeof chassisId === 'string' && NPC_CHASSIS_IDS.includes(chassisId)) {
    return {reason: 'unobtainable-chassis', code: `unobtainable-chassis:${chassisId}`};
  }
  if (typeof chassisId !== 'string' || !OBTAINABLE_CHASSIS_IDS.includes(chassisId)) {
    return {reason: 'unknown-chassis', code: `unknown-chassis:${chassisId}`};
  }
  if (requireAcquired && !state.acquired.includes(chassisId)) {
    return {reason: 'chassis-not-acquired', code: `chassis-not-acquired:${chassisId}`};
  }
  return null;
};

export function acquireChassis(state, chassisId) {
  const invalid = invalidStateResult(state);
  if (invalid) return invalid;
  const problem = chassisProblem(state, chassisId, false);
  if (problem) return failure(state, problem.reason, problem.code);
  if (state.acquired.includes(chassisId)) return unchanged(state);

  // Acquiring a chassis also brings it into the active convoy selection; the
  // player can still trim the convoy afterwards with selectConvoy.
  const next = {...state, acquired: [...state.acquired, chassisId], convoy: [...state.convoy, chassisId]};
  const validation = validateConvoy(next);
  if (!validation.ok) {
    return {
      ok: false, changed: false, reason: baseReason(validation.errors[0]),
      errors: validation.errors, state,
    };
  }
  return changed(next);
}

export function discoverRobot(state, robotId) {
  const invalid = invalidStateResult(state);
  if (invalid) return invalid;
  if (typeof robotId !== 'string' || !hasOwn(ROBOT_ROSTER, robotId)) {
    return failure(state, 'unknown-robot', `unknown-robot:${robotId}`);
  }
  if (robotId === PONCO_ID || state.discovered.includes(robotId)) return unchanged(state);

  const next = {...state, discovered: [...state.discovered, robotId]};
  const validation = validateConvoy(next);
  if (!validation.ok) {
    return {
      ok: false, changed: false, reason: baseReason(validation.errors[0]),
      errors: validation.errors, state,
    };
  }
  return changed(next);
}

export function assignRobot(state, chassisId, robotId) {
  const invalid = invalidStateResult(state);
  if (invalid) return invalid;
  const chassisIssue = chassisProblem(state, chassisId, true);
  if (chassisIssue) return failure(state, chassisIssue.reason, chassisIssue.code);
  if (typeof robotId !== 'string' || !hasOwn(ROBOT_ROSTER, robotId)) {
    return failure(state, 'unknown-robot', `unknown-robot:${robotId}`);
  }
  if (!isDiscovered(state, robotId)) {
    return failure(state, 'robot-not-discovered', `robot-not-discovered:${robotId}`);
  }

  const oldRobot = state.assignments[chassisId];
  if (oldRobot === robotId) return unchanged(state);
  const alreadyAssigned = Object.entries(state.assignments)
    .some(([chassis, assigned]) => chassis !== chassisId && assigned === robotId);
  if (alreadyAssigned) {
    return failure(state, 'duplicate-assignment', `duplicate-assignment:${robotId}`);
  }

  const assignments = {...state.assignments, [chassisId]: robotId};
  // If the replaced robot was part of the party, the new robot inherits that
  // party slot; otherwise the curated party selection is left alone.
  const party = state.party.map(id => id === oldRobot ? robotId : id);
  const next = {...state, assignments, party};
  const validation = validateConvoy(next);
  if (!validation.ok) {
    return {
      ok: false, changed: false, reason: baseReason(validation.errors[0]),
      errors: validation.errors, state,
    };
  }
  return changed(next);
}

export function unassignRobot(state, chassisId) {
  const invalid = invalidStateResult(state);
  if (invalid) return invalid;
  const chassisIssue = chassisProblem(state, chassisId, true);
  if (chassisIssue) return failure(state, chassisIssue.reason, chassisIssue.code);
  if (!hasOwn(state.assignments, chassisId)) return unchanged(state);

  const oldRobot = state.assignments[chassisId];
  const assignments = Object.fromEntries(
    Object.entries(state.assignments).filter(([key]) => key !== chassisId),
  );
  const party = state.party.filter(id => id !== oldRobot);
  const next = {...state, assignments, party};
  const validation = validateConvoy(next);
  if (!validation.ok) {
    return {
      ok: false, changed: false, reason: baseReason(validation.errors[0]),
      errors: validation.errors, state,
    };
  }
  return changed(next);
}

function evaluateSwap(state, fromChassisId, toChassisId) {
  const validation = validateConvoy(state);
  if (!validation.ok) {
    return {ok: false, changed: false, reason: 'state-invalid', errors: validation.errors};
  }
  if (fromChassisId === toChassisId) {
    return {ok: false, changed: false, reason: 'same-chassis', errors: ['same-chassis']};
  }
  const fromIssue = chassisProblem(state, fromChassisId, true);
  if (fromIssue) {
    return {ok: false, changed: false, reason: fromIssue.reason, errors: [fromIssue.code]};
  }
  const toIssue = chassisProblem(state, toChassisId, true);
  if (toIssue) {
    return {ok: false, changed: false, reason: toIssue.reason, errors: [toIssue.code]};
  }

  const fromRobot = state.assignments[fromChassisId];
  const toRobot = state.assignments[toChassisId];
  if (fromRobot === undefined && toRobot === undefined) {
    return {ok: true, changed: false, reason: null, errors: [], state};
  }

  const assignments = {...state.assignments};
  delete assignments[fromChassisId];
  delete assignments[toChassisId];
  if (toRobot !== undefined) assignments[fromChassisId] = toRobot;
  if (fromRobot !== undefined) assignments[toChassisId] = fromRobot;

  const next = {...state, assignments};
  const result = validateConvoy(next);
  if (!result.ok) {
    return {
      ok: false, changed: false, reason: baseReason(result.errors[0]), errors: result.errors,
    };
  }
  return {ok: true, changed: true, reason: null, errors: [], state: next};
}

export function validateSwap(state, fromChassisId, toChassisId) {
  const result = evaluateSwap(state, fromChassisId, toChassisId);
  return {
    ok: result.ok,
    changed: result.changed,
    reason: result.reason,
    errors: result.errors,
  };
}

export function swapRobots(state, fromChassisId, toChassisId) {
  const result = evaluateSwap(state, fromChassisId, toChassisId);
  if (!result.ok) {
    return {
      ok: false, changed: false, reason: result.reason, errors: result.errors, state,
    };
  }
  if (!result.changed) return unchanged(state);
  return changed(result.state);
}

export function selectParty(state, robotIds) {
  const invalid = invalidStateResult(state);
  if (invalid) return invalid;
  if (!Array.isArray(robotIds)) {
    return failure(state, 'party-not-array', 'party-not-array');
  }
  const next = {...state, party: [...robotIds]};
  const validation = validateConvoy(next);
  if (!validation.ok) {
    return {
      ok: false, changed: false, reason: baseReason(validation.errors[0]),
      errors: validation.errors, state,
    };
  }
  const same = next.party.length === state.party.length
    && next.party.every((robotId, index) => robotId === state.party[index]);
  return same ? unchanged(state) : changed(next);
}

export function selectConvoy(state, chassisIds) {
  const invalid = invalidStateResult(state);
  if (invalid) return invalid;
  if (!Array.isArray(chassisIds)) {
    return failure(state, 'convoy-not-array', 'convoy-not-array');
  }
  const next = {...state, convoy: [...chassisIds]};
  const validation = validateConvoy(next);
  if (!validation.ok) {
    return {
      ok: false, changed: false, reason: baseReason(validation.errors[0]),
      errors: validation.errors, state,
    };
  }
  const same = next.convoy.length === state.convoy.length
    && next.convoy.every((chassisId, index) => chassisId === state.convoy[index]);
  return same ? unchanged(state) : changed(next);
}

export function convoyPreview(state) {
  const validation = validateConvoy(state);
  const acquired = new Set(Array.isArray(state?.acquired) ? state.acquired : []);
  const discovered = new Set(Array.isArray(state?.discovered) ? state.discovered : []);
  const assignments = isRecord(state?.assignments) ? state.assignments : {};
  const convoy = Array.isArray(state?.convoy) ? state.convoy : [];
  const party = Array.isArray(state?.party) ? state.party : [];
  const assignedChassis = robotId => {
    const entry = Object.entries(assignments).find(([, assigned]) => assigned === robotId);
    return entry ? entry[0] : null;
  };

  return {
    valid: validation.ok,
    chassis: OBTAINABLE_CHASSIS.map(entry => ({
      id: entry.id,
      name: entry.name,
      chassisNo: entry.chassisNo,
      acquired: acquired.has(entry.id),
    })),
    robots: ROBOT_IDS.map(robotId => {
      const robot = ROBOT_ROSTER[robotId];
      const available = robotId === PONCO_ID || discovered.has(robotId);
      return {
        id: robotId,
        name: robot.name,
        kind: robot.kind,
        discovered: available,
        available,
        assignedChassis: assignedChassis(robotId),
        inParty: party.includes(robotId),
      };
    }),
    npc: NPC_CHASSIS.map(entry => ({
      id: entry.id,
      name: entry.name,
      role: entry.role,
      chassisNo: entry.chassisNo,
      obtainable: entry.obtainable,
    })),
    convoy: [...convoy],
    party: [...party],
  };
}
