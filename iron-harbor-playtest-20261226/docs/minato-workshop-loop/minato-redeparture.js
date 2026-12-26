// Private workshop trial (.158): the existing reset slot becomes a real
// departure action only after Shio return is done, the single armor is
// confirmed, and both workshop dialogs are closed. Pure decision only:
// no DOM, clock, random, storage, network or new art. The caller keeps using
// the existing flow.reset() locally, and never touches the armor trial model.

export const RESET_ACTION = Object.freeze({
  reset: Object.freeze({
    mode: 'reset',
    shortLabel: '初め',
    fullLabel: '最初から',
    ariaLabel: '最初から',
  }),
  depart: Object.freeze({
    mode: 'depart',
    shortLabel: '装甲で出発',
    fullLabel: '装甲を付けて出発',
    ariaLabel: '装甲を付けて出発',
  }),
});

// true only for: not on the branch + Shio done/returned + confirmed armor +
// workshop (simple or 3D) closed. A receipt, a staged armor, a mid-way reset
// or an open workshop all keep the old reset meaning.
export function resetActionFor(s, trialSnapshot, {workshopOpen = false} = {}) {
  const confirmed = Boolean(trialSnapshot &&
    (trialSnapshot.stage === 'confirmed' || (Number(trialSnapshot.armorCount) || 0) > 0));
  const atShioDone = Boolean(s && !s.onBranch && s.walkPhase === 'done' && s.returned === true);
  return confirmed && atShioDone && !workshopOpen ? RESET_ACTION.depart : RESET_ACTION.reset;
}
