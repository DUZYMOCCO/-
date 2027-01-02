/** Fictional game's painted bow poses. Simulation coordinates, aim and collision stay separate. */
import { heroHandPoint } from './hero-kit.js?v=65';

// Pixel marks read from the actual converted WebP release paintings, not their canvas centers.
// Static red/green art shares the same 133x237 source and its drawn string apex.
const STATIC = Object.freeze({ x: (25.5 - 66.5) * 88 / 237, y: 78 * 88 / 237 - 84, length: 37.5 });
const stripMark = (x, y, length) => {
  const k = (88 * (183 / 235) / .66) / 240;
  return Object.freeze({ x: (x - 180) * k, y: (y - 216) * k + 4 - 88 * (6 / 252), length });
};
const STRIP = Object.freeze({
  shared: stripMark(223, 89.5, 30),
  10: stripMark(227.5, 90, 30),
  11: stripMark(225.5, 95.5, 30),
});
export const BOW_NOCK_PULL = 9;
const STILL_AT_STRING = .05; // First presentable update, including the loop's 50 ms cap.
const BLEND_OUT = .18;
const smoothstep = t => t*t*(3-2*t);

export function bowLaunchFor(unit, style, dir, angle, life) {
  return {
    ...(unit.fieldLook ? {actorId:unit.id} : {}),
    x: unit.x, y: unit.y, dir: dir >= 0 ? 1 : -1, angle, life, style,
    tile: style === 'ally' && unit.isPeer && !unit.isStoryNpc && !unit.isOfficer
      && unit.appearance?.role === 'archer' && [10, 11].includes(unit.appearance?.tile)
      ? unit.appearance.tile : 0,
  };
}

export function paintedBowNock(launch, painted = 'static') {
  if (launch.style === 'hero') {
    const hand = heroHandPoint('archer', launch.x, launch.y, launch.dir);
    return { x: hand.x - Math.cos(launch.angle)*BOW_NOCK_PULL, y: hand.y - Math.sin(launch.angle)*BOW_NOCK_PULL,
      angle: launch.angle, length: 17 };
  }
  const mark = painted === 'static' ? STATIC : STRIP[painted] || STRIP.shared;
  return { x: launch.x + mark.x * launch.dir, y: launch.y + mark.y,
    angle: launch.dir > 0 ? 0 : Math.PI, length: mark.length };
}

// Anchor actual tail/nock, not the center of an already rotated shaft. A near shot remains
// briefly at the visible string even though collision is already moving on the ground.
export function bowVisualFrame(projectile, painted, hero = null) {
  const launch = projectile.bowLaunch;
  const angle = Math.atan2(projectile.vy, projectile.vx);
  const carrier = hero?.releasePose && hero.facingX === launch.dir ? hero : null;
  const nock = paintedBowNock(carrier ? {...launch,x:carrier.x,y:carrier.y} : launch, painted);
  const age = Math.max(0, launch.life - projectile.life);
  const t = smoothstep(Math.min(1, Math.max(0, (age - STILL_AT_STRING) / (BLEND_OUT - STILL_AT_STRING))));
  const twist = Math.atan2(Math.sin(angle - nock.angle), Math.cos(angle - nock.angle));
  const tailX = projectile.x - Math.cos(angle)*16;
  const tailY = projectile.y - Math.sin(angle)*16 - (launch.style === 'ally' ? 20 : 0);
  return { x: nock.x + (tailX - nock.x)*t, y: nock.y + (tailY - nock.y)*t,
    angle: nock.angle + twist*t, length: nock.length + (30 - nock.length)*t, contact: t === 0 };
}
