// Minato-loop prototype: display-only action/reaction pose for ONE limpet.
// It reads the existing encounter snapshot + events (04_encounters/encounters.js)
// and never changes hp, reach, windup, loss, coordinates or collision. All
// numbers below are local mesh transforms applied by minato-loop-art.js.
import {CATALOG} from '../../../04_encounters/catalog.js';

export const ENEMY_ID = 'east-cache-limpet';

export const ACTION = Object.freeze({
  strike: 0.18,            // short fictional attack motion at the occurrence instant
  strikeTravel: 0.42,      // local display lunge (toward the player)
  flinch: 0.26,            // light hit: short flinch
  flinchLock: 0.18,        // re-trigger guard after a flinch
  recoil: 0.62,            // heavy hit: visible lean-back + return
  recoilLock: 0.55,        // re-trigger guard after a recoil
  windupLidBase: 0.35,
  windupLidMax: 1.30,
  idleOpen: 0.81,
  dazedLid: 1.02,
  recoverLidStart: 0.22,
  recoverLidEnd: 0.88,
  strikeLid: -0.04,
  downLid: -0.02,
  downPitch: 0.32,
  downY: -0.05,
  heavyPitch: 0.46,
  heavyBack: 0.62,
  heavyLift: 0.16,
  heavyLid: 0.42,
  lightPitch: 0.11,
  lightBack: 0.12,
  lightLift: 0.03,
  lightLid: 0.14,
});

const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = t => 1 - (1 - t) * (1 - t);

function newStats() {
  return {triggered: 0, light: 0, heavy: 0, ignoredBusy: 0, ignoredLockout: 0, ignoredStrike: 0, ignoredDown: 0, ended: 0, kills: 0};
}

// frame: {active, alive, defeated, hp, pose, warn, sealed, events}
export function createLimpetAction({id = ENEMY_ID, catalog = CATALOG, constants = ACTION} = {}) {
  const b = catalog.limpet;
  const K = {...ACTION, ...constants};
  let clock = 0, state = 'idle', windupAt = null, strikeAt = null, lastStrikeDelta = null;
  let dazedAt = null, dazedFor = null;
  let reaction = null, reactionUnlockAt = -Infinity, stats = newStats();
  let timeline = [];
  let lastPhase = 'idle', lastLid = 0, lastPitch = 0, lastRoll = 0, lastLocalZ = 0, lastLiftY = 0;

  function log(type, fields = {}) {
    timeline.push({t: +clock.toFixed(4), type, ...fields});
    if (timeline.length > 600) timeline.splice(0, timeline.length - 600);
  }

  function reset() {
    clock = 0; state = 'idle'; windupAt = null; strikeAt = null; lastStrikeDelta = null;
    dazedAt = null; dazedFor = null; reaction = null; reactionUnlockAt = -Infinity;
    stats = newStats(); timeline = []; lastPhase = 'idle';
    lastLid = lastPitch = lastRoll = lastLocalZ = lastLiftY = 0;
  }

  // ---- pure pose transforms (no world coordinates) -----------------------
  function compose(frame, base) {
    let lid = base.lid, pitch = base.pitch, roll = 0, localZ = base.localZ, liftY = base.liftY;
    let r = null;
    if (reaction && clock >= reaction.startedAt) {
      const u = clamp01((clock - reaction.startedAt) / reaction.duration);
      r = {kind: reaction.kind, elapsed: +(clock - reaction.startedAt).toFixed(4), duration: reaction.duration, progress: +u.toFixed(3)};
      if (reaction.kind === 'light') {
        // Short flinch: quick one-beat shudder and back.
        const e = Math.sin(Math.PI * u);
        pitch += -K.lightPitch * e;
        roll += Math.sin(2 * Math.PI * u) * 0.07 * (1 - u);
        localZ += K.lightBack * e;
        liftY += K.lightLift * e;
        lid += K.lightLid * e;
      } else {
        // Heavy recoil: ramp out fast, visibly lean/back, spring back.
        const e = u < 0.12 / reaction.duration
          ? smooth(0, 0.12, u * reaction.duration)
          : 1 - smooth(0.12, reaction.duration, u * reaction.duration);
        pitch += -K.heavyPitch * e;
        roll += 0.05 * e;
        localZ += K.heavyBack * e;
        liftY += K.heavyLift * e;
        lid += K.heavyLid * e;
      }
    }
    return {
      lid: +lid.toFixed(4), bodyPitch: +pitch.toFixed(4), bodyRoll: +roll.toFixed(4),
      bodyLocalZ: +localZ.toFixed(4), bodyLiftY: +liftY.toFixed(4), reaction: r,
    };
  }

  function basePose(nextState, frame, elapsedWindup, elapsedStrike) {
    const sealed = Boolean(frame.sealed);
    if (nextState === 'down') {
      return {lid: K.downLid, pitch: K.downPitch, localZ: 0, liftY: K.downY};
    }
    if (nextState === 'windup') {
      const p = smooth(0, 1, clamp01(elapsedWindup / b.windup));
      return {
        lid: K.windupLidBase + (K.windupLidMax - K.windupLidBase) * p,
        pitch: -0.09 * p, localZ: 0.08 * p, liftY: 0.05 * p,
      };
    }
    if (nextState === 'strike') {
      const u = clamp01(elapsedStrike / K.strike);
      const e = Math.pow(u, 0.72);
      return {
        lid: K.windupLidMax + (K.strikeLid - K.windupLidMax) * e,
        pitch: 0.18 * Math.sin(Math.PI * Math.min(1, u * 1.06)),
        localZ: -K.strikeTravel * Math.sin(Math.PI * Math.min(1, u * 1.06)),
        liftY: 0.06 * Math.sin(Math.PI * u),
      };
    }
    if (nextState === 'recover') {
      // After the short strike motion: visible opening/settle back to rest.
      const restSpan = Math.max(0.05, b.rest - K.strike);
      const p = clamp01((elapsedStrike - K.strike) / restSpan);
      const e = easeOut(p);
      return {
        lid: K.recoverLidStart + (K.recoverLidEnd - K.recoverLidStart) * e,
        pitch: -0.07 * (1 - e), localZ: 0.07 * (1 - e), liftY: 0.02 * (1 - e),
      };
    }
    if (nextState === 'dazed') {
      return {lid: K.dazedLid, pitch: 0, localZ: 0, liftY: 0.02};
    }
    return {lid: sealed ? 0 : K.idleOpen, pitch: 0, localZ: 0, liftY: 0};
  }

  function snapshot() {
    return {
      time: +clock.toFixed(4),
      state,
      defeated: state === 'down',
      lid: lastLid, bodyPitch: lastPitch, bodyRoll: lastRoll,
      bodyLocalZ: lastLocalZ, bodyLiftY: lastLiftY,
      reaction: reaction ? {
        kind: reaction.kind, elapsed: +(clock - reaction.startedAt).toFixed(4),
        duration: reaction.duration,
        progress: +clamp01((clock - reaction.startedAt) / reaction.duration).toFixed(3),
      } : null,
      telegraph: {
        startedAt: windupAt === null ? null : +windupAt.toFixed(4),
        elapsed: windupAt === null ? null : +(clock - windupAt).toFixed(4),
        expected: b.windup,
      },
      lastStrikeDelta: lastStrikeDelta === null ? null : +lastStrikeDelta.toFixed(4),
      reactionUnlockAt: reactionUnlockAt === -Infinity ? null : +reactionUnlockAt.toFixed(4),
      stats: {...stats},
      timelineLength: timeline.length,
    };
  }

  // One fixed step. `frame.events` are the existing encounter events of this step.
  function update(dt, frame = {}) {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    clock += step;
    const events = Array.isArray(frame.events) ? frame.events : [];
    const isMe = e => e && (e.id === id || (e.type === 'drop' && e.enemyId === id));

    // Classify the existing events for this one enemy.
    let windupEv = null, hurtEv = null, dropEv = null, pulseEv = null, impactEv = null, dazedEv = null;
    let mainFx = false, secondaryFx = false;
    for (const e of events) {
      if (!e) continue;
      if (e.type === 'windup' && e.id === id && !windupEv) windupEv = e;
      if ((e.type === 'hurt' || e.type === 'foot_hurt') && e.id === id && !hurtEv) hurtEv = e;
      if (e.type === 'drop' && (e.enemyId === id || e.id === 'drop:' + id + ':0' || String(e.id || '').startsWith('drop:' + id + ':')) && !dropEv) dropEv = e;
      if (e.type === 'pulse' && e.id === id && !pulseEv) pulseEv = e;
      if (e.type === 'tank_impact' && e.id === id && !impactEv) impactEv = e;
      if (e.type === 'dazed' && e.id === id && !dazedEv) dazedEv = e;
      if (e.type === 'main_fx' && (!e.target || e.target.id === id)) mainFx = true;
      if (e.type === 'secondary_fx') secondaryFx = true;
      if (e.type === 'closed' && e.id === id) log('closed', {hp: frame.hp});
    }

    const lethal = Boolean(frame.defeated) || Boolean(dropEv) ||
      (Number.isFinite(frame.hp) && frame.hp <= 0) || frame.pose === 'down';
    const via = [];
    if (mainFx && (pulseEv || dropEv || impactEv)) via.push('main_fx');
    if (pulseEv) via.push('pulse');
    if (impactEv) via.push('tank_impact');
    if (dropEv) via.push('drop');
    if (dazedEv) via.push('dazed');
    if (secondaryFx) via.push('secondary_fx');
    const special = Boolean(dazedEv && Number(dazedEv.duration) > 2);
    const lightHit = Boolean(dazedEv) && !special && !lethal;
    const heavyHit = (mainFx && Boolean(pulseEv || impactEv)) || Boolean(impactEv) || special;

    if (windupEv && !lethal) {
      windupAt = clock; strikeAt = null;
      log('windup', {warn: Number.isFinite(frame.warn) ? frame.warn : b.windup});
    }
    if (hurtEv && !lethal) {
      strikeAt = clock;
      lastStrikeDelta = windupAt === null ? null : clock - windupAt;
      log('strike', {sinceWindup: lastStrikeDelta === null ? null : +lastStrikeDelta.toFixed(4), expectedWindup: b.windup});
    }

    // 1) Destroy always has priority: stop every action/reaction.
    if (lethal) {
      if (state !== 'down') {
        const cleared = reaction ? reaction.kind : null;
        if (dropEv) stats.kills++;
        state = 'down'; reaction = null; windupAt = null; strikeAt = null; dazedAt = null;
        log('down', {hp: Number.isFinite(frame.hp) ? frame.hp : 0, clearedReaction: cleared, via});
      }
      const pose = basePose('down', frame, 0, 0);
      lastLid = pose.lid; lastPitch = pose.pitch; lastRoll = 0; lastLocalZ = pose.localZ; lastLiftY = pose.liftY;
      return snapshot();
    }

    // 2) Expire the single reaction slot, then allow a re-trigger only after its guard.
    if (reaction && clock - reaction.startedAt >= reaction.duration) {
      const ended = reaction.kind;
      reaction = null;
      reactionUnlockAt = clock + (ended === 'heavy' ? K.recoilLock : K.flinchLock);
      stats.ended++;
      log('reaction-end', {kind: ended, guard: +reactionUnlockAt.toFixed(4)});
    }

    // 3) Derive the base action state from the existing encounter pose.
    const active = frame.active !== false;
    let nextState = 'idle';
    if (!active) nextState = 'idle';
    else if (frame.pose === 'dazed') nextState = (dazedEv || dazedAt !== null) ? 'dazed' : 'dazed';
    else if (strikeAt !== null && clock - strikeAt < K.strike) nextState = 'strike';
    else if (frame.pose === 'windup') nextState = 'windup';
    else if (frame.pose === 'open' || strikeAt !== null) {
      // Rest window comes from the existing catalog (b.rest); after it, idle.
      if (strikeAt !== null && clock - strikeAt < b.rest) nextState = 'recover';
      else nextState = 'idle';
    } else nextState = 'idle';

    if (nextState === 'dazed' && dazedAt === null) { dazedAt = clock; dazedFor = dazedEv ? dazedEv.duration : null; }
    if (nextState !== 'dazed') { dazedAt = null; dazedFor = null; }
    if (windupEv) nextState = 'windup';
    if (hurtEv) nextState = 'strike';
    if (nextState !== 'windup' && nextState !== 'strike' && nextState !== 'recover') strikeAt = null;
    if (nextState === 'windup' && windupAt === null) {
      const spent = Number.isFinite(frame.warn) ? Math.max(0, Math.min(b.windup, b.windup - frame.warn)) : 0;
      windupAt = clock - spent;
    }
    if (nextState !== 'windup' && nextState !== 'strike' && nextState !== 'recover') windupAt = null;

    if (nextState !== state) {
      log('phase', {from: state, to: nextState});
      state = nextState;
    }
    lastPhase = state;

    // 4) Hit reaction triggers (existing attack type / reaction events).
    const hitKind = heavyHit ? 'heavy' : (lightHit ? 'light' : null);
    if (hitKind) {
      // Record the actual hit log only when a real damage/status event landed.
      log('hit', {
        kind: hitKind, hp: Number.isFinite(frame.hp) ? frame.hp : null,
        amount: pulseEv?.amount ?? null, via: via.slice(),
        attack: heavyHit ? (special ? 'special' : 'main') : 'secondary',
      });
    }
    if (hitKind) {
      if (reaction) stats.ignoredBusy++;
      else if (clock < reactionUnlockAt) stats.ignoredLockout++;
      else if (state === 'strike') stats.ignoredStrike++;
      else {
        reaction = {kind: hitKind, startedAt: clock, duration: hitKind === 'heavy' ? K.recoil : K.flinch};
        reactionUnlockAt = clock + reaction.duration + (hitKind === 'heavy' ? K.recoilLock : K.flinchLock);
        stats.triggered++;
        stats[hitKind]++;
        log(hitKind === 'heavy' ? 'recoil' : 'flinch', {hp: Number.isFinite(frame.hp) ? frame.hp : null, via: via.slice()});
      }
    }

    // 5) Compose output transforms (display only).
    const warnProgress = frame.pose === 'windup' && Number.isFinite(frame.warn)
      ? clamp01((b.windup - frame.warn) / b.windup) * b.windup
      : null;
    const elapsedWindup = warnProgress !== null
      ? warnProgress
      : (windupAt === null ? 0 : clock - windupAt);
    const elapsedStrike = strikeAt === null ? 0 : clock - strikeAt;
    const base = basePose(state, frame, elapsedWindup, elapsedStrike);
    const out = compose(frame, base);
    lastLid = out.lid; lastPitch = out.bodyPitch; lastRoll = out.bodyRoll;
    lastLocalZ = out.bodyLocalZ; lastLiftY = out.bodyLiftY;
    return snapshot();
  }

  function closedLoggedThisStep(events, enemyId) {
    return events.some(e => e && e.type === 'closed' && e.id === enemyId);
  }

  return {
    update, reset, snapshot,
    timeline: () => timeline.map(e => ({...e})),
    constants: K,
    catalog: {windup: b.windup, rest: b.rest, reach: b.reach, loss: b.loss, hp: b.hp},
  };
}
