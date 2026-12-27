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
  // 公式の親（地図ダイアログ）へ受渡し済みの時だけ、独立したシオ側の
  // 工房ではなく地図へ戻り、本編のロカ工房で受け取る。
  map: Object.freeze({
    mode: 'map',
    shortLabel: '地図へ戻る',
    fullLabel: '地図へ戻る',
    ariaLabel: '地図へ戻る',
  }),
});

// true only for: not on the branch + Shio done/returned + confirmed armor +
// workshop (simple or 3D) closed. A receipt, a staged armor, a mid-way reset
// or an open workshop all keep the old reset meaning. When the official
// parent has accepted the handover, the same slot returns to the map instead.
export function resetActionFor(s, trialSnapshot, {workshopOpen = false, handedOff = false} = {}) {
  const confirmed = Boolean(trialSnapshot &&
    (trialSnapshot.stage === 'confirmed' || (Number(trialSnapshot.armorCount) || 0) > 0));
  const atShioDone = Boolean(s && !s.onBranch && s.walkPhase === 'done' && s.returned === true);
  if (handedOff === true && atShioDone && !workshopOpen) return RESET_ACTION.map;
  return confirmed && atShioDone && !workshopOpen ? RESET_ACTION.depart : RESET_ACTION.reset;
}
