/** 平安の夜。光源の位置は足元が基準。height は炎や発光部までの高さ。 */
import { ENEMY_TYPES, STORY_NPCS } from './data.js?v=87';

const sin = Math.sin;
const spirit = { color: '#38e6ff', radius: 155, power: 0.67, height: 30, flicker: 0.16 };
const candle = { color: '#ff892b', radius: 236, power: 1.1, height: 22, flicker: 0.13 };
const lantern = { ...candle, radius: 308, height: 52, power: 1.38 };
const moon = { color: '#64bfff', radius: 480, power: 0.65, diffuse: true };
const haunted = { color: '#aa51fa', radius: 215, power: 0.88, height: 34, flicker: 0.16 };
const npcLights = new Map(STORY_NPCS.map(n => [n.id, n.light]));

export const NIGHTS = {
  night_temple: {
    shade: '#182956', sky: '#407adb',
    pools: [[370, 550], [840, 950], [1600, 1040], [2250, 568]],
    offerings: [[320, 568], [576, 1122], [943, 600], [1620, 1136], [2070, 810], [2370, 1290]],
    flames: [[702, -36], [2306, -84], [601, 1717], [2045, 1706]],
  },
  crimson_pass: {
    shade: '#291b3a', sky: '#6866cc',
    pools: [[630, 1040], [1210, 520], [1860, 840], [2180, 1260]],
    offerings: [[314, 1110], [590, 598], [824, 1260], [1520, 500], [1920, 800], [2300, 1130]],
    flames: [[100, 234], [454, 148], [869, 1734], [2582, 1523]],
  },
  hyakki_gate: {
    shade: '#221947', sky: '#785eee',
    pools: [[340, 730], [980, 1130], [1450, 783], [2250, 1040]],
    offerings: [[310, 545], [490, 1160], [2150, 530], [2370, 1160]],
    flames: [130, 340, 500, 1058, 1217, 1412].flatMap(x =>
      [-16, 1595].map(y => [x * 2920 / 1536 - 160, y])),
  },
};

export function hangingLamp(pillar, t) {
  const side = pillar.x < 1300 ? 1 : -1;
  return { x: pillar.x + side * 40 + 4 * sin(t * 1.8 + pillar.y), y: pillar.y, height: 84 };
}

export function spiritHeight(am) {
  return 30 - sin(am.phase) * 8;
}

// A light may be attached to any runtime object, character definition or stage.
// The renderer owns these records. No writes to simulation objects or save data.
export function collectLights(world, halfW, halfH) {
  const night = NIGHTS[world.stage.theme];
  const list = [];
  const t = world.time;
  function emit(owner, spec) {
    if (!spec || owner.alive === false || owner.life <= 0) return;
    const { radius = 200, power = 1, height = 0, flicker = 0 } = spec;
    const x = owner.x + (spec.offsetX || 0) * (owner.facingX < 0 ? -1 : 1);
    const y = owner.y + (spec.offsetY || 0);
    if (!(radius > 0 && power > 0 && Number.isFinite(x) && Number.isFinite(y))) return;
    if (Math.abs(world.camX - x) > halfW + radius ||
        Math.abs(world.camY - y) > halfH + radius + Math.abs(height)) return;
    // The gradient stops use eight-digit hex. A malformed optional tint
    // must never interrupt the battle loop.
    const color = /^#[0-9a-f]{6}$/i.test(spec.color) ? spec.color : '#ffb458';
    const phase = spec.phase ?? owner.phase ?? x * 0.035 + y * 0.018;
    const pulse = 1 + flicker * (sin(t * 4.1 + phase) * 0.6 + sin(t * 9.3 + phase * 3) * 0.4);
    list.push({ x, y, height, radius, color, power: power * pulse,
      diffuse: spec.diffuse, fixture: spec.fixture, phase, owner });
  }
  if (night) {
    for (const [x, y] of night.pools) emit({ x, y }, { ...moon, color: night.sky });
    for (const [x, y] of night.flames) emit({ x, y }, { ...candle, radius: 270, height: 0, fixture: 'wall' });
    for (const [x, y] of night.offerings) emit({ x, y }, { ...candle, fixture: 'votive' });
    // A patch of cool light follows the player, preserving the shape of the formation.
    if (world.player.light === undefined) emit(world.player, { ...moon, radius: 310, power: 0.66 });
  }
  if (world.udonStall && (world.stage.timeOfDay === 'night' || (night && world.stage.timeOfDay !== 'day'))) {
    emit(world.udonStall, { color: '#ffb46b', radius: 135, height: 43, offsetX: 34, power: .72, flicker: .08 });
  }
  for (const item of world.stage.lights || []) emit(item, item);
  for (const item of world.lights || []) emit(item, item);
  emit(world.player, world.player.light);
  for (const a of world.allies) emit(a, a.light ?? npcLights.get(a.id));
  for (const e of world.enemies) {
    const boss = night && e.isBoss && e.isYokai;
    emit(e, e.light ?? ENEMY_TYPES[e.typeId]?.light ?? (boss && { ...haunted, color: '#f73969', radius: 248 }));
  }
  for (const p of world.pillars) {
    if (p.light !== undefined) emit(p, p.light);
    else if (night && p.kind === 'lantern') emit(p, { ...lantern, fixture: 'stone' });
    else if (night && p.kind === 'torii_post') {
      const lamp = hangingLamp(p, t);
      emit(p, { ...lantern, height: lamp.height, radius: 232, offsetX: lamp.x - p.x, fixture: 'paper' });
    }
  }
  for (const r of world.rifts) emit(r, r.light ?? (night && haunted));
  for (const am of world.ambient) {
    emit(am, am.light ?? (night && am.kind === 'hitodama' && { ...spirit, height: spiritHeight(am) }));
  }
  for (const pr of world.projectiles) {
    const glow = pr.kind === 'foxfire' ? haunted : pr.kind === 'talisman' ? spirit : null;
    emit(pr, pr.light ?? (night && glow && { ...glow, radius: 137, height: 0, power: 0.92 }));
  }
  for (const b of world.barriers) {
    emit(b, b.light ?? (night && { ...spirit, height: 0, radius: b.radius * 1.65, power: b.life / b.maxLife }));
  }
  // Bound the cost of future mass spell effects and luminous enemy types.
  if (list.length > 32) {
    const score = l => (l.fixture ? 100 : 0) + l.power * l.radius / (l.radius + Math.hypot(l.x - world.camX, l.y - world.camY));
    list.sort((a, b) => score(b) - score(a));
    list.length = 32;
  }
  return list;
}

// Same world-space attenuation for every receiver. Blend the two strongest
// hues and use the weighted incident vector for cast shadows.
export function sampleLights(lights, obj) {
  let first, second, a = 0, b = 0, dx = 0, dy = 0, strength = 0;
  for (const l of lights) {
    const x = l.x - obj.x, y = l.y - obj.y;
    const d2 = x * x + (y / 0.76) ** 2;
    if (d2 >= l.radius * l.radius) continue;
    const k = l.power * (1 - d2 / (l.radius * l.radius)) ** 2;
    if (k > a) { second = first; b = a; first = l; a = k; }
    else if (k > b) { second = l; b = k; }
    if (!l.diffuse && l.owner !== obj) {
      const d = Math.sqrt(d2 + 900);
      dx += k * x / d;
      dy += k * y / d;
      strength += k;
    }
  }
  const length = Math.max(1, Math.hypot(dx, dy));
  return { first, second, a, b, dx: dx / length, dy: dy / length, strength: Math.min(1, strength) };
}
