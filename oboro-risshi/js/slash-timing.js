// Seconds remaining in one 220 ms slash. Atlas cells are independent of gear.
export const SLASH_DURATION = 0.22;
export const SLASH_CONTACT = 0.16;
export const SLASH_FOLLOW = 0.106;
export const SLASH_RECOVER = 0.055;

// Tap timing is judged against the readable recovery cue (cell 3 starts at SLASH_RECOVER).
// Wide enough for touch; early taps stay ordinary, late taps reset the chain (normal).
export const SLASH_TIMING = Object.freeze({
  EARLY_ABOVE: 0.115, // remaining above this = early (wind-up / contact)
  PERFECT_MIN: 0.035,
  PERFECT_MAX: 0.075,
  GOOD_MIN: 0.005, // remaining between GOOD_MIN and EARLY_ABOVE = good
  CUE: SLASH_RECOVER,
});

export function slashTimingGrade(remaining) {
  if (!(remaining > 0)) return 'late';
  if (remaining > SLASH_TIMING.EARLY_ABOVE) return 'early';
  if (remaining >= SLASH_TIMING.PERFECT_MIN && remaining <= SLASH_TIMING.PERFECT_MAX) return 'perfect';
  if (remaining >= SLASH_TIMING.GOOD_MIN) return 'good';
  return 'late';
}

// A slow frame may straddle the whole 40 ms gold band. Guarantee one *displayed*
// gold sample without advancing gameplay or changing the first strike contact.
export function slashCanEnhanceNext(unit) {
  return unit?.slashStep === 0 || (unit?.slashStep === 1 && !!unit.slashEnhanced);
}

export function advanceSlashTiming(remaining, dt, judged = false) {
  const next = Math.max(0, remaining - dt);
  if (!judged && remaining > SLASH_TIMING.PERFECT_MAX && next < SLASH_TIMING.PERFECT_MIN) {
    return SLASH_TIMING.CUE;
  }
  return next;
}

// Normal strikes keep the original single-slash feel. Only timed follow-ups (steps 1 and 2)
// become finishing techniques; step 2 is the visibly distinct strongest special.
export function slashStrikeProfile(step, enhanced = null) {
  const timed = (enhanced === 'perfect' || enhanced === 'good') && (step === 1 || step === 2) ? enhanced : null;
  if (!timed) {
    return { enhanced: null, special: false, damageMult: 1, rangeMult: 1, arcMult: 1, knock: 86 };
  }
  if (step === 2) {
    return timed === 'perfect'
      ? { enhanced: 'perfect', special: true, damageMult: 1.9, rangeMult: 1.3, arcMult: 1.24, knock: 175 }
      : { enhanced: 'good', special: true, damageMult: 1.55, rangeMult: 1.2, arcMult: 1.16, knock: 150 };
  }
  return timed === 'perfect'
    ? { enhanced: 'perfect', special: false, damageMult: 1.38, rangeMult: 1.12, arcMult: 1.1, knock: 125 }
    : { enhanced: 'good', special: false, damageMult: 1.22, rangeMult: 1.08, arcMult: 1.06, knock: 110 };
}

export function heroSlashCell(remaining) {
  if (!(remaining > 0)) return -1;
  if (remaining > SLASH_CONTACT) return 0;
  if (remaining > SLASH_FOLLOW) return 1;
  if (remaining > SLASH_RECOVER) return 2;
  return 3;
}
