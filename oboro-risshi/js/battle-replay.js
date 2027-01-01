export const REPLAY_SECONDS = 10;
export const REPLAY_HZ = 24;
export const REPLAY_MAX_FRAMES = REPLAY_SECONDS * REPLAY_HZ + 1;
const EMPTY_DECALS = () => [];
const effectLimits = {
  projectiles: 96, particles: 24, popups: 20, afterimages: 18, slashes: 24,
  thrusts: 24, telegraphs: 36, barriers: 20, shockwaves: 24, ambient: 12, dyingUnits: 36,
};

function unitView(source) {
  const dest = {
    id: source.id,
    x: source.x,
    y: source.y,
    facingX: source.facingX,
    walkPhase: source.walkPhase,
    hurtFlash: source.hurtFlash,
    alive: source.alive,
    name: source.name,
    epithet: source.epithet,
    weapon: source.weapon,
    isStoryNpc: source.isStoryNpc,
    isOfficer: source.isOfficer,
    isPeer: source.isPeer,
    survived: source.survived,
    needsRescue: source.needsRescue,
    fearTimer: source.fearTimer,
    color: source.color,
    trim: source.trim,
    moving: source.moving,
    slashAnim: source.slashAnim,
    swingAnim: source.swingAnim,
    attackMotion: null,
  };
  if (source.appearance) {
    const {role, tile, variant} = source.appearance;
    dest.appearance = {role, tile, variant};
  }
  if (source.attackMotion) {
    const {key, elapsed, dir} = source.attackMotion;
    dest.attackMotion = {key, elapsed, dir};
  }
  return dest;
}

function enemyView(e) {
  const {id,x,y,facingX,walkPhase,swingAnim,hurtFlash,alive,color,typeId,isYokai,isBoss,radius,hp,maxHp,ward,maxWard,brokenTimer} = e;
  return {id,x,y,facingX,walkPhase,swingAnim,hurtFlash,alive,color,typeId,isYokai,isBoss,radius,hp,maxHp,ward,maxWard,brokenTimer};
}

function visibleUnits(units, limit, copy = unitView) {
  const out = [];
  for (const unit of units) {
    if (unit.alive) out.push(copy(unit));
    if (out.length >= limit) break;
  }
  return out;
}

export function captureBattleView(world) {
  const snapshot = {
    stage: world.stage, stats: world.stats, time: world.time, camX: world.camX, camY: world.camY,
    shake: 0, consumeDecals: EMPTY_DECALS, player: unitView(world.player),
    allies: visibleUnits(world.allies, 64), enemies: visibleUnits(world.enemies, 132, enemyView),
    pillars: world.pillars.slice(0, 64).map(p => ({...p})),
    rifts: world.rifts.slice(0, 32).map(r => ({...r})),
  };
  for (const [key, limit] of Object.entries(effectLimits)) {
    snapshot[key] = (world[key] || []).slice(-limit).map(effect => {
      if (key === 'projectiles') {
        const {x, y, vx, vy, life, kind, team, bowReleaseDir, owner} = effect;
        return {x, y, vx, vy, life, kind, team, bowReleaseDir, owner: owner && {hurtFlash: owner.hurtFlash}};
      }
      if (key === 'dyingUnits') return {...effect, unit: effect.unit.typeId ? enemyView(effect.unit) : unitView(effect.unit)};
      return {...effect};
    });
  }
  return snapshot;
}

export class BattleReplay {
  constructor() {
    this.ring = new Array(REPLAY_MAX_FRAMES);
    this.total = 0;
    this.clock = 0;
    this.nextTime = 0;
  }
  record(world, dt, force = false) {
    this.clock += dt;
    if (!force && this.clock + 1e-8 < this.nextTime) return;
    const next = Math.floor((this.clock + 1e-8) * REPLAY_HZ + 1) / REPLAY_HZ;
    this.nextTime = next;
    if (this.total && this.ring[(this.total - 1) % REPLAY_MAX_FRAMES].at >= this.clock) return;
    this.ring[this.total++ % REPLAY_MAX_FRAMES] = {at: this.clock, view: captureBattleView(world)};
  }
  frames() {
    const out = [];
    for (let i = Math.max(0, this.total - REPLAY_MAX_FRAMES); i < this.total; i++) {
      const frame = this.ring[i % REPLAY_MAX_FRAMES];
      if (this.clock - frame.at <= REPLAY_SECONDS) out.push(frame);
    }
    return out;
  }
}

export function replayAllies(frames) {
  const roster = new Map();
  for (const {view} of frames) for (const u of view.allies) {
    if ((u.isPeer || u.isStoryNpc) && !roster.has(u.id)) roster.set(u.id, u.name);
  }
  return roster;
}

function mix(a,b,t) { return a + (b - a) * t; }
function blendUnits(a, b, t) {
  if (!t || !b) return a;
  const byId = new Map(b.map(u => [u.id,u]));
  return a.map(u => {
    const next = byId.get(u.id);
    return next ? {...u, x: mix(u.x,next.x,t), y: mix(u.y,next.y,t)} : u;
  });
}

export function replaySceneAt(frames, elapsed, followId) {
  if (!frames.length) return null;
  const absolute = frames[0].at + elapsed;
  let low = 0, high = frames.length - 1;
  while (low < high) {
    const pivot = Math.ceil((low + high) / 2);
    if (frames[pivot].at <= absolute) low = pivot; else high = pivot - 1;
  }
  const curr = frames[low], next = frames[low + 1];
  const t = next ? Math.max(0, Math.min(1, (absolute-curr.at)/(next.at-curr.at))) : 0;
  const scene = {...curr.view, replayPlayback:true};
  if (next && t) {
    scene.time = mix(scene.time,next.view.time,t);
    scene.allies = blendUnits(scene.allies,next.view.allies,t);
    scene.enemies = blendUnits(scene.enemies,next.view.enemies,t);
    scene.player = {...scene.player,x:mix(scene.player.x,next.view.player.x,t),y:mix(scene.player.y,next.view.player.y,t)};
    scene.camX = mix(scene.camX,next.view.camX,t);
    scene.camY = mix(scene.camY,next.view.camY,t);
  }
  let anchorX = frames[0].view.camX, anchorY = frames[0].view.camY;
  if (followId) {
    const first = frames[0].view.allies.find(u => u.id === followId);
    if (first) { anchorX = first.x; anchorY = first.y - 34; }
    let follow = scene.allies.find(u => u.id === followId);
    for (let j = low - 1; !follow && j >= 0; j--) follow = frames[j].view.allies.find(u => u.id === followId);
    if (follow) { scene.camX = follow.x; scene.camY = follow.y - 34; scene.replayFocus = true; }
  }
  scene.replaySceneryDX = scene.camX - anchorX;
  scene.replaySceneryDY = scene.camY - anchorY;
  return scene;
}
