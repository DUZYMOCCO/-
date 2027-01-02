import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { STAGES } from '../js/data.js';
import { createInitialSave, computePlayerStats, formatCombatNumber } from '../js/rules.js?v=44';
import { BattleWorld } from '../js/world.js?v=50';
import { OboroApp } from '../js/ui.js?v=61';
import { BattleReplay, captureBattleView, replaySceneAt } from '../js/battle-replay.js?v=35';
import { slashTimingGrade, slashStrikeProfile, SLASH_DURATION } from '../js/slash-timing.js?v=9';

function readyWorld(heroClass = 'soldier', saveOverride = null) {
  const save = saveOverride || createInitialSave(heroClass);
  const world = new BattleWorld(STAGES[0], save);
  world.state = 'playing';
  world.enemies = [];
  world.rifts = [];
  world.slashes = [];
  world.projectiles = [];
  world.particles = [];
  world.popups = [];
  world.smokeClouds = [];
  world.allies = [];
  world.player.x = 500;
  world.player.y = 500;
  world.player.facingAngle = 0;
  world.player.facingX = 1;
  world.player.spirit = world.player.maxSpirit;
  return world;
}

function dummyEnemy(x = 560, y = 500, hp = 100000) {
  return {
    id: 'e1', alive: true, x, y, radius: 16, hp, maxHp: hp,
    isYokai: false, isBoss: false, ward: 0, maxWard: 0, brokenTimer: 0,
    kbX: 0, kbY: 0, hurtFlash: 0, atk: 10, atkCooldown: 1, atkRange: 30,
    speed: 70, typeId: 'ashigaru', name: '敵', merit: 10,
    color: '#333', trim: '#f00', weapon: 'katana',
    walkPhase: 0, swingAnim: 0, facingX: -1, facingAngle: Math.PI,
    disruptedTimer: 0, slowTimer: 0, slowFactor: 1, targetId: null, retargetTimer: 0,
  };
}

function advancePlayer(world, seconds) {
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(0.005, left);
    world.updatePlayer(dt);
    left -= dt;
  }
}

function stepToRemaining(world, target) {
  let guard = 0;
  const p = world.player;
  while (p.slashAnim > target + 1e-6 && guard++ < 2000) {
    world.updatePlayer(Math.min(0.005, p.slashAnim - target));
  }
  assert.ok(Math.abs(p.slashAnim - target) < 1e-5, `reached remaining ${p.slashAnim} (target ${target})`);
  return p.slashAnim;
}

function advanceUntil(world, predicate, maxSteps = 4000) {
  let steps = 0;
  while (!predicate(world) && steps++ < maxSteps) world.updatePlayer(0.005);
  assert.ok(predicate(world), 'condition reached');
  return steps;
}

function fakeEl() {
  const classes = new Set();
  return {
    classList: {
      add: (...names) => names.forEach(n => classes.add(n)),
      remove: (...names) => names.forEach(n => classes.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name); else classes.add(name);
        } else if (force) classes.add(name); else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
    _classes: classes,
  };
}

test('timing grades and strike profiles: accessible cue window, normal single slash, timed follow-ups only', () => {
  assert.deepEqual(
    [0.22, 0.12, 0.115, 0.1, 0.075, 0.055, 0.035, 0.01, 0.005, 0.001, 0, -0.1].map(slashTimingGrade),
    ['early', 'early', 'good', 'good', 'perfect', 'perfect', 'perfect', 'good', 'good', 'late', 'late', 'late'],
  );
  // Wide usable window: 110ms good band centered on the recovery cue, 40ms perfect band.
  const normal0 = slashStrikeProfile(0, null);
  const normal2 = slashStrikeProfile(2, null);
  assert.equal(normal0.damageMult, 1);
  assert.equal(normal2.damageMult, 1);
  assert.equal(normal2.special, false);
  assert.equal(slashStrikeProfile(0, 'perfect').damageMult, 1, 'first strike never becomes a finisher');
  const good2 = slashStrikeProfile(2, 'good');
  const perfect2 = slashStrikeProfile(2, 'perfect');
  assert.equal(good2.special, true);
  assert.equal(perfect2.special, true);
  assert.ok(perfect2.damageMult > good2.damageMult && good2.damageMult > normal2.damageMult);
  assert.ok(slashStrikeProfile(1, 'perfect').damageMult > 1);
});

test('first normal slash keeps the original timing, contact, range and useful single strike', () => {
  const w = readyWorld();
  const p = w.player;
  assert.equal(w.triggerSlash(), true);
  assert.equal(p.slashStep, 0);
  assert.equal(p.slashEnhanced, null);
  assert.equal(p.pendingSlash, 0);
  assert.equal(p.slashAnim, SLASH_DURATION);
  w.updatePlayer(0.03);
  assert.equal(w.slashes.length, 0);
  w.updatePlayer(0.031);
  assert.equal(w.slashes.length, 1);
  const s = w.slashes[0];
  assert.equal(s.step, 0);
  assert.equal(s.enhanced, null);
  assert.equal(s.special, false);
  assert.equal(s.range, w.stats.slashRange);
  assert.equal(s.arc, w.stats.slashArc);
  assert.equal(p.comboStep, 1);
  assert.equal(w.projectiles.length, 0);
});

test('deliberate perfect and good timings turn both follow-ups into stronger finishing techniques', () => {
  for (const [tier, remaining] of [['perfect', 0.055], ['good', 0.10]]) {
    const w = readyWorld();
    const enemy = dummyEnemy(560, 500);
    w.enemies = [enemy];
    const p = w.player;
    const base = w.stats.slashDmg;
    const popups = () => w.popups.map(x => x.text).filter(t => /^[0-9]/.test(t));

    // First tap: normal slash.
    assert.equal(w.triggerSlash(), true);
    stepToRemaining(w, remaining);
    // Second tap at the cue: upgrades slash 2 (follow-up).
    assert.equal(w.triggerSlash(), false);
    assert.equal(p.slashTimingGrade, tier);
    assert.equal(p.slashTimingConsumed, true);
    assert.equal(p.bufferedSlash.enhanced, tier);
    advanceUntil(w, x => x.player.slashStep === 1);
    assert.equal(p.slashEnhanced, tier);
    assert.equal(p.slashTimingConsumed, false);
    const hpBefore2 = enemy.hp;
    advancePlayer(w, 0.07);
    const slash2 = w.slashes.at(-1);
    assert.equal(slash2.step, 1);
    assert.equal(slash2.enhanced, tier);
    assert.equal(slash2.special, false);
    assert.ok(slash2.range > w.stats.slashRange);
    const dmg2 = hpBefore2 - enemy.hp;
    assert.ok(Math.abs(dmg2 - base * slashStrikeProfile(1, tier).damageMult) < 1e-6, `${tier} step1 damage`);

    // Third tap timed to slash 2's cue: upgrades slash 3 (strongest special).
    stepToRemaining(w, remaining);
    assert.equal(w.triggerSlash(), false);
    assert.equal(p.slashTimingGrade, tier);
    assert.equal(p.bufferedSlash.enhanced, tier);
    advanceUntil(w, x => x.player.slashStep === 2);
    assert.equal(p.slashEnhanced, tier);
    const hpBefore3 = enemy.hp;
    advancePlayer(w, 0.07);
    const slash3 = w.slashes.at(-1);
    assert.equal(slash3.step, 2);
    assert.equal(slash3.enhanced, tier);
    assert.equal(slash3.special, true);
    const dmg3 = hpBefore3 - enemy.hp;
    assert.ok(Math.abs(dmg3 - base * slashStrikeProfile(2, tier).damageMult) < 1e-6, `${tier} step2 damage`);
    assert.ok(dmg3 > dmg2 && dmg2 > base, 'stronger finishing technique than ordinary slash');
    assert.ok(w.slashes.at(-1).range > slash2.range);
    assert.ok(w.slashes.at(-1).arc > slash2.arc);
    assert.ok(w.particles.some(pt => pt.bound === 'player'), 'finisher leaves sparks bound to the player');
    for (const label of popups()) assert.match(label, /^\d+$/, `integer popup ${label}`);
    // Bound sparks follow the player rather than floating free in world space.
    const bound = w.particles.find(pt => pt.bound === 'player');
    w.updateEffects(0);
    const ox = bound.x - p.x;
    p.x += 25;
    w.updateEffects(0.01);
    assert.ok(Math.abs(bound.x - p.x - ox) < 1e-6);
  }
});

test('early taps are ordinary buffered chain, late taps are normal and reset the chain', () => {
  // Early tap: ignored for technique, buffered ordinary follow-up continues the normal cycle.
  const w = readyWorld();
  const p = w.player;
  w.triggerSlash();
  assert.equal(w.triggerSlash(), false);
  assert.equal(p.slashTimingGrade, 'early');
  assert.equal(p.slashTimingConsumed, true);
  assert.equal(p.bufferedSlash.enhanced, null);
  assert.equal(w.triggerSlash(), false);
  assert.equal(p.slashTimingGrade, 'early');
  advanceUntil(w, x => x.player.slashStep === 1);
  assert.equal(p.slashEnhanced, null);
  advancePlayer(w, 0.07);
  assert.equal(w.slashes.at(-1).step, 1);
  assert.equal(w.slashes.at(-1).enhanced, null);
  assert.equal(w.slashes.at(-1).special, false);

  // Late tap during the tail of the slash: normal and combo resets to first slash.
  const late = readyWorld();
  late.triggerSlash();
  stepToRemaining(late, 0.002);
  assert.equal(late.player.comboStep, 1);
  late.triggerSlash();
  assert.equal(late.player.slashTimingGrade, 'late');
  assert.equal(late.player.comboStep, 0);
  assert.equal(late.player.bufferedSlash.enhanced, null);
  assert.equal(late.player.pendingSlash, null);
  advanceUntil(late, x => x.player.pendingSlash === 0);
  advancePlayer(late, 0.07);
  assert.equal(late.slashes.length, 2);
  assert.equal(late.slashes.at(-1).step, 0);
  assert.equal(late.slashes.at(-1).enhanced, null);

  // Late direct tap after recovery/cooldown: ordinary first slash, chain reset.
  const direct = readyWorld();
  direct.triggerSlash();
  advancePlayer(direct, 0.26);
  assert.equal(direct.player.comboStep, 1);
  assert.equal(direct.triggerSlash(), true);
  assert.equal(direct.player.slashStep, 0);
  assert.equal(direct.player.slashEnhanced, null);
  assert.equal(direct.player.slashTimingGrade, 'late');
});

test('very fast mash of 15 presses and held/autorepeat input never award a finisher', () => {
  const w = readyWorld();
  let presses = 0;
  let nextPress = 0;
  let t = 0;
  for (let i = 0; i < 2000 && presses < 15; i++) {
    w.updatePlayer(0.005);
    t += 0.005;
    if (t + 1e-9 >= nextPress) {
      w.triggerSlash();
      presses++;
      nextPress += 0.02;
      assert.equal(w.player.slashEnhanced, null, 'no strike becomes enhanced mid-mash');
    }
    for (const s of w.slashes) {
      assert.equal(s.enhanced, null);
      assert.equal(s.special, false);
    }
  }
  assert.equal(presses, 15);
  advancePlayer(w, 1.0);
  assert.ok(w.slashes.length >= 3, 'ordinary strikes still come out from buffered input');
  assert.ok(w.slashes.every(s => s.enhanced === null && s.special === false));
  assert.equal(w.player.slashEnhanced, null);

  // Single held press (mouse/touch pointerdown fires once) stays one ordinary slash.
  const held = readyWorld();
  held.triggerSlash();
  advancePlayer(held, 0.8);
  assert.equal(held.slashes.length, 1);
  assert.equal(held.slashes[0].enhanced, null);
  assert.equal(held.player.bufferedSlash, null);

  // Even if a caller ignores repeat and invokes every frame from the start, the first
  // tap of each stage consumes its single edge early and blocks technique.
  const repeat = readyWorld();
  for (let i = 0; i < 60; i++) {
    repeat.triggerSlash();
    repeat.updatePlayer(1 / 60);
    for (const s of repeat.slashes) assert.equal(s.enhanced, null);
  }
  assert.ok(repeat.slashes.length >= 1);
  assert.ok(repeat.slashes.every(s => s.enhanced === null && s.special === false));
});

test('pause, hidden, dodge cancel, retreat and switching attack mode clear pending timing', () => {
  function prime() {
    const w = readyWorld();
    w.triggerSlash();
    stepToRemaining(w, 0.055);
    w.triggerSlash();
    assert.equal(w.player.bufferedSlash.enhanced, 'perfect');
    return w;
  }

  const paused = prime();
  assert.equal(paused.togglePause(), 'paused');
  assert.equal(paused.player.bufferedSlash, null);
  assert.equal(paused.player.slashEnhanced, null);
  assert.equal(paused.togglePause(), 'playing');
  advancePlayer(paused, 0.3);
  assert.ok(paused.slashes.every(s => s.enhanced === null));

  const hidden = prime();
  hidden.visible = false;
  hidden.update(0.05);
  assert.equal(hidden.player.bufferedSlash, null);
  assert.equal(hidden.player.slashEnhanced, null);
  hidden.visible = true;
  advancePlayer(hidden, 0.3);
  assert.ok(hidden.slashes.every(s => s.enhanced === null));

  const dodged = prime();
  const landedBeforeDodge = dodged.slashes.length;
  assert.equal(dodged.triggerDash(), true);
  assert.equal(dodged.player.bufferedSlash, null);
  assert.equal(dodged.player.slashEnhanced, null);
  assert.equal(dodged.player.pendingSlash, null);
  assert.equal(dodged.player.slashAnim, 0);
  advancePlayer(dodged, 0.3);
  assert.equal(dodged.slashes.length, landedBeforeDodge, 'cancel prevents any new strike');
  assert.ok(dodged.slashes.every(s => s.enhanced === null && s.special === false));

  const retreated = prime();
  retreated.retreatAvailable = true;
  assert.equal(retreated.requestRetreat(), true);
  assert.equal(retreated.player.bufferedSlash, null);
  assert.equal(retreated.player.slashEnhanced, null);

  const finished = prime();
  finished.retreatTimer = 0;
  finished.finishBattle('retreat');
  assert.equal(finished.state, 'retreat');
  assert.equal(finished.player.bufferedSlash, null);
  assert.equal(finished.player.slashEnhanced, null);
  assert.equal(finished.player.slashAnim, 0);

  const switched = prime();
  assert.equal(switched.triggerTalisman(), true);
  assert.equal(switched.player.bufferedSlash, null);
  assert.equal(switched.player.slashEnhanced, null);
  advancePlayer(switched, 0.3);
  assert.ok(switched.slashes.every(s => s.enhanced === null));

  const barrier = prime();
  assert.equal(barrier.triggerBarrier(), true);
  assert.equal(barrier.player.bufferedSlash, null);
  assert.equal(barrier.player.slashEnhanced, null);
});

test('non-soldier kits keep their own attacks and never enter sword timing state', () => {
  for (const id of ['archer', 'caster', 'shinobi']) {
    const w = readyWorld(id);
    const p = w.player;
    assert.equal(w.triggerSlash(), true, `${id} attacks`);
    assert.equal(p.slashAnim, 0);
    assert.equal(p.pendingSlash, null);
    assert.equal(p.slashStep, 0);
    assert.equal(p.slashEnhanced, null);
    assert.equal(p.bufferedSlash, null);
    assert.equal(p.slashTimingConsumed, false);
    assert.equal(p.slashTimingGrade, null);
    assert.equal(w.triggerSlash(), false, `${id} cooldown blocks`);
    assert.equal(p.bufferedSlash, null);
    assert.equal(p.slashTimingConsumed, false);
    advancePlayer(w, 0.2);
    assert.equal(w.slashes.length, 0);
    assert.ok(w.projectiles.length >= 1, `${id} real projectile still fires`);
  }
});

test('replay captures the enhanced cue and strongest special slash', () => {
  const w = readyWorld();
  const p = w.player;
  const enemy = dummyEnemy(560, 500);
  w.enemies = [enemy];
  w.triggerSlash();
  stepToRemaining(w, 0.055);
  w.triggerSlash();
  advanceUntil(w, x => x.player.slashStep === 1);
  stepToRemaining(w, 0.055);
  w.triggerSlash();
  advanceUntil(w, x => x.player.slashStep === 2);
  advancePlayer(w, 0.07);
  assert.equal(w.slashes.at(-1).special, true);
  assert.equal(w.slashes.at(-1).enhanced, 'perfect');

  const view = captureBattleView(w);
  assert.equal(view.player.slashStep, 2);
  assert.equal(view.player.slashEnhanced, 'perfect');
  assert.equal(view.player.slashTimingConsumed, false);
  assert.ok(view.slashes.some(s => s.special === true && s.enhanced === 'perfect'));

  // Cue visibility is recorded too, so replay renders the same recovery cue.
  p.slashTimingConsumed = true;
  const replay = new BattleReplay();
  replay.record(w, 0.05, true);
  const frames = replay.frames();
  assert.equal(frames.at(-1).view.player.slashTimingConsumed, true);
  assert.ok(replaySceneAt(frames, 0).player.slashStep === 2);
});

test('numeric technique respects the 1000 combat cap and integer popups', () => {
  const save = createInitialSave('soldier');
  save.merit = 500000;
  save.battlesSurvived = 500;
  save.skills = Object.fromEntries(Object.entries(save.skills || {}).map(([k]) => [k, 99]));
  const stats = computePlayerStats(save);
  for (const key of ['maxHp', 'slashDmg', 'talismanDmg', 'maxSpirit', 'spiritGainPerHit', 'barrierDmg', 'barrierHeal', 'moveSpeed']) {
    assert.ok(Number.isFinite(stats[key]) && stats[key] > 0 && stats[key] <= 1000, `cap ${key}=${stats[key]}`);
  }
  const w = readyWorld('soldier', save);
  const enemy = dummyEnemy(560, 500, 1e9);
  w.enemies = [enemy];
  w.player.comboStep = 2;
  w.startSoldierSlash('perfect');
  advancePlayer(w, 0.07);
  const special = w.slashes.at(-1);
  assert.equal(special.special, true);
  assert.ok(Number.isFinite(enemy.hp) && enemy.hp < 1e9);
  const labels = w.popups.map(x => x.text).filter(t => /^[0-9]/.test(t));
  assert.ok(labels.length >= 1);
  const rawDamage = 1e9 - enemy.hp;
  assert.equal(labels.at(-1), formatCombatNumber(rawDamage));
  assert.match(labels.at(-1), /^\d+$/);
  assert.ok(Number(labels.at(-1)) <= 1000);
  assert.equal(w.stats.slashDmg, stats.slashDmg, 'finishing multiplier never mutates the capped stat');
  assert.equal(formatCombatNumber(99999), '1000');
  assert.equal(formatCombatNumber(1000 * 1.9), '1000');
});

test('UI repeat guard, pointer binding, soldier hint/ring and CSS stay lean and muted', async () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  try {
    const listeners = {};
    const docListeners = {};
    globalThis.window = {
      addEventListener: (type, fn) => { listeners[type] = fn; },
      removeEventListener: () => {},
    };
    globalThis.document = {
      hidden: false,
      activeElement: null,
      addEventListener: (type, fn) => { docListeners[type] = fn; },
      removeEventListener: () => {},
    };
    const app = Object.create(OboroApp.prototype);
    app.listeners = [];
    app.keys = new Set();
    app.stickPointerId = null;
    app.stickOrigin = { x: 0, y: 0 };
    app.peerDetail = null;
    app.replaySession = null;
    app.save = createInitialSave();
    app.el = {
      screens: { battle: fakeEl() },
      modalResult: fakeEl(),
      modalJob: fakeEl(),
      stickBase: fakeEl(),
      stickHint: fakeEl(),
      btnSlash: fakeEl(),
      slashHint: fakeEl(),
    };
    app.el.modalResult.classList.add('oboro-hidden');
    const world = readyWorld();
    app.world = world;
    let slashes = 0;
    let secondaries = 0;
    const realTriggerSlash = world.triggerSlash.bind(world);
    world.triggerSlash = () => { slashes++; return realTriggerSlash(); };
    world.triggerSecondary = () => { secondaries++; return true; };
    app.bindGlobalEvents();
    listeners.keydown({ code: 'KeyJ', repeat: false, preventDefault() {} });
    listeners.keydown({ code: 'KeyJ', repeat: true, preventDefault() {} });
    listeners.keydown({ code: 'Space', repeat: true, preventDefault() {} });
    listeners.keydown({ code: 'KeyK', repeat: true, preventDefault() {} });
    assert.equal(slashes, 1, 'held key autorepeat ignored');
    assert.equal(secondaries, 0, 'held secondary repeat ignored');
    assert.equal(world.player.slashStep, 0);
    assert.equal(world.player.slashEnhanced, null);

    // Hidden tab clears pending rhythm timing through the real UI listener.
    stepToRemaining(world, 0.055);
    listeners.keydown({ code: 'KeyJ', repeat: false, preventDefault() {} });
    assert.equal(world.player.bufferedSlash.enhanced, 'perfect');
    globalThis.document.hidden = true;
    docListeners.visibilitychange();
    assert.equal(world.visible, false);
    assert.equal(world.player.bufferedSlash, null);
    assert.equal(world.player.slashEnhanced, null);

    // Pointer button only fires once per pointerdown; no click double trigger while held.
    const btn = fakeEl();
    btn._listeners = {};
    btn.addEventListener = (type, fn) => { btn._listeners[type] = fn; };
    let taps = 0;
    app.bindActionBtn(btn, () => { taps++; });
    btn._listeners.pointerdown({ preventDefault() {}, stopPropagation() {} });
    assert.equal(taps, 1);
    assert.equal(btn._listeners.click, undefined);
    assert.ok(btn._listeners.pointerup && btn._listeners.pointercancel);

    // Soldier-only ring and short hint; non-soldiers get neither.
    app.world = readyWorld('soldier');
    app.el.btnSlash = fakeEl();
    app.el.slashHint = fakeEl();
    app._slashCue = '';
    app.slashHintTime = 4.5;
    app.updateSlashCue(0);
    assert.equal(app.el.slashHint.classList.contains('oboro-hidden'), false);
    app.world.triggerSlash();
    app.updateSlashCue(0.016);
    assert.equal(app.el.btnSlash.classList.contains('timing-cue'), false);
    stepToRemaining(app.world, 0.10);
    app.updateSlashCue(0.016);
    assert.equal(app.el.btnSlash.classList.contains('timing-cue'), true);
    assert.equal(app.el.btnSlash.classList.contains('timing-perfect'), false);
    stepToRemaining(app.world, 0.055);
    app.updateSlashCue(0.016);
    assert.equal(app.el.btnSlash.classList.contains('timing-perfect'), true);
    app.world.triggerSlash();
    app.updateSlashCue(0.016);
    assert.equal(app.el.btnSlash.classList.contains('timing-cue'), false);
    app.slashHintTime = 0.01;
    app.updateSlashCue(0.1);
    assert.equal(app.el.slashHint.classList.contains('oboro-hidden'), true);

    app.world = readyWorld('archer');
    app.el.btnSlash = fakeEl();
    app.el.slashHint = fakeEl();
    app._slashCue = '';
    app.slashHintTime = 4.5;
    app.world.triggerSlash();
    advancePlayer(app.world, 0.02);
    app.updateSlashCue(0.016);
    assert.equal(app.el.btnSlash.classList.contains('timing-cue'), false);
    assert.equal(app.el.btnSlash.classList.contains('timing-perfect'), false);
    assert.equal(app.el.slashHint.classList.contains('oboro-hidden'), true);
  } finally {
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
  }

  const [ui, css, renderer, worldSrc, sw, index] = await Promise.all([
    readFile(new URL('../js/ui.js', import.meta.url), 'utf8'),
    readFile(new URL('../css/oboro-risshi.css', import.meta.url), 'utf8'),
    readFile(new URL('../js/renderer.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/world.js', import.meta.url), 'utf8'),
    readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'),
    readFile(new URL('../js/index.js', import.meta.url), 'utf8'),
  ]);
  assert.match(ui, /if \(e\.repeat\) return;/);
  assert.match(ui, /id="ob-slash-hint" aria-hidden="true">輪が光るところで追撃</);
  assert.match(ui, /job === 'soldier' \|\| job === 'shinobi' \? 4\.5 : 0/);
  assert.match(ui, /this\.updateSlashCue\(dt\)/);
  assert.match(ui, /slash-timing\.js\?v=9/);
  assert.match(css, /\.ob-act-slash::after\s*\{[^}]*content: '';/);
  assert.match(css, /\.ob-act-slash\.timing-perfect::after/);
  assert.match(css, /\.ob-slash-hint/);
  assert.match(renderer, /slashTimingGrade\(u\.slashAnim\)/);
  assert.match(renderer, /special \? 34 : s\.step === 2 \? 30/);
  assert.match(renderer, /u\.slashEnhanced/);
  assert.match(worldSrc, /bound: 'player'/);
  assert.match(worldSrc, /if \(pt\.bound === 'player' && this\.player\)/);
  assert.match(sw, /version: 'v76'/);
  assert.match(sw, /gameVersion: '0\.13\.10'/);
  assert.match(index, /ui\.js\?v=76/);
  assert.match(index, /oboro-risshi\.css\?v=76/);
});


test('fast irregular extra presses and one lucky late-chain press remain ordinary', () => {
  const w = readyWorld();
  w.triggerSlash();
  stepToRemaining(w, .055);
  w.triggerSlash();
  assert.equal(w.player.bufferedSlash.enhanced, 'perfect');
  w.triggerSlash();
  assert.equal(w.player.bufferedSlash.enhanced, null, 'two physical taps strip precision, keep ordinary chain');
  advanceUntil(w, v => v.player.slashStep === 1);
  stepToRemaining(w, .055);
  w.triggerSlash();
  assert.equal(w.player.bufferedSlash.enhanced, null, 'one lucky beat after a mashed one does not buy a finisher');
  advanceUntil(w, v => v.player.slashStep === 2);
  advancePlayer(w, .07);
  assert.equal(w.slashes.at(-1).special, false);
});

test('an irregular 50ms frame cannot skip the whole gold cue or fire early', () => {
  const w = readyWorld();
  w.triggerSlash();
  stepToRemaining(w, .078);
  const before = w.player.slashCooldown;
  w.updatePlayer(.05);
  assert.equal(w.player.slashAnim, .055);
  assert.ok(Math.abs(w.player.slashCooldown - (before-.023)) < .0001);
  w.triggerSlash();
  assert.equal(w.player.bufferedSlash.enhanced, 'perfect');
  advanceUntil(w, v => v.player.slashStep === 1);
  assert.equal(w.player.slashEnhanced, 'perfect');
});
