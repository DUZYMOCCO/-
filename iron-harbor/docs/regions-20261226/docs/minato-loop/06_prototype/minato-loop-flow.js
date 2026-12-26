// Minato-loop prototype flow (非公開・本編未接続・一時状態のみ).
// One loop only: choose Minato from Shio, optionally take the Minato side
// branch, fight ONE existing limpet, collect its drop once, return to the
// entrance. Reuses the existing tide-walk route model and encounter runtime
// without changing any of their numbers. No storage, no main-game state.
import {heightAt} from '../../../03_field/world.js';
import {
  createTideWalk, positionOn, routeLength, anchorDistances,
} from './tidewalk-model.js';
import {ENTRY_ROUTE} from './tidewalk-data.js';
import {
  createEncounters, tick, encounterView, claimLoot, CATALOG,
} from '../../../04_encounters/encounters.js';
import {createLimpetAction, ENEMY_ID} from './minato-loop-action.js';

export {ENEMY_ID};

const at = ENTRY_ROUTE.points[ENTRY_ROUTE.anchors.eastBend];
const entryLength = routeLength(ENTRY_ROUTE);
const GATE_ARRIVAL = Object.freeze({
  name: '瓦礫の海の入口',
  note: '瓦礫の海の入口に到着。ここから先（瓦礫の海）は未実装。帰路へ切り替えられる。',
});
// Same branch geometry as the read-only port prototype (reused verbatim).
export const CACHE_ROUTE = Object.freeze({
  id: 'east-cache', name: 'ミナトの脇道',
  points: Object.freeze([at, Object.freeze([442, -270]), Object.freeze([448, -275])]),
});
export const CACHE_SITE = Object.freeze({id: ENEMY_ID, kind: 'limpet', x: 454, z: -275});
export const BRANCH_STAGE = Object.freeze({
  id: 'minato-side',
  name: 'ミナトの流木置き場',
  note: 'フタヤドが漂着箱のそばにいる。引き返せば本道へ戻れる。',
});

const FRAME = 1 / 60;
const length = routeLength(CACHE_ROUTE);
const fork = anchorDistances(ENTRY_ROUTE).eastBend;
const hooks = {heightAt};
const camp = () => createEncounters({spawns: [CACHE_SITE], safeZones: []});

const finite = n => Number.isFinite(n);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export function createMinatoLoopFlow({seed = 20261215} = {}) {
  void seed;
  const walk = createTideWalk();
  let battle = camp();
  let phase = 'main', d = 0, collected = false, collectedCount = 0;
  let rewards = {scrap: 0, shell: 0, coil: 0};
  let debrisSpawned = false, debrisSpawns = 0;
  let clock = 0, carry = 0, stepCount = 0;
  let events = [];
  let storageWrites = 0, mainSaveWrites = 0;
  const timeline = [];
  const action = createLimpetAction({id: ENEMY_ID});
  const enemyOf = () => battle.enemies.find(e => e.id === ENEMY_ID) ?? null;

  function log(type, fields = {}) {
    timeline.push({t: +clock.toFixed(4), type, ...fields});
    if (timeline.length > 600) timeline.splice(0, timeline.length - 600);
  }
  function noteEvents(list) {
    for (const e of list) {
      if (!e) continue;
      if (e.type === 'main_fx' || e.type === 'secondary_fx' || e.type === 'impact') continue;
      const row = {t: +clock.toFixed(4), type: e.type};
      if (e.id !== undefined) row.id = e.id;
      if (e.enemyId !== undefined) row.enemyId = e.enemyId;
      if (e.amount !== undefined) row.amount = e.amount;
      if (e.hp !== undefined) row.hp = e.hp;
      if (e.duration !== undefined) row.duration = e.duration;
      if (e.loss !== undefined) row.loss = e.loss;
      if (e.materials !== undefined) row.materials = {...e.materials};
      if (e.x !== undefined) row.x = e.x;
      if (e.z !== undefined) row.z = e.z;
      timeline.push(row);
      if (timeline.length > 600) timeline.splice(0, timeline.length - 600);
    }
  }

  const playerAt = dist => ({
    ...positionOn(CACHE_ROUTE, dist),
    ...(phase === 'encounter' ? {heading: Math.PI / 2} : {}),
    speed: 0,
  });
  const tickPlayer = () => ({
    ...positionOn(CACHE_ROUTE, length), heading: Math.PI / 2, speed: 0,
  });

  function snapshot() {
    const walkSnap = walk.snapshot();
    const onBranch = phase !== 'main';
    const pos = onBranch ? playerAt(d) : walkSnap.position;
    const enemy = enemyOf();
    const view = onBranch && enemy
      ? encounterView(battle, tickPlayer(), hooks)
      : null;
    const viewEnemy = view?.enemies.find(e => e.id === ENEMY_ID) ?? null;
    const drop = battle.drops.find(x => x.enemyId === ENEMY_ID) ?? null;
    const alive = Boolean(enemy && enemy.hp > 0);
    const defeated = Boolean(enemy && enemy.hp <= 0);
    const dropAvailable = !collected && phase === 'encounter' && Boolean(drop);
    const baseStage = onBranch ? BRANCH_STAGE : walkSnap.stage;
    // The heading changes only once the real entrance distance (189.1m) is
    // reached on the entry route's gate stage. Position/route stay unchanged.
    const gateReached = !onBranch && baseStage.id === 'gate' &&
      walkSnap.phase === 'atGate' && walkSnap.distance >= +entryLength.toFixed(2) - 1e-9;
    const stage = gateReached ? {...baseStage, ...GATE_ARRIVAL} : baseStage;
    const canEnterBranch = phase === 'main' && walkSnap.phase === 'outbound' &&
      Math.abs(walkSnap.distance - fork) <= 1.0;
    const actionSnap = action.snapshot();
    return {
      // route/walk (existing model, unchanged values)
      phase, onBranch, canEnterBranch,
      walkPhase: walkSnap.phase, routeId: walkSnap.routeId,
      distance: onBranch ? +d.toFixed(2) : walkSnap.distance,
      length: onBranch ? +length.toFixed(2) : walkSnap.length,
      stage: {id: stage.id, name: stage.name, note: stage.note},
      position: {...pos, onBranch},
      canReturn: phase === 'main' && walkSnap.canReturn,
      returned: phase === 'main' && walkSnap.returned,
      atGate: walkSnap.phase === 'atGate' && phase === 'main',
      // branch + single enemy
      branch: {name: BRANCH_STAGE.name, route: CACHE_ROUTE.name, length: +length.toFixed(2), fork: +fork.toFixed(2)},
      enemy: enemy ? {
        id: enemy.id, kind: enemy.kind, name: CATALOG[enemy.kind].name,
        x: enemy.x, z: enemy.z, heading: enemy.heading, homeX: enemy.homeX, homeZ: enemy.homeZ,
        hp: enemy.hp, maxHp: enemy.maxHp, alive, defeated,
        pose: enemy.pose, warn: +enemy.warn.toFixed(4), stun: +enemy.stun.toFixed(4),
        sealed: viewEnemy ? viewEnemy.sealed : null,
        alert: enemy.alert,
      } : null,
      action: actionSnap,
      drops: battle.drops.map(x => ({...x, materials: {...x.materials}})),
      collectible: drop ? {
        id: drop.id, available: dropAvailable, collected,
        materials: {...drop.materials}, x: drop.x, z: drop.z,
      } : null,
      collected, collectedCount,
      debris: {spawned: debrisSpawned, defeated, spawns: debrisSpawns},
      rewards: {...rewards},
      // prototype-only bookkeeping
      player: {hp: battle.hp, maxHp: battle.maxHp, deliveries: battle.deliveries},
      storageWrites, mainSaveWrites,
      log: timeline.slice(-18).map(e => ({...e})),
    };
  }

  function frameFor(active, eventsNow) {
    const e = enemyOf();
    return {
      active,
      alive: Boolean(e && e.hp > 0),
      defeated: Boolean(e && e.hp <= 0),
      hp: e ? e.hp : 0,
      pose: e ? e.pose : 'idle',
      warn: e ? e.warn : 0,
      stun: e ? e.stun : 0,
      sealed: e ? (e.age % 3 < 1.5 || e.stun > 0 ? false : true) : false,
      events: eventsNow,
    };
  }

  function stepOnce(input) {
    clock += FRAME;
    stepCount++;
    let eventsNow = [];
    const active = phase === 'encounter';
    if (active && battle.hp > 0) {
      const before = enemyOf();
      tick(battle, FRAME, tickPlayer(), input || {}, hooks);
      eventsNow = battle.events.slice();
      const after = enemyOf();
      // Keep the existing encounter snapshot's sealed flag for the display lid.
      const f = frameFor(true, eventsNow);
      if (before && after) f.sealed = (after.age % 3 < 1.5) && after.stun <= 0 && after.openFor <= 0;
      noteEvents(eventsNow);
      for (const ev of eventsNow) {
        if (ev?.type === 'drop' && ev.enemyId === ENEMY_ID && !debrisSpawned) {
          debrisSpawned = true; debrisSpawns++;
          log('debris', {zone: 'east-cache', x: after?.x ?? CACHE_SITE.x, z: after?.z ?? CACHE_SITE.z});
        }
      }
      action.update(FRAME, f);
    } else {
      const raw = enemyOf();
      const defeated = Boolean(raw && raw.hp <= 0);
      if (defeated && debrisSpawned === false && raw) { /* only set on actual drop event */ }
      action.update(FRAME, {
        active: false,
        alive: Boolean(raw && raw.hp > 0),
        defeated,
        hp: raw ? raw.hp : 0,
        pose: raw ? raw.pose : 'idle',
        warn: raw ? raw.warn : 0,
        sealed: true,
        events: [],
      });
    }
    // Stash the last frame's events for debugging / tests (bounded).
    events = eventsNow;
  }

  function advance(meters) {
    if (phase === 'main') {
      const res = walk.advance(meters);
      for (const ev of res?.events || []) log('walk', ev.type === 'stage' ? {stage: ev.stage, name: ev.name} : {type: ev.type, name: ev.name});
      return snapshot();
    }
    if (phase === 'approach') {
      const step = Math.max(0, Number(meters) || 0);
      d = Math.min(length, d + step);
      if (d >= length - 1e-9) {
        d = length; phase = 'encounter';
        log('branch-enter-encounter', {x: CACHE_SITE.x, z: CACHE_SITE.z});
      }
    } else if (phase === 'retreat') {
      const step = Math.max(0, Number(meters) || 0);
      d = Math.max(0, d - step);
      if (d <= 1e-9) {
        d = 0; phase = 'main';
        log('branch-exit');
      }
    }
    return snapshot();
  }

  function enterBranch() {
    if (!(phase === 'main' && walk.snapshot().phase === 'outbound' &&
      Math.abs(walk.snapshot().distance - fork) <= 1.0)) return false;
    if (battle.hp <= 0) return false;
    phase = 'approach'; d = 0;
    log('branch-enter');
    return true;
  }

  function retreat() {
    if (phase === 'main') return false;
    phase = d === 0 ? 'main' : 'retreat';
    log('retreat', {d: +d.toFixed(2)});
    return true;
  }

  // Single button: leave the branch and return to the main route.
  function leaveBranch() {
    if (phase === 'main') return false;
    retreat();
    if (phase === 'retreat') advance(1e6);
    return true;
  }

  // Advance all pending fixed steps for `dt` seconds while feeding input.
  function update(dt, input = {}) {
    const sec = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
    carry += sec;
    let guard = 0;
    while (carry + 1e-10 >= FRAME && guard++ < 30) {
      carry -= FRAME;
      stepOnce(input);
    }
    return snapshot();
  }

  function collect() {
    if (phase !== 'encounter' || collected) return null;
    const e = enemyOf();
    if (!e || e.hp > 0) return null;
    const reward = claimLoot(battle, tickPlayer(), hooks);
    if (!reward) return null;
    collected = true;
    collectedCount++;
    for (const [k, v] of Object.entries(reward)) rewards[k] = (rewards[k] || 0) + v;
    log('collect', {materials: {...reward}, count: collectedCount});
    return reward;
  }

  function startReturn() {
    if (phase !== 'main') return {ok: false, reason: 'on-branch'};
    const res = walk.startReturn();
    if (res?.ok) log('return-start');
    return res;
  }

  function reset() {
    walk.reset();
    battle = camp();
    phase = 'main'; d = 0; collected = false; collectedCount = 0;
    rewards = {scrap: 0, shell: 0, coil: 0};
    debrisSpawned = false; debrisSpawns = 0;
    clock = 0; carry = 0; stepCount = 0; events = [];
    timeline.length = 0;
    action.reset();
    storageWrites = 0; mainSaveWrites = 0;
    return snapshot();
  }

  return {
    snapshot, update, advance, enterBranch, retreat, leaveBranch,
    collect, startReturn, reset,
    timeline: () => timeline.map(e => ({...e})),
    action, battle: () => battle, CACHE_ROUTE, CACHE_SITE, BRANCH_STAGE,
  };
}
