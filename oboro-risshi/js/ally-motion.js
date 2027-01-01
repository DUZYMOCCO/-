export const ALLY_MOTIONS = Object.freeze({
  sword: Object.freeze({ file: 'ally-sword-motion.webp', bodyRatio: 191 / 237, windup: .060, contact: .062, follow: .066, recover: .052 }),
  spear: Object.freeze({ file: 'ally-spear-motion.webp', bodyRatio: 196 / 247, windup: .085, contact: .062, follow: .070, recover: .058 }),
  bow: Object.freeze({ file: 'ally-bow-motion.webp', bodyRatio: 183 / 235, windup: .125, contact: .062, follow: .078, recover: .060 }),
});

export function allyMotionKey(unit) {
  if (unit.id === 'toudou' || unit.id === 'mio') return null;
  if (unit.weapon === 'katana') return 'sword';
  return Object.hasOwn(ALLY_MOTIONS, unit.weapon) ? unit.weapon : null;
}

export function allyMotionCell(motion) {
  if (!motion) return -1;
  const { windup, contact, follow, recover } = ALLY_MOTIONS[motion.key];
  const t = motion.elapsed;
  if (motion.key === 'bow') {
    if (t < .050) return 0;
    if (t < windup) return 1;
    if (t < windup + contact + follow) return 2;
    if (t < windup + contact + follow + recover) return 3;
    return -1;
  }
  if (t < windup) return 0;
  if (t < windup + contact) return 1;
  if (t < windup + contact + follow) return 2;
  if (t < windup + contact + follow + recover) return 3;
  return -1;
}

/** Presentation only. The actual projectile remains in ground-plane collision coordinates. */
export function bowArrowDrawOffset(age, facing, inPose, cos, sin) {
  const t = Math.min(1, Math.max(0, age / .17));
  const launch = (1 - t) ** 2;
  // The release cell's string is ~44 atlas pixels ahead of the foot anchor and
  // ~126 pixels above the soles. Project from the same 240px-high, 88px base art.
  const handX = 19;
  const handY = inPose ? -44 : -40; // Ground arrow already starts at world y - 10.
  return {
    x: (facing * handX + cos * 8) * launch,
    y: -20 + (handY + 20 + sin * 8) * launch,
  };
}
