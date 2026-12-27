// Isolated arcade preview of the North Gate defence station.
// Fantasy dummy targets only: no inventory, saves, travel, vehicle or character state.
// The preview page owns rendering; this module owns the deterministic scoring game.
import {mountView} from './town-watch.js';
import {seatAim} from './seat-aim.js';
import {CATALOG} from './catalog.js';

export const STATION = Object.freeze({x:4.6, z:-4.5});
export const VIEWS = Object.freeze(['wide','scope']);
export const PHASES = Object.freeze(['idle','warning','raid','clear']);
export const WARNING_SECONDS = 4;
export const CLEAR_SECONDS = 2.5;
export const WAVE_SIZE = 3;
export const FIRE_COOLDOWN = .32;
// A stray second tap right after boarding must not cancel the post, so leaving is
// ignored until the seat has been held this long. After that, cancel is instant.
export const LEAVE_GUARD = .6;
export const COMBO_MAX = 5;
export const HIT_POINTS = 10;
export const KILL_POINTS = 15;
export const WAVE_POINTS = 50;
export const SCOPE_BONUS = 1.5;
// Lanes are fixed so a wave is reproducible from the seed alone.
const LANES = Object.freeze([-7.4,0,7.4]);
const KINDS = Object.freeze(['rustling','skipper']);
const FRAME = 1/60;
const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
const finite = (n,def) => Number.isFinite(n) ? n : def;
const random = w => { w.seed = (Math.imul(1664525,w.seed)+1013904223)>>>0; return w.seed/4294967296; };

export function createDefense(seed = 20261219) {
  return {seed:seed>>>0, phase:'idle', mounted:false, wave:0, score:0, combo:0, bestCombo:0,
    hits:0, misses:0, leaks:0, shots:0, timer:0, cooldown:0, fraction:0,
    armed:false, enterAge:0, blockedLeaves:0, entries:0,
    aimYaw:0, aimPitch:0, view:'wide', targets:[], events:[]};
}
// Entering and leaving never depends on distance, tide or vehicle state in this preview.
export function enterStation(d) {
  if (d.mounted) return defenseView(d);
  d.mounted = true; d.phase = 'warning'; d.timer = WARNING_SECONDS; d.cooldown = 0;
  d.armed = false; d.enterAge = 0; d.entries++;
  d.targets = []; d.combo = 0;
  d.events.push({type:'defense-enter'});
  return defenseView(d);
}
// Cancel the post. Refused only during the first LEAVE_GUARD seconds, which is
// what stops an accidental double tap on "乗る" from boarding and quitting at once.
export function leaveStation(d, opts = {}) {
  if (!d.mounted) return defenseView(d);
  if (!d.armed && !opts.force) {
    d.blockedLeaves++;
    d.events.push({type:'defense-leave-blocked'});
    return defenseView(d);
  }
  d.mounted = false; d.phase = 'idle'; d.timer = 0; d.cooldown = 0; d.armed = false; d.enterAge = 0;
  d.targets = []; d.combo = 0;
  d.events.push({type:'defense-leave',score:d.score});
  return defenseView(d);
}
export function toggleView(d) {
  if (!d.mounted) return d.view;
  d.view = d.view === 'wide' ? 'scope' : 'wide';
  d.events.push({type:'defense-view',view:d.view});
  return d.view;
}
export function look(d, yaw, pitch) {
  if (!d.mounted) return;
  d.aimYaw = clamp(d.aimYaw+yaw,-1.9,1.9);
  d.aimPitch = clamp(d.aimPitch+pitch,-.55,.60);
}
// Camera and aim share one pose, built from the existing seated-post view.
export function stationPose(d, heightAt = () => 0) {
  const pose = mountView({x:STATION.x,z:STATION.z,seatYaw:d.aimYaw,seatPitch:d.aimPitch,seatManual:true}, heightAt);
  return {...pose, manual:d.view==='scope', fov:d.view==='scope' ? 30 : 57};
}

function spawnWave(d) {
  const targets = [];
  for (let i=0;i<WAVE_SIZE;i++) {
    const kind = KINDS[Math.floor(random(d)*KINDS.length)];
    const b = CATALOG[kind];
    const lane = LANES[i];
    targets.push({id:'dummy:'+d.wave+':'+i, kind, name:b.name, slot:i,
      x:STATION.x+lane, z:STATION.z-24-i*1.6, homeX:STATION.x+lane, age:0,
      hp:kind==='skipper'?2:1, maxHp:kind==='skipper'?2:1, lift:0, flash:0, down:false});
  }
  d.targets = targets;
  d.phase = 'raid';
  d.events.push({type:'defense-raid',wave:d.wave,count:targets.length});
}

export function strike(d, heightAt = () => 0) {
  if (!d.mounted || d.phase !== 'raid' || d.cooldown > 0) return {hit:false,reason:'unavailable'};
  const alive = d.targets.filter(t=>t.hp>0);
  // Nothing left standing: do not spend a shot, a miss counter or the combo on a dead wave.
  if (!alive.length) return {hit:false,reason:'clear'};
  d.cooldown = FIRE_COOLDOWN; d.shots++;
  const pose = stationPose(d,heightAt);
  const target = seatAim(pose,alive,x=>0,e=>CATALOG[e.kind].eye||1.25,()=>true);
  if (!target) {
    d.misses++; d.combo = 0;
    d.events.push({type:'defense-miss'});
    return {hit:false,reason:'miss'};
  }
  const multiplier = Math.min(COMBO_MAX,1+d.combo);
  const points = Math.round(HIT_POINTS*multiplier*(d.view==='scope'?SCOPE_BONUS:1));
  target.hp -= 1; target.flash = .2;
  d.hits++; d.combo = Math.min(COMBO_MAX,d.combo+1); d.bestCombo = Math.max(d.bestCombo,d.combo);
  d.score += points;
  let destroyed = false;
  if (target.hp <= 0) { target.down = true; destroyed = true; d.score += KILL_POINTS; }
  d.events.push({type:'defense-hit',id:target.id,points,destroyed,x:target.x,z:target.z,lift:target.lift});
  return {hit:true,id:target.id,points,destroyed,multiplier,score:d.score};
}

function stepTarget(d,t,dt) {
  t.age += dt; t.flash = Math.max(0,t.flash-dt);
  t.lift = t.kind === 'skipper' ? .55*Math.abs(Math.sin(3.2*t.age)) : 0;
  t.x = t.homeX + Math.sin(t.age*1.05+t.slot)*1.15;
  t.z = STATION.z - (24+t.slot*1.6) + Math.min(22,t.age*1.15);
  if (t.z > STATION.z-8.4 && t.hp > 0) {
    t.hp = 0; t.down = true; d.leaks++; d.combo = 0;
    d.events.push({type:'defense-leak',id:t.id});
  }
}

function simulate(d,input) {
  d.cooldown = Math.max(0,d.cooldown-FRAME);
  if (d.mounted && !d.armed) {
    d.enterAge += FRAME;
    if (d.enterAge >= LEAVE_GUARD) { d.armed = true; d.events.push({type:'defense-armed'}); }
  }
  const yaw = Number.isFinite(input.lookYaw) ? input.lookYaw : 0;
  const pitch = Number.isFinite(input.lookPitch) ? input.lookPitch : 0;
  if (yaw || pitch) look(d,yaw*1.7*FRAME,pitch*1.3*FRAME);
  if (d.phase === 'warning') {
    d.timer -= FRAME;
    if (d.timer <= 0) { d.wave++; spawnWave(d); }
    return;
  }
  if (d.phase === 'clear') {
    d.timer -= FRAME;
    if (d.timer <= 0) { d.phase = 'warning'; d.timer = WARNING_SECONDS; d.targets = []; }
    return;
  }
  if (d.phase !== 'raid') return;
  for (const t of d.targets) if (!t.down) stepTarget(d,t,FRAME);
  if (!d.targets.some(t=>t.hp>0)) {
    d.phase = 'clear'; d.timer = CLEAR_SECONDS; d.score += WAVE_POINTS;
    d.events.push({type:'defense-clear',wave:d.wave,bonus:WAVE_POINTS});
  }
}

// Same fixed-step policy as the encounter tick so tests and the page agree.
export function stepDefense(d, input = {}, dt = FRAME) {
  d.events = [];
  const seconds = clamp(finite(dt,0),0,.25);
  d.fraction += seconds;
  const yaw = finite(input.lookYaw,0), pitch = finite(input.lookPitch,0);
  while (d.fraction+1e-10 >= FRAME) {
    d.fraction = Math.max(0,d.fraction-FRAME);
    simulate(d,{lookYaw:yaw,lookPitch:pitch});
  }
  return defenseView(d);
}

// Keyboard map for the real page: arrows or WASD aim, space/enter scores, V/Tab switches view, escape exits.
export function keyIntent(code) {
  switch (code) {
    case 'ArrowLeft': case 'KeyA': return {lookYaw:-1};
    case 'ArrowRight': case 'KeyD': return {lookYaw:1};
    case 'ArrowUp': case 'KeyW': return {lookPitch:1};
    case 'ArrowDown': case 'KeyS': return {lookPitch:-1};
    case 'Space': case 'Enter': return {fire:true};
    case 'KeyV': case 'Tab': return {view:true};
    case 'Escape': case 'KeyX': return {exit:true};
    default: return null;
  }
}

const HINTS = Object.freeze({
  idle:'静穏：北の道に気配なし。「防衛席に乗る」で構える。',
  warning:'警報：北の道に鉄喰いの群れ！　狙って迎え撃とう。',
  raid:'警報：標的を狙って撃とう。連続命中で得点が伸びる。',
  clear:'制圧：片付いた。次の群れに備えよう。'
});

// One unmistakable three-state read of the station: 静穏 / 警報 / 制圧.
export function defenseState(d) {
  if (!d.mounted) return 'quiet';
  return d.phase === 'clear' ? 'cleared' : 'alarm';
}

export function defenseView(d) {
  const targets = d.targets.filter(t=>t.hp>0).map(t=>({id:t.id,kind:t.kind,name:t.name,slot:t.slot,
    x:t.x,z:t.z,lift:t.lift,hp:t.hp,maxHp:t.maxHp,flash:t.flash}));
  return {mounted:d.mounted,phase:d.phase,state:defenseState(d),wave:d.wave,score:d.score,combo:d.combo,
    bestCombo:d.bestCombo,hits:d.hits,misses:d.misses,leaks:d.leaks,shots:d.shots,
    view:d.view,aimYaw:d.aimYaw,aimPitch:d.aimPitch,cooldown:d.cooldown,
    armed:d.armed,canLeave:d.mounted&&d.armed,blockedLeaves:d.blockedLeaves,entries:d.entries,
    warning:d.phase==='warning',warningLeft:d.phase==='warning'?Math.max(0,d.timer):0,
    hint:HINTS[d.phase]??'',targets,events:d.events.map(e=>({...e}))};
}
