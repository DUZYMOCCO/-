export const CIVILIAN_RESCUE_SECONDS = 20;
export const CIVILIAN_RESCUE_REACH = 230;
export const RESCUE_GUARD_OFFSETS = Object.freeze([[-56, 22], [58, 25], [8, -38]]);
const SITES = [
  [724, 740], [738, 965], [810, 550], [870, 838], [884, 1140],
  [1005, 755], [1020, 940], [1075, 1180],
];
const REWARDS = [
  { kind: 'forgeScrap', amount: 5, label: '鍛冶くず +5' },
  { kind: 'forgeScrap', amount: 8, label: '鍛冶くず +8' },
  { kind: 'merit', amount: 30, label: '救出の戦功 +30' },
];

export function placeCivilianRescue(stage, stall, random = Math.random) {
  if (!stage || stage.id < 1 || stage.id > 4) return null;
  const river = stage.river;
  const obstacles = [...(stage.pillars || []), ...(stage.miasmaRifts || [])];
  const safe = SITES.filter(([x, y]) =>
    (!river || x + 92 < river.xMin || x - 92 > river.xMax) &&
    (!stall || Math.hypot(x - stall.x, y - stall.y) >= 130) &&
    !obstacles.some(o => Math.hypot(x - o.x, y - o.y) < 78 + (o.r || o.radius || 16)));
  if (!safe.length) return null;
  const [x, y] = safe[Math.min(safe.length - 1, Math.floor(random() * safe.length))];
  return { x, y, group: random() < .5 ? '避難民' : '負傷者', phase: 'waiting',
    remaining: CIVILIAN_RESCUE_SECONDS, foesLeft: 0, reward: null, labelTime: 0 };
}

export const PRISONER_NOTICE_REACH = 245;
export const PRISONER_OPEN_REACH = 78;
const CAGE_SITES = [[1070,545],[1085,885],[1080,1270],[1220,990],[1260,780],[1350,1165],
  [1030,410],[1040,1410],[790,390],[700,1370]];

export function placeCapturedWarrior(stage, stall, civilians, random = Math.random) {
  if (!stage || stage.id < 1 || stage.id > 4) return null;
  const river = stage.river;
  const obstacles = [...(stage.pillars || []), ...(stage.miasmaRifts || [])].filter(Boolean);
  const safe = CAGE_SITES.filter(([x,y]) =>
    (!river || x + 92 < river.xMin || x - 92 > river.xMax) &&
    (!stall || Math.hypot(x-stall.x,y-stall.y) >= 150) &&
    (!civilians || Math.hypot(x-civilians.x,y-civilians.y) >= 300) &&
    !obstacles.some(o => Math.hypot(x-o.x,y-o.y) < 82 + (o.r || o.radius || 16)));
  if (!safe.length) return null;
  const [x,y] = safe[Math.min(safe.length-1, Math.floor(random()*safe.length))];
  return { x,y,phase:'waiting',foesLeft:0 };
}

export function rollCivilianReward(random = Math.random) {
  return { ...REWARDS[Math.min(REWARDS.length - 1, Math.floor(random() * REWARDS.length))] };
}
