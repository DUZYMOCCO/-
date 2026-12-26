// Short-landscape first press (private workshop trial).
//
// The shared press gate (../minato-loop/06_prototype/minato-loop-input.js,
// pinned and unchanged) starts a settleMs quiet window whenever a control
// becomes actionable. Its purpose is to keep a held or same-coordinate press
// from spilling into a control that appears in that place (collect / retreat /
// the re-shown 分岐へ).
//
// The controls that are already actionable at the page's first render
// (short landscape: 分岐へ, 8m長押, 区切り, 入口へ, 初め) were visible and
// enabled in the HTML before the module ran. Starting their quiet window at
// the first render dropped a first tap made while the page was loading or
// within settleMs after the first draw: 分岐へ never ran and 寄り道 was not
// shown, while a run that waited longer worked. Advancing the gate clock
// once, immediately after the first sync, counts the loading time as already
// elapsed for those initial controls only. Anything that becomes actionable
// later still starts at the current clock and waits the full settleMs.
// No handler, plan, visibility, disabled state or flow value changes here.
import {INPUT} from '../minato-loop/06_prototype/minato-loop-input.js';

export const FIRST_PRESS = Object.freeze({initialSettleMs: INPUT.settleMs});

// Call exactly once, right after the page's first renderNow()/interactions.sync().
// Returns the gate-time milliseconds added (0 when the gate is unavailable).
export function settleInitialControls(gate, settleMs = FIRST_PRESS.initialSettleMs) {
  if (!gate || typeof gate.advance !== 'function' || typeof gate.isActionable !== 'function') return 0;
  const ms = Math.max(0, Number(settleMs) || 0);
  gate.advance(ms);
  return ms;
}
