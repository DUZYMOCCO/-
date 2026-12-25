// Minato-loop prototype (private copy): display-only switch for the Shio-side
// return landmark. It reads the existing snapshot only: true while the return
// walk is in progress after the single collection. No new state, control,
// judgement, timer or destination. Normal exploration, uncollected retreat,
// the collection itself and the arrival (done) state keep the cue hidden.
export function shouldShowShioReturn(snapshot) {
  const s = snapshot || {};
  return Boolean(s.collected && !s.onBranch && s.walkPhase === 'return');
}
