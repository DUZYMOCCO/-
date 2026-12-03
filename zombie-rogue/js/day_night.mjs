// Open-world clock and lighting values, independent of the renderer.
export const DAY_CYCLE_SEC = 360;
export const DAY_SUN = Object.freeze([-15, 12, 11]);
const MOON_OFFSET = [-12, 24, -16];
const PHASES = {
  day: ['昼', '☀'], sunset: ['夕', '🌇'], night: ['夜', '🌙'], dawn: ['朝', '🌅'],
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a * (1 - t) + b * t;
const smooth = (t) => t * t * (3 - 2 * t);
const ramp = (a, b, x) => smooth(clamp01((x - a) / (b - a)));
const RAD_PER_HOUR = Math.PI / 12;

// World basis: east +X, north -Z. A repeatable, art-directed ephemeris;
// the solar horizon can cross independently of the gameplay/HUD phases.
function celestialAt(hour) {
  const angle = (hour - 11.56) * RAD_PER_HOUR;
  const transit = Math.cos(angle);
  const y = 0.72 * transit + 0.02;
  const sx = -Math.sin(angle), sz = 0.92 * transit - 0.28;
  const scale = Math.sqrt(1 - y * y) / Math.hypot(sx, sz);
  const sunDir = [sx * scale, y, sz * scale];
  const lunarTransit = (hour - 23.1) * RAD_PER_HOUR;
  const moonAngle = lunarTransit - 0.45 * Math.sin(lunarTransit);
  const my = 0.12 + 0.35 * Math.cos((hour - 23) * RAD_PER_HOUR);
  const mr = Math.sqrt(1 - my * my);
  const moonDir = [mr * Math.sin(moonAngle), my, -mr * Math.cos(moonAngle)];
  const twilight = ramp(-0.34, -0.055, y) * (1 - ramp(0.015, 0.25, y));
  // Wrapped distance to midnight; precisely zero before 20:30 and after 03:30.
  const aurora = 1 - ramp(0.5, 3.5, Math.min(hour, 24 - hour));
  return {
    sunDir, moonDir, twilight, aurora,
    dawn: twilight * ramp(-0.1, 0.1, sx),
    dusk: twilight * ramp(-0.1, 0.1, -sx),
  };
}

export function nightFogRange(openWorld, wide, night, lightOn) {
  const t = clamp01(night);
  return {
    near: lerp(openWorld ? 65 : wide ? 38 : 23, lightOn ? 12 : 6, t),
    far: lerp(openWorld ? 240 : wide ? 140 : 76, lightOn ? 54 : 30, t),
  };
}

export function nightStealthMul(night, lightOn) {
  return lerp(1, lightOn ? 1.38 : 0.65, clamp01(night));
}

function mixColor(a, b, t) {
  const channel = (shift) => Math.round(lerp((a >> shift) & 255, (b >> shift) & 255, t));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

export function evaluateDayNight(elapsedSec) {
  const elapsed = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const minute = (((elapsed % DAY_CYCLE_SEC) * (1440 / DAY_CYCLE_SEC) + 480) % 1440 + 1440) % 1440;
  const hour = minute / 60;
  const clockText = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor(minute % 60)).padStart(2, '0')}`;
  let phase, night;
  if (hour >= 6.5 && hour < 17) {
    phase = 'day'; night = 0;
  } else if (hour >= 17 && hour < 19.5) {
    phase = 'sunset'; night = smooth((hour - 17) / 2.5);
  } else if (hour >= 4.5 && hour < 6.5) {
    phase = 'dawn'; night = 1 - smooth((hour - 4.5) / 2);
  } else {
    phase = 'night'; night = 1;
  }
  const sunset = 4 * night * (1 - night);
  const [phaseLabel, icon] = PHASES[phase];
  // Keep the inherited renderer's fields and their values unchanged.
  const fog = mixColor(mixColor(0xb6b9ba, 0x0b111c, night), 0xd98758, sunset);
  const todPeriod = {
    night, sunset, moon: night, lamps: lerp(0.1, 1, night), fog,
    ...nightFogRange(false, false, night, false),
    sun: mixColor(mixColor(0xffdbad, 0x99b5ed, night), 0xd98758, sunset),
    sunI: lerp(2.25, 0.24, night),
    off: DAY_SUN.map((v, i) => lerp(v, MOON_OFFSET[i], night)),
    hemiSky: mixColor(mixColor(0xbecfeb, 0x526899, night), 0xd98758, sunset),
    hemiGround: mixColor(0x93826a, 0x292635, night),
    hemiI: lerp(0.82, 0.16, night), env: lerp(0.57, 0.05, night),
    sky: [mixColor(0x5a89b8, 0x111b35, night), mixColor(0x96b3d4, 0x1d2845, night), fog, fog],
    disk: 0, boost: lerp(1.1, 2.6, night),
  };
  return { hour, clockText, phase, phaseLabel, icon, night, sunset, todPeriod, ...celestialAt(hour) };
}
