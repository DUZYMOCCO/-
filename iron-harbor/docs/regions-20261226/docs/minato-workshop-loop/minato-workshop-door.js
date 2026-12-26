// Private workshop trial (.158): both workshop doors (simple + B 3D) are
// decided by BOTH the real travel flow being properly back at Shio
// (not on the branch, walkPhase done, returned true) AND the shared single
// trial state (receipt usable or confirmed). Pure decision only: no DOM,
// clock, random, storage, network, audio or new art. Nothing here opens a
// dialog, moves the flow, resets the loop or drives the car.
//
// Short landscape shows the B 3D door only while it can actually be used
// (returned + openable); roomy/tall views keep the existing fixed dim door
// (visible but disabled when not usable). This keeps the fixed bottom area
// from offering a dead/grey door mid-route and prevents a same-position
// click from being substituted into a different action: the caller uses the
// plain hidden/disabled attributes and never advances the flow from here.

import {workshopEntryState} from './minato-workshop-view.js';

export const DOOR_REASON = Object.freeze({
  notAtShio: 'not-at-shio',
  notUsable: 'not-usable',
});

// Properly returned to Shio in the real travel flow: the same rule the
// departure verb uses (walkPhase done + returned true + not on the branch).
export function atShioReturned(flowSnapshot) {
  const s = flowSnapshot && typeof flowSnapshot === 'object' ? flowSnapshot : {};
  return Boolean(!s.onBranch && s.walkPhase === 'done' && s.returned === true);
}

// Combined door state for one door. `entry` is the unchanged trial-only rule
// from minato-workshop-view.js; the result is only openable when BOTH match.
export function workshopDoorState(flowSnapshot, trialSnapshot) {
  const entry = workshopEntryState(trialSnapshot);
  const atShio = atShioReturned(flowSnapshot);
  const openable = atShio && entry.openable;
  const bright = atShio && entry.bright;
  const reason = atShio ? entry.reason : DOOR_REASON.notAtShio;
  return {openable, bright, reason};
}

// Short landscape (compact) shows the door only when it is actually usable.
// Every other layout keeps the existing fixed door slot (dim/disabled until
// usable), so portrait/tall/844x390 views stay unchanged.
export function workshopDoorVisible(compact, doorState) {
  if (compact) return Boolean(doorState && doorState.openable === true);
  return true;
}
