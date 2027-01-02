export const REPLAY_SECONDS = 10;
export const REPLAY_HZ = 24;
export const REPLAY_MAX_FRAMES = REPLAY_SECONDS * REPLAY_HZ + 1;
import { cloneGait, gaitPose, gaitDrawOps } from './gait.js?v=65';
const EMPTY_DECALS = () => [];
const effectLimits = {
  projectiles: 96, particles: 24, popups: 20, afterimages: 18, slashes: 24,
  thrusts: 24, telegraphs: 36, barriers: 20, shockwaves: 24, ambient: 12, dyingUnits: 36,
  smokeClouds: 8, caltrops: 8,
};

function reactionView(source) {
  const { reactionPhase, reactionTime, reactionDuration, reactionDir, reactionGrace } = source;
  return reactionPhase ? { reactionPhase, reactionTime, reactionDuration, reactionDir }
    : reactionGrace > 0 ? { reactionGrace } : {};
}

function shallowMatch(a, b, skip = '') {
  if (!a || !b) return !a && !b;
  for (const k in a) if (k !== skip && Object.hasOwn(a,k) &&
      (!Object.hasOwn(b,k) || !Object.is(a[k],b[k]))) return false;
  for (const k in b) if (k !== skip && Object.hasOwn(b,k) && !Object.hasOwn(a,k)) return false;
  return true;
}

function equipmentView(equip, cache) {
  const cached = cache?.get(equip);
  if (cached) {
    let same = true;
    for (const slot in equip) {
      if (Object.hasOwn(equip,slot) && (!Object.hasOwn(cached,slot) || !shallowMatch(equip[slot],cached[slot]))) {
        same=false;break;
      }
    }
    if (same) for (const slot in cached) {
      if (!Object.hasOwn(equip,slot)) { same=false;break; }
    }
    if (same) return cached;
  }
  const copy = {};
  for (const slot of Object.keys(equip)) copy[slot] = equip[slot] ? Object.freeze({...equip[slot]}) : null;
  Object.freeze(copy);
  cache?.set(equip,copy);
  return copy;
}

function fieldLookView(look, cache) {
  const cached = cache?.get(look);
  if (cached && shallowMatch(look,cached,'portrait') && shallowMatch(look.portrait,cached.portrait)) return cached;
  const copy = Object.freeze({...look,portrait:look.portrait ? Object.freeze({...look.portrait}) : null});
  cache?.set(look,copy);
  return copy;
}

function unitView(source, assets) {
  const dest = {
    id: source.id,
    x: source.x,
    y: source.y,
    facingX: source.facingX,
    walkPhase: source.walkPhase,
    hurtFlash: source.hurtFlash,
    alive: source.alive,
    hp: source.hp,
    maxHp: source.maxHp,
    downed: source.downed,
    fainted: source.fainted,
    ...reactionView(source),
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
    slashStep: source.slashStep || 0,
    slashEnhanced: source.slashEnhanced || null,
    slashTimingConsumed: !!source.slashTimingConsumed,
    swingAnim: source.swingAnim,
    actionAnim: source.actionAnim || 0,
    actionDuration: source.actionDuration || 0,
    pendingRelease: !!source.pendingRelease,
    bowAimAngle: source.bowAimAngle,
    ninjaAim: source.ninjaAim ? {...source.ninjaAim} : null,
    ninjaMeleeAnim: source.ninjaMeleeAnim || 0,
    pendingNinjaMelee: !!source.pendingNinjaMelee,
    releasePose: !!source.releasePose,
    heroClass: source.heroClass || null,
    specialization: source.specialization ?? null,
    soldierWeapon: source.soldierWeapon,
    meleeWeaponTime: source.meleeWeaponTime,
    meleeWeaponDuration: source.meleeWeaponDuration,
    meleeWeaponContact: source.meleeWeaponContact,
    meleeWeaponAngle: source.meleeWeaponAngle,
    attackMotion: null,
  };
  if (source.fieldLook) dest.fieldLook=fieldLookView(source.fieldLook,assets?.looks);
  dest.gender=source.gender;
  dest.facingAngle=source.facingAngle;
  if (source.equipment) dest.equipment=equipmentView(source.equipment,assets?.equipment);
  // Allied and player locomotion state: copied so replay
  // reproduces exactly the same phase, support foot and pose as the live frame.
  if (source.gait) dest.gait = cloneGait(source.gait);
  if (source.appearance) {
    const {role, tile, variant} = source.appearance;
    dest.appearance = {role, tile, variant};
  }
  if (source.attackMotion) {
    const {key, elapsed, dir} = source.attackMotion;
    dest.attackMotion = {key, elapsed, dir};
    if (source.fieldLook) dest.attackMotion.angle=source.attackMotion.angle;
  }
  return dest;
}

function enemyView(e) {
  const {id,x,y,facingX,walkPhase,swingAnim,hurtFlash,alive,color,typeId,weapon,isYokai,isBoss,radius,hp,maxHp,ward,maxWard,brokenTimer,bowShotDir,smokeAffectedTimer} = e;
  const out = {id,x,y,facingX,walkPhase,swingAnim,hurtFlash,alive,color,typeId,weapon,isYokai,isBoss,radius,hp,maxHp,ward,maxWard,brokenTimer,bowShotDir,smokeAffectedTimer,...reactionView(e)};
  if (e.damageAffinity) out.damageAffinity = e.damageAffinity;
  if (e.lastStand) out.lastStand = { open: e.lastStand.open };
  if (e.gait) out.gait = cloneGait(e.gait);
  if (e.paradeAttack) out.paradeAttack = { ...e.paradeAttack };
  return out;
}

function visibleUnits(units, limit, copy = unitView) {
  const out = [];
  for (const unit of units) {
    if (unit.alive) out.push(copy(unit));
    if (out.length >= limit) break;
  }
  return out;
}

export function captureBattleView(world, assets) {
  const snapshot = {
    stage: world.stage, stats: world.stats, time: world.time, camX: world.camX, camY: world.camY,
    ...(world.paradeTime !== undefined ? { paradeTime: world.paradeTime } : {}),
    shake: 0, consumeDecals: EMPTY_DECALS, player: unitView(world.player,assets),
    udonStall: world.udonStall ? { ...world.udonStall } : null,
    civilianRescue: world.civilianRescue ? { ...world.civilianRescue } : null,
    capturedWarrior: world.capturedWarrior ? { ...world.capturedWarrior } : null,
    allies: visibleUnits(world.allies, 64, unit=>unitView(unit,assets)), enemies: visibleUnits(world.enemies, 132, enemyView),
    pillars: world.pillars.slice(0, 64).map(p => ({...p})),
    rifts: world.rifts.slice(0, 32).map(r => ({...r})),
    smokeClouds: (world.smokeClouds || []).slice(-8).map(c => ({...c})),
    caltrops: (world.caltrops || []).slice(-8).map(c => ({...c})),
  };
  for (const [key, limit] of Object.entries(effectLimits)) {
    if (key === 'smokeClouds' || key === 'caltrops') continue;
    snapshot[key] = (world[key] || []).slice(-limit).map(effect => {
      if (key === 'projectiles') {
        const {x, y, vx, vy, life, kind, team, bowLaunch, ninjaLaunch, owner, heroPrimary} = effect;
        return {x, y, vx, vy, life, kind, team, ...(bowLaunch ? {bowLaunch: {...bowLaunch}} : {}),
          ...(ninjaLaunch ? {ninjaLaunch: {...ninjaLaunch}} : {}), heroPrimary, sacred: effect.sacred === true,
          owner: typeof owner === 'string' ? owner : owner && {hurtFlash: owner.hurtFlash}};
      }
      if (key === 'dyingUnits') return {...effect, unit: effect.unit.typeId ? enemyView(effect.unit) : unitView(effect.unit,assets)};
      return {...effect};
    });
  }
  return snapshot;
}

export class BattleReplay {
  constructor() {
    this.ring = new Array(REPLAY_MAX_FRAMES);
    this.assets = {equipment:new WeakMap(),looks:new WeakMap()};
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
    this.ring[this.total++ % REPLAY_MAX_FRAMES] = {at: this.clock, view: captureBattleView(world,this.assets)};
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
function blendUnit(u, next, t) {
  if (!next || !t) return u;
  const x = mix(u.x,next.x,t), y = mix(u.y,next.y,t);
  const out = {...u,x,y};
  if(u.meleeWeaponTime>0 && next.meleeWeaponTime>0 && u.soldierWeapon===next.soldierWeapon &&
      u.meleeWeaponDuration===next.meleeWeaponDuration && u.meleeWeaponAngle===next.meleeWeaponAngle &&
      next.meleeWeaponTime<=u.meleeWeaponTime) {
    out.meleeWeaponTime=mix(u.meleeWeaponTime,next.meleeWeaponTime,t);
  }
  if (u.reactionPhase && u.reactionPhase===next.reactionPhase && u.reactionDir===next.reactionDir &&
      u.reactionDuration===next.reactionDuration && next.reactionTime<=u.reactionTime) {
    out.reactionTime=mix(u.reactionTime,next.reactionTime,t);
  }
  if (u.gait && next.gait && u.gait.actor === next.gait.actor && u.facingX === next.facingX) {
    const actor = u.gait.actor, dir = u.facingX >= 0 ? 1 : -1;
    if (u.fieldLook) {
      out.stillPlanted={};
      for(const side of ['near','far']){
        const p=u.gait.ground?.[side], q=next.gait.ground?.[side];
        out.stillPlanted[side]=!!(p?.contact && q?.contact && p.pinX===q.pinX && p.pinY===q.pinY);
      }
      if(u.attackMotion && u.attackMotion.key===next.attackMotion?.key && next.attackMotion.elapsed>=u.attackMotion.elapsed)
        out.attackMotion={...u.attackMotion,elapsed:mix(u.attackMotion.elapsed,next.attackMotion.elapsed,t)};
      for(const key of ['actionAnim','ninjaMeleeAnim','slashAnim','swingAnim']){
        if(u[key]>0 && next[key]>0 && next[key]<=u[key])out[key]=mix(u[key],next[key],t);
      }
    }
    const a = gaitDrawOps(actor,gaitPose(actor,u.gait),null,u.swingAnim);
    const b = gaitDrawOps(actor,gaitPose(actor,next.gait),null,next.swingAnim);
    out.gaitOps = a.map((op,i) => {
      const to = b[i];
      const angle = Math.atan2(Math.sin(to.rot-op.rot),Math.cos(to.rot-op.rot));
      return {
        part:op.part,
        x:(mix(u.x+dir*op.x,next.x+dir*to.x,t)-x)*dir,
        y:mix(u.y+op.y,next.y+to.y,t)-y,
        rot:op.rot + t*angle,
      };
    });
  }
  return out;
}

function blendUnits(a, b, t) {
  if (!t || !b) return a;
  const byId = new Map(b.map(u => [u.id,u]));
  return a.map(u => {
    const next = byId.get(u.id);
    return blendUnit(u,next,t);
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
    if (scene.paradeTime !== undefined && next.view.paradeTime !== undefined) {
      scene.paradeTime = mix(scene.paradeTime, next.view.paradeTime, t);
    }
    scene.allies = blendUnits(scene.allies,next.view.allies,t);
    scene.enemies = blendUnits(scene.enemies,next.view.enemies,t);
    scene.player = blendUnit(scene.player,next.view.player,t);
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
